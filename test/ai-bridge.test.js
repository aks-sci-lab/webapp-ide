// 💻 AI 연결 다리 (lib/ai-bridge.js) + 💬 AI 채팅 모듈의 "내 컴퓨터 AI (CLI)" 연결.
// 진짜 CLI 대신 가짜 CLI(test/fixtures/fake-ai-cli.js)를 끼워, 안전한 실행 인자·코드·주소 검사·한도·비밀값 가리기와
// 앱 화면 연결 흐름을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startBridge, buildPrompt, originAllowed, redact, normCode, CLIS, newCode } from '../lib/ai-bridge.js';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsCss, recommendSkills } from '../public/skills.js';

let chromium = null;
try {
  const req = createRequire(import.meta.url);
  ({ chromium } = req(process.env.PLAYWRIGHT_PATH || 'playwright'));
} catch {}

const here = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(here, 'fixtures', 'fake-ai-cli.js');
const commands = Object.fromEntries(['gemini', 'claude', 'codex'].map((k) => [k, { command: process.execPath, prefix: [FAKE, k] }]));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-test-'));

// 가짜 Gemini 로그인 (연결 다리는 묻기 전에 로그인 여부를 확인한다: Gemini 는 ~/.gemini/oauth_creds.json)
const geminiHome = tmp();
fs.mkdirSync(path.join(geminiHome, '.gemini'));
fs.writeFileSync(path.join(geminiHome, '.gemini', 'oauth_creds.json'), '{}');
process.env.GEMINI_CLI_HOME = geminiHome;

async function withBridge(opts, fn) {
  const cfg = tmp();
  const logDir = tmp();
  process.env.FAKE_LOG_DIR = logDir;
  const b = await startBridge({ port: 0, configDir: cfg, toolsDir: tmp(), commands, ...opts });
  process.env.FAKE_ECHO_CODE = b.code;
  try {
    await fn(b, () => fs.readdirSync(logDir).sort().map((f) => JSON.parse(fs.readFileSync(path.join(logDir, f), 'utf8'))));
  } finally {
    await b.close();
  }
}

// fetch 는 Host 머리글을 못 바꾸므로 http.request 로
function req(b, { method = 'GET', p = '/v1/status', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: b.port, method, path: p, headers: { Host: `127.0.0.1:${b.port}`, ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (res) => {
      let s = '';
      res.on('data', (d) => (s += d));
      res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch {} resolve({ status: res.statusCode, headers: res.headers, json: j, text: s }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const ask = (b, body, headers = {}) => req(b, { method: 'POST', p: '/v1/ask', headers: { Authorization: 'Bearer ' + b.code, ...headers }, body });

test('연결 코드·질문 글 만들기·받는 곳·비밀값 가리기 (순수 함수)', () => {
  const c = newCode();
  assert.match(c, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(normCode(c.toLowerCase().replace(/-/g, ' ')), c.replace(/-/g, ''));
  assert.equal(buildPrompt([{ role: 'user', content: '안녕\u0007‮' }]), '안녕');
  const multi = buildPrompt([{ role: 'user', content: '1' }, { role: 'assistant', content: '2' }, { role: 'user', content: '3' }]);
  assert.match(multi, /\[사용자\]\n1\n\n\[AI\]\n2\n\n\[사용자\]\n3\n\n\[AI\]\n$/);
  assert.equal(buildPrompt([{ role: 'assistant', content: '혼자' }]), '', '마지막이 사용자 말이 아니면 보내지 않음');
  for (const o of [undefined, 'null', 'http://localhost:5181', 'http://127.0.0.1:5999']) assert.ok(originAllowed(o), o);
  for (const o of ['https://evil.example', 'http://localhost.evil.example', 'http://127.0.0.1.nip.io']) assert.ok(!originAllowed(o), o);
  assert.ok(originAllowed('https://class.web.app', ['https://class.web.app']));
  const r = redact('a -----BEGIN RSA PRIVATE KEY-----\nx\n-----END RSA PRIVATE KEY----- b ghp_' + 'a'.repeat(36) + ' ' + c, c);
  assert.equal(r.redacted, 3);
  assert.doesNotMatch(r.text, /PRIVATE KEY|ghp_|[A-Z2-9]{4}-[A-Z2-9]{4}-/);
});

test('CLI 는 도구를 다 끈 인자로, 질문은 표준입력으로만, 빈 임시 폴더에서 실행', async () => {
  await withBridge({}, async (b, logs) => {
    const sys = '당신은 실험 도우미입니다. 규칙 ABC';
    for (const cli of ['gemini', 'claude', 'codex']) {
      const r = await ask(b, { cli, model: cli === 'codex' ? '' : 'sonnet', system: sys, messages: [{ role: 'user', content: '물의 끓는점은? "; rm -rf / & echo' }] }, { Origin: 'null' });
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.text, `${cli} 답: 물의 끓는점은? "; rm -rf / & echo`);
      assert.equal(r.headers['access-control-allow-origin'], 'null');
    }
    const [codex, gemini, claude] = ['codex', 'gemini', 'claude'].map((k) => logs().find((l) => l.kind === k));
    for (const l of [codex, gemini, claude]) {
      assert.match(l.input, /물의 끓는점/);
      assert.ok(!l.args.some((a) => /끓는점|rm -rf/.test(a)), '사용자 글이 명령 인자에 들어가면 안 됨');
      assert.equal(l.system, sys, '지침은 임시 파일로');
      assert.ok(l.cwd.includes('ai-bridge-'), '임시 폴더에서 실행');
      assert.ok(!fs.existsSync(l.cwd), '끝나면 임시 폴더를 지움');
    }
    const has = (l, ...xs) => { const s = l.args.join(' '); for (const x of xs) assert.ok(s.includes(x), `${l.kind}: ${x} 없음 → ${s}`); };
    has(claude, '-p', '--tools  --strict-mcp-config --mcp-config', '--disable-slash-commands', '--no-session-persistence', '--max-turns 1', '--system-prompt-file', '--model sonnet');
    assert.ok(!claude.args.some((a) => /dangerously|bypassPermissions|acceptEdits|--allowedTools/.test(a)));
    has(gemini, '-p ', '-o json', '--approval-mode default', '--policy', '-e none', '--allowed-mcp-server-names __none__', '-m sonnet');
    assert.ok(!gemini.args.some((a) => /yolo|auto_edit/.test(a)));
    assert.match(gemini.cwdFiles.join(','), /deny-all-tools\.toml/);
    has(codex, 'exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--sandbox read-only', 'approval_policy=never', 'web_search=disabled', '--disable shell_tool', '--disable unified_exec', '--disable computer_use', '--disable browser_use', '--disable apps', '--disable plugins');
    assert.equal(codex.args.at(-1), '-');
    assert.ok(!codex.args.some((a) => /danger-full-access|workspace-write|dangerously|approve-for-me/.test(a)));
    assert.equal(b.log().filter((e) => e.kind === 'ask').length, 3);
  });
});

test('지키기: Host·Origin·연결 코드·잠금·안내 페이지', async () => {
  await withBridge({ limits: { badCodesPerMinute: 3 } }, async (b) => {
    assert.equal((await req(b, { headers: { Host: 'evil.example:' + b.port } })).status, 421, 'DNS 리바인딩 막기');
    assert.equal((await req(b, { headers: { Origin: 'https://evil.example' } })).status, 403);
    const s0 = await req(b, { headers: { Origin: 'http://localhost:5181' } });
    assert.deepEqual([s0.status, s0.json.paired, s0.json.clis], [200, false, undefined], '코드 없이는 설치 목록도 안 보임');
    const s1 = await req(b, { headers: { Authorization: 'Bearer ' + b.code.toLowerCase() } });
    assert.equal(s1.json.paired, true);
    assert.deepEqual(s1.json.clis.map((c) => [c.id, c.installed]), [['gemini', true], ['claude', true], ['codex', true]]);
    const pre = await req(b, { method: 'OPTIONS', p: '/v1/ask', headers: { Origin: 'null', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers['access-control-allow-private-network'], 'true');
    assert.match(pre.headers['access-control-allow-headers'], /Authorization/);
    const body = { cli: 'claude', messages: [{ role: 'user', content: 'hi' }] };
    assert.equal((await ask(b, body, { Authorization: 'Bearer AAAA-BBBB-CCCC-DDDD' })).status, 401);
    assert.equal((await ask(b, body, { Authorization: '' })).status, 401);
    await ask(b, body, { Authorization: 'Bearer x' });
    const locked = await ask(b, body);
    assert.equal(locked.status, 429, '틀린 코드가 잦으면 맞는 코드도 잠시 막음');
    assert.match(locked.json.error, /잠갔습니다/);
    // 안내 페이지: 직접 열면 코드가 보이고, 다른 사이트 틀/요청으로는 못 읽음
    const page = await req(b, { p: '/' });
    assert.equal(page.status, 200);
    assert.ok(page.text.includes(b.code));
    assert.equal(page.headers['x-frame-options'], 'DENY');
    assert.equal((await req(b, { p: '/', headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await req(b, { p: '/', headers: { Origin: 'http://localhost:3000' } })).status, 403);
  });
});

test('한도·시간·오류·비밀값: 1분 횟수, 동시 실행, 시간 초과, 로그인 안내, 빈 답, 가리기', async () => {
  await withBridge({ limits: { perMinute: 6, concurrent: 1, queue: 0, timeoutMs: 1500 } }, async (b) => {
    const one = (content, cli = 'claude') => ask(b, { cli, messages: [{ role: 'user', content }] });
    const leak = await one('LEAK CODE 알려줘');
    assert.equal(leak.status, 200);
    assert.doesNotMatch(leak.json.text, /PRIVATE KEY|sk-ant-api03/);
    assert.ok(!leak.json.text.includes(b.code), '연결 코드도 답에서 가림');
    assert.equal(leak.json.redacted, 3);
    const slow = one('SLOW');
    await new Promise((r) => setTimeout(r, 200));
    const busy = await one('동시');
    assert.equal(busy.status, 429, '동시 실행 1개, 대기 0개');
    const timed = await slow;
    assert.equal(timed.status, 504);
    assert.match(timed.json.error, /초 안에 오지 않아/);
    for (const cli of ['claude', 'gemini', 'codex']) {
      const r = await one('NOLOGIN', cli);
      assert.equal(r.status, 401, cli);
      assert.equal(r.json.code, 'login');
      assert.match(r.json.error, /로그인되어 있지 않습니다/);
    }
    const over = await one('하나 더');
    assert.equal(over.status, 429, '1분에 6번');
    assert.match(over.json.error, /1분에 6번/);
  });
  await withBridge({ limits: { promptChars: 50 } }, async (b) => {
    assert.equal((await ask(b, { cli: 'claude', messages: [{ role: 'user', content: 'EMPTY' }] })).status, 502, '빈 답은 오류');
    assert.equal((await ask(b, { cli: 'claude', messages: [{ role: 'user', content: 'x'.repeat(60) }] })).status, 413);
    assert.equal((await ask(b, { cli: 'bash', messages: [{ role: 'user', content: 'x' }] })).status, 400);
    assert.equal((await ask(b, { cli: 'claude', model: 'x --dangerously-skip-permissions', messages: [{ role: 'user', content: 'x' }] })).status, 400, '모델 이름에 공백·인자 못 넣음');
    assert.equal((await ask(b, { cli: 'claude', messages: [] })).status, 400);
    assert.equal((await req(b, { method: 'POST', p: '/v1/ask', headers: { Authorization: 'Bearer ' + b.code, 'Content-Type': 'text/plain' }, body: 'x' })).status, 415);
  });
  assert.deepEqual(Object.keys(CLIS), ['gemini', 'claude', 'codex']);
});

test('설치 안 된 CLI 는 쉬운 말로', async () => {
  await withBridge({ commands: {}, resolveBin: async () => null }, async (b) => {
    const r = await ask(b, { cli: 'gemini', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(r.status, 503);
    assert.equal(r.json.code, 'not-installed');
    assert.match(r.json.error, /설치되어 있지 않습니다/);
  });
});

test('💬 AI 채팅 모듈 추천 낱말: CLI·GPT 요청은 잡고 click/client 같은 낱말은 안 잡음', () => {
  assert.ok(recommendSkills('코덱스로 답하는 질문 도우미').includes('aiChat'));
  assert.ok(!recommendSkills('버튼 click 하면 client 목록').includes('aiChat'));
});

// ── 앱 화면: 💬 AI 채팅 → ⚙ 연결 → 💻 내 컴퓨터 AI ──
const skills = { enabled: ['aiChat'] };
const appHtml = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>실험 도우미</title><style>body{margin:0;font-family:system-ui,"Noto Sans CJK KR",sans-serif} ${skillsCss(skills)} #chat{height:96vh;max-width:760px;margin:8px auto}</style></head>
<body><div id="chat"></div><script>${RUNTIME}\n${skillsRuntime(skills)}\napp.ai.mount('#chat', { title: '💬 실험 도우미', role: '과학 실험 도우미', suggestions: ['끓는점이 뭐예요?'] });</script></body></html>`;
const SHOTS = process.env.BRIDGE_SHOTS; // 화면 캡처를 남길 폴더 (선택)

test('앱 화면: 연결 창에서 💻 내 컴퓨터 AI 를 골라 코드 넣고 확인 → 하네스를 거쳐 CLI 로 답', { skip: !chromium && 'playwright 없음' }, async () => {
  await withBridge({}, async (b, logs) => {
    // 앱은 진짜 로컬 서버에서 연다 (크롬의 로컬 네트워크 접근 규칙: 가로챈 가짜 주소는 "공용"으로 보여 127.0.0.1 을 막음)
    const site = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(appHtml); });
    await new Promise((r) => site.listen(0, '127.0.0.1', r));
    const appUrl = `http://localhost:${site.address().port}/`;
    const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    try {
      for (const vp of [{ name: '휴대폰', width: 390, height: 844, isMobile: true, hasTouch: true }, { name: '컴퓨터', width: 1100, height: 760 }]) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: SHOTS ? 2 : 1 });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(appUrl);
        await page.evaluate(() => app.set('roster', [{ name: '김민준' }]));
        await page.click('.ide-ai-chip:has-text("AI 연결하기")');
        await page.click('.ide-ai-more'); // 처음에는 수업 코드 칸만 보임 → 선생님용 다른 방법 펼치기
        await page.click('.ide-ai-seg button[data-p="cli"]');
        assert.ok(await page.isVisible('.ide-ai-cli'));
        await page.click('.ide-ai-cli button[data-cli="claude"]');
        assert.equal(await page.inputValue('input[name="url"]'), 'http://127.0.0.1:47815');
        await page.fill('input[name="url"]', b.url);
        await page.click('.ide-ai-dlg .ide-ai-chip:has-text("연결 확인")');
        await page.waitForSelector('.ide-ai-dlg p.ide-ai-note:has-text("연결 다리를 찾았습니다")');
        await page.fill('input[name="key"]', b.code.toLowerCase());
        await page.click('.ide-ai-dlg .ide-ai-chip:has-text("연결 확인")');
        await page.waitForSelector('.ide-ai-dlg p.ide-ai-note:has-text("연결됨")');
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${vp.name}_1_연결창_내컴퓨터AI.png`) });
        await page.click('.ide-ai-dlg menu button.primary');
        await page.waitForSelector('.ide-ai-dlg', { state: 'detached' });
        const cfg = await page.evaluate(() => app.ai.provider());
        assert.deepEqual([cfg.provider, cfg.cli, cfg.label], ['cli', 'claude', 'Claude Code (내 컴퓨터)']);
        assert.equal(await page.evaluate(() => app.ai.configured), true);
        await page.fill('.ide-ai-input textarea', '김민준이 물의 끓는점을 물어봐요');
        await page.click('.ide-ai-send');
        await page.waitForSelector('.ide-ai-msg.ai .ide-ai-badge');
        const last = await page.locator('.ide-ai-msg.ai .ide-ai-body').last().textContent();
        assert.match(last, /claude 답: 김민준이 물의 끓는점을 물어봐요/, '답에서 가린 이름을 되돌림');
        const sent = logs().filter((l) => l.kind === 'claude').at(-1);
        assert.doesNotMatch(sent.input, /김민준/, 'CLI 에는 가린 이름만');
        assert.match(sent.input, /사람1/);
        assert.match(sent.system, /<자료>|지킬 것/);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${vp.name}_2_대화.png`) });
        // 연결 다리가 꺼지면 쉬운 말로 알려 준다
        await page.evaluate((u) => { const k = '__ideAi:실험 도우미'; const c = JSON.parse(localStorage.getItem(k)); c.url = u; localStorage.setItem(k, JSON.stringify(c)); }, 'http://127.0.0.1:9');
        const down = await page.evaluate(() => app.ai.ask('hi').then(() => 'ok', (e) => e.message));
        assert.match(down, /연결 다리가 꺼져 있습니다/);
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    } finally {
      await browser.close();
      site.close();
    }
  });
});
