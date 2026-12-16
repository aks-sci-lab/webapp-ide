// 💻 AI 연결 다리 ↔ 🌐 웹 버전 웹앱제작기 (lib/ai-bridge.js 판 2):
// 허락 창으로 짝 맺기 → 그 주소 전용 열쇠 → 제작용 질문(/v1/build). 진짜 CLI 대신 가짜 CLI(test/fixtures/fake-ai-cli.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBridge, findPairing, newPairing, validPairOrigin, configPath, BRIDGE_VERSION } from '../lib/ai-bridge.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(here, 'fixtures', 'fake-ai-cli.js');
const commands = Object.fromEntries(['gemini', 'claude', 'codex'].map((k) => [k, { command: process.execPath, prefix: [FAKE, k] }]));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-builder-'));
const IDE = 'https://ide.example.org';

const geminiHome = tmp();
fs.mkdirSync(path.join(geminiHome, '.gemini'));
fs.writeFileSync(path.join(geminiHome, '.gemini', 'oauth_creds.json'), '{}');
process.env.GEMINI_CLI_HOME = geminiHome;

async function withBridge(opts, fn) {
  const cfg = tmp();
  const logDir = tmp();
  process.env.FAKE_LOG_DIR = logDir;
  const b = await startBridge({ port: 0, configDir: cfg, toolsDir: tmp(), commands, ...opts });
  const logs = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(logDir, f), 'utf8')));
  try {
    await fn(b, { cfg, logDir, logs });
  } finally {
    await b.close();
  }
}

function req(b, { method = 'GET', p = '/v1/status', headers = {}, body, onReq } = {}) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: b.port, method, path: p, headers: { Host: `127.0.0.1:${b.port}`, ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (res) => {
      let s = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (s += d));
      res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch {} resolve({ status: res.statusCode, headers: res.headers, json: j, text: s }); });
      res.on('error', reject);
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
    onReq?.(r);
  });
}
// 허락 창을 팝업으로 연 것처럼 (최상위 문서로 이동)
const NAV = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
async function pairPage(b, origin = IDE, state = 'abcd1234efgh') {
  return req(b, { p: `/pair?origin=${encodeURIComponent(origin)}&state=${state}`, headers: NAV });
}
const nonceOf = (html) => JSON.parse(/const NONCE = ("[^"]+")/.exec(html)[1]);
// 허락 창에서 [허락] 을 누른 것처럼: 같은 주소에서 일회용 값을 붙여 /setup/pair
async function pair(b, origin = IDE) {
  const page = await pairPage(b, origin);
  const r = await req(b, { method: 'POST', p: '/setup/pair', headers: { Origin: `http://127.0.0.1:${b.port}`, 'Sec-Fetch-Site': 'same-origin', 'X-Setup-Nonce': nonceOf(page.text) }, body: { origin } });
  assert.equal(r.status, 200, r.text);
  return r.json.token;
}
const build = (b, token, body, { origin = IDE, onReq } = {}) => req(b, { method: 'POST', p: '/v1/build', headers: { Origin: origin, Authorization: 'Bearer ' + token }, body, onReq });

test('짝 맺을 수 있는 주소·열쇠 찾기 (순수 함수)', () => {
  for (const o of ['https://ide.example.org', 'https://a.b.c:8443', 'http://127.0.0.1:8788', 'http://localhost:5173']) assert.ok(validPairOrigin(o), o);
  for (const o of ['http://ide.example.org', 'null', '', 'https://ide.example.org/', 'https://x.org/path', 'file://', 'https://evil.org@ide.example.org', 'javascript:alert(1)', 'http://localhost.evil.org:80']) assert.ok(!validPairOrigin(o), o);
  const { token, pairing } = newPairing(IDE);
  assert.match(token, /^wb_[A-Za-z0-9_-]{43}$/);
  assert.ok(!JSON.stringify(pairing).includes(token.slice(3)), '짝 기록에는 열쇠가 아니라 해시만');
  assert.equal(findPairing([pairing], token, IDE), pairing);
  assert.equal(findPairing([pairing], token, 'https://evil.example'), null, '다른 주소에서는 같은 열쇠가 통하지 않음');
  assert.equal(findPairing([pairing], token, undefined), null);
  // 마지막 글자를 다른 글자로 (열쇠가 원래 'A' 로 끝나면 'A' 로 바꿔도 같은 열쇠라 16번에 1번 실패했었음)
  assert.equal(findPairing([pairing], token.slice(0, -1) + (token.endsWith('A') ? 'E' : 'A'), IDE), null);
  assert.equal(findPairing([pairing], 'ABCD-EFGH', IDE), null);
});

test('허락 창: 팝업(최상위 문서)으로만 열리고, 사람이 [허락]을 눌러야 그 주소 전용 열쇠가 생김', async () => {
  await withBridge({}, async (b, { cfg }) => {
    assert.equal(BRIDGE_VERSION, '2');
    const page = await pairPage(b);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(IDE) && page.text.includes('허락') && page.text.includes('거절'));
    assert.ok(!page.text.includes(b.code), '허락 창에는 만든 앱 연결 코드를 보이지 않음');
    assert.equal(page.headers['x-frame-options'], 'DENY', '다른 사이트가 틀로 넣어 허락을 누르게 하지 못함');
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    // 열쇠는 그 주소로만 넘긴다 (postMessage 받는 곳)
    assert.match(page.text, /postMessage\(\{ type: 'webapp-ide-bridge-pair'[^)]*\}, PAIR\.origin\)/);
    // 다른 사이트의 fetch·틀로는 못 읽음
    assert.equal((await req(b, { p: `/pair?origin=${encodeURIComponent(IDE)}&state=abcd1234efgh`, headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' } })).status, 403);
    assert.equal((await req(b, { p: `/pair?origin=${encodeURIComponent(IDE)}&state=abcd1234efgh`, headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' } })).status, 403);
    assert.equal((await req(b, { p: `/pair?origin=${encodeURIComponent(IDE)}&state=abcd1234efgh`, headers: { Origin: IDE } })).status, 403);
    // 이상한 주소·상태 값이면 허락 단추 없이 안내만
    for (const [o, st] of [['http://ide.example.org', 'abcd1234efgh'], [IDE, 'x'], ['https://a.org"><script>', 'abcd1234efgh']]) {
      const bad = await pairPage(b, o, st);
      assert.equal(bad.status, 200);
      assert.ok(bad.text.includes('연결할 수 없는 주소예요') && !bad.text.includes('id="allow"'), o);
      assert.ok(!bad.text.includes('"><script>'), '주소를 그대로 끼워 넣지 않음');
    }
    // 일회용 값 없이·다른 곳에서 /setup/pair 를 부르면 막힘
    const nonce = nonceOf(page.text);
    assert.equal((await req(b, { method: 'POST', p: '/setup/pair', headers: { Origin: `http://127.0.0.1:${b.port}`, 'Sec-Fetch-Site': 'same-origin' }, body: { origin: IDE } })).status, 403);
    assert.equal((await req(b, { method: 'POST', p: '/setup/pair', headers: { Origin: IDE, 'Sec-Fetch-Site': 'cross-site', 'X-Setup-Nonce': nonce }, body: { origin: IDE } })).status, 403);
    assert.equal((await req(b, { method: 'POST', p: '/setup/pair', headers: { Origin: `http://127.0.0.1:${b.port}`, 'Sec-Fetch-Site': 'same-origin', 'X-Setup-Nonce': nonce }, body: { origin: 'http://evil.org' } })).status, 400);
    const token = await pair(b);
    assert.match(token, /^wb_/);
    const saved = fs.readFileSync(configPath(cfg), 'utf8');
    assert.ok(saved.includes(IDE) && !saved.includes(token), '설정 파일에는 주소와 해시만, 열쇠는 남기지 않음');
    assert.deepEqual(b.pairings().map((p) => p.origin), [IDE]);
    // 준비 페이지의 목록에서 보이고 끊을 수 있음
    const st = await req(b, { p: '/setup/state', headers: { 'X-Setup-Nonce': nonce } });
    assert.deepEqual(st.json.pairings.map((p) => [p.origin, Boolean(p.id), 'hash' in p]), [[IDE, true, false]]);
  });
});

test('열쇠: 짝 맺은 주소에서만, 만든 앱 코드와 섞이지 않음, 끊으면 끝', async () => {
  await withBridge({}, async (b) => {
    // 짝 맺기 전: 그 주소는 CORS 로도 막힘 (보내지도 못함)
    const pre0 = await req(b, { method: 'OPTIONS', p: '/v1/build', headers: { Origin: IDE, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    assert.equal(pre0.status, 403);
    // 켜져 있는지는 어디서나 (코드·설치 목록은 없음)
    const ping = await req(b, { p: '/v1/ping', headers: { Origin: 'https://anything.example' } });
    assert.equal(ping.status, 200);
    assert.equal(ping.headers['access-control-allow-origin'], '*');
    assert.deepEqual(Object.keys(ping.json).sort(), ['app', 'ok', 'version']);
    assert.equal(ping.json.version, '2');
    const token = await pair(b);
    const pre = await req(b, { method: 'OPTIONS', p: '/v1/build', headers: { Origin: IDE, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type', 'Access-Control-Request-Private-Network': 'true' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers['access-control-allow-origin'], IDE);
    assert.equal(pre.headers['access-control-allow-private-network'], 'true');
    assert.equal((await req(b, { method: 'OPTIONS', p: '/v1/build', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } })).status, 403);
    const st = await req(b, { headers: { Origin: IDE, Authorization: 'Bearer ' + token } });
    assert.deepEqual([st.status, st.json.paired, st.json.kind], [200, true, 'builder']);
    assert.ok(Array.isArray(st.json.clis));
    // 같은 열쇠를 다른 곳에서 쓰면 안 됨
    assert.equal((await req(b, { headers: { Authorization: 'Bearer ' + token } })).status, 401, 'Origin 없이');
    assert.equal((await build(b, token, { cli: 'claude', prompt: 'x' }, { origin: 'http://localhost:5181' })).status, 401, '다른 주소');
    // 만든 앱 코드로는 제작용 질문 못 함, 열쇠로는 앱 대화 길 못 씀
    assert.equal((await req(b, { method: 'POST', p: '/v1/build', headers: { Origin: 'null', Authorization: 'Bearer ' + b.code }, body: { cli: 'claude', prompt: 'x' } })).status, 401);
    assert.equal((await req(b, { method: 'POST', p: '/v1/ask', headers: { Origin: IDE, Authorization: 'Bearer ' + token }, body: { cli: 'claude', messages: [{ role: 'user', content: 'x' }] } })).status, 401);
    // 끊기 (제작기의 "연결 끊기")
    assert.equal((await req(b, { method: 'POST', p: '/v1/unpair', headers: { Origin: IDE, Authorization: 'Bearer ' + token } })).status, 200);
    const after = await req(b, { headers: { Origin: IDE, Authorization: 'Bearer ' + token } });
    assert.equal(after.status, 403, '끊은 뒤에는 그 주소가 CORS 에서도 빠짐');
    assert.deepEqual(b.pairings(), []);
  });
});

test('제작용 질문: 도구 끈 CLI·빈 임시 폴더·표준입력, 생각 깊이, 큰 질문·긴 답, 쓴 양', async () => {
  await withBridge({}, async (b, { logs }) => {
    const token = await pair(b);
    const system = '당신은 웹앱제작기의 영역 구현 AI 입니다. 규칙 XYZ';
    const big = '실험 앱 코드 '.repeat(20000) + '\n마지막 줄 "; rm -rf / &';
    assert.ok(big.length > 60000, '앱 대화 한도(6만 자)보다 큰 질문');
    const r = await build(b, token, { cli: 'claude', model: 'opus', effort: 'max', system, prompt: big });
    assert.equal(r.status, 200);
    assert.match(r.text, /^\s+\{/, '답을 기다리는 동안 빈칸을 보내고 그 뒤에 JSON');
    assert.equal(r.headers['access-control-allow-origin'], IDE);
    assert.match(r.json.text, /^claude 답: 마지막 줄/);
    assert.deepEqual(r.json.usage, { input_tokens: big.length, output_tokens: r.json.text.length, cache_read_input_tokens: 7, cache_creation_input_tokens: 3 });
    const [log] = logs();
    assert.equal(log.input, big, '질문은 표준입력으로 그대로');
    assert.equal(log.system, system, '지침은 파일로 (CLI 기본 지침을 바꿈)');
    assert.deepEqual(log.cwdFiles.sort(), ['no-mcp.json', 'system.md'], '빈 임시 폴더 (우리가 만든 지침·빈 MCP 파일뿐)');
    assert.ok(log.cwd.startsWith(os.tmpdir()));
    const a = log.args;
    assert.equal(a[a.indexOf('--tools') + 1], '', '도구 모두 끔');
    assert.deepEqual([a[a.indexOf('--effort') + 1], a[a.indexOf('--model') + 1], a[a.indexOf('--max-turns') + 1]], ['max', 'opus', '1']);
    assert.ok(!a.some((x) => x.includes('rm -rf') || x.includes('실험 앱')), '사용자 글은 인자로 넣지 않음');
    // 긴 답 (앱 대화 한도 400KB 보다 큼)
    const huge = await build(b, token, { cli: 'claude', prompt: 'HUGE 큰 계획' });
    assert.equal(huge.status, 200);
    assert.ok(!huge.json.error && huge.json.text.length > 200000, '제작용은 긴 답도 받음');
    // Gemini 도 쓴 양을 같은 모양으로
    const g = await build(b, token, { cli: 'gemini', prompt: '계획' });
    assert.deepEqual(g.json.usage, { input_tokens: 70, output_tokens: 25, cache_read_input_tokens: 30, cache_creation_input_tokens: 0 });
    const c = await build(b, token, { cli: 'codex', prompt: '계획' });
    assert.equal(c.json.text, 'codex 답: 계획');
    assert.equal(c.json.usage, null);
    // 잘못된 값
    assert.equal((await build(b, token, { cli: 'bash', prompt: 'x' })).status, 400);
    assert.equal((await build(b, token, { cli: 'claude', prompt: '  ' })).status, 400);
    assert.equal((await build(b, token, { cli: 'claude', effort: 'ultra; rm', prompt: 'x' })).status, 400);
    assert.equal((await build(b, token, { cli: 'claude', model: 'x --dangerously-skip-permissions', prompt: 'x' })).status, 400);
    const empty = await build(b, token, { cli: 'claude', prompt: 'EMPTY' });
    assert.equal(empty.status, 200);
    assert.deepEqual([empty.json.status, Boolean(empty.json.error)], [502, true], '오류는 본문의 error·status 로');
    const nologin = await build(b, token, { cli: 'gemini', prompt: 'NOLOGIN' });
    assert.deepEqual([nologin.json.code, nologin.json.status], ['login', 401]);
    assert.ok(b.log().some((e) => e.kind === 'build' && e.origin === IDE));
  });
});

test('제작용 질문: 묻는 탭이 그만두면 CLI 를 끝냄 · 시간 한도 · 빈칸으로 연결 유지', async () => {
  const slow = process.env.FAKE_SLOW_MS;
  process.env.FAKE_SLOW_MS = '1500';
  try {
    await withBridge({ buildLimits: { keepAliveMs: 100, minTimeoutMs: 400 } }, async (b, { logDir }) => {
      const token = await pair(b);
      // ① 연결을 끊으면 (⏹ 멈춤 · 탭 닫기) CLI 가 끝까지 돌지 않음
      let clientReq;
      const gone = build(b, token, { cli: 'claude', prompt: 'SLOW 오래 걸리는 계획' }, { onReq: (r) => { clientReq = r; } }).catch(() => 'closed');
      await new Promise((r) => setTimeout(r, 400));
      clientReq.destroy();
      await gone;
      await new Promise((r) => setTimeout(r, 1800));
      assert.deepEqual(fs.readdirSync(logDir).filter((f) => f.includes('-done-')), [], 'CLI 를 중간에 끝냄');
      assert.ok(b.log().some((e) => e.kind === 'build-stopped'));
      // ② 끝까지 기다리면 빈칸이 오다가 답
      const ok = await build(b, token, { cli: 'claude', prompt: 'SLOW 기다림' });
      assert.ok(/^ {3,}/.test(ok.text), '기다리는 동안 빈칸을 여러 번 보냄');
      assert.equal(ok.json.text, 'claude 답: SLOW 기다림');
      // ③ 시간 한도 (제작기가 준 값을 한도 안에서 씀)
      const late = await build(b, token, { cli: 'claude', prompt: 'SLOW 늦음', timeoutMs: 1 });
      assert.deepEqual([late.json.code, late.json.status], ['timeout', 504]);
      assert.match(late.json.error, /안에 오지 않아/);
    });
  } finally {
    if (slow === undefined) delete process.env.FAKE_SLOW_MS; else process.env.FAKE_SLOW_MS = slow;
  }
});

test('혼자 켠 연결 다리: 준비 페이지의 [AI 연결 끄기]', async () => {
  let quit = 0;
  await withBridge({ onQuit: () => { quit++; } }, async (b) => {
    const page = await req(b, { p: '/', headers: { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' } });
    assert.ok(page.text.includes('id="quit"'));
    assert.ok(page.text.includes(b.code), '준비 페이지에는 만든 앱 연결 코드');
    assert.equal((await req(b, { method: 'POST', p: '/setup/quit', headers: { 'Sec-Fetch-Site': 'same-origin' }, body: {} })).status, 403, '일회용 값 없이는 못 끔');
    const r = await req(b, { method: 'POST', p: '/setup/quit', headers: { 'Sec-Fetch-Site': 'same-origin', 'X-Setup-Nonce': nonceOf(page.text) }, body: {} });
    assert.equal(r.status, 200);
    await new Promise((res) => setTimeout(res, 400));
    assert.equal(quit, 1);
  });
  // 제작기 안에서 켠 것(끄기 없음)에는 단추도 주소도 없음
  await withBridge({}, async (b) => {
    const page = await req(b, { p: '/' });
    assert.ok(!page.text.includes('id="quit"'));
    assert.equal((await req(b, { method: 'POST', p: '/setup/quit', headers: { 'X-Setup-Nonce': nonceOf(page.text) }, body: {} })).status, 404);
  });
});
