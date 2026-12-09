// 💻 AI 연결 다리 (로컬 브리지)
// 만든 웹앱(브라우저)은 컴퓨터의 프로그램을 직접 실행할 수 없다. 이 작은 서버가 선생님 컴퓨터에서 돌면서
// 앱의 질문을 받아, 이미 로그인된 AI CLI (Gemini CLI · Claude Code · OpenAI Codex)를 "대화만" 하도록 실행하고 답을 돌려준다.
// API 키가 브라우저에 들어가지 않고, 선생님이 쓰는 구독 로그인을 그대로 쓴다.
//
// 지키는 것
//  - 이 컴퓨터(127.0.0.1)에서만 받는다. Host 머리글이 127.0.0.1/localhost 가 아니면 거절 (DNS 리바인딩 막기).
//  - 연결 코드(80비트, 처음 한 번 앱 ⚙ 연결 창에 붙여 넣기) 없이는 CLI 를 실행하지 않는다. 틀린 코드가 잦으면 잠시 잠근다.
//  - 받는 곳(Origin): 파일로 연 앱(null), 이 컴퓨터 주소(localhost·127.0.0.1), 설정에 더한 주소만.
//  - CLI 는 도구를 모두 끈 채 실행한다: 셸·파일 읽기/쓰기·웹·MCP·확장 기능 없음, 빈 임시 폴더에서, 기록 남기지 않음.
//    사용자 글은 명령 인자로 넣지 않고 표준입력과 임시 파일로만 넘긴다 (명령 주입 막기).
//  - 1분 횟수·동시 실행 수·글자 수·시간 한도, 답에서 비밀값(개인 키·토큰·연결 코드) 가리기.
// 이 파일은 node 기본 모듈만 쓴다 (다른 곳에 복사해 혼자 실행해도 됨: node ai-bridge.js).
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { resolveCli, spawnSpec, whichBin, setupState, startInstall, openLogin, loginStatus, PACKAGES } from './cli-setup.js';

export const BRIDGE_VERSION = '1';
export const DEFAULT_PORT = 47815;
const LIMITS = { bodyBytes: 256 * 1024, promptChars: 60000, messages: 40, outputBytes: 400 * 1024, timeoutMs: 180000, perMinute: 20, concurrent: 2, queue: 6, badCodesPerMinute: 20 };

// ── CLI 별 실행 방법 (2026-12 확인: claude 2.1.340, gemini 0.73.0, codex 0.174.0) ──
// 모든 인자는 고정 글자 또는 우리가 만든 임시 파일 경로뿐이다. 모델 이름만 검사한 뒤 넣는다.
const GEMINI_DENY_ALL = '[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\ndenyMessage = "이 연결에서는 도구를 쓸 수 없습니다."\n';
const CODEX_OFF = ['shell_tool', 'unified_exec', 'apply_patch_freeform', 'view_image', 'image_generation', 'browser_use', 'browser_use_external', 'computer_use', 'in_app_browser', 'apps', 'plugins', 'hooks', 'multi_agent', 'goals', 'tool_suggest'];
export const CLIS = {
  gemini: {
    id: 'gemini', label: 'Gemini CLI', bin: 'gemini', company: 'Google',
    login: '명령 창에서 gemini 를 한 번 실행해 Google 계정으로 로그인하세요.',
    models: ['flash', 'pro', 'flash-lite', 'auto'],
    // -p "" + 표준입력: 질문 전체는 stdin 으로. GEMINI_SYSTEM_MD: 기본 "코딩 도우미" 지침을 우리 지침 파일로 바꿈.
    // --policy 모든 도구 거절, -e none 확장 끔, MCP 서버 허용 목록을 없는 이름으로, 비대화 모드에서 묻는 도구는 거절됨.
    args: (f, model) => ['-p', '', '-o', 'json', '--approval-mode', 'default', '--policy', f.policy, '-e', 'none', '--allowed-mcp-server-names', '__none__', ...(model ? ['-m', model] : [])],
    // GEMINI_CLI_TRUST_WORKSPACE: 임시 폴더라 '믿는 폴더'가 아니어서 -p 실행이 막히는 것(0.73+)을 이번 실행만 풂. 도구는 위에서 다 꺼져 있음
    env: (f) => ({ GEMINI_SYSTEM_MD: f.system, GEMINI_CLI_TRUST_WORKSPACE: 'true', NO_COLOR: '1' }),
    parse: (out) => {
      const j = lastJson(out.stdout) || lastJson(out.stderr);
      if (!j) return { text: out.stdout.trim() };
      if (j.error) return { error: j.error.message || String(j.error) };
      return { text: String(j.response ?? '') };
    },
  },
  claude: {
    id: 'claude', label: 'Claude Code', bin: 'claude', company: 'Anthropic',
    login: '명령 창에서 claude 를 한 번 실행해 Claude 계정으로 로그인하세요.',
    models: ['sonnet', 'opus', 'haiku'],
    // --tools "" 내장 도구 전부 끔, --strict-mcp-config + 빈 MCP, 슬래시 명령·기록 끔, 한 턴만, 지침은 파일로 통째로 바꿈.
    args: (f, model) => ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--mcp-config', f.mcp, '--disable-slash-commands', '--no-session-persistence', '--max-turns', '1', '--permission-mode', 'default', '--system-prompt-file', f.system, ...(model ? ['--model', model] : [])],
    env: () => ({ NO_COLOR: '1' }),
    parse: (out) => {
      const j = lastJson(out.stdout) || lastJson(out.stderr);
      if (!j) return { text: out.stdout.trim() };
      if (j.is_error) return { error: String(j.result || j.subtype || 'Claude Code 오류') };
      return { text: String(j.result ?? '') };
    },
  },
  codex: {
    id: 'codex', label: 'OpenAI Codex (GPT)', bin: 'codex', company: 'OpenAI',
    login: '명령 창에서 codex 를 한 번 실행해 ChatGPT 계정으로 로그인하세요.',
    models: [],
    // exec - : stdin 으로 질문, 읽기 전용 샌드박스, 승인 묻지 않음(=거절), 웹 검색·셸·브라우저·앱·플러그인 끔,
    // 사용자 config.toml(MCP 서버 등)·규칙 파일 읽지 않음, 기록 남기지 않음, 기본 지침을 우리 지침 파일로 바꿈, 마지막 답만 파일로.
    args: (f, model) => ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only', '--color', 'never',
      // -c 값이 TOML 로 읽히지 않으면 글자 그대로 쓰인다 (따옴표 없이 넘겨 Windows 명령 창에서도 안전)
      '-c', 'approval_policy=never', '-c', 'web_search=disabled', '-c', 'model_instructions_file=' + f.system,
      ...CODEX_OFF.flatMap((x) => ['--disable', x]), '-C', f.dir, '-o', f.out, ...(model ? ['-m', model] : []), '-'],
    env: () => ({ NO_COLOR: '1' }),
    parse: (out) => ({ text: (out.lastMessage ?? '').trim() || '' }),
  },
};

function lastJson(s) {
  const t = String(s || '').trim();
  try { return JSON.parse(t); } catch {}
  const i = t.lastIndexOf('\n{');
  if (i >= 0) { try { return JSON.parse(t.slice(i + 1)); } catch {} }
  const a = t.indexOf('{');
  if (a >= 0) { try { return JSON.parse(t.slice(a)); } catch {} }
  return null;
}

// ── 연결 코드 ──
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode() {
  const b = crypto.randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += ALPHA[b[i] % ALPHA.length];
  return s.match(/.{4}/g).join('-');
}
export const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function codeOk(given, code) {
  const a = Buffer.from(normCode(given));
  const b = Buffer.from(normCode(code));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

export const configPath = (dir) => path.join(dir || path.join(os.homedir(), '.webapp-ide'), 'ai-bridge.json');
export function loadConfig(dir) {
  const p = configPath(dir);
  let c = {};
  try { c = JSON.parse(fs.readFileSync(p, 'utf8')) || {}; } catch {}
  let changed = false;
  if (!c.code || normCode(c.code).length !== 16) { c.code = newCode(); changed = true; }
  if (!Array.isArray(c.allowOrigins)) { c.allowOrigins = []; changed = true; }
  if (changed) saveConfig(c, dir);
  return c;
}
export function saveConfig(c, dir) {
  const p = configPath(dir);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(c, null, 2), { encoding: 'utf8', mode: 0o600 });
}

// ── 받는 곳 검사 ──
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
export function originAllowed(origin, extra = []) {
  if (origin == null || origin === '') return true; // 브라우저가 아닌 요청 (curl 등): 코드로만 지킴
  if (origin === 'null') return true; // 파일로 연 앱 (file://)
  if (LOCAL_ORIGIN.test(origin)) return true;
  return extra.some((o) => String(o).replace(/\/+$/, '').toLowerCase() === origin.toLowerCase());
}
export function validOriginSetting(o) {
  return /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(String(o || '').replace(/\/+$/, ''));
}
const hostAllowed = (host, port) => new RegExp('^(localhost|127\\.0\\.0\\.1|\\[::1\\])(:' + port + ')?$', 'i').test(String(host || ''));

// ── 질문 정리 ──
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g;
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(CTRL, '');
export function buildPrompt(messages) {
  const list = (Array.isArray(messages) ? messages : []).slice(-LIMITS.messages)
    .map((m) => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', content: clean(m && m.content) }))
    .filter((m) => m.content.trim());
  if (!list.length || list.at(-1).role !== 'user') return '';
  if (list.length === 1) return list[0].content;
  return '아래는 지금까지의 대화입니다. 마지막 [사용자] 말에 [AI] 로서 답만 쓰세요.\n\n' +
    list.map((m) => (m.role === 'user' ? '[사용자]\n' : '[AI]\n') + m.content).join('\n\n') + '\n\n[AI]\n';
}
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:\-/]{0,63}$/;

// 답에서 비밀값 가리기 (도구가 꺼져 있어 파일을 읽을 수는 없지만, 혹시 몰라 한 번 더)
export function redact(text, code) {
  let n = 0;
  let s = String(text || '');
  s = s.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, () => (n++, '[숨김: 개인 키]'));
  for (const re of [/sk-ant-[A-Za-z0-9_-]{10,}/g, /sk-[A-Za-z0-9_-]{20,}/g, /AIza[0-9A-Za-z_-]{30,}/g, /gh[pousr]_[A-Za-z0-9]{30,}/g, /ya29\.[A-Za-z0-9_-]{20,}/g]) s = s.replace(re, () => (n++, '[숨김]'));
  if (code) {
    const raw = normCode(code);
    const re = new RegExp(raw.match(/.{4}/g).join('[-\\s]?'), 'gi');
    s = s.replace(re, () => (n++, '[숨김]'));
  }
  return { text: s, redacted: n };
}

const loginOk = new Map();
function killTree(child) {
  if (!child || child.exitCode != null) return;
  if (process.platform === 'win32') {
    try { execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); } catch {}
  } else {
    try { child.kill('SIGKILL'); } catch {}
  }
}

// CLI 한 번 실행. commands: 시험용으로 { gemini: { command, prefix: [...] } } 처럼 실행 파일을 바꿔 끼울 수 있다.
export async function runCli({ cli, model = '', system = '', prompt, timeoutMs = LIMITS.timeoutMs, commands = {}, resolveBin = whichBin, toolsDir }) {
  const C = CLIS[cli];
  if (!C) throw Object.assign(new Error('모르는 CLI 입니다: ' + cli), { status: 400 });
  if (model && !MODEL_RE.test(model)) throw Object.assign(new Error('모델 이름에 쓸 수 없는 글자가 있습니다'), { status: 400 });
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ai-bridge-'));
  const f = { dir, system: path.join(dir, 'system.md'), policy: path.join(dir, 'deny-all-tools.toml'), mcp: path.join(dir, 'no-mcp.json'), out: path.join(dir, 'answer.txt') };
  try {
    await fsp.writeFile(f.system, clean(system) || '당신은 친절한 도우미입니다. 한국어로 답하세요.', 'utf8');
    if (cli === 'gemini') await fsp.writeFile(f.policy, GEMINI_DENY_ALL, 'utf8');
    if (cli === 'claude') await fsp.writeFile(f.mcp, '{"mcpServers":{}}', 'utf8');
    const args = C.args(f, model);
    // 제작기 폴더에 설치한 것 → 컴퓨터에 깔린 것 순서로 찾는다. .cmd(npm 전역 설치)만 cmd.exe 를 거치고 인자를 검사해 감싼다
    const found = await resolveCli(cli, { commands, resolveBin, dir: toolsDir });
    if (!found) throw Object.assign(new Error(C.label + ' 가 이 컴퓨터에 설치되어 있지 않습니다. 연결 다리 창에서 [설치] 를 눌러 주세요.'), { status: 503, code: 'not-installed' });
    // 로그인 안 된 CLI 는 (특히 Codex) 답 없이 오래 다시 연결하므로, 먼저 확인해 바로 알려 준다. 로그인 된 것은 5분 기억
    const key = cli + '|' + found.command;
    if (!(loginOk.get(key) > Date.now() - 300000)) {
      const st = await loginStatus(cli, { resolved: found });
      if (st.loggedIn === false) throw Object.assign(new Error(C.label + ' 에 로그인되어 있지 않습니다. 연결 다리 창에서 [로그인] 을 눌러 주세요.'), { status: 401, code: 'login' });
      loginOk.set(key, Date.now());
    }
    const { command, args: finalArgs, shell } = spawnSpec(found, args);
    const started = Date.now();
    const out = await new Promise((resolve, reject) => {
      const child = spawn(command, finalArgs, { cwd: dir, shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...C.env(f) } });
      let stdout = '', stderr = '', size = 0, done = false;
      const finish = (fn) => { if (done) return; done = true; clearTimeout(timer); fn(); };
      const timer = setTimeout(() => finish(() => { killTree(child); reject(Object.assign(new Error(C.label + ' 답이 ' + Math.round(timeoutMs / 1000) + '초 안에 오지 않아 멈췄습니다.'), { status: 504 })); }), timeoutMs);
      const take = (buf, which) => {
        size += buf.length;
        if (size > LIMITS.outputBytes) return finish(() => { killTree(child); reject(Object.assign(new Error('답이 너무 길어 멈췄습니다.'), { status: 502 })); });
        if (which === 1) stdout += buf.toString('utf8'); else stderr += buf.toString('utf8');
      };
      child.stdout.on('data', (b) => take(b, 1));
      child.stderr.on('data', (b) => take(b, 2));
      child.on('error', (e) => finish(() => reject(Object.assign(new Error(C.label + ' 를 실행하지 못했습니다: ' + e.message), { status: 503, code: 'not-installed' }))));
      child.on('close', (code) => finish(() => resolve({ stdout, stderr, code })));
      child.stdin.on('error', () => {});
      child.stdin.end(prompt, 'utf8');
    });
    const strip = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
    out.stdout = strip(out.stdout);
    out.stderr = strip(out.stderr);
    if (cli === 'codex') { try { out.lastMessage = await fsp.readFile(f.out, 'utf8'); } catch { out.lastMessage = ''; } }
    const r = C.parse(out);
    const errText = r.error || (!r.text && out.code !== 0 ? (out.stderr || out.stdout).trim().split('\n').slice(-3).join(' ') : '');
    if (errText || !r.text) {
      const msg = String(errText || '빈 답');
      const loginIssue = /log ?in|sign(ed)? in|auth|credential|unauthori[sz]ed|401|api key|GEMINI_API_KEY|manual authorization/i.test(msg);
      const limitIssue = /rate|quota|limit|429|too many|usage/i.test(msg);
      throw Object.assign(new Error(loginIssue ? C.label + ' 에 로그인되어 있지 않습니다. 연결 다리 창에서 [로그인] 을 눌러 주세요.' : limitIssue ? C.label + ' 사용 한도에 걸렸습니다. 조금 뒤에 다시 물어보세요.' : C.label + ' 오류: ' + msg.slice(0, 300)), { status: loginIssue ? 401 : limitIssue ? 429 : 502, code: loginIssue ? 'login' : limitIssue ? 'limit' : 'cli-error' });
    }
    return { text: r.text, ms: Date.now() - started };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ── 서버 ──
// 설치·로그인 상태 (withLogin: 로그인 확인까지 — CLI 를 잠깐 실행하므로 1~2초 걸림)
export async function detectClis(commands = {}, resolveBin = whichBin, { withLogin = false, toolsDir } = {}) {
  return Promise.all(Object.values(CLIS).map(async (C) => {
    const st = await setupState(C.id, { commands, resolveBin, dir: toolsDir, withLogin });
    return { id: C.id, label: C.label, company: C.company, models: C.models, login: C.login, size: PACKAGES[C.id].size, ...st };
  }));
}

// 사람이 보는 준비 페이지: 연결 코드 + CLI 마다 ① 설치 ② 로그인 ③ 시험 버튼 (휴대폰 설정 화면처럼 한 줄씩)
const STATUS_PAGE = (s) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>💻 AI 연결 다리</title>
<style>
body{font:16px/1.55 system-ui,-apple-system,"Malgun Gothic",sans-serif;max-width:600px;margin:0 auto;padding:20px 16px 40px;color:#1f2430;background:#f6f7fb}
h1{font-size:22px;margin:4px 0 6px}.muted{color:#6b7280;font-size:14px}
.card{background:#fff;border:1px solid #e3e6ef;border-radius:16px;padding:14px 16px;margin:12px 0}
.code{display:flex;align-items:center;justify-content:space-between;gap:8px;font:700 clamp(17px,5vw,24px) ui-monospace,monospace;letter-spacing:1px;white-space:nowrap}
button{font:inherit;font-size:15px;min-height:42px;padding:0 16px;border-radius:12px;border:1px solid #5b5bd6;background:#5b5bd6;color:#fff;cursor:pointer;white-space:nowrap}
button.sub{background:#fff;color:#3d3db8;border-color:#d6d9f5}button:disabled{opacity:.5;cursor:default}
.cli{display:grid;gap:8px}.cli-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cli-head b{font-size:17px;white-space:nowrap}.cli-head .muted{flex:1}
.steps{display:flex;gap:6px}.step{flex:1;text-align:center;font-size:13px;padding:6px 4px;border-radius:10px;background:#f1f2f7;color:#6b7280}
.step.done{background:#e8f7ef;color:#1f7a4d;font-weight:600}.step.now{background:#ececff;color:#3d3db8;font-weight:600}
.msg{font-size:14px}.msg:empty{display:none}.msg.ok{color:#1f7a4d}.msg.err{color:#b4232c}
.spin{display:inline-block;width:14px;height:14px;border:2px solid #c9cbf3;border-top-color:#5b5bd6;border-radius:50%;animation:s 1s linear infinite;vertical-align:-2px;margin-right:6px}@keyframes s{to{transform:rotate(360deg)}}
</style></head><body>
<h1>💻 AI 연결 다리가 켜져 있어요</h1>
<p class="muted">만든 앱의 <b>⚙ AI 연결 → 💻 내 컴퓨터 AI</b> 에 아래 코드를 넣으면, 이 컴퓨터에 로그인된 AI 로 답합니다. 처음이면 아래에서 쓸 AI 를 <b>설치 → 로그인 → 시험</b> 순서로 눌러 주세요.</p>
<div class="card code"><span id="c">${s.code}</span><button type="button" class="sub" id="copy">복사</button></div>
<div id="list"></div>
<p class="muted">이 컴퓨터에서만 받습니다. AI 는 대화만 하고 파일·명령·웹은 쓰지 않습니다. 설치 위치: 사용자 폴더의 .webapp-ide (관리자 권한 필요 없음). 이 창이나 검은 명령 창을 닫으면 다리가 꺼집니다.</p>
<script>
const NONCE = ${JSON.stringify(s.nonce)};
const call = (m, u, b) => fetch(u, { method: m, headers: { 'X-Setup-Nonce': NONCE, ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; });
const msgs = {}; const waiting = {};
document.getElementById('copy').onclick = (e) => navigator.clipboard.writeText(document.getElementById('c').textContent).then(() => { e.target.textContent = '복사됨 ✓'; });
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
function draw(clis) {
  const list = document.getElementById('list');
  list.innerHTML = clis.map((c) => {
    const job = c.job && (c.job.state === 'running' || c.job.state === 'queued');
    const queued = c.job && c.job.state === 'queued';
    const step = !c.installed ? 1 : !c.loggedIn ? 2 : 3;
    const btn = job ? '<button disabled><span class="spin"></span>' + (queued ? '설치 대기 중…' : '설치 중…') + '</button>'
      : !c.installed ? '<button data-do="install" data-id="' + c.id + '">설치</button>'
      : !c.loggedIn ? (waiting[c.id] ? '<button disabled><span class="spin"></span>기다리는 중…</button>' : '<button data-do="login" data-id="' + c.id + '">로그인</button>')
      : '<button class="sub" data-do="test" data-id="' + c.id + '">시험</button>';
    const m = msgs[c.id] || (queued ? { t: '앞의 설치가 끝나면 이어서 설치합니다.' } : job ? { t: '인터넷에서 내려받는 중입니다 (' + esc(c.size) + ', 1~5분). 창을 닫지 마세요.' } : c.job && c.job.state === 'error' ? { t: c.job.error, cls: 'err' } : null);
    return '<div class="card cli"><div class="cli-head"><b>' + esc(c.label) + '</b><span class="muted">' + esc(c.company) + '</span>' + btn + '</div>' +
      '<div class="steps"><span class="step ' + (step > 1 ? 'done' : 'now') + '">① 설치' + (step > 1 ? ' ✓' : '') + '</span><span class="step ' + (step > 2 ? 'done' : step === 2 ? 'now' : '') + '">② 로그인' + (step > 2 ? ' ✓' : '') + '</span><span class="step ' + (step === 3 ? 'now' : '') + '">③ 시험</span></div>' +
      '<div class="msg ' + (m && m.cls ? m.cls : '') + '">' + (m ? esc(m.t) : '') + '</div></div>';
  }).join('');
}
let timer = null;
async function refresh() {
  try {
    const st = await call('GET', '/setup/state');
    for (const c of st.clis) if (waiting[c.id] && c.loggedIn) { delete waiting[c.id]; msgs[c.id] = { t: '로그인됐어요 ✓ 이제 [시험] 을 눌러 보세요. 열린 검은 창은 닫아도 됩니다.', cls: 'ok' }; }
    draw(st.clis);
    const busy = st.clis.some((c) => (c.job && (c.job.state === 'running' || c.job.state === 'queued')) || waiting[c.id]);
    clearTimeout(timer);
    if (busy) timer = setTimeout(refresh, 2500);
  } catch (e) { document.getElementById('list').innerHTML = '<div class="card msg err">' + esc(e.message) + '</div>'; }
}
document.getElementById('list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-do]'); if (!b) return;
  const id = b.dataset.id, what = b.dataset.do;
  b.disabled = true;
  try {
    if (what === 'install') { msgs[id] = null; await call('POST', '/setup/install', { cli: id }); }
    if (what === 'login') { await call('POST', '/setup/login', { cli: id }); waiting[id] = Date.now(); msgs[id] = { t: '검은 창과 브라우저가 열려요. 브라우저에서 계정으로 로그인하고 [허용] 을 누르세요. 다 되면 여기가 저절로 바뀝니다.' }; setTimeout(() => { if (waiting[id]) { delete waiting[id]; msgs[id] = { t: '아직 로그인이 확인되지 않았어요. 다시 [로그인] 을 눌러 주세요.', cls: 'err' }; refresh(); } }, 600000); }
    if (what === 'test') { msgs[id] = { t: '물어보는 중… (10~60초)' }; refresh(); const r = await call('POST', '/setup/test', { cli: id }); msgs[id] = r.ok ? { t: '✓ 답함 (' + (r.ms / 1000).toFixed(1) + '초): ' + r.text, cls: 'ok' } : { t: r.error, cls: 'err' }; }
  } catch (err) { msgs[id] = { t: err.message, cls: 'err' }; }
  refresh();
});
refresh();
</script>
</body></html>`;

// startBridge → { url, port, close(), code, setCode(), status() }
export async function startBridge(opts = {}) {
  const cfgDir = opts.configDir;
  const cfg = loadConfig(cfgDir);
  if (opts.newCode) { cfg.code = newCode(); saveConfig(cfg, cfgDir); }
  const state = {
    code: opts.code || cfg.code,
    allowOrigins: [...new Set([...(cfg.allowOrigins || []), ...(opts.allowOrigins || [])].filter(validOriginSetting))],
    commands: opts.commands || {},
    resolveBin: opts.resolveBin || whichBin,
    limits: { ...LIMITS, ...(opts.limits || {}) },
    recent: [], bad: [], lockedUntil: 0, running: 0, waiting: [],
    log: [],
    onLog: opts.onLog || (() => {}),
    toolsDir: opts.toolsDir,
    loginDryRun: !!opts.loginDryRun,
    npmCommand: opts.npmCommand,
    nonce: crypto.randomBytes(18).toString('base64url'),
  };
  let port = opts.port ?? cfg.port ?? DEFAULT_PORT;

  const json = (res, status, body, origin) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      ...(origin != null ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
    });
    res.end(JSON.stringify(body));
  };
  const note = (entry) => { const e = { ts: new Date().toISOString(), ...entry }; state.log.push(e); if (state.log.length > 100) state.log.shift(); state.onLog(e); };

  const acquire = () => new Promise((resolve, reject) => {
    if (state.running < state.limits.concurrent) { state.running++; return resolve(); }
    if (state.waiting.length >= state.limits.queue) return reject(Object.assign(new Error('질문이 너무 많이 밀려 있습니다. 잠시 뒤에 다시 물어보세요.'), { status: 429 }));
    state.waiting.push(resolve);
  });
  const release = () => { const next = state.waiting.shift(); if (next) next(); else state.running--; };

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const acao = origin != null && originAllowed(origin, state.allowOrigins) ? origin : null;
    try {
      if (!hostAllowed(req.headers.host, port)) return json(res, 421, { error: '이 컴퓨터 주소(127.0.0.1)로만 받습니다.' });
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/') {
        // 사람이 보는 안내 페이지: 다른 사이트가 틀(iframe)로 넣거나 읽지 못하게
        // 주소창·링크로 여는 것(새 탭 문서)은 되고, 다른 사이트가 틀(iframe)이나 fetch 로 읽는 것은 막는다
        const site = req.headers['sec-fetch-site'];
        const topNav = req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document';
        if (origin != null || (site && !['none', 'same-origin'].includes(site) && !topNav)) return json(res, 403, { error: '다른 곳에서 열 수 없습니다.' });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' });
        return res.end(STATUS_PAGE({ code: state.code, port, nonce: state.nonce }));
      }
      // 준비 페이지의 버튼들 (설치·로그인·시험): 이 페이지에서만 — 같은 주소 + 페이지에 심은 일회용 값
      if (url.pathname.startsWith('/setup/')) {
        const self = new RegExp('^http://(localhost|127\\.0\\.0\\.1|\\[::1\\]):' + port + '$', 'i');
        const sameSite = !req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin';
        if ((origin != null && !self.test(origin)) || !sameSite || req.headers['x-setup-nonce'] !== state.nonce) return json(res, 403, { error: '연결 다리 창에서만 할 수 있습니다. 창을 새로 고쳐 주세요.' });
        const setupOpts = { withLogin: true, toolsDir: state.toolsDir };
        if (req.method === 'GET' && url.pathname === '/setup/state') return json(res, 200, { clis: await detectClis(state.commands, state.resolveBin, setupOpts) });
        if (req.method !== 'POST') return json(res, 405, { error: 'POST 로' });
        const chunks = [];
        for await (const c of req) { chunks.push(c); if (chunks.length > 20) break; }
        let body = {};
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
        const id = String(body.cli || '');
        if (!CLIS[id]) return json(res, 400, { error: '모르는 CLI' });
        if (url.pathname === '/setup/install') { note({ kind: 'install', cli: id }); return json(res, 200, { job: startInstall(id, { dir: state.toolsDir, npmCommand: state.npmCommand }) }); }
        if (url.pathname === '/setup/login') { note({ kind: 'login', cli: id }); return json(res, 200, await openLogin(id, { commands: state.commands, resolveBin: state.resolveBin, dir: state.toolsDir, dryRun: state.loginDryRun })); }
        if (url.pathname === '/setup/test') {
          try {
            const r = await runCli({ cli: id, system: '한국어로 아주 짧게 답하세요.', prompt: '연결 시험입니다. "연결됐어요" 한 마디만 답하세요.', timeoutMs: 120000, commands: state.commands, resolveBin: state.resolveBin, toolsDir: state.toolsDir });
            return json(res, 200, { ok: true, text: redact(r.text, state.code).text.slice(0, 200), ms: r.ms });
          } catch (e) { return json(res, 200, { ok: false, error: e.message }); }
        }
        return json(res, 404, { error: '없는 주소' });
      }
      if (!url.pathname.startsWith('/v1/')) return json(res, 404, { error: '없는 주소' });
      if (origin != null && !acao) return json(res, 403, { error: '이 앱 주소(' + String(origin).slice(0, 80) + ')는 허락되지 않았습니다. 연결 다리 설정의 허락할 주소에 더하세요.' });
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': acao || '*', Vary: 'Origin',
          'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600',
        });
        return res.end();
      }
      const now = Date.now();
      const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const checkCode = () => {
        if (now < state.lockedUntil) throw Object.assign(new Error('틀린 연결 코드가 너무 많아 1분 동안 잠갔습니다.'), { status: 429 });
        if (codeOk(auth, state.code)) return true;
        state.bad = state.bad.filter((t) => now - t < 60000);
        state.bad.push(now);
        if (state.bad.length >= state.limits.badCodesPerMinute) { state.lockedUntil = now + 60000; state.bad = []; note({ kind: 'lock' }); }
        return false;
      };
      if (req.method === 'GET' && url.pathname === '/v1/status') {
        const base = { ok: true, app: 'webapp-ide-ai-bridge', version: BRIDGE_VERSION };
        if (!auth) return json(res, 200, { ...base, paired: false }, acao);
        if (!checkCode()) return json(res, 401, { ...base, paired: false, error: '연결 코드가 맞지 않습니다.' }, acao);
        return json(res, 200, { ...base, paired: true, clis: await detectClis(state.commands, state.resolveBin, { withLogin: url.searchParams.get('login') === '1', toolsDir: state.toolsDir }) }, acao);
      }
      if (req.method === 'POST' && url.pathname === '/v1/ask') {
        if (!checkCode()) return json(res, 401, { error: '연결 코드가 맞지 않습니다. 앱의 ⚙ AI 연결에서 코드를 다시 넣어 주세요.' }, acao);
        if (!/application\/json/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'JSON 으로 보내 주세요' }, acao);
        state.recent = state.recent.filter((t) => now - t < 60000);
        if (state.recent.length >= state.limits.perMinute) return json(res, 429, { error: '1분에 ' + state.limits.perMinute + '번까지 물을 수 있습니다.' }, acao);
        let size = 0;
        const chunks = [];
        for await (const c of req) { size += c.length; if (size > state.limits.bodyBytes) return json(res, 413, { error: '질문이 너무 깁니다.' }, acao); chunks.push(c); }
        let body;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'JSON 형식이 아닙니다' }, acao); }
        const cli = String(body.cli || '');
        if (!CLIS[cli]) return json(res, 400, { error: 'cli 는 gemini · claude · codex 중 하나여야 합니다' }, acao);
        const prompt = buildPrompt(body.messages);
        if (!prompt) return json(res, 400, { error: '질문이 비어 있습니다' }, acao);
        const system = clean(body.system);
        if (prompt.length + system.length > state.limits.promptChars) return json(res, 413, { error: '질문과 자료가 너무 깁니다 (' + state.limits.promptChars + '자까지).' }, acao);
        state.recent.push(now);
        await acquire();
        try {
          const r = await runCli({ cli, model: String(body.model || '').trim(), system, prompt, timeoutMs: state.limits.timeoutMs, commands: state.commands, resolveBin: state.resolveBin, toolsDir: state.toolsDir });
          const red = redact(r.text, state.code);
          note({ kind: 'ask', cli, origin: origin ?? '', chars: prompt.length, ms: r.ms, ok: true, redacted: red.redacted });
          return json(res, 200, { text: red.text, cli, model: body.model || '', ms: r.ms, redacted: red.redacted }, acao);
        } finally { release(); }
      }
      return json(res, 404, { error: '없는 주소' }, acao);
    } catch (e) {
      note({ kind: 'error', message: e.message });
      return json(res, e.status || 500, { error: e.message, code: e.code }, acao);
    }
  });
  server.headersTimeout = 20000;
  server.requestTimeout = state.limits.timeoutMs + 30000;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { port = server.address().port; resolve(); });
  });
  return {
    url: 'http://127.0.0.1:' + port,
    get port() { return port; },
    get code() { return state.code; },
    server,
    newCode() { state.code = newCode(); const c = loadConfig(cfgDir); c.code = state.code; saveConfig(c, cfgDir); return state.code; },
    setAllowOrigins(list) { state.allowOrigins = (list || []).filter(validOriginSetting); const c = loadConfig(cfgDir); c.allowOrigins = state.allowOrigins; saveConfig(c, cfgDir); return state.allowOrigins; },
    get allowOrigins() { return state.allowOrigins.slice(); },
    log: () => state.log.slice(),
    clis: (withLogin = false) => detectClis(state.commands, state.resolveBin, { withLogin, toolsDir: state.toolsDir }),
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}
