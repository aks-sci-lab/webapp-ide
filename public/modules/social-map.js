// 🗺 지도·연표 모듈: app.geo — 우리나라 시·도 통계 지도 · 지역 이름 맞히기 · 백지도 색칠 · 연표(보기·차례 맞추기)
// 지도 경계는 korea-map-data.js (2026-10-01 기준 16개 시·도, 출처 줄은 지우지 않기). 인터넷 지도(타일)를 쓰지 않아 오프라인에서도 된다.
import { STUDY_KIT, STUDY_CSS } from './study-kit.js';
import { KOREA } from './korea-map-data.js';

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.geo) return;
  const KR = ` + JSON.stringify(KOREA) + String.raw`;
` + STUDY_KIT + String.raw`
  const nf = (v) => { try { return Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 2 }); } catch (e) { return String(v); } };
  const squash = (t) => String(t || '').replace(/[\s.·]/g, '');
  const NAME = {}; for (const [id, list] of Object.entries(KR.names)) list.forEach((n) => { NAME[squash(n)] = id; });
  const idOf = (name) => NAME[squash(name)] || null;
  const NOW = Object.keys(KR.names).filter((id) => id !== 'GJ' && id !== 'JN'), OLD = Object.keys(KR.names).filter((id) => id !== '12');
  const short = (id) => KR.names[id][0];
  const toNum = (v) => typeof v === 'number' ? v : /^\s*[-−]?[\d,]*\.?\d+\s*[^\d\s]{0,3}\s*$/.test(String(v)) ? parseFloat(String(v).replace(/,/g, '').replace('−', '-')) : NaN;

  // 지역·값 표 읽기: 시·도 이름이 있는 칸과 그 뒤 첫 숫자. 모르는 이름은 unknown 으로 알려 준다 (합계·전국 줄은 뺌)
  function parse(input) {
    const data = {}, unknown = [];
    const rows = Array.isArray(input) ? input.map((r) => Array.isArray(r) ? r : [r.name != null ? r.name : r.region, r.value]) : input && typeof input === 'object' ? Object.entries(input)
      : String(input || '').split(/\r?\n/).filter((l) => l.trim()).map((l) => { const c = l.split(/\t|:|：/).map((x) => x.trim()); if (c.length > 1) return c; const m = /^\s*(\S.*?)[\s,]+([-−]?[\d,.]+\S{0,3})\s*$/.exec(l); return m ? [m[1], m[2]] : [l.trim(), '']; });
    for (const r of rows) {
      const k = r.findIndex((c) => idOf(c)); const v = k < 0 ? NaN : r.slice(k + 1).map(toNum).find(Number.isFinite);
      if (k >= 0 && Number.isFinite(v)) data[idOf(r[k])] = v;
      else if (!/^(전국|합계|계|총계|평균|지역|시·?도|시도별|행정구역.*)$/.test(squash(r[0]))) unknown.push(String(r[0]));
    }
    return { data, unknown };
  }
  // 단계 나누기: equal = 값의 간격이 같게, count = 지역 수가 비슷하게
  function steps(values, n, how) {
    const a = values.slice().sort((p, q) => p - q), lo = a[0], hi = a[a.length - 1], uniq = new Set(a).size; n = Math.max(1, Math.min(n, uniq));
    const cuts = []; for (let k = 1; k < n; k++) { const c = how === 'count' ? a[Math.min(a.length - 1, Math.round(a.length * k / n))] : lo + (hi - lo) * k / n; if (c > lo && !cuts.includes(c)) cuts.push(c); }
    return { cuts, lo, hi, at: (v) => cuts.filter((c) => v >= c).length };
  }
  const TABS = { stat: '📊 통계 지도', quiz: '🎯 이름 맞히기', paint: '🖍 색칠하기' };
  const PAINT = ['#ff8787', '#ffd43b', '#8ce99a', '#74c0fc', '#b197fc'];
  const ZOOM = { all: ['전체', [0, 0, 1000, 1356]], cap: ['수도권', [120, 90, 480, 380]], mid: ['충청', [150, 430, 480, 400]], south: ['영남', [520, 560, 470, 480]] };

  function map(target, opts) {
    const root = box(target, 'app.geo.map');
    if (root.__ideMap) return root.__ideMap;
    const o = Object.assign({ key: 'korea', title: '', data: null, unit: '', steps: 5, edit: true, modes: ['stat', 'quiz', 'paint'], labels: true, higher: '높아요' }, opts || {});
    const keep = saved('Geo', o.key), z = Object.assign({ data: null, unit: null, title: null, paint: {}, legend: ['', '', '', '', ''] }, keep.get({}));
    let data = (o.edit && z.data) || parse(o.data || {}).data, modes = o.modes.filter((m) => TABS[m]), mode = modes[0] || 'stat', zoom = 'all', how = 'equal', pick = null, brush = 0, quiz = null;
    const store = () => keep.set(z);
    // 광주·전남 값이 따로 있으면 통합 전 통계로 보고 17개로 그린다
    const ids = () => (mode === 'stat' && ('GJ' in data || 'JN' in data) && !('12' in data)) ? OLD : NOW;
    const wrap = h('div', { class: 'ide-study ide-geo' }); root.append(wrap);
    const unit = () => z.unit != null ? z.unit : o.unit;
    function svgMap(fill, show, tap) {
      const list = ids(), [vx, vy, vw, vh] = ZOOM[zoom][1], W = Math.max(240, Math.min(620, wrap.clientWidth || 360, innerHeight * 0.78 * vw / vh)), k = vw / W;
      const v = s('svg', { viewBox: [vx, vy, vw, vh].join(' '), class: 'geo-map', role: 'group', 'aria-label': '우리나라 시·도 지도' });
      const marks = [];
      for (const id of list.filter((x) => x !== pick).concat(list.filter((x) => x === pick))) { // 고른 곳의 테두리가 이웃에 가리지 않게 맨 나중에
        const parts = id === '12' ? ['JN', 'GJ'] : [id], c = fill(id), g = s('g', { class: 'geo-r' + (pick === id ? ' on' : ''), tabindex: '0', role: 'button', 'data-id': id, 'aria-label': show ? short(id) + (id in data && mode === 'stat' ? ' ' + nf(data[id]) + unit() : '') : '지역' });
        // 합친 지역(전남광주)은 안쪽 경계가 보이지 않게: 테두리를 먼저, 채운 면을 그 위에
        parts.forEach((p) => g.append(s('path', { d: KR.regions[p][0], class: 'geo-line', 'stroke-width': (pick === id ? 5 : parts.length > 1 ? 2.8 : 1.6) * k })));
        parts.forEach((p) => g.append(s('path', { d: KR.regions[p][0], style: 'fill:' + c + ';stroke:' + (parts.length > 1 ? c : 'none'), 'stroke-width': 0.7 * k })));
        g.addEventListener('click', () => tap(id)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(id); } });
        v.append(g);
        const p = KR.regions[id === '12' ? 'JN' : id]; marks.push([id, p[1], p[2]]);
      }
      const [ix, iy, iw, ih] = KR.inset;
      v.append(s('rect', { x: ix, y: iy, width: iw, height: ih, class: 'geo-inset', 'stroke-width': k }), s('circle', { cx: KR.dokdo[0], cy: KR.dokdo[1], r: 2.2 * k, style: 'fill:' + fill('47'), class: 'geo-line', 'stroke-width': k }), s('text', { x: ix + iw, y: iy + ih + 11 * k, 'text-anchor': 'end', 'font-size': 9.5 * k }, '울릉도·독도'));
      if (show) {
        const used = [], fs = 12 * k;
        // 큰 지역부터 이름을 놓고, 겹치면 조금 비킨다
        for (const [id, x, y0] of marks) { if (typeof show === 'function' && !show(id)) continue; let y = y0 + fs * 0.35; const w = short(id).length * fs; for (let t = 0; t < 5 && used.some((u) => Math.abs(u.x - x) < (u.w + w) / 2 && Math.abs(u.y - y) < fs * 1.05); t++) y += fs * 0.55 * (t % 2 ? -1 - t : 1 + t); used.push({ x, y, w }); v.append(s('text', { x, y, 'font-size': fs, 'text-anchor': 'middle', class: 'geo-name', 'stroke-width': 3 * k }, short(id))); }
      }
      return h('div', { class: 'geo-box' }, v, h('div', { class: 'st-row geo-zoom' }, Object.entries(ZOOM).map(([id, q]) => h('button', { type: 'button', class: 'st-btn', 'aria-pressed': String(zoom === id), onclick: () => { zoom = id; draw(); } }, (id === 'all' ? '' : '🔍 ') + q[0]))));
    }
    const shade = (i, n) => 'color-mix(in srgb, var(--st-main) ' + (n < 2 ? 55 : Math.round(14 + 78 * i / (n - 1))) + '%, var(--st-face))';
    function stat() {
      const list = ids().filter((id) => id in data);
      if (!list.length) return [svgMap(() => 'var(--st-soft)', o.labels, () => {}), h('div', { class: 'st-empty' }, '아직 자료가 없어요.' + (o.edit ? ' ✏️ 자료 넣기를 눌러 표를 붙여 넣어 보세요.' : ''))];
      const q = steps(list.map((id) => data[id]), o.steps, how), n = q.cuts.length + 1, edge = [q.lo, ...q.cuts, q.hi], rank = list.slice().sort((a, b) => data[b] - data[a]);
      const info = pick && pick in data ? h('p', { class: 'geo-info', role: 'status' }, h('b', {}, KR.names[pick][1]), ' ' + nf(data[pick]) + unit() + ' · ' + list.length + '곳 가운데 ' + (rank.filter((id) => data[id] > data[pick]).length + 1) + '번째로 ' + o.higher) : h('p', { class: 'st-dim geo-info' }, '지역을 누르면 값과 순위가 보여요.');
      return [svgMap((id) => id in data ? shade(q.at(data[id]), n) : 'var(--st-soft)', o.labels, (id) => { pick = pick === id ? null : id; A.emit('geo:pick', { key: o.key, name: short(id), value: id in data ? data[id] : null }); draw(); }), info,
        h('div', { class: 'geo-legend' }, Array.from({ length: n }, (_, i) => h('span', {}, h('i', { style: 'background:' + shade(i, n) }), nf(edge[i]) + ' ~ ' + nf(edge[i + 1]) + (i < n - 1 ? ' 미만' : '') + ''))),
        h('div', { class: 'st-row', style: 'margin-top:8px' }, h('span', { class: 'st-dim' }, '나누는 법'), [['equal', '값의 간격을 같게'], ['count', '지역 수를 비슷하게']].map(([k, t]) => h('button', { type: 'button', class: 'st-btn', 'aria-pressed': String(how === k), onclick: () => { how = k; draw(); } }, t))),
        h('details', { class: 'geo-table' }, h('summary', {}, '높은 차례로 보기'), h('table', {}, h('tbody', {}, rank.map((id) => h('tr', {}, h('td', {}, String(rank.filter((r) => data[r] > data[id]).length + 1)), h('th', {}, short(id)), h('td', {}, nf(data[id]) + unit()))))))];
    }
    function newQuiz(only) { quiz = { list: shuffle(only || NOW), at: 0, first: 0, miss: [], tries: 0, found: new Set(), bad: null, msg: '' }; }
    function quizView() {
      if (!quiz) newQuiz();
      const goal = quiz.list[quiz.at];
      if (!goal) return [h('div', { class: 'geo-done', role: 'status' }, h('b', {}, quiz.first + ' / ' + quiz.list.length), h('span', {}, '한 번에 맞힌 곳이에요'), quiz.miss.length ? h('span', { class: 'st-dim' }, '다시 볼 곳: ' + quiz.miss.map(short).join(', ')) : null),
        h('div', { class: 'st-row' }, quiz.miss.length ? h('button', { type: 'button', class: 'st-btn main', onclick: () => { newQuiz(quiz.miss); draw(); } }, '📒 틀린 곳만 다시') : null, h('button', { type: 'button', class: 'st-btn', onclick: () => { newQuiz(); draw(); } }, '처음부터 다시')), svgMap((id) => quiz.miss.includes(id) ? '#ffc9c9' : '#b2f2bb', true, () => {})];
      return [h('div', { class: 'geo-ask' }, h('small', { class: 'st-dim' }, (quiz.at + 1) + ' / ' + quiz.list.length), h('b', {}, KR.names[goal][1]), h('span', { role: 'status', class: quiz.bad ? 'st-no' : 'st-ok' }, quiz.msg || ' ')),
        svgMap((id) => quiz.found.has(id) ? '#b2f2bb' : quiz.bad === id ? '#ffc9c9' : quiz.tries >= 3 && id === goal ? '#ffe066' : 'var(--st-soft)', (id) => quiz.found.has(id) || quiz.bad === id, (id) => {
          if (quiz.found.has(id)) return;
          const ok = id === goal; if (ok) { if (!quiz.tries) quiz.first++; quiz.found.add(id); quiz.at++; quiz.tries = 0; quiz.bad = null; quiz.msg = '⭕ 맞았어요, ' + short(id); } else { quiz.tries++; quiz.bad = id; if (!quiz.miss.includes(goal)) quiz.miss.push(goal); quiz.msg = '거기는 ' + short(id) + '예요' + (quiz.tries >= 3 ? '. 노란 곳을 눌러 보세요' : ''); }
          A.emit('geo:answer', { key: o.key, name: short(goal), picked: short(id), ok });
          if (quiz.at >= quiz.list.length) A.emit('geo:done', { key: o.key, total: quiz.list.length, right: quiz.first, wrong: quiz.miss.map(short) });
          draw();
        })];
    }
    function paint() {
      return [h('div', { class: 'geo-brushes' }, PAINT.map((c, i) => { const t = h('input', { type: 'text', value: z.legend[i] || '', placeholder: '무엇을 뜻하나요?', 'aria-label': (i + 1) + '번째 색의 뜻', maxlength: '20' }); t.addEventListener('input', () => { z.legend[i] = t.value; store(); }); return h('div', { class: 'st-row' }, h('button', { type: 'button', class: 'geo-brush', style: 'background:' + c, 'aria-label': (i + 1) + '번째 색', 'aria-pressed': String(brush === i), onclick: () => { brush = i; draw(); } }, brush === i ? '✓' : ''), t); })),
        svgMap((id) => PAINT[z.paint[id]] || 'var(--st-soft)', o.labels, (id) => { if (z.paint[id] === brush) delete z.paint[id]; else z.paint[id] = brush; store(); A.emit('geo:paint', { key: o.key, paint: api.paint() }); draw(); }),
        h('p', { class: 'st-dim' }, '색을 고르고 지역을 눌러 칠해요. 다시 누르면 지워져요.'), h('button', { type: 'button', class: 'st-btn', onclick: () => popup('모두 지울까요?', '칠한 색이 모두 지워져요. 색의 뜻은 남아요.', [{ label: '취소' }, { label: '모두 지우기', main: true, run: () => { z.paint = {}; store(); draw(); } }]) }, '↺ 모두 지우기')];
    }
    function editor() {
      const ta = h('textarea', { rows: '9', 'aria-label': '지역별 자료', placeholder: '서울\t9300\n부산\t3250', value: Object.keys(data).map((id) => short(id) + '\t' + data[id]).join('\n') });
      const ti = h('input', { type: 'text', class: 'st-grow', value: z.title != null ? z.title : o.title, 'aria-label': '지도 제목', placeholder: '예: 시·도별 인구' }), un = h('input', { type: 'text', value: unit(), style: 'width:7em', 'aria-label': '단위', placeholder: '단위' }), msg = h('p', { class: 'st-dim', role: 'status' });
      const read = () => { const r = parse(ta.value), n = Object.keys(r.data).length; msg.textContent = n + '곳을 읽었어요.' + (r.unknown.length ? ' 못 읽은 줄: ' + r.unknown.slice(0, 4).join(', ') : ''); return r.data; };
      ta.addEventListener('input', read); read();
      popup('✏️ 자료 넣기', [h('div', { class: 'st-row' }, ti, un), h('p', { class: 'st-dim' }, '엑셀·통계 사이트에서 시·도 이름과 숫자 두 열을 복사해 붙여 넣어요. 광주와 전남이 따로 있으면 통합 전 지도(17곳)로 그려요.'), ta, msg], [{ label: '취소' }, { label: '저장', main: true, run: () => { const d = read(); if (!Object.keys(d).length) return false; z.title = ti.value.trim(); z.unit = un.value.trim(); api.set(d); return true; } }]);
    }
    const VIEW = { stat, quiz: quizView, paint };
    function draw() {
      const y = wrap.contains(document.activeElement) && document.activeElement.dataset ? document.activeElement.dataset.id : null;
      wrap.textContent = '';
      const title = z.title != null ? z.title : o.title;
      if (title || (o.edit && mode === 'stat')) wrap.append(h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, title, mode === 'stat' && unit() ? h('small', { class: 'st-dim' }, ' (단위: ' + unit() + ')') : null), o.edit && mode === 'stat' ? h('button', { type: 'button', class: 'st-btn', onclick: editor }, '✏️ 자료 넣기') : null));
      if (modes.length > 1) wrap.append(h('div', { class: 'st-tabs', role: 'tablist' }, modes.map((m) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'aria-selected': String(m === mode), onclick: () => { mode = m; pick = null; draw(); } }, TABS[m]))));
      wrap.append(...VIEW[mode]().filter(Boolean), h('p', { class: 'geo-src' }, '지도 자료: 통계청 SGIS(공공누리 1유형) · vuski/admdongkor · 82chart, CC BY 4.0 (2026년 10월 기준)'));
      if (y) { const f = wrap.querySelector('[data-id="' + y + '"]'); if (f) f.focus({ preventScroll: true }); }
    }
    const api = { el: wrap, data: () => Object.fromEntries(Object.entries(data).map(([id, v]) => [short(id), v])), set(d) { const keys = Object.keys(d || {}); data = keys.length && keys.every((k) => KR.names[k]) ? d : parse(d).data; if (o.edit) { z.data = data; store(); } pick = null; draw(); A.emit('geo:data', { key: o.key, data: api.data() }); return api; }, paint: () => Object.fromEntries(Object.entries(z.paint).map(([id, i]) => [short(id), z.legend[i] || PAINT[i]])), show(m) { if (TABS[m]) { mode = m; draw(); } return api; } };
    root.__ideMap = api; draw();
    return api;
  }

  // ───── 연표 ─────
  // '기원전 57'·'BC 57' → -57, '1919.3.1'·'1919-03-01'·'1950년 6월 25일' → 1919.xx (차례를 견주는 수)
  function when(t) {
    const x = String(t == null ? '' : t).trim(), m = /(\d{1,4})(?:\s*년?\s*[.\-\/]?\s*(\d{1,2})(?:\s*월?\s*[.\-\/]?\s*(\d{1,2}))?)?/.exec(x);
    if (!m) return NaN;
    if (/기원전|B\.?\s*C/i.test(x)) return -m[1];
    const c = /(\d{1,2})\s*세기/.exec(x); if (c) return (c[1] - 1) * 100 + 1;
    return +m[1] + ((+m[2] || 0) * 32 + (+m[3] || 0)) / 500;
  }
  const event = (e) => Array.isArray(e) ? { year: String(e[0]).trim(), title: String(e[1] || '').trim(), desc: String(e[2] || '').trim() } : { year: String(e.year == null ? '' : e.year).trim(), title: String(e.title || '').trim(), desc: String(e.desc || '').trim() };
  function parseEvents(t) { const ok = [], bad = []; String(t || '').split(/\r?\n/).forEach((l) => { if (!l.trim()) return; const p = l.split(/\t|\|/).map((x) => x.trim()); let e = p.length > 1 ? event(p) : null; if (!e) { const m = /^\s*((?:기원전|BC)?\s*\d[\d.\-\/]*\s*(?:년(?:\s*\d+월(?:\s*\d+일)?)?|세기)?)\s*[:：,]?\s+(.+)$/.exec(l); if (m) e = event([m[1], m[2]]); } if (e && e.title && Number.isFinite(when(e.year))) ok.push(e); else bad.push(l.trim()); }); return { events: ok, bad }; }
  function timeline(target, opts) {
    const root = box(target, 'app.geo.timeline');
    if (root.__ideLine) return root.__ideLine;
    const o = Object.assign({ key: 'timeline', title: '연표', events: [], edit: true, modes: ['view', 'order'], count: 6 }, opts || {});
    const keep = saved('Geo', o.key + ':line'), sort = (l) => l.map(event).filter((e) => e.title && Number.isFinite(when(e.year))).sort((a, b) => when(a.year) - when(b.year));
    let list = sort((o.edit && keep.get(null)) || o.events), mode = o.modes[0] || 'view', game = null;
    const wrap = h('div', { class: 'ide-study ide-geo' }); root.append(wrap);
    const T = { view: '📜 연표 보기', order: '🧩 차례 맞추기' }, label = (y) => /^[\d\s]+$/.test(y) ? y + '년' : /^(기원전|BC)\s*\d+$/i.test(y) ? y + '년' : y;
    function deal() { const set = []; shuffle(list).forEach((e) => { if (set.length < o.count && !set.some((x) => when(x.year) === when(e.year))) set.push(e); }); const right = sort(set).map((e) => set.find((x) => x.title === e.title && x.year === e.year)); let line = shuffle(right); if (line.length > 1 && line.every((e, i) => e === right[i])) line.push(line.shift()); game = { right, line, checked: false }; }
    function move(from, to) { if (from === to || to < 0 || to >= game.line.length) return; const [e] = game.line.splice(from, 1); game.line.splice(to, 0, e); game.checked = false; draw(to); }
    dragger(wrap, { item: '.tl-card', can: (n, e) => !game.done && !(e.target.closest('button')), drop: (item, to, e) => {
      const from = +item.dataset.i, cards = [...wrap.querySelectorAll('.tl-card')].filter((c) => !c.classList.contains('st-ghost') && c !== item); let k = cards.findIndex((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }); if (k < 0) k = cards.length; move(from, k);
    } });
    function order() {
      if (!game) deal();
      if (game.line.length < 2) return [h('div', { class: 'st-empty' }, '해가 다른 사건이 두 개 이상 있어야 해요.')];
      const good = game.line.map((e, i) => e === game.right[i]), n = good.filter(Boolean).length;
      return [h('p', { class: 'st-dim' }, '먼저 일어난 일이 위로 오게 끌거나 ▲▼로 옮겨요.'), h('ol', { class: 'tl-order' }, game.line.map((e, i) => h('li', { class: 'tl-card' + (game.checked ? (good[i] ? ' good' : ' bad') : ''), 'data-i': String(i) }, h('span', { class: 'tl-grip', 'aria-hidden': 'true' }, '≡'), h('span', { class: 'st-grow' }, h('b', {}, e.title), game.done ? h('small', { class: 'st-dim' }, label(e.year)) : null), game.done ? null : [h('button', { type: 'button', class: 'st-btn', 'aria-label': e.title + ' 위로', disabled: i === 0, onclick: () => move(i, i - 1) }, '▲'), h('button', { type: 'button', class: 'st-btn', 'aria-label': e.title + ' 아래로', disabled: i === game.line.length - 1, onclick: () => move(i, i + 1) }, '▼')]))),
        game.checked ? h('p', { role: 'status', class: game.done ? 'st-ok' : 'st-no' }, game.done ? '⭕ 모두 맞았어요!' : n + '개가 제자리예요. 빨간 카드를 옮겨 보세요.') : null,
        h('div', { class: 'st-row' }, game.done ? null : h('button', { type: 'button', class: 'st-btn main', onclick: () => { game.checked = true; game.done = n === game.line.length; A.emit('geo:order', { key: o.key, ok: game.done, right: n, total: game.line.length }); draw(); } }, '맞춰 보기'), h('button', { type: 'button', class: 'st-btn', onclick: () => { deal(); draw(); } }, '새 문제'))];
    }
    function editor() {
      const ta = h('textarea', { rows: '10', 'aria-label': '사건 목록', placeholder: '1392 | 조선 건국 | 이성계가 새 나라를 세웠어요\n1919.3.1 | 3·1 운동', value: list.map((e) => [e.year, e.title, e.desc].filter(Boolean).join(' | ')).join('\n') }), msg = h('p', { class: 'st-dim', role: 'status' });
      const read = () => { const r = parseEvents(ta.value); msg.textContent = '사건 ' + r.events.length + '개' + (r.bad.length ? ' · 해를 못 읽은 줄: ' + r.bad.slice(0, 3).map((x) => x.slice(0, 16)).join(', ') : ''); return r.events; }; ta.addEventListener('input', read); read();
      popup('✏️ 연표 고치기', [h('p', { class: 'st-dim' }, '한 줄에 하나씩 “해 | 사건 | 설명”으로 적어요. 차례는 저절로 맞춰져요. 기원전은 “기원전 57”처럼 적어요.'), ta, msg], [{ label: '취소' }, { label: '저장', main: true, run: () => { const e = read(); if (!e.length) return false; api.set(e); return true; } }]);
    }
    function draw(focus) {
      wrap.textContent = '';
      wrap.append(h('div', { class: 'st-row' }, h('span', { class: 'st-title st-grow' }, o.title), o.edit ? h('button', { type: 'button', class: 'st-btn', onclick: editor }, '✏️ 연표 고치기') : null));
      if (!list.length) { wrap.append(h('div', { class: 'st-empty' }, '아직 사건이 없어요.' + (o.edit ? ' ✏️ 연표 고치기를 눌러 적어 주세요.' : ''))); return; }
      if (o.modes.length > 1) wrap.append(h('div', { class: 'st-tabs', role: 'tablist' }, o.modes.filter((m) => T[m]).map((m) => h('button', { type: 'button', role: 'tab', class: 'st-btn', 'aria-selected': String(m === mode), onclick: () => { mode = m; draw(); } }, T[m]))));
      if (mode === 'order') wrap.append(...order().filter(Boolean));
      else wrap.append(h('ol', { class: 'tl-line' }, list.map((e, i) => { const gap = i ? Math.floor(when(e.year)) - Math.floor(when(list[i - 1].year)) - (when(e.year) > 0 && when(list[i - 1].year) < 0 ? 1 : 0) : 0; return h('li', {}, gap > 0 ? h('small', { class: 'tl-gap' }, gap + '년 뒤') : null, h('span', { class: 'tl-year' }, label(e.year)), h('div', { class: 'tl-body' }, h('b', {}, e.title), e.desc ? h('p', {}, e.desc) : null)); })));
      if (Number.isInteger(focus)) { const c = wrap.querySelectorAll('.tl-card')[focus]; if (c) { const b = c.querySelector('button:not(:disabled)'); if (b) b.focus({ preventScroll: true }); } }
    }
    const api = { el: wrap, events: () => list.map((e) => Object.assign({}, e)), set(l) { list = sort(l || []); if (o.edit) keep.set(list); game = null; draw(); A.emit('geo:timeline', { key: o.key, events: api.events() }); return api; }, show(m) { if (T[m]) { mode = m; draw(); } return api; } };
    root.__ideLine = api; draw();
    return api;
  }
  A.geo = { map, timeline, parse(t) { const r = parse(t); return { data: Object.fromEntries(Object.entries(r.data).map(([id, v]) => [short(id), v])), unknown: r.unknown }; }, regions: () => NOW.map((id) => ({ name: short(id), full: KR.names[id][1] })) };
})();`;

const CSS = STUDY_CSS + String.raw`
.ide-geo .geo-box { max-width: 620px; margin: 6px auto; } .ide-geo .geo-map { display: block; width: 100%; max-height: 78vh; }
.ide-geo .geo-zoom { justify-content: center; margin-top: 4px; }
.ide-geo .geo-line { fill: none; stroke: color-mix(in srgb, currentColor 70%, transparent); stroke-linejoin: round; } .ide-geo .geo-r { cursor: pointer; outline: none; } .ide-geo .geo-r.on .geo-line, .ide-geo .geo-r:focus-visible .geo-line { stroke: #e8590c; }
.ide-geo .geo-r:focus-visible .geo-line { stroke-width: 9px; } .ide-geo .geo-inset { fill: none; stroke: var(--st-dim); stroke-dasharray: 6 5; }
.ide-geo svg text { fill: currentColor; } .ide-geo .geo-name { font-weight: 700; paint-order: stroke; stroke: var(--st-face); stroke-linejoin: round; pointer-events: none; }
.ide-geo .geo-info { min-height: 1.6em; margin: 6px 0; text-align: center; } .ide-geo .geo-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px; font-size: .92em; } .ide-geo .geo-legend i { display: inline-block; width: 18px; height: 14px; margin-right: 5px; border: 1px solid var(--st-line); vertical-align: -2px; }
.ide-geo .geo-table { margin-top: 8px; } .ide-geo .geo-table summary { min-height: 40px; cursor: pointer; font-weight: 600; } .ide-geo table { border-collapse: collapse; } .ide-geo .geo-table td, .ide-geo .geo-table th { padding: 5px 12px; border-bottom: 1px solid var(--st-line); text-align: right; font-variant-numeric: tabular-nums; } .ide-geo .geo-table th { text-align: left; }
.ide-geo .geo-src { margin: 8px 0 0; font-size: .74em; color: var(--st-dim); }
.ide-geo .geo-ask { display: flex; flex-direction: column; align-items: center; padding: 10px; background: var(--st-soft); border-radius: var(--radius, 10px); } .ide-geo .geo-ask b { font-size: 1.5em; }
.ide-geo .geo-done { display: flex; flex-direction: column; align-items: center; padding: 14px; } .ide-geo .geo-done b { font-size: 2em; }
.ide-geo .geo-brushes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 6px; } .ide-geo .geo-brushes .st-row { flex-wrap: nowrap; margin: 0; } .ide-geo .geo-brushes input { flex: 1; min-width: 0; } .ide-geo .geo-brush { width: 44px; height: 44px; min-height: 44px; flex: none; padding: 0; border: 2px solid var(--st-line); border-radius: 50%; color: #212529; font-weight: 700; cursor: pointer; } .ide-geo .geo-brush[aria-pressed="true"] { border-color: currentColor; }
.ide-geo .tl-line { list-style: none; margin: 10px 0; padding: 0 0 0 16px; border-left: 4px solid var(--st-main); } .ide-geo .tl-line li { position: relative; padding: 0 0 16px 8px; } .ide-geo .tl-line li::before { content: ''; position: absolute; left: -25px; bottom: calc(100% - 1.4em); width: 14px; height: 14px; border-radius: 50%; background: var(--st-main); display: none; }
.ide-geo .tl-year { display: inline-block; padding: 2px 12px; margin-left: -8px; border-radius: 999px; background: var(--st-main); color: var(--on-primary, #fff); font-weight: 700; } .ide-geo .tl-body { margin-top: 4px; } .ide-geo .tl-body b { font-size: 1.1em; } .ide-geo .tl-body p { margin: 2px 0 0; } .ide-geo .tl-gap { display: block; margin-bottom: 8px; color: var(--st-dim); }
.ide-geo .tl-order { list-style: none; margin: 8px 0; padding: 0; display: grid; gap: 8px; } .ide-geo .tl-card { display: flex; align-items: center; gap: 8px; min-height: 56px; padding: 6px 10px; border: 1px solid var(--st-line); border-radius: var(--radius, 10px); background: var(--st-face); list-style: none; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; } .ide-geo .tl-card small { display: block; } .ide-geo .tl-grip { color: var(--st-dim); font-size: 1.3em; } .ide-geo .tl-card.good { border: 2px solid var(--st-ok); } .ide-geo .tl-card.bad { border: 2px solid var(--st-no); }`;

export default {
  id: 'socialMap',
  icon: '🗺',
  title: '지도·연표',
  desc: '우리나라 시·도 지도에 표를 붙여 넣어 통계 지도를 만들고, 지역 이름 맞히기와 백지도 색칠을 합니다. 연표를 만들어 보고, 사건 카드를 끌어 차례를 맞춥니다. 2026년 10월 기준 16개 시·도이고 독도가 들어 있으며, 인터넷 지도를 쓰지 않아 오프라인에서도 됩니다.',
  keywords: ['연표', '통계 지도', '통계지도', '백지도', '시·도별', '시도별', '지역별 인구', '행정구역', '우리나라 지도', '대한민국 지도', '단계구분도', '사건 순서', '역사 순서', '한국사', '세계사', '사회 시간', '사회 수업',
    { all: [['지역', '시도', '도시'], ['지도에', '지도로', '지도 위']], none: ['길찾기', '길 찾기'] }],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['geo:pick', 'geo:answer', 'geo:done', 'geo:paint', 'geo:data', 'geo:order', 'geo:timeline'], states: [] },
  guide: `- 🗺 지도·연표: 우리나라 지도를 SVG 로 지어내거나(모양이 틀림) 인터넷 지도·이미지를 불러오지 말고 app.geo 를 쓰세요.
  · 시·도 지도: const m = app.geo.map('#칸', { key: 'pop', title: '시·도별 인구', unit: '천 명', data: { 서울: 9300, 부산: 3250, … }, modes: ['stat','quiz','paint'], steps: 5, edit: true }) → 통계 지도(누르면 값·순위, 나누는 법 바꾸기, 표 붙여 넣기)·이름 맞히기·색칠하기(색마다 뜻 적기) 탭과 확대 단추. 지금은 16개 시·도('전남광주통합특별시'가 하나)이고, 자료에 '광주'와 '전남'이 따로 있으면 통합 전 17개로 저절로 그립니다. 시·군·구와 세계 지도는 없습니다. 통계 숫자는 지어내지 마세요: 요청에 숫자가 없으면 data 를 비워 두거나 제목에 '예시 자료'라고 분명히 적으세요. 화면 아래 '지도 자료' 출처 줄은 지우거나 가리지 마세요. m.set({ 서울: 1, … })·m.data()·m.paint()·m.show('quiz'). 이벤트: 'geo:pick' { name, value }, 'geo:answer' { name, picked, ok }, 'geo:done' { total, right, wrong }. 지역 이름 목록은 app.geo.regions().
  · 연표: const t = app.geo.timeline('#칸', { key: 'joseon', title: '조선 시대', events: [{ year: '1392', title: '조선 건국', desc: '짧은 설명' }, { year: '기원전 57', title: '…' }, { year: '1919.3.1', title: '…' }], modes: ['view','order'], count: 6(차례 맞추기에 나오는 카드 수), edit: true }) → 해 차례로 보기(몇 년 뒤인지 함께)와 카드 끌어 차례 맞추기. 해를 확실히 모르는 사건은 넣지 마세요. t.set([…])·t.events(). 이벤트 'geo:order' { ok, right, total }. 학생 화면은 둘 다 edit: false.`,
};
