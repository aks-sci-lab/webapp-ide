// 🌐 웹 버전 제작기 ↔ 💻 이 컴퓨터의 "AI 연결"(lib/ai-bridge.js 판 2): 짝 맺기 → 구독 CLI 로 앱 칸 만들기 → 멈춤.
// 묶은 웹 버전 엔진(server.js 그대로)을 node 일꾼에서 켜고(test/fixtures/web-engine.js — 화면처럼 이 컴퓨터 주소 요청을 대신 보냄),
// 가짜 CLI(test/fixtures/fake-ai-cli.js)가 흉내 AI(guide-mock-ai.js)에 물어 답한다. 진짜 AI·크롬 허락 창은 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { buildWeb, AI_CONNECT_FILE } from '../lib/web-bundle.js';
import { freePortPair } from './fixtures/free-port.js';
import { startBridge } from '../lib/ai-bridge.js';
import { AI_EFFORT } from '../lib/ai.js';
import { startEngine } from './fixtures/web-engine.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(here, 'fixtures', 'fake-ai-cli.js');
const commands = Object.fromEntries(['gemini', 'claude', 'codex'].map((k) => [k, { command: process.execPath, prefix: [FAKE, k] }]));
const dirs = [];
const tmp = (n) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `web-bridge-${n}-`)); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const PAGE = 'http://127.0.0.1:8788'; // 웹 버전 제작기가 열린 주소 (시험에서는 이 컴퓨터에서 띄운 것처럼)
const json = (o) => JSON.stringify(o);

function bridgeReq(b, { method = 'GET', p, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: b.port, method, path: p, headers: { Host: `127.0.0.1:${b.port}`, ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (res) => {
      let s = '';
      res.on('data', (d) => (s += d));
      res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch {} resolve({ status: res.statusCode, json: j, text: s }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
// 허락 창에서 [허락]을 누른 것과 같은 일 (화면 쪽 팝업은 크로미움 시험이 따로 봄)
async function approve(b, origin = PAGE) {
  const page = await bridgeReq(b, { p: `/pair?origin=${encodeURIComponent(origin)}&state=test-state-1`, headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' } });
  const nonce = JSON.parse(/const NONCE = ("[^"]+")/.exec(page.text)[1]);
  const r = await bridgeReq(b, { method: 'POST', p: '/setup/pair', headers: { Origin: `http://127.0.0.1:${b.port}`, 'Sec-Fetch-Site': 'same-origin', 'X-Setup-Nonce': nonce }, body: { origin } });
  return r.json.token;
}
// 웹 버전이 나눠 주는 "AI 연결" 파일 하나(맥·리눅스용): 제작기 폴더 밖, node_modules 없이 node 로 바로 켜지는지
async function checkAiConnectFile(file) {
  assert.ok(fs.existsSync(file), '웹 버전에 AI 연결 파일 하나가 들어 있음');
  assert.match(fs.readFileSync(file, 'utf8').slice(0, 400), /^#!\/usr\/bin\/env node\n\/\/ 💻 웹앱제작기 "AI 연결"/);
  const away = tmp('aic');
  const copy = path.join(away, AI_CONNECT_FILE);
  fs.copyFileSync(file, copy);
  const port = await freePortPair(9300, 600);
  const home = tmp('aic-home');
  const child = spawn(process.execPath, [copy, '--port', String(port)], { cwd: away, env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  try {
    let ping = null;
    for (let i = 0; i < 50 && !ping; i++) {
      await new Promise((r) => setTimeout(r, 200));
      ping = await bridgeReq({ port }, { p: '/v1/ping' }).then((r) => r.json).catch(() => null);
    }
    assert.deepEqual(ping, { ok: true, app: 'webapp-ide-ai-bridge', version: '2' }, out);
    assert.match(out, /AI 연결 다리가 켜졌습니다/);
    // 혼자 켠 다리에는 [AI 연결 끄기] 가 있음 (준비 페이지의 일회용 값으로 끄기 — 윈도우 "AI 연결 끄기" 도 이 길)
    const page = await bridgeReq({ port }, { p: '/' });
    const nonce = JSON.parse(/const NONCE = ("[^"]+")/.exec(page.text)[1]);
    const exited = new Promise((r) => child.once('exit', r));
    const q = await bridgeReq({ port }, { method: 'POST', p: '/setup/quit', headers: { 'X-Setup-Nonce': nonce }, body: {} });
    assert.equal(q.status, 200);
    assert.equal(await exited, 0, '끄기를 누르면 프로그램이 끝남');
    assert.ok(fs.existsSync(path.join(home, '.webapp-ide', 'ai-bridge.json')), '연결 코드는 내 계정 폴더에');
  } finally {
    child.kill();
  }
}

const ndjson = (text) => text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

test('웹 버전: 💻 내 컴퓨터 AI 와 짝 맺고, 구독 CLI 로 칸을 만들고, 멈추면 CLI 도 끝난다', { timeout: 180000 }, async () => {
  const site = await buildWeb(path.join(tmp('site'), 'site'));
  const engineFile = path.join(site, JSON.parse(fs.readFileSync(path.join(site, 'web-build.json'), 'utf8')).engine);
  await checkAiConnectFile(path.join(site, 'ai-connect', AI_CONNECT_FILE));
  let slowRegion = false;
  const mock = await startGuideMockAi({ jargonFirst: false, hook: async (kind) => { if (kind === 'region' && slowRegion) await new Promise((r) => setTimeout(r, 4000)); } });
  const oldRelay = process.env.FAKE_RELAY_URL;
  const oldLog = process.env.FAKE_LOG_DIR;
  const logDir = tmp('cli-log');
  process.env.FAKE_RELAY_URL = mock.url;
  process.env.FAKE_LOG_DIR = logDir;
  const bridge = await startBridge({ port: 0, configDir: tmp('cfg'), toolsDir: tmp('tools'), commands });
  const eng = await startEngine(engineFile, { pageOrigin: PAGE });
  try {
    // ① 짝 맺기 전: 켜져 있는 것은 보이지만 짝은 없음 — 쓸 수 있는 AI 로 치지 않음
    let st = (await eng.request('POST', '/api/bridge-link', json({ action: 'pair', token: 'wb_' + 'x'.repeat(43), url: bridge.url }))).json;
    assert.match(st.error, /연결이 끊겼어요|다시 눌러/, '다리가 모르는 열쇠는 저장하지 않음');
    assert.equal((await eng.request('POST', '/api/bridge-link', json({ action: 'pair', token: 'abc', url: bridge.url }))).status, 400);
    await eng.request('PUT', '/api/settings', json({ provider: 'cli', cliPreset: 'claude' }));
    let quota = (await eng.request('GET', '/api/quota')).json;
    assert.equal(quota.aiStatus.ready, false, '짝 맺기 전에는 "연결됨"이 아님');

    // ② 허락 → 제작기가 열쇠를 다리에 물어 확인한 뒤에만 저장
    const token = await approve(bridge);
    const paired = await eng.request('POST', '/api/bridge-link', json({ action: 'pair', token, url: bridge.url }));
    assert.equal(paired.status, 200, paired.text);
    assert.deepEqual([paired.json.web, paired.json.running, paired.json.versionOk, paired.json.paired, paired.json.saved], [true, true, true, true, true]);
    assert.deepEqual(paired.json.clis.map((c) => [c.id, c.installed]), [['gemini', true], ['claude', true], ['codex', true]]);
    const settings = await eng.request('GET', '/api/settings');
    assert.equal(settings.json.bridge.paired, true);
    assert.equal(settings.json.hasKey, true);
    assert.ok(!settings.text.includes(token) && !paired.text.includes(token), '열쇠는 화면으로 돌려주지 않음');
    quota = (await eng.request('GET', '/api/quota')).json;
    assert.deepEqual([quota.aiStatus.ready, quota.aiStatus.label], [true, '💻 내 컴퓨터 AI (claude)']);

    // ③ [시험]: 앱을 만들 때와 같은 길로
    const t1 = (await eng.request('POST', '/api/bridge-link', json({ action: 'test', cli: 'claude' }))).json.test;
    assert.equal(t1.ok, true, t1.error);

    // ④ 칸 만들기: 엔진 → (화면이 대신 보냄) → AI 연결 → 가짜 CLI → 흉내 AI → 검사 → 저장
    await eng.request('POST', '/api/projects', json({ name: '출결 앱' }));
    const layout = (await eng.request('GET', '/api/layout')).json;
    layout.regions = [{ id: 'today-list', title: '오늘 출결', x: 0, y: 0, w: 12, h: 6 }];
    await eng.request('PUT', '/api/layout', json(layout));
    const gen = await eng.request('POST', '/api/regions/today-list/generate', json({ request: '오늘 출결 칸을 만들어 주세요' }));
    const events = ndjson(gen.text);
    assert.ok(!events.some((e) => e.type === 'error'), JSON.stringify(events.filter((e) => e.type === 'error')));
    const files = (await eng.request('GET', '/api/regions/today-list')).json.files;
    assert.match(files.html, /오늘 출결/);
    assert.ok(mock.calls.includes('region'));
    const logs = fs.readdirSync(logDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(logDir, f), 'utf8')));
    const region = logs.find((l) => /^ID: today-list$/m.test(l.input));
    assert.ok(region, 'CLI 가 칸 만들기 질문을 받음');
    assert.equal(region.args[region.args.indexOf('--tools') + 1], '', '도구 끈 CLI');
    assert.equal(region.args[region.args.indexOf('--effort') + 1], AI_EFFORT, '설치판과 같은 생각 깊이');
    assert.match(region.system, /웹앱/, '제작기 지침이 CLI 지침 자리에');
    assert.ok(bridge.log().some((e) => e.kind === 'build' && e.origin === PAGE));
    // 📊 사용량: 다리가 돌려준 쓴 양(가짜 CLI 는 글자 수)이 기록에 남음
    const usage = (await eng.request('GET', '/api/usage')).json;
    assert.ok(JSON.stringify(usage).includes('claude'), '사용량에 이 길이 보임');

    // ⑤ 멈춤: 화면의 ⏹ → POST /api/stop → 엔진의 요청 끊김 → 화면 쪽 요청 끊김 → 다리가 CLI 를 끝냄
    slowRegion = true;
    const stopId = 'stop-test-0001';
    const asked = mock.calls.filter((k) => k === 'region').length;
    const running = eng.request('POST', '/api/regions/today-list/generate', json({ request: '버튼을 크게 해 주세요' }), { headers: { 'x-ide-stop': stopId } });
    // 가짜 CLI 가 흉내 AI 에 묻고 기다리는 중이 될 때까지
    for (let i = 0; i < 100 && mock.calls.filter((k) => k === 'region').length === asked; i++) await new Promise((r) => setTimeout(r, 100));
    const stopped = await eng.request('POST', '/api/stop', json({ id: stopId }));
    assert.equal(stopped.json.ok, true);
    const out = ndjson((await running).text);
    assert.ok(out.some((e) => e.type === 'error' && /멈춰서|멈췄/.test(e.message)), JSON.stringify(out.slice(-2)));
    await new Promise((r) => setTimeout(r, 600));
    assert.ok(bridge.log().some((e) => e.kind === 'build-stopped'), '다리가 CLI 를 끝냄');
    assert.ok(!out.some((e) => e.type === 'done'), '멈춘 답은 저장하지 않음 (저장한 뒤에만 done)');
    slowRegion = false;

    // ⑥ 연결 끊기: 다리 쪽 짝도 지우고, 다시 "연결 필요"
    const un = (await eng.request('POST', '/api/bridge-link', json({ action: 'unpair' }))).json;
    assert.deepEqual([un.paired, un.saved], [false, false]);
    assert.deepEqual(bridge.pairings(), []);
    quota = (await eng.request('GET', '/api/quota')).json;
    assert.equal(quota.aiStatus.ready, false);

    // ⑦ AI 연결이 꺼져 있으면 쉬운 말로
    const token2 = await approve(bridge);
    await eng.request('POST', '/api/bridge-link', json({ action: 'pair', token: token2, url: bridge.url }));
    await bridge.close();
    const off = (await eng.request('GET', '/api/bridge-link')).json;
    assert.deepEqual([off.running, off.code, off.saved], [false, 'bridge-off', true]);
    assert.match(off.error, /AI 연결.*꺼져 있어요/);
    const t2 = (await eng.request('POST', '/api/bridge-link', json({ action: 'test' }))).json.test;
    assert.deepEqual([t2.ok, t2.code], [false, 'bridge-off']);
    assert.deepEqual(eng.notices.filter((n) => n.kind === 'engine-error'), [], '엔진 안에서 잡히지 않은 오류');
  } finally {
    await eng.close();
    await bridge.close().catch(() => {});
    mock.server.close();
    if (oldRelay === undefined) delete process.env.FAKE_RELAY_URL; else process.env.FAKE_RELAY_URL = oldRelay;
    if (oldLog === undefined) delete process.env.FAKE_LOG_DIR; else process.env.FAKE_LOG_DIR = oldLog;
  }
});
