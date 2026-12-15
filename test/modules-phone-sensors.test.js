// 📱 app.motion · 🎤 app.sound · 💡 app.light: 휴대폰 내장 센서 모듈 — 계산 정확도, 안 될 때 쉬운 말 안내, 연습용, 길잡이 연결
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { SKILLS, recommendSkills, skillsPromptSection } from '../public/skills.js';
import { recommendModules, labAnswersFor, detectLab, SKILL_API } from '../public/guide.js';
import { offSkillsUsed } from '../lib/validate.js';
import { promisedApi } from '../lib/module-edit.js';
import motion from '../public/modules/phone-motion.js';
import sound from '../public/modules/mic-sound.js';
import light from '../public/modules/light-meter.js';

const G = 9.80665;

function makeApp(mod, { secure = true, ua = 'Mozilla/5.0 (Linux; Android 14)', protocol = 'https:', extra = {} } = {}) {
  const ctx = {
    console, setInterval, clearInterval, setTimeout, clearTimeout, performance, Math,
    navigator: { userAgent: ua, maxTouchPoints: 5, ...(extra.navigator || {}) },
    isSecureContext: secure,
    location: { protocol },
    document: { addEventListener() {}, hidden: false, documentElement: {} },
    localStorage: { getItem: () => null, setItem() {} },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    ...extra.window,
  };
  ctx.window = ctx; ctx.addEventListener = extra.addEventListener || (() => {}); ctx.removeEventListener = () => {};
  vm.createContext(ctx);
  vm.runInContext(RUNTIME, ctx);
  vm.runInContext('__ideApp.__markReady()', ctx);
  vm.runInContext(mod.runtime, ctx);
  return { app: ctx.__ideApp, ctx };
}

// ───────── 📱 움직임 ─────────
test('📱 기울기: 평평히 두면 0°, 세우면 90°, 가만히 두면 전체 가속도 9.8', async () => {
  const { app } = makeApp(motion);
  await app.motion.start({ practice: true, manual: true });
  for (let k = 0; k < 100; k++) app.motion.__feed(k * 0.02, { x: 0, y: 0, z: G });
  let s = app.motion.latest();
  assert.ok(Math.abs(s.tilt) < 1, `평평 ${s.tilt}`);
  assert.ok(Math.abs(s.a - G) < 0.05);
  assert.ok(s.shake < 0.1);
  for (let k = 0; k < 200; k++) app.motion.__feed(2 + k * 0.02, { x: 0, y: G, z: 0 });
  s = app.motion.latest();
  assert.ok(Math.abs(s.tilt - 90) < 2, `세움 ${s.tilt}`);
  assert.ok(Math.abs(s.tiltX - 90) < 2, `앞뒤 ${s.tiltX}`);
  app.motion.stop();
});

test('📱 진자 주기: 1.0~2.5초를 ±2% 안으로 (잡음이 있어도)', async () => {
  for (const P of [1.0, 1.42, 2.0, 2.5]) {
    const { app } = makeApp(motion);
    await app.motion.start({ practice: true, manual: true });
    let seed = 7;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
    for (let k = 0; k < 500; k++) {
      const t = k * 0.02, th = 0.3 * Math.sin(2 * Math.PI * t / P);
      app.motion.__feed(t, { x: G * Math.sin(th) + rnd() * 0.3, y: G * Math.cos(th) + rnd() * 0.3, z: rnd() * 0.3 });
    }
    const r = app.motion.period({ seconds: 10 });
    assert.ok(r.ok, r.message);
    assert.ok(Math.abs(r.period - P) / P < 0.02, `${P}초인데 ${r.period}`);
    assert.ok(r.swings >= 3);
    app.motion.stop();
  }
  const { app } = makeApp(motion);
  await app.motion.start({ practice: true, manual: true });
  for (let k = 0; k < 100; k++) app.motion.__feed(k * 0.02, { x: 0, y: 0, z: G });
  const r = app.motion.period();
  assert.equal(r.ok, false); assert.match(r.message, /흔들/);
});

test('📱 자유 낙하: 떨어진 시간과 높이(½gt²)를 알려 준다', async () => {
  const { app } = makeApp(motion);
  const falls = [];
  app.on('motion:fall', (f) => falls.push(f));
  await app.motion.start({ practice: true, manual: true });
  let t = 0;
  const step = (g, n) => { for (let k = 0; k < n; k++) { t += 0.01; app.motion.__feed(t, g); } };
  step({ x: 0, y: 0, z: G }, 100);
  step({ x: 0.1, y: 0, z: 0.2 }, 32); // 0.32초
  step({ x: 0, y: 0, z: 30 }, 5);
  step({ x: 0, y: 0, z: G }, 50);
  assert.equal(falls.length, 1);
  assert.ok(Math.abs(falls[0].duration - 0.32) < 0.02, `${falls[0].duration}`);
  assert.ok(Math.abs(falls[0].heightCm - 50) < 6, `${falls[0].heightCm}cm`);
  assert.deepEqual(app.motion.lastFall(), falls[0]);
  // 손에서 잠깐 흔들린 것(0.03초)은 낙하가 아님
  step({ x: 0, y: 0, z: 1 }, 3); step({ x: 0, y: 0, z: G }, 20);
  assert.equal(falls.length, 1);
});

test('📱 안 될 때: https 아님·센서 없음(컴퓨터)·아이폰 권한 거절 → 쉬운 말', async () => {
  let { app } = makeApp(motion, { secure: false });
  let r = await app.motion.start();
  assert.equal(r.reason, 'insecure'); assert.match(r.message, /https/);
  ({ app } = makeApp(motion));
  r = await app.motion.start();
  assert.equal(r.reason, 'nosensor', '이벤트 자체가 없음');
  ({ app } = makeApp(motion, { extra: { window: { DeviceMotionEvent: function () {}, DeviceOrientationEvent: function () {} } } }));
  r = await app.motion.start({ wait: 0.3 });
  assert.equal(r.reason, 'nosensor', '값이 안 들어옴'); assert.match(r.message, /연습용/);
  assert.equal(app.motion.state().running, false);
  const DM = function () {}; DM.requestPermission = async () => 'denied';
  ({ app } = makeApp(motion, { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', extra: { window: { DeviceMotionEvent: DM } } }));
  r = await app.motion.start();
  assert.equal(r.reason, 'denied'); assert.match(r.message, /허용/);
  // 아이폰 허용 + 값이 들어오면 켜짐 (아이폰 부호 뒤집기: 화면 위로 두면 z = +9.8)
  const handlers = {};
  const DM2 = function () {}; DM2.requestPermission = async () => 'granted';
  ({ app } = makeApp(motion, { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', extra: { window: { DeviceMotionEvent: DM2 }, addEventListener: (t, f) => { handlers[t] = f; } } }));
  const p = app.motion.start();
  await new Promise((res) => setTimeout(res, 20));
  handlers.devicemotion({ accelerationIncludingGravity: { x: 0, y: 0, z: -G }, acceleration: { x: 0, y: 0, z: 0 }, rotationRate: null });
  r = await p;
  assert.ok(r.ok, r.message);
  assert.ok(app.motion.latest().gz > 9, '아이폰 부호 맞춤');
  app.motion.stop();
});

test('📱 연습용 진자 + 정해진 시간 재기(measure)', async () => {
  const { app } = makeApp(motion);
  await app.motion.start({ practice: true, mode: 'pendulum', period: 1.5 });
  const res = await app.motion.measure(1.2);
  assert.ok(res.ok, res.message);
  assert.ok(res.samples.length > 30, `${res.samples.length}개`);
  assert.ok(res.stats.a.n > 30 && Math.abs(res.stats.a.mean - G) < 0.5);
  app.motion.stop();
  assert.equal(app.motion.state().running, false);
});

test('📱 연습용 진자: 실 길이를 주면 2π√(L/g) 주기로 흔들리고, practice.length 로 길이를 바꿀 수 있다', async () => {
  let tick = null;
  const { app } = makeApp(motion, { extra: { window: { setInterval: (fn) => { tick = fn; return 1; }, clearInterval() {} } } });
  await app.motion.start({ practice: true, mode: 'pendulum', length: 1.0 });
  assert.ok(tick, '연습 장치가 돌기 시작');
  for (let i = 0; i < 120; i++) tick(); // 12초어치 (한 번에 0.1초)
  let r = app.motion.period();
  assert.ok(r.ok, r.message);
  assert.ok(Math.abs(r.period - 2 * Math.PI * Math.sqrt(1 / G)) < 0.05, `길이 1 m → ${r.period}초`);
  app.motion.practice.length(0.25);
  for (let i = 0; i < 120; i++) tick();
  r = app.motion.period();
  assert.ok(r.ok, r.message);
  assert.ok(Math.abs(r.period - 2 * Math.PI * Math.sqrt(0.25 / G)) < 0.05, `길이 0.25 m → ${r.period}초`);
  app.motion.stop();
});

// ───────── 🎤 소리 ─────────
test('🎤 소리 높이: 진동수 칸에서 꼭대기를 ±2Hz 로, 잡음만이면 null', () => {
  const { app } = makeApp(sound);
  const sr = 48000, n = 4096, bw = sr / 2 / n;
  for (const hz of [196, 261.6, 440, 523.3, 1000, 2637]) {
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = -100 + 60 * Math.exp(-Math.pow((i * bw - hz) / (bw * 1.2), 2));
    const got = app.sound.__peakHz(f, sr);
    assert.ok(Math.abs(got - hz) < 2, `${hz} → ${got}`);
  }
  const flat = new Float32Array(n).map(() => -90 + Math.random() * 5);
  assert.equal(app.sound.__peakHz(flat, sr), null);
  const sine = new Float32Array(4800).map((_, i) => Math.sin(2 * Math.PI * 440 * i / sr));
  assert.ok(Math.abs(app.sound.__level(sine) - -3.01) < 0.05, '꽉 찬 사인파 = -3 dBFS');
});

test('🎤 큰 소리(박수) 순간 알림 + 연습용 소리 재기', async () => {
  const { app } = makeApp(sound);
  const louds = [];
  app.on('sound:loud', (e) => louds.push(e));
  await app.sound.start({ practice: true, manual: true });
  let t = 0;
  for (let k = 0; k < 50; k++) { t += 0.04; app.sound.__feed(t, 38 + Math.random(), null); }
  app.sound.__feed(t += 0.04, 88, null, t - 0.013);
  app.sound.__feed(t += 0.04, 80, null);
  for (let k = 0; k < 20; k++) { t += 0.04; app.sound.__feed(t, 39, null); }
  app.sound.__feed(t += 0.04, 86, null);
  assert.equal(louds.length, 2);
  assert.ok(louds[1].t - louds[0].t > 0.8 && louds[1].t - louds[0].t < 0.9);
  app.sound.stop();
  await app.sound.start({ practice: true, hz: 523 });
  const res = await app.sound.measure(3.4);
  assert.ok(res.ok);
  assert.ok(res.stats.db.mean > 30 && res.stats.db.mean < 80);
  assert.ok(Math.abs(res.stats.hz.mean - 523) < 3, `연습 소리 ${res.stats.hz.mean}`);
  assert.ok(app.sound.spectrum(32).hz.length === 32);
  app.sound.stop();
});

test('🎤 마이크가 안 될 때 쉬운 말', async () => {
  let { app } = makeApp(sound, { secure: false });
  assert.equal((await app.sound.start()).reason, 'insecure');
  ({ app } = makeApp(sound));
  assert.equal((await app.sound.start()).reason, 'nomic');
  for (const [name, reason, word] of [['NotAllowedError', 'denied', '허용'], ['NotReadableError', 'busy', '다른 앱']]) {
    ({ app } = makeApp(sound, { extra: { navigator: { mediaDevices: { getUserMedia: async () => { const e = new Error('x'); e.name = name; throw e; } } }, window: { AudioContext: function () {} } } }));
    const r = await app.sound.start();
    assert.equal(r.reason, reason); assert.ok(r.message.includes(word), r.message);
  }
});

// ───────── 💡 빛 ─────────
test('💡 빛 센서가 있으면 lx, 없으면 카메라로, 둘 다 없으면 쉬운 말', async () => {
  class FakeALS {
    constructor() { this.h = {}; this.illuminance = 320; }
    addEventListener(t, f) { this.h[t] = f; }
    start() { setTimeout(() => this.h.reading && this.h.reading(), 10); }
    stop() {}
  }
  let { app } = makeApp(light, { extra: { window: { AmbientLightSensor: FakeALS } } });
  let r = await app.light.start();
  assert.ok(r.ok, r.message); assert.equal(r.source, 'sensor');
  assert.equal(app.light.latest().value, 320); assert.equal(app.light.unit(), 'lx');
  app.light.stop();
  ({ app } = makeApp(light));
  r = await app.light.start();
  assert.equal(r.reason, 'nocamera');
  ({ app } = makeApp(light, { extra: { navigator: { mediaDevices: { getUserMedia: async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; } } } } }));
  r = await app.light.start();
  assert.equal(r.reason, 'denied');
  ({ app } = makeApp(light, { secure: false }));
  assert.equal((await app.light.start()).reason, 'insecure');
  ({ app } = makeApp(light, { protocol: 'content:' }));
  assert.equal((await app.light.start()).reason, 'file');
});

test('💡 연습용(거리 바꾸기) + 그래프에 실시간 점 더하기(pipe)', async () => {
  const { app } = makeApp(light);
  await app.light.start({ practice: true });
  app.light.practice.distance(0.5);
  const pts = [];
  const off = app.light.pipe({ add: (label, p) => pts.push({ label, ...p }) }, { label: '빛', every: 0 });
  const res = await app.light.measure(0.8);
  off();
  assert.ok(res.ok);
  assert.ok(Math.abs(res.stats.value.mean - (40 / 0.25 + 20)) < 15, `${res.stats.value.mean}`);
  assert.ok(pts.length >= 5 && pts[0].label === '빛' && pts[0].x === 0);
  app.light.stop();
});

test('💡 카메라 어림: 값이 끝에 붙으면 바로 주의, 여러 번 잰 값이 거의 같으면 결과에 warning', async () => {
  const { app } = makeApp(light);
  const st = [];
  app.on('light:status', (d) => st.push(d));
  await app.light.start({ practice: true, manual: true });
  let T = 0;
  const feed = (v, n = 20) => { for (let k = 0; k < n; k++) app.light.__feed((T += 0.1), v, 'camera'); };
  feed(99.6);
  assert.equal(app.light.state().phase, 'warn');
  assert.match(st.at(-1).message, /너무 밝아서/);
  feed(50);
  assert.equal(app.light.state().phase, 'ok', '돌아오면 주의를 거둠');
  const measureAt = async (v) => { const p = app.light.measure(0.5); feed(v, 5); return p; };
  const r1 = await measureAt(40.2), r2 = await measureAt(40.8);
  assert.ok(r1.ok && r2.ok && !r1.warning && !r2.warning, '두 번까지는 판단하지 않음');
  const r3 = await measureAt(41.0);
  assert.match(r3.warning || '', /거의 같아요 \(40~41\)/);
  assert.equal(app.light.state().phase, 'warn');
  const r4 = await measureAt(12);
  assert.ok(!r4.warning, '값이 크게 바뀌면 주의 없음');
  assert.equal(app.light.state().phase, 'ok');
  // 빛 센서(lx)·연습용 값에는 이 주의를 붙이지 않음
  const r5 = await (async () => { const p = app.light.measure(0.5); for (let k = 0; k < 5; k++) app.light.__feed((T += 0.1), 300, 'sensor'); return p; })();
  assert.ok(r5.ok && !r5.warning);
  app.light.stop();
});

// ───────── 목록·추천·길잡이·AI 사용법 ─────────
test('📱🎤💡 모듈 목록·낱말 추천·길잡이·AI 사용법·꺼진 모듈 자동 켜기', () => {
  for (const id of ['phoneMotion', 'micSound', 'lightMeter']) assert.ok(SKILLS.find((s) => s.id === id), id);
  const rec = (t) => recommendSkills(t);
  assert.ok(rec('휴대폰으로 진자 주기 재기').includes('phoneMotion'));
  assert.ok(rec('자유 낙하 실험').includes('phoneMotion'));
  assert.ok(rec('교실 소음 측정 앱').includes('micSound'));
  assert.ok(rec('소리굽쇠 진동수 재기').includes('micSound'));
  assert.ok(rec('거리에 따른 빛의 세기').includes('lightMeter'));
  assert.ok(rec('조도 측정').includes('lightMeter'));
  for (const t of ['그래프 기울기와 추세선', '우리 반 출석부 DB', '화면 밝기를 조금 어둡게', '가계부 앱']) {
    const r = rec(t);
    assert.ok(!r.includes('phoneMotion') && !r.includes('micSound') && !r.includes('lightMeter'), `${t} → ${r}`);
  }
  for (const t of ['휴대폰으로 진자 주기 실험', '소리 크기 측정 실험 앱', '빛의 세기 실험', '자유 낙하 실험']) assert.ok(detectLab(t), t);
  let a = labAnswersFor('스마트폰 가속도 센서로 진자 실험');
  assert.deepEqual(a.measure, ['motion', 'repeat'], '휴대폰 센서면 블루투스 아님');
  assert.ok(recommendModules({ kind: 'lab', answers: a }).includes('phoneMotion'));
  a = labAnswersFor('마이크로비트 온도 센서');
  assert.ok(a.measure.includes('sensor'));
  a = labAnswersFor('소리 크기와 빛의 세기를 함께 재는 실험');
  assert.ok(a.measure.includes('sound') && a.measure.includes('light'));
  const guide = skillsPromptSection({ enabled: ['phoneMotion', 'micSound', 'lightMeter'] });
  for (const w of ['app.motion.mount', 'app.motion.period', 'motion:fall', 'app.sound.start', 'sound:loud', 'app.light.measure', 'pipe']) assert.ok(guide.includes(w), w);
  assert.ok(SKILL_API.phoneMotion.test('app.motion.start()'));
  assert.ok(!SKILL_API.micSound.test('app.sound = new Audio()'), '자기 효과음 변수는 아님');
  assert.deepEqual(offSkillsUsed('app.light.mount("#a"); app.motion.start();', []).sort(), ['lightMeter', 'phoneMotion']);
  for (const [m, fns] of [[motion, ['mount', 'start', 'period']], [sound, ['mount', 'start', 'calibrate']], [light, ['mount', 'start', 'measure']]]) {
    const api = promisedApi(m.id, m.guide);
    for (const f of fns) assert.ok(api.includes(f), `${m.id}.${f}`);
  }
});
