// ❤ 카메라 맥박 모듈(app.pulse): 박동 찾기 정확도, 손가락 떼기, 카메라 안 될 때 쉬운 말 안내, 모듈 목록 등록
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { SKILLS, recommendSkills, skillsPromptSection } from '../public/skills.js';
import { recommendModules, labAnswersFor, detectLab } from '../public/guide.js';
import mod from '../public/modules/camera-pulse.js';

function makeApp({ secure = true, gum = null, ua = 'Mozilla/5.0 (Linux; Android 14)', protocol = 'https:' } = {}) {
  const ctx = {
    console, setInterval, clearInterval, setTimeout, clearTimeout, performance,
    navigator: { userAgent: ua, maxTouchPoints: 5, mediaDevices: gum ? { getUserMedia: gum, enumerateDevices: async () => [] } : undefined },
    isSecureContext: secure,
    location: { protocol },
    document: { addEventListener() {}, hidden: false },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  ctx.window = ctx; ctx.addEventListener = () => {};
  vm.createContext(ctx);
  vm.runInContext(RUNTIME, ctx);
  vm.runInContext('__ideApp.__markReady()', ctx);
  vm.runInContext(mod.runtime, ctx);
  return ctx.__ideApp;
}

// 실제 손가락 신호와 비슷한 빨강 밝기: 박동(빠른 오름) + 중복맥 + 숨쉬기 흔들림 + 잡음
function seeded(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
function feedSignal(app, { bpm, seconds, fps = 30, amp = 3, noise = 0.8, t0 = 0, seed = 1 }) {
  const rnd = seeded(seed);
  let phase = 0, ibi = 60 / bpm;
  for (let k = 0; k < seconds * fps; k++) {
    const t = t0 + k / fps;
    phase += 1 / fps / ibi;
    if (phase >= 1) { phase -= 1; ibi = (60 / bpm) * (1 + (rnd() - 0.5) * 0.08); }
    const p = Math.exp(-Math.pow((phase - 0.15) / 0.07, 2)) + 0.4 * Math.exp(-Math.pow((phase - 0.45) / 0.09, 2));
    const r = 185 - amp * p + 4 * Math.sin(t * 2 * Math.PI * 0.25) + (rnd() - 0.5) * 2 * noise;
    app.pulse.__feed(t, r, 45, 35);
  }
}

test('❤ 박동 찾기: 45~170 회/분을 잡음·숨쉬기 흔들림·중복맥이 있어도 ±3 안으로', async () => {
  for (const bpm of [45, 60, 75, 95, 120, 145, 170]) {
    const app = makeApp();
    await app.pulse.start({ practice: true, manual: true });
    feedSignal(app, { bpm, seconds: 20, seed: bpm });
    const s = app.pulse.state();
    assert.equal(s.phase, 'ok', `${bpm}: 측정 중`);
    assert.ok(Math.abs(s.bpm - bpm) < 3, `${bpm} 회/분인데 ${s.bpm?.toFixed(1)}`);
    assert.ok(s.quality > 0.4, `${bpm}: 믿을 만한 정도 ${s.quality}`);
    app.pulse.stop();
  }
});

test('❤ 손가락을 떼면 다시 기다리고, 덮으면 처음부터 다시 잰다', async () => {
  const app = makeApp();
  const phases = [];
  app.on('pulse:status', (d) => phases.push(d.phase));
  await app.pulse.start({ practice: true, manual: true });
  feedSignal(app, { bpm: 80, seconds: 10 });
  assert.equal(app.pulse.state().phase, 'ok');
  for (let k = 0; k < 30; k++) app.pulse.__feed(10 + k / 30, 120, 115, 110); // 손가락 뗌: 빨강만 크지 않음
  const s = app.pulse.state();
  assert.equal(s.phase, 'nofinger');
  assert.equal(s.bpm, null, '뗀 뒤엔 숫자를 비움');
  assert.match(app.pulse.messages.nofinger, /손가락/);
  feedSignal(app, { bpm: 100, seconds: 12, t0: 11 });
  assert.ok(Math.abs(app.pulse.state().bpm - 100) < 3, '다시 덮으면 새로 잼');
  assert.ok(phases.includes('settling') && phases.includes('nofinger'));
  app.pulse.stop();
});

test('❤ 정해진 시간 재기(measure): 연습용 맥박으로 결과·멈춤', async () => {
  const app = makeApp();
  await app.pulse.start({ practice: true, bpm: 90 });
  const prog = [];
  const res = await app.pulse.measure(5, (p) => prog.push(p));
  assert.ok(res.ok, res.message);
  assert.ok(Math.abs(res.bpm - 90) < 4, `90 인데 ${res.bpm}`);
  assert.ok(prog.length > 3 && prog.at(-1).left <= 0.3);
  const p2 = app.pulse.measure(30);
  setTimeout(() => app.pulse.cancelMeasure(), 300);
  const r2 = await p2;
  assert.equal(r2.ok, false);
  assert.match(r2.message, /멈췄/);
  app.pulse.stop();
  assert.equal(app.pulse.state().running, false);
});

test('❤ 손가락이 안 잡히면 재기가 멈춘 까닭을 알려 주고, 오래 못 잡으면 저절로 멈추며 손목 맥박 안내', async () => {
  const app = makeApp();
  await app.pulse.start({ practice: true, manual: true }); // 값을 넣지 않음 = 손가락이 카메라에 없음
  const prog = [];
  const t0 = Date.now();
  const res = await app.pulse.measure(15, (p) => prog.push(p), { giveUp: 3 });
  assert.ok(Date.now() - t0 < 6000, '정해 둔 때에 멈춤');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'nofinger');
  assert.match(res.message, /손가락/); assert.match(res.message, /손목 맥박/);
  const w = prog.find((p) => p.waiting);
  assert.ok(w, '기다리는 중 표시');
  assert.equal(w.left, 15, '시간은 줄지 않음');
  assert.match(w.message, /손가락/); assert.match(w.message, /시간이 줄어요/);
  app.pulse.stop();
});

test('❤ 카메라가 안 될 때: https 아님·권한 막힘·카메라 없음·사용 중 → 쉬운 말 안내, 아이폰은 플래시 안내', async () => {
  let app = makeApp({ secure: false });
  let r = await app.pulse.start();
  assert.equal(r.ok, false); assert.equal(r.reason, 'insecure'); assert.match(r.message, /https/);
  app = makeApp({ gum: null });
  r = await app.pulse.start();
  assert.equal(r.reason, 'nocamera');
  for (const [name, reason, word] of [['NotAllowedError', 'denied', '허용'], ['NotFoundError', 'nocamera', '카메라'], ['NotReadableError', 'busy', '다른 앱']]) {
    app = makeApp({ gum: async () => { const e = new Error('x'); e.name = name; throw e; } });
    const errs = [];
    app.on('pulse:error', (e) => errs.push(e));
    r = await app.pulse.start();
    assert.equal(r.reason, reason); assert.ok(r.message.includes(word), r.message);
    assert.equal(errs.length, 1);
    assert.equal(app.pulse.state().running, false);
  }
  // 휴대폰에서 파일로 연 경우: 권한 바꾸라는 말 대신 https 주소로 열라는 말
  app = makeApp({ protocol: 'content:' });
  r = await app.pulse.start();
  assert.equal(r.reason, 'file'); assert.match(r.message, /파일로 열면/);
  app = makeApp({ protocol: 'file:', gum: async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; } });
  r = await app.pulse.start();
  assert.equal(r.reason, 'file');
  app = makeApp({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  assert.match(app.pulse.messages.notorch, /아이폰/);
  assert.equal(app.pulse.supported().torch, false);
});

test('❤ 모듈 목록·추천·AI 사용법·실험 수업 길잡이', () => {
  const k = SKILLS.find((s) => s.id === 'cameraPulse');
  assert.ok(k, '모듈 목록에 있다');
  for (const t of ['카메라로 심박수 재기', '맥박 측정 앱', '심장박동 센서']) assert.ok(recommendSkills(t).includes('cameraPulse'), t);
  for (const t of ['우리 반 출석부', '사진 찍어 관찰 기록']) assert.ok(!recommendSkills(t).includes('cameraPulse'), t);
  assert.match(skillsPromptSection({ enabled: ['cameraPulse'] }), /app\.pulse\.start/);
  assert.ok(detectLab('스마트폰 카메라로 심박수 측정 실험'));
  const a = labAnswersFor('카메라로 심장 박동 재기');
  assert.ok(a.measure.includes('camera'));
  assert.ok(recommendModules({ kind: 'lab', answers: a }).includes('cameraPulse'));
});
