// 🎤 마이크 소리 모듈: app.sound
// 휴대폰·노트북 마이크로 소리 크기(dB, 대략)와 소리 높이(가장 센 진동수 Hz)를 실시간으로 잰다. 따로 장비가 없어도 되는 실험용.
//   - 소음 지도·거리에 따른 소리 크기, 소리굽쇠·악기·목소리의 진동수, 빈 병 공명, 박수 두 번 사이 시간(sound:loud)
// AI 가 매번 새로 짜면 틀리기 쉬운 것(마이크 권한·https·소리 다듬기 끄기·AudioContext 깨우기·FFT 꼭대기 찾기)을 미리 시험한 코드로 준다.
// 소리는 저장·전송하지 않고 숫자만 쓴다. 마이크가 없어도 수업 흐름을 시험할 수 있게 연습용 가짜 소리가 들어 있다.
import { SENSOR_KIT, SENSOR_CSS, sensorMessages } from './sensor-kit.js';

const M = sensorMessages('마이크');

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.sound) return;
` + SENSOR_KIT + String.raw`
  const proto = () => (window.location && window.location.protocol) || 'https:';
  const ua = navigator.userAgent || '';
  const MSG = {
    file: ` + JSON.stringify(M.file) + String.raw`,
    insecure: ` + JSON.stringify(M.insecure) + String.raw`,
    nomic: '이 기기·브라우저에서는 마이크를 쓸 수 없어요. 연습용 소리로 해 보세요.',
    denied: '마이크 사용이 막혀 있어요. 주소창 옆 🔒(또는 ⓘ)을 눌러 마이크를 "허용"으로 바꾼 뒤 다시 눌러 주세요.',
    busy: '다른 앱이 마이크를 쓰고 있어요. 통화·녹음 앱을 닫고 다시 해 보세요.',
    idle: '켜기를 누르면 소리 크기와 높이가 바로 그려져요. 소리는 저장되지 않아요.',
    waiting: '마이크를 켜는 중…',
    ok: '듣고 있어요. 숫자는 대략의 dB 예요 (기기마다 조금씩 달라요).',
    practice: '연습용 가짜 소리예요. 진짜 마이크가 아니에요.',
  };
  let offset = 100; // dBFS → 대략 dB. 조용한 교실 30~40, 말소리 60 근처가 되게
  try { const v = +localStorage.getItem('ide.sound.offset'); if (Number.isFinite(v) && v > 40 && v < 160) offset = v; } catch (e) {}

  function supported() {
    if (proto() === 'content:') return { ok: false, reason: 'file', message: MSG.file };
    if (!window.isSecureContext) return { ok: false, reason: 'insecure', message: MSG.insecure };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) return { ok: false, reason: 'nomic', message: MSG.nomic };
    return { ok: true, reason: null, message: '' };
  }
  function errMessage(e) {
    const n = e && e.name;
    if ((n === 'NotAllowedError' || n === 'SecurityError') && !/^https?:$/.test(proto()) && /Android|iPhone|iPad/i.test(ua)) return MSG.file;
    if (n === 'NotAllowedError' || n === 'SecurityError') return MSG.denied;
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return MSG.nomic;
    if (n === 'NotReadableError' || n === 'AbortError') return MSG.busy;
    return '마이크를 켜지 못했어요: ' + ((e && e.message) || e);
  }

  let ac = null, an = null, srcNode = null, stream = null, timer = 0, td = null, fd = null;
  let spec = null, base = null, lastLoud = -1, wasLoud = false;
  const r1 = (v) => Math.round(v * 10) / 10;

  // 소리 조각 하나(시간 영역 값 x, 샘플 빠르기 sr) → 크기(dB). 큰 소리가 처음 넘은 순간도 찾는다 (박수 시간 재기)
  function levelOf(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; const rms = Math.sqrt(s / Math.max(1, x.length)); return rms > 1e-7 ? 20 * Math.log10(rms) : -140; }
  // 주파수 칸(dB 목록) → 가장 센 진동수(Hz). 둘레보다 20dB 넘게 튀어나와야 '높이가 있는 소리'로 본다 (말소리·잡음이면 null)
  function peakHz(f, sr, lo = 60, hi = 5000) {
    const n = f.length, bw = sr / 2 / n;
    const a = Math.max(2, Math.floor(lo / bw)), b = Math.min(n - 2, Math.ceil(hi / bw));
    let best = a; for (let i = a; i <= b; i++) if (f[i] > f[best]) best = i;
    const sorted = Array.prototype.slice.call(f, a, b + 1).sort((x, y) => x - y), med = sorted[sorted.length >> 1];
    if (!(f[best] - med > 20) || f[best] < -100) return null;
    const y0 = f[best - 1], y1 = f[best], y2 = f[best + 1], den = y0 - 2 * y1 + y2;
    return (best + (den ? 0.5 * (y0 - y2) / den : 0)) * bw;
  }

  // 한 번의 값: db(대략 dB), dbfs(마이크 최대 대비 dB), hz(가장 센 진동수, 없으면 null). loudAt: 이번 조각 안에서 큰 소리가 시작된 때(초)
  function feed(t, db, hz, loudAt) {
    if (!K.st()) return;
    db = Math.max(0, db); // 완전히 조용한(디지털 0) 조각은 0 dB 로
    const s = { t: Math.round(t * 1000) / 1000, db: r1(db), dbfs: r1(db - offset), hz: hz == null ? null : r1(hz) };
    // 큰 소리(박수 등): 최근 바탕 소리보다 20dB 넘게 커진 순간. 0.15초 안에 또 오면 같은 소리
    base = base == null ? db : (db < base ? base + (db - base) * 0.3 : base + (db - base) * 0.02);
    // 이미 큰 소리가 이어지는 중(wasLoud)이면 새 소리로 세지 않는다 → 소리가 '커지는 순간'만
    const loud = db - base > 20 && db > 50;
    if (loud && !wasLoud && t - lastLoud > 0.15) { lastLoud = t; A.emit('sound:loud', { t: Math.round((loudAt != null ? loudAt : t) * 10000) / 10000, db: s.db }); }
    wasLoud = loud || (wasLoud && db - base > 10);
    K.push(s);
  }
  function loop() {
    const s0 = K.st(); if (!s0 || !an) return;
    an.getFloatTimeDomainData(td);
    // 최근 약 0.05초만 크기로 (박수처럼 짧은 소리도 잡게)
    const sr = ac.sampleRate, n = Math.min(td.length, Math.round(sr * 0.05)), part = td.subarray(td.length - n);
    const db = levelOf(part) + offset;
    let loudAt = null;
    const thr = Math.pow(10, ((base == null ? -60 : base - offset) + 20) / 20);
    for (let i = 0; i < part.length; i++) if (Math.abs(part[i]) > thr * 1.4) { loudAt = (ac.currentTime - (part.length - i) / sr) - s0.acT0; break; }
    an.getFloatFrequencyData(fd);
    spec = fd;
    feed(ac.currentTime - s0.acT0, db, peakHz(fd, sr), loudAt);
  }

  const K = sensorKit({
    ns: 'sound', icon: '🎤', messages: MSG, view: 'level',
    views: {
      level: { key: 'db', unit: 'dB', label: '소리 크기', digits: 0, range: [30, 70], minSpan: 20, sub: (s) => s.db < 40 ? '조용해요' : s.db < 60 ? '보통 말소리 정도' : s.db < 80 ? '시끄러워요' : '아주 시끄러워요 (귀 조심)' },
      pitch: { key: 'hz', unit: 'Hz', label: '소리 높이', digits: 0, minSpan: 50, fmt: (s) => s.hz == null ? '--' : String(Math.round(s.hz)), sub: (s) => s.hz == null ? '높이가 뚜렷한 소리(소리굽쇠·피리·"아—")를 내 보세요' : '가장 센 진동수 · 1초에 ' + Math.round(s.hz) + '번 떨려요' },
      spectrum: { key: 'hz', unit: 'Hz', label: '진동수 나눠 보기', digits: 0, fmt: (s) => s.hz == null ? '--' : String(Math.round(s.hz)), sub: () => '가로: 진동수(Hz) · 세로: 그 진동수의 세기',
        draw(c, w, h) {
          const sp = spectrumOf(64);
          if (!sp) return;
          const max = 5000, bw = w / sp.hz.length;
          c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ide-sensor-color').trim() || '#1c7ed6';
          sp.db.forEach((d, i) => { const y = Math.max(0, Math.min(1, (d + 110) / 80)); c.fillRect(i * bw + 1, h - 14 - y * (h - 18), Math.max(1, bw - 2), y * (h - 18)); });
          c.fillStyle = 'rgba(120,120,120,.9)'; c.font = '11px system-ui, sans-serif';
          for (const f of [0, 1000, 2000, 3000, 4000]) c.fillText(f ? f / 1000 + 'k' : '0', f / max * w + 2, h - 2);
        } },
    },
    async start(opts, st) {
      const sup = supported();
      if (!sup.ok) return sup;
      // 소리 다듬기(메아리·잡음 없애기·크기 자동 맞춤)를 끄지 않으면 크기가 제멋대로 바뀐다
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false }); }
      catch (e) { return { ok: false, reason: /NotAllowed|Security/.test(e && e.name) ? 'denied' : /NotFound|Overconstrained/.test(e && e.name) ? 'nomic' : /NotReadable|Abort/.test(e && e.name) ? 'busy' : 'error', message: errMessage(e) }; }
      if (K.st() !== st) { stream.getTracks().forEach((x) => x.stop()); stream = null; return { ok: false, reason: 'stopped' }; }
      const AC = window.AudioContext || window.webkitAudioContext;
      ac = new AC();
      try { await ac.resume(); } catch (e) {}
      srcNode = ac.createMediaStreamSource(stream);
      an = ac.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0; an.minDecibels = -140; an.maxDecibels = 0;
      srcNode.connect(an);
      td = new Float32Array(an.fftSize); fd = new Float32Array(an.frequencyBinCount);
      base = null; lastLoud = -1; wasLoud = false; st.acT0 = ac.currentTime;
      timer = setInterval(loop, 40);
      return { ok: true, source: 'mic' };
    },
    stop() {
      clearInterval(timer); timer = 0;
      try { srcNode && srcNode.disconnect(); } catch (e) {}
      if (stream) stream.getTracks().forEach((x) => x.stop());
      if (ac) ac.close().catch(() => {});
      ac = an = srcNode = stream = null; spec = null;
    },
    // 연습용: 조용한 교실 바탕 소리 + 3초마다 박수 + 소리굽쇠(기본 440Hz)
    practice(Kk, opts) {
      let t = 0; base = null; lastLoud = -1; wasLoud = false;
      const id = setInterval(() => {
        for (let k = 0; k < 2; k++) {
          t += 0.05;
          const s = Kk.st(); if (!s) return;
          const tone = s.practiceHz || opts.hz || 440, toneOn = (t % 6) > 3;
          const clap = (t % 3) < 0.05;
          const db = (clap ? 85 : toneOn ? 62 : 38 + 3 * Math.sin(t)) + (Math.random() - 0.5) * 2;
          s.fakeHz = toneOn && !clap ? tone : null;
          feed(t, db, toneOn && !clap ? tone * (1 + (Math.random() - 0.5) * 0.002) : null, clap ? t - 0.02 : null);
        }
      }, 100);
      return () => clearInterval(id);
    },
    errMessage,
  });

  // 진동수 나눠 보기(스펙트럼): 0~maxHz 를 bins 칸으로 → { hz: [...], db: [...] } (켜져 있지 않으면 null)
  function spectrumOf(bins = 64, maxHz = 5000) {
    const s = K.st(); if (!s) return null;
    const hz = [], db = [];
    for (let i = 0; i < bins; i++) hz.push(Math.round((i + 0.5) * maxHz / bins));
    if (s.practice) { for (const f of hz) db.push(-95 + (s.fakeHz ? 70 * Math.exp(-Math.pow((f - s.fakeHz) / 60, 2)) : 0) + Math.random() * 6); return { hz, db }; }
    if (!spec || !ac) return null;
    const bw = ac.sampleRate / 2 / spec.length;
    for (let i = 0; i < bins; i++) { const a = Math.floor(i * maxHz / bins / bw), b = Math.max(a + 1, Math.floor((i + 1) * maxHz / bins / bw)); let m = -140; for (let j = a; j < b && j < spec.length; j++) m = Math.max(m, spec[j]); db.push(Math.round(m * 10) / 10); }
    return { hz, db };
  }

  A.sound = {
    supported, ...K.api,
    spectrum: spectrumOf,
    // 소리 크기 맞추기: 소음계(또는 앱)로 잰 지금 값을 넣으면 이 기기의 dB 가 그 값에 맞춰진다 (이 기기에 기억)
    calibrate(knownDb) { const l = K.api.latest(); if (!l || !Number.isFinite(+knownDb)) return false; offset += +knownDb - l.db; try { localStorage.setItem('ide.sound.offset', String(offset)); } catch (e) {} return true; },
    practice: { hz(v) { const s = K.st(); if (s && s.practice) s.practiceHz = +v || 440; } },
    messages: MSG,
    __feed: feed, __peakHz: peakHz, __level: levelOf, // 시험용
  };
  document.addEventListener('visibilitychange', () => { const s = K.st(); if (document.hidden && s && !s.practice) A.sound.stop(); });
})();`;

export default {
  id: 'micSound',
  icon: '🎤',
  title: '마이크로 소리 크기·높이 재기',
  desc: '마이크로 소리 크기(대략 dB)와 소리 높이(가장 센 진동수 Hz)를 실시간 그림·진동수 막대로 보여 줍니다. 박수처럼 큰 소리가 난 순간 알림(두 소리 사이 시간 재기), 소음계 값으로 맞추기, 마이크 권한·https 쉬운 말 안내, 연습용 가짜 소리가 들어 있습니다. 소리는 저장·전송하지 않습니다.',
  // 'db' 는 데이터베이스(DB)에도 걸리므로 넣지 않는다
  keywords: ['소리 크기', '소리의 크기', '소음', '데시벨', '마이크', '진동수', '음높이', '소리 높이', '소리의 높이', '음파', '소리 센서', '주파수 측정', '소리굽쇠', '공명', '음속', '소리의 속력', '소리 실험', 'decibel', 'microphone'],
  default: false,
  runtime: RUNTIME,
  css: SENSOR_CSS,
  provides: { events: ['sound:status', 'sound:data', 'sound:error', 'sound:measured', 'sound:loud'], states: ['sound'] },
  guide: "- 🎤 마이크 소리: getUserMedia·AudioContext·FFT 를 직접 짜지 말고 app.sound 를 쓰세요. 화면: app.sound.mount('#칸') 한 줄이면 큰 숫자·실시간 그림·보기 탭(소리 크기 dB / 소리 높이 Hz / 진동수 나눠 보기)·▶ 켜기/■ 끄기·쉬운 안내·(마이크가 안 되면) '연습용으로 해 보기' 버튼까지 나옵니다(처음 보기 mount('#칸', { show: 'pitch' })). 직접 켤 때는 반드시 버튼 click 안에서 const r = await app.sound.start() (r.ok 가 false 면 r.message 를 그대로 보이고 연습 버튼 app.sound.start({ practice: true, hz: 440 }) 내밀기). 값: app.on('sound:data', s => …) s = { t(초), db(대략 dB — 기기마다 다르니 '대략'이라고 적기), dbfs, hz(가장 센 진동수, 높이가 뚜렷하지 않으면 null) } — 1초에 25번 오므로 화면은 mount 에 맡기기. 큰 소리 순간: app.on('sound:loud', e => e.t(초)·e.db) → 박수 두 번 사이 시간 = 두 e.t 의 차. 정해진 시간 재기: const res = await app.sound.measure(5) → { ok, samples, stats: { db: { mean, min, max, sd }, hz: {…} } } (평균 dB 는 stats.db.mean). 진동수 막대 값 app.sound.spectrum(64) → { hz: [...], db: [...] }. 소음계로 맞추기 app.sound.calibrate(지금 소음계 값). 📈 그래프와 같이: const off = app.sound.pipe(g, { key: 'db', label: '소리 크기' }). 소리는 저장·전송하지 말 것. https 이거나 이 컴퓨터에서 연 파일이어야 켜짐(app.sound.supported()).",
};
