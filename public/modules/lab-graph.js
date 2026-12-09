// 📈 실험 그래프·분석 모듈: app.lab
// 과학 실험 수업 앱에서 AI 가 매번 새로 짜다 틀리기 쉬운 것(추세선 맞춤, R², 평균·표준편차, 오차율, 유효숫자, 산점도)을
// 미리 시험한 코드로 준다. 외부 라이브러리·인터넷 없이 SVG 로 그린다 (오프라인 HTML 한 파일 기본 규칙).
// 블루투스 모듈(app.ble)과 같이 쓰면 장치 색 그대로 실시간 그래프가 된다: chart.add('1모둠', { x, y }).

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.lab) return;
  const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678', '#d6336c', '#5c7cfa'];
  const num = (v) => { if (v === null || v === undefined || v === '') return NaN; const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim()); return Number.isFinite(n) ? n : NaN; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 유효숫자 n 개로 (0.000123 → '0.000123', 123456 → '1.23×10⁵' 처럼 너무 크거나 작으면 지수로)
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sig(v, n = 3) {
    const x = num(v);
    if (!Number.isFinite(x)) return '—';
    if (x === 0) return '0';
    const e = Math.floor(Math.log10(Math.abs(x)));
    if (e >= 6 || e <= -5) {
      const m = (x / Math.pow(10, e)).toFixed(Math.max(0, n - 1));
      return m + '×10' + String(e).split('').map((c) => SUP[c]).join('');
    }
    const d = Math.max(0, n - 1 - e);
    return x.toFixed(Math.min(d, 10));
  }

  function stats(list) {
    const v = (list || []).map(num).filter(Number.isFinite);
    const n = v.length;
    if (!n) return { n: 0, mean: null, sd: null, min: null, max: null, outliers: [] };
    const mean = v.reduce((a, b) => a + b, 0) / n;
    const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1)) : 0;
    // 튀는 값: 4개 이상일 때 나머지 평균에서 2.5 표준편차보다 먼 값 (원래 목록의 자리 번호)
    const outliers = [];
    if (n >= 4) (list || []).forEach((raw, i) => {
      const x = num(raw); if (!Number.isFinite(x)) return;
      const rest = v.filter((_, j) => j !== v.indexOf(x));
      const m = rest.reduce((a, b) => a + b, 0) / rest.length;
      const s = Math.sqrt(rest.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, rest.length - 1));
      if (s > 0 ? Math.abs(x - m) > 2.5 * s : x !== m) outliers.push(i);
    });
    return { n, mean, sd, min: Math.min(...v), max: Math.max(...v), outliers };
  }

  function errorRate(measured, reference) {
    const m = num(measured), r = num(reference);
    if (!Number.isFinite(m) || !Number.isFinite(r) || r === 0) return null;
    return Math.abs(m - r) / Math.abs(r) * 100;
  }

  function solve3(M0, b) {
    const M = M0.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < 3; c++) {
      let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
    }
    return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
  }

  const TYPE_ALIAS = { prop: 'prop', proportional: 'prop', '비례': 'prop', linear: 'linear', lin: 'linear', '일차': 'linear', quad: 'quad', quadratic: 'quad', '이차': 'quad',
    exp: 'exp', curve: 'exp', recovery: 'exp', '회복': 'exp', '회복곡선': 'exp', '지수': 'exp', invsq: 'invsq', inverse: 'invsq', '역제곱': 'invsq', '반비례제곱': 'invsq' };
  // 회복·식는 곡선: y = c + A·e^(−x/τ) — c(돌아가는 값: 쉴 때 심박수·방 온도)는 opts.base 로 주거나, 안 주면 가장 잘 맞는 값을 찾는다
  function fitExp(pts, base) {
    const n = pts.length;
    if (new Set(pts.map((p) => p.x)).size < 3) return { type: 'exp', n, err: '서로 다른 x 값이 3개 이상 필요해요' };
    const ys = pts.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys), range = (hi - lo) || 1;
    const first = pts.reduce((a, p) => (p.x < a.x ? p : a)), last = pts.reduce((a, p) => (p.x > a.x ? p : a));
    const down = first.y >= last.y;
    const tryBase = (c) => {
      const q = pts.map((p) => ({ x: p.x, v: down ? p.y - c : c - p.y }));
      if (q.some((p) => !(p.v > 0))) return null;
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const p of q) { const l = Math.log(p.v); sx += p.x; sy += l; sxx += p.x * p.x; sxy += p.x * l; }
      const k = (n * sxy - sx * sy) / (n * sxx - sx * sx), b = (sy - k * sx) / n;
      if (!(k < 0)) return null;
      const A = (down ? 1 : -1) * Math.exp(b), f = (x) => c + A * Math.exp(k * x);
      let sse = 0; for (const p of pts) sse += (p.y - f(p.x)) ** 2;
      return { c, A, k, f, sse };
    };
    let best = null;
    if (Number.isFinite(num(base))) best = tryBase(num(base));
    else {
      let a = down ? lo - range * 4 : hi + range * 1e-3, b = down ? lo - range * 1e-3 : hi + range * 4;
      for (let round = 0; round < 3; round++) {
        const step = (b - a) / 80;
        for (let i = 0; i <= 80; i++) { const r = tryBase(a + step * i); if (r && (!best || r.sse < best.sse)) best = r; }
        if (!best) break;
        a = best.c - step * 2; b = best.c + step * 2;
      }
    }
    if (!best) return { type: 'exp', n, err: '값이 한쪽으로 다가가는 곡선이 아니에요(올라갔다 내려갔다 해요)' };
    const tau = -1 / best.k;
    const out = { type: 'exp', n, a: best.A, base: best.c, tau, half: tau * Math.LN2, slope: null, f: best.f,
      eq: 'y = ' + sig(best.c) + (best.A < 0 ? ' − ' : ' + ') + sig(Math.abs(best.A)) + '·e^(−x/' + sig(tau) + ')' };
    const mean = ys.reduce((x, y) => x + y, 0) / n; let sst = 0; for (const y of ys) sst += (y - mean) ** 2;
    out.r2 = sst > 0 ? 1 - best.sse / sst : null;
    return out;
  }
  // points: [{x, y}] 또는 [[x, y]] · type: 'prop'(y=ax) | 'linear'(y=ax+b) | 'quad'(y=ax²+bx+c) | 'exp'(회복 곡선) | 'invsq'(y=a/x²) | 'auto'
  function fit(points, type = 'linear', opts = {}) {
    const pts = (points || []).map((p) => Array.isArray(p) ? { x: num(p[0]), y: num(p[1]) } : { x: num(p && p.x), y: num(p && p.y) })
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (type === 'auto') {
      const l = fit(pts, 'linear'), q = fit(pts, 'quad');
      if (l.err) return l;
      return !q.err && q.r2 != null && l.r2 != null && q.r2 - l.r2 > 0.02 ? q : l;
    }
    const t = TYPE_ALIAS[type] || 'linear';
    if (t === 'exp') return fitExp(pts, opts && opts.base);
    const n = pts.length;
    const nd = new Set(pts.map((p) => p.x)).size;
    let sx = 0, sy = 0, sxx = 0, sxy = 0, sx3 = 0, sx4 = 0, sx2y = 0;
    for (const { x, y } of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; sx3 += x * x * x; sx4 += x * x * x * x; sx2y += x * x * y; }
    const out = { type: t, n };
    const sgn = (v) => (v < 0 ? ' − ' : ' + ') + sig(Math.abs(v));
    if (t === 'prop') {
      if (!n || sxx === 0) return { ...out, err: '0이 아닌 x 값이 1개 이상 필요해요' };
      const a = sxy / sxx; Object.assign(out, { a, slope: a, f: (x) => a * x, eq: 'y = ' + sig(a) + 'x' });
    } else if (t === 'linear') {
      if (nd < 2) return { ...out, err: '서로 다른 x 값이 2개 이상 필요해요' };
      const a = (n * sxy - sx * sy) / (n * sxx - sx * sx), b = (sy - a * sx) / n;
      Object.assign(out, { a, b, slope: a, f: (x) => a * x + b, eq: 'y = ' + sig(a) + 'x' + sgn(b) });
    } else if (t === 'invsq') {
      const q = pts.filter((p) => p.x !== 0);
      if (!q.length) return { ...out, err: '0이 아닌 거리 값이 1개 이상 필요해요' };
      let s1 = 0, s2 = 0; for (const p of q) { s1 += p.y / (p.x * p.x); s2 += 1 / Math.pow(p.x, 4); }
      const a = s1 / s2; Object.assign(out, { a, slope: null, f: (x) => (x === 0 ? NaN : a / (x * x)), eq: 'y = ' + sig(a) + ' / x²' });
    } else {
      if (nd < 3) return { ...out, err: '서로 다른 x 값이 3개 이상 필요해요' };
      const s = solve3([[sx4, sx3, sxx], [sx3, sxx, sx], [sxx, sx, n]], [sx2y, sxy, sy]);
      if (!s) return { ...out, err: '이 자료로는 이차 맞춤을 할 수 없어요' };
      const [a, b, c] = s; Object.assign(out, { a, b, c, slope: a, f: (x) => a * x * x + b * x + c, eq: 'y = ' + sig(a) + 'x²' + sgn(b) + 'x' + sgn(c) });
    }
    const mean = sy / n; let sst = 0, ssr = 0;
    for (const p of pts) { if (t === 'invsq' && p.x === 0) continue; sst += (p.y - mean) ** 2; ssr += (p.y - out.f(p.x)) ** 2; }
    out.r2 = sst > 0 ? 1 - ssr / sst : null;
    return out;
  }

  // ── 표 → CSV (엑셀에서 한글이 안 깨지게 BOM) ──
  function csv(rows, headers) {
    const cell = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const body = (rows || []).map((r) => (Array.isArray(r) ? r : (headers || Object.keys(r)).map((h) => r[h])).map(cell).join(','));
    return '﻿' + (headers ? [headers.map(cell).join(',')] : []).concat(body).join('\r\n');
  }
  function save(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const downloadCsv = (name, rows, headers) => save(/\.csv$/i.test(name) ? name : name + '.csv', csv(rows, headers));

  // ── 산점도 + 추세선 (SVG). 칸 너비가 바뀌면 다시 그려 휴대폰에서도 글씨가 같은 크기 ──
  function nice(lo, hi, count = 5) {
    if (!(hi > lo)) { const d = Math.abs(lo) || 1; lo -= d * 0.5; hi += d * 0.5; }
    const raw = (hi - lo) / count, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) || raw;
    const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
    const ticks = []; for (let v = a; v <= b + step / 2; v += step) ticks.push(+v.toPrecision(12));
    return { lo: a, hi: b, ticks };
  }
  function chart(target, opts = {}) {
    const root = typeof target === 'string' ? document.querySelector(target) : target;
    if (!root) throw new Error('그래프를 넣을 칸을 찾지 못했어요: ' + target);
    let o = { x: 'x', y: 'y', fit: 'none', height: 300, maxPoints: 2000, series: [], ...opts };
    let series = [];
    const setSeries = (list) => { series = (list || []).map((s, i) => ({ label: s.label || ((i + 1) + '모둠'), color: s.color || COLORS[i % COLORS.length], points: (s.points || []).slice(), line: !!s.line, fit: s.fit, base: s.base })); };
    setSeries(o.series);
    root.classList.add('ide-lab');
    root.innerHTML = '<div class="ide-lab-plot" role="img"></div><div class="ide-lab-legend"></div><div class="ide-lab-tip" hidden></div>';
    const plot = root.querySelector('.ide-lab-plot'), legend = root.querySelector('.ide-lab-legend'), tip = root.querySelector('.ide-lab-tip');
    let fits = [];
    function draw() {
      const W = Math.max(260, Math.round(plot.clientWidth || root.clientWidth || 600)), H = o.height;
      const L = 56, R = 14, T = 14, B = 44;
      const all = series.flatMap((s) => s.points.map((p) => ({ x: num(Array.isArray(p) ? p[0] : p.x), y: num(Array.isArray(p) ? p[1] : p.y) }))).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
      fits = series.map((s) => { const t = s.fit || o.fit; return t && t !== 'none' && s.points.length ? fit(s.points, t, { base: s.base != null ? s.base : o.base }) : null; });
      const refs = (o.refs || []).filter((r) => Number.isFinite(num(r && r.y)));
      const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
      for (const r of refs) ys.push(num(r.y));
      if (o.zero !== false) { xs.push(0); ys.push(0); }
      const X = nice(xs.length ? Math.min(...xs) : 0, xs.length ? Math.max(...xs) : 1), Y = nice(ys.length ? Math.min(...ys) : 0, ys.length ? Math.max(...ys) : 1);
      const px = (x) => L + (x - X.lo) / (X.hi - X.lo) * (W - L - R), py = (y) => H - B - (y - Y.lo) / (Y.hi - Y.lo) * (H - T - B);
      let g = '';
      for (const t of X.ticks) g += '<line class="grid" x1="' + px(t) + '" x2="' + px(t) + '" y1="' + T + '" y2="' + (H - B) + '"/><text class="tick" x="' + px(t) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + esc(sig(t, 3).replace(/\.0+$|(\.\d*?)0+$/, '$1')) + '</text>';
      for (const t of Y.ticks) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + py(t) + '" y2="' + py(t) + '"/><text class="tick" x="' + (L - 6) + '" y="' + (py(t) + 4) + '" text-anchor="end">' + esc(sig(t, 3).replace(/\.0+$|(\.\d*?)0+$/, '$1')) + '</text>';
      g += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/><line class="axis" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      for (const r of refs) { const yy = py(num(r.y)); g += '<line class="ref" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/><text class="tick" x="' + (W - R - 4) + '" y="' + (yy - 5) + '" text-anchor="end">' + esc(r.label || '') + ' ' + esc(sig(r.y, 3)) + '</text>'; }
      g += '<text class="lab" x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(o.x) + '</text>';
      g += '<text class="lab" transform="translate(14 ' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(o.y) + '</text>';
      series.forEach((s, si) => {
        const pts = s.points.map((p, i) => ({ x: num(Array.isArray(p) ? p[0] : p.x), y: num(Array.isArray(p) ? p[1] : p.y), i })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
        const f = fits[si];
        if (f && !f.err) {
          // 칸 밖으로 나가는 부분은 그리지 않는다 (위에 붙어 납작한 선이 생기지 않게) — 거리 제곱 반비례처럼 가파른 곡선은 촘촘히
          let d = '', pen = false; for (let k = 0; k <= 120; k++) { const x = X.lo + (X.hi - X.lo) * k / 120, y = f.f(x); if (Number.isFinite(y) && y >= Y.lo && y <= Y.hi) { d += (pen ? 'L' : 'M') + px(x).toFixed(1) + ' ' + py(y).toFixed(1); pen = true; } else pen = false; }
          g += '<path class="fit" d="' + d + '" stroke="' + esc(s.color) + '"/>';
        }
        if (s.line && pts.length > 1) g += '<path class="conn" d="' + pts.map((p, k) => (k ? 'L' : 'M') + px(p.x).toFixed(1) + ' ' + py(p.y).toFixed(1)).join('') + '" stroke="' + esc(s.color) + '"/>';
        // 실시간 센서처럼 점이 아주 많은 선은 점을 빼고 선만 (점 수백 개가 선을 가린다)
        if (!(s.line && pts.length > 150)) for (const p of pts) g += '<circle class="pt" data-s="' + si + '" data-i="' + p.i + '" cx="' + px(p.x).toFixed(1) + '" cy="' + py(p.y).toFixed(1) + '" r="5" fill="' + esc(s.color) + '"/>';
      });
      plot.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>';
      plot.setAttribute('aria-label', o.y + ' 대 ' + o.x + ' 그래프');
      legend.innerHTML = series.map((s, si) => { const f = fits[si]; return '<span class="ide-lab-key"><i style="background:' + esc(s.color) + '"></i>' + esc(s.label) + (f ? (f.err ? ' <small>' + esc(f.err) + '</small>' : ' <b>' + esc(f.eq) + '</b>' + (f.r2 != null ? ' <small>R² = ' + sig(f.r2, 4) + '</small>' : '') + (f.type === 'exp' ? ' <small>반쯤 돌아오는 데 ' + sig(f.half, 2) + ' ' + esc((String(o.x).match(/\(([^)]+)\)/) || [])[1] || '') + '</small>' : '')) : '') + '</span>'; }).join('');
    }
    // 점을 누르면 값 보기 (휴대폰에서도 손가락으로)
    plot.addEventListener('click', (ev) => {
      const c = ev.target.closest && ev.target.closest('circle.pt');
      if (!c) { tip.hidden = true; return; }
      const s = series[+c.dataset.s], p = s && s.points[+c.dataset.i];
      if (!p) return;
      const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y;
      tip.textContent = s.label + ' · ' + o.x + ' ' + sig(x, 4) + ' → ' + o.y + ' ' + sig(y, 4);
      tip.hidden = false;
    });
    draw();
    let ro = null;
    if (window.ResizeObserver) { let last = 0; ro = new ResizeObserver(() => { const w = Math.round(plot.clientWidth); if (w && Math.abs(w - last) > 4) { last = w; draw(); } }); ro.observe(plot); }
    let queued = false;
    const redraw = () => { if (queued) return; queued = true; (window.requestAnimationFrame || setTimeout)(() => { queued = false; draw(); }); };
    const api = {
      update(next = {}) { if (Array.isArray(next)) setSeries(next); else { if (next.series) setSeries(next.series); o = { ...o, ...next, series: [] }; } draw(); return api; },
      // 실시간: 이름이 같은 계열에 점 하나 더하기 (없으면 새 계열). color 를 주면 그 색으로 (app.ble 의 장치 색)
      add(label, point, color) {
        let s = series.find((x) => x.label === label);
        if (!s) { s = { label, color: color || COLORS[series.length % COLORS.length], points: [], line: true }; series.push(s); }
        s.points.push(point); if (s.points.length > o.maxPoints) s.points.splice(0, s.points.length - o.maxPoints);
        redraw(); return api;
      },
      clear() { series.forEach((s) => { s.points = []; }); draw(); return api; },
      fits: () => fits.map((f, i) => f && { label: series[i].label, ...f }),
      series: () => series.map((s) => ({ label: s.label, color: s.color, points: s.points.slice() })),
      svg: () => plot.innerHTML,
      downloadPng(name = '그래프') { svgToPng(plot, root, name); },
      destroy() { if (ro) ro.disconnect(); root.innerHTML = ''; root.classList.remove('ide-lab'); },
    };
    return api;
  }

  function svgToPng(plot, root, name) {
    const svg = plot.querySelector('svg'); if (!svg) return;
    const css = getComputedStyle(root);
    const clone = svg.cloneNode(true);
    clone.insertAdjacentHTML('afterbegin', '<style>text{font:12px sans-serif;fill:' + css.color + '}.grid{stroke:#ddd}.axis{stroke:#555}.fit{fill:none;stroke-width:2;stroke-dasharray:6 4}.conn{fill:none;stroke-width:1.5;opacity:.6}.ref{stroke:#888;stroke-dasharray:3 4}.err{stroke:#333;stroke-width:1.5}.bar{opacity:.85}</style><rect width="100%" height="100%" fill="#fff"/>');
    const img = new Image(), w = +svg.getAttribute('width'), h = +svg.getAttribute('height');
    img.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const cx = cv.getContext('2d'); cx.scale(2, 2); cx.drawImage(img, 0, 0); const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = name + '.png'; a.click(); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  }

  // ── 조건별 막대 비교: 조건마다 평균 막대 + ±표준편차 막대 + 각 회 값(점) ──
  // groups: [{ label: '찬물', values: [92, 88, 97], color? }]
  function bars(target, opts = {}) {
    const root = typeof target === 'string' ? document.querySelector(target) : target;
    if (!root) throw new Error('그래프를 넣을 칸을 찾지 못했어요: ' + target);
    let o = { x: '조건', y: 'y', height: 300, points: true, groups: [], ...opts };
    let groups = [];
    const setGroups = (list) => { groups = (list || []).map((g, i) => ({ label: g.label || ('조건 ' + (i + 1)), color: g.color || COLORS[i % COLORS.length], values: (g.values || []).slice() })); };
    setGroups(o.groups);
    root.classList.add('ide-lab');
    root.innerHTML = '<div class="ide-lab-plot" role="img"></div><div class="ide-lab-legend"></div><div class="ide-lab-tip" hidden></div>';
    const plot = root.querySelector('.ide-lab-plot'), legend = root.querySelector('.ide-lab-legend'), tip = root.querySelector('.ide-lab-tip');
    let st = [];
    function draw() {
      const W = Math.max(260, Math.round(plot.clientWidth || root.clientWidth || 600)), H = o.height;
      const L = 56, R = 14, T = 14, B = 44;
      // 튀는 값은 지우지 않고 빨간 점으로 보이되, 평균·표준편차에서는 뺀다 (실험 수업 규칙)
      st = groups.map((g) => { const all = stats(g.values); if (!all.outliers.length) return all; const kept = stats(g.values.filter((_, i) => !all.outliers.includes(i))); return { ...kept, outliers: all.outliers, all }; });
      const tops = [0];
      groups.forEach((g, i) => { const s = st[i]; if (s.n) tops.push(s.mean + (s.sd || 0), s.max); });
      const Y = nice(0, Math.max(...tops) || 1);
      const py = (y) => H - B - (y - Y.lo) / (Y.hi - Y.lo) * (H - T - B);
      const bw = (W - L - R) / Math.max(1, groups.length);
      let g = '';
      for (const t of Y.ticks) g += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + py(t) + '" y2="' + py(t) + '"/><text class="tick" x="' + (L - 6) + '" y="' + (py(t) + 4) + '" text-anchor="end">' + esc(sig(t, 3).replace(/\.0+$|(\.\d*?)0+$/, '$1')) + '</text>';
      g += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/><line class="axis" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      groups.forEach((gr, i) => {
        const s = st[i], cx = L + bw * (i + 0.5), w = Math.min(70, bw * 0.6);
        g += '<text class="tick" x="' + cx + '" y="' + (H - B + 16) + '" text-anchor="middle">' + esc(gr.label) + '</text>';
        if (!s.n) return;
        g += '<rect class="bar" data-g="' + i + '" x="' + (cx - w / 2).toFixed(1) + '" y="' + py(s.mean).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (py(0) - py(s.mean)).toFixed(1) + '" rx="3" fill="' + esc(gr.color) + '"/>';
        if (s.n > 1 && s.sd > 0) { const y1 = py(s.mean + s.sd), y2 = py(Math.max(0, s.mean - s.sd)); g += '<path class="err" d="M' + cx + ' ' + y1.toFixed(1) + 'V' + y2.toFixed(1) + 'M' + (cx - 8) + ' ' + y1.toFixed(1) + 'h16M' + (cx - 8) + ' ' + y2.toFixed(1) + 'h16"/>'; }
        if (o.points) gr.values.forEach((v, k) => { const x = num(v); if (!Number.isFinite(x)) return; const out = s.outliers.includes(k); g += '<circle class="bpt' + (out ? ' out' : '') + '" data-g="' + i + '" data-i="' + k + '" cx="' + (cx + (k - (gr.values.length - 1) / 2) * 7).toFixed(1) + '" cy="' + py(x).toFixed(1) + '" r="4" fill="' + (out ? '#e03131' : '#fff') + '" stroke="' + (out ? '#e03131' : '#333') + '"/>'; });
      });
      g += '<text class="lab" x="' + ((L + W - R) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + esc(o.x) + '</text>';
      g += '<text class="lab" transform="translate(14 ' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(o.y) + '</text>';
      plot.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>';
      plot.setAttribute('aria-label', o.x + '별 ' + o.y + ' 막대그래프');
      legend.innerHTML = groups.map((gr, i) => { const s = st[i]; return '<span class="ide-lab-key"><i style="background:' + esc(gr.color) + '"></i>' + esc(gr.label) + (s.n ? ' <b>평균 ' + esc(sig(s.mean)) + '</b>' + (s.n > 1 ? ' <small>± ' + esc(sig(s.sd, 2)) + ' (' + s.n + '번)</small>' : '') + (s.outliers.length ? ' <small style="color:#e03131">튀는 값 ' + s.outliers.length + '개 뺌</small>' : '') : ' <small>값 없음</small>') + '</span>'; }).join('');
    }
    plot.addEventListener('click', (ev) => {
      const c = ev.target.closest && ev.target.closest('[data-g]');
      if (!c) { tip.hidden = true; return; }
      const gr = groups[+c.dataset.g], s = st[+c.dataset.g]; if (!gr) return;
      tip.textContent = c.dataset.i != null ? gr.label + ' · ' + (+c.dataset.i + 1) + '번째 ' + sig(gr.values[+c.dataset.i], 4) + (s.outliers.includes(+c.dataset.i) ? ' (튀는 값)' : '') : gr.label + ' · 평균 ' + sig(s.mean, 4) + (s.n > 1 ? ' ± ' + sig(s.sd, 3) : '');
      tip.hidden = false;
    });
    draw();
    let ro = null;
    if (window.ResizeObserver) { let last = 0; ro = new ResizeObserver(() => { const w = Math.round(plot.clientWidth); if (w && Math.abs(w - last) > 4) { last = w; draw(); } }); ro.observe(plot); }
    const api = {
      update(next = {}) { if (Array.isArray(next)) setGroups(next); else { if (next.groups) setGroups(next.groups); o = { ...o, ...next, groups: [] }; } draw(); return api; },
      // 한 조건의 값 바꾸기 (없으면 새 조건)
      set(label, values, color) { let g = groups.find((x) => x.label === label); if (!g) { g = { label, color: color || COLORS[groups.length % COLORS.length], values: [] }; groups.push(g); } g.values = (values || []).slice(); draw(); return api; },
      stats: () => groups.map((g, i) => ({ label: g.label, ...st[i] })),
      groups: () => groups.map((g) => ({ label: g.label, color: g.color, values: g.values.slice() })),
      svg: () => plot.innerHTML,
      downloadPng(name = '막대그래프') { svgToPng(plot, root, name); },
      destroy() { if (ro) ro.disconnect(); root.innerHTML = ''; root.classList.remove('ide-lab'); },
    };
    return api;
  }

  A.lab = { fit, stats, errorRate, sig, csv, downloadCsv, chart, bars, colors: COLORS.slice() };
})();`;

const CSS = String.raw`.ide-lab { display: block; min-width: 0; }
.ide-lab-plot { width: 100%; overflow: hidden; }
.ide-lab-plot svg { display: block; max-width: 100%; touch-action: manipulation; }
.ide-lab-plot text { font: 12px system-ui, sans-serif; fill: var(--muted, #666); }
.ide-lab-plot text.lab { fill: var(--text, #222); font-weight: 600; }
.ide-lab-plot .grid { stroke: var(--border, #e3e6ec); }
.ide-lab-plot .axis { stroke: var(--muted, #888); }
.ide-lab-plot .fit { fill: none; stroke-width: 2; stroke-dasharray: 6 4; }
.ide-lab-plot .conn { fill: none; stroke-width: 1.5; opacity: .55; }
.ide-lab-plot .pt { stroke: var(--surface, #fff); stroke-width: 1.5; cursor: pointer; }
.ide-lab-plot .ref { stroke: var(--muted, #888); stroke-dasharray: 3 4; }
.ide-lab-plot .bar { opacity: .85; cursor: pointer; }
.ide-lab-plot .err { stroke: var(--text, #333); stroke-width: 1.5; fill: none; }
.ide-lab-plot .bpt { stroke-width: 1.5; cursor: pointer; }
.ide-lab-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 6px; font-size: .92em; }
.ide-lab-key { display: inline-flex; align-items: center; gap: 6px; }
.ide-lab-key i { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
.ide-lab-key small { color: var(--muted, #666); }
.ide-lab-tip { margin-top: 6px; padding: 6px 10px; border-radius: var(--radius, 8px); background: var(--bg, #f4f6fb); font-size: .92em; }`;

export default {
  id: 'labGraph',
  icon: '📈',
  title: '실험 그래프·분석',
  desc: '측정값으로 산점도와 추세선(비례·일차·이차·회복 곡선·거리 제곱 반비례)을 그리고 조건별 막대 비교도 하며 식·결정계수(R²)를 보여 줍니다. 평균·표준편차·튀는 값·오차율·유효숫자 계산, 엑셀용 CSV·그래프 그림 내려받기가 들어 있습니다. 인터넷 없이 됩니다.',
  // '그래프' 한 낱말은 성적·가계부에도 걸리므로 실험 쪽 말만
  keywords: ['추세선', '결정계수', 'r²', 'r2', '오차율', '측정값', '실험 결과', '실험 데이터', '실험 그래프', '산점도', '유효숫자', '측정 기록', '그래프 분석', '실험'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  guide: "- 📈 실험 그래프·분석: 추세선·R²·평균·오차율을 직접 계산하거나 차트 라이브러리(CDN)를 넣지 말고 app.lab 을 쓰세요. 그래프: const g = app.lab.chart('#칸', { x: '시간 (s)', y: '온도 (°C)', fit: 'linear', series: [{ label: '1모둠', points: [{ x: 0, y: 20.1 }, …] }] }) — 축 이름에는 꼭 단위를 괄호로, fit 은 'none'|'prop'(y=ax)|'linear'|'quad'|'exp'(회복·식는 곡선 y = c + A·e^(−x/τ), 쉴 때 심박수·방 온도를 알면 base: 값)|'invsq'(빛 세기처럼 y = a/x²)|'auto', 기준선은 refs: [{ y: 72, label: '쉴 때' }], 계열마다 fit·color·line(true 면 점을 선으로 이음)을 따로 줄 수 있고, 아래에 계열마다 식과 R² 가 자동으로 나옵니다. 값이 바뀌면 g.update({ series }) 또는 g.update({ fit: 'quad' }), 실시간 센서는 g.add('1모둠', { x: 초, y: 값 }, 색) (app.ble 와 같이 쓸 때 app.on('ble:data', d => g.add(d.label, { x: (d.at - 시작) / 1000, y: d.value }, d.color))), 지우기 g.clear(), 맞춤 결과 g.fits(), 그림 저장 g.downloadPng('이름'). 계산만: app.lab.fit(points, 'linear') → { eq: 'y = 2.01x + 0.300', a, b, slope, r2, f(x), err(쉬운 말, 자료가 모자랄 때) }; exp 는 { base, tau, half(반쯤 돌아오는 시간) } 도 줌. 조건별 비교(찬물·뜨거운 물처럼 x 가 숫자가 아닐 때)는 산점도 대신 막대: const b = app.lab.bars('#칸', { x: '물 온도', y: '녹는 시간 (s)', groups: [{ label: '찬물', values: [92, 88, 97] }, …] }) — 평균 막대·±표준편차·각 회 점·튀는 값 빨간 점(평균에서는 자동으로 뺌)이 자동, 바꾸면 b.set('찬물', [값…]) 또는 b.update({ groups }), b.stats(), b.downloadPng('이름'); app.lab.stats([값…]) → { n, mean, sd, min, max, outliers(튀는 값의 자리 번호) } (빈칸·글자는 빼고 셈); app.lab.errorRate(측정값, 이론값) → % (못 구하면 null); app.lab.sig(값, 3) → 유효숫자 3개 글자; 표 내보내기 app.lab.downloadCsv('측정값', rows, ['모둠', '시간(s)', '온도(°C)']) (엑셀에서 한글 안 깨짐).",
};
