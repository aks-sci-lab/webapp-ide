// 🔑 앱 저장 이름표 (프로젝트 폴더의 app-key.json)
//
// 만든 앱은 학생 기기의 저장 공간에 "앱 이름"을 붙여 기록을 둔다
//   (__ideStore:<이름>:… · 칠판 연결 __ideBoard:<이름> · AI 대화 __ideAiChat:<이름> · 대기함 __ideOutbox:<이름> …).
// 예전에는 그 이름이 화면 제목(document.title)이라, **나눠 준 뒤에 앱 제목을 바꾸면** 학생 기기에서 기록이
// 사라진 것처럼 보였다 (기록은 남아 있지만 새 제목의 이름으로는 찾지 못함 — 2026-12-23 수업 현장 검증).
//
// 그래서 처음 나눠 줄 때(📦 내보내기·📲 올리기) 그때의 제목을 이름표로 붙박아 두고, 만든 앱에는
// window.__ideAppKey 로 넣는다 (lib/build.js). 런타임은 `window.__ideAppKey || document.title` 을 쓰므로
//   - 이름표가 없는 앱(한 번도 나눠 주지 않은 앱·예전에 내보낸 파일)은 예전 그대로 제목을 쓰고,
//   - 이름표가 생긴 뒤에는 제목을 바꿔도 같은 저장 이름을 쓴다.
// 이름표 값은 "처음 나눠 줄 때의 제목 글자 그대로"다 — 이미 학생 기기에 있는 기록의 이름과 같아야 이어지기 때문.
//
// 이름표를 새로 짓는 때 (같은 앱이 아니게 됐을 때):
//   - 복사본: app-key.json 을 가져가지 않는다 (server.js CLONE_SKIP_TOP) → 복사본은 제 이름으로 새로 붙박는다
//   - 처음으로(초기화)·앱 주제를 통째로 바꾸기: resetAppKey → 다음에 나눠 줄 때의 제목으로 새로
// 📦 백업 파일로 옮긴 앱은 같은 앱이므로 이름표가 함께 간다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_APP_NAMES } from '../public/guide.js';

export const APP_KEY_FILE = 'app-key.json';
const MAX = 200;
const clean = (v) => String(v ?? '').trim().slice(0, MAX);
// 아직 이름을 짓지 않은 앱("내 웹앱")은 붙박지 않는다 — 붙박으면 기본 이름으로 한 번 내보낸 앱들이 이름을 바꾼 뒤에도
// 모두 같은 저장 이름을 써서, 한 기기에서 서로의 기록을 읽게 된다. 이름을 지은 뒤 나눠 줄 때 붙박는다
const named = (t) => (t && !DEFAULT_APP_NAMES.includes(t) ? t : '');

async function readJson(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return null; }
}

// { storeKey, pinnedAt } 또는 null (파일이 없거나 깨짐). storeKey 가 '' 이면 "새로 지을 차례"
export async function readAppKey(root) {
  const j = root ? await readJson(path.join(root, APP_KEY_FILE)) : null;
  if (!j || typeof j !== 'object') return null;
  return { storeKey: clean(j.storeKey), pinnedAt: String(j.pinnedAt || ''), fresh: Boolean(j.fresh) };
}

// 만든 앱에 넣을 이름표 ('' = 넣지 않음 → 런타임이 제목을 씀)
export async function appStoreKey(root) {
  return (await readAppKey(root))?.storeKey || '';
}

const unescapeHtml = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// 이 업데이트 전에 이미 나눠 준 앱의 제목 (그때는 이름표가 없었다): 올린 기록(share.json 의 appName)이나
// 프로젝트 폴더에 남은 내보낸 파일(dist/*.html 중 가장 새것)의 <title>. 없으면 ''
export async function handedOutTitle(root) {
  const share = await readJson(path.join(root, 'share.json'));
  if (share?.url && clean(share.appName)) return clean(share.appName);
  const dist = path.join(root, 'dist');
  let newest = null;
  for (const name of await fs.readdir(dist).catch(() => [])) {
    if (!/\.html?$/i.test(name)) continue;
    const st = await fs.stat(path.join(dist, name)).catch(() => null);
    if (st?.isFile() && (!newest || st.mtimeMs > newest.mtimeMs)) newest = { name, mtimeMs: st.mtimeMs };
  }
  if (!newest) return '';
  try {
    // 제목은 파일 맨 앞에 있다 (웹 버전의 파일 흉내에는 "앞부분만 읽기"가 없어 통째로 읽고 앞만 본다)
    const m = (await fs.readFile(path.join(dist, newest.name), 'utf8')).slice(0, 8192).match(/<title>([^<]*)<\/title>/i);
    return m ? clean(unescapeHtml(m[1])) : '';
  } catch { return ''; }
}

// 나눠 주기 직전에 부른다: 이름표가 있으면 그대로, 없으면 지금(또는 이미 나눠 준 때의) 제목으로 붙박는다.
// 돌려주는 값 = 이름표 ('' = 제목이 비어 붙박지 않음)
export async function pinAppKey(root, title) {
  const cur = await readAppKey(root);
  if (cur?.storeKey) return cur.storeKey;
  // fresh = 초기화·주제 바꾸기 뒤: 예전에 나눠 준 흔적은 다른 앱의 것이므로 보지 않는다
  const storeKey = named(cur?.fresh ? '' : await handedOutTitle(root)) || named(clean(title));
  if (!storeKey) return '';
  await fs.writeFile(path.join(root, APP_KEY_FILE), JSON.stringify({ storeKey, pinnedAt: new Date().toISOString() }, null, 2), 'utf8');
  return storeKey;
}

// 같은 앱이 아니게 됐을 때 (초기화·주제를 통째로 바꾸기): 다음에 나눠 줄 때의 제목으로 새로 짓게 한다.
// 나눠 준 적이 없는 앱(이름표도 흔적도 없음)은 건드리지 않는다
export async function resetAppKey(root) {
  const cur = await readAppKey(root);
  if (!cur?.storeKey && !(await handedOutTitle(root))) return false;
  await fs.writeFile(path.join(root, APP_KEY_FILE), JSON.stringify({ storeKey: '', fresh: true, resetAt: new Date().toISOString() }, null, 2), 'utf8');
  return true;
}

// 만든 앱 <head> 에 넣는 줄 (제목 바로 뒤 — 오류 수집기·런타임보다 먼저 읽혀야 한다)
export function appKeyTag(storeKey) {
  const k = clean(storeKey);
  return k ? `<script>window.__ideAppKey=${JSON.stringify(k).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')};</script>\n` : '';
}
