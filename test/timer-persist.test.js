// ⏱ 타이머: { id, persist: true } 를 주면 새로 고쳐도 이어 가는지, 주지 않으면 예전과 똑같은지
// (앱 5개 시뮬 2026-12-18 단점 8: 수업 타이머가 도는 중에 새로 고치면 처음으로 돌아갔고, 칸 코드로는 고칠 수 없었음)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsPromptSection } from '../public/skills.js';

function fakeStorage() {
  const ls = {};
  const hide = (name, fn) => Object.defineProperty(ls, name, { value: fn, enumerable: false });
  hide('getItem', (k) => (Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null));
  hide('setItem', (k, v) => { ls[k] = String(v); });
  hide('removeItem', (k) => { delete ls[k]; });
  return ls;
}
// 시계: wall = 벽시계(Date.now), perf = 그 창이 열린 뒤 흐른 시간(performance.now, 새로 고치면 처음부터)
const clock = { wall: 1_700_000_000_000, perf: 0 };
const pass = (ms) => { clock.wall += ms; clock.perf += ms; };
// 새 창(새로 고침): 같은 저장 공간, performance.now 는 처음부터
function openPage(localStorage) {
  clock.perf = 3;
  class FakeDate extends Date { static now() { return clock.wall; } }
  const win = { document: { title: '수업도구', body: null, addEventListener() {} }, localStorage, console, TextDecoder, Blob, location: {}, navigator: {}, addEventListener() {}, Date: FakeDate, performance: { now: () => clock.perf }, setTimeout: () => 1, clearTimeout() {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['timer'] })}`, win);
  return win.__ideApp;
}

test('timer persist: 도는 카운트다운은 새로 고친 뒤에도 닫혀 있던 시간까지 더해 이어 간다', () => {
  const ls = fakeStorage();
  let t = openPage(ls).timer.create({ seconds: 300, id: '발표', persist: true, sound: false });
  t.start();
  pass(60_000);
  assert.equal(t.text(), '04:00');
  pass(30_000); // 이 사이 새로 고침
  const app = openPage(ls);
  const ends = [];
  app.on('timer:end', (i) => ends.push(i.id));
  t = app.timer.create({ seconds: 300, id: '발표', persist: true, sound: false });
  assert.equal(t.running, true, '돌던 시계는 계속 돈다');
  assert.equal(t.text(), '03:30');

  // 멈춘 뒤 새로 고치면 멈춘 그대로
  t.pause();
  pass(100_000);
  t = openPage(ls).timer.create({ seconds: 300, id: '발표', persist: true, sound: false });
  assert.equal(t.running, false);
  assert.equal(t.text(), '03:30');

  // 도는 중에 닫아 두었다가 끝난 뒤에 열면: 끝난 모습으로 (끝 알림·소리를 뒤늦게 내지 않음)
  t.start();
  pass(600_000);
  const late = openPage(ls);
  const lateEnds = [];
  late.on('timer:end', (i) => lateEnds.push(i.id));
  t = late.timer.create({ seconds: 300, id: '발표', persist: true });
  assert.equal(t.text(), '00:00');
  assert.equal(t.running, false);
  assert.equal(t.ended, true);
  assert.deepEqual(lateEnds, []);

  // 처음으로(시간 바꿈)도 남는다
  t.reset(120);
  t = openPage(ls).timer.create({ seconds: 300, id: '발표', persist: true });
  assert.equal(t.text(), '02:00');
  assert.equal(t.ended, false);
  assert.deepEqual(ends, []);
});

test('timer persist: 초시계는 센 횟수까지 이어 받고, 반나절 넘게 지난 "도는 중"은 멈춘 것으로 본다', () => {
  const ls = fakeStorage();
  let sw = openPage(ls).timer.create({ mode: 'stopwatch', precision: 2, id: '진자', persist: true, laps: 10 });
  sw.start();
  pass(1500); sw.lap();
  pass(1500); sw.lap();
  pass(500);
  sw = openPage(ls).timer.create({ mode: 'stopwatch', precision: 2, id: '진자', persist: true, laps: 10 });
  assert.equal(sw.running, true);
  assert.equal(sw.count, 2);
  assert.equal(sw.text(), '00:03.50');
  pass(13 * 3600 * 1000); // 옛 백업을 불러왔거나 며칠 뒤에 연 경우
  sw = openPage(ls).timer.create({ mode: 'stopwatch', precision: 2, id: '진자', persist: true, laps: 10 });
  assert.equal(sw.running, false);
  assert.equal(sw.text(), '00:03.00', '마지막으로 적어 둔 때(두 번째 세기)의 시간');
});

test('timer persist: 주지 않으면 예전과 같다 (저장하지 않고, 같은 id 로 다시 만들어도 처음부터) · autostart 는 이어 받은 것이 없을 때만', () => {
  const ls = fakeStorage();
  const t = openPage(ls).timer.create({ seconds: 60, id: 'x' });
  t.start();
  pass(5000);
  assert.deepEqual(Object.keys(ls), [], '저장 공간에 아무것도 쓰지 않음');
  assert.equal(openPage(ls).timer.create({ seconds: 60, id: 'x' }).text(), '01:00');
  assert.equal(openPage(ls).timer.create({ seconds: 60, persist: true }).running, false, 'id 가 없으면 persist 도 저장하지 않음');
  assert.deepEqual(Object.keys(ls), []);

  let a = openPage(ls).timer.create({ seconds: 60, id: 'auto', persist: true, autostart: true, sound: false });
  assert.equal(a.running, true);
  pass(10_000);
  a.pause();
  a = openPage(ls).timer.create({ seconds: 60, id: 'auto', persist: true, autostart: true, sound: false });
  assert.equal(a.running, false, '사람이 멈춰 둔 시계를 새로 고침이 다시 돌리지 않음');
  assert.equal(a.text(), '00:50');
  assert.equal(openPage(ls).timer.create({ seconds: 60, id: 'plain', autostart: true, sound: false }).running, true, 'persist 없는 autostart 는 예전처럼');

  // 앱이 치운 시계(destroy)는 멈춘 것으로 적어 둔다 — 새로 고침이 치운 시계를 되살려 돌리지 않게
  const d = openPage(ls).timer.create({ seconds: 60, id: 'gone', persist: true, sound: false });
  d.start();
  pass(4000);
  d.destroy();
  pass(20_000);
  const back = openPage(ls).timer.create({ seconds: 60, id: 'gone', persist: true, sound: false });
  assert.equal(back.running, false);
  assert.equal(back.text(), '00:56');
});

test('timer persist: 같은 이름으로 또 만들면 살아 있는 그 시계를 돌려주고(끝 알림은 한 번), 앱이 정한 처음 시간이 바뀌면 쉬던 시계는 새 시간을 쓴다', () => {
  const ls = fakeStorage();
  const app = openPage(ls);
  const ends = [];
  app.on('timer:end', (i) => ends.push(i.id));
  const a = app.timer.create({ seconds: 5, id: '발표', persist: true, sound: false });
  a.start();
  pass(2000);
  // 화면을 다시 그리며 같은 이름으로 또 만든 경우: 두 번째 시계가 저장해 둔 것에서 이어 돌면 끝 알림이 두 번 온다
  const b = app.timer.create({ seconds: 5, id: '발표', persist: true, sound: false });
  assert.equal(b, a, '같은 시계');
  assert.equal(b.text(), '00:03');
  assert.equal(app.timer.all().length, 1);
  // persist 를 주지 않은 시계는 예전처럼 부를 때마다 새 시계
  const p1 = app.timer.create({ seconds: 5, id: 'plain' });
  assert.notEqual(app.timer.create({ seconds: 5, id: 'plain' }), p1);

  // 쉬고 있던 시계: 앱이 5분을 10분으로 고쳤으면 10분으로 (이 기기에서만 5분으로 남지 않게)
  let t = openPage(ls).timer.create({ seconds: 300, id: '모둠', persist: true, sound: false });
  t.start(); pass(1000); t.reset(); // 저장: 쉬는 중 · 300초
  assert.equal(openPage(ls).timer.create({ seconds: 600, id: '모둠', persist: true, sound: false }).text(), '10:00');
  // 단추로 고른 시간은 앱이 그대로면 이어 받고, 도는 중·멈춘 중이던 시계는 앱이 바뀌어도 하던 것을 이어 간다
  t = openPage(ls).timer.create({ seconds: 600, id: '모둠', persist: true, sound: false });
  t.reset(120);
  assert.equal(openPage(ls).timer.create({ seconds: 600, id: '모둠', persist: true, sound: false }).text(), '02:00');
  t = openPage(ls).timer.create({ seconds: 600, id: '모둠', persist: true, sound: false });
  t.start(); pass(20_000); t.pause();
  assert.equal(openPage(ls).timer.create({ seconds: 900, id: '모둠', persist: true, sound: false }).text(), '01:40');
  assert.deepEqual(ends, []);
});

test('timer 사용법: 새로 고쳐도 이어 가는 방법과 끝 소리 끄는 방법을 영역 AI 에게 알려 준다', () => {
  const guide = skillsPromptSection({ enabled: ['timer'] });
  assert.match(guide, /persist: true/);
  assert.match(guide, /sound: false/);
});
