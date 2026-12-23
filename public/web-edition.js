// 🌐 웹판 제작기 시작 — dist-web 에서만 불립니다 (lib/web-bundle.js 가 index.html 의 편집기 줄을 이것으로 바꿈).
// 설치판 서버(server.js)를 이 브라우저의 일꾼(엔진, web/engine/worker.js)에서 그대로 돌리고, 화면의 요청을 그쪽으로 보냅니다.
// - 한 번에 한 탭에서만: 다른 탭에서 쓰고 있으면 "여기서 쓰기"로 옮겨 옵니다 (같은 저장 공간을 둘이 동시에 고치지 않게)
// - /api 요청·실시간 감시(EventSource)·/api 내려받기 링크 → 엔진
// - 미리보기: 엔진이 만든 HTML 을 blob 주소로, 편집기가 sandbox 를 붙인 틀 안에서 엽니다
//   (제작기와 다른 출처가 되어, 미리보기 속 앱 코드가 이 브라우저에 저장된 AI 키·앱을 읽지 못함)
// - 저장: 엔진이 이 브라우저 저장 공간(IndexedDB)에 씁니다. 창을 숨기거나 닫을 때 바로 씁니다
// - 홈 화면에 추가(PWA) · 새 판이 올라오면 알림
import { PROJECT_HEADER, decodeProjectName } from './project-guard.js';
import { movable } from './float-win.js';
import { keyFromHash, RECEIVE_STASH } from './ai-transfer.js';

const LOCK_NAME = 'webapp-ide-editor';
const TAB_CHANNEL = 'webapp-ide-tabs';
const enc = new TextEncoder();
const rawFetch = window.fetch.bind(window);
const NativeEventSource = window.EventSource;

let worker = null;
let engineDead = '';
const live = new Set(); // 답을 기다리는 요청들 (엔진이 멈추면 모두 알려 줌)
let currentProject = '';
let buildInfo = { version: '', engine: '' };

// ───────────── 📱 AI 설정 받기: 주소 끝의 열쇠 떼어 두기 ─────────────
// 휴대폰 카메라로 컴퓨터의 ① QR 을 찍어 열면 주소 끝에 #ai-receive=<열쇠> 가 붙어 옵니다 (# 뒤는 서버로 가지 않음).
// 무엇보다 먼저 주소에서 떼어(이 탭의 주소·화면·로그에 남지 않게) 이 탭에만 잠깐 둡니다 → 편집기가 켜지면
// public/ai-transfer-ui.js 가 받기 창을 엽니다. 열쇠만으로는 아무것도 못 합니다 (잠긴 설정은 ② QR 에 따로).
function takeReceiveKey() {
  const key = keyFromHash(location.hash);
  if (!key) return;
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* 주소를 못 바꿔도 받기는 됨 */ }
  const it = { key, at: Date.now() };
  window.__aiReceiveKey = it;
  try { sessionStorage.setItem(RECEIVE_STASH, JSON.stringify(it)); } catch { /* 새로 고치면 ① 을 다시 찍으면 됨 */ }
}
takeReceiveKey();

// ───────────── 작은 화면 조각 (편집기보다 먼저 뜨므로 따로) ─────────────
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function cover(html) {
  let el = document.getElementById('weCover');
  if (!el) {
    el = document.createElement('div');
    el.id = 'weCover';
    el.className = 'we-cover';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="we-card">${html}</div>`;
  return el;
}
const uncover = () => document.getElementById('weCover')?.remove();
// 화면 가운데 뜨는 알림 쪽지 (단추 몇 개, 글 부분을 끌어 옮김). 같은 이름은 하나만
let sheetMovable = false;
export function sheet(id, html, buttons = []) {
  document.getElementById(id)?.remove();
  if (!sheetMovable) { sheetMovable = true; movable(document, '.we-sheet-body', { target: (h) => h.closest('.we-sheet') }); }
  const el = document.createElement('div');
  el.id = id;
  el.className = 'we-sheet';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="we-sheet-body">${html}</div><div class="we-sheet-actions">${buttons.map((b, i) => `<button type="button" class="we-btn ${b.primary ? 'primary' : ''}" data-i="${i}">${escHtml(b.label)}</button>`).join('')}</div>`;
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-i]');
    if (!b) return;
    const it = buttons[Number(b.dataset.i)];
    if (it?.keep !== true) el.remove();
    it?.onClick?.();
  });
  document.body.appendChild(el);
  return el;
}

// ───────────── 한 탭에서만 ─────────────
// 다른 탭에서 쓰는 중이면 그 탭에게 "놓아 달라"고 하고(저장 마치고 쉼), 3초 안에 놓지 않으면 넘겨받는다
function lockSupported() { return Boolean(navigator.locks?.request) && typeof BroadcastChannel === 'function'; }
let releaseLock = null;
function takeLock({ wait = false } = {}) {
  return new Promise((resolve) => {
    const opts = wait ? { signal: AbortSignal.timeout(3000) } : { ifAvailable: true };
    navigator.locks.request(LOCK_NAME, opts, (lock) => {
      if (!lock) { resolve(false); return undefined; }
      resolve(true);
      return new Promise((release) => { releaseLock = release; });
    }).catch(() => resolve(false));
  });
}
function stealLock() {
  return new Promise((resolve) => {
    navigator.locks.request(LOCK_NAME, { steal: true }, () => { resolve(true); return new Promise((release) => { releaseLock = release; }); }).catch(() => resolve(false));
  });
}
async function ensureSingleTab() {
  if (!lockSupported()) return true; // 아주 예전 브라우저: 탭 지킴 없이 (여러 탭에서 열면 나중 저장이 이김)
  const chan = new BroadcastChannel(TAB_CHANNEL);
  // 다른 탭이 "여기서 쓰기"를 누르면: 저장을 마치고 엔진을 끄고 쉰다
  chan.onmessage = async (ev) => {
    if (ev.data?.t !== 'please-release' || !releaseLock) return;
    try { await control('flush'); } catch {}
    try { worker?.terminate(); } catch {}
    engineDead = '다른 탭에서 제작기를 열어서 이 탭은 쉬고 있어요.';
    const r = releaseLock; releaseLock = null; r();
    cover(`<h2>다른 탭에서 열었어요</h2><p>웹앱제작기는 한 번에 한 탭에서만 쓸 수 있어요. 만든 것은 모두 저장했어요.</p><button type="button" class="we-btn primary" id="weHere">여기서 다시 쓰기</button>`)
      .querySelector('#weHere').addEventListener('click', () => location.reload());
  };
  if (await takeLock()) return true;
  return new Promise((resolve) => {
    let done = false;
    const got = (ok) => { if (!done) { done = true; resolve(ok); } };
    // 먼저 쓰던 탭이 닫히거나 놓으면 누르지 않아도 저절로 넘어온다 — 줄을 서서 기다린다
    // (예전에는 먼저 탭을 닫아도 이 글이 그대로 남아 "여기서 쓰기"를 눌러야 했다, 2026-12-22 진짜 AI 검증)
    const waiting = new AbortController();
    navigator.locks.request(LOCK_NAME, { signal: waiting.signal }, (lock) => {
      if (!lock || done) return undefined;
      got(true);
      return new Promise((release) => { releaseLock = release; });
    }).catch(() => {});
    cover(`<h2>다른 탭에서 쓰고 있어요</h2><p>웹앱제작기는 한 번에 한 탭에서만 쓸 수 있어요 (같은 앱을 두 곳에서 고치다 섞이지 않게).</p><button type="button" class="we-btn primary" id="weHere">여기서 쓰기</button><p class="we-small">다른 탭을 닫으면 여기로 저절로 넘어와요. 누르면 다른 탭은 저장을 마치고 쉬어요.</p>`)
      .querySelector('#weHere').addEventListener('click', (ev) => {
        ev.target.disabled = true;
        ev.target.textContent = '옮겨 오는 중…';
        chan.postMessage({ t: 'please-release' });
        // 놓아 주면 위에서 줄 선 요청이 받는다. 3초 안에 놓지 않으면 넘겨받는다
        setTimeout(async () => {
          if (done) return;
          waiting.abort();
          got(await stealLock());
        }, 3000);
      });
  });
}

// ───────────── 엔진과 말 주고받기 ─────────────
function control(t, extra = {}) {
  return new Promise((resolve, reject) => {
    if (!worker || engineDead) return reject(new Error(engineDead || '제작기 엔진이 아직 켜지지 않았어요'));
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => { port1.close(); resolve(e.data); };
    worker.postMessage({ t, ...extra }, [port2]);
  });
}

const NULL_BODY = new Set([101, 204, 205, 304]);
const abortError = () => new DOMException('요청을 그만뒀어요', 'AbortError');
function headerObject(h) {
  const out = {};
  if (!h) return out;
  if (h instanceof Headers) { h.forEach((v, k) => { out[k.toLowerCase()] = v; }); return out; }
  if (Array.isArray(h)) { for (const [k, v] of h) out[String(k).toLowerCase()] = String(v); return out; }
  for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = String(v);
  return out;
}
async function bodyText(input, init) {
  let b = init.body;
  if (b === undefined && input instanceof Request && !['GET', 'HEAD'].includes(input.method)) b = await input.clone().text();
  if (b == null) return undefined;
  if (typeof b === 'string') return b;
  if (b instanceof URLSearchParams) return b.toString();
  if (b instanceof Blob) return b.text();
  if (b instanceof ArrayBuffer || ArrayBuffer.isView(b)) return new TextDecoder().decode(b);
  if (b instanceof FormData) return JSON.stringify(Object.fromEntries([...b.entries()].filter(([, v]) => typeof v === 'string')));
  return String(b);
}

// 엔진에 요청 하나를 보내고, 답을 진짜 fetch 처럼 Response 로 (본문은 조각이 오는 대로 흘려 줌 — AI 가 쓰는 글이 바로 보이게)
export function engineFetch(method, url, body, headers = {}, { preview = false, signal = null } = {}) {
  return new Promise((resolve, reject) => {
    if (engineDead || !worker) return reject(new TypeError(engineDead || '제작기 엔진이 아직 켜지지 않았어요'));
    if (signal?.aborted) return reject(abortError());
    const { port1, port2 } = new MessageChannel();
    let ctrl = null;
    let gotHead = false;
    const item = { fail: (msg) => {
      if (!gotHead) { gotHead = true; resolve(new Response(JSON.stringify({ error: msg }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } })); }
      else { try { ctrl?.error(new TypeError(msg)); } catch {} }
    } };
    live.add(item);
    const finish = () => { live.delete(item); port1.close(); };
    const stream = new ReadableStream({
      start(c) { ctrl = c; },
      cancel() { try { port1.postMessage({ t: 'cancel' }); } catch {} finish(); },
    });
    signal?.addEventListener('abort', () => {
      // 받기만 그만둔다. 엔진(서버) 쪽 AI 작업은 멈춤 단추(POST /api/stop)로만 멈춘다
      try { port1.postMessage({ t: 'cancel' }); } catch {}
      if (!gotHead) { gotHead = true; reject(abortError()); } else { try { ctrl.error(abortError()); } catch {} }
      finish();
    }, { once: true });
    port1.onmessage = (e) => {
      const m = e.data || {};
      if (m.t === 'head') {
        gotHead = true;
        const h = new Headers(m.headers || {});
        const proj = h.get(PROJECT_HEADER);
        if (proj && !preview) currentProject = decodeProjectName(proj);
        resolve(new Response(NULL_BODY.has(m.status) ? null : stream, { status: m.status || 200, headers: h }));
      } else if (m.t === 'chunk') {
        try { ctrl.enqueue(typeof m.chunk === 'string' ? enc.encode(m.chunk) : new Uint8Array(m.chunk)); } catch {}
      } else if (m.t === 'end') {
        try { ctrl.close(); } catch {}
        finish();
      }
    };
    worker.postMessage({ t: 'req', method: String(method || 'GET').toUpperCase(), url, headers, body, preview }, [port2]);
  });
}

function installFetch() {
  window.fetch = async (input, init = {}) => {
    const href = input instanceof Request ? input.url : String(input?.href ?? input);
    const u = new URL(href, location.href);
    if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) return rawFetch(input, init);
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = { ...headerObject(input instanceof Request ? input.headers : null), ...headerObject(init.headers) };
    // 본문은 글자 그대로 넘기고, JSON 읽기는 엔진이 한다 (서버의 express.json() 자리)
    const body = await bodyText(input, init);
    return engineFetch(method, u.pathname + u.search, body, headers, { signal: init.signal || (input instanceof Request ? input.signal : null) });
  };
}

// 실시간 감시(/api/watch)는 EventSource 로 열린다: 같은 출처 /api 는 엔진으로, 나머지는 브라우저 것 그대로
class EngineEventSource extends EventTarget {
  constructor(url, opts) {
    const u = new URL(String(url), location.href);
    if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) {
      if (!NativeEventSource) throw new Error('이 브라우저는 실시간 연결을 지원하지 않아요');
      return new NativeEventSource(url, opts);
    }
    super();
    this.url = u.href;
    this.withCredentials = false;
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this._stop = new AbortController();
    this._run(u.pathname + u.search);
  }
  _fire(type, ev) {
    this.dispatchEvent(ev);
    const h = this[`on${type}`];
    if (typeof h === 'function') h.call(this, ev);
  }
  async _run(path) {
    try {
      const res = await engineFetch('GET', path, undefined, { accept: 'text/event-stream' }, { signal: this._stop.signal });
      if (!res.ok || !res.body) throw new Error(`실시간 연결 실패 (${res.status})`);
      this.readyState = 1;
      this._fire('open', new Event('open'));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let data = [];
      let name = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (!line) {
            if (data.length) this._fire(name || 'message', new MessageEvent(name || 'message', { data: data.join('\n'), origin: location.origin }));
            data = [];
            name = '';
          } else if (!line.startsWith(':')) {
            const c = line.indexOf(':');
            const field = c < 0 ? line : line.slice(0, c);
            const val = c < 0 ? '' : line.slice(c + 1).replace(/^ /, '');
            if (field === 'data') data.push(val);
            else if (field === 'event') name = val;
          }
        }
      }
    } catch { /* 닫음 · 엔진 멈춤 */ }
    if (this.readyState !== 2) {
      this.readyState = 2;
      this._fire('error', new Event('error'));
    }
  }
  close() {
    this.readyState = 2;
    this._stop.abort();
  }
}
EngineEventSource.CONNECTING = 0;
EngineEventSource.OPEN = 1;
EngineEventSource.CLOSED = 2;

// ───────────── 이 컴퓨터 주소로 가는 요청 (💻 AI 연결 · LM Studio · Ollama) ─────────────
// 엔진(일꾼)은 이 컴퓨터 주소(127.0.0.1·localhost)에 직접 묻지 않고 이 창에 맡긴다 (web/engine/net.js).
// 크롬은 공개 사이트가 이 컴퓨터의 프로그램에 묻는 것을 사람에게 "이 기기의 다른 앱 접근" 허락을 받아야 하고, 그 물음은 창에서만 뜬다.
// 이 컴퓨터 주소만 이어 준다 (다른 곳은 엔진이 직접 보냄). 다른 곳으로 넘기기(redirect)는 따르지 않는다.
const LOOPBACK_HOST = /^(127(?:\.\d{1,3}){3}|localhost|\[::1\])$/i;
export async function loopbackPermission() {
  for (const name of ['loopback-network', 'local-network-access', 'local-network']) {
    try { return (await navigator.permissions.query({ name })).state; } catch {}
  }
  return '';
}
async function proxyLoopback(m) {
  const port = m.port;
  if (!port) return;
  const ctrl = new AbortController();
  port.onmessage = (e) => { if (e.data?.t === 'abort') ctrl.abort(); };
  try {
    const u = new URL(String(m.url));
    if (u.protocol !== 'http:' || !LOOPBACK_HOST.test(u.hostname)) throw new TypeError('이 컴퓨터 주소만 이어 줄 수 있어요');
    const res = await rawFetch(u.href, {
      method: m.method || 'GET', headers: m.headers || {}, body: m.body ?? undefined,
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: ctrl.signal,
      targetAddressSpace: 'loopback', // 크롬: 이 컴퓨터로 가는 요청임을 밝힘 (허락 물음·섞인 내용 막기 예외)
    });
    port.postMessage({ t: 'head', status: res.status, statusText: res.statusText, headers: [...res.headers] });
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const copy = value.slice();
        port.postMessage({ t: 'chunk', chunk: copy.buffer }, [copy.buffer]);
      }
    }
    port.postMessage({ t: 'end' });
  } catch (e) {
    const aborted = ctrl.signal.aborted;
    port.postMessage({ t: 'error', message: String(e?.message || e), aborted, permission: aborted ? '' : await loopbackPermission() });
  }
}

// ───────────── 미리보기 ─────────────
// 미리보기 틀은 출처가 없는(sandbox) 곳이라 브라우저 저장 공간(localStorage)을 쓸 수 없다 → 흉내를 넣는다.
// 사용자가 보는 미리보기는 그 앱 이름으로 따로 모아 두었다가 다시 열 때 넣어 준다 (AI 가 고칠 때마다 넣어 둔 자료가 사라지지 않게).
// 숨은 미리보기(실행 오류 확인·동작 시험)는 늘 빈 저장 공간 — 설치판에서 다른 주소로 여는 것과 같은 뜻.
const PREVIEW_DB = 'webapp-ide-preview';
const PREVIEW_STORE_MAX = 5 * 1024 * 1024;
let previewKey = '';
function previewDb() {
  previewDb.p ||= new Promise((resolve, reject) => {
    const r = indexedDB.open(PREVIEW_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return previewDb.p;
}
async function previewStoreGet(key) {
  try {
    const db = await previewDb();
    return await new Promise((resolve) => {
      const r = db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    });
  } catch { return null; }
}
async function previewStoreSet(key, data) {
  try {
    const db = await previewDb();
    db.transaction('kv', 'readwrite').objectStore('kv').put(data, key);
  } catch {}
}
window.addEventListener('message', (e) => {
  const d = e.data;
  // 미리보기 틀(출처 없음 'null')이나, 새 탭 미리보기가 옮겨 준 것(같은 출처의 blob 페이지)만
  if (d?.type !== 'ide-preview-storage' || (e.origin !== 'null' && e.origin !== location.origin)) return;
  // 지금 보이는 미리보기의 앱 이름일 때만 (미리보기 속 코드가 다른 앱의 자료를 덮지 못하게)
  if (!previewKey || d.key !== previewKey || !d.data || typeof d.data !== 'object') return;
  const entries = Object.entries(d.data).filter(([k, v]) => typeof k === 'string' && typeof v === 'string');
  if (entries.reduce((n, [k, v]) => n + k.length + v.length, 0) > PREVIEW_STORE_MAX) return;
  previewStoreSet(previewKey, Object.fromEntries(entries));
});
function storageShim({ key = '', init = null, persist = false } = {}) {
  return `<script>(() => {
  const KEY = ${JSON.stringify(key)}, PERSIST = ${persist ? 'true' : 'false'}, INIT = ${JSON.stringify(init || {}).replace(/</g, '\\u003c')};
  const make = (data, keep) => {
    const m = new Map(Object.entries(data || {}));
    let t = 0;
    const save = () => { if (!keep) return; clearTimeout(t); t = setTimeout(() => { try { parent.postMessage({ type: 'ide-preview-storage', key: KEY, data: Object.fromEntries(m) }, '*'); } catch (e) {} }, 200); };
    return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); save(); }, removeItem: (k) => { m.delete(String(k)); save(); }, clear: () => { m.clear(); save(); } };
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    try { window[name].getItem('__probe'); } catch (e) { try { Object.defineProperty(window, name, { value: name === 'localStorage' ? make(INIT, PERSIST) : make({}, false), configurable: true }); } catch (e2) {} }
  }
})();<\/script>`;
}
function withShim(html, shim) {
  const s = String(html);
  const i = s.search(/<head[^>]*>/i);
  if (i < 0) return shim + s;
  const end = s.indexOf('>', i) + 1;
  return s.slice(0, end) + shim + s.slice(end);
}
function tabPage(html) {
  // 새 탭: blob 페이지는 제작기와 같은 출처라서, 출처를 떼어 낸(sandbox) 틀 하나에 앱을 넣는다
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>미리보기</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style></head><body><iframe sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads" srcdoc="${html.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>
<script>window.addEventListener('message', (e) => { if (e.data && e.data.type === 'ide-preview-storage' && window.opener) { try { window.opener.postMessage(e.data, '*'); } catch (err) {} } });<\/script></body></html>`;
}
const blobs = [];
function blobUrl(text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/html;charset=utf-8' }));
  blobs.push(url);
  if (blobs.length > 12) URL.revokeObjectURL(blobs.shift());
  return url;
}
async function resolvePreviewUrl(pathAndQuery, { visible = false, tab = false } = {}) {
  const u = new URL(String(pathAndQuery), location.href);
  const quiet = u.searchParams.has('check') || u.searchParams.has('test') || u.searchParams.has('only');
  const keep = (visible || tab) && !quiet;
  const key = keep ? (u.searchParams.get('project') || currentProject || '') : '';
  let html;
  try {
    const res = await engineFetch('GET', u.pathname + u.search, undefined, {}, { preview: true });
    html = await res.text();
    if (!res.ok) {
      let msg = html;
      try { msg = JSON.parse(html).error || html; } catch {}
      html = `<!doctype html><meta charset="utf-8"><p style="font:15px/1.6 sans-serif;padding:16px">미리보기를 만들지 못했어요: ${escHtml(msg)}</p>`;
    }
  } catch (e) {
    html = `<!doctype html><meta charset="utf-8"><p style="font:15px/1.6 sans-serif;padding:16px">미리보기를 만들지 못했어요: ${escHtml(e.message)}</p>`;
  }
  if (keep && key) previewKey = key;
  const init = keep && key ? await previewStoreGet(key) : null;
  const page = withShim(html, storageShim({ key, init, persist: Boolean(keep && key) }));
  return blobUrl(tab ? tabPage(page) : page);
}
async function openPreviewTab(pathAndQuery) {
  const w = window.open('', '_blank');
  if (w) { try { w.document.title = '미리보기 여는 중…'; } catch {} }
  const url = await resolvePreviewUrl(pathAndQuery, { tab: true });
  if (w) { w.location.href = url; return; }
  sheet('wePopup', '새 탭을 열지 못했어요 (팝업이 막혀 있어요).', [{ label: '여기서 열기', primary: true, onClick: () => window.open(url, '_blank') }, { label: '닫기' }]);
}

// ───────────── /api 내려받기 링크 ─────────────
function fileNameOf(res, fallback) {
  const cd = res.headers.get('content-disposition') || '';
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(cd);
  if (star) { try { return decodeURIComponent(star[1].trim()); } catch {} }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd);
  if (plain) { try { return decodeURIComponent(plain[1].trim()); } catch { return plain[1].trim(); } }
  return fallback || '내려받기';
}
export async function saveFromEngine(pathAndQuery, suggested = '') {
  const res = await engineFetch('GET', pathAndQuery);
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error || msg; } catch {}
    sheet('weSaveErr', `내려받지 못했어요: ${escHtml(msg)}`, [{ label: '닫기' }]);
    return false;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameOf(res, suggested);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
function installLinks() {
  const onClick = (ev) => {
    const a = ev.target?.closest?.('a[href]');
    if (!a || ev.defaultPrevented) return;
    const href = a.getAttribute('href') || '';
    if (/^(blob:|data:|#|javascript:)/i.test(href)) return;
    const u = new URL(href, location.href);
    if (u.origin !== location.origin) return;
    if (u.pathname.startsWith('/api/')) {
      ev.preventDefault();
      saveFromEngine(u.pathname + u.search, a.getAttribute('download') || '');
    } else if (u.pathname === '/preview') {
      ev.preventDefault();
      openPreviewTab(u.pathname + u.search);
    }
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);
}

// ───────────── 저장 ─────────────
// 창을 숨기거나 닫을 때 엔진이 모아 둔 것을 바로 쓴다 (휴대폰은 숨긴 뒤 언제든 꺼질 수 있음)
let unsaved = false; // 엔진이 아직 저장 공간에 다 쓰지 못한 것이 있음 (notice 'unsaved')
function installFlush() {
  const flush = () => { if (worker && !engineDead) worker.postMessage({ t: 'flush' }); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  // 쓰는 중에 창을 닫거나 새로 고치면 브라우저가 "나갈까요?"를 묻게 (그 사이에 다 씀)
  window.addEventListener('beforeunload', (e) => {
    if (!unsaved || engineDead) return;
    flush();
    e.preventDefault();
    e.returnValue = '';
  });
}
// 저장 공간 안내: 얼마나 썼는지 · 브라우저가 지우지 않게 붙잡았는지
export async function storageInfo() {
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const engine = await control('info').catch(() => null);
  return { usage: est?.usage ?? null, quota: est?.quota ?? null, persisted: Boolean(persisted), engine, version: buildInfo.version };
}
async function askPersist() {
  try {
    if (await navigator.storage?.persisted?.()) return;
    await navigator.storage?.persist?.();
  } catch {}
}

// ───────────── 홈 화면에 추가 · 새 판 ─────────────
function installServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const offerUpdate = (reg) => {
    if (!reg.waiting || !navigator.serviceWorker.controller) return;
    sheet('weUpdate', '🆕 웹앱제작기 새 판이 준비됐어요.', [
      { label: '지금 바꾸기', primary: true, onClick: async () => {
        try { await control('flush'); } catch {}
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
        reg.waiting?.postMessage({ t: 'skip-waiting' });
      } },
      { label: '나중에' },
    ]);
  };
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    offerUpdate(reg);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offerUpdate(reg); });
    });
    // 오래 켜 두는 경우: 한 시간마다 새 판이 있는지
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
}

// ───────────── 엔진 켜기 ─────────────
function startEngine(engineUrl) {
  return new Promise((resolve, reject) => {
    try {
      worker = new Worker(engineUrl, { type: 'module', name: 'webapp-ide-engine' });
    } catch (e) {
      reject(new Error(`이 브라우저에서는 제작기 엔진을 켤 수 없어요 (${e.message}). 크롬·엣지·사파리 최신판에서 열어 주세요.`));
      return;
    }
    const t = setTimeout(() => reject(new Error('제작기 엔진이 1분 안에 켜지지 않았어요. 인터넷 연결을 확인하고 새로 고쳐 주세요.')), 60000);
    worker.addEventListener('message', (e) => {
      const m = e.data || {};
      if (m.t === 'ready') { clearTimeout(t); resolve(m); }
      else if (m.t === 'boot-error') { clearTimeout(t); reject(new Error(`제작기 엔진을 켜지 못했어요: ${String(m.error).split('\n')[0]}`)); console.error(m.error); }
      else if (m.t === 'notice') onNotice(m);
      else if (m.t === 'net') proxyLoopback(m);
    });
    // 켜지기 전의 'error' = 엔진 파일을 못 읽었거나 켜다가 멈춤 → 열지 못함.
    // 켜진 뒤의 'error' 는 엔진 안 어딘가의 잡히지 않은 오류로, 일꾼은 계속 돈다 → 멈춘 것으로 보지 않고 기록만
    let started = false;
    worker.addEventListener('message', (e) => { if (e.data?.t === 'ready') started = true; });
    worker.addEventListener('error', (e) => {
      if (started) { e.preventDefault?.(); console.warn('[웹판 엔진]', e.message); return; }
      clearTimeout(t);
      const msg = '제작기 엔진을 켜지 못했어요. 화면을 새로 고쳐 주세요 (저장된 앱은 그대로 있어요).';
      engineDead = msg;
      for (const it of [...live]) it.fail(msg);
      live.clear();
      reject(new Error(e.message || msg));
    });
  });
}
function onNotice(m) {
  if (m.kind === 'unsaved') { unsaved = Boolean(m.on); return; }
  if (m.kind === 'no-storage') {
    sheet('weNoStorage', '⚠ 이 브라우저에서는 저장 공간을 쓸 수 없어서, 창을 닫으면 만든 것이 사라져요. 사생활 보호(시크릿) 창이면 보통 창으로 열어 주세요. 쓰는 동안에는 🗂 모든 앱 보기의 <b>💾 모두 파일로 저장</b>으로 남겨 두세요.', [{ label: '알겠어요' }]);
  } else if (m.kind === 'save-failed') {
    sheet('weSaveFail', '⚠ 이 브라우저 저장 공간에 쓰지 못했어요 (가득 찼을 수 있어요). 🗂 모든 앱 보기의 <b>💾 모두 파일로 저장</b>으로 먼저 남겨 두고, 쓰지 않는 앱을 지워 주세요.', [{ label: '알겠어요' }]);
  } else if (m.kind === 'engine-error') {
    console.warn('[웹판 엔진]', m.message);
  }
}

export async function startWebEdition({ engine = './engine.js', version = '' } = {}) {
  buildInfo = { engine, version };
  window.__webEdition = { version, engineFetch, saveFromEngine, storageInfo, flush: () => control('flush'), resolvePreviewUrl, sheet, loopbackPermission };
  cover('<div class="we-spin" aria-hidden="true"></div><p>웹앱제작기를 여는 중…</p>');
  if (!(await ensureSingleTab())) {
    cover('<h2>열지 못했어요</h2><p>다른 탭이 제작기를 놓지 않았어요. 다른 탭을 닫고 새로 고쳐 주세요.</p><button type="button" class="we-btn primary" onclick="location.reload()">새로 고치기</button>');
    return false;
  }
  cover('<div class="we-spin" aria-hidden="true"></div><p>웹앱제작기를 여는 중…</p>');
  // 엔진이 켜지기 전에 /api 를 가로채 두면, 편집기가 먼저 부른 요청도 엔진이 켜진 뒤 답한다
  window.__resolvePreviewUrl = resolvePreviewUrl;
  try {
    await startEngine(engine);
  } catch (e) {
    cover(`<h2>웹앱제작기를 열지 못했어요</h2><p>${escHtml(e.message)}</p><button type="button" class="we-btn primary" onclick="location.reload()">다시 해 보기</button>`);
    return false;
  }
  installFetch();
  window.EventSource = EngineEventSource;
  installLinks();
  installFlush();
  installServiceWorker();
  askPersist();
  uncover();
  return true;
}
