// 가져온 앱 점검용 작은 앱: 웹앱제작기 화면이 아니라 앱이 직접 만든 아래 탭 막대(#주소)로 화면 3개를 바꾼다.
// 심은 문제 (BUGGY 판에만):
//  1) "통계" 화면(첫 화면이 아님)의 "평균 내기" 버튼은 학생 자료가 있을 때만 보이고, 누르면 오류가 난다
//  2) "명단" 화면의 "이름 지우기" 버튼은 자료가 있을 때만 보이고, 누르면 아무 일도 안 한다
// 둘 다 빈 자료 · 첫 화면만 보는 점검으로는 찾을 수 없다.
// 문제 아님: "출석 보기" 화면의 "번호순/이름순" 토글은 aria-pressed 만 바꾸고 모양은 CSS 가 바꾼다 (반응 없음으로 보면 안 됨)
export function ownTabsApp({ buggy = true } = {}) {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>우리반 작은 수첩</title>
<style>
body { margin: 0; font-family: sans-serif; }
.screen { padding: 16px 16px 80px; }
.screen[hidden] { display: none; }
.tabbar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; background: #fff; border-top: 1px solid #ccc; }
.tabbar button { flex: 1; min-height: 56px; border: 0; background: none; font-size: 16px; }
.tabbar button.on { color: #3355ff; font-weight: 700; }
.seg button { min-height: 40px; padding: 0 14px; }
.seg button[aria-pressed="true"] { background: #3355ff; color: #fff; }
button { min-height: 40px; }
</style></head>
<body>
<header class="top"><h1>우리반 작은 수첩</h1></header>
<section class="screen" id="scr-roster" data-screen="roster"><h2>명단</h2><div id="roster-body"></div></section>
<section class="screen" id="scr-stats" data-screen="stats" hidden><h2>통계</h2><div id="stats-body"></div></section>
<section class="screen" id="scr-attend" data-screen="attend" hidden><h2>출석 보기</h2>
  <div class="seg" role="group" aria-label="정렬"><button type="button" id="sort-no" aria-pressed="true">번호순</button><button type="button" id="sort-name" aria-pressed="false">이름순</button></div>
  <ol id="attend-list"></ol>
</section>
<nav class="tabbar" aria-label="화면 이동"><div role="tablist" id="tabs"></div></nav>
<script>
const KEY = 'mini-note:v1';
const SCREENS = [{ id: 'roster', label: '명단', icon: '👥' }, { id: 'stats', label: '통계', icon: '📊' }, { id: 'attend', label: '출석', icon: '✅' }];
let S = { students: [] };
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && Array.isArray(j.students)) S = j; } catch {}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
let current = 'roster';
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); for (const k of kids) e.append(k); return e; };
function buildTabs() {
  const box = $('#tabs');
  box.replaceChildren(...SCREENS.map((s) => {
    const b = el('button', { type: 'button', className: s.id === current ? 'on' : '' });
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', 'scr-' + s.id);
    b.setAttribute('aria-selected', String(s.id === current));
    b.append(el('span', { textContent: s.icon + ' ' }), el('span', { className: 'lbl', textContent: s.label }));
    b.addEventListener('click', () => navigate(s.id));
    return b;
  }));
}
function navigate(id) { if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id); show(id); }
function show(id) {
  current = id;
  for (const s of SCREENS) $('#scr-' + s.id).hidden = s.id !== id;
  buildTabs();
  ({ roster: renderRoster, stats: renderStats, attend: renderAttend })[id]();
}
function loadSample() {
  S.students = ['학생01', '학생02', '학생03', '학생04'].map((name, i) => ({ no: i + 1, name, score: 70 + i * 5 }));
  save();
  show(current);
}
function renderRoster() {
  const body = $('#roster-body');
  if (!S.students.length) {
    body.replaceChildren(el('p', { textContent: '아직 학생이 없습니다.' }), el('button', { type: 'button', textContent: '✨ 예시 자료로 둘러보기', onclick: loadSample }));
    return;
  }
  body.replaceChildren(
    el('ul', {}, ...S.students.map((s) => el('li', { textContent: s.no + '. ' + s.name }))),
    el('button', { type: 'button', textContent: '이름 지우기', onclick: ${buggy ? '() => {}' : "() => { S.students = S.students.slice(0, -1); save(); renderRoster(); }"} }),
  );
}
function renderStats() {
  const body = $('#stats-body');
  if (!S.students.length) { body.replaceChildren(el('p', { textContent: '학생 자료가 없습니다.' })); return; }
  const out = el('p', { id: 'avg-out', textContent: '평균: -' });
  body.replaceChildren(out, el('button', { type: 'button', textContent: '평균 내기', onclick: () => {
    ${buggy ? 'const total = S.students.reduce((n, s) => n + s.scores.math, 0);' : 'const total = S.students.reduce((n, s) => n + s.score, 0);'}
    out.textContent = '평균: ' + (total / S.students.length).toFixed(1);
  } }));
}
let sortBy = 'no';
function renderAttend() {
  const list = [...S.students].sort((a, b) => (sortBy === 'no' ? a.no - b.no : a.name.localeCompare(b.name)));
  $('#attend-list').replaceChildren(...list.map((s) => el('li', { textContent: s.name })));
}
for (const [id, key] of [['sort-no', 'no'], ['sort-name', 'name']]) {
  $('#' + id).addEventListener('click', () => {
    sortBy = key;
    for (const b of document.querySelectorAll('.seg button')) { b.setAttribute('aria-pressed', String(b.id === id)); }
  });
}
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (SCREENS.some((s) => s.id === h)) show(h); });
navigate(SCREENS.some((s) => s.id === location.hash.slice(1)) ? location.hash.slice(1) : 'roster');
</script>
</body></html>
`;
}
