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
    env: (f) => ({ GEMINI_SYSTEM_MD: f.system, NO_COLOR: '1' }),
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

// ── CLI 찾기 ──
function whichBin(bin) {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(finder, [bin], { timeout: 5000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const lines = String(stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      resolve(lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0] || null);
    });
  });
}

// cmd.exe 를 거쳐야 하는 .cmd 실행 파일(npm 설치)일 때 인자를 안전하게 감싼다. 위험한 글자가 있으면 실행하지 않는다.
function winQuote(a) {
  if (/["%^&|<>!\r\n]/.test(a)) throw new Error('실행 인자에 쓸 수 없는 글자가 있어 멈췄습니다 (폴더 이름을 확인하세요)');
  return a === '' ? '""' : /[\s()]/.test(a) ? '"' + a + '"' : a;
}

function killTree(child) {
  if (!child || child.exitCode != null) return;
  if (process.platform === 'win32') {
    try { execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); } catch {}
  } else {
    try { child.kill('SIGKILL'); } catch {}
  }
}

// CLI 한 번 실행. commands: 시험용으로 { gemini: { command, prefix: [...] } } 처럼 실행 파일을 바꿔 끼울 수 있다.
export async function runCli({ cli, model = '', system = '', prompt, timeoutMs = LIMITS.timeoutMs, commands = {}, resolveBin = whichBin }) {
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
    const over = commands[cli];
    let command, finalArgs, shell = false;
    if (over) {
      command = over.command;
      finalArgs = [...(over.prefix || []), ...args];
    } else {
      const found = await resolveBin(C.bin);
      if (!found) throw Object.assign(new Error(C.label + ' 가 이 컴퓨터에 설치되어 있지 않습니다.'), { status: 503, code: 'not-installed' });
      command = found;
      finalArgs = args;
      if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(found)) {
        shell = true;
        command = winQuote(found);
        finalArgs = args.map(winQuote);
      }
    }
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
      const loginIssue = /log ?in|sign(ed)? in|auth|credential|unauthori[sz]ed|401|api key|GEMINI_API_KEY/i.test(msg);
      const limitIssue = /rate|quota|limit|429|too many|usage/i.test(msg);
      throw Object.assign(new Error(loginIssue ? C.label + ' 에 로그인되어 있지 않습니다. ' + C.login : limitIssue ? C.label + ' 사용 한도에 걸렸습니다. 조금 뒤에 다시 물어보세요.' : C.label + ' 오류: ' + msg.slice(0, 300)), { status: loginIssue ? 401 : limitIssue ? 429 : 502, code: loginIssue ? 'login' : limitIssue ? 'limit' : 'cli-error' });
    }
    return { text: r.text, ms: Date.now() - started };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ── 서버 ──
export async function detectClis(commands = {}, resolveBin = whichBin) {
  const out = [];
  for (const C of Object.values(CLIS)) {
    const path_ = commands[C.id] ? commands[C.id].command : await resolveBin(C.bin);
    out.push({ id: C.id, label: C.label, company: C.company, installed: !!path_, models: C.models, login: C.login });
  }
  return out;
}

const STATUS_PAGE = (s) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>💻 AI 연결 다리</title>
<style>body{font:16px/1.6 system-ui,"Malgun Gothic",sans-serif;max-width:560px;margin:24px auto;padding:0 16px;color:#1f2430}h1{font-size:22px}.code{font:700 26px ui-monospace,monospace;letter-spacing:2px;background:#f3f3ff;border:1px solid #d6d9f5;border-radius:12px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:8px}button{font:inherit;font-size:15px;min-height:40px;padding:0 14px;border-radius:10px;border:1px solid #5b5bd6;background:#5b5bd6;color:#fff;cursor:pointer}li{margin:6px 0}.muted{color:#6b7280;font-size:14px}.ok{color:#1f7a4d}.no{color:#9a5b00}</style></head><body>
<h1>💻 AI 연결 다리가 켜져 있어요</h1>
<p>만든 앱의 <b>⚙ AI 연결</b> 창에서 <b>💻 내 컴퓨터 AI</b> 를 고르고 아래 코드를 붙여 넣으세요. 처음 한 번만 하면 됩니다.</p>
<div class="code"><span id="c">${s.code}</span><button type="button" onclick="navigator.clipboard.writeText(document.getElementById('c').textContent).then(()=>this.textContent='복사됨 ✓')">복사</button></div>
<h3>이 컴퓨터의 AI CLI</h3><ul>${s.clis.map((c) => `<li class="${c.installed ? 'ok' : 'no'}">${c.installed ? '✓' : '✗'} ${c.label} <span class="muted">${c.installed ? '설치됨 · 처음이면 ' + c.login : '설치되어 있지 않음'}</span></li>`).join('')}</ul>
<p class="muted">주소: http://127.0.0.1:${s.port} · 이 컴퓨터에서만 받습니다. AI 는 대화만 하고 파일·명령·웹은 쓰지 않습니다. 이 창(또는 검은 명령 창)을 닫으면 다리가 꺼집니다. 코드가 새어 나갔다면 다리를 끄고 <code>--new-code</code> 로 다시 켜세요.</p>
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
        if (origin != null || (req.headers['sec-fetch-site'] && !['none', 'same-origin'].includes(req.headers['sec-fetch-site']))) return json(res, 403, { error: '다른 곳에서 열 수 없습니다.' });
        const clis = await detectClis(state.commands, state.resolveBin);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' });
        return res.end(STATUS_PAGE({ code: state.code, clis, port }));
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
        return json(res, 200, { ...base, paired: true, clis: await detectClis(state.commands, state.resolveBin) }, acao);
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
          const r = await runCli({ cli, model: String(body.model || '').trim(), system, prompt, timeoutMs: state.limits.timeoutMs, commands: state.commands, resolveBin: state.resolveBin });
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
    clis: () => detectClis(state.commands, state.resolveBin),
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}
