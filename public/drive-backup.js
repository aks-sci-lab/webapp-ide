// ☁ 구글 드라이브 백업 — 📦 백업 파일(lib/backup.js 모양)을 선생님 구글 드라이브에 올리고 다시 받아 옵니다.
// 화면(브라우저)에서만 돕니다. 서버(웹판은 엔진)는 드라이브를 모릅니다: 올릴 글은 /api/backup 으로 받고,
// 받아 온 글은 /api/projects/restore 로 넘깁니다 (화면 public/drive-backup-ui.js).
//
// 권한은 "이 앱이 만든 파일만"(drive.file) 하나입니다 — 드라이브의 다른 파일은 보지도 고치지도 못합니다.
// 구글 로그인 창(Google Identity Services)은 [☁ 구글 드라이브]를 열 때에만 불러옵니다.
// 받은 열쇠(access token)는 이 창 메모리에만 둡니다: 저장 공간·서버·기록에 남기지 않고, 한 시간쯤 지나면 다시 묻습니다.
// 이 파일 맨 위에서는 window·document 를 건드리지 않습니다 (node 시험이 도우미 함수를 불러 씀).
import { GOOGLE_CLIENT_ID } from './drive-config.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const GIS_SRC = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_NAME = '웹앱제작기 백업';
export const APP_KEY = 'webappIde'; // 드라이브 파일 이름표(appProperties): 'backup' | 'folder'
export const MULTIPART_MAX = 5 * 1024 * 1024; // 이보다 크면 나눠 올리기(resumable)
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;

// 구글이 로그인 창을 열어 주는 주소: https, 또는 이 컴퓨터(localhost·127.0.0.1·[::1])의 http.
// 다른 기기에서 접속한 주소(http://192.168.…)는 구글이 받지 않습니다.
export function originAllowed(origin) {
  let u;
  try { u = new URL(String(origin)); } catch { return false; }
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
}

export function driveAvailable(origin = globalThis.location?.origin, clientId = GOOGLE_CLIENT_ID) {
  return Boolean(clientId) && originAllowed(origin);
}

// 드라이브에 둘 파일 이름: 웹앱제작기-백업-2026-12-16-1330.json (이 기기 시각)
export function driveFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `웹앱제작기-백업-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

// 백업 글 → 드라이브 파일 설명(목록에 보일 앱 이름들)
export function backupSummary(data) {
  const apps = Array.isArray(data?.apps) ? data.apps : [];
  const titles = apps.map((a) => String(a?.title || a?.name || '').trim()).filter(Boolean);
  let list = titles.join(', ');
  if (list.length > 400) list = `${list.slice(0, 400)}…`;
  return { count: apps.length, description: `앱 ${apps.length}개${list ? `: ${list}` : ''}` };
}

// 한 번에 올리기(multipart/related) 본문
export function multipartBody(meta, text, boundary) {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(meta),
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    text,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

// 드라이브 검색 글 (따옴표는 drive 규칙대로 \' 로)
const quote = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
export function tagQuery(value, extra = '') {
  return `appProperties has { key=${quote(APP_KEY)} and value=${quote(value)} } and trashed = false${extra ? ` and ${extra}` : ''}`;
}

// 드라이브 오류 → 쉬운 말 (code: 'auth' 면 구글 계정을 다시 연결해야 함)
export function driveError(status, body) {
  const reason = body?.error?.errors?.[0]?.reason || body?.error?.status || '';
  const make = (msg, code = '') => Object.assign(new Error(msg), { status, code });
  if (status === 401) return make('구글 계정 연결이 끝났어요. 다시 눌러 주세요.', 'auth');
  if (status === 403 && /storageQuotaExceeded|quotaExceeded/i.test(reason)) return make('구글 드라이브 저장 공간이 꽉 찼어요. 드라이브에서 필요 없는 파일을 지운 뒤 다시 해 주세요.');
  if (status === 429 || /rateLimitExceeded|userRateLimitExceeded/i.test(reason)) return make('구글이 잠깐 쉬어 달라고 해요. 1분쯤 뒤에 다시 해 주세요.');
  if (status === 403) return make('구글 드라이브 허락이 없어요. [구글 계정 연결]을 다시 눌러 드라이브 허락에 체크해 주세요.', 'auth');
  if (status === 404) return make('드라이브에서 그 백업을 찾지 못했어요 (지워졌을 수 있어요).');
  if (status >= 500) return make('구글 드라이브가 잠시 답하지 않아요. 조금 뒤에 다시 해 주세요.');
  return make(`구글 드라이브에서 오류가 났어요 (${status}).`);
}

// ───────────── 여기부터는 브라우저에서만 ─────────────

let gisLoading = null;
// 구글 로그인 창 도구(GIS)를 불러 둡니다. 창을 여는 것은 누른 그 순간이어야 해서(팝업 막힘), 미리 불러 둡니다.
export function loadGis({ timeoutMs = 15000 } = {}) {
  const ready = () => globalThis.google?.accounts?.oauth2;
  if (ready()) return Promise.resolve(ready());
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    let timer = 0;
    const fail = () => {
      clearTimeout(timer);
      gisLoading = null;
      s.remove();
      reject(new Error('구글 로그인 창을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
    };
    timer = setTimeout(fail, timeoutMs);
    s.onload = () => { clearTimeout(timer); if (ready()) resolve(ready()); else fail(); };
    s.onerror = fail;
    document.head.appendChild(s);
  });
  return gisLoading;
}

let token = null; // { value, exp } — 메모리에만
let tokenClient = null;
let waiting = null; // { resolve, reject }

export function hasToken() { return Boolean(token && token.exp - 60000 > Date.now()); }

function popupErrorText(type) {
  if (type === 'popup_failed_to_open') return '구글 창이 막혔어요. 주소창 오른쪽의 팝업 막힘 표시를 눌러 허용한 뒤 다시 눌러 주세요.';
  if (type === 'popup_closed') return '구글 창을 닫았어요. 다시 눌러 계정을 골라 주세요.';
  return '구글 계정을 연결하지 못했어요. 다시 눌러 주세요.';
}

function onToken(resp) {
  const w = waiting;
  waiting = null;
  if (!w) return;
  if (!resp || resp.error) {
    w.reject(new Error(resp?.error === 'access_denied' ? '구글에서 허락하지 않았어요. 드라이브에 저장하려면 [허용]을 눌러 주세요.' : '구글 계정을 연결하지 못했어요. 다시 눌러 주세요.'));
    return;
  }
  const oauth2 = globalThis.google?.accounts?.oauth2;
  if (oauth2?.hasGrantedAllScopes && !oauth2.hasGrantedAllScopes(resp, DRIVE_SCOPE)) {
    w.reject(new Error('"구글 드라이브" 허락에 체크해야 저장할 수 있어요. 다시 눌러 체크해 주세요.'));
    return;
  }
  token = { value: resp.access_token, exp: Date.now() + (Number(resp.expires_in) || 3600) * 1000 };
  w.resolve(true);
}

// 구글 계정 연결 (누른 그 순간 안에서 부르세요 — 기다리는 것 없이 바로 창을 엽니다)
export function connect() {
  const oauth2 = globalThis.google?.accounts?.oauth2;
  if (!oauth2) return Promise.reject(new Error('구글 로그인 창이 아직 준비되지 않았어요. 잠시 뒤 다시 눌러 주세요.'));
  if (!tokenClient) {
    tokenClient = oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: onToken,
      error_callback: (err) => { const w = waiting; waiting = null; w?.reject(new Error(popupErrorText(err?.type))); },
    });
  }
  waiting?.reject(new Error('구글 계정 연결을 다시 시작했어요.'));
  return new Promise((resolve, reject) => {
    waiting = { resolve, reject };
    tokenClient.requestAccessToken();
  });
}

export function disconnect() {
  const t = token?.value;
  token = null;
  if (t) { try { globalThis.google?.accounts?.oauth2?.revoke?.(t, () => {}); } catch { /* 이미 끊김 */ } }
}

async function call(url, opts = {}) {
  if (!hasToken()) throw Object.assign(new Error('먼저 구글 계정을 연결해 주세요.'), { code: 'auth' });
  let res;
  try {
    res = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token.value}`, ...(opts.headers || {}) } });
  } catch {
    throw new Error('구글 드라이브에 닿지 못했어요. 인터넷 연결을 확인해 주세요.');
  }
  if (!res.ok) {
    let body = null;
    try { body = await res.json(); } catch { /* 글이 아님 */ }
    const err = driveError(res.status, body);
    if (err.code === 'auth') token = null;
    throw err;
  }
  return res;
}

// 드라이브에 있는 이 제작기 백업 (새것부터)
export async function listBackups() {
  const q = new URLSearchParams({
    q: tagQuery('backup'),
    orderBy: 'createdTime desc',
    pageSize: '50',
    spaces: 'drive',
    fields: 'files(id,name,createdTime,size,description,appProperties)',
  });
  const res = await call(`${API}/files?${q}`);
  return (await res.json()).files || [];
}

async function ensureFolder() {
  const q = new URLSearchParams({ q: tagQuery('folder', `mimeType = '${FOLDER_MIME}'`), pageSize: '1', spaces: 'drive', fields: 'files(id)' });
  const found = (await (await call(`${API}/files?${q}`)).json()).files?.[0];
  if (found?.id) return found.id;
  const res = await call(`${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, appProperties: { [APP_KEY]: 'folder' } }),
  });
  return (await res.json()).id;
}

// 백업 글을 드라이브에 새 파일로 올립니다 → 만든 파일 정보
export async function uploadBackup(text, { data, when = new Date() } = {}) {
  const parsed = data || JSON.parse(text);
  const { count, description } = backupSummary(parsed);
  const folder = await ensureFolder();
  const meta = { name: driveFileName(when), mimeType: 'application/json', parents: [folder], description, appProperties: { [APP_KEY]: 'backup', apps: String(count) } };
  const fields = 'id,name,createdTime,size,description,appProperties';
  const size = new Blob([text]).size;
  if (size <= MULTIPART_MAX) {
    const boundary = `webapp-ide-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const res = await call(`${UPLOAD}/files?uploadType=multipart&fields=${fields}`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody(meta, text, boundary),
    });
    return res.json();
  }
  // 큰 백업: 자리를 먼저 받고(Location) 본문을 보냅니다
  const start = await call(`${UPLOAD}/files?uploadType=resumable&fields=${fields}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/json', 'X-Upload-Content-Length': String(size) },
    body: JSON.stringify(meta),
  });
  const where = start.headers.get('Location');
  if (!where || !where.startsWith(`${UPLOAD}/`)) throw new Error('백업이 너무 커서 드라이브에 올리지 못했어요. 💾 모두 파일로 저장을 써 주세요.');
  const res = await call(where, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: new Blob([text], { type: 'application/json' }) });
  return res.json();
}

// 드라이브의 백업 하나를 받아 백업 글(객체)로
export async function downloadBackup(id) {
  if (!FILE_ID_RE.test(String(id))) throw new Error('드라이브 파일 이름표가 이상해요.');
  const res = await call(`${API}/files/${id}?alt=media`);
  try { return JSON.parse(await res.text()); } catch { throw new Error('드라이브의 백업 파일을 읽지 못했어요 (망가졌을 수 있어요).'); }
}
