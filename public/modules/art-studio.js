// 🎨 미술 모듈: app.art — 그림판(대칭 그리기·채우기) · 색상환과 사진에서 색 뽑기 · 작품 모아 보기
// 사진·그림은 이 기기 안에서만 다루고(줄여서 저장) 바깥으로 보내지 않는다.
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.art) return;
` + STUDY_KIT + String.raw`
  const canvas = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); return c; };
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('그림을 열지 못했어요')); i.src = src; });
  const oops = (t) => popup('열지 못했어요', t || '사진 파일(JPG·PNG)인지 확인해 주세요. 아이폰 사진(HEIC)은 JPG 로 바꿔서 골라 주세요.', [{ label: '알겠어요', main: true }]);
  async function openFile(file) { if (!file) return null; const u = URL.createObjectURL(file); try { return await load(u); } catch (e) { oops(); return null; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); } }
  const fileBtn = (label, use, many, cls) => { const f = h('input', { type: 'file', accept: 'image/*', multiple: many, hidden: true }); f.addEventListener('change', () => { const l = [...f.files]; f.value = ''; use(l); }); return h('span', {}, h('button', { type: 'button', class: 'st-btn' + (cls || ''), onclick: () => f.click() }, label), f); };
  // 긴 쪽이 max 이하가 되게 줄여 JPEG 글로
  function shrink(img, max, q) { const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(w, hh)), c = canvas(w * k, hh * k), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); }
  const fileName = (t) => (String(t || '그림').replace(/[\\/:*?"<>|]/g, ' ').trim() || '그림').slice(0, 40);
  function download(c, name) { c.toBlob((b) => { if (!b) return; const a = h('a', { href: URL.createObjectURL(b), download: fileName(name) + '.png' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png'); }

  // ───── 색 ─────
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const rgb = (c) => { let x = String(c).replace('#', ''); if (x.length === 3) x = x.replace(/./g, '$&$&'); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) || 0); };
  function hsl2hex(H, S, L) { const f = (n) => { const k = (n + H / 30) % 12, a = S * Math.min(L, 1 - L); return (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }; return hex(f(0), f(8), f(4)); }
  function hsl(c) { const [r, g, b] = rgb(c).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, L = (mx + mn) / 2; let H = 0; if (d) H = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [H * 60, d ? d / (1 - Math.abs(2 * L - 1)) : 0, L]; }
  // 물감 색상환(빨강–초록, 노랑–보라, 파랑–주황이 마주 봄) ↔ 화면의 색 각도
  const PAINT = [[0, 0], [60, 30], [120, 60], [180, 120], [240, 225], [300, 280], [360, 360]];
  const turn = (v, from, to) => { v = ((v % 360) + 360) % 360; for (let i = 1; i < PAINT.length; i++) { const a = PAINT[i - 1], b = PAINT[i]; if (v <= b[from]) return a[to] + (b[to] - a[to]) * (v - a[from]) / (b[from] - a[from]); } return v; };
  const HUES = [[12, '빨강'], [40, '주황'], [68, '노랑'], [95, '연두'], [155, '초록'], [195, '청록'], [246, '파랑'], [262, '남색'], [295, '보라'], [335, '자주'], [361, '빨강']];
  function nameOf(c) { const [H, S, L] = hsl(c); if (L < 0.08) return '검정'; if (L > 0.96) return '하양'; if (S < 0.1) return L < 0.35 ? '진한 회색' : L > 0.75 ? '밝은 회색' : '회색'; const n = HUES.find((q) => H < q[0])[1]; if (/주황|빨강|노랑/.test(n) && L < 0.4 && S < 0.85 && H > 8 && H < 60) return '갈색'; if (/빨강|자주/.test(n) && L > 0.75) return '분홍'; return (L < 0.3 ? '어두운 ' : L > 0.75 ? '밝은 ' : S < 0.35 ? '흐린 ' : '') + n; }
  const MIX = { comp: ['보색', '마주 보는 색. 서로 가장 뚜렷해 보여요.', [0, 180]], near: ['비슷한 색', '옆에 있는 색. 차분하고 잘 어울려요.', [-30, 0, 30]], tri: ['삼각 배색', '세 곳에 고르게 떨어진 색. 활기차요.', [0, 120, 240]], tone: ['같은 색, 다른 밝기', '한 색을 밝게, 어둡게.', null] };
  function harmony(c, how, wheel) { const [H, S, L] = hsl(c), m = MIX[how] || MIX.comp; if (!m[2]) return [0.85, 0.7, 0.55, 0.4, 0.25].map((l) => hsl2hex(H, S, l)); const paint = wheel !== 'light', a = paint ? turn(H, 1, 0) : H; return m[2].map((d) => d ? hsl2hex(paint ? turn(a + d, 0, 1) : (H + d + 360) % 360, S, L) : c); }
  // 사진의 대표 색: 작게 줄인 점들을 비슷한 것끼리 묶는다 (k-평균, 늘 같은 답이 나오게 밝기 차례로 시작)
  function palette(img, n) {
    const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, k = 72 / Math.max(w, hh), c = canvas(w * k, hh * k), g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data, px = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
    if (!px.length) return [];
    const far = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;
    const mid = [px.slice().sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])[px.length >> 1]];
    while (mid.length < n) { let best = null, m = 60; px.forEach((p) => { const q = Math.min(...mid.map((x) => far(p, x))); if (q > m) { m = q; best = p; } }); if (!best) break; mid.push(best); }
    let sum = []; for (let t = 0; t < 12; t++) { sum = mid.map(() => [0, 0, 0, 0]); px.forEach((p) => { let b = 0, m = Infinity; mid.forEach((x, i) => { const q = far(p, x); if (q < m) { m = q; b = i; } }); const u = sum[b]; u[0] += p[0]; u[1] += p[1]; u[2] += p[2]; u[3]++; }); sum.forEach((u, i) => { if (u[3]) mid[i] = [u[0] / u[3], u[1] / u[3], u[2] / u[3]]; }); }
    return mid.map((m, i) => ({ color: hex(m[0], m[1], m[2]), percent: Math.round(sum[i][3] / px.length * 100) })).filter((x) => x.percent > 0).sort((a, b) => b.percent - a.percent).map((x) => Object.assign(x, { name: nameOf(x.color) }));
  }
  const boards = [], halls = []; // 화면에 있는 그림판·작품 벽 (서로 이어 주는 단추에 씀)
  const alive = (l) => l.filter((x) => x.el.isConnected);

  // ───── 그림판 ─────
  const INK = ['#212529', '#e03131', '#f76707', '#fcc419', '#37b24d', '#1c7ed6', '#7048e8', '#e64980', '#a0522d', '#ffd8b1', '#868e96', '#ffffff'];
  const TOOL = { pen: '✏️ 펜', soft: '🖍 형광펜', erase: '🧽 지우개', fill: '🪣 채우기', pick: '💧 색 집기' }, SYM = { off: '대칭 없이', lr: '좌우 대칭', six: '여섯 방향 무늬' };
  function draw(target, opts) {
    const root = box(target, 'app.art.draw');
    if (root.__ideDraw) return root.__ideDraw;
    const o = Object.assign({ key: 'draw', title: '', width: 1000, height: 750, photo: true, keep: true }, opts || {}), W = o.width, H = o.height;
    const keep = saved('Art', o.key + ':draw'), wrap = h('div', { class: 'ide-study ide-art' }); root.append(wrap);
    const back = canvas(W, H), ink = canvas(W, H), live = canvas(W, H), g = ink.getContext('2d', { willReadFrequently: true }), lg = live.getContext('2d'), bg = back.getContext('2d');
    let tool = 'pen', color = INK[0], size = 8, sym = 'off', undo = [], redo = [], hasBack = false, dirty = false, timer = 0, warned = false;
    const paper = () => { bg.fillStyle = '#fff'; bg.fillRect(0, 0, W, H); hasBack = false; }; paper();
    const full = () => { const c = canvas(W, H), q = c.getContext('2d'); q.drawImage(back, 0, 0); q.drawImage(ink, 0, 0); return c; };
    const snap = () => { const c = canvas(W, H); c.getContext('2d').drawImage(ink, 0, 0); return c; };
    const mark = (before) => { undo.push(before); if (undo.length > 12) undo.shift(); redo = []; changed(); };
    function changed() { dirty = true; bars(); clearTimeout(timer); if (o.keep) timer = setTimeout(store, 700); A.emit('art:draw', { key: o.key }); }
    function store() { clearTimeout(timer); if (!o.keep || !dirty) return; dirty = false; if (!keep.set({ ink: ink.toDataURL('image/png'), back: hasBack ? back.toDataURL('image/jpeg', 0.8) : null }) && !warned) { warned = true; popup('저절로 저장하지 못했어요', '이 기기의 저장 공간이 가득 찼어요. 그림은 그대로 그릴 수 있지만, 다 그리면 ⬇ 그림 저장을 꼭 눌러 주세요.', [{ label: '알겠어요', main: true }]); } }
    window.addEventListener('pagehide', store);
    const step = (from, to) => { if (!from.length) return; to.push(snap()); const c = from.pop(); g.clearRect(0, 0, W, H); g.drawImage(c, 0, 0); changed(); };
    const at = (e) => { const r = live.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    // 대칭: 같은 선을 여러 자리에 함께 긋는다
    function each(q, run) {
      if (sym === 'off') return run(q);
      for (let i = 0; i < (sym === 'six' ? 6 : 1); i++) for (const flip of [1, -1]) { q.save(); q.translate(W / 2, H / 2); q.rotate(i * Math.PI / 3); q.scale(flip, 1); q.translate(-W / 2, -H / 2); run(q); q.restore(); }
    }
    function line(a, b, w) { const q = tool === 'erase' ? g : lg; q.save(); if (tool === 'erase') q.globalCompositeOperation = 'destination-out'; q.strokeStyle = color; q.lineCap = 'round'; q.lineJoin = 'round'; q.lineWidth = w; each(q, (c) => { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0] + (a[0] === b[0] && a[1] === b[1] ? 0.01 : 0), b[1]); c.stroke(); }); q.restore(); }
    function fill(x, y) {
      x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return;
      const src = full().getContext('2d').getImageData(0, 0, W, H).data, dst = g.getImageData(0, 0, W, H), d = dst.data, c = rgb(color), p0 = (y * W + x) * 4, base = [src[p0], src[p0 + 1], src[p0 + 2]];
      const like = (i) => { const p = i * 4; return Math.abs(src[p] - base[0]) + Math.abs(src[p + 1] - base[1]) + Math.abs(src[p + 2] - base[2]) < 90; };
      const seen = new Uint8Array(W * H), stack = [y * W + x], put = (i) => { const p = i * 4; d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = 255; };
      while (stack.length) {
        const i = stack.pop(); if (seen[i] || !like(i)) continue; const row = Math.floor(i / W) * W; let l = i, r = i; while (l > row && !seen[l - 1] && like(l - 1)) l--; while (r < row + W - 1 && !seen[r + 1] && like(r + 1)) r++;
        for (let k = l; k <= r; k++) { seen[k] = 1; put(k); if (k >= W && !seen[k - W]) stack.push(k - W); if (k < W * (H - 1) && !seen[k + W]) stack.push(k + W); }
        if (l > row) put(l - 1); if (r < row + W - 1) put(r + 1); // 선의 번진 가장자리에 흰 틈이 남지 않게 한 점 더
      }
      const before = snap(); g.putImageData(dst, 0, 0); mark(before);
    }
    let stroke = null;
    live.addEventListener('pointerdown', (e) => {
      if (stroke || e.button > 0) return; e.preventDefault(); const p = at(e);
      if (tool === 'fill') return fill(p[0], p[1]);
      if (tool === 'pick') { const d = full().getContext('2d').getImageData(Math.max(0, Math.min(W - 1, p[0])), Math.max(0, Math.min(H - 1, p[1])), 1, 1).data; color = hex(d[0], d[1], d[2]); tool = 'pen'; return bars(); }
      try { live.setPointerCapture(e.pointerId); } catch (err) { /* 이미 뗀 손 */ }
      stroke = { id: e.pointerId, p, before: snap() }; live.style.opacity = tool === 'soft' ? '.4' : '1'; line(p, p, width(e));
    });
    const width = (e) => (tool === 'soft' ? size * 3 : tool === 'erase' ? size * 3 : size) * (e.pointerType === 'pen' && e.pressure ? 0.4 + e.pressure * 1.2 : 1);
    live.addEventListener('pointermove', (e) => { if (!stroke || e.pointerId !== stroke.id) return; const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (l.length ? l : [e]).forEach((q) => { const p = at(q); line(stroke.p, p, width(q)); stroke.p = p; }); });
    const lift = (e) => { if (!stroke || e.pointerId !== stroke.id) return; const b = stroke.before; stroke = null; g.save(); g.globalAlpha = tool === 'soft' ? 0.4 : 1; g.drawImage(live, 0, 0); g.restore(); lg.clearRect(0, 0, W, H); mark(b); };
    live.addEventListener('pointerup', lift); live.addEventListener('pointercancel', lift); live.addEventListener('contextmenu', (e) => e.preventDefault());
    const top = h('div', { class: 'st-row' }), inks = h('div', { class: 'ar-inks' }), under = h('div', { class: 'st-row' });
    const paperBox = h('div', { class: 'ar-paper', style: 'aspect-ratio:' + W + '/' + H }, back, ink, live); live.setAttribute('role', 'img'); live.setAttribute('aria-label', '그림 종이. 손가락이나 펜으로 그려요');
    const more = h('input', { type: 'color', 'aria-label': '다른 색 고르기', class: 'ar-more' }); more.addEventListener('input', () => { color = more.value; if (tool === 'erase' || tool === 'pick') tool = 'pen'; bars(); });
    const thick = h('input', { type: 'range', min: '2', max: '40', value: String(size), 'aria-label': '굵기' }), dot = h('i', { class: 'ar-dot' }); thick.addEventListener('input', () => { size = +thick.value; look(); });
    const symSel = h('select', { 'aria-label': '대칭 그리기', onchange: () => { sym = symSel.value; } }, Object.entries(SYM).map(([v, t]) => h('option', { value: v }, t)));
    const look = () => { const k = Math.max(4, Math.min(30, size * 0.8)); dot.style.cssText = 'width:' + k + 'px;height:' + k + 'px;background:' + color; more.value = color; };
    const sheet = h('div', { class: 'st-row ar-size' }, h('span', {}, '굵기'), thick, h('span', { class: 'ar-dotbox' }, dot), symSel);
    function hang() { const hall = alive(halls)[0]; const t = h('input', { type: 'text', 'aria-label': '작품 제목', placeholder: '작품 제목' }), n = h('input', { type: 'text', 'aria-label': '만든 사람', placeholder: '만든 사람' }); popup('🖼 작품 걸기', [t, n], [{ label: '취소' }, { label: '걸기', main: true, run: () => { hall.add({ image: full(), title: t.value.trim(), by: n.value.trim() }); } }]); }
    function bars() {
      const b = (t, run, more2) => h('button', Object.assign({ type: 'button', class: 'st-btn', onclick: run }, more2), t);
      top.textContent = ''; top.append(...Object.entries(TOOL).map(([id, t]) => b(t, () => { tool = id; bars(); }, { 'aria-pressed': String(tool === id) })), b('↩', () => step(undo, redo), { 'aria-label': '되돌리기', disabled: !undo.length }), b('↪', () => step(redo, undo), { 'aria-label': '다시 하기', disabled: !redo.length }));
      if (!inks.children.length) inks.append(...INK.map((c) => h('button', { type: 'button', 'data-c': c, style: 'background:' + c, 'aria-label': nameOf(c), onclick: () => { color = c; if (tool === 'erase' || tool === 'pick') tool = 'pen'; bars(); } })), more);
      inks.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === color)));
      under.querySelector('.ar-hang') && under.querySelector('.ar-hang').remove(); if (alive(halls).length) under.append(b('🖼 작품 걸기', hang, { class: 'st-btn main ar-hang' }));
      look();
    }
    under.append(h('button', { type: 'button', class: 'st-btn', onclick: () => download(full(), o.title) }, '⬇ 그림 저장'), o.photo ? fileBtn('🖼 사진 깔기', async (l) => { const i = await openFile(l[0]); if (i) api.background(i); }) : '', h('button', { type: 'button', class: 'st-btn', onclick: () => popup('새 종이로 바꿀까요?', '지금 그림과 깔아 둔 사진이 지워져요.', [{ label: '취소' }, { label: '새 종이', main: true, run: () => api.clear() }]) }, '📄 새 종이'));
    if (o.title) wrap.append(h('div', { class: 'st-title' }, o.title)); wrap.append(top, paperBox, inks, sheet, under);
    const api = {
      el: wrap, color(c) { if (c) { color = hex(...rgb(c)); if (tool === 'erase' || tool === 'pick') tool = 'pen'; bars(); return api; } return color; },
      background(img) { paper(); const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, k = Math.min(W / w, H / hh); bg.drawImage(img, (W - w * k) / 2, (H - hh * k) / 2, w * k, hh * k); hasBack = true; changed(); return api; },
      clear() { const b = snap(); g.clearRect(0, 0, W, H); paper(); mark(b); return api; }, image: () => full().toDataURL('image/png'), canvas: full, refresh: bars,
    };
    root.__ideDraw = api; boards.push(api); bars(); alive(boards).forEach((x) => x.refresh());
    const old = o.keep && keep.get(null); if (old) Promise.all([old.back && load(old.back).then((i) => { bg.drawImage(i, 0, 0, W, H); hasBack = true; }), load(old.ink).then((i) => { if (!undo.length) g.drawImage(i, 0, 0); })]).catch(() => {});
    return api;
  }

  // ───── 색상환 · 사진 색 ─────
  function color(target, opts) {
    const root = box(target, 'app.art.color');
    if (root.__ideColor) return root.__ideColor;
    const o = Object.assign({ key: 'color', title: '', start: '#e03131', wheel: 'paint', modes: ['wheel', 'photo'], count: 6 }, opts || {}), wrap = h('div', { class: 'ide-study ide-art' }); root.append(wrap);
    let mode = o.modes[0] || 'wheel', kind = o.wheel, how = 'comp', photo = null, found = [], seen = null; let [H0, S0, L0] = hsl(o.start);
    const now = () => hsl2hex(H0, S0, L0);
    const chip = (c, small) => h('button', { type: 'button', class: 'ar-chip', 'aria-label': nameOf(c) + ' 고르기', onclick: () => { api.pick(c); } }, h('i', { style: 'background:' + c }), h('b', {}, nameOf(c)), h('small', { class: 'st-dim' }, small || c));
    const use = (c) => alive(boards).length ? h('button', { type: 'button', class: 'st-btn main', onclick: () => { alive(boards)[0].color(c); if (A.toast) A.toast('그림판의 색을 바꿨어요'); } }, '🖌 이 색으로 그리기') : null;
    function wheel() {
      const n = 24, v = s('svg', { viewBox: '-110 -110 220 220', class: 'ar-wheel', role: 'group', 'aria-label': '색상환' }), pt = (a, r) => [r * Math.sin(a * Math.PI / 180), -r * Math.cos(a * Math.PI / 180)];
      const angle = kind === 'light' ? H0 : turn(H0, 1, 0);
      for (let i = 0; i < n; i++) { const a = i * 15, u = [pt(a - 7.6, 104), pt(a + 7.6, 104), pt(a + 7.6, 62), pt(a - 7.6, 62)], hue = kind === 'light' ? a : turn(a, 0, 1), c = hsl2hex(hue, S0, L0); const q = s('path', { d: 'M' + u[0] + 'A104 104 0 0 1 ' + u[1] + 'L' + u[2] + 'A62 62 0 0 0 ' + u[3] + 'Z', style: 'fill:' + c, tabindex: '0', role: 'button', 'data-a': a, 'aria-label': nameOf(hsl2hex(hue, 1, 0.5)) }); const go = () => { H0 = hue; tell(); draw2(); }; q.addEventListener('click', go); q.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); v.append(q); }
      if (MIX[how][2]) { const ps = MIX[how][2].map((d) => pt(angle + d, 55)); v.append(s('path', { d: 'M' + ps.join('L') + (ps.length > 2 ? 'Z' : ''), class: 'ar-link' })); ps.forEach((q) => v.append(s('circle', { cx: q[0], cy: q[1], r: 5, class: 'ar-knob' }))); }
      const slide = (label, val, set) => { const r = h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(val * 100)), 'aria-label': label }); r.addEventListener('input', () => { set(r.value / 100); paintOnly(); }); r.addEventListener('change', () => { tell(); draw2(); }); return h('label', { class: 'ar-slide' }, h('span', {}, label), r); };
      const paintOnly = () => { v.querySelectorAll('path[data-a]').forEach((q) => { const a = +q.getAttribute('data-a'); q.style.fill = hsl2hex(kind === 'light' ? a : turn(a, 0, 1), S0, L0); }); };
      const ks = h('select', { 'aria-label': '색상환 종류', onchange: () => { kind = ks.value; draw2(); } }, [['paint', '물감 색상환'], ['light', '화면(빛) 색상환']].map(([k, t]) => h('option', { value: k }, t))); ks.value = kind;
      return [h('div', { class: 'st-row' }, ks, h('span', { class: 'st-dim' }, '색을 눌러 골라요')), v, slide('선명함', S0, (x) => { S0 = x; }), slide('밝기', L0, (x) => { L0 = x; }),
        h('div', { class: 'st-row' }, Object.entries(MIX).map(([k, m]) => h('button', { type: 'button', class: 'st-btn', 'aria-pressed': String(how === k), onclick: () => { how = k; draw2(); } }, m[0]))), h('p', { class: 'st-dim' }, MIX[how][1]),
        h('div', { class: 'ar-chips' }, harmony(now(), how, kind).map((c) => chip(c))), h('div', { class: 'st-row' }, use(now())), kind === 'paint' ? h('p', { class: 'st-dim ar-tip' }, '물감을 섞을 때의 짝에 가깝게 맞춘 색상환이에요. 화면의 색이라 진짜 물감과는 조금 달라요.') : null];
    }
    function photos() {
      const out = [h('div', { class: 'st-row' }, fileBtn(photo ? '📷 다른 사진' : '📷 사진 고르기', async (l) => { const i = await openFile(l[0]); if (i) api.photo(i); }, false, photo ? '' : ' main'))];
      if (!photo) { out.push(h('div', { class: 'st-empty' }, '사진이나 명화를 고르면 많이 쓰인 색을 뽑아 줘요. 사진은 이 기기 밖으로 나가지 않아요.')); return out; }
      const w = photo.naturalWidth || photo.width, hh = photo.naturalHeight || photo.height, k = Math.min(1, 900 / Math.max(w, hh)), c = canvas(w * k, hh * k); c.className = 'ar-photo'; c.getContext('2d').drawImage(photo, 0, 0, c.width, c.height); c.setAttribute('role', 'img'); c.setAttribute('aria-label', '고른 사진. 누르면 그 자리의 색을 집어요');
      c.addEventListener('click', (e) => { const r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(Math.min(c.width - 1, (e.clientX - r.left) * c.width / r.width), Math.min(c.height - 1, (e.clientY - r.top) * c.height / r.height), 1, 1).data; seen = hex(d[0], d[1], d[2]); A.emit('art:color', { key: o.key, color: seen, name: nameOf(seen) }); draw2(); });
      out.push(c, h('div', { class: 'ar-strip', role: 'img', 'aria-label': found.map((f) => f.name + ' ' + f.percent + '%').join(', ') }, found.map((f) => h('i', { style: 'background:' + f.color + ';flex:' + f.percent }))), h('p', { class: 'st-dim' }, '많이 쓰인 색이에요. 사진을 누르면 그 자리의 색을 집어요.'), h('div', { class: 'ar-chips' }, seen ? chip(seen, '집은 색') : null, found.map((f) => chip(f.color, f.percent + '%'))));
      return out;
    }
    const tell = () => A.emit('art:color', { key: o.key, color: now(), name: nameOf(now()) });
    function draw2() { wrap.textContent = ''; if (o.title) wrap.append(h('div', { class: 'st-title' }, o.title)); if (o.modes.length > 1) wrap.append(h('div', { class: 'st-tabs', role: 'tablist' }, [['wheel', '🌈 색상환'], ['photo', '📷 사진에서 색 뽑기']].filter((m) => o.modes.includes(m[0])).map(([m, t]) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'aria-selected': String(m === mode), onclick: () => { mode = m; draw2(); } }, t)))); wrap.append(...(mode === 'photo' ? photos() : wheel()).filter(Boolean)); }
    const api = { el: wrap, color: now, name: () => nameOf(now()), pick(c) { [H0, S0, L0] = hsl(c); if (o.modes.includes('wheel')) mode = 'wheel'; tell(); draw2(); return api; }, photo(img) { photo = img; seen = null; found = palette(img, o.count); mode = 'photo'; A.emit('art:palette', { key: o.key, colors: found.map((f) => Object.assign({}, f)) }); draw2(); return api; }, palette: () => found.map((f) => Object.assign({}, f)) };
    root.__ideColor = api; draw2();
    return api;
  }

  // ───── 작품 모아 보기 ─────
  function gallery(target, opts) {
    const root = box(target, 'app.art.gallery');
    if (root.__ideHall) return root.__ideHall;
    const o = Object.assign({ key: 'gallery', title: '우리 반 작품', max: 40, edit: true }, opts || {}), keep = saved('Art', o.key + ':hall'), wrap = h('div', { class: 'ide-study ide-art' }); root.append(wrap);
    let list = keep.get([]), n = list.reduce((a, x) => Math.max(a, x.id), 0);
    const pub = (x) => ({ id: x.id, title: x.title, by: x.by, note: x.note }), tell = () => A.emit('art:gallery', { key: o.key, items: list.map(pub) });
    const store = (before) => { if (keep.set(list)) return true; list = before; keep.set(list); popup('더 걸 자리가 없어요', '이 기기의 저장 공간이 가득 찼어요. 오래된 작품을 떼어 낸 다음 다시 걸어 주세요.', [{ label: '알겠어요', main: true }]); return false; };
    async function add(x) {
      if (list.length >= o.max) { popup('더 걸 자리가 없어요', '작품은 ' + o.max + '개까지 걸 수 있어요.', [{ label: '알겠어요', main: true }]); return null; }
      let img = x.image; if (typeof img === 'string') { try { img = await load(img); } catch (e) { oops(); return null; } }
      const before = list.slice(), it = { id: ++n, src: shrink(img, 800, 0.78), title: String(x.title || ''), by: String(x.by || ''), note: String(x.note || '') };
      list.push(it); if (!store(before)) return null; paint(); tell(); return pub(it);
    }
    function view(i) {
      const d = h('dialog', { class: 'ide-study ide-study-dlg ar-view', 'aria-label': '작품 크게 보기' }), body = h('div', { class: 'ar-big' });
      const show = () => { const x = list[i]; body.textContent = ''; body.append(h('h3', {}, x.title || '제목 없음'), h('img', { src: x.src, alt: x.title || '작품' }), h('p', {}, h('b', {}, x.by || ''), x.note ? h('span', {}, (x.by ? ' · ' : '') + x.note) : null), h('div', { class: 'st-row ar-nav' }, h('button', { type: 'button', class: 'st-btn', disabled: i === 0, 'aria-label': '앞 작품', onclick: () => { i--; show(); } }, '◀'), h('span', { class: 'st-dim' }, (i + 1) + ' / ' + list.length), h('button', { type: 'button', class: 'st-btn', disabled: i === list.length - 1, 'aria-label': '다음 작품', onclick: () => { i++; show(); } }, '▶'), h('span', { class: 'st-grow' }), o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: () => { d.close(); edit(list[i]); } }, '✏️ 고치기') : null, h('button', { type: 'button', class: 'st-btn main', onclick: () => d.close() }, '닫기'))); };
      d.addEventListener('close', () => d.remove()); d.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' && i > 0) { i--; show(); } if (e.key === 'ArrowRight' && i < list.length - 1) { i++; show(); } });
      show(); d.append(body); document.body.append(d); d.showModal();
    }
    function edit(x) {
      const f = [['title', '작품 제목'], ['by', '만든 사람'], ['note', '작품 설명·감상']].map(([k, t]) => { const i = h(k === 'note' ? 'textarea' : 'input', { 'aria-label': t, placeholder: t, value: x[k], rows: k === 'note' ? '3' : null }); return [k, i]; });
      popup('✏️ 작품 고치기', f.map((q) => q[1]), [{ label: '🗑 떼어 내기', run: () => { setTimeout(() => popup('이 작품을 떼어 낼까요?', '떼어 내면 되돌릴 수 없어요.', [{ label: '취소' }, { label: '떼어 내기', main: true, run: () => { list = list.filter((q) => q !== x); store(list); paint(); tell(); } }])); } }, { label: '취소' }, { label: '저장', main: true, run: () => { const old = f.map(([k]) => x[k]); f.forEach(([k, i]) => { x[k] = i.value.trim(); }); if (!keep.set(list)) { f.forEach(([k], i) => { x[k] = old[i]; }); store(list); } paint(); tell(); } }]);
    }
    if (o.edit) dragger(wrap, { item: '.ar-card', can: (n, e) => e.pointerType === 'mouse' || !!e.target.closest('.ar-grip'), drop: (item, to) => { const t = to && to.closest ? to.closest('.ar-card') : null; if (!t || t === item) return; const a = list.findIndex((x) => x.id === +item.dataset.id), b = list.findIndex((x) => x.id === +t.dataset.id); if (a < 0 || b < 0) return; const [q] = list.splice(a, 1); list.splice(b, 0, q); store(list); paint(); tell(); } });
    function paint() {
      wrap.textContent = '';
      wrap.append(h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, o.title, h('small', { class: 'st-dim' }, ' ' + list.length + '점')), o.edit ? fileBtn('📷 작품 걸기', async (fs) => { let last = null; for (const f of fs) { const i = await openFile(f); if (!i) continue; last = await add({ image: i }); if (!last) break; } if (last && fs.length === 1) edit(list.find((x) => x.id === last.id)); }, true) : null));
      if (!list.length) { wrap.append(h('div', { class: 'st-empty' }, '아직 걸린 작품이 없어요. 사진을 찍거나 골라 걸어 보세요.')); return; }
      wrap.append(h('div', { class: 'ar-hall' }, list.map((x, i) => h('div', { class: 'ar-card', 'data-id': String(x.id), tabindex: '0', role: 'button', 'aria-label': (x.title || '제목 없음') + ' 크게 보기', onclick: () => view(i), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); view(i); } } }, h('img', { src: x.src, alt: '', draggable: 'false' }), h('b', {}, x.title || '제목 없음'), h('div', { class: 'ar-foot' }, h('small', { class: 'st-dim st-grow' }, x.by || ' '), o.edit && list.length > 1 ? h('span', { class: 'ar-grip', 'aria-hidden': 'true', onclick: (e) => e.stopPropagation() }, '≡') : null)))));
      if (o.edit && list.length > 1) wrap.append(h('p', { class: 'st-dim' }, '≡ 를 잡고 끌면 자리를 바꿀 수 있어요.'));
    }
    const api = { el: wrap, add, items: () => list.map(pub), clear() { list = []; store(list); paint(); tell(); return api; } };
    root.__ideHall = api; halls.push(api); paint(); alive(boards).forEach((x) => x.refresh());
    return api;
  }
  A.art = { draw, color, gallery, nameOf, harmony, palette: (img, n) => palette(img, n || 6) };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-art .ar-paper { position: relative; width: 100%; max-width: 900px; margin: 6px auto; border: 1px solid var(--st-line); border-radius: 8px; overflow: hidden; background: #fff; } .ide-art .ar-paper canvas { position: absolute; inset: 0; width: 100%; height: 100%; } .ide-art .ar-paper canvas:last-child { touch-action: none; cursor: crosshair; }
.ide-art .ar-inks { display: grid; grid-template-columns: repeat(auto-fill, minmax(42px, 1fr)); gap: 6px; max-width: 700px; margin: 8px 0; } .ide-art .ar-inks button, .ide-art .ar-more { width: 100%; height: 42px; min-height: 0; padding: 0; margin: 0; border: 2px solid var(--st-line); border-radius: 10px; cursor: pointer; } .ide-art .ar-inks button[aria-pressed="true"] { outline: 3px solid var(--st-main); outline-offset: 1px; }
.ide-art .ar-size { flex-wrap: nowrap; } .ide-art .ar-size input { flex: 1; min-width: 0; max-width: 300px; } .ide-art .ar-dotbox { width: 32px; height: 32px; flex: none; display: grid; place-items: center; } .ide-art .ar-dot { border-radius: 50%; box-shadow: 0 0 0 1px var(--st-line); }
.ide-art .ar-wheel { display: block; width: min(100%, 340px); margin: 6px auto; } .ide-art .ar-wheel path[data-a] { cursor: pointer; stroke: var(--st-face); stroke-width: 1; outline: none; } .ide-art .ar-wheel path[data-a]:focus-visible { stroke: currentColor; stroke-width: 3; } .ide-art .ar-link { fill: none; stroke: currentColor; stroke-width: 1.5; } .ide-art .ar-knob { fill: currentColor; }
.ide-art .ar-slide { display: flex; align-items: center; gap: 10px; min-height: 44px; } .ide-art .ar-slide span { width: 4em; } .ide-art .ar-slide input { flex: 1; max-width: 340px; }
.ide-art .ar-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; margin: 8px 0; } .ide-art .ar-chip { display: flex; flex-direction: column; align-items: center; padding: 0 0 6px; min-height: 0; border: 1px solid var(--st-line); border-radius: 10px; overflow: hidden; background: var(--st-face); color: inherit; font: inherit; cursor: pointer; } .ide-art .ar-chip i { width: 100%; height: 54px; }
.ide-art .ar-tip { font-size: .88em; } .ide-art .ar-photo { display: block; max-width: 100%; max-height: 50vh; margin: 6px auto; border-radius: 8px; cursor: crosshair; } .ide-art .ar-strip { display: flex; height: 40px; border-radius: 8px; overflow: hidden; }
.ide-art .ar-hall { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin: 8px 0; } .ide-art .ar-card, .ar-card.st-ghost { display: flex; flex-direction: column; gap: 2px; padding: 8px; border: 1px solid var(--st-line); border-radius: 10px; background: var(--st-face); cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; } .ide-art .ar-card img { width: 100%; aspect-ratio: 4/3; object-fit: contain; background: var(--st-soft); border-radius: 6px; pointer-events: none; } .ide-art .ar-card b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ide-art .ar-foot { display: flex; align-items: center; } .ide-art .ar-grip { display: grid; place-items: center; width: 44px; height: 40px; margin: -4px -6px -6px 0; font-size: 1.4em; color: var(--st-dim); cursor: grab; touch-action: none; }
.ar-view.ide-study-dlg { box-sizing: border-box; width: min(94vw, 1000px); max-width: none; } .ar-view .ar-big img { display: block; max-width: 100%; max-height: 66vh; margin: 0 auto; }`;

export default {
  id: 'artStudio',
  icon: '🎨',
  title: '그림판·색·작품 벽',
  desc: '손가락이나 펜으로 그리는 그림판(좌우 대칭·여섯 방향 무늬·채우기), 어울리는 색을 찾는 색상환과 사진에서 색 뽑기, 학생 작품을 걸고 크게 넘겨 보는 작품 벽입니다. 그림과 사진은 이 기기 안에만 저장됩니다.',
  keywords: ['그림판', '그림 그리기', '그림을 그리', '색상환', '보색', '배색', '팔레트', '미술 시간', '미술 수업', '작품 전시', '전시회', '작품 모아', '작품을 모아', '갤러리', '스케치', '만다라', '데칼코마니'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['art:draw', 'art:color', 'art:palette', 'art:gallery'], states: [] },
  guide: `- 🎨 그림판·색·작품 벽: 캔버스 그리기나 색 계산을 새로 만들지 말고 app.art 를 쓰세요 (되돌리기·저절로 저장·손가락과 펜 처리 포함).
  · 그림판: const d = app.art.draw('#칸', { key: 'sketch', title: '그리기', photo: true(사진 깔고 따라 그리기) }) → 펜·형광펜·지우개·채우기·색 집기, 굵기, 대칭(좌우·여섯 방향), 되돌리기, 그림 저장. d.color('#e03131')·d.image()(PNG 글)·d.canvas()·d.clear(). 칸은 넓게(휴대폰에서는 화면 너비 전부) 잡으세요. 이벤트 'art:draw'.
  · 색: const c = app.art.color('#칸', { key: 'color', title: '색 찾기', wheel: 'paint'(물감: 빨강–초록이 보색)|'light'(화면: 빨강–청록이 보색), modes: ['wheel','photo'] }) → 색상환·어울리는 색(보색·비슷한 색·삼각·밝기)·사진에서 많이 쓰인 색. c.color()·c.name()·c.pick('#1c7ed6')·c.palette() → [{ color, percent, name }]. 이벤트 'art:color' { color, name }, 'art:palette' { colors }. 계산만: app.art.harmony('#e03131', 'comp'|'near'|'tri'|'tone', 'paint'|'light')·app.art.nameOf('#e03131').
  · 작품 벽: const g = app.art.gallery('#칸', { key: 'wall', title: '우리 반 작품', max: 40, edit: true }) → 사진 걸기, 제목·이름·감상, 끌어서 자리 바꾸기, 크게 넘겨 보기. await g.add({ image: d.canvas(), title: '…', by: '…' })·g.items(). 이벤트 'art:gallery' { items }. 그림판과 같은 앱에 있으면 그림판에 '🖼 작품 걸기' 단추가 저절로 생깁니다.
  · 작품은 이 기기에만 저장됩니다(여러 학생 기기의 작품을 저절로 모으지는 않음). 그렇게 해 준다고 화면에 쓰지 마세요. 얼굴이 나온 사진은 걸지 않게 안내하세요.`,
};
