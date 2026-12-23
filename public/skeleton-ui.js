// 화면 뼈대 편집 UI: 부품 서랍(끌어 넣기) · 캔버스 안 부품 끌기 · 부품 팝업 · 코드에서 뼈대 읽기 · 축소 그림
import {
  PART_KINDS, DRAWER_KINDS, PART_SOURCES, FIELD_LABEL, normalizePart, normalizeParts, partsHtml, partName,
  guessPartsFromText, newPartKey,
  normalizeComponents, instanceParts, componentUsages, isStale, detachParts, newComponentId, MAX_COMPONENTS, partLossWarning,
} from './skeleton.js';
import { flatten, getScreens, isContainer } from './tree.js';
import { josa } from './easy-words.js';
import { movable, recenter } from './float-win.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let H = null; // editor.js 가 넘겨 주는 연결 고리
let view = (() => { try { return localStorage.getItem('ide-skel-view') || 'skel'; } catch { return 'skel'; } })();
// 🧰 부품 서랍: 넓은 화면(1600px 이상)의 전문가 모드에서만 처음부터 열려 있고, 그 밖에는 [🧰 부품]을 눌렀을 때만 연다
// (처음부터 열려 있으면 1366px 배치 화면이 화면 목록·캔버스·서랍·대화 네 칸이 되어 캔버스가 화면의 40% 였고,
//  전문가 모드에서는 오른쪽 칸까지 더해 캔버스가 100px 남짓이었다 — 초보 선생님 흐름 검증 2026-12-22).
// 한 번이라도 열거나 닫았으면 그 뒤로는 그대로 따른다 ('1' 열림 · '0' 닫힘)
let drawerPref = (() => { try { return localStorage.getItem('ide-skel-drawer'); } catch { return null; } })();
const drawerIsOpen = () => (drawerPref === '1' || drawerPref === '0' ? drawerPref === '1' : document.body.classList.contains('pro-mode') && window.innerWidth >= 1600);
let selectedKey = '';
const undoStack = [];

export const skelView = () => view;
export const selectedPartKey = () => selectedKey;
// ⭐ 공통 부품 원본 목록 (layout.components — 고칠 때는 이 배열을 직접 바꾼다)
const comps = () => (H?.components ? H.components() : []);
const compOf = (id) => comps().find((c) => c.id === id);
const deep = (x) => JSON.parse(JSON.stringify(x));

// ── 코드에서 뼈대 읽기 (이미 만든 영역: view.html 을 보고 부품을 짐작) ──
const derivedCache = new Map();
const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const clip = (s, n = 24) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const KEYWORDS = [
  [/list|items|rows|log|history|record/i, () => ({ t: 'list', rows: 4 })],
  [/card|grid|board|seat|tiles/i, () => ({ t: 'cards', n: 8, per: 4 })],
  [/chart|graph|plot/i, () => ({ t: 'chart', text: '그래프' })],
  [/table/i, () => ({ t: 'table', cols: ['항목', '값1', '값2'], rows: 4 })],
  [/stat|summary|kpi|count/i, () => ({ t: 'stats', items: ['합계', '평균', '최고'] })],
  [/tab|seg/i, () => ({ t: 'seg', items: ['보기1', '보기2'] })],
];
export function partsFromHtml(html) {
  const src = String(html || '').trim();
  if (!src) return [];
  if (derivedCache.has(src)) return derivedCache.get(src);
  const doc = new DOMParser().parseFromString(`<body>${src}</body>`, 'text/html');
  const out = [];
  const push = (p) => { if (out.length < 12) out.push(p); };
  const labelOf = (el) => {
    const id = el.getAttribute('id');
    const lab = id && doc.querySelector(`label[for="${CSS.escape(id)}"]`);
    return clip(txt(lab) || el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.getAttribute('name') || '입력', 18);
  };
  const isBtn = (el) => el.tagName === 'BUTTON' || (el.tagName === 'INPUT' && /^(button|submit)$/i.test(el.type)) || el.getAttribute('role') === 'button';
  const walk = (el, depth) => {
    for (const c of el.children) {
      if (out.length >= 12) return;
      const tag = c.tagName;
      if (['SCRIPT', 'STYLE', 'TEMPLATE', 'DIALOG', 'NOSCRIPT'].includes(tag)) continue;
      const kids = [...c.children];
      if (/^H[12]$/.test(tag)) { push({ t: 'title', text: clip(txt(c)) || '제목' }); continue; }
      if (/^H[3-6]$/.test(tag) || tag === 'LEGEND') { push({ t: 'sec', text: clip(txt(c)) || '소제목' }); continue; }
      if (tag === 'TABLE') {
        const head = [...c.querySelectorAll('tr:first-child > th, thead th')].map((x) => clip(txt(x), 12)).filter(Boolean).slice(0, 8);
        push({ t: 'table', cols: head.length ? head : ['항목', '값1', '값2'], rows: Math.min(8, c.querySelectorAll('tbody tr').length || 4) });
        continue;
      }
      if (tag === 'UL' || tag === 'OL') {
        const lis = c.querySelectorAll(':scope > li');
        if (lis.length && [...lis].every((li) => li.children.length === 1 && isBtn(li.firstElementChild))) push({ t: 'chips', items: [...lis].map((li) => clip(txt(li), 10)).slice(0, 8) });
        else push({ t: 'list', rows: Math.max(3, Math.min(8, lis.length || 4)) });
        continue;
      }
      if (tag === 'CANVAS' || tag === 'SVG' || tag === 'svg') { push({ t: 'chart', text: c.getAttribute('aria-label') || '그래프' }); continue; }
      if (tag === 'IMG' || tag === 'VIDEO') { push({ t: 'image', text: clip(c.getAttribute('alt') || '그림', 14) }); continue; }
      if (isBtn(c)) {
        const run = [c];
        while (run.at(-1).nextElementSibling && isBtn(run.at(-1).nextElementSibling)) run.push(run.at(-1).nextElementSibling);
        push({ t: 'buttons', items: run.map((b) => clip(txt(b) || b.value || '버튼', 10)).slice(0, 5) });
        // 이어진 버튼은 건너뛴다
        for (let i = 1; i < run.length; i++) run[i].dataset.skSkip = '1';
        continue;
      }
      if (c.dataset?.skSkip) continue;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) {
        if (/^(checkbox|radio)$/i.test(c.type)) push({ t: 'toggles', items: [labelOf(c)] });
        else if (!/^hidden$/i.test(c.type)) push({ t: 'input', text: labelOf(c) });
        continue;
      }
      const fields = c.querySelectorAll('input:not([type=hidden]):not([type=button]):not([type=submit]), select, textarea');
      const buttons = [...c.querySelectorAll('button, input[type=button], input[type=submit]')];
      if (tag === 'FORM' || fields.length >= 2) {
        push({ t: 'form', items: [...fields].map(labelOf).slice(0, 6) });
        if (buttons.length) push({ t: 'buttons', items: buttons.map((b) => clip(txt(b) || b.value || '버튼', 10)).slice(0, 4) });
        continue;
      }
      if (kids.length >= 2 && kids.every(isBtn)) { push({ t: kids.length > 3 ? 'chips' : 'buttons', items: kids.map((b) => clip(txt(b) || '버튼', 10)).slice(0, 8) }); continue; }
      if (tag === 'NAV' && buttons.length + c.querySelectorAll('a').length >= 3) { push({ t: 'tabbar', items: [...c.querySelectorAll('a, button')].map((b) => clip(txt(b) || '탭', 8)).slice(0, 7) }); continue; }
      if ((tag === 'P' || tag === 'SMALL' || tag === 'SPAN') && txt(c)) { push({ t: 'text', n: Math.min(3, Math.max(1, Math.ceil(txt(c).length / 40))) }); continue; }
      // 비어 있는 상자(스크립트가 채움): id·class 이름으로 짐작
      if (!kids.length && !txt(c)) {
        const name = `${c.id} ${c.className}`;
        const hit = KEYWORDS.find(([re]) => re.test(name));
        if (hit) push(hit[1]());
        continue;
      }
      if (!kids.length && txt(c)) { push({ t: 'text', n: Math.min(3, Math.max(1, Math.ceil(txt(c).length / 40))) }); continue; }
      if (depth < 5) walk(c, depth + 1);
      else if (txt(c)) push({ t: 'text', n: 2 });
    }
  };
  walk(doc.body, 0);
  const parts = normalizeParts(out, 'code');
  derivedCache.set(src, parts);
  if (derivedCache.size > 200) derivedCache.delete(derivedCache.keys().next().value);
  return parts;
}

// 미리보기에서 실제로 그려진 영역 내용 (스크립트가 채우는 가져온 앱도 모양을 읽으려고)
const liveHtml = new Map();
// src: 미리보기 창(같은 출처일 때) 또는 { 영역 id: innerHTML } (미리보기가 다른 출처라 postMessage 로 받아 온 것)
export function captureLive(src) {
  try {
    let entries;
    if (src && typeof src === 'object' && !('document' in src) && !('postMessage' in src)) entries = Object.entries(src);
    else {
      const doc = src?.document;
      if (!doc) return false;
      entries = [...doc.querySelectorAll('section[data-region]')].map((el) => [el.dataset.region, el.innerHTML]);
    }
    let changed = false;
    for (const [id, raw] of entries) {
      const html = typeof raw === 'string' && raw.length <= 200000 ? raw : '';
      if (id && html && liveHtml.get(id) !== html) { liveHtml.set(id, html); changed = true; }
    }
    return changed;
  } catch {
    return false; // 미리보기가 다른 출처면 창을 직접 읽을 수 없다 (그때는 영역 html 묶음을 넘겨받는다)
  }
}

// 저장된 부품이 있으면 그것, 없으면 코드에서 읽은 것, 그것도 없으면 미리보기에 그려진 모양에서 읽은 것
export function effectiveParts(r, html = '') {
  if (Array.isArray(r?.parts) && r.parts.length) return r.parts;
  const fromCode = partsFromHtml(html);
  if (!r?.id || !liveHtml.has(r.id)) return fromCode;
  const fromLive = partsFromHtml(liveHtml.get(r.id));
  return fromLive.length > fromCode.length ? fromLive : fromCode;
}
// 쉬운 모드 ↔ 전문가 모드를 바꾼 뒤: 서랍을 따로 열고 닫은 적이 없으면 처음 값이 모드를 따르므로 다시 맞춘다
export function refreshSkelDrawer() { syncToolbar(); }
export function skelDrawerSpace() {
  return drawerIsOpen() && view === 'skel' ? 232 : 0;
}

// 끌기·고치기 전에 "코드에서 읽은" 부품을 영역에 실제로 붙여 둔다
function materialize(r) {
  if (Array.isArray(r.parts) && r.parts.length) return r.parts;
  r.parts = effectiveParts(r, H.htmlOf(r.id)).map((p) => ({ ...p, items: p.items && [...p.items], cols: p.cols && [...p.cols], k: newPartKey() }));
  return r.parts;
}

// ── 캔버스 영역 안 ──
export function regionSkeletonHtml(r, html = '') {
  const parts = effectiveParts(r, html);
  if (!parts.length) {
    const hasPrompt = Boolean(H?.promptOf(r.id)?.trim());
    return `<div class="sk-empty">부품 서랍에서 끌어 오세요${hasPrompt ? `<button type="button" class="btn tiny" data-skfill="${esc(r.id)}">✨ 요구사항으로 채우기</button>` : '<span class="muted">요구사항을 적으면 ✨ AI가 뼈대를 제안해요</span>'}</div>`;
  }
  return `<div class="sk-parts">${partsHtml(parts, { regionId: r.id, interactive: true, selectedKey, components: comps(), stale: (c) => isStale(r, c, H.hasCode?.(r.id)) })}</div>`;
}

// 넘치는 영역은 아래를 흐리게 (renderCanvas 뒤에 부름)
// 1줄 머리글처럼 낮은 영역에서 부품이 위아래로 쌓이면 눌려서 안 보이고 누를 수도 없다 → 옆으로 늘어놓는다
const ROW_MAX_H = 90;
const watched = new WeakSet();
export function markOverflow(root) {
  // 캔버스가 숨어 있을 때 그려지면 높이를 잴 수 없다 → 크기가 바뀌면(보이게 되면) 다시 잰다
  if (!watched.has(root) && typeof ResizeObserver === 'function') {
    watched.add(root);
    let raf = 0;
    new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => markOverflow(root)); }).observe(root);
  }
  root.querySelectorAll('.sk-parts').forEach((el) => {
    if (!el.clientWidth) return;
    el.classList.remove('row');
    const over = el.scrollHeight > el.clientHeight + 2;
    if (over && el.clientHeight < ROW_MAX_H && el.children.length > 1) el.classList.add('row');
    el.classList.toggle('fade', !el.classList.contains('row') && el.scrollHeight > el.clientHeight + 2);
  });
}
// 부품을 넣은 뒤에도 영역이 좁아 다 안 보이면 알려 준다
function warnIfCramped(id) {
  setTimeout(() => {
    const el = document.querySelector(`#canvas [data-id="${CSS.escape(id)}"] .sk-parts`);
    if (!el) return;
    const cramped = el.classList.contains('row') ? el.scrollWidth > el.clientWidth + 2 : el.scrollHeight > el.clientHeight + 2;
    if (cramped) H.toast('이 칸이 좁아서 부품이 다 안 보여요. 칸 아래쪽 가장자리를 끌어 늘리거나, 부품을 다른 칸으로 옮겨 주세요', true);
  }, 60);
}

// ── 축소 그림 ──
function boxesHtml(regions, grid, partsOf) {
  const cols = grid?.cols || 12;
  const rows = grid?.rows || 12;
  return regions.map((r) => {
    const parts = partsOf(r);
    const pos = `left:calc(${(r.x / cols) * 100}% + 3px);top:calc(${(r.y / rows) * 100}% + 3px);width:calc(${(r.w / cols) * 100}% - 6px);height:calc(${(r.h / rows) * 100}% - 6px)`;
    return `<div class="sk-box" style="--c:${esc(r.color || '#888')};${pos}">${parts.length ? `<div class="sk-parts">${partsHtml(parts, { components: comps() })}</div>` : `<em>${esc(r.title || r.id)}</em>`}</div>`;
  }).join('');
}
export function screenShotHtml(sc, grid) {
  const regs = (sc.regions || []).filter((r) => Number.isFinite(r.x));
  if (!regs.length) return '';
  return `<div class="sk-shot"><div class="sk-scale" style="height:500px">${boxesHtml(regs, grid || sc.grid, (r) => effectiveParts(r, H?.htmlOf(r.id) || ''))}</div></div>`;
}
// 워크플로 ② 추천안: lp = { cols, rows, fill, regions:[{id,x,y,w,h}] }, regs = 추천 영역(부품 포함)
export function proposalShotHtml(lp, regs, lookup = () => null) {
  const boxes = (lp.regions || []).map((p) => {
    const n = regs.find((x) => x.id === p.id) || {};
    const r = lookup(p.id) || {};
    return { ...p, title: n.title || r.title || p.id, color: n.color || r.color || '#888', parts: normalizeParts(n.parts || r.parts) };
  });
  const ratio = lp.fill ? 0.625 : Math.max(4, lp.rows || 12) / (lp.cols || 12);
  return `<div class="sk-shot layout-preview sk-preview" style="aspect-ratio:${1 / ratio}"><div class="sk-scale" style="height:${Math.round(800 * ratio)}px">${boxesHtml(boxes, { cols: lp.cols, rows: lp.rows }, (r) => r.parts)}</div></div>`;
}
function fitShots(root = document) {
  root.querySelectorAll('.sk-shot').forEach((shot) => {
    const inner = shot.firstElementChild;
    if (inner && shot.clientWidth) inner.style.transform = `scale(${shot.clientWidth / 800})`;
  });
}
const shotObserver = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => entries.forEach((e) => fitShots(e.target.parentElement || document))) : null;
function watchShots() {
  document.querySelectorAll('.sk-shot:not([data-sk-fit])').forEach((el) => {
    el.dataset.skFit = '1';
    shotObserver?.observe(el);
  });
  fitShots();
}

// ── 부품 서랍 ──
// 맨 위: ⭐ 공통 부품 (한 번 만들고 여러 화면에 끌어다 씀)
function compsHtml() {
  const list = normalizeComponents(comps());
  const all = H?.layout ? flatten(H.layout()) : [];
  const head = `<div class="sk-tiles-head">⭐ 공통 부품 <span class="muted">${list.length ? '끌어다 놓으면 같은 부품이 들어가요' : ''}</span></div>`;
  if (!list.length) return `${head}<div class="sk-comp-empty">부품을 누르고 <b>⭐ 공통 부품으로</b>를 고르면 여기에 생겨요. 원본을 한 번 고치면 쓰는 곳이 모두 바뀌어요.</div>`;
  return `${head}<div class="sk-comp-tiles">${list.map((c) => {
    const n = componentUsages(all, c.id).length;
    return `<div class="sk-tile sk-comp-tile" data-skcomp="${esc(c.id)}" title="${esc(c.name)} — 칸 위로 끌어 놓기 · 누르면 원본 고치기">
      <div class="ic"><div>${partsHtml(c.parts)}</div></div>
      <div class="nm">⭐ ${esc(c.name)} <span class="muted">${n}곳</span></div></div>`;
  }).join('')}</div>`;
}
function refreshComps() {
  const el = document.querySelector('#skComps');
  if (el) el.innerHTML = compsHtml();
}
function drawerHtml() {
  const tiles = DRAWER_KINDS.map((t) => `<div class="sk-tile" data-skkind="${t}" title="${esc(PART_KINDS[t].name)} — 칸 위로 끌어 놓기 (누르면 고른 칸 맨 아래에 추가)">
      <div class="ic"><div>${partsHtml([normalizePart({ t, ...PART_KINDS[t].d() })])}</div></div>
      <div class="nm">${esc(PART_KINDS[t].name)}</div></div>`).join('');
  return `<div class="sk-drawer-head">🧰 부품 서랍<button type="button" data-skdrawer-close title="서랍 닫기">✕</button></div>
    <div class="sk-comps" id="skComps">${compsHtml()}</div>
    <div class="sk-tiles-head">기본 부품</div>
    <div class="sk-tiles">${tiles}</div>
    <div class="sk-drawer-foot">
      <button type="button" class="btn small" data-skfill-all style="width:100%;margin-bottom:6px">✨ 빈 칸 뼈대 모두 채우기</button>
      칸을 만들 때 이 뼈대가 AI 에게 설계도로 함께 갑니다. 부품을 누르면 글자·개수를 고칠 수 있어요. <b>Ctrl+Z</b> 되돌리기
    </div>`;
}

function mountToolbar() {
  const bar = document.querySelector('#stageBar');
  if (!bar || bar.querySelector('.sk-viewseg')) return;
  const seg = document.createElement('div');
  seg.className = 'seg sk-viewseg';
  seg.title = '칸 안을 어떻게 보여 줄지';
  seg.innerHTML = `<button type="button" data-skview="skel">🦴 뼈대</button><button type="button" data-skview="box">▭ 상자</button>`;
  const tog = document.createElement('button');
  tog.type = 'button';
  tog.className = 'btn ghost small';
  tog.id = 'btnSkDrawer';
  tog.textContent = '🧰 부품';
  tog.title = '부품 서랍 열기/닫기';
  const spacer = bar.querySelector('.spacer');
  bar.insertBefore(seg, spacer);
  bar.insertBefore(tog, spacer);
  const wrap = document.querySelector('#canvasWrap');
  const dr = document.createElement('aside');
  dr.className = 'sk-drawer';
  dr.id = 'skDrawer';
  dr.innerHTML = drawerHtml();
  wrap.style.position = 'relative';
  wrap.appendChild(dr);
  syncToolbar();
}
function syncToolbar() {
  document.querySelectorAll('[data-skview]').forEach((b) => b.classList.toggle('on', b.dataset.skview === view));
  const show = drawerIsOpen() && view === 'skel';
  const dr = document.querySelector('#skDrawer');
  if (dr) dr.hidden = !show;
  const tog = document.querySelector('#btnSkDrawer');
  if (tog) { tog.classList.toggle('on', show); tog.hidden = view !== 'skel'; }
  const wrap = document.querySelector('#canvasWrap');
  if (wrap) wrap.style.paddingRight = show ? `${16 + skelDrawerSpace()}px` : '';
}

// ── 되돌리기 ──
function remember(regions, label, withComps = false) {
  undoStack.push({ label, comps: withComps ? deep(comps()) : null, items: regions.map((r) => ({ r, parts: r.parts ? JSON.parse(JSON.stringify(r.parts)) : undefined })) });
  if (undoStack.length > 50) undoStack.shift();
}
function undo() {
  const last = undoStack.pop();
  if (!last) return false;
  for (const { r, parts } of last.items) {
    if (parts) r.parts = parts;
    else delete r.parts;
  }
  if (last.comps) comps().splice(0, Infinity, ...last.comps);
  commit();
  H.toast(`되돌렸어요 (${last.label})`);
  return true;
}
function commit() {
  H.save();
  H.rerender();
  refreshComps();
}

// ── 끌기 ──
let D = null;
const regionEl = (x, y) => {
  const el = document.elementFromPoint(x, y)?.closest('#canvas .region[data-id]');
  if (!el || el.classList.contains('ghost') || el.classList.contains('container')) return null;
  return el;
};
function clearMarks() {
  document.querySelectorAll('.sk-drop-line').forEach((e) => e.remove());
  document.querySelectorAll('.sk-drop').forEach((e) => e.classList.remove('sk-drop'));
}
function dropTarget(ev) {
  const el = regionEl(ev.clientX, ev.clientY);
  if (!el) return null;
  const r = H.getRegion(el.dataset.id);
  if (!r) return null;
  const kids = [...el.querySelectorAll('.sk-parts > .sk-part')];
  const row = Boolean(el.querySelector('.sk-parts.row'));
  let idx = kids.length;
  for (let i = 0; i < kids.length; i++) {
    const b = kids[i].getBoundingClientRect();
    if (row ? ev.clientX < b.left + b.width / 2 : ev.clientY < b.top + b.height / 2) { idx = i; break; }
  }
  return { el, r, idx, kids };
}
function onDown(ev) {
  if (ev.button !== 0) return;
  const part = ev.target.closest('#canvas [data-pk]');
  const tile = ev.target.closest('.sk-tile');
  if (!part && !tile) return;
  ev.preventDefault();
  ev.stopPropagation();
  clearTimeout(D?.hold);
  D = part
    ? { kind: 'part', pk: part.dataset.pk, rid: part.dataset.prid, x0: ev.clientX, y0: ev.clientY }
    : tile.dataset.skcomp
      ? { kind: 'comp', cid: tile.dataset.skcomp, x0: ev.clientX, y0: ev.clientY }
      : { kind: 'tile', t: tile.dataset.skkind, x0: ev.clientX, y0: ev.clientY };
  // 휴대폰·태블릿: 칸 안의 부품을 움직이지 않고 꾹 누르면(0.5초) 그 칸을 여러 칸 고르기에 넣는다 (editor.js 의 칸 꾹 누르기와 같음).
  // 휴대폰 캔버스에서는 칸 대부분이 부품으로 덮여 있어 칸만 꾹 누르기가 어려웠다 (2026-12-15 MCP 전체 검사)
  if (part && ev.pointerType && ev.pointerType !== 'mouse' && H.longPressRegion) {
    const d = D;
    d.hold = setTimeout(() => {
      if (D !== d || d.started) return;
      D = null;
      H.longPressRegion(d.rid);
    }, 500);
  }
}
function onMove(ev) {
  if (!D) return;
  if (!D.started) {
    if (Math.hypot(ev.clientX - D.x0, ev.clientY - D.y0) < 6) return;
    D.started = true;
    clearTimeout(D.hold);
    document.body.classList.add('sk-dragging');
    D.g = document.createElement('div');
    D.g.className = 'sk-ghost';
    if (D.kind === 'part') {
      const r = H.getRegion(D.rid);
      const p = r && effectiveParts(r, H.htmlOf(r.id)).find((x) => x.k === D.pk);
      D.g.textContent = `🦴 ${partName(p)}`;
      document.querySelector(`#canvas [data-pk="${CSS.escape(D.pk)}"]`)?.classList.add('sk-dragging');
    } else if (D.kind === 'comp') D.g.textContent = `⭐ ${compOf(D.cid)?.name || '공통 부품'}`;
    else D.g.textContent = `＋ ${PART_KINDS[D.t].name}`;
    document.body.appendChild(D.g);
  }
  D.g.style.left = `${ev.clientX}px`;
  D.g.style.top = `${ev.clientY}px`;
  clearMarks();
  D.tg = dropTarget(ev);
  if (D.tg) {
    D.tg.el.classList.add('sk-drop');
    const box = D.tg.el.querySelector('.sk-parts') || D.tg.el.querySelector('.sk-empty');
    if (box) {
      const line = document.createElement('div');
      line.className = 'sk-drop-line';
      if (box.classList.contains('sk-parts')) box.insertBefore(line, D.tg.kids[D.tg.idx] || null);
      else box.prepend(line);
    }
  }
}
function onUp() {
  if (!D) return;
  const d = D;
  D = null;
  clearTimeout(d.hold);
  d.g?.remove();
  clearMarks();
  document.body.classList.remove('sk-dragging');
  document.querySelectorAll('.sk-dragging').forEach((e) => e.classList.remove('sk-dragging'));
  if (!d.started) return tap(d);
  if (!d.tg) return H.rerender();
  if (!H.canEdit()) return H.toast('태블릿·모바일 배치에서는 위치만 바꿉니다. 뼈대는 🖥 데스크톱에서 고쳐 주세요', true);
  const to = d.tg.r;
  if (d.kind === 'comp') {
    const c = compOf(d.cid);
    if (!c) return H.rerender();
    remember([to], '공통 부품 넣기');
    const list = materialize(to);
    const p = { t: 'use', ref: c.id, k: newPartKey(), src: 'me' };
    list.splice(Math.min(d.tg.idx, list.length), 0, p);
    selectedKey = p.k;
    H.select(to.id);
    commit();
    H.toast(`"${to.title || to.id}"에 ⭐ ${josa(c.name, '을/를')} 넣었어요 · 원본을 고치면 여기도 같이 바뀌어요`);
    warnIfCramped(to.id);
    return;
  }
  if (d.kind === 'tile') {
    remember([to], '부품 추가');
    const list = materialize(to);
    const p = normalizePart({ t: d.t, ...PART_KINDS[d.t].d() }, 'me');
    list.splice(Math.min(d.tg.idx, list.length), 0, p);
    selectedKey = p.k;
    H.select(to.id);
    commit();
    H.toast(`"${to.title || to.id}"에 ${josa(PART_KINDS[d.t].name, '을/를')} 넣었어요 · 누르면 글자를 고칠 수 있어요`);
    warnIfCramped(to.id);
    return;
  }
  const from = H.getRegion(d.rid);
  if (!from) return;
  remember(from === to ? [from] : [from, to], '부품 옮기기');
  const src = materialize(from);
  const i = src.findIndex((p) => p.k === d.pk);
  if (i < 0) return H.rerender();
  const [p] = src.splice(i, 1);
  const dst = materialize(to);
  let idx = d.tg.idx;
  if (from === to && i < idx) idx--;
  dst.splice(Math.max(0, Math.min(idx, dst.length)), 0, p);
  if (p.src === 'code') p.src = 'me';
  selectedKey = p.k;
  commit();
  if (from !== to) H.toast(`${josa(partName(p), '을/를')} ${josa(`"${to.title || to.id}"`, '으로/로')} 옮겼어요 · 칸을 다시 만들 때 반영돼요`);
}
function tap(d) {
  if (d.kind === 'comp') return openComponentSheet(d.cid);
  if (d.kind === 'tile') {
    const r = H.selected() && H.getRegion(H.selected());
    if (!r || !H.canEdit()) return H.toast('부품을 칸 위로 끌어다 놓으세요 (칸을 먼저 고르면 눌러서 넣을 수도 있어요)');
    remember([r], '부품 추가');
    const p = normalizePart({ t: d.t, ...PART_KINDS[d.t].d() }, 'me');
    materialize(r).push(p);
    selectedKey = p.k;
    commit();
    return openPartSheet(r.id, p.k);
  }
  H.select(d.rid);
  selectedKey = d.pk;
  H.rerender();
  openPartSheet(d.rid, d.pk);
}

// ── 부품 팝업: 화면 가운데에 뜨는 창 (win). 위 손잡이 줄과 제목을 끌어 옮기고, 두 번 누르면 가운데로 ──
// sheet 는 창 안의 내용 칸 (넘치면 이 칸만 굴러서 손잡이 줄은 늘 보임)
let win;
let sheet;
let scrim;
function closeSheet() {
  win?.classList.remove('on');
  scrim?.classList.remove('on');
}
// 손가락으로 부품을 톡 눌러 창을 열면(손을 뗄 때 열림), 같은 누름의 click 이 막 뜬 창의 바로 그 자리 단추에 떨어진다
// → 부품 종류가 저절로 바뀌거나(종류 단추) 창이 바로 닫혔다(바깥 가림막). 창이 뜬 직후의 click 한 번은 받지 않는다
let sheetShownAt = 0;
function showSheet() {
  if (!win.classList.contains('on')) { recenter(win); sheetShownAt = performance.now(); }
  win.classList.add('on');
  scrim.classList.add('on');
}
function openPartSheet(rid, pk) {
  const r = H.getRegion(rid);
  if (!r) return;
  const editable = H.canEdit();
  const list = effectiveParts(r, H.htmlOf(r.id));
  let p = list.find((x) => x.k === pk);
  if (!p) return;
  if (p.t === 'use') return openInstanceSheet(rid, pk);
  const fieldHtml = (f) => {
    const v = p[f];
    if (['rows', 'n', 'per'].includes(f)) {
      const max = f === 'per' ? 12 : f === 'n' ? 40 : 20;
      return `<label class="sk-fld"><span>${FIELD_LABEL[f]}: <b data-skv="${f}">${v ?? ''}</b></span><input type="range" min="1" max="${max}" value="${v ?? 3}" data-skf="${f}"></label>`;
    }
    const list2 = ['items', 'actions', 'cols'].includes(f);
    return `<label class="sk-fld"><span>${FIELD_LABEL[f] || f}${list2 ? ' <span class="muted">(쉼표로 나누기)</span>' : ''}</span><input type="text" value="${esc(list2 ? (v || []).join(', ') : v || '')}" data-skf="${f}"></label>`;
  };
  const render = () => {
    sheet.style.setProperty('--c', r.color || '#5b5bd6');
    sheet.innerHTML = `<h3><i></i>🦴 ${esc(partName(p))}</h3>
      <div class="sub">${esc(r.title || r.id)} 칸 · ${PART_SOURCES[p.src] || ''}${editable ? '' : ' · 태블릿·모바일 배치에서는 보기만 됩니다'}</div>
      <label class="sk-fld"><span>부품 종류</span><div class="sk-kindpick">${DRAWER_KINDS.map((t) => `<button type="button" data-skkindset="${t}" class="${t === p.t ? 'on' : ''}">${esc(PART_KINDS[t].name)}</button>`).join('')}</div></label>
      ${PART_KINDS[p.t].fields.map(fieldHtml).join('')}
      <label class="sk-fld"><span>AI 에게 덧붙일 말 <span class="muted">(선택)</span></span><textarea data-skf="note" placeholder="예: 누르면 가운데에 작은 창이 떠서 출결을 고름">${esc(p.note || '')}</textarea></label>
      <div class="sk-acts">
        <button type="button" class="btn small" data-skact="up">↑ 위로</button>
        <button type="button" class="btn small" data-skact="down">↓ 아래로</button>
        <button type="button" class="btn small" data-skact="dup">⧉ 복제</button>
        <button type="button" class="btn small danger" data-skact="del">🗑 빼기</button>
        <span class="spacer"></span>
        <button type="button" class="btn small" data-skact="mkcomp" title="이 부품을 원본으로 두고 다른 칸·화면에도 똑같이 넣기">⭐ 공통 부품으로</button>
        <button type="button" class="btn small" data-skact="refill" title="요구사항을 보고 이 칸 뼈대를 새로 짭니다">✨ 칸 다시 짜기</button>
        <button type="button" class="btn small primary" data-skact="close">다 됐어요</button>
      </div>`;
    sheet.querySelectorAll('input, textarea, button[data-skact]:not([data-skact=close]), [data-skkindset]').forEach((el) => { if (!editable) el.disabled = true; });
  };
  let remembered = false;
  const touch = () => {
    if (!remembered) { remember([r], '부품 고치기'); remembered = true; }
    const parts = materialize(r);
    p = parts.find((x) => x.k === pk) || parts[list.indexOf(p)] || p;
    pk = p.k;
    if (p.src !== 'me') p.src = 'me';
    return parts;
  };
  sheet.oninput = (ev) => {
    const f = ev.target.dataset.skf;
    if (!f) return;
    touch();
    let v = ev.target.value;
    if (['items', 'actions', 'cols'].includes(f)) v = v.split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 12);
    else if (['rows', 'n', 'per'].includes(f)) {
      v = Number(v);
      const lab = sheet.querySelector(`[data-skv="${f}"]`);
      if (lab) lab.textContent = v;
    } else v = v.slice(0, f === 'note' ? 200 : 60);
    p[f] = v;
    selectedKey = p.k;
    H.save();
    H.rerender();
  };
  sheet.onclick = async (ev) => {
    const kind = ev.target.closest('[data-skkindset]')?.dataset.skkindset;
    if (kind && kind !== p.t) {
      const parts = touch();
      const next = normalizePart({ ...PART_KINDS[kind].d(), text: p.text, items: p.items, note: p.note, t: kind, k: p.k }, 'me');
      parts[parts.indexOf(p)] = next;
      p = next;
      commit();
      return render();
    }
    const a = ev.target.closest('[data-skact]')?.dataset.skact;
    if (!a) return;
    if (a === 'close') return closeSheet();
    if (a === 'refill') { closeSheet(); return fillRegion(r.id, true); }
    if (a === 'mkcomp') return askComponentName(r, p);
    if (a === 'del') {
      const warn = partLossWarning(list, p);
      if (warn && !(await H.confirm(warn, '그래도 빼기'))) return;
    }
    const parts = touch();
    const i = parts.indexOf(p);
    if (a === 'up' && i > 0) parts.splice(i - 1, 0, ...parts.splice(i, 1));
    if (a === 'down' && i < parts.length - 1) parts.splice(i + 1, 0, ...parts.splice(i, 1));
    if (a === 'dup') {
      const c = normalizePart({ ...JSON.parse(JSON.stringify(p)), k: newPartKey() }, 'me');
      parts.splice(i + 1, 0, c);
    }
    if (a === 'del') {
      parts.splice(i, 1);
      closeSheet();
      H.toast('부품을 뺐어요 · Ctrl+Z 로 되돌리기');
    }
    commit();
  };
  render();
  showSheet();
}

// ───────────── ⭐ 공통 부품 (피그마 컴포넌트처럼: 원본 한 곳 → 여러 영역·화면에서 가져다 씀) ─────────────
const OVER_OK = ['text', 'sub', 'items', 'actions', 'btn', 'link'];
const LIST_F = ['items', 'actions', 'cols'];
const valueOf = (v) => (Array.isArray(v) ? v.join(', ') : v ?? '');
const parseField = (f, raw) => {
  if (LIST_F.includes(f)) return String(raw).split(/[,，]/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
  if (['rows', 'n', 'per'].includes(f)) return Number(raw);
  return String(raw).slice(0, f === 'note' ? 200 : 60);
};
function fieldInput(p, f, attrs = '') {
  const v = p[f];
  if (['rows', 'n', 'per'].includes(f)) {
    const max = f === 'per' ? 12 : f === 'n' ? 40 : 20;
    return `<label class="sk-fld"><span>${FIELD_LABEL[f]}: <b data-skv="${f}">${v ?? ''}</b></span><input type="range" min="1" max="${max}" value="${v ?? 3}" data-skf="${f}" ${attrs}></label>`;
  }
  return `<label class="sk-fld"><span>${FIELD_LABEL[f] || f}${LIST_F.includes(f) ? ' <span class="muted">(쉼표로 나누기)</span>' : ''}</span><input type="text" value="${esc(valueOf(v))}" data-skf="${f}" ${attrs}></label>`;
}
const usagesOf = (cid) => (H.layout ? componentUsages(flatten(H.layout()), cid) : []);
const screenTitle = (sid) => {
  const l = H.layout?.();
  if (!l || !Array.isArray(l.screens) || !l.screens.length) return '';
  return getScreens(l).find((s) => s.id === sid)?.title || sid;
};
const placeOf = (u) => `${screenTitle(u.screen) ? `${screenTitle(u.screen)} › ` : ''}${u.region.title || u.region.id}`;
function openDrawer() {
  if (drawerIsOpen() && view === 'skel') return;
  drawerPref = '1';
  view = 'skel';
  try { localStorage.setItem('ide-skel-drawer', '1'); localStorage.setItem('ide-skel-view', 'skel'); } catch {}
  syncToolbar();
  H.fit?.();
}

// 부품(또는 영역 뼈대 전체)을 공통 부품 원본으로
function askComponentName(r, p) {
  if (comps().length >= MAX_COMPONENTS) return H.toast(`공통 부품은 ${MAX_COMPONENTS}개까지 만들 수 있어요`, true);
  const eff = effectiveParts(r, H.htmlOf(r.id));
  const all = eff.filter((x) => x.t !== 'use');
  const idx = Math.max(0, eff.indexOf(p));
  let whole = false;
  const guess = String(p.text || '').slice(0, 20) || (/상단|헤더|머리/.test(r.title || '') ? '머리글' : partName(p));
  sheet.style.setProperty('--c', r.color || '#5b5bd6');
  const draw = () => {
    sheet.innerHTML = `<h3><i></i>⭐ 공통 부품 만들기</h3>
      <div class="sub">원본을 한 곳에 두고 여러 칸·화면에 똑같이 넣어요. 원본을 고치면 쓰는 곳이 모두 바뀌어요.</div>
      <label class="sk-fld"><span>이름</span><input type="text" id="skCompName" value="${esc(guess)}" maxlength="30" placeholder="예: 머리글, 학생 카드"></label>
      <label class="sk-fld"><span>무엇을 묶을까요?</span><div class="sk-kindpick">
        <button type="button" data-skwhole="0" class="${whole ? '' : 'on'}">이 부품만 (${esc(partName(p))})</button>
        ${all.length > 1 ? `<button type="button" data-skwhole="1" class="${whole ? 'on' : ''}">이 칸 뼈대 전체 (${all.length}개)</button>` : ''}
      </div></label>
      <div class="sk-comp-pre"><div class="sk-parts">${partsHtml(whole ? all : [p])}</div></div>
      <div class="sk-acts"><span class="spacer"></span>
        <button type="button" class="btn small" data-skmk="cancel">취소</button>
        <button type="button" class="btn small primary" data-skmk="ok">⭐ 만들기</button></div>`;
  };
  draw();
  sheet.oninput = null;
  sheet.onclick = (ev) => {
    const w = ev.target.closest('[data-skwhole]');
    if (w) {
      const name = sheet.querySelector('#skCompName')?.value;
      whole = w.dataset.skwhole === '1';
      draw();
      sheet.querySelector('#skCompName').value = name;
      return;
    }
    const a = ev.target.closest('[data-skmk]')?.dataset.skmk;
    if (a === 'cancel') return openPartSheet(r.id, p.k);
    if (a !== 'ok') return;
    const name = (sheet.querySelector('#skCompName')?.value || '').trim().slice(0, 30) || '공통 부품';
    remember([r], '공통 부품 만들기', true);
    const parts = materialize(r);
    const picked = whole ? parts.filter((x) => x.t !== 'use') : [parts.find((x) => x.k === p.k) || parts[idx]].filter(Boolean);
    if (!picked.length) return closeSheet();
    const comp = { id: newComponentId(), name, rev: 1, parts: normalizeParts(deep(picked).map((x) => ({ ...x, src: 'me' })), 'me', { noUse: true }) };
    comps().push(comp);
    const inst = { t: 'use', ref: comp.id, k: newPartKey(), src: 'me' };
    const at = parts.indexOf(picked[0]);
    r.parts = parts.filter((x) => !picked.includes(x));
    r.parts.splice(Math.max(0, Math.min(at, r.parts.length)), 0, inst);
    // 이 영역 코드는 이 모양에서 나왔으므로 "반영됨"
    r.cmpBuilt = { ...(r.cmpBuilt || {}), [comp.id]: comp.rev };
    selectedKey = inst.k;
    closeSheet();
    openDrawer();
    commit();
    H.toast(`⭐ ${josa(`"${name}"`, '을/를')} 만들었어요 · 부품 서랍 맨 위에서 다른 칸·화면으로 끌어 놓으세요`);
  };
}

// 영역 안 공통 부품 하나: 이 곳만 글자 바꾸기 · 원본 고치기 · 연결 끊기
function openInstanceSheet(rid, pk) {
  const r = H.getRegion(rid);
  const p = r?.parts?.find((x) => x.k === pk);
  if (!p) return;
  const c = compOf(p.ref);
  sheet.style.setProperty('--c', r.color || '#5b5bd6');
  let remembered = false;
  const draw = () => {
    if (!c) {
      sheet.innerHTML = `<h3><i></i>⭐ 지운 공통 부품</h3><div class="sub">원본이 지워졌어요. 이 자리는 빼 주세요.</div>
        <div class="sk-acts"><span class="spacer"></span><button type="button" class="btn small danger" data-skact="del">🗑 빼기</button><button type="button" class="btn small primary" data-skact="close">닫기</button></div>`;
      return;
    }
    const n = usagesOf(c.id).length;
    const stale = isStale(r, c, H.hasCode?.(r.id));
    const rows = c.parts.flatMap((x) => (PART_KINDS[x.t]?.fields || []).filter((f) => OVER_OK.includes(f)).map((f) => {
      const ov = p.over?.[x.k]?.[f];
      return `<label class="sk-fld"><span>${esc(partName(x))} · ${FIELD_LABEL[f] || f}</span><input type="text" data-ovk="${esc(x.k)}" data-ovf="${f}" value="${esc(valueOf(ov))}" placeholder="${esc(valueOf(x[f]))} (원본 그대로)"></label>`;
    }));
    sheet.innerHTML = `<h3><i></i>⭐ ${esc(c.name)}</h3>
      <div class="sub">${esc(r.title || r.id)} 칸 · 공통 부품 · ${n}곳에서 씀${stale ? ' · <b>🔄 원본을 고친 뒤 아직 코드에 반영 안 됨</b>' : ''}</div>
      <div class="sk-comp-pre" id="skInstPre"><div class="sk-parts">${partsHtml(instanceParts(c, p.over))}</div></div>
      ${rows.length ? `<div class="sk-sub-h">이 곳만 글자 바꾸기 <span class="muted">(비우면 원본 글자)</span></div>${rows.join('')}` : ''}
      <div class="sk-acts">
        <button type="button" class="btn small primary" data-skact="edit">✏️ 원본 고치기 (${n}곳 모두)</button>
        ${p.over ? '<button type="button" class="btn small" data-skact="reset">↺ 원본 글자로</button>' : ''}
        <button type="button" class="btn small" data-skact="up">↑</button>
        <button type="button" class="btn small" data-skact="down">↓</button>
        <button type="button" class="btn small" data-skact="detach" title="이 곳만 원본과 끊고 일반 부품으로 바꿉니다">🔗 연결 끊기</button>
        <button type="button" class="btn small danger" data-skact="del">🗑 빼기</button>
        <span class="spacer"></span>
        <button type="button" class="btn small" data-skact="close">다 됐어요</button>
      </div>`;
  };
  draw();
  sheet.oninput = (ev) => {
    const k = ev.target.dataset.ovk;
    const f = ev.target.dataset.ovf;
    if (!k || !f) return;
    if (!remembered) { remember([r], '이 곳만 바꾸기'); remembered = true; }
    const v = parseField(f, ev.target.value);
    const empty = Array.isArray(v) ? !v.length : !String(v).trim();
    p.over ||= {};
    p.over[k] ||= {};
    if (empty) delete p.over[k][f];
    else p.over[k][f] = v;
    if (!Object.keys(p.over[k]).length) delete p.over[k];
    if (!Object.keys(p.over).length) delete p.over;
    const pre = sheet.querySelector('#skInstPre');
    if (pre && c) pre.innerHTML = `<div class="sk-parts">${partsHtml(instanceParts(c, p.over))}</div>`;
    H.save();
    H.rerender();
  };
  sheet.onclick = (ev) => {
    const a = ev.target.closest('[data-skact]')?.dataset.skact;
    if (!a) return;
    if (a === 'close') return closeSheet();
    if (a === 'edit') return openComponentSheet(c.id);
    const parts = r.parts;
    const i = parts.indexOf(p);
    remember([r], a === 'detach' ? '연결 끊기' : '공통 부품 고치기');
    if (a === 'reset') { delete p.over; commit(); return draw(); }
    if (a === 'up' && i > 0) parts.splice(i - 1, 0, ...parts.splice(i, 1));
    if (a === 'down' && i < parts.length - 1) parts.splice(i + 1, 0, ...parts.splice(i, 1));
    if (a === 'detach' && c) {
      parts.splice(i, 1, ...detachParts(c, p));
      closeSheet();
      H.toast(`이 곳만 원본과 끊었어요 · 이제 "${c.name}" 원본을 고쳐도 여기는 그대로예요`);
    }
    if (a === 'del') {
      parts.splice(i, 1);
      closeSheet();
      H.toast('공통 부품을 이 칸에서 뺐어요 · Ctrl+Z 로 되돌리기');
    }
    commit();
  };
  showSheet();
}

// 공통 부품 원본 고치기: 여기서 고치면 쓰는 곳이 모두 바뀐다
function openComponentSheet(cid) {
  const c = compOf(cid);
  if (!c) return;
  let sel = '';
  let bumped = false;
  let adding = false;
  sheet.style.setProperty('--c', '#7048e8');
  const touch = () => {
    if (bumped) return;
    remember(usagesOf(c.id).map((u) => u.region), `"${c.name}" 원본 고치기`, true);
    c.rev = (c.rev || 1) + 1;
    bumped = true;
  };
  const changed = () => {
    H.save();
    H.rerender();
    refreshComps();
    const pre = sheet.querySelector('#skCompPre');
    if (pre) pre.innerHTML = `<div class="sk-parts">${partsHtml(c.parts)}</div>`;
    const st = sheet.querySelector('#skCompStale');
    if (st) st.outerHTML = staleBtn();
  };
  const staleList = () => usagesOf(c.id).filter((u) => isStale(u.region, c, H.hasCode?.(u.region.id)));
  const staleBtn = () => {
    const n = staleList().length;
    return `<button type="button" id="skCompStale" class="btn small${n ? ' primary' : ''}" data-skc="sync" ${n ? '' : 'disabled'} title="원본을 고친 뒤 이미 만든 칸 코드를 AI 가 새 모양으로 고칩니다">🔄 코드에 반영${n ? ` (${n}곳)` : ' 끝'}</button>`;
  };
  const draw = () => {
    const uses = usagesOf(c.id);
    sheet.innerHTML = `<h3><i></i>⭐ 원본: ${esc(c.name)}</h3>
      <div class="sub">여기서 고치면 쓰는 곳 <b>${uses.length}곳</b>이 모두 함께 바뀌어요</div>
      <label class="sk-fld"><span>이름</span><input type="text" data-skc-name value="${esc(c.name)}" maxlength="30"></label>
      <div class="sk-comp-pre" id="skCompPre"><div class="sk-parts">${partsHtml(c.parts)}</div></div>
      <div class="sk-sub-h">안에 든 부품 <span class="muted">누르면 글자·개수를 고쳐요</span></div>
      <div class="sk-comp-list">${c.parts.map((x, i) => `<div class="sk-comp-row${x.k === sel ? ' on' : ''}">
          <button type="button" class="sk-comp-name" data-skc-sel="${esc(x.k)}">${i + 1}. ${esc(partName(x))}<small>${esc(String(x.text || (x.items || []).join(', ') || '').slice(0, 30))}</small></button>
          <button type="button" class="btn tiny" data-skc-up="${esc(x.k)}" ${i ? '' : 'disabled'}>↑</button>
          <button type="button" class="btn tiny" data-skc-down="${esc(x.k)}" ${i < c.parts.length - 1 ? '' : 'disabled'}>↓</button>
          <button type="button" class="btn tiny danger" data-skc-del="${esc(x.k)}" ${c.parts.length > 1 ? '' : 'disabled'}>🗑</button>
        </div>${x.k === sel ? `<div class="sk-comp-fields">${PART_KINDS[x.t].fields.map((f) => fieldInput(x, f, `data-ck="${esc(x.k)}"`)).join('')}</div>` : ''}`).join('')}</div>
      ${adding ? `<div class="sk-kindpick sk-comp-add">${DRAWER_KINDS.map((t) => `<button type="button" data-skc-add="${t}">${esc(PART_KINDS[t].name)}</button>`).join('')}</div>` : '<button type="button" class="btn small" data-skc="add">＋ 부품 더하기</button>'}
      <label class="sk-fld"><span>AI 에게 덧붙일 말 <span class="muted">(선택 · 모든 곳에 함께 감)</span></span><textarea data-skc-note placeholder="예: 누르면 왼쪽에서 메뉴가 열림">${esc(c.note || '')}</textarea></label>
      <div class="sk-sub-h">쓰는 곳</div>
      <div class="sk-row wrap sk-comp-uses">${uses.map((u) => `<button type="button" class="sk-pill" data-skc-go="${esc(u.region.id)}" data-skc-screen="${esc(u.screen || '')}">${esc(placeOf(u))}${isStale(u.region, c, H.hasCode?.(u.region.id)) ? ' 🔄' : ''}</button>`).join('') || '<span class="muted">아직 없어요 · 부품 서랍에서 칸으로 끌어 놓으세요</span>'}</div>
      <div class="sk-acts">
        ${staleBtn()}
        <button type="button" class="btn small" data-skc="spread" title="화면마다 맨 위(아래 탭 바는 맨 아래) 칸에 넣기">📄 모든 화면에 넣기</button>
        <button type="button" class="btn small danger" data-skc="remove">🗑 공통 부품 지우기</button>
        <span class="spacer"></span>
        <button type="button" class="btn small primary" data-skc="close">다 됐어요</button>
      </div>`;
  };
  draw();
  sheet.oninput = (ev) => {
    const el = ev.target;
    if (el.matches('[data-skc-name]')) {
      c.name = el.value.trim().slice(0, 30) || '공통 부품';
      H.save();
      H.rerender();
      refreshComps();
      return;
    }
    if (el.matches('[data-skc-note]')) {
      touch();
      if (el.value.trim()) c.note = el.value.slice(0, 200);
      else delete c.note;
      return changed();
    }
    const k = el.dataset.ck;
    const f = el.dataset.skf;
    const x = k && c.parts.find((y) => y.k === k);
    if (!x || !f) return;
    touch();
    x[f] = parseField(f, el.value);
    if (['rows', 'n', 'per'].includes(f)) { const lab = el.closest('label')?.querySelector('[data-skv]'); if (lab) lab.textContent = el.value; }
    changed();
  };
  sheet.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.skcSel) { sel = sel === d.skcSel ? '' : d.skcSel; return draw(); }
    if (d.skcGo) {
      closeSheet();
      H.goScreen?.(d.skcScreen);
      H.select(d.skcGo);
      return H.rerender();
    }
    const move = d.skcUp || d.skcDown;
    if (move) {
      touch();
      const i = c.parts.findIndex((y) => y.k === move);
      const j = d.skcUp ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < c.parts.length) c.parts.splice(j, 0, ...c.parts.splice(i, 1));
      changed();
      return draw();
    }
    if (d.skcDel) {
      if (c.parts.length <= 1) return;
      touch();
      c.parts = c.parts.filter((y) => y.k !== d.skcDel);
      changed();
      return draw();
    }
    if (d.skcAdd) {
      touch();
      const np = normalizePart({ t: d.skcAdd, ...PART_KINDS[d.skcAdd].d() }, 'me');
      c.parts.push(np);
      sel = np.k;
      adding = false;
      changed();
      return draw();
    }
    const a = d.skc;
    if (a === 'add') { adding = true; return draw(); }
    if (a === 'close') return closeSheet();
    if (a === 'spread') return spreadComponent(c);
    if (a === 'remove') return removeComponent(c);
    if (a === 'sync') return syncComponent(c, staleList());
  };
  showSheet();
}

// 화면마다 맨 위 영역(아래 탭 바면 맨 아래 영역)에 넣는다. 이미 쓰는 화면은 건너뜀
function spreadComponent(c) {
  const layout = H.layout?.();
  if (!layout) return;
  const bottom = c.parts.some((x) => x.t === 'tabbar');
  const targets = [];
  let empty = 0;
  for (const sc of getScreens(layout)) {
    const leaves = flatten(sc).map((e) => e.region).filter((r) => !isContainer(r));
    if (leaves.some((r) => (r.parts || []).some((p) => p?.t === 'use' && p.ref === c.id))) continue;
    if (!leaves.length) { empty++; continue; }
    const pick = [...leaves].sort((a, b) => (bottom ? (b.y + b.h) - (a.y + a.h) || a.x - b.x : a.y - b.y || a.x - b.x))[0];
    targets.push(pick);
  }
  if (!targets.length) return H.toast(empty ? '칸이 있는 화면에는 이미 모두 들어 있어요 (칸이 없는 화면은 칸을 먼저 그려 주세요)' : '모든 화면에 이미 들어 있어요');
  remember(targets, `"${c.name}" 모든 화면에 넣기`);
  for (const r of targets) {
    const list = materialize(r);
    const inst = { t: 'use', ref: c.id, k: newPartKey(), src: 'me' };
    if (bottom) list.push(inst);
    else list.unshift(inst);
  }
  commit();
  openComponentSheet(c.id);
  H.toast(`⭐ ${josa(`"${c.name}"`, '을/를')} 화면 ${targets.length}곳에 넣었어요${empty ? ` · 칸이 없는 화면 ${empty}개는 건너뜀` : ''} · Ctrl+Z 로 되돌리기`);
}

async function removeComponent(c) {
  const uses = usagesOf(c.id);
  if (!(await H.confirm(`⭐ "${c.name}" 공통 부품을 지울까요?${uses.length ? `\n쓰는 곳 ${uses.length}곳은 지금 모양 그대로 일반 부품으로 바뀌어요.` : ''}`, '지우기'))) return;
  remember(uses.map((u) => u.region), `"${c.name}" 지우기`, true);
  for (const { region: r } of uses) {
    r.parts = r.parts.flatMap((p) => (p?.t === 'use' && p.ref === c.id ? detachParts(c, p) : [p]));
    if (r.cmpBuilt) delete r.cmpBuilt[c.id];
  }
  const list = comps();
  list.splice(list.indexOf(c), 1);
  closeSheet();
  commit();
  H.toast(`${josa(`"${c.name}"`, '을/를')} 지웠어요 · Ctrl+Z 로 되돌리기`);
}

// 원본을 고친 뒤: 이미 코드가 있는 영역을 AI 가 새 모양으로 (이 부품 부분만) 고친다
async function syncComponent(c, list) {
  if (!list.length || !H.regenerate) return;
  if (!(await H.confirm(`⭐ ${josa(`"${c.name}"`, '을/를')} 쓰는 칸 ${list.length}곳을 AI 가 새 원본 모양으로 고칠게요.\n이 부품 부분만 바꾸고 나머지 기능·자료는 그대로 둡니다. (이전 코드는 자동 백업 · ↩ 되돌리기 가능)`, '🔄 반영하기'))) return;
  closeSheet();
  let ok = 0;
  for (let i = 0; i < list.length; i++) {
    const r = list[i].region;
    H.toast(`🔄 ${i + 1}/${list.length} "${r.title || r.id}"에 ⭐ ${c.name} 반영 중…`);
    const req = `⭐ 공통 부품 "${c.name}"(class="cmp-${c.id}")의 원본 모양이 바뀌었습니다. 화면 뼈대의 ⭐ 설계도대로 이 부품 부분만 새 모양으로 고치고, 다른 부분의 기능·글자·자료 처리는 그대로 두세요.`;
    const res = await H.regenerate(r.id, req).catch((e) => ({ ok: false, error: e.message }));
    if (res?.ok) ok++;
  }
  refreshComps();
  H.rerender();
  H.toast(ok === list.length ? `⭐ "${c.name}" 새 모양을 ${ok}곳 모두에 반영했어요` : `${list.length}곳 중 ${ok}곳에 반영했어요 · 나머지는 칸을 눌러 다시 시도해 주세요`, ok !== list.length);
}

// ── 요구사항으로 뼈대 채우기 ──
async function fillRegion(id, replace = false, quiet = false) {
  const r = H.getRegion(id);
  if (!r) return false;
  if (!replace && Array.isArray(r.parts) && r.parts.length) return false;
  let parts = [];
  let source = 'ai';
  try {
    const res = await H.api('POST', `/api/regions/${encodeURIComponent(id)}/skeleton`, { prompt: H.promptOf(id) || '' });
    parts = normalizeParts(res.parts, 'ai');
    source = res.source || 'ai';
  } catch {
    parts = guessPartsFromText(H.promptOf(id) || '', r.title || '');
    source = 'guess';
  }
  if (!parts.length) return false;
  remember([r], '뼈대 채우기');
  r.parts = parts;
  commit();
  if (!quiet) H.toast(source === 'guess' ? '요구사항 글에서 뼈대를 짐작했어요 (AI 연결이 없어서). 부품을 눌러 다듬어 주세요' : '✨ AI가 요구사항을 보고 뼈대를 제안했어요');
  return true;
}
async function fillAll() {
  const regs = H.currentRegions().filter((r) => !effectiveParts(r, H.htmlOf(r.id)).length);
  if (!regs.length) return H.toast('비어 있는 칸이 없어요. 모든 칸에 뼈대가 있습니다');
  H.toast(`빈 칸 ${regs.length}개의 뼈대를 채우는 중…`);
  let n = 0;
  for (const r of regs) if (await fillRegion(r.id, false, true)) n++;
  H.toast(`빈 칸 ${n}개에 뼈대를 채웠어요 · Ctrl+Z 로 하나씩 되돌리기`);
}

export function initSkeletonUi(hooks) {
  H = hooks;
  if (!document.querySelector('link[href$="skeleton.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./skeleton.css', import.meta.url).href;
    document.head.appendChild(link);
  }
  mountToolbar();
  scrim = Object.assign(document.createElement('div'), { className: 'sk-scrim' });
  win = Object.assign(document.createElement('div'), { className: 'sk-sheet' });
  win.innerHTML = '<div class="sk-bar" title="끌어서 옮기기 · 두 번 누르면 가운데로"></div>';
  sheet = Object.assign(document.createElement('div'), { className: 'sk-sheet-in' });
  win.append(sheet);
  document.body.append(scrim, win);
  movable(win, '.sk-bar, .sk-sheet-in > h3');
  scrim.addEventListener('click', closeSheet);
  document.addEventListener('click', (ev) => {
    if (performance.now() - sheetShownAt > 450 || !(win.contains(ev.target) || ev.target === scrim)) return;
    sheetShownAt = 0; // 한 번만
    ev.stopPropagation();
    ev.preventDefault();
  }, true);
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', () => { if (D) { D.g?.remove(); D = null; clearMarks(); document.body.classList.remove('sk-dragging'); H.rerender(); } });
  document.addEventListener('click', (ev) => {
    const v = ev.target.closest('[data-skview]');
    if (v) {
      view = v.dataset.skview;
      try { localStorage.setItem('ide-skel-view', view); } catch {}
      syncToolbar();
      H.fit?.();
      return H.rerender();
    }
    if (ev.target.closest('#btnSkDrawer') || ev.target.closest('[data-skdrawer-close]')) {
      drawerPref = drawerIsOpen() ? '0' : '1';
      try { localStorage.setItem('ide-skel-drawer', drawerPref); } catch {}
      syncToolbar();
      return H.fit?.();
    }
    const f = ev.target.closest('[data-skfill]');
    if (f) { ev.stopPropagation(); return fillRegion(f.dataset.skfill, true); }
    if (ev.target.closest('[data-skfill-all]')) return fillAll();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && win.classList.contains('on')) return closeSheet();
    if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 'z' || ev.shiftKey) return;
    if (ev.target.closest?.('input, textarea, [contenteditable], .CodeMirror')) return;
    const v = document.querySelector('#stage')?.dataset.view;
    if (!['design', 'split'].includes(v) || !undoStack.length) return;
    ev.preventDefault();
    undo();
  });
  new MutationObserver(() => watchShots()).observe(document.body, { childList: true, subtree: true });
  watchShots();
}
