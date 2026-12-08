// 화면 뼈대 편집 UI: 부품 서랍(끌어 넣기) · 캔버스 안 부품 끌기 · 부품 팝업 · 코드에서 뼈대 읽기 · 축소 그림
import {
  PART_KINDS, DRAWER_KINDS, PART_SOURCES, FIELD_LABEL, normalizePart, normalizeParts, partsHtml, partName,
  guessPartsFromText, newPartKey,
} from './skeleton.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let H = null; // editor.js 가 넘겨 주는 연결 고리
let view = (() => { try { return localStorage.getItem('ide-skel-view') || 'skel'; } catch { return 'skel'; } })();
let drawerOpen = (() => { try { return localStorage.getItem('ide-skel-drawer') !== '0'; } catch { return true; } })();
let selectedKey = '';
const undoStack = [];

export const skelView = () => view;
export const selectedPartKey = () => selectedKey;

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
export function captureLive(win) {
  try {
    const doc = win?.document;
    if (!doc) return false;
    let changed = false;
    doc.querySelectorAll('section[data-region]').forEach((el) => {
      const html = el.innerHTML.length > 200000 ? '' : el.innerHTML;
      if (html && liveHtml.get(el.dataset.region) !== html) { liveHtml.set(el.dataset.region, html); changed = true; }
    });
    return changed;
  } catch {
    return false; // 미리보기 저장소 분리(다른 주소)면 읽을 수 없다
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
export function skelDrawerSpace() {
  return drawerOpen && view === 'skel' ? 232 : 0;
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
  return `<div class="sk-parts">${partsHtml(parts, { regionId: r.id, interactive: true, selectedKey })}</div>`;
}

// 넘치는 영역은 아래를 흐리게 (renderCanvas 뒤에 부름)
export function markOverflow(root) {
  root.querySelectorAll('.sk-parts').forEach((el) => el.classList.toggle('fade', el.scrollHeight > el.clientHeight + 2));
}

// ── 축소 그림 ──
function boxesHtml(regions, grid, partsOf) {
  const cols = grid?.cols || 12;
  const rows = grid?.rows || 12;
  return regions.map((r) => {
    const parts = partsOf(r);
    const pos = `left:calc(${(r.x / cols) * 100}% + 3px);top:calc(${(r.y / rows) * 100}% + 3px);width:calc(${(r.w / cols) * 100}% - 6px);height:calc(${(r.h / rows) * 100}% - 6px)`;
    return `<div class="sk-box" style="--c:${esc(r.color || '#888')};${pos}">${parts.length ? `<div class="sk-parts">${partsHtml(parts)}</div>` : `<em>${esc(r.title || r.id)}</em>`}</div>`;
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
function drawerHtml() {
  const tiles = DRAWER_KINDS.map((t) => `<div class="sk-tile" data-skkind="${t}" title="${esc(PART_KINDS[t].name)} — 영역 위로 끌어 놓기 (누르면 고른 영역 맨 아래에 추가)">
      <div class="ic"><div>${partsHtml([normalizePart({ t, ...PART_KINDS[t].d() })])}</div></div>
      <div class="nm">${esc(PART_KINDS[t].name)}</div></div>`).join('');
  return `<div class="sk-drawer-head">🧰 부품 서랍<button type="button" data-skdrawer-close title="서랍 닫기">✕</button></div>
    <div class="sk-tiles">${tiles}</div>
    <div class="sk-drawer-foot">
      <button type="button" class="btn small" data-skfill-all style="width:100%;margin-bottom:6px">✨ 빈 영역 뼈대 모두 채우기</button>
      영역을 만들 때 이 뼈대가 AI 에게 설계도로 함께 갑니다. 부품을 누르면 글자·개수를 고칠 수 있어요. <b>Ctrl+Z</b> 되돌리기
    </div>`;
}

function mountToolbar() {
  const bar = document.querySelector('#stageBar');
  if (!bar || bar.querySelector('.sk-viewseg')) return;
  const seg = document.createElement('div');
  seg.className = 'seg sk-viewseg';
  seg.title = '영역 안을 어떻게 보여 줄지';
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
  const show = drawerOpen && view === 'skel';
  const dr = document.querySelector('#skDrawer');
  if (dr) dr.hidden = !show;
  const tog = document.querySelector('#btnSkDrawer');
  if (tog) { tog.classList.toggle('on', show); tog.hidden = view !== 'skel'; }
  const wrap = document.querySelector('#canvasWrap');
  if (wrap) wrap.style.paddingRight = show ? `${16 + skelDrawerSpace()}px` : '';
}

// ── 되돌리기 ──
function remember(regions, label) {
  undoStack.push({ label, items: regions.map((r) => ({ r, parts: r.parts ? JSON.parse(JSON.stringify(r.parts)) : undefined })) });
  if (undoStack.length > 50) undoStack.shift();
}
function undo() {
  const last = undoStack.pop();
  if (!last) return false;
  for (const { r, parts } of last.items) {
    if (parts) r.parts = parts;
    else delete r.parts;
  }
  commit();
  H.toast(`되돌렸어요 (${last.label})`);
  return true;
}
function commit() {
  H.save();
  H.rerender();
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
  let idx = kids.length;
  for (let i = 0; i < kids.length; i++) {
    const b = kids[i].getBoundingClientRect();
    if (ev.clientY < b.top + b.height / 2) { idx = i; break; }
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
  D = part
    ? { kind: 'part', pk: part.dataset.pk, rid: part.dataset.prid, x0: ev.clientX, y0: ev.clientY }
    : { kind: 'tile', t: tile.dataset.skkind, x0: ev.clientX, y0: ev.clientY };
}
function onMove(ev) {
  if (!D) return;
  if (!D.started) {
    if (Math.hypot(ev.clientX - D.x0, ev.clientY - D.y0) < 6) return;
    D.started = true;
    document.body.classList.add('sk-dragging');
    D.g = document.createElement('div');
    D.g.className = 'sk-ghost';
    if (D.kind === 'part') {
      const r = H.getRegion(D.rid);
      const p = r && effectiveParts(r, H.htmlOf(r.id)).find((x) => x.k === D.pk);
      D.g.textContent = `🦴 ${partName(p)}`;
      document.querySelector(`#canvas [data-pk="${CSS.escape(D.pk)}"]`)?.classList.add('sk-dragging');
    } else D.g.textContent = `＋ ${PART_KINDS[D.t].name}`;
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
  d.g?.remove();
  clearMarks();
  document.body.classList.remove('sk-dragging');
  document.querySelectorAll('.sk-dragging').forEach((e) => e.classList.remove('sk-dragging'));
  if (!d.started) return tap(d);
  if (!d.tg) return H.rerender();
  if (!H.canEdit()) return H.toast('태블릿·모바일 배치에서는 위치만 바꿉니다. 뼈대는 🖥 데스크톱에서 고쳐 주세요', true);
  const to = d.tg.r;
  if (d.kind === 'tile') {
    remember([to], '부품 추가');
    const list = materialize(to);
    const p = normalizePart({ t: d.t, ...PART_KINDS[d.t].d() }, 'me');
    list.splice(Math.min(d.tg.idx, list.length), 0, p);
    selectedKey = p.k;
    H.select(to.id);
    commit();
    H.toast(`"${to.title || to.id}"에 ${PART_KINDS[d.t].name}을(를) 넣었어요 · 누르면 글자를 고칠 수 있어요`);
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
  if (from !== to) H.toast(`${partName(p)}을(를) "${to.title || to.id}"(으)로 옮겼어요 · 영역을 다시 만들 때 반영돼요`);
}
function tap(d) {
  if (d.kind === 'tile') {
    const r = H.selected() && H.getRegion(H.selected());
    if (!r || !H.canEdit()) return H.toast('부품을 영역 위로 끌어다 놓으세요 (영역을 먼저 고르면 눌러서 넣을 수도 있어요)');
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

// ── 부품 팝업 ──
let sheet;
let scrim;
function closeSheet() {
  sheet?.classList.remove('on');
  scrim?.classList.remove('on');
}
function openPartSheet(rid, pk) {
  const r = H.getRegion(rid);
  if (!r) return;
  const editable = H.canEdit();
  const list = effectiveParts(r, H.htmlOf(r.id));
  let p = list.find((x) => x.k === pk);
  if (!p) return;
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
    sheet.innerHTML = `<div class="grab"></div>
      <h3><i></i>🦴 ${esc(partName(p))}</h3>
      <div class="sub">${esc(r.title || r.id)} 영역 · ${PART_SOURCES[p.src] || ''}${editable ? '' : ' · 태블릿·모바일 배치에서는 보기만 됩니다'}</div>
      <label class="sk-fld"><span>부품 종류</span><div class="sk-kindpick">${DRAWER_KINDS.map((t) => `<button type="button" data-skkindset="${t}" class="${t === p.t ? 'on' : ''}">${esc(PART_KINDS[t].name)}</button>`).join('')}</div></label>
      ${PART_KINDS[p.t].fields.map(fieldHtml).join('')}
      <label class="sk-fld"><span>AI 에게 덧붙일 말 <span class="muted">(선택)</span></span><textarea data-skf="note" placeholder="예: 누르면 아래에서 팝업이 올라와 출결을 고름">${esc(p.note || '')}</textarea></label>
      <div class="sk-acts">
        <button type="button" class="btn small" data-skact="up">↑ 위로</button>
        <button type="button" class="btn small" data-skact="down">↓ 아래로</button>
        <button type="button" class="btn small" data-skact="dup">⧉ 복제</button>
        <button type="button" class="btn small danger" data-skact="del">🗑 빼기</button>
        <span class="spacer"></span>
        <button type="button" class="btn small" data-skact="refill" title="요구사항을 보고 이 영역 뼈대를 새로 짭니다">✨ 영역 다시 짜기</button>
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
  sheet.classList.add('on');
  scrim.classList.add('on');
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
  if (!regs.length) return H.toast('비어 있는 영역이 없어요. 모든 영역에 뼈대가 있습니다');
  H.toast(`빈 영역 ${regs.length}개의 뼈대를 채우는 중…`);
  let n = 0;
  for (const r of regs) if (await fillRegion(r.id, false, true)) n++;
  H.toast(`빈 영역 ${n}개에 뼈대를 채웠어요 · Ctrl+Z 로 하나씩 되돌리기`);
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
  sheet = Object.assign(document.createElement('div'), { className: 'sk-sheet' });
  document.body.append(scrim, sheet);
  scrim.addEventListener('click', closeSheet);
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
      drawerOpen = !drawerOpen;
      try { localStorage.setItem('ide-skel-drawer', drawerOpen ? '1' : '0'); } catch {}
      syncToolbar();
      return H.fit?.();
    }
    const f = ev.target.closest('[data-skfill]');
    if (f) { ev.stopPropagation(); return fillRegion(f.dataset.skfill, true); }
    if (ev.target.closest('[data-skfill-all]')) return fillAll();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && sheet.classList.contains('on')) return closeSheet();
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
