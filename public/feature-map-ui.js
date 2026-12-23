// 🗺 기능 지도: 앱의 기능이 어느 화면·영역에 있고 무엇으로 이어지는지 그림으로 보여 준다.
// 누르면 이어진 곳이 선으로 보이고, "✏️ 이거 고쳐 줘"로 그 곳만 제작기 AI 에게 맡긴다.
// 작은 기능 칩은 끌어서 다른 영역 카드에 놓으면 그 영역으로 옮긴다 (AI 없이 코드 이동).
import { FIX_REASONS, fixPromptFor } from './guide.js';
import { movable, recenter } from './float-win.js';
import { deviceOf } from './screen-devices.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND = { event: { icon: '📣', word: '알림' }, state: { icon: '🔄', word: '함께 쓰는 값' }, store: { icon: '💾', word: '저장' }, module: { icon: '🧩', word: '같은 넣은 기능' } };

let H = {};
let root = null;
const M = { map: null, screen: 'all', sel: null, chip: null, loading: false };

export function initFeatureMap(hooks = {}) {
  H = hooks;
}

function ensure() {
  if (root) return root;
  if (!document.querySelector('link[data-guide-css]')) {
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/guide.css' });
    l.dataset.guideCss = '1';
    document.head.appendChild(l);
  }
  if (!document.querySelector('link[data-fm-css]')) {
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/feature-map.css' });
    l.dataset.fmCss = '1';
    document.head.appendChild(l);
  }
  root = document.createElement('div');
  root.className = 'gd-root fm-root';
  root.hidden = true;
  root.innerHTML = `<div class="gd-scrim" data-fm="close"></div>
    <section class="gd-sheet fm-sheet" role="dialog" aria-modal="true" aria-label="기능 지도">
      <div class="gd-grab" title="끌어서 옮기기 · 두 번 누르면 가운데로"><i></i></div>
      <header class="gd-head"><span></span><b class="gd-title">🗺 기능 지도</b><button type="button" class="gd-icon-btn" data-fm="close" aria-label="닫기">✕</button></header>
      <div class="gd-body fm-body"></div>
      <footer class="gd-foot fm-foot"></footer>
      <div class="gd-pop" hidden></div>
    </section>`;
  document.body.appendChild(root);
  root.addEventListener('click', onClick);
  // 제목 줄을 끌어 옮기기 (창 안 작은 팝업은 제목을 끌어서)
  movable(root.querySelector('.fm-sheet'), '.gd-grab, .gd-head');
  movable(root.querySelector('.gd-pop'), '.gd-pop-title, .gd-pop-sub', { target: (h) => h.closest('.gd-pop-card') });
  bindChipDrag(root.querySelector('.fm-body'));
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || root.hidden) return;
    if (!root.querySelector('.gd-pop').hidden) return closePop();
    if (M.sel) { M.sel = null; M.chip = null; return render(); }
    closeFeatureMap();
  });
  window.addEventListener('resize', () => { if (!root.hidden) drawLines(); });
  return root;
}

export async function openFeatureMap({ select = null } = {}) {
  ensure();
  if (root.hidden) recenter(root.querySelector('.fm-sheet'));
  root.hidden = false;
  requestAnimationFrame(() => root.classList.add('on'));
  M.loading = true;
  if (select) M.sel = select;
  render();
  try {
    M.map = await H.api('GET', '/api/feature-map');
  } catch (e) {
    M.map = null;
    M.error = e.message;
  }
  M.loading = false;
  if (M.sel && !M.map?.regions?.[M.sel.id] && M.sel.type === 'region') M.sel = null;
  render();
}

export function closeFeatureMap() {
  if (!root) return;
  closePop();
  root.classList.remove('on');
  setTimeout(() => { root.hidden = true; }, 220);
}

// ── 그리기 ─────────────────────────────────────────
const neighbors = (id) => {
  const set = new Set();
  for (const e of M.map?.edges || []) {
    if (e.from === id) set.add(e.to);
    if (e.to === id) set.add(e.from);
  }
  return set;
};
// 코드 이름(#aibox 같은)뿐인 블록은 사람에게 보여 주지 않는다
const plainBlocks = (r) => r.blocks.filter((b) => !/^[#.]?[\w-]+$/.test(b.name) || /[가-힣]/.test(b.name));
const featsOf = (r) => (r.items.length ? r.items.map((i) => ({ text: i.text, vote: i.vote })) : plainBlocks(r).map((b) => ({ text: b.name, fid: b.fid })));

// 화면 제목 앞 그림: 그 화면을 쓰는 기기 (예전에는 전자칠판 화면에도 늘 📱 였음). 기기를 정하지 않은 화면은 🗂
const screenIcon = (sc) => (sc.devices || []).map((d) => deviceOf(d)?.icon || '').join('') || '🗂';

function render() {
  const body = root.querySelector('.fm-body');
  const foot = root.querySelector('.fm-foot');
  if (M.loading && !M.map) {
    body.innerHTML = '<p class="gd-lead">지도를 그리는 중…</p>';
    foot.hidden = true;
    return;
  }
  const map = M.map;
  if (!map) {
    body.innerHTML = `<p class="gd-lead">지도를 그리지 못했어요. ${esc(M.error || '')}</p>`;
    foot.hidden = true;
    return;
  }
  const regionsAll = Object.values(map.regions);
  if (!regionsAll.length) {
    body.innerHTML = '<p class="gd-lead">아직 만든 기능이 없어요. 🧭 길잡이나 대화창으로 앱을 먼저 만들어 주세요.</p>';
    foot.hidden = true;
    return;
  }
  const selR = M.sel?.type === 'region' ? M.sel.id : null;
  const selM = M.sel?.type === 'module' ? M.sel.id : null;
  const near = selR ? neighbors(selR) : selM ? new Set(map.modules.find((m) => m.id === selM)?.usedIn || []) : null;
  const screens = M.screen === 'all' ? map.screens : map.screens.filter((s) => s.id === M.screen);
  const linkCount = (id) => neighbors(id).size;

  body.innerHTML = `
    <p class="gd-lead">기능을 <b>누르면</b> 이어진 곳이 선으로 보여요. 고칠 곳을 고르고 <b>✏️ 이거 고쳐 줘</b>를 누르세요.${regionsAll.some((r) => r.blocks.some((b) => b.fid)) ? ' 작은 기능은 <b>끌어서</b> 다른 칸에 놓으면 그리로 옮겨요.' : ''}</p>
    ${map.screens.length > 1 ? `<div class="fm-tabs" role="tablist">${[{ id: 'all', title: '전체' }, ...map.screens].map((s) => `<button type="button" class="fm-tab ${M.screen === s.id ? 'on' : ''}" data-fm-screen="${esc(s.id)}">${esc(s.title)}</button>`).join('')}</div>` : ''}
    <div class="fm-board">
      <svg class="fm-lines" aria-hidden="true"></svg>
      ${screens.map((sc) => `<section class="fm-screen" data-screen="${esc(sc.id)}">
        <h4>${screenIcon(sc)} ${esc(sc.title)}</h4>
        <div class="fm-cards">${sc.regions.map((id) => {
          const r = map.regions[id];
          const feats = featsOf(r);
          const cls = selR === id ? 'sel' : near?.has(id) ? 'near' : near ? 'dim' : '';
          const mods = r.modules.map((m) => map.modules.find((x) => x.id === m)).filter(Boolean);
          return `<article class="fm-card ${cls} ${r.empty ? 'empty' : ''}" data-fm-region="${esc(id)}" tabindex="0">
            <header><b>${esc(r.title)}</b>${linkCount(id) ? `<span class="fm-link-n" title="이어진 곳">🔗 ${linkCount(id)}</span>` : ''}</header>
            ${r.empty ? '<p class="fm-empty">아직 비어 있어요</p>' : ''}
            <div class="fm-chips">${feats.slice(0, selR === id ? 12 : 4).map((f) => `<span class="fm-chip ${M.chip === f.text && selR === id ? 'on' : ''} ${f.vote === 'down' ? 'bad' : ''}" data-fm-chip="${esc(f.text)}"${f.fid ? ` data-fm-fid="${esc(f.fid)}" title="끌어서 다른 칸으로 옮기기"` : ''}>${f.fid ? '<i class="fm-grip">⠿</i>' : ''}${esc(f.text)}</span>`).join('')}${feats.length > 4 && selR !== id ? `<span class="fm-more">+${feats.length - 4}</span>` : ''}</div>
            ${selR === id && r.items.length && plainBlocks(r).some((b) => b.fid) ? `<div class="fm-sub"><small>작은 기능 · 끌어서 다른 칸으로</small><div class="fm-chips">${plainBlocks(r).filter((b) => b.fid).map((b) => `<span class="fm-chip small" data-fm-chip="${esc(b.name)}" data-fm-fid="${esc(b.fid)}"><i class="fm-grip">⠿</i>${esc(b.name)}</span>`).join('')}</div></div>` : ''}
            ${mods.length ? `<div class="fm-mods">${mods.map((m) => `<span class="fm-mod-badge">${esc(m.icon || '🧩')} ${esc(m.title)}</span>`).join('')}</div>` : ''}
          </article>`;
        }).join('')}</div>
      </section>`).join('')}
    </div>
    ${map.modules.length ? `<section class="fm-screen fm-modules"><h4>🧩 넣은 기능</h4><div class="fm-cards">${map.modules.map((m) => `<article class="fm-card fm-mod ${selM === m.id ? 'sel' : selR && map.regions[selR]?.modules.includes(m.id) ? 'near' : selR ? 'dim' : ''}" data-fm-module="${esc(m.id)}" tabindex="0">
        <header><b>${esc(m.icon || '🧩')} ${esc(m.title)}</b>${m.customized ? '<span class="fm-link-n">이 앱용으로 고침</span>' : ''}</header>
        <p class="fm-empty">${m.usedIn.length ? `쓰는 곳: ${m.usedIn.map((id) => esc(map.regions[id]?.title || id)).join(', ')}` : '아직 화면에 안 쓰였어요'}</p>
      </article>`).join('')}</div></section>` : ''}
    ${map.unmatched?.length ? `<section class="fm-screen fm-missing"><h4>📝 요청서에 있지만 어느 칸인지 못 찾은 기능</h4><p class="fm-empty">이름이 달라서 못 찾았을 뿐 이미 들어 있을 수도 있어요. 누르면 AI 에게 확인하고, 없으면 만들어 달라고 할 수 있어요.</p><div class="fm-chips">${map.unmatched.map((u) => `<button type="button" class="fm-chip todo" data-fm-todo="${esc(u.text)}" data-fm-todo-screen="${esc(u.screen || '')}">＋ ${esc(u.text)}</button>`).join('')}</div></section>` : ''}
    ${map.issues?.filter((i) => i.level === 'error').length ? `<p class="fm-warn">⚠ 끊어진 곳 ${map.issues.filter((i) => i.level === 'error').length}개: ${esc(map.issues.filter((i) => i.level === 'error').map((i) => i.text).slice(0, 2).join(' / '))}</p>` : ''}`;

  // 아래 막대: 고른 곳 + 할 일
  if (selR || selM) {
    const title = selR ? map.regions[selR]?.title : (() => { const m = map.modules.find((x) => x.id === selM); return m ? `${m.icon} ${m.title}` : selM; })();
    const links = selR ? (map.edges || []).filter((e) => e.from === selR || e.to === selR) : [];
    foot.hidden = false;
    foot.innerHTML = `<div class="fm-picked"><b>📍 ${esc(title)}${M.chip ? ` › ${esc(M.chip)}` : ''}</b>
        <small>${links.length ? links.slice(0, 3).map((e) => `${KIND[e.kind].icon} ${esc(map.regions[e.from === selR ? e.to : e.from]?.title || '')}와 ${KIND[e.kind].word}`).join(' · ') : selM ? '넣은 기능 자체를 이 앱에 맞게 고쳐요' : '다른 곳과 이어지지 않았어요'}</small></div>
      ${selR ? '<button type="button" class="gd-btn" data-fm="show">👀 화면에서 보기</button>' : ''}
      <button type="button" class="gd-btn primary" data-fm="fix">✏️ 이거 고쳐 줘</button>`;
  } else {
    foot.hidden = false;
    foot.innerHTML = `<span class="gd-foot-note">기능 ${regionsAll.reduce((n, r) => n + featsOf(r).length, 0)}개 · 칸 ${regionsAll.length}개 · 이어진 곳 ${(map.edges || []).length}개</span><button type="button" class="gd-btn" data-fm="refresh">↻ 다시 그리기</button>`;
  }
  requestAnimationFrame(drawLines);
}

// 고른 칸과 이어진 칸 사이에 선 (같은 그림 안에 보일 때)
function drawLines() {
  const svg = root?.querySelector('.fm-lines');
  const board = root?.querySelector('.fm-board');
  if (!svg || !board) return;
  const selR = M.sel?.type === 'region' ? M.sel.id : null;
  const b = board.getBoundingClientRect();
  svg.setAttribute('width', board.scrollWidth);
  svg.setAttribute('height', board.scrollHeight);
  if (!selR) { svg.innerHTML = ''; return; }
  const box = (id) => board.querySelector(`[data-fm-region="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  const a = box(selR);
  if (!a) { svg.innerHTML = ''; return; }
  // 같은 두 칸 사이의 이어짐은 선 하나로 묶고, 칸 가장자리에서 가장자리로 긋는다
  const groups = new Map();
  for (const e of M.map.edges || []) {
    if (e.from !== selR && e.to !== selR) continue;
    const other = e.from === selR ? e.to : e.from;
    const g = groups.get(other) || { other, out: false, kinds: new Set() };
    if (e.from === selR) g.out = true;
    g.kinds.add(e.kind);
    groups.set(other, g);
  }
  const paths = [];
  for (const g of groups.values()) {
    const o = box(g.other);
    if (!o) continue;
    const [from, to] = g.out ? [a, o] : [o, a];
    const cx = (r) => r.left + r.width / 2 - b.left;
    const cy = (r) => r.top + r.height / 2 - b.top;
    let x1; let y1; let x2; let y2;
    if (Math.abs(cx(to) - cx(from)) < 20 && Math.abs(cy(to) - cy(from)) > Math.min(from.height, to.height) / 2) {
      // 한 줄로 쌓인 칸(휴대폰): 칸을 가로지르지 않게 왼쪽 여백으로 휘어 잇는다
      x1 = from.left - b.left; y1 = cy(from);
      x2 = to.left - b.left; y2 = cy(to);
      const bx = Math.min(x1, x2) - 14;
      paths.push({ d: `M${x1},${y1} C${bx},${y1} ${bx},${y2} ${x2},${y2}`, lx: x2 + 70, ly: to.top - b.top + 4, label: [...g.kinds].map((k) => KIND[k].icon).join(''), kind: g.kinds.size === 1 ? [...g.kinds][0] : 'many' });
      continue;
    }
    if (Math.abs(cy(to) - cy(from)) > Math.min(from.height, to.height) / 2) {
      const down = cy(to) > cy(from);
      x1 = cx(from); y1 = down ? from.bottom - b.top : from.top - b.top;
      x2 = cx(to); y2 = down ? to.top - b.top : to.bottom - b.top;
    } else {
      const right = cx(to) > cx(from);
      y1 = cy(from); x1 = right ? from.right - b.left : from.left - b.left;
      y2 = cy(to); x2 = right ? to.left - b.left : to.right - b.left;
    }
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const vertical = Math.abs(y2 - y1) > Math.abs(x2 - x1);
    const d = vertical ? `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}` : `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
    const kinds = [...g.kinds];
    paths.push({ d, lx: mx, ly: my + 4, label: kinds.length === 1 ? `${KIND[kinds[0]].icon} ${KIND[kinds[0]].word}` : kinds.map((k) => KIND[k].icon).join(''), kind: kinds.length === 1 ? kinds[0] : 'many' });
  }
  svg.innerHTML = `<defs><marker id="fmArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>
    ${paths.map((p) => `<path class="fm-line ${p.kind}" d="${p.d}" marker-end="url(#fmArrow)"/>${paths.length <= 3 ? `<text class="fm-line-label" x="${p.lx}" y="${p.ly}" text-anchor="middle">${esc(p.label)}</text>` : ''}`).join('')}`;
}

// ── 누르기 ─────────────────────────────────────────
async function onClick(ev) {
  if (ev.target.closest('.gd-pop')) return;
  if (dragJustEnded) return;
  const t = ev.target.closest('[data-fm], [data-fm-screen], [data-fm-region], [data-fm-module], [data-fm-todo]');
  if (!t) {
    if (M.sel && ev.target.closest('.fm-body') && !ev.target.closest('.fm-card')) { M.sel = null; M.chip = null; render(); }
    return;
  }
  const a = t.dataset.fm;
  if (a === 'close') return closeFeatureMap();
  if (a === 'refresh') return openFeatureMap();
  if (a === 'show') {
    const r = M.map.regions[M.sel.id];
    closeFeatureMap();
    return H.showRegion?.(r.id, r.screen);
  }
  if (a === 'fix') return askFix();
  if (t.dataset.fmScreen) { M.screen = t.dataset.fmScreen; return render(); }
  if (t.dataset.fmTodo) return askTodo(t.dataset.fmTodo, t.dataset.fmTodoScreen || '');
  if (t.dataset.fmModule) {
    M.sel = M.sel?.type === 'module' && M.sel.id === t.dataset.fmModule ? null : { type: 'module', id: t.dataset.fmModule };
    M.chip = null;
    return render();
  }
  if (t.dataset.fmRegion) {
    const id = t.dataset.fmRegion;
    const chip = ev.target.closest('[data-fm-chip]')?.dataset.fmChip || null;
    if (M.sel?.type === 'region' && M.sel.id === id) {
      if (chip) M.chip = M.chip === chip ? null : chip;
      else { M.sel = null; M.chip = null; }
    } else {
      M.sel = { type: 'region', id };
      M.chip = chip;
    }
    return render();
  }
}

async function askFix() {
  const map = M.map;
  const isMod = M.sel.type === 'module';
  const m = isMod ? map.modules.find((x) => x.id === M.sel.id) : null;
  const r = isMod ? null : map.regions[M.sel.id];
  const what = isMod ? `${m.icon || ''} ${m.title}`.trim() : M.chip ? `${r.title}의 "${M.chip}"` : r.title;
  const res = await pop({
    title: `✏️ ${what} 고치기`,
    sub: '어떤 점이 마음에 안 드나요? 고르거나 아래에 적어 주세요.',
    options: [...FIX_REASONS.map((x) => ({ icon: x.icon, label: x.label, id: x.id })), { icon: '➕', label: '여기에 기능 더하기', id: 'add', desc: '아래에 무엇을 더할지 적어 주세요' }],
    input: { placeholder: '예: 버튼을 더 크게, 이름 순으로 정렬' },
    okLabel: '보내기',
  });
  if (!res) return;
  let text;
  if (res.option?.id === 'add') {
    if (!res.text) return askFix();
    text = `${what} 에 이 기능을 더해 주세요: ${res.text}\n다른 기능은 그대로 두세요.`;
  } else if (res.option) text = fixPromptFor(what, res.option.id, res.text);
  else if (res.text) text = `${what}: ${res.text}\n다른 기능은 그대로 두세요.`;
  else return;
  const focus = isMod ? { modules: [m.id], regions: [], label: what } : { regions: [r.id], modules: [], label: what };
  closeFeatureMap();
  H.sendFix?.(text, focus);
}

// 지도가 어느 칸인지 못 찾은 요청서 항목: 없다고 단정하지 않는다 (이름이 달라 못 찾았을 뿐 이미 있을 수 있음 — 그대로 "없으니 만들어 줘"라고 하면 같은 기능이 두 번 생긴다)
async function askTodo(itemText, screenTitle = '') {
  const res = await pop({ title: `"${itemText}" 확인하기`, sub: '요청서에 있는데, 지도에서 어느 칸에 있는지 찾지 못했어요. AI 에게 앱에 있는지 확인하고 없으면 만들어 달라고 할까요?', input: { placeholder: '덧붙일 말 (안 적어도 돼요)' }, okLabel: '확인하고, 없으면 만들어 줘' });
  if (!res?.ok) return;
  closeFeatureMap();
  H.sendFix?.(`요청서의 "${itemText}" 기능${screenTitle ? `("${screenTitle}" 화면에 넣기로 한 것)` : ''}이 앱에 이미 있는지 먼저 확인해 주세요. 이미 있으면 고치지 말고 어느 화면 어느 칸에 있는지만 알려 주고, 없을 때만 알맞은 화면에 만들어 주세요.${res.text ? `\n사용자가 덧붙인 말: ${res.text}` : ''}`, null);
}

// ── 팝업 (길잡이와 같은 모양) ─────────────────────────
let popResolve = null;
function pop({ title, sub = '', options = [], input = null, okLabel = '' }) {
  const box = root.querySelector('.gd-pop');
  box.innerHTML = `<div class="gd-pop-card">
      <b class="gd-pop-title">${esc(title)}</b>${sub ? `<p class="gd-pop-sub">${esc(sub)}</p>` : ''}
      ${options.length ? `<div class="gd-pop-opts">${options.map((o, i) => `<button type="button" class="gd-pop-opt" data-pop="${i}">${o.icon ? `<span class="gd-ic">${esc(o.icon)}</span>` : ''}<span>${esc(o.label)}${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span></button>`).join('')}</div>` : ''}
      ${input ? `<input type="text" class="gd-pop-input" placeholder="${esc(input.placeholder || '')}" maxlength="300">` : ''}
      <div class="gd-pop-foot"><button type="button" class="gd-btn ghost" data-pop="cancel">취소</button>${okLabel ? `<button type="button" class="gd-btn primary" data-pop="ok">${esc(okLabel)}</button>` : ''}</div>
    </div>`;
  box.hidden = false;
  const inp = box.querySelector('.gd-pop-input');
  if (inp) inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); box.querySelector('[data-pop="ok"]')?.click(); } });
  return new Promise((resolve) => {
    popResolve = resolve;
    box.onclick = (ev) => {
      const b = ev.target.closest('[data-pop]');
      if (!b && ev.target === box) return closePop();
      if (!b) return;
      const k = b.dataset.pop;
      const text = (inp?.value || '').trim();
      if (k === 'cancel') return closePop();
      if (k === 'ok') return closePop({ ok: true, text });
      closePop({ option: options[Number(k)], text });
    };
  });
}
function closePop(result = null) {
  const box = root?.querySelector('.gd-pop');
  if (box) { box.hidden = true; box.innerHTML = ''; }
  const r = popResolve;
  popResolve = null;
  r?.(result);
}


// ── 작은 기능 끌어서 다른 칸으로 옮기기 (마우스: 바로, 손가락: 꾹 누르고) ──
let dragJustEnded = false;
function bindChipDrag(body) {
  let st = null;
  const cleanup = () => {
    clearTimeout(st?.timer);
    st?.ghost?.remove();
    body.querySelectorAll('.fm-card.drop').forEach((c) => c.classList.remove('drop'));
    body.classList.remove('fm-dragging');
    st = null;
  };
  body.addEventListener('pointerdown', (ev) => {
    const chip = ev.target.closest('[data-fm-fid]');
    if (!chip) return;
    const card = chip.closest('[data-fm-region]');
    st = { chip, from: card.dataset.fmRegion, fid: chip.dataset.fmFid, x: ev.clientX, y: ev.clientY, active: false, id: ev.pointerId, touch: ev.pointerType !== 'mouse' };
    if (st.touch) st.timer = setTimeout(() => start(ev), 300);
  });
  const start = () => {
    if (!st || st.active) return;
    st.active = true;
    body.classList.add('fm-dragging');
    st.ghost = st.chip.cloneNode(true);
    st.ghost.className = 'fm-chip fm-ghost';
    document.body.appendChild(st.ghost);
    try { st.chip.setPointerCapture(st.id); } catch {}
    navigator.vibrate?.(20);
  };
  body.addEventListener('pointermove', (ev) => {
    if (!st) return;
    const moved = Math.hypot(ev.clientX - st.x, ev.clientY - st.y);
    if (!st.active) {
      if (st.touch && moved > 10) return cleanup(); // 꾹 누르기 전에 움직이면 스크롤
      if (!st.touch && moved > 6) start();
      if (!st.active) return;
    }
    ev.preventDefault();
    st.ghost.style.left = `${ev.clientX}px`;
    st.ghost.style.top = `${ev.clientY}px`;
    st.ghost.hidden = true;
    const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-fm-region]');
    st.ghost.hidden = false;
    body.querySelectorAll('.fm-card.drop').forEach((c) => c !== over && c.classList.remove('drop'));
    if (over && over.dataset.fmRegion !== st.from) over.classList.add('drop');
    st.over = over && over.dataset.fmRegion !== st.from ? over.dataset.fmRegion : null;
  });
  const end = async () => {
    if (!st) return;
    const { active, over, fid, from } = st;
    cleanup();
    if (!active) return;
    dragJustEnded = true;
    setTimeout(() => { dragJustEnded = false; }, 50);
    if (!over) return;
    closeFeatureMap();
    await H.moveFeature?.(fid, from, over);
    openFeatureMap({ select: { type: 'region', id: over } });
  };
  body.addEventListener('pointerup', end);
  body.addEventListener('pointercancel', cleanup);
  body.addEventListener('touchmove', (ev) => { if (st?.active) ev.preventDefault(); }, { passive: false });
}
