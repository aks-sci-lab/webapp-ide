// 📱 휴대폰 움직임 센서 모듈: app.motion
// 휴대폰 안의 가속도 센서·자이로(회전) 센서·나침반으로 기울기, 흔들림, 가속도, 방위를 잰다. 따로 장비가 없어도 되는 실험용.
//   - 진자: 휴대폰을 줄에 매달아 흔들면 app.motion.period() 가 주기(초)를 구한다
//   - 자유 낙하: 푹신한 곳 위로 살짝 떨어뜨리면 떨어진 시간과 높이(½gt²)를 motion:fall 로 알려 준다
//   - 수평계·경사면 각도, 엘리베이터·걷기 가속도, 나침반 방위
// AI 가 매번 새로 짜면 틀리기 쉬운 것(아이폰 권한 묻기·https·컴퓨터엔 센서 없음·축 방향·중력 빼기)을 미리 시험한 코드로 준다.
// 센서가 없어도 수업 흐름을 시험할 수 있게 연습용 가짜 값(진자·낙하·기울이기·흔들기)이 들어 있다.
import { SENSOR_KIT, SENSOR_CSS, sensorMessages } from './sensor-kit.js';

const M = sensorMessages('움직임 센서');

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.motion) return;
` + SENSOR_KIT + String.raw`
  const G = 9.80665;
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const proto = () => (window.location && window.location.protocol) || 'https:';
  const MSG = {
    file: ` + JSON.stringify(M.file) + String.raw`,
    insecure: ` + JSON.stringify(M.insecure) + String.raw`,
    nosensor: '이 기기에서는 움직임 센서 값이 들어오지 않아요 (컴퓨터에는 보통 없어요). 휴대폰으로 열거나 연습용으로 해 보세요.',
    denied: isIOS ? '움직임 센서가 막혀 있어요. 페이지를 새로 고친 뒤 켜기를 누르고 "허용"을 눌러 주세요. (안 되면 설정 › 앱 › Safari › "동작 및 방향 접근" 켜기)'
      : '움직임 센서가 막혀 있어요. 주소창 옆 🔒(또는 ⓘ) › 사이트 설정 › "동작 센서"를 허용으로 바꿔 주세요.',
    idle: '켜기를 누르면 휴대폰 기울기와 흔들림이 바로 그려져요.',
    waiting: '센서 값을 기다리는 중… 휴대폰을 살짝 움직여 보세요.',
    ok: '재고 있어요.',
    practice: '연습용 가짜 값이에요. 진짜 센서가 아니에요.',
  };

  function supported() {
    if (proto() === 'content:') return { ok: false, reason: 'file', message: MSG.file, ios: isIOS };
    if (!window.isSecureContext) return { ok: false, reason: 'insecure', message: MSG.insecure, ios: isIOS };
    if (!('DeviceMotionEvent' in window) && !('DeviceOrientationEvent' in window)) return { ok: false, reason: 'nosensor', message: MSG.nosensor, ios: isIOS };
    return { ok: true, reason: null, message: '', ios: isIOS, needsPermission: typeof (window.DeviceMotionEvent && window.DeviceMotionEvent.requestPermission) === 'function' };
  }

  const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
  const deg = (r) => r * 180 / Math.PI;
  let ori = { alpha: null, beta: null, gamma: null, heading: null };
  let grav = null, listeners = [], fall = null, lastFall = null;

  // 센서 값 하나 → 표준 모양으로. g: 중력 포함 가속도(m/s²), lin: 중력 뺀 가속도(없으면 null), rot: 회전 빠르기(°/s)
  // 표준 모양 { t, a: 전체 가속도 크기(가만히 두면 9.8, 떨어지는 동안 0 근처), shake: 흔들림 크기(중력 뺀 가속도 크기),
  //   ax, ay, az: 중력 뺀 가속도(휴대폰 기준 x 오른쪽·y 위쪽·z 화면 밖), gx, gy, gz: 중력 포함 가속도,
  //   tilt: 바닥에서 기울어진 각(°, 평평히 놓으면 0, 세우면 90), tiltX: 앞뒤 기울기(°), tiltY: 좌우 기울기(°),
  //   rot: 회전 빠르기 크기(°/s), heading: 나침반 방위(°, 북 0·동 90, 모르면 null) }
  function feed(t, g, lin, rot) {
    const K2 = K.st(); if (!K2) return;
    if (!g || g.x == null) return;
    const dtPrev = K.buf.length ? t - K.buf[K.buf.length - 1].t : 0.02;
    if (dtPrev <= 0) return;
    // 중력 방향(느린 흐름) 따로 모으기: 중력 뺀 값이 없는 기기용 + 기울기 계산용
    const k = 1 - Math.exp(-Math.min(0.2, dtPrev) / 0.25);
    grav = grav ? { x: grav.x + (g.x - grav.x) * k, y: grav.y + (g.y - grav.y) * k, z: grav.z + (g.z - grav.z) * k } : { ...g };
    const L = lin && lin.x != null ? lin : { x: g.x - grav.x, y: g.y - grav.y, z: g.z - grav.z };
    const a = Math.hypot(g.x, g.y, g.z), gm = Math.hypot(grav.x, grav.y, grav.z) || 1;
    const tilt = deg(Math.acos(Math.min(1, Math.abs(grav.z) / gm)));
    const tiltX = ori.beta != null ? ori.beta : deg(Math.atan2(Math.abs(grav.y) * Math.sign(grav.y || 1), Math.abs(grav.z)));
    const tiltY = ori.gamma != null ? ori.gamma : deg(Math.atan2(Math.abs(grav.x) * Math.sign(grav.x || 1), Math.hypot(grav.y, grav.z)));
    const s = {
      t: r3(t), a: r3(a), shake: r3(Math.hypot(L.x, L.y, L.z)),
      ax: r3(L.x), ay: r3(L.y), az: r3(L.z), gx: r3(g.x), gy: r3(g.y), gz: r3(g.z),
      tilt: r1(tilt), tiltX: r1(tiltX), tiltY: r1(tiltY),
      rot: rot ? r1(Math.hypot(rot.alpha || 0, rot.beta || 0, rot.gamma || 0)) : null,
      heading: ori.heading != null ? Math.round(ori.heading) : null,
    };
    // 자유 낙하: 전체 가속도가 거의 0 인 동안 = 떨어지는 중. 다시 커지면(받힘) 떨어진 시간으로 높이 구하기
    if (a < 3) { if (!fall) fall = { t0: t, min: a }; else fall.min = Math.min(fall.min, a); }
    else if (fall) {
      const d = t - fall.t0;
      if (d >= 0.08 && d <= 2) {
        lastFall = { t: r3(fall.t0), duration: r3(d), height: Math.round(0.5 * G * d * d * 1000) / 1000, heightCm: r1(0.5 * G * d * d * 100) };
        A.emit('motion:fall', lastFall);
      }
      fall = null;
    }
    K.push(s);
  }

  function onMotion(e) {
    const K2 = K.st(); if (!K2 || K2.practice) return;
    const g = e.accelerationIncludingGravity, lin = e.acceleration;
    if (!g || g.x == null) return;
    // 아이폰 사파리는 중력 포함 가속도 부호가 안드로이드와 반대 → 안드로이드처럼(가만히 화면 위로 두면 z = +9.8) 맞춘다
    const flip = isIOS ? -1 : 1;
    feed(K.now() - K2.t0, { x: g.x * flip, y: g.y * flip, z: g.z * flip }, lin && lin.x != null ? { x: lin.x * flip, y: lin.y * flip, z: lin.z * flip } : null, e.rotationRate);
  }
  function onOrient(e) {
    if (e.beta != null) { ori.beta = e.beta; ori.gamma = e.gamma; }
    if (e.webkitCompassHeading != null) ori.heading = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) ori.heading = (360 - e.alpha) % 360;
  }
  const listen = (type, fn) => { window.addEventListener(type, fn); listeners.push([type, fn]); };

  const K = sensorKit({
    ns: 'motion', icon: '📱', messages: MSG, view: 'tilt',
    views: {
      tilt: { key: 'tilt', unit: '°', label: '기울기', digits: 0, keys: ['tiltX', 'tiltY'], colors: ['#1c7ed6', '#e8590c'], legend: ['앞뒤', '좌우'], range: [-10, 10],
        fmt: (s) => String(Math.round(s.tilt)), sub: (s) => '앞뒤 ' + Math.round(s.tiltX) + '° · 좌우 ' + Math.round(s.tiltY) + '° (평평하면 0°)' },
      accel: { key: 'a', unit: 'm/s²', label: '가속도', digits: 1, range: [0, 12], minSpan: 2,
        sub: (s) => '흔들림 ' + s.shake.toFixed(1) + ' m/s² · 가만히 두면 약 9.8' },
      xyz: { key: 'ax', unit: 'm/s²', label: 'x·y·z', digits: 1, keys: ['ax', 'ay', 'az'], colors: ['#e03131', '#2f9e44', '#1c7ed6'], legend: ['x', 'y', 'z'], minSpan: 2,
        fmt: (s) => s.shake.toFixed(1), sub: (s) => '중력 뺀 가속도 x ' + s.ax.toFixed(1) + ' · y ' + s.ay.toFixed(1) + ' · z ' + s.az.toFixed(1) },
      compass: { key: 'heading', unit: '°', label: '방위', digits: 0, range: [0, 360],
        fmt: (s) => s.heading == null ? '--' : String(s.heading), sub: (s) => s.heading == null ? '이 기기는 나침반 값을 주지 않아요' : ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][Math.round(s.heading / 45) % 8] + '쪽 (북 0° · 동 90°)' },
    },
    async start(opts, st) {
      const sup = supported();
      if (!sup.ok) return sup;
      // 아이폰: 버튼을 누른 그 순간에 물어야 한다 (await 앞에 다른 await 를 두지 말 것)
      if (sup.needsPermission) {
        let p = 'denied';
        try { p = await window.DeviceMotionEvent.requestPermission(); } catch (e) { p = 'denied'; }
        if (p !== 'granted') return { ok: false, reason: 'denied', message: MSG.denied };
        try { if (window.DeviceOrientationEvent && window.DeviceOrientationEvent.requestPermission) await window.DeviceOrientationEvent.requestPermission(); } catch (e) {}
      }
      grav = null; fall = null; ori = { alpha: null, beta: null, gamma: null, heading: null };
      st.source = 'motion';
      listen('devicemotion', onMotion);
      listen('deviceorientation', onOrient);
      if ('ondeviceorientationabsolute' in window) listen('deviceorientationabsolute', onOrient);
      // 컴퓨터처럼 센서가 없으면 이벤트가 아예 안 오거나 값이 비어 온다 → 잠깐 기다려 보고 알려 준다
      const t0 = K.now();
      while (K.st() === st && !K.buf.length && K.now() - t0 < (opts.wait || 1.5)) await new Promise((r) => setTimeout(r, 100));
      if (K.st() !== st) return { ok: false, reason: 'stopped', message: '꺼졌어요.' };
      if (!K.buf.length) return { ok: false, reason: 'nosensor', message: MSG.nosensor };
      return { ok: true, source: 'motion' };
    },
    stop() { listeners.forEach(([t, f]) => window.removeEventListener(t, f)); listeners = []; fall = null; },
    // 연습용: 진자(기본)·낙하·기울이기·흔들기·가만히
    practice(Kk, opts) {
      let t = 0, nextDrop = 2;
      const mode = () => (Kk.st() && Kk.st().practiceMode) || opts.mode || 'pendulum';
      // 실 길이(m)를 주면 그 길이의 진자 주기 2π√(L/g) 로 흔든다 (길이마다 주기가 달라야 연습이 실험처럼 됨, 2026-12-15)
      const lenPeriod = (L) => (+L > 0 ? 2 * Math.PI * Math.sqrt(+L / G) : 0);
      const period = () => (Kk.st() && Kk.st().practicePeriod) || opts.period || lenPeriod(opts.length) || 1.6;
      const id = setInterval(() => {
        for (let k = 0; k < 5; k++) {
          t += 0.02;
          const n = () => (Math.random() - 0.5) * 0.15;
          let g = { x: n(), y: n(), z: G + n() }, rot = { alpha: 0, beta: 0, gamma: 0 };
          const m = mode();
          if (m === 'pendulum') { // 줄에 매달아 흔들기: 화면이 앞을 보게 세운 채 좌우로
            const th = 0.35 * Math.exp(-t / 60) * Math.sin(2 * Math.PI * t / period());
            g = { x: G * Math.sin(th) + n(), y: G * Math.cos(th) + n(), z: n() };
            rot = { alpha: 0, beta: 0, gamma: deg(0.35 * 2 * Math.PI / period() * Math.cos(2 * Math.PI * t / period())) };
          } else if (m === 'tilt') { const th = (Math.sin(t * 0.4) * 0.5 + 0.5) * Math.PI / 3; g = { x: n(), y: G * Math.sin(th) + n(), z: G * Math.cos(th) + n() }; }
          else if (m === 'shake') { const s = 6 * Math.sin(t * 2 * Math.PI * 3) * (Math.sin(t * 0.7) > 0 ? 1 : 0.1); g = { x: s + n(), y: n(), z: G + n() }; }
          else if (m === 'drop' && t >= nextDrop) { // 0.32초 떨어짐 → 약 50cm
            if (t < nextDrop + 0.32) g = { x: n() * 0.5, y: n() * 0.5, z: n() * 0.5 };
            else if (t < nextDrop + 0.4) g = { x: n(), y: n(), z: 3.5 * G };
            else nextDrop += 4;
          }
          feed(t, g, null, rot);
        }
      }, 100);
      return () => clearInterval(id);
    },
    errMessage: (e) => (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) ? MSG.denied : '움직임 센서를 켜지 못했어요: ' + ((e && e.message) || e),
  });

  // 진자 주기: 최근 seconds 초 동안 가장 크게 흔들린 값(key, 기본은 알아서 고름)이 0 을 몇 번 지나는지로 주기를 구한다
  // → { ok, period(초), freq(Hz), swings(왕복 수), key, message }
  function period(o = {}) {
    const sec = o.seconds || 10, pts = K.api.samples(sec);
    if (pts.length < 20) return { ok: false, message: '자료가 모자라요. 몇 번 더 흔든 뒤 다시 눌러 주세요.' };
    const cands = o.key ? [o.key] : ['gx', 'gy', 'gz', 'tiltX', 'tiltY'];
    let key = cands[0], best = -1;
    for (const k of cands) { const v = pts.map((p) => p[k]).filter(Number.isFinite); const m = v.reduce((a, b) => a + b, 0) / v.length; const s = v.reduce((a, b) => a + (b - m) * (b - m), 0); if (s > best) { best = s; key = k; } }
    const v = pts.map((p) => p[key]), mean = v.reduce((a, b) => a + b, 0) / v.length;
    const amp = Math.max(...v.map((x) => Math.abs(x - mean)));
    if (!(amp > 0.05)) return { ok: false, key, message: '거의 흔들리지 않았어요. 조금 더 크게 흔들어 주세요.' };
    const hy = amp * 0.15, cross = [];
    let side = 0;
    for (let i = 0; i < pts.length; i++) {
      const x = v[i] - mean;
      const ns = x > hy ? 1 : x < -hy ? -1 : side;
      if (side && ns !== side) {
        // 0 을 지난 때를 앞뒤 두 점 사이에서 어림
        let j = i; while (j > 0 && Math.sign(v[j - 1] - mean) === ns) j--;
        const xa = v[j - 1] - mean, xb = v[j] - mean, ta = pts[j - 1].t, tb = pts[j].t;
        cross.push(xb !== xa ? ta + (0 - xa) * (tb - ta) / (xb - xa) : tb);
      }
      side = ns;
    }
    if (cross.length < 3) return { ok: false, key, message: '왕복이 모자라요. 2~3번 이상 흔들린 뒤 다시 눌러 주세요.' };
    const P = 2 * (cross[cross.length - 1] - cross[0]) / (cross.length - 1);
    return { ok: true, key, period: r3(P), freq: r3(1 / P), swings: Math.floor((cross.length - 1) / 2) };
  }

  A.motion = {
    supported, ...K.api, period,
    lastFall: () => lastFall,
    // 연습용 가짜 값 바꾸기: mode('pendulum'|'drop'|'tilt'|'shake'|'still'), period(초)
    practice: {
      mode(m) { const s = K.st(); if (s && s.practice) s.practiceMode = m; },
      period(p) { const s = K.st(); if (s && s.practice) s.practicePeriod = +p || 1.6; },
      // 연습용 진자의 실 길이(m) → 주기 2π√(L/9.8)
      length(L) { const s = K.st(); if (s && s.practice && +L > 0) s.practicePeriod = 2 * Math.PI * Math.sqrt(+L / G); },
    },
    messages: MSG,
    __feed: (t, g, lin, rot) => feed(t, g, lin, rot), // 시험용
  };
  document.addEventListener('visibilitychange', () => { const s = K.st(); if (document.hidden && s && !s.practice) A.motion.stop(); });
})();`;

export default {
  id: 'phoneMotion',
  icon: '📱',
  title: '휴대폰 기울기·가속도 재기',
  desc: '휴대폰 안의 움직임 센서로 기울기(수평계)·가속도·흔들림·나침반 방위를 실시간 그림으로 보여 줍니다. 진자 주기 구하기, 자유 낙하 시간·높이 알림, 아이폰 권한 묻기, 컴퓨터처럼 센서가 없을 때 쉬운 말 안내, 연습용 가짜 값(진자·낙하·기울이기·흔들기)이 들어 있습니다.',
  // '기울기' 한 낱말은 그래프 기울기(추세선)에도 걸리므로 휴대폰·센서 말과 함께일 때만
  keywords: ['가속도', '자이로', '진자', '자유 낙하', '자유낙하', '낙하 시간', '낙하 실험', '수평계', '나침반', '방위각', '흔들림', '움직임 센서', '동작 센서', '기울기 센서', '휴대폰 기울', '폰 기울', '경사각', '빗면 각', 'accelerometer', 'gyroscope', 'devicemotion', '진동 주기'],
  default: false,
  runtime: RUNTIME,
  css: SENSOR_CSS,
  provides: { events: ['motion:status', 'motion:data', 'motion:error', 'motion:measured', 'motion:fall'], states: ['motion'] },
  guide: "- 📱 휴대폰 움직임 센서: devicemotion·deviceorientation·아이폰 권한(requestPermission)을 직접 짜지 말고 app.motion 을 쓰세요. 화면: app.motion.mount('#칸') 한 줄이면 큰 숫자·실시간 그림·▶ 켜기/■ 끄기 버튼·쉬운 안내 글·(센서가 안 되면) '연습용으로 해 보기' 버튼까지 나옵니다(보기 탭: 기울기·가속도·x·y·z·방위, 처음 보기는 mount('#칸', { show: 'accel' })). 직접 켤 때는 반드시 버튼 click 안에서 const r = await app.motion.start() (r.ok 가 false 면 r.message 를 그대로 보이고 app.motion.start({ practice: true, mode: 'pendulum'|'drop'|'tilt'|'shake' }) 연습 버튼을 내밀기). 연습용 진자는 실 길이를 주면 그 길이의 주기(2π√(L/9.8))로 흔들립니다: app.motion.start({ practice: true, mode: 'pendulum', length: 0.6 }) 또는 켠 뒤 app.motion.practice.length(실 길이 m) — 영역에서 주기를 따로 계산해 만들지 마세요. 값: app.on('motion:data', s => …) s = { t(초), a(전체 가속도 m/s², 가만히 9.8), shake(흔들림 m/s²), ax, ay, az(중력 뺀 가속도), gx, gy, gz(중력 포함), tilt(바닥에서 기울어진 각°), tiltX(앞뒤°), tiltY(좌우°), rot(°/s), heading(방위°, 없으면 null) } — 1초에 수십 번 오므로 화면은 mount 에 맡기고 직접 그릴 때는 줄여서. 정해진 시간 재기: const res = await app.motion.measure(5, p => 남은 초 p.left) → { ok, samples, stats: { a: { mean, min, max, sd }, tilt: {…} } }. 진자: 휴대폰을 줄에 매달아 흔든 뒤 app.motion.period() → { ok, period(초), freq, swings, message }. 자유 낙하: app.on('motion:fall', f => f.duration(초)·f.height(m)·f.heightCm) — 꼭 푹신한 이불·쿠션 위 50cm 이하에서, 휴대폰 줄·케이스를 쓰라는 안전 안내를 화면에 넣기. 📈 그래프와 같이 쓸 때: const g = app.lab.chart('#그래프', { x: '시간 (s)', y: '가속도 (m/s²)' }); const off = app.motion.pipe(g, { key: 'a', label: '가속도' }) (멈출 때 off()). 주소가 https 이거나 이 컴퓨터에서 연 파일이어야 켜지고(app.motion.supported()), 컴퓨터에는 센서가 없으니 연습용으로 시험하세요.",
};
