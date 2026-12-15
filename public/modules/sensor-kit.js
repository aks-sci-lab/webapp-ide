// 휴대폰 내장 센서 모듈(📱 app.motion · 🎤 app.sound · 💡 app.light)이 함께 쓰는 바탕 코드.
// 이 파일은 모듈 목록에 들어가지 않는다: 각 모듈의 runtime 안("이미 붙었으면 다시 붙이지 않기" 줄 바로 뒤)에 그대로 끼워 넣는다.
// 모듈 하나만 켜도 혼자 돌아가야 하고, 제작기 AI 가 모듈 하나를 고쳐도 다른 모듈은 그대로여야 하므로 모듈마다 한 벌씩 들어간다.
//
// sensorKit(cfg) → K
//   cfg: { ns: 'motion', name: '움직임 센서', icon: '📱', views: { 이름: { key, unit, label, color, fmt(s), sub(s), range, draw(c, w, h, K) } }, view: '기본 보기',
//          start(opts) → Promise<{ok, reason, message}>, stop(), practice(K) → 멈추는 함수, messages: {...},
//          measured(res) (있으면) → 정해진 시간 재기 결과에 주의할 점 res.warning 을 붙임 }
//   K.push(sample)  : 센서 값 하나({ t: 초, ... })를 넣으면 모아 두고 이벤트(ns:data)·화면·측정에 나눠 준다
//   K.api           : app.<ns> 에 붙일 공통 함수 (start, stop, state, mount, measure, cancelMeasure, pipe, samples, latest)

export const SENSOR_KIT = String.raw`
  const sensorKit = (cfg) => {
    const ns = cfg.ns, KEEP = cfg.keep || 60;
    const buf = [];
    const mounts = new Set();
    let st = null, lastSet = 0, measureCancel = null;
    const now = () => performance.now() / 1000;
    const pub = () => st ? { running: true, practice: st.practice, phase: st.phase, source: st.source || null, latest: buf.length ? buf[buf.length - 1] : null } : { running: false, phase: 'stopped' };
    const fmtNum = (v, d) => (v == null || !Number.isFinite(v)) ? '--' : (Math.abs(v) >= 100 || d === 0 ? Math.round(v).toString() : v.toFixed(d == null ? 1 : d));

    function status(phase, message, force) {
      if (!st) return;
      const changed = st.phase !== phase || st.message !== message;
      st.phase = phase; st.message = message || '';
      if (changed || force) { A.set(ns, pub()); A.emit(ns + ':status', { ...pub(), message: st.message }); mounts.forEach((m) => m.status()); }
    }
    function push(s) {
      if (!st) return;
      if (s.t == null) s.t = now() - st.t0;
      buf.push(s);
      while (buf.length && s.t - buf[0].t > KEEP) buf.shift();
      A.emit(ns + ':data', s);
      if (s.t - lastSet > 0.5) { lastSet = s.t; A.set(ns, pub()); }
      if (st.phase === 'starting' || st.phase === 'waiting') status('ok', cfg.messages.ok || '');
    }
    async function start(opts = {}) {
      if (st) stop();
      st = { practice: !!opts.practice, t0: now(), phase: 'starting', message: '', opts };
      buf.length = 0; lastSet = 0;
      A.set(ns, pub()); A.emit(ns + ':status', { ...pub(), message: '켜는 중…' }); mounts.forEach((m) => m.status());
      if (st.practice) {
        st.source = 'practice';
        if (opts.manual !== true) st.stopPractice = cfg.practice(K, opts);
        status('ok', cfg.messages.practice || '연습용 가짜 값이에요. 진짜 센서가 아니에요.', true);
        return { ok: true, practice: true, source: 'practice' };
      }
      let r;
      try { r = await cfg.start(opts, st); }
      catch (e) { r = { ok: false, reason: 'error', message: (cfg.errMessage && cfg.errMessage(e)) || ('센서를 켜지 못했어요: ' + ((e && e.message) || e)) }; }
      if (!st) return { ok: false, reason: 'stopped', message: '꺼졌어요.' };
      if (!r || !r.ok) {
        const res = { ok: false, reason: (r && r.reason) || 'error', message: (r && r.message) || '센서를 켜지 못했어요.' };
        stop(); A.emit(ns + ':error', res); mounts.forEach((m) => m.status(res.message, true)); return res;
      }
      if (r.source) st.source = r.source;
      status(buf.length ? 'ok' : 'waiting', r.note || (buf.length ? cfg.messages.ok : cfg.messages.waiting) || '', true);
      return { ok: true, practice: false, ...r };
    }
    function stop() {
      if (!st) return;
      const was = st; st = null;
      if (measureCancel) { const f = measureCancel; measureCancel = null; f(); }
      if (was.stopPractice) try { was.stopPractice(); } catch (e) {}
      try { cfg.stop && cfg.stop(was); } catch (e) {}
      A.set(ns, pub()); A.emit(ns + ':status', { running: false, phase: 'stopped', message: '' });
      mounts.forEach((m) => m.status());
    }
    const statOf = (vals) => {
      const v = vals.filter((x) => x != null && Number.isFinite(x));
      if (!v.length) return { n: 0, mean: null, min: null, max: null, sd: null };
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (v.length - 1)) : 0;
      return { n: v.length, mean, min: Math.min(...v), max: Math.max(...v), sd };
    };
    // seconds 초 동안 들어온 값을 모아 돌려준다. onProgress({ left, done, latest })
    function measure(seconds = 10, onProgress) {
      return new Promise((resolve) => {
        if (!st) { resolve({ ok: false, message: '먼저 켜기를 눌러 주세요.' }); return; }
        if (measureCancel) { const f = measureCancel; measureCancel = null; f(); }
        const need = Math.max(0.5, +seconds || 10), from = buf.length ? buf[buf.length - 1].t : 0, samples = [];
        let done = false;
        const off = A.on(ns + ':data', (s) => { if (s.t >= from) samples.push(s); });
        const t0 = now();
        const tick = setInterval(() => {
          const el = now() - t0;
          if (onProgress) try { onProgress({ left: Math.max(0, need - el), done: Math.min(1, el / need), latest: buf[buf.length - 1] || null }); } catch (e) {}
          if (el >= need) finish(true);
        }, 100);
        function finish(ok, message) {
          if (done) return; done = true; clearInterval(tick); off(); measureCancel = null;
          const keys = {};
          for (const s of samples) for (const k in s) if (k !== 't' && typeof s[k] === 'number') keys[k] = 1;
          const stats = {}; for (const k in keys) stats[k] = statOf(samples.map((s) => s[k]));
          const res = { ok: ok && samples.length > 0, seconds: Math.round((now() - t0) * 10) / 10, samples, stats };
          if (!ok) res.message = message || '측정을 멈췄어요.';
          else if (!samples.length) res.message = '값이 하나도 들어오지 않았어요. 센서가 켜졌는지 확인해 주세요.';
          // 모듈이 결과를 보고 주의할 점(res.warning)을 붙일 수 있게 (예: 카메라 밝기가 거의 안 바뀜)
          if (cfg.measured) try { cfg.measured(res); } catch (e) {}
          A.emit(ns + ':measured', res);
          resolve(res);
        }
        measureCancel = () => finish(false, '측정을 멈췄어요.');
      });
    }
    function cancelMeasure() { if (measureCancel) { const f = measureCancel; measureCancel = null; f(); } }
    // 📈 app.lab 그래프에 실시간으로 점 더하기 → 그만 그리는 함수
    function pipe(chart, o = {}) {
      const v = cfg.views[o.view || cfg.view] || {};
      const key = o.key || v.key, label = o.label || v.label || key, every = o.every == null ? 0.1 : +o.every;
      let last = -1e9, t0 = o.t0 == null ? null : +o.t0;
      return A.on(ns + ':data', (s) => {
        if (s[key] == null || !Number.isFinite(s[key])) return;
        if (t0 == null) t0 = s.t;
        if (s.t - last < every) return;
        last = s.t;
        chart.add(label, { x: Math.round((s.t - t0) * 1000) / 1000, y: s[key] }, o.color);
      });
    }

    // 화면 칸: 큰 숫자 + 단위 + 작은 설명 + 실시간 그림 + 안내 글 + (켜기/끄기/연습용 버튼)
    function mount(sel, o = {}) {
      const root = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!root) return null;
      // 같은 칸에 다시 그리면 앞 그림(그리기 고리·단추 처리)을 먼저 치운다 — 안 그러면 보이지 않는 그림이 계속 돈다
      if (root.__ideSensorMount) root.__ideSensorMount.destroy();
      let viewName = o.show && cfg.views[o.show] ? o.show : cfg.view;
      root.classList.add('ide-sensor');
      root.setAttribute('data-ide-live', ns); // 제작기 자동 점검: 센서 상태 글은 저장 자료가 아님
      root.innerHTML = '<div class="ide-sensor-top"><span class="ide-sensor-ic" aria-hidden="true">' + cfg.icon + '</span>' +
        '<div class="ide-sensor-num"><b>--</b><small class="ide-sensor-unit"></small><span class="ide-sensor-sub"></span></div>' +
        '<span class="ide-sensor-src"></span></div>' +
        (Object.keys(cfg.views).length > 1 && o.tabs !== false ? '<div class="ide-sensor-tabs" role="tablist">' + Object.keys(cfg.views).map((k) => '<button type="button" role="tab" data-v="' + k + '">' + cfg.views[k].label + '</button>').join('') + '</div>' : '') +
        '<canvas class="ide-sensor-graph" aria-label="실시간 그림"></canvas><p class="ide-sensor-msg" role="status"></p>' +
        (o.buttons === false ? '' : '<div class="ide-sensor-btns"><button type="button" class="ide-sensor-go">▶ 켜기</button><button type="button" class="ide-sensor-practice" hidden>연습용으로 해 보기</button></div>');
      const num = root.querySelector('.ide-sensor-num b'), unit = root.querySelector('.ide-sensor-unit'), sub = root.querySelector('.ide-sensor-sub');
      const src = root.querySelector('.ide-sensor-src'), msg = root.querySelector('.ide-sensor-msg'), canvas = root.querySelector('canvas');
      const go = root.querySelector('.ide-sensor-go'), prac = root.querySelector('.ide-sensor-practice');
      if (o.height) canvas.style.height = o.height + 'px';
      let raf = 0, lastErr = '';
      const SRC = { practice: '연습용', sensor: '빛 센서', camera: '카메라로 어림', mic: '마이크', motion: '움직임 센서' };
      const m = {
        status(text, isErr) {
          if (isErr) lastErr = text || '';
          const p = st ? st.phase : 'stopped';
          root.dataset.phase = isErr ? 'error' : p;
          msg.textContent = isErr ? text : (st ? st.message : (lastErr || o.idle || cfg.messages.idle || ''));
          src.textContent = st ? (SRC[st.source] || '') : '';
          if (go) { go.textContent = st ? '■ 끄기' : '▶ 켜기'; go.classList.toggle('on', !!st); }
          if (prac) prac.hidden = !(lastErr && !st);
          if (!st) { num.textContent = '--'; sub.textContent = ''; }
        },
      };
      const tabs = root.querySelector('.ide-sensor-tabs');
      const markTab = () => { if (tabs) tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', b.dataset.v === viewName ? 'true' : 'false')); unit.textContent = cfg.views[viewName].unit || ''; };
      markTab();
      const onClick = async (ev) => {
        const b = ev.target.closest && ev.target.closest('button');
        if (!b || !root.contains(b)) return;
        if (b.dataset.v) { viewName = b.dataset.v; markTab(); return; }
        if (b === go) { if (st) stop(); else { lastErr = ''; go.disabled = true; await start(o.startOptions || {}); go.disabled = false; } return; }
        if (b === prac) { lastErr = ''; await start({ ...(o.startOptions || {}), practice: true }); }
      };
      root.addEventListener('click', onClick);
      function draw() {
        raf = requestAnimationFrame(draw);
        const v = cfg.views[viewName], last = buf[buf.length - 1];
        if (st && last) { const t = v.fmt ? v.fmt(last) : fmtNum(last[v.key], v.digits); if (num.textContent !== t) num.textContent = t; const s2 = v.sub ? v.sub(last) : ''; if (sub.textContent !== s2) sub.textContent = s2; }
        const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
        const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
        if (v.draw) { v.draw(c, w, h, K); return; }
        const span = o.seconds || 10, keys = v.keys || [v.key];
        if (buf.length < 2) return;
        const tEnd = buf[buf.length - 1].t;
        let lo = Infinity, hi = -Infinity;
        for (const p of buf) { if (tEnd - p.t > span) continue; for (const k of keys) { const y = p[k]; if (y != null && Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } } }
        if (v.range) { lo = Math.min(lo, v.range[0]); hi = Math.max(hi, v.range[1]); }
        if (!Number.isFinite(lo)) return;
        if (hi - lo < (v.minSpan || 1e-6)) { const mid = (hi + lo) / 2; lo = mid - (v.minSpan || 1) / 2; hi = mid + (v.minSpan || 1) / 2; }
        const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
        c.font = '11px system-ui, sans-serif'; c.fillStyle = 'rgba(120,120,120,.9)';
        c.fillText(fmtNum(hi, v.digits), 4, 12); c.fillText(fmtNum(lo, v.digits), 4, h - 4);
        c.strokeStyle = 'rgba(128,128,128,.2)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
        const colors = v.colors || [v.color || getComputedStyle(root).getPropertyValue('--ide-sensor-color').trim() || '#1c7ed6'];
        keys.forEach((k, ki) => {
          c.strokeStyle = colors[ki % colors.length]; c.lineWidth = 2.2; c.lineJoin = 'round'; c.beginPath();
          let first = true;
          for (const p of buf) { if (tEnd - p.t > span) continue; const y0 = p[k]; if (y0 == null || !Number.isFinite(y0)) { first = true; continue; } const x = w - (tEnd - p.t) / span * w, y = h - (y0 - lo) / (hi - lo) * h; if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y); }
          c.stroke();
        });
        if (v.legend) { c.font = '12px system-ui, sans-serif'; let x = 40; keys.forEach((k, ki) => { c.fillStyle = colors[ki % colors.length]; c.fillText('● ' + v.legend[ki], x, 13); x += c.measureText('● ' + v.legend[ki]).width + 10; }); }
      }
      draw();
      mounts.add(m);
      m.status();
      const handle = {
        show(name) { if (cfg.views[name]) { viewName = name; markTab(); } },
        destroy() { cancelAnimationFrame(raf); mounts.delete(m); root.removeEventListener('click', onClick); root.innerHTML = ''; root.classList.remove('ide-sensor'); root.removeAttribute('data-ide-live'); if (root.__ideSensorMount === handle) root.__ideSensorMount = null; },
      };
      root.__ideSensorMount = handle;
      return handle;
    }

    const K = {
      push, status, now, st: () => st, buf,
      api: { start, stop, state: pub, mount, measure, cancelMeasure, pipe, samples: (sec) => { if (!sec || !buf.length) return buf.slice(); const e = buf[buf.length - 1].t; return buf.filter((p) => e - p.t <= sec); }, latest: () => buf[buf.length - 1] || null },
    };
    window.addEventListener('pagehide', stop);
    return K;
  };
`;

// 모듈마다 같이 쓰는 CSS (여러 모듈이 켜지면 같은 규칙이 겹쳐 들어가도 결과는 같다)
export const SENSOR_CSS = String.raw`.ide-sensor { display: block; min-width: 0; --ide-sensor-color: #1c7ed6; }
.ide-sensor-top { display: flex; align-items: center; gap: 12px; }
.ide-sensor-ic { font-size: 2em; flex: none; }
.ide-sensor-num { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; flex: 1; min-width: 0; }
.ide-sensor-num b { font-size: 2.8em; line-height: 1; font-variant-numeric: tabular-nums; }
.ide-sensor-unit { color: var(--muted, #666); font-size: 1em; }
.ide-sensor-sub { flex-basis: 100%; color: var(--muted, #666); font-size: .92em; }
.ide-sensor-src { font-size: .8em; padding: 2px 8px; border-radius: 999px; background: var(--bg, color-mix(in srgb, CanvasText 7%, Canvas)); color: var(--muted, color-mix(in srgb, CanvasText 70%, Canvas)); white-space: nowrap; }
.ide-sensor-src:empty { display: none; }
.ide-sensor-tabs { display: flex; gap: 6px; margin-top: 10px; overflow-x: auto; }
.ide-sensor-tabs button { min-height: 36px; padding: 4px 12px; border-radius: 999px; border: 1px solid var(--border, #dde1e6); background: var(--surface, Canvas); color: inherit; font: inherit; font-size: .92em; cursor: pointer; white-space: nowrap; }
.ide-sensor-tabs button[aria-selected="true"] { background: var(--ide-sensor-color); border-color: var(--ide-sensor-color); color: #fff; }
.ide-sensor-graph { display: block; width: 100%; height: 120px; margin-top: 10px; border-radius: var(--radius, 10px); background: var(--bg, color-mix(in srgb, CanvasText 4%, Canvas)); }
.ide-sensor-msg { margin: 8px 0 0; min-height: 1.4em; font-size: .96em; }
.ide-sensor[data-phase="error"] .ide-sensor-msg, .ide-sensor[data-phase="waiting"] .ide-sensor-msg, .ide-sensor[data-phase="warn"] .ide-sensor-msg { color: #c2410c; font-weight: 600; }
.ide-sensor-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.ide-sensor-btns button { min-height: 44px; padding: 8px 16px; border-radius: var(--radius, 10px); border: 1px solid var(--border, #ced4da); background: var(--surface, Canvas); color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.ide-sensor-btns .ide-sensor-go { background: var(--ide-sensor-color); border-color: var(--ide-sensor-color); color: #fff; }
.ide-sensor-btns .ide-sensor-go.on { background: var(--surface, Canvas); color: inherit; border-color: var(--border, #ced4da); }
.ide-sensor-btns button:disabled { opacity: .6; }`;

// 휴대폰에서 파일로 열었을 때·https 가 아닐 때 공통 안내 (모듈마다 장치 이름만 바꿔 씀)
export const sensorMessages = (what) => ({
  file: `휴대폰에서 파일로 열면 ${what}가 안 켜져요. 선생님이 알려 준 https:// 로 시작하는 주소로 열어 주세요.`,
  insecure: `${what}는 주소가 https:// 로 시작하는 곳(또는 이 컴퓨터에서 연 파일)에서만 켜져요. 선생님이 올린 https 주소로 열어 주세요.`,
});
