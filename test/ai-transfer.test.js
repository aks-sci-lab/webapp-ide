// 📱 AI 설정을 QR 로 다른 기기에 옮기기 (public/ai-transfer.js · ai-transfer-ui.js · server.js 의 /api/settings/transfer·receive)
// 주인 결정 2026-12-16 "그렇게 진행해": 서버·로그인 없이, 컴퓨터 화면의 QR 을 휴대폰으로 찍어 API 키와 AI 설정을 옮긴다.
// 보는 것: ① 잠그고 푸는 규칙(짝·오래됨·바뀐 글) ② 휴대폰에서 못 쓰는 것은 보내지 않고, 받은 것은 하나하나 검사해 넣는지
// ③ 웹 버전 엔진에서만 열리고(설치판은 404), 기록에 열쇠가 남지 않는지
// ④ 실제 브라우저: 컴퓨터 화면의 QR 두 장을 그림으로 떠서 가짜 카메라 영상으로 만들고, 휴대폰 화면이 그 카메라로 읽어
//    [네, 넣기] 까지 — 카메라 앱으로 ① 을 찍어 연 길과, ⚙ 설정 → 📷 에서 둘 다 찍는 길
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  buildPack, sealPack, openSealed, applyPack, packSummary, parseScanned, keyFromHash, receiveUrl,
  newTransferKey, validTransferKey, httpsUrl, SEALED_PREFIX, TTL_MS, SKEW_MS, TRANSFER_VERSION,
} from '../public/ai-transfer.js';
import { buildWeb } from '../lib/web-bundle.js';
import { startEngine } from './fixtures/web-engine.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `ai-transfer-${name}-`)); tmpDirs.push(d); return d; };
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

// 시험용 가짜 키 (진짜 키 아님)
const GEMINI_KEY = 'AIzaSyFAKE-test-key-1234567890abcdefgh';
const CLAUDE_KEY = `sk-ant-api03-FAKE-${'q'.repeat(80)}-ZZ9x`;

test('📱 보내기 묶음: 키가 있는 AI 만, 휴대폰에서 못 쓰는 것(내 컴퓨터 AI·이 컴퓨터 주소)은 빼고', () => {
  const s = {
    provider: 'cli', geminiKey: GEMINI_KEY, geminiModel: 'gemini-2.5-flash', apiKey: '', model: 'claude-opus-5-5',
    localUrl: 'http://localhost:1234/v1', localModel: 'qwen3-8b', localKey: 'lm-studio-key',
    bridgeToken: 'wb_secret_bridge_token_value', light: { provider: 'cli', model: 'x' },
  };
  const { pack, summary } = buildPack(s, { now: 1000 });
  assert.equal(pack.v, TRANSFER_VERSION);
  assert.equal(pack.exp, 1000 + TTL_MS);
  assert.deepEqual(Object.keys(pack).sort(), ['exp', 'gemini', 'provider', 'v'], '구독 CLI 짝 열쇠·이 컴퓨터 주소의 AI·CLI 가벼운 모델은 보내지 않는다');
  assert.equal(pack.provider, 'gemini', '내 컴퓨터 AI 를 쓰던 컴퓨터면 휴대폰은 키가 있는 AI 로');
  assert.deepEqual(summary.items.map((i) => [i.provider, i.key, i.main]), [['gemini', '…efgh', true]]);
  assert.ok(!JSON.stringify(summary).includes(GEMINI_KEY), '요약에는 키를 가려서');

  // https 인 OpenAI 호환 주소는 보낸다 (아이디·암호가 붙은 주소는 아님)
  const { pack: p2 } = buildPack({ provider: 'local', localUrl: 'https://openrouter.ai/api/v1', localModel: 'qwen/qwen3-8b:free', localKey: 'sk-or-v1-abcdefgh12345678' });
  assert.deepEqual(p2.local, { url: 'https://openrouter.ai/api/v1', model: 'qwen/qwen3-8b:free', key: 'sk-or-v1-abcdefgh12345678' });
  assert.ok(!httpsUrl('https://user:pw@example.com/v1'));
  assert.ok(!httpsUrl('http://192.168.0.5:1234/v1'));

  // 보낼 것이 없으면 까닭을 쉬운 말로
  assert.throws(() => buildPack({ provider: 'cli', bridgeToken: 'wb_x' }), (e) => e.code === 'nothing' && /이 컴퓨터에서만/.test(e.message));
  assert.throws(() => buildPack({ provider: 'local', localUrl: 'http://127.0.0.1:1234/v1', localModel: 'm' }), (e) => e.code === 'nothing' && /LM Studio/.test(e.message));
  assert.throws(() => buildPack({ provider: 'gemini', geminiKey: '' }), (e) => e.code === 'nothing' && /API 키를 넣어/.test(e.message));
});

test('📱 잠그고 풀기: 짝이 맞는 열쇠로만, 바뀌거나 오래된 것은 쉬운 말로 거절', async () => {
  const now = Date.now();
  const { pack } = buildPack({ provider: 'claude', apiKey: CLAUDE_KEY, model: 'claude-opus-5-5', geminiKey: GEMINI_KEY, geminiModel: 'gemini-2.5-flash', freeMode: { enabled: true, minIntervalSec: 4, dailyLimit: 50, autoFallback: false }, light: { provider: 'gemini', model: 'gemini-2.5-flash-lite' }, routes: { describe: true, fix: true } }, { now });
  const key = newTransferKey();
  assert.ok(validTransferKey(key));
  const token = await sealPack(pack, key);
  assert.ok(token.startsWith(SEALED_PREFIX));
  assert.ok(!token.includes(CLAUDE_KEY.slice(-20)) && !token.includes('claude'), '잠긴 글에는 키·이름이 보이지 않는다');
  assert.ok(token.length < 700, `② QR 에 넣을 글이 너무 길다: ${token.length}자`);
  assert.deepEqual(await openSealed(token, key, { now }), pack);

  await assert.rejects(openSealed(token, newTransferKey(), { now }), (e) => e.code === 'mismatch' && /① 부터 다시/.test(e.message));
  const flipped = token.slice(0, -5) + (token.at(-5) === 'A' ? 'B' : 'A') + token.slice(-4);
  await assert.rejects(openSealed(flipped, key, { now }), (e) => e.code === 'mismatch', '한 글자라도 바뀌면 풀리지 않는다');
  await assert.rejects(openSealed(token, key, { now: now + TTL_MS + SKEW_MS + 1000 }), (e) => e.code === 'expired' && /처음부터 다시/.test(e.message));
  await openSealed(token, key, { now: now + TTL_MS + 60_000 }); // 시계가 조금 달라도 받는다
  await assert.rejects(openSealed('WAIDE1.%%%', key), (e) => e.code === 'format');
  await assert.rejects(openSealed('hello', key), (e) => e.code === 'format');
  await assert.rejects(openSealed(token, 'short'), (e) => e.code === 'format');
  await assert.rejects(openSealed(await sealPack({ ...pack, v: 99 }, key), key, { now }), (e) => e.code === 'version');
});

test('📱 받아 넣기: 아는 칸만 하나하나 검사해서, 휴대폰의 다른 설정은 그대로', () => {
  const phone = { provider: 'gemini', geminiKey: '', geminiModel: '', apiKey: 'sk-ant-old-phone-key-000000', model: 'claude-sonnet-5-5', localUrl: 'http://localhost:1234/v1', localModel: '', logging: true, bridgeToken: '', sessionModels: { integrated: { provider: '', model: '' }, region: { provider: 'claude', model: 'claude-haiku-5-5' }, verify: { provider: '', model: '' } } };
  const pack = {
    v: 1, exp: Date.now() + 1000, provider: 'claude',
    claude: { key: CLAUDE_KEY, model: 'claude-made-up-model' },
    gemini: { key: GEMINI_KEY, model: 'gemini-2.5-flash' },
    local: { url: 'http://evil.example/v1', model: 'm', key: 'kkkkkkkkkk' }, // https 가 아니면 넣지 않음
    light: { provider: 'gemini', model: 'gemini-2.5-flash-lite' }, routes: ['describe', 'fix', 'nope'],
    sessionModels: { verify: { provider: 'gemini', model: 'gemini-2.5-pro' }, region: { provider: 'cli', model: 'x' } },
    free: [6, 40, 0],
    bridgeToken: 'wb_injected', logging: false, cliCommand: 'rm -rf /', // 모르는 칸은 넣지 않음
  };
  const { settings, got } = applyPack(phone, pack, { claudeModels: ['claude-opus-5-5', 'claude-sonnet-5-5'] });
  assert.deepEqual(got, ['gemini', 'claude']);
  assert.equal(settings.provider, 'claude');
  assert.equal(settings.apiKey, CLAUDE_KEY);
  assert.equal(settings.model, 'claude-sonnet-5-5', '제작기가 모르는 Claude 모델 이름은 넣지 않는다');
  assert.equal(settings.geminiKey, GEMINI_KEY);
  assert.equal(settings.localUrl, 'http://localhost:1234/v1', 'https 가 아닌 AI 주소는 넣지 않는다');
  assert.deepEqual(settings.light, { provider: 'gemini', model: 'gemini-2.5-flash-lite' });
  assert.deepEqual(settings.routes, { region: false, fix: true, plan: false, css: false, describe: true });
  assert.deepEqual(settings.sessionModels.verify, { provider: 'gemini', model: 'gemini-2.5-pro' });
  assert.deepEqual(settings.sessionModels.region, { provider: 'claude', model: 'claude-haiku-5-5' }, '휴대폰에서 못 쓰는 세션 모델은 휴대폰 것을 둔다');
  assert.deepEqual(settings.freeMode, { enabled: true, minIntervalSec: 6, dailyLimit: 40, autoFallback: false });
  assert.equal(settings.bridgeToken, '');
  assert.equal(settings.logging, true);
  assert.equal(settings.cliCommand, undefined);
  assert.equal(phone.apiKey, 'sk-ant-old-phone-key-000000', '원래 설정은 건드리지 않고 새것을 돌려준다');
  // 묶음의 주 AI 가 들어오지 못했으면 들어온 것 가운데 하나로
  assert.equal(applyPack({}, { v: 1, provider: 'local', gemini: { key: GEMINI_KEY } }).settings.provider, 'gemini');
  assert.throws(() => applyPack({}, { v: 1, gemini: { key: 'short' } }), (e) => e.code === 'nothing');
  // 요약: 키는 가리고, AI 주소는 그대로 보여 준다 (모르는 곳으로 질문이 가지 않게 확인하도록)
  const sum = packSummary({ provider: 'local', local: { url: 'https://openrouter.ai/api/v1', model: 'm', key: 'sk-or-v1-abcdefgh12345678' }, free: [4, 50, 1] });
  assert.deepEqual(sum.items[0], { provider: 'local', label: 'OpenAI 호환', main: true, key: '…5678', model: 'm', url: 'https://openrouter.ai/api/v1' });
  assert.deepEqual(sum.extras, ['무료 한도 절약']);
});

test('📱 QR 글 읽기: ① 주소의 열쇠, ② 잠긴 글, 그 밖은 모른 척', () => {
  const key = newTransferKey();
  const url = receiveUrl('https://webapp-ide.example.workers.dev/', key);
  assert.equal(url, `https://webapp-ide.example.workers.dev/#ai-receive=${key}`, '열쇠는 # 뒤에만 (서버로 가지 않음)');
  assert.deepEqual(parseScanned(url), { kind: 'key', key });
  assert.deepEqual(parseScanned(`http://127.0.0.1:8788/#ai-receive=${key}`), { kind: 'key', key }, '이 컴퓨터에서 시험할 때');
  assert.equal(parseScanned(`http://evil.example/#ai-receive=${key}`), null, 'https 가 아닌 바깥 주소는 받지 않는다');
  assert.equal(parseScanned(`https://a.example/?ai-receive=${key}`), null, '? 뒤(서버로 가는 곳)는 보지 않는다');
  assert.equal(parseScanned('https://a.example/#ai-receive=short'), null);
  assert.deepEqual(parseScanned(' WAIDE1.abc '), { kind: 'sealed', token: 'WAIDE1.abc' });
  assert.equal(parseScanned('WAIDE1.' + 'a'.repeat(5000)), null);
  assert.equal(parseScanned('그냥 글'), null);
  assert.equal(keyFromHash(`#ai-receive=${key}`), key);
  assert.equal(keyFromHash(`#x=1&ai-receive=${key}`), key);
  assert.equal(keyFromHash(`#ai-receive=${key}x`), '');
  assert.equal(keyFromHash(''), '');
});

// ───────────── 웹 버전 엔진 ─────────────
let sitePromise = null;
const builtSite = () => (sitePromise ||= buildWeb(path.join(tmp('site'), 'site')));
const engineFileOf = (site) => path.join(site, JSON.parse(fs.readFileSync(path.join(site, 'web-build.json'), 'utf8')).engine);
const json = (o) => JSON.stringify(o);
const today = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

test('📱 웹 버전 엔진: 컴퓨터 엔진이 잠가 주고, 휴대폰 엔진이 확인 뒤에만 넣는다 (기록에 열쇠 없음)', { timeout: 180000 }, async () => {
  const site = await builtSite();
  assert.ok(fs.statSync(path.join(site, 'vendor', 'jsqr', 'jsqr.js')).size > 50000, 'QR 읽개를 함께 올린다');
  assert.ok(fs.existsSync(path.join(site, 'vendor', 'jsqr', 'LICENSE')), 'QR 읽개의 사용 허락 글도 함께');
  const desk = await startEngine(engineFileOf(site));
  const phone = await startEngine(engineFileOf(site));
  try {
    // 보낼 것이 없을 때
    let r = await desk.request('POST', '/api/settings/transfer', '{}');
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'nothing');

    assert.equal((await desk.request('PUT', '/api/settings', json({ provider: 'gemini', geminiKey: GEMINI_KEY, geminiModel: 'gemini-2.5-flash', freeMode: { enabled: true, minIntervalSec: 4, dailyLimit: 50, autoFallback: true } }))).status, 200);
    r = await desk.request('POST', '/api/settings/transfer', '{}');
    assert.equal(r.status, 200, r.text);
    const { key, packToken, expiresAt, summary } = r.json;
    assert.ok(validTransferKey(key) && packToken.startsWith(SEALED_PREFIX));
    assert.ok(expiresAt > Date.now() && expiresAt <= Date.now() + TTL_MS + 1000);
    assert.ok(!r.text.includes(GEMINI_KEY), '화면에는 키 원문을 주지 않는다');
    assert.deepEqual(summary.items.map((i) => i.key), ['…efgh']);

    // 휴대폰: 짝이 안 맞으면 쉬운 말로
    r = await phone.request('POST', '/api/settings/receive', json({ key: newTransferKey(), packToken }));
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'mismatch');
    // 먼저 무엇이 들어오는지만 — 아직 넣지 않는다
    r = await phone.request('POST', '/api/settings/receive', json({ key, packToken }));
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.summary.items[0].label, 'Google Gemini');
    assert.ok(!r.text.includes(GEMINI_KEY));
    assert.equal((await phone.request('GET', '/api/settings')).json.hasKey, false, '[네, 넣기] 전에는 그대로');
    // [네, 넣기]
    r = await phone.request('POST', '/api/settings/receive', json({ key, packToken, apply: true }));
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.provider, r.json.freeMode, r.json.ready], ['gemini', true, true]);
    const s = (await phone.request('GET', '/api/settings')).json;
    assert.equal(s.provider, 'gemini');
    assert.equal(s.hasKey, true);
    assert.equal(s.geminiModel, 'gemini-2.5-flash');
    assert.equal(s.freeMode.enabled, true);
    assert.ok(!JSON.stringify(s).includes(GEMINI_KEY), '설정을 읽어도 키 원문은 나오지 않는다');

    // 두 엔진의 기록에 열쇠·잠긴 글·키가 남지 않는다 (요청 기록은 이름으로 가림)
    for (const eng of [desk, phone]) {
      const logs = await eng.request('GET', `/api/logs/day/${today()}`);
      assert.equal(logs.status, 200);
      const text = logs.text;
      assert.ok(text.includes('ai-transfer'), '보내고 받은 일은 남긴다 (어느 AI 인지만)');
      for (const secret of [key, packToken.slice(0, 60), GEMINI_KEY]) assert.ok(!text.includes(secret), `기록에 비밀이 남음: ${secret.slice(0, 12)}…`);
    }
    assert.deepEqual([...desk.notices, ...phone.notices].filter((n) => n.kind === 'engine-error'), []);
  } finally {
    await desk.close();
    await phone.close();
  }
});

test('📱 설치판 제작기에서는 열리지 않는다 (다른 기기에서 접속한 사람이 키를 가져가지 못하게)', { timeout: 60000 }, async () => {
  const dir = tmp('server');
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(dir, 'projects'), LOGS_DIR: path.join(dir, 'logs'), SETTINGS_PATH: path.join(dir, 'settings.json') },
    stdio: 'ignore',
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; ; i++) {
      try { if ((await fetch(`${base}/api/settings`)).ok) break; } catch { /* 아직 */ }
      if (i > 80) throw new Error('서버가 켜지지 않았습니다');
      await new Promise((r) => setTimeout(r, 150));
    }
    await fetch(`${base}/api/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: json({ provider: 'gemini', geminiKey: GEMINI_KEY, geminiModel: 'gemini-2.5-flash' }) });
    for (const p of ['/api/settings/transfer', '/api/settings/receive']) {
      const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(res.status, 404, p);
      const b = await res.json();
      assert.equal(b.code, 'web-only');
      assert.match(b.error, /웹 버전/);
    }
  } finally {
    child.kill();
  }
});

// ───────────── 실제 브라우저: 컴퓨터 화면의 QR 을 가짜 카메라로 휴대폰에 ─────────────
function serveSite(site, port) {
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(site, p);
    if (!f.startsWith(site) || path.basename(f) === '_headers' || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

// 보내기 창의 QR 그림(SVG)을 흰 바탕 640×480 그림으로 떠서, 그 안의 글(jsQR 로 읽음)과 RGBA 를 돌려준다
async function qrFrame(page, which) {
  const out = await page.evaluate(async (n) => {
    const svg = document.querySelector(`#aiSendSheet [data-qr="${n}"] svg`);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    await img.decode();
    const W = 640; const H = 480; const S = 440;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, (W - S) / 2, (H - S) / 2, S, S);
    const data = g.getImageData(0, 0, W, H).data;
    const { default: jsQR } = await import('/vendor/jsqr/jsqr.js');
    let bin = '';
    for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
    return { text: jsQR(data, W, H)?.data || '', rgba: btoa(bin), W, H };
  }, which);
  return { ...out, rgba: Buffer.from(out.rgba, 'base64') };
}
// 크로미움 가짜 카메라가 읽는 y4m 영상 (RGBA → 밝기만, 색은 회색)
function y4m(frames, W, H, fps) {
  const parts = [Buffer.from(`YUV4MPEG2 W${W} H${H} F${fps}:1 Ip A1:1 C420jpeg\n`)];
  for (const rgba of frames) {
    const buf = Buffer.alloc(W * H * 1.5, 128);
    for (let i = 0; i < W * H; i++) buf[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    parts.push(Buffer.from('FRAME\n'), buf);
  }
  return Buffer.concat(parts);
}

test('📱 실제 브라우저: 컴퓨터 ⚙ 설정 → 📱 보내기의 QR 두 장을 휴대폰이 찍어 넣는다', { timeout: 240000 }, async (t) => {
  const chromium = await findChromium();
  if (!chromium) return t.skip('크로미움을 띄울 수 없는 컴퓨터');
  const site = await builtSite();
  const server = await serveSite(site, await freePortPair());
  const base = `http://127.0.0.1:${server.address().port}`;
  const exe = process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {};
  const ready = (p) => p.waitForFunction(() => !document.getElementById('weCover') && document.querySelector('#btnProjectHub'), null, { timeout: 60000 });
  // 쉬운 모드에서 사람이 여는 길: 위 막대 ⋯ 더 보기 → ⚙️ AI 연결 · 설정
  const openSettings = async (p) => {
    await p.click('#btnMore');
    await p.click('[data-more="#btnSettings"]');
    await p.waitForSelector('#dlg[open] #aiMove');
  };
  const errors = [];
  const watch = (p, who) => { p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); };
  const desktopBrowser = await chromium.launch(exe);
  let phoneBrowser = null;
  try {
    // ── 컴퓨터: 키를 넣고 ⚙ 설정 → 📱 휴대폰으로 보내기 ──
    const desk = await (await desktopBrowser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
    watch(desk, '컴퓨터');
    await desk.goto(base);
    await ready(desk);
    await desk.evaluate(async (body) => (await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(),
      { provider: 'gemini', geminiKey: GEMINI_KEY, geminiModel: 'gemini-2.5-flash', freeMode: { enabled: true, minIntervalSec: 4, dailyLimit: 50, autoFallback: true } });
    await openSettings(desk);
    await desk.click('#aiMove [data-ait-row="send"]');
    await desk.waitForSelector('#aiSendSheet[open] [data-qr="1"] svg');
    assert.equal(await desk.evaluate(() => document.querySelector('#dlg').open), false, '설정 창은 저장하고 닫혔다');
    const sendText = await desk.textContent('#aiSendSheet');
    assert.match(sendText, /사진을 찍거나 다른 사람에게 보여 주지 마세요/);
    assert.match(sendText, /Google Gemini/);
    assert.match(sendText, /…efgh/);
    assert.ok(!sendText.includes(GEMINI_KEY), '보내기 창의 글에는 키가 가려져 있다');
    const one = await qrFrame(desk, 1);
    assert.match(one.text, new RegExp(`^${base.replace(/[.]/g, '\\.')}/#ai-receive=[A-Za-z0-9_-]{43}$`), '① 은 웹 주소 + # 뒤의 열쇠');
    await desk.click('#aiSendSheet [data-ait="next"]');
    await desk.waitForSelector('#aiSendSheet [data-qr="2"] svg');
    const two = await qrFrame(desk, 2);
    assert.ok(two.text.startsWith(SEALED_PREFIX), '② 는 주소가 아닌 잠긴 글');
    assert.ok(!two.text.includes(GEMINI_KEY));
    assert.match(await desk.textContent('#aiSendSheet'), /휴대폰의 웹앱제작기 화면에 뜬 카메라로/);

    // ── 휴대폰: 가짜 카메라가 ①·② 를 번갈아 비춘다 ──
    const video = path.join(tmp('camera'), 'qr.y4m');
    await fsp.writeFile(video, y4m([one.rgba, two.rgba], one.W, one.H, 2));
    phoneBrowser = await chromium.launch({ ...exe, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] });
    const phoneCtx = () => phoneBrowser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, permissions: ['camera'] });
    const settingsOf = (p) => p.evaluate(async () => (await fetch('/api/settings')).json());

    // 길 1: 휴대폰 카메라 앱으로 ① 을 찍어 연 것처럼 → 받기 창이 바로 뜨고 ② 를 읽어 확인 → [네, 넣기]
    const phone = await (await phoneCtx()).newPage();
    watch(phone, '휴대폰1');
    await phone.goto(one.text);
    await ready(phone);
    await phone.waitForSelector('#aiRecvSheet[open]');
    assert.equal(await phone.evaluate(() => location.hash), '', '주소에서 열쇠를 바로 지운다');
    assert.equal((await settingsOf(phone)).hasKey, false);
    await phone.waitForSelector('#aiRecvSheet [data-ait="apply"]', { timeout: 60000 });
    const confirmText = await phone.textContent('#aiRecvSheet');
    assert.match(confirmText, /Google Gemini/);
    assert.match(confirmText, /…efgh/);
    assert.match(confirmText, /무료 한도 절약/);
    assert.equal((await settingsOf(phone)).hasKey, false, '[네, 넣기] 전에는 넣지 않는다');
    assert.equal(await phone.evaluate(() => document.querySelector('#aiRecvSheet video')), null, '확인 단계에서는 카메라를 끈다');
    await phone.click('#aiRecvSheet [data-ait="apply"]');
    await phone.waitForFunction(() => /넣었어요/.test(document.querySelector('#aiRecvSheet')?.textContent || ''));
    let s = await settingsOf(phone);
    assert.deepEqual([s.provider, s.hasKey, s.geminiModel, s.freeMode.enabled], ['gemini', true, 'gemini-2.5-flash', true]);
    await phone.waitForFunction(() => /🟢/.test(document.querySelector('#quotaBadge')?.textContent || ''), null, { timeout: 10000 });
    const leftovers = await phone.evaluate(() => [document.documentElement.outerHTML, location.href, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })].join('\n'));
    assert.ok(!leftovers.includes(GEMINI_KEY), '화면·주소·저장 공간에 키 원문이 없다');
    assert.ok(!leftovers.includes(one.text.split('=').pop()), '다 받은 뒤에는 열쇠도 지운다');
    await phone.click('#aiRecvSheet [data-ait="close"]');
    // 새로 고쳐도 남아 있고(이 브라우저 저장 공간), 받기 창은 다시 뜨지 않는다
    await phone.reload();
    await ready(phone);
    s = await settingsOf(phone);
    assert.equal(s.hasKey, true);
    assert.equal(await phone.evaluate(() => Boolean(document.querySelector('#aiRecvSheet')?.open)), false);

    // 길 2: 이미 열어 둔 휴대폰 → ⚙ 설정 → 📷 컴퓨터에서 받기 → 카메라로 ①·② 둘 다
    const phone2 = await (await phoneCtx()).newPage();
    watch(phone2, '휴대폰2');
    await phone2.goto(base);
    await ready(phone2);
    await openSettings(phone2);
    await phone2.click('#aiMove [data-ait-row="receive"]');
    await phone2.waitForSelector('#aiRecvSheet[open]');
    assert.equal(await phone2.evaluate(() => document.querySelector('#dlg').open), false, '설정 창은 저장하지 않고 닫았다');
    // 주인 규칙(2026-12-16): 팝업은 휴대폰에서도 아래 시트가 아니라 화면 가운데 창, 제목 줄(header)로 끌어 옮김
    const box = await phone2.evaluate(() => {
      const d = document.querySelector('#aiRecvSheet');
      const r = d.getBoundingClientRect();
      const head = d.querySelector(':scope > header.ait-head');
      return { mid: Math.round((r.left + r.right) / 2), wide: r.width >= 360 && r.width <= 396, inside: r.top >= 0 && r.bottom <= innerHeight, head: Boolean(head), title: head?.textContent || '' };
    });
    assert.deepEqual(box, { mid: 206, wide: true, inside: true, head: true, title: '📷 컴퓨터에서 AI 설정 받기✕' }, '휴대폰에서도 가운데 창, 제목 줄은 창 바로 안의 header');
    await phone2.waitForSelector('#aiRecvSheet [data-ait="apply"]', { timeout: 60000 });
    await phone2.click('#aiRecvSheet [data-ait="apply"]');
    await phone2.waitForFunction(() => /넣었어요/.test(document.querySelector('#aiRecvSheet')?.textContent || ''));
    s = await settingsOf(phone2);
    assert.deepEqual([s.provider, s.hasKey], ['gemini', true]);

    // 컴퓨터: 닫으면 QR 을 지운다
    await desk.click('#aiSendSheet [data-ait="close"]');
    assert.deepEqual(await desk.evaluate(() => { const d = document.querySelector('#aiSendSheet'); return [d.open, d.querySelector('.ait-in').innerHTML, d.querySelector('.ait-title').textContent, d.querySelectorAll('svg').length]; }), [false, '', '', 0]);

    // 보낼 키가 없는 컴퓨터: 까닭과 [⚙ 설정 열기]
    const empty = await (await desktopBrowser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
    watch(empty, '빈 컴퓨터');
    await empty.goto(base);
    await ready(empty);
    await openSettings(empty);
    await empty.click('#aiMove [data-ait-row="send"]');
    await empty.waitForSelector('#aiSendSheet .ait-status.err');
    assert.match(await empty.textContent('#aiSendSheet'), /보낼 AI 열쇠가 없어요/);
    await empty.click('#aiSendSheet [data-ait="settings"]');
    await empty.waitForFunction(() => document.querySelector('#dlg').open && document.querySelector('#aiMove'));

    assert.deepEqual(errors, []);
  } finally {
    await desktopBrowser.close();
    await phoneBrowser?.close();
    server.close();
  }
});
