// 🧑‍🏫 교실 모드 (🧩 스킬 → 💬 AI 채팅 카드 안): 학생 기기의 AI 질문을 이 컴퓨터가 대신 AI 에게 물어 답을 돌려준다.
// 학생 기기에는 AI 키가 가지 않는다. 학생은 여기 보이는 수업 코드만 넣는다. 서버 쪽은 lib/class-relay.js
import { $, api, esc, toast } from './ui-core.js';

let open = false;
let st = null;
let busy = false;
let poll = null;

const hhmm = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

function draw() {
  const box = $('#classPanel');
  if (!box) return;
  if (!st) { box.innerHTML = '<div class="bridge-panel"><p class="muted">교실 모드 상태를 읽는 중…</p></div>'; return; }
  if (st.unavailable) { box.innerHTML = '<div class="bridge-panel"><b>🧑‍🏫 교실 모드</b><p class="muted">이 웹 버전 제작기에서는 켤 수 없습니다. 컴퓨터에 설치한 제작기에서 켜 주세요.</p></div>'; return; }
  const many = st.addresses.length > 1;
  const none = !st.addresses.length;
  box.innerHTML = `<div class="bridge-panel class-panel">
    <div class="bridge-head"><b>🧑‍🏫 교실 모드 — 학생 AI 질문과 칠판에 낸 결과를 이 컴퓨터가 받아요</b>
      <span class="bridge-state ${st.running ? 'on' : ''}">${st.running ? '● 켜짐' : '○ 꺼짐'}</span>
      <button type="button" class="btn small ${st.running ? '' : 'primary'}" data-class="${st.running ? 'stop' : 'start'}" ${busy || (!st.running && none) ? 'disabled' : ''}>${st.running ? '끄기' : '켜기'}</button></div>
    <p class="muted small-note">학생 기기의 앱은 AI 를 직접 부르지 않고 <b>질문 글만</b> 이 컴퓨터로 보냅니다. 이 컴퓨터가 ⚙ AI 연결에 넣어 둔 AI 로 물어보고 답만 돌려줍니다. AI 키·로그인은 이 컴퓨터 밖으로 나가지 않습니다.</p>
    ${!st.aiReady ? '<p class="bridge-test no">먼저 제작기의 ⚙ 설정에서 AI 를 연결해 주세요. 연결이 없으면 학생 질문에 답하지 못합니다.</p>' : ''}
    ${none ? '<p class="bridge-test no">이 컴퓨터가 교실 Wi-Fi(또는 랜)에 연결되어 있지 않습니다. 연결한 뒤 이 창을 다시 열어 주세요.</p>' : ''}
    ${st.running ? `
      <div class="bridge-code class-code"><code>${esc(st.code)}</code>
        <button type="button" class="btn small" data-class-big>📺 크게 보기</button></div>
      <p class="muted small-note">학생은 앱의 <b>⚙ AI 연결 → 🧑‍🏫 선생님 컴퓨터</b> 에 이 <b>수업 코드</b>만 넣습니다. 학생 기기와 이 컴퓨터가 같은 교실 Wi-Fi 에 있어야 하고, 앱은 파일로 받아서 열어야 합니다. ${hhmm(st.until)} 에 저절로 꺼지고, 다시 켜면 코드가 바뀝니다.</p>
      <p class="muted small-note">지금까지 기기 ${st.stats.devices}대 · 질문 ${st.stats.asked}번${st.stats.results ? ` · 칠판에 낸 결과 ${st.stats.results}개` : ''}${st.stats.failed ? ` · 답 못 함 ${st.stats.failed}번` : ''}${st.stats.waiting ? ` · 기다리는 질문 ${st.stats.waiting}개` : ''}</p>
      ${st.log.length ? `<details class="bridge-more"><summary>학생이 물어본 것 보기 (최근 ${st.log.length}개, 끄면 지워져요)</summary>
        <ul class="class-log">${st.log.map((l) => `<li class="${l.ok === false ? 'no' : ''}"><span class="muted">${hhmm(l.at)} · ${esc(l.who || '기기 ' + l.device)}</span> ${esc(l.ask)}${l.ok === false ? ` <b>→ 답 못 함${l.error ? ': ' + esc(l.error) : ''}</b>` : l.ok === null ? ' <i>(답하는 중…)</i>' : ''}</li>`).join('')}</ul></details>` : ''}`
    : `${many ? `<label class="skill-opt">교실 Wi-Fi 주소 고르기 <select data-class-address>${st.addresses.map((a) => `<option value="${esc(a.address)}">${esc(a.address)} (${esc(a.name)})</option>`).join('')}</select></label>` : ''}
      <p class="muted small-note">켜면 화면에 <b>수업 코드</b>가 나옵니다. 3시간 뒤 저절로 꺼집니다. 처음 켤 때 컴퓨터가 "네트워크 접근을 허용할까요?" 하고 물으면 <b>허용</b>을 눌러 주세요.</p>`}
  </div>`;
}

const tick = () => {
  clearTimeout(poll);
  if (!open || !st || !st.running || !$('#classPanel')) return;
  poll = setTimeout(async () => { try { st = await api('GET', '/api/class-relay'); draw(); } catch {} tick(); }, 5000);
};

async function call(body) {
  busy = true; draw();
  try { st = await api('POST', '/api/class-relay', body); }
  catch (e) { toast(e.message, true); }
  finally { busy = false; draw(); tick(); }
}

// 전자칠판에 띄워 학생이 따라 적게: 코드만 아주 크게
function showBig() {
  const d = document.createElement('dialog');
  d.className = 'class-big';
  d.innerHTML = `<p>⚙ AI 연결 → 🧑‍🏫 선생님 컴퓨터 에 넣을 <b>수업 코드</b></p><div class="class-big-code">${esc(st.code)}</div><form method="dialog"><button class="btn primary">닫기</button></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

export async function toggleClassPanel() {
  open = !open;
  const box = $('#classPanel');
  if (!open) { if (box) box.innerHTML = ''; clearTimeout(poll); return; }
  draw();
  try { st = await api('GET', '/api/class-relay'); } catch { st = { unavailable: true }; }
  draw(); tick();
  box?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
export const redrawClassPanel = () => { if (open) draw(); };

// 🧩 스킬 창 본문의 누르기를 받아 처리. 처리했으면 true
export function handleClassClick(ev) {
  const t = ev.target;
  if (t.closest('[data-class-open]')) { ev.preventDefault(); toggleClassPanel(); return true; }
  const b = t.closest('[data-class]');
  if (b) {
    ev.preventDefault();
    call({ action: b.dataset.class, address: $('#classPanel [data-class-address]')?.value || '' });
    return true;
  }
  if (t.closest('[data-class-big]')) { ev.preventDefault(); showBig(); return true; }
  return false;
}
