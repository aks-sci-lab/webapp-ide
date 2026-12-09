// AI CLI 준비 도우미 (lib/cli-setup.js): 관리자 권한 없이 설치 → 로그인 창 → 로그인 확인 → 시험.
// 진짜 npm·CLI 대신 가짜(test/fixtures/fake-npm.js, fake-ai-cli.js)를 끼워 흐름과 안전장치를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { localEntry, resolveCli, startInstall, jobOf, loginStatus, loginScript, openLogin, preselectGeminiGoogleLogin, setupState, spawnSpec } from '../lib/cli-setup.js';
import { startBridge, runCli } from '../lib/ai-bridge.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')); } catch {}

const here = path.dirname(fileURLToPath(import.meta.url));
const FAKE_NPM = { command: process.execPath, prefix: [path.join(here, 'fixtures', 'fake-npm.js')] };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cli-setup-'));
const noPath = async () => null; // 컴퓨터에 깔린 CLI 는 없는 것으로
const waitJob = async (id) => { for (let i = 0; i < 100 && ['running', 'queued'].includes(jobOf(id)?.state); i++) await new Promise((r) => setTimeout(r, 100)); return jobOf(id); };

test('설치: 사용자 폴더에 npm 으로 깔고, 그 뒤로는 셸 없이 node 로 바로 실행', async () => {
  const dir = tmp();
  assert.equal(await resolveCli('claude', { dir, resolveBin: noPath }), null);
  assert.equal((await setupState('claude', { dir, resolveBin: noPath })).installed, false);
  const j0 = startInstall('claude', { dir, npmCommand: FAKE_NPM });
  assert.ok(['running', 'queued'].includes(j0.state));
  assert.equal(startInstall('claude', { dir, npmCommand: FAKE_NPM }).started, j0.started, '설치 중에는 다시 시작하지 않음');
  const j = await waitJob('claude');
  assert.equal(j.state, 'done', JSON.stringify(j));
  assert.equal(j.version, '9.9.9');
  assert.ok(fs.existsSync(path.join(dir, 'package.json')));
  const r = await resolveCli('claude', { dir, resolveBin: async () => '/usr/bin/claude' });
  assert.equal(r.source, 'local', '제작기 폴더에 깐 것이 먼저');
  assert.equal(r.command, process.execPath);
  const sp = spawnSpec(r, ['-p']);
  assert.equal(sp.shell, false);
  assert.match(sp.args[0], /run\.js$/);
  // 설치한 것으로 실제 질문까지
  const ans = await runCli({ cli: 'claude', prompt: '안녕', toolsDir: dir, resolveBin: noPath });
  assert.equal(ans.text, 'claude 답: 안녕');
});

test('설치 실패는 쉬운 말로 (학교 인터넷이 npm 을 막을 때)', async () => {
  const dir = tmp();
  process.env.FAKE_NPM_FAIL = '1';
  try {
    startInstall('codex', { dir, npmCommand: FAKE_NPM });
    const j = await waitJob('codex');
    assert.equal(j.state, 'error');
    assert.match(j.error, /인터넷에 연결하지 못했습니다/);
    assert.equal(localEntry('codex', dir), null);
  } finally { delete process.env.FAKE_NPM_FAIL; }
  assert.throws(() => startInstall('bash', { dir }), /모르는 CLI/);
});

test('로그인 확인: claude auth status · codex login status · gemini 로그인 파일', async () => {
  const dir = tmp();
  for (const id of ['claude', 'codex', 'gemini']) { startInstall(id, { dir, npmCommand: FAKE_NPM }); await waitJob(id); }
  const login = tmp();
  const gh = tmp();
  process.env.FAKE_LOGIN_DIR = login;
  process.env.GEMINI_CLI_HOME = gh;
  const keep = [process.env.GEMINI_API_KEY, process.env.GOOGLE_API_KEY];
  delete process.env.GEMINI_API_KEY; delete process.env.GOOGLE_API_KEY;
  try {
    for (const id of ['claude', 'codex', 'gemini']) assert.equal((await loginStatus(id, { dir, resolveBin: noPath })).loggedIn, false, id);
    fs.writeFileSync(path.join(login, 'claude'), '');
    fs.writeFileSync(path.join(login, 'codex'), '');
    fs.mkdirSync(path.join(gh, '.gemini'), { recursive: true });
    fs.writeFileSync(path.join(gh, '.gemini', 'oauth_creds.json'), '{}');
    assert.deepEqual(await loginStatus('claude', { dir, resolveBin: noPath }), { loggedIn: true, detail: 'Claude 계정' });
    assert.deepEqual(await loginStatus('codex', { dir, resolveBin: noPath }), { loggedIn: true, detail: 'ChatGPT 계정' });
    assert.deepEqual(await loginStatus('gemini', { dir, resolveBin: noPath }), { loggedIn: true, detail: 'Google 계정' });
    const st = await setupState('codex', { dir, resolveBin: noPath, withLogin: true });
    assert.deepEqual([st.installed, st.source, st.loggedIn], [true, 'local', true]);
  } finally {
    delete process.env.FAKE_LOGIN_DIR; delete process.env.GEMINI_CLI_HOME;
    if (keep[0]) process.env.GEMINI_API_KEY = keep[0];
    if (keep[1]) process.env.GOOGLE_API_KEY = keep[1];
  }
});

test('로그인 창: 공식 로그인 명령만, Windows 는 % 와 특수 글자 처리, Gemini 는 구글 로그인 미리 고르기', async () => {
  const r = { command: 'C:\\Program Files\\nodejs\\node.exe', prefix: ['C:\\Users\\김 100%\\.webapp-ide\\cli-tools\\node_modules\\@anthropic-ai\\claude-code\\cli.js'], source: 'local' };
  const w = loginScript('claude', r, 'win32');
  assert.equal(w.ext, '.bat');
  assert.match(w.text, /chcp 65001/);
  assert.match(w.text, /"C:\\Program Files\\nodejs\\node\.exe" "C:\\Users\\김 100%%\\.webapp-ide\\cli-tools\\node_modules\\@anthropic-ai\\claude-code\\cli\.js" auth login/);
  assert.match(w.text, /echo   .*\^\(Pro\/Max\^\)/, '괄호는 ^ 로');
  const sysCodex = loginScript('codex', { command: 'C:\\Users\\a\\AppData\\Roaming\\npm\\codex.cmd', prefix: [], viaCmd: true }, 'win32');
  assert.match(sysCodex.text, /call C:\\Users\\a\\AppData\\Roaming\\npm\\codex\.cmd login/);
  const mac = loginScript('gemini', { command: "/Users/o'neil/.webapp-ide/bin/gemini", prefix: [] }, 'darwin');
  assert.equal(mac.ext, '.command');
  assert.match(mac.text, /'\/Users\/o'\\''neil\/\.webapp-ide\/bin\/gemini' '--skip-trust' '-o' 'text' '-p' '로그인 확인입니다\. OK 라고만 답하세요'/);
  assert.match(mac.text, /unset CI DEBIAN_FRONTEND/, '이 값이 있으면 CLI 가 브라우저를 열지 않음');
  assert.match(w.text, /set DEBIAN_FRONTEND=/);
  // 파일로만 쓰고 창은 띄우지 않는 시험 모드
  const dir = tmp();
  startInstall('gemini', { dir, npmCommand: FAKE_NPM });
  await waitJob('gemini');
  const o = await openLogin('gemini', { dir, resolveBin: noPath, dryRun: true });
  assert.equal(o.opened, false);
  assert.match(fs.readFileSync(o.file, 'utf8'), /--skip-trust/);
  await assert.rejects(openLogin('claude', { dir: tmp(), resolveBin: noPath, dryRun: true }), /먼저 설치/);
  // 구글 로그인 미리 고르기: 없으면 넣고, 이미 고른 사람 설정은 건드리지 않음
  const gh = tmp();
  process.env.GEMINI_CLI_HOME = gh;
  try {
    assert.equal(preselectGeminiGoogleLogin(), true);
    const p = path.join(gh, '.gemini', 'settings.json');
    assert.equal(JSON.parse(fs.readFileSync(p, 'utf8')).security.auth.selectedType, 'oauth-personal');
    fs.writeFileSync(p, JSON.stringify({ theme: 'X', security: { auth: { selectedType: 'gemini-api-key' } } }));
    assert.equal(preselectGeminiGoogleLogin(), false);
    assert.equal(JSON.parse(fs.readFileSync(p, 'utf8')).security.auth.selectedType, 'gemini-api-key');
    fs.writeFileSync(p, '{ 깨진 json');
    assert.equal(preselectGeminiGoogleLogin(), false, '읽지 못하는 설정 파일은 덮어쓰지 않음');
  } finally { delete process.env.GEMINI_CLI_HOME; }
});

// 연결 다리 창의 버튼 주소(/setup/*): 그 창에서만 (같은 주소 + 페이지에 심은 값)
function req(b, { method = 'GET', p, headers = {}, body } = {}) {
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

test('연결 다리 창 버튼: 일회용 값·같은 주소가 아니면 거절, 맞으면 설치·로그인 창(시험 모드)', async () => {
  const b = await startBridge({ port: 0, configDir: tmp(), toolsDir: tmp(), resolveBin: noPath, npmCommand: FAKE_NPM, loginDryRun: true });
  try {
    const page = await req(b, { p: '/' });
    const nonce = page.text.match(/const NONCE = "([^"]+)"/)[1];
    assert.ok(nonce.length >= 20);
    assert.equal((await req(b, { p: '/', headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' } })).status, 200, '앱의 링크로 새 탭에서 열기는 됨');
    assert.equal((await req(b, { p: '/', headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' } })).status, 403, '틀(iframe)은 안 됨');
    assert.equal((await req(b, { p: '/setup/state' })).status, 403);
    assert.equal((await req(b, { p: '/setup/state', headers: { 'X-Setup-Nonce': nonce, Origin: 'http://localhost:5181' } })).status, 403, '다른 앱 주소');
    assert.equal((await req(b, { method: 'POST', p: '/setup/install', headers: { 'X-Setup-Nonce': nonce, 'Sec-Fetch-Site': 'cross-site' }, body: { cli: 'codex' } })).status, 403);
    const H = { 'X-Setup-Nonce': nonce, Origin: `http://127.0.0.1:${b.port}`, 'Sec-Fetch-Site': 'same-origin' };
    const s0 = await req(b, { p: '/setup/state', headers: H });
    assert.deepEqual(s0.json.clis.map((c) => c.installed), [false, false, false]);
    const ins = await req(b, { method: 'POST', p: '/setup/install', headers: H, body: { cli: 'codex' } });
    assert.ok(['running', 'queued'].includes(ins.json.job.state));
    await waitJob('codex');
    const lg = await req(b, { method: 'POST', p: '/setup/login', headers: H, body: { cli: 'codex' } });
    assert.equal(lg.status, 200);
    assert.match(lg.json.file, /login-codex\.(bat|sh|command)$/);
    const t = await req(b, { method: 'POST', p: '/setup/test', headers: H, body: { cli: 'codex' } });
    assert.equal(t.json.ok, true, JSON.stringify(t.json));
    assert.equal((await req(b, { method: 'POST', p: '/setup/install', headers: H, body: { cli: 'rm' } })).status, 400);
    assert.deepEqual(b.log().filter((e) => e.kind !== 'ask').map((e) => e.kind), ['install', 'login']);
  } finally { await b.close(); }
});

const SHOTS = process.env.BRIDGE_SHOTS;
test('연결 다리 창 화면: 설치 → 로그인 → 시험을 눌러서 끝내기', { skip: !chromium && 'playwright 없음' }, async () => {
  const login = tmp();
  process.env.FAKE_LOGIN_DIR = login;
  process.env.FAKE_NPM_MS = '1200';
  const b = await startBridge({ port: 0, configDir: tmp(), toolsDir: tmp(), resolveBin: noPath, npmCommand: FAKE_NPM, loginDryRun: true });
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(b.url + '/');
    const row = page.locator('.cli', { hasText: 'Claude Code' });
    await row.locator('button[data-do="install"]').click();
    await row.locator('text=설치 중').waitFor();
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '연결다리창_1_설치중.png') });
    await row.locator('button[data-do="login"]').waitFor({ timeout: 15000 });
    await row.locator('button[data-do="login"]').click();
    await row.locator('text=기다리는 중').waitFor();
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '연결다리창_2_로그인기다림.png') });
    fs.writeFileSync(path.join(login, 'claude'), ''); // 사람이 브라우저에서 로그인을 마친 것처럼
    await row.locator('text=로그인됐어요').waitFor({ timeout: 15000 });
    await row.locator('button[data-do="test"]').click();
    await row.locator('text=답함').waitFor({ timeout: 15000 });
    assert.match(await row.textContent(), /① 설치 ✓.*② 로그인 ✓/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '연결다리창_3_시험됨.png') });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await b.close();
    delete process.env.FAKE_LOGIN_DIR;
    delete process.env.FAKE_NPM_MS;
  }
});
