// 🤖 정보 모듈: app.code — 블록을 끌어 로봇 움직이기 · 정렬 과정 눈으로 보기 · 이진수 카드
// 학생이 만든 것은 정해진 블록 모양의 자료일 뿐이고, 글을 코드로 실행하지 않는다(eval 없음).
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.code) return;
` + STUDY_KIT + String.raw`
  // 숫자 뒤의 조사: 읽는 소리에 받침이 있는지로 고른다 (3을, 5를)
  const jo = (v, a, b) => v + (/[013678]$/.test(String(v)) ? a : b);
  // ───── 블록 로봇 ─────
  // 지도 글자: # 벽 · 빈 칸 . · 별 * · 도착 G · 출발 > < ^ v (보는 쪽)
  const LEVELS = [
    { name: '앞으로', map: ['.....', '>..G.', '.....'], best: 3, tip: '앞으로 블록을 이어 붙여 깃발까지 가요.' },
    { name: '모퉁이 돌기', map: ['>..#', '##.#', '##.G'], best: 7, tip: '돌기는 제자리에서 몸만 돌려요.' },
    { name: '되풀이', map: ['........', '>......G', '........'], best: 2, tip: '반복 블록 안에 앞으로를 넣어 보세요.' },
    { name: '계단', map: ['>.###', '#..##', '##..#', '###.G'], best: 6, tip: '똑같이 되풀이되는 움직임을 찾아보세요.' },
    { name: '한 바퀴', map: ['>..*', 'G##.', '.##.', '*..*'], best: 4, tip: '앞이 막혔을 때만 돌게 해 보세요. 별도 모두 모아요.' },
    { name: '스스로 길 찾기', map: ['######', '##...#', '##.#.#', '>..#.G'], best: 6, tip: '갈림을 보고 스스로 도는 로봇을 만들어요.' },
  ];
  const DIR = '^>v<', STEP = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const BLOCK = { go: ['⬆️ 앞으로'], left: ['↩️ 왼쪽으로 돌기'], right: ['↪️ 오른쪽으로 돌기'], repeat: ['🔁 반복', true], until: ['🏁 도착할 때까지 반복', true], if: ['❓ 만약', true] };
  const COND = { blocked: '앞이 막혔으면', front: '앞이 비었으면', left: '왼쪽이 비었으면', right: '오른쪽이 비었으면' };
  function readMap(rows) {
    const g = rows.map((r) => [...r]), W = Math.max(...g.map((r) => r.length)), m = { rows: g.length, cols: W, wall: new Set(), star: new Set(), start: [0, 0, 1], goal: null };
    g.forEach((r, y) => { for (let x = 0; x < W; x++) { const c = r[x] || '.', k = y + ',' + x; if (c === '#') m.wall.add(k); else if (c === '*') m.star.add(k); else if (c === 'G') m.goal = k; else if (DIR.includes(c)) m.start = [y, x, DIR.indexOf(c)]; } });
    return m;
  }
  let uid = 0;
  // 쓰기 쉬운 꼴 ↔ 안쪽 꼴: 'go' | { repeat: 3, do: [] } | { until: true, do: [] } | { if: 'blocked', do: [] }
  const inn = (l) => (Array.isArray(l) ? l : []).map((b) => typeof b === 'string' ? (BLOCK[b] && !BLOCK[b][1] ? { id: ++uid, t: b } : null) : b && b.repeat ? { id: ++uid, t: 'repeat', n: Math.max(1, Math.min(20, Math.round(+b.repeat) || 2)), kids: inn(b.do) } : b && b.until ? { id: ++uid, t: 'until', kids: inn(b.do) } : b && b.if ? { id: ++uid, t: 'if', c: COND[b.if] ? b.if : 'blocked', kids: inn(b.do) } : null).filter(Boolean);
  const out = (l) => l.map((b) => b.t === 'repeat' ? { repeat: b.n, do: out(b.kids) } : b.t === 'until' ? { until: true, do: out(b.kids) } : b.t === 'if' ? { if: b.c, do: out(b.kids) } : b.t);
  const countOf = (l) => l.reduce((a, b) => a + 1 + (b.kids ? countOf(b.kids) : 0), 0);
  // 한 걸음씩 내놓는 실행기. 끝나지 않는 반복은 걸음 수로 막는다
  function* run(prog, m, limit) {
    const st = { y: m.start[0], x: m.start[1], d: m.start[2], got: new Set(), steps: 0, state: 'run' }; let work = 0;
    const open = (turn) => { const d = (st.d + turn + 4) % 4, y = st.y + STEP[d][0], x = st.x + STEP[d][1]; return y >= 0 && x >= 0 && y < m.rows && x < m.cols && !m.wall.has(y + ',' + x); };
    const won = () => st.y + ',' + st.x === m.goal && st.got.size === m.star.size, test = (c) => c === 'blocked' ? !open(0) : open(c === 'front' ? 0 : c === 'left' ? -1 : 1);
    function* list(l) {
      for (const b of l) {
        if (++work > limit) { st.state = 'loop'; return; }
        if (b.t === 'go') { if (!open(0)) { st.state = 'crash'; yield { b, st }; return; } st.y += STEP[st.d][0]; st.x += STEP[st.d][1]; const k = st.y + ',' + st.x; if (m.star.has(k)) st.got.add(k); st.steps++; if (won()) st.state = 'win'; yield { b, st }; }
        else if (b.t === 'left' || b.t === 'right') { st.d = (st.d + (b.t === 'left' ? 3 : 1)) % 4; st.steps++; yield { b, st }; }
        else if (b.t === 'if') { const yes = test(b.c); yield { b, st, yes }; if (yes) yield* list(b.kids); }
        else if (b.t === 'repeat') for (let i = 0; i < b.n && st.state === 'run'; i++) { if (++work > limit) st.state = 'loop'; else yield* list(b.kids); }
        else while (st.state === 'run') { if (++work > limit) st.state = 'loop'; else yield* list(b.kids); }
        if (st.state !== 'run') return;
      }
    }
    yield* list(prog);
    if (st.state === 'run') st.state = st.y + ',' + st.x === m.goal ? 'star' : 'short';
    yield { b: null, st };
  }
  const SAY = { win: '🎉 도착했어요!', crash: '💥 벽에 부딪혔어요. 노란 블록을 살펴보세요.', short: '아직 깃발에 닿지 못했어요. 블록을 더 이어 보세요.', star: '깃발에는 왔는데 별을 다 모으지 못했어요.', loop: '끝나지 않고 계속 돌아요. 반복 안의 블록을 살펴보세요.' };
  function robot(target, opts) {
    const root = box(target, 'app.code.robot');
    if (root.__ideRobot) return root.__ideRobot;
    const o = Object.assign({ key: 'robot', title: '', levels: null, blocks: Object.keys(BLOCK), edit: true }, opts || {}), keep = saved('Code', o.key + ':robot'), z = Object.assign({ at: 0, prog: {}, clear: {}, own: null }, keep.get({}));
    const okMap = (l) => l && Array.isArray(l.map) && l.map.length && l.map.join('').includes('G') && /[<>^v]/.test(l.map.join('')), base = (o.levels || LEVELS).filter(okMap), levels = () => base.concat(z.own ? [z.own] : []), store = () => keep.set(z);
    let prog = [], active = null, m, sim = null, timer = 0, pace = 420, view, msg = '', tone = '', cur = null;
    const wrap = h('div', { class: 'ide-study ide-code' }); root.append(wrap);
    const lv = () => levels()[z.at] || levels()[0];
    const rest = () => ({ y: m.start[0], x: m.start[1], d: m.start[2], got: new Set() });
    function open(i) { stop(); z.at = Math.max(0, Math.min(levels().length - 1, i)); m = readMap(lv().map); prog = inn(z.prog[z.at]); active = null; view = rest(); msg = ''; cur = null; store(); draw(); }
    function touch() { z.prog[z.at] = out(prog); store(); stop(); view = rest(); msg = ''; cur = null; draw(); A.emit('code:edit', { key: o.key, level: z.at + 1, blocks: countOf(prog), program: out(prog) }); }
    function find(id, l, up) { for (let i = 0; i < l.length; i++) { if (l[i].id === id) return { list: l, i, b: l[i], up }; const r = l[i].kids && find(id, l[i].kids, l[i]); if (r) return r; } return null; }
    const make = (t) => ({ id: ++uid, t, n: t === 'repeat' ? 3 : undefined, c: t === 'if' ? 'blocked' : undefined, kids: BLOCK[t][1] ? [] : undefined });
    function put(b, list, i) { if (countOf(prog) + 1 > 60) return; list.splice(i == null ? list.length : i, 0, b); if (b.kids) active = b.id; touch(); }
    function stop() { clearTimeout(timer); timer = 0; sim = null; }
    function tick(once) {
      if (!wrap.isConnected) return stop();
      if (!sim) { view = rest(); msg = ''; sim = run(prog, m, 3000); }
      const r = sim.next().value; if (!r) return stop();
      view = { y: r.st.y, x: r.st.x, d: r.st.d, got: new Set(r.st.got) }; cur = r.b ? r.b.id : cur;
      if (r.st.state !== 'run') {
        const ok = r.st.state === 'win', n = countOf(prog); stop(); tone = ok ? 'st-ok' : 'st-no'; msg = SAY[r.st.state];
        if (ok) { const was = z.clear[z.at]; z.clear[z.at] = was ? Math.min(was, n) : n; store(); msg += ' 블록 ' + n + '개로 해냈어요.' + (lv().best && n > lv().best ? ' ' + lv().best + '개로도 할 수 있어요.' : ''); }
        A.emit('code:run', { key: o.key, level: z.at + 1, ok, why: r.st.state, blocks: n, steps: r.st.steps });
      } else { tone = 'st-dim'; msg = r.yes === false ? '조건에 맞지 않아 건너뛰어요.' : ''; if (!once) timer = setTimeout(tick, r.yes === undefined ? pace : pace * 0.6); }
      draw();
    }
    dragger(wrap, { item: '.cl-pal, .cl-block', can: (n, e) => !timer && !e.target.closest('select,input,.cl-x') && (n.classList.contains('cl-pal') || e.pointerType === 'mouse' || !!e.target.closest('.cl-grip')),
      over: (el) => { wrap.querySelectorAll('.cl-here').forEach((x) => x.classList.remove('cl-here')); const l = el && el.closest && el.closest('.cl-list'); if (l && wrap.contains(l)) l.classList.add('cl-here'); },
      drop: (item, el, e) => {
        const old = item.dataset.id ? find(+item.dataset.id, prog) : null, lane = el && el.closest ? el.closest('.cl-list') : null;
        if (!lane || !wrap.contains(lane)) { if (old && !(el && el.closest && el.closest('.cl-prog'))) { old.list.splice(old.i, 1); touch(); } return; }
        if (old && item.contains(lane)) return; // 제 몸 안으로는 못 넣는다
        const host = lane.dataset.of ? find(+lane.dataset.of, prog) : null, list = host ? host.b.kids : prog, rows = [...lane.children].filter((c) => c.classList.contains('cl-block'));
        let i = rows.findIndex((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }); if (i < 0) i = rows.length;
        if (!old) return put(make(item.dataset.t), list, i);
        if (old.list === list && old.i < i) i--; old.list.splice(old.i, 1); list.splice(i, 0, old.b); touch();
      } });
    function board() {
      const v = s('svg', { viewBox: '-1 -1 ' + (m.cols * 40 + 2) + ' ' + (m.rows * 40 + 2), class: 'cl-map', role: 'img', style: 'max-width:' + Math.min(460, m.cols * 64) + 'px', 'aria-label': '로봇 지도. 로봇은 ' + (view.y + 1) + '째 줄 ' + (view.x + 1) + '째 칸, ' + ['위', '오른쪽', '아래', '왼쪽'][view.d] + '을 보고 있어요' });
      for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) { const k = y + ',' + x; v.append(s('rect', { x: x * 40, y: y * 40, width: 40, height: 40, class: m.wall.has(k) ? 'cl-wall' : 'cl-floor' })); if (k === m.goal) v.append(s('path', { d: 'M' + (x * 40 + 12) + ' ' + (y * 40 + 34) + 'v-28l18 8l-18 8', class: 'cl-flag' })); if (m.star.has(k) && !view.got.has(k)) v.append(s('path', { d: Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5, r = i % 2 ? 5 : 12; return (i ? 'L' : 'M') + (x * 40 + 20 + r * Math.sin(a)) + ' ' + (y * 40 + 20 - r * Math.cos(a)); }).join('') + 'Z', class: 'cl-star' })); }
      v.append(s('g', { transform: 'translate(' + (view.x * 40 + 20) + ',' + (view.y * 40 + 20) + ') rotate(' + view.d * 90 + ')', class: 'cl-bot' }, s('rect', { x: -12, y: -9, width: 24, height: 22, rx: 6 }), s('path', { d: 'M-7 -9L0 -18L7 -9Z' }), s('circle', { cx: -5, cy: -2, r: 3, class: 'cl-eye' }), s('circle', { cx: 5, cy: -2, r: 3, class: 'cl-eye' })));
      return v;
    }
    function lane(list, of) {
      return h('div', { class: 'cl-list' + ((of ? active === of.id : !active || !find(active, prog)) ? ' active' : ''), 'data-of': of ? String(of.id) : null }, list.map((b) => {
        const n = b.t === 'repeat' ? h('input', { type: 'number', min: '1', max: '20', value: String(b.n), 'aria-label': '반복 횟수', onchange: (e) => { b.n = Math.max(1, Math.min(20, Math.round(+e.target.value) || 1)); touch(); } }) : null;
        const c = b.t === 'if' ? h('select', { 'aria-label': '조건', onchange: (e) => { b.c = e.target.value; touch(); } }, Object.entries(COND).map(([k, t]) => h('option', { value: k }, t))) : null; if (c) c.value = b.c;
        return h('div', { class: 'cl-block t-' + b.t + (cur === b.id ? ' cur' : ''), 'data-id': String(b.id) }, h('div', { class: 'cl-head', onclick: (e) => { if (b.kids && !e.target.closest('input,select,button')) { active = b.id; draw(); } } }, h('span', { class: 'cl-grip', 'aria-hidden': 'true' }, '≡'), h('span', { class: 'cl-word' }, BLOCK[b.t][0]), n, n ? '번' : null, c, h('button', { type: 'button', class: 'cl-x', 'aria-label': BLOCK[b.t][0] + ' 빼기', onclick: () => { const f = find(b.id, prog); f.list.splice(f.i, 1); touch(); } }, '✕')), b.kids ? lane(b.kids, b) : null);
      }), list.length ? null : h('p', { class: 'st-dim cl-none' }, of ? '이 안에 넣어요' : '블록을 누르거나 여기로 끌어 오세요'));
    }
    function mapEditor() {
      const src = lv().map.map((r) => [...r]); let g = Array.from({ length: Math.max(3, Math.min(8, src.length)) }, (_, y) => Array.from({ length: Math.max(3, Math.min(8, Math.max(...src.map((r) => r.length)))) }, (_, x) => (src[y] || [])[x] || '.')), pen = '#';
      const PEN = { '#': '🧱 벽', '.': '⬜ 빈 칸', '*': '⭐ 별', '>': '🤖 로봇', 'G': '🚩 깃발' }, body = h('div', {}), msg2 = h('p', { class: 'st-dim', role: 'status' });
      const size = (label, get, set) => { const i = h('input', { type: 'number', min: '3', max: '8', value: String(get()), 'aria-label': label, style: 'width:4.5em', onchange: () => { set(Math.max(3, Math.min(8, +i.value || 3))); show(); } }); return h('label', {}, label + ' ', i); };
      function show() {
        body.textContent = ''; body.append(h('div', { class: 'st-row' }, size('가로', () => g[0].length, (n) => { g = g.map((r) => Array.from({ length: n }, (_, x) => r[x] || '.')); }), size('세로', () => g.length, (n) => { g = Array.from({ length: n }, (_, y) => g[y] || g[0].map(() => '.')); })), h('div', { class: 'st-row' }, Object.entries(PEN).map(([c, t]) => h('button', { type: 'button', class: 'st-btn', 'aria-pressed': String(pen === c), onclick: () => { pen = c; show(); } }, t))),
          h('div', { class: 'cl-draw', style: 'grid-template-columns:repeat(' + g[0].length + ',1fr)' }, g.flatMap((r, y) => r.map((c, x) => h('button', { type: 'button', class: c === '#' ? 'wall' : '', 'aria-label': (y + 1) + '째 줄 ' + (x + 1) + '째 칸', onclick: () => { let p = pen; if (p === '>' && DIR.includes(c)) p = DIR[(DIR.indexOf(c) + 1) % 4]; if (p === 'G' || DIR.includes(p)) g = g.map((q) => q.map((k) => (p === 'G' ? k === 'G' : DIR.includes(k)) ? '.' : k)); g[y][x] = p; show(); } }, c === '*' ? '⭐' : c === 'G' ? '🚩' : DIR.includes(c) ? ['⬆️', '➡️', '⬇️', '⬅️'][DIR.indexOf(c)] : '')))));
      }
      show();
      popup('🧱 내 지도 만들기', [h('p', { class: 'st-dim' }, '무엇을 놓을지 고르고 칸을 눌러요. 로봇을 다시 누르면 보는 쪽이 바뀌어요.'), body, msg2], [{ label: '취소' }, { label: '이 지도로 하기', main: true, run: () => { const l = { name: '내 지도', map: g.map((r) => r.join('')), tip: '내가 만든 지도예요.' }; if (!okMap(l)) { msg2.textContent = '로봇과 깃발을 하나씩 놓아 주세요.'; return false; } z.own = l; delete z.prog[base.length]; delete z.clear[base.length]; open(base.length); } }]);
    }
    function draw() {
      const y = wrap.contains(document.activeElement) ? [...wrap.querySelectorAll('button')].indexOf(document.activeElement) : -1; wrap.textContent = '';
      const L = levels(), b = (t, go, more) => h('button', Object.assign({ type: 'button', class: 'st-btn', onclick: go }, more), t);
      if (o.title) wrap.append(h('div', { class: 'st-title' }, o.title));
      wrap.append(h('div', { class: 'st-row cl-levels', role: 'group', 'aria-label': '단계 고르기' }, L.map((l, i) => b((l === z.own ? '내 지도' : String(i + 1)) + (z.clear[i] ? ' ✓' : ''), () => open(i), { 'aria-pressed': String(i === z.at), 'aria-label': (i + 1) + '단계 ' + l.name })), o.edit ? b('🧱 지도 만들기', mapEditor) : null),
        h('p', { class: 'cl-tip' }, h('b', {}, lv().name), ' · ' + (lv().tip || '')), h('div', { class: 'cl-two' }, h('div', {}, board(), h('p', { role: 'status', class: 'cl-msg ' + tone }, msg || ' '), h('div', { class: 'st-row cl-run' }, timer ? b('⏹ 멈추기', () => { stop(); draw(); }, { class: 'st-btn main' }) : b('▶ 실행', () => { stop(); cur = null; if (!prog.length) { tone = 'st-no'; msg = '먼저 블록을 넣어 주세요.'; return draw(); } tick(); }, { class: 'st-btn main' }), b('👣 한 걸음', () => { clearTimeout(timer); timer = 0; if (prog.length) tick(true); }), b('↺ 처음 자리', () => { stop(); view = rest(); msg = ''; cur = null; draw(); }))),
          h('div', {}, h('div', { class: 'cl-pals' }, o.blocks.filter((t) => BLOCK[t]).map((t) => h('button', { type: 'button', class: 'cl-pal t-' + t, 'data-t': t, onclick: () => { if (timer) return; const f = active && find(active, prog); put(make(t), f ? f.b.kids : prog); } }, BLOCK[t][0]))), h('div', { class: 'cl-prog' }, lane(prog, null)), h('div', { class: 'st-row' }, h('span', { class: 'st-dim st-grow' }, '블록 ' + countOf(prog) + '개' + (active && find(active, prog) ? ' · 색 테두리 안으로 들어가요' : '')), active && find(active, prog) ? b('반복 밖에 넣기', () => { active = null; draw(); }) : null, prog.length ? b('🗑 모두 빼기', () => popup('블록을 모두 뺄까요?', '이 단계에서 만든 블록이 지워져요.', [{ label: '취소' }, { label: '모두 빼기', main: true, run: () => { prog = []; active = null; touch(); } }])) : null))));
      if (y >= 0) { const f = wrap.querySelectorAll('button')[y]; if (f) f.focus({ preventScroll: true }); }
    }
    const api = { el: wrap, level: () => z.at + 1, open(n) { open(n - 1); return api; }, program: () => out(prog), set(p) { prog = inn(p); touch(); return api; }, run() { stop(); tick(); return api; }, stop() { stop(); draw(); return api; }, cleared: () => Object.keys(z.clear).map((k) => ({ level: +k + 1, blocks: z.clear[k] })), check(p) { let last = null; for (const r of run(inn(p || out(prog)), m, 3000)) last = r.st; return { ok: last.state === 'win', why: last.state, steps: last.steps }; } };
    root.__ideRobot = api; open(z.at);
    return api;
  }

  // ───── 정렬 과정 보기 ─────
  const SORT = { bubble: ['버블 정렬', '옆에 있는 둘을 견주어 큰 것을 뒤로 보내요.'], select: ['선택 정렬', '남은 것 가운데 가장 작은 것을 찾아 앞에 놓아요.'], insert: ['삽입 정렬', '하나씩 꺼내 앞쪽의 알맞은 자리에 끼워 넣어요.'], quick: ['퀵 정렬', '기준보다 작은 것은 앞, 큰 것은 뒤로 나누기를 되풀이해요.'] };
  function sorting(values, how) {
    const a = values.map((v, id) => ({ v, id })), n = a.length, done = new Set(), steps = []; let cmp = 0, mv = 0;
    const log = (msg, on, moved) => steps.push({ order: a.map((x) => x.id), on: on || [], moved: !!moved, done: [...done], cmp, mv, msg });
    const swap = (i, j, why) => { const t = a[i]; a[i] = a[j]; a[j] = t; mv++; log(why || jo(a[j].v, '과 ', '와 ') + a[i].v + '의 자리를 바꿔요', [a[i].id, a[j].id], true); }, less = (i, j, why) => { cmp++; log(why || jo(a[i].v, '과 ', '와 ') + jo(a[j].v, '을', '를') + ' 견주어요', [a[i].id, a[j].id]); return a[i].v < a[j].v; };
    log('시작해요');
    if (how === 'select') for (let i = 0; i < n - 1; i++) { let k = i; for (let j = i + 1; j < n; j++) if (less(j, k)) k = j; if (k !== i) swap(i, k, '가장 작은 ' + jo(a[k].v, '을', '를') + ' 앞으로 옮겨요'); done.add(a[i].id); log(a[i].v + '의 자리가 정해졌어요'); }
    else if (how === 'insert') for (let i = 1; i < n; i++) { let j = i; while (j > 0 && less(j, j - 1)) { swap(j - 1, j); j--; } log(jo(a[j].v, '을', '를') + ' 알맞은 자리에 넣었어요', [a[j].id]); }
    else if (how === 'quick') { const go = (l, r) => { if (l > r) return; if (l === r) { done.add(a[l].id); return; } const p = a[r]; let k = l; log('기준은 ' + jo(p.v, '이에요', '예요'), [p.id]); for (let j = l; j < r; j++) if (less(j, r)) { if (j !== k) swap(k, j); k++; } if (k !== r) swap(k, r, '기준 ' + jo(p.v, '을', '를') + ' 제자리에 놓아요'); done.add(p.id); go(l, k - 1); go(k + 1, r); }; go(0, n - 1); }
    else for (let e = n - 1; e > 0; e--) { let any = false; for (let j = 0; j < e; j++) if (less(j + 1, j)) { swap(j, j + 1); any = true; } done.add(a[e].id); if (!any) break; }
    a.forEach((x) => done.add(x.id)); log('🎉 차례대로 다 늘어섰어요!');
    return steps;
  }
  function sort(target, opts) {
    const root = box(target, 'app.code.sort');
    if (root.__ideSort) return root.__ideSort;
    const o = Object.assign({ key: 'sort', title: '정렬 과정 보기', values: null, count: 8, how: 'bubble', methods: Object.keys(SORT), edit: true }, opts || {}), wrap = h('div', { class: 'ide-study ide-code' }); root.append(wrap);
    const deal = () => shuffle(Array.from({ length: 99 }, (_, i) => i + 1)).slice(0, Math.max(2, Math.min(16, o.count))), clean = (l) => (l || []).map(Number).filter(Number.isFinite).slice(0, 16);
    let vals = clean(o.values), how = SORT[o.how] ? o.how : 'bubble', steps, i = 0, timer = 0, speed = 600, seen = {}; if (vals.length < 2) vals = deal();
    const bars = h('div', { class: 'cl-bars' }), say = h('p', { class: 'cl-msg', role: 'status' }), num = h('p', { class: 'st-dim cl-num' }), ctl = h('div', { class: 'st-row' }), top = h('div', { class: 'st-row' }), board = h('div', {});
    function fresh() { clearTimeout(timer); timer = 0; steps = sorting(vals, how); i = 0; const lo = Math.min(0, ...vals), hi = Math.max(1, ...vals); bars.textContent = ''; vals.forEach((v, id) => bars.append(h('div', { class: 'cl-bar', 'data-id': String(id), style: 'width:' + 100 / vals.length + '%' }, h('i', { style: 'height:' + (8 + 82 * (v - lo) / (hi - lo || 1)) + '%' }), h('b', {}, String(v))))); draw(); }
    function to(k) { i = Math.max(0, Math.min(steps.length - 1, k)); if (i === steps.length - 1) { const e = steps[i]; const first = !seen[how]; seen[how] = [e.cmp, e.mv]; clearTimeout(timer); timer = 0; if (first) A.emit('code:sort', { key: o.key, method: SORT[how][0], compares: e.cmp, moves: e.mv, count: vals.length }); } draw(); }
    const auto = () => { if (!wrap.isConnected) { timer = 0; return; } timer = setTimeout(auto, speed); to(i + 1); };
    function draw() {
      const q = steps[i]; q.order.forEach((id, k) => { const e = bars.children[id]; e.style.left = k * 100 / vals.length + '%'; e.className = 'cl-bar' + (q.on.includes(id) ? (q.moved ? ' move' : ' look') : q.done.includes(id) ? ' done' : ''); });
      say.textContent = q.msg; num.textContent = (i + 1) + ' / ' + steps.length + ' · 견준 횟수 ' + q.cmp + ' · 옮긴 횟수 ' + q.mv;
      const b = (t, go, more) => h('button', Object.assign({ type: 'button', class: 'st-btn', onclick: go }, more), t); ctl.textContent = '';
      ctl.append(b('◀ 앞 단계', () => { clearTimeout(timer); timer = 0; to(i - 1); }, { disabled: i === 0 }), timer ? b('⏸ 멈추기', () => { clearTimeout(timer); timer = 0; draw(); }, { class: 'st-btn main' }) : b(i === steps.length - 1 ? '↺ 다시 보기' : '▶ 이어서 보기', () => { if (i === steps.length - 1) i = 0; timer = setTimeout(auto, speed); draw(); }, { class: 'st-btn main' }), b('다음 단계 ▶', () => { clearTimeout(timer); timer = 0; to(i + 1); }, { disabled: i === steps.length - 1 }));
      const names = Object.keys(SORT).filter((k) => seen[k]); board.textContent = ''; if (names.length) board.append(h('table', {}, h('caption', {}, '같은 숫자로 견주어 보기'), h('thead', {}, h('tr', {}, h('th', {}, '방법'), h('th', {}, '견준 횟수'), h('th', {}, '옮긴 횟수'))), h('tbody', {}, names.map((k) => h('tr', {}, h('th', {}, SORT[k][0]), h('td', {}, String(seen[k][0])), h('td', {}, String(seen[k][1])))))));
      top.querySelectorAll('[data-how]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.how === how))); tip.textContent = SORT[how][1];
    }
    const tip = h('p', { class: 'st-dim' });
    function editor() { const t = h('input', { type: 'text', 'aria-label': '늘어놓을 숫자', value: vals.join(', ') }), e = h('p', { class: 'st-dim', role: 'status' }); popup('✏️ 숫자 바꾸기', [h('p', { class: 'st-dim' }, '숫자를 쉼표나 빈칸으로 띄어 2개에서 16개까지 적어요.'), t, e], [{ label: '취소' }, { label: '바꾸기', main: true, run: () => { const w = t.value.split(/[\s,]+/).filter(Boolean), l = clean(w); if (l.length < 2 || l.length !== w.length) { e.textContent = '숫자만 2개에서 16개까지 적어 주세요.'; return false; } api.set(l); } }]); }
    top.append(...o.methods.filter((k) => SORT[k]).map((k) => h('button', { type: 'button', class: 'st-btn', 'data-how': k, onclick: () => { how = k; fresh(); } }, SORT[k][0])));
    const sp = h('select', { 'aria-label': '빠르기', onchange: () => { speed = +sp.value; } }, [[1200, '🐢 천천히'], [600, '🚶 보통'], [200, '🐇 빠르게']].map(([v, t]) => h('option', { value: String(v) }, t))); sp.value = '600';
    wrap.append(o.title ? h('div', { class: 'st-title' }, o.title) : '', top, tip, bars, say, num, ctl, h('div', { class: 'st-row' }, sp, h('button', { type: 'button', class: 'st-btn', onclick: () => api.set(deal()) }, '🎲 다른 숫자'), o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: editor }, '✏️ 숫자 바꾸기') : null), board);
    const api = { el: wrap, set(l) { const c = clean(l); if (c.length > 1) { vals = c; seen = {}; fresh(); } return api; }, values: () => steps[i].order.map((id) => vals[id]), show(k) { if (SORT[k]) { how = k; fresh(); } return api; }, counts: (k) => { const e = sorting(vals, SORT[k] ? k : how).pop(); return { compares: e.cmp, moves: e.mv }; } };
    root.__ideSort = api; fresh();
    return api;
  }

  // ───── 이진수 카드 ─────
  function binary(target, opts) {
    const root = box(target, 'app.code.binary');
    if (root.__ideBin) return root.__ideBin;
    const o = Object.assign({ key: 'binary', title: '이진수 카드', bits: 5, modes: ['free', 'make', 'read'] }, opts || {}), n = Math.max(3, Math.min(8, Math.round(o.bits) || 5)), wrap = h('div', { class: 'ide-study ide-code' }); root.append(wrap);
    const T = { free: '🔎 살펴보기', make: '🎯 수 만들기', read: '👀 읽어 보기' }; let on = Array(n).fill(false), mode = o.modes[0] || 'free', goal = 0, msg = '', tone = '', right = 0, total = 0, solved = false, missed = false;
    const val = () => on.reduce((a, b, i) => a + (b ? 2 ** (n - 1 - i) : 0), 0), text = () => on.map((b) => b ? 1 : 0).join('');
    function next() { let g; do g = 1 + Math.floor(Math.random() * (2 ** n - 1)); while (g === goal); goal = g; solved = missed = false; msg = ''; on = mode === 'read' ? on.map((_, i) => !!(goal & 2 ** (n - 1 - i))) : Array(n).fill(false); }
    function answer(v) { if (solved) return; const ok = v === goal; if (ok) { solved = true; total++; if (!missed) right++; msg = '⭕ 맞았어요! ' + text() + ' = ' + goal; tone = 'st-ok'; } else { missed = true; tone = 'st-no'; msg = mode === 'make' ? '지금은 ' + jo(v, '이에요. ', '예요. ') + (v < goal ? goal - v + '만큼 더 필요해요.' : v - goal + '만큼 줄여야 해요.') : (v < goal ? '더 큰 수예요.' : '더 작은 수예요.') + ' 켜진 카드의 점을 더해 보세요.'; } A.emit('code:binary', { key: o.key, mode, goal, answer: v, ok }); draw(); }
    function draw() {
      const f = wrap.contains(document.activeElement) ? document.activeElement.dataset.i : null; wrap.textContent = '';
      if (o.title) wrap.append(h('div', { class: 'st-title' }, o.title)); if (o.modes.length > 1) wrap.append(h('div', { class: 'st-tabs', role: 'tablist' }, o.modes.filter((m) => T[m]).map((m) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'aria-selected': String(m === mode), onclick: () => { mode = m; right = total = 0; if (m === 'free') { on = Array(n).fill(false); msg = ''; solved = false; } else next(); draw(); } }, T[m]))));
      wrap.append(h('div', { class: 'cl-ask' }, mode === 'make' ? [h('b', {}, String(goal)), jo(goal, '을', '를').slice(String(goal).length) + ' 만들어 보세요'] : mode === 'read' ? '켜진 카드의 점은 모두 몇 개일까요?' : '카드를 눌러 뒤집어 보세요'));
      wrap.append(h('div', { class: 'cl-cards', style: '--n:' + (n > 6 ? 4 : n) }, on.map((b, i) => { const v = 2 ** (n - 1 - i), side = Math.ceil(Math.sqrt(v)); return h('button', { type: 'button', class: 'cl-card' + (b ? ' on' : ''), 'data-i': String(i), 'aria-pressed': String(b), 'aria-label': v + ' 카드 ' + (b ? '켜짐' : '꺼짐'), disabled: mode === 'read' || solved, onclick: () => { on[i] = !on[i]; if (mode === 'free') A.emit('code:binary', { key: o.key, mode, value: val(), bits: text() }); msg = ''; draw(); } }, h('span', { class: 'cl-dots', style: 'grid-template-columns:repeat(' + side + ',1fr)' }, b ? Array.from({ length: v }, () => h('i', {})) : null), h('small', {}, String(v)), h('b', {}, b ? '1' : '0')); })));
      if (mode === 'free') wrap.append(h('p', { class: 'cl-sum', role: 'status' }, h('b', {}, text()), ' = ' + (on.map((b, i) => b ? 2 ** (n - 1 - i) : 0).filter(Boolean).join(' + ') || '0') + (on.filter(Boolean).length > 1 ? ' = ' + val() : '')));
      else {
        const inp = h('input', { type: 'number', inputmode: 'numeric', 'aria-label': '답', style: 'width:6em', onkeydown: (e) => { if (e.key === 'Enter' && inp.value !== '') answer(+inp.value); } });
        wrap.append(h('p', { role: 'status', class: 'cl-msg ' + tone }, msg || ' '), h('div', { class: 'st-row', style: 'justify-content:center' }, solved ? h('button', { type: 'button', class: 'st-btn main', onclick: () => { next(); draw(); } }, '다음 문제 ▶') : mode === 'make' ? h('button', { type: 'button', class: 'st-btn main', onclick: () => answer(val()) }, '맞춰 보기') : [inp, h('button', { type: 'button', class: 'st-btn main', onclick: () => { if (inp.value !== '') answer(+inp.value); } }, '맞춰 보기')], h('span', { class: 'st-dim' }, '한 번에 맞힌 문제 ' + right + ' / ' + total)));
      }
      if (f != null) { const c = wrap.querySelector('[data-i="' + f + '"]'); if (c) c.focus({ preventScroll: true }); }
    }
    const api = { el: wrap, value: val, bits: text, set(v) { v = Math.max(0, Math.min(2 ** n - 1, Math.round(+v) || 0)); mode = 'free'; on = on.map((_, i) => !!(v & 2 ** (n - 1 - i))); msg = ''; draw(); return api; }, show(m) { if (T[m]) { mode = m; if (m !== 'free') next(); draw(); } return api; } };
    root.__ideBin = api; if (mode !== 'free') next(); draw();
    return api;
  }
  A.code = { robot, sort, binary };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-code .cl-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 14px; align-items: start; } .ide-code .cl-levels { gap: 6px; } .ide-code .cl-tip { margin: 4px 0 8px; }
.ide-code .cl-map { display: block; width: 100%; margin: 0 auto; } .ide-code .cl-floor { fill: var(--st-face); stroke: var(--st-line); } .ide-code .cl-wall { fill: #868e96; stroke: #6c757d; } .ide-code .cl-flag { fill: #e03131; stroke: #495057; stroke-width: 2.5; stroke-linejoin: round; } .ide-code .cl-star { fill: #fcc419; stroke: #e67700; } .ide-code .cl-bot { fill: var(--st-main); } .ide-code .cl-eye { fill: #fff; }
.ide-code .cl-msg { min-height: 1.6em; margin: 6px 0; text-align: center; font-weight: 600; } .ide-code .cl-run { justify-content: center; }
.ide-code .cl-pals { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; } .ide-code .cl-pal, .ide-code .cl-head { min-height: 44px; border-radius: 10px; font: inherit; font-weight: 600; } .ide-code .cl-pal { padding: 6px 12px; border: 0; touch-action: none; cursor: grab; }
.ide-code .t-go, .ide-code .t-go > .cl-head { background: #d0ebff; color: #0b3c5d; } .ide-code .t-left, .ide-code .t-right { background: #e5dbff; color: #3b2a75; } .ide-code .t-repeat, .ide-code .t-until { background: #ffe8cc; color: #6b3200; } .ide-code .t-if { background: #d3f9d8; color: #0f4d1d; }
.ide-code .cl-prog { padding: 6px; border: 1px solid var(--st-line); border-radius: 12px; background: var(--st-face); } 
.ide-code .cl-two > *, .ide-code .cl-block { min-width: 0; } .ide-code .cl-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; min-height: 48px; padding: 4px; border-radius: 10px; border: 2px dashed transparent; } .ide-code .cl-block .cl-list { margin: 0 6px 6px 18px; background: var(--st-face); } .ide-code .cl-list.active { border-color: var(--st-main); } .ide-code .cl-list.cl-here { background: color-mix(in srgb, var(--st-main) 16%, var(--st-face)); }
.ide-code .cl-block { border-radius: 10px; user-select: none; -webkit-user-select: none; } .ide-code .cl-block.cur { box-shadow: 0 0 0 3px #fab005; } .ide-code .cl-head { display: flex; align-items: center; gap: 6px; padding: 0 2px 0 0; } .ide-code .cl-word { flex: 1 0 auto; white-space: nowrap; } .ide-code .cl-head input, .ide-code .cl-head select { width: auto; min-width: 0; min-height: 36px; padding: 2px 6px; margin: 0; } .ide-code .cl-head input { width: 3.6em; } .ide-code .cl-head select { flex: 0 1 11em; width: 0; padding: 2px; font-size: .92em; }
.ide-code .cl-grip { flex: none; display: grid; place-items: center; width: 40px; height: 44px; font-size: 1.3em; opacity: .6; cursor: grab; touch-action: none; } .ide-code .cl-x { flex: none; width: 40px; min-width: 0; height: 44px; min-height: 0; padding: 0; margin: 0; border: 0; background: none; color: inherit; font-size: 1em; cursor: pointer; } .ide-code .cl-none { margin: 8px; text-align: center; }
.cl-draw { display: grid; gap: 2px; max-width: 360px; margin: 8px auto; } .cl-draw button { aspect-ratio: 1; min-width: 0; min-height: 0; padding: 0; margin: 0; border: 1px solid var(--st-line); border-radius: 4px; background: var(--st-face); font-size: 1.1em; cursor: pointer; } .cl-draw button.wall { background: #868e96; }
.ide-code .cl-bars { position: relative; height: 210px; margin: 8px 0; border-bottom: 2px solid var(--st-line); } .ide-code .cl-bar { position: absolute; bottom: 0; height: 100%; padding: 0 3px; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; transition: left .25s; } .ide-code .cl-bar i { width: 100%; border-radius: 6px 6px 0 0; background: #adb5bd; } .ide-code .cl-bar b { font-size: .92em; font-variant-numeric: tabular-nums; } .ide-code .cl-bar.look i { background: #fab005; } .ide-code .cl-bar.move i { background: #e8590c; } .ide-code .cl-bar.done i { background: var(--st-main); }
.ide-code .cl-num { text-align: center; font-variant-numeric: tabular-nums; } .ide-code table { border-collapse: collapse; margin: 10px 0; } .ide-code caption { text-align: left; font-weight: 600; padding: 4px 0; } .ide-code table th, .ide-code table td { padding: 5px 12px; border-bottom: 1px solid var(--st-line); text-align: right; } .ide-code table th:first-child { text-align: left; }
.ide-code .cl-ask { text-align: center; font-size: 1.15em; margin: 8px 0; } .ide-code .cl-ask b { font-size: 1.7em; } .ide-code .cl-cards { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 110px)); justify-content: center; gap: 8px; } .ide-code .cl-card { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; padding: 6px 4px; border: 2px solid var(--st-line); border-radius: 12px; background: #495057; color: #f1f3f5; font: inherit; cursor: pointer; } .ide-code .cl-card.on { background: #fff; color: #212529; border-color: var(--st-main); } .ide-code .cl-card:disabled { opacity: 1; cursor: default; } .ide-code .cl-card b { font-size: 1.6em; } .ide-code .cl-dots { display: grid; gap: 2px; width: 100%; max-width: 76px; aspect-ratio: 1; align-content: center; } .ide-code .cl-dots i { aspect-ratio: 1; border-radius: 50%; background: #212529; max-width: 18px; width: 100%; justify-self: center; }
.ide-code .cl-sum { text-align: center; font-size: 1.15em; } .ide-code .cl-sum b { font-size: 1.4em; letter-spacing: .12em; font-variant-numeric: tabular-nums; }`;

export default {
  id: 'codeLab',
  icon: '🤖',
  title: '블록 로봇·정렬·이진수',
  desc: '블록을 끌어다 로봇을 깃발까지 보내고(반복·조건 포함, 지도 만들기), 정렬 방법 네 가지를 한 걸음씩 보며 횟수를 견주고, 점 카드를 뒤집어 이진수를 익힙니다. 설치나 인터넷 없이 됩니다.',
  keywords: ['블록 코딩', '블록코딩', '코딩 수업', '코딩 교육', '정렬 알고리즘', '정렬 과정', '버블 정렬', '선택 정렬', '삽입 정렬', '퀵 정렬', '이진수', '이진법', '2진수', '2진법', '언플러그드', '정보 시간', '정보 수업', '순차 반복', '절차적 사고', '컴퓨팅 사고',
    { all: [['로봇', '캐릭터'], ['미로', '명령 블록', '블록을 끌', '블록으로']], none: [] }],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['code:edit', 'code:run', 'code:sort', 'code:binary'], states: [] },
  guide: `- 🤖 블록 로봇·정렬·이진수: 블록 끌기·실행기·정렬 그림을 새로 만들지 말고 app.code 를 쓰세요. 학생이 적은 글을 코드로 실행(eval)하지 마세요.
  · 블록 로봇: const r = app.code.robot('#칸', { key: 'robot', title: '로봇 길 찾기', levels: [{ name: '모퉁이', map: ['>..#','##.#','##.G'], best: 7, tip: '도움말' }](비우면 준비된 여섯 단계), blocks: ['go','left','right','repeat','until','if'], edit: true(지도 만들기) }). 지도 글자: # 벽, . 빈 칸, * 별, G 깃발(하나), 출발은 보는 쪽에 따라 > < ^ v. 별을 모두 모으고 깃발에 닿아야 성공입니다. 지도를 새로 지으면 반드시 갈 수 있는 길인지 확인하세요: r.open(1).check([{ repeat: 3, do: ['go','right'] }, { until: true, do: ['go', { if: 'blocked'|'front'|'left'|'right', do: ['right'] }] }]) → { ok, why, steps }. r.program()·r.set([…])·r.cleared(). 이벤트 'code:run' { level, ok, why, blocks, steps }. 칸은 넓게(휴대폰은 화면 너비 전부).
  · 정렬: app.code.sort('#칸', { values: [5, 2, 9](2~16개, 비우면 무작위), how: 'bubble'|'select'|'insert'|'quick', methods: [보여 줄 것] }) → 한 단계씩·저절로 보기, 견준 횟수와 옮긴 횟수, 방법끼리 견주는 표. s.set([…])·s.counts('bubble') → { compares, moves }. 이벤트 'code:sort' { method, compares, moves }.
  · 이진수: app.code.binary('#칸', { bits: 5(3~8), modes: ['free','make','read'] }) → 점 카드 뒤집기, 수 만들기, 읽어 보기. b.value()·b.bits()·b.set(13). 이벤트 'code:binary' { mode, goal, answer, ok }.`,
};
