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

    // 학생 1: 수업 코드가 없으면 아래에서 창이 올라온다. 틀린 코드는 안내, 맞는 코드는 연결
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
    assert.deepEqual(rows[0], ['시각', '칠판', '이름', '기기', '자료']);
    assert.equal(rows.length, 5);
    const items = await tv.evaluate(() => app.board.read('results'));
    assert.deepEqual(items.map((i) => [i.who, i.data.평균]).sort(), [['1모둠', 1.5], ['2모둠', 2]], '기기마다 마지막에 낸 것');
    // 시트에서는 지울 수 없어 이 화면에서만 감춘다
    const out = await tv.evaluate((id) => app.board.remove('results', id), items.find((i) => i.who === '2모둠').id);
    assert.equal(out.onlyHere, true);
    assert.deepEqual((await tv.evaluate(() => app.board.read('results'))).map((i) => i.who), ['1모둠']);
    assert.equal(await tv.evaluate(() => app.get('sheet')), undefined, '조용히 읽기: 앱의 시트 상태를 건드리지 않음');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); web.close(); sheet.close(); }
});
