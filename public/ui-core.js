// 편집기 공용 UI 도구: 서버 호출, 알림(toast), 대화상자, 로그 전송.
// editor.js 와 분리된 패널 모듈(history-panels.js, skills-panel.js 등)이 함께 쓴다.

import { movableDialogs } from './float-win.js';

export const $ = (sel) => document.querySelector(sel);

// 🪟 모든 확인·설정 창(<dialog>)은 화면 가운데 뜨고, 제목 줄을 끌어 옮길 수 있음 (주인 말 2026-12-16)
if (typeof document !== 'undefined') movableDialogs(document);

// ───────────── 서버 통신 ─────────────
export function friendlyError(msg) {
  const s = String(msg || '');
  if (/429|rate limit|quota|한도/i.test(s)) return 'AI 요청 한도에 잠시 도달했습니다. 몇 초 후 다시 시도하거나 ⚙️ 설정에서 다른 AI로 전환해 보세요.';
  if (/503|overloaded|high demand|혼잡/i.test(s)) return 'AI 서버가 일시적으로 혼잡합니다. 잠시 후 다시 시도해 주세요.';
  if (/Failed to fetch|NetworkError/i.test(s)) return '로컬 서버와 연결이 끊어졌습니다. 웹앱제작기를 다시 실행해 주세요.';
  return s;
}

export async function api(method, url, body, signal) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = await res.json().catch(() => ({}));
  // 🧑‍🏫 선생님 화면이 있는 앱을 내보내거나 나눠 줄 때: 잠금 숫자를 먼저 정하게 하고 같은 요청을 한 번 더 보낸다
  if (!res.ok && data.code === 'need-teacher-pin' && url !== '/api/teacher-lock') {
    const pin = await askTeacherPin();
    if (pin === null) throw new Error('선생님 화면 잠금 숫자를 정하지 않아 멈췄어요');
    await api('POST', '/api/teacher-lock', { pin });
    return api(method, url, body, signal);
  }
  // code(예: 'timeout')를 함께 넘겨 화면이 "↻ 다시 하기" 같은 길을 붙일 수 있게 한다
  if (!res.ok) throw Object.assign(new Error(friendlyError(data.error || res.statusText)), data.code ? { code: data.code } : {});
  return data;
}

// 숫자 4개를 받는다 (취소하면 null). 이미 다른 창(내보내기 창 등)이 열려 있을 수 있어 따로 작은 창을 띄운다
export function askTeacherPin({ change = false } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'tch-pin';
    d.innerHTML = `<form method="dialog">
      <h3>🧑‍🏫 선생님 화면 잠금 숫자 ${change ? '바꾸기' : '정하기'}</h3>
      <p>이 앱에는 학생에게 숨기는 <b>선생님 화면</b>이 있어요. 선생님만 아는 <b>숫자 4개</b>를 정해 주세요. 만든 앱에서 🧑‍🏫 를 누르고 이 숫자를 넣어야 선생님 화면이 열립니다. 학생은 이 숫자를 바꿀 수 없어요.</p>
      <input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="숫자 4개" required>
      <p class="tch-pin-note">학생이 실수로 열지 않게 하는 잠금이에요. 성적처럼 꼭 지켜야 하는 자료를 이 잠금에만 맡기지는 마세요.</p>
      <menu><button value="cancel" formnovalidate>취소</button><button value="ok" class="primary">정하기</button></menu></form>`;
    document.body.appendChild(d);
    const input = d.querySelector('input');
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 4); });
    d.addEventListener('close', () => { const v = d.returnValue === 'ok' && /^\d{4}$/.test(input.value) ? input.value : null; d.remove(); resolve(v); });
    d.showModal();
    input.focus();
  });
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// toast 오류를 로그에 남길 때 함께 적을 편집기 상태 (editor.js 가 setToastContext 로 연결)
let toastContext = () => ({});
export function setToastContext(fn) {
  toastContext = fn;
}

export function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show${isErr ? ' err' : ''}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.className = 'toast'), 2600);
  if (isErr) clientLog('ui-error', { message: msg, ...toastContext() });
}

// 브라우저 쪽에서 난 일을 서버 로그(logs/<날짜>/events.jsonl)에 남긴다. 같은 내용은 10초에 한 번만
const recentLogs = new Map();
export function clientLog(kind, data = {}) {
  const key = kind + JSON.stringify(data);
  if (Date.now() - (recentLogs.get(key) || 0) < 10000) return;
  recentLogs.set(key, Date.now());
  fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, ...data }) }).catch(() => {});
}
window.addEventListener('error', (e) => clientLog('editor-error', { message: e.message, at: `${e.filename?.split('/').pop()}:${e.lineno}` }));
window.addEventListener('unhandledrejection', (e) => clientLog('editor-error', { message: String(e.reason?.message || e.reason) }));

// 대화상자 공용 (이전 모달의 close 이벤트가 새 모달을 즉시 닫지 않도록 AbortController 로 리스너 정리)
export function dialog(title, html, okLabel = '저장') {
  const dlg = $('#dlg');
  dlg._abort?.abort();
  if (dlg.open) dlg.close();
  const ac = new AbortController();
  dlg._abort = ac;
  $('#dlgTitle').textContent = title;
  $('#dlgContent').innerHTML = html;
  $('#dlgOk').textContent = okLabel;
  // 단추가 [닫기] 하나뿐인 창에는 [취소]를 두지 않는다 (둘 다 닫기만 해서, [취소]를 누르면 켠 것이 되돌아가는 줄 알았다)
  dlg.classList.toggle('only-close', okLabel === '닫기');
  dlg.showModal();
  dlg.returnValue = '';
  // 버튼 제출(submit)로 바로 알고, 그 밖의 닫힘(Esc 등)은 close 이벤트로 안다.
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      ac.abort();
      resolve(value === 'ok' ? dlg : null);
    };
    dlg.querySelector('form').addEventListener('submit', (ev) => finish(ev.submitter?.value), { once: true, signal: ac.signal });
    // 앞 대화상자를 닫은 'close' 이벤트가 늦게 와서 새 대화상자를 바로 취소하지 않게: 아직 열려 있으면 무시
    const onClose = () => { if (dlg.open) return; dlg.removeEventListener('close', onClose); finish(dlg.returnValue); };
    dlg.addEventListener('close', onClose, { signal: ac.signal });
  });
}

// 이미 다른 창(#dlg — 이 앱 관리·모든 앱 보기 등)이 열려 있을 때의 작은 확인·입력 창.
// 그 창을 바꿔 끼우지 않고 위에 하나 더 띄웁니다 → [취소]를 누르면 아래 창이 그대로 남습니다.
// (예전에는 창 하나(#dlg)를 돌려 써서, 안쪽 창을 취소하면 바깥 창까지 사라졌습니다)
function subDialog(title, html, okLabel) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dlg-sub';
    d.innerHTML = `<form method="dialog" class="dlg-body">
      <h3></h3>
      <div class="dlg-sub-content">${html}</div>
      <div class="dlg-actions">
        <button value="cancel" class="btn ghost" formnovalidate>취소</button>
        <button value="ok" class="btn primary"></button>
      </div>
    </form>`;
    d.querySelector('h3').textContent = title;
    d.querySelector('button[value="ok"]').textContent = okLabel;
    document.body.appendChild(d);
    d.addEventListener('close', () => { const ok = d.returnValue === 'ok'; d.remove(); resolve(ok ? d : null); }, { once: true });
    d.showModal();
  });
}
const parentOpen = () => Boolean($('#dlg')?.open);

// 브라우저 기본 confirm()/prompt() 는 일부 환경(앱 내장 브라우저 등)에서 뜨지 않고 바로 취소되므로 페이지 안 대화상자를 쓴다
export async function confirmBox(message, okLabel = '확인') {
  const html = `<p class="confirm-msg">${esc(message).replaceAll('\n', '<br>')}</p>`;
  return Boolean(await (parentOpen() ? subDialog('확인', html, okLabel) : dialog('확인', html, okLabel)));
}

export async function promptBox(title, value = '') {
  const html = `<input type="text" id="promptBoxInput" value="${esc(value)}" style="width:100%" autocomplete="off">`;
  const sub = parentOpen();
  const pending = sub ? subDialog(title, html, '확인') : dialog(title, html, '확인');
  // 아래 창(#dlg)에 예전 입력칸이 남아 있을 수 있어, 방금 띄운 창 안에서 찾는다
  const host = sub ? [...document.querySelectorAll('dialog.dlg-sub')].pop() : $('#dlg');
  const input = host.querySelector('#promptBoxInput');
  input.focus();
  input.select();
  // 폼 안에서 Enter 를 누르면 첫 버튼(취소)이 눌리므로 직접 확인으로 닫는다
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      host.querySelector('form').requestSubmit(host.querySelector('button[value="ok"]'));
    }
  });
  return (await pending) ? input.value : null;
}
