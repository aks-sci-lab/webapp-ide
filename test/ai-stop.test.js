// ⏹ 멈춤 시험: 화면에서 멈춤을 누르면 AI 호출도 멈추고 아무것도 저장하지 않는지,
// 연결만 끊긴 것(와이파이 끊김·화면 잠듦·창 닫기)은 멈춤이 아니라서 끝까지 해서 저장하는지,
// AI 가 답하는 사이 다른 프로젝트가 열리면 그 답을 엉뚱한 프로젝트에 저장하지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import * as cli from '../lib/cli.js';
import * as gemini from '../lib/gemini.js';
import { generate as claudeGenerate } from '../lib/ai.js';
import * as local from '../lib/local.js';
import { freePortPair } from './fixtures/free-port.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const REPLY = ['```html', '<p id="made">AI 가 만든 글</p>', '```', '```css', ':scope { padding: 4px; }', '```', '```js', 'root.querySelector("#made").title = "ok";', '```'].join('\n');

// 천천히 답하는 OpenAI 호환 모의 서버. 답을 다 보내기 전에 상대가 끊었는지 센다
// pick(본문) 이 { text, delayMs } 를 주면 그 요청만 그렇게 답한다 (예: 나눠 주기는 바로, 검토는 천천히)
function startSlowAi(delayMs, pick = () => null) {
  const st = { started: 0, finished: 0, cutShort: 0 };
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
    let body = '';
    for await (const c of req) body += c;
    const how = pick(body) || {};
    st.started++;
    let done = false;
    res.on('close', () => { if (!done) st.cutShort++; });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: '만드는 중입니다.\n' } }] }));
    await sleep(how.delayMs ?? delayMs);
    if (res.destroyed) return;
    res.write(sse({ choices: [{ delta: { content: how.text ?? REPLY }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.write('data: [DONE]\n\n');
    done = true;
    st.finished++;
    res.end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, st, url: `http://127.0.0.1:${server.address().port}/v1` })));
}

const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await sleep(40); }
  return false;
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('OpenAI 호환 제공자: 멈춤 신호가 오면 받던 답을 끊는다', async () => {
  const ai = await startSlowAi(3000);
  try {
    const stop = new AbortController();
    const got = [];
    const run = (async () => { for await (const ev of local.generate({ baseUrl: ai.url, apiKey: 'k', model: 'm', prompt: 'p', system: 's', signal: stop.signal })) got.push(ev.type); })();
    assert.ok(await until(() => got.includes('delta')));
    stop.abort();
    await assert.rejects(run);
    assert.ok(!got.includes('final'));
    assert.ok(await until(() => ai.st.cutShort === 1), 'AI 서버 쪽 연결도 끊겼다');
    // 받는 쪽이 중간에 그만두어도(신호 없이) 연결을 끊는다
    const it = local.generate({ baseUrl: ai.url, apiKey: 'k', model: 'm', prompt: 'p', system: 's' });
    assert.equal((await it.next()).value.type, 'delta');
    await it.return();
    assert.ok(await until(() => ai.st.cutShort === 2));
  } finally {
    ai.server.closeAllConnections?.();
    ai.server.close();
  }
});

test('Gemini 제공자: 멈춤 신호가 오면 기다리던 요청·받던 답을 끊고 다른 모델로 넘어가지 않는다', async (t) => {
  const enc = new TextEncoder();
  const first = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '만드는 중' }] } }] })}\n\n`;
  const calls = [];
  let cancelled = 0;
  let mode = 'wait-headers';
  // 진짜 fetch 처럼: 신호가 꺼지면 기다리던 요청은 실패하고, 받던 답(본문)도 끊긴다
  t.mock.method(globalThis, 'fetch', (url, init) => {
    calls.push(String(url));
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      if (mode === 'wait-headers') return;
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode(first));
          init.signal.addEventListener('abort', () => { try { c.error(new Error('aborted')); } catch {} }, { once: true });
        },
        cancel() { cancelled++; },
      });
      resolve(new Response(body, { status: 200 }));
    });
  });
  const opts = { apiKey: 'k', model: 'gemini-sim', prompt: 'p', system: 's' };

  // ① 답을 기다리는 중에 멈춤 → 다시 묻거나 다른 모델로 넘어가지 않고 바로 끝난다
  const stop1 = new AbortController();
  const waiting = gemini.generate({ ...opts, signal: stop1.signal }).next();
  await sleep(30);
  stop1.abort();
  await assert.rejects(waiting);
  assert.equal(calls.length, 1, '한 번만 불렀다');

  // ② 답을 받는 중에 멈춤 → 받던 답을 끊는다
  mode = 'stream';
  const stop2 = new AbortController();
  const it = gemini.generate({ ...opts, signal: stop2.signal });
  assert.deepEqual((await it.next()).value, { type: 'delta', text: '만드는 중' });
  stop2.abort();
  await assert.rejects(it.next());
  assert.equal(calls.length, 2);

  // ③ 받는 쪽이 중간에 그만두어도(신호 없이) 받던 답을 놓아 준다
  const it3 = gemini.generate(opts);
  assert.equal((await it3.next()).value.type, 'delta');
  await it3.return();
  assert.ok(await until(() => cancelled >= 1), '받던 답을 끊었다');
});

test('Claude 제공자: 멈춤 신호가 오거나 받는 쪽이 그만두면 받던 답을 끊는다 (쓰지 않을 답에 돈을 쓰지 않게)', async (t) => {
  // Anthropic 모양으로 천천히 답하는 모의 서버: 첫 글자만 보내고 기다린다
  const st = { started: 0, cutShort: 0 };
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) { res.writeHead(404); return res.end(); }
    for await (const _ of req) { /* 본문 버림 */ }
    st.started++;
    res.on('close', () => { if (!res.writableEnded) st.cutShort++; });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(ev('message_start', { message: { id: 'msg_sim', type: 'message', role: 'assistant', model: 'sim', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } } }));
    res.write(ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }));
    res.write(ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: '만드는 중' } }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const before = process.env.ANTHROPIC_BASE_URL;
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(() => {
    if (before === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = before;
    server.closeAllConnections?.();
    server.close();
  });
  const opts = { apiKey: 'sk-ant-sim', model: 'claude-sonnet-5-5', prompt: 'p', system: 's' };

  const stop = new AbortController();
  const it = claudeGenerate({ ...opts, signal: stop.signal });
  assert.deepEqual((await it.next()).value, { type: 'delta', text: '만드는 중' });
  stop.abort();
  await assert.rejects(it.next());
  assert.ok(await until(() => st.cutShort === 1), '멈추면 AI 쪽 연결이 끊긴다');
  assert.equal(st.started, 1, '멈춘 뒤 다시 묻지 않는다');

  const it2 = claudeGenerate(opts);
  assert.equal((await it2.next()).value.type, 'delta');
  await it2.return();
  assert.ok(await until(() => st.cutShort === 2), '받는 쪽이 그만두어도 연결이 끊긴다');
});

test('CLI 제공자: 멈춤 신호가 오거나 받는 쪽이 그만두면 CLI 를 끝낸다 (혼자 남아 한도를 쓰지 않게)', async () => {
  // 자기 번호(pid)를 말하고 오래 기다리는 가짜 CLI
  const slow = { command: process.execPath, args: ['-e', 'process.stdin.resume(); console.log(process.pid); setTimeout(() => {}, 60000);'], ownCommand: true };
  const pidOf = (text) => Number(String(text).trim());

  const stop = new AbortController();
  const it = cli.generate({ invocation: slow, prompt: 'p', system: '', signal: stop.signal });
  const first = await it.next();
  const pid = pidOf(first.value.text);
  assert.ok(pid > 0 && alive(pid));
  stop.abort();
  await assert.rejects(it.next(), /멈췄습니다/);
  assert.ok(await until(() => !alive(pid)), '멈춘 뒤 CLI 가 끝났다');

  const it2 = cli.generate({ invocation: slow, prompt: 'p', system: '' });
  const pid2 = pidOf((await it2.next()).value.text);
  assert.ok(alive(pid2));
  await it2.return(); // 받는 쪽이 그만둠 (예: 검사에서 오류가 나 빠져나감)
  assert.ok(await until(() => !alive(pid2)), '받는 쪽이 그만둔 뒤 CLI 가 끝났다');

  // 이미 멈춘 신호면 CLI 를 띄우지도 않는다
  const dead = new AbortController();
  dead.abort();
  await assert.rejects(cli.generate({ invocation: slow, prompt: 'p', system: '', signal: dead.signal }).next(), /부르지 않았습니다/);

  // 긴 프롬프트를 다 넘기기 전에 멈춰도 (입력을 읽지 않는 CLI) 쓰기 오류로 제작기가 꺼지지 않는다
  const deaf = { command: process.execPath, args: ['-e', 'console.log(process.pid); setTimeout(() => {}, 60000);'], ownCommand: true };
  const stop3 = new AbortController();
  const it3 = cli.generate({ invocation: deaf, prompt: '가'.repeat(2 * 1024 * 1024), system: '', signal: stop3.signal });
  const pid3 = pidOf((await it3.next()).value.text);
  stop3.abort();
  await assert.rejects(it3.next(), /멈췄습니다/);
  assert.ok(await until(() => !alive(pid3)), '긴 프롬프트를 받던 CLI 도 끝났다');
  await sleep(300); // 쓰기 오류는 조금 뒤에 온다. 여기서 시험 프로그램이 꺼지지 않으면 통과
});

test('CLI 끝내기: 윈도우에서는 그 아래 프로그램까지 함께 끝낸다 (.cmd 로 띄운 CLI 가 남지 않게)', () => {
  const calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args]); };
  const child = (over = {}) => ({ pid: 4321, exitCode: null, killed: [], kill(sig) { this.killed.push(sig); }, ...over });

  const win = child();
  cli.endCli(win, { platform: 'win32', run });
  assert.deepEqual(calls, [['taskkill', '/pid', '4321', '/T', '/F']]);
  assert.deepEqual(win.killed, [], '윈도우에서는 taskkill 하나로 끝낸다');

  const mac = child();
  cli.endCli(mac, { platform: 'darwin', run });
  assert.deepEqual(mac.killed, ['SIGTERM']);
  assert.equal(calls.length, 1, '다른 운영체제에서는 taskkill 을 부르지 않는다');

  const gone = child({ exitCode: 0 });
  cli.endCli(gone, { platform: 'win32', run });
  cli.endCli(null, { platform: 'win32', run });
  assert.equal(calls.length, 1, '이미 끝난 것은 건드리지 않는다');

  // taskkill 을 부르지 못하면 보통 방법으로 끝낸다
  const fallback = child();
  cli.endCli(fallback, { platform: 'win32', run: () => { throw new Error('없음'); } });
  assert.deepEqual(fallback.killed, ['SIGTERM']);
});

async function waitForServer(baseUrl) {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${baseUrl}/api/settings`)).ok) return; } catch {}
    await sleep(150);
  }
  throw new Error('시험용 서버가 켜지지 않았습니다');
}

test('서버: 칸을 만드는 중에 멈춤을 누르면 AI 호출이 끊기고 저장되지 않는다 · 연결만 끊기면 끝까지 해서 저장한다 · 그 사이 다른 프로젝트가 열려도 섞이지 않는다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-stop-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  // 나눠 주기(④)는 AI 를 두 번 부른다: 칸마다 지시 쓰기(바로 답함) → 그 계획 검토(천천히 답함)
  const DIST = JSON.stringify({ summary: '나눔', prompts: [{ region: 'aa', prompt: '알파 전용 지시 AA' }, { region: 'ab', prompt: '알파 전용 지시 AB' }], checklist: [] });
  const ai = await startSlowAi(1200, (body) => {
    if (body.includes('계획 검토자')) return { text: '{"ok":true,"problems":[],"fixes":[]}' };
    if (body.includes('리드 개발자')) return { text: DIST, delayMs: 50 };
    return null;
  });
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    assert.equal(res.ok, true, `${method} ${p} (${res.status}): ${JSON.stringify(data)}`);
    return data;
  };
  const region = (id) => ({ id, title: id, x: 0, y: 0, w: 12, h: 6 });
  const viewHtml = (name, id) => fs.readFile(path.join(tmp, 'projects', name, 'regions', id, 'view.html'), 'utf8').catch(() => null);
  // stopId = 화면이 멈출 수 있는 요청에 붙이는 멈춤 이름표 (public/project-guard.js 가 붙이는 것과 같은 머리글)
  const generate = (id, request, signal, stopId) => fetch(`${baseUrl}/api/regions/${id}/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(stopId ? { 'X-IDE-Stop': stopId } : {}) }, body: JSON.stringify({ request }), signal });
  // 화면의 멈춤 단추가 하는 일: 기다리기를 그만두고(signal) 서버에 멈춤 이름표를 알린다
  const pressStop = async (ctrl, stopId) => { ctrl.abort(); return call('POST', '/api/stop', { id: stopId }); };
  try {
    await waitForServer(baseUrl);
    await call('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'k', localModel: 'm', logging: true });
    await call('POST', '/api/projects', { name: 'beta' });
    await call('POST', '/api/projects', { name: 'alpha' });
    await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')), regions: [region('aa'), { ...region('ab'), y: 6 }] });

    // 1) 멈춤: 사람이 멈춤을 누르면 서버도 AI 호출을 끊고 저장하지 않는다
    const stop = new AbortController();
    const first = generate('aa', '글 하나 보여 줘', stop.signal, 'stop-test-0001').then(async (r) => { for await (const _ of r.body) { /* 흘려보냄 */ } return 'done'; }).catch((e) => e.name);
    assert.ok(await until(() => ai.st.started === 1));
    await sleep(150);
    assert.equal((await pressStop(stop, 'stop-test-0001')).stopped, 1, '멈출 요청 하나를 찾아 멈췄다');
    assert.equal(await first, 'AbortError');
    assert.ok(await until(() => ai.st.cutShort === 1), '서버가 AI 쪽 연결을 끊었다 (예전에는 끝까지 받았다)');
    await sleep(1500); // 예전이라면 답이 다 와서 저장됐을 시간
    assert.equal(ai.st.finished, 0);
    assert.doesNotMatch(String(await viewHtml('alpha', 'aa')), /AI 가 만든 글/, '멈춘 칸에는 저장되지 않았다');

    // 2) 연결만 끊긴 것은 멈춤이 아니다 (와이파이가 끊김·휴대폰이 화면을 재움·창을 닫음): AI 답을 끝까지 받아 저장한다
    //    멈춤 이름표가 붙은 요청이어도 /api/stop 이 오지 않으면 그대로 끝낸다
    const gone = new AbortController();
    const second = generate('aa', '글 하나 보여 줘', gone.signal, 'stop-test-0002').then(async (r) => { for await (const _ of r.body) { /* 흘려보냄 */ } return 'done'; }).catch((e) => e.name);
    assert.ok(await until(() => ai.st.started === 2));
    await sleep(150);
    gone.abort(); // 화면 쪽 연결만 끊는다
    assert.equal(await second, 'AbortError');
    assert.ok(await until(() => ai.st.finished === 1, 6000), 'AI 답을 끝까지 받았다');
    assert.ok(await until(async () => /AI 가 만든 글/.test(String(await viewHtml('alpha', 'aa'))), 6000), '연결이 끊긴 뒤에도 만든 것을 저장했다');
    assert.equal(ai.st.cutShort, 1, 'AI 쪽 연결을 더 끊지 않았다');

    // 3) AI 가 답하는 사이 다른 프로젝트가 열리면: 그 답을 새로 열린 프로젝트에 저장하지 않는다
    const running = generate('ab', '다른 글 보여 줘').then((r) => r.text());
    assert.ok(await until(() => ai.st.started === 3));
    await call('POST', '/api/projects/open', { name: 'beta' });
    const last = JSON.parse((await running).trim().split('\n').pop());
    assert.equal(last.type, 'error');
    assert.match(last.message, /다른 프로젝트가 열려서/);
    assert.equal(await viewHtml('beta', 'ab'), null, 'beta 에 ab 칸이 생기지 않았다');
    assert.doesNotMatch(String(await viewHtml('alpha', 'ab')), /AI 가 만든 글/);

    // 4) 같은 프로젝트를 다시 연 것(다른 창에서 같은 앱 열기)은 "다른 프로젝트" 가 아니다 → 답을 저장한다
    await call('POST', '/api/projects/open', { name: 'alpha' });
    const same = generate('ab', '다른 글 보여 줘').then((r) => r.text());
    assert.ok(await until(() => ai.st.started === 4));
    await call('POST', '/api/projects/open', { name: 'alpha' });
    assert.match((await same).trim().split('\n').pop(), /"type":"done"/);
    assert.match(String(await viewHtml('alpha', 'ab')), /AI 가 만든 글/);

    // 5) 나눠 주기: 계획 검토 중에 멈추면 칸 지시·진행 단계를 저장하지 않는다
    //    (검토 오류는 "검토만 건너뛰고 계속" 이라, 멈춤도 그렇게 삼키면 멈춘 뒤에 저장돼 버린다)
    const promptOf = (name, id) => fs.readFile(path.join(tmp, 'projects', name, 'regions', id, 'prompt.md'), 'utf8').catch(() => '');
    const distribute = (signal, stopId) => fetch(`${baseUrl}/api/workflow/distribute`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(stopId ? { 'X-IDE-Stop': stopId } : {}) }, body: JSON.stringify({ workload: '알파 앱을 만들어 줘' }), signal });
    const stop2 = new AbortController();
    const cut = distribute(stop2.signal, 'stop-test-0005').then((r) => r.status).catch((e) => e.name);
    assert.ok(await until(() => ai.st.started === 6), '지시 쓰기 → 검토까지 갔다');
    assert.equal((await pressStop(stop2, 'stop-test-0005')).stopped, 1);
    assert.equal(await cut, 'AbortError');
    await sleep(1500);
    assert.doesNotMatch(await promptOf('alpha', 'aa'), /알파 전용 지시/, '멈춘 뒤 칸 지시가 저장되지 않았다');

    // 6) 나눠 주기: 검토 중에 다른 프로젝트가 열리면 그 프로젝트의 배치·칸을 건드리지 않는다
    const betaLayout = JSON.stringify((await fs.readFile(path.join(tmp, 'projects', 'beta', 'layout.json'), 'utf8')));
    const mixed = distribute().then(async (r) => ({ status: r.status, body: await r.json() }));
    assert.ok(await until(() => ai.st.started === 8));
    await call('POST', '/api/projects/open', { name: 'beta' });
    const got = await mixed;
    assert.equal(got.status >= 400, true, `저장하지 않고 오류로 답한다 (${got.status})`);
    assert.match(got.body.error, /다른 프로젝트가 열려서/);
    assert.equal(JSON.stringify(await fs.readFile(path.join(tmp, 'projects', 'beta', 'layout.json'), 'utf8')), betaLayout, 'beta 의 배치는 그대로');
    assert.equal(await promptOf('beta', 'aa'), '', 'beta 에 alpha 의 칸 지시가 생기지 않았다');
    assert.doesNotMatch(await promptOf('alpha', 'aa'), /알파 전용 지시/, 'alpha 에도 반쯤 저장되지 않았다');

    // 7) 끝까지 두면 예전처럼 저장된다
    await call('POST', '/api/projects/open', { name: 'alpha' });
    const fine = await distribute();
    assert.equal(fine.status, 200);
    assert.match(await promptOf('alpha', 'aa'), /알파 전용 지시 AA/);

    // 8) 멈춤 알림이 본 요청보다 먼저 닿아도 멈춘다 (둘은 따로 가는 요청이라 차례가 바뀔 수 있다): AI 를 부르지 않고 저장하지 않는다
    const before = ai.st.started;
    assert.equal((await call('POST', '/api/stop', { id: 'stop-test-0008' })).stopped, 0);
    const late = JSON.parse((await (await generate('ab', '또 다른 글 보여 줘', undefined, 'stop-test-0008')).text()).trim().split('\n').pop());
    assert.equal(late.type, 'error');
    assert.match(late.message, /멈춰서/);
    assert.equal(ai.st.started, before, 'AI 를 부르지 않았다');

    // 9) 이름표가 이상하면 받지 않는다 · 다른 이름표의 요청은 멈추지 않는다
    const bad = await fetch(`${baseUrl}/api/stop`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '../x' }) });
    assert.equal(bad.status, 400);
    const other = generate('ab', '또 다른 글 보여 줘', undefined, 'stop-test-0009').then((r) => r.text());
    assert.ok(await until(() => ai.st.started === before + 1));
    assert.equal((await call('POST', '/api/stop', { id: 'stop-test-none' })).stopped, 0);
    assert.match((await other).trim().split('\n').pop(), /"type":"done"/);
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
    ai.server.closeAllConnections?.();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
