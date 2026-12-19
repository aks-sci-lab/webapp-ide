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
      let ee = e;
      let m = (x / Math.pow(10, ee)).toFixed(Math.max(0, n - 1));
      // 9.9999×10⁻⁸ 을 반올림하면 '10.00×10⁻⁸' 이 되므로 한 자리 올려 '1.00×10⁻⁷' 로
      if (Math.abs(Number(m)) >= 10) { ee += 1; m = (x / Math.pow(10, ee)).toFixed(Math.max(0, n - 1)); }
      return m + '×10' + String(ee).split('').map((c) => SUP[c]).join('');
    }
    const d = Math.max(0, n - 1 - e);
    return x.toFixed(Math.min(d, 10));
  }

  // 같은 양을 여러 번 잰 값(되풀이 측정)의 평균·표준편차·튀는 값. 시간에 따라 변하는 값(식는 온도 등)에는 쓰지 않는다.
  // 튀는 값(outliers): 원래 넘긴 목록의 자리 번호(빈칸 포함). 3개 이상일 때 중앙값과 tol(기본 0.2 = 20%)보다 더 다른 값,
  // 4개 이상이면 나머지 평균에서 표준편차 2.5배보다 멀고 중앙값과 tol/4 보다 다른 값도. 절반 이상을 튀는 값으로 보지는 않는다(가장 먼 것부터).
  function stats(list, opts) {
    const tol = opts && Number.isFinite(num(opts.tol)) ? num(opts.tol) : 0.2;
    const items = [];
    (list || []).forEach((raw, i) => { const x = num(raw); if (Number.isFinite(x)) items.push({ x, i }); });
    const v = items.map((p) => p.x);
    const n = v.length;
    if (!n) return { n: 0, mean: null, sd: null, min: null, max: null, median: null, outliers: [] };
    const mean = v.reduce((a, b) => a + b, 0) / n;
    const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1)) : 0;
    const sorted = v.slice().sort((a, b) => a - b);
    const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    // 안전망: 5개 이상이 차례대로 꾸준히 오르거나 내리면(식는 온도·회복 심박 같은 시간 기록) 튀는 값을 찾지 않고 trend: true
    let trend = false;
    if (n >= 5) {
      const up = v.every((x, k) => !k || x > v[k - 1]), down = v.every((x, k) => !k || x < v[k - 1]);
      if (up || down) {
        const mi = (n - 1) / 2; let sxy = 0, sxx = 0, syy = 0;
        v.forEach((x, k) => { sxy += (k - mi) * (x - mean); sxx += (k - mi) ** 2; syy += (x - mean) ** 2; });
        trend = syy > 0 && (sxy * sxy) / (sxx * syy) >= 0.75;
      }
    }
    let cand = [];
    if (n >= 3 && !trend) items.forEach((p, k) => {
      const dev = Math.abs(p.x - median), rel = median !== 0 ? dev / Math.abs(median) : 0;
      let out = median !== 0 && rel > tol + 1e-12;
      if (!out && n >= 4) {
        const rest = v.filter((_, j) => j !== k);
        const m = rest.reduce((a, b) => a + b, 0) / rest.length;
        const s = Math.sqrt(rest.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, rest.length - 1));
        out = (s > 0 ? Math.abs(p.x - m) > 2.5 * s : p.x !== m) && (median === 0 || rel > tol / 4);
      }
      if (out) cand.push({ i: p.i, dev });
    });
    const lim = Math.floor((n - 1) / 2);
    cand.sort((a, b) => b.dev - a.dev);
    if (cand.length > lim) { const cut = cand[lim].dev; cand = cand.slice(0, lim).filter((c) => c.dev > cut * (1 + 1e-9)); }
    const outliers = cand.map((c) => c.i).sort((a, b) => a - b);
    // kept: 튀는 값을 뺀 평균·표준편차 (화면에 "계산에서 빼요" 라고 보였으면 이것을 쓴다). 튀는 값이 없으면 mean·sd 와 같다
    let kept = { n, mean, sd };
    if (outliers.length) {
      const kv = items.filter((p) => !outliers.includes(p.i)).map((p) => p.x);
      const km = kv.reduce((a, b) => a + b, 0) / kv.length;
      kept = { n: kv.length, mean: km, sd: kv.length > 1 ? Math.sqrt(kv.reduce((a, b) => a + (b - km) * (b - km), 0) / (kv.length - 1)) : 0 };
    }
    return { n, mean, sd, min: sorted[0], max: sorted[n - 1], median, outliers, trend, kept };
  }

  // 오차율 % (부호 없음). { signed: true } 면 측정값이 크면 +, 작으면 −
  function errorRate(measured, reference, opts) {
    const m = num(measured), r = num(reference);
    if (!Number.isFinite(m) || !Number.isFinite(r) || r === 0) return null;
    return (opts && opts.signed ? (m - r) : Math.abs(m - r)) / Math.abs(r) * 100;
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
    exp: 'exp', curve: 'exp', recovery: 'exp', cooling: 'exp', decay: 'exp', '회복': 'exp', '회복곡선': 'exp', '지수': 'exp', '냉각': 'exp', invsq: 'invsq', inverse: 'invsq', '역제곱': 'invsq', '반비례제곱': 'invsq',
    power: 'power', pow: 'power', loglog: 'power', '거듭제곱': 'power', '멱': 'power' };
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
    // k: 빠르기 상수(1/x 단위, 양수) — y = base + a·e^(−k·x). half = 차이가 절반이 되는 데 걸리는 x (= ln2 / k)
    const out = { type: 'exp', n, a: best.A, base: best.c, k: 1 / tau, tau, half: tau * Math.LN2, slope: null, f: best.f,
      eq: 'y = ' + sig(best.c) + (best.A < 0 ? ' − ' : ' + ') + sig(Math.abs(best.A)) + '·e^(−x/' + sig(tau) + ')' };
    const mean = ys.reduce((x, y) => x + y, 0) / n; let sst = 0; for (const y of ys) sst += (y - mean) ** 2;
    out.r2 = sst > 0 ? 1 - best.sse / sst : null;
    return out;
  }
  // y = a·x^b — 로그-로그 직선으로 맞춤 (x, y 가 0 보다 큰 점만). r2 는 로그-로그 직선의 R²
  function fitPower(pts) {
    const q = pts.filter((p) => p.x > 0 && p.y > 0);
    const n = q.length;
    if (new Set(q.map((p) => p.x)).size < 2) return { type: 'power', n, err: '0보다 큰 서로 다른 x 값이 2개 이상 필요해요' };
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of q) { const lx = Math.log(p.x), ly = Math.log(p.y); sx += lx; sy += ly; sxx += lx * lx; sxy += lx * ly; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx), la = (sy - b * sx) / n, a = Math.exp(la);
    const my = sy / n; let sst = 0, ssr = 0;
    for (const p of q) { const ly = Math.log(p.y); sst += (ly - my) ** 2; ssr += (ly - (la + b * Math.log(p.x))) ** 2; }
    const bs = sig(b, 3).replace('-', '−');
    return { type: 'power', n, a, b, exponent: b, slope: null, r2: sst > 0 ? 1 - ssr / sst : null,
      f: (x) => (x > 0 ? a * Math.pow(x, b) : NaN), eq: 'y = ' + sig(a) + '·x^' + bs };
  }
  // points: [{x, y}] 또는 [[x, y]] (또는 fit(xs, ys, type, opts)) · type: 'prop'(y=ax) | 'linear'(y=ax+b) | 'quad'(y=ax²+bx+c)
  //   | 'exp'(y = base + a·e^(−k·x)) | 'invsq'(y=a/x²) | 'power'(y=a·x^b) | 'auto' · opts: { base } (exp 의 다가가는 값)
  function fit(points, type = 'linear', opts = {}) {
    if (Array.isArray(type)) { const ys = type; points = (points || []).map((x, i) => [x, ys[i]]); type = opts; opts = arguments[3]; }
    if (type && typeof type === 'object') { opts = type; type = type.type || type.fit; }
    if (!type) type = 'linear';
    opts = opts || {};
    const pts = (points || []).map((p) => Array.isArray(p) ? { x: num(p[0]), y: num(p[1]) } : { x: num(p && p.x), y: num(p && p.y) })
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (type === 'auto') {
      const l = fit(pts, 'linear'), q = fit(pts, 'quad');
      if (l.err) return l;
      return !q.err && q.r2 != null && l.r2 != null && q.r2 - l.r2 > 0.02 ? q : l;
    }
    const t = TYPE_ALIAS[type] || 'linear';
    if (t === 'exp') return fitExp(pts, opts.base);
    if (t === 'power') return fitPower(pts);
    const n = pts.length;
    const nd = new Set(pts.map((p) => p.x)).size;
    let sx = 0, sy = 0, sxx = 0, sxy = 0, sx3 = 0, sx4 = 0, sx2y = 0;
    for (const { x, y } of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; sx3 += x * x * x; sx4 += x * x * x * x; sx2y += x * x * y; }
    const out = { type: t, n };
    const sgn = (v) => (v < 0 ? ' − ' : ' + ') + sig(Math.abs(v));
    // 계산 끝에 남는 찌꺼기는 0 으로 (절편이 0 이어야 할 자료에서 '1.11×10⁻¹⁶' 이 식과 값에 그대로 보이던 것 — 앱 5개 시뮬 2026-12-18).
    // 그 계수가 그래프에서 낼 수 있는 가장 큰 높이가 y 값 크기의 1조분의 1 보다 작으면 0 으로 본다
    let xMax = 0, yMax = 0;
    for (const p of pts) { xMax = Math.max(xMax, Math.abs(p.x)); yMax = Math.max(yMax, Math.abs(p.y)); }
    const clean = (v, xPow) => (Math.abs(v) * Math.pow(xMax, xPow) < 1e-12 * yMax ? 0 : v);
    if (t === 'prop') {
      if (!n || sxx === 0) return { ...out, err: '0이 아닌 x 값이 1개 이상 필요해요' };
      const a = sxy / sxx; Object.assign(out, { a, b: 0, slope: a, intercept: 0, f: (x) => a * x, eq: 'y = ' + sig(a) + 'x' });
    } else if (t === 'linear') {
      if (nd < 2) return { ...out, err: '서로 다른 x 값이 2개 이상 필요해요' };
      const a = clean((n * sxy - sx * sy) / (n * sxx - sx * sx), 1), b = clean((sy - a * sx) / n, 0);
      Object.assign(out, { a, b, slope: a, intercept: b, f: (x) => a * x + b, eq: 'y = ' + sig(a) + 'x' + sgn(b) });
    } else if (t === 'invsq') {
      const q = pts.filter((p) => p.x !== 0);
      if (!q.length) return { ...out, err: '0이 아닌 거리 값이 1개 이상 필요해요' };
      let s1 = 0, s2 = 0; for (const p of q) { s1 += p.y / (p.x * p.x); s2 += 1 / Math.pow(p.x, 4); }
      const a = s1 / s2; Object.assign(out, { a, slope: null, f: (x) => (x === 0 ? NaN : a / (x * x)), eq: 'y = ' + sig(a) + ' / x²' });
    } else {
      if (nd < 3) return { ...out, err: '서로 다른 x 값이 3개 이상 필요해요' };
      const s = solve3([[sx4, sx3, sxx], [sx3, sxx, sx], [sxx, sx, n]], [sx2y, sxy, sy]);
      if (!s) return { ...out, err: '이 자료로는 이차 맞춤을 할 수 없어요' };
      const a = clean(s[0], 2), b = clean(s[1], 1), c = clean(s[2], 0);
      Object.assign(out, { a, b, c, slope: a, f: (x) => a * x * x + b * x + c, eq: 'y = ' + sig(a) + 'x²' + sgn(b) + 'x' + sgn(c) });
    }
    const mean = sy / n; let sst = 0, ssr = 0;
    for (const p of pts) { if (t === 'invsq' && p.x === 0) continue; sst += (p.y - mean) ** 2; ssr += (p.y - out.f(p.x)) ** 2; }
    out.r2 = sst > 0 ? 1 - ssr / sst : null;
    return out;
  }

  // ── 표 → CSV (엑셀에서 한글이 안 깨지게 BOM) ──
  function csv(rows, headers) {
    // 소수 계산 찌꺼기(1.2650000000000001)는 12자리로 다듬는다
    const cell = (v) => { if (typeof v === 'number' && Number.isFinite(v) && !Number.isInteger(v)) v = +v.toPrecision(12); const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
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
  // 눈금: 깔끔한 간격(1·2·2.5·5×10ⁿ), 소수 계산 찌꺼기(−5.55×10⁻¹⁷) 없이
  function nice(lo, hi, count = 5) {
    if (!(hi > lo)) { const d = Math.abs(lo) || 1; lo -= d * 0.5; hi += d * 0.5; }
    const raw = (hi - lo) / count, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = +([1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) || raw).toPrecision(12);
    const i0 = Math.floor(lo / step + 1e-9), i1 = Math.ceil(hi / step - 1e-9);
    const ticks = []; for (let i = i0; i <= i1; i++) ticks.push(i === 0 ? 0 : +(i * step).toPrecision(12));
    return { lo: ticks[0], hi: ticks[ticks.length - 1], ticks, step };
  }
  function stepDecimals(step) {
    const s = (+step.toPrecision(10)).toExponential().split('e'), e = +s[1], m = (s[0].split('.')[1] || '').length;
    return Math.max(0, m - e);
  }
  function tickText(t, step) {
    if (Math.abs(t) < Math.abs(step) * 1e-6) return '0';
    const a = Math.abs(t), d = stepDecimals(step);
    if (a >= 1e6 || a < 1e-4 || d > 6) return sig(t, 3).replace(/\.?0+×/, '×');
    return t.toFixed(d);
  }
  // 로그 눈금 (값은 log10 단위): 10의 거듭제곱마다, 범위가 좁으면 2·5 도
  function logNice(lo, hi) {
    if (!(hi > lo)) { lo -= 0.5; hi += 0.5; }
    const a = Math.floor(lo + 1e-9), b = Math.ceil(hi - 1e-9), mult = b - a <= 2 ? [1, 2, 5] : [1];
    const ticks = []; for (let e = a; e <= b; e++) for (const m of mult) { const t = e + Math.log10(m); if (t <= b + 1e-9) ticks.push(t); }
    return { lo: a, hi: b, ticks, log: true };
  }
  const trim0 = (s) => s.replace(/\.0+$|(\.\d*?)0+$/, '$1');
  // 색: '#hex'·'red' 또는 'var(--primary)' (앱 디자인 색). 그림 저장·인쇄용 SVG 에서도 보이게 실제 색으로 바꿔 둔다
  function resolveColor(root, c, i) {
    const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)$/.exec(String(c || '').trim());
    if (!c) return COLORS[i % COLORS.length];
    if (!m) return String(c);
    let v = '';
    try { v = getComputedStyle(root).getPropertyValue(m[1]).trim(); } catch (e) { /* 없으면 아래 */ }
    return v || (m[2] && m[2].trim()) || COLORS[i % COLORS.length];
  }
  // 그림 저장·인쇄·다른 칸에 옮겨도 모양이 같게 선·글자 꾸밈은 CSS 가 아니라 SVG 속성으로 둔다 (CSS 는 화면 색만 덮어씀)
  const TXT = ' font-size="12" font-family="system-ui, sans-serif" fill="#555"';
  // 점 모양: 계열마다 shape: 'circle'(기본)|'square'|'triangle'|'diamond' — 색을 못 가리는 사람·흑백 인쇄에서도 계열이 구별되게
  const SHAPES = ['circle', 'square', 'triangle', 'diamond'];
  const shapeOf = (v) => (SHAPES.indexOf(v) >= 0 ? v : 'circle');
  function marker(shape, x, y, r, fill, attrs) {
    const f = (n) => (+n).toFixed(1), a = attrs || '';
    if (shape === 'square') { const h = r * 0.9; return '<rect' + a + ' x="' + f(x - h) + '" y="' + f(y - h) + '" width="' + f(2 * h) + '" height="' + f(2 * h) + '" fill="' + fill + '"/>'; }
    if (shape === 'triangle') { const h = r * 1.3; return '<path' + a + ' d="M' + f(x) + ' ' + f(y - h) + 'L' + f(x + h * 0.95) + ' ' + f(y + h * 0.65) + 'L' + f(x - h * 0.95) + ' ' + f(y + h * 0.65) + 'Z" fill="' + fill + '"/>'; }
    if (shape === 'diamond') { const h = r * 1.3; return '<path' + a + ' d="M' + f(x) + ' ' + f(y - h) + 'L' + f(x + h) + ' ' + f(y) + 'L' + f(x) + ' ' + f(y + h) + 'L' + f(x - h) + ' ' + f(y) + 'Z" fill="' + fill + '"/>'; }
    return '<circle' + a + ' cx="' + f(x) + '" cy="' + f(y) + '" r="' + r + '" fill="' + fill + '"/>';
  }
  // 범례의 작은 점 (화면 HTML 쪽): 동그라미가 아니면 작은 SVG
  const keyMark = (shape, color) => (shapeOf(shape) === 'circle' ? '<i style="background:' + esc(color) + '"></i>'
    : '<i class="ide-lab-shape"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">' + marker(shapeOf(shape), 6, 6, 4.6, esc(color)) + '</svg></i>');
  // 화면 SVG → 홀로 서는 SVG 글자 (흰 바탕 + 꾸밈 + 아래에 범례 줄)
  function standaloneSvg(plot, lines) {
    const svg = plot.querySelector('svg'); if (!svg) return '';
    const w = +svg.getAttribute('width'), h0 = +svg.getAttribute('height');
    const rows = (lines || []).filter((l) => l && l.text);
    const h = h0 + (rows.length ? rows.length * 18 + 8 : 0);
    let extra = '';
    rows.forEach((l, k) => { const y = h0 + 14 + k * 18; extra += marker(shapeOf(l.shape), 12, y - 4, 5, esc(l.color || '#888')) + '<text' + TXT + ' x="22" y="' + y + '">' + esc(l.text) + '</text>'; });
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><rect width="100%" height="100%" fill="#fff"/>' + svg.innerHTML + extra + '</svg>';
  }
  const svgDataUrl = (text) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  function toImg(text, alt) {
    const img = document.createElement('img');
    img.src = svgDataUrl(text); img.alt = alt || '그래프';
    img.style.maxWidth = '100%'; img.style.height = 'auto';
    return img;
  }
  // 칸이 숨어 있다 보이게 될 때·화면을 바꿀 때·인쇄 직전에 다시 그리기
  function watchSize(plot, draw) {
    let last = Math.round(plot.clientWidth), ro = null;
    const check = () => { const w = Math.round(plot.clientWidth); if (w && Math.abs(w - last) > 4) { last = w; draw(); } };
    if (window.ResizeObserver) { ro = new ResizeObserver(check); ro.observe(plot); }
    const offScreen = A.on ? A.on('screen:change', () => setTimeout(check, 30)) : null;
    const onPrint = () => draw();
    window.addEventListener('beforeprint', onPrint);
    return () => { if (ro) ro.disconnect(); if (typeof offScreen === 'function') offScreen(); window.removeEventListener('beforeprint', onPrint); };
  }
  const plotWidth = (plot, root, o) => Math.max(260, Math.round(plot.clientWidth || root.clientWidth || num(o.width) || 600));

  function chart(target, opts = {}) {
    const root = typeof target === 'string' ? document.querySelector(target) : target;
    if (!root) throw new Error('그래프를 넣을 칸을 찾지 못했어요: ' + target);
    let o = { x: 'x', y: 'y', fit: 'none', height: 300, maxPoints: 2000, series: [], ...opts };
    let series = [];
    const setSeries = (list) => { series = (list || []).map((s, i) => ({ label: s.label || ((i + 1) + '모둠'), color: s.color || COLORS[i % COLORS.length], points: (s.points || []).slice(), line: !!s.line, fit: s.fit, base: s.base, shape: shapeOf(s.shape) })); };
    setSeries(o.series);
    root.classList.add('ide-lab');
    root.innerHTML = '<div class="ide-lab-plot" role="img"></div><div class="ide-lab-legend"></div><div class="ide-lab-tip" hidden></div>';
    const plot = root.querySelector('.ide-lab-plot'), legend = root.querySelector('.ide-lab-legend'), tip = root.querySelector('.ide-lab-tip');
    let fits = [], lines = [];
    const unit = () => (String(o.x).match(/\(([^)]+)\)/) || [])[1] || '';
    const logMode = () => { const v = o.log != null ? o.log : o.logScale; return v === true ? 'xy' : String(v || ''); };
    function fitText(f) {
      if (!f) return '';
      if (f.err) return f.err;
      let t = f.eq + (f.r2 != null ? '  R² = ' + sig(f.r2, 4) : '');
      if (f.type === 'exp') t += '  k = ' + sig(f.k, 3) + (unit() ? '/' + unit() : '') + ' · ' + (o.halfLabel || '반감 시간') + ' ' + sig(f.half, 2) + (unit() ? ' ' + unit() : '');
      if (f.type === 'power') t += '  (지수 ' + sig(f.b, 3).replace('-', '−') + ')';
      return t;
    }
    function draw() {
      const W = plotWidth(plot, root, o), H = o.height;
      const lm = logMode(), lx = /x/.test(lm), ly = /y/.test(lm);
      const tX = (x) => (lx ? (x > 0 ? Math.log10(x) : NaN) : x), tY = (y) => (ly ? (y > 0 ? Math.log10(y) : NaN) : y);
      const ptsOf = (s) => s.points.map((p, i) => ({ x: num(Array.isArray(p) ? p[0] : p.x), y: num(Array.isArray(p) ? p[1] : p.y), i }))
        .filter((p) => Number.isFinite(tX(p.x)) && Number.isFinite(tY(p.y)));
      series.forEach((s, i) => { s.c = resolveColor(root, s.color, i); });
      fits = series.map((s) => { const t = s.fit || o.fit; return t && t !== 'none' && s.points.length ? fit(s.points, t, { base: s.base != null ? s.base : o.base }) : null; });
      lines = series.map((s, si) => ({ color: s.c, shape: s.shape, text: s.label + (fits[si] ? '  ' + fitText(fits[si]) : '') }));
      const all = series.flatMap(ptsOf);
      const refs = (o.refs || []).filter((r) => r && typeof r === 'object');
      if (!all.length) {
        // 값이 하나도 없으면 뜻 없는 축 대신 안내
        plot.innerHTML = '<div class="ide-lab-empty" style="height:' + Math.round(H * 0.6) + 'px">' + esc(o.empty || '값을 넣으면 그래프가 그려져요') + '</div>';
        plot.setAttribute('aria-label', '아직 값이 없는 그래프');
        legend.innerHTML = series.map((s) => '<span class="ide-lab-key">' + keyMark(s.shape, s.c) + esc(s.label) + '</span>').join('');
        return;
      }
      const xs = all.map((p) => tX(p.x)), ys = all.map((p) => tY(p.y));
      for (const r of refs) { if (Number.isFinite(tY(num(r.y)))) ys.push(tY(num(r.y))); if (Number.isFinite(tX(num(r.x)))) xs.push(tX(num(r.x))); }
      // 0 부터 그리기: 기본은 두 축 모두. zero: 'x' 면 가로축만(세로축은 값 둘레로 — 식는 온도·심박처럼 0 에서 먼 값), 'y' 면 세로축만, false 면 둘 다 값 둘레로
      const zx = o.zero !== false && o.zero !== 'y', zy = o.zero !== false && o.zero !== 'x';
      if (zx && !lx) xs.push(0); if (zy && !ly) ys.push(0);
      const X = lx ? logNice(Math.min(...xs), Math.max(...xs)) : nice(Math.min(...xs), Math.max(...xs));
      const Y = ly ? logNice(Math.min(...ys), Math.max(...ys)) : nice(Math.min(...ys), Math.max(...ys));
      const label = (A2, t) => (A2.log ? trim0(sig(Math.pow(10, t), 2)) : tickText(t, A2.step));
      const yLabels = Y.ticks.map((t) => label(Y, t));
      const L = Math.max(44, 26 + 7 * Math.max(...yLabels.map((s) => s.length))), R = 14, T = 14, B = 44;
      const px = (x) => L + (x - X.lo) / (X.hi - X.lo) * (W - L - R), py = (y) => H - B - (y - Y.lo) / (Y.hi - Y.lo) * (H - T - B);
      let g = '';
      for (const t of X.ticks) g += '<line class="grid" stroke="#e3e6ec" x1="' + px(t) + '" x2="' + px(t) + '" y1="' + T + '" y2="' + (H - B) + '"/><text class="tick"' + TXT + ' x="' + px(t) + '" y="' + (H - B + 16) + '" text-anchor="middle">' + esc(label(X, t)) + '</text>';
      Y.ticks.forEach((t, k) => { g += '<line class="grid" stroke="#e3e6ec" x1="' + L + '" x2="' + (W - R) + '" y1="' + py(t) + '" y2="' + py(t) + '"/><text class="tick"' + TXT + ' x="' + (L - 6) + '" y="' + (py(t) + 4) + '" text-anchor="end">' + esc(yLabels[k]) + '</text>'; });
      g += '<line class="axis" stroke="#888" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/><line class="axis" stroke="#888" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      // 곡선: 칸 밖으로 나가는 부분은 그리지 않는다 (위에 붙어 납작한 선이 생기지 않게) — 가파른 곡선도 촘촘히
      const curve = (fn) => { let d = '', pen = false; for (let k = 0; k <= 160; k++) { const xt = X.lo + (X.hi - X.lo) * k / 160, x = lx ? Math.pow(10, xt) : xt, yt = tY(fn(x)); if (Number.isFinite(yt) && yt >= Y.lo && yt <= Y.hi) { d += (pen ? 'L' : 'M') + px(xt).toFixed(1) + ' ' + py(yt).toFixed(1); pen = true; } else pen = false; } return d; };
      // 기준선 이름표가 서로 겹치지 않게: 앞에 놓은 이름표와 부딪히면 한 줄씩 비켜 놓는다 (가까운 세로선 둘 — 중화점·가장 높은 점 등)
      const placed = [];
      const textW = (t) => [...String(t)].reduce((w, ch) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(ch) ? 12 : 7), 0);
      const place = (x1, y, w, step) => {
        let yy = y;
        for (let k = 0; k < 6; k++) { if (!placed.some((q) => q.x1 < x1 + w + 4 && x1 < q.x2 + 4 && Math.abs(q.y - yy) < 13)) break; yy += step; }
        placed.push({ x1, x2: x1 + w, y: yy });
        return yy;
      };
      for (const r of refs) {
        const col = esc(resolveColor(root, r.color || '#888', 0)), lab = esc(r.label || '');
        if (Number.isFinite(tY(num(r.y)))) {
          const yy = py(tY(num(r.y))), text = (r.label || '') + ' ' + sig(r.y, 3), w = textW(text);
          const ty = place(W - R - 4 - w, yy - 5, w, -14);
          g += '<line class="ref" style="stroke:' + col + '" stroke-dasharray="3 4" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/><text class="tick"' + TXT + ' x="' + (W - R - 4) + '" y="' + ty + '" text-anchor="end">' + lab + ' ' + esc(sig(r.y, 3)) + '</text>';
        }
        else if (Number.isFinite(tX(num(r.x)))) {
          const xx = px(tX(num(r.x))), w = textW(r.label || ''), end = xx + 4 + w > W - R; // 오른쪽 끝을 넘으면 선 왼쪽에
          const ty = lab ? place(end ? xx - 4 - w : xx + 4, T + 12, w, 14) : T + 12;
          g += '<line class="ref" style="stroke:' + col + '" stroke-dasharray="3 4" x1="' + xx + '" x2="' + xx + '" y1="' + T + '" y2="' + (H - B) + '"/><text class="tick"' + TXT + ' x="' + (end ? xx - 4 : xx + 4) + '" y="' + ty + '"' + (end ? ' text-anchor="end"' : '') + '>' + lab + '</text>';
        }
        else {
          const fn = typeof r.fn === 'function' ? r.fn : Number.isFinite(num(r.slope)) ? ((x) => num(r.slope) * x + (num(r.intercept) || 0)) : null;
          if (!fn) continue;
          const safe = (x) => { try { return num(fn(x)); } catch (e) { return NaN; } };
          const d = curve(safe); if (!d) continue;
          g += '<path class="ref" fill="none" style="stroke:' + col + '" stroke-dasharray="3 4" stroke-width="1.5" d="' + d + '"/>';
          const end = /([\d.]+) ([\d.]+)$/.exec(d);
          if (end && lab) g += '<text class="tick"' + TXT + ' x="' + Math.min(+end[1], W - R - 4) + '" y="' + (Math.max(+end[2], T + 12) - 6) + '" text-anchor="end">' + lab + '</text>';
        }
      }
      g += '<text class="lab" font-size="12" font-weight="600" fill="#222" x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(o.x) + (lx ? ' · 로그 눈금' : '') + '</text>';
      g += '<text class="lab" font-size="12" font-weight="600" fill="#222" transform="translate(14 ' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(o.y) + (ly ? ' · 로그 눈금' : '') + '</text>';
      series.forEach((s, si) => {
        const pts = ptsOf(s), f = fits[si], col = esc(s.c);
        if (f && !f.err) g += '<path class="fit" fill="none" stroke-width="2" stroke-dasharray="6 4" d="' + curve(f.f) + '" stroke="' + col + '"/>';
        if (s.line && pts.length > 1) g += '<path class="conn" fill="none" stroke-width="1.5" opacity=".6" d="' + pts.map((p, k) => (k ? 'L' : 'M') + px(tX(p.x)).toFixed(1) + ' ' + py(tY(p.y)).toFixed(1)).join('') + '" stroke="' + col + '"/>';
        // 실시간 센서처럼 점이 아주 많은 선은 점을 빼고 선만 (점 수백 개가 선을 가린다)
        if (!(s.line && pts.length > 150)) for (const p of pts) g += marker(s.shape, px(tX(p.x)), py(tY(p.y)), 5, col, ' class="pt" stroke="#fff" stroke-width="1.5" data-s="' + si + '" data-i="' + p.i + '"');
      });
      plot.innerHTML = '<svg class="ide-lab-svg" xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>';
      plot.setAttribute('aria-label', o.y + ' 대 ' + o.x + ' 그래프');
      legend.innerHTML = series.map((s, si) => { const f = fits[si]; return '<span class="ide-lab-key">' + keyMark(s.shape, s.c) + '<span class="ide-lab-name">' + esc(s.label) + '</span>' + (f ? (f.err ? ' <small>' + esc(f.err) + '</small>' : ' <b>' + esc(f.eq) + '</b>' + (f.r2 != null ? ' <small>R² = ' + sig(f.r2, 4) + '</small>' : '') + (f.type === 'exp' ? ' <small>k = ' + esc(sig(f.k, 3)) + (unit() ? '/' + esc(unit()) : '') + ' · ' + esc(o.halfLabel || '반감 시간') + ' ' + sig(f.half, 2) + ' ' + esc(unit()) + '</small>' : '') + (f.type === 'power' ? ' <small>지수 ' + esc(sig(f.b, 3).replace('-', '−')) + '</small>' : '')) : '') + '</span>'; }).join('');
    }
    // 점을 누르면 값 보기 (휴대폰에서도 손가락으로)
    plot.addEventListener('click', (ev) => {
      const c = ev.target.closest && ev.target.closest('.pt');
      if (!c) { tip.hidden = true; return; }
      const s = series[+c.dataset.s], p = s && s.points[+c.dataset.i];
      if (!p) return;
      const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y;
      tip.textContent = s.label + ' · ' + o.x + ' ' + sig(x, 4) + ' → ' + o.y + ' ' + sig(y, 4);
      tip.hidden = false;
    });
    draw();
    const unwatch = watchSize(plot, draw);
    let queued = false;
    const redraw = () => { if (queued) return; queued = true; (window.requestAnimationFrame || setTimeout)(() => { queued = false; draw(); }); };
    const image = () => standaloneSvg(plot, o.legendInImage === false ? [] : lines);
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
      redraw() { draw(); return api; },
      fits: () => fits.map((f, i) => f && { label: series[i].label, ...f }),
      series: () => series.map((s) => ({ label: s.label, color: s.color, points: s.points.slice() })),
      svg: () => plot.innerHTML,
      // 인쇄 보고서용: 범례(식·R²)까지 든 그림 <img>. 보고서 칸에 appendChild 하면 숨은 칸에서도 그대로 인쇄됨
      toImage(alt) { draw(); const t = image(); return t ? toImg(t, alt || (o.y + ' 대 ' + o.x + ' 그래프')) : null; },
      toDataUrl() { draw(); const t = image(); return t ? svgDataUrl(t) : ''; },
      downloadPng(name = '그래프') { svgToPng(image(), name); },
      destroy() { unwatch(); root.innerHTML = ''; root.classList.remove('ide-lab'); },
    };
    return api;
  }

  function svgToPng(text, name) {
    if (!text) return;
    const img = new Image(), w = +(/width="([\d.]+)"/.exec(text) || [])[1], h = +(/height="([\d.]+)"/.exec(text) || [])[1];
    img.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const cx = cv.getContext('2d'); cx.scale(2, 2); cx.drawImage(img, 0, 0); const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = name + '.png'; a.click(); };
    img.src = svgDataUrl(text);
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
      const W = plotWidth(plot, root, o), H = o.height;
      groups.forEach((gr, i) => { gr.c = resolveColor(root, gr.color, i); });
      const R = 14, T = 14, B = 44;
      // 튀는 값은 지우지 않고 빨간 점으로 보이되, 평균·표준편차에서는 뺀다 (실험 수업 규칙)
      // outliers: false (또는 keepOutliers: true) 면 빼지 않고 모든 값으로 평균, tol 로 "튀는" 기준(기본 0.2 = 20%)을 바꿈 — 2026-12-15 앱 5개 시뮬:
      // 충격 세기처럼 원래 들쭉날쭉한 값을 다 넣고 싶었는데 outliers: false 를 줘도 빠졌음
      const keepAll = o.outliers === false || o.keepOutliers === true;
      const sOpt = Number.isFinite(num(o.tol)) ? { tol: num(o.tol) } : undefined;
      st = groups.map((g) => { const all = stats(g.values, sOpt); if (keepAll) return { ...all, outliers: [] }; if (!all.outliers.length) return all; const kept = stats(g.values.filter((_, i) => !all.outliers.includes(i)), sOpt); return { ...kept, outliers: all.outliers, all }; });
      const tops = [0];
      groups.forEach((g, i) => { const s = st[i]; if (s.n) tops.push(s.mean + (s.sd || 0), s.max); });
      const Y = nice(0, Math.max(...tops) || 1);
      const yLabels = Y.ticks.map((t) => tickText(t, Y.step));
      const L = Math.max(44, 26 + 7 * Math.max(...yLabels.map((x) => x.length)));
      const py = (y) => H - B - (y - Y.lo) / (Y.hi - Y.lo) * (H - T - B);
      const bw = (W - L - R) / Math.max(1, groups.length);
      let g = '';
      Y.ticks.forEach((t, k) => { g += '<line class="grid" stroke="#e3e6ec" x1="' + L + '" x2="' + (W - R) + '" y1="' + py(t) + '" y2="' + py(t) + '"/><text class="tick"' + TXT + ' x="' + (L - 6) + '" y="' + (py(t) + 4) + '" text-anchor="end">' + esc(yLabels[k]) + '</text>'; });
      g += '<line class="axis" stroke="#888" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/><line class="axis" stroke="#888" x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      groups.forEach((gr, i) => {
        const s = st[i], cx = L + bw * (i + 0.5), w = Math.min(70, bw * 0.6);
        g += '<text class="tick"' + TXT + ' x="' + cx + '" y="' + (H - B + 16) + '" text-anchor="middle">' + esc(gr.label) + '</text>';
        if (!s.n) return;
        g += '<rect class="bar" data-g="' + i + '" x="' + (cx - w / 2).toFixed(1) + '" y="' + py(s.mean).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (py(0) - py(s.mean)).toFixed(1) + '" rx="3" opacity=".85" fill="' + esc(gr.c) + '"/>';
        if (s.n > 1 && s.sd > 0) { const y1 = py(s.mean + s.sd), y2 = py(Math.max(0, s.mean - s.sd)); g += '<path class="err" fill="none" stroke="#333" stroke-width="1.5" d="M' + cx + ' ' + y1.toFixed(1) + 'V' + y2.toFixed(1) + 'M' + (cx - 8) + ' ' + y1.toFixed(1) + 'h16M' + (cx - 8) + ' ' + y2.toFixed(1) + 'h16"/>'; }
        if (o.points) gr.values.forEach((v, k) => { const x = num(v); if (!Number.isFinite(x)) return; const out = s.outliers.includes(k); g += '<circle class="bpt' + (out ? ' out' : '') + '" stroke-width="1.5" data-g="' + i + '" data-i="' + k + '" cx="' + (cx + (k - (gr.values.length - 1) / 2) * 7).toFixed(1) + '" cy="' + py(x).toFixed(1) + '" r="4" fill="' + (out ? '#e03131' : '#fff') + '" stroke="' + (out ? '#e03131' : '#333') + '"/>'; });
      });
      g += '<text class="lab" font-size="12" font-weight="600" fill="#222" x="' + ((L + W - R) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + esc(o.x) + '</text>';
      g += '<text class="lab" font-size="12" font-weight="600" fill="#222" transform="translate(14 ' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(o.y) + '</text>';
      plot.innerHTML = '<svg class="ide-lab-svg" xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' + g + '</svg>';
      plot.setAttribute('aria-label', o.x + '별 ' + o.y + ' 막대그래프');
      legend.innerHTML = groups.map((gr, i) => { const s = st[i]; return '<span class="ide-lab-key"><i style="background:' + esc(gr.c) + '"></i><span class="ide-lab-name">' + esc(gr.label) + '</span>' + (s.n ? ' <b>평균 ' + esc(sig(s.mean)) + '</b>' + (s.n > 1 ? ' <small>± ' + esc(sig(s.sd, 2)) + ' (' + s.n + '번)</small>' : '') + (s.outliers.length ? ' <small style="color:#e03131">튀는 값 ' + s.outliers.length + '개 뺌</small>' : '') : ' <small>값 없음</small>') + '</span>'; }).join('');
    }
    plot.addEventListener('click', (ev) => {
      const c = ev.target.closest && ev.target.closest('[data-g]');
      if (!c) { tip.hidden = true; return; }
      const gr = groups[+c.dataset.g], s = st[+c.dataset.g]; if (!gr) return;
      tip.textContent = c.dataset.i != null ? gr.label + ' · ' + (+c.dataset.i + 1) + '번째 ' + sig(gr.values[+c.dataset.i], 4) + (s.outliers.includes(+c.dataset.i) ? ' (튀는 값)' : '') : gr.label + ' · 평균 ' + sig(s.mean, 4) + (s.n > 1 ? ' ± ' + sig(s.sd, 3) : '');
      tip.hidden = false;
    });
    draw();
    const unwatch = watchSize(plot, draw);
    const image = () => standaloneSvg(plot, groups.map((gr, i) => { const s2 = st[i] || {}; return { color: gr.c, text: gr.label + (s2.n ? '  평균 ' + sig(s2.mean) + (s2.n > 1 ? ' ± ' + sig(s2.sd, 2) + ' (' + s2.n + '번)' : '') : '  값 없음') }; }));
    const api = {
      update(next = {}) { if (Array.isArray(next)) setGroups(next); else { if (next.groups) setGroups(next.groups); o = { ...o, ...next, groups: [] }; } draw(); return api; },
      // 한 조건의 값 바꾸기 (없으면 새 조건)
      set(label, values, color) { let g = groups.find((x) => x.label === label); if (!g) { g = { label, color: color || COLORS[groups.length % COLORS.length], values: [] }; groups.push(g); } g.values = (values || []).slice(); draw(); return api; },
      stats: () => groups.map((g, i) => ({ label: g.label, ...st[i] })),
      groups: () => groups.map((g) => ({ label: g.label, color: g.color, values: g.values.slice() })),
      svg: () => plot.innerHTML,
      redraw() { draw(); return api; },
      toImage(alt) { draw(); const t = image(); return t ? toImg(t, alt || (o.x + '별 ' + o.y + ' 막대그래프')) : null; },
      toDataUrl() { draw(); const t = image(); return t ? svgDataUrl(t) : ''; },
      downloadPng(name = '막대그래프') { svgToPng(image(), name); },
      destroy() { unwatch(); root.innerHTML = ''; root.classList.remove('ide-lab'); },
    };
    return api;
  }

  A.lab = { fit, stats, errorRate, sig, csv, downloadCsv, chart, bars, colors: COLORS.slice(), palette: COLORS.slice(),
    // 눈금 계산 (시험용): app.lab.axisTicks(lo, hi) → { ticks, labels }
    axisTicks: (lo, hi) => { const X = nice(num(lo), num(hi)); return { ticks: X.ticks, labels: X.ticks.map((t) => tickText(t, X.step)) }; } };
})();`;

const CSS = String.raw`.ide-lab { display: block; min-width: 0; height: auto !important; max-height: none !important; overflow: visible !important; }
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
/* 휴대폰(390px)에서 식이 길어도 잘리지 않고 다음 줄로 */
.ide-lab-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 6px; font-size: .92em; min-width: 0; }
.ide-lab-key { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
.ide-lab-key b, .ide-lab-key small { overflow-wrap: anywhere; }
.ide-lab-key i { width: 12px; height: 12px; border-radius: 50%; display: inline-block; flex: none; }
.ide-lab-key i.ide-lab-shape { border-radius: 0; background: none; line-height: 0; }
.ide-lab-key i.ide-lab-shape svg { display: block; }
.ide-lab-empty { display: flex; align-items: center; justify-content: center; text-align: center; padding: 16px; border: 1px dashed var(--border, #d0d5dd); border-radius: var(--radius, 8px); color: var(--muted, #666); }
@media print { .ide-lab-plot svg { width: 100%; height: auto; } .ide-lab-tip { display: none !important; } }
.ide-lab-key small { color: var(--muted, #666); }
.ide-lab-tip { margin-top: 6px; padding: 6px 10px; border-radius: var(--radius, 8px); background: var(--bg, #f4f6fb); font-size: .92em; }`;

export default {
  id: 'labGraph',
  icon: '📈',
  title: '실험 그래프·분석',
  desc: '측정값으로 산점도와 추세선(비례·일차·이차·식는·회복 곡선·거리 제곱 반비례·거듭제곱)과 이론선·로그 눈금 그래프를 그리고 조건별 막대 비교도 하며 식·결정계수(R²)를 보여 줍니다. 평균·표준편차·튀는 값·오차율·유효숫자 계산, 엑셀용 CSV·그래프 그림 내려받기가 들어 있습니다. 인터넷 없이 됩니다.',
  // '그래프' 한 낱말은 성적·가계부에도 걸리므로 실험 쪽 말만
  keywords: ['추세선', '결정계수', 'r²', 'r2', '오차율', '측정값', '실험 결과', '실험 데이터', '실험 그래프', '산점도', '유효숫자', '측정 기록', '그래프 분석', '실험'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  guide: "- 📈 실험 그래프·분석: 추세선·R²·평균·오차율을 직접 계산하거나 차트 라이브러리(CDN)를 넣지 말고 app.lab 을 쓰세요.\n  · 그래프: const g = app.lab.chart('#칸', { x: '시간 (분)', y: '온도 (°C)', fit: 'exp', base: 22, series: [{ label: '1모둠', points: [{ x: 0, y: 80 }, …] }] }) — 축 이름에는 단위를 괄호로. points 는 [{x,y}] 또는 [[x,y]]. 값이 없으면 '값을 넣으면 그래프가 그려져요' 안내가 저절로 나옵니다(empty: '글' 로 바꾸기).\n  · fit: 'none'|'prop'(y=ax)|'linear'(y=ax+b)|'quad'|'exp'(y = base + a·e^(−k·x): 식는 온도·회복 심박, base 는 다가가는 값 — 방 온도·쉴 때 심박을 알면 base: 값)|'invsq'(y=a/x²)|'power'(y=a·x^b, 빛 세기의 지수 ≈ −2 확인)|'auto'. 계열마다 { fit, base, color, line: true(점 잇기), shape: 'square'|'triangle'|'diamond'(점 모양, 기본 동그라미) } 를 따로 줄 수 있고(앱으로 잰 값과 손으로 센 값처럼 같은 양을 두 방법으로 잰 계열은 색과 함께 shape 도 달리 — 흑백 인쇄·색을 못 가리는 사람도 구별, 범례에도 같은 모양), 아래 범례에 계열마다 식·R²(exp 는 k·반감 시간, power 는 지수)가 자동으로 나옵니다(휴대폰에서 줄바꿈). exp 범례 낱말은 halfLabel: '반쯤 회복' 으로 바꿀 수 있음.\n  · 색: 안 주면 app.lab.colors 차례(['#e8590c','#1c7ed6','#2f9e44','#ae3ec9','#f08c00','#0ca678','#d6336c','#5c7cfa']). 모둠 색을 끝까지 고정하려면(어떤 모둠만 보이거나 차례가 바뀌어도) N모둠 계열에 color: 'var(--cN)' (예: 3모둠 → 'var(--c3)') 를 주고 칩·표도 같은 var(--cN) 으로 칠하세요. color: 'var(--primary)' 같은 다른 디자인 색도 됨.\n  · 기준선·이론선(점선): refs: [{ y: 22, label: '방 온도' }, { x: 5, label: '5분' }, { slope: 4.03, intercept: 0, label: '이론 g=9.8' }, { fn: (x) => 4 / (x * x), label: '역제곱' }] (color 선택).\n  · 세로축 범위: 기본은 두 축 모두 0 부터(비례·원점 확인용). 식는 물 온도·심박·중화 온도처럼 값이 0 에서 먼 시간 기록은 zero: 'x' (가로축만 0 부터, 세로축은 값 둘레로 — 0 부터면 곡선이 납작해 보임), 둘 다 값 둘레로는 zero: false.\n  · 로그 눈금: log: 'xy' (또는 true; 'x'·'y' 한쪽만) — 0 이하 값은 빠짐. 예: { fit: 'power', log: 'xy' } 면 직선 기울기 = 지수.\n  · 바꾸기 g.update({ series }) · g.update({ fit: 'quad' }), 실시간 g.add('1모둠', { x: 초, y: 값 }, 색) (app.ble: app.on('ble:data', d => g.add(d.label, { x: (d.at - 시작) / 1000, y: d.value }, d.color))), 지우기 g.clear(), 그림 저장 g.downloadPng('이름').\n  · 인쇄 보고서: 숨은 칸(print-only·다른 화면)에 그린 그래프도 보이게 되거나 인쇄할 때 저절로 다시 그려집니다. 보고서에 넣을 때는 reportEl.appendChild(g.toImage()) — 범례(식·R²)까지 든 <img> 라 어디서든 그대로 인쇄됩니다(g.toDataUrl() 은 주소 글자). svg 를 복사하지 말고 toImage 를 쓰세요.\n  · 계산만: app.lab.fit(points, type, { base }) 또는 app.lab.fit(xs, ys, type, { base }) → 늘 { type, n, eq: 'y = 2.01x + 0.300', f(x), r2, err(자료가 모자랄 때 쉬운 말, 이때 다른 값 없음) } 에 더해 prop/linear: { a(=slope 기울기), b(=intercept 절편) } · quad: { a, b, c } · exp: { base, a, k(빠르기 상수, 1/x 단위), tau(=1/k), half(차이가 절반이 되는 x = ln2/k) } · invsq: { a } · power: { a, b(=exponent 지수), r2(로그-로그 직선의 R²) }. 화면의 표·요약 숫자는 그래프와 같게 g.fits()[i] (= [{ label, ...위 결과 }], 계열 차례) 를 쓰거나 그래프와 똑같은 type·base 로 app.lab.fit 을 부르세요 — 같은 입력이면 같은 수가 나옵니다. 따로 다른 방식으로 다시 계산하지 마세요.\n  · 조건별 비교(찬물·뜨거운 물처럼 x 가 숫자가 아닐 때)는 막대: const b = app.lab.bars('#칸', { x: '물 온도', y: '녹는 시간 (s)', groups: [{ label: '찬물', values: [92, 88, 97] }, …] }) — 평균 막대·±표준편차·각 회 점·튀는 값 빨간 점(평균에서 뺌)이 자동. 튀는 값을 빼지 않고 모든 값으로 평균 내려면 outliers: false, 튀는 기준만 바꾸려면 tol: 0.3. b.set('찬물', [값…]) · b.update({ groups }) · b.stats() · b.toImage() · b.downloadPng('이름').\n  · app.lab.stats(values, { tol: 0.2 }) → { n, mean, sd(표본 표준편차), min, max, median, outliers, trend, kept: { n, mean, sd }(튀는 값을 뺀 값) } — 튀는 값을 \"계산에서 빼요\" 라고 표시했으면 평균·표준편차는 kept 를 쓰세요(mean 은 모두 넣은 값). 같은 양을 여러 번 잰 값(1회·2회·3회)에만 쓰세요. outliers = 넘긴 배열에서의 자리 번호(빈칸 포함, 0부터), 3개 이상일 때 중앙값과 tol(20%)보다 더 다른 값(4개 이상이면 통계로 크게 벗어난 값도), 절반 이상은 고르지 않음. 시간 기록(0분·1분…의 온도)에는 쓰지 마세요 — 처음 값이 튀는 값으로 잡힙니다(꾸준히 오르내리는 5개 이상이면 trend: true, outliers []).\n  · app.lab.errorRate(측정값, 이론값) → 부호 없는 % (못 구하면 null), { signed: true } 면 크면 +. app.lab.sig(값, 3) → 유효숫자 3개 글자.\n  · 표 내보내기 app.lab.downloadCsv('측정값', rows, ['모둠', '시간(분)', '온도(°C)']) — rows 는 배열의 배열([['1모둠', 0, 80], …], 머리글 차례대로) 또는 객체 배열(이때 머리글이 곧 객체 열쇠: [{ 모둠: '1모둠', '시간(분)': 0 }]). 소수 찌꺼기는 12자리로 다듬고 엑셀에서 한글이 안 깨짐.",
};
