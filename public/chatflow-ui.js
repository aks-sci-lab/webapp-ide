// 💬 대화로 고치기·만들기 흐름의 화면 쪽 (editor.js 가 부름). 순수 함수는 chatflow.js
//  - 고친 뒤 조용히 점검하고 대화칸에 한 줄 (연달아 고치면 한 번만)
//  - "묻지 않고 바로 실행" 설정 (이 기기 저장 공간) + 대화칸 위의 끄기 버튼
//  - 계획 카드가 실행됐는지·취소됐는지 기억
//  - 만들다가 멈춘 앱: 미리보기 자리의 안내 카드 → "나중에" 를 누르면 얇은 띠로
import { $, esc } from './ui-core.js';
import { checkLine, interruptedBuild, mergeFocus, planCutInfo } from './chatflow.js';

let hooks = {};
const projectKey = () => $('#projectSel')?.value || 'my-app';
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch {} };

// ───────────── 묻지 않고 바로 실행 ─────────────
const AUTO_KEY = 'ide-plan-autorun';
export const autoRunOn = () => read(AUTO_KEY, false) === true;
export function setAutoRun(flag) {
  write(AUTO_KEY, flag ? true : null);
  renderAutoRunChip();
}
function renderAutoRunChip() {
  const head = $('#previewLivePanel .pl-head');
  if (!head) return;
  let chip = $('#plAutoRun');
  if (!autoRunOn()) { chip?.remove(); return; }
  if (!chip) {
    chip = document.createElement('button');
    chip.type = 'button';
    chip.id = 'plAutoRun';
    chip.className = 'cf-autorun';
    chip.title = '계획을 묻지 않고 바로 실행하는 중이에요. 누르면 다시 물어봅니다. (지우는 일은 늘 먼저 묻습니다)';
    chip.textContent = '⚡ 바로 실행 켜짐 ✕';
    chip.addEventListener('click', (ev) => {
      ev.stopPropagation();
      setAutoRun(false);
      hooks.pushActivity?.('ok', '🙋 이제 여러 칸을 고칠 때는 다시 계획을 먼저 보여 드릴게요.');
    });
    head.insertBefore(chip, $('#plStateBadge') || null);
  }
}

// ───────────── 계획 카드 상태 기억 ─────────────
const doneKey = () => `ide-plan-done:${projectKey()}`;
export const planDone = () => read(doneKey(), {});
export function markPlan(uid, st) {
  if (!uid) return;
  const all = planDone();
  all[uid] = st;
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 40))) delete all[k];
  write(doneKey(), all);
}

// ───────────── 계획을 어디까지 실행했는지 기억 (도중에 창·제작기가 닫혔을 때 "남은 곳 이어서 고치기") ─────────────
// 계획은 화면이 한 칸씩 시키므로, 창을 닫으면 남은 칸은 시작되지 않는다. 단계마다 이 기기에 적어 두었다가 다시 열면 알려 준다.
const runKey = () => `ide-plan-run:${projectKey()}`;
export function planRunStart(uid, { request = '', steps = [] } = {}) {
  if (!uid) return;
  const all = read(runKey(), {});
  all[uid] = { request: String(request || '').slice(0, 4000), at: Date.now(), done: {}, steps: steps.slice(0, 30).map((s) => ({ target: String(s.target || ''), title: String(s.title || ''), prompt: String(s.prompt || '').slice(0, 6000) })) };
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 3))) delete all[k]; // 최근 3개만 (지시 글이 길다)
  write(runKey(), all);
}
export function planRunStep(uid, target, ok) {
  const all = read(runKey(), {});
  if (!uid || !all[uid]) return;
  all[uid].done[String(target)] = ok ? 'ok' : 'fail';
  write(runKey(), all);
}
// 이어서·다시 고치기를 시작할 때: 다시 고칠 칸을 "아직 안 한 곳"으로 되돌린다 (또 멈추면 그 칸이 남은 곳으로 보이고, 카드에서 다시 이어서 고칠 수 있게)
export function planRunReopen(uid, targets = []) {
  const all = read(runKey(), {});
  if (!uid || !all[uid]) return;
  for (const t of targets) delete all[uid].done[String(t)];
  write(runKey(), all);
}
export const planRun = (uid) => read(runKey(), {})[uid] || null;
// 도중에 멈춘 계획에서 남은 칸 이름들 (다시 열었을 때 그 칸의 "고치는 중" 줄을 "끝났어요"라고 하지 않으려고)
export function cutPlanTitles() {
  const done = planDone();
  return Object.entries(read(runKey(), {})).filter(([uid]) => done[uid] === 'running')
    .flatMap(([, run]) => (planCutInfo(run)?.left || []).map((s) => s.title || s.target));
}
// 도중에 멈춘 계획 카드 아래에 붙는 글과 단추 (대화칸의 계획 카드 안에 — 새 창을 띄우지 않는다)
// stopped: ⏹ 그만 고치기를 눌러 멈춘 계획 (창이 닫힌 것이 아니라서 "창이 닫힌 뒤에 마저 끝났을 수도"라는 말은 뺀다)
export function planCutHtml(uid, { stopped = false } = {}) {
  const info = planCutInfo(planRun(uid));
  if (!info) return '<div class="pl-plan-cut"><span>고치기 전으로 돌아가려면 ↩ 되돌리기를, 남은 것은 아래 입력창에 다시 적어 주세요.</span></div>';
  return `<div class="pl-plan-cut"><span>${esc(info.text)}${info.left.length && !stopped ? ' 하던 칸은 창이 닫힌 뒤에 마저 끝났을 수도 있어요.' : ''}</span>
    <div class="pl-plan-cut-btns">${info.left.length ? `<button type="button" class="cf-btn primary" data-cf-plan="resume" data-uid="${esc(uid)}">▶ 남은 ${info.left.length}곳 이어서 고치기</button>` : ''}
    <button type="button" class="cf-btn" data-cf-plan="leave" data-uid="${esc(uid)}">그대로 두기</button></div>
    <small>고치기 전으로 돌아가려면 ↩ 되돌리기에서 "계획 실행 전"을 고르면 돼요.</small></div>`;
}

// ───────────── 고친 뒤 점검 (조용히, 한 번만) ─────────────
let checkTimer = null;
let pending = null; // { focus, quick } — 기다리는 점검
let checkGen = 0;
// focus: { regions, modules } 또는 null(앱 전체) · quick: 눌러 보지 않고 빠르게만
export function scheduleAfterEditCheck({ focus = null, quick = false, delay = 1500 } = {}) {
  pending = pending ? { focus: mergeFocus(pending.focus, focus), quick: pending.quick && quick } : { focus, quick };
  clearTimeout(checkTimer);
  checkTimer = setTimeout(runAfterEditCheck, delay);
}
async function runAfterEditCheck() {
  if (!pending) return;
  // 아직 고치는 중이거나 다른 점검이 돌고 있으면 끝난 뒤에 (두 번 돌지 않게)
  if (hooks.busy?.()) { checkTimer = setTimeout(runAfterEditCheck, 1200); return; }
  const job = pending;
  pending = null;
  const gen = ++checkGen;
  let report = null;
  try { report = await hooks.verify?.({ focus: job.focus, quick: job.quick }); } catch {}
  // 점검하는 사이 또 고쳤으면 이 결과는 버리고 새 점검이 알려 준다
  if (gen !== checkGen || pending) return;
  postCheckLine(report, { quick: job.quick });
}
// 점검 결과를 대화칸에 한 줄로 (자세한 것은 "결과 보기" 버튼 → 이미 있는 ✅ 점검 창)
export function postCheckLine(report, { quick = false } = {}) {
  const counts = report ? hooks.countIssues?.(report) : null;
  const names = (report?.focus?.regions || []).map((id) => hooks.regionTitle?.(id) || id);
  const where = names.length ? (names.length > 3 ? `${names.slice(0, 3).join(', ')} 등 ${names.length}칸` : names.join(', ')) : '';
  const line = checkLine(counts, { where, quick, stale: (report?.staleTestsDropped || []).length, notPressed: Boolean(report) && !report.browser });
  hooks.pushActivity?.(line.kind, line.text);
  return line;
}

// ───────────── 만드는 중 표시 (이 기기 저장 공간) ─────────────
const markerKey = () => `ide-building:${projectKey()}`;
export const buildMarker = () => read(markerKey(), null);
export function setBuildMarker(stage) {
  if (stage === null) return write(markerKey(), null);
  write(markerKey(), { stage, at: Date.now() });
}

// ───────────── 만들다가 멈춘 앱 안내 ─────────────
let laterKey = '';
let cardHtml = '';
export function interruptedInfo() {
  if (hooks.building?.()) return null;
  const s = hooks.buildState?.();
  if (!s) return null;
  return interruptedBuild({ ...s, marker: buildMarker() });
}
// note: 방금 끊긴 까닭 (예: AI 와 연결이 끊겼어요)
let lastNote = '';
export function noteInterruption(note) {
  lastNote = String(note || '');
  laterKey = '';
  updateResumeCard();
}
export function updateResumeCard() {
  const col = document.querySelector('.preview-main');
  if (!col) return;
  let card = col.parentElement.querySelector('.cf-resume');
  const info = hooks.sheetOpen?.() ? null : interruptedInfo();
  if (!info) { card?.remove(); return; }
  const sig = `${projectKey()}:${info.stage}:${info.built}/${info.total}`;
  // 큰 카드는 정말로 만들다가 꺼졌을 때만(이 기기에 "만드는 중" 표시가 남음). 한두 칸만 못 만든 앱은 얇은 띠로
  const mini = laterKey === sig || !buildMarker();
  const html = mini
    ? `<span>🧩 만들다가 멈춘 앱이에요. ${esc(info.text)}</span><button type="button" class="cf-btn primary" data-cf="resume">▶ 이어서 만들기</button>`
    : `<div class="cf-resume-in">
        <div class="cf-resume-ic">🧩</div>
        <h2>만들다가 멈췄어요</h2>
        <p><b>${esc(info.text)}</b><br>${lastNote ? `${esc(lastNote)}<br>` : ''}${esc(info.keep)}</p>
        ${info.total > 0 ? `<div class="cf-bar" aria-label="${info.built}/${info.total}칸"><i style="width:${Math.round((info.built / info.total) * 100)}%"></i></div>` : ''}
        <div class="cf-resume-btns">
          <button type="button" class="cf-btn primary big" data-cf="resume">▶ 멈춘 곳부터 이어서 만들기</button>
          <button type="button" class="cf-btn" data-cf="later">나중에</button>
        </div>
        <small>AI 연결이 끊겼다면 위쪽 ⚙️ 설정에서 AI 연결을 먼저 확인해 주세요.</small>
      </div>`;
  if (!card) {
    card = document.createElement('div');
    card.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-cf]');
      if (!b) return;
      if (b.dataset.cf === 'later') { laterKey = card.dataset.sig; return updateResumeCard(); }
      lastNote = '';
      card.remove();
      hooks.resume?.();
    });
    col.style.position = 'relative';
  }
  // 큰 카드는 미리보기를 덮고, 얇은 띠는 미리보기 위에 한 줄로 (앱을 가리지 않게)
  if (mini && card.nextElementSibling !== col) col.parentElement.insertBefore(card, col);
  if (!mini && card.parentElement !== col) col.appendChild(card);
  const cls = `cf-resume${mini ? ' mini' : ''}`;
  if (card.className !== cls || cardHtml !== html || !card.firstChild) {
    card.className = cls;
    card.dataset.sig = sig;
    cardHtml = html;
    card.innerHTML = html;
  }
}

export function initChatflow(h = {}) {
  hooks = h;
  if (!document.querySelector('link[data-cf-css]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'chatflow.css';
    link.dataset.cfCss = '1';
    document.head.appendChild(link);
  }
  renderAutoRunChip();
  // 도중에 멈춘 계획 카드의 단추 (대화칸 어디에 그려지든 한 곳에서 받는다)
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest?.('[data-cf-plan]');
    if (!b) return;
    const uid = b.dataset.uid;
    if (b.dataset.cfPlan === 'leave') { markPlan(uid, 'left'); hooks.redraw?.(); return; }
    const run = planRun(uid);
    const left = planCutInfo(run)?.left || [];
    if (!left.length) { markPlan(uid, 'left'); hooks.redraw?.(); return; }
    // 카드 표시는 이어서 고치기를 맡은 쪽이 바꾼다: 도는 동안 "실행하는 중", 끝나면 "이어서 고쳤어요", 또 멈추면 다시 "멈춘 계획"
    // (다른 고치기가 도는 중이라 시작하지 못했으면 그대로 두어 다시 누를 수 있게)
    hooks.resumePlan?.({ uid, request: run.request, steps: left });
    hooks.redraw?.();
  });
}
