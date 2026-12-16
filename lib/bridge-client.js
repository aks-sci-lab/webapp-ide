// 🌐 웹 버전 제작기 → 💻 이 컴퓨터의 "AI 연결"(lib/ai-bridge.js 판 2)로 구독 CLI(Claude Code · Codex · Gemini CLI)에 묻기.
// 웹 버전은 브라우저 안에서 돌아 프로그램을 띄울 수 없다. 그래서 ⚙ 설정의 "💻 내 컴퓨터 AI" 는
// 이 컴퓨터에 켠 AI 연결(127.0.0.1:47815)에, 허락 창에서 짝 맺어 받은 열쇠로 묻는다 (CLI 는 도구를 모두 끈 채 빈 폴더에서 돔).
// 이 컴퓨터 주소로 가는 요청은 엔진이 화면에 맡겨 보낸다 (web/engine/net.js — 크롬의 "이 기기의 앱 접근" 허락).
// 설치판 제작기는 lib/cli.js 로 CLI 를 직접 띄우므로 이 파일을 쓰지 않는다.
import { SYSTEM } from './ai.js';
import { cleanCliModel } from './cli.js';

export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:47815';
export const MIN_BRIDGE_VERSION = 2;
export const BRIDGE_CLIS = ['claude', 'codex', 'gemini'];
const URL_RE = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}$/i;
const TOKEN_RE = /^wb_[A-Za-z0-9_-]{20,90}$/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

export const cleanBridgeUrl = (u) => {
  const s = String(u || '').trim().replace(/\/+$/, '');
  return URL_RE.test(s) ? s : DEFAULT_BRIDGE_URL;
};
export const validBridgeToken = (t) => TOKEN_RE.test(String(t || ''));
// 연결 다리가 아는 CLI 만 (Antigravity·직접 적은 명령은 웹 버전에서 못 씀 → Claude Code)
export const bridgeCli = (preset) => (BRIDGE_CLIS.includes(preset) ? preset : 'claude');

const coded = (message, code, extra = {}) => Object.assign(new Error(message), { code, ...extra });
export const MESSAGES = {
  off: '💻 이 컴퓨터의 "AI 연결"이 꺼져 있어요. 바탕화면이나 시작 메뉴의 "AI 연결 켜기"를 누른 뒤 다시 해 주세요. (처음이면 ⚙ 설정 → 💻 내 컴퓨터 AI 에서 받아 설치해요. 켜져 있는데도 이렇게 나오면 새로 받아 설치해 주세요)',
  blocked: '브라우저가 이 사이트의 "이 기기의 다른 앱 접근"을 막아 두었어요. 주소창 왼쪽의 사이트 정보 단추를 눌러 "로컬 네트워크 액세스"(또는 "이 기기의 앱")를 허용으로 바꾼 뒤 다시 해 주세요.',
  unpaired: '이 웹앱제작기와 컴퓨터의 AI 연결이 끊겼어요. ⚙ 설정 → 💻 내 컴퓨터 AI 에서 [연결하기]를 다시 눌러 주세요.',
  old: '컴퓨터의 "AI 연결"이 예전 판이에요. ⚙ 설정 → 💻 내 컴퓨터 AI 에서 새로 받아 설치해 주세요.',
};

// fetch 가 못 보냈을 때: 멈춤이면 그대로, 브라우저가 허락을 막았으면 그 안내, 아니면 "꺼져 있어요"
function connectError(e, signal) {
  if (signal?.aborted || e?.name === 'AbortError') return e;
  if (e?.name === 'TimeoutError') return coded(MESSAGES.off, 'bridge-off');
  if (e?.cause?.permission === 'denied') return coded(MESSAGES.blocked, 'bridge-blocked');
  return coded(MESSAGES.off, 'bridge-off');
}
const timeoutSignal = (ms, signal) => {
  const t = AbortSignal.timeout(ms);
  return signal && AbortSignal.any ? AbortSignal.any([t, signal]) : t;
};
async function getJson(url, { headers = {}, method = 'GET', body, timeoutMs = 5000, signal } = {}) {
  const res = await fetch(url, { method, headers, body, signal: timeoutSignal(timeoutMs, signal) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, ok: res.ok, json };
}

// 상태: 켜져 있나(/v1/ping, 짝 없이도) → 짝이 살아 있나·쓸 수 있는 CLI(/v1/status, 열쇠로)
export async function bridgeStatus({ url, token, withLogin = false, timeoutMs = 6000 } = {}) {
  const base = cleanBridgeUrl(url);
  const out = { url: base, running: false, version: '', versionOk: false, paired: false, clis: null, code: '', error: '' };
  let ping;
  try {
    ping = await getJson(`${base}/v1/ping`, { timeoutMs });
  } catch (e) {
    const err = connectError(e);
    return { ...out, code: err.code || 'bridge-off', error: err.message };
  }
  if (!ping.ok || ping.json?.app !== 'webapp-ide-ai-bridge') {
    // 예전 판(1)은 /v1/ping 이 없다
    return { ...out, running: true, code: 'bridge-old', error: MESSAGES.old };
  }
  out.running = true;
  out.version = String(ping.json.version || '');
  out.versionOk = Number(out.version) >= MIN_BRIDGE_VERSION;
  if (!out.versionOk) return { ...out, code: 'bridge-old', error: MESSAGES.old };
  if (!validBridgeToken(token)) return out;
  try {
    const st = await getJson(`${base}/v1/status${withLogin ? '?login=1' : ''}`, { headers: { Authorization: `Bearer ${token}` }, timeoutMs: withLogin ? Math.max(timeoutMs, 15000) : timeoutMs });
    if (st.ok && st.json?.paired && st.json.kind === 'builder') {
      out.paired = true;
      out.clis = (st.json.clis || []).filter((c) => BRIDGE_CLIS.includes(c.id)).map((c) => ({ id: c.id, label: c.label, company: c.company, installed: Boolean(c.installed), loggedIn: c.loggedIn === undefined ? null : Boolean(c.loggedIn), models: c.models || [] }));
      return out;
    }
    return { ...out, code: 'unpaired', error: MESSAGES.unpaired };
  } catch (e) {
    // 켜져 있는데 열쇠 요청이 막힘 = 다리 쪽에서 짝을 끊어 그 주소를 더는 받지 않음 (CORS)
    const err = connectError(e);
    return { ...out, code: err.code === 'bridge-blocked' ? err.code : 'unpaired', error: err.code === 'bridge-blocked' ? err.message : MESSAGES.unpaired };
  }
}

// 제작기의 "연결 끊기": 다리 쪽 짝도 지운다 (꺼져 있으면 제작기 쪽만 지움 — 다리의 준비 페이지에서도 끊을 수 있음)
export async function unpair({ url, token } = {}) {
  if (!validBridgeToken(token)) return false;
  try {
    const r = await getJson(`${cleanBridgeUrl(url)}/v1/unpair`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, timeoutMs: 4000 });
    return r.ok;
  } catch {
    return false;
  }
}

// 제작용 질문 한 번: lib/cli.js 의 generate 와 같은 모양으로 ({type:'delta'} … {type:'final', text, usage})
// signal: 사람이 멈춤을 누르면 꺼지는 신호 → 화면 쪽 요청이 끊기고, 연결 다리가 CLI 를 끝낸다
export async function* generate({ url, token, cli = 'claude', model = '', effort = '', prompt, system = SYSTEM, timeoutMs = 10 * 60000, signal = null }) {
  if (!validBridgeToken(token)) throw coded(MESSAGES.unpaired, 'unpaired');
  if (signal?.aborted) throw new Error('멈춰서 AI 연결에 묻지 않았습니다');
  const id = bridgeCli(cli);
  const payload = { cli: id, model: cleanCliModel(model), effort: EFFORTS.includes(effort) ? effort : '', system: system || '', prompt: String(prompt || ''), timeoutMs: Math.round(Number(timeoutMs) || 0) };
  let res;
  let text;
  try {
    res = await fetch(`${cleanBridgeUrl(url)}/v1/build`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload), signal });
    text = await res.text();
  } catch (e) {
    throw connectError(e, signal);
  }
  let j = null;
  try { j = JSON.parse(text); } catch {}
  if (res.status === 401 || j?.code === 'unpaired') throw coded(MESSAGES.unpaired, 'unpaired');
  if (res.status === 404) throw coded(MESSAGES.old, 'bridge-old');
  if (!res.ok || !j || j.error) {
    const msg = j?.error || `AI 연결이 알 수 없는 답을 보냈어요 (${res.status})`;
    // 시간 초과는 설치판과 같은 표시(↻ 다시 하기)가 붙게, 한도는 다른 AI 로 바꿔 묻기(🍃)가 알아보게
    throw coded(msg, j?.code === 'timeout' ? 'timeout' : j?.code || 'cli-error', { status: j?.status || res.status });
  }
  const out = String(j.text || '');
  yield { type: 'delta', text: out };
  const u = j.usage && typeof j.usage === 'object' ? j.usage : null;
  const promptChars = payload.system.length + payload.prompt.length;
  yield {
    type: 'final',
    text: out,
    usage: u || { input_tokens: Math.ceil(promptChars / 4), output_tokens: Math.ceil(out.length / 4) },
  };
}
