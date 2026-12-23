// 📋 칠판에 모으기: 모둠이 낸 결과를 선생님 컴퓨터(교실 모드)가 받아 두고 전자칠판 화면에 돌려준다.
// 중계 서버의 새 주소(/class/submit · /class/board)와, 진짜 브라우저의 app.board 가 그 길과 구글 시트 길로 모으는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startClassRelay, checkSubmit, LIMITS } from '../lib/class-relay.js';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsCss, skillsPromptSection } from '../public/skills.js';
import { MODULES } from '../public/modules/index.js';
import { recommendModules } from '../public/guide.js';
import { findChromium } from './fixtures/browser.js';

const chromium = await findChromium();

const start = (over = {}) => startClassRelay({ ask: async () => '답', address: '192.168.0.7', host: '127.0.0.1', port: 0, ...over });
const post = (r, path, body) => fetch(`http://127.0.0.1:${r.port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const board = (r, name, code = r.code) => fetch(`http://127.0.0.1:${r.port}/class/board?code=${code}&board=${name}`);

test('낸 결과 다듬기: 칠판 이름·빈 자료·너무 큰 자료', () => {
  assert.ok(checkSubmit({ board: 'results', data: { a: 1 } }).value);
  assert.match(checkSubmit({ board: '../x', data: 1 }).error, /칠판 이름/);
  assert.match(checkSubmit({ board: 'Results', data: 1 }).error, /칠판 이름/);
  assert.match(checkSubmit({ board: 'results' }).error, /비어/);
  assert.match(checkSubmit({ board: 'results', data: 'x'.repeat(LIMITS.dataBytes + 1) }).error, /너무 큽니다/);
  const v = checkSubmit({ board: 'results', data: [1, 2], who: '1모둠<b>\n', device: 'ab/../c d' }).value;
  assert.equal(v.who, '1모둠 b');
  assert.equal(v.device, 'abcd');
});

test('중계: 맞는 코드로 낸 결과만 모이고, 같은 기기가 다시 내면 바뀌고, 기기 번호는 돌려주지 않는다', async () => {
  const r = await start();
  try {
    assert.equal((await post(r, '/class/submit', { code: 'AAAA-AAAA-AAAAA', board: 'results', data: 1 })).status, 401);
    assert.equal((await board(r, 'results', 'AAAAAAAAAAAAA')).status, 401);
    assert.equal((await post(r, '/class/submit', { code: r.code, board: 'x y', data: 1 })).status, 400);
    assert.deepEqual(await (await board(r, 'results')).json().then((j) => j.items), []);

    const a = await (await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', who: '1모둠', board: 'results', data: { 평균: 3.2 } })).json();
    assert.deepEqual(a, { ok: true, count: 1 });
    await post(r, '/class/submit', { code: r.code, device: 'devbbbb2', who: '2모둠', board: 'results', data: { 평균: 4.1 } });
    await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', who: '1모둠', board: 'results', data: { 평균: 3.5 } });
    await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', who: '1모둠', board: 'other', data: 7 });

    const got = await (await board(r, 'results')).json();
    assert.equal(got.items.length, 2, '기기마다 하나');
    assert.deepEqual(got.items.map((i) => [i.who, i.data.평균]).sort(), [['1모둠', 3.5], ['2모둠', 4.1]]);
    assert.ok(got.rev >= 3);
    assert.doesNotMatch(JSON.stringify(got), /devaaaa1|127\.0\.0\.1/, '낸 기기를 알아볼 값은 없음');
    assert.equal(r.stats().results, 3);

    // 지우기 (시험에서는 모두 이 컴퓨터에서 보낸 것)
    const id = got.items.find((i) => i.who === '2모둠').id;
    assert.equal((await post(r, '/class/board', { code: 'AAAAAAAAAAAAA', board: 'results', remove: id })).status, 401);
    assert.deepEqual(await (await post(r, '/class/board', { code: r.code, board: 'results', remove: id })).json(), { ok: true, count: 1 });
    assert.deepEqual(await (await post(r, '/class/board', { code: r.code, board: 'results', clear: true })).json(), { ok: true, count: 0 });
    assert.equal((await (await board(r, 'results')).json()).items.length, 0);
    assert.equal((await (await board(r, 'other')).json()).items.length, 1, '다른 칠판은 그대로');
    // 여전히 다른 주소는 없다
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/api/settings`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/log`)).status, 404);
  } finally { r.close(); }
});

test('중계: 지우기는 선생님 컴퓨터에서 보낸 것만, 칠판·결과 수 한도', async () => {
  // 선생님 컴퓨터 주소가 192.168.0.7 인데 요청은 다른 주소(시험에서는 ::1 이 아닌 127.0.0.2)에서 온 것처럼
  const r = await start({ host: '0.0.0.0' });
  try {
    await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', board: 'results', data: 1 });
    const res = await new Promise((resolve, reject) => {
      const body = JSON.stringify({ code: r.code, board: 'results', clear: true });
      const q = http.request({ host: '127.0.0.1', port: r.port, localAddress: '127.0.0.2', path: '/class/board', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (s) => { s.resume(); s.on('end', () => resolve(s.statusCode)); });
      q.on('error', reject); q.end(body);
    }).catch(() => null);
    if (res !== null) {
      assert.equal(res, 403, '학생 기기에서는 지울 수 없음');
      assert.equal((await (await board(r, 'results')).json()).items.length, 1);
    }
    for (let i = 0; i < LIMITS.boards - 1; i++) assert.equal((await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', board: 'b' + i, data: 1 })).status, 200);
    assert.equal((await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', board: 'onemore', data: 1 })).status, 429);
  } finally { r.close(); }
});

// 수업 현장 검증(2026-12-23): 교실 모드를 켠 채 다른 앱으로 수업을 이어 가니, 칠판 이름(results·reports)이 같은 두 앱의 결과가 섞였다
test('중계: 앱마다 따로 모은다 — 이름 없이 낸 것(예전에 내보낸 앱)은 함께 보이고, 선생님 판은 앱 이름을 안다', async () => {
  const r = await start();
  const read = (app) => fetch(`http://127.0.0.1:${r.port}/class/board?code=${r.code}&board=results${app === undefined ? '' : '&app=' + encodeURIComponent(app)}`).then((x) => x.json());
  try {
    await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', who: '진자 1모둠', board: 'results', app: '진자의 주기 실험', data: { g: 9.72 } });
    await post(r, '/class/submit', { code: r.code, device: 'devaaaa1', who: '식는 물 1모둠', board: 'results', app: '식는 물 온도 실험', data: { k: 0.237 } });
    await post(r, '/class/submit', { code: r.code, device: 'devbbbb2', who: '예전 앱 모둠', board: 'results', data: { 평균: 1 } });
    assert.deepEqual((await read('진자의 주기 실험')).items.map((i) => i.who).sort(), ['예전 앱 모둠', '진자 1모둠'], '다른 앱 결과는 안 보임');
    assert.deepEqual((await read('식는 물 온도 실험')).items.map((i) => i.who).sort(), ['식는 물 1모둠', '예전 앱 모둠']);
    assert.equal((await read()).items.length, 3, '앱 이름을 안 보내는 예전 앱의 칠판은 예전처럼 모두 봄');
    assert.equal((await read('없는 앱')).items.length, 1);
    // 같은 기기가 두 앱에 낸 것은 서로 바꾸지 않는다
    assert.equal(r.stats().results, 3);
    // 선생님 판: 앱 이름과 함께 (이름 없이 낸 것은 '')
    assert.deepEqual(r.boards().map((b) => [b.app, b.name, b.count]), [['', 'results', 1], ['식는 물 온도 실험', 'results', 1], ['진자의 주기 실험', 'results', 1]]);
    assert.deepEqual(r.boardItems('results', '진자의 주기 실험').map((i) => i.who), ['진자 1모둠']);
    assert.equal(r.boardItems('results').length, 3);
    // 새 반 시작(비우기)은 그 앱에 보이는 것만
    await post(r, '/class/board', { code: r.code, board: 'results', app: '진자의 주기 실험', clear: true });
    assert.deepEqual((await read()).items.map((i) => i.who), ['식는 물 1모둠']);
    // 앱 이름은 짧게 다듬는다
    assert.equal(checkSubmit({ board: 'results', data: 1, app: '  여러\n줄  ' + 'ㄱ'.repeat(200) }).value.app.length, LIMITS.appChars);
    assert.equal(checkSubmit({ board: 'results', data: 1 }).value.app, '');
  } finally { r.close(); }
});

test('모듈: 목록에 있고, 사용법이 AI 에게 가고, 길잡이의 전자칠판 보기가 켠다', () => {
  const m = MODULES.find((x) => x.id === 'classBoard');
  assert.ok(m);
  assert.match(m.runtime, /if \(A\.board\) return;/);
  assert.match(m.runtime, /CLASS_PORT = 47816\b/);
  assert.match(m.runtime, /CLASS_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'/);
  const guide = skillsPromptSection({ enabled: ['classBoard'] });
  assert.match(guide, /app\.board\.send\('results'/);
  assert.match(guide, /app\.board\.watch\('results'/);
  assert.match(guide, /textContent/);
  assert.ok(recommendModules({ kind: 'lab', answers: { use: ['tablet', 'board'] } }).includes('classBoard'));
  assert.ok(!recommendModules({ kind: 'lab', answers: { use: ['tablet'] } }).includes('classBoard'));
});

const appHtml = (skills) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>모둠 앱</title><style>${skillsCss(skills)}</style></head><body><ul id="list"></ul><script>${RUNTIME}\n${skillsRuntime(skills)}</script></body></html>`;

test('앱(진짜 브라우저): 학생 둘이 내면 칠판 화면에 모이고, 고쳐 내면 바뀌고, 끊기면 보관했다가 다시 보낸다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  let r = await start();
  const port = r.port;
  const html = appHtml({ enabled: ['classBoard'] });
  const web = http.createServer((q0, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const errors = [];
    const open = async () => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${web.address().port}/`);
      return page;
    };
    const [s1, s2, tv] = [await open(), await open(), await open()];
    const url = `http://127.0.0.1:${port}`;

    // 학생 1: 수업 코드가 없으면 화면 가운데 창이 뜬다. 틀린 코드는 안내, 맞는 코드는 연결
    assert.equal(await s1.evaluate(() => app.board.via()), '');
    const sending = s1.evaluate(() => app.board.send('results', { 평균: 3.2 }, { who: '1모둠' }).then((x) => x, (e) => ({ error: e.message })));
    await s1.waitForSelector('dialog.ide-board-dlg[open] input');
    await s1.fill('dialog.ide-board-dlg input', 'ABCD');
    await s1.click('dialog.ide-board-dlg button.primary');
    await s1.waitForFunction(() => /올바르지 않아요/.test(document.querySelector('dialog.ide-board-dlg .ide-board-msg').textContent));
    // 시험에서는 선생님 컴퓨터가 이 컴퓨터라 주소를 따로 적어 둔다 (실제로는 코드에서 주소가 나온다)
    await s1.evaluate(({ code, url }) => { app.board.config({ code, url }); document.querySelector('dialog.ide-board-dlg [data-b=cancel]').click(); }, { code: r.code, url });
    assert.deepEqual(await sending, { sent: true, via: 'teacher' });

    // 학생 2: 💬 AI 채팅에 넣어 둔 수업 코드를 그대로 쓴다 (다시 묻지 않음)
    await s2.evaluate(({ code, url }) => localStorage.setItem('__ideAi:모둠 앱', JSON.stringify({ provider: 'teacher', key: code, url })), { code: r.code, url });
    assert.equal(await s2.evaluate(() => app.board.via()), 'teacher');
    assert.deepEqual(await s2.evaluate(() => app.board.send('results', { 평균: 4.1 }, { who: '<img src=x onerror=alert(1)>' })), { sent: true, via: 'teacher' });

    // 전자칠판: watch 가 몇 초마다 읽어 그린다
    await tv.evaluate(({ code, url }) => {
      app.board.config({ code, url });
      window.seen = [];
      app.board.watch('results', (items) => {
        window.seen.push(items.length);
        const ul = document.getElementById('list'); ul.textContent = '';
        for (const it of items) { const li = document.createElement('li'); li.dataset.id = it.id; li.textContent = it.who + ': ' + it.data.평균; ul.appendChild(li); }
      }, { every: 1500 });
    }, { code: r.code, url });
    await tv.waitForFunction(() => document.querySelectorAll('#list li').length === 2);
    assert.match(await tv.textContent('#list'), /1모둠: 3\.2/);

    // 고쳐 내면 그 모둠 줄이 바뀐다
    await s1.evaluate(() => app.board.send('results', { 평균: 3.9 }, { who: '1모둠' }));
    await tv.waitForFunction(() => /1모둠: 3\.9/.test(document.getElementById('list').textContent));
    assert.equal(await tv.evaluate(() => document.querySelectorAll('#list li').length), 2);

    // 잘못 낸 모둠 지우기 (선생님 컴퓨터에서 연 화면)
    await tv.evaluate(() => app.board.remove('results', [...document.querySelectorAll('#list li')].find((li) => /img/.test(li.textContent)).dataset.id));
    await tv.waitForFunction(() => document.querySelectorAll('#list li').length === 1);

    // 교실 모드가 꺼져 있으면 이 기기에 보관하고, 다시 켜지면 보낸다
    r.close();
    await new Promise((ok) => setTimeout(ok, 200));
    const kept = await s2.evaluate(() => app.board.send('results', { 평균: 5.5 }, { who: '2모둠' }));
    assert.equal(kept.sent, false);
    assert.equal(kept.queued, true);
    assert.equal(await s2.evaluate(() => app.outbox.count('board')), 1);
    r = await start({ port });
    await s2.evaluate(({ code, url }) => localStorage.setItem('__ideAi:모둠 앱', JSON.stringify({ provider: 'teacher', key: code, url })), { code: r.code, url });
    await s2.evaluate(() => app.outbox.retry('board'));
    await s2.waitForFunction(() => app.outbox.count('board') === 0);
    assert.deepEqual((await (await board(r, 'results')).json()).items.map((i) => [i.who, i.data.평균]), [['2모둠', 5.5]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); web.close(); r.close(); }
});

test('앱(진짜 브라우저): 수업 코드가 없고 구글 시트가 연결돼 있으면 시트로 모은다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  // 가짜 시트: 앱에 든 연결 코드(doPost 줄 더하기 · doGet 모두 읽기)와 같은 약속
  const rows = [];
  const sheet = http.createServer((q, res) => {
    const head = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
    if (q.method === 'POST') {
      let s = ''; q.on('data', (c) => { s += c; });
      q.on('end', () => { const b = JSON.parse(s); if (b.header && !rows.length) rows.push(b.header); rows.push(...b.rows); res.writeHead(200, head); res.end(JSON.stringify({ ok: true, added: b.rows.length })); });
    } else { res.writeHead(200, head); res.end(JSON.stringify({ ok: true, rows })); }
  });
  await new Promise((ok) => sheet.listen(0, '127.0.0.1', ok));
  const skills = { enabled: ['classBoard', 'sheets'] };
  const writeUrl = `http://127.0.0.1:${sheet.address().port}/exec`;
  const html = appHtml(skills);
  const web = http.createServer((q0, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const errors = [];
    const open = async () => { const page = await (await browser.newContext()).newPage(); page.on('pageerror', (e) => errors.push(e.message)); await page.goto(`http://127.0.0.1:${web.address().port}/`); return page; };
    const [s1, s2, tv] = [await open(), await open(), await open()];
    assert.equal(await s1.evaluate(() => app.board.via()), '', '시트를 연결하기 전에는 길이 없음');
    // 선생님이 앱 화면에서 시트를 연결한 것처럼 (진짜 주소는 구글 것만 받으므로 시험에서는 설정으로 넣는다)
    for (const p of [s1, s2, tv]) await p.evaluate((u) => { app.sheets.config({ writeUrl: u }); }, writeUrl);
    assert.equal(await s1.evaluate(() => app.board.via()), 'sheets');
    assert.deepEqual(await s1.evaluate(() => app.board.send('results', { 평균: 1 }, { who: '1모둠' })), { sent: true, via: 'sheets' });
    await s2.evaluate(() => app.board.send('results', { 평균: 2 }, { who: '2모둠' }));
    await s1.evaluate(() => app.board.send('results', { 평균: 1.5 }, { who: '1모둠' }));
    await s1.evaluate(() => app.board.send('other', { 평균: 9 }, { who: '1모둠' }));
    // 앞 다섯 칸은 앱이 다시 읽는 칸(이미 쓰던 시트·예전에 내보낸 앱과 같은 차례), 뒤 세 칸은 선생님이 시트에서 읽으라고 붙인 칸
    assert.deepEqual(rows[0], ['시각', '칠판', '이름', '기기', '자료', '낸 때', '앱', '내용']);
    assert.equal(rows.length, 5);
    assert.deepEqual(rows[1].slice(1, 3), ['results', '1모둠']);
    assert.equal(JSON.parse(rows[1][4]).평균, 1, '자료 칸은 앱이 다시 읽는 모양 그대로');
    assert.equal(rows[1][6], '모둠 앱');
    assert.equal(rows[1][7], '평균: 1', '내용 칸은 사람이 읽는 글');
    assert.doesNotMatch(String(rows[1][5]), /T\d\d:\d\d:\d\d\.\d+Z$/, '낸 때는 기계 시각(UTC)이 아니라 이 기기 시각 글');
    const items = await tv.evaluate(() => app.board.read('results'));
    assert.deepEqual(items.map((i) => [i.who, i.data.평균]).sort(), [['1모둠', 1.5], ['2모둠', 2]], '기기마다 마지막에 낸 것');
    // 시트에서는 지울 수 없어 이 화면에서만 감춘다
    const out = await tv.evaluate((id) => app.board.remove('results', id), items.find((i) => i.who === '2모둠').id);
    assert.equal(out.onlyHere, true);
    assert.deepEqual((await tv.evaluate(() => app.board.read('results'))).map((i) => i.who), ['1모둠']);
    assert.equal(await tv.evaluate(() => app.get('sheet')), undefined, '조용히 읽기: 앱의 시트 상태를 건드리지 않음');
    // 지난 수업 코드가 남아 있다가 걸러진 기기(낡은 코드 표시) + 시트 연결: 말없이 시트로만 가지 않게 연결 줄에 알리고, 낼 때 한 번 새 코드를 묻는다
    assert.equal(await s2.evaluate(() => app.board.statusText()), '🟩 구글 시트로 모으는 중');
    await s2.evaluate(() => { localStorage.setItem('__ideBoard:모둠 앱', JSON.stringify({ stale: 'UWNNPWFHQWDDQ' })); });
    assert.match(await s2.evaluate(() => app.board.statusText()), /구글 시트로 모으는 중 · ⚠ 수업 코드가 바뀌었어요/);
    const sending = s2.evaluate(() => app.board.send('results', { 평균: 3 }, { who: '2모둠' }));
    const dlg = s2.locator('dialog.ide-board-dlg');
    await dlg.waitFor();
    assert.match(await dlg.locator('.ide-board-msg').innerText(), /수업 코드가 바뀌었어요.*닫으면 구글 시트로 보내요/);
    await dlg.locator('[data-b=cancel]').click();
    assert.deepEqual(await sending, { sent: true, via: 'sheets' }, '닫으면 시트로 보낸다');
    assert.deepEqual(await s2.evaluate(() => app.board.send('results', { 평균: 4 }, { who: '2모둠' })), { sent: true, via: 'sheets' }, '두 번째부터는 묻지 않는다');
    assert.equal(await s2.locator('dialog.ide-board-dlg').count(), 0);
    // 시트에 닿지 못할 때: 몇 초마다 다시 읽다 실패해도 영어 오류 글("Failed to fetch")이나 'sheets:error' 가 학생 화면으로 가지 않는다
    await tv.evaluate(() => {
      window.__errs = []; window.__sheetErrs = [];
      app.on('board:error', (e) => window.__errs.push(e.message));
      app.on('sheets:error', (e) => window.__sheetErrs.push(e.message));
    });
    sheet.closeAllConnections();
    await new Promise((ok) => sheet.close(ok));
    await tv.evaluate(() => { app.board.watch('results', () => {}); });
    await tv.waitForFunction(() => window.__errs.length > 0, null, { timeout: 15000 });
    const seen = await tv.evaluate(() => ({ errs: window.__errs, sheetErrs: window.__sheetErrs }));
    assert.match(seen.errs[0], /구글 시트에 닿지 못했어요/);
    assert.doesNotMatch(seen.errs.join(' '), /Failed to fetch|시트 불러오기/);
    assert.deepEqual(seen.sheetErrs, [], '조용히 읽기는 sheets:error 를 내지 않는다');
    const kept = await tv.evaluate(() => app.board.send('results', { 평균: 5 }, { who: '3모둠' }));
    assert.equal(kept.queued, true, '닿지 못하면 이 기기에 보관한다');
    assert.deepEqual(await tv.evaluate(() => window.__sheetErrs), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); web.close(); sheet.close(); }
});

// 센서 실험 수업 시뮬레이션(2026-12-15): 칠판에서 코드를 넣고 [연결] 해도 창만 닫혀 됐는지 몰랐고, AI 연결에 같은 코드를 또 넣어야 했고,
// AI 를 연결해도 "⚙ AI 연결하기" 단추가 남았고, 답이 오면 보고서 칸에 쓰던 자리가 AI 질문 칸으로 넘어갔다
test('앱(진짜 브라우저): 칠판에 코드를 넣으면 "연결됐어요"·코드 크게 보기, 같은 코드로 AI 도 연결, 답이 와도 쓰던 칸을 빼앗지 않음', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  let release = null;
  let hold = true; // 첫 질문(채팅)만 붙잡아 두었다가 답한다 (그사이 보고서 칸에 쓰기)
  const r = await start({ ask: async ({ messages }) => { if (!hold) return '{"score": 8}'; await new Promise((ok) => { release = ok; }); return '답: ' + messages.at(-1).content.slice(-6); } });
  const skills = { enabled: ['classBoard', 'aiChat'] };
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>모둠 앱</title><style>${skillsCss(skills)} #chat{height:420px}</style></head><body><textarea id="report"></textarea><div id="chat"></div><script>${RUNTIME}\n${skillsRuntime(skills)}</script></body></html>`;
  const web = http.createServer((q0, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${web.address().port}/`);
    await page.evaluate(() => {
      window.events = [];
      for (const n of ['ai:ready', 'board:ready']) app.on(n, () => window.events.push(n));
      app.ai.mount('#chat', { title: '도우미' });
    });
    assert.equal(await page.evaluate(() => app.ai.configured), false);
    assert.equal(await page.locator('#chat .ide-ai-setup').count(), 1, '연결 전에는 ⚙ AI 연결하기 단추');
    assert.match(await page.textContent('#chat .ide-ai-privacy'), /개인적인 것은 적지 마세요/);
    assert.equal(await page.evaluate(() => app.board.code), '');
    // 칠판 화면처럼 결과를 계속 보는 중에 코드를 넣는다 (시험에서는 선생님 컴퓨터가 이 컴퓨터라 같은 주소의 포트를 적어 둠)
    // (주소를 따로 적어 두는 것은 코드가 같을 때만 남으므로, 코드도 함께 적어 두고 창을 연다 — 창에는 그 코드가 미리 들어 있다)
    await page.evaluate(({ code, url }) => { localStorage.setItem('__ideBoard:모둠 앱', JSON.stringify({ code, url })); app.board.watch('results', () => {}); app.board.setup(); }, { code: r.code, url: `http://127.0.0.1:${r.port}` });
    await page.waitForSelector('dialog.ide-board-dlg[open] input');
    assert.equal(await page.inputValue('dialog.ide-board-dlg input'), r.code.replace(/(.{4})(.{4})(.{0,5})/, '$1-$2-$3'));
    await page.click('dialog.ide-board-dlg button.primary');
    await page.waitForFunction(() => /연결됐어요/.test(document.querySelector('dialog.ide-board-dlg .ide-board-msg')?.textContent || ''));
    await page.waitForFunction(() => !document.querySelector('dialog.ide-board-dlg'), null, { timeout: 5000 });
    assert.equal(r.stats().boardScreens, 1, '칠판 화면으로 셈');
    assert.match(await page.evaluate(() => app.board.code), /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{5}$/);
    // 같은 코드로 💬 AI 도 연결된다 (두 번 넣지 않음), 앱은 ai:ready 를 받고 채팅 창의 ⚙ 단추는 사라진다
    assert.equal(await page.evaluate(() => app.ai.configured), true);
    await page.waitForFunction(() => window.events.includes('ai:ready') && window.events.includes('board:ready'));
    await page.waitForFunction(() => !document.querySelector('#chat .ide-ai-setup'));
    assert.match(await page.textContent('#chat .ide-ai-list'), /연결되었습니다/);
    // 수업 코드 크게 보기
    await page.evaluate(() => app.board.showCode());
    await page.waitForSelector('dialog.ide-board-big[open]');
    assert.equal((await page.textContent('dialog.ide-board-big .ide-board-big-code')).trim(), await page.evaluate(() => app.board.code));
    await page.click('dialog.ide-board-big button');
    // 채팅으로 묻고, 기다리는 동안 보고서 칸에 쓴다 → 답이 와도 보고서 칸에 그대로 (학생이 친 질문은 'chat' 으로 선생님 판에)
    await page.fill('#chat textarea', '주기는 왜 바뀌어요?');
    await page.click('#chat .ide-ai-send');
    await page.waitForFunction(() => document.querySelector('#chat .ide-ai-msg.typing'));
    await page.click('#report');
    await page.keyboard.type('결론: ');
    for (let i = 0; i < 50 && !release; i++) await new Promise((ok) => setTimeout(ok, 50));
    release();
    await page.waitForFunction(() => !document.querySelector('#chat .ide-ai-msg.typing'));
    await page.keyboard.type('길이가 길수록');
    assert.equal(await page.inputValue('#report'), '결론: 길이가 길수록');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'report');
    assert.equal(r.log().at(-1).kind, 'chat');
    assert.match(r.log().at(-1).answer, /^답: /);
    // 화면 없이 묻는 평가 요청은 'app', 긴 학생 글은 끝이 아니라 가운데를 줄여 닫는 표시가 남는다
    hold = false;
    const inputCheck = await page.evaluate(() => app.ai.ask('<자료>\n' + '학생 글 '.repeat(2500) + '\n</자료>\n위 보고서를 평가하세요', { json: { score: 'number' } }).then((x) => x.checks.find((c) => c.id === 'input')));
    assert.equal(inputCheck.status, 'fixed');
    const last = r.log().at(-1);
    assert.equal(last.kind, 'app');
    assert.equal(last.ask, '위 보고서를 평가하세요');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); web.close(); r.close(); }
});

// 수업 현장 검증(2026-12-23): 지난 수업 코드가 남은 기기 — 화면은 "🟢 연결됨"(낡은 코드), 앱이 낡은 코드로 몇 초마다 물어 스스로 잠기고,
// 맞는 새 코드를 넣어도 "5분 뒤 다시"만 나왔다. 여러 칸이 같은 칠판을 따로 읽어 1분 읽기 한도에도 닿았다.
test('앱(진짜 브라우저): 지난 수업 코드가 남아 있으면 한 번만 물어보고 멈춰 새 코드를 묻는다 · 같은 칠판을 여러 칸이 봐도 한 줄로 읽는다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const r = await start();
  // 선생님 컴퓨터 앞에 세는 문: 어떤 길로 몇 번 왔는지 (학생 기기가 낡은 코드로 계속 묻는지 보려고)
  const hits = [];
  const gate = http.createServer((q, res) => {
    const chunks = [];
    q.on('data', (c) => chunks.push(c));
    q.on('end', async () => {
      const u = new URL(q.url, 'http://x');
      const bodyText = Buffer.concat(chunks).toString('utf8');
      let code = u.searchParams.get('code') || '';
      try { code = code || JSON.parse(bodyText || '{}').code || ''; } catch { /* 본문 없음 */ }
      if (q.method !== 'OPTIONS') hits.push({ path: u.pathname, code, app: u.searchParams.get('app') });
      const out = await fetch(`http://127.0.0.1:${r.port}${q.url}`, { method: q.method, headers: { 'Content-Type': 'application/json' }, ...(q.method === 'POST' ? { body: bodyText } : {}) });
      res.writeHead(out.status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' });
      res.end(await out.text());
    });
  });
  await new Promise((ok) => gate.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${gate.address().port}`;
  const skills = { enabled: ['classBoard', 'aiChat'] };
  const html = appHtml(skills);
  const web = http.createServer((q0, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  const OLD = 'ABCDEFGHJKMNP';
  try {
    const errors = [];
    const ctx = await browser.newContext();
    // 지난 수업에 넣은 코드가 칠판 쪽과 AI 쪽에 모두 남아 있는 기기
    await ctx.addInitScript(({ old, url }) => {
      if (!localStorage.getItem('__seeded')) {
        localStorage.setItem('__seeded', '1');
        localStorage.setItem('__ideBoard:모둠 앱', JSON.stringify({ code: old, url }));
        localStorage.setItem('__ideAi:모둠 앱', JSON.stringify({ provider: 'teacher', key: old, url }));
      }
      window.addEventListener('DOMContentLoaded', () => {});
    }, { old: OLD, url });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${web.address().port}/`);
    // 칸 세 개가 같은 칠판을 본다 (모둠 비교·진행판·결과 표)
    await page.evaluate(() => {
      window.seen = [0, 0, 0];
      window.errs = [];
      window.ready = [];
      app.on('board:error', (e) => window.errs.push(e.message));
      app.on('board:ready', (e) => window.ready.push(e.state));
      for (let i = 0; i < 3; i++) app.board.watch('results', (items) => { window.seen[i] = items.length + 1; }, { every: 1500 });
    });
    await page.waitForFunction(() => app.board.state === 'stale');
    await new Promise((ok) => setTimeout(ok, 3500));
    const oldHits = hits.filter((h) => h.code === OLD).length;
    assert.ok(oldHits >= 1 && oldHits <= 2, `낡은 코드로는 한두 번만 묻고 멈춤 (실제 ${oldHits}번)`);
    assert.equal(await page.evaluate(() => app.board.code), '', '낡은 코드를 "연결됨"으로 보여 주지 않음');
    assert.match(await page.evaluate(() => app.board.statusText()), /수업 코드가 바뀌었어요/);
    assert.match((await page.evaluate(() => window.errs)).join(' '), /수업 코드가 바뀌었어요/);
    assert.equal(await page.evaluate(() => app.ai.configured), false, 'AI 쪽도 같은 낡은 코드는 쓰지 않음');
    // 내기를 누르면 새 코드를 묻는 창이 뜨고(까닭 한 줄), 맞는 코드를 넣으면 바로 보내진다
    const sending = page.evaluate(() => app.board.send('results', { 평균: 3.2 }, { who: '1모둠' }).then((x) => x, (e) => ({ error: e.message })));
    await page.waitForSelector('dialog.ide-board-dlg[open] input');
    assert.match(await page.textContent('dialog.ide-board-dlg .ide-board-msg'), /수업 코드가 바뀌었어요/);
    assert.equal(await page.inputValue('dialog.ide-board-dlg input'), '', '낡은 코드를 미리 채워 두지 않음');
    // 주소는 코드에서 나오므로(192.168.0.7) 시험에서는 닿지 않는다 → "닿지 못했어요" 뒤 한 번 더 누르면 저장해 둠.
    // 여기서는 선생님 컴퓨터가 이 컴퓨터라, 창을 닫고 시험용 주소와 함께 넣는다
    await page.evaluate(({ code, url }) => { app.board.config({ code, url }); document.querySelector('dialog.ide-board-dlg [data-b=cancel]').click(); }, { code: r.code, url });
    assert.deepEqual(await sending, { sent: true, via: 'teacher' });
    await page.waitForFunction(() => app.board.state === 'connected');
    assert.match(await page.evaluate(() => app.board.statusText()), /^🟢 연결됨 · 수업 코드 /);
    await page.waitForFunction(() => window.seen.every((n) => n === 2), null, { timeout: 8000 });
    assert.deepEqual((await page.evaluate(() => window.ready)).slice(-1), ['connected']);
    // 세 칸이 봐도 읽기는 한 줄: 4초 동안 1.5초마다 한 번꼴 (칸마다 따로면 3배)
    const before = hits.filter((h) => h.path === '/class/board').length;
    await new Promise((ok) => setTimeout(ok, 4000));
    const reads = hits.filter((h) => h.path === '/class/board').length - before;
    assert.ok(reads >= 2 && reads <= 4, `읽기는 한 줄로 묶임 (4초에 ${reads}번)`);
    assert.ok(hits.filter((h) => h.path === '/class/board').every((h) => h.app === '모둠 앱'), '앱 이름을 함께 보냄');
    // 중계는 이 기기를 잠그지 않았다
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/hello?code=${r.code}`)).status, 200);

    // 새로 고쳐도 낡은 코드로 다시 묻지 않는다
    const n0 = hits.filter((h) => h.code === OLD).length;
    await page.reload();
    await page.waitForFunction(() => app.board.state === 'connected');
    assert.equal(hits.filter((h) => h.code === OLD).length, n0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); web.close(); gate.close(); r.close(); }
});

test('앱(진짜 브라우저): 코드 창 — 닿지 않으면 한 번 더 눌러 저장해 두고, 넣었는데 연결이 안 된 것과 안 넣은 것을 가려 말한다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const html = appHtml({ enabled: ['classBoard', 'aiChat'] });
  const web = http.createServer((q0, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const page = await (await browser.newContext()).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // 수업 코드에서 나오는 주소(192.168.0.7:47816)로 가는 요청은 닿지 않는 것으로 (교실 모드가 꺼져 있을 때처럼)
    await page.route('http://192.168.0.7:47816/**', (route) => route.abort('connectionrefused'));
    await page.goto(`http://127.0.0.1:${web.address().port}/`);
    // 안 넣고 닫으면: "넣지 않아"
    let sending = page.evaluate(() => app.board.send('results', { 평균: 1 }, { who: '1모둠' }).then((x) => x, (e) => ({ error: e.message })));
    await page.waitForSelector('dialog.ide-board-dlg[open] input');
    await page.click('dialog.ide-board-dlg [data-b=cancel]');
    assert.match((await sending).error, /수업 코드를 넣지 않아/);
    // 넣었는데 닿지 않아 닫으면: "연결하지 못해"
    const code = (await start({ port: 0 }).then((r) => { r.close(); return r.code; }));
    sending = page.evaluate(() => app.board.send('results', { 평균: 1 }, { who: '1모둠' }).then((x) => x, (e) => ({ error: e.message })));
    await page.waitForSelector('dialog.ide-board-dlg[open] input');
    await page.fill('dialog.ide-board-dlg input', code);
    await page.click('dialog.ide-board-dlg button.primary');
    await page.waitForFunction(() => /닿지 못했어요/.test(document.querySelector('dialog.ide-board-dlg .ide-board-msg').textContent));
    assert.match(await page.textContent('dialog.ide-board-dlg .ide-board-msg'), /한 번 더 누르세요/);
    await page.click('dialog.ide-board-dlg [data-b=cancel]');
    assert.match((await sending).error, /연결하지 못해 내지 못했어요/);
    assert.equal(await page.evaluate(() => app.board.code), '', '확인하지 못한 코드는 저장하지 않음');
    // 한 번 더 누르면 그 코드로 저장해 두고, 낸 것은 이 기기에 보관 (연결되면 저절로 보냄)
    sending = page.evaluate(() => app.board.send('results', { 평균: 1 }, { who: '1모둠' }).then((x) => x, (e) => ({ error: e.message })));
    await page.waitForSelector('dialog.ide-board-dlg[open] input');
    await page.fill('dialog.ide-board-dlg input', code);
    await page.click('dialog.ide-board-dlg button.primary');
    await page.waitForFunction(() => /한 번 더 누르세요/.test(document.querySelector('dialog.ide-board-dlg .ide-board-msg').textContent));
    await page.click('dialog.ide-board-dlg button.primary');
    const kept = await sending;
    assert.equal(kept.queued, true);
    assert.equal(await page.evaluate(() => app.board.state), 'saved');
    assert.match(await page.evaluate(() => app.board.statusText()), /선생님 컴퓨터를 찾는 중/);
    assert.equal(await page.evaluate(() => app.board.pending('results')), 1);
    assert.equal(await page.evaluate(() => app.board.pending('reports')), 0);
    // 💬 AI 의 [연결 지우기]는 칠판 쪽 코드도 함께 지운다
    await page.evaluate(() => { app.ai.setup(); });
    await page.waitForSelector('dialog.ide-ai-dlg[open]');
    await page.click('dialog.ide-ai-dlg button[value=clear]');
    await page.waitForFunction(() => app.board.state === 'none');
    assert.equal(await page.evaluate(() => app.board.code), '');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); web.close(); }
});
