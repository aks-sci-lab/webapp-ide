// AI CLI 준비 도우미: 설치 → 로그인 → 확인을 버튼으로.
// 명령 창을 몰라도 되게, 관리자 권한 없이 제작기 전용 폴더(~/.webapp-ide/cli-tools)에 npm 으로 설치하고,
// 로그인은 그 CLI 의 공식 로그인 명령을 새 창으로 띄워 브라우저에서 하게 한 뒤, 로그인 됐는지 스스로 확인한다.
// node 기본 모듈만 쓴다 (lib/ai-bridge.js 와 함께 혼자 실행 가능).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

export const PACKAGES = {
  gemini: { pkg: '@google/gemini-cli', bin: 'gemini', size: '약 100MB', node: 20 },
  claude: { pkg: '@anthropic-ai/claude-code', bin: 'claude', size: '약 200MB', node: 18 },
  codex: { pkg: '@openai/codex', bin: 'codex', size: '약 150MB', node: 16 },
};
export const toolsDir = (dir) => dir || process.env.WEBAPP_IDE_CLI_DIR || path.join(os.homedir(), '.webapp-ide', 'cli-tools');

export function whichBin(bin) {
  const finder = process.platform === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(finder, [bin], { timeout: 5000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const lines = String(stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      resolve(lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0] || null);
    });
  });
}

// 제작기 폴더에 설치한 CLI 의 실행 파일: package.json 의 bin 을 읽어 node 로 직접(.js) 또는 그대로(실행 파일) 실행 → 셸을 거치지 않음
export function localEntry(id, dir) {
  const P = PACKAGES[id];
  if (!P) return null;
  const root = path.join(toolsDir(dir), 'node_modules', ...P.pkg.split('/'));
  try {
    const j = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const rel = typeof j.bin === 'string' ? j.bin : j.bin && (j.bin[P.bin] || Object.values(j.bin)[0]);
    if (!rel) return null;
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) return null;
    const js = /\.(c|m)?js$/i.test(file);
    return { command: js ? process.execPath : file, prefix: js ? [file] : [], source: 'local', version: j.version || '' };
  } catch {
    return null;
  }
}

// 어디서 실행할지: 시험용 바꿔 끼우기 → 제작기 폴더 설치 → 컴퓨터에 이미 깔린 것(PATH)
export async function resolveCli(id, { commands = {}, dir, resolveBin = whichBin } = {}) {
  if (commands[id]) return { command: commands[id].command, prefix: commands[id].prefix || [], source: 'test' };
  const local = localEntry(id, dir);
  if (local) return local;
  const P = PACKAGES[id];
  const found = P && (await resolveBin(P.bin));
  return found ? { command: found, prefix: [], source: 'system', viaCmd: process.platform === 'win32' && /\.(cmd|bat)$/i.test(found) } : null;
}

// cmd.exe 를 거쳐야 하는 .cmd 실행 파일(npm 이 PATH 에 깐 것)일 때 인자를 안전하게 감싼다
export function winQuote(a) {
  if (/["%^&|<>!\r\n]/.test(a)) throw new Error('실행 인자에 쓸 수 없는 글자가 있어 멈췄습니다 (폴더 이름을 확인하세요)');
  return a === '' ? '""' : /[\s()]/.test(a) ? '"' + a + '"' : a;
}
export function spawnSpec(r, args) {
  if (r.viaCmd) return { command: winQuote(r.command), args: args.map(winQuote), shell: true };
  return { command: r.command, args: [...r.prefix, ...args], shell: false };
}

function run(r, args, { timeoutMs = 20000, input = '', env = {} } = {}) {
  return new Promise((resolve) => {
    const s = spawnSpec(r, args);
    let out = '', err = '', done = false;
    const child = spawn(s.command, s.args, { shell: s.shell, windowsHide: true, env: { ...process.env, NO_COLOR: '1', ...env } });
    const t = setTimeout(() => { if (!done) { done = true; try { child.kill(); } catch {} resolve({ code: -1, out, err, timeout: true }); } }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => { if (!done) { done = true; clearTimeout(t); resolve({ code: -1, out, err: String(e.message) }); } });
    child.on('close', (code) => { if (!done) { done = true; clearTimeout(t); resolve({ code, out, err }); } });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

// ── 로그인 됐는지 ──
const geminiHome = () => path.join(process.env.GEMINI_CLI_HOME || os.homedir(), '.gemini');
export async function loginStatus(id, opts = {}) {
  const r = opts.resolved || (await resolveCli(id, opts));
  if (!r) return { loggedIn: false, detail: '설치되어 있지 않음' };
  if (id === 'claude') {
    const x = await run(r, ['auth', 'status'], { timeoutMs: 20000 });
    // sure: 로그인 안 된 것이 분명할 때만 (명령이 실패했거나 답을 읽지 못한 것과 구별 — lib/cli-login.js 가 이것으로 "🟠 로그인 필요"를 정한다)
    try { const j = JSON.parse(x.out.trim()); return { loggedIn: !!j.loggedIn, ...(j.loggedIn ? {} : { sure: true }), detail: j.loggedIn ? (j.authMethod === 'claude.ai' ? 'Claude 계정' : String(j.authMethod || '')) : '로그인 안 됨' }; } catch {}
    return { loggedIn: x.code === 0 && /logged ?in/i.test(x.out) && !/not logged/i.test(x.out), detail: '' };
  }
  if (id === 'codex') {
    const x = await run(r, ['login', 'status'], { timeoutMs: 20000 });
    const t = (x.out + '\n' + x.err).trim();
    const ok = x.code === 0 && /logged in/i.test(t) && !/not logged/i.test(t);
    return { loggedIn: ok, ...(!ok && /not logged[ -]?in/i.test(t) ? { sure: true } : {}), detail: ok ? (/chatgpt/i.test(t) ? 'ChatGPT 계정' : 'API 키') : '로그인 안 됨' };
  }
  if (id === 'gemini') {
    if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return { loggedIn: true, detail: 'API 키(환경 변수)' };
    const ok = fs.existsSync(path.join(geminiHome(), 'oauth_creds.json'));
    return { loggedIn: ok, detail: ok ? 'Google 계정' : '로그인 안 됨' };
  }
  return { loggedIn: false, detail: '' };
}

// ── 설치 (작업은 컴퓨터 안 하나만, 같은 CLI 를 두 번 깔지 않음) ──
const jobs = {};
export const jobOf = (id) => jobs[id] && { ...jobs[id], log: jobs[id].log.slice(-6) };

function npmCliJs() {
  const base = path.dirname(process.execPath);
  const cands = [
    process.env.npm_execpath,
    path.join(base, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(base, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(base, '..', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter(Boolean);
  return cands.find((p) => /npm-cli\.js$/.test(p) && fs.existsSync(p)) || null;
}

export function startInstall(id, { dir, npmCommand } = {}) {
  const P = PACKAGES[id];
  if (!P) throw Object.assign(new Error('모르는 CLI'), { status: 400 });
  if (jobs[id] && (jobs[id].state === 'running' || jobs[id].state === 'queued')) return jobOf(id);
  const major = Number(process.versions.node.split('.')[0]);
  if (major < P.node) throw Object.assign(new Error(`이 CLI 는 Node.js ${P.node} 이상이 필요합니다 (지금 ${process.versions.node}). nodejs.org 에서 LTS 를 새로 설치한 뒤 제작기를 다시 켜 주세요.`), { status: 409 });
  const target = toolsDir(dir);
  fs.mkdirSync(target, { recursive: true });
  const pj = path.join(target, 'package.json');
  if (!fs.existsSync(pj)) fs.writeFileSync(pj, JSON.stringify({ name: 'webapp-ide-cli-tools', private: true, description: '웹앱제작기 AI 연결 다리가 쓰는 AI CLI (지워도 됨, 다시 설치 가능)' }, null, 2));
  const args = ['install', '--prefix', target, '--no-audit', '--no-fund', '--loglevel', 'warn', '--save', P.pkg + '@latest'];
  let command, finalArgs, shell = false;
  if (npmCommand) { command = npmCommand.command; finalArgs = [...(npmCommand.prefix || []), ...args]; }
  else {
    const js = npmCliJs();
    if (js) { command = process.execPath; finalArgs = [js, ...args]; }
    else if (process.platform === 'win32') { command = 'npm.cmd'; finalArgs = args.map(winQuote); shell = true; }
    else { command = 'npm'; finalArgs = args; }
  }
  // 같은 폴더에 npm 두 개가 동시에 쓰면 깨지므로 하나씩 차례로 (나머지는 "설치 대기 중")
  const job = { id, kind: 'install', state: 'queued', started: Date.now(), log: [], error: '' };
  jobs[id] = job;
  installChain = installChain.then(() => new Promise((resolve) => {
    job.state = 'running';
    job.started = Date.now();
    runInstall(job, id, dir, command, finalArgs, shell, target, resolve);
  }));
  return jobOf(id);
}
let installChain = Promise.resolve();
function runInstall(job, id, dir, command, finalArgs, shell, target, resolve) {
  const child = spawn(command, finalArgs, { cwd: target, shell, windowsHide: true, env: { ...process.env, NO_COLOR: '1', npm_config_update_notifier: 'false' } });
  const take = (d) => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) job.log.push(l.trim().slice(0, 200)); if (job.log.length > 50) job.log.splice(0, job.log.length - 50); };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  const timer = setTimeout(() => { try { child.kill(); } catch {} }, 15 * 60 * 1000);
  child.on('error', (e) => { clearTimeout(timer); job.state = 'error'; job.error = 'npm 을 실행하지 못했습니다: ' + e.message; job.ended = Date.now(); resolve(); });
  child.on('close', (code) => {
    clearTimeout(timer);
    if (job.state !== 'running') return resolve();
    if (code === 0 && localEntry(id, dir)) { job.state = 'done'; job.version = localEntry(id, dir).version; }
    else {
      job.state = 'error';
      const t = job.log.join('\n');
      job.error = /ENOTFOUND|ETIMEDOUT|ECONNRESET|network|proxy/i.test(t) ? '인터넷에 연결하지 못했습니다. 학교 인터넷(프록시·방화벽)이 npm 을 막는지 확인해 주세요.'
        : /ENOSPC/i.test(t) ? '디스크 공간이 모자랍니다.'
        : /EPERM|EACCES|EBUSY/i.test(t) ? '파일을 쓸 권한이 없거나 다른 프로그램이 쓰고 있습니다. 백신 프로그램을 확인하고 다시 해 주세요.'
        : '설치하지 못했습니다 (코드 ' + code + '). ' + (job.log.slice(-2).join(' ') || '');
    }
    job.ended = Date.now();
    resolve();
  });
}

// ── 로그인: 공식 로그인 명령을 새 창으로 띄운다 (브라우저가 열리고, 사람이 계정을 고른다) ──
// Gemini 는 로그인 전용 명령이 없다. 대화 화면(TUI)으로 켜면 0.73 에서 "consent could not be obtained" 로 실패해서,
// 한 번만 묻는 모드(-p)로 켠다: "브라우저를 열까요? [Y/n]" → Enter → 브라우저 로그인 → 짧게 답하고 끝남 (2026-12 실제 확인)
const LOGIN_ARGS = { claude: ['auth', 'login'], codex: ['login'], gemini: ['--skip-trust', '-o', 'text', '-p', '로그인 확인입니다. OK 라고만 답하세요'] };
const LOGIN_NOTE = {
  claude: ['Claude Code 로그인을 시작합니다.', '브라우저가 열리면 Claude 계정(Pro/Max)으로 로그인하고 [허용] 을 누르세요.', '끝나면 이 창은 저절로 끝납니다.'],
  codex: ['Codex 로그인을 시작합니다.', '브라우저가 열리면 ChatGPT 계정으로 로그인하고 [계속] 을 누르세요.', '끝나면 이 창은 저절로 끝납니다.'],
  gemini: ['Gemini CLI 로그인을 시작합니다.', 'Do you want to continue? [Y/n] 가 나오면 Enter 를 누르세요.', '브라우저가 열리면 Google 계정을 고르고 [허용] 을 누르세요. OK 가 나오면 끝입니다.'],
};
// Gemini 는 처음 켤 때 로그인 방법을 묻는다 → "Google 계정으로 로그인" 으로 미리 정해 둔다 (다른 설정은 건드리지 않음)
export function preselectGeminiGoogleLogin() {
  const p = path.join(geminiHome(), 'settings.json');
  let j = {};
  if (fs.existsSync(p)) { try { j = JSON.parse(fs.readFileSync(p, 'utf8')) || {}; } catch { return false; } }
  if (j.security && j.security.auth && j.security.auth.selectedType) return false;
  j.security = { ...(j.security || {}), auth: { ...((j.security && j.security.auth) || {}), selectedType: 'oauth-personal' } };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(j, null, 2));
  return true;
}

export function loginScript(id, r, platform = process.platform) {
  const P = PACKAGES[id];
  const s = spawnSpec(r, LOGIN_ARGS[id]);
  const label = { gemini: 'Gemini CLI', claude: 'Claude Code', codex: 'Codex' }[id];
  if (platform === 'win32') {
    const q = (a) => '"' + String(a).replace(/%/g, '%%') + '"';
    const line = s.shell ? [s.command, ...s.args].join(' ').replace(/%/g, '%%') : [q(s.command), ...s.args.map((a) => (a === '' ? '""' : /[\s"&^|<>()%]/.test(a) ? q(a) : a))].join(' ');
    return { ext: '.bat', text: ['@echo off', 'chcp 65001 >nul', `title AI 로그인 - ${label}`, 'echo.', ...LOGIN_NOTE[id].map((l) => 'echo   ' + l.replace(/[&|<>^()]/g, '^$&')), 'echo.', 'set CI=', 'set DEBIAN_FRONTEND=', (s.shell ? 'call ' : '') + line, 'echo.', 'echo   끝났습니다. 제작기 화면으로 돌아가세요. 아무 키나 누르면 이 창이 닫힙니다.', 'pause >nul', ''].join('\r\n') };
  }
  const q = (a) => "'" + String(a).replace(/'/g, "'\\''") + "'";
  return { ext: platform === 'darwin' ? '.command' : '.sh', text: ['#!/bin/bash', `printf '\\033]0;AI 로그인 - ${label}\\007'`, 'echo', ...LOGIN_NOTE[id].map((l) => 'echo ' + q('  ' + l)), 'echo', 'cd ' + q(os.tmpdir()), '# 이 값들이 있으면 CLI 가 브라우저를 열지 않고 코드를 직접 넣으라고 한다', 'unset CI DEBIAN_FRONTEND', [s.command, ...s.args].map(q).join(' '), 'echo', "read -r -p '  끝났습니다. Enter 를 누르면 이 창이 닫힙니다. '", ''].join('\n'), pkg: P.pkg };
}

const TERMINALS = [['x-terminal-emulator', ['-e']], ['gnome-terminal', ['--']], ['konsole', ['-e']], ['xfce4-terminal', ['-x']], ['xterm', ['-e']]];
export async function openLogin(id, opts = {}) {
  if (!LOGIN_ARGS[id]) throw Object.assign(new Error('모르는 CLI'), { status: 400 });
  const r = await resolveCli(id, opts);
  if (!r) throw Object.assign(new Error('먼저 설치해 주세요.'), { status: 409 });
  if (id === 'gemini' && !opts.dryRun) preselectGeminiGoogleLogin();
  const sc = loginScript(id, r);
  const dir = toolsDir(opts.dir);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `login-${id}${sc.ext}`);
  fs.writeFileSync(file, sc.text, { mode: 0o755 });
  if (opts.dryRun) return { opened: false, file };
  const launch = (cmd, args, extra = {}) => new Promise((resolve) => {
    try {
      const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false, ...extra });
      c.on('error', () => resolve(false));
      c.unref();
      setTimeout(() => resolve(true), 400);
    } catch { resolve(false); }
  });
  let ok = false;
  if (process.platform === 'win32') ok = await launch(process.env.ComSpec || 'cmd.exe', ['/c', 'start', '""', '"' + file + '"'], { windowsVerbatimArguments: true });
  else if (process.platform === 'darwin') ok = await launch('open', ['-a', 'Terminal', file]);
  else for (const [t, a] of TERMINALS) { if (await whichBin(t)) { ok = await launch(t, [...a, 'bash', file]); if (ok) break; } }
  if (!ok) throw Object.assign(new Error('로그인 창을 열지 못했습니다. 명령 창(터미널)을 열고 다음을 실행해 주세요: ' + (process.platform === 'win32' ? '"' + file + '"' : 'bash "' + file + '"')), { status: 500 });
  return { opened: true, file };
}

// 화면에 보여 줄 CLI 상태 한 줄 (설치·로그인·작업)
export async function setupState(id, opts = {}) {
  const r = await resolveCli(id, opts);
  const st = { installed: !!r, source: r ? r.source : '', version: r && r.version ? r.version : '', job: jobOf(id) || null };
  if (r && opts.withLogin) Object.assign(st, await loginStatus(id, { ...opts, resolved: r }));
  return st;
}
