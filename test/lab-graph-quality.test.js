// 📈 app.lab 품질: 눈금 숫자 다듬기·거듭제곱 맞춤·exp 의 k/반감 시간·되풀이 측정 튀는 값(3번)·CSV 소수 찌꺼기·사용법 글
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsPromptSection } from '../public/skills.js';

function lab() {
  const win = { document: { title: '실험', body: null, addEventListener() {} }, console, Blob, setTimeout, clearTimeout, addEventListener() {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['labGraph'] })}`, win);
  return win.__ideApp.lab;
}
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

test('📈 눈금: 소수 찌꺼기(−5.55×10⁻¹⁷) 없이 깔끔한 숫자', () => {
  const L = lab();
  for (const [lo, hi] of [[-0.6, 0.6], [0, 0], [0, 1.265], [0.0001, 0.00057], [-3.3, 101], [0.1, 0.7], [0, 3e7]]) {
    const { ticks, labels } = L.axisTicks(lo, hi);
    assert.ok(ticks.length >= 2, `${lo}..${hi}`);
    for (const s of labels) assert.doesNotMatch(s, /10⁻1[0-9]|e-|0000000/, `${lo}..${hi}: ${s}`);
    assert.ok(labels.includes('0') || ticks.every((t) => t !== 0), '0 은 그냥 0');
  }
  assert.deepEqual([...L.axisTicks(0, 3e7).labels], ['0', '1×10⁷', '2×10⁷', '3×10⁷']);
  assert.deepEqual([...L.axisTicks(0.1, 0.7).labels], ['0', '0.2', '0.4', '0.6', '0.8']);
});

test('📈 거듭제곱 맞춤(power): 빛 세기 역제곱이면 지수 ≈ −2, 로그-로그 R²', () => {
  const L = lab();
  const pts = [0.1, 0.2, 0.3, 0.4, 0.5].map((x) => [x, (4 / (x * x)) * (1 + 0.01 * Math.sin(x * 50))]);
  const f = L.fit(pts, 'power');
  assert.equal(f.type, 'power');
  near(f.b, -2, 0.05); assert.equal(f.exponent, f.b);
  near(f.a, 4, 0.2);
  assert.ok(f.r2 > 0.999);
  assert.match(f.eq, /^y = 4\.\d+·x\^−\d\.\d+$/);
  assert.match(L.fit([[1, 2]], 'power').err, /2개 이상/);
  assert.equal(L.fit([[0, 5], [-1, 2], [2, 1]], '거듭제곱').type, 'power', '0 이하 x 는 빼고 셈');
});

test('📈 exp: k·tau·half·base 를 주고, (xs, ys) 꼴·옵션 객체 꼴도 같은 수', () => {
  const L = lab();
  const xs = [0, 2, 4, 6, 8, 10, 15, 20], ys = xs.map((t) => 22 + 58 * Math.exp(-0.139 * t));
  const a = L.fit(xs.map((x, i) => ({ x, y: ys[i] })), 'exp', { base: 22 });
  near(a.k, 0.139, 1e-9); near(a.tau, 1 / 0.139, 1e-9); near(a.half, Math.LN2 / 0.139, 1e-9); assert.equal(a.base, 22); near(a.a, 58, 1e-6);
  const b = L.fit(xs, ys, 'exp', { base: 22 });
  assert.equal(b.half, a.half, '같은 입력이면 같은 수');
  const c = L.fit(xs.map((x, i) => [x, ys[i]]), { type: 'cooling', base: 22 });
  assert.equal(c.k, a.k);
  // base 를 안 주면 스스로 찾는다 (냉각에도 회복에도 같은 식)
  near(L.fit(xs, ys, 'exp').base, 22, 0.05);
  // 일차 맞춤의 절편 이름
  const lin = L.fit([[0, 1], [1, 3], [2, 5]], 'linear');
  assert.equal(lin.intercept, lin.b); assert.equal(lin.slope, lin.a);
});

test('📈 stats: 3번 잰 값에서도 튀는 값, 자리 번호는 넘긴 배열(빈칸 포함), 시간 기록은 trend', () => {
  const L = lab();
  assert.deepEqual([...L.stats([1.2, 1.22, 0.91]).outliers], [2]);
  assert.deepEqual([...L.stats([1.2, '', 1.21, 2.5]).outliers], [3], '빈칸도 자리를 차지한다');
  assert.deepEqual([...L.stats([1, 2, 3]).outliers], [], '어느 것이 튀는지 모르면 고르지 않는다');
  assert.deepEqual([...L.stats([92, 88, 97]).outliers], []);
  assert.deepEqual([...L.stats([22, 1.5, 25]).outliers], [1]);
  assert.deepEqual([...L.stats([10, 10, 10, 10.01]).outliers], [], '아주 작은 차이는 튀는 값이 아니다');
  assert.deepEqual([...L.stats([10, 10.2, 9.9, 10.1, 25, '', 'x']).outliers], [4], '예전 결과 그대로');
  assert.deepEqual([...L.stats([1.2, 1.25, 1.0], { tol: 0.1 }).outliers], [2]);
  const cool = L.stats([80, 70, 60, 52, 45, 40]);
  assert.equal(cool.trend, true); assert.deepEqual([...cool.outliers], [], '식는 온도의 0분 값은 튀는 값이 아니다');
  assert.equal(L.stats([1, 2, 3, 4]).median, 2.5);
  assert.equal(L.errorRate(9.6, 9.8) > 0, true);
  assert.ok(L.errorRate(9.6, 9.8, { signed: true }) < 0);
});

test('📈 CSV: 소수 찌꺼기 다듬기, 배열 줄·객체 줄 모두', () => {
  const L = lab();
  assert.equal(L.csv([[1.2650000000000001, 0.1 + 0.2, 3]]), '﻿1.265,0.3,3');
  assert.equal(L.csv([{ 모둠: '1모둠', '시간(분)': 0.30000000000000004 }], ['모둠', '시간(분)']), '﻿모둠,시간(분)\r\n1모둠,0.3');
});

test('📈 AI 사용법: 새 옵션과 결과 모양을 정확히 적는다', () => {
  const p = skillsPromptSection({ enabled: ['labGraph'] });
  for (const w of ["'power'", 'log:', 'refs:', 'slope:', 'fn:', 'toImage', 'k(', 'half(', 'intercept', 'exponent', 'app.lab.colors', 'var(--primary)', 'trend', '자리 번호', 'halfLabel', 'g.fits()', '배열의 배열', '값을 넣으면 그래프가 그려져요']) assert.ok(p.includes(w), w);
  assert.doesNotMatch(p, /반쯤 돌아오는 시간/, '식는 곡선에도 맞는 말');
});
