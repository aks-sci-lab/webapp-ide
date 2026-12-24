// 🃏 낱말 카드·퀴즈 모듈: app.cards
// 앞면·뒷면 두 열짜리 표(엑셀에서 복사) 하나로 카드 넘기기·고르기·짝 맞추기·적기를 하고, 틀린 것만 다시 푼다.
// 영어 단어, 국어 어휘, 사회 용어, 수학 공식처럼 "짝"이 있는 것이면 어느 과목이든 쓴다. AI·인터넷 없이 된다.
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.cards) return;
` + STUDY_KIT + String.raw`
  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const card = (c) => Array.isArray(c) ? { q: clean(c[0]), a: clean(c[1]) } : { q: clean(c && c.q), a: clean(c && c.a) };
  const idOf = (c) => c.q + '\u0001' + c.a;

  // 붙여 넣은 글 → 카드. 한 줄에 하나, 앞뒤는 탭 · " : " · " - " · "=" · 쉼표 가운데 줄마다 먼저 맞는 것으로 나눈다
  function parse(text) {
    const cards = [], skipped = [], seen = new Set();
    String(text || '').split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const m = /^([^\t]+)\t+([^\t]+)/.exec(line) || /^(.+?)\s*[:=：]\s*(.+)$/.exec(line) || /^(.+?)\s+[-–—]\s+(.+)$/.exec(line) || /^([^,]+),\s*(.+)$/.exec(line);
      const c = m ? card([m[1], m[2]]) : null;
      if (!c || !c.q || !c.a) { skipped.push({ line: i + 1, text: line.trim() }); return; }
      // 표의 머리글 줄은 카드가 아니다
      if (!cards.length && /^(단어|낱말|영어|용어|앞면|문제|질문|word|term|front|question)$/i.test(c.q) && /^(뜻|의미|풀이|설명|뒷면|답|정답|우리말|한국어|meaning|definition|back|answer)$/i.test(c.a)) return;
      if (seen.has(idOf(c))) return;
      seen.add(idOf(c)); cards.push(c);
    });
    return { cards, skipped };
  }

  // 적은 답 맞는지: 띄어쓰기·대소문자·문장 부호는 봐주고, 답에 / 나 ; 또는 쉼표가 있으면 그 가운데 하나만 맞아도 된다. 괄호 안은 없어도 된다
  // 숫자의 빼기표·소수점은 뜻이 달라지므로 남긴다 (-3 과 3, 1.5 와 15)
  const norm = (v) => clean(v).normalize('NFC').toLowerCase().replace(/−/g, '-').replace(/(\d),(?=\d{3})/g, '$1').replace(/[.-](?!\d)/g, '').replace(/[\s,!?·~'"“”‘’()\[\]]/g, '');
  function check(input, answer) {
    const got = norm(input);
    if (!got) return false;
    const full = clean(answer);
    // 1/2 같은 분수·1,000 같은 수는 나누지 않는다
    const parts = full.split(/[\/;,]/);
    const forms = parts.every((p) => /^[\s\d.+-]*$/.test(p)) ? [full] : [full, ...parts];
    return forms.flatMap((f) => [f, f.replace(/\([^)]*\)/g, '')]).some((f) => norm(f) === got);
  }

  // 고르기 문제: 같은 답을 가진 카드는 보기로 나오지 않는다 (정답이 둘이 되지 않게)
  function quiz(cards, o) {
    o = o || {};
    const list = (cards || []).map(card).filter((c) => c.q && c.a);
    const flip = o.ask === 'a';
    const face = (c) => flip ? c.a : c.q, back = (c) => flip ? c.q : c.a;
    return shuffle(list).slice(0, o.count || list.length).map((c) => {
      const right = back(c), used = new Set([norm(right)]), wrong = [];
      // 같은 앞면에 뜻이 여럿이면(배: 과일/탈것) 다른 뜻도 정답이므로 보기에서 뺀다
      list.forEach((x) => { if (norm(face(x)) === norm(face(c))) used.add(norm(back(x))); });
      for (const x of shuffle(list)) {
        if (wrong.length >= (o.choices || 4) - 1) break;
        if (used.has(norm(back(x)))) continue;
        used.add(norm(back(x))); wrong.push(back(x));
      }
      return { card: c, question: face(c), answer: right, choices: shuffle([right, ...wrong]) };
    });
  }

  const MODES = { flip: '🃏 넘기기', choice: '🔘 고르기', match: '🧩 짝 맞추기', write: '✍️ 적기' };

  function mount(target, opts) {
    const root = box(target, 'app.cards.mount');
    if (root.__ideCards) return root.__ideCards;
    const o = Object.assign({ key: 'cards', title: '낱말 카드', cards: [], edit: true, modes: Object.keys(MODES), count: 10, choices: 4, front: '앞면', back: '뒷면' }, opts || {});
    const modes = o.modes.filter((m) => MODES[m]);
    const deck = saved('Cards', o.key), miss = saved('Cards', o.key + ':wrong');
    let cards = ((o.edit && deck.get(null)) || o.cards).map(card).filter((c) => c.q && c.a);
    let wrong = new Set(miss.get([]));
    let mode = modes[0] || 'flip', ask = 'q', only = false, run = null;
    const wrongCards = () => cards.filter((c) => wrong.has(idOf(c)));
    const mark = (c, ok) => { if (ok) wrong.delete(idOf(c)); else wrong.add(idOf(c)); miss.set([...wrong]); };
    const face = (c) => ask === 'a' ? c.a : c.q, back = (c) => ask === 'a' ? c.q : c.a;

    const wrap = h('div', { class: 'ide-study ide-cards' });
    root.append(wrap);

    function start(m, onlyWrong) {
      if (m && MODES[m]) mode = m;
      only = !!onlyWrong && wrongCards().length > 0;
      const pool = only ? wrongCards() : cards;
      // 짝 맞추기는 한 판에 6짝까지 (휴대폰에서 스크롤 없이), 같은 글이 두 번 나오면 짝이 애매하니 하나만
      if (mode === 'match') {
        const qs = new Set(), as = new Set();
        const pairs = shuffle(pool).filter((c) => { if (qs.has(norm(c.q)) || as.has(norm(c.a))) return false; qs.add(norm(c.q)); as.add(norm(c.a)); return true; }).slice(0, 6);
        run = { pairs, left: shuffle(pairs), right: shuffle(pairs), done: new Set(), missed: new Set(), pick: null, total: pairs.length };
      } else if (mode === 'choice') {
        const pickIds = new Set(shuffle(pool).slice(0, o.count).map(idOf));
        run = { list: quiz(cards, { ask, choices: o.choices }).filter((x) => pickIds.has(idOf(x.card))), at: 0, right: 0, wrong: [] };
      } else run = { list: shuffle(pool).slice(0, mode === 'flip' ? pool.length : o.count), at: 0, right: 0, wrong: [] };
      draw();
    }
    function answer(c, ok, input) {
      mark(c, ok);
      if (ok) run.right++; else run.wrong.push(c);
      A.emit('cards:answer', { key: o.key, mode, q: c.q, a: c.a, input: input == null ? '' : input, ok });
    }
    function finish() {
      const res = { key: o.key, mode, total: run.total || run.list.length, right: run.right || 0, wrong: (run.wrong || []).map((c) => ({ q: c.q, a: c.a })) };
      run.result = res;
      A.emit('cards:done', res);
      draw();
    }
    const next = () => { run.at++; run.shown = null; if (run.at >= run.list.length) finish(); else draw(); };

    function drawFlip() {
      const c = run.list[run.at];
      const el = h('button', { type: 'button', class: 'cd-card', 'aria-label': '카드 뒤집기', onclick: () => { run.shown = !run.shown; draw('card'); } },
        h('small', {}, (run.shown ? (ask === 'a' ? o.front : o.back) : (ask === 'a' ? o.back : o.front))), h('span', {}, run.shown ? back(c) : face(c)), h('small', {}, run.shown ? '' : '눌러서 뒤집기'));
      const say = (ok) => { answer(c, ok); next(); };
      // 옆으로 밀기: 오른쪽 = 알아요, 왼쪽 = 다시 볼래요
      let x0 = null, y0 = 0;
      el.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; });
      el.addEventListener('pointerup', (e) => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) { el.style.pointerEvents = 'none'; say(dx > 0); } });
      el.addEventListener('pointercancel', () => { x0 = null; });
      return [el, h('div', { class: 'st-row cd-two' }, h('button', { type: 'button', class: 'st-btn', onclick: () => say(false) }, '↺ 다시 볼래요'), h('button', { type: 'button', class: 'st-btn main', onclick: () => say(true) }, '✓ 알아요'))];
    }
    function verdict(ok, right) {
      return h('div', { class: 'st-row cd-verdict', role: 'status' }, h('span', { class: 'st-grow ' + (ok ? 'st-ok' : 'st-no') }, ok ? '⭕ 맞았어요' : '❌ 정답은 “' + right + '”'),
        h('button', { type: 'button', class: 'st-btn main', 'data-next': true, onclick: next }, run.at + 1 >= run.list.length ? '결과 보기' : '다음'));
    }
    function drawChoice() {
      const q = run.list[run.at], done = run.shown;
      return [h('div', { class: 'cd-q' }, q.question), h('div', { class: 'cd-choices' }, q.choices.map((c) => h('button', {
        type: 'button', class: 'st-btn cd-choice' + (done ? (c === q.answer ? ' right' : c === done.input ? ' wrong' : '') : ''), disabled: !!done,
        onclick: () => { const ok = c === q.answer; run.shown = { input: c, ok }; answer(q.card, ok, c); draw('next'); },
      }, c))), done && verdict(done.ok, q.answer)];
    }
    function drawWrite() {
      const c = run.list[run.at], done = run.shown;
      const input = h('input', { type: 'text', class: 'st-grow', 'aria-label': '답 적기', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '답을 적어 보세요', value: done ? done.input : '', disabled: !!done });
      const form = h('form', { class: 'st-row', onsubmit: (e) => { e.preventDefault(); if (done || !input.value.trim()) return; const ok = check(input.value, back(c)); run.shown = { input: input.value, ok }; answer(c, ok, input.value); draw('next'); } }, input,
        h('button', { type: 'submit', class: 'st-btn main', hidden: !!done }, '확인'),
        h('button', { type: 'button', class: 'st-btn', hidden: !!done, onclick: () => { run.shown = { input: '', ok: false }; answer(c, false, ''); draw('next'); } }, '모르겠어요'));
      return [h('div', { class: 'cd-q' }, face(c)), form, done && verdict(done.ok, back(c))];
    }
    // 짝 맞추기: 왼쪽을 끌어 오른쪽에 놓거나, 하나씩 눌러 잇는다
    function join(a, b) {
      if (!a || !b || a.side === b.side) { run.pick = b || null; draw(); return; }
      const l = a.side === 'l' ? a.c : b.c, r = a.side === 'l' ? b.c : a.c, ok = l === r;
      run.pick = null;
      if (ok) { run.done.add(l); mark(l, !run.missed.has(l)); } else { run.missed.add(l); run.missed.add(r); mark(l, false); mark(r, false); run.shake = [l, r]; }
      A.emit('cards:answer', { key: o.key, mode, q: l.q, a: l.a, input: r.a, ok });
      if (run.done.size === run.total) { run.right = run.total - run.missed.size; run.wrong = [...run.missed]; finish(); return; }
      draw(); run.shake = null;
    }
    const pieceOf = (n) => { const p = n && n.closest && n.closest('.cd-piece'); if (!p || !wrap.contains(p) || p.disabled) return null; const side = p.dataset.side; return { side, c: (side === 'l' ? run.left : run.right)[+p.dataset.i] }; };
    function drawMatch() {
      const piece = (c, i, side) => h('button', { type: 'button', class: 'st-btn cd-piece' + (run.shake && run.shake[side === 'l' ? 0 : 1] === c ? ' shake' : ''), 'data-side': side, 'data-i': String(i), disabled: run.done.has(c),
        'aria-pressed': run.pick && run.pick.side === side && run.pick.c === c ? 'true' : 'false', onclick: () => { const me = { side, c }; if (run.pick && run.pick.side === side && run.pick.c === c) { run.pick = null; draw(); } else if (run.pick) join(run.pick, me); else { run.pick = me; draw(); } } }, side === 'l' ? c.q : c.a);
      return [h('p', { class: 'st-dim' }, '짝이 되는 카드에 끌어다 놓거나, 두 장을 차례로 눌러요.'),
        h('div', { class: 'cd-match' }, h('div', {}, run.left.map((c, i) => piece(c, i, 'l'))), h('div', {}, run.right.map((c, i) => piece(c, i, 'r'))))];
    }
    dragger(wrap, { item: '.cd-piece', can: (n) => !n.disabled, drop: (item, to) => { const a = pieceOf(item), b = pieceOf(to); if (a && b && a.side !== b.side) join(a, b); },
      over: (to, item) => { wrap.querySelectorAll('.cd-over').forEach((x) => x.classList.remove('cd-over')); const b = pieceOf(to), a = pieceOf(item); if (a && b && a.side !== b.side) to.closest('.cd-piece').classList.add('cd-over'); } });

    function drawResult() {
      const r = run.result;
      return [h('div', { class: 'cd-result', role: 'status' }, h('b', {}, r.right + ' / ' + r.total), h('span', {}, r.right === r.total ? '모두 맞았어요!' : '틀린 것만 다시 해 볼까요?')),
        r.wrong.length ? h('ul', { class: 'cd-wrong' }, r.wrong.map((c) => h('li', {}, h('b', {}, c.q), ' ', c.a))) : null,
        h('div', { class: 'st-row' }, wrongCards().length ? h('button', { type: 'button', class: 'st-btn main', onclick: () => start(mode, true) }, '📒 틀린 것만 다시 (' + wrongCards().length + ')') : null,
          h('button', { type: 'button', class: 'st-btn', onclick: () => start(mode) }, '처음부터 다시'))];
    }

    function editor() {
      const ta = h('textarea', { rows: '10', 'aria-label': '카드 목록', placeholder: 'apple\t사과\nbook : 책', value: cards.map((c) => c.q + '\t' + c.a).join('\n') });
      const info = h('p', { class: 'st-dim', role: 'status' });
      const look = () => { const p = parse(ta.value); info.textContent = '카드 ' + p.cards.length + '장' + (p.skipped.length ? ' · 앞뒤를 나누지 못한 줄 ' + p.skipped.length + '개 (' + p.skipped.slice(0, 3).map((x) => x.line + '번째 “' + x.text.slice(0, 12) + '”').join(', ') + ')' : ''); return p; };
      ta.addEventListener('input', look); look();
      popup('✏️ 카드 고치기', [h('p', { class: 'st-dim' }, '엑셀에서 두 열(' + o.front + ' · ' + o.back + ')을 복사해 붙여 넣거나, 한 줄에 하나씩 “' + o.front + ' : ' + o.back + '”로 적어요.'), ta, info],
        [{ label: '취소' }, { label: '저장', main: true, run: () => { const p = look(); if (!p.cards.length) { info.textContent = '카드가 한 장도 없어요. 한 줄에 “' + o.front + ' : ' + o.back + '”로 적어 주세요.'; return false; } setCards(p.cards); return true; } }]);
    }
    function setCards(list) {
      cards = (list || []).map(card).filter((c) => c.q && c.a);
      if (o.edit) deck.set(cards);
      const now = new Set(cards.map(idOf)); wrong = new Set([...wrong].filter((x) => now.has(x))); miss.set([...wrong]);
      A.emit('cards:changed', { key: o.key, cards: cards.slice() });
      start(mode);
    }

    function draw(focus) {
      wrap.textContent = '';
      const n = wrongCards().length;
      wrap.append(h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, o.title, ' ', h('small', { class: 'st-dim' }, cards.length + '장')),
        o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: editor }, '✏️ 카드 고치기') : null));
      if (!cards.length) { wrap.append(h('div', { class: 'st-empty' }, o.edit ? '아직 카드가 없어요. ✏️ 카드 고치기를 눌러 두 열짜리 표를 붙여 넣어 보세요.' : '아직 카드가 없어요.')); return; }
      if (modes.length > 1) wrap.append(h('div', { class: 'st-tabs', role: 'tablist' }, modes.map((m) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'aria-selected': m === mode ? 'true' : 'false', onclick: () => start(m, only) }, MODES[m]))));
      wrap.append(h('div', { class: 'st-row cd-bar' }, h('span', { class: 'st-dim st-grow' }, run.result ? '' : mode === 'match' ? run.done.size + ' / ' + run.total + ' 짝' : (run.at + 1) + ' / ' + run.list.length, only ? ' · 틀린 것만' : ''),
        mode !== 'match' ? h('button', { type: 'button', class: 'st-btn', title: '묻는 쪽 바꾸기', onclick: () => { ask = ask === 'q' ? 'a' : 'q'; start(mode, only); } }, '⇄ ' + (ask === 'q' ? o.front + '→' + o.back : o.back + '→' + o.front)) : null,
        n && !only && !run.result ? h('button', { type: 'button', class: 'st-btn', onclick: () => start(mode, true) }, '📒 틀린 것 ' + n) : null,
        only && !run.result ? h('button', { type: 'button', class: 'st-btn', onclick: () => start(mode) }, '전체 보기') : null));
      wrap.append(h('div', { class: 'cd-stage' }, (run.result ? drawResult() : { flip: drawFlip, choice: drawChoice, write: drawWrite, match: drawMatch }[mode]()).filter(Boolean)));
      const f = focus === 'next' ? wrap.querySelector('[data-next]') : focus === 'card' ? wrap.querySelector('.cd-card') : null;
      if (f) f.focus({ preventScroll: true });
    }
    const api = { el: wrap, cards: () => cards.map((c) => ({ q: c.q, a: c.a })), setCards, start, edit: editor, wrong: () => wrongCards().map((c) => ({ q: c.q, a: c.a })), clearWrong() { wrong = new Set(); miss.set([]); start(mode); } };
    root.__ideCards = api;
    start(mode);
    return api;
  }

  A.cards = { mount, parse, check, quiz };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-cards .cd-card { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 190px; padding: 18px; border: 1px solid var(--st-line); border-radius: calc(var(--radius, 10px) + 6px); background: var(--st-face); color: inherit; font: inherit; cursor: pointer; touch-action: pan-y; user-select: none; -webkit-user-select: none; box-shadow: 0 3px 10px rgba(0,0,0,.08); }
.ide-cards .cd-card span { font-size: 1.9em; font-weight: 700; overflow-wrap: anywhere; text-align: center; line-height: 1.3; }
.ide-cards .cd-card small { color: var(--st-dim); min-height: 1.3em; }
.ide-cards .cd-two { margin-top: 10px; } .ide-cards .cd-two .st-btn { flex: 1; min-height: 52px; }
.ide-cards .cd-bar { margin-bottom: 8px; }
.ide-cards .cd-q { padding: 22px 12px; margin-bottom: 10px; text-align: center; font-size: 1.6em; font-weight: 700; line-height: 1.35; overflow-wrap: anywhere; background: var(--st-soft); border-radius: var(--radius, 10px); }
.ide-cards .cd-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 8px; }
.ide-cards .cd-choice { min-height: 52px; overflow-wrap: anywhere; }
.ide-cards .cd-choice.right { opacity: 1; border-color: var(--st-ok); color: var(--st-ok); box-shadow: inset 0 0 0 1px var(--st-ok); }
.ide-cards .cd-choice.wrong { opacity: 1; border-color: var(--st-no); color: var(--st-no); text-decoration: line-through; }
.ide-cards .cd-verdict { margin-top: 10px; }
.ide-cards .cd-match { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 6px; }
.ide-cards .cd-match > div { display: grid; gap: 8px; align-content: start; grid-auto-rows: 1fr; min-width: 0; }
.ide-cards .cd-piece { min-height: 54px; width: 100%; overflow-wrap: anywhere; touch-action: none; user-select: none; -webkit-user-select: none; }
.ide-cards .cd-piece:disabled { opacity: .3; }
.ide-cards .cd-over { background: color-mix(in srgb, var(--st-main) 16%, var(--st-face)); border-color: var(--st-main); }
.ide-cards .shake { border-color: var(--st-no); animation: cd-shake .3s; }
@keyframes cd-shake { 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
.ide-cards .cd-result { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 18px; background: var(--st-soft); border-radius: var(--radius, 10px); }
.ide-cards .cd-result b { font-size: 2.2em; line-height: 1.1; font-variant-numeric: tabular-nums; }
.ide-cards .cd-wrong { margin: 10px 0; padding: 0; list-style: none; } .ide-cards .cd-wrong li { padding: 8px 4px; border-bottom: 1px solid var(--st-line); overflow-wrap: anywhere; }`;

export default {
  id: 'studyCards',
  icon: '🃏',
  title: '낱말 카드·퀴즈',
  desc: '두 열짜리 표(낱말과 뜻, 용어와 풀이)를 붙여 넣으면 카드 넘기기·고르기·짝 맞추기·적기가 되고, 틀린 것만 모아 다시 풉니다. 영어 단어, 국어 어휘, 사회 용어, 수학 공식 어디에나 쓰며 AI·인터넷이 필요 없습니다.',
  keywords: ['낱말 카드', '단어 카드', '단어장', '낱말장', '플래시카드', '플래시 카드', 'flashcard', '짝 맞추기', '짝맞추기', '단어 퀴즈', '낱말 퀴즈', '어휘 퀴즈', '용어 퀴즈', '단어 시험', '영단어',
    { all: [['단어', '낱말', '어휘', '용어'], ['외우', '외워', '암기', '뜻 맞', '뜻을 맞']] }],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['cards:answer', 'cards:done', 'cards:changed'], states: [] },
  guide: `- 🃏 낱말 카드·퀴즈: 카드 뒤집기·보기 섞기·짝 맞추기·오답 모으기를 직접 짜지 말고 app.cards 를 쓰세요. app.cards.mount('#칸', { key: 'unit1', title: '1단원 낱말', cards: [{ q: 'apple', a: '사과' }, …], front: '영어', back: '뜻', edit: true, modes: ['flip','choice','match','write'], count: 10 }) 한 줄이면 넘기기(옆으로 밀기)·고르기·짝 맞추기(끌어 놓기)·적기 탭, 틀린 것만 다시, 결과, 저장이 다 나옵니다. key 는 묶음마다 다르게(영어 소문자). 학생 화면은 edit: false (카드 고치기 단추 숨김, 늘 cards 로 넘긴 것을 씀), 선생님이 붙여 넣어 고치는 화면은 edit: true (고친 카드는 그 기기에 저장되어 cards 보다 먼저 쓰임). 카드 내용은 요청에 있는 것을 쓰고, 없으면 과목에 맞는 예시 8개 이상을 넣으세요. 돌려주는 값 c: c.cards()·c.setCards(목록)·c.start('choice', true=틀린 것만)·c.wrong()·c.clearWrong(). 같은 칸에 다시 부르면 처음 것이 돌아오므로 묶음을 바꿀 때는 c.setCards. 이벤트: app.on('cards:done', e => …) e = { key, mode, total, right, wrong: [{q,a}] } (점수 기록·📋 칠판에 내기에 쓰기), 'cards:answer' e = { key, mode, q, a, input, ok }. 화면 없이: app.cards.parse('붙여 넣은 표 글') → { cards, skipped }, app.cards.check('적은 답', '사과/능금') → 띄어쓰기·대소문자를 봐주고 채점, app.cards.quiz(cards, { count, choices }) → [{ question, answer, choices }].`,
};
