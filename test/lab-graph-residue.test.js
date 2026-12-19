// 📈 실험 그래프: 계산 끝에 남는 찌꺼기를 절편·식에 그대로 보여 주지 않는지
// (앱 5개 시뮬 2026-12-18 단점 8: 자유낙하 맞춤에서 절편이 0 대신 "1.11×10⁻¹⁶" 으로 보였음)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { skillsRuntime } from '../public/skills.js';

function lab() {
  const win = { document: { title: '실험', body: null, addEventListener() {} }, console, Blob, setTimeout, clearTimeout, addEventListener() {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['labGraph'] })}`, win);
  return win.__ideApp.lab;
}

test('직선·이차 맞춤: 0 이어야 할 계수의 계산 찌꺼기는 0 으로, 진짜 작은 값은 그대로', () => {
  const { fit, sig } = lab();
  // 자유낙하 y = 4.9·t² 를 가로축 t² 로 놓은 직선: 절편은 0
  const fall = fit([0.1, 0.2, 0.3, 0.4, 0.5].map((t) => ({ x: t * t, y: 4.9 * t * t })), 'linear');
  assert.equal(fall.intercept, 0);
  assert.equal(fall.eq, 'y = 4.90x + 0');
  assert.doesNotMatch(fall.eq, /×10/);
  // 보통 자료의 절편은 건드리지 않는다
  const usual = fit([{ x: 1, y: 2.1 }, { x: 2, y: 3.9 }, { x: 3, y: 6.2 }], 'linear');
  assert.ok(Math.abs(usual.intercept + 0.0333) < 0.001);
  assert.equal(usual.eq, 'y = 2.05x − 0.0333');
  // 값 자체가 아주 작은 실험(마이크로 단위)의 작은 절편은 찌꺼기가 아니다
  const micro = fit([{ x: 1e-6, y: 2e-6 }, { x: 2e-6, y: 4.1e-6 }, { x: 3e-6, y: 5.9e-6 }], 'linear');
  assert.ok(Math.abs(micro.intercept) > 5e-8);
  const quad = fit([0, 1, 2, 3, 4].map((x) => ({ x, y: 2 * x * x })), 'quad');
  assert.equal(quad.b, 0);
  assert.equal(quad.c, 0);
  assert.equal(fit([{ x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }], 'linear').slope, 0);
  // 지수 표기: 반올림으로 '10.00×10⁻⁸' 이 되지 않게
  assert.equal(sig(9.999999e-8, 3), '1.00×10⁻⁷');
  assert.equal(sig(1.234e-7, 3), '1.23×10⁻⁷');
  assert.equal(sig(123456789, 3), '1.23×10⁸');
});
