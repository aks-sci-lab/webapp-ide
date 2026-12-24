// 📝 글 읽기·고쳐쓰기 모듈: app.text — 지문에 형광펜·메모 · 처음 글 → 고친 글 → 견줘 보기 · 글자 수
// 국어(읽기·쓰기)와 사회 자료 읽기, 영어 지문에도 쓴다. 표시는 어절(띄어쓰기) 단위라 손가락으로도 정확하다.
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.text) return;
` + STUDY_KIT + String.raw`
  const PENS = [{ name: '중심 내용', color: '#ffd43b' }, { name: '근거·까닭', color: '#69db7c' }, { name: '모르는 낱말', color: '#74c0fc' }, { name: '내 생각', color: '#f783ac' }];
  const lines = (t) => String(t || '').replace(/\r\n?/g, '\n');
  function count(text) {
    const t = lines(text), body = t.replace(/\n/g, '');
    return { chars: [...body].length, noSpace: [...body.replace(/\s/g, '')].length, words: (t.match(/\S+/g) || []).length,
      sentences: (t.match(/[^.!?。…\n]*[^\s.!?。…]+[^.!?。…\n]*(?:[.!?。…]+["'”’)]*(?=\s|$)|\n|$)/g) || []).length, paragraphs: t.split(/\n+/).filter((p) => p.trim()).length,
      sheets: Math.ceil([...body].length / 200) }; // 200자 원고지 어림 (줄 바꿈으로 남는 칸은 세지 않음)
  }
  // 어절과 줄 바꿈을 한 덩이씩 견준다
  const pieces = (t) => lines(t).match(/\n+|[^\s]+/g) || [];
  const compareText = (before, after) => diff(pieces(before), pieces(after), (a, b) => a === b || (a[0] === '\n' && b[0] === '\n')).map((d) => ({ text: d.v, state: d.s === '=' ? 'same' : d.s === '+' ? 'added' : 'removed' }));
  function paint(ds) {
    const p = h('div', { class: 'tx-diff' });
    ds.forEach((d) => { if (d.text[0] === '\n') { if (d.state !== 'removed') p.append(h('br')); return; } p.append(d.state === 'same' ? d.text : h(d.state === 'added' ? 'ins' : 'del', {}, d.text), ' '); });
    return p;
  }
  function compare(target, before, after) {
    const root = box(target, 'app.text.compare'), ds = compareText(before, after); root.textContent = '';
    const n = (k) => ds.filter((d) => d.state === k && d.text[0] !== '\n').length;
    root.append(h('div', { class: 'ide-study ide-text' }, h('p', { class: 'st-dim' }, h('ins', {}, '더한 말'), ' ' + n('added') + '  ', h('del', {}, '뺀 말'), ' ' + n('removed')), paint(ds)));
    return { added: n('added'), removed: n('removed') };
  }

  // ───── 지문에 표시하기 ─────
  function annotate(target, opts) {
    const root = box(target, 'app.text.annotate');
    if (root.__ideNote) return root.__ideNote;
    const o = Object.assign({ key: 'reading', title: '', text: '', pens: PENS, edit: false }, opts || {});
    const pens = o.pens.map((p, i) => typeof p === 'string' ? { name: p, color: PENS[i % PENS.length].color } : { name: String(p.name || PENS[i % PENS.length].name), color: /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : PENS[i % PENS.length].color });
    const keep = saved('Text', o.key), was = keep.get(null);
    let text = lines(o.edit && was && was.own ? was.text : o.text), own = !!(o.edit && was && was.own);
    // 지문이 바뀌었으면 예전 표시는 자리가 맞지 않으므로 쓰지 않는다
    let marks = was && was.text === text && Array.isArray(was.marks) ? was.marks.filter((m) => pens[m.pen]) : [];
    let pen = 0, first = null, spans = [], words = [], id = marks.reduce((a, m) => Math.max(a, m.id), 0);
    const wrap = h('div', { class: 'ide-study ide-text' }), bar = h('div', { class: 'st-row tx-pens' }), page = h('div', { class: 'tx-page' }), notes = h('div', { class: 'tx-notes' }), tip = h('p', { class: 'st-dim', role: 'status' });
    wrap.append(...[o.title || o.edit ? h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, o.title), o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: editor }, '✏️ 지문 넣기') : null) : null, bar, tip, page, notes].filter(Boolean));
    root.append(wrap);
    const quote = (m) => words.slice(m.from, m.to + 1).join(' ');
    const list = () => marks.slice().sort((a, b) => a.from - b.from).map((m) => ({ pen: pens[m.pen].name, text: quote(m), memo: m.memo || '' }));
    const store = () => { const ok = keep.set({ text, own, marks }); if (!ok) tip.textContent = '이 기기에 저장하지 못했어요. 창을 닫으면 표시가 사라질 수 있어요.'; A.emit('text:marks', { key: o.key, marks: list() }); };
    function add(a, b) {
      const from = Math.min(a, b), to = Math.max(a, b), out = [];
      // 겹친 옛 표시는 겹치지 않은 부분만 남긴다. 메모는 앞쪽 조각에
      for (const m of marks) {
        if (m.to < from || m.from > to) { out.push(m); continue; }
        const l = m.from < from ? Object.assign({}, m, { to: from - 1 }) : null, r = m.to > to ? Object.assign({}, m, { id: ++id, from: to + 1, memo: l ? '' : m.memo }) : null;
        if (l) out.push(l); if (r) out.push(r);
      }
      if (pen >= 0) out.push({ id: ++id, from, to, pen, memo: '' });
      marks = out; first = null; store(); draw();
    }
    function memo(m) {
      const ta = h('textarea', { rows: '3', 'aria-label': '메모', placeholder: '왜 표시했는지, 떠오른 생각을 적어요', value: m.memo || '' });
      popup('💬 ' + pens[m.pen].name, [h('blockquote', { class: 'tx-quote' }, quote(m)), ta], [{ label: '표시 지우기', run: () => { marks = marks.filter((x) => x.id !== m.id); store(); draw(); } }, { label: '취소' }, { label: '저장', main: true, run: () => { const t = marks.find((x) => x.id === m.id); if (t) t.memo = ta.value.trim(); store(); draw(); } }]);
    }
    function editor() {
      const ta = h('textarea', { rows: '12', 'aria-label': '지문', placeholder: '읽을 글을 붙여 넣어요', value: text });
      popup('✏️ 지문 넣기', [marks.length ? h('p', { class: 'st-no' }, '글을 바꾸면 지금까지 한 표시 ' + marks.length + '개가 지워져요.') : null, ta].filter(Boolean), [{ label: '취소' }, { label: '저장', main: true, run: () => { if (!ta.value.trim()) { ta.focus(); return false; } if (lines(ta.value) !== text) api.setText(ta.value, true); return true; } }]);
    }
    const at = (e) => { const n = document.elementFromPoint(e.clientX, e.clientY); const w = n && n.closest && n.closest('.tx-w'); return w && page.contains(w) ? +w.dataset.i : null; };
    let drag = null;
    const preview = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); spans.forEach((n, i) => n.classList.toggle('sel', a != null && i >= lo && i <= hi)); };
    page.addEventListener('pointerdown', (e) => { if (e.button || drag) return; const i = at(e); if (i == null) return; drag = { id: e.pointerId, from: i, to: i, moved: false }; if (e.pointerType === 'mouse') e.preventDefault(); });
    window.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const i = at(e); if (i != null && i !== drag.to) { drag.to = i; drag.moved = true; preview(drag.from, i); } });
    window.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) { drag = null; preview(first, first); } });
    window.addEventListener('pointerup', (e) => {
      if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
      if (d.moved) { add(d.from, d.to); return; }
      if (first != null) { add(first, d.from); return; }
      const m = marks.find((x) => d.from >= x.from && d.from <= x.to);
      if (m && pen >= 0) { setTimeout(() => memo(m), 0); return; }
      if (m) { marks = marks.filter((x) => x !== m); store(); draw(); return; }
      if (pen < 0) return;
      first = d.from; preview(first, first); say();
    });
    function say() { tip.textContent = first != null ? '끝 낱말을 눌러요. 같은 낱말을 한 번 더 누르면 그 낱말만 표시돼요.' : pen < 0 ? '지울 표시를 눌러요.' : '표시할 곳을 옆으로 그어요. 여러 줄은 첫 낱말과 끝 낱말을 차례로 눌러요. 표시한 곳을 누르면 메모를 쓸 수 있어요.'; }
    function draw() {
      bar.textContent = '';
      pens.concat([{ name: '지우개' }]).forEach((p, k) => { const i = k < pens.length ? k : -1; bar.append(h('button', { type: 'button', class: 'st-btn tx-pen', 'aria-pressed': String(pen === i), onclick: () => { pen = i; first = null; draw(); } }, i < 0 ? '🧽' : h('i', { style: 'background:' + p.color }), ' ' + p.name)); });
      page.textContent = ''; spans = []; words = [];
      if (!text.trim()) { page.append(h('div', { class: 'st-empty' }, '아직 읽을 글이 없어요.' + (o.edit ? ' ✏️ 지문 넣기를 눌러 붙여 넣어 주세요.' : ''))); notes.textContent = ''; tip.textContent = ''; return; }
      const of = []; marks.forEach((m) => { for (let i = m.from; i <= m.to; i++) of[i] = m; });
      text.split('\n').forEach((para) => {
        if (!para.trim()) return;
        const p = h('p'); (para.match(/\S+/g) || []).forEach((w, k) => {
          const i = words.length, m = of[i], prev = of[i - 1]; words.push(w);
          if (k) { const sp = h('span', {}, ' '); if (m && m === prev) sp.style.background = mix(m); p.append(sp); }
          const n = h('span', { class: 'tx-w', 'data-i': String(i) }, w); if (m) { n.style.background = mix(m); n.classList.add('on'); if (m.memo && m.to === i) n.append(h('sup', { 'aria-label': '메모 있음' }, '💬')); }
          spans.push(n); p.append(n);
        }); page.append(p);
      });
      notes.textContent = '';
      if (marks.length) notes.append(h('div', { class: 'st-title' }, '표시한 곳 ' + marks.length), ...pens.map((p, i) => { const ms = marks.filter((m) => m.pen === i).sort((a, b) => a.from - b.from); return ms.length ? h('div', { class: 'tx-group' }, h('b', {}, h('i', { style: 'background:' + p.color }), ' ' + p.name), h('ul', {}, ms.map((m) => h('li', {}, h('button', { type: 'button', onclick: () => memo(m) }, h('span', {}, quote(m)), m.memo ? h('small', {}, '💬 ' + m.memo) : h('small', { class: 'st-dim' }, '메모 쓰기')))))) : null; }).filter(Boolean));
      say();
    }
    const mix = (m) => 'color-mix(in srgb, ' + pens[m.pen].color + ' 55%, transparent)';
    const api = { el: wrap, marks: list, text: () => text, setText(t, mine) { text = lines(t); own = !!mine; marks = []; first = null; store(); draw(); return api; }, clear() { marks = []; store(); draw(); return api; } };
    root.__ideNote = api; draw();
    return api;
  }

  // ───── 쓰고 고쳐 쓰기 ─────
  const CHECKS = ['글의 주제가 한 문장으로 말해지나요?', '문단마다 중심 문장이 있나요?', '앞뒤 문장이 자연스럽게 이어지나요?', '빼도 되는 말, 되풀이한 말이 있나요?', '맞춤법과 띄어쓰기를 살펴봤나요?'];
  function writer(target, opts) {
    const root = box(target, 'app.text.writer');
    if (root.__ideWriter) return root.__ideWriter;
    const o = Object.assign({ key: 'writing', title: '글쓰기', prompt: '', min: 0, max: 0, checks: CHECKS, rows: 10 }, opts || {});
    const keep = saved('Text', o.key), z = Object.assign({ first: '', second: '', step: 1, checks: [] }, keep.get({}));
    if (z.step > 1 && !z.first.trim()) z.step = 1;
    let view = z.step, late = null;
    const wrap = h('div', { class: 'ide-study ide-text' }), body = h('div'), msg = h('p', { class: 'st-no', role: 'status', hidden: true });
    const TAB = ['① 처음 쓰기', '② 고쳐 쓰기', '③ 견줘 보기'];
    const tabs = h('div', { class: 'st-tabs', role: 'tablist' }, TAB.map((t, i) => h('button', { type: 'button', role: 'tab', class: 'st-btn', onclick: () => { view = i + 1; draw(); } }, t)));
    wrap.append(...[h('div', { class: 'st-title' }, o.title), o.prompt ? h('p', { class: 'tx-quote' }, o.prompt) : null, tabs, msg, body].filter(Boolean)); root.append(wrap);
    const out = () => ({ key: o.key, step: z.step, first: z.first, second: z.second, count: count(z.step > 1 ? z.second : z.first), checks: o.checks.filter((c, i) => z.checks[i]) });
    const store = () => { clearTimeout(late); late = null; const ok = keep.set(z); msg.hidden = ok; msg.textContent = ok ? '' : '이 기기에 저장하지 못했어요. 글을 복사해 다른 곳에 붙여 두세요.'; A.emit('text:saved', out()); };
    const soon = () => { clearTimeout(late); late = setTimeout(store, 400); };
    window.addEventListener('pagehide', () => { if (late) store(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && late) store(); });
    function area(k, label) {
      const info = h('p', { class: 'st-dim tx-count' }), ta = h('textarea', { rows: String(o.rows), 'aria-label': label, placeholder: '여기에 써요', value: z[k] });
      const tell = () => { const c = count(ta.value), short = o.min && c.chars < o.min, long = o.max && c.chars > o.max; info.textContent = ''; info.append(h('b', { class: long ? 'st-no' : short ? '' : o.min ? 'st-ok' : '' }, c.chars + '자'), ' (빈칸 빼고 ' + c.noSpace + '자) · ' + c.sentences + '문장 · ' + c.paragraphs + '문단 · 원고지 약 ' + c.sheets + '장', short ? ' · ' + (o.min - c.chars) + '자 더' : long ? ' · ' + (c.chars - o.max) + '자 넘음' : ''); };
      ta.addEventListener('input', () => { z[k] = ta.value; tell(); soon(); }); tell();
      return [ta, info];
    }
    function draw() {
      if (view > z.step) view = z.step;
      [...tabs.children].forEach((b, i) => { b.setAttribute('aria-selected', String(view === i + 1)); b.disabled = i + 1 > z.step; });
      body.textContent = '';
      if (view === 1) {
        if (z.step === 1) { const [ta, info] = area('first', '처음 글'); body.append(ta, info, h('div', { class: 'st-row' }, h('button', { type: 'button', class: 'st-btn main', onclick: () => { if (!z.first.trim()) { ta.focus(); return; } z.second = z.first; z.step = 2; view = 2; store(); draw(); } }, '다 썼어요 → 고쳐 쓰기'))); }
        else body.append(h('div', { class: 'tx-page tx-plain' }, z.first), h('p', { class: 'st-dim' }, '처음 쓴 글은 그대로 남겨 두었어요.'));
      } else if (view === 2) {
        const [ta, info] = area('second', '고친 글');
        body.append(h('details', { class: 'tx-checks', open: true }, h('summary', {}, '고쳐 쓰기 점검'), o.checks.map((c, i) => { const k = h('input', { type: 'checkbox', checked: !!z.checks[i], onchange: () => { z.checks[i] = k.checked; store(); } }); return h('label', {}, k, h('span', {}, c)); })), ta, info,
          h('div', { class: 'st-row' }, h('button', { type: 'button', class: 'st-btn main', onclick: () => { z.step = 3; view = 3; store(); A.emit('text:done', out()); draw(); } }, '다 고쳤어요 → 견줘 보기')));
      } else { const c = h('div'); body.append(c); compare(c, z.first, z.second); if (z.first === z.second) body.append(h('p', { class: 'st-dim' }, '아직 달라진 곳이 없어요. ② 고쳐 쓰기에서 고쳐 보세요.')); }
    }
    const api = { el: wrap, value: out, reset() { Object.assign(z, { first: '', second: '', step: 1, checks: [] }); view = 1; store(); draw(); return api; }, setFirst(t) { z.first = lines(t); store(); draw(); return api; } };
    root.__ideWriter = api; draw();
    return api;
  }
  A.text = { annotate, writer, compare, diff: compareText, count };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-text .tx-pens { margin: 8px 0 4px; } .ide-text .tx-pen { padding: 6px 10px; } .ide-text i { display: inline-block; width: 14px; height: 14px; border-radius: 4px; vertical-align: -2px; }
.ide-text .tx-page { padding: 14px; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); background: var(--st-face); font-size: 1.08em; line-height: 2; }
.ide-text .tx-page p { margin: 0 0 .8em; text-indent: 1em; } .ide-text .tx-page p:last-child { margin: 0; } .ide-text .tx-plain { white-space: pre-wrap; line-height: 1.8; overflow-wrap: anywhere; }
.ide-text .tx-w { cursor: pointer; padding: 3px 0; overflow-wrap: anywhere; touch-action: pan-y; user-select: none; -webkit-user-select: none; text-indent: 0; } .ide-text .tx-page { touch-action: pan-y; }
.ide-text .tx-w.sel { outline: 2px solid var(--st-main); outline-offset: 0; border-radius: 3px; } .ide-text .tx-w sup { font-size: .6em; }
.ide-text .tx-notes { margin-top: 12px; } .ide-text .tx-group { margin-top: 8px; } .ide-text .tx-group ul { list-style: none; margin: 4px 0; padding: 0; }
.ide-text .tx-group li button { display: block; width: 100%; min-height: 44px; padding: 6px 8px; text-align: left; border: 0; border-bottom: 1px solid var(--st-line); border-radius: 0; background: none; color: inherit; font: inherit; cursor: pointer; } .ide-text .tx-group small { display: block; }
.ide-text .tx-quote, .ide-study-dlg .tx-quote { margin: 8px 0; padding: 8px 12px; border-left: 4px solid var(--st-main); background: var(--st-soft); white-space: pre-wrap; overflow-wrap: anywhere; }
.ide-text .tx-count { margin: 4px 0 8px; } .ide-text .tx-checks { margin: 0 0 10px; padding: 8px 12px; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); } .ide-text .tx-checks summary { min-height: 32px; font-weight: 700; cursor: pointer; } .ide-text .tx-checks label { display: flex; gap: 10px; align-items: center; min-height: 40px; } .ide-text .tx-checks input { width: 20px; height: 20px; min-height: 0; flex: none; }
.ide-text .tx-diff { padding: 14px; line-height: 2; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); background: var(--st-face); overflow-wrap: anywhere; }
.ide-text ins { text-decoration: underline; text-underline-offset: 4px; background: color-mix(in srgb, #2f9e44 22%, transparent); font-weight: 600; } .ide-text del { color: var(--st-dim); background: color-mix(in srgb, #e03131 14%, transparent); }`;

export default {
  id: 'textWork',
  icon: '📝',
  title: '글 읽고 표시하기·고쳐쓰기',
  desc: '지문을 형광펜으로 긋고 메모를 달아 표시한 곳만 모아 보고, 처음 쓴 글과 고친 글을 견줘 무엇을 더하고 뺐는지 색으로 보여 줍니다. 글자 수·문장 수·원고지 장수도 셉니다. 국어뿐 아니라 사회 자료·영어 지문에도 씁니다.',
  keywords: ['고쳐쓰기', '고쳐 쓰기', '퇴고', '지문에', '지문을', '형광펜', '글자 수 세', '글자수 세', '원고지', '중심 문장', '초고', '독서 감상문', '논설문', '설명문', '국어 시간', '국어 수업',
    { all: [['지문', '본문', '읽기 자료'], ['밑줄', '표시', '메모']] }],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['text:marks', 'text:saved', 'text:done'], states: [] },
  guide: `- 📝 글 읽고 표시하기·고쳐쓰기: 글자 고르기(Selection)·형광펜·글 비교를 직접 짜지 말고 app.text 를 쓰세요.
  · 지문에 표시: const r = app.text.annotate('#칸', { key: 'text1', title: '지문 제목', text: '문단은 줄바꿈으로 …', pens: ['중심 문장', '근거', '모르는 낱말'], edit: false(선생님이 지문을 붙여 넣는 화면만 true) }) → 형광펜 고르기·긋기·메모·지우개·표시한 곳 모아 보기까지 나오고 저장됩니다. r.marks() → [{ pen, text, memo }]. 이벤트 app.on('text:marks', e => …) e = { key, marks }. 지문은 저작권이 있는 작품을 통째로 넣지 말고, 요청에 글이 없으면 짧은 예시 글을 직접 지어 넣으세요.
  · 쓰고 고쳐 쓰기: const w = app.text.writer('#칸', { key: 'essay', title: '주장하는 글', prompt: '무엇에 대해 쓰는지', min: 300, max: 800, checks: ['고쳐 쓰기 점검 질문', …](안 주면 기본 5개) }) → ① 처음 쓰기 ② 점검표 보며 고쳐 쓰기 ③ 견줘 보기(더한 말·뺀 말). w.value() → { first, second, step, count: { chars, noSpace, words, sentences, paragraphs, sheets }, checks }. 이벤트 'text:saved'(쓰는 동안 저절로 저장)·'text:done'(다 고쳤을 때 — 📋 칠판에 내기·🖨 인쇄에 쓰기).
  · 두 글 견주기만: app.text.compare('#칸', 앞글, 뒷글), 값만 app.text.diff(앞, 뒤) → [{ text, state: 'same'|'added'|'removed' }], 글자 수만 app.text.count(글). 맞춤법 검사는 들어 있지 않습니다(필요하면 💬 AI 채팅).`,
};
