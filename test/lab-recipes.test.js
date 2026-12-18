// ⚡ 실험 계산 레시피(public/lab-recipes.js): 9개 틀 모두·식 문법·열 짜임·예시 자료로 이론값에 가까운 결과
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { skillsRuntime } from '../public/skills.js';
import { LAB_TEMPLATES } from '../public/lab-templates.js';
import { LAB_RECIPES, RECIPE_VERSION, labRecipe } from '../public/lab-recipes.js';

const ids = ['heart', 'pendulum', 'freefall', 'cooling', 'light', 'spring', 'dissolve', 'cart', 'led'];

function lab() {
  const win = { document: { title: '실험', body: null, addEventListener() {} }, console, Blob, setTimeout, clearTimeout, addEventListener() {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['labGraph'] })}`, win);
  return win.__ideApp.lab;
}
const L = lab();

const fn = (args, expr) => new Function(...args, `return (${expr});`);
const isNum = (v) => v !== '' && v != null && Number.isFinite(+v);

// ── 레시피를 예시 자료로 돌려 결과를 계산 (약속 문서 4절 Result 계산 방식 그대로) ──
function compute(rec, { rows: inRows = rec.sample.rows, consts: inConsts = rec.sample.consts || {} } = {}) {
  const c = { ...inConsts };
  const calcCols = rec.cols.filter((col) => !col.input && col.calc);
  const rows = [];
  inRows.forEach((src, i) => {
    const r = { ...src };
    const prev = i ? rows[i - 1] : null;
    for (const col of calcCols) r[col.key] = fn(['r', 'c', 'prev'], col.calc)(r, c, prev);
    rows.push(r);
  });
  if (rec.chart === 'bars') {
    const stats = {};
    for (const cond of rec.cols.find((x) => x.key === rec.x).options) {
      const vals = rows.filter((r) => r[rec.x] === cond).flatMap((r) => rec.y.map((k) => r[k]));
      stats[cond] = L.stats(vals);
    }
    return { rows, c, stats, values: Object.fromEntries(rec.results.map((res) => [res.key, fn(['fit', 'c', 'pts', 'rows', 'stats'], res.calc)(null, c, [], rows, stats)])) };
  }
  const useRows = rec.fitUse ? rows.filter((r) => fn(['r', 'c'], rec.fitUse)(r, c)) : rows;
  const by = new Map();
  for (const r of useRows) {
    const x = r[rec.x], y = r[rec.y];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (!by.has(x)) by.set(x, []);
    by.get(x).push(y);
  }
  const pts = [...by.entries()].map(([x, ys]) => ({ x, y: ys.reduce((a, b) => a + b, 0) / ys.length })).sort((a, b) => a.x - b.x);
  const base = rec.base ? fn(['c'], rec.base)(c) : undefined;
  const fit = L.fit(pts, rec.fit, rec.fit === 'exp' ? { base } : {});
  const values = {}, errorRate = {};
  for (const res of rec.results) {
    values[res.key] = fn(['fit', 'c', 'pts', 'rows', 'stats'], res.calc)(fit, c, pts, rows, {});
    if (res.theory != null) {
      const th = typeof res.theory === 'number' ? res.theory : fn(['c'], res.theory)(c);
      errorRate[res.key] = L.errorRate(values[res.key], th);
    }
  }
  return { rows, c, pts, fit, values, errorRate };
}

test('레시피: 9개 틀 모두 있고 모양이 약속대로', () => {
  assert.equal(RECIPE_VERSION, 1);
  assert.deepEqual(LAB_TEMPLATES.map((t) => t.id).sort(), [...ids].sort());
  for (const id of ids) {
    const r = labRecipe(id);
    assert.ok(r, id);
    assert.equal(r.id, id);
    assert.equal(LAB_RECIPES[id], r);
    assert.ok(['xy', 'bars'].includes(r.chart), id);
    assert.ok(['prop', 'linear', 'quad', 'exp', 'invsq', 'power', 'none'].includes(r.fit), id);
    assert.equal(r.chart === 'bars', r.fit === 'none', `${id}: bars 는 fit none`);
    assert.ok([true, false, 'x'].includes(r.zero), id);
    assert.equal(typeof r.repeat, 'boolean', id);
    assert.ok(Array.isArray(r.refs) && Array.isArray(r.consts) && Array.isArray(r.results), id);
  }
  assert.equal(labRecipe('nope'), null);
});

test('레시피: 열 key 가 겹치지 않고 x·y·센서 col 이 cols 에 있고 sample 은 input 열만', () => {
  for (const id of ids) {
    const r = LAB_RECIPES[id];
    const keys = r.cols.map((c) => c.key);
    assert.equal(new Set(keys).size, keys.length, `${id}: 열 key 겹침`);
    for (const c of r.cols) {
      assert.match(c.key, /^[a-zA-Z][a-zA-Z0-9]*$/, `${id}.${c.key}`);
      assert.ok(c.label && typeof c.unit === 'string', `${id}.${c.key}`);
      assert.equal(typeof c.input, 'boolean');
      if (!c.input) assert.ok(c.calc, `${id}.${c.key}: 계산 열은 calc`);
      if (c.type === 'choice') assert.ok(c.options?.length, `${id}.${c.key}`);
    }
    const ys = Array.isArray(r.y) ? r.y : [r.y];
    assert.ok(keys.includes(r.x), `${id}.x`);
    for (const y of ys) assert.ok(keys.includes(y), `${id}.y ${y}`);
    const inputKeys = new Set(r.cols.filter((c) => c.input).map((c) => c.key));
    for (const row of r.sample.rows) for (const k of Object.keys(row)) assert.ok(inputKeys.has(k), `${id}: 예시 줄에 input 아닌 열 ${k}`);
    const constKeys = r.consts.map((c) => c.key);
    assert.equal(new Set(constKeys).size, constKeys.length, `${id}: 상수 key 겹침`);
    for (const k of Object.keys(r.sample.consts || {})) assert.ok(constKeys.includes(k), `${id}: 예시 상수 ${k}`);
    for (const c of r.consts) assert.ok(c.label && typeof c.unit === 'string', `${id}.${c.key}`);
    for (const [m, s] of Object.entries(r.sensors)) {
      assert.ok(['camera', 'motion', 'sound', 'light', 'sensor'].includes(m), `${id}.sensors.${m}`);
      assert.ok(keys.includes(s.col) && inputKeys.has(s.col), `${id}.sensors.${m}.col 은 input 열`);
      for (const k of s.fillNext || []) assert.ok(inputKeys.has(k), `${id}.fillNext ${k}`);
      assert.ok(['pulse', 'motion', 'sound', 'light', 'ble'].includes(s.ns));
      assert.ok(['measure', 'period', 'latest'].includes(s.call));
      assert.ok(s.note.length > 5);
      if (s.ns === 'ble') assert.ok(s.blePractice, `${id}: ble 는 blePractice`);
    }
    for (const x of r.results) assert.ok(x.key && x.label && x.calc, `${id}.${x.key}`);
    assert.equal(r.results.filter((x) => x.primary).length, 1, `${id}: primary 는 하나`);
    assert.equal(new Set(r.results.map((x) => x.key)).size, r.results.length);
  }
});

test('레시피: 표 열 이름·단위는 틀의 table 과 같고, 축 이름은 틀 graph 글 그대로', () => {
  for (const t of LAB_TEMPLATES) {
    const r = LAB_RECIPES[t.id];
    const names = new Set(r.cols.map((c) => (c.unit ? `${c.label}(${c.unit})` : c.label)));
    for (const h of t.table) assert.ok(names.has(h), `${t.id}: 틀의 열 "${h}" 가 레시피에 없음 (${[...names].join(' | ')})`);
    assert.equal(r.xLabel, t.graph.x, `${t.id}.xLabel`);
    assert.equal(r.yLabel, t.graph.y, `${t.id}.yLabel`);
    // 틀 table 에 없는 계산 열만 extra
    for (const c of r.cols) if (c.extra) assert.ok(!c.input && !t.table.includes(c.unit ? `${c.label}(${c.unit})` : c.label), `${t.id}.${c.key}`);
  }
});

test('레시피: 모든 식이 new Function 으로 문법 오류 없이 만들어짐 (한 줄 식)', () => {
  const exprs = [];
  for (const id of ids) {
    const r = LAB_RECIPES[id];
    for (const c of r.cols) { if (c.calc) exprs.push([`${id}.${c.key}.calc`, ['r', 'c', 'prev'], c.calc]); if (c.check) exprs.push([`${id}.${c.key}.check`, ['v', 'r', 'c'], c.check]); }
    for (const c of r.consts) if (c.check) exprs.push([`${id}.const.${c.key}.check`, ['v', 'c'], c.check]);
    for (const x of r.results) { exprs.push([`${id}.${x.key}.calc`, ['fit', 'c', 'pts', 'rows', 'stats'], x.calc]); if (typeof x.theory === 'string') exprs.push([`${id}.${x.key}.theory`, ['c'], x.theory]); }
    if (r.fitUse) exprs.push([`${id}.fitUse`, ['r', 'c'], r.fitUse]);
    if (r.base) exprs.push([`${id}.base`, ['c'], r.base]);
    for (const ref of r.refs) for (const k of ['y', 'x', 'slope', 'intercept']) if (ref[k] != null) exprs.push([`${id}.ref.${k}`, ['c'], ref[k]]);
    for (const [m, s] of Object.entries(r.sensors)) exprs.push([`${id}.sensors.${m}.read`, ['res', 'c'], s.read]);
  }
  for (const [name, args, expr] of exprs) {
    assert.doesNotMatch(expr, /;\s*$|\bfunction\b|\n/, `${name}: 한 줄 식이어야 함`);
    assert.doesNotThrow(() => fn(args, expr), name);
    // 문장 하나가 아니라 식인지: 앞에 return ( … ); 로 감싸도 다른 문장이 끼지 않는지
    assert.doesNotMatch(expr.replace(/'[^']*'|"[^"]*"/g, ''), /\b(document|window|app|localStorage|fetch|eval)\b/, `${name}: 바깥 이름`);
  }
  assert.ok(exprs.length > 60);
});

test('레시피: 칸이 비어도 계산 열·검사 식이 터지지 않고 안내 글은 쉬운 존댓말', () => {
  for (const id of ids) {
    const r = LAB_RECIPES[id];
    const c = {};
    const blank = (v) => Object.fromEntries(r.cols.map((col) => [col.key, v]));
    for (const v of [NaN, '', null, undefined]) {
      const row = blank(v);
      for (const col of r.cols) {
        if (col.calc) assert.doesNotThrow(() => fn(['r', 'c', 'prev'], col.calc)(row, c, null), `${id}.${col.key}`);
        if (col.check) assert.doesNotThrow(() => { const m = fn(['v', 'r', 'c'], col.check)(row[col.key], row, c); assert.equal(typeof m, 'string'); }, `${id}.${col.key}.check`);
      }
    }
    for (const col of r.cols) assert.doesNotMatch(`${col.label}${col.unit}`, /\b(null|undefined|NaN)\b/);
  }
  // 비운 줄은 계산값이 NaN (빈칸으로 보임)
  const pend = LAB_RECIPES.pendulum;
  assert.ok(Number.isNaN(fn(['r', 'c', 'prev'], pend.cols.find((x) => x.key === 'T').calc)({ L: 0.5, t10: NaN }, {}, null)));
  // 안내 글(check 결과)에 코딩 용어가 없음
  const msgs = [];
  for (const id of ids) for (const col of LAB_RECIPES[id].cols) if (col.check) for (const m of col.check.match(/'[^']*[가-힣][^']*'/g) || []) msgs.push(m);
  assert.ok(msgs.length >= 10);
  for (const m of msgs) assert.doesNotMatch(m, /null|undefined|NaN|함수|변수|배열|코드/, m);
});

test('레시피 검사 식: 틀의 checks 가 실제로 안내를 낸다', () => {
  const chk = (id, key, v, r = {}, c = {}) => fn(['v', 'r', 'c'], LAB_RECIPES[id].cols.find((x) => x.key === key).check)(v, r, c);
  assert.match(chk('pendulum', 'L', 40), /cm/);
  assert.equal(chk('pendulum', 'L', 0.6), '');
  assert.match(chk('pendulum', 't10', 1.6), /1번 왕복/);
  assert.equal(chk('pendulum', 't10', 15.6), '');
  assert.match(chk('heart', 'bpm', 300), /너무/);
  assert.match(chk('heart', 'bpm', 20), /너무/);
  assert.equal(chk('heart', 'bpm', 90), '');
  assert.match(chk('freefall', 'h', 120), /cm/);
  assert.match(chk('cooling', 'temp', 120, {}, { room: 22 }), /100/);
  assert.match(chk('cooling', 'temp', 10, {}, { room: 22 }), /방 온도/);
  assert.equal(chk('cooling', 'temp', 37, {}, { room: 22 }), '');
  assert.match(chk('light', 'l3', 150, { l1: 100, l2: 200 }), /20%/);
  assert.equal(chk('light', 'l3', 101, { l1: 100, l2: 102 }), '');
  assert.equal(chk('light', 'l3', 100, { l1: 100, l2: '' }), '');
  assert.match(chk('spring', 'down', 12, { up: 11 }), /0\.5 cm/);
  assert.match(chk('spring', 'up', 9, {}, { L0: 10 }), /처음 길이/);
  assert.equal(chk('spring', 'up', 11.9, {}, { L0: 10 }), '');
  assert.match(chk('dissolve', 's3', 40, { s1: 92, s2: 88 }), /25%/);
  assert.equal(chk('dissolve', 's3', 22, { s1: 24, s2: 28 }), '', '틀의 예시(뜨거운 물)는 안내가 뜨지 않음');
  assert.match(chk('cart', 't', 30), /초/);
  assert.match(chk('cart', 'd', 1.2, { t: 1.2 }), /cm/);
  assert.equal(chk('cart', 'd', 22.8, { t: 1 }), '');
  assert.match(fn(['v', 'c'], LAB_RECIPES.cart.consts.find((x) => x.key === 'hgt').check)(120, { len: 100 }), /확인/);
  assert.match(chk('led', 'nm', 63), /nm/);
  assert.match(chk('led', 'v1', 0.5), /문턱/);
  assert.equal(chk('led', 'v1', 1.73), '');
});

// ───── 예시 자료를 넣으면 이론값·예상값에 가까운 결과 ─────
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≈ ${b} (±${tol})`);

test('예시 자료 · 🕰 진자: g ≈ 9.8 (오차 5% 안)', () => {
  const o = compute(LAB_RECIPES.pendulum);
  assert.equal(o.pts.length, 5);
  near(o.values.g, 9.8, 9.8 * 0.05, 'g');
  assert.ok(o.errorRate.g < 5, `오차율 ${o.errorRate.g}`);
  assert.ok(o.fit.r2 > 0.99);
  // 길이마다 g 도 9.8 둘레
  for (const r of o.rows) near(r.gEach, 9.8, 0.8, `L=${r.L}`);
  near(o.rows[0].T, 0.9, 1e-9); near(o.rows[0].T2, 0.81, 1e-9);
  // 같은 길이를 두 줄 재면 평균 점 하나
  const rr = LAB_RECIPES.pendulum;
  const dup = compute(rr, { rows: [...rr.sample.rows, { L: 0.2, t10: 9.2 }] });
  assert.equal(dup.pts.length, 5);
  near(dup.pts[0].y, ((9.0 / 10) ** 2 + (9.2 / 10) ** 2) / 2, 1e-9);
  // 참고선(이론 g=9.8) 기울기
  near(fn(['c'], rr.refs[0].slope)({}), 4.028, 0.001);
});

test('예시 자료 · 🪂 떨어지는 물체: g ≈ 9.8 (오차 5% 안)', () => {
  const o = compute(LAB_RECIPES.freefall);
  near(o.values.g, 9.8, 9.8 * 0.05, 'g');
  assert.ok(o.errorRate.g < 5);
  assert.ok(o.fit.r2 > 0.99);
  for (const r of o.rows) near(r.gEach, 9.8, 1.6, `h=${r.h}`);
  near(o.rows[2].t2, 0.2025, 1e-9);
});

test('예시 자료 · ❤ 운동과 심장 박동: 오른 만큼 56, 반쯤 돌아온 시간 2분 안팎, 바닥은 쉴 때 심박수', () => {
  const o = compute(LAB_RECIPES.heart);
  assert.equal(o.fit.type, 'exp');
  assert.equal(o.fit.base, 72);
  assert.equal(o.values.rise, 56);
  assert.ok(o.values.half > 1.5 && o.values.half < 3, `half ${o.values.half}`);
  assert.ok(o.fit.r2 > 0.9, `r2 ${o.fit.r2}`);
  // 쉴 때 값을 안 적으면 오른 만큼은 NaN (빈칸)
  assert.ok(Number.isNaN(compute(LAB_RECIPES.heart, { consts: {} }).values.rise));
  assert.equal(fn(['c'], LAB_RECIPES.heart.refs[0].y)({ rest: 72 }), 72);
});

test('예시 자료 · 🌡 식는 물: k ≈ 0.139 · 절반 되는 시간 ≈ 5분 (방 온도 22 °C 바닥)', () => {
  const o = compute(LAB_RECIPES.cooling);
  near(o.fit.base, 22, 1e-9);
  near(o.values.k, 0.139, 0.012, 'k');
  near(o.values.half, 5, 0.5, 'half');
  assert.equal(o.values.diff, 58);
  // 구간마다 내려간 온도: 처음이 가장 빠름
  const rates = o.rows.map((r) => r.rate).filter(Number.isFinite);
  assert.equal(rates.length, 5);
  for (let i = 1; i < rates.length; i++) assert.ok(rates[i] < rates[i - 1] + 1e-9, `${rates}`);
  near(rates[0], 7, 1e-9);
});

test('예시 자료 · 💡 빛의 세기와 거리: k ≈ 101 lx·m², 지수 ≈ −2, 2배 거리에서 1/4', () => {
  const rec = LAB_RECIPES.light;
  const o = compute(rec);
  assert.equal(o.fit.type, 'invsq');
  near(o.values.k, 101, 4, 'k');
  near(o.values.exponent, -2, 0.1, '지수');
  near(o.values.ratio, 0.25, 0.03, '비율');
  assert.ok(o.errorRate.exponent < 5, `지수 오차율 ${o.errorRate.exponent}`);
  for (const r of o.rows) near(r.k, 101, 3, `d=${r.d}`);
  // 주변 밝기를 빼면 먼 거리 값이 달라짐: 주변 20 lx
  const amb = compute(rec, { rows: rec.sample.rows.map((r) => ({ ...r, l1: r.l1 + 20 })), consts: { amb: 20 } });
  near(amb.values.k, o.values.k, 1e-6);
  // 3번 평균: 2회·3회를 같이 적으면 평균, 비우면 있는 값만
  const row = { d: 0.4, l1: 600, l2: 640, l3: 680 };
  near(fn(['r', 'c', 'prev'], rec.cols.find((x) => x.key === 'lx').calc)(row, { amb: 0 }, null), 640, 1e-9);
  near(fn(['r', 'c', 'prev'], rec.cols.find((x) => x.key === 'lx').calc)({ d: 0.4, l1: 600, l2: '', l3: NaN }, {}, null), 600, 1e-9);
});

test('예시 자료 · 🌀 용수철: 기울기 ≈ 0.2 cm/g, k ≈ 4.9 N/m, 탄성 한계 넘은 줄은 추세선에서 뺌', () => {
  const rec = LAB_RECIPES.spring;
  const o = compute(rec);
  near(o.fit.a, 0.2, 0.01, '기울기');
  near(o.values.k, 4.9, 0.3, 'k');
  assert.ok(o.fit.r2 > 0.99);
  near(o.rows[1].ext, 1.85, 1e-9);
  // 50 g 에서 탄성 한계를 넘어 많이 늘어난 줄: 한계 40 g 을 적으면 뺀다
  const over = [...rec.sample.rows.slice(0, 5), { m: 50, up: 24, down: 24 }];
  const withLimit = compute(rec, { rows: over, consts: { L0: 10, limit: 40 } });
  const without = compute(rec, { rows: over, consts: { L0: 10 } });
  assert.equal(withLimit.pts.length, 5);
  assert.equal(without.pts.length, 6);
  near(withLimit.values.k, 4.9, 0.4, '한계 적으면 k 는 그대로');
  assert.ok(without.values.k < withLimit.values.k - 0.5, '안 빼면 기울기가 틀어짐');
  // limit 이 비어도(null·빈 글·0) 모두 씀
  for (const lim of [null, '', 0, NaN, undefined]) assert.equal(compute(rec, { consts: { L0: 10, limit: lim } }).pts.length, 6, String(lim));
  assert.equal(fn(['r', 'c'], rec.fitUse)({ m: 50 }, { limit: 40 }), false);
  assert.equal(fn(['r', 'c'], rec.fitUse)({ m: 30 }, { limit: 40 }), true);
});

test('예시 자료 · 🧂 녹는 시간: 가장 빨리 녹은 조건은 뜨거운 물, 약 3.7배', () => {
  const o = compute(LAB_RECIPES.dissolve);
  assert.equal(o.values.fastest, '뜨거운 물');
  near(o.values.times, 92.3333 / 24.6667, 0.01, '배');
  near(o.stats['찬물'].kept.mean, 92.3333, 0.001);
  assert.equal(o.stats['미지근한 물'].n, 3);
  // 값이 없는 조건은 건너뜀
  const part = compute(LAB_RECIPES.dissolve, { rows: [LAB_RECIPES.dissolve.sample.rows[0]] });
  assert.equal(part.values.fastest, '찬물');
  assert.ok(Number.isNaN(part.values.times));
  const none = compute(LAB_RECIPES.dissolve, { rows: [] });
  assert.equal(none.values.fastest, '');
});

test('예시 자료 · 🚗 수레: 가속도 ≈ 46 cm/s², 이론값 49 와 오차율 약 6%', () => {
  const rec = LAB_RECIPES.cart;
  const o = compute(rec);
  near(o.values.a, 46, 1, 'a');
  near(o.errorRate.a, 6.1, 1, '오차율');
  assert.ok(o.errorRate.a < 10);
  assert.ok(o.fit.r2 > 0.99);
  // 이론값 식: 980 × 높이 ÷ 길이 = 49
  assert.equal(fn(['c'], rec.results.find((x) => x.primary).theory)(o.c), 49);
  // 구간 속력: 이웃 줄(prev)로, 첫 줄은 빈칸, 점점 커짐
  assert.ok(Number.isNaN(o.rows[0].v));
  const v = o.rows.slice(1).map((r) => r.v);
  for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], `${v}`);
  near(v[0], (8.2 - 3.8) / 0.2, 1e-9);
  // 높이를 바꾸면 이론값도 바뀜
  assert.equal(fn(['c'], rec.results.find((x) => x.primary).theory)({ len: 100, hgt: 10 }), 98);
});

test('예시 자료 · 🔆 LED: 플랑크 상수 h ≈ 6.63 (오차 5% 안), 기울기 ≈ 0.414, 절편 ≈ −0.25', () => {
  const rec = LAB_RECIPES.led;
  const o = compute(rec);
  assert.equal(o.fit.type, 'linear');
  near(o.values.slope, 0.414, 0.01, '기울기');
  near(o.values.intercept, -0.25, 0.05, '절편');
  near(o.values.h, 6.626, 6.626 * 0.05, 'h');
  assert.ok(o.errorRate.h < 5, `오차율 ${o.errorRate.h}`);
  assert.ok(o.values.r2 > 0.99);
  // 진동수 = 3000 ÷ 파장
  near(o.rows[0].f, 4.762, 0.001);
  near(o.rows[4].f, 7.407, 0.001);
  // 같은 LED 를 여러 번 잰 문턱 전압은 평균
  assert.equal(fn(['r', 'c', 'prev'], rec.cols.find((x) => x.key === 'vth').calc)({ v1: 1.7, v2: 1.8, v3: 1.9 }, {}, null).toFixed(2), '1.80');
  assert.equal(fn(['r', 'c', 'prev'], rec.cols.find((x) => x.key === 'vth').calc)({ v1: 1.7, v2: '', v3: NaN }, {}, null), 1.7);
});

// ───── 센서 read 식: 각 모듈이 돌려주는 모양과 맞는지 ─────
test('센서 read: 각 모듈 반환 모양으로 숫자가 나온다', () => {
  const read = (id, m, res, c = {}) => fn(['res', 'c'], LAB_RECIPES[id].sensors[m].read)(res, c);
  // phone-motion.js period(): { ok, period(초), freq, swings }
  assert.equal(read('pendulum', 'motion', { ok: true, period: 1.2, freq: 0.833, swings: 5 }), 12);
  // camera-pulse.js measure(): { ok, bpm, quality, beats, seconds }
  assert.equal(read('heart', 'camera', { ok: true, bpm: 81.4, quality: 0.8, beats: 20, seconds: 15 }), 81.4);
  // light-meter.js measure(): { ok, samples, stats: { value: { mean, … } } }
  assert.equal(read('light', 'light', { ok: true, samples: 30, stats: { value: { mean: 230, min: 220, max: 240, sd: 5 } } }), 230);
  // bluetooth.js latest(): { 장치id: values } — 'dist:12.3' → { dist: 12.3 }, 'temp:23.5' → { temp: 23.5 }
  assert.equal(read('cart', 'sensor', { a1: { dist: 42.5 } }, { d0: 10 }), 32.5);
  assert.equal(read('cart', 'sensor', { a1: { dist: 42.5 } }, {}), 42.5, '출발 거리를 안 적으면 그대로');
  assert.equal(read('cooling', 'sensor', { a1: { temp: 61.2 } }), 61.2);
  assert.equal(read('led', 'sensor', { a1: { v: 1.84, i: 0.1, nm: 590 } }), 1.84);
  assert.equal(read('led', 'sensor', { a1: null, b2: { v: 2.1, i: 0, nm: 525 } }), 2.1, '끊긴 장치(null)는 건너뜀');
  assert.ok(Number.isNaN(read('cart', 'sensor', {}, { d0: 0 })), '장치가 없으면 NaN');
  assert.equal(LAB_RECIPES.cart.sensors.sensor.usesConsts, true);
  assert.equal(LAB_RECIPES.cooling.sensors.sensor.usesConsts, undefined);
});

test('센서 방법: 틀의 sensor·answers 와 맞는다', () => {
  for (const t of LAB_TEMPLATES) {
    const r = LAB_RECIPES[t.id];
    const has = (m) => Object.keys(r.sensors).includes(m);
    // 틀이 권하는 휴대폰 센서만
    if (t.answers.measure.includes('camera')) assert.ok(has('camera'), `${t.id} camera`); else assert.ok(!has('camera'), `${t.id} camera 없어야`);
    if (t.answers.measure.includes('motion')) assert.ok(has('motion'), `${t.id} motion`); else assert.ok(!has('motion'), `${t.id} motion 없어야`);
    if (t.answers.measure.includes('light')) assert.ok(has('light'), `${t.id} light`); else assert.ok(!has('light'), `${t.id} light 없어야`);
    assert.ok(!has('sound'), `${t.id}: 이 틀들은 소리를 재지 않음`);
    // 센서 장치(ble)는 틀에 sensor 가 있거나 그 틀의 bySensor 글이 센서 수업을 말할 때만, 연습 종류는 틀의 kind 와 같게
    if (t.sensor) { assert.ok(has('sensor'), `${t.id} sensor`); assert.equal(r.sensors.sensor.blePractice, t.sensor.kind, `${t.id} 연습 종류`); }
    if (has('sensor') && !t.sensor) assert.ok(t.bySensor && ['cooling'].includes(t.id), `${t.id}: 틀에 sensor 가 없는데 센서 장치를 넣음`);
  }
  assert.equal(LAB_RECIPES.cooling.sensors.sensor.blePractice, 'cooling');
});
