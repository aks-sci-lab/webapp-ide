// 🧮 수학 모듈: app.math — 함수 그래프(식의 문자를 밀어 바꾸기) · 자료 정리(상자그림·히스토그램) · 확률 실험
// 약한 AI 가 새로 짜면 틀리기 쉬운 것(식 읽기를 eval 로 하기, 1/x·tan 의 끊긴 곳을 선으로 잇기, 사분위수 구하는 법,
// 계급의 '이상·미만')을 미리 시험한 코드로 준다. 사분위수·표준편차는 우리 교과서 방식이다 (아래 summary 주석).
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.math) return;
` + STUDY_KIT + String.raw`
  const COLORS = ['#1c7ed6', '#e8590c', '#2f9e44', '#ae3ec9', '#0ca678', '#d6336c'];
  const show = (v, d) => { if (!Number.isFinite(v)) return '–'; const r = +v.toFixed(d == null ? 2 : d); return String(Object.is(r, -0) ? 0 : r).replace('-', '−'); };

  // ───── 식 읽기 (eval 없이) ─────
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log, exp: Math.exp };
  // 음수의 세제곱근처럼 실수인 것은 실수로 (JS 의 ** 는 NaN)
  const power = (b, e) => { if (b < 0 && e !== Math.round(e)) { const q = 1 / e; if (Math.abs(q - Math.round(q)) < 1e-9 && Math.abs(Math.round(q)) % 2 === 1) return -Math.pow(-b, e); } return Math.pow(b, e); };
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function parse(text) {
    const src = String(text || '').normalize('NFC').replace(/^\s*(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=/, '')
      .replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^(' + [...m].map((c) => c === '⁻' ? '-' : SUP.indexOf(c)).join('') + ')').replace(/\*\*/g, '^').replace(/[×·∙]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
    const tok = []; const re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|(sqrt|sin|cos|tan|abs|log|ln|exp|pi)|([a-zA-Zπ√])|([-+*\/^()|]))/y;
    let at = 0;
    while (at < src.length) {
      if (!src.slice(at).trim()) break;
      re.lastIndex = at; const m = re.exec(src);
      if (!m) throw new Error('“' + src.slice(at).trim()[0] + '”는 식에 쓸 수 없어요.');
      at = re.lastIndex;
      if (m[1]) tok.push({ t: 'n', v: +m[1] });
      else if (m[2]) tok.push(m[2] === 'pi' ? { t: 'n', v: Math.PI } : { t: 'f', v: m[2] });
      else if (m[3]) tok.push(m[3] === 'π' ? { t: 'n', v: Math.PI } : m[3] === '√' ? { t: 'f', v: 'sqrt' } : m[3] === 'e' ? { t: 'n', v: Math.E } : { t: 'v', v: m[3] === 'X' ? 'x' : m[3] });
      else tok.push({ t: 'o', v: m[4] });
    }
    if (!tok.length) throw new Error('식을 적어 주세요.');
    let i = 0, bars = 0; const names = new Set();
    const is = (v) => tok[i] && tok[i].t === 'o' && tok[i].v === v;
    // 곱하기를 줄여 쓴 곳인지: 2x, x(x+1), 2|x| (절댓값 안에서 만난 | 는 닫는 것)
    const starts = (noFn) => { const k = tok[i]; if (!k) return false; if (k.t === 'o') return k.v === '(' || (k.v === '|' && !bars); return !(noFn && k.t === 'f'); };
    function sum() { let l = term(); while (is('+') || is('-')) { const op = tok[i++].v, a = l, b = term(); l = op === '+' ? (e) => a(e) + b(e) : (e) => a(e) - b(e); } return l; }
    function term() { let l = unary(); for (;;) { const a = l; if (is('*')) { i++; const b = unary(); l = (e) => a(e) * b(e); } else if (is('/')) { i++; const b = unary(); l = (e) => a(e) / b(e); } else if (starts()) { const b = pow(); l = (e) => a(e) * b(e); } else return l; } }
    function unary() { if (is('-')) { i++; const a = unary(); return (e) => -a(e); } if (is('+')) { i++; return unary(); } return pow(); }
    function pow() { const a = atom(); if (is('^')) { i++; const b = unary(); return (e) => power(a(e), b(e)); } return a; }
    function atom() {
      const k = tok[i++];
      if (!k) throw new Error('식이 끝까지 적히지 않았어요.');
      if (k.t === 'n') return () => k.v;
      if (k.t === 'v') { if (k.v !== 'x') names.add(k.v); return (e) => e[k.v]; }
      if (k.t === 'f') {
        const f = FN[k.v]; let up = null;
        if (is('^')) { i++; up = atom(); } // sin^2 x
        let a;
        if (is('(') || is('|')) a = atom();
        else { a = pow(); if (k.v !== 'sqrt') while (starts(true)) { const l = a, b = pow(); a = (e) => l(e) * b(e); } } // sin 2x = sin(2x), √x 는 바로 뒤 하나만
        return up ? (e) => power(f(a(e)), up(e)) : (e) => f(a(e));
      }
      if (k.v === '(') { const was = bars; bars = 0; const a = sum(); bars = was; if (!is(')')) throw new Error('괄호가 닫히지 않았어요.'); i++; return a; }
      if (k.v === '|') { bars++; const a = sum(); bars--; if (!is('|')) throw new Error('절댓값 기호 | 가 닫히지 않았어요.'); i++; return (e) => Math.abs(a(e)); }
      throw new Error('“' + k.v + '” 앞뒤를 다시 봐 주세요.');
    }
    const run = sum();
    if (i < tok.length) throw new Error('“' + tok[i].v + '” 앞뒤를 다시 봐 주세요.');
    return { params: [...names].sort(), at: (x, p) => run(Object.assign({}, p, { x })) };
  }

  const niceStep = (span, n) => { const r = span / n, p = Math.pow(10, Math.floor(Math.log10(r))), k = r / p; return (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * p; };
  // 이웃한 두 점 사이에서 그래프가 끊기는지: 더 많이 뛰는 반쪽을 자꾸 좁혀도 뛰는 크기가 그대로면 끊긴 곳 (1/x, tan x). 가파르기만 하면 줄어든다
  function broken(f, x1, y1, x2, y2) {
    const jump = Math.abs(y2 - y1);
    for (let k = 0; k < 24; k++) { const m = (x1 + x2) / 2, y = f(m); if (!Number.isFinite(y)) return true; if (Math.abs(y - y1) > Math.abs(y2 - y)) { x2 = m; y2 = y; } else { x1 = m; y1 = y; } }
    return Math.abs(y2 - y1) > jump * 0.4;
  }
  // 보이는 구간에서 f 가 0 이 되는 x (지나가는 곳 + 살짝 닿는 곳), 꼭대기·바닥
  function special(f, lo, hi) {
    const N = 600, st = (hi - lo) / N, zeros = [], turns = [];
    // 정수·0.5 자리에서 정확히 만나는 값이 딱 떨어지게, 조금 어긋난 눈금으로 살핀다
    const X = (k) => lo + st * (k + 0.37);
    const add = (list, x) => { const r = Math.abs(x - Math.round(x * 1000) / 1000) < st * 1e-3 ? Math.round(x * 1000) / 1000 : x; if (r >= lo && r <= hi && !list.some((q) => Math.abs(q - r) < st)) list.push(r); };
    let ys = []; for (let k = -1; k <= N; k++) ys.push(f(X(k)));
    const flat = ys.every((y) => !Number.isFinite(y) || Math.abs(y - ys[1]) < 1e-12);
    if (flat) return { zeros, turns };
    for (let k = 1; k < ys.length; k++) {
      const a = X(k - 2), b = X(k - 1), ya = ys[k - 1], yb = ys[k];
      if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
      if (ya * yb < 0 && !broken(f, a, ya, b, yb)) { let l = a, r = b, s0 = Math.sign(ya); for (let j = 0; j < 50; j++) { const m = (l + r) / 2, y = f(m); if (Math.sign(y) === s0) l = m; else r = m; } add(zeros, (l + r) / 2); }
      const yc = ys[k + 1];
      if (Number.isFinite(yc) && ((yb > ya && yb > yc) || (yb < ya && yb < yc))) {
        let l = a, r = X(k); const up = yb > ya;
        for (let j = 0; j < 80; j++) { const m1 = l + (r - l) / 3, m2 = r - (r - l) / 3; if ((f(m1) > f(m2)) === up) r = m2; else l = m1; }
        const x = (l + r) / 2, y = f(x);
        // 끊긴 곳(1/x²)은 꼭대기가 아니다: 좁힌 값이 이웃 값보다 터무니없이 크다
        if (Number.isFinite(y) && Math.abs(y - yb) <= 4 * (Math.abs(yb - ya) + Math.abs(yb - yc))) { add(turns, x); if (Math.abs(y) < 1e-7 * (1 + Math.abs(ya) + Math.abs(yc))) add(zeros, x); }
      }
    }
    return { zeros: zeros.sort((p, q) => p - q), turns: turns.sort((p, q) => p - q) };
  }

  let plotNo = 0;
  function plot(target, opts) {
    const root = box(target, 'app.math.plot');
    if (root.__idePlot) return root.__idePlot;
    const o = Object.assign({ key: 'plot', title: '', functions: ['a(x-p)^2+q'], sliders: {}, x: [-10, 10], y: null, height: 340, edit: true, marks: false, points: [], max: 4 }, opts || {});
    const id = 'mathclip' + (++plotNo);
    let W = 360, H = o.height, marks = !!o.marks, trace = null, seen = [];
    let cx = (o.x[0] + o.x[1]) / 2, sx = o.x[1] - o.x[0], cy = o.y ? (o.y[0] + o.y[1]) / 2 : 0, sy = o.y ? o.y[1] - o.y[0] : null;
    const params = {}, range = {};
    let list = [];
    const line = (f, i) => {
      const it = typeof f === 'string' ? { f } : Object.assign({}, f);
      it.f = String(it.f == null ? '' : it.f); it.color = it.color || COLORS[i % COLORS.length]; it.on = it.on !== false; it.err = ''; it.fn = null;
      try { it.fn = parse(it.f); } catch (e) { it.err = e.message; }
      return it;
    };
    function take(fs) {
      list = fs.slice(0, o.max).map(line);
      for (const it of list) for (const n of (it.fn ? it.fn.params : [])) if (!(n in params)) {
        const c = Object.assign({ min: -5, max: 5, step: 0.1 }, o.sliders[n] || {});
        params[n] = Number.isFinite(c.value) ? c.value : (c.min <= 1 && c.max >= 1 && !/[pq]/.test(n) ? 1 : Math.max(c.min, Math.min(c.max, 0)));
        range[n] = c;
      }
    }
    take(o.functions);
    const used = () => [...new Set(list.flatMap((it) => it.fn && it.on ? it.fn.params : []))].sort();
    const fx = (it) => (x) => it.fn.at(x, params);

    const wrap = h('div', { class: 'ide-study ide-math' });
    const svg = s('svg', { class: 'mt-plot', role: 'img', 'aria-label': '함수 그래프' });
    const formulas = h('div', { class: 'mt-fs' }), sliders = h('div', { class: 'mt-sl' }), note = h('div', { class: 'st-dim mt-note', role: 'status' });
    const btnMarks = h('button', { type: 'button', class: 'st-btn', 'aria-pressed': String(marks), onclick: () => { marks = !marks; btnMarks.setAttribute('aria-pressed', String(marks)); draw(); } }, '◎ 중요한 점');
    wrap.append(...[o.title ? h('div', { class: 'st-title' }, o.title) : null, formulas, h('div', { class: 'mt-stage' }, svg), note, sliders,
      h('div', { class: 'st-row mt-tools' }, h('button', { type: 'button', class: 'st-btn', 'aria-label': '크게', onclick: () => zoom(0.7) }, '＋'), h('button', { type: 'button', class: 'st-btn', 'aria-label': '작게', onclick: () => zoom(1 / 0.7) }, '－'),
        h('button', { type: 'button', class: 'st-btn', onclick: home }, '⌂ 처음 자리'), btnMarks)].filter(Boolean));
    root.append(wrap);

    function home() { cx = (o.x[0] + o.x[1]) / 2; sx = o.x[1] - o.x[0]; cy = o.y ? (o.y[0] + o.y[1]) / 2 : 0; sy = o.y ? o.y[1] - o.y[0] : null; trace = null; draw(); }
    // y 범위를 안 주면 가로·세로 눈금 길이가 같게 (기울기·원이 찌그러지지 않게)
    const spanY = () => sy == null ? sx * H / W : sy;
    const px = (x) => (x - cx) / sx * W + W / 2, py = (y) => H / 2 - (y - cy) / spanY() * H, ux = (p) => (p - W / 2) / W * sx + cx, uy = (p) => (H / 2 - p) / H * spanY() + cy;
    function zoom(k, atX, atY) {
      if (sx * k > 1e5 || sx * k < 1e-3) return;
      const x = atX == null ? cx : ux(atX), y = atY == null ? cy : uy(atY);
      cx = x + (cx - x) * k; cy = y + (cy - y) * k; sx *= k; if (sy != null) sy *= k; draw();
    }

    function drawFormulas() {
      formulas.textContent = '';
      list.forEach((it, i) => {
        const err = h('div', { class: 'st-no mt-err', role: 'alert' }, it.err);
        const input = h('input', { type: 'text', class: 'st-grow', value: it.f, 'aria-label': (i + 1) + '번째 식', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', disabled: !o.edit });
        input.addEventListener('input', () => { const n = line(Object.assign({}, it, { f: input.value }), i); Object.assign(it, n); err.textContent = it.err; if (it.fn) take(list); drawSliders(); trace = null; draw(); A.emit('math:formula', { key: o.key, index: i, f: it.f, error: it.err }); });
        formulas.append(h('div', { class: 'st-row' }, h('button', { type: 'button', class: 'mt-dot', style: 'background:' + it.color + (it.on ? '' : ';opacity:.25'), 'aria-label': (i + 1) + '번째 그래프 보이기', 'aria-pressed': String(it.on), onclick: () => { it.on = !it.on; trace = null; drawFormulas(); drawSliders(); draw(); } }), h('b', {}, 'y ='), input,
          o.edit && list.length > 1 ? h('button', { type: 'button', class: 'st-btn', 'aria-label': '이 식 지우기', onclick: () => { list.splice(i, 1); trace = null; drawFormulas(); drawSliders(); draw(); } }, '✕') : null), err);
      });
      if (o.edit && list.length < o.max) formulas.append(h('button', { type: 'button', class: 'st-btn mt-add', onclick: () => { const c = COLORS.find((q) => !list.some((it) => it.color === q)); list.push(line({ f: 'x', color: c }, list.length)); drawFormulas(); draw(); } }, '＋ 식 더하기'));
    }
    function drawSliders() {
      sliders.textContent = '';
      for (const n of used()) {
        const c = range[n], out = h('output', {}, show(params[n]));
        const r = h('input', { type: 'range', min: c.min, max: c.max, step: c.step, 'aria-label': n + ' 값' });
        r.value = params[n];
        r.addEventListener('input', () => { params[n] = +r.value; out.textContent = show(params[n]); trace = null; draw(); A.emit('math:param', { key: o.key, name: n, value: params[n], params: Object.assign({}, params) }); });
        sliders.append(h('label', { class: 'mt-slider' }, h('b', {}, n + ' ='), out, r));
      }
    }
    function curve(f) {
      let d = '', pen = false, lx = 0, ly = 0; const lim = H * 3;
      for (let p = 0; p <= W; p += 1) {
        const x = ux(p), y = f(x);
        if (!Number.isFinite(y)) { pen = false; continue; }
        const q = Math.max(-lim, Math.min(H + lim, py(y)));
        if (pen && Math.abs(q - py(ly)) > H * 0.6 && broken(f, lx, ly, x, y)) pen = false;
        d += (pen ? 'L' : 'M') + p + ' ' + q.toFixed(2); pen = true; lx = x; ly = y;
      }
      return d;
    }
    function draw() {
      W = Math.max(240, Math.round(svg.clientWidth || svg.parentNode.clientWidth || 360));
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.style.height = H + 'px';
      svg.textContent = '';
      const step = niceStep(sx, W / 48), stepY = sy == null ? step : niceStep(sy, H / 40);
      const g = s('g', { class: 'mt-grid' }), dec = (st) => Math.max(0, -Math.floor(Math.log10(st) + 1e-9));
      const ax = Math.max(0, Math.min(W, px(0))), ay = Math.max(0, Math.min(H, py(0)));
      for (let k = Math.ceil(ux(0) / step); k * step <= ux(W); k++) { const p = px(k * step); g.append(s('line', { x1: p, x2: p, y1: 0, y2: H })); if (k && p > 10 && p < W - 10) g.append(s('text', { x: p, y: Math.min(H - 4, Math.max(12, ay + 14)), 'text-anchor': 'middle' }, show(k * step, dec(step)))); }
      for (let k = Math.ceil(uy(H) / stepY); k * stepY <= uy(0); k++) { const p = py(k * stepY); g.append(s('line', { x1: 0, x2: W, y1: p, y2: p })); if (k && p > 8 && p < H - 8) g.append(s('text', { x: ax < 34 ? ax + 5 : ax - 5, y: p + 4, 'text-anchor': ax < 34 ? 'start' : 'end' }, show(k * stepY, dec(stepY)))); }
      if (px(0) > 0 && px(0) < W && py(0) > 0 && py(0) < H) g.append(s('text', { x: px(0) - 5, y: py(0) + 14, 'text-anchor': 'end' }, 'O'));
      g.append(s('line', { class: 'ax', x1: 0, x2: W, y1: ay, y2: ay }), s('line', { class: 'ax', x1: ax, x2: ax, y1: 0, y2: H }));
      const c = s('g', { 'clip-path': 'url(#' + id + ')' });
      svg.append(s('defs', {}, s('clipPath', { id }, s('rect', { x: 0, y: 0, width: W, height: H }))), g, c);
      const live = list.filter((it) => it.fn && it.on);
      live.forEach((it) => c.append(s('path', { d: curve(fx(it)), fill: 'none', stroke: it.color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' })));
      for (const p of o.points || []) c.append(s('circle', { cx: px(p[0]), cy: py(p[1]), r: 5, class: 'pt' }));
      const dots = [];
      const dot = (x, y, col, kind) => { if (Math.abs(px(x) - W / 2) <= W / 2 && Math.abs(py(y) - H / 2) <= H / 2 && !dots.some((d) => Math.hypot(px(d.x) - px(x), py(d.y) - py(y)) < 4)) dots.push({ x, y, col, kind }); };
      if (marks) {
        for (const it of live) { const f = fx(it), z = special(f, ux(0), ux(W)); z.zeros.slice(0, 12).forEach((x) => dot(x, 0, it.color, 'x절편')); z.turns.slice(0, 12).forEach((x) => dot(x, f(x), it.color, '꼭대기·바닥')); if (Number.isFinite(f(0))) dot(0, f(0), it.color, 'y절편'); }
        for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) { const f = fx(live[a]), q = fx(live[b]); special((x) => f(x) - q(x), ux(0), ux(W)).zeros.slice(0, 12).forEach((x) => dot(x, f(x), 'currentColor', '만나는 점')); }
      }
      const used0 = [];
      const tag = (d, text) => { const X = px(d.x), Y = py(d.y), w = text.length * 7 + 8; let tx = Math.max(2, Math.min(W - w - 2, X + 8)), ty = Y - 8 < 16 ? Y + 20 : Y - 8; for (let k = 0; k < 6 && used0.some((u) => Math.abs(u.x - tx) < (u.w + w) / 2 && Math.abs(u.y - ty) < 15); k++) ty += 16; used0.push({ x: tx, y: ty, w }); return s('text', { class: 'mt-tag', x: tx, y: ty }, text); };
      dots.forEach((d) => c.append(...[s('circle', { cx: px(d.x), cy: py(d.y), r: 5, fill: d.col, stroke: '#fff', 'stroke-width': 1.5, 'data-kind': d.kind }), dots.length <= 10 ? tag(d, '(' + show(d.x) + ', ' + show(d.y) + ')') : null].filter(Boolean)));
      seen = dots;
      if (trace && trace.it && trace.it.on && trace.it.fn) { const y = fx(trace.it)(trace.x); if (Number.isFinite(y)) { c.append(s('circle', { cx: px(trace.x), cy: py(y), r: 7, fill: trace.it.color, stroke: '#fff', 'stroke-width': 2 })); note.textContent = 'x = ' + show(trace.x) + ' 일 때 y = ' + show(y); } }
      else if (trace && trace.dot) note.textContent = trace.dot.kind + ' (' + show(trace.dot.x) + ', ' + show(trace.dot.y) + ')';
      else if (dots.length > 10) note.textContent = '중요한 점이 많아 값을 숨겼어요. 점을 누르면 값이 보여요.';
      else note.textContent = '끌면 옮겨지고, 두 손가락이나 ＋ － 로 크기를 바꿔요. 그래프를 누르면 그 점의 값이 보여요.';
      A.emit('math:view', { key: o.key, x: [ux(0), ux(W)], y: [uy(H), uy(0)] });
    }
    // 끌어 옮기기 · 두 손가락 · 누르면 값
    const hold = new Map(); let far = 0, gap = 0;
    const at = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    svg.addEventListener('pointerdown', (e) => { if (hold.size > 1) return; if (!hold.size) far = 0; hold.set(e.pointerId, at(e)); try { svg.setPointerCapture(e.pointerId); } catch (x) {} if (hold.size === 2) { const [a, b] = [...hold.values()]; gap = Math.hypot(a[0] - b[0], a[1] - b[1]); far = 99; } });
    svg.addEventListener('pointermove', (e) => {
      const was = hold.get(e.pointerId); if (!was) return;
      const now = at(e); hold.set(e.pointerId, now);
      if (hold.size === 2) { const [a, b] = [...hold.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > 10 && gap > 10) zoom(gap / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d; return; }
      far += Math.hypot(now[0] - was[0], now[1] - was[1]);
      if (far < 6) return;
      cx -= (now[0] - was[0]) / W * sx; cy += (now[1] - was[1]) / H * spanY(); draw();
    });
    const lift = (e) => {
      if (!hold.has(e.pointerId)) return; hold.delete(e.pointerId);
      if (e.type !== 'pointerup' || hold.size || far >= 6) return;
      const p = at(e), x = ux(p[0]); let best = null;
      const near = seen.map((d) => ({ d, r: Math.hypot(px(d.x) - p[0], py(d.y) - p[1]) })).filter((q) => q.r < 16).sort((a, b) => a.r - b.r)[0];
      if (near) { trace = { dot: near.d }; draw(); return; }
      for (const it of list) if (it.fn && it.on) { const y = fx(it)(x); if (Number.isFinite(y)) { const d = Math.abs(py(y) - p[1]); if (d < 60 && (!best || d < best.d)) best = { it, d }; } }
      const st = niceStep(sx, W / 48) / 10; trace = best ? { it: best.it, x: Math.round(x / st) * st } : null; draw();
    };
    svg.addEventListener('pointerup', lift); svg.addEventListener('pointercancel', lift);
    svg.addEventListener('wheel', (e) => { if (!e.ctrlKey && !svg.matches(':focus-within') && !e.altKey && !wrap.classList.contains('mt-on')) return; e.preventDefault(); const p = at(e); zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, p[0], p[1]); }, { passive: false });
    // 그래프를 한 번 누른 뒤에만 바퀴로 크기 바꾸기 (화면을 내리다가 그래프에 걸리지 않게)
    document.addEventListener('pointerdown', (e) => wrap.classList.toggle('mt-on', svg.contains(e.target)));
    if (window.ResizeObserver) { let w0 = 0; new ResizeObserver(() => { const w = svg.parentNode.clientWidth; if (w && w !== w0) { w0 = w; draw(); } }).observe(svg.parentNode); }
    const api = {
      el: wrap, params: () => Object.assign({}, params), functions: () => list.map((it) => it.f),
      set(p) { for (const [k, v] of Object.entries(p || {})) if (Number.isFinite(+v)) { params[k] = +v; range[k] = range[k] || Object.assign({ min: -5, max: 5, step: 0.1 }, o.sliders[k] || {}); } trace = null; drawSliders(); draw(); return api; },
      setFunctions(fs) { take(fs); trace = null; drawFormulas(); drawSliders(); draw(); return api; },
      value: (i, x) => { const it = list[i || 0]; return it && it.fn ? fx(it)(x) : NaN; },
      setPoints(ps) { o.points = ps || []; draw(); return api; }, showMarks(on) { marks = on !== false; btnMarks.setAttribute('aria-pressed', String(marks)); draw(); return api; }, home, redraw: draw,
    };
    root.__idePlot = api;
    drawFormulas(); drawSliders(); draw();
    return api;
  }

  // ───── 자료 정리 ─────
  const nums = (v) => (Array.isArray(v) ? v : String(v == null ? '' : v).replace(/(\d),(?=\d{3}(?!\d))/g, '$1').split(/[\s,;]+/)).map((x) => typeof x === 'number' ? x : /^[-−]?(\d+\.?\d*|\.\d+)$/.test(String(x).trim()) ? +String(x).trim().replace('−', '-') : NaN).filter(Number.isFinite);
  const median = (a) => a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : NaN;
  // 사분위수: 중앙값을 기준으로 나눈 아래쪽·위쪽의 중앙값 (자료가 홀수 개면 중앙값은 빼고) — 중학교 교과서 방식. 엑셀 QUARTILE 과 조금 다를 수 있다.
  // 분산·표준편차: 편차 제곱의 평균 (n 으로 나눔)
  function summary(values) {
    const a = nums(values).sort((p, q) => p - q), n = a.length;
    if (!n) return { n: 0 };
    const mean = a.reduce((p, q) => p + q, 0) / n, half = Math.floor(n / 2), med = median(a), variance = a.reduce((p, q) => p + (q - mean) * (q - mean), 0) / n;
    const count = new Map(); a.forEach((v) => count.set(v, (count.get(v) || 0) + 1)); const top = Math.max(...count.values());
    const mode = count.size > 1 && [...count.values()].every((c) => c === top) ? [] : [...count].filter((e) => e[1] === top).map((e) => e[0]); // 모두 같은 횟수면 최빈값 없음
    const q1 = n > 1 ? median(a.slice(0, half)) : med, q3 = n > 1 ? median(a.slice(n - half)) : med;
    return { n, mean, median: med, mode, min: a[0], max: a[n - 1], range: a[n - 1] - a[0], q1, q3, iqr: q3 - q1, variance, sd: Math.sqrt(variance), sorted: a };
  }
  // 도수분포: 계급은 '이상 ~ 미만'
  function classes(values, width, start) {
    const a = nums(values).sort((p, q) => p - q);
    if (!a.length) return { width: 1, bins: [] };
    const span = a[a.length - 1] - a[0], w = width > 0 ? +width : niceStep(span || 1, 6), lo = Number.isFinite(start) && start <= a[0] ? start : Math.floor(a[0] / w + 1e-9) * w, r = (v) => +v.toFixed(8);
    const n = Math.min(200, Math.floor((a[a.length - 1] - lo) / w + 1e-9) + 1), bins = Array.from({ length: n }, (_, k) => ({ from: r(lo + k * w), to: r(lo + (k + 1) * w), count: 0 }));
    for (const v of a) { const k = Math.floor((v - lo) / w + 1e-9); if (bins[k]) bins[k].count++; }
    bins.forEach((b) => { b.ratio = b.count / a.length; });
    return { width: w, bins };
  }
  const VIEWS = { box: '상자그림', hist: '히스토그램', table: '대푯값·흩어짐' };
  function stats(target, opts) {
    const root = box(target, 'app.math.stats');
    if (root.__ideStats) return root.__ideStats;
    const o = Object.assign({ key: 'data', title: '', groups: [], unit: '', edit: true, view: 'box', width: null }, opts || {});
    const keep = saved('Math', o.key);
    const tidy = (gs) => (gs || []).map((g, i) => ({ label: String(g.label || '자료 ' + (i + 1)), values: nums(g.values) })).filter((g) => g.values.length);
    let groups = tidy((o.edit && keep.get(null)) || o.groups), view = o.view, width = o.width, poly = false;
    const wrap = h('div', { class: 'ide-study ide-math' }), body = h('div', { class: 'mt-stage' });
    const tabs = h('div', { class: 'st-tabs', role: 'tablist' }, Object.entries(VIEWS).map(([k, t]) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'data-v': k, onclick: () => { view = k; draw(); } }, t)));
    wrap.append(h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, o.title), o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: editor }, '✏️ 자료 넣기') : null), tabs, body);
    root.append(wrap);
    function editor() {
      const ta = h('textarea', { rows: '8', 'aria-label': '자료', placeholder: '1반 : 72 85 90 66 78\n2반 : 81 77 92 60 88', value: groups.map((g) => g.label + ' : ' + g.values.join(' ')).join('\n') });
      const msg = h('p', { class: 'st-dim', role: 'status' });
      const read = () => { const out = []; ta.value.split(/\n/).forEach((l, i) => { const m = /^\s*([^:：\t]*[^\d\s:：\t.][^:：\t]*)[:：\t]\s*(.*)$/.exec(l); const v = nums(m ? m[2].replace(/\t/g, ' ') : l.replace(/\t/g, ' ')); if (v.length) out.push({ label: m ? m[1].trim() : '자료 ' + (i + 1), values: v }); }); msg.textContent = out.length ? out.map((g) => g.label + ' ' + g.values.length + '개').join(' · ') : '숫자를 넣어 주세요.'; return out; };
      ta.addEventListener('input', read); read();
      popup('✏️ 자료 넣기', [h('p', { class: 'st-dim' }, '한 줄에 한 묶음씩, “이름 : 숫자 숫자 …”로 적어요. 엑셀에서 복사해 붙여 넣어도 돼요.'), ta, msg], [{ label: '취소' }, { label: '저장', main: true, run: () => { const g = read(); if (!g.length) return false; api.set(g); return true; } }]);
    }
    const axis = (lo, hi, W, L, y, line) => { const st = niceStep(hi - lo || 1, W / 60), a = Math.floor(lo / st + 1e-9) * st, b = Math.ceil(hi / st - 1e-9) * st || a + st, X = (v) => L + (v - a) / (b - a) * (W - L - 16), g = s('g', { class: 'mt-grid' }); for (let k = 0; a + k * st <= b + st * 1e-6; k++) { const v = a + k * st; g.append(s('line', { x1: X(v), x2: X(v), y1: line, y2: y }), s('text', { x: X(v), y: y + 16, 'text-anchor': 'middle' }, show(v, 6))); } return { X, g }; };
    const clip = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
    function drawBox(W) {
      const all = groups.flatMap((g) => g.values), L = 16 + Math.min(6, Math.max(...groups.map((g) => g.label.length))) * 13, R = 78, H = groups.length * R + 34;
      const v = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '상자그림', class: 'mt-fig' }), ax = axis(Math.min(...all), Math.max(...all), W, L, H - 26, 4), X = ax.X;
      v.append(ax.g);
      groups.forEach((g, i) => { const q = summary(g.values), y = i * R + 38, c = COLORS[i % COLORS.length], ln = (a, b, y1, y2) => s('line', { x1: X(a), x2: X(b), y1, y2, stroke: c, 'stroke-width': 2 });
        v.append(s('text', { x: 4, y: y + 5, class: 'mt-name' }, clip(g.label, 6)), ln(q.min, q.q1, y, y), ln(q.q3, q.max, y, y), ln(q.min, q.min, y - 9, y + 9), ln(q.max, q.max, y - 9, y + 9),
          s('rect', { x: X(q.q1), y: y - 16, width: Math.max(1, X(q.q3) - X(q.q1)), height: 32, fill: c, 'fill-opacity': .16, stroke: c, 'stroke-width': 2 }), ln(q.median, q.median, y - 16, y + 16), s('text', { x: X(q.median), y: y - 21, 'text-anchor': 'middle', class: 'mt-val' }, show(q.median)), s('path', { d: 'M' + (X(q.mean) - 4) + ' ' + (y - 4) + 'l8 8m0 -8l-8 8', stroke: c, 'stroke-width': 2 })); });
      return [v, h('p', { class: 'st-dim' }, '상자 안의 선은 중앙값, × 는 평균이에요. 상자는 제1사분위수부터 제3사분위수까지예요.' + (o.unit ? ' (단위: ' + o.unit + ')' : ''))];
    }
    function drawHist(W) {
      const all = groups.flatMap((g) => g.values), base = classes(all, width), w = base.width, start = base.bins[0].from;
      const sets = groups.map((g) => classes(g.values, w, start).bins.concat()), n = base.bins.length, top = Math.max(1, ...sets.flat().map((b) => b.count)), H = 230, end = base.bins[n - 1].to;
      const st = Math.max(1, Math.ceil(niceStep(top, 5))), hi = Math.ceil(top / st) * st, X = (v) => 34 + (v - start) / (end - start) * (W - 50), Y = (c) => H - 28 - c / hi * (H - 44);
      const figs = groups.map((g, i) => { const c = COLORS[i % COLORS.length], v = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': g.label + ' 히스토그램', class: 'mt-fig' }), gr = s('g', { class: 'mt-grid' });
        for (let k = 0; k <= hi; k += st) gr.append(s('line', { x1: 34, x2: W - 16, y1: Y(k), y2: Y(k) }), s('text', { x: 29, y: Y(k) + 4, 'text-anchor': 'end' }, k));
        const every = Math.ceil((n + 1) * 40 / (W - 50)); for (let k = 0; k <= n; k += every) gr.append(s('text', { x: X(start + k * w), y: H - 11, 'text-anchor': 'middle' }, show(start + k * w, 6)));
        v.append(gr); sets[i].forEach((b) => v.append(s('rect', { x: X(b.from), y: Y(b.count), width: X(b.to) - X(b.from), height: Y(0) - Y(b.count), fill: c, 'fill-opacity': .3, stroke: c }, s('title', {}, show(b.from, 6) + ' 이상 ' + show(b.to, 6) + ' 미만: ' + b.count))));
        if (poly) { const pt = [[start - w / 2, 0], ...sets[i].map((b) => [(b.from + b.to) / 2, b.count])]; const last = sets[i][sets[i].length - 1]; pt.push([last.to + w / 2, 0]); v.append(s('path', { d: pt.map((p, k) => (k ? 'L' : 'M') + X(p[0]) + ' ' + Y(p[1])).join(''), fill: 'none', stroke: c, 'stroke-width': 2.5 })); }
        return h('figure', {}, groups.length > 1 ? h('figcaption', {}, g.label) : null, v); });
      const inp = h('input', { type: 'number', min: '0', step: 'any', style: 'width:6em', value: String(w), 'aria-label': '계급의 크기', onchange: () => { const k = +inp.value; const sp = Math.max(...all) - Math.min(...all); if (k > 0 && sp / k <= 60) width = k; draw(); } });
      return [h('div', { class: 'st-row' }, h('label', { class: 'st-row' }, '계급의 크기', inp), h('button', { type: 'button', class: 'st-btn', 'aria-pressed': String(poly), onclick: () => { poly = !poly; draw(); } }, '도수분포다각형')), ...figs, h('p', { class: 'st-dim' }, '가로축은 ' + (o.unit ? o.unit + ', ' : '') + '계급은 “이상 ~ 미만”이에요. 세로축은 도수예요.')];
    }
    function drawTable() {
      const rows = [['자료 수', (q) => q.n + '개'], ['평균', (q) => show(q.mean)], ['중앙값', (q) => show(q.median)], ['최빈값', (q) => q.mode.length ? q.mode.map((x) => show(x)).join(', ') : '없음'], ['최솟값', (q) => show(q.min)], ['제1사분위수', (q) => show(q.q1)], ['제3사분위수', (q) => show(q.q3)], ['최댓값', (q) => show(q.max)], ['범위', (q) => show(q.range)], ['분산', (q) => show(q.variance)], ['표준편차', (q) => show(q.sd)]];
      const qs = groups.map((g) => summary(g.values));
      return [h('div', { class: 'mt-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, o.unit ? '단위: ' + o.unit : ''), groups.map((g) => h('th', {}, g.label)))), h('tbody', {}, rows.map((r) => h('tr', {}, h('th', {}, r[0]), qs.map((q) => h('td', {}, r[1](q))))))))];
    }
    function draw() {
      tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === view)));
      body.textContent = '';
      if (!groups.length) { body.append(h('div', { class: 'st-empty' }, '아직 자료가 없어요.' + (o.edit ? ' ✏️ 자료 넣기를 눌러 주세요.' : ''))); return; }
      const W = Math.max(260, Math.min(900, Math.round(body.clientWidth || 360)));
      body.append(...(view === 'hist' ? drawHist(W) : view === 'table' ? drawTable() : drawBox(W)));
    }
    if (window.ResizeObserver) { let w0 = 0; new ResizeObserver(() => { const w = body.clientWidth; if (w && w !== w0) { w0 = w; draw(); } }).observe(body); }
    const api = { el: wrap, groups: () => groups.map((g) => ({ label: g.label, values: g.values.slice() })), set(gs) { groups = tidy(gs); if (o.edit) keep.set(groups); draw(); A.emit('math:data', { key: o.key, groups: api.groups() }); return api; }, summary: () => groups.map((g) => Object.assign({ label: g.label }, summary(g.values))), show(v) { if (VIEWS[v]) { view = v; draw(); } return api; } };
    root.__ideStats = api; draw();
    return api;
  }

  // ───── 확률 실험 ─────
  const KINDS = {
    coin: { title: '🪙 동전 던지기', items: [['앞면', 1], ['뒷면', 1]] },
    dice: { title: '🎲 주사위 굴리기', items: [1, 2, 3, 4, 5, 6].map((n) => [String(n), 1]) },
    dice2: { title: '🎲 주사위 두 개의 합', items: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [String(n), 6 - Math.abs(7 - n)]) },
    spinner: { title: '🎡 돌림판', items: [['빨강', 1], ['파랑', 1], ['노랑', 2]] },
    bag: { title: '🎒 주머니에서 공 꺼내기 (다시 넣기)', items: [['빨간 공', 3], ['흰 공', 2]] },
  };
  function chance(target, opts) {
    const root = box(target, 'app.math.chance');
    if (root.__ideChance) return root.__ideChance;
    const o = Object.assign({ key: 'chance', kind: 'dice', theory: true }, opts || {}), K = KINDS[o.kind] || KINDS.dice;
    const items = (Array.isArray(o.items) && o.items.length ? o.items.map((x) => Array.isArray(x) ? x : [x.label, x.weight]) : K.items).map((x) => ({ label: String(x[0]), weight: Math.max(0, +x[1] || 0) })).filter((x) => x.weight > 0);
    const sum = items.reduce((a, b) => a + b.weight, 0);
    let n = 0, counts, trail, watch = 0, last = '';
    const reset = () => { n = 0; counts = items.map(() => 0); trail = []; last = ''; };
    reset();
    const one = () => { let r = Math.random() * sum, i = 0; while (i < items.length - 1 && r >= items[i].weight) { r -= items[i].weight; i++; } counts[i]++; n++; trail.push(i); return i; };
    const wrap = h('div', { class: 'ide-study ide-math' }), out = h('div', { class: 'mt-stage' });
    const go = (k) => { let i = 0; if (n + k > 200000) return; for (let j = 0; j < k; j++) i = one(); last = items[i].label; draw(); A.emit('math:chance', { key: o.key, n, counts: api.counts(), last }); };
    wrap.append(h('div', { class: 'st-title' }, o.title || K.title), h('div', { class: 'st-row', style: 'margin-top:8px' }, [1, 10, 100, 1000].map((k) => h('button', { type: 'button', class: 'st-btn' + (k === 1 ? ' main' : ''), onclick: () => go(k) }, k + '번')), h('button', { type: 'button', class: 'st-btn', onclick: () => { reset(); draw(); } }, '↺ 처음부터')), out);
    root.append(wrap);
    function draw() {
      out.textContent = '';
      const W = Math.max(260, Math.min(900, Math.round(out.clientWidth || 360))), top = Math.max(...items.map((x, i) => Math.max(x.weight / sum, n ? counts[i] / n : 0)));
      out.append(h('p', { role: 'status' }, n ? ['모두 ', h('b', {}, String(n)), '번 했어요. 방금 나온 것: ', h('b', {}, last)] : '단추를 눌러 시작해 보세요.'));
      out.append(h('div', { class: 'mt-bars' }, items.map((x, i) => { const p = n ? counts[i] / n : 0; return h('button', { type: 'button', class: 'mt-bar', 'aria-pressed': String(watch === i), onclick: () => { watch = i; draw(); } }, h('span', { class: 'mt-bl' }, x.label), h('span', { class: 'mt-track' }, h('i', { style: 'width:' + p / top * 100 + '%' }), o.theory ? h('u', { style: 'left:' + x.weight / sum / top * 100 + '%' }) : null), h('span', { class: 'mt-bn' }, counts[i] + '번 · ' + show(p, 3))); })));
      if (n > 1) {
        const H = 190, t = items[watch].weight / sum, hi = Math.min(1, Math.max(0.2, Math.ceil(Math.max(t * 2, 0.1) * 10) / 10)), v = s('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'mt-fig', role: 'img', 'aria-label': '상대도수의 변화' }), g = s('g', { class: 'mt-grid' }), X = (k) => 38 + (k - 1) / Math.max(1, n - 1) * (W - 54), Y = (p) => H - 24 - Math.min(hi, p) / hi * (H - 40);
        for (const p of [0, hi / 2, hi]) g.append(s('line', { x1: 38, x2: W - 16, y1: Y(p), y2: Y(p) }), s('text', { x: 33, y: Y(p) + 4, 'text-anchor': 'end' }, show(p, 2)));
        g.append(s('text', { x: 38, y: H - 7 }, '1번'), s('text', { x: W - 16, y: H - 7, 'text-anchor': 'end' }, n + '번')); v.append(g);
        let c = 0, d = '', px0 = -1; trail.forEach((k, j) => { if (k === watch) c++; const x = Math.round(X(j + 1) * 2) / 2; if (x === px0 && j < n - 1) return; px0 = x; d += (d ? 'L' : 'M') + x + ' ' + Y(c / (j + 1)).toFixed(1); });
        if (o.theory) v.append(s('line', { x1: 38, x2: W - 16, y1: Y(t), y2: Y(t), stroke: COLORS[1], 'stroke-width': 2, 'stroke-dasharray': '6 5' }));
        v.append(s('path', { d, fill: 'none', stroke: COLORS[0], 'stroke-width': 2 }));
        out.append(h('p', { class: 'st-dim', style: 'margin:12px 0 2px' }, '“' + items[watch].label + '”의 상대도수가 어떻게 변하는지 (막대를 누르면 바뀌어요)'), v);
      }
      if (o.theory) out.append(h('p', { class: 'st-dim' }, '주황색 표시는 계산한 확률이에요. 많이 할수록 가까워지는지 보세요.'));
    }
    const api = { el: wrap, run: go, reset() { reset(); draw(); }, counts: () => items.map((x, i) => ({ label: x.label, count: counts[i], ratio: n ? counts[i] / n : 0, probability: x.weight / sum })) };
    if (window.ResizeObserver) { let w0 = 0; new ResizeObserver(() => { const w = out.clientWidth; if (w && w !== w0) { w0 = w; draw(); } }).observe(out); }
    root.__ideChance = api; draw();
    return api;
  }

  A.math = { plot, parse, summary, classes, stats, chance, special };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-math .mt-stage { min-width: 0; margin-top: 8px; }
.ide-math .mt-plot { display: block; width: 100%; background: var(--st-face); border: 1px solid var(--st-line); border-radius: var(--radius, 10px); touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
.ide-math .mt-plot:active { cursor: grabbing; }
.ide-math .mt-fig { display: block; width: 100%; height: auto; }
.ide-math figure { margin: 10px 0 0; } .ide-math figcaption { font-weight: 700; }
.ide-math svg text { font-size: 12px; fill: currentColor; }
.ide-math .mt-grid line { stroke: var(--st-line); stroke-width: 1; opacity: .75; } .ide-math .mt-grid text { fill: var(--st-dim); }
.ide-math .mt-grid .ax { stroke: currentColor; stroke-width: 1.5; opacity: .8; }
.ide-math svg .mt-tag { font-weight: 700; paint-order: stroke; stroke: var(--st-face); stroke-width: 4px; } .ide-math svg .mt-name, .ide-math svg .mt-val { font-weight: 700; }
.ide-math .pt { fill: currentColor; stroke: #fff; stroke-width: 1.5; }
.ide-math .mt-fs { display: grid; gap: 6px; } .ide-math .mt-fs .st-row { flex-wrap: nowrap; } .ide-math .mt-fs input { width: 100%; font-size: 1.1em; } .ide-math .mt-err:empty { display: none; }
.ide-math .mt-dot { width: 28px; height: 28px; min-height: 28px; flex: none; padding: 0; border: 3px solid var(--st-face); outline: 1px solid var(--st-line); border-radius: 50%; cursor: pointer; }
.ide-math .mt-add { justify-self: start; } .ide-math .mt-note { min-height: 1.6em; margin: 4px 0; }
.ide-math .mt-sl { display: grid; gap: 4px; margin: 4px 0 8px; } .ide-math .mt-slider { display: grid; grid-template-columns: 2.2em 3.2em 1fr; align-items: center; min-height: 40px; } .ide-math .mt-slider input { width: 100%; touch-action: pan-y; } .ide-math .mt-slider output { font-variant-numeric: tabular-nums; }
.ide-math .mt-scroll { overflow-x: auto; } .ide-math table { width: 100%; border-collapse: collapse; } .ide-math th, .ide-math td { padding: 8px; border-bottom: 1px solid var(--st-line); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; } .ide-math tbody th { text-align: left; font-weight: 600; }
.ide-math .mt-bars { display: grid; gap: 4px; } .ide-math .mt-bar { display: grid; grid-template-columns: minmax(2em, max-content) 1fr 8.2em; align-items: center; gap: 8px; min-height: 40px; width: 100%; padding: 2px 6px; border: 1px solid transparent; border-radius: 8px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; } .ide-math .mt-bar[aria-pressed="true"] { border-color: var(--st-main); }
.ide-math .mt-track { position: relative; height: 20px; background: var(--st-soft); border-radius: 4px; } .ide-math .mt-track i { position: absolute; inset: 0 auto 0 0; background: #1c7ed6; border-radius: 4px; } .ide-math .mt-track u { position: absolute; top: -3px; bottom: -3px; width: 3px; margin-left: -1.5px; background: #e8590c; }
.ide-math .mt-bn { font-size: .9em; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }`;

export default {
  id: 'mathLab',
  icon: '🧮',
  title: '수학: 함수·자료·확률',
  desc: '식을 적으면 그래프가 그려지고, 식 속 문자(a, p, q 등)를 막대로 밀어 바꿔 볼 수 있습니다. 숫자를 붙여 넣으면 상자그림·히스토그램·평균·중앙값·표준편차가 나오고, 동전·주사위·돌림판을 수천 번 해 보며 상대도수가 확률에 가까워지는 것을 봅니다.',
  keywords: ['함수 그래프', '함수의 그래프', '일차함수', '이차함수', '삼각함수', '지수함수', '로그함수', '유리함수', '무리함수', '포물선의 꼭짓점', '상자그림', '상자 그림', '히스토그램', '도수분포', '사분위', '줄기와 잎', '대푯값', '산포도', '상대도수', '확률 실험', '확률 시뮬', '큰수의 법칙', '큰 수의 법칙', '좌표평면',
    { all: [['동전', '주사위', '돌림판'], ['확률', '상대도수', '경우의 수']] }],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['math:param', 'math:formula', 'math:view', 'math:data', 'math:chance'], states: [] },
  guide: `- 🧮 수학(함수·자료·확률): 식 계산에 eval·new Function 을 쓰거나 좌표평면·상자그림·확률 실험을 직접 그리지 말고 app.math 를 쓰세요(과학 측정값의 점·추세선은 📈 app.lab).
  · 함수 그래프: const p = app.math.plot('#칸', { functions: ['a(x-p)^2+q', '2x+1'], sliders: { a: { min: -3, max: 3, step: 0.1, value: 1 }, p: {…}, q: {…} }, x: [-10, 10], edit: true, marks: true }) 한 줄이면 식 칸·문자마다 미는 막대·끌어 옮기기·두 손가락 확대·누른 점의 값·◎ 중요한 점(절편·꼭대기·만나는 점)이 다 나옵니다. 식은 2x, x^2, x², √x, |x|, sin x, ln x, log x(상용로그), 1/x, π 를 사람이 적듯 씁니다(문자 x 는 변수, 다른 한 글자는 막대, e 는 자연상수). y 범위를 안 주면 가로·세로 눈금이 같습니다. 학생이 식을 못 고치게 하려면 edit: false. 바꾸기: p.set({ a: 2 })·p.setFunctions([…])·p.setPoints([[1,2]])·p.showMarks(true), 읽기: p.params()·p.value(0, 3). 이벤트: app.on('math:param', e => …) e = { key, name, value, params }.
  · 자료: app.math.stats('#칸', { key: 'score', title: '제기차기 기록', groups: [{ label: '1반', values: [3, 5, …] }, …], unit: '회', view: 'box'|'hist'|'table', edit: true }) → 상자그림·히스토그램(계급 크기 바꾸기·도수분포다각형)·대푯값 표 탭과 자료 붙여 넣기. 계산만: app.math.summary([…]) → { n, mean, median, mode: [], q1, q3, iqr, range, variance, sd } (사분위수·표준편차는 교과서 방식이라 직접 다시 계산하지 말 것), app.math.classes([…], 계급크기) → { width, bins: [{ from, to, count, ratio }] }.
  · 확률: app.math.chance('#칸', { kind: 'coin'|'dice'|'dice2'(두 주사위의 합)|'spinner'|'bag', items: [['빨강', 3], ['파랑', 1]](돌림판·주머니의 칸과 비율), theory: true(계산한 확률 표시 — 학생이 먼저 짐작하게 하려면 false) }) → 1·10·100·1000번 단추, 막대, 상대도수가 변하는 꺾은선. 이벤트 'math:chance' e = { key, n, counts: [{ label, count, ratio, probability }], last }.`,
};
