// 🎵 음악 모듈: app.music — 화면 건반(녹음·따라 치기) · 칸을 눌러 만드는 리듬(장구 장단 포함) · 메트로놈
// 소리는 파일 없이 Web Audio 로 만든다(오프라인). 박은 화면 타이머가 아니라 소리 시계(currentTime)에 미리 예약해 흔들리지 않게 한다.
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.music) return;
` + STUDY_KIT + String.raw`
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let ctx = null, out = null, hiss = null;
  // 소리는 사람이 누른 다음에만 켤 수 있다 (브라우저 규칙). 누를 때마다 불러 잠든 소리를 깨운다.
  function audio() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      ctx = new C(); const lim = ctx.createDynamicsCompressor(); out = ctx.createGain(); out.gain.value = 0.7; out.connect(lim); lim.connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    return ctx;
  }
  function tone(f0, f1, t, len, vol, type) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.6); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02); }
  function noise(t, len, vol, type, freq) { const b = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); b.buffer = hiss; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); b.connect(f); f.connect(g); g.connect(out); b.start(t); b.stop(t + len + 0.02); }
  const kung = (t, v) => { tone(150, 85, t, 0.38, 0.9 * v); noise(t, 0.05, 0.25 * v, 'lowpass', 500); }, deok = (t, v) => { tone(520, 400, t, 0.09, 0.35 * v, 'triangle'); noise(t, 0.1, 0.7 * v, 'bandpass', 2300); };
  const HIT = {
    '큰북': (t) => tone(150, 48, t, 0.32, 1), '작은북': (t) => { noise(t, 0.16, 0.6, 'highpass', 1400); tone(210, 160, t, 0.1, 0.4, 'triangle'); }, '심벌': (t) => noise(t, 0.06, 0.35, 'highpass', 7500), '손뼉': (t) => { [0, 0.012, 0.026].forEach((d) => noise(t + d, 0.05, 0.5, 'bandpass', 1500)); },
    '덩': (t) => { kung(t, 1); deok(t, 1); }, '쿵': (t) => kung(t, 1), '덕': (t) => deok(t, 1), '기덕': (t) => { deok(t, 0.4); deok(t + 0.07, 1); }, '더러러러': (t) => [0, 0.075, 0.15, 0.225].forEach((d, i) => deok(t + d, 0.75 - i * 0.14)),
  };
  // 한 번에 하나만 울린다: 다른 것을 켜거나 화면을 떠나면 앞의 것이 멈춘다
  let running = null;
  function player(stepSec, play, show, ended) {
    let timer = 0, frame = 0, next = 0, i = 0, marks = [];
    function fill() { while (next < ctx.currentTime + 0.18) { if (play(i, next) === false) { const wait = Math.max(0, next - ctx.currentTime) * 1000; clearInterval(timer); timer = setTimeout(self.stop, wait); return; } marks.push([next, i]); next += stepSec(i); i++; } }
    function look() { let m = null; while (marks.length && marks[0][0] <= ctx.currentTime) m = marks.shift(); if (m) show(m[1]); frame = requestAnimationFrame(look); }
    const self = {
      on: false,
      start() { if (!audio()) { A.toast ? A.toast('이 기기에서는 소리를 낼 수 없어요') : 0; return; } if (running && running !== self) running.stop(); if (self.on) return; running = self; self.on = true; i = 0; marks = []; next = ctx.currentTime + 0.08; timer = setInterval(fill, 30); fill(); frame = requestAnimationFrame(look); },
      stop() { if (!self.on) return; self.on = false; if (running === self) running = null; clearInterval(timer); clearTimeout(timer); cancelAnimationFrame(frame); ended(); },
    };
    return self;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && running) running.stop(); });
  const tempo = (get, set, min, max) => {
    const r = h('input', { type: 'range', min: String(min), max: String(max), value: String(get()), 'aria-label': '빠르기' }), n = h('b', { class: 'mu-bpm' }, String(get()));
    const go = (v) => { v = clamp(Math.round(v), min, max); r.value = String(v); n.textContent = String(v); set(v); };
    r.addEventListener('input', () => go(+r.value));
    return { el: h('div', { class: 'mu-tempo' }, h('button', { type: 'button', class: 'st-btn', 'aria-label': '느리게', onclick: () => go(get() - 1) }, '−'), r, h('button', { type: 'button', class: 'st-btn', 'aria-label': '빠르게', onclick: () => go(get() + 1) }, '＋'), h('span', {}, '1분에 ', n, '박')), go };
  };

  // ───── 화면 건반 ─────
  const DO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'], CDE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const nameOf = (m, how) => (how === 'cde' ? CDE : DO)[m % 12] + (how === 'cde' ? Math.floor(m / 12) - 1 : '');
  // "도 레 미 파# 솔' 라," → 미디 번호 (' 는 한 옥타브 위, , 는 아래). C4 처럼 적어도 된다. 모르는 낱말은 bad
  function notes(text) {
    if (Array.isArray(text) && text.every(Number.isFinite)) return { notes: text.slice(), bad: [] };
    const list = [], bad = [];
    String(Array.isArray(text) ? text.join(' ') : text || '').split(/[\s|]+/).filter(Boolean).forEach((w) => {
      const re = /(도|레|미|파|솔|라|시)([#♯b♭]?)(['’↑,↓]*)/g, one = /^([A-Ga-g])([#♯b♭]?)(\d)?$/.exec(w); let m, used = '';
      const add = (base, acc, oct) => list.push(60 + base + (acc ? (/[#♯]/.test(acc) ? 1 : -1) : 0) + 12 * oct);
      if (one) { add(CDE.indexOf(one[1].toUpperCase()), one[2], one[3] ? +one[3] - 4 : 0); return; }
      const tmp = []; while ((m = re.exec(w))) { used += m[0]; tmp.push(m); }
      if (used !== w) { bad.push(w); return; }
      tmp.forEach((q) => add(DO.indexOf(q[1]), q[2], (q[3].match(/['’↑]/g) || []).length - (q[3].match(/[,↓]/g) || []).length));
    });
    return { notes: list, bad };
  }
  const VOICE = { piano: ['🎹 피아노', [[1, 'triangle', 0.5], [2, 'sine', 0.16], [3, 'sine', 0.06]], 0.005, 1.6], organ: ['⛪ 오르간', [[1, 'sine', 0.3], [2, 'sine', 0.18], [4, 'sine', 0.08]], 0.03, 0], bell: ['🔔 실로폰', [[1, 'sine', 0.5], [4, 'sine', 0.12]], 0.002, 0.7] };
  function sound(midi, voice, t, len) {
    const f = 440 * Math.pow(2, (midi - 69) / 12), v = VOICE[voice], g = ctx.createGain(), os = [];
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.6, t + v[2]); if (v[3]) g.gain.exponentialRampToValueAtTime(0.001, t + v[2] + v[3]);
    v[1].forEach(([k, type, vol]) => { const o = ctx.createOscillator(), q = ctx.createGain(); o.type = type; o.frequency.value = f * k; q.gain.value = vol; o.connect(q); q.connect(g); o.start(t); if (v[3]) o.stop(t + v[3] + 0.1); os.push(o); });
    g.connect(out);
    const end = (at) => { if (v[3] && voice === 'bell') return; const p = g.gain; if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(at); else { p.cancelScheduledValues(at); if (at <= ctx.currentTime + 0.01) p.setValueAtTime(p.value, at); } p.setTargetAtTime(0, at, 0.06); os.forEach((o) => { try { o.stop(at + 0.5); } catch (e) { /* 이미 끝남 */ } }); };
    if (len) end(t + len);
    return () => end(ctx.currentTime);
  }
  function keys(target, opts) {
    const root = box(target, 'app.music.keys');
    if (root.__ideKeys) return root.__ideKeys;
    const o = Object.assign({ key: 'keys', title: '', octaves: 'auto', names: 'do', voice: 'piano', song: '', record: true, edit: true }, opts || {});
    const keep = saved('Music', o.key + ':keys'), z = Object.assign({ names: o.names, voice: VOICE[o.voice] ? o.voice : 'piano', song: null, take: [] }, keep.get({}));
    const store = () => keep.set(z);
    let low = 60, rec = null, at = 0, follow = [], miss = 0; const held = new Map();
    const wrap = h('div', { class: 'ide-study ide-music' }); root.append(wrap);
    const span = () => (o.octaves === 'auto' ? (wrap.clientWidth || 360) >= 680 ? 2 : 1 : clamp(+o.octaves || 1, 1, 3)) * 12;
    const songText = () => z.song != null && o.edit ? z.song : Array.isArray(o.song) ? o.song.join(' ') : o.song;
    const board = h('div', { class: 'mu-keys', role: 'group', 'aria-label': '건반' }), info = h('div', { class: 'mu-info', role: 'status' }), bar = h('div', { class: 'st-row' });
    function fit(m) { while (m < low) low -= 12; while (m > low + span()) low += 12; }
    function loadSong() { follow = notes(songText()).notes; at = 0; miss = 0; if (follow.length) fit(follow[0]); }
    function board0() {
      const n = span(), whites = []; for (let m = low; m <= low + n; m++) if (!DO[m % 12].includes('#')) whites.push(m);
      board.textContent = ''; const w = 100 / whites.length;
      const key = (m, black, style) => h('button', { type: 'button', class: 'mu-key' + (black ? ' black' : '') + (follow[at] === m ? ' next' : ''), 'data-midi': String(m), 'aria-label': nameOf(m, 'do') + ' ' + nameOf(m, 'cde'), style }, z.names === 'none' || black ? '' : h('span', {}, nameOf(m, z.names)));
      whites.forEach((m, i) => board.append(key(m, false, 'left:' + i * w + '%;width:' + w + '%')));
      whites.forEach((m, i) => { if (i < whites.length - 1 && whites[i + 1] - m === 2) board.append(key(m + 1, true, 'left:' + ((i + 1) * w - w * 0.3) + '%;width:' + w * 0.6 + '%')); });
    }
    const keyEl = (m) => board.querySelector('[data-midi="' + m + '"]');
    function hint() {
      board.querySelectorAll('.next').forEach((k) => k.classList.remove('next'));
      if (!follow.length) { info.textContent = rec ? '🔴 녹음하고 있어요' : ''; return; }
      if (at >= follow.length) { info.textContent = '🎉 끝까지 쳤어요!' + (miss ? ' 다른 건반을 ' + miss + '번 눌렀어요' : ''); return; }
      if (follow[at] < low || follow[at] > low + span()) { fit(follow[at]); if (!held.size) board0(); }
      const k = keyEl(follow[at]); if (k) k.classList.add('next');
      info.textContent = ''; info.append((at + 1) + ' / ' + follow.length + ' · ', h('b', {}, follow.slice(at, at + 6).map((m) => nameOf(m, z.names === 'cde' ? 'cde' : 'do')).join(' ')));
    }
    function press(m) {
      if (!audio()) return () => {};
      const off = sound(m, z.voice, ctx.currentTime), el = keyEl(m), n = rec ? { t: ctx.currentTime - rec.from, m, d: 0.3 } : null; if (el) el.classList.add('down'); if (n) rec.notes.push(n);
      const t0 = ctx.currentTime; let ok = null;
      if (follow.length && at < follow.length) { ok = m === follow[at]; if (ok) at++; else miss++; }
      A.emit('music:note', { key: o.key, note: nameOf(m, 'do'), pitch: nameOf(m, 'cde'), midi: m, ok });
      if (ok && at === follow.length) A.emit('music:song', { key: o.key, total: follow.length, miss });
      hint();
      return () => { off(); if (el) el.classList.remove('down'); if (n) n.d = Math.max(0.05, ctx.currentTime - t0); };
    }
    // 손가락마다 따로(화음), 누른 채 미끄러지면 다음 건반이 울린다
    const under = (e) => { const x = document.elementFromPoint(e.clientX, e.clientY), k = x && x.closest ? x.closest('.mu-key') : null; return k && board.contains(k) ? +k.dataset.midi : null; };
    const lift = (e) => { const q = held.get(e.pointerId); if (q) { held.delete(e.pointerId); if (q.off) q.off(); } };
    board.addEventListener('pointerdown', (e) => { const m = under(e); if (m == null || e.button > 0) return; e.preventDefault(); if (e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); lift(e); held.set(e.pointerId, { m, off: press(m) }); });
    document.addEventListener('pointermove', (e) => { const q = held.get(e.pointerId); if (!q) return; const m = under(e); if (m === q.m) return; if (q.off) q.off(); q.m = m; q.off = m == null || follow.length ? null : press(m); });
    document.addEventListener('pointerup', lift); document.addEventListener('pointercancel', lift);
    board.addEventListener('click', (e) => { const k = e.target.closest('.mu-key'); if (k && e.detail === 0) { const off = press(+k.dataset.midi); setTimeout(off, 250); } }); // 자판(Enter·Space)으로 누를 때
    board.addEventListener('contextmenu', (e) => e.preventDefault());
    const flash = (m) => { const k = keyEl(m); if (k) { k.classList.add('down'); setTimeout(() => k.classList.remove('down'), 180); } };
    let line = []; // 재생할 음 [{t,m,d}]
    const play = player((i) => i + 1 < line.length ? Math.max(0, line[i + 1].t - line[i].t) : line[i].d + 0.3, (i, t) => { if (i >= line.length) return false; sound(line[i].m, z.voice, t, line[i].d); }, (i) => flash(line[i].m), () => bars());
    function start(list) { if (!list.length) return; line = list.slice().sort((a, b) => a.t - b.t); play.start(); bars(); }
    function editor() {
      const ta = h('textarea', { rows: '4', 'aria-label': '따라 칠 계이름', placeholder: "도 도 솔 솔 라 라 솔", value: songText() }), msg = h('p', { class: 'st-dim', role: 'status' });
      const read = () => { const r = notes(ta.value); msg.textContent = '음 ' + r.notes.length + '개' + (r.bad.length ? ' · 못 읽은 글: ' + r.bad.slice(0, 5).join(', ') : ''); return r; }; ta.addEventListener('input', read); read();
      popup('🎼 따라 치기', [h('p', { class: 'st-dim' }, "계이름을 띄어 적으면 다음에 칠 건반이 밝아져요. 한 옥타브 위는 도', 아래는 도, 처럼 적고 반음은 파# 시b 로 적어요. 비우면 자유롭게 쳐요."), ta, msg], [{ label: '취소' }, { label: '저장', main: true, run: () => { if (read().bad.length) return false; api.follow(ta.value.trim()); return true; } }]);
    }
    function bars() {
      bar.textContent = '';
      const b = (t, run, more) => h('button', Object.assign({ type: 'button', class: 'st-btn', onclick: run }, more), t);
      const voice = h('select', { 'aria-label': '악기 소리', onchange: () => { z.voice = voice.value; store(); } }, Object.entries(VOICE).map(([id, v]) => h('option', { value: id }, v[0]))); voice.value = z.voice;
      const nm = h('select', { 'aria-label': '건반 글자', onchange: () => { z.names = nm.value; store(); draw(); } }, [['do', '도레미'], ['cde', 'C D E'], ['none', '글자 없이']].map(([v, t]) => h('option', { value: v }, t))); nm.value = z.names;
      bar.append(voice, nm, b('◀ 낮게', () => { low = clamp(low - 12, 24, 84); board0(); hint(); }), b('높게 ▶', () => { low = clamp(low + 12, 24, 84); board0(); hint(); }));
      if (o.record) bar.append(b(rec ? '⏹ 녹음 끝' : '🔴 녹음', () => { if (rec) { z.take = rec.notes; rec = null; store(); } else if (audio()) { play.stop(); rec = { from: ctx.currentTime, notes: [] }; } bars(); hint(); }), z.take.length && !rec ? b(play.on ? '⏹ 그만 듣기' : '▶ 내 연주 듣기', () => { if (play.on) play.stop(); else { const f = Math.min(...z.take.map((n) => n.t)); start(z.take.map((n) => ({ t: n.t - f, m: n.m, d: n.d }))); } }) : '');
      if (o.edit) bar.append(b('🎼 따라 치기', editor));
      if (follow.length) bar.append(b('↺ 처음부터', () => { at = 0; miss = 0; fit(follow[0]); board0(); hint(); }));
    }
    function draw() { board0(); bars(); hint(); }
    if (o.title) wrap.append(h('div', { class: 'st-title' }, o.title)); wrap.append(info, board, bar);
    let was = 0; new ResizeObserver(() => { if (span() !== was && !held.size) { was = span(); board0(); hint(); } }).observe(wrap);
    const api = { el: wrap, follow(t) { if (o.edit) { z.song = Array.isArray(t) ? t.join(' ') : String(t || ''); store(); } else o.song = t; loadSong(); draw(); return api; }, play(t, sec) { const s = sec || 0.45; start(notes(t).notes.map((m, i) => ({ t: i * s, m, d: s * 0.9 }))); return api; }, stop() { play.stop(); return api; }, recording: () => z.take.map((n) => ({ time: n.t, note: nameOf(n.m, 'do'), pitch: nameOf(n.m, 'cde'), length: n.d })) };
    root.__ideKeys = api; loadSong(); draw();
    return api;
  }

  // ───── 리듬 만들기 ─────
  // rows: 악기 이름, beat: 한 박을 몇 칸으로, bars: 'x' 가 울리는 칸
  const DRUM = ['심벌', '손뼉', '작은북', '큰북'], JANG = ['덩', '쿵', '덕', '기덕', '더러러러'];
  const P = (name, rows, steps, beat, bpm, on) => ({ name, rows, steps, beat, bpm, on });
  const PRESET = {
    empty4: P('빈 칸 4박', DRUM, 16, 4, 90, {}), empty3: P('빈 칸 3박', DRUM, 12, 4, 90, {}),
    beat8: P('8비트', DRUM, 16, 4, 90, { '심벌': [0, 2, 4, 6, 8, 10, 12, 14], '작은북': [4, 12], '큰북': [0, 8, 10] }), waltz: P('왈츠(3박)', DRUM, 12, 4, 110, { '큰북': [0], '심벌': [4, 8] }),
    semachi: P('세마치장단', JANG, 9, 3, 90, { '덩': [0, 3], '덕': [5, 7], '쿵': [6] }), gutgeori: P('굿거리장단', JANG, 12, 3, 60, { '덩': [0], '기덕': [2, 8], '쿵': [3, 6, 9], '더러러러': [5, 11] }), jajinmori: P('자진모리장단', JANG, 12, 3, 100, { '덩': [0], '쿵': [3, 6, 9], '덕': [8] }),
  };
  function rhythm(target, opts) {
    const root = box(target, 'app.music.rhythm');
    if (root.__ideRhythm) return root.__ideRhythm;
    const o = Object.assign({ key: 'rhythm', title: '', preset: 'beat8', presets: Object.keys(PRESET), bpm: 0, edit: true }, opts || {});
    const keep = saved('Music', o.key + ':rhythm'), fresh = (id) => { const p = PRESET[id] || PRESET.beat8; return { id: PRESET[id] ? id : 'beat8', bpm: p.bpm, on: JSON.parse(JSON.stringify(p.on)) }; };
    let z = keep.get(null); if (!z || !PRESET[z.id]) { z = fresh(o.preset); if (o.bpm) z.bpm = o.bpm; }
    const p = () => PRESET[z.id], store = () => keep.set(z), wrap = h('div', { class: 'ide-study ide-music' }); root.append(wrap);
    const has = (r, i) => (z.on[r] || []).includes(i);
    let cells = {}, btn = null;
    function put(r, i, on, quiet) { const l = (z.on[r] || []).filter((x) => x !== i); if (on) l.push(i); z.on[r] = l.sort((a, b) => a - b); const c = cells[r + i]; if (c) c.setAttribute('aria-pressed', String(on)); store(); if (on && !quiet && !play.on && audio()) HIT[r](ctx.currentTime + 0.01); A.emit('music:rhythm', { key: o.key, on: api.pattern() }); }
    const play = player(() => 60 / z.bpm / p().beat, (i, t) => { p().rows.forEach((r) => { if (has(r, i % p().steps)) HIT[r](t); }); }, (i) => { const k = i % p().steps; wrap.querySelectorAll('.now').forEach((c) => c.classList.remove('now')); p().rows.forEach((r) => cells[r + k].classList.add('now')); }, () => { wrap.querySelectorAll('.now').forEach((c) => c.classList.remove('now')); if (btn) btn.textContent = '▶ 들어 보기'; });
    // 누른 채 옆으로 쓸면 여러 칸이 한꺼번에 켜지고 꺼진다
    let paint = null;
    wrap.addEventListener('pointerdown', (e) => { const c = e.target.closest('.mu-cell'); if (!c || !o.edit || e.button > 0) return; e.preventDefault(); if (e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); const on = c.getAttribute('aria-pressed') !== 'true'; paint = { id: e.pointerId, on, row: c.dataset.row }; put(c.dataset.row, +c.dataset.i, on); });
    document.addEventListener('pointermove', (e) => { if (!paint || e.pointerId !== paint.id) return; const x = document.elementFromPoint(e.clientX, e.clientY), c = x && x.closest ? x.closest('.mu-cell') : null; if (c && wrap.contains(c) && c.dataset.row === paint.row && (c.getAttribute('aria-pressed') === 'true') !== paint.on) put(c.dataset.row, +c.dataset.i, paint.on, true); });
    const end = (e) => { if (paint && e.pointerId === paint.id) paint = null; }; document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    wrap.addEventListener('click', (e) => { const c = e.target.closest('.mu-cell'); if (c && o.edit && e.detail === 0) put(c.dataset.row, +c.dataset.i, c.getAttribute('aria-pressed') !== 'true'); });
    function draw() {
      wrap.textContent = ''; cells = {};
      const q = p(), sel = h('select', { 'aria-label': '리듬 고르기', onchange: () => { const id = sel.value; const go = () => { play.stop(); z = fresh(id); store(); draw(); A.emit('music:rhythm', { key: o.key, on: api.pattern() }); }; const same = JSON.stringify(z.on) === JSON.stringify(q.on) || !Object.values(z.on).some((l) => l.length); if (same) go(); else { sel.value = z.id; popup('다른 리듬으로 바꿀까요?', '지금 만든 리듬이 지워져요.', [{ label: '그대로 두기' }, { label: '바꾸기', main: true, run: go }]); } } }, o.presets.filter((id) => PRESET[id]).map((id) => h('option', { value: id }, PRESET[id].name))); sel.value = z.id;
      btn = h('button', { type: 'button', class: 'st-btn main', onclick: () => { if (play.on) play.stop(); else { play.start(); if (play.on) btn.textContent = '⏹ 멈추기'; } } }, play.on ? '⏹ 멈추기' : '▶ 들어 보기');
      wrap.append(h('div', { class: 'st-row' }, o.title ? h('span', { class: 'st-title st-grow' }, o.title) : null, o.edit ? sel : h('span', { class: 'st-dim' }, q.name)));
      const grid = h('div', { class: 'mu-grid', style: '--n:' + q.steps });
      q.rows.forEach((r) => { grid.append(h('span', { class: 'mu-row' }, r)); for (let i = 0; i < q.steps; i++) { const c = h('button', { type: 'button', class: 'mu-cell' + (i % q.beat === 0 ? ' head' : ''), 'data-row': r, 'data-i': String(i), 'aria-pressed': String(has(r, i)), disabled: !o.edit, 'aria-label': r + ' ' + (Math.floor(i / q.beat) + 1) + '박 ' + (i % q.beat + 1) + '번째 칸' }); cells[r + i] = c; grid.append(c); } });
      wrap.append(grid, tempo(() => z.bpm, (v) => { z.bpm = v; store(); }, 40, 200).el, h('div', { class: 'st-row' }, btn, o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: () => popup('모두 지울까요?', '켜 둔 칸이 모두 꺼져요.', [{ label: '취소' }, { label: '모두 지우기', main: true, run: () => { z.on = {}; store(); draw(); } }]) }, '↺ 모두 지우기') : null));
    }
    const api = { el: wrap, pattern: () => Object.fromEntries(p().rows.map((r) => [r, (z.on[r] || []).map((i) => i + 1)])), set(id, on) { play.stop(); z = fresh(id); if (on) z.on = Object.fromEntries(Object.entries(on).filter(([r]) => p().rows.includes(r)).map(([r, l]) => [r, l.map((i) => i - 1).filter((i) => i >= 0 && i < p().steps)])); store(); draw(); return api; }, start() { play.start(); draw(); return api; }, stop() { play.stop(); return api; } };
    root.__ideRhythm = api; draw();
    return api;
  }

  // ───── 메트로놈 ─────
  const SPEED = [[60, '라르고 · 아주 느리게'], [76, '아다지오 · 느리게'], [108, '안단테~모데라토 · 보통'], [120, '알레그레토 · 조금 빠르게'], [168, '알레그로 · 빠르게'], [999, '프레스토 · 아주 빠르게']];
  function metronome(target, opts) {
    const root = box(target, 'app.music.metronome');
    if (root.__ideMetro) return root.__ideMetro;
    const o = Object.assign({ key: 'metronome', title: '', bpm: 90, beats: 4, min: 40, max: 208 }, opts || {});
    const keep = saved('Music', o.key + ':metro'), z = Object.assign({ bpm: o.bpm, beats: o.beats }, keep.get({})), store = () => keep.set(z);
    const wrap = h('div', { class: 'ide-study ide-music mu-metro' }), dots = h('div', { class: 'mu-dots' }), word = h('p', { class: 'st-dim' }); root.append(wrap);
    const say = () => { word.textContent = SPEED.find((q) => z.bpm <= q[0])[1]; }, drawDots = () => { dots.textContent = ''; for (let i = 0; i < z.beats; i++) dots.append(h('i', {}, String(i + 1))); };
    let from = 0;
    const play = player(() => 60 / z.bpm, (i, t) => { const strong = (i - from) % z.beats === 0; tone(strong ? 1568 : 1047, strong ? 1568 : 1047, t, 0.06, strong ? 0.9 : 0.5, 'square'); }, (i) => { const k = (((i - from) % z.beats) + z.beats) % z.beats; [...dots.children].forEach((d, n) => d.classList.toggle('on', n === k)); A.emit('music:beat', { key: o.key, beat: k + 1, bpm: z.bpm }); }, () => { [...dots.children].forEach((d) => d.classList.remove('on')); go.textContent = '▶ 시작'; });
    const go = h('button', { type: 'button', class: 'st-btn main', onclick: () => { if (play.on) play.stop(); else { play.start(); if (play.on) go.textContent = '⏹ 멈추기'; } } }, '▶ 시작');
    const speed = tempo(() => z.bpm, (v) => { z.bpm = v; store(); say(); }, o.min, o.max);
    let taps = [];
    const tap = h('button', { type: 'button', class: 'st-btn', onclick: () => { const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps = []; taps.push(t); taps = taps.slice(-6); if (taps.length > 2) speed.go(60000 / ((t - taps[0]) / (taps.length - 1))); } }, '👆 두드려서 맞추기');
    const beats = h('select', { 'aria-label': '한 마디의 박', onchange: () => { z.beats = +beats.value; store(); drawDots(); } }, [2, 3, 4, 5, 6].map((n) => h('option', { value: String(n) }, n + '박자'))); beats.value = String(z.beats);
    if (o.title) wrap.append(h('div', { class: 'st-title' }, o.title)); wrap.append(dots, word, speed.el, h('div', { class: 'st-row' }, go, beats, tap)); drawDots(); say();
    const api = { el: wrap, start() { go.click(); if (!play.on) go.click(); return api; }, stop() { play.stop(); return api; }, bpm: () => z.bpm, set(v) { speed.go(+v || z.bpm); return api; } };
    root.__ideMetro = api;
    return api;
  }
  A.music = { keys, rhythm, metronome, notes: (t) => notes(t).notes.map((m) => ({ note: nameOf(m, 'do'), pitch: nameOf(m, 'cde'), midi: m, hz: Math.round(44000 * Math.pow(2, (m - 69) / 12)) / 100 })) };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-music .mu-info { min-height: 1.7em; text-align: center; font-size: 1.1em; }
.ide-music .mu-keys { position: relative; height: clamp(150px, 34vh, 240px); margin: 6px 0 10px; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.ide-music .mu-key { position: absolute; top: 0; height: 100%; min-height: 0; min-width: 0; margin: 0; padding: 0 0 10px; display: flex; align-items: flex-end; justify-content: center; border: 1px solid #adb5bd; border-radius: 0 0 8px 8px; background: #fff; color: #343a40; font: inherit; font-weight: 700; touch-action: none; cursor: pointer; }
.ide-music .mu-key.black { height: 60%; z-index: 1; background: #343a40; border-color: #212529; } .ide-music .mu-key.next { background: #ffe066; } .ide-music .mu-key.black.next { background: #f59f00; } .ide-music .mu-key.down { background: var(--st-main); color: var(--on-primary, #fff); }
.ide-music .mu-key:focus-visible { outline: 3px solid var(--st-main); outline-offset: -4px; }
.ide-music .mu-grid { display: grid; grid-template-columns: max-content repeat(var(--n), minmax(0, 1fr)); gap: 3px; align-items: center; margin: 8px 0; user-select: none; -webkit-user-select: none; } .ide-music .mu-row { padding-right: 4px; font-size: .9em; font-weight: 600; white-space: nowrap; }
.ide-music .mu-cell { height: 46px; min-height: 0; min-width: 0; padding: 0; margin: 0; border: 1px solid var(--st-line); border-radius: 6px; background: var(--st-face); cursor: pointer; touch-action: pan-y; } .ide-music .mu-cell.head { background: var(--st-soft); border-left: 3px solid var(--st-dim); } .ide-music .mu-cell[aria-pressed="true"] { background: var(--st-main); } .ide-music .mu-cell.now { box-shadow: 0 0 0 2px #f59f00; } .ide-music .mu-cell:disabled { opacity: 1; cursor: default; }
.ide-music .mu-tempo { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 10px 0; } .ide-music .mu-tempo input { flex: 1; min-width: 0; max-width: 340px; } .ide-music .mu-tempo span { white-space: nowrap; } .ide-music .mu-bpm { font-size: 1.4em; font-variant-numeric: tabular-nums; }
.ide-music.mu-metro { text-align: center; } .ide-music.mu-metro .st-row { justify-content: center; } .ide-music .mu-dots { display: flex; justify-content: center; gap: 12px; margin: 14px 0 6px; } .ide-music .mu-dots i { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; border: 2px solid var(--st-line); font-style: normal; font-weight: 700; color: var(--st-dim); } .ide-music .mu-dots i:first-child { border-color: var(--st-main); } .ide-music .mu-dots i.on { background: var(--st-main); color: var(--on-primary, #fff); }`;

export default {
  id: 'musicBox',
  icon: '🎵',
  title: '건반·리듬·메트로놈',
  desc: '화면 건반을 치고 녹음해 듣고, 밝아지는 건반을 따라 칩니다. 칸을 눌러 리듬을 만들고(세마치·굿거리·자진모리장단 포함), 메트로놈으로 박을 맞춥니다. 소리 파일 없이 기기에서 바로 만들어 오프라인에서도 됩니다.',
  keywords: ['건반', '피아노', '계이름', '메트로놈', '장단', '작곡', '음악 시간', '음악 수업', '리듬 만들', '리듬을 만들', '리듬 치기', '드럼', '실로폰', '가락 만들', '가락을 만들', '연주하기'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['music:note', 'music:song', 'music:rhythm', 'music:beat'], states: [] },
  guide: `- 🎵 건반·리듬·메트로놈: 소리 파일을 불러오거나 건반·박자 타이머를 새로 만들지 말고 app.music 을 쓰세요 (여러 손가락 화음, 흔들리지 않는 박). 소리는 사람이 화면을 한 번 누른 뒤에만 납니다 — 앱이 열리자마자 저절로 울리게 만들지 마세요.
  · 건반: const k = app.music.keys('#칸', { key: 'piano', title: '건반', octaves: 'auto'(휴대폰 1·넓은 화면 2)|1|2|3, names: 'do'|'cde'|'none', voice: 'piano'|'organ'|'bell', song: '도 도 솔 솔 라 라 솔'(다음에 칠 건반이 밝아짐. 한 옥타브 위 도' 아래 도, 반음 파# 시b), record: true, edit: true }). k.follow('도 레 미')·k.play('도 미 솔', 한 음의 초)·k.stop()·k.recording() → [{ time, note, pitch, length }]. 이벤트 'music:note' { note, pitch, midi, ok(따라 치기 중일 때 맞았는지) }, 'music:song' { total, miss }. 계이름을 확실히 모르는 노래나 저작권이 있는 노래는 넣지 말고 선생님이 🎼 따라 치기에 적게 두세요.
  · 리듬: const r = app.music.rhythm('#칸', { key: 'r1', title: '리듬', preset: 'beat8'|'waltz'|'empty4'|'empty3'|'semachi'|'gutgeori'|'jajinmori', presets: [고를 수 있는 것], edit: true }) → 칸을 눌러 켜고 끄기(옆으로 쓸기 가능)·듣기·빠르기. 악기 줄은 심벌·손뼉·작은북·큰북, 장단은 덩·쿵·덕·기덕·더러러러. r.pattern() → { 큰북: [1, 9], … }(1부터 센 칸)·r.set('empty4', { 큰북: [1, 9] })·r.stop(). 이벤트 'music:rhythm' { on }. 장단은 가장 바탕이 되는 꼴 하나씩입니다.
  · 메트로놈: app.music.metronome('#칸', { bpm: 90, beats: 4 }) → 시작·빠르기·박자·두드려서 맞추기. 이벤트 'music:beat' { beat, bpm }. 한 화면에 건반과 함께 둘 때는 건반 아래에.
  · app.music.notes('도 미 솔') → [{ note, pitch, midi, hz }]. 한 번에 하나만 재생되고, 다른 화면으로 떠나면 멈춥니다. 목소리·악기의 높낮이를 재는 일은 이 모듈이 아니라 🎤 마이크 모듈입니다.`,
};
