// 📷 카메라 맥박(심장박동) 모듈: app.pulse
// 휴대폰 뒤 카메라와 플래시에 손가락 끝을 살짝 덮으면, 피가 뛸 때마다 손가락이 아주 조금 어두워졌다 밝아진다(광용적맥파, PPG).
// 화면의 빨간 밝기를 1초에 약 30번 재서 → 느린 흐름 빼기 → 잔떨림 줄이기 → 꼭대기(박동) 찾기 → 박동 사이 시간으로 심박수(회/분).
// AI 가 매번 새로 짜면 틀리기 쉬운 것(카메라 권한·https·플래시·아이폰 안내·손가락 감지·박동 찾기)을 미리 시험한 코드로 준다.
// 카메라가 없어도 수업 흐름을 시험할 수 있게 연습용 가짜 맥박(practice)이 들어 있다. 영상은 이 기기 밖으로 나가지 않는다.

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.pulse) return;
  const MIN_IBI = 60 / 200, MAX_IBI = 60 / 40; // 40~200 회/분만 박동으로 본다
  const ua = navigator.userAgent || '';
  const proto = () => (window.location && window.location.protocol) || 'https:';
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

  let st = null;           // 켜져 있는 동안의 상태
  let video = null, stream = null, track = null, cv = null, cx = null;
  const wave = [];         // 그림용 최근 값 [{t, v}]
  const mounts = new Set();

  const MSG = {
    file: '휴대폰에서 파일로 열면 카메라가 안 켜져요. 선생님이 알려 준 https:// 로 시작하는 주소로 열어 주세요.',
    insecure: '카메라는 주소가 https:// 로 시작하는 곳(또는 이 컴퓨터에서 연 파일)에서만 켜져요. 선생님이 올린 https 주소로 열어 주세요.',
    nocamera: '이 기기·브라우저에서는 카메라를 쓸 수 없어요. 연습용 맥박으로 해 보거나, 손목 맥박을 직접 세어 적어 주세요.',
    denied: '카메라 사용이 막혀 있어요. 주소창 옆 🔒(또는 ⓘ)을 눌러 카메라를 "허용"으로 바꾼 뒤 다시 눌러 주세요.',
    busy: '다른 앱이 카메라를 쓰고 있어요. 카메라·영상통화 앱을 닫고 다시 해 보세요.',
    notorch: isIOS ? '아이폰은 웹에서 플래시를 켤 수 없어요. 밝은 창가나 전등 아래에서 손가락을 카메라에 덮거나, 친구 휴대폰 손전등을 손가락 뒤에서 비춰 주세요.'
      : '이 카메라는 플래시를 켤 수 없어요. 밝은 곳에서 손가락을 카메라에 덮거나, 다른 휴대폰 손전등을 손가락 뒤에서 비춰 주세요.',
    nofinger: '손가락 끝으로 뒤 카메라(와 플래시)를 살짝 덮어 주세요. 꾹 누르지 말고 가볍게!',
    settling: '좋아요! 움직이지 말고 그대로… 맥박을 찾고 있어요.',
    ok: '맥박을 재고 있어요. 손가락과 몸을 움직이지 마세요.',
    dark: '너무 어두워요. 플래시를 켜거나 밝은 곳으로 가 주세요.',
    // 정해진 시간 재기가 손가락을 못 잡아 오래 멈춰 있을 때 (센서 실험 수업 시뮬레이션 2026-12-15: "남은 15초"에서 20초 넘게 아무 말 없이 멈춤)
    hold: '손가락이 잡혀야 시간이 줄어요.',
    gaveUpFinger: '30초 동안 손가락이 카메라에 잡히지 않아 재기를 멈췄어요. 손가락 끝으로 뒤 카메라를 가볍게 덮고 다시 재거나, 손목 맥박을 15초 동안 세어 4를 곱해 적어 주세요.',
    gaveUpBeat: '30초 동안 맥박을 찾지 못해 재기를 멈췄어요. 손가락을 꾹 누르지 말고 가볍게 덮은 채 움직이지 말고 다시 재거나, 손목 맥박을 15초 동안 세어 4를 곱해 적어 주세요.',
  };

  function supported() {
    if (proto() === 'content:') return { ok: false, reason: 'file', message: MSG.file, torch: false, ios: isIOS };
    if (!window.isSecureContext) return { ok: false, reason: 'insecure', message: MSG.insecure, torch: false, ios: isIOS };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { ok: false, reason: 'nocamera', message: MSG.nocamera, torch: false, ios: isIOS };
    return { ok: true, reason: null, message: '', torch: !isIOS, ios: isIOS };
  }

  const pub = () => st ? { running: true, practice: st.practice, finger: st.finger, phase: st.phase, bpm: st.bpm, quality: st.quality, beats: st.beats.length, torch: st.torch, fps: Math.round(st.fps) } : { running: false };
  function status(phase, extra) {
    if (!st) return;
    const changed = st.phase !== phase;
    st.phase = phase;
    const d = { ...pub(), message: (extra && extra.message) || MSG[phase] || '' };
    if (changed || (extra && extra.force)) { A.set('pulse', pub()); A.emit('pulse:status', d); }
    mounts.forEach((m) => m.status(d));
  }

  function resetSignal() {
    if (!st) return;
    st.base = null; st.lp = null; st.prev = null; st.prev2 = null; st.amp = 0; st.damp = 0; st.lastPeak = -1; st.beats = []; st.ibis = [];
    st.bpm = null; st.quality = 0; st.fingerSince = null; st.nextAcf = 0; wave.length = 0;
  }

  function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  // 박동 사이 시간 목록 → 심박수·믿을 만한 정도(0~1)
  function summarize(ibis) {
    if (ibis.length < 2) return { bpm: null, quality: 0 };
    const recent = ibis.slice(-10);
    const m = median(recent);
    const good = recent.filter((x) => Math.abs(x - m) / m < 0.25);
    const mean = good.reduce((a, b) => a + b, 0) / good.length;
    const sd = Math.sqrt(good.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, good.length - 1));
    const q = Math.max(0, Math.min(1, (good.length / recent.length) * (1 - Math.min(1, (sd / mean) * 4)) * Math.min(1, recent.length / 5)));
    return { bpm: 60 / mean, quality: q };
  }

  // 최근 몇 초의 맥박 그림이 얼마 간격으로 되풀이되는지(자기상관) → 심박수. 잡음이 많아 박동 하나하나를 놓쳐도 잘 맞는다
  function acfBpm(since, hint) {
    const HZ = 30, pts = wave.filter((p) => p.t >= since);
    if (pts.length < 10) return null;
    const t1 = pts[pts.length - 1].t, t0 = Math.max(pts[0].t, t1 - 8);
    if (t1 - t0 < 4) return null;
    const n = Math.floor((t1 - t0) * HZ), x = new Array(n);
    let j = 0;
    for (let k = 0; k < n; k++) {
      const t = t0 + k / HZ;
      while (j < pts.length - 2 && pts[j + 1].t < t) j++;
      const a = pts[j], b = pts[j + 1] || a;
      x[k] = b.t > a.t ? a.d + (b.d - a.d) * (t - a.t) / (b.t - a.t) : a.d; // 오르막 세기로 (숨쉬기 같은 느린 흔들림에 덜 흔들림)
    }
    const mean = x.reduce((u, w) => u + w, 0) / n;
    for (let k = 0; k < n; k++) x[k] -= mean;
    const r = (L) => { let s0 = 0, s1 = 0, s2 = 0; for (let k = 0; k + L < n; k++) { s0 += x[k] * x[k + L]; s1 += x[k] * x[k]; s2 += x[k + L] * x[k + L]; } return s1 && s2 ? s0 / Math.sqrt(s1 * s2) : 0; };
    const lo = Math.ceil(MIN_IBI * HZ), hi = Math.min(Math.floor(MAX_IBI * HZ), n - Math.ceil(2 * HZ));
    if (hi <= lo + 2) return null;
    const rs = []; for (let L = lo - 1; L <= hi + 1; L++) rs[L] = r(L);
    let best = -1, bestR = -1;
    for (let L = lo; L <= hi; L++) if (rs[L] > rs[L - 1] && rs[L] >= rs[L + 1] && rs[L] > bestR) { best = L; bestR = rs[L]; }
    if (best < 0) return null;
    // 박동 찾기로 얻은 간격(hint) 근처에 봉우리가 있으면 그것을 믿는다 (박동과 두 번째 물결 사이 간격을 잡는 실수 막기)
    if (hint) {
      let hb = -1, hr = -1;
      for (let L = Math.max(lo, Math.floor(hint * HZ * 0.8)); L <= Math.min(hi, Math.ceil(hint * HZ * 1.2)); L++) if (rs[L] > rs[L - 1] && rs[L] >= rs[L + 1] && rs[L] > hr) { hb = L; hr = rs[L]; }
      if (hb > 0 && hr > 0.3 && hr > bestR * 0.6) { best = hb; bestR = hr; hint = 'used'; }
    }
    // 더 짧은 간격에 거의 같은 크기의 봉우리가 있으면 그쪽이 진짜 한 박동 (두 박동 간격을 잡는 실수 막기)
    if (hint !== 'used') for (let L = lo; L < best * 0.7; L++) if (rs[L] > rs[L - 1] && rs[L] >= rs[L + 1] && rs[L] > bestR * 0.85 && Math.abs(best / L - Math.round(best / L)) < 0.15) { best = L; bestR = rs[L]; break; }
    const y0 = rs[best - 1], y1 = rs[best], y2 = rs[best + 1], den = y0 - 2 * y1 + y2;
    const lag = (best + (den ? 0.5 * (y0 - y2) / den : 0)) / HZ;
    return { bpm: 60 / lag, r: bestR };
  }

  // 한 장면의 빨강·초록·파랑 평균 → 신호 처리 (t: 초)
  function feed(t, r, g, b) {
    if (!st) return;
    if (st.lastT != null) { const dt = t - st.lastT; if (dt <= 0) return; st.fps = st.fps ? st.fps * 0.9 + (1 / dt) * 0.1 : 1 / dt; }
    const dt = st.lastT == null ? 1 / 30 : Math.min(0.2, t - st.lastT);
    st.lastT = t;
    // 손가락이 덮였는지: 빨강이 다른 색보다 훨씬 크고, 너무 어둡지 않음
    const finger = r > 35 && r > g * 1.35 && r > b * 1.35;
    if (!finger) {
      if (st.finger) { st.finger = false; resetSignal(); A.emit('pulse:finger', false); }
      status(r < 35 && r > 0 && r >= g && r >= b && st.torch !== true ? 'dark' : 'nofinger');
      st.raw = r; return;
    }
    if (!st.finger) { st.finger = true; st.fingerSince = t; A.emit('pulse:finger', true); }
    const x = -r; // 피가 차면 어두워지므로 뒤집어서, 꼭대기 = 박동
    const a1 = 1 - Math.exp(-dt / 0.9), a2 = 1 - Math.exp(-dt / 0.07);
    st.base = st.base == null ? x : st.base + (x - st.base) * a1;
    const hp = x - st.base;
    st.lp = st.lp == null ? hp : st.lp + (hp - st.lp) * a2;
    const v = st.lp;
    st.amp = Math.max(Math.abs(v), st.amp * Math.exp(-dt / 2.5));
    const d0 = st.prev ? (v - st.prev.v) / dt : 0;
    const d = st.prev && st.prev.d != null ? st.prev.d + (d0 - st.prev.d) * (1 - Math.exp(-dt / 0.05)) : d0;
    wave.push({ t, v, d }); while (wave.length && t - wave[0].t > 8) wave.shift();
    A.emit('pulse:sample', { t, raw: r, v });
    if (t - st.fingerSince < 1.2) { status('settling'); st.prev2 = st.prev; st.prev = { t, v, d }; return; }
    // 박동 찾기: 피가 밀려드는 순간(신호가 가장 가파르게 오르는 때)을 찾는다. 꼭대기 대신 오르막을 보면
    // 박동 뒤에 오는 작은 두 번째 물결(중복맥)을 박동으로 잘못 세지 않는다
    st.damp = Math.max(Math.abs(d), (st.damp || 0) * Math.exp(-dt / 4));
    const p = st.prev, p2 = st.prev2;
    if (p && p2 && p.d > p2.d && p.d >= d && p.d > st.damp * 0.55) {
      const ibi = st.lastPeak < 0 ? null : p.t - st.lastPeak;
      const med = st.ibis.length >= 3 ? median(st.ibis.slice(-6)) : null;
      if (ibi == null || (ibi >= MIN_IBI && (!med || ibi > med * 0.6))) {
        if (ibi != null && ibi <= MAX_IBI) {
          st.ibis.push(ibi); if (st.ibis.length > 30) st.ibis.shift();
          st.beats.push({ t: p.t, ibi });
          if (st.beats.length > 400) st.beats.shift();
          A.emit('pulse:beat', { t: p.t, ibi, bpm: 60 / ibi });
          mounts.forEach((m) => m.beat());
        }
        st.lastPeak = p.t;
      }
    }
    st.prev2 = p; st.prev = { t, v, d };
    if (!st.nextAcf || t >= st.nextAcf) {
      st.nextAcf = t + 0.5;
      const pk = summarize(st.ibis);
      const ac = acfBpm(st.fingerSince + 1.2, pk.bpm && pk.quality > 0.3 ? 60 / pk.bpm : null);
      if (ac && ac.r > 0.3) { st.bpm = ac.bpm; st.quality = Math.max(0, Math.min(1, (ac.r - 0.3) / 0.5)); if (pk.bpm && Math.abs(pk.bpm - ac.bpm) / ac.bpm < 0.08) st.quality = Math.max(st.quality, pk.quality); }
      else if (pk.bpm && pk.quality > 0.5) { st.bpm = pk.bpm; st.quality = pk.quality * 0.8; }
      if (st.bpm) { A.emit('pulse:bpm', { bpm: st.bpm, quality: st.quality, beats: st.beats.length }); A.set('pulse', pub()); }
    }
    status(st.bpm ? 'ok' : 'settling');
    if (st.lastPeak > 0 && t - st.lastPeak > 2.5) { st.lastPeak = -1; } // 오래 못 찾으면 다시 처음부터 기다림
  }

  // ── 카메라 ──
  function grab() {
    if (!st || st.practice || !video) return;
    const go = () => {
      if (!st || st.practice) return;
      if (video.readyState >= 2 && video.videoWidth) {
        cx.drawImage(video, 0, 0, cv.width, cv.height);
        const d = cx.getImageData(cv.width * 0.2 | 0, cv.height * 0.2 | 0, cv.width * 0.6 | 0, cv.height * 0.6 | 0).data;
        let r = 0, g = 0, b = 0; const n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        feed(performance.now() / 1000 - st.t0, r / n, g / n, b / n);
      }
      grab();
    };
    if (video.requestVideoFrameCallback) st.raf = { v: video.requestVideoFrameCallback(go) };
    else st.raf = { a: requestAnimationFrame(go) };
  }

  async function setTorch(on) {
    if (!st || st.practice || !track) return false;
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (!caps.torch) { st.torch = 'unsupported'; status(st.phase, { force: true }); A.emit('pulse:torch', { on: false, supported: false, message: MSG.notorch }); return false; }
    try { await track.applyConstraints({ advanced: [{ torch: !!on }] }); st.torch = !!on; }
    catch (e) { st.torch = 'unsupported'; }
    A.set('pulse', pub());
    A.emit('pulse:torch', { on: st.torch === true, supported: st.torch !== 'unsupported', message: st.torch === 'unsupported' ? MSG.notorch : '' });
    return st.torch === true;
  }

  async function openCamera() {
    const base = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30 } };
    stream = await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { ideal: 'environment' } }, audio: false });
    track = stream.getVideoTracks()[0];
    // 뒤 카메라가 여러 개인 안드로이드: 플래시 달린 카메라를 찾아 바꿔 본다 (최대 4개)
    const hasTorch = () => { try { return !!(track.getCapabilities && track.getCapabilities().torch); } catch (e) { return false; } };
    if (!hasTorch() && !isIOS && navigator.mediaDevices.enumerateDevices) {
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && /back|rear|environment|후면|뒤/i.test(d.label));
      for (const c of cams.slice(0, 4)) {
        if (c.deviceId === (track.getSettings && track.getSettings().deviceId)) continue;
        try {
          const s2 = await navigator.mediaDevices.getUserMedia({ video: { ...base, deviceId: { exact: c.deviceId } }, audio: false });
          const t2 = s2.getVideoTracks()[0];
          if (t2.getCapabilities && t2.getCapabilities().torch) { stream.getTracks().forEach((x) => x.stop()); stream = s2; track = t2; break; }
          s2.getTracks().forEach((x) => x.stop());
        } catch (e) {}
      }
    }
    if (!video) {
      video = document.createElement('video');
      video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
      // 아이폰은 화면 밖·숨긴 영상은 멈추므로 아주 작게 둔다 (사진은 이 기기 밖으로 나가지 않음)
      video.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;';
      document.body.appendChild(video);
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    cv = document.createElement('canvas'); cv.width = 40; cv.height = 30;
    cx = cv.getContext('2d', { willReadFrequently: true });
    mounts.forEach((m) => m.preview(video));
  }

  function errMessage(e) {
    const n = e && e.name;
    if ((n === 'NotAllowedError' || n === 'SecurityError') && !/^https?:$/.test(proto()) && (isIOS || /Android/i.test(ua))) return { reason: 'file', message: MSG.file };
    if (n === 'NotAllowedError' || n === 'SecurityError') return { reason: 'denied', message: MSG.denied };
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return { reason: 'nocamera', message: MSG.nocamera };
    if (n === 'NotReadableError' || n === 'AbortError') return { reason: 'busy', message: MSG.busy };
    return { reason: 'error', message: '카메라를 켜지 못했어요: ' + ((e && e.message) || e) };
  }

  // 연습용 가짜 맥박: 실제 손가락 신호와 비슷한 모양(빠른 오름 + 작은 두 번째 물결 + 잡음 + 느린 흔들림)
  function practiceLoop() {
    const fps = 30; let t = 0, phase = 0, ibi = 60 / st.practiceBpm;
    st.timer = setInterval(() => {
      if (!st || !st.practice) return;
      for (let k = 0; k < 3; k++) {
        t += 1 / fps;
        phase += 1 / fps / ibi;
        if (phase >= 1) { phase -= 1; const target = 60 / (st.practiceBpm || 72); ibi = target * (1 + (Math.random() - 0.5) * 0.06); }
        const ph = phase;
        const pulse = Math.exp(-Math.pow((ph - 0.15) / 0.07, 2)) + 0.35 * Math.exp(-Math.pow((ph - 0.45) / 0.09, 2));
        const covered = st.practiceFinger !== false;
        const r = covered ? 190 - 4 * pulse + 3 * Math.sin(t * 0.6) + (Math.random() - 0.5) * 0.6 : 90;
        feed(t, r, covered ? 40 : 95, covered ? 30 : 100);
      }
    }, 100);
  }

  async function start(opts = {}) {
    if (st) stop();
    st = { practice: !!opts.practice, practiceBpm: +opts.bpm || 72, practiceFinger: true, t0: performance.now() / 1000, phase: 'starting', finger: false, torch: false, fps: 0, lastT: null };
    resetSignal();
    A.set('pulse', pub()); A.emit('pulse:status', { ...pub(), message: '카메라를 켜는 중…' });
    if (st.practice) { if (opts.manual !== true) practiceLoop(); status('nofinger', { force: true }); return { ok: true, practice: true, torch: false }; }
    const sup = supported();
    if (!sup.ok) { const r = { ok: false, ...sup }; stop(); A.emit('pulse:error', r); return r; }
    try {
      await openCamera();
    } catch (e) {
      const r = { ok: false, ...errMessage(e) }; stop(); A.emit('pulse:error', r); return r;
    }
    if (!st) return { ok: false, reason: 'stopped' };
    let torch = false;
    if (opts.torch !== false) torch = await setTorch(true);
    grab();
    status('nofinger', { force: true });
    return { ok: true, practice: false, torch, torchMessage: torch ? '' : MSG.notorch };
  }

  function stop() {
    if (!st) return;
    if (st.timer) clearInterval(st.timer);
    if (st.raf) { if (st.raf.v != null && video && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(st.raf.v); if (st.raf.a != null) cancelAnimationFrame(st.raf.a); }
    if (track && st.torch === true) { try { track.applyConstraints({ advanced: [{ torch: false }] }); } catch (e) {} }
    if (stream) stream.getTracks().forEach((x) => x.stop());
    stream = null; track = null;
    if (video) video.srcObject = null;
    st = null;
    A.set('pulse', pub()); A.emit('pulse:status', { running: false, phase: 'stopped', message: '' });
    mounts.forEach((m) => { m.status({ running: false, phase: 'stopped', message: '꺼짐' }); m.preview(null); });
  }

  // seconds 동안 손가락이 덮인 시간만 세어 심박수 구하기. 손가락을 떼면 그만큼 기다림.
  // onProgress({ left, done, bpm, quality, beats, finger, phase, waiting, message }) — waiting 이면 시간이 멈춘 까닭이 message 에.
  // o.giveUp 초(기본 30, 0 이면 끝없이) 동안 한 번도 못 세면 멈추고 { ok: false, reason: 'nofinger'|'nobeat', message } 로 끝낸다.
  function measure(seconds = 15, onProgress, o = {}) {
    return new Promise((resolve) => {
      if (!st) { resolve({ ok: false, message: '먼저 측정을 켜 주세요.' }); return; }
      if (measureCancel) cancelMeasure();
      const need = Math.max(5, +seconds || 15);
      const giveUp = o && o.giveUp === 0 ? 0 : Math.max(3, +(o && o.giveUp) || 30);
      const vals = [], quals = []; let beats = 0, counted = 0, last = null, done = false, idleFrom = performance.now() / 1000, sawFinger = false;
      const offBeat = A.on('pulse:beat', () => { if (st && st.finger && st.phase === 'ok') beats++; });
      const tick = setInterval(() => {
        if (done) return;
        if (!st) { finish(false, '측정이 꺼졌어요.'); return; }
        const now = performance.now() / 1000;
        const on = st.finger && st.phase === 'ok' && st.bpm;
        if (last != null && on) { counted += now - last; vals.push(st.bpm); quals.push(st.quality); }
        last = now;
        if (on) idleFrom = now;
        if (st.finger) sawFinger = true;
        const waiting = !on && counted < need;
        const why = !waiting ? '' : (st.finger ? MSG.settling : (MSG[st.phase] || MSG.nofinger)) + ' ' + MSG.hold;
        if (onProgress) try { onProgress({ left: Math.max(0, need - counted), done: Math.min(1, counted / need), bpm: st.bpm, quality: st.quality, beats, finger: st.finger, phase: st.phase, waiting, message: why }); } catch (e) {}
        if (counted >= need) finish(true);
        else if (giveUp && now - idleFrom > giveUp) finish(false, sawFinger ? MSG.gaveUpBeat : MSG.gaveUpFinger, sawFinger ? 'nobeat' : 'nofinger');
      }, 200);
      function finish(ok, message, reason) {
        done = true; clearInterval(tick); offBeat(); measureCancel = null;
        const bpm = median(vals);
        const quality = quals.length ? quals.reduce((a, b) => a + b, 0) / quals.length : 0;
        const res = { ok: ok && bpm != null && vals.length >= 5, bpm, quality, beats, seconds: Math.round(counted) };
        if (ok && !res.ok) res.message = '맥박을 충분히 찾지 못했어요. 손가락을 가볍게 덮고 움직이지 말고 다시 재 주세요.';
        else if (!ok) { res.ok = false; res.message = message; if (reason) res.reason = reason; }
        if (res.ok && quality < 0.35) res.warn = '맥박 그림이 고르지 않았어요. 한 번 더 재서 비교해 보세요.';
        A.emit('pulse:measured', res);
        resolve(res);
      }
      measureCancel = () => finish(false, '측정을 멈췄어요.');
    });
  }
  let measureCancel = null;
  function cancelMeasure() { if (measureCancel) { const f = measureCancel; measureCancel = null; f(); } }

  // 화면 칸에 실시간 맥박 그림 + 큰 숫자 + 안내 붙이기
  function mount(sel, o = {}) {
    const root = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!root) return null;
    // 같은 칸에 다시 그리면 앞 그림(그리기 고리)을 먼저 치운다
    if (root.__idePulseMount) root.__idePulseMount.destroy();
    root.classList.add('ide-pulse');
    root.setAttribute('data-ide-live', 'pulse'); // 제작기 자동 점검: 카메라 상태 글은 저장 자료가 아님
    root.innerHTML = '<div class="ide-pulse-top"><div class="ide-pulse-cam" aria-hidden="true"></div><div class="ide-pulse-num"><b>--</b><small>회/분</small></div><div class="ide-pulse-heart" aria-hidden="true">❤</div></div>' +
      '<canvas class="ide-pulse-wave" aria-label="맥박 그림"></canvas><p class="ide-pulse-msg" role="status"></p>';
    const cam = root.querySelector('.ide-pulse-cam'), num = root.querySelector('.ide-pulse-num b'), heart = root.querySelector('.ide-pulse-heart');
    const canvas = root.querySelector('canvas'), msg = root.querySelector('.ide-pulse-msg');
    const color = o.color || getComputedStyle(root).getPropertyValue('--ide-pulse-color').trim() || '#e03131';
    let raf = 0, pv = null;
    const m = {
      status(d) { msg.textContent = d.message || ''; root.dataset.phase = d.phase || ''; if (!d.running) num.textContent = '--'; },
      beat() { heart.classList.remove('on'); void heart.offsetWidth; heart.classList.add('on'); if (st && st.bpm) num.textContent = Math.round(st.bpm); },
      preview(v) { cam.innerHTML = ''; pv = null; if (v && o.preview !== false) { pv = document.createElement('video'); pv.muted = true; pv.setAttribute('playsinline', ''); pv.autoplay = true; pv.srcObject = v.srcObject; cam.appendChild(pv); pv.play().catch(() => {}); } },
    };
    function draw() {
      raf = requestAnimationFrame(draw);
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      c.strokeStyle = 'rgba(128,128,128,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
      if (wave.length < 2) return;
      const tEnd = wave[wave.length - 1].t, span = o.seconds || 5;
      let amp = 1e-6; for (const p of wave) if (tEnd - p.t <= span) amp = Math.max(amp, Math.abs(p.v));
      c.strokeStyle = color; c.lineWidth = 2.5; c.lineJoin = 'round'; c.beginPath();
      let first = true;
      for (const p of wave) { if (tEnd - p.t > span) continue; const x = w - (tEnd - p.t) / span * w, y = h / 2 - (p.v / amp) * h * 0.42; if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y); }
      c.stroke();
      if (st) for (const b of st.beats) { if (tEnd - b.t > span) continue; const x = w - (tEnd - b.t) / span * w; c.fillStyle = color; c.beginPath(); c.arc(x, 8, 3.5, 0, 7); c.fill(); }
    }
    draw();
    mounts.add(m);
    if (st) { m.status({ ...pub(), message: MSG[st.phase] || '' }); if (video && video.srcObject) m.preview(video); }
    else m.status({ running: false, phase: 'stopped', message: o.idle || '시작을 누르고 손가락 끝으로 뒤 카메라를 덮어요.' });
    const handle = { destroy() { cancelAnimationFrame(raf); mounts.delete(m); root.innerHTML = ''; root.classList.remove('ide-pulse'); if (root.__idePulseMount === handle) root.__idePulseMount = null; } };
    root.__idePulseMount = handle;
    return handle;
  }

  A.pulse = {
    supported, start, stop, measure, cancelMeasure, mount,
    torch: setTorch,
    state: pub,
    wave: () => wave.slice(),
    // 연습용: 가짜 맥박 빠르기 바꾸기 / 손가락 떼기 흉내
    practice: { bpm(v) { if (st && st.practice) st.practiceBpm = +v || 72; }, finger(on) { if (st && st.practice) st.practiceFinger = !!on; } },
    messages: MSG,
    __feed: feed, // 시험용
  };
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden && st && !st.practice) stop(); });
})();`;

const CSS = String.raw`.ide-pulse { display: block; min-width: 0; --ide-pulse-color: #e03131; }
.ide-pulse-top { display: flex; align-items: center; gap: 14px; }
.ide-pulse-cam { width: 56px; height: 56px; border-radius: 50%; overflow: hidden; background: #2b0a0a; flex: none; box-shadow: inset 0 0 0 2px rgba(0,0,0,.08); }
.ide-pulse-cam video { width: 100%; height: 100%; object-fit: cover; }
.ide-pulse-num { display: flex; align-items: baseline; gap: 6px; flex: 1; }
.ide-pulse-num b { font-size: 3.2em; line-height: 1; font-variant-numeric: tabular-nums; }
.ide-pulse-num small { color: var(--muted, #666); }
.ide-pulse-heart { font-size: 2.2em; color: var(--ide-pulse-color); opacity: .35; transition: transform .15s, opacity .3s; }
.ide-pulse-heart.on { animation: ide-pulse-beat .35s ease-out; opacity: 1; }
@keyframes ide-pulse-beat { 0% { transform: scale(1.35); } 100% { transform: scale(1); } }
.ide-pulse-wave { display: block; width: 100%; height: 110px; margin-top: 10px; border-radius: var(--radius, 10px); background: var(--bg, #f6f7fb); }
.ide-pulse-msg { margin: 8px 0 0; min-height: 2.6em; font-size: .98em; }
.ide-pulse[data-phase="nofinger"] .ide-pulse-msg, .ide-pulse[data-phase="dark"] .ide-pulse-msg { color: #c2410c; font-weight: 600; }
@media (prefers-reduced-motion: reduce) { .ide-pulse-heart.on { animation: none; } }`;

export default {
  id: 'cameraPulse',
  icon: '❤',
  title: '카메라 맥박(심박수) 재기',
  desc: '휴대폰 뒤 카메라와 플래시에 손가락 끝을 덮으면 맥박 그림과 심박수(회/분)를 보여 줍니다. 손가락 감지·플래시 켜기·아이폰(플래시 안 됨) 안내·카메라 권한 안내, 정해진 초 동안 재기, 카메라 없이 연습용 가짜 맥박이 들어 있습니다. 영상은 기기 밖으로 나가지 않습니다.',
  keywords: ['심박', '심장 박동', '심장박동', '맥박', '심박수', '광용적', 'ppg', 'heart rate', 'pulse', '카메라 센서', '카메라로 측정'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['pulse:status', 'pulse:sample', 'pulse:beat', 'pulse:bpm', 'pulse:finger', 'pulse:torch', 'pulse:error', 'pulse:measured'], states: ['pulse'] },
  guide: "- ❤ 카메라 맥박: getUserMedia·플래시(torch)·밝기 계산·박동 찾기를 직접 짜지 말고 app.pulse 를 쓰세요. 카메라는 사람이 버튼을 누른 순간에만 켜집니다: 버튼 click 에서 const r = await app.pulse.start() (r.ok 가 false 면 r.message 를 그대로 보여 주고 '연습용 맥박' 버튼 app.pulse.start({ practice: true, bpm: 72 }) 과 '손목 맥박 직접 세기' 입력을 대신 내밀기; r.torch 가 false 면 r.torchMessage(아이폰 등 플래시 안 됨 안내)를 보이기). 화면: app.pulse.mount('#칸') 한 줄이면 작은 카메라 동그라미·큰 심박수·뛰는 하트·맥박 그림·쉬운 안내 글이 나옵니다. 측정: const res = await app.pulse.measure(15, p => 남은 초 p.left·지금 p.bpm 보이기, p.waiting 이면 남은 초 옆에 p.message(손가락이 안 잡혀 시간이 멈춘 까닭)도 보이기) → { ok, bpm, quality(0~1), beats, seconds, message, warn } — 30초 동안 손가락·맥박을 못 잡으면 저절로 멈추고 ok:false·reason('nofinger'|'nobeat')·message(손목 맥박 직접 세기 안내)로 끝나므로 그 글을 보이고 직접 적는 칸을 내밀기. ok 일 때만 표에 기록하고 원래 bpm 값 그대로 저장(보일 때만 반올림), 멈춤 버튼은 app.pulse.cancelMeasure(), 끄기 app.pulse.stop(). 이벤트: pulse:status { phase: 'nofinger'|'settling'|'ok'|'dark'|'stopped', message }, pulse:bpm { bpm, quality }, pulse:beat, pulse:sample { t, v }(그래프용), pulse:torch { on, supported, message }. 주소가 https 이거나 이 컴퓨터에서 연 파일이어야 카메라가 켜지고(app.pulse.supported()), 영상은 저장·전송하지 말 것.",
};
