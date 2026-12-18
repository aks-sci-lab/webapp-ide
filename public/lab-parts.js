// ⚡ 미리 만든 실험 부품 (순수 — 브라우저·서버 공용)
// 🧭 길잡이에서 🧪 실험 틀을 골라 만들 때, AI 가 칸마다 코드를 쓰는 대신 실험 레시피(public/lab-recipes.js)에서
// 칸 4개(준비·측정·분석·보고서)와 화면 이동 탭 칸을 바로 만든다. 약속 문서: docs/design/실험-부품-약속.md
//
// 레시피는 늘 인자({ recipe })로 받을 수 있다. 인자를 안 주면 public/lab-recipes.js 의 labRecipe 로 찾는다
// (시험은 setLabRecipeLookup 으로 찾기 함수를 잠깐 바꿀 수 있고, null 을 주면 labRecipe 로 돌아간다).
import { labTemplate, templateItems, templateFor } from './lab-templates.js';
import { APP_KINDS, KIND_QUESTIONS, normalizeSpec, normalizeDesign, REPORT_SUBMIT_LINE, EXTRA_SCREENS } from './guide.js';
import { phoneOnly, devicesOf } from './screen-devices.js';
import { labRecipe } from './lab-recipes.js';

export const LAB_PARTS_VERSION = 1;
export const LAB_SCREENS = ['prep', 'measure', 'analysis', 'report'];
export const LAB_REGIONS = { prep: 'prep-main', measure: 'mea-main', analysis: 'ana-main', report: 'rep-main' };
export const LAB_TABS = { prep: 'prep-tabs', measure: 'mea-tabs', analysis: 'ana-tabs', report: 'rep-tabs' };
// 🖥 선생님 큰 화면(칠판): 길잡이 EXTRA_SCREENS.board — 요청서에 있을 때만 (선생님 화면, 학생에게는 숨음)
export const LAB_EXTRA = { board: { region: 'board-main', tabs: 'board-tabs' } };

let lookup = labRecipe;
export function setLabRecipeLookup(fn) { lookup = typeof fn === 'function' ? fn : labRecipe; }

const MARK = `⚡ 미리 만든 실험 부품 v${LAB_PARTS_VERSION} 로 만든 칸`;
const LINE_MAX = 400; // normalizeSpec 이 요청서 줄을 자르는 길이 — 틀의 긴 줄도 같은 길이로 맞춰 견준다

// ───────────── 요청서가 부품만으로 되는지 ─────────────
// 길잡이 실험 질문의 보기 글 → 보기. 부품이 맡는 보기(SUPPORTED)와 못 맡는 보기를 가른다
const FEATURE = new Map();
for (const q of KIND_QUESTIONS.lab) for (const o of q.options) if (o.feature) FEATURE.set(o.feature.slice(0, LINE_MAX), { q: q.id, id: o.id, label: o.label, screen: o.screen });
const SUPPORTED = { measure: ['type', 'sensor', 'camera', 'motion', 'sound', 'light', 'repeat', 'timer'], graph: ['fit', 'compare', 'error', 'live'], flow: ['safety', 'steps', 'board'], result: ['report', 'csv', 'png'] };
const SENSOR_METHODS = ['sensor', 'camera', 'motion', 'sound', 'light'];
// 실험 수업 종류가 기본으로 넣는 줄 (표·색 표시·결론 칸·모둠 비교 — 부품이 모두 만든다)
const BOARD_LINES = EXTRA_SCREENS.board.items.map((t) => String(t).trim().slice(0, 400));
const BASE_LINES = new Map(APP_KINDS.find((k) => k.id === 'lab').screens.map((x) => [x.id, x.items.map((t) => String(t).trim().slice(0, 400))]));
const clip = (t) => String(t ?? '').trim().slice(0, LINE_MAX);

// 식이 식 하나로 읽히는지 (레시피의 식은 우리가 쓴 글이라 만든 앱 코드에 그대로 끼워 넣는다)
// "(식)" 으로도 "[식]" 으로도 읽혀야 한다 — 식 밖으로 빠져나가는 글(예: "1); 다른 일(); (2")은 둘 중 하나가 막힌다
function exprError(expr, args) {
  const s = String(expr ?? '');
  if (!s.trim()) return '식이 비어 있어요';
  try { new Function(...args, `return (${s}\n);`); new Function(...args, `return [${s}\n];`); } catch (e) { if (e instanceof SyntaxError) return e.message; }
  return '';
}
function recipeProblem(rec) {
  if (!rec || typeof rec !== 'object' || !Array.isArray(rec.cols) || !rec.cols.length || !Array.isArray(rec.results)) return '레시피 모양이 맞지 않아요';
  const keys = new Set();
  for (const c of rec.cols) {
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(String(c?.key))) return `열 이름표 ${c?.key} 가 맞지 않아요`;
    keys.add(c.key);
  }
  const ys = [].concat(rec.y);
  if (!keys.has(rec.x) || ys.some((k) => !keys.has(k))) return '그래프 축 열이 표에 없어요';
  if (rec.chart !== 'xy' && rec.chart !== 'bars') return '그래프 종류를 알 수 없어요';
  if (rec.chart === 'bars' && rec.cols.find((c) => c.key === rec.x)?.type !== 'choice') return '막대 그래프의 조건 열은 고르기 열이어야 해요';
  const E = [
    ...rec.cols.filter((c) => !c.input).map((c) => [c.calc, ['r', 'c', 'prev']]),
    ...rec.cols.filter((c) => c.check).map((c) => [c.check, ['v', 'r', 'c']]),
    ...(rec.consts || []).filter((c) => c.check).map((c) => [c.check, ['v', 'r', 'c']]),
    ...(rec.fitUse ? [[rec.fitUse, ['r', 'c']]] : []),
    ...(rec.base ? [[rec.base, ['c']]] : []),
    ...rec.results.map((r) => [r.calc, ['fit', 'c', 'pts', 'rows', 'stats']]),
    ...rec.results.filter((r) => typeof r.theory === 'string').map((r) => [r.theory, ['c']]),
    ...Object.values(rec.sensors || {}).map((s) => [s.read, ['res', 'c']]),
    ...(rec.refs || []).flatMap((r) => ['y', 'x', 'slope', 'intercept'].filter((k) => r[k] != null).map((k) => [r[k], ['c', 'fit']])),
  ];
  for (const [expr, args] of E) { const m = exprError(expr, args); if (m) return `계산 식 "${String(expr).slice(0, 30)}" — ${m}`; }
  return '';
}

function pickRecipe(spec, opts) {
  const id = spec?.template;
  return opts?.recipe || (id ? lookup(id) : null) || null;
}

// 요청서를 훑어 부품이 맡을 보기(flags)와 못 맡는 줄(uncovered)을 가른다
function scan(spec, opts = {}) {
  const s = normalizeSpec(spec);
  const reasons = [];
  const uncovered = [];
  const flags = { boardScreen: false, submitReport: false, send: false, recv: false, phoneSafe: false, board: false, type: false, sensor: false, camera: false, motion: false, sound: false, light: false, repeat: false, timer: false, fit: false, compare: false, error: false, live: false, safety: false, steps: false, report: false, csv: false, png: false, checks: false, tips: false, sample: false, theory: false };
  const tpl = labTemplate(s.template);
  const rec = pickRecipe(s, opts);
  const out = { spec: s, tpl, rec, flags, sensorTpl: false, ok: false, reasons, uncovered };
  if (s.kind !== 'lab') { reasons.push('실험 수업 요청서가 아니에요'); return out; }
  if (!tpl) { reasons.push('실험 틀을 고르지 않아서 미리 만든 부품을 쓸 수 없어요'); return out; }
  if (!rec) { reasons.push(`"${tpl.title}" 실험은 아직 미리 만든 부품이 없어요`); return out; }
  const bad = recipeProblem(rec);
  if (bad) { reasons.push(`"${tpl.title}" 실험의 미리 만든 계산에 문제가 있어요 (${bad})`); return out; }
  const ids = s.screens.map((x) => x.id);
  flags.boardScreen = ids.includes('board');
  const need = flags.boardScreen ? [...LAB_SCREENS, 'board'] : LAB_SCREENS;
  if (ids.length !== need.length || need.some((id) => !ids.includes(id))) {
    reasons.push('화면이 준비·측정·분석·보고서 넷(선생님 큰 화면은 하나 더)이 아니에요. 화면을 더하거나 뺀 요청서는 미리 만든 부품으로 만들 수 없어요');
  }
  if (normalizeDesign(s.design).nav === 'one') reasons.push('"한 화면에 모두" 보기는 미리 만든 부품으로 만들 수 없어요');
  // 틀이 요청서에 넣는 줄 (센서 장치로 재는 판과 아닌 판 둘 다)
  const lines = { false: templateItems(tpl, { sensor: false }), true: templateItems(tpl, { sensor: true }) };
  const tplLine = (sid, text, sensor) => (lines[sensor][sid] || []).some((l) => clip(l) === text);
  for (const sc of s.screens) {
    for (const it of sc.items) {
      const text = clip(it.text);
      const f = FEATURE.get(text);
      const sensorLine = tplLine(sc.id, text, true) && !tplLine(sc.id, text, false);
      if (sensorLine) out.sensorTpl = true;
      if (tplLine(sc.id, text, false) || tplLine(sc.id, text, true)) {
        if (sc.id === 'prep' && text.startsWith('안전 점검(')) flags.safety = true;
        else if (sc.id === 'prep' && text.startsWith('실험 순서:')) flags.steps = true;
        else if (sc.id === 'measure' && text.startsWith('입력 확인:')) flags.checks = true;
        else if (sc.id === 'measure' && text.startsWith('도움말:')) flags.tips = true;
        else if (sc.id === 'measure' && text.startsWith('"예시 자료"')) flags.sample = true;
        else if (sc.id === 'analysis' && text.startsWith('이론값 비교:')) flags.theory = true;
        else if (sc.id === 'analysis' && /그래프: 가로/.test(text)) flags.fit = true;
        continue;
      }
      if ((BASE_LINES.get(sc.id) || []).includes(text)) continue;
      if (text === clip(REPORT_SUBMIT_LINE)) {
        if (sc.id === 'report' && flags.boardScreen) { flags.submitReport = true; continue; }
        uncovered.push({ screen: sc.id, text: it.text }); reasons.push('보고서를 선생님 컴퓨터로 내는 줄은 선생님 큰 화면이 없으면 미리 만든 부품으로 만들 수 없어요'); continue;
      }
      if (sc.id === 'board' && BOARD_LINES.includes(text)) continue;
      if (f) {
        if (!(SUPPORTED[f.q] || []).includes(f.id)) { uncovered.push({ screen: sc.id, text: it.text }); reasons.push(`"${f.label}" 은(는) 미리 만든 부품으로 만들 수 없어요`); continue; }
        if (f.screen && f.screen !== sc.id && !(f.id === 'live' && ['measure', 'analysis'].includes(sc.id))) { uncovered.push({ screen: sc.id, text: it.text }); reasons.push(`"${f.label}" 줄이 다른 화면으로 옮겨져 있어요`); continue; }
        if (SENSOR_METHODS.includes(f.id) && !rec.sensors?.[f.id]) { uncovered.push({ screen: sc.id, text: it.text }); reasons.push(`"${f.label}" 은(는) 이 실험의 미리 만든 부품에 없어요`); continue; }
        flags[f.id] = true;
        continue;
      }
      uncovered.push({ screen: sc.id, text: it.text });
      reasons.push(`"${sc.title}" 화면의 "${text.length > 26 ? `${text.slice(0, 26)}…` : text}" 줄은 고쳐 쓰셨거나 미리 만든 부품에 없어요`);
    }
  }
  if (flags.theory && !rec.results.some((r) => r.theory != null)) flags.theory = false;
  if (flags.error && rec.results.some((r) => r.theory != null)) flags.theory = true;
  // 휴대폰에서만 재고 분석은 다른 기기(노트북·태블릿)에서 하면: 값을 넘기는 길(칠판 연결·손으로 적기)을 만든다.
  // 분석을 휴대폰에서 하는데 보고서만 다른 기기면 그 기기에는 값이 없어서 범위 밖
  const dev = (id) => devicesOf(s.screens.find((x) => x.id === id));
  const away = (d) => d.length > 0 && !d.includes('phone');
  if (phoneOnly(dev('measure'))) {
    if (away(dev('analysis'))) {
      flags.send = true; flags.recv = true;
      flags.phoneSafe = flags.safety && away(dev('prep'));
    } else if (away(dev('report'))) reasons.push('분석은 휴대폰에서 하는데 보고서는 다른 기기에서 쓰는 요청서는 미리 만든 부품으로 만들 수 없어요');
  }
  out.ok = !reasons.length;
  out.reasons = [...new Set(reasons)];
  return out;
}

export function labPartsPlan(spec, opts = {}) {
  const r = scan(spec, opts);
  return { ok: r.ok, reasons: r.reasons, uncovered: r.uncovered };
}

// ───────────── 칸 코드 만들기 ─────────────
// 칸 코드는 칸 AI 와 같은 규칙(lib/ai.js SYSTEM·RUNTIME_CONTRACT)을 지킨다: root.querySelector 만, 색은 var(--…), 숨김은 hidden,
// prompt() 없음, 사람이 넣은 글은 esc/textContent. 그래프·통계는 app.lab, 센서는 각 모듈, 인쇄는 app.print.
const fn = (args, expr) => `function (${args}) { return (${expr}); }`;
const J = (v) => JSON.stringify(v);
const NUM_OR_FN = (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? fn('c', v) : 'null');

// 레시피 → 칸 코드가 읽는 설정(JSON) + 식 함수들
function configFor(rec, tpl, flags, sensors) {
  const cfg = {
    id: rec.id, title: tpl.title, goal: tpl.goal, chart: rec.chart, x: rec.x, y: rec.y, xLabel: rec.xLabel, yLabel: rec.yLabel,
    fit: rec.fit || 'none', zero: rec.zero ?? true, repeat: !!rec.repeat,
    cols: rec.cols.map((c) => ({ key: c.key, label: c.label, unit: c.unit || '', input: !!c.input, type: c.type || 'number', options: c.options || [], digits: c.digits || 3, check: !!c.check })),
    consts: (rec.consts || []).map((k) => ({ key: k.key, label: k.label, unit: k.unit || '', check: !!k.check })),
    conds: rec.chart === 'bars' ? (rec.cols.find((c) => c.key === rec.x)?.options || []) : [],
    results: rec.results.map((r) => ({ key: r.key, label: r.label, unit: r.unit || '', primary: !!r.primary, digits: r.digits || 3, theory: r.theory != null })),
    sample: { rows: rec.sample?.rows || [], consts: rec.sample?.consts || {} },
    sensors: sensors.map((s) => ({ method: s.method, ns: s.ns, col: s.col, fill: Array.isArray(s.fillNext) && s.fillNext.length ? s.fillNext : [s.col], call: s.call, seconds: s.seconds || 10, practice: s.practice || null, blePractice: s.blePractice || '', note: s.note || '' })),
    flags,
  };
  const forms = [
    `const CALC = {${rec.cols.filter((c) => !c.input).map((c) => ` ${c.key}: ${fn('r, c, prev', c.calc)}`).join(',')} };`,
    `const CHECK = {${rec.cols.filter((c) => c.input && c.check).map((c) => ` ${c.key}: ${fn('v, r, c', c.check)}`).join(',')} };`,
    `const CCHECK = {${(rec.consts || []).filter((c) => c.check).map((c) => ` ${c.key}: ${fn('v, r, c', c.check)}`).join(',')} };`,
    `const FIT_USE = ${rec.fitUse ? fn('r, c', rec.fitUse) : 'null'};`,
    `const BASE = ${rec.base ? fn('c', rec.base) : 'null'};`,
    `const REFS = [${(rec.refs || []).map((r) => `function (c, fit) { return { label: ${J(String(r.label || ''))}${['y', 'x', 'slope', 'intercept'].filter((k) => r[k] != null).map((k) => `, ${k}: (${r[k]})`).join('')} }; }`).join(', ')}];`,
    `const RES = {${rec.results.map((r) => ` ${r.key}: ${fn('fit, c, pts, rows, stats', r.calc)}`).join(',')} };`,
    `const THEORY = {${rec.results.filter((r) => r.theory != null).map((r) => ` ${r.key}: ${NUM_OR_FN(r.theory)}`).join(',')} };`,
    `const READ = {${sensors.map((s) => ` ${s.method}: ${fn('res, c', s.read)}`).join(',')} };`,
  ];
  return `const CFG = ${J(cfg)};\n${forms.join('\n')}\n`;
}

// 측정·분석·보고서 칸이 함께 쓰는 계산·그래프 바탕 (칸마다 같은 글을 앞에 붙임 — 칸은 서로의 코드를 못 부름)
const ENGINE = String.raw`
const INPUTS = CFG.cols.filter(function (c) { return c.input; });
const CALCS = CFG.cols.filter(function (c) { return !c.input; });
const isNum = function (col) { return !col.type || col.type === 'number'; };
const num = function (v) { if (v === null || v === undefined || v === '') return NaN; const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim()); return Number.isFinite(n) ? n : NaN; };
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); };
const sig = function (v, d) { return Number.isFinite(v) ? app.lab.sig(v, d || 3) : '—'; };
const head = function (c) { return c.label + (c.unit ? '(' + c.unit + ')' : ''); };
const blankVal = function (v) { return v === undefined || v === null || String(v).trim() === ''; };
const isBlankRow = function (r) { return INPUTS.every(function (col) { return blankVal(r[col.key]); }); };
const newId = function () { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
const freshData = function () { return { v: 1, groupCount: 6, groups: {} }; };
const normData = function (d) {
  if (!d || typeof d !== 'object') return freshData();
  if (!d.groups || typeof d.groups !== 'object') d.groups = {};
  const n = Math.round(Number(d.groupCount));
  d.groupCount = n >= 1 && n <= 8 ? n : 6;
  return d;
};
const groupNames = function (d) { return Array.from({ length: d.groupCount }, function (_, i) { return (i + 1) + '모둠'; }); };
const readGroup = function (d, name) { const g = (d.groups && d.groups[name]) || {}; return { rows: Array.isArray(g.rows) ? g.rows : [], consts: g.consts && typeof g.consts === 'object' ? g.consts : {} }; };
const constsOf = function (g) { const o = {}; CFG.consts.forEach(function (k) { o[k.key] = num(g.consts[k.key]); }); return o; };
const colorOf = function (name) { const i = parseInt(name, 10); return 'var(--c' + ((((isNaN(i) ? 1 : i) - 1) % 6) + 1) + ')'; };
const usedRows = function (g) { return g.rows.filter(function (r) { return !isBlankRow(r); }); };

// 같은 줄의 입력 열은 숫자로, 계산 열은 레시피 식으로 (값이 모자라면 NaN → 빈칸)
function computeRows(rows, c) {
  let prev = null;
  return rows.map(function (src) {
    const r = { id: src.id };
    INPUTS.forEach(function (col) { r[col.key] = isNum(col) ? num(src[col.key]) : (src[col.key] == null ? '' : String(src[col.key])); });
    CALCS.forEach(function (col) {
      let v = NaN;
      try { v = CALC[col.key](r, c, prev); } catch (e) { v = NaN; }
      r[col.key] = typeof v === 'number' && Number.isFinite(v) ? v : NaN;
    });
    prev = r;
    return r;
  });
}

// 그래프 점: 같은 x 는 평균 낸 점으로, 추세선에서 뺄 줄(fitUse 가 거짓)은 따로
function pointsOf(rows, c) {
  const use = [], off = [];
  rows.forEach(function (r) {
    const x = r[CFG.x], y = r[CFG.y];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    let ok = true;
    if (FIT_USE) { try { ok = !!FIT_USE(r, c); } catch (e) { ok = true; } }
    (ok ? use : off).push({ x: x, y: y });
  });
  let pts = use;
  if (CFG.repeat) {
    const m = new Map();
    use.forEach(function (p) { const a = m.get(p.x) || { x: p.x, s: 0, n: 0 }; a.s += p.y; a.n++; m.set(p.x, a); });
    pts = Array.from(m.values()).map(function (a) { return { x: a.x, y: a.s / a.n }; });
  }
  pts.sort(function (a, b) { return a.x - b.x; });
  return { pts: pts, off: off };
}
const valuesFor = function (rows, cond) {
  const out = [];
  rows.filter(function (r) { return r[CFG.x] === cond; }).forEach(function (r) { [].concat(CFG.y).forEach(function (k) { if (Number.isFinite(r[k])) out.push(r[k]); }); });
  return out;
};
const baseOf = function (c) { if (!BASE) return undefined; try { const b = BASE(c); return Number.isFinite(b) ? b : undefined; } catch (e) { return undefined; } };

const theoryOf = function (key, c) {
  let th = THEORY[key];
  if (typeof th === 'function') { try { th = th(c); } catch (e) { th = NaN; } }
  return typeof th === 'number' && Number.isFinite(th) ? th : NaN;
};

// 모둠 하나의 계산 결과 (분석 칸의 lab:result·화면의 결과 카드·보고서가 모두 이것 하나로)
function summarize(g) {
  const c = constsOf(g);
  const rows = computeRows(usedRows(g), c);
  let fit = null, pts = [], stats = {};
  if (CFG.chart === 'xy') {
    pts = pointsOf(rows, c).pts;
    fit = app.lab.fit(pts, CFG.fit, { base: baseOf(c) });
  } else {
    CFG.conds.forEach(function (cond) { stats[cond] = app.lab.stats(valuesFor(rows, cond)); });
  }
  const values = {}, errorRate = {};
  CFG.results.forEach(function (res) {
    let v = NaN;
    try { v = RES[res.key](fit || {}, c, pts, rows, stats); } catch (e) { v = NaN; }
    values[res.key] = typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? v : null);
    if (res.theory && typeof values[res.key] === 'number') {
      const th = theoryOf(res.key, c);
      const er = app.lab.errorRate(values[res.key], th);
      if (er != null) { errorRate[res.key] = er; }
    }
  });
  return { n: rows.length, fit: fit && !fit.err ? { type: fit.type, eq: fit.eq, r2: fit.r2 == null ? null : fit.r2 } : null, fitErr: fit && fit.err ? fit.err : '', values: values, errorRate: errorRate };
}
const showValue = function (res, v) { return typeof v === 'string' ? (v || '—') : sig(v, res.digits); };

function refsOf(c, fit) {
  const out = [];
  REFS.forEach(function (f) {
    let r = null;
    try { r = f(c, fit || {}); } catch (e) { r = null; }
    if (!r) return;
    const ok = ['y', 'x', 'slope', 'intercept'].every(function (k) { return !(k in r) || Number.isFinite(r[k]); });
    if (ok && ('y' in r || 'x' in r || 'slope' in r)) out.push(r);
  });
  return out;
}

// el(비어 있는 칸)에 고른 모둠들의 그래프를 그린다 (이미 있으면 바꾸기). 돌려주는 값: app.lab 그래프 손잡이
function drawChart(el, names, data, opts) {
  const height = (opts && opts.height) || 260;
  let o;
  if (CFG.chart === 'bars') {
    const groups = [];
    names.forEach(function (n) {
      const g = readGroup(data, n);
      const rows = computeRows(usedRows(g), constsOf(g));
      CFG.conds.forEach(function (cond) { groups.push({ label: names.length > 1 ? cond + ' · ' + n : cond, values: valuesFor(rows, cond), color: names.length > 1 ? colorOf(n) : undefined }); });
    });
    o = { x: CFG.xLabel, y: CFG.yLabel, groups: groups, height: height };
  } else {
    const series = [], offs = [];
    let c0 = null, fit0 = null;
    names.forEach(function (n, i) {
      const g = readGroup(data, n), c = constsOf(g);
      const p = pointsOf(computeRows(usedRows(g), c), c);
      if (i === 0) { c0 = c; fit0 = app.lab.fit(p.pts, CFG.fit, { base: baseOf(c) }); }
      series.push({ label: n, points: p.pts, color: colorOf(n), base: baseOf(c) });
      if (p.off.length) offs.push({ label: n + ' (추세선에서 뺀 점)', points: p.off, color: 'var(--danger)', fit: 'none', shape: 'diamond' });
    });
    o = { x: CFG.xLabel, y: CFG.yLabel, fit: CFG.fit, zero: CFG.zero, series: series.concat(offs), refs: refsOf(c0 || {}, fit0), height: height };
  }
  if (!el.__lab) el.__lab = CFG.chart === 'bars' ? app.lab.bars(el, o) : app.lab.chart(el, o);
  else el.__lab.update(o);
  return el.__lab;
}

// 모든 모둠의 측정값을 엑셀 파일로
function exportCsv(data) {
  const rows = [];
  groupNames(data).forEach(function (name) {
    const g = readGroup(data, name);
    computeRows(usedRows(g), constsOf(g)).forEach(function (r) {
      rows.push([name].concat(CFG.cols.map(function (col) { const v = r[col.key]; return typeof v === 'number' ? (Number.isFinite(v) ? v : '') : v; })));
    });
  });
  app.lab.downloadCsv(CFG.title + ' 측정값', rows, ['모둠'].concat(CFG.cols.map(head)));
}
`;

// 모든 칸 공통 모양 (색은 토큰, 글씨는 --font-size 기준 em, 모서리는 --radius)
const BASE_CSS = `:scope { display: block; height: 100%; overflow: auto; box-sizing: border-box; padding: 0.8em; background: var(--bg); color: var(--text); font-size: var(--font-size); }
:scope * { box-sizing: border-box; }
:scope h2 { margin: 0 0 0.5em; font-size: 1.25em; }
:scope h3 { margin: 0 0 0.4em; font-size: 1.05em; }
:scope p { margin: 0 0 0.5em; }
:scope .lp-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 0.8em; margin: 0 0 0.8em; }
:scope small { font-size: 0.9em; }
:scope .lp-muted { color: var(--muted); font-size: 0.9em; }
:scope button { min-height: 44px; padding: 0.4em 0.9em; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; cursor: pointer; }
:scope button.lp-main { background: var(--primary); border-color: var(--primary); color: var(--bg); font-weight: 700; }
:scope button:disabled { opacity: 0.5; cursor: not-allowed; }
:scope input, :scope select, :scope textarea { min-height: 44px; max-width: 100%; padding: 0.3em 0.5em; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg); color: var(--text); font: inherit; }
:scope textarea { width: 100%; min-height: 5em; resize: vertical; }
:scope .lp-chips { display: flex; flex-wrap: wrap; gap: 0.4em; margin: 0 0 0.8em; }
:scope .lp-chip { --chip: var(--primary); min-width: 44px; border-color: var(--chip); }
:scope .lp-chip[aria-pressed="true"] { background: var(--chip); color: #fff; font-weight: 700; }
:scope .lp-row { display: flex; flex-wrap: wrap; gap: 0.5em; align-items: center; margin: 0 0 0.6em; }
:scope .lp-bar { display: flex; flex-wrap: wrap; gap: 0.5em; margin: 0.6em 0 0; }
:scope .lp-status { min-height: 1.4em; margin: 0.4em 0; color: var(--muted); }
:scope .lp-warn { color: var(--danger); }
:scope .lp-ok { color: var(--ok); }
:scope .lp-2col > * { min-width: 0; }
@media (min-width: 760px) {
  :scope .lp-2col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 0.8em; align-items: start; }
}
:scope dialog { max-width: calc(100vw - 2em); border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); }
`;

const dialogHtml = '<dialog class="lp-ask"><form method="dialog"><h3 class="lp-ask-title">확인</h3><p class="lp-ask-text"></p><div class="lp-bar"><button value="no">하지 않기</button><button value="yes" class="lp-main">네, 그대로 해요</button></div></form></dialog>';
// 확인 팝업 (화면 가운데, 제목 줄을 끌어 옮길 수 있음 — <dialog> 라서 제작기 공통 처리)
const ASK_JS = String.raw`
const askBox = root.querySelector('.lp-ask');
function ask(title, text) {
  return new Promise(function (resolve) {
    askBox.querySelector('.lp-ask-title').textContent = title;
    askBox.querySelector('.lp-ask-text').textContent = text;
    askBox.addEventListener('close', function () { resolve(askBox.returnValue === 'yes'); }, { once: true });
    askBox.returnValue = 'no';
    askBox.showModal();
  });
}
`;

// ───────────── 🧪 실험 준비 (prep-main) ─────────────
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function prepRegion(t, fl) {
  const html = `<div class="pp">
  <h2>${escHtml(t.icon || '🧪')} ${escHtml(t.title)}</h2>
  <div class="lp-2col"><div>
  <section class="lp-card"><h3>🎯 목표</h3><p>${escHtml(t.goal)}</p></section>
  <section class="lp-card"><h3>🧰 준비물</h3><ul class="pp-list">${t.materials.map((m) => `<li>${escHtml(m)}</li>`).join('')}</ul></section>
  <section class="lp-card"><h3>🔬 변인 (무엇을 바꾸고, 무엇을 재고, 무엇을 같게 하나요)</h3>
    <dl class="pp-vars"><dt>바꾼 것</dt><dd>${escHtml(t.vars.change)}</dd><dt>잰 것</dt><dd>${escHtml(t.vars.measure)}</dd><dt>같게 한 것</dt><dd>${escHtml(t.vars.same)}</dd></dl></section>
  </div><div>
${fl.safety ? `  <section class="lp-card"><h3>🦺 안전 점검</h3><p class="lp-muted">모두 체크해야 측정을 시작할 수 있어요.</p><ul class="pp-safe"></ul><p class="pp-safe-state lp-status" role="status"></p></section>\n` : ''}${fl.steps ? `  <section class="lp-card"><h3>🪜 실험 순서</h3><div class="pp-big" aria-live="polite"></div>
    <div class="lp-bar"><button type="button" class="pp-prev">← 앞 단계</button><button type="button" class="pp-next lp-main">다음 단계 →</button></div><ol class="pp-steps"></ol></section>\n` : ''}${fl.safety || fl.steps ? `  <section class="lp-card pp-edit-card"><button type="button" class="pp-edit-open">✏️ ${fl.safety && fl.steps ? '안전 점검·실험 순서' : fl.safety ? '안전 점검' : '실험 순서'} 글 고치기</button>
    <div class="pp-edit" hidden>
      ${fl.safety ? '<label>안전 점검 (한 줄에 하나)<textarea class="pp-e-safe" rows="5"></textarea></label>' : ''}
      ${fl.steps ? '<label>실험 순서 (한 줄에 한 단계)<textarea class="pp-e-steps" rows="6"></textarea></label>' : ''}
      <div class="lp-bar"><button type="button" class="pp-e-save lp-main">저장하기</button><button type="button" class="pp-e-reset">처음 글로 되돌리기</button><button type="button" class="pp-e-cancel">닫기</button></div>
    </div></section>\n` : ''}  ${fl.recv ? '<p class="lp-muted">📲 측정은 모둠 휴대폰에서 해요. 잰 값은 📈 분석 화면에서 받아 오거나 손으로 적어요.</p>' : ''}<div class="lp-bar"><button type="button" class="pp-go lp-main">${fl.recv ? '📈 분석하러 가기 →' : '📏 측정하러 가기 →'}</button></div>
  </div></div>
</div>`;
  const css = `${BASE_CSS}
:scope .pp-list { margin: 0; padding-left: 1.3em; }
:scope .pp-vars { margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 0.3em 0.8em; }
:scope .pp-vars dt { font-weight: 700; color: var(--muted); }
:scope .pp-vars dd { margin: 0; }
:scope .pp-safe { list-style: none; margin: 0; padding: 0; }
:scope .pp-safe label { display: flex; gap: 0.6em; align-items: flex-start; padding: 0.4em 0; min-height: 44px; }
:scope .pp-safe input { flex: none; width: 1.4em; height: 1.4em; min-height: 0; margin-top: 0.15em; }
:scope .pp-big { font-size: 1.35em; font-weight: 700; padding: 0.6em; border-radius: var(--radius); background: var(--bg); border: 2px solid var(--primary); }
:scope .pp-big small { display: block; color: var(--muted); font-size: 0.65em; font-weight: 400; }
:scope .pp-steps { margin: 0.6em 0 0; padding-left: 1.4em; }
:scope .pp-steps li { padding: 0.2em 0.4em; border-radius: var(--radius); cursor: pointer; }
:scope .pp-steps li.on { background: var(--primary); color: var(--bg); font-weight: 700; }
:scope .pp-edit label { display: block; margin: 0.6em 0; font-weight: 700; }
`;
  const safeList = fl.safety ? t.safety : [];
  const stepList = fl.steps ? t.steps : [];
  const js = `const SAFE0 = ${J(safeList)};
const STEPS0 = ${J(stepList)};
const HAS_SAFE = ${fl.safety};
const HAS_STEPS = ${fl.steps};
const GO = ${J(fl.recv ? 'analysis' : 'measure')};
` + String.raw`
const $ = function (sel) { return root.querySelector(sel); };
const S = 'prep-main:';
const cleanList = function (v, d) { return Array.isArray(v) && v.length && v.every(function (x) { return typeof x === 'string' && x.trim(); }) ? v.map(function (x) { return x.trim(); }) : d.slice(); };
let safe = cleanList(app.store.get(S + 'safety', null), SAFE0);
let steps = cleanList(app.store.get(S + 'steps', null), STEPS0);
let checks = app.store.get(S + 'checks', {});
if (!checks || typeof checks !== 'object' || Array.isArray(checks)) checks = {};
let step = Math.max(0, Math.round(Number(app.store.get(S + 'step', 0)) || 0));

function renderSafe() {
  if (!HAS_SAFE) return;
  const ul = $('.pp-safe');
  ul.innerHTML = '';
  safe.forEach(function (text, i) {
    const li = document.createElement('li');
    const lab = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox'; box.checked = !!checks[text]; box.dataset.i = String(i);
    const span = document.createElement('span');
    span.textContent = text;
    lab.appendChild(box); lab.appendChild(span); li.appendChild(lab); ul.appendChild(li);
  });
  updateSafe();
}
function updateSafe() {
  const left = safe.filter(function (t) { return !checks[t]; }).length;
  const ok = left === 0;
  const st = $('.pp-safe-state');
  st.textContent = ok ? '✅ 안전 점검을 모두 마쳤어요. 측정을 시작해도 좋아요.' : '🦺 ' + left + '개 더 확인해 주세요.';
  st.classList.toggle('lp-ok', ok);
  app.set('lab:safetyOk', ok);
}
function renderSteps() {
  if (!HAS_STEPS) return;
  step = Math.min(Math.max(0, step), steps.length - 1);
  $('.pp-big').innerHTML = '<small>' + (step + 1) + ' / ' + steps.length + ' 단계</small>';
  $('.pp-big').appendChild(document.createTextNode(steps[step]));
  $('.pp-prev').disabled = step <= 0;
  $('.pp-next').disabled = step >= steps.length - 1;
  const ol = $('.pp-steps');
  ol.innerHTML = '';
  steps.forEach(function (text, i) {
    const li = document.createElement('li');
    li.textContent = text; li.dataset.i = String(i);
    if (i === step) li.className = 'on';
    ol.appendChild(li);
  });
  app.store.set(S + 'step', step);
}

if (HAS_SAFE) {
  $('.pp-safe').addEventListener('change', function (e) {
    const i = Number(e.target.dataset.i);
    if (!(i >= 0)) return;
    checks[safe[i]] = e.target.checked;
    app.store.set(S + 'checks', checks);
    updateSafe();
  });
} else {
  app.set('lab:safetyOk', true);
}
if (HAS_STEPS) {
  $('.pp-prev').addEventListener('click', function () { step--; renderSteps(); });
  $('.pp-next').addEventListener('click', function () { step++; renderSteps(); });
  $('.pp-steps').addEventListener('click', function (e) { const li = e.target.closest('li'); if (li) { step = Number(li.dataset.i); renderSteps(); } });
}
const editBtn = $('.pp-edit-open');
if (editBtn) {
  const box = $('.pp-edit');
  const fill = function () {
    if (HAS_SAFE) $('.pp-e-safe').value = safe.join('\n');
    if (HAS_STEPS) $('.pp-e-steps').value = steps.join('\n');
  };
  const lines = function (el) { return el.value.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); };
  editBtn.addEventListener('click', function () { fill(); box.hidden = !box.hidden; });
  $('.pp-e-cancel').addEventListener('click', function () { box.hidden = true; });
  $('.pp-e-save').addEventListener('click', function () {
    if (HAS_SAFE) { const l = lines($('.pp-e-safe')); if (l.length) { safe = l; app.store.set(S + 'safety', l); checks = {}; app.store.set(S + 'checks', checks); } }
    if (HAS_STEPS) { const l = lines($('.pp-e-steps')); if (l.length) { steps = l; app.store.set(S + 'steps', l); step = 0; } }
    box.hidden = true; renderSafe(); renderSteps();
  });
  $('.pp-e-reset').addEventListener('click', function () {
    safe = SAFE0.slice(); steps = STEPS0.slice(); checks = {}; step = 0;
    app.store.set(S + 'safety', null); app.store.set(S + 'steps', null); app.store.set(S + 'checks', checks);
    fill(); renderSafe(); renderSteps();
  });
}
$('.pp-go').addEventListener('click', function () { app.navigate(GO); });
renderSafe();
renderSteps();
`;
  return { html, css, js };
}

// ───────────── 화면 이동 탭 (…-tabs) ─────────────
const TAB_LABELS = { prep: ['🧪', '준비'], measure: ['📏', '측정'], analysis: ['📈', '분석'], report: ['📝', '보고서'], board: ['🖥', '칠판'] };
// 선생님 큰 화면이 있으면 🖥 칠판 단추도 (학생에게는 선생님 모드가 CSS 로 숨김: lib/teacher-runtime.js teacherCss)
function tabsRegion(nav, board = false) {
  const html = `<nav class="lp-tabs" aria-label="화면 이동">${[...LAB_SCREENS, ...(board ? ['board'] : [])].map((id) => `<button type="button" data-go="${id}"><span class="lp-ico">${TAB_LABELS[id][0]}</span><span class="lp-name">${TAB_LABELS[id][1]}</span></button>`).join('')}</nav>`;
  const side = nav === 'side';
  const css = `:scope { display: block; height: 100%; background: var(--surface); border: 0 solid var(--border); ${nav === 'bottom' ? 'border-top-width: 1px;' : nav === 'top' ? 'border-bottom-width: 1px;' : 'border-right-width: 1px;'} font-size: var(--font-size); box-sizing: border-box; }
:scope .lp-tabs { display: flex; ${side ? 'flex-direction: column;' : ''} height: 100%; gap: 0.2em; padding: 0.2em; box-sizing: border-box; }
:scope button { flex: 1 1 0; min-width: 0; min-height: 44px; display: flex; ${side ? '' : 'flex-direction: column;'} align-items: center; justify-content: center; gap: 0.15em; padding: 0.2em; border: 0; border-radius: var(--radius); background: transparent; color: var(--muted); font: inherit; font-size: 0.9em; cursor: pointer; line-height: 1.2; text-align: center; }
:scope button .lp-ico { font-size: 1.3em; }
:scope button.on { background: var(--primary); color: var(--bg); font-weight: 700; }
${side ? '@media (max-width: 700px) { :scope .lp-tabs { flex-direction: row; } :scope button { flex-direction: column; } }' : ''}
`;
  const js = String.raw`
const btns = root.querySelectorAll('[data-go]');
btns.forEach(function (b) { b.addEventListener('click', function () { app.navigate(b.dataset.go); }); });
function mark(id) {
  btns.forEach(function (b) {
    const on = b.dataset.go === id;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}
mark(app.getScreen());
app.on('screen:change', mark);
`;
  return { html, css, js };
}

// ───────────── 📏 측정 기록 (mea-main) ─────────────
const MEA_SEND_PART = String.raw`
// 📲 휴대폰 → 노트북·태블릿: 표의 입력 값(계산 열은 빼고)을 모둠 이름과 함께 칠판 연결로 보낸다. 같은 기기가 다시 보내면 앞의 것이 바뀐다
function readingsPayload() {
  const g = grp();
  const rows = usedRows(g).map(function (r) {
    const o = {};
    INPUTS.forEach(function (col) {
      if (blankVal(r[col.key])) return;
      if (isNum(col)) { const n = num(r[col.key]); if (Number.isFinite(n)) o[col.key] = n; } else o[col.key] = String(r[col.key]);
    });
    return o;
  });
  const consts = {};
  CFG.consts.forEach(function (k) { const n = num(g.consts[k.key]); if (Number.isFinite(n)) consts[k.key] = n; });
  return { v: 1, template: CFG.id, group: cur, rows: rows, consts: consts };
}
const sendBtn = $('.mea-send');
if (sendBtn) {
  sendBtn.addEventListener('click', async function () {
    const p = readingsPayload();
    if (!p.rows.length) { say('보낼 값이 없어요. 표에 값을 적거나 재 주세요.', true); return; }
    sendBtn.disabled = true;
    try {
      const r = await app.board.send('readings', p, { who: cur });
      if (r.sent) say('✅ ' + cur + ' 값을 보냈어요. 노트북·태블릿의 📈 분석 화면에서 받아 가세요. 고쳐서 다시 보내면 앞의 것이 바뀌어요.');
      else say(r.message || '연결되면 저절로 보내요.');
    } catch (e) { say('보내지 못했어요: ' + (e && e.message ? e.message : e), true); }
    finally { sendBtn.disabled = false; }
  });
  const big = $('.mea-big');
  $('.mea-bigbtn').addEventListener('click', function () {
    const g = grp();
    $('.mea-big-g').textContent = cur;
    const body = $('.mea-big-body');
    body.textContent = '';
    if (CFG.consts.length) { const p = document.createElement('p'); p.textContent = CFG.consts.map(function (k) { return head(k) + ': ' + (blankVal(g.consts[k.key]) ? '—' : g.consts[k.key]); }).join(' · '); body.appendChild(p); }
    const rows = usedRows(g);
    if (!rows.length) { const p = document.createElement('p'); p.textContent = '아직 적은 값이 없어요.'; body.appendChild(p); }
    else {
      const tb = document.createElement('table');
      const hr = document.createElement('tr');
      INPUTS.forEach(function (col) { const th = document.createElement('th'); th.textContent = head(col); hr.appendChild(th); });
      tb.appendChild(hr);
      rows.forEach(function (r) { const tr = document.createElement('tr'); INPUTS.forEach(function (col) { const td = document.createElement('td'); td.textContent = blankVal(r[col.key]) ? '' : String(r[col.key]); tr.appendChild(td); }); tb.appendChild(tr); });
      body.appendChild(tb);
    }
    big.showModal();
  });
  $('.mea-big-close').addEventListener('click', function () { big.close(); });
}

`;

const SENSOR_TITLE = { camera: '❤ 카메라로 맥박', motion: '📱 휴대폰 움직임', sound: '🎤 마이크 소리', light: '💡 빛 세기', sensor: '📶 센서 장치' };

function meaRegion(cfgJs, fl, sensors, t) {
  const hasBle = sensors.some((s) => s.ns === 'ble');
  const html = `<div class="mea">
  <h2>📏 측정 기록</h2>
  <div class="lp-chips mea-chips" role="group" aria-label="모둠 고르기"></div>
  <div class="lp-row"><span class="lp-muted">모둠 수</span><button type="button" class="mea-gminus" aria-label="모둠 하나 줄이기">−</button><b class="mea-gn"></b><button type="button" class="mea-gplus" aria-label="모둠 하나 늘리기">＋</button></div>
${fl.safety && !fl.phoneSafe ? '  <div class="lp-card mea-lock" hidden><b>🦺 안전 점검을 먼저 해 주세요.</b> <button type="button" class="lp-main mea-go-prep">준비로 가기 →</button></div>\n' : ''}${fl.phoneSafe ? `  <div class="lp-card mea-safeq"><b>🦺 안전 확인</b><ul class="lp-muted mea-safelist">${t.safety.map((x) => `<li>${escHtml(x)}</li>`).join('')}</ul><label class="mea-safebox"><input type="checkbox" class="mea-safeok"> 위 안전 점검을 모두 확인했어요</label></div>\n` : ''}  <fieldset class="mea-work"><div class="lp-2col mea-cols">
    <div class="mea-side">
    <div class="lp-card mea-consts" hidden></div>
${fl.send ? '    <div class="lp-card mea-handoff"><h3>📲 노트북·태블릿으로 넘기기</h3><p class="lp-muted">잰 값을 분석할 노트북·태블릿으로 보내요. 같은 교실 Wi-Fi 에서 수업 코드를 넣으면 돼요. 연결이 안 되면 값을 크게 띄워 손으로 옮겨 적어도 돼요.</p><div class="lp-bar"><button type="button" class="lp-main mea-send">📤 노트북으로 보내기</button><button type="button" class="mea-bigbtn">🔍 옮겨 적을 값 크게 보기</button></div></div>\n' : ''}${sensors.map((s) => `    <div class="lp-card mea-sensor" data-sensor="${s.method}"><h3>${SENSOR_TITLE[s.method] || '센서'}</h3><p class="lp-muted mea-note"></p><div class="mea-smount"></div><button type="button" class="lp-main mea-sread">📏 재서 표에 넣기</button></div>\n`).join('')}
${fl.timer ? '    <div class="lp-card mea-timercard"><h3>⏱ 초시계</h3><div class="mea-timer"></div><button type="button" class="mea-puttime">⏱ 잰 시간을 고른 칸에 넣기</button></div>\n' : ''}
    </div>
    <div class="mea-left">
    <div class="lp-card mea-tbl">
      <div class="mea-wrap"><table class="mea-table"><thead></thead><tbody></tbody></table></div>
      <div class="lp-bar"><button type="button" class="mea-add">＋ 줄 더하기</button></div>
      <ul class="mea-hints lp-warn"></ul>
    </div>
${fl.live ? '    <div class="lp-card mea-livecard"><h3>📉 실시간 그래프</h3><div class="mea-live"></div></div>\n' : ''}    </div>
  </div></fieldset>
  <p class="lp-status mea-status" role="status"></p>
  <p class="mea-undo" hidden><span class="mea-undo-text"></span> <button type="button" class="mea-undo-btn">↩ 되돌리기</button></p>
  <div class="lp-bar"><button type="button" class="mea-sample">📋 예시 자료 넣기</button><button type="button" class="mea-clear">이 모둠 값 지우기</button></div>
  ${dialogHtml}
${fl.send ? '  <dialog class="mea-big"><div class="mea-big-box"><h3>🔍 옮겨 적을 값 · <span class="mea-big-g"></span></h3><div class="mea-big-body"></div><div class="lp-bar"><button type="button" class="lp-main mea-big-close">닫기</button></div></div></dialog>\n' : ''}</div>`;
  const css = `${BASE_CSS}
:scope .mea-safebox { display: flex; gap: 0.6em; align-items: center; min-height: 44px; font-weight: 700; }
:scope .mea-safebox input { flex: none; width: 1.4em; height: 1.4em; min-height: 0; }
:scope .mea-safelist { margin: 0.3em 0; padding-left: 1.2em; }
:scope dialog.mea-big { width: min(640px, calc(100vw - 2em)); max-height: calc(100vh - 2em); padding: 0; }
:scope .mea-big-box { display: flex; flex-direction: column; max-height: calc(100vh - 2em); padding: 0.8em; }
:scope .mea-big-body { overflow: auto; min-height: 0; font-size: 1.4em; }
:scope .mea-big-body table { width: 100%; border-collapse: collapse; }
:scope .mea-big-body th, :scope .mea-big-body td { padding: 0.3em 0.4em; border-bottom: 1px solid var(--border); text-align: left; font-variant-numeric: tabular-nums; }
:scope .mea-work { border: 0; padding: 0; margin: 0; min-width: 0; }
:scope .mea-wrap { overflow-x: auto; }
:scope .mea-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.9em; }
:scope .mea-table th { padding: 0.2em 0.1em; font-size: 0.9em; color: var(--muted); font-weight: 700; word-break: keep-all; overflow-wrap: anywhere; vertical-align: bottom; }
:scope .mea-table td { padding: 0.15em; vertical-align: middle; }
:scope .mea-table input, :scope .mea-table select { width: 100%; min-width: 0; padding: 0.2em 0.25em; }
:scope .mea-table .calc { text-align: center; color: var(--muted); background: var(--bg); border-radius: var(--radius); font-variant-numeric: tabular-nums; }
:scope .mea-table .warn { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 18%, var(--bg)); }
:scope .mea-table .del { width: 2.6em; }
:scope .mea-table .del button { min-width: 0; width: 100%; padding: 0; }
:scope .mea-hints { margin: 0.5em 0 0; padding-left: 1.2em; font-size: 0.9em; }
:scope .mea-hints:empty { display: none; }
:scope .mea-consts label { display: inline-flex; flex-wrap: wrap; gap: 0.4em; align-items: center; margin: 0 1em 0.4em 0; }
:scope .mea-consts input { width: 6em; }
:scope .mea-undo { margin: 0.4em 0; padding: 0.4em 0.6em; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--border); }
:scope .mea-left { display: flex; flex-direction: column; min-width: 0; }
:scope .mea-live { min-height: 8em; }
@media (min-width: 760px) {
  :scope .mea-side { order: 2; }
  :scope .mea-livecard { order: -1; }
  :scope .mea-table input, :scope .mea-table select { min-height: 36px; }
  :scope .mea-table .del button { min-height: 36px; }
  :scope .mea-live { min-height: 0; }
  :scope .lp-card { padding: 0.6em; margin-bottom: 0.6em; }
  :scope .mea-side button, :scope .mea-tbl button { min-height: 38px; }
  :scope .mea-side .mea-sread { margin-top: 0.3em; }
  :scope .mea-timer .ide-timer-face { font-size: clamp(26px, 8cqi, 56px); }
  :scope .mea-livecard h3 { margin-bottom: 0.2em; }
  :scope .lp-status { margin: 0.2em 0; }
  :scope .mea-table input, :scope .mea-table select { padding-top: 0.1em; padding-bottom: 0.1em; }
}
:scope .mea-sensor .mea-note { margin-bottom: 0.5em; }
@media (max-width: 759px) {
  /* 한 단(휴대폰): 모둠 상수 → 센서 재기 → 측정값 표 → 넘기기 → 초시계 → 작은 그래프 (표를 가장 많이 쓰니 위로) */
  :scope .mea-cols { display: flex; flex-direction: column; }
  :scope .mea-side, :scope .mea-left { display: contents; }
  :scope .mea-consts { order: 1; }
  :scope .mea-sensor { order: 2; }
  :scope .mea-tbl { order: 3; }
  :scope .mea-handoff { order: 4; }
  :scope .mea-timercard { order: 5; }
  :scope .mea-livecard { order: 6; }
}
`;
  const timerJs = fl.timer ? String.raw`
const timer = app.timer.mount($('.mea-timer'), { mode: 'stopwatch', precision: 2 });
$('.mea-puttime').addEventListener('click', function () {
  const cell = lastCell && root.contains(lastCell) && lastCell.dataset.k ? lastCell : null;
  if (!cell) { say('시간을 넣을 칸을 먼저 눌러 주세요.', true); return; }
  if (!blankVal(cell.value)) { say('그 칸에는 이미 값이 있어요. 빈 칸을 눌러 주세요.', true); return; }
  const sec = Math.round(Number(timer.elapsed) * 100) / 100;
  if (!(sec > 0)) { say('먼저 시계를 멈춰서 시간을 재 주세요.', true); return; }
  const g = grp(), row = g.rows.find(function (r) { return r.id === cell.dataset.r; });
  if (!row) return;
  row[cell.dataset.k] = sec;
  commit(); renderTable(); lastCell = null; say('시간 ' + sec + '초를 넣었어요.');
});
` : '';
  const bleJs = hasBle ? "let lastBle = null;\napp.on('ble:data', function (d) { lastBle = d; });\n" : '';
  const js = `${cfgJs}${ENGINE}${ASK_JS}${bleJs}` + String.raw`
const $ = function (sel) { return root.querySelector(sel); };
let data = normData(app.persist('mea-main:data', freshData()));
let cur = app.persist('mea-main:group', '1모둠');
if (typeof cur !== 'string' || groupNames(data).indexOf(cur) < 0) cur = '1모둠';
let selfSet = false, lastRowId = '', lastCell = null, safe = !CFG.flags.safety, undoFn = null, undoTimer = 0;

const getGroup = function (d, name) {
  const g = d.groups[name] || (d.groups[name] = {});
  if (!Array.isArray(g.rows)) g.rows = [];
  if (!g.consts || typeof g.consts !== 'object') g.consts = {};
  return g;
};
const grp = function () { return getGroup(data, cur); };
const newRow = function () { return { id: newId() }; };
function commit() { selfSet = true; try { app.set('mea-main:data', data); } finally { selfSet = false; } }
function say(t, bad) { const el = $('.mea-status'); el.textContent = t || ''; el.classList.toggle('lp-warn', !!bad); }
function offerUndo(text, restore) {
  undoFn = restore;
  $('.mea-undo-text').textContent = text;
  $('.mea-undo').hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(function () { undoFn = null; $('.mea-undo').hidden = true; }, 15000);
}
$('.mea-undo-btn').addEventListener('click', function () {
  const f = undoFn; undoFn = null; $('.mea-undo').hidden = true;
  if (f) f();
});

function renderChips() {
  const box = $('.mea-chips');
  box.innerHTML = '';
  groupNames(data).forEach(function (name) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lp-chip'; b.dataset.g = name;
    b.style.setProperty('--chip', colorOf(name));
    b.setAttribute('aria-pressed', name === cur ? 'true' : 'false');
    b.textContent = name + (usedRows(readGroup(data, name)).length ? ' ●' : '');
    box.appendChild(b);
  });
  $('.mea-gn').textContent = data.groupCount + '개';
  $('.mea-gminus').disabled = data.groupCount <= 1;
  $('.mea-gplus').disabled = data.groupCount >= 8;
}
$('.mea-chips').addEventListener('click', function (e) {
  const b = e.target.closest('[data-g]');
  if (!b || b.dataset.g === cur) return;
  cur = b.dataset.g; app.set('mea-main:group', cur); say(''); renderAll();
});
function setCount(n) {
  data.groupCount = n;
  if (groupNames(data).indexOf(cur) < 0) { cur = '1모둠'; app.set('mea-main:group', cur); }
  commit(); renderAll();
}
$('.mea-gminus').addEventListener('click', function () { if (data.groupCount > 1) setCount(data.groupCount - 1); });
$('.mea-gplus').addEventListener('click', function () { if (data.groupCount < 8) setCount(data.groupCount + 1); });

function renderConsts() {
  const box = $('.mea-consts');
  if (!CFG.consts.length) return;
  box.hidden = false;
  box.innerHTML = '';
  const g = grp();
  CFG.consts.forEach(function (k) {
    const lab = document.createElement('label');
    lab.appendChild(document.createTextNode(head(k)));
    const inp = document.createElement('input');
    inp.inputMode = 'decimal'; inp.autocomplete = 'off'; inp.dataset.c = k.key;
    inp.value = blankVal(g.consts[k.key]) ? '' : String(g.consts[k.key]);
    lab.appendChild(inp);
    box.appendChild(lab);
  });
  const hint = document.createElement('p');
  hint.className = 'lp-warn mea-chint';
  box.appendChild(hint);
}
$('.mea-consts').addEventListener('input', function (e) {
  const k = e.target.dataset.c;
  if (!k) return;
  grp().consts[k] = e.target.value;
  commit(); refresh();
});

function renderTable() {
  const g = grp();
  if (!g.rows.length) g.rows.push(newRow());
  const thead = $('.mea-table thead'), tbody = $('.mea-table tbody');
  thead.innerHTML = '';
  const hr = document.createElement('tr');
  CFG.cols.forEach(function (col) { const th = document.createElement('th'); th.textContent = head(col); hr.appendChild(th); });
  hr.appendChild(document.createElement('th'));
  thead.appendChild(hr);
  tbody.innerHTML = '';
  g.rows.forEach(function (row) {
    const tr = document.createElement('tr');
    tr.dataset.r = row.id;
    CFG.cols.forEach(function (col) {
      const td = document.createElement('td');
      if (!col.input) { td.className = 'calc'; td.dataset.k = col.key; }
      else if (col.type === 'choice') {
        const sel = document.createElement('select');
        sel.dataset.k = col.key; sel.dataset.r = row.id; sel.setAttribute('aria-label', head(col));
        const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '고르세요'; sel.appendChild(o0);
        col.options.forEach(function (op) { const o = document.createElement('option'); o.value = op; o.textContent = op; sel.appendChild(o); });
        sel.value = row[col.key] == null ? '' : String(row[col.key]);
        td.appendChild(sel);
      } else {
        const inp = document.createElement('input');
        inp.dataset.k = col.key; inp.dataset.r = row.id; inp.setAttribute('aria-label', head(col));
        inp.autocomplete = 'off'; inp.enterKeyHint = 'next';
        if (col.type === 'number') inp.inputMode = 'decimal';
        inp.value = blankVal(row[col.key]) ? '' : String(row[col.key]);
        td.appendChild(inp);
      }
      tr.appendChild(td);
    });
    const td = document.createElement('td');
    td.className = 'del';
    const del = document.createElement('button');
    del.type = 'button'; del.textContent = '✕'; del.setAttribute('aria-label', '이 줄 지우기'); del.dataset.del = row.id;
    td.appendChild(del); tr.appendChild(td);
    tbody.appendChild(tr);
  });
  refresh();
}

// 계산 열·입력 확인 안내·실시간 그래프를 새로 (입력칸은 그대로 두어 커서가 안 사라지게)
function refresh() {
  const g = grp(), c = constsOf(g);
  const rows = computeRows(g.rows, c);
  const hints = [];
  rows.forEach(function (r, i) {
    const tr = $('.mea-table tbody').children[i];
    if (!tr) return;
    CFG.cols.forEach(function (col) {
      if (!col.input) {
        const td = tr.querySelector('td[data-k="' + col.key + '"]');
        if (td) td.textContent = Number.isFinite(r[col.key]) ? sig(r[col.key], col.digits) : '';
      } else if (col.check) {
        const el = tr.querySelector('[data-k="' + col.key + '"]');
        let msg = '';
        if (el && !blankVal(g.rows[i][col.key])) { try { msg = CHECK[col.key](r[col.key], r, c) || ''; } catch (e) { msg = ''; } }
        if (el) { el.classList.toggle('warn', !!msg); el.title = msg; }
        if (msg) hints.push((i + 1) + '번째 줄 · ' + col.label + ': ' + msg);
      }
    });
  });
  const ul = $('.mea-hints');
  ul.innerHTML = '';
  hints.forEach(function (t) { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
  const ch = $('.mea-chint');
  if (ch) {
    const m = [];
    CFG.consts.forEach(function (k) { if (CCHECK[k.key] && !blankVal(g.consts[k.key])) { try { const t = CCHECK[k.key](c[k.key], {}, c); if (t) m.push(k.label + ': ' + t); } catch (e) {} } });
    ch.textContent = m.join(' / ');
  }
  const live = $('.mea-live');
  if (live) { try { drawChart(live, [cur], data, { height: 150 }); } catch (e) {} }
  $('.mea-chips').querySelectorAll('[data-g]').forEach(function (b) { b.textContent = b.dataset.g + (usedRows(readGroup(data, b.dataset.g)).length ? ' ●' : ''); });
}

$('.mea-table tbody').addEventListener('input', function (e) {
  const k = e.target.dataset.k;
  const row = grp().rows.find(function (r) { return r.id === e.target.dataset.r; });
  if (!k || !row) return;
  row[k] = e.target.value;
  commit(); refresh();
});
$('.mea-table tbody').addEventListener('focusin', function (e) {
  if (e.target.dataset && e.target.dataset.k) { lastCell = e.target; lastRowId = e.target.dataset.r; }
});
$('.mea-table tbody').addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' || !e.target.matches('input, select')) return;
  e.preventDefault();
  const all = Array.from($('.mea-table tbody').querySelectorAll('input, select'));
  const i = all.indexOf(e.target);
  if (i >= 0 && i < all.length - 1) all[i + 1].focus(); else addRow(true);
});
$('.mea-table tbody').addEventListener('click', function (e) {
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const g = grp(), before = g.rows.slice(), name = cur;
  g.rows = g.rows.filter(function (r) { return r.id !== b.dataset.del; });
  commit(); renderAll();
  offerUndo('줄을 하나 지웠어요.', function () { getGroup(data, name).rows = before; commit(); renderAll(); });
});
function addRow(focus) {
  const g = grp();
  g.rows.push(newRow());
  commit(); renderTable();
  if (focus) { const all = $('.mea-table tbody').querySelectorAll('tr:last-child input, tr:last-child select'); if (all[0]) all[0].focus(); }
}
$('.mea-add').addEventListener('click', function () { addRow(true); });

// 센서나 초시계로 잰 값을 표에 넣기: 고른 줄의 빈 칸 → 그 열의 첫 빈 칸 → 새 줄
function putValue(cols, v) {
  const g = grp();
  const free = function (r) { return cols.find(function (k) { return blankVal(r[k]); }); };
  let row = lastRowId ? g.rows.find(function (r) { return r.id === lastRowId && free(r); }) : null;
  if (!row) row = g.rows.find(function (r) { return free(r); });
  if (!row) { row = newRow(); g.rows.push(row); }
  const col = free(row) || cols[0];
  row[col] = v;
  commit(); renderTable();
  const def = CFG.cols.find(function (x) { return x.key === col; });
  say('잰 값 ' + sig(v, 3) + (def && def.unit ? ' ' + def.unit : '') + ' 을(를) "' + (def ? def.label : col) + '" 칸에 넣었어요.');
}

CFG.sensors.forEach(function (s) {
  const box = $('[data-sensor="' + s.method + '"]');
  if (!box) return;
  box.querySelector('.mea-note').textContent = s.note;
  const api = app[s.ns];
  const mount = box.querySelector('.mea-smount');
  if (api && api.mount) { try { api.mount(mount); } catch (e) { mount.textContent = '센서 화면을 열지 못했어요.'; } }
  if (s.blePractice && api && api.practice) { try { api.practice(s.blePractice); } catch (e) {} }
  const btn = box.querySelector('.mea-sread');
  btn.addEventListener('click', async function () {
    if (!api) { say('이 센서는 지금 쓸 수 없어요.', true); return; }
    btn.disabled = true;
    try {
      let res;
      if (s.call === 'measure') {
        say('재는 중이에요. 움직이지 말고 기다려 주세요.');
        res = await api.measure(s.seconds, function (p) { say('재는 중… 남은 시간 ' + Math.ceil(p.left) + '초' + (p.bpm ? ' · 지금 ' + Math.round(p.bpm) : '') + (p.waiting && p.message ? ' — ' + p.message : '')); });
      } else if (s.call === 'period') {
        res = api.period();
      } else if (s.ns === 'ble') {
        res = typeof lastBle === 'undefined' ? null : lastBle;
      } else {
        res = api.latest();
      }
      if (!res || res.ok === false) { say((res && res.message) || '아직 값이 없어요. 센서를 먼저 켜고 다시 눌러 주세요.', true); return; }
      let v = NaN;
      try { v = READ[s.method](res, constsOf(grp())); } catch (e) { v = NaN; }
      if (!Number.isFinite(v)) { say('값을 읽지 못했어요. 다시 재 주세요.', true); return; }
      putValue(s.fill, v);
    } catch (e) {
      say('재지 못했어요: ' + (e && e.message ? e.message : e), true);
    } finally { btn.disabled = false; }
  });
});
` + timerJs + String.raw`
async function loadSample() {
  const g = grp(), name = cur;
  if (usedRows(g).length || CFG.consts.some(function (k) { return !blankVal(g.consts[k.key]); })) {
    if (!(await ask('예시 자료를 넣을까요?', '이 모둠에 적은 값이 있어요. 예시 값으로 바꾸면 지금 값은 없어져요. (바로 되돌릴 수 있어요)'))) return;
  }
  const before = JSON.parse(JSON.stringify(g));
  g.rows = CFG.sample.rows.map(function (r) { return Object.assign({ id: newId() }, r); });
  g.consts = Object.assign({}, CFG.sample.consts);
  commit(); renderAll();
  say('예시 자료를 넣었어요. 📈 분석 화면에서 결과를 볼 수 있어요.');
  offerUndo('예시 자료를 넣었어요.', function () { data.groups[name] = before; commit(); renderAll(); });
}
$('.mea-sample').addEventListener('click', loadSample);
$('.mea-clear').addEventListener('click', async function () {
  const g = grp(), name = cur;
  if (!usedRows(g).length && !CFG.consts.some(function (k) { return !blankVal(g.consts[k.key]); })) { say('지울 값이 없어요.'); return; }
  if (!(await ask(name + ' 값을 모두 지울까요?', '이 모둠에 적은 값이 모두 없어져요. (바로 되돌릴 수 있어요)'))) return;
  const before = JSON.parse(JSON.stringify(g));
  data.groups[name] = { rows: [], consts: {} };
  commit(); renderAll();
  offerUndo(name + ' 값을 지웠어요.', function () { data.groups[name] = before; commit(); renderAll(); });
});

function applyLock() {
  const w = $('.mea-work'), lock = $('.mea-lock');
  w.disabled = !safe;
  if (lock) lock.hidden = safe;
}
const goPrep = $('.mea-go-prep');
if (goPrep) goPrep.addEventListener('click', function () { app.navigate('prep'); });
if (CFG.flags.phoneSafe) {
  // 준비 화면이 이 기기(휴대폰)에 없으면 짧은 안전 확인을 이 화면 맨 위에서 (다른 기기에서 한 체크는 오지 않음)
  const box = $('.mea-safeok');
  safe = app.store.get('mea-main:safe', false) === true;
  box.checked = safe;
  box.addEventListener('change', function () { safe = box.checked; app.store.set('mea-main:safe', safe); applyLock(); });
} else if (CFG.flags.safety) {
  safe = app.get('lab:safetyOk') === true;
  app.on('state:lab:safetyOk', function (v) { safe = v === true; applyLock(); });
}

${fl.send ? MEA_SEND_PART : ''}
function renderAll() { renderChips(); renderConsts(); renderTable(); applyLock(); }
app.on('state:mea-main:data', function (v) { if (selfSet) return; data = normData(v); if (groupNames(data).indexOf(cur) < 0) cur = '1모둠'; renderAll(); });
app.on('state:mea-main:group', function (v) { if (typeof v === 'string' && v !== cur && groupNames(data).indexOf(v) >= 0) { cur = v; renderAll(); } });
app.on('screen:change', function (id) { if (id === 'measure') refresh(); });
renderAll();
`;
  return { html, css, js };
}

// ───────────── 📈 그래프 분석 (ana-main) ─────────────
// 칠판 화면이 있을 때(결과 내기·결과 파일), 휴대폰에서 잰 값을 받을 때(받기·손으로 적기)만 분석 칸 코드에 더한다
const STATUS_PART = String.raw`
const aStatus = $('.ana-status');
const say = function (t, bad) { if (!aStatus) return; aStatus.textContent = t || ''; aStatus.classList.toggle('lp-warn', !!bad); };
`;
const SEND_PART = String.raw`
function sendGroup() { return sel.length === 1 ? sel[0] : pick(app.get('mea-main:group')); }
// 칠판에 낼 결과 한 모둠 (요약한 작은 값만 — lab:result 와 같은 계산)
function resultPayload(name) {
  const g = readGroup(data, name);
  if (!usedRows(g).length) return null;
  const s = summarize(g), pv = s.values[PRIM.key];
  return { 모둠: name, template: CFG.id, primary: { label: PRIM.label, value: pv === undefined ? null : pv, unit: PRIM.unit }, errorRate: s.errorRate[PRIM.key] != null ? s.errorRate[PRIM.key] : null, eq: s.fit ? s.fit.eq : '', r2: s.fit && s.fit.r2 != null ? s.fit.r2 : null, n: s.n };
}
const sendBtn = $('.ana-send');
if (sendBtn) {
  sendBtn.addEventListener('click', async function () {
    const name = sendGroup(), p = resultPayload(name);
    if (!p) { say(name + ' 의 측정값이 아직 없어요. 값을 적거나 받은 뒤에 내 주세요.', true); return; }
    sendBtn.disabled = true;
    try {
      const r = await app.board.send('results', p, { who: name });
      if (r.sent) say('✅ ' + name + ' 결과를 칠판에 냈어요. 고쳐서 다시 내면 앞의 것이 바뀌어요.');
      else say(r.message || '연결되면 저절로 보내요.');
    } catch (e) { say('칠판에 내지 못했어요: ' + (e && e.message ? e.message : e), true); }
    finally { sendBtn.disabled = false; }
  });
  // Wi-Fi 가 막힌 교실용: 같은 내용을 파일 하나로 (선생님 칠판 화면의 "모둠 결과 파일 불러오기")
  $('.ana-file').addEventListener('click', function () {
    const name = sendGroup(), p = resultPayload(name);
    if (!p) { say(name + ' 의 측정값이 아직 없어요.', true); return; }
    const blob = new Blob([JSON.stringify(Object.assign({ type: 'lab-result', v: 1 }, p), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = CFG.title + ' ' + name + ' 결과.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    say('결과 파일로 저장했어요. 선생님 칠판 화면의 "모둠 결과 파일 불러오기"로 내면 돼요.');
  });
}
`;
const RECV_PART = String.raw`
// 📥 휴대폰에서 잰 값 받기 (칠판 연결) · 손으로 적기 — 받은 값은 mea-main:data 에 같은 모양으로 넣는다 (분석·보고서가 그대로 돈다)
const dlg = $('.ana-recv');
let recv = [];
let hand = '1모둠';
const validReading = function (it) { const d = it && it.data; return !!(d && typeof d === 'object' && d.v === 1 && Array.isArray(d.rows)); };
const readingGroup = function (it) { return String((it.data && it.data.group) || it.who || '').slice(0, 24); };
function commitData(name) { app.set('mea-main:data', data); if (name && app.get('mea-main:group') !== name) app.set('mea-main:group', name); }
function badge() { const n = recv.filter(validReading).length; $('.ana-recv-open').textContent = '📥 측정값 받기·손으로 적기' + (n ? ' (' + n + ')' : ''); }

function renderRecvList() {
  const ul = $('.ana-r-list');
  ul.textContent = '';
  const list = recv.filter(validReading);
  const mine = pick(app.get('mea-main:group'));
  list.sort(function (a, b) { return (readingGroup(a) === mine ? 0 : 1) - (readingGroup(b) === mine ? 0 : 1) || (a.at || 0) - (b.at || 0); });
  $('.ana-r-setup').hidden = !!app.board.ready;
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'lp-muted';
    li.textContent = app.board.ready ? '아직 도착한 값이 없어요. 휴대폰에서 보내면 몇 초 안에 나타나요.' : '아직 칠판에 연결되지 않았어요. 🔗 수업 코드를 넣어 주세요. (연결이 안 되는 교실이면 아래에서 손으로 적어 주세요)';
    ul.appendChild(li);
    return;
  }
  list.forEach(function (it) {
    const li = document.createElement('li');
    const t = document.createElement('span');
    t.textContent = readingGroup(it) + ' · ' + it.data.rows.length + '줄' + (it.at ? ' · ' + new Date(it.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '');
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.id = String(it.id); b.textContent = '가져오기';
    li.appendChild(t); li.appendChild(b);
    ul.appendChild(li);
  });
}
// 다른 기기에서 온 값은 열마다 다시 걸러서 (숫자·고른 값·짧은 글만) 넣는다
function cleanReading(d) {
  const rows = [];
  d.rows.slice(0, 200).forEach(function (src) {
    if (!src || typeof src !== 'object') return;
    const r = { id: newId() };
    INPUTS.forEach(function (col) {
      const v = src[col.key];
      if (isNum(col)) { const n = num(v); if (Number.isFinite(n)) r[col.key] = n; }
      else if (col.type === 'choice') { const t = v == null ? '' : String(v); if (col.options.indexOf(t) >= 0) r[col.key] = t; }
      else if (v != null) r[col.key] = String(v).slice(0, 60);
    });
    if (!isBlankRow(r)) rows.push(r);
  });
  const consts = {};
  CFG.consts.forEach(function (k) { const n = num(d.consts && d.consts[k.key]); if (Number.isFinite(n)) consts[k.key] = n; });
  return { rows: rows, consts: consts };
}
async function importReading(it) {
  const d = it.data, name = readingGroup(it);
  if (d.template && d.template !== CFG.id) { say('다른 실험에서 보낸 값이라 가져올 수 없어요.', true); return; }
  const m = /^(\d+)모둠$/.exec(name);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 8) { say('모둠 이름을 알 수 없어요 (예: 1모둠).', true); return; }
  const got = cleanReading(d);
  if (!got.rows.length) { say('보낸 값이 비어 있어요.', true); return; }
  if (Number(m[1]) > data.groupCount) data.groupCount = Number(m[1]);
  if (usedRows(readGroup(data, name)).length && !(await ask(name + ' 값을 바꿀까요?', '이 모둠에 적어 둔 값이 있어요. 휴대폰에서 받은 값으로 바꿔요.'))) return;
  data.groups[name] = got;
  commitData(name);
  hand = name;
  renderHand();
  say('✅ ' + name + ' 의 값 ' + got.rows.length + '줄을 휴대폰에서 받았어요. 그래프에 나타났어요.');
}
$('.ana-r-list').addEventListener('click', function (e) {
  const b = e.target.closest('[data-id]');
  const it = b && recv.find(function (x) { return String(x.id) === b.dataset.id; });
  if (it && validReading(it)) importReading(it);
});
$('.ana-r-setup').addEventListener('click', async function () { await app.board.setup(); renderRecvList(); });
app.on('board:ready', function () { if (dlg.open) renderRecvList(); });
app.board.watch('readings', function (items) { recv = items || []; if (dlg.open) renderRecvList(); badge(); }, { every: 4000 });

// 손으로 적기 (측정 칸과 같은 열·입력 확인)
const hGroup = function () { const g = data.groups[hand] || (data.groups[hand] = {}); if (!Array.isArray(g.rows)) g.rows = []; if (!g.consts || typeof g.consts !== 'object') g.consts = {}; return g; };
function renderHand() {
  const gs = $('.ana-h-group');
  gs.textContent = '';
  groupNames(data).forEach(function (n) { const o = document.createElement('option'); o.value = n; o.textContent = n; gs.appendChild(o); });
  if (groupNames(data).indexOf(hand) < 0) hand = '1모둠';
  gs.value = hand;
  const g = hGroup();
  if (!g.rows.length) g.rows.push({ id: newId() });
  const cb = $('.ana-h-consts');
  cb.textContent = '';
  CFG.consts.forEach(function (k) {
    const lab = document.createElement('label');
    lab.appendChild(document.createTextNode(head(k)));
    const inp = document.createElement('input');
    inp.inputMode = 'decimal'; inp.autocomplete = 'off'; inp.dataset.c = k.key; inp.value = blankVal(g.consts[k.key]) ? '' : String(g.consts[k.key]);
    lab.appendChild(inp); cb.appendChild(lab);
  });
  const thead = $('.ana-h-table thead'), tbody = $('.ana-h-table tbody');
  thead.textContent = ''; tbody.textContent = '';
  const hr = document.createElement('tr');
  CFG.cols.forEach(function (col) { const th = document.createElement('th'); th.textContent = head(col); hr.appendChild(th); });
  hr.appendChild(document.createElement('th'));
  thead.appendChild(hr);
  g.rows.forEach(function (row) {
    const tr = document.createElement('tr');
    CFG.cols.forEach(function (col) {
      const td = document.createElement('td');
      if (!col.input) { td.className = 'calc'; td.dataset.k = col.key; }
      else if (col.type === 'choice') {
        const sl = document.createElement('select');
        sl.dataset.k = col.key; sl.dataset.r = row.id; sl.setAttribute('aria-label', head(col));
        const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '고르세요'; sl.appendChild(o0);
        col.options.forEach(function (op) { const o = document.createElement('option'); o.value = op; o.textContent = op; sl.appendChild(o); });
        sl.value = row[col.key] == null ? '' : String(row[col.key]);
        td.appendChild(sl);
      } else {
        const inp = document.createElement('input');
        inp.dataset.k = col.key; inp.dataset.r = row.id; inp.setAttribute('aria-label', head(col)); inp.autocomplete = 'off'; inp.enterKeyHint = 'next';
        if (col.type === 'number') inp.inputMode = 'decimal';
        inp.value = blankVal(row[col.key]) ? '' : String(row[col.key]);
        td.appendChild(inp);
      }
      tr.appendChild(td);
    });
    const td = document.createElement('td');
    td.className = 'del';
    const del = document.createElement('button');
    del.type = 'button'; del.textContent = '✕'; del.setAttribute('aria-label', '이 줄 지우기'); del.dataset.del = row.id;
    td.appendChild(del); tr.appendChild(td); tr.dataset.r = row.id;
    tbody.appendChild(tr);
  });
  refreshHand();
}
function refreshHand() {
  const g = hGroup(), c = constsOf(g), rows = computeRows(g.rows, c), hints = [];
  rows.forEach(function (r, i) {
    const tr = $('.ana-h-table tbody').children[i];
    if (!tr) return;
    CFG.cols.forEach(function (col) {
      if (!col.input) { const td = tr.querySelector('td[data-k="' + col.key + '"]'); if (td) td.textContent = Number.isFinite(r[col.key]) ? sig(r[col.key], col.digits) : ''; }
      else if (col.check) {
        const el = tr.querySelector('[data-k="' + col.key + '"]');
        let msg = '';
        if (el && !blankVal(g.rows[i][col.key])) { try { msg = CHECK[col.key](r[col.key], r, c) || ''; } catch (e) { msg = ''; } }
        if (el) { el.classList.toggle('warn', !!msg); el.title = msg; }
        if (msg) hints.push((i + 1) + '번째 줄 · ' + col.label + ': ' + msg);
      }
    });
  });
  const ul = $('.ana-h-hints');
  ul.textContent = '';
  hints.forEach(function (t) { const li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
}
$('.ana-h-group').addEventListener('change', function (e) { hand = e.target.value; app.set('mea-main:group', hand); renderHand(); });
$('.ana-h-consts').addEventListener('input', function (e) { const k = e.target.dataset.c; if (!k) return; hGroup().consts[k] = e.target.value; commitData(hand); refreshHand(); });
$('.ana-h-table tbody').addEventListener('input', function (e) {
  const k = e.target.dataset.k, row = hGroup().rows.find(function (r) { return r.id === e.target.dataset.r; });
  if (!k || !row) return;
  row[k] = e.target.value; commitData(hand); refreshHand();
});
$('.ana-h-table tbody').addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' || !e.target.matches('input, select')) return;
  e.preventDefault();
  const all = Array.from($('.ana-h-table tbody').querySelectorAll('input, select')), i = all.indexOf(e.target);
  if (i >= 0 && i < all.length - 1) all[i + 1].focus(); else $('.ana-h-add').click();
});
$('.ana-h-table tbody').addEventListener('click', function (e) {
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const g = hGroup();
  g.rows = g.rows.filter(function (r) { return r.id !== b.dataset.del; });
  commitData(hand); renderHand();
});
$('.ana-h-add').addEventListener('click', function () {
  hGroup().rows.push({ id: newId() }); commitData(hand); renderHand();
  const all = $('.ana-h-table tbody').querySelectorAll('tr:last-child input, tr:last-child select'); if (all[0]) all[0].focus();
});
$('.ana-recv-open').addEventListener('click', function () { hand = pick(app.get('mea-main:group')); renderRecvList(); renderHand(); dlg.showModal(); });
$('.ana-recv-close').addEventListener('click', function () { dlg.close(); });
`;

function anaRegion(cfgJs, fl) {
  const html = `<div class="ana">
  <h2>📈 그래프 분석</h2>
  <div class="lp-chips ana-chips" role="group" aria-label="${fl.compare ? '보고 싶은 모둠 고르기 (여러 개 겹쳐 볼 수 있어요)' : '모둠 고르기'}"></div>
  ${fl.compare ? '<p class="lp-muted">모둠을 여러 개 눌러 한 그래프에 겹쳐 비교해 보세요.</p>' : ''}
  <div class="lp-card"><div class="ana-chart"></div><p class="lp-muted ana-fit"></p></div>
  <div class="lp-card ana-results"></div>
  <div class="lp-bar">${fl.png ? '<button type="button" class="ana-png">🖼 그래프 그림 저장</button>' : ''}${fl.csv ? '<button type="button" class="ana-csv">📄 엑셀 파일로 저장</button>' : ''}${fl.boardScreen ? '<button type="button" class="ana-send lp-main">📤 칠판에 결과 내기</button><button type="button" class="ana-file">📁 결과 파일로 내보내기</button>' : ''}${fl.recv ? '<button type="button" class="ana-recv-open">📥 측정값 받기·손으로 적기</button>' : ''}<button type="button" class="ana-next${fl.boardScreen || fl.recv ? '' : ' lp-main'}">📝 보고서 쓰러 가기 →</button></div>
  ${fl.boardScreen || fl.recv ? '<p class="lp-status ana-status" role="status"></p>' : ''}${fl.recv ? `
  <dialog class="ana-recv"><div class="ana-recv-box"><h3>📥 측정값 받기 · 손으로 적기</h3><div class="ana-recv-body">
    <section class="lp-card"><h4>📲 휴대폰에서 보낸 값</h4><p class="lp-muted">휴대폰에서 "📤 노트북으로 보내기"를 누르면 여기에 나타나요.</p><ul class="ana-r-list"></ul><div class="lp-bar"><button type="button" class="ana-r-setup">🔗 수업 코드 넣기</button></div></section>
    <section class="lp-card"><h4>✍️ 손으로 적기</h4>
      <div class="lp-row"><label>모둠 <select class="ana-h-group"></select></label></div>
      <div class="ana-h-consts lp-row"></div>
      <div class="ana-h-wrap"><table class="ana-h-table"><thead></thead><tbody></tbody></table></div>
      <div class="lp-bar"><button type="button" class="ana-h-add">＋ 줄 더하기</button></div>
      <ul class="ana-h-hints lp-warn"></ul>
    </section></div>
    <div class="lp-bar"><button type="button" class="lp-main ana-recv-close">닫기</button></div></div>
  </dialog>
  ${dialogHtml}` : ''}
</div>`;
  const css = `${BASE_CSS}
:scope .ana-results h3 { margin-top: 0; }
:scope .ana-cards { display: flex; flex-wrap: wrap; gap: 0.6em; }
:scope .ana-card { flex: 1 1 9em; padding: 0.6em; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg); }
:scope .ana-card.primary { flex-basis: 100%; border-color: var(--primary); border-width: 2px; }
:scope .ana-card .lbl { display: block; color: var(--muted); font-size: 0.85em; }
:scope .ana-card .val { font-size: 1.6em; font-variant-numeric: tabular-nums; }
:scope .ana-card.primary .val { font-size: 2.2em; color: var(--primary); }
:scope .ana-card .unit { margin-left: 0.3em; color: var(--muted); }
:scope .ana-card small { display: block; color: var(--muted); font-size: 0.9em; }
:scope .ana-tbl-wrap { overflow-x: auto; }
:scope .ana-tbl { width: 100%; border-collapse: collapse; font-size: 0.9em; }
:scope .ana-tbl th, :scope .ana-tbl td { padding: 0.3em 0.4em; border-bottom: 1px solid var(--border); text-align: left; overflow-wrap: anywhere; }
:scope .ana-dot { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 50%; margin-right: 0.3em; vertical-align: middle; }
:scope dialog.ana-recv { width: min(760px, calc(100vw - 2em)); max-height: calc(100vh - 2em); padding: 0; }
:scope .ana-recv-box { display: flex; flex-direction: column; max-height: calc(100vh - 2em); padding: 0.8em; }
:scope .ana-recv-body { overflow: auto; min-height: 0; }
:scope .ana-r-list { list-style: none; margin: 0 0 0.5em; padding: 0; }
:scope .ana-r-list li { display: flex; flex-wrap: wrap; gap: 0.5em; align-items: center; justify-content: space-between; padding: 0.3em 0; border-bottom: 1px solid var(--border); }
:scope .ana-h-wrap { overflow-x: auto; }
:scope .ana-h-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.9em; }
:scope .ana-h-table th { padding: 0.2em 0.1em; font-size: 0.9em; color: var(--muted); overflow-wrap: anywhere; vertical-align: bottom; }
:scope .ana-h-table td { padding: 0.15em; }
:scope .ana-h-table input, :scope .ana-h-table select { width: 100%; min-width: 0; padding: 0.2em 0.25em; }
:scope .ana-h-table .calc { text-align: center; color: var(--muted); }
:scope .ana-h-table .warn { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 18%, var(--bg)); }
:scope .ana-h-table .del { width: 2.6em; }
:scope .ana-h-table .del button { min-width: 0; width: 100%; padding: 0; }
:scope .ana-h-consts label { display: inline-flex; gap: 0.4em; align-items: center; }
:scope .ana-h-consts input { width: 6em; }
:scope .ana-h-hints { margin: 0.4em 0 0; padding-left: 1.2em; font-size: 0.9em; }
:scope .ana-h-hints:empty { display: none; }
`;
  const js = `${cfgJs}${ENGINE}` + String.raw`
const $ = function (sel) { return root.querySelector(sel); };
let data = normData(app.get('mea-main:data'));
let sel = [pick(app.get('mea-main:group'))];
let lastJson = '';
const PRIM = CFG.results.find(function (r) { return r.primary; }) || CFG.results[0];
function pick(n) { return groupNames(data).indexOf(n) >= 0 ? n : '1모둠'; }

function renderChips() {
  const box = $('.ana-chips');
  box.innerHTML = '';
  groupNames(data).forEach(function (name) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lp-chip'; b.dataset.g = name;
    b.style.setProperty('--chip', colorOf(name));
    b.setAttribute('aria-pressed', sel.indexOf(name) >= 0 ? 'true' : 'false');
    b.textContent = name + (usedRows(readGroup(data, name)).length ? ' ●' : '');
    box.appendChild(b);
  });
}
$('.ana-chips').addEventListener('click', function (e) {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  const n = b.dataset.g;
  if (CFG.flags.compare) {
    const i = sel.indexOf(n);
    if (i >= 0) { if (sel.length > 1) sel.splice(i, 1); } else sel.push(n);
    sel.sort();
  } else sel = [n];
  render();
});

function draw() { try { drawChart($('.ana-chart'), sel, data, { height: 280 }); } catch (e) { $('.ana-fit').textContent = '그래프를 그리지 못했어요.'; } }

function renderResults() {
  const box = $('.ana-results'), fitEl = $('.ana-fit');
  box.innerHTML = '';
  if (sel.length === 1) {
    const g = readGroup(data, sel[0]), s = summarize(g), c = constsOf(g);
    fitEl.textContent = CFG.chart === 'xy' && !s.fit && usedRows(g).length ? (s.fitErr || '') : ''; // 식·R² 은 그래프 아래 범례에 이미 있어요
    if (!usedRows(g).length) { box.innerHTML = '<p class="lp-muted">아직 ' + esc(sel[0]) + ' 의 측정값이 없어요. ' + (CFG.flags.recv ? '아래 📥 측정값 받기에서 휴대폰이 보낸 값을 받거나 손으로 적어 주세요.' : '📏 측정 화면에서 값을 적거나 "예시 자료"를 넣어 보세요.') + '</p>'; return; }
    const cards = document.createElement('div');
    cards.className = 'ana-cards';
    CFG.results.forEach(function (res) {
      const v = s.values[res.key];
      const card = document.createElement('div');
      card.className = 'ana-card' + (res.primary ? ' primary' : '');
      let extra = '';
      if (CFG.flags.theory && res.theory && s.errorRate[res.key] != null) {
        const th = theoryOf(res.key, c);
        extra = '<small>이론값 ' + esc(sig(th, 3)) + (res.unit ? ' ' + esc(res.unit) : '') + ' · 오차율 ' + esc(sig(s.errorRate[res.key], 2)) + '%</small>';
      }
      card.innerHTML = '<span class="lbl">' + esc(res.label) + '</span><b class="val">' + esc(showValue(res, v)) + '</b>' + (res.unit && v !== null && typeof v !== 'string' ? '<span class="unit">' + esc(res.unit) + '</span>' : '') + extra;
      cards.appendChild(card);
    });
    box.innerHTML = '<h3>🧮 ' + esc(sel[0]) + ' 결과</h3>';
    box.appendChild(cards);
    return;
  }
  fitEl.textContent = '';
  let h = '<h3>🧮 모둠별 결과</h3><div class="ana-tbl-wrap"><table class="ana-tbl"><thead><tr><th>모둠</th>' + CFG.results.map(function (r) { return '<th>' + esc(r.label + (r.unit ? '(' + r.unit + ')' : '')) + '</th>'; }).join('') + (CFG.flags.theory ? '<th>오차율</th>' : '') + '</tr></thead><tbody>';
  sel.forEach(function (n) {
    const g = readGroup(data, n), s = summarize(g);
    h += '<tr><td><span class="ana-dot" style="background:' + colorOf(n) + '"></span>' + esc(n) + '</td>' + CFG.results.map(function (r) { return '<td>' + esc(usedRows(g).length ? showValue(r, s.values[r.key]) : '—') + '</td>'; }).join('');
    if (CFG.flags.theory) { const er = s.errorRate[PRIM.key]; h += '<td>' + (er != null ? esc(sig(er, 2)) + '%' : '—') + '</td>'; }
    h += '</tr>';
  });
  box.innerHTML = h + '</tbody></table></div>';
}

// 보고서·다른 칸이 읽는 결과는 이것 하나 (lab:result)
function publish() {
  const groups = {};
  groupNames(data).forEach(function (n) {
    const g = readGroup(data, n);
    if (!usedRows(g).length) return;
    const s = summarize(g);
    groups[n] = { n: s.n, fit: s.fit, values: s.values, errorRate: s.errorRate };
  });
  const primary = { key: PRIM.key, label: PRIM.label, unit: PRIM.unit };
  const j = JSON.stringify({ g: groups, p: primary });
  if (j === lastJson) return;
  lastJson = j;
  app.set('lab:result', { template: CFG.id, groups: groups, primary: primary, at: Date.now() });
}
function render() { renderChips(); draw(); renderResults(); }

const png = $('.ana-png');
if (png) png.addEventListener('click', function () { const g = $('.ana-chart').__lab; if (g) g.downloadPng(CFG.title + ' 그래프'); });
const csv = $('.ana-csv');
if (csv) csv.addEventListener('click', function () { exportCsv(data); });
$('.ana-next').addEventListener('click', function () { app.navigate('report'); });

app.on('state:mea-main:data', function (d) { data = normData(d); sel = sel.filter(function (n) { return groupNames(data).indexOf(n) >= 0; }); if (!sel.length) sel = ['1모둠']; render(); publish(); });
app.on('state:mea-main:group', function (n) { if (!CFG.flags.compare && typeof n === 'string' && groupNames(data).indexOf(n) >= 0 && sel[0] !== n) { sel = [n]; render(); } });
app.on('screen:change', function (id) { if (id === 'analysis') draw(); });
${fl.boardScreen || fl.recv ? STATUS_PART : ''}${fl.boardScreen ? SEND_PART : ''}${fl.recv ? RECV_PART : ''}` + String.raw`
render();
publish();
`;
  return { html, css, js };
}

// ───────────── 📝 결과 정리 (rep-main) ─────────────
const SUBMIT_PART = String.raw`
// 📤 보고서 내기: 글을 자르지 않고 그대로 선생님 컴퓨터로 (칠판 연결). 24KB 를 넘으면 자르지 않고 알려 준다
const submitBtn = $('.rep-submit');
if (submitBtn) {
  submitBtn.addEventListener('click', async function () {
    const r = result && result.groups && result.groups[who];
    if (!r) { say(who + ' 의 측정값이 아직 없어요. 값을 적거나 받은 뒤에 내 주세요.', true); return; }
    const tx = textsOf(who), pk = result.primary || {}, pv = r.values ? r.values[pk.key] : null;
    const payload = {
      모둠: who, template: CFG.id, 제목: CFG.title,
      변인: { '바꾼 것': (tx.vars && tx.vars.change) || '', '잰 것': (tx.vars && tx.vars.measure) || '', '같게 한 것': (tx.vars && tx.vars.same) || '' },
      결론: tx.conclusion || '', '오차 원인': tx.errors || '',
      '질문 답': QS.map(function (q, i) { return { 질문: q, 답: (tx.q && tx.q[i]) || '' }; }),
      '결과 요약': { label: pk.label || '', value: pv === undefined ? null : pv, unit: pk.unit || '', errorRate: r.errorRate && r.errorRate[pk.key] != null ? r.errorRate[pk.key] : null, eq: r.fit ? r.fit.eq : '' },
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    if (bytes > 24 * 1024) { say('보고서 글이 너무 길어서 낼 수 없어요(' + Math.ceil(bytes / 1024) + 'KB, 24KB 까지). 글을 조금 줄여 주세요. 보고서는 자르지 않고 그대로만 내요.', true); return; }
    submitBtn.disabled = true;
    try {
      const sent = await app.board.send('reports', payload, { who: who });
      say(sent.sent ? '✅ ' + who + ' 보고서를 냈어요. 고쳐서 다시 내면 앞의 것이 바뀌어요.' : (sent.message || '연결되면 저절로 보내요.'));
    } catch (e) { say('보고서를 내지 못했어요: ' + (e && e.message ? e.message : e), true); }
    finally { submitBtn.disabled = false; }
  });
}
`;

function repRegion(cfgJs, t, fl) {
  const html = `<div class="rep">
  <div class="rep-screen no-print">
  <h2>📝 결과 정리</h2>
  <div class="lp-chips rep-chips" role="group" aria-label="보고서를 쓸 모둠 고르기"></div>
  <div class="lp-2col"><div>
  <section class="lp-card"><h3>🔬 변인 정리</h3>
    <label>바꾼 것<input class="rep-var" data-v="change" placeholder="${escHtml(t.vars.change)}"></label>
    <label>잰 것<input class="rep-var" data-v="measure" placeholder="${escHtml(t.vars.measure)}"></label>
    <label>같게 한 것<input class="rep-var" data-v="same" placeholder="${escHtml(t.vars.same)}"></label>
  </section>
  <section class="lp-card rep-mine"><h3>🧮 내 결과</h3><div class="rep-mine-body"></div></section>
  <section class="lp-card"><h3>💭 생각해 볼 질문</h3>${t.questions.map((q, i) => `<div class="rep-q"><label>${i + 1}. ${escHtml(q)}<textarea class="rep-qa" data-i="${i}" placeholder="내 생각을 적어 보세요"></textarea></label>${t.hints?.[i] ? `<details><summary>💡 도움말</summary><p class="lp-muted">${escHtml(t.hints[i])}</p></details>` : ''}</div>`).join('')}</section>
  </div><div>
  <section class="lp-card"><h3>✍️ 결론과 오차의 까닭</h3>
    <p class="lp-muted">결론은 직접 써 보세요. "무엇을 바꾸니 무엇이 어떻게 되었나요?" 를 위의 내 결과 숫자로 말해 보면 좋아요.</p>
    <label>결론<textarea class="rep-conc" placeholder="내 결과로 알게 된 것을 적어 보세요"></textarea></label>
    <label>오차가 생긴 까닭<textarea class="rep-err" placeholder="이론값·다른 모둠과 달랐다면 왜 그랬을까요?"></textarea></label>
  </section>
  <section class="lp-card rep-all" hidden><h3>👥 모둠 결과 한눈에</h3><div class="rep-all-body"></div></section>
  <div class="lp-bar">${fl.report ? '<button type="button" class="rep-print-btn lp-main">🖨 보고서 인쇄</button>' : ''}${fl.csv ? '<button type="button" class="rep-csv">📄 엑셀 파일로 저장</button>' : ''}${fl.submitReport ? '<button type="button" class="rep-submit lp-main">📤 보고서 내기</button>' : ''}</div>
  <p class="lp-status rep-status" role="status"></p>
  </div></div>
  </div>
  ${fl.report ? '<div class="print-only rep-print"></div>\n' : ''}</div>`;
  const css = `${BASE_CSS}
:scope label { display: block; margin: 0.4em 0; font-weight: 700; }
:scope label input, :scope label textarea { display: block; width: 100%; margin-top: 0.2em; font-weight: 400; }
:scope details { margin: 0 0 0.6em; }
:scope .rep-q { margin-bottom: 0.4em; }
:scope .rep-mine-body .big { font-size: 1.8em; font-weight: 700; color: var(--primary); }
:scope .rep-tbl-wrap { overflow-x: auto; }
:scope table { width: 100%; border-collapse: collapse; font-size: 0.9em; }
:scope th, :scope td { padding: 0.3em 0.4em; border-bottom: 1px solid var(--border); text-align: left; overflow-wrap: anywhere; }
:scope .rep-print { font-size: 11pt; color: #000; }
:scope .rep-print h1 { font-size: 1.6em; }
:scope .rep-print h2 { margin-top: 1em; font-size: 1.15em; border-bottom: 1px solid #999; }
:scope .rep-print table { font-size: 0.95em; }
:scope .rep-print th, :scope .rep-print td { border: 1px solid #999; }
:scope .rep-print .rep-pre { white-space: pre-wrap; margin: 0; }
:scope .rep-print img { max-width: 100%; height: auto; }
`;
  const printJs = fl.report ? String.raw`
function fmtDate() { const d = new Date(); return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
function buildPrint() {
  const box = $('.rep-print');
  const name = who, g = readGroup(data, name), c = constsOf(g);
  const rows = computeRows(usedRows(g), c);
  const tx = textsOf(name), r = result && result.groups && result.groups[name];
  const v = function (k, d) { return esc((tx.vars && tx.vars[k]) || d); };
  let h = '<h1>' + esc(CFG.title) + ' 실험 보고서</h1><p>모둠: ' + esc(name) + ' · 날짜: ' + esc(fmtDate()) + '</p>';
  h += '<h2>목표</h2><p>' + esc(CFG.goal) + '</p>';
  h += '<h2>변인</h2><p>바꾼 것: ' + v('change', VARS.change) + '<br>잰 것: ' + v('measure', VARS.measure) + '<br>같게 한 것: ' + v('same', VARS.same) + '</p>';
  h += '<h2>측정값</h2>';
  if (CFG.consts.length) h += '<p>' + CFG.consts.map(function (k) { return esc(head(k)) + ': ' + esc(blankVal(g.consts[k.key]) ? '—' : g.consts[k.key]); }).join(' · ') + '</p>';
  h += '<table><thead><tr>' + CFG.cols.map(function (col) { return '<th>' + esc(head(col)) + '</th>'; }).join('') + '</tr></thead><tbody>';
  rows.forEach(function (row) { h += '<tr>' + CFG.cols.map(function (col) { const x = row[col.key]; return '<td>' + esc(typeof x === 'number' ? sig(x, col.digits) : x) + '</td>'; }).join('') + '</tr>'; });
  h += '</tbody></table>';
  h += '<h2>그래프</h2><div class="rep-graph"></div>';
  h += '<h2>계산값</h2>';
  if (r) {
    if (r.fit) h += '<p>추세선: ' + esc(r.fit.eq) + (r.fit.r2 == null ? '' : ' (R² = ' + esc(sig(r.fit.r2, 3)) + ')') + '</p>';
    h += '<ul>' + CFG.results.map(function (res) {
      const val = r.values[res.key], er = r.errorRate && r.errorRate[res.key];
      return '<li>' + esc(res.label) + ': <b>' + esc(showValue(res, val)) + '</b>' + (res.unit && typeof val === 'number' ? ' ' + esc(res.unit) : '') + (er != null && CFG.flags.theory ? ' (이론값 ' + esc(sig(theoryOf(res.key, c), 3)) + ' · 오차율 ' + esc(sig(er, 2)) + '%)' : '') + '</li>';
    }).join('') + '</ul>';
  } else h += '<p>아직 계산할 값이 없어요.</p>';
  h += '<h2>결론</h2><p class="rep-pre">' + esc(tx.conclusion || '') + '</p>';
  h += '<h2>생각해 볼 질문</h2>' + QS.map(function (q, i) { return '<p><b>' + (i + 1) + '. ' + esc(q) + '</b></p><p class="rep-pre">' + esc((tx.q && tx.q[i]) || '') + '</p>'; }).join('');
  h += '<h2>오차가 생긴 까닭</h2><p class="rep-pre">' + esc(tx.errors || '') + '</p>';
  box.innerHTML = h;
  const tmp = document.createElement('div');
  tmp.style.cssText = 'position:absolute;left:-9999px;top:0;width:640px';
  root.appendChild(tmp);
  try {
    drawChart(tmp, [name], data, { height: 300 });
    const img = tmp.__lab.toImage();
    if (img) box.querySelector('.rep-graph').appendChild(img);
  } catch (e) { box.querySelector('.rep-graph').textContent = '(그래프를 그리지 못했어요)'; }
  tmp.remove();
}
$('.rep-print-btn').addEventListener('click', function () {
  if (!result || !result.groups || !result.groups[who]) { say(who + ' 의 측정값이 아직 없어요. 📏 측정 화면에서 값을 적거나 예시 자료를 넣어 주세요.', true); return; }
  buildPrint();
  app.print(['rep-main']);
});
` : '';
  const js = `${cfgJs}${ENGINE}const QS = ${J(t.questions)};\nconst VARS = ${J(t.vars)};\n` + String.raw`
const $ = function (sel) { return root.querySelector(sel); };
const TK = 'rep-main:texts';
let data = normData(app.get('mea-main:data'));
let result = app.get('lab:result') || null;
let texts = app.store.get(TK, {});
if (!texts || typeof texts !== 'object' || Array.isArray(texts)) texts = {};
let who = '1모둠';
const textsOf = function (n) { return texts[n] || {}; };
const say = function (t, bad) { const el = $('.rep-status'); el.textContent = t || ''; el.classList.toggle('lp-warn', !!bad); };
function listed() {
  const have = result && result.groups ? Object.keys(result.groups) : [];
  return have.length ? groupNames(data).filter(function (n) { return have.indexOf(n) >= 0; }) : groupNames(data);
}
function pickWho() {
  const l = listed(), want = app.get('mea-main:group');
  if (l.indexOf(who) >= 0) return;
  who = l.indexOf(want) >= 0 ? want : (l[0] || '1모둠');
}
function setText(fn) { const t = textsOf(who); fn(t); texts[who] = t; app.store.set(TK, texts); }

function renderChips() {
  const box = $('.rep-chips');
  box.innerHTML = '';
  listed().forEach(function (name) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lp-chip'; b.dataset.g = name;
    b.style.setProperty('--chip', colorOf(name));
    b.setAttribute('aria-pressed', name === who ? 'true' : 'false');
    b.textContent = name;
    box.appendChild(b);
  });
}
function fillTexts() {
  const t = textsOf(who);
  root.querySelectorAll('.rep-var').forEach(function (el) { el.value = (t.vars && t.vars[el.dataset.v]) || ''; });
  root.querySelectorAll('.rep-qa').forEach(function (el) { el.value = (t.q && t.q[Number(el.dataset.i)]) || ''; });
  $('.rep-conc').value = t.conclusion || '';
  $('.rep-err').value = t.errors || '';
}
function renderMine() {
  const body = $('.rep-mine-body');
  const r = result && result.groups && result.groups[who];
  if (!r) { body.innerHTML = CFG.flags.recv ? '<p class="lp-muted">' + esc(who) + ' 의 측정값이 아직 없어요. 📈 분석 화면에서 휴대폰이 보낸 값을 받거나 손으로 적어 주세요.</p><button type="button" class="rep-gomea">📈 분석하러 가기</button>' : '<p class="lp-muted">' + esc(who) + ' 의 측정값이 아직 없어요. 📏 측정 화면에서 값을 적거나 "예시 자료"를 넣어 보세요.</p><button type="button" class="rep-gomea">📏 측정하러 가기</button>'; return; }
  const g = readGroup(data, who), c = constsOf(g);
  let h = '';
  CFG.results.forEach(function (res) {
    const val = r.values[res.key], er = r.errorRate && r.errorRate[res.key];
    h += '<p>' + esc(res.label) + ': <b class="' + (res.primary ? 'big' : '') + '">' + esc(showValue(res, val)) + '</b>' + (res.unit && typeof val === 'number' ? ' ' + esc(res.unit) : '') + (er != null && CFG.flags.theory ? ' <span class="lp-muted">(이론값 ' + esc(sig(theoryOf(res.key, c), 3)) + ' · 오차율 ' + esc(sig(er, 2)) + '%)</span>' : '') + '</p>';
  });
  if (r.fit) h += '<p class="lp-muted">추세선: ' + esc(r.fit.eq) + '</p>';
  body.innerHTML = h;
}
function renderAll() {
  const box = $('.rep-all'), body = $('.rep-all-body');
  const groups = result && result.groups ? Object.keys(result.groups) : [];
  box.hidden = groups.length < 1;
  if (groups.length) {
    let h = '<div class="rep-tbl-wrap"><table><thead><tr><th>모둠</th>' + CFG.results.map(function (r) { return '<th>' + esc(r.label + (r.unit ? '(' + r.unit + ')' : '')) + '</th>'; }).join('') + '</tr></thead><tbody>';
    groupNames(data).filter(function (n) { return groups.indexOf(n) >= 0; }).forEach(function (n) {
      const r = result.groups[n];
      h += '<tr><td>' + esc(n) + '</td>' + CFG.results.map(function (res) { return '<td>' + esc(showValue(res, r.values[res.key])) + '</td>'; }).join('') + '</tr>';
    });
    body.innerHTML = h + '</tbody></table></div>';
  }
}
function render() { pickWho(); renderChips(); fillTexts(); renderMine(); renderAll(); }

$('.rep-chips').addEventListener('click', function (e) { const b = e.target.closest('[data-g]'); if (b) { who = b.dataset.g; render(); } });
$('.rep-mine-body').addEventListener('click', function (e) { if (e.target.closest('.rep-gomea')) app.navigate(CFG.flags.recv ? 'analysis' : 'measure'); });
root.querySelectorAll('.rep-var').forEach(function (el) { el.addEventListener('input', function () { setText(function (t) { t.vars = Object.assign({}, t.vars); t.vars[el.dataset.v] = el.value; }); }); });
root.querySelectorAll('.rep-qa').forEach(function (el) { el.addEventListener('input', function () { setText(function (t) { t.q = Array.isArray(t.q) ? t.q.slice() : []; t.q[Number(el.dataset.i)] = el.value; }); }); });
$('.rep-conc').addEventListener('input', function (e) { setText(function (t) { t.conclusion = e.target.value; }); });
$('.rep-err').addEventListener('input', function (e) { setText(function (t) { t.errors = e.target.value; }); });
const csvBtn = $('.rep-csv');
if (csvBtn) csvBtn.addEventListener('click', function () { exportCsv(data); say('엑셀 파일로 저장했어요.'); });
` + printJs + String.raw`${fl.submitReport ? SUBMIT_PART : ''}` + String.raw`
app.on('state:mea-main:data', function (d) { data = normData(d); render(); });
app.on('state:lab:result', function (r) { result = r || null; render(); });
app.on('screen:change', function (id) { if (id === 'report') render(); });
render();
`;
  return { html, css, js };
}

// ───────────── 🖥 수업 화면 (board-main, 선생님 큰 화면) ─────────────
// 길잡이 EXTRA_SCREENS.board 두 줄 + public/modules/class-board.js guide 대로: 큰 글씨 목표·실험 순서·남은 시간, 칠판 연결 상태·수업 코드,
// 모둠 진행판("측정 ✔·보고서 ✔" 는 낸 결과로 저절로, 선생님이 눌러 고치기·결과 파일 불러오기도). 다른 기기에서 온 글은 textContent 로만
function boardRegion(t) {
  const html = `<div class="bd">
  <div class="bd-top lp-row"><b class="bd-conn" role="status"></b><button type="button" class="bd-code">📺 코드 크게</button><button type="button" class="bd-setup">🔗 수업 코드 넣기</button><button type="button" class="bd-full">⛶ 전체 화면</button></div>
  <h1 class="bd-title">${escHtml(t.icon || '🧪')} 오늘의 실험: ${escHtml(t.title)}</h1>
  <p class="bd-goal">🎯 ${escHtml(t.goal)}</p>
  <div class="lp-2col">
  <section class="lp-card bd-steps"><h2>🪜 실험 순서</h2><div class="bd-big" aria-live="polite"></div>
    <div class="lp-bar"><button type="button" class="bd-prev">← 이전</button><button type="button" class="bd-next lp-main">다음 →</button></div></section>
  <section class="lp-card bd-timer"><h2>⏱ 남은 시간</h2><div class="bd-clock"></div></section>
  </div>
  <section class="lp-card bd-prog"><h2>📺 모둠 진행판</h2><p class="lp-muted">모둠이 결과와 보고서를 내면 저절로 켜져요. 연결이 안 되면 단추를 눌러 직접 고칠 수 있어요.</p>
    <div class="bd-cards"></div>
    <div class="lp-bar"><button type="button" class="bd-gminus" aria-label="모둠 하나 줄이기">− 모둠</button><button type="button" class="bd-gplus" aria-label="모둠 하나 늘리기">＋ 모둠</button><button type="button" class="bd-file-btn">📁 모둠 결과 파일 불러오기</button><button type="button" class="bd-reset">표시 모두 지우기</button><input type="file" class="bd-file" accept=".json,application/json" multiple hidden></div>
    <p class="lp-status bd-status" role="status"></p></section>
  ${dialogHtml}
</div>`;
  const css = `${BASE_CSS}
:scope .bd-top { justify-content: space-between; }
:scope .bd-conn { flex: 1 1 14em; font-size: 1.1em; }
:scope .bd-title { margin: 0.2em 0 0.1em; font-size: 2em; line-height: 1.2; }
:scope .bd-goal { margin: 0 0 0.6em; font-size: 1.3em; }
:scope .bd-steps h2, :scope .bd-timer h2, :scope .bd-prog h2 { font-size: 1.2em; }
:scope .bd-big { font-size: 1.8em; font-weight: 700; padding: 0.5em; border-radius: var(--radius); background: var(--bg); border: 3px solid var(--primary); }
:scope .bd-big small { display: block; color: var(--muted); font-size: 0.55em; font-weight: 400; }
:scope .bd-clock .ide-timer-face { font-size: clamp(32px, 6cqi, 80px); }
:scope .bd-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(12em, 1fr)); gap: 0.6em; }
:scope .bd-card { padding: 0.6em; border: 3px solid var(--chip, var(--border)); border-radius: var(--radius); background: var(--bg); min-width: 0; }
:scope .bd-card h3 { margin: 0 0 0.3em; font-size: 1.15em; }
:scope .bd-flags { display: flex; gap: 0.3em; flex-wrap: wrap; }
:scope .bd-flag { min-height: 44px; flex: 1 1 5em; padding: 0.2em 0.4em; }
:scope .bd-flag.on { background: var(--ok); border-color: var(--ok); color: #fff; font-weight: 700; }
:scope .bd-val { margin: 0.4em 0 0; font-size: 1.05em; overflow-wrap: anywhere; }
:scope .bd-val b { font-size: 1.4em; }
`;
  const js = `const STEPS = ${J(t.steps || [])};\nconst TEMPLATE = ${J(t.id || '')};\n` + String.raw`
const $ = function (sel) { return root.querySelector(sel); };
const S = 'board-main:';
const esc2 = function (s) { return String(s == null ? '' : s); };
const objOr = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const NAME_OK = /^[^\s<>][^<>\r\n]{0,23}$/;
let step = Math.max(0, Math.round(Number(app.store.get(S + 'step', 0)) || 0));
let count = Math.round(Number(app.store.get(S + 'count', 6)));
if (!(count >= 1 && count <= 12)) count = 6;
let manual = objOr(app.store.get(S + 'manual', {}));
let imported = objOr(app.store.get(S + 'imported', {}));
let results = [], reports = [];

function say(text, bad) { const el = $('.bd-status'); el.textContent = text || ''; el.classList.toggle('lp-warn', !!bad); }
const askBox = $('.lp-ask');
function ask(title, text) {
  return new Promise(function (resolve) {
    askBox.querySelector('.lp-ask-title').textContent = title;
    askBox.querySelector('.lp-ask-text').textContent = text;
    askBox.addEventListener('close', function () { resolve(askBox.returnValue === 'yes'); }, { once: true });
    askBox.returnValue = 'no';
    askBox.showModal();
  });
}
const colorOf = function (name) { const i = parseInt(name, 10); return 'var(--c' + ((((isNaN(i) ? 1 : i) - 1) % 6) + 1) + ')'; };
const show = function (v) { return typeof v === 'number' && Number.isFinite(v) ? String(app.lab.sig(v, 3)) : esc2(v); };

// 연결 상태 · 수업 코드 (app.board.code 가 있으면 연결됨)
function renderConn() {
  const code = app.board.code;
  $('.bd-conn').textContent = code ? '🟢 연결됨 · 수업 코드 ' + code : '⚪ 아직 칠판에 연결되지 않았어요';
  $('.bd-code').hidden = !code;
  $('.bd-setup').textContent = code ? '🔗 수업 코드 바꾸기' : '🔗 수업 코드 넣기';
}
$('.bd-code').addEventListener('click', function () { app.board.showCode(); });
$('.bd-setup').addEventListener('click', async function () { await app.board.setup(); renderConn(); render(); });
app.on('board:ready', function () { renderConn(); render(); });
app.on('board:error', function (e) { say((e && e.message) || '칠판을 불러오지 못했어요.', true); });
$('.bd-full').addEventListener('click', function () {
  const el = document.documentElement;
  const fail = function () { say('전체 화면으로 바꾸지 못했어요. 브라우저의 전체 화면(F11)을 써 보세요.', true); };
  try {
    const r = document.fullscreenElement ? document.exitFullscreen() : (el.requestFullscreen ? el.requestFullscreen() : null);
    if (r && r.catch) r.catch(fail);
  } catch (e) { fail(); }
});

// 실험 순서 (지금 단계 크게)
function renderStep() {
  const box = $('.bd-big');
  if (!STEPS.length) { box.textContent = '실험 순서가 없어요.'; $('.bd-prev').disabled = true; $('.bd-next').disabled = true; return; }
  step = Math.min(Math.max(0, step), STEPS.length - 1);
  box.textContent = '';
  const sm = document.createElement('small');
  sm.textContent = (step + 1) + ' / ' + STEPS.length + ' 단계';
  box.appendChild(sm);
  box.appendChild(document.createTextNode(STEPS[step]));
  $('.bd-prev').disabled = step <= 0;
  $('.bd-next').disabled = step >= STEPS.length - 1;
  app.store.set(S + 'step', step);
}
$('.bd-prev').addEventListener('click', function () { step--; renderStep(); });
$('.bd-next').addEventListener('click', function () { step++; renderStep(); });
app.timer.mount($('.bd-clock'), { seconds: 600, id: 'board-clock' });

// 모둠 진행판
const whoOf = function (it) { return esc2(it && (it.who || (it.data && it.data['모둠']))).slice(0, 24); };
function names() {
  const set = new Set();
  for (let i = 1; i <= count; i++) set.add(i + '모둠');
  results.concat(reports).forEach(function (it) { const n = whoOf(it); if (n && NAME_OK.test(n)) set.add(n); });
  Object.keys(manual).concat(Object.keys(imported)).forEach(function (n) { if (NAME_OK.test(n)) set.add(n); });
  return Array.from(set).sort(function (a, b) { const x = parseInt(a, 10), y = parseInt(b, 10); return (isNaN(x) ? 99 : x) - (isNaN(y) ? 99 : y) || (a < b ? -1 : a > b ? 1 : 0); });
}
function render() {
  renderConn(); // 칠판 연결은 다른 칸(💬 AI 채팅의 ⚙ 연결)에서 생길 수도 있어 다시 그릴 때마다 확인
  const box = $('.bd-cards');
  box.textContent = '';
  names().forEach(function (name) {
    const res = results.find(function (it) { return whoOf(it) === name; });
    const rep = reports.find(function (it) { return whoOf(it) === name; });
    const m = objOr(manual[name]);
    const data = res ? objOr(res.data) : objOr(imported[name]);
    const doneRes = !!res || !!imported[name] || m.results === true;
    const doneRep = !!rep || m.reports === true;
    const card = document.createElement('div');
    card.className = 'bd-card';
    card.style.setProperty('--chip', colorOf(name));
    const h = document.createElement('h3');
    h.textContent = name;
    card.appendChild(h);
    const fl = document.createElement('div');
    fl.className = 'bd-flags';
    [['results', '측정', doneRes, !!res || !!imported[name]], ['reports', '보고서', doneRep, !!rep]].forEach(function (x) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bd-flag' + (x[2] ? ' on' : ''); b.dataset.n = name; b.dataset.k = x[0]; b.dataset.auto = x[3] ? '1' : '';
      b.setAttribute('aria-pressed', x[2] ? 'true' : 'false');
      b.textContent = x[1] + (x[2] ? ' ✔' : ' ·');
      fl.appendChild(b);
    });
    card.appendChild(fl);
    const p = objOr(data.primary);
    if (data.primary) {
      const v = document.createElement('p');
      v.className = 'bd-val';
      v.appendChild(document.createTextNode(esc2(p.label).slice(0, 30) + ' '));
      const bold = document.createElement('b');
      bold.textContent = show(p.value) + (p.unit && typeof p.value === 'number' ? ' ' + esc2(p.unit).slice(0, 12) : '');
      v.appendChild(bold);
      if (typeof data.errorRate === 'number' && Number.isFinite(data.errorRate)) v.appendChild(document.createTextNode(' · 오차율 ' + app.lab.sig(data.errorRate, 2) + '%'));
      card.appendChild(v);
    }
    box.appendChild(card);
  });
}
$('.bd-cards').addEventListener('click', function (e) {
  const b = e.target.closest('.bd-flag');
  if (!b) return;
  if (b.dataset.auto) { say('이 모둠은 직접 냈어요. 저절로 켜져 있어서 끌 수 없어요.'); return; }
  const n = b.dataset.n, k = b.dataset.k;
  const m = objOr(manual[n]);
  m[k] = m[k] !== true;
  manual[n] = m;
  app.store.set(S + 'manual', manual);
  render();
});
$('.bd-gminus').addEventListener('click', function () { if (count > 1) { count--; app.store.set(S + 'count', count); render(); } });
$('.bd-gplus').addEventListener('click', function () { if (count < 12) { count++; app.store.set(S + 'count', count); render(); } });
$('.bd-reset').addEventListener('click', async function () {
  if (!(await ask('진행판 표시를 모두 지울까요?', '직접 누른 표시와 불러온 결과 파일 값이 없어져요. (모둠이 낸 결과는 칠판 연결에서 다시 와요)'))) return;
  manual = {}; imported = {};
  app.store.set(S + 'manual', manual); app.store.set(S + 'imported', imported);
  render(); say('표시를 모두 지웠어요.');
});

// 모둠 결과 파일 (학생 분석 칸의 "결과 파일로 내보내기" 파일)
function cleanResult(d) {
  const o = objOr(d);
  const name = esc2(o['모둠']).trim().slice(0, 24);
  const p = objOr(o.primary);
  if (!name || !NAME_OK.test(name) || !o.primary) return null;
  if (o.template && TEMPLATE && o.template !== TEMPLATE) return { error: '다른 실험의 결과 파일이에요' };
  const v = p.value;
  return { name: name, data: { primary: { label: esc2(p.label).slice(0, 30), value: typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' ? v.slice(0, 40) : null), unit: esc2(p.unit).slice(0, 12) }, errorRate: typeof o.errorRate === 'number' && Number.isFinite(o.errorRate) ? o.errorRate : null } };
}
$('.bd-file-btn').addEventListener('click', function () { $('.bd-file').click(); });
$('.bd-file').addEventListener('change', async function (e) {
  const files = Array.from(e.target.files || []).slice(0, 20);
  let ok = 0, bad = '';
  for (const f of files) {
    if (f.size > 200 * 1024) { bad = '파일이 너무 커요.'; continue; }
    try {
      const j = JSON.parse(await f.text());
      for (const item of (Array.isArray(j) ? j : [j]).slice(0, 20)) {
        const r = cleanResult(item);
        if (r && r.error) { bad = r.error; continue; }
        if (!r) { bad = '결과 파일이 아니에요.'; continue; }
        imported[r.name] = r.data; ok++;
      }
    } catch (err) { bad = '파일을 읽지 못했어요.'; }
  }
  e.target.value = '';
  app.store.set(S + 'imported', imported);
  render();
  say(ok ? '✅ 모둠 결과 ' + ok + '개를 불러왔어요.' + (bad ? ' (' + bad + ')' : '') : (bad || '불러올 결과가 없어요.'), !ok);
});

app.board.watch('results', function (items) { results = items || []; render(); });
app.board.watch('reports', function (items) { reports = items || []; render(); });
renderConn();
renderStep();
render();
`;
  return { html, css, js };
}

// ───────────── 레이아웃·칸 파일 만들기 ─────────────
const ROWS = 12;
const COLORS = { prep: '#2f9e44', measure: '#1c7ed6', analysis: '#e8590c', report: '#ae3ec9', board: '#0c8599', tabs: '#868e96' };
const REGION_TITLE = { prep: '🧪 실험 준비', measure: '📏 측정 기록', analysis: '📈 그래프 분석', report: '📝 결과 정리' };
const SCREEN_LABEL = { prep: '준비', measure: '측정', analysis: '분석', report: '보고서' };
const SENSOR_SKILL = { sensor: 'bluetooth', camera: 'cameraPulse', motion: 'phoneMotion', sound: 'micSound', light: 'lightMeter' };

function screenLayout(nav, mainId, tabsId) {
  if (nav === 'top') return { cols: 12, rows: ROWS, fill: true, regions: [{ id: tabsId, x: 0, y: 0, w: 12, h: 1 }, { id: mainId, x: 0, y: 1, w: 12, h: ROWS - 1 }] };
  if (nav === 'side') return { cols: 12, rows: ROWS, fill: true, regions: [{ id: tabsId, x: 0, y: 0, w: 2, h: ROWS }, { id: mainId, x: 2, y: 0, w: 10, h: ROWS }] };
  return { cols: 12, rows: ROWS, fill: true, regions: [{ id: mainId, x: 0, y: 0, w: 12, h: ROWS - 1 }, { id: tabsId, x: 0, y: ROWS - 1, w: 12, h: 1 }] };
}

export function labPartsBuild(spec, opts = {}) {
  const r = scan(spec, opts);
  if (!r.ok) throw new Error(`미리 만든 부품으로 만들 수 없는 요청서예요: ${r.reasons.join(' / ')}`);
  const { spec: s, rec, flags } = r;
  const tpl = templateFor(r.tpl, { sensor: r.sensorTpl });
  const nav = normalizeDesign(s.design).nav;
  // 레시피가 가진 센서 가운데 요청서가 고른 방법만
  const sensors = SENSOR_METHODS.filter((m) => flags[m] && rec.sensors?.[m]).map((m) => ({ method: m, ...rec.sensors[m] }));
  const fl = { ...flags };
  const cfgJs = configFor(rec, tpl, fl, sensors);
  const regionFiles = {
    prep: prepRegion(tpl, fl),
    measure: meaRegion(cfgJs, fl, sensors, tpl),
    analysis: anaRegion(cfgJs, fl),
    report: repRegion(cfgJs, tpl, fl),
    ...(fl.boardScreen ? { board: boardRegion(tpl) } : {}),
  };
  const regions = {};
  const proposedRegions = [];
  const screens = [];
  const features = [];
  const NOTE = {
    analysis: fl.recv ? '\n(휴대폰에서 받은 값·손으로 적은 값은 이 칸이 mea-main:data 에 같은 모양으로 넣습니다)' : '',
  };
  // 화면 차례는 요청서 그대로 (선생님 큰 화면은 길잡이가 맨 앞에 둠)
  for (const sc of s.screens) {
    const id = sc.id;
    const extra = LAB_EXTRA[id];
    const mainId = extra ? extra.region : LAB_REGIONS[id], tabsId = extra ? extra.tabs : LAB_TABS[id];
    const lines = sc.items.map((it) => it.text).join('\n');
    regions[mainId] = { ...regionFiles[id], prompt: `${lines}${NOTE[id] || ''}\n${MARK}` };
    regions[tabsId] = { ...tabsRegion(nav, fl.boardScreen), prompt: `화면 이동 탭 (준비·측정·분석·보고서${fl.boardScreen ? '·칠판' : ''})\n${MARK}` };
    screens.push({
      id, title: sc.title, ...(sc.devices?.length ? { devices: sc.devices } : {}), ...(sc.audience ? { audience: sc.audience } : {}),
      phone: [mainId, tabsId], layout: screenLayout(nav, mainId, tabsId),
    });
    proposedRegions.push({ id: mainId, title: extra ? '🖥 수업 화면(칠판)' : REGION_TITLE[id], color: extra ? COLORS.board : COLORS[id], purpose: `${sc.title} 화면 — ${MARK}`, screen: id });
    proposedRegions.push({ id: tabsId, title: `${extra ? '칠판' : SCREEN_LABEL[id]} 화면 탭`, color: COLORS.tabs, purpose: `화면 이동 탭 — ${MARK}`, screen: id });
  }
  const F = (name, region) => features.push({ name, region });
  if (fl.boardScreen) {
    F('선생님 큰 화면: 실험 목표·순서·남은 시간', 'board-main');
    F('칠판 연결 상태·수업 코드(코드 크게 보기)', 'board-main');
    F('모둠 진행판(측정 ✔·보고서 ✔, 결과 파일 불러오기)', 'board-main');
  }
  F('실험 목표·준비물·변인', 'prep-main');
  if (flags.safety) F('안전 점검(모두 체크해야 측정 시작)', 'prep-main');
  if (flags.steps) F('실험 순서(한 단계씩)', 'prep-main');
  F('측정값 표(엔터로 다음 칸)', 'mea-main');
  if (flags.phoneSafe) F('휴대폰 측정 화면의 안전 확인', 'mea-main');
  if (flags.sample) F('예시 자료 버튼', 'mea-main');
  if (flags.timer) F('측정용 초시계', 'mea-main');
  for (const x of sensors) F(`${SENSOR_TITLE[x.method]} 로 재기`, 'mea-main');
  if (flags.live) F('실시간 그래프', 'mea-main');
  if (flags.send) F('휴대폰 → 노트북·태블릿 값 보내기·옮겨 적을 값 크게 보기', 'mea-main');
  F('그래프와 계산 결과', 'ana-main');
  if (flags.recv) F('휴대폰에서 잰 값 받기·손으로 적기', 'ana-main');
  if (flags.boardScreen) F('칠판에 결과 내기·결과 파일 내보내기', 'ana-main');
  if (flags.compare) F('모둠끼리 겹쳐 비교', 'ana-main');
  if (flags.png) F('그래프 그림 저장', 'ana-main');
  F('변인·결론·질문 답 적기', 'rep-main');
  if (flags.submitReport) F('보고서 내기(선생님 컴퓨터로)', 'rep-main');
  if (flags.report) F('보고서 인쇄(A4)', 'rep-main');
  if (flags.csv) F('엑셀 파일로 저장', 'rep-main');
  F('화면 이동 탭', 'prep-tabs');
  const skills = [...new Set([
    'labGraph', 'backup',
    ...(flags.report ? ['print'] : []),
    ...(flags.timer || flags.boardScreen ? ['timer'] : []),
    ...(flags.boardScreen || flags.send || flags.recv ? ['classBoard'] : []),
    ...sensors.map((x) => SENSOR_SKILL[x.method]),
  ])];
  return { proposed: { screens, regions: proposedRegions, features }, regions, skills };
}
