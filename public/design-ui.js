// 🎨 디자인 창: 색·글씨·모서리·간격·그림자를 한곳에서 고르면 앱 전체(공통 CSS)가 바뀐다.
// 휴대폰 설정 화면처럼: 큰 색 동그라미를 누르고, 밀대를 밀고, 분위기 카드를 고른다. 미리보기를 가리지 않게 옆에 붙고(좁으면 가운데 작은 창),
// 제목 줄을 끌어 다른 곳으로 옮길 수 있다 (두 번 누르면 제자리로).
import {
  TOKEN_DEFS, readDesign, writeDesign, applyPreset, designWarnings, pxOf, choiceOf,
  tokenizeCss, onColor,
} from './design-tokens.js';
import { DESIGN_MOODS } from './guide.js';
import { movable, recenter } from './float-win.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let H = null;
let root = null;
let S = null; // { css, original, kind, values, set, extra, hasDark, saving }

const SWATCHES = ['#3b5bdb', '#1971c2', '#0c8599', '#0f9d6b', '#2f9e44', '#f08c00', '#e8590c', '#e03131', '#e64980', '#9c36b5', '#6741d9', '#222222'];

// 예시 그림은 이 앱의 이름·화면 이름으로 (예전에는 어느 앱에서나 "3월 12일 출석"이라 남의 앱 같았다, 2026-12-14 시뮬레이션)
function sampleHtml(v) {
  const vars = TOKEN_DEFS.map((d) => `${d.name}:${v[d.name]}`).join(';') + `;--on-primary:${onColor(v['--primary'])}`;
  const info = H?.appInfo?.() || {};
  const tabs = (info.screens || []).filter(Boolean).slice(0, 2);
  const [t1, t2] = tabs.length ? [tabs[0], tabs[1] || ''] : ['오늘', '기록'];
  const card = info.card || t1;
  return `<div class="ds-sample" style="${esc(vars)}">
    <div class="ds-s-bar"><b>${esc(info.name || '우리 반 앱')}</b><span class="ds-s-tab on">${esc(t1)}</span>${t2 ? `<span class="ds-s-tab">${esc(t2)}</span>` : ''}</div>
    <div class="ds-s-card">
      <div class="ds-s-title">${esc(card)}</div>
      <div class="ds-s-muted">작은 안내 글은 이런 색이에요</div>
      <div class="ds-s-row"><span class="ds-s-chip">표시 1</span><span class="ds-s-chip">표시 2</span></div>
      <div class="ds-s-input">입력 칸</div>
      <div class="ds-s-row"><span class="ds-s-btn p">저장</span><span class="ds-s-btn">취소</span><span class="ds-s-btn d">지우기</span></div>
    </div>
    <p class="ds-s-note">이 앱의 색·글씨로 그린 예시 그림이에요</p>
  </div>`;
}

function colorRow(d) {
  const v = S.values[d.name];
  return `<label class="ds-color" title="${esc(d.help || '')}">
      <span class="ds-dot" style="background:${esc(v)}"><input type="color" data-tok="${esc(d.name)}" value="${esc(v)}" aria-label="${esc(d.label)}"></span>
      <span class="ds-c-txt"><b>${esc(d.label)}</b><small>${esc(d.help || '')}</small></span>
      ${S.set[d.name] ? '' : '<em class="ds-unset">기본</em>'}
    </label>`;
}

function shapeRow(d) {
  if (d.type === 'px') {
    const n = pxOf(S.values[d.name], d.def);
    return `<div class="ds-shape"><div class="ds-sh-top"><b>${esc(d.label)}</b><span class="ds-num" data-num="${esc(d.name)}">${n}</span></div>
      <input type="range" min="${d.min}" max="${d.max}" value="${n}" data-tok="${esc(d.name)}" aria-label="${esc(d.label)}"><small>${esc(d.help || '')}</small></div>`;
  }
  const cur = choiceOf(d, S.values[d.name]);
  return `<div class="ds-shape"><div class="ds-sh-top"><b>${esc(d.label)}</b></div>
    <div class="ds-seg">${d.options.map((o) => `<button type="button" data-choice="${esc(d.name)}" data-v="${esc(o.id)}" class="${o.id === cur ? 'on' : ''}">${esc(o.label)}</button>`).join('')}</div><small>${esc(d.help || '')}</small></div>`;
}

function render() {
  const sheet = root.querySelector('.ds-sheet');
  const warn = designWarnings(S.values);
  const loose = S.loose ?? 0;
  const scroll = sheet.querySelector('.ds-body')?.scrollTop || 0;
  sheet.innerHTML = `
    <div class="ds-grab" title="끌어서 옮기기 · 두 번 누르면 제자리로"><i></i></div>
    <div class="ds-head"><b>🎨 디자인</b><span class="ds-saved" id="dsSaved">${S.saving ? '저장 중…' : S.dirty ? '✓ 앱에 반영됨' : '고르면 앱 전체가 바로 바뀌어요'}</span><button type="button" class="ds-x" data-ds="close" aria-label="닫기">✕</button></div>
    <div class="ds-body">
      <div class="ds-live" id="dsLive">${sampleHtml(S.values)}</div>
      ${S.hasDark ? `<div class="ds-seg ds-kind"><button type="button" data-kind="light" class="${S.kind === 'light' ? 'on' : ''}">☀️ 밝을 때</button><button type="button" data-kind="dark" class="${S.kind === 'dark' ? 'on' : ''}">🌙 어두울 때</button></div>` : ''}
      <h4>분위기 한 번에 고르기</h4>
      <div class="ds-moods">${DESIGN_MOODS.map((m) => `<button type="button" class="ds-mood" data-mood="${esc(m.id)}"><span class="ds-mood-pic" style="background:${esc(m.tokens['--bg'])};border-color:${esc(m.tokens['--border'])}"><i style="background:${esc(m.tokens['--surface'])}"></i><i style="background:${esc(m.tokens['--primary'])}"></i></span>${esc(m.label)}</button>`).join('')}</div>
      <h4>색 <small>동그라미를 누르면 색을 고를 수 있어요</small></h4>
      <div class="ds-swatches" title="강조 색 빠르게 고르기">${SWATCHES.map((c) => `<button type="button" data-quick="${c}" style="background:${c}" class="${S.values['--primary'] === c ? 'on' : ''}" aria-label="강조 색 ${c}"></button>`).join('')}</div>
      <div class="ds-colors">${TOKEN_DEFS.filter((d) => d.group === 'color').map(colorRow).join('')}</div>
      ${S.extra.length ? `<details class="ds-extra"><summary>이 앱에만 있는 색 ${S.extra.length}개</summary><div class="ds-colors">${S.extra.map((e) => `<label class="ds-color"><span class="ds-dot" style="background:${esc(e.value)}"><input type="color" data-tok="${esc(e.name)}" value="${esc(e.value)}"></span><span class="ds-c-txt"><b>${esc(e.name.replace(/^--/, ''))}</b><small>${esc(e.value)}</small></span></label>`).join('')}</div></details>` : ''}
      <h4>글씨 · 모양</h4>
      ${TOKEN_DEFS.filter((d) => d.group === 'shape').map(shapeRow).join('')}
      ${warn.length ? `<div class="ds-warn">${warn.map((w) => `<div>⚠️ ${esc(w)}</div>`).join('')}</div>` : ''}
      <div class="ds-tip">💡 여기서 고른 값은 <b>앱 전체에 한 번에</b> 적용돼요. 새로 만드는 화면은 AI 가 이 값을 그대로 씁니다.${loose ? `<br>지금 화면 코드에 여기 색을 직접 적은 곳이 <b>${loose}군데</b> 있어요. 아래 <b>🧲 색 모으기</b>를 누르면 그 색도 여기서 함께 바뀌게 돼요.` : ''}</div>
    </div>
    <div class="ds-foot">
      <button type="button" class="ds-btn" data-ds="reset" ${S.css === S.original ? 'disabled' : ''}>↩ 처음대로</button>
      <button type="button" class="ds-btn" data-ds="unify" ${loose ? '' : 'disabled'} title="칸마다 따로 적힌 색 가운데 여기 색과 같거나 아주 비슷한 것을 여기 색으로 이어 줘요 (그 뒤로는 여기서 색을 바꾸면 함께 바뀜)">🧲 색 모으기</button>
      <span class="ds-sp"></span>
      <button type="button" class="ds-btn primary" data-ds="close">다 됐어요</button>
    </div>`;
  sheet.querySelector('.ds-body').scrollTop = scroll;
}

// 고르는 중: 견본만 바로 바꾸고, 손을 떼면(change) 저장
function preview(name, value) {
  S.values[name] = value;
  const live = root.querySelector('#dsLive');
  if (live) live.innerHTML = sampleHtml(S.values);
}

let saveTimer = null;
function commit(patch, { now = false } = {}) {
  S.css = writeDesign(S.css, patch, { kind: S.kind, flow: H.isFlow() });
  Object.assign(S, readDesign(S.css, S.kind));
  S.dirty = true;
  render();
  clearTimeout(saveTimer);
  const run = async () => {
    S.saving = true;
    try {
      await H.api('PUT', '/api/shared/css', { text: S.css });
      H.onSaved?.(S.css);
      countLoose().then((n) => { if (n !== S.loose) { S.loose = n; if (root.classList.contains('on')) render(); } });
    } catch (e) {
      H.toast(e.message, true);
    } finally {
      S.saving = false;
      const el = root.querySelector('#dsSaved');
      if (el) el.textContent = '✓ 앱에 반영됨';
    }
  };
  if (now) run();
  else saveTimer = setTimeout(run, 350);
}

// 모을 수 있는 색(여기 색과 같거나 아주 비슷한 박힌 색) 수
async function countLoose() {
  let n = 0;
  for (const id of H.regionIds()) {
    const css = await H.regionCss(id).catch(() => '');
    n += tokenizeCss(css, S.values, { also: [S.openValues] }).count;
  }
  return n;
}

async function unify() {
  const ids = H.regionIds();
  const plan = [];
  for (const id of ids) {
    const css = await H.regionCss(id).catch(() => null);
    if (css == null) continue;
    const r = tokenizeCss(css, S.values, { also: [S.openValues] });
    if (r.count) plan.push({ id, css: r.css, count: r.count });
  }
  const total = plan.reduce((s, p) => s + p.count, 0);
  if (!total) return H.toast('여기 색과 같거나 비슷한 색이 코드에 없어요. 다른 색은 그대로 둘게요');
  if (!(await H.confirm(`칸 ${plan.length}곳에서 색 ${total}개를 🎨 디자인 색으로 바꿀게요.\n바꾼 뒤에는 여기서 색을 고르면 그 부분도 함께 바뀝니다.\n(이전 코드는 자동 백업 · ↩ 되돌리기 가능)`, '🧲 색 모으기'))) return;
  for (const p of plan) await H.saveRegionCss(p.id, p.css);
  S.loose = await countLoose();
  render();
  H.reloadPreview();
  H.toast(`색 ${total}개를 모았어요 · 이제 🎨 에서 바꾸면 함께 바뀝니다`);
}

function close() {
  root?.classList.remove('on');
  document.body.classList.remove('ds-docked');
  setTimeout(() => { if (root && !root.classList.contains('on')) root.hidden = true; }, 220);
}

export async function openDesign() {
  if (!root) return;
  const { text } = await H.api('GET', '/api/shared/css');
  S = { css: text || '', original: text || '', kind: 'light', dirty: false, saving: false, loose: 0 };
  Object.assign(S, readDesign(S.css, S.kind));
  S.openValues = { ...S.values };
  if (root.hidden) recenter(root.querySelector('.ds-sheet'));
  root.hidden = false;
  // 넓은 화면: 창이 앱을 덮지 않게 편집 화면을 그만큼 좁힌다 (design.css body.ds-docked)
  document.body.classList.add('ds-docked');
  render();
  requestAnimationFrame(() => root.classList.add('on'));
  countLoose().then((n) => { S.loose = n; if (root.classList.contains('on')) render(); });
}

export function initDesignUi(hooks) {
  H = hooks;
  if (!document.querySelector('link[href$="design.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./design.css', import.meta.url).href;
    document.head.appendChild(link);
  }
  // 위쪽 막대: 🧭 길잡이 옆에 🎨 디자인
  if (!document.querySelector('#btnDesign')) {
    const b = Object.assign(document.createElement('button'), { id: 'btnDesign', type: 'button', className: 'btn small guide-btn', textContent: '🎨 디자인' });
    b.title = '색 · 글씨 크기 · 모서리 · 간격을 한곳에서 고르면 앱 전체가 함께 바뀝니다';
    const at = document.querySelector('#btnGuide') || document.querySelector('#btnFeatureMap');
    if (at) at.parentNode.insertBefore(b, at);
    else document.querySelector('.topbar')?.appendChild(b);
    b.addEventListener('click', () => openDesign().catch((e) => H.toast(e.message, true)));
  }
  root = Object.assign(document.createElement('div'), { className: 'ds-root', hidden: true });
  root.innerHTML = '<div class="ds-sheet" role="dialog" aria-label="디자인"></div>';
  document.body.appendChild(root);
  movable(root.querySelector('.ds-sheet'), '.ds-grab, .ds-head'); // 제목 줄을 끌어 옮기기
  root.addEventListener('input', (ev) => {
    const el = ev.target;
    const name = el.dataset.tok;
    if (!name) return;
    const d = TOKEN_DEFS.find((x) => x.name === name);
    if (el.type === 'range') {
      const num = root.querySelector(`[data-num="${CSS.escape(name)}"]`);
      if (num) num.textContent = el.value;
      preview(name, `${el.value}px`);
    } else if (el.type === 'color') {
      el.parentElement.style.background = el.value;
      if (d) preview(name, el.value);
    }
  });
  root.addEventListener('change', (ev) => {
    const el = ev.target;
    const name = el.dataset.tok;
    if (!name) return;
    commit({ [name]: el.type === 'range' ? Number(el.value) : el.value });
  });
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.ds === 'close') return close();
    if (b.dataset.ds === 'reset') {
      S.css = S.original;
      Object.assign(S, readDesign(S.css, S.kind));
      render();
      H.api('PUT', '/api/shared/css', { text: S.css }).then(() => H.onSaved?.(S.css)).catch((e) => H.toast(e.message, true));
      return H.toast('창을 열기 전 디자인으로 돌렸어요');
    }
    if (b.dataset.ds === 'unify') return unify().catch((e) => H.toast(e.message, true));
    if (b.dataset.kind) {
      S.kind = b.dataset.kind;
      Object.assign(S, readDesign(S.css, S.kind));
      return render();
    }
    if (b.dataset.mood) {
      const m = DESIGN_MOODS.find((x) => x.id === b.dataset.mood);
      S.css = applyPreset(S.css, m, { kind: S.kind, flow: H.isFlow() });
      return commit({}, { now: true });
    }
    if (b.dataset.quick) return commit({ '--primary': b.dataset.quick });
    if (b.dataset.choice) {
      const d = TOKEN_DEFS.find((x) => x.name === b.dataset.choice);
      return commit({ [d.name]: b.dataset.v });
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && root.classList.contains('on')) close();
  });
}

