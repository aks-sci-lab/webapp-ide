// 🆕 설치한 제작기의 새 판(업데이트) 받기 시험 (lib/updater.js · server.js /api/update · public/update-ui.js)
// 진짜 내려받기 페이지 대신 가짜 HTTP 서버가 release.json·설치 파일·잠근 파일을 준다.
// 윈도우에서만 되는 일(실행 스크립트로 설치 파일 돌리기)은 가짜 runLauncher 로 "무엇을 부르는지"만 본다 —
// 실제 윈도우의 VBScript·NSIS 동작은 여기서 확인할 수 없다 (README "새 판" 절에 적어 둠).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  Updater, pickUpdate, compareTags, tagLabel, tagLabels, unlockDist, readBuildInfo, plainUpdateError,
  RELEASE_DOWNLOAD, EXE_RE, READY_FILE, STATE_FILE,
} from '../lib/updater.js';
import { lock } from '../installer/page/unlock.js';
import { freePortPair } from './fixtures/free-port.js';
import { findChromium } from './fixtures/browser.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OLD = 'v0.1.0-20261210-1129';
const NEW = 'v0.1.0-20261216-0930';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// 설치 파일 흉내: MZ 로 시작하는 1.5MB
const fakeExe = (seed = 'a') => Buffer.concat([Buffer.from('MZ'), crypto.createHash('sha512').update(seed).digest(), Buffer.alloc(1536 * 1024, seed)]);
const tmpDirs = [];
const tmp = async (name) => { const d = await fs.mkdtemp(path.join(os.tmpdir(), `updater-${name}-`)); tmpDirs.push(d); return d; };
test.after(async () => { for (const d of tmpDirs) await fs.rm(d, { recursive: true, force: true }); });

// 가짜 내려받기 페이지: routes 의 경로 → { body, type } (함수면 부를 때마다). hits 로 몇 번 받았는지 센다
async function fakePage(routes) {
  const hits = {};
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    hits[p] = (hits[p] || 0) + 1;
    let r = routes[p];
    if (typeof r === 'function') r = r();
    if (!r) { res.writeHead(404); return res.end('no'); }
    const body = Buffer.isBuffer(r.body) ? r.body : Buffer.from(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    res.writeHead(r.status || 200, { 'Content-Type': r.type || 'application/octet-stream', 'Content-Length': body.length });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, hits, routes, close: () => new Promise((r) => server.close(r)) };
}

async function install({ channel = 'training', tag = OLD, commit = 'a'.repeat(40), commitDate = '2026-12-10T02:00:00+09:00' } = {}) {
  const dir = await tmp('app');
  await fs.writeFile(path.join(dir, 'build-info.json'), JSON.stringify({ tag, channel, commit, commitDate }));
  await fs.writeFile(path.join(dir, '웹앱제작기 실행.vbs'), "' 가짜 실행 스크립트");
  return dir;
}

function makeUpdater(dir, page, extra = {}) {
  const settings = extra.settings || {};
  const calls = { launcher: [], quit: 0 };
  const u = new Updater({
    infoFile: path.join(dir, 'build-info.json'),
    dir: path.join(dir, 'update'),
    manifestUrl: `${page.base}/release.json`,
    launcher: path.join(dir, '웹앱제작기 실행.vbs'),
    platform: 'win32',
    runLauncher: async (args) => { calls.launcher.push(args); },
    quit: () => { calls.quit++; },
    getSettings: async () => ({ ...settings }),
    saveSettings: async (patch) => { Object.assign(settings, patch); },
    quitDelayMs: 5,
    ...extra,
  });
  return { u, calls, settings };
}

const notes = [
  { date: '2026-12-15T23:39:34+00:00', title: '브라우저로 제작기 전체를 눌러 보며 찾은 문제 20가지 고치기 (#58)' },
  { date: '2026-12-15T04:57:00+00:00', title: '코딩에 익숙한 교사 앱 5개 시뮬에서 드러난 단점 고치기 (#57)' },
  { date: '2026-12-09T00:00:00+00:00', title: '이미 깔린 판에 들어 있는 옛 고침' },
];

test('판 이름 비교·쉬운 이름', () => {
  assert.equal(compareTags(NEW, OLD), 1);
  assert.equal(compareTags(OLD, NEW), -1);
  assert.equal(compareTags(OLD, OLD), 0);
  assert.equal(compareTags('v0.2.0-20261201-0000', 'v0.1.9-20261231-2359'), 1, '앞 번호가 먼저');
  assert.equal(compareTags('엉터리', OLD), -1);
  assert.equal(compareTags(OLD, ''), 1);
  assert.equal(tagLabel(NEW), '12월 16일 판');
  assert.equal(tagLabel(NEW, { withTime: true }), '12월 16일 9:30 판');
  assert.deepEqual(tagLabels('v0.1.0-20261216-0800', NEW), { current: '12월 16일 8:00 판', next: '12월 16일 9:30 판' }, '같은 날이면 시각까지');
  assert.deepEqual(tagLabels(OLD, NEW), { current: '12월 10일 판', next: '12월 16일 판' });
});

test('pickUpdate: 자기 갈래 칸만 보고, 더 새 판이고 검사값·받을 곳이 맞을 때만', () => {
  const exe = fakeExe();
  const build = { tag: OLD, channel: 'training', commit: 'a'.repeat(40), commitDate: '2026-12-10T02:00:00+09:00' };
  const url = `${RELEASE_DOWNLOAD}${NEW}/WebappIDE-training-${NEW}.exe`;
  const training = { tag: NEW, url, size: exe.length, sha256: sha(exe), commit: 'b'.repeat(40), notes };
  const dist = { tag: NEW, file: 'dist.locked', size: exe.length, sha256: sha(exe), commit: 'c'.repeat(40) };
  const manifestUrl = 'https://aks-sci-lab.github.io/webapp-ide/release.json';

  const up = pickUpdate(build, { version: NEW, training, dist }, manifestUrl);
  assert.equal(up.tag, NEW);
  assert.equal(up.url, url);
  assert.equal(up.file, `WebappIDE-training-${NEW}.exe`);
  assert.match(up.file, EXE_RE);
  assert.equal(up.locked, false);
  // 이미 깔린 판에 들어 있는 커밋(12월 10일 전)은 "바뀐 것"에서 빼고, 끝의 PR 번호도 뺀다
  assert.deepEqual(up.notes, ['브라우저로 제작기 전체를 눌러 보며 찾은 문제 20가지 고치기', '코딩에 익숙한 교사 앱 5개 시뮬에서 드러난 단점 고치기']);

  // 연수용은 배포용 칸을 보지 않는다 (서로 넘나들지 않음)
  assert.equal(pickUpdate(build, { version: NEW, dist }, manifestUrl), null);
  assert.equal(pickUpdate({ ...build, channel: 'dist' }, { version: NEW, training }, manifestUrl), null);
  const d = pickUpdate({ ...build, channel: 'dist' }, { version: NEW, training, dist }, manifestUrl);
  assert.equal(d.url, 'https://aks-sci-lab.github.io/webapp-ide/dist.locked', '배포용은 페이지의 잠근 파일');
  assert.equal(d.locked, true);
  assert.match(d.file, /^WebappIDE-dist-/);

  // 갈래 없는 판(직접 만든 설치 파일)·옛 판·같은 판·같은 코드를 다시 만든 판은 새 판이 아니다
  assert.equal(pickUpdate({ ...build, channel: '' }, { training }, manifestUrl), null);
  assert.equal(pickUpdate({ ...build, tag: NEW }, { training }, manifestUrl), null);
  assert.equal(pickUpdate({ ...build, tag: 'v0.1.0-20261217-0000' }, { training }, manifestUrl), null);
  assert.equal(pickUpdate(build, { training: { ...training, commit: build.commit } }, manifestUrl), null);
  assert.equal(pickUpdate(build, { training: { ...training, commit: build.commit.slice(0, 7) } }, manifestUrl), null, '짧은 커밋도 같은 코드');
  // 검사값이 없거나 이상하면, 크기가 터무니없으면, 다른 곳에서 받으라고 하면 쓰지 않는다
  assert.equal(pickUpdate(build, { training: { ...training, sha256: undefined } }, manifestUrl), null);
  assert.equal(pickUpdate(build, { training: { ...training, sha256: 'zz' } }, manifestUrl), null);
  assert.equal(pickUpdate(build, { training: { ...training, size: 10 } }, manifestUrl), null);
  assert.equal(pickUpdate(build, { training: { ...training, url: 'https://evil.example/x.exe' } }, manifestUrl), null);
  assert.equal(pickUpdate(build, { training: { ...training, url: 'https://github.com/someone/else/releases/download/x.exe' } }, manifestUrl), null);
  assert.equal(pickUpdate({ ...build, channel: 'dist' }, { dist: { ...dist, file: 'https://evil.example/dist.locked' } }, manifestUrl), null);
  // 판 이름이 칸에 없으면 페이지 전체 판 이름 (예전 모양 release.json)
  assert.equal(pickUpdate(build, { version: NEW, training: { ...training, tag: undefined } }, manifestUrl).tag, NEW);
  assert.equal(pickUpdate(build, null), null);
});

test('배포용 잠근 파일: 페이지가 잠근 것(installer/page/unlock.js)을 node 로 푼다', async () => {
  const exe = fakeExe('dist');
  const locked = await lock(new Uint8Array(exe), '연수끝-암호-ABCD', { iterations: 1000 });
  assert.deepEqual(await unlockDist(locked, '연수끝-암호-ABCD'), exe);
  await assert.rejects(unlockDist(locked, '틀린 암호'), (e) => e.code === 'wrong-password' && /암호가 맞지 않아요/.test(e.message));
  await assert.rejects(unlockDist(Buffer.alloc(100), 'x'), /모양이 아니에요/);
});

test('build-info.json 읽기: 모양이 틀린 값은 비운다', async () => {
  const dir = await tmp('info');
  const f = path.join(dir, 'build-info.json');
  assert.equal(await readBuildInfo(f), null);
  await fs.writeFile(f, JSON.stringify({ tag: 'x', channel: 'beta', commit: 'zz', commitDate: 'nope' }));
  assert.deepEqual(await readBuildInfo(f), { tag: '', channel: '', commit: '', commitDate: '' });
  await fs.writeFile(f, '{ 깨진');
  assert.equal(await readBuildInfo(f), null);
  assert.match(plainUpdateError(Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } })), /인터넷에 닿지 않아/);
});

test('연수용: 새 판을 찾고 받아 검사값을 확인한 뒤 다음에 켤 때 바뀌게 표시한다', async () => {
  const exe = fakeExe('t1');
  const page = await fakePage({});
  page.routes['/release.json'] = { type: 'application/json', body: { version: NEW, training: { tag: NEW, url: `${page.base}/t.exe`, size: exe.length, sha256: sha(exe), commit: 'b'.repeat(40), notes }, dist: { tag: 'v0.1.0-20270101-0000', file: 'dist.locked', size: exe.length, sha256: sha(exe) } } };
  page.routes['/t.exe'] = { body: exe };
  try {
    const dir = await install();
    const { u } = makeUpdater(dir, page);
    await u.init();
    let st = await u.status();
    assert.equal(st.enabled, true);
    assert.equal(st.channel, 'training');
    assert.equal(st.channelName, '연수용');
    assert.equal(st.phase, 'idle');
    assert.equal(st.next, null);

    await u.check();
    st = await u.status();
    assert.equal(st.next.tag, NEW, '연수용은 연수용 칸의 새 판 (배포용 칸이 더 새 판이어도 보지 않음)');
    assert.equal(st.next.ready, false);
    assert.equal(st.next.label, '12월 16일 판');
    assert.equal(st.next.notes.length, 2);

    await u.download();
    st = await u.status();
    assert.equal(st.phase, 'ready');
    assert.equal(st.next.ready, true);
    assert.equal(st.canApply, true);
    assert.equal(st.error, '');
    const file = `WebappIDE-training-${NEW}.exe`;
    assert.deepEqual(await fs.readFile(path.join(dir, 'update', file)), exe);
    assert.equal(await fs.readFile(path.join(dir, 'update', READY_FILE), 'utf8'), `${file}\r\n`, '실행 스크립트가 읽는 한 줄');
    const state = JSON.parse(await fs.readFile(path.join(dir, 'update', STATE_FILE), 'utf8'));
    assert.equal(state.tag, NEW);
    assert.equal(state.sha256, sha(exe));
    assert.deepEqual((await fs.readdir(path.join(dir, 'update'))).sort(), [STATE_FILE, file, READY_FILE].sort(), '받다 만 조각이 남지 않는다');

    // 다시 받으라고 해도 다시 받지 않는다
    await u.download();
    assert.equal(page.hits['/t.exe'], 1);

    // 제작기를 다시 켜도 받아 둔 판을 기억한다 (아직 안 바뀜 → ready)
    const again = makeUpdater(dir, page).u;
    await again.init();
    assert.equal((await again.status()).phase, 'ready');
    assert.deepEqual((await again.status()).next.notes, ['브라우저로 제작기 전체를 눌러 보며 찾은 문제 20가지 고치기', '코딩에 익숙한 교사 앱 5개 시뮬에서 드러난 단점 고치기']);
  } finally {
    await page.close();
  }
});

test('검사값이 다르거나 설치 파일이 아니면 쓰지 않고, 쉬운 말로 알린다', async () => {
  const exe = fakeExe('t2');
  const page = await fakePage({});
  page.routes['/release.json'] = () => ({ type: 'application/json', body: { training: { tag: NEW, url: `${page.base}/t.exe`, size: exe.length, sha256: sha(exe) } } });
  page.routes['/t.exe'] = { body: Buffer.concat([exe.subarray(0, exe.length - 1), Buffer.from('X')]) };
  try {
    const dir = await install();
    const { u } = makeUpdater(dir, page);
    await u.init();
    await u.download();
    let st = await u.status();
    assert.equal(st.phase, 'idle');
    assert.match(st.error, /검사값이 맞지 않아/);
    assert.deepEqual(await fs.readdir(path.join(dir, 'update')), [], '받은 것을 남기지 않는다');

    // MZ 로 시작하지 않는 파일 (검사값은 맞게)
    const notExe = Buffer.alloc(exe.length, 'z');
    page.routes['/release.json'] = { type: 'application/json', body: { training: { tag: NEW, url: `${page.base}/t.exe`, size: notExe.length, sha256: sha(notExe) } } };
    page.routes['/t.exe'] = { body: notExe };
    await u.check();
    await u.download();
    st = await u.status();
    assert.equal(st.phase, 'idle');
    assert.match(st.error, /설치 파일이 아니에요/);

    // 페이지가 없으면
    delete page.routes['/release.json'];
    await u.check();
    assert.match((await u.status()).error, /아직 새 판 안내가 없어요/);
  } finally {
    await page.close();
  }
});

test('배포용: 암호를 한 번 묻고(틀리면 다시 받지 않고 또 묻고), 맞으면 이 컴퓨터에 기억한다', async () => {
  const exe = fakeExe('d1');
  const pw = 'correct-horse-battery';
  const locked = Buffer.from(await lock(new Uint8Array(exe), pw, { iterations: 1000 }));
  const page = await fakePage({});
  page.routes['/release.json'] = { type: 'application/json', body: {
    version: NEW,
    training: { tag: 'v0.1.0-20270101-0000', url: `${page.base}/t.exe`, size: exe.length, sha256: sha(exe) },
    dist: { tag: NEW, file: 'dist.locked', size: exe.length, lockedSize: locked.length, sha256: sha(exe), commit: 'd'.repeat(40) },
  } };
  page.routes['/dist.locked'] = { body: locked };
  try {
    const dir = await install({ channel: 'dist' });
    const { u, settings } = makeUpdater(dir, page);
    await u.init();
    // 저절로 받기: 기억한 암호가 없으면 받지 않고 "암호가 필요해요"만
    await u.tick();
    let st = await u.status();
    assert.equal(st.next.tag, NEW, '배포용은 배포용 칸 (연수용 칸이 더 새 판이어도 보지 않음)');
    assert.equal(st.next.locked, true);
    assert.equal(st.needPassword, true);
    assert.equal(st.phase, 'idle');
    assert.equal(page.hits['/dist.locked'], undefined);

    await u.download({ password: '틀린 암호' });
    st = await u.status();
    assert.equal(st.phase, 'idle');
    assert.equal(st.needPassword, true);
    assert.match(st.error, /암호가 맞지 않아요/);
    assert.equal(settings.updatePassword, undefined, '틀린 암호는 기억하지 않는다');

    await u.download({ password: `  ${pw}  ` });
    st = await u.status();
    assert.equal(st.phase, 'ready', st.error);
    assert.equal(st.needPassword, false);
    assert.equal(page.hits['/dist.locked'], 1, '틀렸을 때 받은 잠근 파일을 다시 받지 않는다');
    assert.equal(settings.updatePassword, pw, '맞은 암호는 settings.json 에만');
    assert.deepEqual(await fs.readFile(path.join(dir, 'update', `WebappIDE-dist-${NEW}.exe`)), exe);

    // 다음 새 판은 기억한 암호로 저절로
    const exe2 = fakeExe('d2');
    const locked2 = Buffer.from(await lock(new Uint8Array(exe2), pw, { iterations: 1000 }));
    const NEWER = 'v0.1.0-20261220-1000';
    page.routes['/release.json'] = { type: 'application/json', body: { dist: { tag: NEWER, file: 'dist2.locked', size: exe2.length, lockedSize: locked2.length, sha256: sha(exe2) } } };
    page.routes['/dist2.locked'] = { body: locked2 };
    await u.tick();
    st = await u.status();
    assert.equal(st.phase, 'ready');
    assert.equal(st.next.tag, NEWER);
    assert.deepEqual((await fs.readdir(path.join(dir, 'update'))).filter((n) => n.endsWith('.exe')), [`WebappIDE-dist-${NEWER}.exe`], '예전에 받아 둔 판은 지운다');

    // 암호가 바뀌어 기억한 암호가 틀리면 잊고 다시 묻는다
    const NEWEST = 'v0.1.0-20261221-1000';
    const locked3 = Buffer.from(await lock(new Uint8Array(exe2), '새로 바꾼 암호입니다', { iterations: 1000 }));
    page.routes['/release.json'] = { type: 'application/json', body: { dist: { tag: NEWEST, file: 'dist3.locked', size: exe2.length, sha256: sha(exe2) } } };
    page.routes['/dist3.locked'] = { body: locked3 };
    await u.tick();
    st = await u.status();
    assert.equal(st.needPassword, true);
    assert.match(st.error, /기억해 둔 암호가 맞지 않아요/);
    assert.equal(settings.updatePassword, '');
    assert.equal(st.phase, 'ready', '받아 둔 판(12월 20일)은 그대로 바꿀 수 있다');
  } finally {
    await page.close();
  }
});

test('켤 때: 이미 바뀌었으면 치우고, 바꾸려다 그대로면 "다시 해 볼까요?", 받다 만 조각은 지운다', async () => {
  const exe = fakeExe('t3');
  const page = await fakePage({});
  page.routes['/release.json'] = { type: 'application/json', body: { training: { tag: NEW, url: `${page.base}/t.exe`, size: exe.length, sha256: sha(exe) } } };
  page.routes['/t.exe'] = { body: exe };
  try {
    const dir = await install();
    const upd = path.join(dir, 'update');
    const first = makeUpdater(dir, page).u;
    await first.init();
    await first.download();
    await fs.writeFile(path.join(upd, 'WebappIDE-training-v0.1.0-20261201-0000.exe.part'), 'half');

    // 실행 스크립트가 ready.txt 를 읽고 지웠는데(설치 창을 닫음) 판이 그대로 → failed
    await fs.rm(path.join(upd, READY_FILE));
    const second = makeUpdater(dir, page);
    await second.u.init();
    let st = await second.u.status();
    assert.equal(st.phase, 'failed');
    assert.equal(st.next.tag, NEW);
    assert.ok(!(await fs.readdir(upd)).some((n) => n.endsWith('.part')), '받다 만 조각은 지움');
    // "다음에 켤 때 다시 해 보기"
    await second.u.later();
    assert.equal((await second.u.status()).phase, 'ready');
    assert.equal((await fs.readFile(path.join(upd, READY_FILE), 'utf8')).trim(), `WebappIDE-training-${NEW}.exe`);

    // 새 판으로 바뀐 뒤 켜면 받아 둔 것을 모두 치운다
    await fs.writeFile(path.join(dir, 'build-info.json'), JSON.stringify({ tag: NEW, channel: 'training', commit: 'b'.repeat(40) }));
    const third = makeUpdater(dir, page).u;
    await third.init();
    assert.equal((await third.status()).phase, 'idle');
    assert.deepEqual(await fs.readdir(upd), []);
  } finally {
    await page.close();
  }
});

test('지금 바꾸기: 윈도우 설치판·이 컴퓨터·바쁘지 않을 때만, 실행 스크립트를 /update /noopen 으로 부르고 끈다', async () => {
  const exe = fakeExe('t4');
  const page = await fakePage({});
  page.routes['/release.json'] = { type: 'application/json', body: { training: { tag: NEW, url: `${page.base}/t.exe`, size: exe.length, sha256: sha(exe) } } };
  page.routes['/t.exe'] = { body: exe };
  try {
    const dir = await install();
    let busy = '';
    const { u, calls } = makeUpdater(dir, page, { busyReason: () => busy });
    await u.init();
    await assert.rejects(u.apply(), /받아 둔 새 판이 없어요/);
    await u.download();

    const linux = makeUpdater(dir, page, { platform: 'linux' }).u;
    await linux.init();
    await assert.rejects(linux.apply(), /윈도우에 설치한 제작기에서만/);
    assert.equal((await linux.status()).canApply, false);
    assert.match((await linux.status()).why, /윈도우에 설치한 제작기에서만/);

    await assert.rejects(u.apply({ local: false }), /제작기를 켠 컴퓨터에서/);
    busy = 'AI 가 아직 일하는 중이에요.';
    await assert.rejects(u.apply(), /AI 가 아직 일하는 중/);
    assert.equal((await u.status()).canApply, false);
    assert.deepEqual(calls.launcher, []);

    busy = '';
    await fs.rm(path.join(dir, 'update', READY_FILE));
    await u.apply();
    assert.deepEqual(calls.launcher, [['/update', '/noopen']]);
    assert.equal((await u.status()).phase, 'applying');
    assert.equal((await fs.readFile(path.join(dir, 'update', READY_FILE), 'utf8')).trim(), `WebappIDE-training-${NEW}.exe`, '실행 스크립트가 읽을 이름을 다시 적는다');
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(calls.quit, 1, '답을 보낸 뒤 제작기를 끈다');

    // 실행 스크립트를 못 띄우면 끄지 않고 알린다
    const broken = makeUpdater(dir, page, { runLauncher: async () => { throw new Error('ENOENT wscript'); } });
    await broken.u.init();
    await assert.rejects(broken.u.apply(), /창을 띄우지 못했어요/);
    assert.equal((await broken.u.status()).phase, 'ready');
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(broken.calls.quit, 0);
  } finally {
    await page.close();
  }
});

test('저절로 받기를 끄면 바깥에 묻지 않고, 갈래 없는 판은 아무것도 하지 않는다', async () => {
  const page = await fakePage({ '/release.json': { type: 'application/json', body: {} } });
  try {
    const dir = await install();
    const { u } = makeUpdater(dir, page, { settings: { autoUpdate: false } });
    await u.init();
    await u.tick();
    assert.equal(page.hits['/release.json'], undefined);
    assert.equal((await u.status()).autoUpdate, false);

    const plain = await install({ channel: '' });
    const off = makeUpdater(plain, page).u;
    await off.init();
    await off.tick();
    await off.check();
    assert.equal(page.hits['/release.json'], undefined);
    const st = await off.status();
    assert.equal(st.enabled, false);
    assert.equal(st.phase, 'off');
    assert.match(st.page, /^https:\/\/aks-sci-lab\.github\.io\/webapp-ide\//);
  } finally {
    await page.close();
  }
});

// ── 서버(/api/update)와 화면(🆕 시트) ──
async function startServer(env) {
  const work = await tmp('server');
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(work, 'projects'), LOGS_DIR: path.join(work, 'logs'), SETTINGS_PATH: path.join(work, 'settings.json'), ...env },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/api/settings`)).ok) break; } catch {}
    if (i > 200) { child.kill(); throw new Error('서버가 켜지지 않았습니다'); }
    await new Promise((r) => setTimeout(r, 150));
  }
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  return { base, work, call, stop: () => child.kill() };
}

async function updateSetup() {
  const exe = fakeExe('srv');
  const page = await fakePage({});
  page.routes['/release.json'] = { type: 'application/json', body: { version: NEW, training: { tag: NEW, url: `${page.base}/t.exe`, size: exe.length, sha256: sha(exe), commit: 'b'.repeat(40), notes } } };
  page.routes['/t.exe'] = { body: exe };
  const dir = await install();
  // 저절로 받기는 꺼 두고 시험에서 직접 누른다 (켜고 몇 초 뒤 저절로 받는 것과 겹치지 않게)
  const settingsPath = path.join(dir, 'settings.json');
  await fs.writeFile(settingsPath, JSON.stringify({ autoUpdate: false, updatePassword: 'must-not-leak-xyz' }));
  const srv = await startServer({ IDE_BUILD_INFO: path.join(dir, 'build-info.json'), IDE_UPDATE_DIR: path.join(dir, 'update'), IDE_UPDATE_URL: `${page.base}/release.json`, SETTINGS_PATH: settingsPath });
  return { exe, page, dir, srv, settingsPath };
}

async function waitPhase(call, phase) {
  for (let i = 0; i < 100; i++) {
    const { json } = await call('GET', '/api/update');
    if (json.phase === phase) return json;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`${phase} 가 되지 않았어요`);
}

test('서버 /api/update: 확인 → 받기 → 다음에 켤 때, 리눅스에서는 "지금 바꾸기"를 막고, 암호는 설정 화면에 안 나간다', { timeout: 60000 }, async () => {
  const { page, dir, srv, settingsPath } = await updateSetup();
  try {
    let r = await srv.call('GET', '/api/update');
    assert.equal(r.status, 200);
    assert.equal(r.json.enabled, true);
    assert.equal(r.json.current, OLD);
    assert.equal(r.json.local, true);
    assert.equal(r.json.autoUpdate, false);
    assert.equal(page.hits['/release.json'], undefined, '저절로 받기를 끄면 켤 때 묻지 않는다');

    r = await srv.call('POST', '/api/update', { action: 'check' });
    assert.equal(r.json.next.tag, NEW);
    r = await srv.call('POST', '/api/update', { action: 'download' });
    assert.ok(['downloading', 'ready'].includes(r.json.phase));
    const st = await waitPhase(srv.call, 'ready');
    assert.equal(st.next.ready, true);
    assert.equal(st.canApply, false);
    assert.match(st.why, /윈도우에 설치한 제작기에서만/);
    assert.ok(await fs.stat(path.join(dir, 'update', `WebappIDE-training-${NEW}.exe`)));

    r = await srv.call('POST', '/api/update', { action: 'apply' });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /윈도우에 설치한 제작기에서만/);
    r = await srv.call('POST', '/api/update', { action: 'later' });
    assert.equal(r.json.phase, 'ready');
    r = await srv.call('POST', '/api/update', { action: '없는 일' });
    assert.equal(r.status, 400);

    r = await srv.call('POST', '/api/update', { action: 'auto', on: true });
    assert.equal(r.json.autoUpdate, true);
    const saved = JSON.parse(await fs.readFile(settingsPath, 'utf8'));
    assert.equal(saved.autoUpdate, true);
    assert.equal(saved.updatePassword, 'must-not-leak-xyz', '다른 설정은 그대로');

    // 설정 화면(GET /api/settings)·새 판 상태에는 암호가 나가지 않는다
    const settings = await fetch(`${srv.base}/api/settings`).then((x) => x.text());
    const status = await fetch(`${srv.base}/api/update`).then((x) => x.text());
    assert.ok(!settings.includes('must-not-leak-xyz') && !status.includes('must-not-leak-xyz'));
  } finally {
    srv.stop();
    await page.close();
  }
});

const chromium = await findChromium();

test('화면: 새 판을 받아 두면 화면 가운데 창이 한 번 뜨고, 🆕 알약·⚙ 설정으로 다시 열고, "지금 바꾸기" 뒤 새 판이 켜지면 다시 읽는다', { timeout: 120000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const { page: fake, srv } = await updateSetup();
  const shots = process.env.UPDATE_SHOTS || '';
  let browser;
  try {
    await srv.call('POST', '/api/update', { action: 'download' });
    await waitPhase(srv.call, 'ready');
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    for (const vp of [{ width: 1366, height: 768, tag: 'pc' }, { width: 390, height: 844, tag: 'phone' }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: shots ? 2 : 1, ...(vp.tag === 'phone' ? { isMobile: true, hasTouch: true } : {}) });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(srv.base, { waitUntil: 'networkidle' });
      // 처음 한 번은 저절로 뜬다 (다른 창이 떠 있으면 알약만 — 길잡이 시작 카드 등을 닫아 본다)
      const sheet = page.locator('.upd-root.on .upd-sheet');
      if (!(await sheet.isVisible().catch(() => false))) {
        await page.keyboard.press('Escape');
        await page.evaluate(() => document.querySelector('#updatePill')?.click());
      }
      await sheet.waitFor({ state: 'visible', timeout: 15000 });
      const text = await sheet.innerText();
      assert.match(text, /지금 쓰는 판: 12월 10일 판/);
      assert.match(text, /새 판: 12월 16일 판/);
      assert.match(text, /브라우저로 제작기 전체를 눌러 보며 찾은 문제 20가지 고치기/);
      assert.doesNotMatch(text, /#58|옛 고침/);
      assert.match(text, /윈도우에 설치한 제작기에서만 바꿀 수 있어요/, '리눅스 서버라 지금 바꾸기 대신 까닭');
      const box = await sheet.boundingBox();
      assert.ok(box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1, `${vp.tag}: 창이 화면 안에`);
      assert.ok(Math.abs(box.x + box.width / 2 - vp.width / 2) <= 2 && Math.abs(box.y + box.height / 2 - vp.height / 2) <= 2, `${vp.tag}: 창이 화면 가운데 (휴대폰도 아래에 붙지 않음)`);
      if (shots) await page.screenshot({ path: path.join(shots, `${vp.tag}-1-리눅스서버.png`) });
      assert.equal(await page.locator('#updatePill').isHidden(), false, '알약도 보인다');

      // 윈도우 설치판처럼 답하게 바꿔서 "지금 바꾸기" 흐름을 본다 (서버는 진짜, 상태만 바꿔 끼움)
      let mode = 'ready';
      let downCount = 0;
      await page.route('**/api/update', async (route) => {
        const req = route.request();
        const real = await route.fetch();
        const json = await real.json();
        if (req.method() === 'POST') {
          const body = JSON.parse(req.postData() || '{}');
          if (body.action === 'apply') { mode = 'down'; return route.fulfill({ json: { ...json, phase: 'applying', canApply: false } }); }
          return route.fulfill({ json: { ...json, canApply: true, why: '' } });
        }
        if (mode === 'down') {
          if (++downCount < 3) return route.abort('connectionrefused');
          return route.fulfill({ json: { ...json, current: NEW, phase: 'idle', next: null } });
        }
        return route.fulfill({ json: { ...json, canApply: true, why: '' } });
      });
      await page.evaluate(() => { document.querySelector('.upd-root')?.classList.remove('on'); });
      await page.click('#updatePill');
      await page.locator('[data-upd="apply"]').waitFor({ state: 'visible' });
      if (shots) await page.screenshot({ path: path.join(shots, `${vp.tag}-2-지금바꾸기.png`) });
      await page.evaluate(() => { window.__beforeUpdate = 1; });
      await page.click('[data-upd="apply"]');
      await page.locator('.upd-cover').waitFor({ state: 'visible' });
      if (shots) await page.screenshot({ path: path.join(shots, `${vp.tag}-3-바꾸는중.png`) });
      // 서버가 꺼졌다가(연결 거부) 새 판으로 답하면 다시 읽는다
      await page.waitForFunction(() => !window.__beforeUpdate, null, { timeout: 30000 });
      await page.unroute('**/api/update');

      // ⚙ 설정 창의 입구: 설정 창을 닫고 같은 시트를 연다
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.querySelector('.upd-root')?.classList.remove('on'));
      await page.evaluate(() => document.querySelector('#btnSettings')?.click());
      await page.locator('#btnUpdateOpen').waitFor({ state: 'attached' });
      await page.evaluate(() => document.querySelector('#btnUpdateOpen').click());
      await sheet.waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => document.querySelector('#dlg').open), false, '설정 창 위에 겹치지 않는다');
      // 다음에 켤 때 바꾸기 → 닫히고 알림
      await page.click('[data-upd="later"]');
      await page.locator('.upd-root.on').waitFor({ state: 'detached' }).catch(() => {});
      assert.equal(await page.locator('.upd-root').evaluate((el) => el.classList.contains('on')), false);
      assert.deepEqual(errs, []);
      await ctx.close();
    }
  } finally {
    await browser?.close();
    srv.stop();
    await fake.close();
  }
});
