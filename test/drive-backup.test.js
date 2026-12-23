// ☁ 구글 드라이브 백업 (public/drive-backup.js · drive-backup-ui.js)
// 웹 버전은 만든 앱이 그 브라우저에만 있어서, 선생님 구글 드라이브에 남겨 두면 다른 컴퓨터·다른 브라우저에서도 되살릴 수 있습니다.
// 진짜 구글에는 닿지 않습니다: 브라우저 시험은 구글 로그인 도구(GIS)와 Drive API 를 가짜로 바꿔 끼워
// ① 연결 → 저장 → 목록 → 불러오기가 한 창 안에서 이어지는지 ② 열쇠가 저장 공간에 남지 않는지
// ③ 구글 창을 닫거나 연결이 끝났을 때 쉬운 말로 알려 주는지 ④ 휴대폰에서도 가운데 뜨고 제목을 끌어 옮기는지를 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  originAllowed, driveAvailable, driveFileName, backupSummary, multipartBody, tagQuery, driveError, DRIVE_SCOPE, APP_KEY,
} from '../public/drive-backup.js';
import { GOOGLE_CLIENT_ID } from '../public/drive-config.js';
import { freePortPair } from './fixtures/free-port.js';
import { findChromium } from './fixtures/browser.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('드라이브 백업: 구글이 받아 주는 주소에서만, 클라이언트 ID 가 있을 때만 단추가 보인다', () => {
  assert.ok(originAllowed('https://webapp-ide.example.workers.dev'));
  assert.ok(originAllowed('http://127.0.0.1:5180'));
  assert.ok(originAllowed('http://localhost:5180'));
  assert.ok(originAllowed('http://[::1]:5180'));
  assert.ok(!originAllowed('http://192.168.0.12:5180'), '다른 기기에서 접속한 주소는 구글이 받지 않는다');
  assert.ok(!originAllowed('null'));
  assert.ok(!originAllowed(''));
  assert.ok(driveAvailable('https://a.example', 'id.apps.googleusercontent.com'));
  assert.ok(!driveAvailable('https://a.example', ''), '클라이언트 ID 가 비면 숨긴다');
  assert.ok(!driveAvailable('http://10.0.0.5:5180', 'id'));
  assert.equal(typeof GOOGLE_CLIENT_ID, 'string');
  assert.equal(DRIVE_SCOPE, 'https://www.googleapis.com/auth/drive.file', '드라이브 전체가 아니라 이 앱이 만든 파일만');
});

test('드라이브 백업: 파일 이름·설명·검색 글·올리기 본문 모양', () => {
  assert.equal(driveFileName(new Date(2026, 11, 16, 9, 5)), '웹앱제작기-백업-2026-12-16-0905.json');
  assert.deepEqual(backupSummary({ apps: [{ title: '출석부' }, { name: '실험 기록장' }] }), { count: 2, description: '앱 2개: 출석부, 실험 기록장' });
  assert.equal(backupSummary({}).description, '앱 0개');
  assert.ok(backupSummary({ apps: Array.from({ length: 80 }, (_, i) => ({ title: `아주 긴 이름의 앱 ${i}` })) }).description.length < 420);
  assert.equal(tagQuery('backup'), `appProperties has { key='${APP_KEY}' and value='backup' } and trashed = false`);
  assert.match(tagQuery("it's"), /value='it\\'s'/, '따옴표는 드라이브 규칙대로 막는다');
  const body = multipartBody({ name: 'a.json' }, '{"x":1}', 'BOUND');
  assert.equal(body, '--BOUND\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.json"}\r\n--BOUND\r\nContent-Type: application/json\r\n\r\n{"x":1}\r\n--BOUND--\r\n');
});

test('드라이브 백업: 구글 오류는 쉬운 말로, 연결이 끝난 것은 다시 연결하게', () => {
  assert.equal(driveError(401, null).code, 'auth');
  assert.match(driveError(403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }).message, /저장 공간이 꽉 찼어요/);
  assert.match(driveError(403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } }).message, /1분쯤 뒤/);
  assert.equal(driveError(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }).code, 'auth');
  assert.match(driveError(404, null).message, /찾지 못했어요/);
  assert.match(driveError(503, null).message, /잠시 답하지 않아요/);
  assert.doesNotMatch(driveError(500, { error: { message: 'Backend Error at /secret/path' } }).message, /secret/, '구글 쪽 속사정은 그대로 옮기지 않는다');
});

// ───────────── 실제 브라우저 (가짜 구글) ─────────────
const chromium = await findChromium();

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-drive-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch { /* 아직 */ }
    if (i > 80) throw new Error('서버가 켜지지 않았습니다');
    await new Promise((r) => setTimeout(r, 150));
  }
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  return { api, base, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

const TOKEN = 'fake-drive-token-1234567890';
// 구글 로그인 도구(GIS) 흉내: window.__gisMode 가 'closed' 면 사람이 창을 닫은 것처럼
const FAKE_GIS = `window.google = { accounts: { oauth2: {
  initTokenClient(cfg) {
    window.__gisCfg = { client_id: cfg.client_id, scope: cfg.scope };
    return { requestAccessToken() {
      window.__gisAsked = (window.__gisAsked || 0) + 1;
      const mode = window.__gisMode || 'ok';
      setTimeout(() => {
        if (mode === 'closed') cfg.error_callback && cfg.error_callback({ type: 'popup_closed' });
        else cfg.callback({ access_token: ${JSON.stringify(TOKEN)}, expires_in: 3599, scope: cfg.scope, token_type: 'Bearer' });
      }, 30);
    } };
  },
  hasGrantedAllScopes(resp, ...scopes) { return scopes.every((s) => String(resp.scope || '').split(' ').includes(s)); },
  revoke(t, done) { window.__revoked = t; done && done({ successful: true }); },
} } };`;

// Drive API 흉내 (이 앱이 만든 파일만 있는 드라이브)
function fakeDrive() {
  const files = [];
  const seen = [];
  let n = 0;
  const id = () => `file_${String(++n).padStart(4, '0')}_abcdefghij`;
  let force401 = false;
  async function handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Headers': 'authorization,content-type,x-upload-content-type,x-upload-content-length', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Expose-Headers': 'Location' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    seen.push({ method: req.method(), path: url.pathname, auth: req.headers().authorization || '' });
    if (force401 || req.headers().authorization !== `Bearer ${TOKEN}`) return json(401, { error: { code: 401, message: 'Invalid Credentials', errors: [{ reason: 'authError' }] } });
    if (req.method() === 'GET' && url.pathname === '/drive/v3/files') {
      const q = url.searchParams.get('q') || '';
      const kind = /value='folder'/.test(q) ? 'folder' : /value='backup'/.test(q) ? 'backup' : '';
      const list = files.filter((f) => f.appProperties?.[APP_KEY] === kind).sort((a, b) => b.createdTime.localeCompare(a.createdTime));
      return json(200, { files: list.map(({ content, parents, ...f }) => f) });
    }
    if (req.method() === 'POST' && url.pathname === '/drive/v3/files') {
      const meta = JSON.parse(req.postData() || '{}');
      const f = { ...meta, id: id(), createdTime: new Date(Date.now() + n * 1000).toISOString() };
      files.push(f);
      return json(200, { id: f.id });
    }
    if (req.method() === 'POST' && url.pathname === '/upload/drive/v3/files' && url.searchParams.get('uploadType') === 'multipart') {
      const boundary = /boundary=([^;]+)/.exec(req.headers()['content-type'] || '')?.[1];
      const parts = (req.postDataBuffer() || Buffer.alloc(0)).toString('utf8').split(`--${boundary}`).slice(1, -1).map((p) => p.replace(/^\r\n/, '').replace(/\r\n$/, ''));
      const [metaPart, bodyPart] = parts.map((p) => p.slice(p.indexOf('\r\n\r\n') + 4));
      const meta = JSON.parse(metaPart);
      const f = { ...meta, id: id(), createdTime: new Date(Date.now() + n * 1000).toISOString(), size: String(Buffer.byteLength(bodyPart)), content: bodyPart };
      files.push(f);
      const { content, parents, ...out } = f;
      return json(200, out);
    }
    const m = /^\/drive\/v3\/files\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
    if (req.method() === 'GET' && m && url.searchParams.get('alt') === 'media') {
      const f = files.find((x) => x.id === m[1]);
      if (!f) return json(404, { error: { code: 404, errors: [{ reason: 'notFound' }] } });
      return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: f.content });
    }
    return json(400, { error: { code: 400, message: `흉내에 없는 요청 ${req.method()} ${url.pathname}` } });
  }
  return { files, seen, handle, set401(v) { force401 = v; } };
}

async function openWithFakeGoogle(browser, srv, { viewport = { width: 1366, height: 820 }, clientId = 'test-client.apps.googleusercontent.com', mobile = false } = {}) {
  const context = await browser.newContext(mobile ? { viewport, isMobile: true, hasTouch: true } : { viewport });
  const drive = fakeDrive();
  await context.route(`${srv.base}/drive-config.js`, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: `export const GOOGLE_CLIENT_ID = ${JSON.stringify(clientId)};\n` }));
  await context.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_GIS }));
  await context.route('https://www.googleapis.com/**', drive.handle);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(srv.base, { waitUntil: 'networkidle' });
  return { context, page, drive, errors };
}

const openHub = async (page) => {
  await page.evaluate(() => document.querySelector('#btnProjectHub').click());
  await page.waitForSelector('#hubBody .backup-bar');
};

test('브라우저: ☁ 구글 드라이브 — 연결 → 저장 → 목록 → 불러오기가 한 창에서 이어지고, 열쇠는 저장 공간에 남지 않는다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    await srv.api('POST', '/api/projects', { name: '실험 기록장' });
    const before = (await srv.api('GET', '/api/projects')).list;
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const { page, drive, errors } = await openWithFakeGoogle(browser, srv);
    await openHub(page);
    await page.click('#hubDrive');
    await page.waitForSelector('#driveSheet[open]');
    await page.waitForFunction(() => /아직 연결되지 않았어요/.test(document.querySelector('#dsStatus')?.textContent || ''));
    assert.match(await page.locator('#dsList').innerText(), /구글 계정을 연결하면/);
    assert.equal(await page.evaluate(() => window.__gisCfg?.client_id ?? null), null, '단추를 누르기 전에는 구글 창을 열지 않는다');

    // 저장을 누르면 먼저 계정을 묻고(가짜 구글이 바로 허락), 이어서 올린다
    await page.click('[data-ds="save"]');
    await page.waitForSelector('.ds-row.fresh');
    assert.deepEqual(await page.evaluate(() => window.__gisCfg), { client_id: 'test-client.apps.googleusercontent.com', scope: DRIVE_SCOPE });
    assert.match(await page.locator('#dsStatus').innerText(), /웹앱제작기 백업" 폴더에 저장했어요 \(앱 \d+개\)/);
    // 손대지 않은 빈 기본 앱(my-app)은 백업에 넣지 않는다 (불러오는 쪽에 "my-app 2" 가 늘던 것). 이름을 지어 준 앱은 비어 있어도 넣는다
    assert.deepEqual(before, ['my-app', '실험 기록장']);
    assert.match(await page.locator('.ds-row.fresh').innerText(), /앱 1개: .*실험 기록장/);
    const folder = drive.files.find((f) => f.appProperties?.[APP_KEY] === 'folder');
    const backup = drive.files.find((f) => f.appProperties?.[APP_KEY] === 'backup');
    assert.equal(folder.name, '웹앱제작기 백업');
    assert.equal(folder.mimeType, 'application/vnd.google-apps.folder');
    assert.deepEqual(backup.parents, [folder.id], '백업은 그 폴더 안에');
    assert.match(backup.name, /^웹앱제작기-백업-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
    const data = JSON.parse(backup.content);
    assert.equal(data.format, 'webapp-ide-backup');
    assert.deepEqual(data.apps.map((a) => a.name), ['실험 기록장']);
    assert.ok(drive.seen.every((s) => s.auth === `Bearer ${TOKEN}`), '드라이브 요청마다 열쇠를 붙인다');
    // 열쇠는 메모리에만: 이 기기 저장 공간·서버 설정에 없다
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    assert.ok(!stored.includes(TOKEN), '열쇠가 이 기기 저장 공간에 남지 않는다');
    assert.ok(!JSON.stringify(await srv.api('GET', '/api/settings')).includes(TOKEN));
    // 마지막 백업 날짜도 기억 (웹판 안내 줄)
    assert.ok(await page.evaluate(() => Number(localStorage.getItem('webapp-ide-last-backup')) > 0));

    // 불러오기: 그 자리에서 한 번 더 묻고 → 새 이름으로 들어온다 → 🗂 목록이 다시 그려진다
    await page.click('.ds-row.fresh [data-ds="restore"]');
    await page.waitForSelector('.ds-confirm');
    assert.match(await page.locator('.ds-confirm').innerText(), /지금 있는 앱은 그대로 두고/);
    await page.click('.ds-confirm [data-ds="restore-yes"]');
    await page.waitForFunction(() => /불러왔어요/.test(document.querySelector('#dsStatus')?.textContent || ''));
    const after = (await srv.api('GET', '/api/projects')).list;
    assert.ok(after.includes('실험 기록장 2'), `같은 이름은 "이름 2"로: ${after.join(', ')}`);
    assert.deepEqual(after, ['my-app', '실험 기록장', '실험 기록장 2'], '"my-app 2" 는 생기지 않는다');
    await page.click('[data-ds="close"]');
    await page.waitForFunction(() => /실험 기록장 2/.test(document.querySelector('#hubBody')?.textContent || ''));

    // 다시 열면 구글에 다시 묻지 않고 목록부터
    const asked = await page.evaluate(() => window.__gisAsked);
    await page.click('#hubDrive');
    await page.waitForFunction(() => document.querySelectorAll('#dsList .ds-row').length === 1 && /연결됐어요/.test(document.querySelector('#dsStatus')?.textContent || ''));
    assert.equal(await page.evaluate(() => window.__gisAsked), asked);
    // 연결 끊기 → 구글에 열쇠를 돌려주고 목록을 비운다
    await page.click('[data-ds="disconnect"]');
    assert.equal(await page.evaluate(() => window.__revoked), TOKEN);
    assert.match(await page.locator('#dsList').innerText(), /구글 계정을 연결하면/);
    assert.ok(await page.locator('[data-ds="connect"]').isVisible());
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.stop();
  }
});

test('브라우저: ☁ 구글 드라이브 — 구글 창을 닫거나 연결이 끝나면 쉬운 말로 알리고, 다시 누르면 된다 · 휴대폰도 가운데에 뜨고 제목을 끌어 옮긴다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    await srv.api('POST', '/api/projects', { name: '실험 기록장' }); // 저장할 앱 (손대지 않은 빈 기본 앱만 있으면 "아직 만든 앱이 없어요")
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    // 클라이언트 ID 가 비면 단추 자체가 없다 (지금 저장소의 기본값)
    {
      const { page, context } = await openWithFakeGoogle(browser, srv, { clientId: '' });
      await openHub(page);
      assert.equal(await page.locator('#hubDrive').count(), 0);
      assert.ok(await page.locator('#hubBackupAll').isVisible(), '💾 파일로 저장은 그대로');
      await context.close();
    }
    const { page, drive, errors } = await openWithFakeGoogle(browser, srv, { viewport: { width: 390, height: 844 }, mobile: true });
    await openHub(page);
    await page.click('#hubDrive');
    await page.waitForFunction(() => /아직 연결되지 않았어요/.test(document.querySelector('#dsStatus')?.textContent || ''));
    // 휴대폰: 화면 가운데에 뜨는 창(아래에 붙지 않음, 주인 말 2026-12-16), 손가락으로 누르기 좋은 큰 단추
    const box = await page.locator('#driveSheet').boundingBox();
    assert.ok(Math.abs(box.y + box.height / 2 - 844 / 2) <= 3, `세로 가운데 (${box.y}+${box.height})`);
    assert.ok(Math.abs(box.x + box.width / 2 - 390 / 2) <= 3, `가로 가운데 (${box.x}+${box.width})`);
    assert.ok(box.y + box.height < 844 - 8, '아래에 붙지 않는다');
    assert.ok(box.width >= 360 && box.width <= 390, '휴대폰 너비에 맞게');
    assert.ok((await page.locator('[data-ds="save"]').boundingBox()).height >= 44);
    // 제목을 손가락으로 끌면 창이 따라온다
    const h = await page.locator('#driveSheet h3').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', h.x + 40, h.y + h.height / 2);
    for (let i = 1; i <= 5; i++) await touch('touchMove', h.x + 40, h.y + h.height / 2 - i * 20);
    await touch('touchEnd');
    const up = await page.locator('#driveSheet').boundingBox();
    assert.ok(box.y > 20 && Math.abs(up.y - Math.max(0, box.y - 100)) <= 3, `제목을 끌어 위로 옮겼다 (화면 위 끝까지만, ${Math.round(box.y)} → ${Math.round(up.y)})`);

    // 사람이 구글 창을 닫음
    await page.evaluate(() => { window.__gisMode = 'closed'; });
    await page.click('[data-ds="connect"]');
    await page.waitForFunction(() => document.querySelector('#dsStatus')?.classList.contains('err'));
    assert.match(await page.locator('#dsStatus').innerText(), /구글 창을 닫았어요/);
    assert.equal(drive.files.length, 0);
    // 다시 누르면 된다
    await page.evaluate(() => { window.__gisMode = 'ok'; });
    await page.click('[data-ds="connect"]');
    await page.waitForFunction(() => /연결됐어요/.test(document.querySelector('#dsStatus')?.textContent || ''));
    assert.match(await page.locator('#dsList').innerText(), /아직 드라이브에 저장한 백업이 없어요/);

    // 구글 쪽에서 열쇠가 끝남 → 쉬운 말 + [구글 계정 연결]이 다시 보인다
    drive.set401(true);
    await page.click('[data-ds="save"]');
    await page.waitForFunction(() => document.querySelector('#dsStatus')?.classList.contains('err'));
    assert.match(await page.locator('#dsStatus').innerText(), /구글 계정 연결이 끝났어요/);
    assert.ok(await page.locator('[data-ds="connect"]').isVisible());
    drive.set401(false);
    await page.click('[data-ds="save"]');
    await page.waitForSelector('.ds-row.fresh');
    // 바깥(어두운 곳)을 누르면 닫힌다
    await page.mouse.click(195, 20);
    await page.waitForFunction(() => !document.querySelector('#driveSheet').open);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.stop();
  }
});
