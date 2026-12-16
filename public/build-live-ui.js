// 🔭 만드는 중간 과정 보기 — 그리는 쪽 (상태·글 읽기는 build-live.js)
// 2026-12-16 주인: "만드는 과정이 너무 숨겨져 있는거 같아. 중간 과정이 뒤에 백그라운드에서 표시되게 하면 기다리는동안 덜 지루할거 같아"
//  ① 🧭 길잡이 "만드는 중" 창 안의 진행판: 지금 AI 가 하는 일 · 칸 지도(화면마다) · 방금 끝난 일 (paintLiveBoard)
//  ② 미리보기 안 칸 위 표시: 만드는 칸에 "✍️ 화면 모양 쓰는 중"과 AI 가 쓰는 글 몇 줄, 차례를 기다리는 칸에 "⏳" (lib/build.js PREVIEW_HELPER 'ide-build-live')
//  ③ 미리보기가 지금 만드는 칸이 있는 화면을 따라감 (사람이 화면을 바꾸면 한동안 따라가지 않음)
// 새 창·새 패널을 만들지 않는다: 이미 있는 "만드는 중" 창과 미리보기 위에만 그린다.
import { createBuildLive, fmtSecs } from './build-live.js';

// (ui-core.js 를 들이지 않아 node 시험에서도 불러올 수 있게)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const buildLive = createBuildLive();

// 💻 AI 가 쓰는 글자(코드)도 보기 — 처음에는 켬 (구경하는 재미). 끄면 칸 이름과 "무엇을 쓰는 중"만
const CODE_KEY = 'ide-live-code';
export function liveCodeOn() {
  try { return localStorage.getItem(CODE_KEY) !== '0'; } catch { return true; }
}
export function setLiveCodeOn(on) {
  try { localStorage.setItem(CODE_KEY, on ? '1' : '0'); } catch {}
  buildLive.touch();
}

let opts = {};
let timer = null;
let ticker = null;
let lastSig = '';
let wasActive = false;
const listeners = new Set();

// 그리는 쪽에 알림: 글이 아주 잘게 와도 0.3초에 한 번만
export function onLiveChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function flush() {
  timer = null;
  const snap = buildLive.snapshot();
  syncPreview(snap);
  follow(snap);
  // 만드는 동안 화면을 따라갔으면, 다 만든 뒤에는 첫 화면으로 돌아온다 (확인은 처음 화면부터)
  if (wasActive && !snap.active && followed && Date.now() - manualAt > 20000 && snap.screens[0]) opts.switchScreen?.(snap.screens[0].id);
  if (!snap.active) followed = false;
  wasActive = snap.active;
  for (const fn of listeners) { try { fn(snap); } catch {} }
  // 지난 시간·생각하는 시간이 멈춰 보이지 않게, 만드는 동안은 1초마다 다시
  const busy = snap.active || snap.running.length > 0;
  if (busy && !ticker) ticker = setInterval(() => { if (!timer) timer = setTimeout(flush, 0); }, 1000);
  if (!busy && ticker) { clearInterval(ticker); ticker = null; }
}
const schedule = () => { if (!timer) timer = setTimeout(flush, 300); };

// opts: { preview: iframe, activeScreen(): 지금 화면 id, switchScreen(sid): 미리보기 화면 바꾸기 }
export function initBuildLive(o = {}) {
  opts = o;
  buildLive.subscribe(() => { setWatchOnly(buildLive.active); schedule(); });
  // 칸 하나를 다 만들 때마다 미리보기가 새로 열린다 → 열릴 때마다 표시를 다시 보낸다
  o.preview?.addEventListener('load', () => { lastSig = ''; syncPreview(buildLive.snapshot()); });
}

// 만드는 동안 편집 화면은 보기만: 가림막을 없애 뒤가 보이는 대신, 만들기와 엇갈릴 수 있는 곳(위 막대의 새 앱·앱 바꾸기,
// 대화 입력, 칸 목록·칸 상세, 🎯 요소 찍어 수정)은 잠깐 막는다 (inert). 미리보기 안(눌러 보기·내려 보기)·화면 단추·크기 단추·새로고침은 그대로.
// 다 만들거나 멈추거나 오류가 나면(buildLive.end) 바로 풀린다
const WATCH_ONLY = ['.topbar', '.sidebar', '#stageBar', '#btnInspect', '#previewPromptBar', '#inspector', '#previewLivePanel'];
const WATCH_HINT = '🔭 만드는 중이에요 · 다 되면 여기에 고칠 것을 적어 주세요';
let watchOn = false;
function setWatchOnly(on) {
  on = Boolean(on);
  if (on === watchOn || typeof document === 'undefined') return;
  watchOn = on;
  document.body.classList.toggle('ide-watch-only', on);
  for (const el of document.querySelectorAll(WATCH_ONLY.join(','))) el.inert = on;
  const inp = document.getElementById('previewPromptInput');
  if (!inp) return;
  if (on) {
    inp.dataset.livePh = inp.placeholder;
    inp.placeholder = WATCH_HINT;
  } else if (inp.dataset.livePh != null) {
    if (inp.placeholder === WATCH_HINT) inp.placeholder = inp.dataset.livePh;
    delete inp.dataset.livePh;
  }
}

// 칸 AI 가 지금 쓰는 부분 → 하는 일 (코딩 용어 없이)
const DOING = { say: '하려는 일을 설명하는 중', html: '화면 모양을 쓰는 중', css: '색·크기를 꾸미는 중', js: '누르면 하는 일을 쓰는 중', memo: '기억할 규칙을 적는 중', other: '마무리하는 중' };
const doing = (r) => DOING[r.part] || DOING.other;

// ───────────── ② 미리보기 안 칸 위 표시 ─────────────
const FLASH_MS = 2600;
export function previewItems(snap, now = Date.now()) {
  const out = [];
  for (const r of snap.regions || []) {
    const busy = r.state === 'run' || r.state === 'check';
    const flash = r.state === 'done' && r.doneAt && now - r.doneAt < FLASH_MS;
    // 만드는 동안(길잡이·이어서 만들기): 계획에 든 칸 모두 · 그 밖(대화로 고치기 등): 지금 고치는 칸만
    if (!busy && !flash && !(snap.active && r.planned && (r.state === 'wait' || r.state === 'fail'))) continue;
    let state = r.state;
    let label = '';
    if (r.state === 'run') {
      if (r.thinking) {
        state = r.fix ? 'fix' : 'think';
        label = `${r.fix ? '🩺 고칠 곳을 살피는 중' : '🤔 어떻게 만들지 생각하는 중'} · ${fmtSecs(r.secs)}`;
      } else {
        state = r.fix ? 'fix' : 'write';
        label = `${r.fix ? '🩺' : '✍️'} ${doing(r)}${r.codeLines ? ` · ${r.codeLines}줄` : ''}`;
      }
    } else if (r.state === 'check') label = '🔎 잘 열리는지 보는 중';
    else if (r.state === 'wait') label = '⏳ 차례를 기다려요';
    else if (r.state === 'done') label = r.fix ? '✓ 고쳤어요' : '✓ 다 만들었어요';
    else if (r.state === 'fail') label = '✗ 이 칸은 못 만들었어요';
    out.push({ id: r.id, state, label, tail: state === 'write' || state === 'fix' ? (r.tail || []).slice(-8) : [] });
  }
  return out;
}
function syncPreview(snap) {
  const frame = opts.preview;
  if (!frame?.contentWindow) return;
  const regions = previewItems(snap);
  const msg = { type: 'ide-build-live', on: regions.length > 0, code: liveCodeOn(), regions };
  const sig = JSON.stringify(msg);
  if (sig === lastSig) return;
  lastSig = sig;
  try { frame.contentWindow.postMessage(msg, '*'); } catch {}
}

// ───────────── ③ 미리보기 화면 따라가기 ─────────────
let manualAt = 0;
let autoAt = 0;
let followed = false;
// 사람이 미리보기 화면을 바꿨다 (위 "화면:" 단추·앱 안 탭) → 20초 동안은 따라가지 않는다
export function noteManualScreen() { manualAt = Date.now(); }
function follow(snap) {
  if (!snap.active || !opts.switchScreen || snap.screens.length < 2) return;
  const now = Date.now();
  if (now - manualAt < 20000 || now - autoAt < 4000) return;
  const first = [...snap.running].filter((r) => r.screen).sort((a, b) => a.startedAt - b.startedAt)[0];
  if (!first || first.screen === opts.activeScreen?.()) return;
  autoAt = now;
  followed = true;
  opts.switchScreen(first.screen);
}

// ───────────── ① "만드는 중" 창 안 진행판 ─────────────
const STEP_SHORT = ['요청서', '설계', '배치', '만들기', '점검', '다듬기'];
const ago = (at, now) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  return s < 10 ? '방금' : s < 60 ? `${s}초 전` : `${Math.floor(s / 60)}분 전`;
};

// 진행판 뼈대 (한 번만 그리고, 그 뒤로는 paintLiveBoard 가 바뀐 곳만 고친다 — 도는 표시가 매번 처음부터 돌지 않게)
export function liveBoardHtml() {
  return `<div class="bl-live">
    <div class="bl-head"><span class="gd-spin sm"></span><b data-bl="stage"></b></div>
    <div class="gd-progress big bl-bar" data-bl="bar" hidden><i></i></div>
    <p class="bl-time" data-bl="time"></p>
    <ol class="bl-steps" data-bl="steps"></ol>
    <div class="bl-now" data-bl="now" aria-live="polite"></div>
    <div class="bl-board" data-bl="board"></div>
    <div class="bl-news" data-bl="news"></div>
    <button type="button" class="bl-code-toggle" data-gd="liveCode" data-bl="code"></button>
  </div>`;
}

// root: liveBoardHtml 을 넣은 곳 · head: 지금 단계 글 · steps: chatflow.js buildStageList 의 items · at: 지금 단계 번호
export function paintLiveBoard(root, { head = '', steps = [], at = -1 } = {}) {
  const box = root?.querySelector('.bl-live');
  if (!box) return;
  const snap = buildLive.snapshot();
  const now = Date.now();
  const code = liveCodeOn();
  const set = (key, html) => {
    const el = box.querySelector(`[data-bl="${key}"]`);
    if (el && el.__html !== html) { el.__html = html; el.innerHTML = html; }
    return el;
  };
  const c = snap.counts;
  set('stage', esc(head || '준비 중…'));
  const bar = box.querySelector('[data-bl="bar"]');
  if (bar) {
    bar.hidden = !c.total;
    const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
    const i = bar.firstElementChild;
    if (i && i.style.width !== `${pct}%`) i.style.width = `${pct}%`;
  }
  const eta = c.wait > 0 && snap.eta ? ` · 칸 만들기는 ${snap.eta} 남았어요` : '';
  set('time', snap.elapsedSec
    ? `⏱ ${fmtSecs(snap.elapsedSec)} 지났어요${eta}. 다 될 때까지 이 페이지는 닫지 말아 주세요.`
    : '몇 분 걸려요. 다 될 때까지 이 페이지는 닫지 말아 주세요.');
  set('steps', steps.map((it, i) => `<li class="${it.state === 'todo' ? '' : it.state}">${it.state === 'done' ? '✓' : it.state === 'on' ? '●' : '○'} ${esc(STEP_SHORT[i] || it.text)}</li>`).join(''));
  set('now', nowHtml(snap, code) || idleHtml(at));
  set('board', boardHtml(snap));
  set('news', snap.news.length
    ? `<b class="bl-sub">방금 한 일</b><ul>${snap.news.slice(0, 5).map((n) => `<li class="${n.kind === 'err' ? 'err' : ''}"><span class="bl-ago">${ago(n.at, now)}</span><span>${esc(n.icon)} ${esc(n.text)}</span></li>`).join('')}</ul>`
    : '');
  const btn = set('code', `${code ? '☑' : '☐'} 💻 AI 가 쓰는 글자도 보기`);
  btn?.setAttribute('aria-pressed', String(code));
}

function nowHtml(snap, code) {
  const run = [...snap.running].sort((a, b) => a.startedAt - b.startedAt);
  if (run.length) {
    const cards = run.slice(0, 3).map((r) => {
      const kind = r.state === 'check' ? 'check' : r.thinking ? (r.fix ? 'fix' : 'think') : r.fix ? 'fix' : 'write';
      const icon = { check: '🔎', think: '🤔', fix: '🩺', write: '✍️' }[kind];
      const what = r.state === 'check' ? '저장했어요. 앱이 잘 열리는지 보는 중'
        : r.thinking ? (r.fix ? '고칠 곳을 살피는 중' : '어떻게 만들지 생각하는 중')
        : `${r.fix ? '고치는 중 · ' : ''}${doing(r)}${r.codeLines ? ` · ${r.codeLines}줄` : ''}`;
      const task = !r.note && r.thinking && r.task ? `할 일: ${r.task}` : '';
      const tail = code && kind !== 'check' && r.tail?.length ? `<pre class="bl-code">${r.tail.slice(-3).map((l) => esc(String(l).slice(0, 90))).join('\n')}<i class="bl-caret"></i></pre>` : '';
      return `<div class="bl-card ${kind}">
        <div class="bl-card-h"><b>${icon} ${esc(r.title)}${r.screenTitle && snap.screens.length > 1 ? `<small> · ${esc(r.screenTitle)}</small>` : ''}</b><span>${fmtSecs(r.secs)}</span></div>
        <div class="bl-card-s">${esc(what)}</div>
        ${r.say ? `<div class="bl-say">“${esc(r.say)}”</div>` : ''}
        ${r.note ? `<div class="bl-note">${esc(r.note)}</div>` : ''}
        ${task ? `<div class="bl-task">${esc(task)}</div>` : ''}
        ${tail}
      </div>`;
    });
    if (run.length > 3) cards.push(`<div class="bl-more">＋ ${run.length - 3}칸 더 만드는 중</div>`);
    return cards.join('');
  }
  if (snap.ai) {
    const items = snap.ai.items || [];
    return `<div class="bl-card ai">
      <div class="bl-card-h"><b>🤔 ${esc(snap.ai.word)}</b><span>${fmtSecs(snap.ai.secs)}</span></div>
      <div class="bl-card-s">${snap.ai.chars ? `AI 가 쓰는 중 · ${snap.ai.chars.toLocaleString('ko-KR')}자` : 'AI 가 생각하는 중'}</div>
      ${items.length ? `<div class="bl-chips">${items.slice(-10).map((x) => `<span>${esc(x.text)}</span>`).join('')}</div>` : ''}
    </div>`;
  }
  return '';
}

// AI 가 글을 쓰지 않는 동안(점검·화면 찍기 등) 무엇을 하는지 (단계 번호: chatflow.js buildStages)
const IDLE = [
  ['📝', '요청서를 저장하고 있어요.'],
  ['🗺', 'AI 가 요청서를 읽고 화면과 칸을 나누고 있어요.'],
  ['📐', '나눈 칸을 화면에 놓고, 칸마다 할 일을 정하고 있어요.'],
  ['🧱', '다음 칸을 만들 준비를 하고 있어요.'],
  ['🔎', '만든 앱을 화면 뒤에서 열어 단추를 하나씩 눌러 보고 있어요. 안 되는 곳을 찾으면 그 칸만 고쳐요.'],
  ['🔍', '앱 전체를 휴대폰·컴퓨터 크기로 찍어 AI 에게 보여 주고 있어요. 고칠 곳을 찾으면 그 칸만 고쳐요.'],
];
function idleHtml(at) {
  const it = IDLE[at];
  return it ? `<div class="bl-card idle"><div class="bl-card-s">${it[0]} ${esc(it[1])}</div></div>` : '';
}

function boardHtml(snap) {
  const planned = snap.regions.filter((r) => r.planned);
  if (!planned.length) return '';
  const c = snap.counts;
  const groups = [];
  const byScreen = new Map();
  for (const r of planned) {
    const k = r.screen || '';
    if (!byScreen.has(k)) { byScreen.set(k, []); groups.push(k); }
    byScreen.get(k).push(r);
  }
  const title = (sid) => snap.screens.find((s) => s.id === sid)?.title || byScreen.get(sid)?.[0]?.screenTitle || '';
  const pill = (r) => {
    const st = r.state === 'run' ? (r.fix ? 'fix' : 'run') : r.state;
    const icon = { done: '✓', run: '✍️', fix: '🩺', check: '🔎', wait: '○', fail: '✗' }[st] || '○';
    const tip = r.state === 'fail' ? `못 만들었어요${r.error ? `: ${r.error}` : ''}` : r.state === 'done' ? `${r.fixed ? `고친 횟수 ${r.fixed}번 · ` : ''}눌러서 미리보기에서 보기` : '눌러서 미리보기에서 보기';
    return `<button type="button" class="bl-pill ${st}" data-live-region="${esc(r.id)}" data-live-screen="${esc(r.screen || '')}" title="${esc(tip)}">${icon} ${esc(r.title)}</button>`;
  };
  return `<b class="bl-sub">칸 ${c.total}개 · 다 만든 칸 ${c.done}${c.run ? ` · 만드는 중 ${c.run}` : ''}${c.fail ? ` · 못 만든 칸 ${c.fail}` : ''}</b>
    ${groups.map((sid) => `<div class="bl-scr">${groups.length > 1 && title(sid) ? `<span class="bl-scr-t">📄 ${esc(title(sid))}</span>` : ''}${byScreen.get(sid).map(pill).join('')}</div>`).join('')}`;
}

// 접었을 때 한 줄 (🧭 만드는 중 · 칸 4/9 · 2분 13초)
export function liveMiniText() {
  const s = buildLive.snapshot();
  const parts = [];
  if (s.counts.total) parts.push(`칸 ${s.counts.done}/${s.counts.total}`);
  if (s.running[0]) parts.push(`${s.running[0].thinking ? '🤔' : s.running[0].fix ? '🩺' : '✍️'} ${s.running[0].title}`);
  else if (s.ai) parts.push(`🤔 ${s.ai.word}`);
  if (s.elapsedSec) parts.push(fmtSecs(s.elapsedSec));
  return parts.join(' · ');
}
