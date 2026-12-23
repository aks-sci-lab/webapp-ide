// 📦 앱을 파일 하나로 저장(백업)·파일에서 불러오기 — 🗂 앱 목록과 "이 앱 관리" 창에 붙는 단추들 (서버 쪽: lib/backup.js)
// 설치판·웹판이 같은 주소를 씁니다. 웹판은 앱이 이 브라우저에만 있으니 앱 목록에서 가끔 파일로 남기라고 알려 줍니다.
import { api, toast, esc } from './ui-core.js';
import { driveAvailable } from './drive-backup.js';
import { openDriveSheet } from './drive-backup-ui.js';

function fileNameOf(res, fallback) {
  const cd = res.headers.get('content-disposition') || '';
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(cd);
  if (star) { try { return decodeURIComponent(star[1].trim()); } catch {} }
  return fallback;
}

// 서버(웹판은 엔진)가 만든 백업 파일을 받아 내려받기로 저장
async function saveFrom(url, fallbackName) {
  const res = await fetch(url);
  if (!res.ok) {
    let msg = `저장하지 못했어요 (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = fileNameOf(res, fallbackName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
  // apps: "모두 저장"에 실제로 든 앱 수 (빈 앱은 빼고 센다 — 서버가 알려 줌)
  return { file: a.download, apps: Number(res.headers.get('x-ide-backup-apps')) || 0 };
}

export async function saveAppBackup(name, title = name) {
  try {
    const { file } = await saveFrom(`/api/projects/${encodeURIComponent(name)}/backup`, `${title}-백업.json`);
    rememberBackup();
    toast(`📦 "${title}" 앱을 파일로 저장했어요 (${file})`);
  } catch (e) { toast(e.message, true); }
}
export async function saveAllBackup() {
  try {
    const { file, apps } = await saveFrom('/api/backup', '웹앱제작기-백업.json');
    rememberBackup();
    toast(`💾 ${apps ? `만든 앱 ${apps}개를` : '모든 앱을'} 파일 하나로 저장했어요 (${file})`);
  } catch (e) { toast(e.message, true); }
}

// 고른 백업 파일 → 새 앱으로 (있는 앱은 덮어쓰지 않고 이름 뒤에 숫자를 붙임). 불러온 앱 목록을 돌려줌
export function pickAndRestore() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return resolve(null);
      try {
        let data;
        try { data = JSON.parse(await f.text()); } catch { throw new Error('웹앱제작기 백업 파일이 아니에요 (글자를 읽지 못했어요)'); }
        const r = await api('POST', '/api/projects/restore', { backup: data });
        // skippedEmpty: 파일에 섞여 있던 빈 앱(아무것도 만들지 않은 앱)은 건너뛴 수
        resolve(Object.assign(r.restored || [], { skippedEmpty: r.skippedEmpty || 0 }));
      } catch (e) {
        toast(e.message, true);
        resolve(null);
      }
    }, { once: true });
    input.click();
  });
}

// 웹판: 마지막으로 파일로 남긴 때 (이 브라우저에만 기억) — 💾 파일로 저장·☁️ 드라이브에 저장 둘 다
const LAST_KEY = 'webapp-ide-last-backup';
// 저장하자마자 목록 위 안내 글도 고친다 (저장한 직후에도 "아직 파일로 남긴 적이 없어요"가 그대로 보였다)
function rememberBackup() {
  try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch {}
  const el = document.querySelector('.backup-note [data-last-backup]');
  if (el) el.textContent = lastBackupText();
}
function lastBackupText() {
  let t = 0;
  try { t = Number(localStorage.getItem(LAST_KEY)) || 0; } catch {}
  if (!t) return '아직 파일로 남긴 적이 없어요.';
  const days = Math.floor((Date.now() - t) / 86400000);
  return days < 1 ? '오늘 파일로 남겼어요.' : `마지막으로 파일로 남긴 지 ${days}일 됐어요.`;
}

// 🗂 앱 목록 맨 위에 붙는 줄
export function backupBarHtml() {
  const web = Boolean(window.__WEB_STANDALONE__);
  return `<div class="backup-bar">
    ${web ? `<p class="backup-note">🌐 웹 버전은 만든 앱을 <b>이 브라우저에만</b> 저장해요. 브라우저 기록을 지우거나 다른 기기에서 열면 보이지 않아요. <span data-last-backup>${esc(lastBackupText())}</span></p>` : ''}
    <div class="actions">
      <button type="button" class="btn small" id="hubBackupAll">💾 모두 파일로 저장</button>
      <button type="button" class="btn small" id="hubRestore">📂 파일에서 불러오기</button>
      ${driveAvailable() ? '<button type="button" class="btn small" id="hubDrive">☁️ 구글 드라이브</button>' : ''}
    </div>
  </div>`;
}

// 앱 목록 안 단추를 눌렀을 때: 처리했으면 true. after(restored) 는 불러온 뒤 목록을 다시 그리게
export async function handleHubBackupClick(b, { after } = {}) {
  if (b.id === 'hubBackupAll') { await saveAllBackup(); return true; }
  // ☁️ 구글 드라이브: 가운데 뜨는 창 하나에서 저장·목록·불러오기 (public/drive-backup-ui.js)
  if (b.id === 'hubDrive') { openDriveSheet({ after, onSaved: rememberBackup }); return true; }
  if (b.dataset.hubBackup) { await saveAppBackup(b.dataset.hubBackup, b.dataset.hubTitle || b.dataset.hubBackup); return true; }
  if (b.id === 'hubRestore') {
    const restored = await pickAndRestore();
    if (restored?.length) {
      toast(`📂 앱 ${restored.length}개를 불러왔어요: ${restored.map((x) => x.title || x.name).join(', ')}${restored.skippedEmpty ? ` (빈 앱 ${restored.skippedEmpty}개는 건너뛰었어요)` : ''} · 목록에 🆕 로 표시했어요`);
      await after?.(restored);
    }
    return true;
  }
  return false;
}
