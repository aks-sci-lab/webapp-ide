// 로컬 구독 CLI (Claude Code · OpenAI Codex · Gemini CLI · Antigravity · 커스텀) 실행기
// API 키 없이 PC 에 로그인된 구독 CLI 프로세스를 표준입출력(stdin → stdout)으로 연결해 스트리밍한다.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SYSTEM } from './ai.js';
import { localEntry, PACKAGES, winQuote } from './cli-setup.js';
import { josa } from '../public/easy-words.js';

export const CLI_PRESETS = {
  claude: {
    id: 'claude',
    label: 'Claude Code (claude)',
    bin: 'claude',
    // stream-json + 부분 메시지: 글을 쓰는 동안 조금씩 받는다 (text 는 다 쓴 뒤 한 번에 와서 🔭 "만드는 중" 창에 AI 가 쓰는 글이 보이지 않았다 — 2026-12-21 시뮬)
    // 받은 줄은 아래 claudeStreamParser 가 글자만 골라 낸다
    args: ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'],
    modelFlag: '--model',
    effortFlag: '--effort', // API 경로와 같은 생각 깊이 (low·medium·high·xhigh·max)
    note: 'Claude Pro/Max 구독 계정 로그인 필요 (claude login)',
  },
  codex: {
    id: 'codex',
    label: 'OpenAI Codex CLI (codex)',
    bin: 'codex',
    args: ['exec', '--skip-git-repo-check', '-'],
    modelFlag: '-m',
    note: 'ChatGPT Plus/Pro 구독 계정 로그인 필요 (codex login)',
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini CLI (gemini)',
    bin: 'gemini',
    // -p "" = stdin 으로 받은 글만 묻기 (값이 없는 -p 는 Gemini 가 'Not enough arguments' 로 거절)
    args: ['-p', ''],
    modelFlag: '-m',
    // 프로젝트 폴더는 Gemini 가 '믿는 폴더'로 모르므로 머리 없는(-p) 실행이 막힘 → 이번 실행만 믿게 함 (0.73+)
    env: { GEMINI_CLI_TRUST_WORKSPACE: 'true' },
    note: 'Google 계정 로그인 필요 (gemini)',
  },
  agy: {
    id: 'agy',
    label: 'Antigravity CLI (agy)',
    bin: 'agy',
    args: ['chat', '--no-interactive'],
    modelFlag: '--model',
    note: 'Antigravity 로컬 CLI (인자가 다르면 커스텀 인자로 조정 가능)',
  },
  custom: {
    id: 'custom',
    label: '커스텀 CLI 명령',
    bin: '',
    args: [],
    modelFlag: '',
    note: 'stdin 으로 프롬프트를 받아 stdout 으로 응답하는 임의의 CLI 명령',
  },
};

// ANSI 터미널 색상 코드 제거
export function stripAnsi(s) {
  return String(s || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}

// 간단한 공백/따옴표 인자 파서
export function splitArgs(str) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(str || '')))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

// 모델 이름처럼 보이는 것만 CLI 에 넘긴다 (주소·빈칸·이상한 글자는 무시 → CLI 기본 모델)
export function cleanCliModel(model) {
  const m = String(model || '').trim();
  if (!m || /:\/\//.test(m) || !/^[A-Za-z0-9][A-Za-z0-9._:\/@+-]{0,99}$/.test(m)) return '';
  return m;
}

// 프리셋 + 사용자 입력으로 실제 실행할 { command, args } 계산
export function buildCliInvocation({ preset = 'codex', command = '', args = '', model = '', effort = '' } = {}) {
  const p = CLI_PRESETS[preset] || CLI_PRESETS.custom;
  const cmd = String(command || '').trim() || p.bin;
  if (!cmd) throw new Error('실행할 CLI 명령어가 비어 있습니다. ⚙️ 설정에서 CLI 를 선택하거나 입력하세요.');
  const baseArgs = String(args || '').trim() ? splitArgs(args) : [...p.args];
  const m = cleanCliModel(model);
  if (m && p.modelFlag && !baseArgs.includes(p.modelFlag)) {
    // codex 의 '-' (stdin 표시) 가 마지막이면 그 앞에 모델 플래그를 삽입
    if (baseArgs.at(-1) === '-') {
      baseArgs.splice(baseArgs.length - 1, 0, p.modelFlag, m);
    } else {
      baseArgs.push(p.modelFlag, m);
    }
  }
  // 생각 깊이: 프리셋이 아는 플래그만, 사용자가 고급 칸에 직접 적었으면 그대로 둔다
  if (/^(low|medium|high|xhigh|max)$/.test(effort) && p.effortFlag && !baseArgs.includes(p.effortFlag)) {
    baseArgs.push(p.effortFlag, effort);
  }
  // 고급 칸에 --output-format text 처럼 직접 적었으면 그 글을 그대로 받는다 (줄 풀기는 stream-json 일 때만)
  const fi = baseArgs.indexOf('--output-format');
  const stream = preset === 'claude' && fi >= 0 && baseArgs[fi + 1] === 'stream-json' ? 'claude-json' : '';
  return { command: cmd, args: baseArgs, env: p.env || {}, ...(stream ? { stream } : {}) };
}

// Claude Code 의 stream-json 출력(한 줄에 JSON 하나)에서 답 글자만 골라 낸다.
// - stream_event · content_block_delta · text_delta → 그 글자 (생각 글 thinking_delta 는 뺀다)
// - result → 끝난 답 전체와 쓴 양 (부분 글이 하나도 오지 않았으면 이것을 답으로)
// - JSON 이 아닌 줄은 글 그대로 (옛 버전·다른 출력에서도 답을 잃지 않게)
export function claudeStreamParser() {
  let buf = '';
  const state = { text: '', result: null, usage: null, error: '' };
  const line = (raw, out) => {
    const l = raw.trim();
    if (!l) return;
    let j;
    try { j = JSON.parse(l); } catch { out.push(raw + '\n'); state.text += raw + '\n'; return; }
    if (!j || typeof j !== 'object') return;
    if (j.type === 'stream_event') {
      const d = j.event?.type === 'content_block_delta' ? j.event.delta : null;
      if (d?.type === 'text_delta' && d.text) { out.push(d.text); state.text += d.text; }
    } else if (j.type === 'result') {
      if (j.is_error) state.error = String(j.result || j.subtype || 'Claude Code 오류');
      else state.result = String(j.result ?? '');
      if (j.usage && typeof j.usage === 'object') {
        const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);
        state.usage = { input_tokens: n(j.usage.input_tokens), output_tokens: n(j.usage.output_tokens), cache_read_input_tokens: n(j.usage.cache_read_input_tokens), cache_creation_input_tokens: n(j.usage.cache_creation_input_tokens) };
      }
    }
  };
  return {
    state,
    // 받은 조각을 넣으면 화면에 보낼 글자 조각들을 돌려준다 (줄이 덜 왔으면 다음 조각까지 기다림)
    push(chunk) {
      const out = [];
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i), out); buf = buf.slice(i + 1); }
      return out;
    },
    end() {
      const out = [];
      if (buf) { line(buf, out); buf = ''; }
      // 부분 글 없이 결과만 왔으면 (옛 CLI) 결과 전체를 한 번에
      if (!state.text && state.result) { out.push(state.result); state.text = state.result; }
      return out;
    },
  };
}

function whichBin(bin) {
  if (!bin) return Promise.resolve(null);
  const finder = process.platform === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(finder, [bin], { timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const lines = String(stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      // Windows 에서는 .ps1 대신 .exe / .cmd 를 우선 선택 (실행 정책 오류 방지)
      const preferred = lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0] || null;
      resolve(preferred);
    });
  });
}

// 이 컴퓨터에 그 CLI 가 있는지 바로 답한다 (프로그램을 띄우지 않고 파일만 본다).
// ⚙ 설정에서 "로컬 구독 CLI" 만 고르고 아직 설치하지 않았는데 "AI 연결됨" 으로 보이지 않게 하려는 것이다
// (AI 는 받는 사람이 저마다 연결하므로, 연결이 덜 된 것을 만들기 전에 알려 줘야 한다). 로그인 여부는 보지 않는다 — 그것은 설정의 [시험] 이 본다.
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
export function findOnPath(bin, { env = process.env, platform = process.platform, cwd = process.cwd() } = {}) {
  const name = String(bin || '').trim();
  if (!name) return null;
  const win = platform === 'win32';
  const exts = win ? ['', ...String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)] : [''];
  const hit = (base) => { for (const e of exts) if (isFile(base + e)) return base + e; return null; };
  if (/[\\/]/.test(name)) return hit(name); // 경로를 직접 적은 명령
  const dirs = [...(win ? [cwd] : []), ...String(env.PATH || env.Path || '').split(win ? ';' : ':')].map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
  for (const d of dirs) { const f = hit(path.join(d, name)); if (f) return f; }
  return null;
}
const presentCache = new Map(); // "명령|PATH" → { at, found } (잠깐만 기억: 상태 표시가 자주 물어도 디스크를 매번 뒤지지 않게)
export function cliPresent({ preset = 'codex', command = '' } = {}, { env = process.env, platform = process.platform, cwd, dir, keepMs = 5000 } = {}) {
  const own = String(command || '').trim();
  const bin = own || CLI_PRESETS[preset]?.bin || '';
  if (!bin) return false;
  // ⚙ 설정의 [설치] 로 제작기 폴더에 깐 것은 깔자마자 보여야 하므로 기억해 두지 않고 바로 본다
  if (!own && PACKAGES[preset] && localEntry(preset, dir)) return true;
  const key = `${bin}|${platform}|${env.PATH || env.Path || ''}`;
  const had = presentCache.get(key);
  if (had && Date.now() - had.at < keepMs) return had.found;
  const found = Boolean(findOnPath(bin, { env, platform, cwd }));
  presentCache.set(key, { at: Date.now(), found });
  return found;
}

// 로그인이 안 됐을 때 CLI 가 내놓는 글인지 (영어 원문을 그대로 보여 주면 받는 사람이 읽을 수 없어서 쉬운 말로 바꾼다).
// 예: Claude Code "Invalid API key · Please run /login" · "Authentication error …" · "OAuth token has expired",
//     Codex "Not logged in" · "401 Unauthorized", Gemini CLI "Please set an Auth method in your settings.json …"
const LOGIN_ERROR = /authentication[ _-]?(?:error|failed|required)|not (?:logged|signed)[ -]?in|isn['’]t (?:logged|signed)[ -]?in|(?:please|must|need to)\s+(?:run\s+)?[`'"]?\/?(?:log|sign)[ -]?in|run\s+[`'"]?(?:claude\s+|codex\s+|gemini\s+)?\/?login|invalid (?:api[ _-]?key|x-api-key|authentication|credentials)|oauth token (?:has )?(?:expired|been revoked)|token (?:has )?expired|\b401\b|unauthori[sz]ed|login required|set an auth method|no auth(?:entication)? (?:method|credentials)/i;
export const looksLikeLoginError = (text) => LOGIN_ERROR.test(String(text || ''));
// 무엇을 누르면 되는지 (화면 안내·오류 글 한 벌)
export function cliLoginMessage(preset, ownCommand = '') {
  const own = String(ownCommand || '').trim();
  if (own) return `적어 둔 AI 프로그램(${own})이 로그인을 요구해요. 그 프로그램에서 먼저 로그인한 뒤 다시 해 주세요.`;
  const label = String(CLI_PRESETS[preset]?.label || 'AI 프로그램').replace(/\s*\(.*\)$/, '');
  return `${label}에 로그인이 되어 있지 않아요(또는 로그인이 풀렸어요). ⚙️ 설정(AI 연결) → 💻 로컬 구독 CLI 에서 [로그인] 을 눌러 계정으로 로그인한 뒤 다시 해 주세요.`;
}
const loginError = (preset, ownCommand) => Object.assign(new Error(cliLoginMessage(preset, ownCommand)), { code: 'cli-login' });

let detectCache = null;
export async function detectClis(force = false) {
  if (detectCache && !force) return detectCache;
  const entries = await Promise.all(
    Object.values(CLI_PRESETS).map(async (p) => {
      // ⚙ 설정의 [설치] 로 제작기 폴더(~/.webapp-ide/cli-tools)에 깐 것도 설치된 것으로 본다
      const local = PACKAGES[p.id] ? localEntry(p.id) : null;
      const found = p.bin ? (await whichBin(p.bin)) || (local && local.prefix.concat(local.command)[0]) : null;
      return {
        id: p.id,
        label: p.label,
        bin: p.bin,
        defaultArgs: p.args.join(' '),
        note: p.note,
        installed: Boolean(found),
        path: found,
      };
    }),
  );
  detectCache = entries;
  return entries;
}

// CLI 를 끝낸다. 윈도우에서 .cmd 로 띄운 CLI 는 cmd.exe 아래에서 돌기 때문에 cmd.exe 만 끝내면 CLI 가 남는다
// → 그 아래 프로그램까지 함께 끝낸다 (lib/ai-bridge.js 의 killTree 와 같은 방법)
export function endCli(child, { platform = process.platform, run = execFile } = {}) {
  if (!child || child.exitCode != null) return;
  if (platform === 'win32' && child.pid) {
    try { run('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); return; } catch {}
  }
  try { child.kill('SIGTERM'); } catch {}
}

// 구독 CLI 가 답을 끝낼 때까지 기다리는 시간(분). ⚙ 설정 → 💻 로컬 구독 CLI 의 "답을 기다리는 시간".
// 예전에는 3분(180초) 고정이었는데, 칸이 20개 넘는 앱의 계획(답 2~3만 자)은 3분 안에 끝나지 않아
// 2026-12-15 센서 수업 시뮬레이션 5개가 모두 첫 제작에서 멈췄다. 출력이 끝날 때 한꺼번에 나오는 CLI 라서
// "한동안 말이 없으면 멈춤" 으로는 볼 수 없고, 넉넉한 시간 + 멈춤 단추로 지킨다.
export const CLI_TIMEOUT_MIN = { default: 10, min: 3, max: 60 };
export function cliTimeoutMs(settings = {}) {
  const n = Math.round(Number(settings?.cliTimeoutMin));
  const min = Number.isFinite(n) && n > 0 ? Math.min(CLI_TIMEOUT_MIN.max, Math.max(CLI_TIMEOUT_MIN.min, n)) : CLI_TIMEOUT_MIN.default;
  return min * 60000;
}
// 시간 초과 글: 무엇을 누르면 되는지 쉬운 말로 (code: 'timeout' 이면 화면이 "↻ 다시 하기" 를 붙인다)
export function cliTimeoutError(label, timeoutMs) {
  const sec = Math.round(timeoutMs / 1000);
  const span = sec >= 60 && sec % 60 === 0 ? `${sec / 60}분` : `${sec}초`;
  return Object.assign(new Error(`AI(${label})가 ${span} 안에 답을 끝내지 못해 멈췄어요 (응답 시간 초과). ↻ 다시 하기를 누르거나, 요청을 작게 나눠 주세요. 큰 앱이면 ⚙ 설정 → 💻 로컬 구독 CLI 의 "답을 기다리는 시간"을 늘릴 수 있어요.`), { code: 'timeout' });
}

// invocation: { command, args, env } 를 직접 주면 프리셋 계산 대신 그대로 쓴다 (🧠 통째로 맡기기 — lib/agent-mode.js)
//   이때도 Windows .cmd 처리·제작기 폴더에 깐 CLI 로 바꿔 실행하기는 같다. command 를 직접 적었으면(설정·시험) 그 명령을 그대로.
// signal: 사람이 화면에서 멈춤을 누르면 꺼지는 신호. 꺼지면 CLI 를 바로 끝낸다 (구독 한도를 더 쓰지 않게)
export async function* generate({ preset = 'codex', command = '', args = '', model = '', effort = '', prompt, system = SYSTEM, cwd = process.cwd(), timeoutMs = CLI_TIMEOUT_MIN.default * 60000, invocation = null, signal = null }) {
  if (signal?.aborted) throw new Error('멈춰서 CLI 를 부르지 않았습니다');
  const inv = invocation ? { env: {}, ...invocation, args: [...(invocation.args || [])] } : buildCliInvocation({ preset, command, args, model, effort });
  const combined = `${system ? `[시스템 지침]\n${system}\n\n` : ''}${prompt}\n`;

  // Windows 에서 .exe 는 shell:false 로 안전하게 직접 실행하고, .cmd/.bat 만 cmd.exe(shell:true)로 실행한다.
  // cmd.exe 를 거칠 때는 빈 값("")·빈칸 있는 경로도 빠지지 않게 하나씩 감싼다 (예전엔 -p "" 의 "" 가 사라져 Gemini 가 멈췄음)
  const isWin = process.platform === 'win32';
  let resolved = isWin && !/[\\/]/.test(inv.command) ? (await whichBin(inv.command)) || inv.command : inv.command;
  let needShell = isWin && /\.(cmd|bat)$/i.test(resolved);
  let finalArgs = inv.args;
  if (needShell) {
    try {
      finalArgs = inv.args.map(winQuote);
      resolved = winQuote(resolved);
    } catch (e) {
      throw new Error(`CLI 인자에 쓸 수 없는 글자(" % ^ & | < > !)가 있습니다. ⚙ 설정 → 고급 칸을 확인하세요.`);
    }
  }
  // 명령을 직접 적지 않았고 PATH 에 없으면, ⚙ 설정의 [설치] 로 제작기 폴더에 깐 것을 셸 없이 node 로 바로 실행
  const ownCommand = invocation ? Boolean(invocation.ownCommand) : Boolean(String(command || '').trim());
  const local = !ownCommand && PACKAGES[preset] && !(await whichBin(inv.command)) ? localEntry(preset) : null;
  if (local) { resolved = local.command; finalArgs = [...local.prefix, ...inv.args]; needShell = false; }
  const child = spawn(resolved, finalArgs, {
    cwd,
    shell: needShell,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, NO_COLOR: '1', ...inv.env },
  });

  const queue = [];
  let wake = null;
  let ended = false;
  let fullText = '';
  let stderrText = '';
  let exitCode = null;
  let spawnErr = null;

  const push = (item) => {
    queue.push(item);
    if (wake) {
      const fn = wake;
      wake = null;
      fn();
    }
  };

  const timer = setTimeout(() => {
    endCli(child);
    spawnErr = cliTimeoutError(inv.command, timeoutMs);
    ended = true;
    push(null);
  }, timeoutMs);

  child.on('error', (err) => {
    // 프로그램이 없을 때(설치 전): 무엇을 누르면 되는지 쉬운 말로 알려 준다 ("spawn codex ENOENT" 는 받는 사람이 읽을 수 없다)
    spawnErr = err.code === 'ENOENT'
      ? new Error(ownCommand
        ? `적어 둔 AI 프로그램(${inv.command})을 이 컴퓨터에서 찾지 못했어요. ⚙️ 설정(AI 연결) → 💻 로컬 구독 CLI → 고급 칸을 확인해 주세요.`
        : PACKAGES[preset]
          ? `이 컴퓨터에 ${josa(CLI_PRESETS[preset].label, '이/가')} 아직 설치되어 있지 않아요. ⚙️ 설정(AI 연결) → 💻 로컬 구독 CLI 에서 [설치] 를 누른 뒤 다시 해 주세요.`
          : `${josa(CLI_PRESETS[preset]?.label || inv.command, '을/를')} 이 컴퓨터에서 찾지 못했어요. ⚙️ 설정(AI 연결) → 💻 로컬 구독 CLI 에서 다른 AI 를 고르거나, 그 프로그램을 먼저 설치해 주세요.`)
      : new Error(`CLI(${inv.command})를 실행하지 못했습니다: ${err.message}`);
    ended = true;
    push(null);
  });
  const parser = inv.stream === 'claude-json' ? claudeStreamParser() : null;
  const sendText = (t) => { if (!t) return; fullText += t; push({ type: 'delta', text: t }); };
  // 여러 바이트 한글이 조각 경계에서 깨지지 않게
  const dec = new TextDecoder('utf-8');
  child.stdout.on('data', (buf) => {
    const chunk = stripAnsi(dec.decode(buf, { stream: true }));
    if (!chunk) return;
    if (parser) parser.push(chunk).forEach(sendText);
    else sendText(chunk);
  });
  child.stderr.on('data', (buf) => {
    stderrText += stripAnsi(buf.toString('utf8'));
  });
  let closed = false;
  child.on('close', (code) => {
    clearTimeout(timer);
    const rest = stripAnsi(dec.decode());
    if (parser) { if (rest) parser.push(rest).forEach(sendText); parser.end().forEach(sendText); }
    else sendText(rest);
    closed = true;
    exitCode = code;
    ended = true;
    push(null);
  });
  const onStop = () => {
    endCli(child);
    spawnErr = new Error(`CLI(${inv.command}) 를 멈췄습니다`);
    ended = true;
    push(null);
  };
  // CLI 를 찾고 띄우는 사이에 이미 멈췄을 수도 있다
  if (signal?.aborted) onStop();
  else signal?.addEventListener('abort', onStop, { once: true });

  // 프롬프트를 stdin 으로 전달하고 입력 종료.
  // 긴 프롬프트를 다 넘기기 전에 CLI 가 끝나면(멈춤·바로 꺼짐) 쓰기 오류가 나는데, 그 오류로 제작기가 꺼지면 안 된다
  // (왜 끝났는지는 아래 close·error 쪽에서 알린다)
  child.stdin.on('error', () => {});
  if (!ended) child.stdin.write(combined, 'utf8');
  child.stdin.end();

  try {
    for (;;) {
      while (queue.length) {
        const item = queue.shift();
        if (item) yield item;
      }
      if (ended) break;
      await new Promise((r) => { wake = r; });
    }
  } finally {
    // 받는 쪽이 중간에 그만두어도(멈춤·오류) CLI 가 혼자 남아 끝까지 돌지 않게 한다
    clearTimeout(timer);
    signal?.removeEventListener('abort', onStop);
    if (!closed) endCli(child);
  }

  if (spawnErr) throw spawnErr;
  // 로그인이 안 돼서 못 답한 것이면 영어 원문 대신 "어디를 눌러 로그인하는지"를 알려 준다 (code: 'cli-login' → 서버가 위 막대를 🟠 로)
  if (parser?.state.error && !fullText.trim()) {
    if (looksLikeLoginError(parser.state.error)) throw loginError(preset, ownCommand ? inv.command : '');
    throw new Error(`CLI(${inv.command}) 오류: ${parser.state.error.slice(0, 400)}`);
  }
  if (exitCode !== 0 && looksLikeLoginError(stderrText) && (!fullText.trim() || looksLikeLoginError(fullText))) throw loginError(preset, ownCommand ? inv.command : '');
  if (exitCode !== 0 && !fullText.trim()) {
    throw new Error(`CLI(${inv.command}) 종료 오류 (코드 ${exitCode}): ${stderrText.trim().slice(0, 400) || '로그인이 필요하거나 명령 인자가 올바르지 않습니다'}`);
  }
  yield {
    type: 'final',
    text: fullText,
    usage: parser?.state.usage || { input_tokens: Math.ceil(combined.length / 4), output_tokens: Math.ceil(fullText.length / 4) },
  };
}
