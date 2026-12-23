// 🧑‍🏫 교실 모드: 학생 기기는 AI 를 직접 부르지 않고 선생님 컴퓨터(lib/class-relay.js)에 질문만 보낸다.
// 수업 코드·한도·잠금·저절로 꺼짐, 그리고 진짜 브라우저의 💬 AI 채팅 모듈이 그 길로 답을 받는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { makeCode, codeToIp, showCode, normCode, lanAddresses, checkAsk, redact, startClassRelay, LIMITS, CLASS_PORT } from '../lib/class-relay.js';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsCss, skillsPromptSection } from '../public/skills.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

// 브라우저를 실제로 띄울 수 있을 때만 화면 시험을 한다 (꾸러미만 있고 브라우저가 없으면 건너뜀)
const chromium = await findChromium();

const start = (over = {}) => startClassRelay({ ask: async ({ messages }) => '답: ' + messages.at(-1).content, address: '192.168.0.7', host: '127.0.0.1', port: 0, ...over });
const post = (r, body) => fetch(`http://127.0.0.1:${r.port}/class/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const q = (r, text, more = {}) => ({ code: r.code, device: 'dev1', messages: [{ role: 'user', content: text }], ...more });

test('수업 코드: 주소가 코드에 들어 있고, 헷갈리는 글자가 없고, 켤 때마다 달라진다', () => {
  for (const ip of ['192.168.0.7', '10.0.0.1', '172.16.254.255', '255.255.255.255', '0.0.0.0']) {
    const c = makeCode(ip);
    assert.equal(c.length, 13);
    assert.doesNotMatch(c, /[01ILO]/);
    assert.equal(codeToIp(c), ip);
    assert.equal(codeToIp(showCode(c).toLowerCase()), ip, '줄표·소문자로 넣어도 됨');
  }
  assert.notEqual(makeCode('192.168.0.7'), makeCode('192.168.0.7'));
  assert.equal(codeToIp('ABCD'), null);
  assert.equal(codeToIp('ABCD-EFGH-JKM1O'), null);
  assert.equal(codeToIp('99999-9999-9999'), null, '너무 큰 값');
  assert.equal(normCode(' ab-cd '), 'ABCD');
  assert.throws(() => makeCode('1.2.3'));
});

test('앱 쪽 계산(💬 AI 채팅 모듈)이 같은 주소·포트를 낸다', () => {
  const src = fs.readFileSync(new URL('../public/modules/ai-chat.js', import.meta.url), 'utf8');
  assert.match(src, new RegExp(`CLASS_PORT = ${CLASS_PORT}\\b`));
  assert.match(src, /CLASS_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'/);
  assert.match(skillsPromptSection({ enabled: ['aiChat'] }), /선생님 컴퓨터/);
});

test('이 컴퓨터 주소: 안쪽 주소(192.168 → 10) 먼저, 이 컴퓨터 자신(127…)은 뺌', () => {
  const list = lanAddresses({ lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }], eth: [{ family: 'IPv4', internal: false, address: '8.8.8.8' }, { family: 'IPv4', internal: false, address: '10.1.2.3' }], wifi: [{ family: 'IPv6', internal: false, address: 'fe80::1' }, { family: 4, internal: false, address: '192.168.1.20' }] });
  assert.deepEqual(list.map((a) => a.address), ['192.168.1.20', '10.1.2.3', '8.8.8.8']);
});

test('받은 글 다듬기: 한도·역할·빈 질문', () => {
  assert.ok(checkAsk({}).error);
  assert.ok(checkAsk({ messages: [{ role: 'assistant', content: '안녕' }] }).error);
  const v = checkAsk({ system: 'x'.repeat(99999), who: '3모둠\n<b>', device: 'a b!c', messages: Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'system', content: 'm'.repeat(20000) })).concat({ role: 'user', content: '끝' }) }).value;
  assert.equal(v.system.length, LIMITS.systemChars);
  assert.equal(v.messages.length, LIMITS.messages);
  assert.ok(v.messages.every((m) => m.content.length <= LIMITS.messageChars && (m.role === 'user' || m.role === 'assistant')));
  assert.equal(v.device, 'abc');
  assert.doesNotMatch(v.who, /[<>\n]/);
  assert.equal(redact('키 sk-ant-abcdefghijklmnop 와 ABCDEFGHJKMNP', 'ABCDEFGHJKMNP'), '키 [숨김] 와 [숨김]');
});

test('중계: 맞는 코드만 답하고, 다른 주소는 없고, 기록이 남고, 끄면 닫힌다', async () => {
  const seen = [];
  const r = await start({ ask: async (a) => { seen.push(a); return '답입니다 sk-ant-abcdefghijklmnop'; } });
  try {
    assert.equal(codeToIp(r.code), '192.168.0.7');
    const hello = await fetch(`http://127.0.0.1:${r.port}/class/hello?code=${r.code}`);
    assert.equal(hello.status, 200);
    assert.equal(hello.headers.get('access-control-allow-origin'), '*');
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/hello?code=AAAA`)).status, 401);
    const pre = await fetch(`http://127.0.0.1:${r.port}/class/ask`, { method: 'OPTIONS' });
    assert.equal(pre.headers.get('access-control-allow-private-network'), 'true');
    const res = await post(r, q(r, '빛의 속력은?', { system: '짧게', who: '3모둠' }));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).text, '답입니다 [숨김]');
    assert.deepEqual(seen[0].messages, [{ role: 'user', content: '빛의 속력은?' }]);
    assert.equal(seen[0].system, '짧게');
    assert.equal((await post(r, { ...q(r, 'x'), code: 'WRONGCODE2222' })).status, 401);
    assert.equal(seen.length, 1, '틀린 코드는 AI 를 부르지 않음');
    assert.equal((await post(r, { code: r.code, messages: [] })).status, 400);
    for (const p of ['/', '/api/settings', '/api/class-relay', '/v1/ask']) assert.equal((await fetch(`http://127.0.0.1:${r.port}${p}?code=${r.code}`)).status, 404, p);
    const big = await post(r, q(r, 'x'.repeat(LIMITS.bodyBytes + 10))).then((x) => x.status).catch(() => 413);
    assert.equal(big, 413);
    assert.deepEqual(r.log().map((l) => [l.who, l.ask, l.ok]), [['3모둠', '빛의 속력은?', true]]);
    assert.equal(r.stats().devices, 1);
  } finally { r.close(); }
  await assert.rejects(fetch(`http://127.0.0.1:${r.port}/class/hello?code=${r.code}`));
});

test('중계: AI 가 실패하면 학생에게는 사정을 숨기고, 1분 횟수 한도, 틀린 코드 잠금, 시간 지나면 꺼짐', async () => {
  let t = 1000;
  let fail = true;
  const r = await start({ now: () => t, hours: 1, ask: async () => { if (fail) throw new Error('API 키 sk-ant-abcdefghijklmnop 한도 초과'); return 'ok'; } });
  try {
    const bad = await post(r, q(r, '질문'));
    assert.equal(bad.status, 502);
    assert.doesNotMatch(JSON.stringify(await bad.json()), /sk-ant|한도 초과/);
    assert.match(r.log()[0].error, /한도 초과/);
    assert.doesNotMatch(r.log()[0].error, /sk-ant-a/);
    fail = false;
    for (let i = 1; i < LIMITS.perMinute; i++) assert.equal((await post(r, q(r, '질문' + i))).status, 200);
    assert.equal((await post(r, q(r, '너무 빨라요'))).status, 429);
    assert.equal((await post(r, q(r, '다른 기기', { device: 'dev2' }))).status, 200, '기기마다 따로 셈');
    t += 61000;
    assert.equal((await post(r, q(r, '1분 뒤'))).status, 200);
    for (let i = 0; i < LIMITS.badCodes; i++) assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/hello?code=BAD${i}`)).status, 401);
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/hello?code=${r.code}`)).status, 429, '맞는 코드도 잠긴 동안은 막힘');
    t += LIMITS.lockMs + 1;
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/hello?code=${r.code}`)).status, 200);
    t = r.until + 1;
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/class/hello?code=${r.code}`).then((x) => x.status)), 503);
    assert.equal(r.closed, true);
  } finally { r.close(); }
});

// 수업 현장 검증(2026-12-23): 지난 수업 코드가 남은 기기가 같은 코드로 몇 초마다 물어 스스로 "틀린 코드 10번" 잠금에 걸렸고,
// 그 5분 동안 맞는 새 코드도 통하지 않았다. 같은 틀린 코드를 되풀이하는 것은 한 번으로 세고, 서로 다른 틀린 코드(맞히려는 시도)만 센다
test('중계: 같은 틀린 코드를 되풀이해도 잠기지 않고, 서로 다른 틀린 코드 10개는 잠긴다', async () => {
  let t = 1000;
  const r = await start({ now: () => t });
  const hello = (code) => fetch(`http://127.0.0.1:${r.port}/class/hello?code=${code}`).then((x) => x.status);
  try {
    for (let i = 0; i < LIMITS.badCodes * 4; i++) assert.equal(await hello('ABCDEFGHJKMNP'), 401, '낡은 코드는 거절하되 잠그지 않음');
    assert.equal(await hello(r.code), 200, '맞는 새 코드는 바로 통함');
    // 붙임표·소문자만 다른 같은 코드도 한 가지로 센다
    for (let i = 0; i < 12; i++) assert.equal(await hello(i % 2 ? 'abcd-efgh-jkmnp' : 'ABCD-EFGH-JKMNP'), 401);
    assert.equal(await hello(r.code), 200);
    // 서로 다른 코드를 넣어 보는 것은 그대로 막는다 (앞에서 센 한 가지에 9가지를 더하면 10)
    for (let i = 0; i < LIMITS.badCodes - 1; i++) assert.equal(await hello('WRONG' + i), 401);
    assert.equal(await hello(r.code), 429, '잠긴 동안은 맞는 코드도 막힘');
    t += LIMITS.lockMs + 1;
    assert.equal(await hello(r.code), 200);
  } finally { r.close(); }
});

test('앱(진짜 브라우저): 🧑‍🏫 선생님 컴퓨터로 물으면 질문만 가고 답이 온다. 키는 어디에도 없다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const got = [];
  const r = await start({ ask: async (a) => { got.push(a); return '선생님 컴퓨터가 답했어요'; } });
  const skills = { enabled: ['aiChat'] };
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>교실 앱</title><style>${skillsCss(skills)} #chat{height:520px}</style></head><body><div id="chat"></div><script>${RUNTIME}\n${skillsRuntime(skills)}</script></body></html>`;
  // 앱은 이 컴퓨터의 작은 서버에서 연다 (학생은 파일로 열지만, 둘 다 브라우저가 '안쪽 주소'로 보는 곳이다)
  const web = http.createServer((q0, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${web.address().port}/`);
    assert.equal(await page.evaluate(() => app.ai.configured), false);
    // 연결 창: 처음 보기는 선생님 컴퓨터, 칸은 수업 코드 하나 (주소·모델 칸은 숨김)
    await page.evaluate(() => { app.ai.setup(); });
    await page.waitForSelector('dialog[open] input[name=key]');
    const seen = await page.evaluate(() => {
      const d = document.querySelector('dialog[open]');
      const shown = (n) => getComputedStyle(d.querySelector(`input[name=${n}]`).closest('label')).display !== 'none';
      return { on: d.querySelector('.ide-ai-seg button.on').textContent, key: d.querySelector('input[name=key]').closest('label').textContent, url: shown('url'), model: shown('model'), text: d.textContent };
    });
    assert.match(seen.on, /선생님 컴퓨터/);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('dialog[open] .ide-ai-seg')).display), 'none', '학생에게는 다른 AI 고르기가 안 보임');
    await page.click('dialog[open] .ide-ai-more');
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector('dialog[open] .ide-ai-seg')).display), 'none');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('dialog[open] .ide-ai-seg:not(.ide-ai-cli) button')].some((b) => /Gemini/.test(b.textContent))));
    assert.match(seen.key, /수업 코드/);
    assert.equal(seen.url, false);
    assert.equal(seen.model, false);
    assert.match(seen.text, /직접 부르지 않습니다/);
    await page.fill('dialog[open] input[name=key]', '틀린코드');
    await page.click('dialog[open] .ide-ai-chip:not(.ide-ai-more)');
    await page.waitForFunction(() => /올바르지 않습니다/.test(document.querySelector('dialog[open]').textContent));
    await page.evaluate(() => document.querySelector('dialog[open]').close('cancel'));
    // 시험에서는 선생님 컴퓨터가 이 컴퓨터(127.0.0.1)라 주소를 따로 적어 둔다. 실제로는 코드에서 주소가 나온다
    await page.evaluate(({ code, url }) => localStorage.setItem('__ideAi:교실 앱', JSON.stringify({ provider: 'teacher', key: code, url })), { code: r.code, url: `http://127.0.0.1:${r.port}` });
    assert.equal(await page.evaluate(() => app.ai.configured), true);
    const ans = await page.evaluate(() => app.ai.ask('마찰이 있으면 가속도가 왜 작아져요?', { role: '과학 실험 도우미', who: '2모둠' }));
    assert.equal(ans.text, '선생님 컴퓨터가 답했어요');
    assert.equal(got.length, 1);
    assert.match(got[0].system, /과학 실험 도우미/);
    assert.equal(got[0].who, '2모둠');
    assert.match(got[0].messages.at(-1).content, /마찰/);
    // 코드가 틀리면 쉬운 말로 알려 주고 다시 보내지 않는다
    await page.evaluate(({ url }) => localStorage.setItem('__ideAi:교실 앱', JSON.stringify({ provider: 'teacher', key: 'ABCDEFGHJKMNP', url })), { url: `http://127.0.0.1:${r.port}` });
    const bad = await page.evaluate(() => app.ai.ask('안녕').then((x) => x, (e) => ({ text: e.message })));
    assert.match(bad.text, /수업 코드가 바뀌었습니다.*새 코드/);
    assert.equal(got.length, 1);
    // 거절된 코드(지난 수업 코드)는 적어 두고 다시 쓰지 않는다: "연결 안 됨"으로 돌아가 새 코드를 묻고, 선생님 컴퓨터에 또 묻지 않는다
    assert.equal(await page.evaluate(() => app.ai.configured), false);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('__ideBoard:교실 앱')).stale), 'ABCDEFGHJKMNP');
    const again = await page.evaluate(() => app.ai.ask('안녕'));
    assert.equal(again.needsSetup, true);
    assert.match(again.text, /수업 코드를 넣어 주세요/);
    // 선생님이 끄면: 닿지 않는다는 안내
    r.close();
    await page.evaluate(({ code, url }) => localStorage.setItem('__ideAi:교실 앱', JSON.stringify({ provider: 'teacher', key: code, url })), { code: r.code, url: `http://127.0.0.1:${r.port}` });
    const off = await page.evaluate(() => app.ai.ask('안녕').then((x) => x, (e) => ({ text: e.message })));
    assert.match(off.text, /교실 모드를 켰는지/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    r.close();
    web.close();
  }
});

// ── 제작기 서버와 함께: 켜기 → 학생 질문 → 이 컴퓨터의 AI 설정으로 답 → 끄기 ──
async function mockAi() {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.url.endsWith('/models')) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'sim' }] })); }
      const j = JSON.parse(body || '{}');
      calls.push({ auth: req.headers.authorization, messages: j.messages });
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '마찰 때문에 작아져요.' }, finish_reason: 'stop' }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { server, calls, url: `http://127.0.0.1:${server.address().port}/v1` };
}

test('제작기 서버: 교실 모드를 켜면 학생 질문을 이 컴퓨터의 AI 설정으로 대신 묻고, 키는 학생 쪽으로 나가지 않는다', { skip: !lanAddresses().length && '이 컴퓨터에 랜 주소가 없음' }, async () => {
  const { spawn } = await import('node:child_process');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'class-relay-'));
  const port = await freePortPair();
  const base = `http://127.0.0.1:${port}`;
  const ai = await mockAi();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: process.cwd(), stdio: 'pipe', env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') } });
  const api = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json() };
  };
  try {
    for (let i = 0; i < 200; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
    await api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'teacher-secret-key', localModel: 'sim' });
    const off = (await api('GET', '/api/class-relay')).data;
    assert.equal(off.running, false);
    assert.equal(off.code, '');
    assert.equal(off.aiReady, true);
    assert.equal((await api('POST', '/api/class-relay', { action: 'start', address: '1.2.3.4' })).status, 400, '이 컴퓨터 주소가 아니면 거절');
    const on = (await api('POST', '/api/class-relay', { action: 'start' })).data;
    assert.equal(on.running, true);
    assert.match(on.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{5}$/);
    const addr = codeToIp(on.code);
    assert.equal(addr, on.address);
    const ask = (code) => fetch(`http://${addr}:${CLASS_PORT}/class/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, device: 'tab1', who: '1모둠', system: '과학 실험 도우미', messages: [{ role: 'user', content: '가속도가 왜 작아져요?' }] }) });
    assert.equal((await ask('AAAA-BBBB-CCCCC')).status, 401);
    assert.equal(ai.calls.length, 0);
    const res = await ask(on.code);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.match(text, /마찰 때문에/);
    assert.doesNotMatch(text, /teacher-secret-key/);
    assert.equal(ai.calls.length, 1);
    assert.equal(ai.calls[0].auth, 'Bearer teacher-secret-key', '키는 선생님 컴퓨터가 AI 에게만 보냄');
    assert.match(JSON.stringify(ai.calls[0].messages), /앱의 지침[\s\S]*과학 실험 도우미/);
    // 교실 쪽 서버로는 제작기 API 에 닿지 못한다
    assert.equal((await fetch(`http://${addr}:${CLASS_PORT}/api/settings`)).status, 404);
    // 제작기 본 서버는 여전히 이 컴퓨터 주소로만
    await assert.rejects(fetch(`http://${addr}:${port}/api/settings`));
    const st = (await api('GET', '/api/class-relay')).data;
    assert.equal(st.stats.asked, 1);
    assert.equal(st.log[0].who, '1모둠');
    assert.match(st.log[0].answer, /마찰 때문에/, '선생님 판에 AI 답도 보임');
    assert.deepEqual(st.boards, []);
    // 모둠이 낸 결과: 칠판 목록 → 칠판 하나 펼치기 → 끄기 전에 모두 받기
    const sub = await fetch(`http://${addr}:${CLASS_PORT}/class/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: on.code, device: 'tab1', who: '1모둠', board: 'reports', data: { 결론: '마찰이 클수록 가속도가 작다' } }) });
    assert.equal(sub.status, 200);
    assert.deepEqual((await api('GET', '/api/class-relay')).data.boards.map((b) => [b.name, b.count]), [['reports', 1]]);
    const one = (await api('GET', '/api/class-relay?board=reports')).data;
    assert.equal(one.items[0].data.결론, '마찰이 클수록 가속도가 작다');
    const full = (await api('GET', '/api/class-relay?all=1')).data;
    assert.equal(full.log.length, 1);
    assert.equal(full.results[0].items[0].who, '1모둠');
    // 수업 중에 선생님이 제작기에서 다른 프로젝트를 열어도 학생 질문에는 계속 답한다
    // (교실 모드를 켠 요청의 "그때 열려 있던 프로젝트" 를 학생 질문에 잘못 적용하지 않는다)
    assert.equal((await api('POST', '/api/projects', { name: '수업 중에 연 앱' })).status, 200);
    const res2 = await ask(on.code);
    assert.equal(res2.status, 200);
    assert.match(await res2.text(), /마찰 때문에/);
    assert.equal(ai.calls.length, 2);
    const stop = (await api('POST', '/api/class-relay', { action: 'stop' })).data;
    assert.equal(stop.running, false);
    await assert.rejects(ask(on.code));
  } finally {
    child.kill();
    ai.server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ── 센서 실험 수업 시뮬레이션(2026-12-15)에서 드러난 것: 연결된 기기 0대, 질문 잘림·앱 요청 섞임, 답 안 보임, 긴 글 끝 잘림 ──
test('중계: 코드를 넣고 [연결] 한 기기·칠판 화면도 세고, 학생 질문과 앱 평가 요청을 나누고, AI 답을 남긴다', async () => {
  const r = await start({ ask: async ({ messages }) => '답: ' + messages.at(-1).content.slice(-10) });
  const base = `http://127.0.0.1:${r.port}`;
  try {
    assert.equal(r.stats().devices, 0);
    assert.equal((await fetch(`${base}/class/hello?code=${r.code}&device=stu1`)).status, 200);
    assert.equal((await fetch(`${base}/class/hello?code=${r.code}&device=board1&role=board`)).status, 200);
    assert.equal((await fetch(`${base}/class/hello?code=${r.code}`)).status, 200, '기기 번호 없이 묻는 옛 앱도 됨');
    let s = r.stats();
    assert.equal(s.devices, 2, '질문·결과를 내기 전에도 연결한 기기를 셈 (기기 번호가 없는 옛 앱은 질문할 때 셈)');
    assert.equal(s.boardScreens, 1);
    // 칠판 화면은 결과를 읽을 때도 "보는 중" 으로 셈
    assert.equal((await fetch(`${base}/class/board?code=${r.code}&board=results&device=board2`)).status, 200);
    assert.equal(r.stats().boardScreens, 2);
    const long = '학생이 친 질문입니다. '.repeat(120);
    assert.equal((await post(r, q(r, long, { kind: 'chat', who: '1모둠', device: 'stu1' }))).status, 200);
    assert.equal((await post(r, q(r, '<자료>\n보고서 글\n</자료>\n점수를 매기세요', { kind: 'app', device: 'stu1' }))).status, 200);
    assert.equal((await post(r, q(r, '옛 앱 질문', { device: 'stu1' }))).status, 200);
    s = r.stats();
    assert.equal(s.asked, 3);
    assert.equal(s.chat, 2, '종류 없는 옛 앱 질문은 학생 질문으로');
    assert.equal(s.app, 1);
    const log = r.log();
    assert.equal(log[0].kind, 'chat');
    assert.ok(log[0].ask.length > 1000, '160자에서 자르지 않음');
    assert.match(log[0].ask, /…\(뒤 생략\)$/, '너무 길면 줄였다고 표시');
    assert.match(log[0].answer, /^답: /, 'AI 답이 남음');
    assert.equal(log[1].kind, 'app');
    assert.equal(log[1].ask, '점수를 매기세요', '앱이 붙인 자료 묶음은 빼고 보여 줌');
  } finally { r.close(); }
});

test('중계: 너무 긴 대화 글은 끝이 아니라 가운데를 줄인다 (</자료> 닫는 표시와 끝의 질문이 남게)', () => {
  const text = '<자료>\n' + '가'.repeat(LIMITS.messageChars + 500) + '\n</자료>\n이 보고서를 평가해 주세요';
  const v = checkAsk({ messages: [{ role: 'user', content: text }] }).value;
  const got = v.messages[0].content;
  assert.ok(got.length <= LIMITS.messageChars);
  assert.match(got, /<\/자료>\n이 보고서를 평가해 주세요$/);
  assert.match(got, /…\(가운데 \d+자 줄임\)…/);
});

test('중계: 선생님 판에 칠판 목록·낸 결과를 기기 번호 없이 준다', async () => {
  const r = await start();
  const base = `http://127.0.0.1:${r.port}`;
  const submit = (device, who, board, data) => fetch(`${base}/class/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: r.code, device, who, board, data }) });
  try {
    assert.equal((await submit('d1', '1모둠', 'results', { 평균: 2.01 })).status, 200);
    assert.equal((await submit('d2', '2모둠', 'reports', { 결론: '길이가 길수록\n주기가 길다' })).status, 200);
    assert.deepEqual(r.boards().map((b) => [b.name, b.count]), [['reports', 1], ['results', 1]]);
    const items = r.boardItems('reports');
    assert.equal(items[0].who, '2모둠');
    assert.equal(items[0].data.결론, '길이가 길수록\n주기가 길다');
    assert.doesNotMatch(JSON.stringify(items), /d2|127\.0\.0\.1/, '기기 번호·주소는 빼고');
    assert.deepEqual(r.boardItems('없는칠판'), []);
  } finally { r.close(); }
});
