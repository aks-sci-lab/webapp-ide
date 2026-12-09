// 💡 빛 세기 모듈: app.light
// 휴대폰의 빛 센서(조도 센서, 럭스 lx)로 빛의 세기를 잰다. 웹에서 빛 센서를 열어 주지 않는 기기가 대부분이라
// 그때는 카메라에 들어오는 밝기로 어림한다(상대 밝기 0~100). 따로 장비가 없어도 되는 실험용.
//   - 거리에 따른 빛의 세기(역제곱), 셀로판·종이 겹수와 빛 통과, 창가·복도·운동장 밝기 비교, 식물 자라는 곳 밝기
// AI 가 매번 새로 짜면 틀리기 쉬운 것(빛 센서 있나 확인·카메라 권한·https·카메라 자동 밝기 맞춤 잠그기)을 미리 시험한 코드로 준다.
// 영상은 저장·전송하지 않고 밝기 숫자만 쓴다. 센서·카메라가 없어도 수업 흐름을 시험할 수 있게 연습용 가짜 값이 들어 있다.
import { SENSOR_KIT, SENSOR_CSS, sensorMessages } from './sensor-kit.js';

const M = sensorMessages('카메라');

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.light) return;
` + SENSOR_KIT + String.raw`
  const proto = () => (window.location && window.location.protocol) || 'https:';
  const ua = navigator.userAgent || '';
  const MSG = {
    file: ` + JSON.stringify(M.file) + String.raw`,
    insecure: ` + JSON.stringify(M.insecure) + String.raw`,
    nocamera: '이 기기에는 빛 센서도 카메라도 쓸 수 없어요. 연습용 값으로 해 보세요.',
    denied: '카메라 사용이 막혀 있어요. 주소창 옆 🔒(또는 ⓘ)을 눌러 카메라를 "허용"으로 바꾼 뒤 다시 눌러 주세요.',
    busy: '다른 앱이 카메라를 쓰고 있어요. 카메라·영상통화 앱을 닫고 다시 해 보세요.',
    idle: '켜기를 누르면 빛의 세기가 바로 그려져요. 화면 쪽(앞) 카메라를 빛 쪽으로 향하게 두세요.',
    waiting: '빛을 재는 중…',
    sensor: '빛 센서로 재고 있어요 (단위 lx, 럭스).',
    camera: '카메라로 밝기를 어림하고 있어요 (0~100, 같은 휴대폰끼리만 비교하세요). 앞 카메라를 빛 쪽으로 두세요.',
    cameraAuto: '카메라로 어림 중이에요. 이 카메라는 밝기를 스스로 맞춰서 작은 차이는 잘 안 보여요. 같은 휴대폰으로, 크게 다른 곳끼리 비교하세요.',
    practice: '연습용 가짜 값이에요. 진짜 센서가 아니에요.',
  };

  function supported() {
    const sensor = 'AmbientLightSensor' in window;
    if (proto() === 'content:') return { ok: false, reason: 'file', message: MSG.file, sensor };
    if (!window.isSecureContext) return { ok: false, reason: 'insecure', message: MSG.insecure, sensor };
    const camera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    if (!sensor && !camera) return { ok: false, reason: 'nocamera', message: MSG.nocamera, sensor, camera };
    return { ok: true, reason: null, message: '', sensor, camera };
  }
  function errMessage(e) {
    const n = e && e.name;
    if ((n === 'NotAllowedError' || n === 'SecurityError') && !/^https?:$/.test(proto()) && /Android|iPhone|iPad/i.test(ua)) return { reason: 'file', message: MSG.file };
    if (n === 'NotAllowedError' || n === 'SecurityError') return { reason: 'denied', message: MSG.denied };
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return { reason: 'nocamera', message: MSG.nocamera };
    if (n === 'NotReadableError' || n === 'AbortError') return { reason: 'busy', message: MSG.busy };
    return { reason: 'error', message: '빛 세기를 켜지 못했어요: ' + ((e && e.message) || e) };
  }

  let sensor = null, stream = null, track = null, video = null, cv = null, cx = null, raf = null, locked = false;
  const r1 = (v) => Math.round(v * 10) / 10;

  // 값 하나: value(빛 센서면 lx, 카메라면 0~100 상대 밝기), unit('lx' | '%'), source('sensor'|'camera'|'practice')
  function feed(t, value, source) {
    if (!K.st() || !Number.isFinite(value)) return;
    K.push({ t: Math.round(t * 1000) / 1000, value: source === 'camera' ? r1(value) : Math.round(value), unit: source === 'camera' ? '%' : 'lx', source });
  }

  function trySensor(st) {
    return new Promise((resolve) => {
      let s;
      try { s = new window.AmbientLightSensor({ frequency: 10 }); } catch (e) { resolve(false); return; }
      let done = false;
      const fin = (ok) => { if (done) return; done = true; resolve(ok); };
      s.addEventListener('reading', () => { if (K.st() !== st) return; feed(K.now() - st.t0, s.illuminance, 'sensor'); fin(true); });
      s.addEventListener('error', () => { try { s.stop(); } catch (e) {} fin(false); });
      try { s.start(); sensor = s; } catch (e) { fin(false); }
      setTimeout(() => fin(false), 1500);
    });
  }

  // 카메라가 밝기를 스스로 맞추면(자동 노출) 밝은 곳·어두운 곳이 비슷하게 보인다 → 켜고 잠깐 뒤 지금 노출로 잠근다 (되는 기기만)
  async function lockExposure() {
    try {
      const caps = track.getCapabilities ? track.getCapabilities() : {};
      if (!caps.exposureMode || caps.exposureMode.indexOf('manual') < 0) return false;
      const cur = track.getSettings ? track.getSettings() : {};
      const adv = { exposureMode: 'manual' };
      if (cur.exposureTime && caps.exposureTime) adv.exposureTime = cur.exposureTime;
      if (cur.iso && caps.iso) adv.iso = cur.iso;
      if (caps.whiteBalanceMode && caps.whiteBalanceMode.indexOf('manual') >= 0) adv.whiteBalanceMode = 'manual';
      await track.applyConstraints({ advanced: [adv] });
      return true;
    } catch (e) { return false; }
  }

  async function startCamera(st, facing) {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing || 'user' }, width: { ideal: 320 }, height: { ideal: 240 } }, audio: false });
    track = stream.getVideoTracks()[0];
    if (!video) {
      video = document.createElement('video');
      video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
      // 아이폰은 화면 밖·숨긴 영상은 멈추므로 아주 작게 둔다 (영상은 이 기기 밖으로 나가지 않음)
      video.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;';
      document.body.appendChild(video);
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    cv = document.createElement('canvas'); cv.width = 32; cv.height = 24;
    cx = cv.getContext('2d', { willReadFrequently: true });
    let last = 0;
    const grab = () => {
      if (K.st() !== st) return;
      raf = requestAnimationFrame(grab);
      const t = K.now() - st.t0;
      if (t - last < 0.1 || video.readyState < 2 || !video.videoWidth) return;
      last = t;
      cx.drawImage(video, 0, 0, cv.width, cv.height);
      const d = cx.getImageData(0, 0, cv.width, cv.height).data;
      let y = 0; for (let i = 0; i < d.length; i += 4) y += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      feed(t, y / (d.length / 4) / 255 * 100, 'camera');
    };
    grab();
    setTimeout(async () => { if (K.st() !== st) return; locked = await lockExposure(); K.status('ok', locked ? MSG.camera : MSG.cameraAuto, true); }, 1200);
  }

  const K = sensorKit({
    ns: 'light', icon: '💡', messages: MSG, view: 'value',
    views: {
      value: { key: 'value', unit: '', label: '빛 세기', digits: 0, minSpan: 2,
        fmt: (s) => String(Math.round(s.value)), sub: (s) => s.unit === 'lx' ? 'lx (럭스) · 교실 약 300~500, 맑은 날 밖 10000 넘음' : '상대 밝기 (0 깜깜 ~ 100 아주 밝음)' },
    },
    async start(opts, st) {
      const sup = supported();
      if (!sup.ok) return sup;
      locked = false;
      const want = opts.source || 'auto';
      if (want !== 'camera' && sup.sensor && await trySensor(st)) return { ok: true, source: 'sensor', note: MSG.sensor };
      if (K.st() !== st) return { ok: false, reason: 'stopped' };
      if (want === 'sensor') return { ok: false, reason: 'nosensor', message: '이 기기는 웹에서 빛 센서를 쓸 수 없어요. 카메라로 어림하기를 써 주세요.' };
      if (!sup.camera) return { ok: false, reason: 'nocamera', message: MSG.nocamera };
      try { await startCamera(st, opts.camera); } catch (e) { return { ok: false, ...errMessage(e) }; }
      return { ok: true, source: 'camera', note: MSG.camera };
    },
    stop() {
      if (sensor) { try { sensor.stop(); } catch (e) {} sensor = null; }
      if (raf) cancelAnimationFrame(raf); raf = null;
      if (stream) stream.getTracks().forEach((x) => x.stop());
      stream = null; track = null; if (video) video.srcObject = null;
    },
    // 연습용: 손전등을 천천히 멀리했다 가까이했다 하는 것처럼 (역제곱으로 바뀌는 lx). practice.distance(m) 로 고정
    practice(Kk, opts) {
      let t = 0;
      const id = setInterval(() => {
        t += 0.1;
        const s = Kk.st(); if (!s) return;
        const d = s.practiceDistance || (0.3 + 0.2 * (1 + Math.sin(t * 0.3)));
        feed(t, 40 / (d * d) + 20 + (Math.random() - 0.5) * 4, 'practice');
      }, 100);
      return () => clearInterval(id);
    },
    errMessage: (e) => errMessage(e).message,
  });

  A.light = {
    supported, ...K.api,
    // 지금 쓰는 방법: 'sensor'(lx) | 'camera'(0~100) | 'practice' | null, 단위
    source: () => { const s = K.st(); return s ? s.source || null : null; },
    unit: () => { const l = K.api.latest(); return l ? l.unit : null; },
    exposureLocked: () => locked,
    practice: { distance(m) { const s = K.st(); if (s && s.practice) s.practiceDistance = +m || null; } },
    messages: MSG,
    __feed: feed, // 시험용
  };
  document.addEventListener('visibilitychange', () => { const s = K.st(); if (document.hidden && s && !s.practice) A.light.stop(); });
})();`;

export default {
  id: 'lightMeter',
  icon: '💡',
  title: '빛 세기(밝기) 재기',
  desc: '휴대폰 빛 센서(lx)로, 웹에서 빛 센서를 못 쓰는 기기는 카메라 밝기(0~100 상대값)로 빛의 세기를 실시간 그림과 큰 숫자로 보여 줍니다. 카메라 자동 밝기 잠그기, 권한·https 쉬운 말 안내, 연습용 가짜 값이 들어 있습니다. 영상은 저장·전송하지 않습니다.',
  // '밝기' 한 낱말은 디자인(화면 밝기)에도 걸리므로 재기·센서 말과 함께일 때만
  keywords: ['조도', '빛의 세기', '빛 세기', '빛의 밝기', '밝기 측정', '밝기 재', '밝기 센서', '광량', '럭스', 'lux', '빛 센서', '조도 센서', '광합성', '역제곱', '빛 실험', 'light sensor'],
  default: false,
  runtime: RUNTIME,
  css: SENSOR_CSS,
  provides: { events: ['light:status', 'light:data', 'light:error', 'light:measured'], states: ['light'] },
  guide: "- 💡 빛 세기: AmbientLightSensor·카메라 밝기 계산을 직접 짜지 말고 app.light 를 쓰세요. 화면: app.light.mount('#칸') 한 줄이면 큰 숫자·실시간 그림·▶ 켜기/■ 끄기·쉬운 안내·(안 되면) '연습용으로 해 보기' 버튼까지 나옵니다. 직접 켤 때는 반드시 버튼 click 안에서 const r = await app.light.start() (r.ok 가 false 면 r.message 를 보이고 연습 버튼 app.light.start({ practice: true }) 내밀기). 빛 센서가 있으면 lx(럭스), 없으면 앞 카메라 밝기 0~100(상대값)으로 자동으로 바꿔 잽니다 → 단위는 값마다 들어 있는 s.unit('lx' 또는 '%')이나 app.light.unit() 을 그대로 표·그래프 축 이름에 쓰고, 카메라일 때는 '같은 휴대폰끼리만 비교' 안내를 넣기. 값: app.on('light:data', s => …) s = { t(초), value, unit, source('sensor'|'camera'|'practice') }. 정해진 시간 재기(흔들림 줄이기): const res = await app.light.measure(3) → 평균 res.stats.value.mean. 거리별 측정 실험이면 거리마다 measure 평균을 표에 적고 📈 app.lab.chart 로 그리기(역제곱이면 app.lab.chart 에 fit: 'invsq' (y = a/거리²) 로 그대로 그리기, 지수를 확인하려면 fit: 'power' 와 log: 'xy' — 지수 ≈ −2). 실시간 그래프 const off = app.light.pipe(g, { label: '빛 세기' }). https 이거나 이 컴퓨터에서 연 파일이어야 켜짐(app.light.supported()), 영상은 저장·전송하지 말 것.",
};
