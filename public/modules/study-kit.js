// 과목 모듈(카드·수학·영어·국어·사회·음악·미술·정보)이 함께 쓰는 바탕. 모듈이 아니라 각 모듈의 runtime 안에 끼워진다 (sensor-kit.js 와 같은 방식).
// - h(태그, 속성, 자식…): 글은 늘 textContent 로 넣는다 (학생이 적은 글·붙여 넣은 표가 코드로 실행되지 않게)
// - box(칸): '#칸' 이나 요소 → 요소 (없으면 쉬운 오류)
// - saved(모듈, 이름): 이 기기 저장 공간. 이름은 AGENTS.md 의 약속대로 __ideAppKey 로 시작 (💾 백업에도 함께 담김)
// - popup(제목, 내용, 단추들): <dialog> 라 가운데 뜨고 제목 줄로 끌어 옮겨진다 (lib/build.js 의 MOVABLE_RUNTIME)
// - diff(앞, 뒤): 같은 것·빠진 것·더 있는 것 (받아쓰기 채점, 고쳐 쓴 글 비교)
// - dragger(칸, …): 손가락·마우스로 끌어 놓기. 살짝 누른 것은 끌기로 보지 않아 click 이 그대로 온다
export const STUDY_KIT = String.raw`
  const h = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
    return n;
  };
  const NSVG = 'http://www.w3.org/2000/svg';
  const s = (tag, props, ...kids) => {
    const n = document.createElementNS(NSVG, tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : String(c));
    return n;
  };
  const box = (t, who) => {
    const n = typeof t === 'string' ? document.querySelector(t) : t;
    if (!n || n.nodeType !== 1) throw new Error(who + ': 칸을 찾지 못했어요 (' + t + ')');
    return n;
  };
  const shuffle = (list) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  // 두 줄(배열)을 견줘 같은 것·빠진 것·더 있는 것: [{ s: '=' | '-' | '+', v }]. 앞뒤 같은 곳은 먼저 떼어 긴 글도 빠르게
  const diff = (a, b, same) => {
    const eq = same || ((x, y) => x === y); let p = 0, q = 0;
    while (p < a.length && p < b.length && eq(a[p], b[p])) p++;
    while (q < a.length - p && q < b.length - p && eq(a[a.length - 1 - q], b[b.length - 1 - q])) q++;
    const A2 = a.slice(p, a.length - q), B2 = b.slice(p, b.length - q), n = A2.length, m = B2.length, out = b.slice(0, p).map((v) => ({ s: '=', v }));
    if (n * m > 4e6) { A2.forEach((v) => out.push({ s: '-', v })); B2.forEach((v) => out.push({ s: '+', v })); } // 아주 긴 글이 통째로 다르면 견주지 않는다
    else {
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = eq(A2[i], B2[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0;
      while (i < n || j < m) { if (i < n && j < m && eq(A2[i], B2[j])) { out.push({ s: '=', v: B2[j] }); i++; j++; } else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) out.push({ s: '-', v: A2[i++] }); else out.push({ s: '+', v: B2[j++] }); }
    }
    return out.concat(b.slice(b.length - q).map((v) => ({ s: '=', v })));
  };
  const memory = {};
  const saved = (mod, key) => {
    const name = '__ide' + mod + ':' + String(window.__ideAppKey || document.title || 'app').trim() + ':' + key;
    return {
      get(fallback) { try { const r = localStorage.getItem(name); return r == null ? (name in memory ? memory[name] : fallback) : JSON.parse(r); } catch (e) { return name in memory ? memory[name] : fallback; } },
      // 저장 공간이 막혔거나 꽉 차면 false (화면은 그대로 쓰이고, 새로 고치면 사라짐)
      set(v) { memory[name] = v; try { localStorage.setItem(name, JSON.stringify(v)); return true; } catch (e) { return false; } },
      clear() { delete memory[name]; try { localStorage.removeItem(name); } catch (e) {} },
    };
  };
  const popup = (title, body, buttons) => {
    const d = h('dialog', { class: 'ide-study ide-study-dlg', 'aria-label': title });
    const close = () => { try { d.close(); } catch (e) {} d.remove(); };
    d.append(h('h3', {}, title), h('div', { class: 'st-dlg-body' }, body), h('div', { class: 'st-row st-dlg-btns' }, (buttons || [{ label: '닫기' }]).map((b) =>
      h('button', { type: 'button', class: 'st-btn' + (b.main ? ' main' : ''), onclick: () => { if (!b.run || b.run() !== false) close(); } }, b.label))));
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    return { el: d, close };
  };
  const dragger = (root, o) => {
    let g = null, block = null;
    const end = (e, drop) => {
      if (!g || (e && e.pointerId !== g.id)) return;
      const cur = g; g = null;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
      if (cur.ghost) { cur.ghost.remove(); cur.item.classList.remove('st-dragging'); block = e ? { t: Date.now(), x: e.clientX, y: e.clientY } : null; }
      if (o.over) o.over(null, cur.item);
      if (cur.ghost && drop) o.drop(cur.item, document.elementFromPoint(e.clientX, e.clientY), e);
    };
    const up = (e) => end(e, true), cancel = (e) => end(e, false);
    const move = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.ghost) {
        if (Math.hypot(dx, dy) < 8) return;
        const r = g.item.getBoundingClientRect();
        g.ghost = g.item.cloneNode(true); g.ghost.removeAttribute('id'); g.ghost.setAttribute('aria-hidden', 'true');
        g.ghost.classList.add('st-ghost');
        g.ghost.style.cssText += ';left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
        g.host.append(g.ghost); g.item.classList.add('st-dragging');
      }
      if (e.cancelable) e.preventDefault();
      g.ghost.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      if (o.over) o.over(document.elementFromPoint(e.clientX, e.clientY), g.item, e);
    };
    root.addEventListener('pointerdown', (e) => {
      if (g || e.button) return;
      const item = e.target.closest(o.item);
      if (!item || !root.contains(item) || (o.can && !o.can(item, e))) return;
      g = { id: e.pointerId, item, x: e.clientX, y: e.clientY, host: root.closest('.ide-study') || root };
      window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
    });
    // 끌어 놓은 손을 뗄 때 오는 click 한 번은 버린다 (놓은 자리의 단추가 눌리지 않게)
    root.addEventListener('click', (e) => { const b = block; block = null; if (b && Date.now() - b.t < 80 && Math.hypot(e.clientX - b.x, e.clientY - b.y) < 3) { e.stopPropagation(); e.preventDefault(); } }, true);
  };
`;

export const STUDY_CSS = String.raw`.ide-study { display: block; min-width: 0; color: var(--text, inherit); --st-main: var(--primary, #1c7ed6); --st-line: var(--border, #d5dae1); --st-face: var(--surface, Canvas); --st-soft: var(--bg, color-mix(in srgb, CanvasText 5%, Canvas)); --st-dim: var(--muted, color-mix(in srgb, CanvasText 65%, Canvas)); --st-ok: #2b8a3e; --st-no: #c92a2a; }
.ide-study *, .ide-study-dlg * { box-sizing: border-box; }
.ide-study [hidden] { display: none !important; }
.ide-study .st-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ide-study .st-row + .st-row { margin-top: 8px; }
.ide-study .st-grow { flex: 1; min-width: 0; }
.ide-study .st-title { font-weight: 700; font-size: 1.08em; }
.ide-study .st-dim { color: var(--st-dim); font-size: .92em; }
.ide-study .st-ok { color: var(--st-ok); font-weight: 700; }
.ide-study .st-no { color: var(--st-no); font-weight: 700; }
.ide-study .st-btn { min-height: 44px; min-width: 44px; padding: 6px 14px; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); background: var(--st-face); color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.ide-study .st-btn.main { background: var(--st-main); border-color: var(--st-main); color: var(--on-primary, #fff); }
.ide-study .st-btn[aria-pressed="true"], .ide-study .st-btn[aria-selected="true"] { border-color: var(--st-main); box-shadow: inset 0 0 0 1px var(--st-main); color: var(--st-main); }
.ide-study .st-btn:disabled { opacity: .45; cursor: default; }
.ide-study .st-btn:focus-visible, .ide-study input:focus-visible, .ide-study textarea:focus-visible { outline: 3px solid color-mix(in srgb, var(--st-main) 45%, transparent); outline-offset: 1px; }
.ide-study .st-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.ide-study .st-tabs .st-btn { white-space: nowrap; flex: 0 0 auto; padding: 6px 10px; }
.ide-study input[type="text"], .ide-study input[type="number"], .ide-study textarea, .ide-study select { min-height: 44px; padding: 8px 10px; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); background: var(--st-face); color: inherit; font: inherit; max-width: 100%; }
.ide-study textarea { width: 100%; resize: vertical; line-height: 1.6; }
.ide-study input[type="range"] { accent-color: var(--st-main); min-height: 32px; }
.ide-study .st-empty { padding: 20px 12px; text-align: center; color: var(--st-dim); background: var(--st-soft); border-radius: var(--radius, 10px); }
.ide-study .st-dragging { opacity: .35; }
.ide-study .st-ghost { position: fixed !important; z-index: 9999; margin: 0 !important; pointer-events: none; box-shadow: 0 8px 22px rgba(0,0,0,.25); opacity: .95; }
dialog.ide-study-dlg { width: min(560px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); padding: 16px; border: 1px solid var(--st-line); border-radius: 16px; background: var(--surface, Canvas); overflow: auto; }
dialog.ide-study-dlg::backdrop { background: rgba(0,0,0,.35); }
.ide-study-dlg h3 { margin: 0 0 10px; font-size: 1.15em; }
.ide-study-dlg .st-dlg-btns { justify-content: flex-end; margin-top: 12px; }
@media print { .ide-study .st-row .st-btn, .ide-study .st-tabs { display: none; } }`;
