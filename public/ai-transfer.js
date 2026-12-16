// 📱 AI 설정을 QR 로 다른 기기에 옮기기 — 엔진(server.js)과 화면이 함께 쓰는 순수 함수 (WebCrypto 만 씀, node 전용 모듈 없음)
// 주인 결정 2026-12-16 "그렇게 진행해": 서버도 로그인도 없이, 컴퓨터 화면의 QR 을 휴대폰으로 찍어 API 키와 AI 설정을 옮깁니다.
//
// 어떻게 지키나
// - 보내는 쪽(엔진)이 한 번 쓰는 열쇠(무작위 32바이트)를 만들어 AI 설정 묶음을 AES-GCM 으로 잠급니다.
// - QR 을 두 장으로 나눕니다. 한 장만으로는 아무것도 못 합니다.
//   ① 열쇠 QR: 웹 주소#ai-receive=<열쇠>. 휴대폰 카메라 앱으로 찍으면 웹앱제작기가 열립니다.
//      주소의 # 뒤는 서버(Cloudflare)로 가지 않고, 제작기는 열자마자 주소에서 지웁니다 (방문 기록에 남더라도 열쇠뿐).
//   ② 설정 QR: WAIDE1.<잠긴 글>. 주소가 아니라서 휴대폰 제작기 안의 카메라로만 찍습니다 (방문 기록·서버에 남지 않음).
// - 묶음 안에 "이때까지"(exp)를 넣어, 오래된 것은 받지 않습니다.
// - 받는 쪽은 무엇이 들어오는지 먼저 보여 주고 [네, 넣기] 뒤에만 저장합니다. 화면·로그에는 키를 가려서(끝 4자리)만.

export const TRANSFER_VERSION = 1;
export const HASH_NAME = 'ai-receive'; // ① 열쇠 QR 주소의 # 뒤 이름
export const SEALED_PREFIX = 'WAIDE1.'; // ② 설정 QR 의 머리
export const RECEIVE_STASH = 'ide-ai-receive'; // ① 로 연 탭이 열쇠를 잠깐 두는 곳 (sessionStorage, 그 탭에만)
export const TTL_MS = 5 * 60 * 1000; // QR 을 만든 뒤 보여 주는 시간
export const SKEW_MS = 10 * 60 * 1000; // 두 기기의 시계가 조금 달라도 받게 (학교 컴퓨터 시계가 틀린 일이 있음)
export const PROVIDER_LABEL = { gemini: 'Google Gemini', claude: 'Anthropic Claude', local: 'OpenAI 호환' };

const AAD = 'webapp-ide/ai-transfer/v1';
const ORDER = ['gemini', 'claude', 'local'];
const ROUTE_KEYS = ['region', 'fix', 'plan', 'css', 'describe'];
const SESSION_KEYS = ['integrated', 'region', 'verify'];
const KEY_RE = /^[A-Za-z0-9_-]{43}$/; // 32바이트를 base64url 로
const MAX_TOKEN = 4000; // ② 의 글자 수 한도 (QR 한 장에 들어가는 만큼)

export function transferError(message, code) {
  return Object.assign(new Error(message), { code });
}
const ERR = {
  format: () => transferError('웹앱제작기의 AI 설정 QR 이 아니에요. 컴퓨터 화면에 뜬 QR 을 비춰 주세요.', 'format'),
  key: () => transferError('열쇠 QR 을 읽지 못했어요. 컴퓨터 화면의 ① QR 을 다시 비춰 주세요.', 'format'),
  mismatch: () => transferError('두 QR 이 서로 다른 때 만든 것이에요. 컴퓨터 화면에서 [◀ ① 다시 보기]를 누르고 ① 부터 다시 비춰 주세요.', 'mismatch'),
  expired: () => transferError('오래된 QR 이에요. 컴퓨터에서 [처음부터 다시]를 눌러 새로 만든 QR 을 비춰 주세요.', 'expired'),
  version: () => transferError('다른 판의 웹앱제작기에서 만든 QR 이에요. 두 기기의 웹앱제작기를 새로 고친 뒤 다시 해 주세요.', 'version'),
  crypto: () => transferError('이 브라우저에서는 잠그고 푸는 기능을 쓸 수 없어요. 크롬·사파리 최신판에서 https 주소로 열어 주세요.', 'crypto'),
};

function subtle() {
  const s = globalThis.crypto?.subtle;
  if (!s) throw ERR.crypto();
  return s;
}
function randomBytes(n) {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}
function toB64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(text) {
  const s = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ── 열쇠 ──
export const validTransferKey = (k) => KEY_RE.test(String(k || ''));
export const newTransferKey = () => toB64url(randomBytes(32));
async function aesKey(keyText, usage) {
  if (!validTransferKey(keyText)) throw ERR.key();
  return subtle().importKey('raw', fromB64url(keyText), { name: 'AES-GCM' }, false, [usage]);
}

// ── 잠그기·풀기 ──
export async function sealPack(pack, keyText) {
  const iv = randomBytes(12);
  const data = new TextEncoder().encode(JSON.stringify(pack));
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(AAD) }, await aesKey(keyText, 'encrypt'), data));
  const all = new Uint8Array(iv.length + ct.length);
  all.set(iv);
  all.set(ct, iv.length);
  return SEALED_PREFIX + toB64url(all);
}

// 잠긴 글(②)을 열쇠(①)로 풀어 묶음을 돌려줍니다. 틀리면 쉬운 글과 code(format·mismatch·expired·version)가 붙은 오류
export async function openSealed(token, keyText, { now = Date.now() } = {}) {
  const t = String(token || '').trim();
  if (!t.startsWith(SEALED_PREFIX) || t.length > MAX_TOKEN) throw ERR.format();
  let all;
  try {
    all = fromB64url(t.slice(SEALED_PREFIX.length));
  } catch {
    throw ERR.format();
  }
  if (all.length < 12 + 16 + 2) throw ERR.format();
  const key = await aesKey(keyText, 'decrypt');
  let plain;
  try {
    plain = await subtle().decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: new TextEncoder().encode(AAD) }, key, all.slice(12));
  } catch {
    throw ERR.mismatch(); // 열쇠가 다르거나 글이 바뀌었다
  }
  let pack;
  try {
    pack = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw ERR.format();
  }
  if (!pack || typeof pack !== 'object' || pack.v !== TRANSFER_VERSION) throw ERR.version();
  const exp = Number(pack.exp);
  if (!Number.isFinite(exp) || now > exp + SKEW_MS) throw ERR.expired();
  return pack;
}

// ── 묶음 만들기 (보내는 쪽) ──
const okKey = (k) => typeof k === 'string' && k.length >= 8 && k.length <= 400 && /^[\x21-\x7e]+$/.test(k);
const okModel = (m) => typeof m === 'string' && m.length >= 1 && m.length <= 120 && /^[\w.:/@+-]+$/.test(m);
// 휴대폰에서도 닿는 AI 주소만: https 이고 아이디·암호가 붙지 않은 것 (LM Studio·Ollama 같은 이 컴퓨터 주소는 휴대폰에서 못 씀)
export function httpsUrl(u) {
  if (typeof u !== 'string' || u.length > 300) return false;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.username && !x.password;
  } catch {
    return false;
  }
}
export const maskKey = (k) => {
  const s = String(k || '');
  return s.length > 8 ? `…${s.slice(-4)}` : '…';
};

function nothingToSend(s) {
  if (s.provider === 'cli') return '💻 내 컴퓨터의 구독 AI 는 이 컴퓨터에서만 쓸 수 있어서 휴대폰으로 보낼 수 없어요. 휴대폰에서도 쓰려면 ⚙ 설정에서 Gemini·Claude 같은 AI 회사를 고르고 API 키를 넣어 저장한 뒤 다시 눌러 주세요.';
  if (s.provider === 'local' && s.localUrl && !httpsUrl(s.localUrl)) return '이 컴퓨터 안의 AI(LM Studio·Ollama 등)는 휴대폰에서 쓸 수 없어요. 휴대폰에서도 쓰려면 ⚙ 설정에서 Gemini·Claude 같은 AI 회사의 API 키를 넣어 저장한 뒤 다시 눌러 주세요.';
  return '보낼 AI 열쇠가 없어요. ⚙ 설정에서 AI 회사를 고르고 API 키를 넣어 [저장]한 뒤 다시 눌러 주세요.';
}

// 설정(settings.json 모양)에서 보낼 묶음을 만듭니다. 키가 있는 제공자만, 휴대폰에서 못 쓰는 것(💻 내 컴퓨터 AI·이 컴퓨터 주소의 AI)은 뺍니다.
// keys: 환경 변수까지 본 실제 키 { gemini, claude, local } (주지 않으면 설정의 것)
export function buildPack(s, { now = Date.now(), keys = {} } = {}) {
  const pack = { v: TRANSFER_VERSION, exp: now + TTL_MS };
  const gk = String(keys.gemini ?? s.geminiKey ?? '').trim();
  if (okKey(gk)) pack.gemini = { key: gk, ...(okModel(s.geminiModel) ? { model: s.geminiModel } : {}) };
  const ck = String(keys.claude ?? s.apiKey ?? '').trim();
  if (okKey(ck)) pack.claude = { key: ck, ...(okModel(s.model) ? { model: s.model } : {}) };
  const lk = String(keys.local ?? s.localKey ?? '').trim();
  const lurl = String(s.localUrl || '').trim();
  if (httpsUrl(lurl) && okModel(s.localModel)) pack.local = { url: lurl, model: s.localModel, ...(okKey(lk) ? { key: lk } : {}) };
  const have = ORDER.filter((p) => pack[p]);
  if (!have.length) throw transferError(nothingToSend(s), 'nothing');
  pack.provider = have.includes(s.provider) ? s.provider : have[0];
  // 가벼운 작업용 모델·세션별 모델은 보낼 제공자를 쓰는 것만 (기본값이면 싣지 않아 QR 을 작게)
  // (QR 을 작게: 가벼운 모델로 보낼 작업은 켠 것의 이름만, 무료 한도 절약은 [간격초, 하루 한도, 자동 넘김 1/0])
  if (have.includes(s.light?.provider) && okModel(s.light?.model)) {
    pack.light = { provider: s.light.provider, model: s.light.model };
    if (s.routes && typeof s.routes === 'object') pack.routes = ROUTE_KEYS.filter((k) => s.routes[k]);
  }
  const sm = Object.fromEntries(SESSION_KEYS
    .map((k) => [k, s.sessionModels?.[k]])
    .filter(([, m]) => m && have.includes(m.provider) && okModel(m.model))
    .map(([k, m]) => [k, { provider: m.provider, model: m.model }]));
  if (Object.keys(sm).length) pack.sessionModels = sm;
  if (s.freeMode?.enabled) {
    const f = s.freeMode;
    pack.free = [Number(f.minIntervalSec) || 0, Number(f.dailyLimit) || 0, f.autoFallback !== false ? 1 : 0];
  }
  return { pack, summary: packSummary(pack) };
}

// 무엇이 들어 있는지 (키는 가려서) — 보내는 화면·받는 화면이 함께 씀
export function packSummary(pack) {
  const items = ORDER.filter((p) => pack?.[p]).map((p) => ({
    provider: p,
    label: PROVIDER_LABEL[p],
    main: pack.provider === p,
    key: pack[p].key ? maskKey(pack[p].key) : '',
    model: typeof pack[p].model === 'string' ? pack[p].model : '',
    url: p === 'local' && typeof pack[p].url === 'string' ? pack[p].url : '',
  }));
  const extras = [];
  if (pack?.light) extras.push('가벼운 작업용 모델');
  if (pack?.sessionModels) extras.push('세션별 모델');
  if (Array.isArray(pack?.free)) extras.push('무료 한도 절약');
  return { items, extras };
}

// ── 받아서 넣기 (받는 쪽) ──
// 묶음을 다시 하나하나 검사해 지금 설정에 더한 새 설정을 돌려줍니다 (모르는 칸·이상한 값은 넣지 않음).
// claudeModels: 이 제작기가 아는 Claude 모델 이름 (없으면 모델은 그대로)
export function applyPack(s0, pack, { claudeModels = null } = {}) {
  const s = { ...s0 };
  const got = [];
  if (pack?.gemini && okKey(pack.gemini.key)) {
    s.geminiKey = pack.gemini.key;
    if (okModel(pack.gemini.model)) s.geminiModel = pack.gemini.model;
    got.push('gemini');
  }
  if (pack?.claude && okKey(pack.claude.key)) {
    s.apiKey = pack.claude.key;
    if (okModel(pack.claude.model) && (!claudeModels || claudeModels.includes(pack.claude.model))) s.model = pack.claude.model;
    got.push('claude');
  }
  if (pack?.local && httpsUrl(pack.local.url) && okModel(pack.local.model)) {
    s.localUrl = pack.local.url;
    s.localModel = pack.local.model;
    s.localKey = okKey(pack.local.key) ? pack.local.key : '';
    got.push('local');
  }
  if (!got.length) throw transferError('QR 에 넣을 AI 설정이 없어요. 컴퓨터에서 AI 키를 넣고 저장한 뒤 다시 보내 주세요.', 'nothing');
  s.provider = got.includes(pack.provider) ? pack.provider : got[0];
  if (pack.light && got.includes(pack.light.provider) && okModel(pack.light.model)) {
    s.light = { provider: pack.light.provider, model: pack.light.model };
    if (Array.isArray(pack.routes)) s.routes = Object.fromEntries(ROUTE_KEYS.map((k) => [k, pack.routes.includes(k)]));
  }
  if (pack.sessionModels && typeof pack.sessionModels === 'object') {
    const cur = s.sessionModels && typeof s.sessionModels === 'object' ? s.sessionModels : {};
    s.sessionModels = Object.fromEntries(SESSION_KEYS.map((k) => {
      const m = pack.sessionModels[k];
      return [k, m && got.includes(m.provider) && okModel(m.model) ? { provider: m.provider, model: m.model } : cur[k] || { provider: '', model: '' }];
    }));
  }
  if (Array.isArray(pack.free)) {
    const [minIntervalSec, dailyLimit, autoFallback] = pack.free;
    s.freeMode = { enabled: true, minIntervalSec: Number(minIntervalSec) || 0, dailyLimit: Number(dailyLimit) || 0, autoFallback: autoFallback !== 0 };
  }
  return { settings: s, got };
}

// ── QR 글 읽기 ──
// ① 의 주소 끝(#ai-receive=…)에서 열쇠를 꺼냅니다
export function keyFromHash(hash) {
  const m = /(?:^#|&)ai-receive=([A-Za-z0-9_-]{43})(?=&|$)/.exec(String(hash || ''));
  return m ? m[1] : '';
}
// ① 열쇠 QR 에 넣을 주소 (base: 웹 버전 주소, 예: https://…/)
export function receiveUrl(base, key) {
  const u = new URL(base);
  u.hash = `${HASH_NAME}=${key}`;
  return u.href;
}
// 카메라로 읽은 글 → { kind: 'key', key } | { kind: 'sealed', token } | null
export function parseScanned(text) {
  const t = String(text || '').trim();
  if (t.startsWith(SEALED_PREFIX)) return t.length <= MAX_TOKEN ? { kind: 'sealed', token: t } : null;
  try {
    const u = new URL(t);
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
    const key = keyFromHash(u.hash);
    return key ? { kind: 'key', key } : null;
  } catch {
    return null;
  }
}
