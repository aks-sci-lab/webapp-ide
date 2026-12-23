// ✅ 점검 창을 실제 브라우저로: 고친 뒤에도 같은 문제가 그대로면 멈춰서 알리고(🩺 한 번 더 고쳐 보기는 사람이 고를 때만),
// AI 가 코드를 그대로 두면 "고쳤어요"라고 적지 않고, ⏹ 그만하기가 기다리던 AI 요청을 바로 끊는지.
//
// 2026-12-22 진짜 AI 검증: 잠금이 있는 앱에서 점검이 틀린 문제를 거듭 고치게 했고, 바뀐 것이 없어도 "칸을 고쳤어요"라고 적었고,
// ⏹ 그만하기는 하던 AI 일이 끝날 때까지 1분쯤 더 걸렸다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';
import { layout, box, SAFETY_HTML, SAFETY_JS, FORM_HTML, FORM_JS, unlock } from './fixtures/lock-app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromium = await findChromium();

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-checkdlg-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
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

// 모의 AI (OpenAI 호환). 써 보는 순서 만들기 · 칸 고치기 두 가지만 답한다.
//  - 써 보는 순서: 맞는 순서 하나 + 순서가 틀린 것 하나(잠긴 화면에 곧장) + 앱이 절대 못 맞추는 기대 하나("모두 3개" — 점검이 틀린 상황)
//  - 칸 고치기: mode 'change' 면 코드를 조금 바꿔서, 'same' 이면 지금 코드 그대로 돌려준다
function startMockAi() {
  const m = { mode: 'change', hang: false, regionCalls: [], kinds: [], dropped: 0, fixes: 0 };
  const code = { 'measure-form': { html: FORM_HTML, css: box, js: FORM_JS }, 'prep-safety': { html: SAFETY_HTML, css: box, js: SAFETY_JS } };
  const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'sim' }] })); }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const sys = (body.messages || []).filter((x) => x.role === 'system').map((x) => String(x.content)).join('\n');
    const user = (body.messages || []).filter((x) => x.role === 'user').map((x) => (Array.isArray(x.content) ? x.content.map((p) => p.text || '').join('\n') : String(x.content))).join('\n');
    let reply = '{}';
    if (/웹앱 QA 엔지니어/.test(sys)) {
      m.kinds.push('tests');
      if (m.hang) {
        // 답하지 않고 기다린다: ⏹ 그만하기를 누르면 서버가 이 연결을 끊어야 한다
        req.socket.on('close', () => { m.dropped++; });
        return;
      }
      reply = JSON.stringify([
        { name: '확인하고 빌려주기', steps: [...unlock, { action: 'click', selector: '#ps-go', value: '' }, { action: 'select', selector: '#mf-item', value: '비커' }, { action: 'click', selector: '#mf-add', value: '' }, { action: 'expectText', selector: '#mf-msg', value: '비커 빌려줌' }] },
        { name: '바로 측정 화면', steps: [{ action: 'navigate', selector: 'measure', value: '' }, { action: 'expectVisible', selector: '#mf-add', value: '' }] },
        { name: '빌린 개수', steps: [...unlock, { action: 'click', selector: '#ps-go', value: '' }, { action: 'click', selector: '#mf-add', value: '' }, { action: 'expectText', selector: '#mf-msg', value: '모두 3개' }] },
      ]);
    } else if (/^ID: (\S+)$/m.test(user)) {
      const id = user.match(/^ID: (\S+)$/m)[1];
      m.kinds.push('region');
      m.regionCalls.push({ id, user });
      const f = code[id];
      if (m.mode === 'change') { m.fixes++; f.html = f.html.replace(/<p id="mf-msg"[^>]*>/, `<p id="mf-msg" data-fix="${m.fixes}">`); }
      reply = `${m.mode === 'change' ? '고쳤습니다.' : '코드를 확인했는데 이미 맞게 되어 있어 그대로 둡니다.'}\n\`\`\`html\n${f.html}\n\`\`\`\n\`\`\`css\n${f.css}\n\`\`\`\n\`\`\`js\n${f.js}\n\`\`\``;
    } else m.kinds.push('other');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: reply }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.end('data: [DONE]\n\n');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(Object.assign(m, { server, url: `http://127.0.0.1:${server.address().port}/v1` }))));
}

test('✅ 점검 창: 같은 문제는 되풀이해 고치지 않고 멈춰서 알린다 · 그대로 둔 코드는 "고쳤어요"가 아니다 · ⏹ 그만하기는 바로 멈춘다', { timeout: 420000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const ai = await startMockAi();
  const srv = await startServer();
  let browser;
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim' });
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), ...layout });
    await srv.api('PUT', '/api/regions/prep-safety', { html: SAFETY_HTML, css: box, js: SAFETY_JS });
    await srv.api('PUT', '/api/regions/measure-form', { html: FORM_HTML, css: box, js: FORM_JS });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    await page.click('#btnAiQaBot');
    await page.waitForSelector('#qaBotBody #qaRun2');
    const done = () => page.waitForFunction(() => !document.querySelector('#qaAbort') && document.querySelector('#qaRun2') && !document.querySelector('#qaRun2').disabled && document.querySelector('#qaLiveLog'), null, { timeout: 240000 });
    const logText = () => page.locator('#qaLiveLog').innerText();
    const bodyText = () => page.locator('#qaBotBody').innerText();

    // ── ① 점검 시작: AI 가 고쳤는데도 같은 문제가 그대로 → 한 번만 고치고 멈춰서 알린다 ──
    await page.click('#qaRun2');
    await done();
    let log = await logText();
    let body = await bodyText();
    assert.match(log, /1단계 1\/2번째\] 빠르게 보기 끝 — 찾은 문제 0가지/, `잠금이 있는 앱인데 빠르게 보기에서 헛경보가 없어야 해요\n${log}`);
    assert.equal(ai.regionCalls.length, 1, `같은 문제는 한 번만 고치게 한다\n${log}`);
    assert.equal(ai.regionCalls[0].id, 'measure-form');
    assert.ok(!ai.regionCalls[0].user.includes('바로 측정 화면'), '순서가 틀린 것(잠긴 화면에 곧장 들어감)은 고치라고 보내지 않는다');
    assert.equal(log.match(/"빌려주기" 칸을 고쳤어요/g)?.length, 1);
    assert.match(log, /"빌려주기" 칸은 고친 뒤에도 같은 문제가 그대로예요/);
    assert.match(body, /고친 뒤에도 같은 문제가 1가지 그대로라서 더 고치지 않고 멈췄어요/);
    assert.match(body, /2번 눌러 봤어요/);
    assert.equal(await page.locator('#qaRetryHeld').count(), 1, '한 번 더 고쳐 볼지는 사람이 고른다');
    assert.equal(await page.locator('#qaRegenOnly').count(), 1);
    assert.doesNotMatch(body, /5번 눌러 보고 고쳤지만/);

    // ── ② 🩺 한 번 더 고쳐 보기: "점검이 틀렸을 수도" 메모와 함께 한 번 더. AI 가 그대로 두면 "고쳤어요"가 아니라 "그대로 뒀어요" ──
    ai.mode = 'same';
    const testsBefore = ai.kinds.filter((k) => k === 'tests').length;
    await page.click('#qaRetryHeld');
    await done();
    log = await logText();
    body = await bodyText();
    assert.equal(ai.kinds.filter((k) => k === 'tests').length, testsBefore, '써 보는 순서는 새로 짜지 않는다 (같은 문제인지 알 수 있게)');
    assert.equal(ai.regionCalls.length, 2, log);
    assert.match(ai.regionCalls[1].user, /점검이 틀렸을 수도 있으니/);
    assert.match(log, /"빌려주기" 칸: AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못해 그대로 뒀어요/);
    assert.doesNotMatch(log, /칸을 고쳤어요/);
    assert.match(body, /"빌려주기" 칸은 AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못했어요/);
    assert.equal(await page.locator('#qaRetryHeld').count(), 0, '더 고쳐 볼 것이 없으면 단추도 없다');
    assert.equal(await page.locator('#qaRegenOnly').count(), 1, '점검 순서만 새로 짜기는 남는다');

    // ── ③ ⏹ 그만하기: 기다리던 AI 요청을 바로 끊는다 ──
    ai.hang = true;
    await page.click('#qaRun2');
    await page.waitForFunction(() => /써 보는 순서를 만들고 있어요/.test(document.querySelector('#qaLiveLog')?.textContent || ''), null, { timeout: 120000 });
    await page.waitForFunction(() => true, null, { timeout: 1000 });
    const at = Date.now();
    await page.click('#qaAbort');
    await page.waitForFunction(() => !document.querySelector('#qaAbort'), null, { timeout: 5000 });
    assert.ok(Date.now() - at < 5000, '바로 멈춘다');
    assert.match(await bodyText(), /⏹ 점검을 그만했어요/);
    // 서버도 AI 호출을 끊었다 (화면만 멈춘 것이 아님)
    for (let i = 0; i < 40 && !ai.dropped; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(ai.dropped, 1, '서버가 기다리던 AI 연결을 끊어야 해요');
    // 멈춘 뒤 다시 시작할 수 있다
    assert.ok(!(await page.locator('#qaRun2').isDisabled()));
  } finally {
    await browser?.close();
    await srv.stop();
    ai.server.close();
    ai.server.closeAllConnections?.();
  }
});
