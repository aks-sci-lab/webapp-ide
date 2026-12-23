// 🧭 초보 길잡이 화면: 화면 가운데에 뜨는 창 하나로 (제목 줄을 끌어 옮기고, 두 번 누르면 가운데로 — float-win.js)
//  종류 고르기 → 눌러서 답하는 질문(밀어서 넘기기) → 보고 고르는 디자인 → 요청서(기능 끌어 옮기기) → 만들기 → 원하는 대로 됐나요?
// 대화창의 막연한 요청도 같은 모양의 작은 팝업으로 구체화한다. 순수 로직은 guide.js.
import { addMissingToSpec } from './guide-missing.js';
import { $, api, esc, toast } from './ui-core.js';
import { movable, recenter } from './float-win.js';
import { buildStageList, buildStageIndex } from './chatflow.js';
import { firstSentence } from './clip-text.js';
import {
  APP_KINDS, IDEA_EXAMPLES, DONT_KNOW, DESIGN_MOODS, DESIGN_SIZES, DESIGN_CORNERS, DESIGN_NAVS, FIX_REASONS,
  buildSpec, normalizeSpec, normalizeDesign, suggestDesign, designTokens, fixPromptFor, detectVague,
  recommendModules, applyModulesToSpec, detectLab, labAnswersFor, labStartAnswers, labUsesSensor, deviceNotices, ONE_LINER_MAX, detailedRequest, commonAnswersFor,
  defaultFor, hiddenTeacherScreen, isLabSpec, ownAppName, normalizeGuideDraft, draftQuestions, withAiQuestions, DRAFT_STEPS,
} from './guide.js';
import { handoffOf, guessScreenPlan, isSchoolSpec, normalizeDevices } from './screen-devices.js';
import { screenChipHtml, pickerHtml, readPicker } from './screen-devices-ui.js';
import { LAB_TEMPLATES, labTemplate, detectTemplate, shapeSvg, graphCaption, templateFor } from './lab-templates.js';
import { understood, understoodInSpec } from './guide-understood.js';
import { SKILLS, recommendSkills } from './skills.js';
import { qualityOn, setQualityOn, qualitySummaryHtml } from './quality-ui.js';
import { buildLive, liveBoardHtml, paintLiveBoard, liveMiniText, liveCodeOn, setLiveCodeOn, onLiveChange, noteManualScreen } from './build-live-ui.js';

let hooks = {};
const G = {
  step: 'kind', kind: '', template: '', oneLiner: '', questions: [], qi: 0, answers: {}, ai: null, source: '',
  design: null, spec: null, specSig: '', loading: false, building: false, buildErr: '', designOnly: false, aiReady: false,
  modules: null, recommended: [],
};
const skillOf = (id) => SKILLS.find((k) => k.id === id);
const shortDesc = (d) => firstSentence(d, 70); // 첫 문장만, 길면 낱말 사이에서 자르고 말줄임표
// 첫 문장만으로는 중요한 것이 안 보이는 기능 (💬 AI 채팅: API 키 없이 이 컴퓨터의 구독 AI 로 잇는 길 — 2026-12-15 앱 5개 시뮬에서 안 보였음)
const MODULE_SHORT = {
  aiChat: '앱 화면에 AI 채팅 창. API 키 없이 이 컴퓨터에 로그인된 Claude Code·Gemini CLI 로도 답해요(💻 연결 다리). 학생 기기는 선생님 컴퓨터(교실 모드)로 물어요.',
  bluetooth: '모둠마다 센서 장치를 블루투스나 USB 선으로 이어 값이 저절로 들어와요. 장치 없을 때 연습용 가짜 장치.',
};
let sheet = null;
let progTimer = null;

const kindOf = (id) => APP_KINDS.find((k) => k.id === id);
// 새 앱을 만들 때 사람이 직접 지은 이름(한글·띄어쓰기가 든 이름)은 요청서 제목으로 그대로 — AI 가 지은 이름으로 바뀌던 것 (2026-12-15 앱 5개 시뮬)
const ownName = () => ownAppName(hooks.appName?.());
const answersSig = () => JSON.stringify([G.kind, G.template, G.oneLiner, G.answers, G.questions.map((q) => q.id)]);

// ───────────── 시트 뼈대 ─────────────
function ensureSheet() {
  if (sheet) return sheet;
  if (!document.querySelector('link[data-guide-css]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/guide.css';
    l.dataset.guideCss = '1';
    document.head.appendChild(l);
  }
  const wrap = document.createElement('div');
  wrap.className = 'gd-root';
  wrap.hidden = true;
  wrap.innerHTML = `<div class="gd-scrim" data-gd="close"></div>
    <section class="gd-sheet" role="dialog" aria-modal="true" aria-label="길잡이">
      <div class="gd-grab" title="끌어서 옮기기 · 두 번 누르면 가운데로"><i></i></div>
      <header class="gd-head"></header>
      <div class="gd-body"></div>
      <footer class="gd-foot"></footer>
      <div class="gd-pop" hidden></div>
    </section>`;
  document.body.appendChild(wrap);
  sheet = wrap;
  wrap.addEventListener('click', onClick);
  wrap.addEventListener('input', onInput);
  bindMove(wrap);
  bindSwipe(wrap.querySelector('.gd-body'));
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || wrap.hidden) return;
    if (!wrap.querySelector('.gd-pop').hidden) return closePop();
    closeSheet();
  });
  return wrap;
}

// 열자마자 닫히면(이어 만들 것이 없어 바로 끝난 때) 나중에 도는 "보이기"가 닫힌 창을 다시 띄우지 않게 차례를 센다
let sheetSeq = 0;
function openSheet() {
  ensureSheet();
  sheet.hidden = false;
  const seq = ++sheetSeq;
  requestAnimationFrame(() => { if (seq === sheetSeq) sheet.classList.add('on'); });
  render();
  hooks.onSheet?.();
  // 창이 열리면 뒤의 시작 카드는 고르는 단추를 치운다 (멈춘 창 옆에 "어떤 앱을 만들까요?" 카드가 그대로 남아 어디를 눌러야 할지 헷갈렸다)
  updateStartCard();
}

export function closeSheet() {
  if (!sheet) return;
  sheetSeq++;
  sheet.classList.remove('on');
  closePop();
  // 시작 카드는 시트가 정말 숨은 뒤에 다시 그린다 (바로 부르면 아직 시트가 보이는 줄 알고 카드를 숨겨, ✕ 뒤에 빈 화면이 남았다 — 2026-12-15 앱 5개 시뮬)
  setTimeout(() => { if (!sheet.classList.contains('on')) sheet.hidden = true; updateStartCard(); }, 220);
  document.body.classList.remove('gd-docked', 'gd-folded');
  setTimeout(() => hooks.onSheet?.(), 240);
}

// 제목 줄(손잡이·머리)을 끌면 창이 옮겨지고, 두 번 누르면 가운데로 (주인 말 2026-12-16 "가운데 띄우고 움직일 수 있게").
// 창 안 작은 팝업도 제목을 끌어 옮김. 창을 다시 열거나 모양(오른쪽에 붙기·작게 접기·대화창 팝업만)이 바뀌면 옮긴 자리를 잊고 제자리로.
// (예전에는 손잡이를 아래로 당기면 창이 닫히거나 접혔음 → 접기는 머리의 [▾ 접고 앱 보기] 단추로)
function bindMove(wrap) {
  const panel = wrap.querySelector('.gd-sheet');
  movable(panel, '.gd-grab, .gd-head');
  movable(wrap.querySelector('.gd-pop'), '.gd-pop-title, .gd-pop-sub', { target: (h) => h.closest('.gd-pop-card') });
  const shape = () => (wrap.hidden ? 'hidden' : ['dock', 'mini', 'pop-only'].filter((c) => wrap.classList.contains(c)).join());
  let last = shape();
  new MutationObserver(() => {
    const now = shape();
    if (now !== last) { last = now; recenter(panel); }
  }).observe(wrap, { attributes: true, attributeFilter: ['class', 'hidden'] });
}

// 질문 화면에서 옆으로 밀면 다음/이전 질문
function bindSwipe(body) {
  let x0 = null;
  let y0 = 0;
  body.addEventListener('pointerdown', (ev) => {
    if (G.step !== 'q' || ev.pointerType === 'mouse') return;
    x0 = ev.clientX;
    y0 = ev.clientY;
  });
  body.addEventListener('pointerup', (ev) => {
    if (x0 === null) return;
    const dx = ev.clientX - x0;
    const dy = Math.abs(ev.clientY - y0);
    x0 = null;
    if (Math.abs(dx) < 70 || dy > 50) return;
    if (dx < 0) nextQuestion();
    else back();
  });
}

// ───────────── 시트 안 작은 팝업 (동작 고르기·입력) ─────────────
// 요청서 기능 카드 한 줄의 최대 길이 (guide.js normalizeSpec 과 같게). 예전에는 입력 칸이 200자에서 잘라
// 실험 틀이 넣은 긴 줄(250자 넘음)을 고치면 뒤가 사라졌다 (2026-12-14 시뮬레이션)
const ITEM_MAX = 400;
let popResolve = null;
// html: 이 파일이 만든(esc 한) 글만 — 실험 틀 미리보기처럼 그림이 든 팝업
// read: 확인을 누를 때 팝업 안 고르기 칸의 값을 읽는 함수 (팝업을 닫기 전에 부름) → 결과의 value
function pop({ title, sub = '', html = '', options = [], input = null, okLabel = '', cancelLabel = '취소', read = null }) {
  ensureSheet();
  // input.first: 입력칸을 고르기 단추보다 위에 둔다 — 단추를 누르면 바로 닫히는 창에서, 적은 말이 함께 전해지게
  // (👎 "어떻게 달라요?" 창은 이유를 누르면 바로 닫혀, 아래에 있던 한 줄 칸에는 적을 틈이 없었다 — 초보 선생님 흐름 검증 2026-12-22)
  const optsHtml = options.length ? `<div class="gd-pop-opts">${options.map((o, i) => `<button type="button" class="gd-pop-opt ${o.danger ? 'danger' : ''}" data-pop="${i}">${o.icon ? `<span class="gd-ic">${esc(o.icon)}</span>` : ''}<span>${esc(o.label)}${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span></button>`).join('')}</div>` : '';
  const inputHtml = input ? (input.long
    ? `<textarea class="gd-pop-input long" rows="4" placeholder="${esc(input.placeholder || '')}" maxlength="${ITEM_MAX}">${esc(input.value || '')}</textarea><small class="gd-pop-count"></small>`
    : `<input type="text" class="gd-pop-input" value="${esc(input.value || '')}" placeholder="${esc(input.placeholder || '')}" maxlength="200">`) : '';
  const box = sheet.querySelector('.gd-pop');
  box.innerHTML = `<div class="gd-pop-card">
      <b class="gd-pop-title">${esc(title)}</b>${sub ? `<p class="gd-pop-sub">${esc(sub)}</p>` : ''}${html}
      ${input?.first ? `${inputHtml}${input.firstNote ? `<p class="gd-pop-sub">${esc(input.firstNote)}</p>` : ''}${optsHtml}` : `${optsHtml}${inputHtml}`}
      <div class="gd-pop-foot"><button type="button" class="gd-btn ghost" data-pop="cancel">${esc(cancelLabel)}</button>${okLabel ? `<button type="button" class="gd-btn primary" data-pop="ok">${esc(okLabel)}</button>` : ''}</div>
    </div>`;
  box.hidden = false;
  const inp = box.querySelector('.gd-pop-input');
  if (inp) {
    // 위에 둔 입력칸은 저절로 고르지 않는다 (휴대폰에서 자판이 올라와 아래 단추를 가리지 않게)
    if (!input?.first) setTimeout(() => { inp.focus(); if (input?.long) inp.setSelectionRange(inp.value.length, inp.value.length); }, 30);
    // 긴 글 칸은 Shift+Enter 로 줄 바꿈, Enter 로 바로 확인 (한 줄 칸과 같게)
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); box.querySelector('[data-pop="ok"]')?.click(); } });
    const count = box.querySelector('.gd-pop-count');
    if (count) {
      const upd = () => { count.textContent = `${inp.value.length} / ${ITEM_MAX}자`; };
      inp.addEventListener('input', upd);
      upd();
    }
  }
  return new Promise((resolve) => {
    popResolve = resolve;
    box.onclick = (ev) => {
      const b = ev.target.closest('[data-pop]');
      if (!b && ev.target === box) return closePop();
      if (!b) return;
      const k = b.dataset.pop;
      const text = (inp?.value || '').trim();
      if (k === 'cancel') return closePop();
      if (k === 'ok') return closePop({ ok: true, text, ...(read ? { value: read(box) } : {}) });
      closePop({ index: Number(k), option: options[Number(k)], text });
    };
  });
}
function closePop(result = null) {
  const box = sheet?.querySelector('.gd-pop');
  if (box) { box.hidden = true; box.innerHTML = ''; }
  const r = popResolve;
  popResolve = null;
  r?.(result);
}

// ───────────── 화면 그리기 ─────────────
const STEP_ORDER = ['kind', 'q', 'design', 'spec', 'build', 'check'];
function dots() {
  const t = G.kind === 'lab' ? 1 : 0; // 🧪 실험 틀 고르기 한 단계
  const total = 4 + t + G.questions.length;
  const at = G.step === 'kind' ? 0 : G.step === 'tpl' || G.step === 'tplv' ? 1 : G.step === 'q' ? 1 + t + G.qi : G.step === 'modules' ? 1 + t + G.questions.length : G.step === 'design' ? 2 + t + G.questions.length : total - 1;
  if (['build', 'check'].includes(G.step)) return '';
  return `<div class="gd-progress" aria-label="${at + 1}/${total}단계"><i style="width:${Math.round(((at + 1) / total) * 100)}%"></i></div>`;
}

let lastRenderKey = '';
function render() {
  if (!sheet || sheet.hidden) { lastRenderKey = ''; return; }
  const head = sheet.querySelector('.gd-head');
  const body = sheet.querySelector('.gd-body');
  const foot = sheet.querySelector('.gd-foot');
  // 만드는 중·만든 뒤 확인은 가림막 없이 옆(좁으면 아래)에 붙는다: 뒤의 미리보기에서 칸이 채워지는 모습을 보고 눌러 볼 수 있게
  sheet.classList.toggle('dock', docked());
  sheet.classList.toggle('building', G.step === 'build');
  if (!docked()) G.mini = false;
  sheet.classList.toggle('mini', Boolean(G.mini));
  // 넓은 화면: 확인 목록이 미리보기를 덮지 않게 편집 화면을 그만큼 좁힌다 (guide.css body.gd-docked)
  document.body.classList.toggle('gd-docked', docked() && !G.mini);
  document.body.classList.toggle('gd-folded', docked() && Boolean(G.mini)); // 접은 띠가 대화의 마지막 줄을 가리지 않게 (guide.css)
  const canBack = !G.building && !['kind', 'check'].includes(G.step) && !(G.designOnly && G.step === 'design');
  const titles = { kind: '무엇을 만들까요?', tpl: '어떤 실험인가요?', tplv: '이 실험으로 시작할까요?', q: '골라 주세요', modules: '이런 기능도 넣을까요?', design: G.designOnly ? '디자인 바꾸기' : '어떤 모습이 좋아요?', spec: '이렇게 만들까요?', build: G.buildErr ? '잠깐 멈췄어요' : '만드는 중', check: '원하는 대로 됐나요?' };
  // 접은 만드는 중 띠: 칸 몇 개 · 지금 만드는 칸 · 지난 시간
  const title = G.mini && G.step === 'build' && !G.buildErr ? `${titles.build} · ${liveMiniText()}` : titles[G.step] || '';
  const miniLabel = G.step === 'build' ? (G.mini ? '▴ 진행판 펼치기' : '▾ 접고 지켜보기') : G.mini ? '▴ 확인 목록 펼치기' : '▾ 접고 앱 보기';
  head.innerHTML = `${canBack ? '<button type="button" class="gd-icon-btn" data-gd="back" aria-label="뒤로">‹</button>' : '<span class="gd-icon-sp"></span>'}
    <b class="gd-title">🧭 ${esc(title)}</b>
    ${G.building ? '<span class="gd-icon-sp"></span>' : '<button type="button" class="gd-icon-btn" data-gd="close" aria-label="닫기">✕</button>'}
    ${docked() ? `<button type="button" class="gd-mini-btn" data-gd="mini" aria-expanded="${!G.mini}">${miniLabel}</button>` : ''}
    ${dots()}`;
  // 같은 단계를 다시 그릴 때(요청서 카드 글 고치기·빼기·옮기기)는 보던 자리를 지킨다. 예전에는 늘 맨 위로 튀어
  // 긴 요청서에서 고친 카드를 다시 찾아 내려가야 했다 (2026-12-14 시뮬레이션)
  const key = `${G.step}:${G.qi}${G.step === 'build' ? `:${G.buildErr ? 'err' : 'live'}` : ''}`;
  // 만드는 중 진행판은 뼈대를 한 번만 그리고 바뀐 곳만 고친다 (0.8초마다 통째로 다시 그리면 도는 표시·스크롤이 튐)
  if (key === lastRenderKey && G.step === 'build' && !G.buildErr && body.querySelector('.bl-live')) return paintBuild();
  const keep = key === lastRenderKey ? body.scrollTop : 0;
  lastRenderKey = key;
  const r = { kind: renderKind, tpl: renderTpl, tplv: renderTplView, q: renderQuestion, modules: renderModules, design: renderDesign, spec: renderSpec, build: renderBuild, check: renderCheck }[G.step];
  const out = r();
  body.innerHTML = out.body;
  body.scrollTop = keep;
  foot.innerHTML = out.foot || '';
  foot.hidden = !out.foot;
  if (G.step === 'spec') bindSortable(body);
  if (G.step === 'build' && !G.buildErr) paintBuild();
  queueDraft();
}
const docked = () => G.step === 'check' || G.step === 'build';
// 휴대폰처럼 좁은 화면에서는 만드는 동안 창이 미리보기를 거의 다 덮는다 → 처음엔 접은 띠로 시작해
// 미리보기 칸 위 표시(🔭)를 보며 기다리게 한다 (▴ 진행판 펼치기로 언제든 펼침)
const narrowScreen = () => typeof matchMedia === 'function' && matchMedia('(max-width: 899px)').matches;

function renderKind() {
  if (G.loading) {
    return { body: `<div class="gd-wait"><span class="gd-spin"></span><b>알맞은 질문을 고르는 중…</b><p>${G.oneLiner ? 'AI 가 적어 준 말을 읽고 질문을 만들고 있어요.' : ''}</p></div>` };
  }
  const k = kindOf(G.kind);
  return {
    body: `<p class="gd-lead">가까운 것을 하나 눌러 주세요. 코딩은 몰라도 돼요.</p>
      <div class="gd-kinds">${APP_KINDS.map((x) => `<button type="button" class="gd-kind ${x.id === G.kind ? 'on' : ''}" data-kind="${x.id}">
        <span class="gd-kind-ic">${x.icon}</span><b>${esc(x.title)}</b>${x.example ? `<small>${esc(x.example)}</small>` : '<small>한 줄로 적어 주면 AI 가 질문을 골라요</small>'}</button>`).join('')}</div>
      <label class="gd-field"><span>${G.kind === 'custom' ? '어떤 앱인지 한 줄로 적어 주세요' : '덧붙일 말 (안 적어도 돼요)'}</span>
        <textarea data-gd-in="oneLiner" rows="${G.oneLiner.length > 120 || G.oneLiner.includes('\n') ? 6 : 2}" maxlength="${ONE_LINER_MAX}" placeholder="${esc(G.kind === 'custom' ? '예) 작은 카페 주문과 재고 관리, 우리 집 가계부, 동호회 예약…' : k?.example || '')}">${esc(G.oneLiner)}</textarea>
        <small class="gd-count" ${G.oneLiner.length > 300 ? '' : 'hidden'}>${G.oneLiner.length} / ${ONE_LINER_MAX}자 · 길게 적어도 빠짐없이 요청서에 넘어가요</small></label>
      ${G.kind === 'custom' ? `<div class="gd-labhint" ${detectLab(G.oneLiner) ? '' : 'hidden'}><span>🧪 과학 실험 수업 앱 같아요. 측정·그래프·안전 점검에 맞춘 질문으로 물어볼까요?</span>
        <button type="button" class="gd-btn" data-gd="toLab">실험 수업으로</button></div>` : ''}
      ${G.kind === 'custom' ? `<div class="gd-ideas"><span>눌러서 채우기</span>${IDEA_EXAMPLES.map((x, i) => `<button type="button" class="gd-idea" data-idea="${i}">${x.icon} ${esc(x.label)}</button>`).join('')}</div>` : ''}`,
    foot: `<button type="button" class="gd-btn primary wide" data-gd="toQuestions" ${!G.kind || (G.kind === 'custom' && !G.oneLiner.trim()) ? 'disabled' : ''}>다음</button>`,
  };
}

// ───────────── 🧪 실험 틀 카드 ─────────────
function renderTpl() {
  if (G.loading) return renderKind();
  const guess = detectTemplate(G.oneLiner);
  const card = (t) => `<button type="button" class="gd-tpl ${t.id === G.template ? 'on' : ''}" data-tpl="${t.id}" aria-pressed="${t.id === G.template}">
      <span class="gd-tpl-top"><span class="gd-tpl-ic">${t.icon}</span>${guess?.id === t.id ? '<em>적어 준 말과 맞아요</em>' : ''}</span>
      <b>${esc(t.title)}</b><small>${esc(t.short)}</small>
      <span class="gd-tpl-shape">${shapeSvg(t, 132, 54)}<i>${esc(graphCaption(t).label)}</i></span>
    </button>`;
  return {
    body: `<p class="gd-lead">가까운 실험을 눌러 보세요. 표·그래프 모양·안전 점검이 그 실험에 맞게 미리 채워져서 <b>질문은 3개</b>만 남아요.</p>
      <div class="gd-tpls">${LAB_TEMPLATES.map(card).join('')}
        <button type="button" class="gd-tpl free ${G.template === '' && G.tplPicked ? 'on' : ''}" data-tpl="__free"><span class="gd-tpl-top"><span class="gd-tpl-ic">✏️</span></span><b>다른 실험</b><small>그래프 모양도 직접 골라요 (질문 4개)</small></button>
      </div>`,
  };
}

// 처음 적은 말에서 알아들은 것 (AI 없이 낱말로) — 틀 미리보기와 요청서에 ✓ 칩으로 보인다. spec 을 주면 요청서에 정말 들어갔는지도
function understoodHtml(spec = null) {
  const list = spec ? understoodInSpec(G.oneLiner, spec) : understood(G.oneLiner).map((u) => ({ ...u, ok: true }));
  if (!list.length) return '';
  const lost = list.filter((u) => !u.ok);
  const chips = `<div class="gd-got-chips">${list.map((u) => `<span class="gd-got-chip ${u.ok ? '' : 'off'}" title="${esc(u.into)}">${u.ok ? '✓' : '✕'} ${esc(u.icon)} ${esc(u.label)}</span>`).join('')}</div>`;
  // 요청서에서는 한 줄로 접어 둔다 (화면 카드가 아래로 밀리지 않게). 빠진 것이 있으면 펼쳐서 보여 준다
  if (spec) {
    return `<details class="gd-got" ${lost.length ? 'open' : ''}><summary><b>${lost.length ? `⚠️ 말씀하신 ${list.length}가지 가운데 ${lost.length}가지가 요청서에 빠져 있어요` : `✅ 말씀하신 ${list.length}가지를 알아듣고 요청서에 넣었어요`}</b></summary>
      ${chips}
      <small>${lost.length ? '✕ 표시가 빠진 것이에요. ‹ 뒤로 가서 그 보기를 다시 고르거나, 아래 “＋ 기능 더하기”로 넣을 수 있어요.' : '더 적으신 것은 아래 카드에서 확인하고, 만든 뒤에 대화로 더해도 돼요.'}</small>
    </details>`;
  }
  return `<div class="gd-got"><b>✅ 말씀하신 것 가운데 알아들은 것</b>
      ${chips}
      <small>나머지는 다음 질문에서 고르고, 더 적으신 것은 요청서에서 확인하거나 만든 뒤에 대화로 더할 수 있어요.</small>
    </div>`;
}

// 실험 틀 미리보기: 팝업이 아니라 길잡이 시트 안의 한 단계 (‹ 뒤로 = 다른 실험 보기)
function tplPreviewHtml(t0) {
  // 센서 장치(📶 블루투스)로 잰다고 했으면 준비물·안전 점검을 센서에 맞는 글로 (유리 온도계 기준 글이 나오지 않게)
  const sensor = labUsesSensor({ template: t0.id, oneLiner: G.oneLiner, answers: G.template === t0.id ? G.answers : labAnswersFor(G.oneLiner) });
  const t = templateFor(t0, { sensor });
  const cap = graphCaption(t);
  const li = (arr) => arr.map((x) => `<li>${esc(x)}</li>`).join('');
  return `<div class="gd-tplv">
      <h3 class="gd-tplv-name"><span>${t.icon}</span>${esc(t.title)}${sensor ? '<em>📶 센서 장치로 재기</em>' : ''}</h3>
      ${understoodHtml()}
      <div class="gd-tplv-graph">${shapeSvg(t, 240, 92)}<span><b>${esc(cap.label)}</b><small>${esc(cap.desc)}</small><small>${esc(t.graph.x)} → ${esc(t.graph.y)}</small></span></div>
      <p class="gd-tplv-goal">🎯 ${esc(t.goal)}</p>
      <div class="gd-tplv-sec"><b>📋 측정값 표</b><div class="gd-tplv-cols">${t.table.map((c) => `<span>${esc(c)}</span>`).join('')}</div></div>
      <details class="gd-tplv-sec" open><summary><b>🦺 안전 점검</b></summary><ul>${li(t.safety)}</ul></details>
      <details class="gd-tplv-sec"><summary><b>🪜 실험 순서</b></summary><ol>${li(t.steps)}</ol></details>
      <details class="gd-tplv-sec"><summary><b>🧰 준비물 · 변인</b></summary><ul>${li(t.materials.length ? [t.materials.join(', ')] : [])}<li>바꾼 것: ${esc(t.vars.change)}</li><li>잰 것: ${esc(t.vars.measure)}</li><li>같게 한 것: ${esc(t.vars.same)}</li></ul></details>
      ${t.theory ? `<p class="gd-tplv-goal">🎯 이론값: ${esc(t.theory.how)}</p>` : ''}
      <p class="gd-pop-sub">모두 나중에 요청서에서 고치거나 지울 수 있어요.</p>
    </div>`;
}

function renderTplView() {
  if (G.loading) return renderKind();
  const t = labTemplate(G.tplView);
  if (!t) { G.step = 'tpl'; return renderTpl(); }
  return {
    body: tplPreviewHtml(t),
    foot: '<button type="button" class="gd-btn ghost" data-gd="tplOther">다른 실험 보기</button><button type="button" class="gd-btn primary wide" data-gd="tplStart">이 실험으로 시작</button>',
  };
}

async function pickTemplate(id) {
  if (id === '__free') {
    // 틀이 없으면 무슨 실험인지 먼저 묻는다 (처음 화면에 적지 않았을 때만). 안 적어도 넘어갈 수 있다
    if ((G.oneLiner || '').trim().length < 6) {
      const r = await pop({ title: '어떤 실험인가요?', sub: '무엇을 바꾸며 무엇을 재는지 한두 줄로 적어 주세요. 요청서와 앱이 이 실험에 맞게 만들어져요.', input: { long: true, value: G.oneLiner || '', placeholder: '예) 중화 반응: 묽은 염산 20 mL 에 수산화 나트륨 수용액을 2 mL 씩 넣으며 온도 재기' }, okLabel: '다음', cancelLabel: '나중에 적을게요' });
      if (r?.ok && r.text) G.oneLiner = r.text.trim().slice(0, ONE_LINER_MAX);
    }
    G.template = '';
    G.tplPicked = true;
    G.answers = { ...labAnswersFor(G.oneLiner) };
    return loadQuestions();
  }
  if (!labTemplate(id)) return;
  G.tplView = id;
  G.step = 'tplv';
  render();
}

function startTemplate() {
  const t = labTemplate(G.tplView);
  if (!t) return;
  G.template = t.id;
  G.tplPicked = true;
  // 틀의 처음 값 + 적어 준 말에서 알아들은 것(센서 장치·AI 와 보고서 쓰기·전자칠판)
  G.answers = labStartAnswers(t.id, G.oneLiner, G.answers);
  G.design = null;
  return loadQuestions();
}

// 휴대폰·태블릿 센서·블루투스를 고르면: 학생에게 줄 때 https 주소가 필요하다는 것, 아이폰·아이패드는 블루투스가 안 된다는 것을 바로 알린다
function deviceNoticeHtml(where = 'question') {
  const list = deviceNotices(G.answers || {}, G.oneLiner);
  if (!list.length) return '';
  return `<div class="gd-dnote gd-devnote" data-where="${where}">${where === 'spec' ? '<b>학생에게 나눠 줄 때 알아 둘 점</b>' : ''}${list.map((n) => `<p>${esc(n.text)}</p>`).join('')}</div>`;
}

function renderQuestion() {
  const q = G.questions[G.qi];
  if (!q) return { body: '' };
  // 여러 개 고르는 질문은 추천을 미리 켜 둔다 (하나만 눌러 추천이 모두 빠지는 일이 없게)
  if (q.type === 'many' && !G.answers[q.id]) G.answers[q.id] = defaultFor(q, G.answers, G.kind);
  const sel = new Set(G.answers[q.id] || []);
  const many = q.type === 'many';
  return {
    body: `<div class="gd-qnum">${G.qi + 1} / ${G.questions.length}${G.source === 'ai' && G.qi === 0 ? ' · AI 가 고른 질문 포함' : ''}</div>
      <h3 class="gd-q">${esc(q.q)}</h3>
      <p class="gd-q-help">${many ? '추천을 미리 골라 두었어요. 더하거나 빼 주세요' : '하나만 골라 주세요'}</p>
      <div class="gd-chips">${q.options.map((o) => `<button type="button" class="gd-chip ${sel.has(o.id) ? 'on' : ''}" data-opt="${esc(o.id)}" aria-pressed="${sel.has(o.id)}">
        <span class="gd-ic">${esc(o.icon || '•')}</span><span class="gd-chip-t">${esc(o.label)}${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span>${sel.has(o.id) ? '<span class="gd-check">✓</span>' : ''}</button>`).join('')}
        <button type="button" class="gd-chip dk" data-opt="${DONT_KNOW.id}"><span class="gd-ic">${DONT_KNOW.icon}</span><span class="gd-chip-t">${DONT_KNOW.label}<small>${DONT_KNOW.desc}</small></span></button>
      </div>
      ${['measure', 'use', 'device'].includes(q.id) ? deviceNoticeHtml() : ''}
      <p class="gd-swipe-hint">옆으로 밀어서 넘길 수도 있어요</p>`,
    foot: many || sel.size ? `<button type="button" class="gd-btn primary wide" data-gd="next" ${many && !sel.size ? 'disabled' : ''}>다음</button>` : '',
  };
}

function renderModules() {
  const rec = new Set(G.recommended);
  const on = new Set(G.modules || []);
  const list = [...SKILLS].sort((a, b) => Number(rec.has(b.id)) - Number(rec.has(a.id)));
  return {
    body: `<p class="gd-lead">앱에 바로 끼워 넣을 수 있는 기능이에요. <b>추천</b>은 미리 골라 두었어요. 눌러서 더하거나 빼 주세요. 나중에 대화창에서 "AI 채팅 빼 줘"처럼 말해도 돼요.</p>
      <div class="gd-mods">${list.map((k) => `<button type="button" class="gd-mod ${on.has(k.id) ? 'on' : ''}" data-mod="${esc(k.id)}" aria-pressed="${on.has(k.id)}" title="${esc(k.desc || '')}">
        <span class="gd-mod-ic">${esc(k.icon)}</span>
        <span class="gd-mod-t"><b>${esc(k.title)}</b>${rec.has(k.id) ? '<em>추천</em>' : ''}<small>${esc(MODULE_SHORT[k.id] || shortDesc(k.desc))}</small></span>
        <span class="gd-mod-check">${on.has(k.id) ? '✓' : '＋'}</span>
      </button>`).join('')}</div>`,
    foot: `<span class="gd-foot-note">${on.size}개 넣기</span><button type="button" class="gd-btn primary wide" data-gd="toDesign">다음: 디자인</button>`,
  };
}

// 휴대폰 없이 컴퓨터·전자칠판에서 쓰는 앱이면 미리 그림도 넓은 화면 모양으로 (예전에는 늘 휴대폰 모양)
function bigScreenApp() {
  const dev = G.answers.device || [];
  const use = G.answers.use || [];
  if (dev.includes('phone') || use.includes('groupPhone')) return false;
  return dev.some((x) => x === 'tv' || x === 'pc') || use.some((x) => x === 'board' || x === 'teacher' || x === 'tablet');
}
function mockHtml(design, spec, wide = false) {
  const d = normalizeDesign(design);
  const t = designTokens(d);
  const style = Object.entries(t).map(([k, v]) => `${k}:${v}`).join(';');
  // 탭은 모든 화면을 보여 준다 (전자칠판 수업 화면·보고서 쓰기 화면이 빠져 보이지 않게). 선생님 화면에는 🧑‍🏫, 본보기 내용은 학생 첫 화면으로
  const all = (spec?.screens?.length ? spec.screens : [{ title: '첫 화면', items: [{ text: '기능 1' }, { text: '기능 2' }] }]).slice(0, 6);
  const teacherOf = (sc) => hiddenTeacherScreen(spec?.screens?.length ? spec : { screens: all }, sc);
  const first = Math.max(0, all.findIndex((s) => !teacherOf(s)));
  const screens = [all[first], ...all.filter((_, i) => i !== first)];
  const items = (screens[0].items || []).slice(0, 3);
  const tabs = all.map((s, i) => `<span class="${i === first ? 'on' : ''}">${teacherOf(s) ? '🧑‍🏫 ' : ''}${esc(s.title)}</span>`).join('');
  return `<div class="gd-mock nav-${d.nav}${wide ? ' wide' : ''}" style="${esc(style)}" ${wide ? 'title="컴퓨터·전자칠판 화면 모양"' : ''}>
    <div class="gd-mock-top">${esc(spec?.title || '내 앱')}</div>
    ${d.nav === 'top' ? `<div class="gd-mock-tabs">${tabs}</div>` : ''}
    <div class="gd-mock-mid">
      ${d.nav === 'side' ? `<div class="gd-mock-side">${tabs}</div>` : ''}
      <div class="gd-mock-main">
        <div class="gd-mock-card"><b>${esc(screens[0].title)}</b>
          ${items.map((it, i) => `<div class="gd-mock-row"><span>${esc(String(it.text).slice(0, 18))}</span><i class="${i === 0 ? 'p' : ''}">${i === 0 ? '저장' : '보기'}</i></div>`).join('')}
        </div>
        <div class="gd-mock-btn">＋ 새로 넣기</div>
      </div>
    </div>
    ${d.nav === 'bottom' ? `<div class="gd-mock-tabs bottom">${tabs}</div>` : ''}
  </div>`;
}

function renderDesign() {
  const d = normalizeDesign(G.design || {});
  const specForMock = G.spec || buildSpec({ kind: G.kind, template: G.kind === 'lab' ? G.template : '', oneLiner: G.oneLiner, answers: G.answers, questions: G.questions, design: d, title: ownName() || G.ai?.title, screens: G.ai?.screens, purpose: G.ai?.purpose });
  const row = (key, label, list, cell) => `<div class="gd-drow"><span class="gd-dlabel">${label}</span><div class="gd-dopts">${list.map((x) => `<button type="button" class="gd-dopt ${d[key] === x.id ? 'on' : ''}" data-design="${key}:${x.id}" aria-pressed="${d[key] === x.id}">${cell(x)}</button>`).join('')}</div></div>`;
  return {
    body: `<p class="gd-lead">${G.designOnly ? '고르면 바로 아래 그림이 바뀌어요. "바로 적용"을 누르면 앱에도 바로 바뀌어요(AI 없이).' : '눌러 보면 아래 그림이 바로 바뀌어요. 마음에 드는 걸로 골라 주세요.'}</p>
      <div class="gd-mock-wrap">${mockHtml(d, specForMock, bigScreenApp())}</div>
      ${specForMock.screens.length > 1 ? `<p class="gd-mock-screens"><b>${d.nav === 'one' ? `한 화면에 ${specForMock.screens.length}묶음` : `화면 ${specForMock.screens.length}개`}</b>${specForMock.screens.map((sc) => `<span>${hiddenTeacherScreen(specForMock, sc) ? '🧑‍🏫 ' : ''}${esc(sc.title)}</span>`).join('')}</p>` : ''}
      ${row('mood', '분위기', DESIGN_MOODS, (x) => `<span class="gd-sw" style="background:${x.tokens['--bg']};border-color:${x.tokens['--border']}"><i style="background:${x.tokens['--primary']}"></i></span>${esc(x.label)}`)}
      ${row('size', '글씨', DESIGN_SIZES, (x) => `<span class="gd-aa" style="font-size:${Math.round(x.px * 0.9)}px">가</span>${esc(x.label)}`)}
      ${specForMock.screens.some((sc) => hiddenTeacherScreen(specForMock, sc) || (sc.devices || []).includes('board')) ? '<p class="gd-dnote">📺 전자칠판에서 쓰는 화면은 큰 화면에 맞춰 저절로 아주 크게 보여요. 여기서 고르는 글씨는 <b>휴대폰·태블릿·노트북 화면</b>에 쓰여요.</p>' : ''}
      ${row('corner', '모서리', DESIGN_CORNERS, (x) => `<span class="gd-corner" style="border-radius:${Math.min(x.px, 12)}px"></span>${esc(x.label)}`)}
      ${row('nav', '화면 이동', DESIGN_NAVS, (x) => `<span class="gd-navic n-${x.id}"><i></i></span>${esc(x.label)}`)}`,
    foot: G.designOnly
      ? '<button type="button" class="gd-btn ghost" data-gd="backToCheck">닫기</button><button type="button" class="gd-btn primary wide" data-gd="applyDesign">🎨 바로 적용</button>'
      : '<button type="button" class="gd-btn primary wide" data-gd="toSpec">다음: 요청서 보기</button>',
  };
}

function renderSpec() {
  const s = G.spec;
  const total = s.screens.reduce((n, sc) => n + sc.items.length, 0);
  // 화면마다 누가·어떤 기기 (주인 요청 2026-12-16): 학생·선생님 화면이 함께 있을 때만 누가 쓰는지를 칩에 보인다
  const school = isSchoolSpec(s);
  const showWho = s.screens.length > 1;
  const hand = handoffOf(s.screens);
  return {
    body: `<p class="gd-lead">고른 내용을 쉬운 말 요청서로 정리했어요. 기능 카드를 <b>꾹 눌러 끌면</b> 순서나 화면을 옮길 수 있고, <b>누르면</b> 고치거나 뺄 수 있어요.</p>
      <button type="button" class="gd-spec-title" data-gd="renameApp"><span>앱 이름</span><b>${esc(s.title)}</b><i>✏️</i></button>
      ${s.oneLiner ? (s.oneLiner.length > 240
        ? `<details class="gd-quote"><summary>“${esc(s.oneLiner.slice(0, 200))}…” <small>(처음 적은 말 ${s.oneLiner.length}자 모두 보기)</small></summary><p>${esc(s.oneLiner)}</p></details>`
        : `<p class="gd-quote">“${esc(s.oneLiner)}”</p>`) : ''}
      ${understoodHtml(s)}
      ${G.missingBusy ? '<p class="gd-missing-wait"><span class="gd-spin"></span> 처음 적으신 말에서 빠진 것이 없는지 보는 중…</p>' : ''}
      ${G.missing?.length ? `<div class="gd-missing"><b>💡 처음 적으신 말에 있는데 요청서에 빠진 것 같아요</b>
        ${G.missing.map((m, i) => `<button type="button" class="gd-missing-item" data-gd="addMissing" data-i="${i}"><span>＋</span><span>${esc(m.text)}<small>${m.newScreen ? '새 화면 ' : ''}“${esc(m.screen)}”에</small></span></button>`).join('')}
        <div class="gd-missing-foot"><button type="button" class="gd-btn primary" data-gd="addMissingAll">모두 넣기</button><button type="button" class="gd-btn ghost" data-gd="dropMissing">괜찮아요</button></div></div>` : ''}
      <div class="gd-screens">${s.screens.map((sc, si) => `<div class="gd-screen" data-screen="${si}">
        <div class="gd-screen-head"><span class="gd-screen-no">${si + 1}</span><button type="button" class="gd-link" data-gd="renameScreen" data-si="${si}">${esc(sc.title)} ✏️</button>
          <span class="gd-sp"></span>
          ${si > 0 ? `<button type="button" class="gd-mini" data-gd="screenUp" data-si="${si}" aria-label="화면 위로">▲</button>` : ''}
          ${s.screens.length > 1 ? `<button type="button" class="gd-mini" data-gd="screenDel" data-si="${si}" aria-label="화면 빼기">🗑</button>` : ''}
        </div>
        ${screenChipHtml(sc, { school, showAudience: showWho, attrs: `data-gd="screenWho" data-si="${si}"` })}
        <div class="gd-items" data-si="${si}">${sc.items.map((it) => `<div class="gd-item" data-item="${esc(it.id)}" tabindex="0"><span class="gd-grip">⠿</span><span class="gd-item-t">${esc(it.text)}</span></div>`).join('') || '<p class="gd-empty">여기로 기능을 끌어 놓을 수 있어요</p>'}</div>
        <button type="button" class="gd-add" data-gd="addItem" data-si="${si}">＋ 기능 더하기</button>
      </div>`).join('')}</div>
      ${s.screens.length < 6 ? '<button type="button" class="gd-add screen" data-gd="addScreen">＋ 화면 더하기</button>' : ''}
      ${hand ? `<div class="gd-dnote sd-handoff"><p>📲 ${esc(hand.from.map((sc) => `“${sc.title}”`).join('·'))} 화면은 휴대폰에서, ${esc(hand.to.map((sc) => `“${sc.title}”`).join('·'))} 화면은 노트북·태블릿에서 써요. 휴대폰에서 ${isLabSpec(s) ? '잰 값' : '적은 자료'}은 ${s.skills.includes('classBoard') ? '📋 칠판에 모으기로 노트북·태블릿에 넘기고, 칠판이 연결되지 않으면 손으로 옮겨 적는 칸도 함께 만들어요' : '손으로 옮겨 적는 칸을 함께 만들어요 (📋 칠판에 모으기를 넣으면 단추 하나로 넘길 수 있어요)'}.</p></div>` : ''}
      ${deviceNoticeHtml('spec')}
      ${s.notes.length ? `<div class="gd-notes"><b>알아 둘 점</b>${s.notes.map((n, i) => `<div class="gd-note"><span>${esc(n)}</span><button type="button" class="gd-mini" data-gd="noteDel" data-i="${i}" aria-label="빼기">✕</button></div>`).join('')}</div>` : ''}
      <div class="gd-design-sum" data-gd="editDesign" role="button" tabindex="0">${mockHtml(s.design, s)}<span>🎨 디자인 다시 고르기</span></div>`,
    foot: `<button type="button" class="gd-quality-toggle ${qualityOn() ? 'on' : ''}" data-gd="toggleQuality" aria-pressed="${qualityOn()}" title="전문가 설계서를 먼저 쓰고, 다 만든 뒤 앱 전체를 보며 두 번 더 다듬어요. 시간이 2배쯤 걸려요.">${qualityOn() ? '☑' : '☐'} 꼼꼼하게<small>설계서·다듬기 · 시간 2배쯤</small></button><span class="gd-foot-note">${normalizeDesign(s.design).nav === 'one' && s.screens.length > 1 ? '한 화면에 모두' : `화면 ${s.screens.length}개`} · 기능 ${total}개</span><button type="button" class="gd-btn primary wide" data-gd="build">${G.missingBusy ? '빠진 것 확인 중… (기다리지 않고 만들기)' : '✨ 이대로 만들기'}</button>`,
  };
}

function renderBuild() {
  // ✨ 다듬다가 멈춘 것은 만들기와 다르다: "다시 해 보기"가 앱을 처음부터 새로 만들려 하던 것 → 돌아가기 · 다시 다듬기만
  if (G.buildErr && G.polishErr) {
    return {
      body: `<div class="gd-wait err"><b>😥 다듬다가 멈췄어요</b><p>${esc(G.buildErr)}</p><p>그때까지 고친 곳은 그대로 남아 있어요.</p></div>`,
      foot: `${/AI|연결|키|모델/.test(G.buildErr) ? '<button type="button" class="gd-btn" data-gd="openSettings">⚙️ AI 연결하기</button>' : ''}<button type="button" class="gd-btn ghost" data-gd="backToCheck">돌아가기</button><button type="button" class="gd-btn primary" data-gd="polish">✨ 다시 다듬기</button>`,
    };
  }
  if (G.buildErr) {
    // 칸을 만들다가 멈췄으면 처음부터 다시 하지 않고 남은 칸만 이어서 만들 수 있게
    const left = hooks.interrupted?.();
    // ⚙️ AI 연결하기에 다녀와 AI 가 연결됐으면(✓ 로 시작하는 글) 오류 모양 대신 다음에 누를 것을 알려 준다
    const fixed = G.buildErr.startsWith('✓');
    return {
      body: `<div class="gd-wait ${fixed ? '' : 'err'}"><b>${fixed ? '👍 이제 다시 해 볼 수 있어요' : '😥 만들다가 멈췄어요'}</b>${left ? `<p class="gd-left"><b>${esc(left.text)}</b> ${esc(left.keep)}</p>` : ''}<p>${esc(G.buildErr)}</p></div>`,
      // 단추 글이 두 줄로 꺾이지 않게: 작은 단추 줄 + 그 아래 큰 단추 (gd-pause-btns)
      foot: `<span class="gd-pause-btns">${!fixed && /AI|연결|키|모델/.test(G.buildErr) ? '<button type="button" class="gd-btn" data-gd="openSettings">⚙️ AI 연결하기</button>' : ''}<button type="button" class="gd-btn ghost" data-gd="backToSpec">요청서로</button>${left
        ? '<button type="button" class="gd-btn primary" data-gd="resumeBuild">▶ 멈춘 곳부터 이어서 만들기</button>'
        : '<button type="button" class="gd-btn primary" data-gd="build">다시 해 보기</button>'}</span>`,
    };
  }
  // 🔭 진행판: 지금 AI 가 하는 일 · 칸 지도 · 방금 한 일 (build-live-ui.js). 뼈대만 여기서, 채우기는 paintBuild
  return {
    body: liveBoardHtml(),
    foot: '<button type="button" class="gd-btn ghost wide" data-gd="abort">⏹ 그만 만들기</button>',
  };
}

// 진행판 채우기: 단계 글·단계 줄은 여기서(만들기 흐름의 진행 글), 칸·AI 소식은 build-live-ui.js 가
function paintBuild() {
  if (!sheet || G.step !== 'build' || G.buildErr) return;
  const p = hooks.progress?.() || {};
  // 끝난 단계 ✓ · 지금 단계 ● · 남은 단계 ○ — 단계는 뒤로 가지 않는다 (chatflow.js)
  const list = buildStageList({ label: p.label || G.stage || '', prevAt: G.stageAt || 0, quality: G.quality, polishing: G.polishing, current: p.current, total: p.total });
  G.stageAt = list.at;
  // 다듬기·점검 단계에서 칸을 다시 고칠 때 머리 글이 "제작 중 · 칸" 으로 돌아가 "만들기 끝" 과 어긋나던 것 (2026-12-14 시뮬레이션):
  // 지금 단계 이름을 앞에 붙인다
  const rawLabel = String(p.label || G.stage || '준비 중…').replace(/^\d\/\d\s*/, '');
  const li = buildStageIndex(rawLabel);
  let head = li >= 0 && li < list.at ? `${list.items[list.at].text.replace(/ · 칸.*$/, '')} · ${rawLabel.replace(/^(제작 중|만드는 중|만들기)\s*[·:]?\s*/, '')}` : rawLabel;
  // 칸 만들기 단계: 마지막에 시작한 칸 이름("제작 중 · 모아 보기")보다 몇 칸 됐는지가 맞다 (지금 만드는 칸은 아래 카드에)
  const c = buildLive.snapshot().counts;
  if (list.at === 3 && c.total) head = `칸을 하나씩 만드는 중이에요 (${c.done}/${c.total})`;
  if (G.mini) {
    const t = sheet.querySelector('.gd-title');
    const want = `🧭 만드는 중 · ${liveMiniText()}`;
    if (t && t.textContent !== want) t.textContent = want;
    return;
  }
  paintLiveBoard(sheet.querySelector('.gd-body'), { head, steps: list.items, at: list.at });
}

function renderCheck() {
  const s = G.spec;
  // 길잡이 요청서 없이 만든 앱(💬 대화로 만든 앱·가져온 앱): 👍👎 목록은 없지만 다듬기·찍어서 고치기는 여기서 할 수 있게
  // (2026-12-22: 대화로 만든 앱은 ✨ 한 번 더 다듬기에 갈 길이 없었다)
  if (!s && hooks.hasAnyCode?.()) {
    return {
      body: `${G.qualityHtml || ''}<p class="gd-lead">대화로 만든 앱이라 하나씩 확인할 목록은 없어요. 미리보기에서 직접 눌러 보고, 고치고 싶은 것은 아래 대화칸에 적거나 여기서 골라 주세요.</p>
      <div class="gd-check-tools">
        <button type="button" class="gd-tool" data-gd="pointFix"><span>🎯</span>찍어서 고치기</button>
        <button type="button" class="gd-tool" data-gd="polish"><span>✨</span>한 번 더 다듬기</button>
        <button type="button" class="gd-tool" data-gd="newGuide"><span>🧭</span>새로 만들기</button>
      </div>
      <p class="gd-foot-note">✨ 한 번 더 다듬기는 AI 가 앱 전체를 살펴보고 모자란 곳을 고쳐요. 몇 분 걸려요.</p>`,
      foot: '',
    };
  }
  if (!s) return { body: '<p class="gd-lead">아직 요청서가 없어요.</p>', foot: '<button type="button" class="gd-btn primary wide" data-gd="restart">🧭 처음부터 만들기</button>' };
  const down = s.screens.flatMap((sc) => sc.items).filter((it) => it.vote === 'down');
  const allItems = s.screens.flatMap((sc) => sc.items);
  const allUp = allItems.length > 0 && allItems.every((it) => it.vote === 'up');
  return {
    body: `${G.qualityHtml || ''}<p class="gd-lead">미리보기에서 직접 눌러 보고, <b>다른 것만 👎 달라요</b> 를 눌러 주세요. 👎 는 이유를 고르면 고치기 지시로 바꿔 드려요. 나머지는 누르지 않아도 돼요.</p>
      ${s.screens.flatMap((sc) => sc.items).some((it) => !it.vote) ? '<button type="button" class="gd-btn wide gd-allok" data-gd="allOk">👍 나머지는 전부 됐어요</button>' : ''}
      ${s.screens.map((sc) => `<div class="gd-cgroup"><b class="gd-cg-title">${esc(sc.title)}</b>${sc.items.map((it) => `<div class="gd-citem ${it.vote || ''}">
        <span class="gd-citem-t">${esc(it.text)}${it.vote === 'down' && it.reason ? `<small>${esc(FIX_REASONS.find((r) => r.id === it.reason)?.label || '')}${it.note ? ` — “${esc(it.note)}”` : ''}</small>` : ''}</span>
        <button type="button" class="gd-vote up ${it.vote === 'up' ? 'on' : ''}" data-vote="up" data-item="${esc(it.id)}" aria-label="됐어요">👍</button>
        <button type="button" class="gd-vote down ${it.vote === 'down' ? 'on' : ''}" data-vote="down" data-item="${esc(it.id)}" aria-label="달라요">👎</button>
      </div>`).join('')}</div>`).join('')}
      <div class="gd-check-tools">
        <button type="button" class="gd-tool" data-gd="designOnly"><span>🎨</span>디자인 바꾸기</button>
        <button type="button" class="gd-tool" data-gd="addFeature"><span>➕</span>기능 더하기</button>
        <button type="button" class="gd-tool" data-gd="removeExtra"><span>➖</span>안 시킨 것 빼기</button>
        <button type="button" class="gd-tool" data-gd="pointFix"><span>🎯</span>찍어서 고치기</button>
        <button type="button" class="gd-tool" data-gd="polish"><span>✨</span>한 번 더 다듬기</button>
        <button type="button" class="gd-tool" data-gd="restart"><span>🔄</span>처음부터</button>
      </div>`,
    // 모두 👍 이면 다음 할 일을 알려 준다 (예전에는 👍 로 바뀔 뿐 내보내기·나눠 주기 안내가 없었다 — 초보 선생님 흐름 검증 2026-12-22)
    foot: down.length
      ? `<button type="button" class="gd-btn primary wide" data-gd="sendFixes">🛠 달라요 ${down.length}개 고치기</button>`
      : allUp
        ? `<span class="gd-foot-note gd-next-note">🎉 모두 됐어요. 이제 학생에게 줄 차례예요.</span>
          <button type="button" class="gd-btn primary" data-gd="goExport">💾 파일로 내보내기</button>
          <button type="button" class="gd-btn" data-gd="goShare">📲 학생에게 나눠 주기</button>`
        : '<span class="gd-foot-note">👎 를 누른 항목이 있으면 한 번에 고쳐요</span>',
  };
}

// ───────────── 동작 ─────────────
function back() {
  if (G.step === 'q') {
    if (G.qi > 0) { G.qi--; return render(); }
    G.step = G.kind === 'lab' ? 'tpl' : 'kind';
    return render();
  }
  if (G.step === 'tpl') { G.step = 'kind'; return render(); }
  if (G.step === 'tplv') { G.step = 'tpl'; return render(); }
  // 질문이 없는 채로 요청서부터 이어서 연 경우(예전에 저장한 요청서): 질문을 새로 받아 처음 질문부터
  if (G.step === 'modules' && !G.questions.length) return G.kind === 'lab' && !G.template ? toTemplates() : loadQuestions();
  if (G.step === 'modules') { G.step = 'q'; G.qi = G.questions.length - 1; return render(); }
  if (G.step === 'design') { G.step = 'modules'; return render(); }
  if (G.step === 'spec') { G.step = 'design'; return render(); }
}

function nextQuestion() {
  const q = G.questions[G.qi];
  if (!q) return;
  if (!G.answers[q.id]?.length) G.answers[q.id] = defaultFor(q, G.answers, G.kind);
  if (G.qi < G.questions.length - 1) { G.qi++; return render(); }
  if (!G.design) G.design = suggestDesign(G.answers, G.kind);
  // 넣을 기능 추천: 앱 종류 + 고른 답 + 적어 준 말의 낱말. 사용자가 한 번 고친 뒤에는 그대로 둔다
  G.recommended = recommendModules({ kind: G.kind, answers: G.answers, questions: G.questions, kw: recommendSkills(G.oneLiner), known: SKILLS.map((k) => k.id) });
  if (!G.modulesTouched) G.modules = [...G.recommended];
  G.step = 'modules';
  render();
}

function toTemplates() {
  G.step = 'tpl';
  G.questions = [];
  // 적어 준 말이 틀과 맞으면 그 틀 미리보기 단계로 바로 간다 (한 번만 누르면 시작). 팝업을 겹쳐 띄우지 않고 같은 시트 안에서
  const guess = detectTemplate(G.oneLiner);
  if (guess && !G.tplPicked) return pickTemplate(guess.id);
  render();
}

async function loadQuestions() {
  G.loading = true;
  render();
  try {
    const r = await api('POST', '/api/guide/questions', { kind: G.kind, oneLiner: G.oneLiner, template: G.kind === 'lab' ? G.template : '' });
    G.questions = r.questions || [];
    G.source = r.source;
    G.ai = r.source === 'ai' ? { title: r.title, purpose: r.purpose, screens: r.screens } : null;
    if (r.note) toast(r.note);
  } catch (e) {
    toast(e.message, true);
    G.loading = false;
    return render();
  }
  G.loading = false;
  // 이미 고른 답은 남기고, 없어진 질문의 답만 버린다
  const ids = new Set(G.questions.map((q) => q.id));
  for (const k of Object.keys(G.answers)) if (!ids.has(k)) delete G.answers[k];
  // 적어 준 말에 기기(전자칠판·노트북·휴대폰)가 있으면 그 답을 미리 고른다 (아직 안 고른 질문만)
  for (const [k, v] of Object.entries(commonAnswersFor(G.oneLiner))) if (ids.has(k) && !G.answers[k]?.length) G.answers[k] = v;
  G.qi = 0;
  G.step = 'q';
  render();
}

function ensureSpec() {
  const sig = answersSig();
  if (G.spec && G.specSig === sig) {
    G.spec.design = normalizeDesign(G.design);
    if (G.modules) applyModulesToSpec(G.spec, G.modules);
    return;
  }
  G.spec = buildSpec({ kind: G.kind, template: G.kind === 'lab' ? G.template : '', oneLiner: G.oneLiner, answers: G.answers, questions: G.questions, design: G.design, title: ownName() || G.ai?.title, screens: G.ai?.screens, purpose: G.ai?.purpose });
  if (G.modules) applyModulesToSpec(G.spec, G.modules);
  G.specSig = sig;
}

// 처음 적은 말이 길면(기능을 여럿 적었으면) 요청서에 빠진 것을 AI 가 찾아 "넣을까요?" 로 보여 준다. 같은 말·같은 요청서로는 한 번만
async function findMissing() {
  const line = (G.oneLiner || '').trim();
  if (line.length < 30 || !G.spec || G.missingFor === G.specSig) return;
  G.missingFor = G.specSig;
  G.missing = [];
  G.missingBusy = true;
  render();
  try {
    const r = await api('POST', '/api/guide/missing', { oneLiner: line, spec: G.spec });
    G.missing = r.missing || [];
  } catch { G.missing = []; }
  G.missingBusy = false;
  if (G.step === 'spec') render();
}

// 요청서 단계에서는 "요청서를 손보는 중"이라는 것(draft)도 한 번에 보낸다 — 서버가 손보는 중인 요청서를 앱 화면에 맞추지 않게 (server.js syncSheetScreens)
const saveSpec = () => {
  const d = draftOf();
  if (!d) return api('PUT', '/api/guide', { spec: G.spec }).catch(() => {});
  clearTimeout(draftTimer);
  draftSent = JSON.stringify(d);
  G.saved = { ...(G.saved || {}), draft: d, spec: G.spec };
  return api('PUT', '/api/guide', { spec: G.spec, draft: d }).catch(() => { draftSent = ''; });
};

// ───────────── 고르던 것 저장 · 이어서 하기 ─────────────
// 길잡이에서 고르던 것(종류·틀·답·넣을 기능·디자인·어느 단계)을 요청서와 함께 이 앱에 남긴다 (.sessions/guide.json 의 draft).
// 새로 고치거나 제작기를 다시 켜도 빈 앱의 시작 카드에서 "▶ 이어서 하기"로 그 자리에 돌아온다.
// (2026-12-22~23 검증: 요청서까지 간 뒤 새로 고치면 처음부터였고, 다시 고르면 손본 요청서가 새로 만들어져 사라졌다)
let draftTimer = null;
let draftSent = '';
function draftOf() {
  const step = G.step === 'tplv' ? 'tpl' : G.step;
  if (!DRAFT_STEPS.includes(step) || !G.kind || G.designOnly || G.building) return null;
  const bank = new Set(withAiQuestions(G.kind, []).map((q) => q.id));
  return normalizeGuideDraft({
    step, kind: G.kind, template: G.template, tplPicked: G.tplPicked, oneLiner: G.oneLiner, qi: G.qi, answers: G.answers,
    source: G.source === 'ai' ? 'ai' : 'bank',
    ai: G.source === 'ai' ? { title: G.ai?.title, purpose: G.ai?.purpose, screens: G.ai?.screens || [], questions: G.questions.filter((q) => !bank.has(q.id)) } : null,
    design: G.design, modules: G.modules, modulesTouched: G.modulesTouched,
    specFresh: Boolean(G.spec && G.specSig === answersSig()),
  });
}
function queueDraft() {
  const d = draftOf();
  if (!d) return;
  const text = JSON.stringify(d);
  if (text === draftSent) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    draftSent = text;
    G.saved = { ...(G.saved || {}), draft: d, ...(G.spec ? { spec: G.spec } : {}) };
    api('PUT', '/api/guide', { draft: d }).catch(() => { draftSent = ''; });
  }, 500);
}
// 저장해 둔 것(GET /api/guide 의 답)을 길잡이 상태로 되살린다 → 되살렸으면 true
function restoreSaved(st) {
  const d = normalizeGuideDraft(st?.draft);
  const spec = st?.spec?.screens?.some((sc) => sc.items?.length) ? normalizeSpec(st.spec) : null;
  if (!d && !spec) return false;
  if (d) {
    Object.assign(G, {
      kind: d.kind, template: d.template || '', tplPicked: d.tplPicked, oneLiner: d.oneLiner, answers: d.answers, source: d.source,
      ai: d.ai ? { title: d.ai.title, purpose: d.ai.purpose, screens: d.ai.screens?.length ? d.ai.screens : null } : null,
      questions: draftQuestions(d), design: d.design || (spec ? { ...spec.design } : null), modules: d.modules || null, modulesTouched: d.modulesTouched,
      designOnly: false, fresh: true,
    });
    G.qi = Math.min(d.qi, Math.max(0, G.questions.length - 1));
    // 요청서는 고르던 것과 같은 종류일 때만 되살린다 (다른 종류를 새로 고르던 중이면 옛 요청서는 쓰지 않음)
    G.spec = spec && spec.kind === d.kind ? spec : null;
    G.specSig = d.specFresh && G.spec ? answersSig() : '';
    let step = d.step;
    if (step === 'spec' && !G.spec) step = 'design';
    if (step === 'q' && !G.questions.length) step = d.kind === 'lab' ? 'tpl' : 'kind';
    if (step === 'design' && !G.design) G.design = suggestDesign(G.answers, G.kind);
    if (['modules', 'design', 'spec'].includes(step)) {
      G.recommended = recommendModules({ kind: G.kind, answers: G.answers, questions: G.questions, kw: recommendSkills(G.oneLiner), known: SKILLS.map((k) => k.id) });
      if (!G.modules) G.modules = [...G.recommended];
    }
    G.step = step;
    // 이어서 연 요청서에는 "빠진 것 찾기"(AI) 를 다시 돌리지 않는다 — 다시 열기만 했는데 AI 를 쓰지 않게
    if (step === 'spec') G.missingFor = G.specSig;
  } else {
    // 고르던 것 없이 요청서만 남은 앱(예전 판에서 저장): 요청서 단계부터. 넣을 기능·디자인은 요청서의 것
    Object.assign(G, {
      kind: spec.kind, template: spec.template || '', tplPicked: Boolean(spec.template), oneLiner: spec.oneLiner, answers: {}, questions: [], qi: 0, ai: null, source: '',
      spec, design: { ...spec.design }, modules: [...spec.skills], modulesTouched: true, designOnly: false, fresh: true, step: 'spec',
    });
    G.specSig = answersSig();
    G.missingFor = G.specSig;
  }
  draftSent = JSON.stringify(draftOf() || '');
  return true;
}
async function resumeSaved() {
  ensureSheet();
  const st = await api('GET', '/api/guide').catch(() => ({}));
  G.aiReady = Boolean(st.aiReady);
  G.saved = { spec: st.spec || null, draft: st.draft || null };
  if (!restoreSaved(st)) return openGuide();
  G.buildErr = '';
  openSheet();
}
// 시작 카드에 보일 "이어서 하기" 한 줄 → { title, sub } 또는 null
function savedLine() {
  const d = normalizeGuideDraft(G.saved?.draft);
  const spec = G.saved?.spec?.screens?.some((sc) => sc.items?.length) ? G.saved.spec : null;
  if (!d && !spec) return null;
  const kind = kindOf(d?.kind || spec?.kind);
  const tpl = labTemplate(d?.template || spec?.template || '');
  const what = [kind ? `${kind.icon} ${kind.title}` : '', tpl ? `${tpl.icon} ${tpl.title}` : ''].filter(Boolean).join(' · ');
  const sheetReady = spec && (!d || (d.step === 'spec' && d.kind === spec.kind));
  if (sheetReady) {
    const n = spec.screens.reduce((sum, sc) => sum + sc.items.length, 0);
    return { title: `「${spec.title}」 요청서가 손본 그대로 남아 있어요`, sub: `${what ? `${what} · ` : ''}화면 ${spec.screens.length}개 · 기능 ${n}개` };
  }
  const where = { tpl: '실험 고르기', q: '질문에 답하기', modules: '넣을 기능 고르기', design: '디자인 고르기', spec: '요청서 보기' }[d.step] || '';
  return { title: '고르던 것이 남아 있어요', sub: `${what}${where ? ` · ${where}까지 했어요` : ''}` };
}
function paintResume(card) {
  const box = card?.querySelector('.gd-resume');
  if (!box) return;
  // 길잡이 창이 열려 있는 동안에는 보이지 않는다 (같은 요청서로 가는 입구가 한 화면에 둘이 되지 않게 — 멈춘 창의 "요청서로"와 겹침)
  const line = sheet && !sheet.hidden ? null : savedLine();
  box.hidden = !line;
  if (line) box.innerHTML = `<span class="gd-resume-ic">📝</span><span class="gd-resume-text"><b>${esc(line.title)}</b><small>${esc(line.sub)}</small></span><button type="button" class="btn primary" data-start-resume>▶ 이어서 하기</button>`;
}
async function loadSaved() {
  const st = await api('GET', '/api/guide').catch(() => null);
  if (!st) return;
  G.saved = { spec: st.spec || null, draft: st.draft || null };
  updateStartCard();
}
const findItem = (id) => {
  for (const sc of G.spec?.screens || []) {
    const i = sc.items.findIndex((it) => it.id === id);
    if (i >= 0) return { sc, i, it: sc.items[i] };
  }
  return null;
};

async function startBuild() {
  if (hooks.hasRegions?.()) {
    const ok = await pop({ title: '지금 화면을 새로 만들까요?', sub: '지금 있는 화면은 백업해 두고(↩ 되돌리기로 돌아갈 수 있어요) 요청서대로 새로 만들어요.', options: [{ icon: '✨', label: '네, 새로 만들어요' }] });
    if (!ok || ok.index !== 0) return;
  }
  G.step = 'build';
  G.building = true;
  G.buildErr = '';
  G.polishErr = false;
  // 새 배치를 반영하면 서버가 "고르던 것"을 지운다 (apply-layout) → 멈춘 뒤 요청서로 돌아가면 다시 저장하게
  clearTimeout(draftTimer);
  draftSent = '';
  if (G.saved) G.saved = { ...G.saved, draft: null };
  G.stageAt = 0;
  G.polishing = false;
  G.stage = '요청서를 저장하는 중…';
  G.mini = narrowScreen();
  buildLive.begin({ title: '앱 만들기' });
  render();
  clearInterval(progTimer);
  progTimer = setInterval(() => G.step === 'build' && !G.buildErr && render(), 800);
  try {
    const st = await api('GET', '/api/guide');
    // aiHint: 까닭을 알 때(구독 CLI 에 로그인이 안 됨)는 그 안내를 그대로
    if (!st.aiReady) throw new Error(`${st.aiHint || 'AI 가 연결되어 있지 않아요. 아래 [⚙️ AI 연결하기]에서 AI 를 연결한 뒤 "다시 해 보기"를 눌러 주세요.'} 요청서는 저장해 두었어요.`);
    const r = await api('POST', '/api/guide/apply', { spec: G.spec });
    G.spec = r.spec;
    G.stage = '화면을 설계하는 중…';
    G.quality = qualityOn();
    await hooks.build(r.workload, (label) => { G.stage = label; }, { quality: G.quality });
    G.building = false;
    clearInterval(progTimer);
    buildLive.end({ ok: true });
    G.step = 'check';
    G.mini = false; // 접어 두고 지켜봤어도, 다 만들면 "원하는 대로 됐나요?" 를 펼쳐 보여 준다
    await refreshQuality();
    render();
    toast(hooks.checking?.() ? '✨ 다 만들었어요! 고친 곳을 한 번 더 확인하는 중이에요 — 끝나면 대화칸에 알려 드려요. 그동안 미리보기를 눌러 봐도 돼요' : '✨ 다 만들었어요! 미리보기에서 눌러 보고 원하는 대로 됐는지 알려 주세요');
  } catch (e) {
    clearInterval(progTimer);
    G.building = false;
    G.buildErr = e.name === 'AbortError' ? '그만 만들기를 눌러 멈췄어요.' : e.message;
    G.mini = false;
    buildLive.end({ ok: false, aborted: e.name === 'AbortError', error: e.message });
    // 진행 목록이 오류 글로 바뀌기만 해서, 다른 곳을 보던 선생님이 한참 뒤에 알던 것: 알림도 함께 띄운다
    // 알림은 창에 실제로 있는 단추 이름으로 (한 칸도 못 만들었으면 "다시 해 보기", 만들던 칸이 있으면 "멈춘 곳부터 이어서 만들기")
    if (e.name !== 'AbortError') toast(hooks.interrupted?.() ? '😥 만들다가 멈췄어요. 길잡이 창의 "▶ 멈춘 곳부터 이어서 만들기"로 계속할 수 있어요' : '😥 만들지 못하고 멈췄어요. 길잡이 창에서 까닭을 보고 "다시 해 보기"를 눌러 주세요', true);
    render();
  }
}

// ✨ 다듬기 결과 카드 (설계서 몇 개 됐는지·점수)
async function refreshQuality() {
  G.qualityHtml = qualitySummaryHtml(await api('GET', '/api/quality').catch(() => null), { done: true });
}

// ✨ 한 번 더 다듬기: 앱 전체를 보는 검토 → 고치기 → 다시 살펴보기 (길잡이 "만드는 중" 화면에서 진행)
async function startPolish() {
  if (!hooks.polish || G.building) return;
  G.step = 'build';
  G.building = true;
  G.polishing = true;
  G.buildErr = '';
  G.polishErr = false;
  G.stageAt = 5;
  G.stage = '🔍 앱 전체를 살펴보는 중…';
  G.mini = narrowScreen();
  buildLive.begin({ title: '한 번 더 다듬기' });
  render();
  clearInterval(progTimer);
  progTimer = setInterval(() => G.step === 'build' && !G.buildErr && render(), 800);
  try {
    await hooks.polish((label) => { G.stage = label; });
    G.step = 'check';
    await refreshQuality();
    buildLive.end({ ok: true });
    toast('✨ 다듬었어요. 미리보기에서 확인해 보세요');
  } catch (e) {
    G.buildErr = e.name === 'AbortError' ? '그만 만들기를 눌러 멈췄어요.' : e.message;
    G.polishErr = true;
    buildLive.end({ ok: false, aborted: e.name === 'AbortError', error: e.message });
  }
  clearInterval(progTimer);
  G.building = false;
  G.polishing = false;
  G.mini = false;
  render();
}

// ▶ 멈춘 곳부터 이어서 만들기: 같은 "만드는 중" 화면에서 남은 칸만 만들고 점검까지 (run 은 editor.js 가 줌)
// opts: { stage: 만드는 동안 보일 글, done: 다 만든 뒤 알림, stageAt: 진행 단계 줄의 시작 칸, closeAfter: 끝나면 확인 목록 대신 닫기 }
// (＋ 새 앱의 칸 모양 그대로 채우기 · 💬 대화로 잡은 배치로 만들기도 이 창을 씁니다)
export async function guideResume(run, opts = {}) {
  if (G.building) return;
  ensureSheet();
  if (!G.spec) {
    const st = await api('GET', '/api/guide').catch(() => ({}));
    if (st.spec) G.spec = normalizeSpec(st.spec);
  }
  G.step = 'build';
  G.building = true;
  G.polishing = false;
  G.buildErr = '';
  G.polishErr = false;
  G.stageAt = opts.stageAt ?? 3;
  G.stage = opts.stage || '멈춘 곳부터 이어서 만드는 중…';
  G.mini = narrowScreen();
  buildLive.begin({ title: opts.stage || '이어서 만들기' });
  if (sheet.hidden) openSheet(); else render();
  clearInterval(progTimer);
  progTimer = setInterval(() => G.step === 'build' && !G.buildErr && render(), 800);
  try {
    await run();
    G.building = false;
    clearInterval(progTimer);
    buildLive.end({ ok: true });
    G.mini = false;
    // closeAfter: 길잡이 요청서와 상관없는 만들기(💬 대화로 잡은 배치로 만들기)는 다 만들면 진행판만 닫는다
    // (단계를 '만드는 중'으로 둔 채 닫으면, 다음에 길잡이를 열 때 끝난 "만드는 중" 화면이 다시 떴다 — 뒤로·그만 만들기도 듣지 않았음)
    if (!G.spec || opts.closeAfter) { G.step = 'check'; closeSheet(); return toast(opts.done || '✨ 남은 칸을 다 만들었어요! 미리보기에서 눌러 보세요'); }
    G.step = 'check';
    await refreshQuality();
    render();
    toast(hooks.checking?.() ? '✨ 다 만들었어요! 고친 곳을 한 번 더 확인하는 중이에요 — 끝나면 대화칸에 알려 드려요. 그동안 미리보기를 눌러 봐도 돼요' : '✨ 다 만들었어요! 미리보기에서 눌러 보고 원하는 대로 됐는지 알려 주세요');
  } catch (e) {
    clearInterval(progTimer);
    G.building = false;
    G.buildErr = e.name === 'AbortError' ? '그만 만들기를 눌러 멈췄어요.' : e.message;
    G.mini = false;
    buildLive.end({ ok: false, aborted: e.name === 'AbortError', error: e.message });
    if (e.name !== 'AbortError') toast('😥 또 멈췄어요. 길잡이 창에서 까닭을 보고 다시 이어서 만들 수 있어요', true);
    render();
  }
}

async function onClick(ev) {
  const idea = ev.target.closest('[data-idea]');
  if (idea) {
    G.oneLiner = IDEA_EXAMPLES[Number(idea.dataset.idea)]?.text || G.oneLiner;
    render();
    const ta = sheet.querySelector('[data-gd-in="oneLiner"]');
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    return;
  }
  const tb = ev.target.closest('[data-tpl]');
  if (tb && !ev.target.closest('.gd-pop')) return pickTemplate(tb.dataset.tpl);
  // 🔭 진행판의 칸 알약: 미리보기에서 그 칸을 보여 준다 (만드는 동안 화면을 따라가는 것은 잠시 멈춤)
  const lp = ev.target.closest('[data-live-region]');
  if (lp) {
    noteManualScreen();
    return hooks.showRegion?.(lp.dataset.liveRegion, lp.dataset.liveScreen || '');
  }
  const b = ev.target.closest('[data-gd], [data-kind], [data-opt], [data-mod], [data-design], [data-vote], [data-item]');
  if (!b || ev.target.closest('.gd-pop')) return;
  if (b.dataset.item && !b.dataset.vote) return itemMenu(b.dataset.item);
  if (b.dataset.kind) {
    G.kind = b.dataset.kind;
    render();
    if (G.kind === 'custom') sheet.querySelector('[data-gd-in="oneLiner"]')?.focus();
    return;
  }
  if (b.dataset.opt) {
    const q = G.questions[G.qi];
    if (!q) return;
    if (b.dataset.opt === DONT_KNOW.id) {
      G.answers[q.id] = defaultFor(q, G.answers, G.kind);
      return setTimeout(nextQuestion, 120);
    }
    const cur = new Set(G.answers[q.id] || []);
    if (q.type === 'many') {
      if (cur.has(b.dataset.opt)) cur.delete(b.dataset.opt);
      else cur.add(b.dataset.opt);
      G.answers[q.id] = [...cur];
      return render();
    }
    G.answers[q.id] = [b.dataset.opt];
    render();
    return setTimeout(nextQuestion, 220);
  }
  if (b.dataset.mod) {
    const set = new Set(G.modules || []);
    if (set.has(b.dataset.mod)) set.delete(b.dataset.mod);
    else set.add(b.dataset.mod);
    G.modules = [...set];
    G.modulesTouched = true;
    return render();
  }
  if (b.dataset.design) {
    const [k, v] = b.dataset.design.split(':');
    G.design = { ...normalizeDesign(G.design || {}), [k]: v };
    if (G.spec) G.spec.design = normalizeDesign(G.design);
    return render();
  }
  if (b.dataset.vote) {
    const f = findItem(b.dataset.item);
    if (!f) return;
    // 👎 이유를 고른 뒤에도 보던 자리 그대로 (예전에는 누를 때마다 확인 목록이 맨 위로 돌아갔다 — 2026-12-15 앱 5개 시뮬)
    const bodyEl = sheet.querySelector('.gd-body');
    const y = bodyEl?.scrollTop || 0;
    const keepPlace = () => {
      if (!bodyEl) return;
      bodyEl.scrollTop = y;
      requestAnimationFrame(() => { bodyEl.scrollTop = y; bodyEl.querySelector(`[data-item="${CSS.escape(f.it.id)}"]`)?.closest('.gd-citem')?.scrollIntoView({ block: 'nearest' }); });
    };
    if (b.dataset.vote === 'up') {
      f.it.vote = f.it.vote === 'up' ? undefined : 'up';
      delete f.it.fix;
      delete f.it.reason;
    } else {
      if (f.it.vote === 'down') { f.it.vote = undefined; delete f.it.fix; delete f.it.reason; delete f.it.note; }
      else {
        const r = await pop({ title: '어떻게 달라요?', sub: `“${f.it.text}”`, options: FIX_REASONS.map((x) => ({ icon: x.icon, label: x.label })), input: { placeholder: '무엇이 다른지 한 줄로 적어도 돼요 (안 적어도 돼요)', first: true, firstNote: '아래에서 가장 가까운 이유를 누르면, 위에 적은 말과 함께 고치기 지시로 바꿔요.' } });
        if (!r || r.index === undefined) return;
        const reason = FIX_REASONS[r.index];
        f.it.vote = 'down';
        f.it.reason = reason.id;
        f.it.note = String(r.text || '').trim().slice(0, 300);
        f.it.fix = fixPromptFor(f.it.text, reason.id, r.text);
      }
    }
    if (f.it.vote !== 'down') delete f.it.note;
    saveSpec();
    render();
    return keepPlace();
  }
  const a = b.dataset.gd;
  if (a === 'allOk' && G.spec) {
    for (const sc of G.spec.screens) for (const it of sc.items) if (!it.vote) it.vote = 'up';
    saveSpec();
    return render();
  }
  if (a === 'close') return G.building ? null : closeSheet();
  if (a === 'back') return back();
  if (a === 'toQuestions') {
    // 🧪 실험 수업 카드를 바로 누르고 "심장박동"·"센서" 같은 말을 덧붙였을 때도 알맞은 측정 방법을 미리 골라 둔다
    // 🧪 실험 수업은 먼저 실험 틀 카드를 고른다 (표·그래프·안전 점검이 미리 채워져 질문이 3개로 줄어요)
    if (G.kind === 'lab') return toTemplates();
    return loadQuestions();
  }
  if (a === 'toLab') { G.kind = 'lab'; return toTemplates(); }
  if (a === 'tplOther') { G.step = 'tpl'; return render(); }
  if (a === 'tplStart') return startTemplate();
  if (a === 'next') return nextQuestion();
  if (a === 'toDesign') { G.step = 'design'; return render(); }
  if (a === 'toSpec') { ensureSpec(); G.step = 'spec'; saveSpec(); render(); return findMissing(); }
  if (a === 'addMissing' || a === 'addMissingAll') {
    const picked = a === 'addMissingAll' ? G.missing.splice(0) : G.missing.splice(Number(b.dataset.i), 1);
    addMissingToSpec(G.spec, picked);
    saveSpec();
    return render();
  }
  if (a === 'dropMissing') { G.missing = []; return render(); }
  if (a === 'editDesign') { G.step = 'design'; return render(); }
  if (a === 'build') return startBuild();
  if (a === 'toggleQuality') { setQualityOn(!qualityOn()); return render(); }
  if (a === 'polish') return startPolish();
  if (a === 'abort') { hooks.abort?.(); return; }
  if (a === 'mini') { G.mini = !G.mini; render(); return hooks.onSheet?.(); }
  if (a === 'liveCode') { setLiveCodeOn(!liveCodeOn()); return render(); }
  if (a === 'resumeBuild') return hooks.resume?.();
  if (a === 'openSettings') { G.fromPause = true; closeSheet(); return $('#btnSettings')?.click(); } // 설정 창을 닫으면 이 멈춘 창으로 돌아온다 (backFromSettings)
  if (a === 'backToSpec') { G.step = 'spec'; G.buildErr = ''; return render(); }
  if (a === 'renameApp') {
    const r = await pop({ title: '앱 이름', input: { value: G.spec.title, placeholder: '예) 우리 반 출결부' }, okLabel: '바꾸기' });
    if (r?.ok && r.text) { G.spec.title = r.text.slice(0, 40); saveSpec(); render(); }
    return;
  }
  const si = Number(b.dataset.si);
  if (a === 'renameScreen') {
    const r = await pop({ title: '화면 이름', input: { value: G.spec.screens[si].title }, okLabel: '바꾸기' });
    if (r?.ok && r.text) { G.spec.screens[si].title = r.text.slice(0, 30); saveSpec(); render(); }
    return;
  }
  if (a === 'screenUp' && si > 0) {
    const s = G.spec.screens;
    [s[si - 1], s[si]] = [s[si], s[si - 1]];
    saveSpec();
    return render();
  }
  if (a === 'screenDel') {
    const sc = G.spec.screens[si];
    // 화면을 빼면 기능을 늘 첫 화면으로 옮기기만 해서, 필요 없는 화면의 기능을 하나씩 다시 지워야 했다 → 옮길지 함께 뺄지 고르기 (2026-12-15 앱 5개 시뮬)
    const target = G.spec.screens.find((x, i) => i !== si) || G.spec.screens[0];
    const r = await pop({
      title: `"${sc.title}" 화면을 뺄까요?`,
      sub: sc.items.length ? `이 화면에 기능이 ${sc.items.length}개 있어요.` : '',
      options: sc.items.length
        ? [{ icon: '🗑', label: '기능도 함께 빼기', desc: sc.items.slice(0, 3).map((it) => it.text.slice(0, 24)).join(' · '), danger: true },
          { icon: '↪', label: `기능은 "${target.title}" 화면으로 옮기기` }]
        : [{ icon: '🗑', label: '빼기', danger: true }],
    });
    if (r?.index !== 0 && r?.index !== 1) return;
    G.spec.screens.splice(si, 1);
    if (r.index === 1) target.items.push(...sc.items);
    saveSpec();
    return render();
  }
  if (a === 'addItem') return addItemTo(si);
  if (a === 'addScreen') {
    const r = await pop({ title: '새 화면 이름', input: { placeholder: '예) 설정' }, okLabel: '더하기' });
    if (r?.ok && r.text) { G.spec.screens.push({ id: `s${Date.now().toString(36)}`, title: r.text.slice(0, 30), ...guessScreenPlan(G.spec.screens, r.text), items: [] }); saveSpec(); render(); }
    return;
  }
  // 화면마다 누가·어떤 기기: 가운데 팝업에서 고르기 → 그 기기 크기에 맞춰 만들고 그 크기에서만 점검
  if (a === 'screenWho') {
    const sc = G.spec.screens[si];
    if (!sc) return;
    const multi = G.spec.screens.length > 1;
    const school = isSchoolSpec(G.spec);
    const r = await pop({ title: `“${sc.title}” 화면`, html: pickerHtml({ audience: sc.audience === 'teacher' ? 'teacher' : 'student', devices: sc.devices || [], showAudience: multi, school }), okLabel: '바꾸기', read: (box) => readPicker(box) });
    if (!r?.ok || !r.value) return;
    const v = r.value;
    if (multi && v.audience) {
      // 학생(쓰는 사람)이 볼 화면이 하나는 있어야 한다 (모두 선생님 화면이면 잠글 까닭이 없음)
      if (v.audience === 'teacher' && !G.spec.screens.some((x) => x !== sc && x.audience !== 'teacher')) toast(school ? '학생이 볼 화면이 하나는 있어야 해요. 다른 화면을 먼저 학생 화면으로 바꿔 주세요' : '쓰는 사람이 볼 화면이 하나는 있어야 해요', true);
      else sc.audience = v.audience;
    }
    const devs = normalizeDevices(v.devices);
    if (devs.length) sc.devices = devs; else delete sc.devices;
    saveSpec();
    return render();
  }
  if (a === 'noteDel') { G.spec.notes.splice(Number(b.dataset.i), 1); saveSpec(); return render(); }
  // 만든 뒤
  if (a === 'designOnly') { G.designOnly = true; G.design = { ...G.spec.design }; G.step = 'design'; return render(); }
  if (a === 'backToCheck') { G.designOnly = false; G.buildErr = ''; G.polishErr = false; G.step = 'check'; return render(); }
  if (a === 'applyDesign') {
    G.spec.design = normalizeDesign(G.design);
    try {
      await api('POST', '/api/guide/apply', { spec: G.spec, designOnly: true });
      hooks.reloadPreview?.();
      hooks.afterDesign?.();
      toast('🎨 디자인을 바꿨어요');
    } catch (e) { return toast(e.message, true); }
    G.designOnly = false;
    G.step = G.spec && hooks.hasRegions?.() ? 'check' : 'spec';
    if (!hooks.hasRegions?.()) return closeSheet();
    return render();
  }
  if (a === 'addFeature') return addFeatureAfterBuild();
  // 모두 👍 뒤의 다음 할 일: 위 막대의 같은 창을 대신 열어 준다 (새 입구를 만들지 않음)
  if (a === 'goExport') { closeSheet(); return $('#btnExport')?.click(); }
  if (a === 'goShare') { closeSheet(); return $('#btnShare')?.click(); }
  if (a === 'pointFix') { closeSheet(); hooks.startInspect?.(); return toast('🎯 미리보기에서 고칠 곳을 누른 뒤, 아래 입력창에 어떻게 바꿀지 적어 주세요'); }
  // 요청서 없는 앱에서 길잡이로 새로 만들기: 고르는 첫 화면으로 (지금 앱은 새 요청서로 만들 때 백업한 뒤 바뀐다)
  if (a === 'newGuide') {
    const r = await pop({ title: '길잡이로 새로 만들까요?', sub: '지금 앱은 그대로 있어요. 새로 고른 요청서로 만들 때 백업한 뒤 바꿔요.', options: [{ icon: '🧭', label: '고르러 가기' }] });
    if (r?.index !== 0) return;
    Object.assign(G, { step: 'kind', kind: '', template: '', tplPicked: false, oneLiner: '', questions: [], qi: 0, answers: {}, ai: null, design: null, spec: null, specSig: '', fresh: true });
    return render();
  }
  if (a === 'restart') {
    const r = await pop({ title: '처음부터 다시 고를까요?', sub: '지금 앱은 그대로 있어요. 새로 고른 요청서로 만들 때 백업한 뒤 바꿔요.', options: [{ icon: '🔄', label: '처음부터 고르기' }] });
    if (r?.index !== 0) return;
    Object.assign(G, { step: 'kind', kind: '', template: '', tplPicked: false, oneLiner: '', questions: [], qi: 0, answers: {}, ai: null, design: null, spec: null, specSig: '' });
    return render();
  }
  // 요청서에 없는데 앱에 들어간 것(되살아난 틀 카드·덤 기능)은 👎 를 누를 카드가 없었다 → 적어서 빼기 (2026-12-15 앱 5개 시뮬)
  if (a === 'removeExtra') {
    const r = await pop({ title: '요청서에 없는데 들어간 것', sub: '앱에서 빼고 싶은 것을 적어 주세요. 여러 개면 줄을 바꿔 적어도 돼요.', input: { long: true, placeholder: '예) 안전 점검 체크 잠금\n중력 가속도 계산 칸' }, okLabel: '빼 달라고 하기' });
    if (!r?.ok || !r.text) return;
    const list = r.text.split(/\n+/).map((x) => x.trim()).filter(Boolean);
    const text = `요청서에 없는데 앱에 들어간 것을 빼 주세요 (요청서에서 뺐거나 처음부터 시키지 않은 것입니다):\n${list.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n이것과 이어진 잠금·안내 글·저장 칸도 함께 빼고, 다른 기능은 그대로 두세요.`;
    closeSheet();
    hooks.sendEdit?.(text);
    return;
  }
  if (a === 'sendFixes') {
    const items = G.spec.screens.flatMap((sc) => sc.items.map((it) => ({ ...it, screen: sc.title }))).filter((it) => it.vote === 'down' && it.fix);
    if (!items.length) return;
    const text = `요청서와 비교해 보니 원하는 것과 다른 곳이 ${items.length}개 있습니다. 하나씩 고쳐 주세요.\n${items.map((it, i) => `${i + 1}. [${it.screen}] ${it.fix.replace(/\n다른 기능은 그대로 두세요\.$/, '')}`).join('\n')}\n다른 기능은 그대로 두세요.`;
    for (const sc of G.spec.screens) for (const it of sc.items) if (it.vote === 'down') { it.vote = undefined; it.sent = true; delete it.fix; delete it.reason; delete it.note; }
    saveSpec();
    closeSheet();
    hooks.sendEdit?.(text);
    return;
  }
}

// 요청서 카드 한 줄: 줄 바꿈은 띄어쓰기로, 길이는 ITEM_MAX 까지
const oneLine = (t) => String(t || '').replace(/\s*\n+\s*/g, ' ').trim().slice(0, ITEM_MAX);

async function addItemTo(si) {
  const r = await pop({ title: `"${G.spec.screens[si].title}"에 더할 기능`, sub: '눈으로 보이는 결과로 적으면 좋아요. 예) 학생별 합계를 표 맨 아래에', input: { placeholder: '예) 이름으로 찾기', long: true }, okLabel: '더하기' });
  if (!r?.ok || !r.text) return;
  G.spec.screens[si].items.push({ id: `f${Date.now().toString(36)}`, text: oneLine(r.text) });
  saveSpec();
  render();
}

async function addFeatureAfterBuild() {
  const opts = G.spec.screens.map((sc) => ({ icon: '📄', label: sc.title }));
  const r = await pop({ title: '어느 화면에 더할까요?', options: opts, input: { placeholder: '더할 기능 (예: 이름으로 찾기)', long: true } });
  if (!r || r.index === undefined) return;
  if (!r.text) return toast('더할 기능을 한 줄 적어 주세요', true);
  const sc = G.spec.screens[r.index];
  sc.items.push({ id: `f${Date.now().toString(36)}`, text: oneLine(r.text) });
  saveSpec();
  closeSheet();
  hooks.sendEdit?.(`"${sc.title}" 화면에 이 기능을 더해 주세요: ${r.text}\n처음 쓰는 사람도 찾기 쉬운 자리에 두고, 다른 기능은 그대로 두세요.`);
}

async function itemMenu(id) {
  if (G.step !== 'spec' || dragging) return;
  const f = findItem(id);
  if (!f) return;
  const moveTo = G.spec.screens.filter((sc) => sc !== f.sc).map((sc) => ({ icon: '➡️', label: `"${sc.title}" 화면으로`, sc }));
  const r = await pop({ title: f.it.text, options: [{ icon: '✏️', label: '글 고치기' }, ...moveTo, { icon: '🗑', label: '빼기', danger: true }] });
  if (!r || r.index === undefined) return;
  const o = r.option;
  if (o.label === '글 고치기') {
    const e = await pop({ title: '기능 고치기', input: { value: f.it.text, long: true }, okLabel: '바꾸기' });
    if (e?.ok && e.text) f.it.text = oneLine(e.text);
  } else if (o.sc) {
    f.sc.items.splice(f.i, 1);
    o.sc.items.push(f.it);
  } else if (o.danger) {
    f.sc.items.splice(f.i, 1);
  }
  saveSpec();
  render();
}

function onInput(ev) {
  const k = ev.target.dataset.gdIn;
  if (!k) return;
  G[k] = ev.target.value;
  if (k === 'oneLiner') {
    const cnt = sheet.querySelector('.gd-count');
    if (cnt) { cnt.hidden = G.oneLiner.length <= 300; cnt.textContent = `${G.oneLiner.length} / ${ONE_LINER_MAX}자 · 길게 적어도 빠짐없이 요청서에 넘어가요`; }
    const btn = sheet.querySelector('[data-gd="toQuestions"]');
    if (btn) btn.disabled = !G.kind || (G.kind === 'custom' && !G.oneLiner.trim());
    const hint = sheet.querySelector('.gd-labhint');
    if (hint) {
      const was = hint.hidden;
      hint.hidden = !detectLab(G.oneLiner);
      if (was && !hint.hidden) hint.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
}

// ───────────── 요청서: 기능 카드 끌어 옮기기 (꾹 누르거나 손잡이로) ─────────────
let dragging = false;
function bindSortable(root) {
  root.querySelectorAll('.gd-item').forEach((el) => {
    el.addEventListener('pointerdown', (ev) => startDrag(ev, el, root));
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); itemMenu(el.dataset.item); } });
  });
}

function startDrag(ev, el, root) {
  if (ev.button !== 0) return;
  const onGrip = Boolean(ev.target.closest('.gd-grip'));
  const sx = ev.clientX;
  const sy = ev.clientY;
  let ghost = null;
  let holdTimer = null;
  let started = false;
  let place = null;
  const begin = () => {
    started = true;
    dragging = true;
    const r = el.getBoundingClientRect();
    ghost = el.cloneNode(true);
    ghost.classList.add('gd-ghost');
    Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
    document.body.appendChild(ghost);
    place = document.createElement('div');
    place.className = 'gd-place';
    place.style.height = `${r.height}px`;
    el.after(place);
    el.classList.add('gd-dragging');
    navigator.vibrate?.(15);
  };
  // 마우스·손잡이는 조금 움직이면 바로, 손가락은 꾹(0.3초) 누르면 끌기 시작 (그냥 밀면 화면이 스크롤되게)
  if (ev.pointerType !== 'mouse' && !onGrip) holdTimer = setTimeout(begin, 300);
  const move = (e) => {
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (!started) {
      if (Math.hypot(dx, dy) < 6) return;
      if (ev.pointerType === 'mouse' || onGrip) begin();
      else { clearTimeout(holdTimer); return cleanup(); }
    }
    e.preventDefault();
    ghost.style.transform = `translate(${dx}px, ${dy}px)`;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const list = under?.closest?.('.gd-items');
    if (!list || !root.contains(list)) return;
    const others = [...list.querySelectorAll('.gd-item:not(.gd-dragging)')];
    const after = others.find((o) => { const b = o.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
    list.querySelector('.gd-empty')?.remove();
    if (after) after.before(place);
    else list.appendChild(place);
    // 시트 위·아래 끝에 가까우면 저절로 스크롤
    const body = root;
    const br = body.getBoundingClientRect();
    if (e.clientY < br.top + 40) body.scrollTop -= 12;
    else if (e.clientY > br.bottom - 40) body.scrollTop += 12;
  };
  const up = () => {
    clearTimeout(holdTimer);
    if (started) {
      const list = place.closest('.gd-items');
      const toSi = Number(list?.dataset.si);
      const before = [...list.children].filter((c) => c.classList.contains('gd-item') && !c.classList.contains('gd-dragging') || c === place);
      const idx = before.indexOf(place);
      const f = findItem(el.dataset.item);
      if (f && Number.isInteger(toSi)) {
        f.sc.items.splice(f.i, 1);
        G.spec.screens[toSi].items.splice(Math.max(0, idx), 0, f.it);
        saveSpec();
      }
      setTimeout(() => { dragging = false; }, 50);
      render();
    }
    cleanup();
  };
  const cleanup = () => {
    ghost?.remove();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

// ───────────── 빈 프로젝트 시작 카드 (미리보기 자리) ─────────────
export function updateStartCard() {
  // 미리보기와 대화 현황 칸을 함께 덮는다 (좁은 화면에서도 카드가 넉넉하게)
  const col = document.querySelector('.preview-main') || document.querySelector('.preview-iframe-col');
  if (!col) return;
  let card = col.querySelector('.gd-start');
  const sheetOpen = Boolean(sheet && !sheet.hidden);
  // 칸 모양만 있고 아직 하나도 만들지 않은 앱(＋ 새 앱에서 처음 화면 모양을 고른 것): 빈 미리보기만 보여 다음에 할 일을 몰랐다 (2026-12-15 MCP 전체 검사)
  const shapeOnly = !sheetOpen && hooks.hasRegions?.() && hooks.hasAnyCode && !hooks.hasAnyCode()
    && !G.building && !hooks.interrupted?.() && !hooks.busy?.();
  // 길잡이 창이 열려 있는 동안(빈 앱): 카드는 남기되 고르는 단추 대신 "길잡이 창에서 이어서 하고 있어요" 한 줄만 보인다.
  // 예전에는 멈춘 창("잠깐 멈췄어요") 옆에 "어떤 앱을 만들까요?" 카드가 그대로 남아 시작하는 곳이 둘로 보였다 (초보 선생님 흐름 검증 2026-12-22)
  const waiting = sheetOpen && !hooks.hasRegions?.();
  const show = !hooks.hasRegions?.() || shapeOnly;
  if (!show) { if (card) card.hidden = true; return; }
  if (card && card.dataset.variant !== (shapeOnly ? 'shape' : 'blank')) { card.remove(); card = null; }
  if (!card && shapeOnly) {
    card = document.createElement('div');
    card.className = 'gd-start gd-start-shape';
    card.dataset.variant = 'shape';
    card.innerHTML = `<div class="gd-start-in">
        <div class="gd-start-ic">🧩</div>
        <h2>칸 모양은 준비됐어요</h2>
        <p>아직 칸 안이 비어 있어요. 어떻게 채울지 골라 주세요.</p>
        <div class="gd-kinds gd-start-two">
          <button type="button" class="gd-kind" data-start-fill><span class="gd-kind-ic">▶</span><b>이 칸 모양 그대로 채우기</b><small>칸마다 적힌 할 일대로 AI 가 채워요</small></button>
          <button type="button" class="gd-kind" data-start-new><span class="gd-kind-ic">🧭</span><b>눌러서 고르며 새로 만들기</b><small>어떤 앱인지 고르면 화면 모양도 AI 가 새로 잡아요</small></button>
        </div>
        <p class="gd-start-tip">💬 아래 대화칸에 만들고 싶은 앱을 한 줄로 적어도 돼요. 📐 레이아웃에서 칸을 먼저 옮기거나 나눠도 돼요.</p>
      </div>`;
    card.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-start-fill]')) { card.hidden = true; return hooks.fillShape?.(); }
      if (ev.target.closest('[data-start-new]')) return openGuide();
    });
    col.style.position = 'relative';
    col.appendChild(card);
  }
  if (!card) {
    ensureSheet();
    card = document.createElement('div');
    card.className = 'gd-start';
    card.dataset.variant = 'blank';
    card.innerHTML = `<div class="gd-start-in">
        <div class="gd-resume" hidden></div>
        <div class="gd-start-ic">🧭</div>
        <h2>어떤 앱을 만들까요?</h2>
        <p>코딩을 몰라도 괜찮아요. 몇 가지만 눌러서 고르면 요청서를 만들어 드려요.</p>
        <div class="gd-kinds">${APP_KINDS.map((x) => `<button type="button" class="gd-kind" data-start-kind="${x.id}"><span class="gd-kind-ic">${x.icon}</span><b>${esc(x.title)}</b></button>`).join('')}</div>
        <div class="gd-ideas gd-start-ideas"><span>학교 밖 앱도 돼요</span>${IDEA_EXAMPLES.slice(0, 4).map((x, i) => `<button type="button" class="gd-idea" data-start-idea="${i}">${x.icon} ${esc(x.label)}</button>`).join('')}</div>
        <p class="gd-start-tip">💬 아래 입력창에 만들고 싶은 앱을 한 줄로 적어도 돼요. AI 가 화면과 칸 배치부터 잡아 드려요.</p>
        <p class="gd-start-waitnote">길잡이 창에서 이어서 하고 있어요.<br>창에 있는 단추를 눌러 주세요.</p>
      </div>`;
    card.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-start-resume]')) return resumeSaved();
      const idea = ev.target.closest('[data-start-idea]');
      if (idea) return openGuide({ kind: 'custom', oneLiner: IDEA_EXAMPLES[Number(idea.dataset.startIdea)]?.text || '' });
      const b = ev.target.closest('[data-start-kind]');
      if (!b) return;
      openGuide({ kind: b.dataset.startKind });
    });
    col.style.position = 'relative';
    col.appendChild(card);
  }
  if (card.dataset.variant === 'blank') { card.classList.toggle('gd-start-wait', waiting); paintResume(card); }
  card.hidden = false;
}

// ───────────── 밖에서 부르는 것 ─────────────
// opts: { kind } 종류를 고른 채로 시작 · { step:'design', designOnly:true } · 아무것도 없으면 알맞은 곳에서
export async function openGuide(opts = {}) {
  ensureSheet();
  // 만든 앱의 확인 목록을 열 때는 요청서를 다시 읽는다: 대화·배치로 화면을 더하거나 기기를 바꾸면 서버가 요청서의 화면 목록을 맞춰 둔다
  const builtCheck = Boolean(G.spec) && !G.building && !opts.kind && !opts.designOnly && (!sheet || sheet.hidden) && Boolean(hooks.hasRegions?.());
  if (!G.spec || builtCheck) {
    const st = await api('GET', '/api/guide').catch(() => ({}));
    if (!G.spec || 'aiReady' in st) G.aiReady = Boolean(st.aiReady);
    if (st.spec && (!G.spec || builtCheck)) { G.spec = normalizeSpec(st.spec); G.design = { ...G.spec.design }; G.kind = G.spec.kind; G.template = G.spec.template || ''; G.oneLiner = G.spec.oneLiner; }
  }
  if (opts.designOnly) {
    if (!G.spec) G.spec = normalizeSpec({ title: hooks.appName?.() || '내 앱', design: suggestDesign({}, '') });
    G.designOnly = true;
    G.design = { ...G.spec.design };
    G.step = 'design';
  } else if (opts.kind) {
    if (opts.kind !== G.kind || typeof opts.oneLiner === 'string') { G.template = ''; G.tplPicked = false; }
    G.kind = opts.kind;
    if (typeof opts.oneLiner === 'string') G.oneLiner = opts.oneLiner;
    G.step = 'kind';
    G.designOnly = false;
  } else if (G.spec && hooks.hasRegions?.() && !G.building) {
    G.step = 'check';
    refreshQuality().then(() => G.step === 'check' && render());
  } else if (!G.spec && !G.building && hooks.hasAnyCode?.() && (G.step === 'check' || staleBuild() || untouchedStart())) {
    // 요청서 없이 만든 앱(💬 대화로 만든 앱): 새 앱 고르기 대신 다듬기·고치기 도구부터 (renderCheck)
    G.step = 'check';
    refreshQuality().then(() => G.step === 'check' && render());
  } else if (!G.building && (G.step === 'check' || staleBuild())) {
    G.step = G.spec ? 'spec' : 'kind';
  }
  openSheet();
  if (opts.kind === 'lab') toTemplates();
  else if (opts.kind && (opts.kind !== 'custom' || (opts.go && G.oneLiner.trim()))) loadQuestions();
  else if (opts.kind === 'custom') setTimeout(() => sheet.querySelector('[data-gd-in="oneLiner"]')?.focus(), 60);
}

// 만들기가 끝났는데(멈춘 것도 아님) 단계만 '만드는 중'으로 남은 상태
const staleBuild = () => G.step === 'build' && !G.building && !G.buildErr;
// 길잡이에서 아직 아무것도 고르지 않은 첫 화면 (새로 만들기를 고른 뒤에는 아님)
const untouchedStart = () => G.step === 'kind' && !G.kind && !String(G.oneLiner || '').trim() && !G.fresh;

// 아직 빈 앱인데 아래 대화창에 "카메라로 심장박동 재는 실험 앱" 처럼 실험 앱을 한 줄로 적으면
// 일반 대화(시작 카드에 가려 답이 안 보임)로 보내지 않고 🧪 실험 수업 길잡이를 그 말로 바로 시작한다 → true 면 처리함
// 자세히 적은 요청(계획을 길게 적어 온 경우, detailedRequest)은 길잡이로 바로 가로채지 않고 먼저 묻는다 → 'cancel' 이면 아무것도 안 함(입력 글은 남김)
// (2026-12-15 앱 5개 시뮬: 화면·기능을 다 적은 계획이 "어떤 실험인가요?" 틀 고르기로 넘어가 뒤쪽 요청이 빠졌다)
export async function guideFromChat(text) {
  const t = String(text || '').trim();
  if (!t || hooks.hasRegions?.() || G.building || !detectLab(t)) return false;
  if (detailedRequest(t)) {
    ensureSheet();
    sheet.hidden = false;
    sheet.classList.add('pop-only');
    let r;
    try {
      r = await pop({
        title: '🧪 실험 수업 앱 같아요. 어떻게 만들까요?',
        sub: `자세히 적어 주셨어요 (${t.length}자). 적은 그대로 만들면 빠지는 것 없이 AI 가 화면 배치부터 잡아요.`,
        options: [
          { icon: '📝', label: '적은 그대로 만들기 (추천)', desc: '적은 내용을 모두 AI 에게 넘겨 화면과 칸 배치를 바로 잡아요. 실험 틀 질문은 건너뛰어요.' },
          { icon: '🧪', label: '실험 길잡이로 골라 가며 만들기', desc: '안전 점검·측정·그래프를 눌러 고르며 요청서를 만들어요. 적은 글도 함께 넘어가요.' },
        ],
      });
    } finally {
      finishPopOnly();
    }
    if (!r || r.index === undefined) return 'cancel';
    if (r.index === 0) return false;
  }
  G.answers = labAnswersFor(t);
  await openGuide({ kind: 'lab', oneLiner: t });
  toast('🧪 실험 수업 앱으로 알아들었어요. 몇 가지만 눌러서 골라 주세요');
  return true;
}

// 대화창에 막연한 요청을 쓰면 보내기 전에 눌러서 고르게 한다.
// → 보낼 글(구체화한 글 또는 원래 글) · null(보내지 않음: 취소했거나 디자인·찍기·길잡이로 넘어감)
export async function refineVagueRequest(text) {
  let v = detectVague(text);
  if (!v) return text;
  ensureSheet();
  // 시트를 열지 않고 팝업만 띄운다 (시트 뒤 미리보기가 보이게)
  sheet.hidden = false;
  sheet.classList.add('pop-only');
  try {
    for (;;) {
      const r = await pop({
        title: v.q,
        sub: `“${text}” — 무엇을 원하는지 골라 주면 AI 가 헷갈리지 않아요.`,
        options: [...v.options, { icon: '➡️', label: '그냥 이대로 보내기', raw: true }],
        input: v.note ? { placeholder: v.note } : null,
      });
      if (!r || r.index === undefined) return null;
      const o = r.option;
      if (o.raw) return r.text ? `${text} (${r.text})` : text;
      if (o.next) { v = detectVague('안 돼'); continue; }
      if (o.action === 'design') { finishPopOnly(); openGuide({ designOnly: true }); return null; }
      if (o.action === 'inspect') { hooks.startInspect?.(); toast('🎯 미리보기에서 고칠 곳을 누른 뒤, 아래 입력창에 어떻게 바꿀지 적어 주세요'); return null; }
      if (o.action === 'guide') {
        finishPopOnly();
        if (G.spec || (await api('GET', '/api/guide').catch(() => ({}))).spec) { await openGuide(); addFeatureAfterBuild(); } else openGuide({});
        return null;
      }
      return r.text ? `${o.prompt}\n덧붙인 말: ${r.text}` : o.prompt;
    }
  } finally {
    finishPopOnly();
  }
}
function finishPopOnly() {
  if (!sheet?.classList.contains('pop-only')) return;
  sheet.classList.remove('pop-only');
  if (!sheet.classList.contains('on')) sheet.hidden = true;
}
// 고르기 팝업만 띄우기 (길잡이 창은 열지 않음). 고른 차례(0부터)를 돌려주고, 취소하면 -1.
// 대화칸이 "어느 쪽으로 보낼까요?"를 물을 때 쓴다 — 새 창을 만들지 않고 이 팝업 한 벌을 함께 쓴다.
export async function popChoice({ title, sub = '', options = [] }) {
  ensureSheet();
  sheet.hidden = false;
  sheet.classList.add('pop-only');
  try {
    const r = await pop({ title, sub, options });
    return r && r.index !== undefined ? r.index : -1;
  } finally {
    finishPopOnly();
  }
}

export function initGuide(h = {}) {
  hooks = h;
  ensureSheet();
  updateStartCard();
  loadSaved(); // 고르던 것·요청서가 남아 있으면 시작 카드에 "▶ 이어서 하기"
  // 🔭 진행판: 칸·AI 소식이 바뀌면 바로 고친다 (0.3초에 한 번까지 — build-live-ui.js). 지난 시간은 progTimer 가
  onLiveChange(() => { if (sheet && !sheet.hidden && G.step === 'build' && !G.buildErr) paintBuild(); });
}

export const guideState = () => ({ step: G.step, building: G.building, spec: G.spec, open: Boolean(sheet && !sheet.hidden), mini: Boolean(G.mini) });

// ⚙️ AI 연결하기로 설정 창에 다녀오면 멈춘 창으로 돌아온다 (예전에는 창이 사라져 "다시 해 보기"를 누를 곳이 없었음).
// AI 가 연결됐으면 오류 글 대신 다음에 누를 단추를 알려 주고, 아직이면 무엇이 남았는지(로그인 등)를 보여 준다
async function backFromSettings() {
  if (!G.fromPause) return;
  G.fromPause = false;
  if (G.building || !G.buildErr || G.step !== 'build') return;
  const st = await api('GET', '/api/guide').catch(() => ({}));
  G.aiReady = Boolean(st.aiReady);
  if (st.aiReady) G.buildErr = `✓ AI 를 연결했어요. 아래 "${hooks.interrupted?.() ? '▶ 멈춘 곳부터 이어서 만들기' : '다시 해 보기'}"를 눌러 주세요.`;
  else if (st.aiHint) G.buildErr = `${st.aiHint} 요청서는 저장해 두었어요.`;
  if (!sheet || sheet.hidden) openSheet(); else render();
}
if (typeof document !== 'undefined') document.addEventListener('ide:settings-closed', backFromSettings);

// 요청서가 길잡이 밖에서 바뀌었을 때(대화로 앱의 주제를 통째로 바꿈): 길잡이가 들고 있던 옛 요청서를 새것으로 바꾼다.
// (그대로 두면 길잡이를 다시 열 때 옛 요청서가 보이고, 카드에 표를 하면 옛 요청서가 다시 저장됨)
export function guideSpecChanged(spec) {
  if (!spec) return;
  G.spec = normalizeSpec(spec);
  G.design = { ...G.spec.design };
  G.kind = G.spec.kind;
  G.template = G.spec.template || '';
  G.oneLiner = G.spec.oneLiner;
  if (sheet && !sheet.hidden && !G.building && (G.step === 'check' || G.step === 'spec')) render();
}
