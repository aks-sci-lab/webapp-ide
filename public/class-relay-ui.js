// 🧑‍🏫 교실 모드: 학생 기기의 💬 AI 질문을 이 컴퓨터가 대신 AI 에게 물어 답을 돌려주고, 모둠이 📋 칠판에 낸 결과를 받아 전자칠판 화면에 돌려준다.
// 학생 기기에는 AI 키가 가지 않는다. 학생은 여기 보이는 수업 코드만 넣는다. 서버 쪽은 lib/class-relay.js
//
// 입구는 하나의 창(가운데 뜨고 제목 줄을 끌어 옮김)으로 모은다 (센서 실험 수업 시뮬레이션 2026-12-15: ⋯ → 기능 넣고 빼기 → 카드 안 단추 → [켜기] 까지 4~5번,
// 켠 뒤에는 제작기 어디에도 켜짐이 안 보임, 질문 목록이 몇 초마다 접힘·잘림, 끄면 기록이 확인 없이 사라짐, 선생님이 낸 보고서를 볼 길 없음):
//  - 위쪽 막대 [🧑‍🏫 교실 모드] : 앱이 💬 AI 채팅이나 📋 칠판에 모으기를 쓰거나, 켜져 있을 때 보인다. 켜지면 초록 표시와 끌 시각.
//  - ⋯ 더 보기의 카드, 🧩 기능 넣고 빼기의 카드 단추도 같은 시트를 연다 (카드 단추는 바로 켠다).
import { $, api, esc, toast } from './ui-core.js';
import { movable, recenter } from './float-win.js';
import { dataLines, classRecordText, boardLabel } from './class-record.js';

let st = null; // 마지막으로 읽은 상태
let busy = false;
let poll = 0;
let root = null; // 시트
let uses = false; // 이 앱이 교실 기능을 쓰는가 (💬 AI 채팅 · 📋 칠판에 모으기)
let usesAi = false; // 💬 AI 채팅을 쓰는가 (학생 앱의 ⚙ AI 연결 · 💻 연결 다리 안내)
let usesBoard = false; // 📋 칠판에 모으기를 쓰는가 (🔗 수업 코드 넣기)
let lastKey = '';
// 다시 그려도 사람이 펼친 곳·보던 칠판은 그대로 (5초마다 다시 그리면서 접히던 문제)
// board = 보고 있는 칠판 이름, boardApp = 그 결과를 낸 앱 이름('' 는 예전에 내보낸 앱)
const view = { chat: true, app: false, board: '', boardApp: '', items: null, itemsKey: '', confirmOff: false, answers: new Set() };

const hhmm = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const isOpen = () => Boolean(root?.classList.contains('on'));
const CLASS_SKILLS = ['aiChat', 'classBoard'];

function download(text) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name = `교실모드_기록_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return name;
}

async function saveRecord() {
  const full = await api('GET', '/api/class-relay?all=1');
  const name = download(classRecordText(full));
  toast(`기록을 내려받았어요: ${name}`);
  return true;
}

// ── 위쪽 막대 단추 ──
function paintChip() {
  const b = $('#btnClassMode');
  if (!b) return;
  const on = Boolean(st?.running);
  const cut = !on && Boolean(st?.interrupted); // 켜 둔 채로 제작기가 꺼졌다 켜짐
  b.hidden = !(on || uses || cut);
  b.classList.toggle('on', on);
  b.classList.toggle('warn', cut);
  // 위쪽 막대가 두 줄로 밀리지 않게 짧게 (끌 시각·코드·기기 수는 단추 설명과 시트에)
  b.textContent = on ? '🟢 교실 모드' : cut ? '⚠ 교실 모드 꺼짐' : '🧑‍🏫 교실 모드';
  b.title = on ? `켜짐 · ${hhmm(st.until)}에 저절로 꺼짐 · 수업 코드 ${st.code} · 연결된 기기 ${st.stats?.devices || 0}대 — 눌러서 학생 질문·낸 결과 보기, 끄기`
    : cut ? '제작기를 다시 켜면서 교실 모드가 꺼졌어요. 다시 켜면 수업 코드가 바뀌어요'
    : '수업 중 학생 기기의 AI 질문을 이 컴퓨터가 대신 묻고, 모둠 결과를 칠판에 모아요';
}

// 수업 중에 제작기(또는 컴퓨터)를 껐다 켜면 교실 모드도 꺼지고, 다시 켜면 코드가 바뀐다 — 처음 한 번 알려 준다
// (코딩에 익숙한 교사 시뮬레이션 2026-12-14: 다시 켠 뒤 아무 표시가 없어 한참 뒤에야 "○ 꺼짐"을 보고, 켜니 코드가 바뀜)
let toldCut = false;
function tellInterrupted() {
  if (toldCut || !st?.interrupted || st.running || document.querySelector('dialog[open]')) return;
  toldCut = true;
  const it = st.interrupted;
  const d = document.createElement('dialog');
  d.className = 'class-cut';
  d.innerHTML = `<h3>⚠ 교실 모드가 꺼졌어요</h3>
    <p>제작기를 다시 켜면서 교실 모드도 꺼졌어요${it.startedAt ? ` (${hhmm(it.startedAt)}에 켰고, ${hhmm(it.until)}까지 켜 둘 예정이었어요)` : ''}. 지금은 학생 기기의 AI 질문·칠판 내기가 이 컴퓨터에 닿지 않아요.</p>
    <p><b>다시 켜면 수업 코드가 바뀌어요.</b> 학생·칠판 기기에서 새 코드를 다시 넣어야 해요 (📺 크게 보기로 칠판에 띄우면 편해요).</p>
    <p class="muted small-note">꺼지기 전에 칠판에 모였던 결과는 이 컴퓨터에 남아 있지 않아요. 학생 기기에 적은 것은 그대로 있으니, 새 코드를 넣은 뒤 <b>한 번 더 내면</b> 다시 모여요.</p>
    <form method="dialog" class="class-actions"><button value="later" class="btn">그대로 두기</button><span class="spacer"></span><button value="start" class="btn primary">🧑‍🏫 다시 켜기</button></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', async () => {
    const v = d.returnValue;
    d.remove();
    if (v === 'start') { openClassMode({ start: true }); return; }
    try { st = await api('POST', '/api/class-relay', { action: 'dismiss' }); } catch { /* 다음에 다시 */ }
    paintChip();
  });
  d.showModal();
}

// 이 앱이 교실 기능을 쓰는지·켜져 있는지 다시 읽기 (처음, 🧩 기능 창을 닫은 뒤, 창으로 돌아왔을 때)
export async function refreshClassChip() {
  try {
    const sk = await api('GET', '/api/skills');
    uses = CLASS_SKILLS.some((id) => sk.enabled?.includes(id));
    usesAi = Boolean(sk.enabled?.includes('aiChat'));
    usesBoard = Boolean(sk.enabled?.includes('classBoard'));
  } catch { /* 웹 판 등 */ }
  try { st = await api('GET', '/api/class-relay'); } catch { st = st?.running ? st : null; }
  paintChip();
  if (isOpen()) draw();
  else tellInterrupted();
  tick();
}

// ── 시트 ──
function ensureSheet() {
  if (root) return root;
  root = document.createElement('div');
  root.id = 'classSheet';
  root.className = 'class-root';
  root.innerHTML = `<div class="class-scrim"></div><div class="class-sheet" role="dialog" aria-label="교실 모드">
    <div class="class-grab" title="끌어서 옮기기 · 두 번 누르면 가운데로"></div>
    <div class="class-head"><b>🧑‍🏫 교실 모드</b><span class="class-pill"></span><button type="button" class="btn tiny ghost" data-class-close>닫기</button></div>
    <div class="class-body" id="classPanel"></div></div>`;
  document.body.append(root);
  movable(root.querySelector('.class-sheet'), '.class-grab, .class-head'); // 제목 줄을 끌어 옮기기
  root.addEventListener('click', onClick);
  root.addEventListener('toggle', (ev) => {
    const d = ev.target;
    if (d.dataset?.sec === 'chat') view.chat = d.open;
    else if (d.dataset?.sec === 'app') view.app = d.open;
    else if (d.dataset?.ans) { if (d.open) view.answers.add(d.dataset.ans); else view.answers.delete(d.dataset.ans); }
  }, true);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && isOpen() && !document.querySelector('dialog[open]')) closeSheet(); });
  return root;
}
function closeSheet() { root?.classList.remove('on'); view.confirmOff = false; tick(); }

// start: true 면 열면서 바로 켠다 (AI 연결·교실 Wi-Fi 가 준비됐을 때)
export async function openClassMode({ start = false } = {}) {
  ensureSheet();
  if (!isOpen()) recenter(root.querySelector('.class-sheet'));
  root.classList.add('on');
  lastKey = '';
  draw();
  try { st = await api('GET', '/api/class-relay'); } catch { st = { unavailable: true }; }
  if (start && st && !st.unavailable && !st.running && st.aiReady && st.addresses?.length === 1) await call({ action: 'start' });
  else { lastKey = ''; draw(); }
  paintChip();
  tick();
}
// 예전 이름 (🧩 기능 창 카드 단추)
export const toggleClassPanel = () => (isOpen() ? closeSheet() : openClassMode());
export const redrawClassPanel = () => { if (isOpen()) draw(); };

// 학생 앱에서 수업 코드를 넣는 곳: 이 앱이 쓰는 기능에 맞춰 (AI 채팅이 없는 앱에 "⚙ AI 연결"을 말하지 않게)
function codePlace() {
  if (usesAi && !usesBoard) return '<b>⚙ AI 연결</b>';
  if (usesBoard && !usesAi) return '<b>🔗 수업 코드 넣기</b>';
  return '<b>⚙ AI 연결</b>이나 <b>🔗 수업 코드 넣기</b>';
}
// 💬 AI 채팅을 쓰는 앱: 이 컴퓨터에서 혼자 여는 앱이면 교실 모드 대신 💻 연결 다리 (예전엔 ⋯ → 🧩 → 카드 → 단추로 4번 들어가야 했음)
const bridgeRow = () => (usesAi ? `<div class="class-bridge-row"><span class="muted small-note">💻 선생님 혼자 <b>이 컴퓨터에서</b> 여는 앱이면 교실 모드 없이 <b>연결 다리</b>로 이 컴퓨터의 구독 AI(Claude Code·Gemini 등)를 쓸 수 있어요.</span><button type="button" class="btn small" data-class-bridge>💻 연결 다리 열기</button></div>` : '');

function statusKey() {
  return JSON.stringify([st, busy, view.confirmOff, view.board, view.boardApp, view.itemsKey]);
}

// 낸 결과 묶음 단추: 앱이 여럿이면(교실 모드를 켠 채 다른 앱으로 수업) 앱 이름마다 한 줄, 칠판 이름은 읽는 말(결과·보고서)로
function boardChips(boards) {
  const apps = [...new Set(boards.map((b) => b.app || ''))];
  const chip = (b) => `<button type="button" class="btn small ${view.board === b.name && view.boardApp === (b.app || '') ? 'primary' : ''}" data-class-board="${esc(b.name)}" data-class-app="${esc(b.app || '')}">${esc(boardLabel(b.name))} · ${b.count}개</button>`;
  if (apps.length <= 1 && !apps[0]) return `<div class="class-board-chips">${boards.map(chip).join('')}</div>`;
  // 보여 주는 이름은 지금 앱 제목(title), 묶는 기준은 제목을 바꿔도 그대로인 저장 이름(app)
  const label = (a) => boards.find((b) => (b.app || '') === a && b.title)?.title || a || '예전에 내보낸 앱';
  return apps.map((a) => `<div class="class-board-chips"><span class="class-board-app">${esc(label(a))}</span>${boards.filter((b) => (b.app || '') === a).map(chip).join('')}</div>`).join('');
}

function logItem(l, i, prefix) {
  const id = `${prefix}${l.at}-${i}`;
  const ans = l.ok === false ? `<b class="class-no">답 못 함${l.error ? ': ' + esc(l.error) : ''}</b>`
    : l.ok === null ? '<i class="muted">답하는 중…</i>'
    : `<details data-ans="${esc(id)}" ${view.answers.has(id) ? 'open' : ''}><summary>AI 답 보기</summary><div class="class-ans">${esc(l.answer || '')}</div></details>`;
  return `<li><div class="class-li-head"><span class="muted">${hhmm(l.at)}</span> <b>${esc(l.who || '기기 ' + l.device)}</b></div><div class="class-ask">${esc(l.ask)}</div>${ans}</li>`;
}

function draw() {
  const box = $('#classPanel');
  if (!box) return;
  const key = statusKey();
  if (key === lastKey) return;
  lastKey = key;
  const pill = root?.querySelector('.class-pill');
  if (pill) { pill.textContent = st?.running ? '● 켜짐' : st && !st.unavailable ? '○ 꺼짐' : ''; pill.classList.toggle('on', Boolean(st?.running)); }
  if (!st) { box.innerHTML = '<p class="muted">교실 모드 상태를 읽는 중…</p>'; return; }
  if (st.unavailable) { box.innerHTML = '<p class="muted">이 웹 버전 제작기에서는 켤 수 없습니다. 컴퓨터에 설치한 제작기에서 켜 주세요.</p>'; return; }
  const scrollEl = root.querySelector('.class-body');
  const keepScroll = scrollEl ? scrollEl.scrollTop : 0;
  const none = !st.addresses.length;
  const many = st.addresses.length > 1;
  if (!st.running) {
    box.innerHTML = `
      ${st.interrupted ? `<p class="class-warn">⚠ 제작기를 다시 켜면서 교실 모드가 꺼졌어요. 다시 켜면 <b>새 수업 코드</b>가 나와요 — 학생·칠판 기기에서 새 코드를 다시 넣어 주세요. 꺼지기 전에 모였던 결과는 남아 있지 않아서, 학생이 한 번 더 내야 다시 모여요.</p>` : ''}
      <p class="class-lead">켜면 학생 기기의 <b>💬 AI 질문</b>을 이 컴퓨터가 대신 물어 답을 돌려주고, 모둠이 <b>📋 칠판에 낸 결과</b>를 모아 전자칠판 화면에 보여 줘요. AI 키·로그인은 이 컴퓨터 밖으로 나가지 않습니다.</p>
      ${!st.aiReady ? '<p class="class-warn">먼저 AI 를 연결해 주세요. 연결이 없으면 학생 질문에 답하지 못합니다. <button type="button" class="btn small" data-class-settings>⚙ AI 연결하러 가기</button></p>' : ''}
      ${none ? '<p class="class-warn">이 컴퓨터가 교실 Wi-Fi(또는 랜)에 연결되어 있지 않습니다. 연결한 뒤 다시 열어 주세요.</p>' : ''}
      ${many ? `<label class="class-addr">교실 Wi-Fi 주소 고르기 <select data-class-address>${st.addresses.map((a) => `<option value="${esc(a.address)}">${esc(a.address)} (${esc(a.name)})</option>`).join('')}</select></label>
      <p class="muted small-note">이 컴퓨터에 연결이 여러 개(무선·유선 등) 있어요. 학생 기기와 <b>같은 공유기(Wi-Fi)</b>에 물린 쪽을 고르세요. 모르겠으면 첫 번째로 켜 보고, 학생 기기가 연결되지 않으면 끈 뒤 다른 것으로 다시 켜면 됩니다.</p>` : ''}
      <button type="button" class="btn primary class-big-btn" data-class="start" ${busy || none ? 'disabled' : ''}>${busy ? '켜는 중…' : '🧑‍🏫 교실 모드 켜기'}</button>
      <p class="muted small-note">켜면 <b>수업 코드</b>가 나옵니다. 3시간 뒤 저절로 꺼지고, 다시 켜면 코드가 바뀝니다 (제작기를 껐다 켜도 꺼지고 코드가 바뀌어요). 처음 켤 때 컴퓨터가 "네트워크 접근을 허용할까요?" 하고 물으면 <b>허용</b>을 눌러 주세요.</p>
      ${bridgeRow()}`;
    return;
  }
  const s = st.stats || {};
  const chat = st.log.filter((l) => l.kind !== 'app');
  const appAsk = st.log.filter((l) => l.kind === 'app');
  const boards = st.boards || [];
  const offNote = (s.asked || 0) + (s.results || 0) > 0;
  box.innerHTML = `
    <div class="class-code-row"><code class="class-code">${esc(st.code)}</code>
      <button type="button" class="btn small" data-class-big>📺 크게 보기</button>
      <button type="button" class="btn small" data-class-copy>복사</button></div>
    <p class="muted small-note">학생 앱의 ${codePlace()}에 이 코드를 한 번만 넣으면 ${usesAi && usesBoard ? 'AI 질문과 칠판 내기가 함께 ' : ''}연결돼요. 학생 기기와 이 컴퓨터가 같은 교실 Wi-Fi 여야 해요. 앱은 받은 파일을 그대로 열면 됩니다. 인터넷 주소(https)로 올린 앱은 브라우저가 "주변 기기(로컬 네트워크)에 연결해도 될까요?" 하고 물을 때 <b>허용</b>을 눌러야 하고, 묻지 않는 기기(아이폰·아이패드 등)에서는 막히니 파일로 열어 주세요. <b>${hhmm(st.until)}</b>에 저절로 꺼지고, 제작기를 껐다 켜도 꺼져 코드가 바뀝니다 (수업마다 새 코드를 넣어야 해요).</p>
    <div class="class-stats">
      <span>📱 연결된 기기 <b>${s.devices || 0}</b>대</span>
      <span title="모인 결과를 지금 보여 주고 있는 화면 수 (전자칠판과, 모둠 비교 칸이 있는 학생 기기)">📺 모인 결과를 보는 화면 <b>${s.boardScreens || 0}</b>대</span>
      <span>💬 학생 질문 <b>${s.chat || 0}</b>번</span>
      ${s.app ? `<span>🧮 앱 평가 요청 <b>${s.app}</b>번</span>` : ''}
      <span>📋 낸 결과 <b>${s.results || 0}</b>개</span>
      ${s.failed ? `<span class="class-no">⚠ 답 못 함 <b>${s.failed}</b>번</span>` : ''}
      ${s.waiting ? `<span>⏳ 기다리는 질문 <b>${s.waiting}</b>개</span>` : ''}
    </div>
    ${(s.devices || 0) === 0 ? '<p class="muted small-note">아직 연결된 기기가 없어요. 학생·칠판 기기에서 수업 코드를 넣고 [연결] 을 누르면 여기 숫자가 올라가요.</p>' : ''}
    <details class="class-sec" data-sec="chat" ${view.chat ? 'open' : ''}><summary>💬 학생이 물어본 것 (${chat.length}개)</summary>
      ${chat.length ? `<ul class="class-log">${chat.map((l, i) => logItem(l, i, 'c')).join('')}</ul>` : '<p class="muted small-note">아직 없어요.</p>'}</details>
    ${appAsk.length ? `<details class="class-sec" data-sec="app" ${view.app ? 'open' : ''}><summary>🧮 앱이 보낸 평가·디펜스 요청 (${appAsk.length}개) — 학생이 친 질문이 아니에요</summary>
      <ul class="class-log">${appAsk.map((l, i) => logItem(l, i, 'a')).join('')}</ul></details>` : ''}
    <div class="class-sec class-boards"><b>📋 칠판에 낸 결과</b>
      ${boards.length ? boardChips(boards) : '<p class="muted small-note">아직 낸 결과가 없어요. 모둠이 앱에서 "칠판에 내기"·"보고서 내기"를 누르면 여기와 칠판 화면에 모여요.</p>'}
      ${view.board && view.items ? `<ul class="class-items">${view.items.length ? view.items.map((it) => `<li><div class="class-li-head"><span class="muted">${hhmm(it.at)}</span> <b>${esc(it.who || '이름 없음')}</b></div><pre class="class-data">${esc(dataLines(it.data).join('\n'))}</pre></li>`).join('') : '<li class="muted">비어 있어요.</li>'}</ul>` : ''}
    </div>
    ${view.confirmOff ? `<div class="class-confirm"><p><b>교실 모드를 끌까요?</b><br>${offNote ? `끄면 학생 질문 기록 ${s.asked || 0}개와 칠판에 낸 결과 ${s.results || 0}개가 이 컴퓨터에서 지워져요. 채점에 쓰려면 먼저 파일로 받아 두세요.` : '학생 기기의 AI 질문과 칠판 내기가 멈춰요.'}</p>
      <div class="class-actions">${offNote ? '<button type="button" class="btn primary" data-class-off="save">📄 기록 받고 끄기</button>' : ''}<button type="button" class="btn danger" data-class-off="now">${offNote ? '그냥 끄기' : '끄기'}</button><button type="button" class="btn" data-class-off="cancel">취소</button></div></div>`
    : `<div class="class-actions"><button type="button" class="btn" data-class-save ${offNote ? '' : 'disabled'}>📄 기록 파일로 받기</button><span class="spacer"></span><button type="button" class="btn danger" data-class-off="ask" ${busy ? 'disabled' : ''}>끄기</button></div>`}
    ${bridgeRow()}`;
  if (scrollEl) scrollEl.scrollTop = keepScroll;
}

const tick = () => {
  clearTimeout(poll);
  if (!st || !st.running) return;
  // 시트가 열려 있으면 5초, 닫혀 있으면 위쪽 단추만 20초마다
  poll = setTimeout(async () => {
    try {
      st = await api('GET', `/api/class-relay${view.board && isOpen() ? `?board=${encodeURIComponent(view.board)}&app=${encodeURIComponent(view.boardApp)}` : ''}`);
      if (view.board && st.items) { const k = JSON.stringify(st.items); if (k !== view.itemsKey) { view.items = st.items; view.itemsKey = k; } }
      paintChip();
      if (isOpen()) draw();
    } catch {}
    tick();
  }, isOpen() ? 5000 : 20000);
};

async function call(body) {
  busy = true; draw();
  try {
    st = await api('POST', '/api/class-relay', body);
    if (body.action === 'start' && st.running) toast(`교실 모드를 켰어요. 수업 코드 ${st.code}`);
    if (body.action === 'stop') { view.board = ''; view.boardApp = ''; view.items = null; view.itemsKey = ''; view.answers.clear(); }
  } catch (e) { toast(e.message, true); }
  finally { busy = false; view.confirmOff = false; lastKey = ''; draw(); paintChip(); tick(); }
}

async function showBoard(name, app = '') {
  if (view.board === name && view.boardApp === app) { view.board = ''; view.boardApp = ''; view.items = null; view.itemsKey = ''; lastKey = ''; draw(); return; }
  view.board = name; view.boardApp = app; view.items = null; view.itemsKey = '';
  try {
    const r = await api('GET', `/api/class-relay?board=${encodeURIComponent(name)}&app=${encodeURIComponent(app)}`);
    st = r; view.items = r.items || []; view.itemsKey = JSON.stringify(view.items);
  } catch (e) { toast(e.message, true); view.board = ''; }
  lastKey = ''; draw();
}

// 전자칠판에 띄워 학생이 따라 적게: 코드만 아주 크게
function showBig() {
  const d = document.createElement('dialog');
  d.className = 'class-big';
  d.innerHTML = `<p>앱의 ${codePlace()}에 넣을 <b>수업 코드</b></p><div class="class-big-code">${esc(groupCode(st.code))}</div><form method="dialog"><button class="btn primary">닫기</button></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

// 칠판에서 따라 적기 쉽게 4·4·5 로 끊어 보여 준다 (넣을 때는 붙임표가 있어도 없어도 됨)
const groupCode = (c) => { const x = String(c || '').replace(/[^0-9A-Za-z]/g, ''); return x.length === 13 ? `${x.slice(0, 4)}-${x.slice(4, 8)}-${x.slice(8)}` : String(c || ''); };

async function onClick(ev) {
  const t = ev.target;
  if (t.closest('.class-scrim, [data-class-close]')) return closeSheet();
  if (t.closest('[data-class-bridge]')) { closeSheet(); document.dispatchEvent(new CustomEvent('ide:open-bridge')); return; }
  const b = t.closest('[data-class]');
  if (b) return call({ action: b.dataset.class, address: root.querySelector('[data-class-address]')?.value || '' });
  if (t.closest('[data-class-big]')) return showBig();
  if (t.closest('[data-class-copy]')) {
    try { await navigator.clipboard.writeText(st.code); toast('수업 코드를 복사했어요'); } catch { toast('복사하지 못했어요. 코드를 직접 불러 주세요', true); }
    return;
  }
  if (t.closest('[data-class-settings]')) { closeSheet(); $('#btnSettings')?.click(); return; }
  const bd = t.closest('[data-class-board]');
  if (bd) return showBoard(bd.dataset.classBoard, bd.dataset.classApp || '');
  if (t.closest('[data-class-save]')) { try { await saveRecord(); } catch (e) { toast(e.message, true); } return; }
  const off = t.closest('[data-class-off]');
  if (off) {
    const how = off.dataset.classOff;
    if (how === 'ask') { view.confirmOff = true; lastKey = ''; draw(); return; }
    if (how === 'cancel') { view.confirmOff = false; lastKey = ''; draw(); return; }
    if (how === 'save') { try { await saveRecord(); } catch (e) { toast(`기록을 받지 못해 끄지 않았어요: ${e.message}`, true); return; } }
    return call({ action: 'stop' });
  }
}

// 🧩 기능 넣고 빼기 창의 카드 단추: 창을 닫고 교실 모드 시트를 열어 바로 켠다. 처리했으면 true
export function handleClassClick(ev) {
  const t = ev.target;
  if (t.closest('[data-class-open]')) {
    ev.preventDefault();
    const dlg = $('#dlg');
    if (dlg?.open) dlg.close();
    openClassMode({ start: true });
    return true;
  }
  return false;
}

export function initClassMode() {
  $('#btnClassMode')?.addEventListener('click', () => (isOpen() ? closeSheet() : openClassMode()));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshClassChip(); });
  refreshClassChip();
}
