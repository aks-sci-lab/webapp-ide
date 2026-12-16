// ☁️ 구글 드라이브 백업 창 — 🗂 프로젝트 맨 위 [☁️ 구글 드라이브]를 누르면 아래에서 올라오는 창 (휴대폰) / 가운데 카드 (컴퓨터)
// 한 창 안에서 끝냅니다: 구글 계정 연결 → [☁️ 지금 드라이브에 저장] → 드라이브에 있는 백업 목록 → [불러오기] (그 자리에서 한 번 더 확인)
// 드라이브와 말하는 것은 public/drive-backup.js, 백업 글은 설치판·웹판 같은 주소(/api/backup·/api/projects/restore)
import { api, toast, esc } from './ui-core.js';
import { loadGis, hasToken, connect, disconnect, listBackups, uploadBackup, downloadBackup } from './drive-backup.js';

let sheet = null;
let opts = {}; // { after(restored), onSaved() }
let files = [];
let freshId = '';
let asking = ''; // 불러오기를 한 번 더 묻는 중인 파일 id
let busy = false;
let gisReady = false;

const $s = (sel) => sheet?.querySelector(sel);

function fmtWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtSize(n) {
  const b = Number(n) || 0;
  if (b >= 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(b / 1024))}KB`;
}

function setStatus(text, kind = '') {
  const el = $s('#dsStatus');
  if (!el) return;
  el.className = `ds-status ${kind}`;
  el.textContent = text;
}

function renderList() {
  const box = $s('#dsList');
  if (!box) return;
  if (!hasToken()) {
    box.innerHTML = '<p class="muted ds-empty">구글 계정을 연결하면 드라이브에 있는 백업이 여기에 보여요.</p>';
    return;
  }
  if (!files.length) {
    box.innerHTML = '<p class="muted ds-empty">아직 드라이브에 저장한 백업이 없어요. 위의 [☁️ 지금 드라이브에 저장]을 눌러 보세요.</p>';
    return;
  }
  box.innerHTML = files.map((f) => {
    const apps = Number(f.appProperties?.apps) || 0;
    const confirm = asking === f.id ? `<div class="ds-confirm">
        <p>이 백업의 앱 ${apps || ''}개를 불러올까요? 지금 있는 앱은 그대로 두고, 같은 이름이면 "이름 2"로 들어와요.</p>
        <div class="ds-confirm-actions">
          <button type="button" class="btn ghost" data-ds="no">아니요</button>
          <button type="button" class="btn primary" data-ds="restore-yes" data-id="${esc(f.id)}">📂 불러오기</button>
        </div>
      </div>` : '';
    return `<div class="ds-row${f.id === freshId ? ' fresh' : ''}" data-row="${esc(f.id)}">
      <div class="ds-info">
        <div class="ds-when">${esc(fmtWhen(f.createdTime))}${f.id === freshId ? ' <span class="ds-new">방금 저장</span>' : ''}</div>
        <div class="ds-what">${esc(f.description || f.name)} · ${esc(fmtSize(f.size))}</div>
      </div>
      <button type="button" class="btn" data-ds="restore" data-id="${esc(f.id)}"${busy ? ' disabled' : ''}>불러오기</button>
      ${confirm}
    </div>`;
  }).join('');
}

function render() {
  const connected = hasToken();
  $s('[data-ds="connect"]').hidden = connected;
  $s('[data-ds="disconnect"]').hidden = !connected;
  $s('[data-ds="save"]').disabled = busy || !gisReady;
  $s('[data-ds="connect"]').disabled = busy || !gisReady;
  renderList();
}

async function refresh() {
  if (!hasToken()) { render(); return; }
  setStatus('드라이브에 있는 백업을 찾는 중…');
  try {
    files = await listBackups();
    setStatus('🟢 구글 계정이 연결됐어요. 이 제작기가 만든 파일만 볼 수 있어요.', 'ok');
  } catch (e) {
    files = [];
    setStatus(e.message, 'err');
  }
  render();
}

// 누른 그 순간 구글 창을 엽니다 (팝업 막힘을 피하려고 기다리지 않음)
function withAccount() {
  if (hasToken()) return Promise.resolve();
  setStatus('구글 창에서 계정을 고르고 [허용]을 눌러 주세요…');
  return connect();
}

async function onSave() {
  if (busy) return;
  const account = withAccount();
  busy = true;
  render();
  try {
    await account;
    setStatus('만든 앱을 모아 드라이브에 올리는 중…');
    const res = await fetch('/api/backup');
    if (!res.ok) {
      let msg = `백업을 만들지 못했어요 (${res.status})`;
      try { msg = (await res.json()).error || msg; } catch { /* 글이 아님 */ }
      throw new Error(msg);
    }
    const text = await res.text();
    const data = JSON.parse(text);
    const made = await uploadBackup(text, { data });
    freshId = made.id || '';
    opts.onSaved?.();
    toast(`☁️ 만든 앱 ${data.apps?.length || 0}개를 구글 드라이브에 저장했어요`);
    busy = false;
    await refresh();
    setStatus(`☁️ 드라이브의 "웹앱제작기 백업" 폴더에 저장했어요 (앱 ${data.apps?.length || 0}개).`, 'ok');
  } catch (e) {
    busy = false;
    setStatus(e.message, 'err');
    render();
  }
}

async function onConnect() {
  if (busy) return;
  const account = withAccount();
  busy = true;
  render();
  try {
    await account;
    busy = false;
    await refresh();
  } catch (e) {
    busy = false;
    setStatus(e.message, 'err');
    render();
  }
}

async function onRestore(id) {
  if (busy) return;
  busy = true;
  asking = '';
  render();
  setStatus('드라이브에서 백업을 받아 오는 중…');
  try {
    const data = await downloadBackup(id);
    const r = await api('POST', '/api/projects/restore', { backup: data });
    const restored = r.restored || [];
    toast(`📂 앱 ${restored.length}개를 불러왔어요: ${restored.map((x) => x.title || x.name).join(', ')}`);
    setStatus(`📂 앱 ${restored.length}개를 불러왔어요. 🗂 프로젝트 목록에서 열 수 있어요.`, 'ok');
    busy = false;
    render();
    await opts.after?.(restored);
  } catch (e) {
    busy = false;
    setStatus(e.message, 'err');
    render();
  }
}

function build() {
  sheet = document.createElement('dialog');
  sheet.className = 'drive-sheet';
  sheet.id = 'driveSheet';
  sheet.innerHTML = `<div class="ds-body">
    <div class="ds-grab" aria-hidden="true"></div>
    <h3>☁️ 구글 드라이브에 백업</h3>
    <p class="ds-lead">만든 앱을 모두 <b>내 구글 드라이브</b>의 "웹앱제작기 백업" 폴더에 파일로 남겨요. 다른 컴퓨터나 다른 브라우저에서도 여기서 불러올 수 있어요.</p>
    <p class="ds-status" id="dsStatus"></p>
    <div class="ds-actions">
      <button type="button" class="btn primary" data-ds="save">☁️ 지금 드라이브에 저장</button>
      <button type="button" class="btn" data-ds="connect">구글 계정 연결</button>
    </div>
    <h4>드라이브에 있는 백업</h4>
    <div class="ds-list" id="dsList"></div>
    <p class="muted small-note">앱에 넣어 둔 명단 같은 자료도 함께 저장돼요. 이 제작기는 자기가 만든 파일만 볼 수 있어요. 오래된 백업은 구글 드라이브에서 지우면 돼요.</p>
    <div class="ds-bottom">
      <button type="button" class="btn ghost small" data-ds="disconnect" hidden>구글 계정 연결 끊기</button>
      <button type="button" class="btn" data-ds="close">닫기</button>
    </div>
  </div>`;
  document.body.appendChild(sheet);
  // 바깥(어두운 곳)을 누르면 닫기 — 휴대폰 시트처럼
  sheet.addEventListener('click', (ev) => {
    if (ev.target === sheet) { sheet.close(); return; }
    const b = ev.target.closest('button[data-ds]');
    if (!b) return;
    const what = b.dataset.ds;
    if (what === 'close') sheet.close();
    else if (what === 'save') onSave();
    else if (what === 'connect') onConnect();
    else if (what === 'disconnect') {
      disconnect();
      files = [];
      freshId = '';
      setStatus('구글 계정 연결을 끊었어요. 드라이브의 백업은 그대로 있어요.');
      render();
    } else if (what === 'restore') { asking = b.dataset.id; renderList(); }
    else if (what === 'no') { asking = ''; renderList(); }
    else if (what === 'restore-yes') onRestore(b.dataset.id);
  });
}

// after(restored): 불러온 뒤 🗂 목록을 다시 그리게, onSaved(): 드라이브에 저장했을 때 (마지막 백업 날짜 기억)
export function openDriveSheet(o = {}) {
  opts = o;
  if (!sheet) build();
  asking = '';
  if (!sheet.open) sheet.showModal();
  render();
  if (gisReady) { refresh(); return; }
  setStatus('구글 연결을 준비하는 중…');
  loadGis().then(() => {
    gisReady = true;
    if (hasToken()) refresh();
    else { setStatus('구글 계정이 아직 연결되지 않았어요. [☁️ 지금 드라이브에 저장]을 누르면 먼저 계정을 물어요.'); render(); }
  }).catch((e) => { setStatus(e.message, 'err'); render(); });
}
