// 🗣 듣고 말하기 모듈: app.speak — 문장 읽어 주기 · 따라 녹음해 견줘 듣기 · 받아쓰기 채점 · 낱말 차례 맞추기
// 읽어 주는 소리는 그 기기에 든 목소리(speechSynthesis)를 쓴다. 이 기기 안의 목소리(localService)를 먼저 고르고, 없을 때만 온라인 목소리를 쓴다.
// 학생 녹음은 이 탭의 메모리에만 있고 저장·전송하지 않는다. 발음 자동 채점(SpeechRecognition)은 브라우저에 따라 학생 목소리가
// 바깥 서버로 갈 수 있어 일부러 넣지 않았다 (2026-12-24 주인에게 알리고 뺌) — 넣으려면 주인에게 먼저 묻기.
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.speak) return;
` + STUDY_KIT + String.raw`
  const MSG = {
    novoice: '이 기기에는 이 언어를 읽어 주는 목소리가 없어요. 기기 설정에서 목소리(텍스트 음성 변환)를 내려받거나 다른 기기에서 열어 주세요.',
    nosay: '소리가 나지 않았어요. 소리 크기를 확인하고 다시 눌러 주세요.',
    file: '여기서는 마이크가 안 켜져요. 선생님이 알려 준 https:// 로 시작하는 주소로 열어 주세요.',
    denied: '마이크 사용이 막혀 있어요. 주소창 옆 🔒(또는 ⓘ)을 눌러 마이크를 "허용"으로 바꾼 뒤 다시 눌러 주세요.',
    nomic: '마이크를 찾지 못했어요. 마이크가 있는 기기에서 해 주세요.',
    busy: '다른 앱이 마이크를 쓰고 있어요. 그 앱을 닫고 다시 해 보세요.',
  };
  const synth = window.speechSynthesis;
  const code = (l) => String(l || '').toLowerCase().replace('_', '-');
  function voices(lang) {
    if (!synth) return [];
    const w = code(lang || 'en-US'), base = w.split('-')[0];
    return synth.getVoices().filter((v) => code(v.lang).split('-')[0] === base).sort((a, b) => (b.localService - a.localService) || ((code(b.lang) === w) - (code(a.lang) === w)));
  }
  // 목소리 목록은 조금 늦게 온다 (크롬) → 잠깐 기다린다
  const ready = () => new Promise((ok) => { if (!synth || synth.getVoices().length) { ok(); return; } let t = null; const fin = () => { clearTimeout(t); if (synth.removeEventListener) synth.removeEventListener('voiceschanged', fin); ok(); }; if (synth.addEventListener) synth.addEventListener('voiceschanged', fin); t = setTimeout(fin, 1200); });
  let turn = 0, holding = null;
  async function say(text, opts) {
    const o = Object.assign({ lang: 'en-US', rate: 0.9 }, opts || {}), my = ++turn, words = String(text || '').trim();
    if (!words) return { ok: true };
    if (!synth || !window.SpeechSynthesisUtterance) return { ok: false, reason: 'novoice', message: MSG.novoice };
    synth.cancel(); await ready();
    if (my !== turn) return { ok: false, reason: 'stopped' };
    const list = voices(o.lang), voice = list.find((v) => v.name === o.voice) || list[0];
    if (!voice) return { ok: false, reason: 'novoice', message: MSG.novoice };
    return new Promise((ok) => {
      const u = new window.SpeechSynthesisUtterance(words); holding = u; // 붙잡아 두지 않으면 끝났다는 알림이 안 오는 브라우저가 있다
      let done = false, begun = false; const fin = (r) => { if (done) return; done = true; clearTimeout(t0); clearTimeout(t1); if (holding === u) holding = null; ok(r); };
      u.voice = voice; u.lang = voice.lang; u.rate = Math.max(0.4, Math.min(1.6, +o.rate || 0.9));
      u.onstart = () => { begun = true; }; u.onend = () => fin({ ok: true });
      u.onerror = (e) => fin(e.error === 'interrupted' || e.error === 'canceled' ? { ok: false, reason: 'stopped' } : { ok: false, reason: 'error', message: MSG.nosay });
      const t0 = setTimeout(() => { if (!begun && !synth.speaking) fin({ ok: false, reason: 'error', message: MSG.nosay }); }, 4000);
      const t1 = setTimeout(() => fin({ ok: true }), 5000 + words.length * 250 / u.rate);
      synth.speak(u);
    });
  }
  const hush = () => { turn++; if (synth) synth.cancel(); };

  // 녹음: 한 번에 하나, 1분까지
  let rec = null;
  async function record() {
    stopRec();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return { ok: false, reason: 'file', message: window.isSecureContext ? MSG.nomic : MSG.file };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { const n = e && e.name, k = n === 'NotFoundError' ? 'nomic' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'denied'; return { ok: false, reason: k, message: MSG[k] }; }
    const parts = [], mr = new MediaRecorder(stream), me = { mr, stream };
    me.result = new Promise((ok) => { mr.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); }; mr.onstop = () => { clearTimeout(me.t); stream.getTracks().forEach((t) => t.stop()); if (rec === me) rec = null; ok(parts.length ? URL.createObjectURL(new Blob(parts, { type: mr.mimeType || 'audio/webm' })) : ''); }; });
    me.t = setTimeout(() => stopRec(), 60000); mr.start(); rec = me;
    return { ok: true, result: me.result };
  }
  function stopRec() { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stopRec(); hush(); } });

  // 받아쓰기 견주기: 대소문자·문장 부호는 봐주고 낱말마다
  const word = (w) => w.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']/gu, '').replace(/^'+|'+$/g, '');
  const cut = (t) => String(t || '').normalize('NFC').split(/\s+/).filter((w) => word(w));
  function compare(input, answer) {
    const want = cut(answer), got = cut(input), d = diff(want, got, (a, b) => word(a) === word(b)), right = d.filter((x) => x.s === '=').length;
    return { ok: right === want.length && got.length === want.length, right, total: want.length, words: d.map((x) => ({ word: x.v, state: x.s === '=' ? 'right' : x.s === '-' ? 'missing' : 'extra' })) };
  }

  const MODES = { listen: '🔊 듣기', shadow: '🎙 따라 말하기', dictation: '✍️ 받아쓰기', order: '🧩 차례 맞추기' };
  function mount(target, opts) {
    const root = box(target, 'app.speak.mount');
    if (root.__ideSpeak) return root.__ideSpeak;
    const o = Object.assign({ key: 'speak', title: '듣고 말하기', sentences: [], lang: 'en-US', rate: 0.9, edit: true, modes: Object.keys(MODES), langName: '영어' }, opts || {});
    const one = (x) => { const c = typeof x === 'string' ? { text: x } : { text: x && x.text, ko: x && x.ko }; return { text: String(c.text || '').replace(/\s+/g, ' ').trim(), ko: String(c.ko || '').trim() }; };
    const keep = saved('Speak', o.key), set = saved('Speak', o.key + ':set');
    let list = ((o.edit && keep.get(null)) || o.sentences).map(one).filter((x) => x.text), modes = o.modes.filter((m) => MODES[m]);
    let mode = modes[0] || 'listen', at = 0, rate = set.get({}).rate || o.rate, voice = set.get({}).voice || '', showKo = true, playing = -1, msg = '', mine = {}, recording = false, work = {};
    const wrap = h('div', { class: 'ide-study ide-speak' }), bar = h('p', { class: 'st-no sp-msg', role: 'status' }), audio = new Audio();
    root.append(wrap);
    const fresh = () => { work = {}; };
    const quiet = () => { hush(); stopRec(); audio.pause(); playing = -1; };
    async function play(i, slow) {
      if (playing === i) { quiet(); draw(); return; }
      quiet(); const my = playing = i; msg = ''; draw();
      const r = await say(list[i].text, { lang: o.lang, rate: slow ? Math.min(rate, 0.6) : rate, voice });
      if (r.reason === 'stopped') return;
      if (playing === my) playing = -1;
      msg = r.ok ? '' : r.message; draw(r.ok ? 'keep' : null);
    }
    async function playAll() { quiet(); const run = work.all = {}; for (let i = 0; i < list.length && work.all === run; i++) { playing = i; draw(); const r = await say(list[i].text, { lang: o.lang, rate, voice }); if (!r.ok) { if (r.message) msg = r.message; break; } await new Promise((k) => setTimeout(k, 500)); } if (work.all === run) { work.all = null; playing = -1; draw(); } }
    async function toggleRec() {
      if (recording) { stopRec(); return; }
      quiet(); const i = at, r = await record();
      if (!r.ok) { msg = r.message; draw(); return; }
      msg = ''; recording = true; draw();
      const url = await r.result; recording = false;
      if (url) { if (mine[i]) URL.revokeObjectURL(mine[i]); mine[i] = url; A.emit('speak:recorded', { key: o.key, index: i, text: list[i] ? list[i].text : '' }); }
      draw();
    }
    const btn = (label, run, p) => h('button', Object.assign({ type: 'button', class: 'st-btn' + (p && p.main ? ' main' : ''), onclick: run }, p && p.attr), label);
    const nav = () => h('div', { class: 'st-row sp-nav' }, btn('‹ 앞', () => move(-1), { attr: { disabled: at === 0 } }), h('span', { class: 'st-dim st-grow', style: 'text-align:center' }, (at + 1) + ' / ' + list.length), btn('다음 ›', () => move(1), { attr: { disabled: at >= list.length - 1 } }));
    const move = (d) => { quiet(); at = Math.max(0, Math.min(list.length - 1, at + d)); fresh(); msg = ''; draw(); };
    const hear = () => h('div', { class: 'st-row sp-hear' }, btn(playing === at ? '■ 멈추기' : '🔊 들어 보기', () => play(at), { main: true }), btn('🐢 천천히', () => play(at, true)));
    function result(kind, input, r) { A.emit('speak:answer', { key: o.key, mode: kind, index: at, text: list[at].text, input, ok: r.ok, right: r.right, total: r.total }); }
    const VIEW = {
      listen: () => [h('div', { class: 'st-row' }, btn(work.all ? '■ 멈추기' : '▶ 모두 이어 듣기', () => { if (work.all) { work.all = null; quiet(); draw(); } else playAll(); }), list.some((x) => x.ko) ? btn('뜻', () => { showKo = !showKo; draw(); }, { attr: { 'aria-pressed': String(showKo) } }) : null),
        h('ul', { class: 'sp-list' }, list.map((x, i) => h('li', {}, h('button', { type: 'button', class: 'sp-line' + (playing === i ? ' on' : ''), onclick: () => { work.all = null; play(i); } }, h('span', { 'aria-hidden': 'true' }, playing === i ? '■' : '🔊'), h('span', { class: 'st-grow' }, h('b', { lang: o.lang }, x.text), showKo && x.ko ? h('small', { class: 'st-dim' }, x.ko) : null)))))],
      shadow: () => [nav(), h('div', { class: 'sp-now' }, h('b', { lang: o.lang }, list[at].text), list[at].ko ? h('small', { class: 'st-dim' }, list[at].ko) : null), hear(),
        h('div', { class: 'st-row' }, btn(recording ? '■ 녹음 끝내기' : mine[at] ? '🎙 다시 녹음' : '🎙 따라 말하고 녹음', toggleRec, { attr: { 'aria-pressed': String(recording) } }), mine[at] && !recording ? btn('▶ 내 소리 듣기', () => { quiet(); draw(); audio.src = mine[at]; audio.play().catch(() => { msg = MSG.nosay; draw(); }); }) : null),
        h('p', { class: 'st-dim' }, recording ? '● 녹음하고 있어요. 다 말하면 [녹음 끝내기]를 눌러요.' : '들은 소리와 내 소리를 번갈아 들으며 견줘 보세요. 녹음은 저장되거나 보내지지 않고, 창을 닫으면 사라져요.')],
      dictation: () => {
        const r = work.result, ta = h('textarea', { rows: '2', lang: o.lang, 'aria-label': '들은 문장 적기', placeholder: '들은 문장을 적어 보세요', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', spellcheck: 'false', value: work.text || '' });
        ta.addEventListener('input', () => { work.text = ta.value; });
        const grade = () => { if (!ta.value.trim()) { ta.focus(); return; } work.text = ta.value; work.result = compare(ta.value, list[at].text); result('dictation', ta.value, work.result); draw(); };
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); grade(); } });
        return [nav(), hear(), h('div', { style: 'margin-top:8px' }, ta), h('div', { class: 'st-row', style: 'margin-top:8px' }, btn('채점하기', grade, { main: true }), r ? btn('지우고 다시', () => { fresh(); draw(); }) : null),
          r ? h('div', { class: 'sp-res', role: 'status' }, h('p', { class: r.ok ? 'st-ok' : '' }, r.ok ? '⭕ 모두 맞았어요!' : '낱말 ' + r.total + '개 가운데 ' + r.right + '개 맞았어요'), h('p', { class: 'sp-words', lang: o.lang }, r.words.map((w) => h('span', { class: 'sp-' + w.state }, w.word)).flatMap((n) => [n, ' '])), r.ok ? null : h('p', { class: 'st-dim' }, h('span', { class: 'sp-missing' }, '밑줄'), ' 빠뜨리거나 다르게 적은 낱말  ', h('span', { class: 'sp-extra' }, '줄 그은 것'), ' 잘못 적은 낱말'), list[at].ko ? h('p', { class: 'st-dim' }, list[at].ko) : null) : null];
      },
      order: () => {
        const words = list[at].text.split(' ');
        if (!work.pool) { let m = shuffle(words.map((w, i) => i)); if (words.length > 1 && m.every((v, i) => words[v] === words[i])) m = m.slice(1).concat(m[0]); work.pool = m; work.line = []; }
        const chip = (i) => h('button', { type: 'button', class: 'st-btn sp-chip', 'data-i': String(i), lang: o.lang, onclick: () => put(i) }, words[i]);
        const full = work.line.length === words.length, ok = full && work.line.every((v, i) => words[v] === words[i]);
        return [nav(), list[at].ko ? h('p', { class: 'sp-ko' }, list[at].ko) : null, hear(), h('p', { class: 'st-dim' }, '낱말을 누르거나 끌어 차례대로 놓아요. 다시 누르면 돌아가요.'),
          h('div', { class: 'sp-slot' + (full ? (ok ? ' good' : ' bad') : ''), 'data-zone': 'line' }, work.line.length ? work.line.map(chip) : h('span', { class: 'st-dim' }, '여기에 놓기')), h('div', { class: 'sp-pool', 'data-zone': 'pool' }, work.pool.filter((i) => !work.line.includes(i)).map(chip)),
          full ? h('p', { role: 'status', class: ok ? 'st-ok' : 'st-no' }, ok ? '⭕ 맞았어요!' : '차례가 조금 달라요. 낱말을 옮겨 보세요.') : null];
      },
    };
    // 낱말 놓기: before 앞에 (없으면 맨 뒤), 이미 있던 것을 누르면 빼기
    function put(i, before, stay) {
      const had = work.line.includes(i); work.line = work.line.filter((x) => x !== i);
      if (!had || stay) { const k = before == null ? -1 : work.line.indexOf(before); if (k < 0) work.line.push(i); else work.line.splice(k, 0, i); }
      const words = list[at].text.split(' ');
      if (work.line.length === words.length) { const ok = work.line.every((v, k) => words[v] === words[k]); result('order', work.line.map((v) => words[v]).join(' '), { ok, right: work.line.filter((v, k) => words[v] === words[k]).length, total: words.length }); }
      draw();
    }
    dragger(wrap, { item: '.sp-chip', drop: (item, to, e) => {
      const zone = to && to.closest && to.closest('[data-zone]'), i = +item.dataset.i; if (!zone || !wrap.contains(zone)) return;
      if (zone.dataset.zone === 'pool') { if (work.line.includes(i)) put(i); return; }
      const next = [...zone.querySelectorAll('.sp-chip')].find((c) => { const r = c.getBoundingClientRect(); return +c.dataset.i !== i && (e.clientY < r.top || (e.clientY <= r.bottom && e.clientX < r.left + r.width / 2)); });
      put(i, next ? +next.dataset.i : null, true);
    } });
    function settings() {
      const vs = voices(o.lang), sel = h('select', { 'aria-label': '목소리' }, vs.map((v) => h('option', { value: v.name }, v.name + ' · ' + v.lang + (v.localService ? '' : ' (인터넷 필요)')))); if (voice && vs.some((v) => v.name === voice)) sel.value = voice;
      const out = h('output', {}, rate.toFixed(1) + '배'), r = h('input', { type: 'range', min: '0.5', max: '1.4', step: '0.1', 'aria-label': '빠르기' }); r.value = rate; r.addEventListener('input', () => { out.textContent = (+r.value).toFixed(1) + '배'; });
      popup('🔊 목소리와 빠르기', [h('label', { class: 'st-row' }, '빠르기', r, out), h('div', { style: 'margin-top:10px' }, vs.length ? sel : h('p', { class: 'st-no' }, MSG.novoice)), vs.length ? h('button', { type: 'button', class: 'st-btn', style: 'margin-top:10px', onclick: () => say(list[0] ? list[0].text : 'Hello!', { lang: o.lang, rate: +r.value, voice: sel.value }) }, '🔊 들어 보기') : null],
        [{ label: '취소' }, { label: '이대로 쓰기', main: true, run: () => { rate = +r.value; voice = vs.length ? sel.value : ''; set.set({ rate, voice }); draw(); } }]);
    }
    function editor() {
      const ta = h('textarea', { rows: '9', 'aria-label': '문장 목록', placeholder: 'How are you today? | 오늘 기분 어때요?', value: list.map((x) => x.text + (x.ko ? ' | ' + x.ko : '')).join('\n') });
      popup('✏️ 문장 고치기', [h('p', { class: 'st-dim' }, '한 줄에 한 문장씩 적어요. 뜻을 보이려면 “문장 | 뜻”으로 적거나 엑셀 두 열을 붙여 넣어요.'), ta], [{ label: '취소' }, { label: '저장', main: true, run: () => { const v = ta.value.split(/\n/).map((l) => { const p = l.split(/\t|\|/); return one({ text: p[0], ko: p.slice(1).join(' ') }); }).filter((x) => x.text); if (!v.length) { ta.focus(); return false; } api.set(v); return true; } }]);
    }
    function draw() {
      wrap.textContent = '';
      wrap.append(h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, o.title), btn('🔊 목소리', settings), o.edit ? btn('✏️ 문장', editor) : null));
      if (!list.length) { wrap.append(h('div', { class: 'st-empty' }, '아직 문장이 없어요.' + (o.edit ? ' ✏️ 문장을 눌러 적어 주세요.' : ''))); return; }
      if (modes.length > 1) wrap.append(h('div', { class: 'st-tabs', role: 'tablist' }, modes.map((m) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'aria-selected': String(m === mode), onclick: () => { quiet(); mode = m; fresh(); msg = ''; draw(); } }, MODES[m]))));
      bar.textContent = msg; bar.hidden = !msg;
      wrap.append(bar, h('div', { class: 'sp-stage' }, VIEW[mode]().filter(Boolean)));
    }
    const api = { el: wrap, sentences: () => list.map((x) => Object.assign({}, x)), set(v) { quiet(); list = (v || []).map(one).filter((x) => x.text); if (o.edit) keep.set(list); Object.values(mine).forEach((u) => URL.revokeObjectURL(u)); mine = {}; at = 0; fresh(); draw(); A.emit('speak:changed', { key: o.key, sentences: api.sentences() }); return api; }, go(m, i) { quiet(); if (MODES[m]) mode = m; if (Number.isInteger(i)) at = Math.max(0, Math.min(list.length - 1, i)); fresh(); draw(); return api; }, stop: quiet };
    root.__ideSpeak = api; draw();
    return api;
  }
  A.on('screen:change', () => { hush(); stopRec(); });
  A.speak = { mount, say, stop: hush, compare, voices: (lang) => voices(lang).map((v) => ({ name: v.name, lang: v.lang, local: v.localService })), messages: MSG };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-speak .sp-msg { margin: 6px 0; } .ide-speak .sp-hear { margin: 10px 0; } .ide-speak .sp-nav .st-btn { min-width: 74px; }
.ide-speak .sp-list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
.ide-speak .sp-line { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 12px; text-align: left; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); background: var(--st-face); color: inherit; font: inherit; cursor: pointer; }
.ide-speak .sp-line.on { border-color: var(--st-main); background: color-mix(in srgb, var(--st-main) 10%, var(--st-face)); }
.ide-speak .sp-line b, .ide-speak .sp-now b { display: block; font-weight: 600; overflow-wrap: anywhere; }
.ide-speak .sp-line small, .ide-speak .sp-now small { display: block; }
.ide-speak .sp-now { padding: 20px 12px; margin: 10px 0; text-align: center; background: var(--st-soft); border-radius: var(--radius, 10px); } .ide-speak .sp-now b { font-size: 1.45em; line-height: 1.4; }
.ide-speak .st-btn[aria-pressed="true"] { border-color: var(--st-main); }
.ide-speak .sp-ko { margin: 10px 0; font-size: 1.15em; font-weight: 600; text-align: center; }
.ide-speak .sp-words { font-size: 1.2em; line-height: 2; } .ide-speak .sp-right { color: var(--st-ok); }
.ide-speak .sp-missing { color: var(--st-no); font-weight: 700; text-decoration: underline; text-underline-offset: 4px; } .ide-speak .sp-extra { color: var(--st-dim); text-decoration: line-through; }
.ide-speak .sp-slot, .ide-speak .sp-pool { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 8px; min-height: 64px; padding: 10px; border-radius: var(--radius, 10px); }
.ide-speak .sp-slot { min-height: 118px; border: 2px dashed var(--st-line); background: var(--st-soft); } .ide-speak .sp-slot.good { border: 2px solid var(--st-ok); } .ide-speak .sp-slot.bad { border: 2px solid var(--st-no); }
.ide-speak .sp-chip { touch-action: none; user-select: none; -webkit-user-select: none; }`;

export default {
  id: 'speechPractice',
  icon: '🗣',
  title: '듣고 말하기 (외국어)',
  desc: '영어 문장을 기기에 든 목소리로 읽어 주고(빠르기 조절), 따라 말한 소리를 녹음해 견줘 듣고, 받아쓰기를 낱말마다 채점하고, 섞인 낱말을 끌어 문장을 만듭니다. 학생 녹음은 저장하거나 보내지 않습니다. 발음 점수는 매기지 않습니다.',
  keywords: ['듣기 연습', '듣고 말하기', '따라 말하기', '따라 읽기', '쉐도잉', '섀도잉', 'shadowing', '읽어 주는', '읽어주는', '원어민', '영어 말하기', '영어 듣기', '영어 받아쓰기', '영어 회화', 'dictation',
    { all: [['영어', '일본어', '중국어', '외국어'], ['듣고', '들려', '발음', '받아쓰기', '녹음', '읽어']] }],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['speak:answer', 'speak:recorded', 'speak:changed'], states: [] },
  guide: `- 🗣 듣고 말하기(외국어): speechSynthesis·MediaRecorder 를 직접 쓰지 말고 app.speak 를 쓰세요. app.speak.mount('#칸', { key: 'lesson1', title: 'Lesson 1', lang: 'en-US'('ja-JP'·'zh-CN' 도), sentences: [{ text: 'How are you today?', ko: '오늘 기분 어때요?' }, …], modes: ['listen','shadow','dictation','order'], edit: true }) 한 줄이면 듣기(모두 이어 듣기)·따라 말하고 녹음해 견줘 듣기·받아쓰기 채점·낱말 차례 맞추기(끌어 놓기) 탭과 목소리·빠르기 창이 다 나옵니다. 학생 화면은 edit: false. 문장은 요청에 있는 것을 쓰고 없으면 학년에 맞는 예시 6개 이상. 돌려주는 값 v: v.sentences()·v.set(목록)·v.go('dictation', 0)·v.stop(). 이벤트: app.on('speak:answer', e => …) e = { key, mode: 'dictation'|'order', index, text, input, ok, right, total }(점수 기록·📋 칠판에 내기), 'speak:recorded' e = { key, index, text }(녹음했다는 사실만). 낱말 하나만 읽어 주기: 버튼 click 안에서 const r = await app.speak.say('apple', { lang: 'en-US', rate: 0.9 }) (r.ok 가 false 이고 r.message 가 있으면 그대로 보이기), 멈추기 app.speak.stop(). 채점만: app.speak.compare('적은 글', '정답') → { ok, right, total, words: [{ word, state: 'right'|'missing'|'extra' }] }. 🃏 app.cards 와 함께 쓰면 단어장에 소리를 붙일 수 있습니다. 학생 목소리를 저장·전송하지 말고, 발음 자동 채점(SpeechRecognition)은 넣지 마세요(목소리가 바깥 서버로 갈 수 있음) — 요청하면 "녹음해 견줘 듣기"로 대신한다고 안내하세요. 마이크는 https 이거나 이 컴퓨터에서 연 파일이어야 켜집니다.`,
};
