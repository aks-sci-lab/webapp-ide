// 시뮬레이션 #4용 가상 학교 앱 "학교 계산 도우미" — 계산·자료 처리 로직이 많은 앱.
// 화면 4개(시험 배정 · 성적 처리 · 실험 분석 · 칠판 화면)와 창 2개(선생님 창 + window.open 으로 띄우는 칠판 창,
// BroadcastChannel 로 맞춤)를 쓴다. 고사장 배정(CSV 읽기·나누기), 가중 성적(동점·백분위·되돌리기),
// 실험 자료 회귀분석, 구글 시트 저장(실패하면 다시 보내기)에 찾기 어려운 계산 실수를 일부러 심었다.
// BUGS[].caught(report) 는 "점검 결과의 어느 항목이 이 버그를 가리키면 잡은 것으로 치는지" 를 미리 정해 둔 것.
const ex = (r, id) => r.explore?.regions?.find((x) => x.id === id) || { errors: [], reloadReverted: [], reloadWarnings: [], deadButtons: [], warnings: [], security: [], logic: [] };
const logic = (r, id, kind) => (ex(r, id).logic || []).filter((e) => !kind || kind.test(e.kind));
const has = (list, re) => (list || []).some((e) => re.test(typeof e === 'string' ? e : `${e.when || ''} ${e.message || ''} ${e.kind || ''}`));

export const BUGS = [
  // ── 시험 배정 ──
  { id: 'E1', region: 'exam-input', kind: 'CSV(따옴표)', desc: '쉼표로만 나눠서 "김민수" 처럼 따옴표로 감싼 칸(엑셀이 이름에 쉼표·공백이 있으면 붙임)이 따옴표째 들어감',
    caught: (r) => logic(r, 'exam-input', /^variant-quote$/).length > 0 },
  { id: 'E2', region: 'exam-input', kind: 'CSV(끝 빈 줄) · 하나 차이', desc: '엑셀에서 복사하면 끝에 빈 줄이 붙는데 이것도 학생 1명으로 셈 → "11명", 빈 자리 하나',
    caught: (r) => logic(r, 'exam-input', /^variant-blank$/).length > 0 },
  { id: 'E3', region: 'exam-input', kind: 'CSV(윈도우 줄바꿈)', desc: '엑셀·메모장(윈도우)에서 저장한 CSV 파일은 줄 끝이 \\r\\n 인데 \\n 으로만 나눔 → 마지막 열 이름이 "반\\r" 이 되어 반을 못 찾고(undefined), 끝 줄바꿈도 학생 1명으로 셈',
    caught: (r) => logic(r, 'exam-input', /^variant-crlf$/).length > 0 },
  { id: 'E4', region: 'exam-input', kind: '하나 차이(나머지 버림)', desc: '고사장 수를 Math.floor(학생 수 / 정원) 으로 구함 → 10명·4명씩이면 고사장 2개, 남은 2명은 어디에도 배정되지 않음',
    caught: (r) => logic(r, 'exam-input', /^conserve$/).length > 0 || logic(r, 'exam-input', /^variant-order$/).length > 0 },
  { id: 'E5', region: 'exam-input', kind: '규칙(같은 반 떨어뜨리기)', desc: '"같은 반이 한 고사장에 몰리지 않게" 하라고 했는데 반 순서로 정렬만 해서 오히려 한 반이 한 고사장에 모임 (앱 규칙을 알아야 함)',
    caught: () => false },
  { id: 'E6', region: 'exam-input', kind: '날짜(시간대)', desc: 'toISOString().slice(0, 10) 으로 오늘 날짜를 만듦 → 한국 시간 아침 9시 전에는 어제 날짜가 나옴',
    caught: (r) => (r.logicIssues || []).some((i) => i.region === 'exam-input' && i.kind === 'utc-date') },
  { id: 'E7', region: 'exam-input', kind: '경쟁 상태(빠른 두 번 클릭)', desc: '배정 버튼이 잠깐 기다렸다(await) 결과를 쌓는데, 기다리는 동안 또 누르면 두 번 쌓여 고사장이 6개·학생이 두 번씩',
    caught: (r) => logic(r, 'exam-input', /^race$/).length > 0 },
  { id: 'W1', region: 'exam-board', kind: '창 2개(새 창 첫 화면)', desc: '칠판 창은 배정이 "바뀔 때" 오는 메시지만 들음 → 배정한 뒤에 칠판 창을 열면 다음에 다시 배정할 때까지 "기다리는 중"',
    caught: (r) => logic(r, 'exam-board', /^window-stale$/).length > 0 || logic(r, 'exam-input', /^window-stale$/).length > 0 },
  // ── 성적 처리 ──
  { id: 'G1', region: 'grade-rank', kind: '소수 계산 오차', desc: '87×0.6+93×0.4 같은 계산 결과를 그대로 보여 줌 → "89.19999999999999점"',
    caught: (r) => logic(r, 'grade-rank', /^float$/).length > 0 },
  { id: 'G2', region: 'grade-rank', kind: '동점 처리', desc: '정렬한 순서대로 1, 2, 3… 을 매김 → 89점 세 명이 3등·4등·5등',
    caught: (r) => logic(r, 'grade-rank', /^rank-tie$/).length > 0 },
  { id: 'G3', region: 'grade-rank', kind: '하나 차이(백분위)', desc: '상위 % 를 등수 / (인원 - 1) 로 계산 → 꼴찌가 "상위 114.3%"',
    caught: (r) => logic(r, 'grade-rank', /^percent-range$/).length > 0 },
  { id: 'G4', region: 'grade-rank', kind: '정렬(숫자를 글자로)', desc: '중앙값을 구하려고 점수 배열을 .sort() 로 정렬 → "100" 이 "72.4" 보다 앞에 와서 중앙값이 틀림',
    caught: (r) => logic(r, 'grade-rank', /^sort-default$/).length > 0 },
  { id: 'G5', region: 'grade-rank', kind: '정렬(비교 함수)', desc: 'sort((a, b) => a.total < b.total) 처럼 참/거짓을 돌려줌 → 음수가 없어 순서가 제대로 안 바뀜',
    caught: (r) => logic(r, 'grade-rank', /^sort-cmp$/).length > 0 },
  { id: 'G6', region: 'grade-input', kind: '되돌리기', desc: '되돌리기 기록에 지금 배열을 그대로 넣고(복사 안 함) 그 배열을 고침 → 되돌리기를 눌러도 화면이 그대로',
    caught: (r) => logic(r, 'grade-input', /^undo|^redo/).length > 0 },
  { id: 'G7', region: 'grade-input', kind: '규칙(반영비율 합)', desc: '반영비율 합이 100% 가 아니어도(70+40) 경고 없이 계산 (앱 규칙을 알아야 함)',
    caught: () => false },
  // ── 실험 분석 ──
  { id: 'X1', region: 'lab-result', kind: '하나 차이(첫 점 빠뜨림)', desc: '합을 구하는 반복문이 i = 1 부터 시작 → 첫 번째 측정값이 빠진 기울기·절편',
    caught: (r) => logic(r, 'lab-data', /^variant-order$/).length > 0 || logic(r, 'lab-result', /^variant-order$/).length > 0 },
  { id: 'X2', region: 'lab-result', kind: '규칙(표본 표준편차)', desc: '"표본 표준편차" 라고 적어 놓고 n 으로 나눔 (n-1 이어야 함, 앱 규칙을 알아야 함)',
    caught: () => false },
  { id: 'X3', region: 'lab-data', kind: '다시 보내기(중복 저장)', desc: '시트 저장이 중간에 한 번 실패하면 처음 줄부터 다시 보냄 → 앞에서 이미 저장된 줄이 시트에 두 번 들어감',
    caught: (r) => logic(r, 'lab-data', /^retry-dup$/).length > 0 },
  { id: 'X4', region: 'lab-result', kind: '경계값(값이 모두 같음·한 줄)', desc: 'y 가 모두 같거나 자료가 한 줄이면 0/0 → "R² = NaN", "기울기 NaN"',
    caught: (r) => has(ex(r, 'lab-result').errors, /NaN|Infinity/) },
];

const NAV = {
  html: String.raw`<nav class="tabs"><button data-go="exam">시험 배정</button><button data-go="grade">성적 처리</button><button data-go="lab">실험 분석</button></nav>`,
  css: String.raw`:scope { display:flex; align-items:center; padding:0 12px; }
.tabs { display:flex; gap:8px; }
.tabs button { min-height:40px; padding:0 16px; }
.tabs button.on { background:#4f46e5; color:#fff; }`,
  js: String.raw`const btns = root.querySelectorAll('[data-go]');
btns.forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));
const mark = (s) => btns.forEach((b) => b.classList.toggle('on', b.dataset.go === s));
app.on('screen:change', mark);
mark(app.getScreen ? app.getScreen() : 'exam');`,
};

const EXAM_CSV = `번호,이름,반
1,김민수,1
2,이지영,1
3,박하준,2
4,최유진,2
5,정서연,3
6,강도윤,3
7,조하은,1
8,윤지호,2
9,장서윤,3
10,임준서,1`;

const EXAM_HTML = String.raw`<h2>고사장 배정</h2>
<p class="hint">번호,이름,반 순서의 CSV 를 붙여 넣거나 파일을 고르세요.</p>
<textarea id="examCsv" rows="11" aria-label="학생 명단 CSV">${EXAM_CSV}</textarea>
<label>CSV 파일 <input id="examFile" type="file" accept=".csv,text/csv"></label>
<label>한 고사장 인원 <input id="roomCap" type="number" min="1" value="4"></label>
<div class="row"><button id="assignBtn">고사장 배정</button><button id="openBoard">칠판에 띄우기</button></div>
<p id="examInfo"></p>
<p id="examDate"></p>`;
const EXAM_CSS = String.raw`:scope { padding:12px; overflow:auto; }
textarea { width:100%; font-family:monospace; }
label { display:block; margin:6px 0; }
.row { display:flex; gap:8px; margin:8px 0; }
.row button { min-height:40px; padding:0 14px; }`;

const ROOMS = {
  html: String.raw`<h2>고사장별 명단</h2><div id="roomList" class="rooms"></div>`,
  css: String.raw`:scope { padding:12px; overflow:auto; }
.rooms { display:grid; grid-template-columns:repeat(auto-fill, minmax(160px, 1fr)); gap:8px; }
.room { border:1px solid #ddd; border-radius:8px; padding:8px; }
.room h3 { margin:0 0 4px; font-size:15px; }`,
  js: String.raw`const box = root.querySelector('#roomList');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function draw(rooms) {
  box.innerHTML = (rooms || []).map((r) => '<div class="room"><h3>' + r.room + '고사장</h3><ol>' + r.seats.map((s) => '<li>' + esc(s.no) + '번 ' + esc(s.name) + ' (' + esc(s.cls) + '반)</li>').join('') + '</ol></div>').join('') || '<p class="empty">아직 배정하지 않았습니다</p>';
}
app.on('state:rooms', draw);
draw([]);`,
};

const BOARD_HTML = String.raw`<div class="board"><h1>시험 고사장 안내</h1><p id="boardDate"></p><div id="boardRooms" class="grid"><p class="wait">배정을 기다리는 중…</p></div></div>`;
const BOARD_CSS = String.raw`:scope { padding:24px; background:#111827; color:#f9fafb; overflow:auto; }
h1 { font-size:40px; margin:0 0 8px; }
.grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:16px; font-size:22px; }
.broom { border:2px solid #374151; border-radius:12px; padding:12px; }`;
const BOARD_SHOW = String.raw`const box = root.querySelector('#boardRooms');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function show(d) {
  if (!d || !Array.isArray(d.rooms)) return;
  root.querySelector('#boardDate').textContent = d.date || '';
  box.innerHTML = d.rooms.map((r) => '<div class="broom"><b>' + r.room + '고사장</b><br>' + r.seats.map((s) => esc(s.name)).join(', ') + '</div>').join('');
}`;

const GRADE_INPUT = {
  html: String.raw`<h2>성적 입력</h2>
<div class="w">반영비율 지필 <input id="wExam" type="number" value="60" min="0" max="100">% · 수행 <input id="wTask" type="number" value="40" min="0" max="100">%</div>
<table id="gradeTable"><thead><tr><th>이름</th><th>지필(100점)</th><th>수행(100점)</th></tr></thead><tbody></tbody></table>
<div class="row"><button id="addRow">학생 추가</button><button id="undoBtn">되돌리기</button><button id="redoBtn">다시 실행</button></div>`,
  css: String.raw`:scope { padding:12px; overflow:auto; }
.w input { width:64px; }
table { border-collapse:collapse; width:100%; margin:8px 0; }
td, th { border:1px solid #e5e7eb; padding:4px 6px; }
td input { width:72px; }
.row { display:flex; gap:8px; }
.row button { min-height:40px; padding:0 14px; }`,
};
const GRADE_DEFAULT = String.raw`const DEFAULT = [
  { name: '김민수', exam: 87, task: 93 }, { name: '이지영', exam: 92, task: 85 }, { name: '박하준', exam: 78, task: 88 },
  { name: '최유진', exam: 100, task: 100 }, { name: '정서연', exam: 85, task: 95 }, { name: '강도윤', exam: 95, task: 80 },
  { name: '조하은', exam: 70, task: 76 }, { name: '윤지호', exam: 91, task: 86 },
];`;

const RANK = {
  html: String.raw`<h2>석차·등급</h2>
<table id="rankTable"><thead><tr><th>석차</th><th>이름</th><th>환산 점수</th><th>상위 %</th><th>등급</th></tr></thead><tbody></tbody></table>
<p id="median"></p>`,
  css: String.raw`:scope { padding:12px; overflow:auto; }
table { border-collapse:collapse; width:100%; }
td, th { border:1px solid #e5e7eb; padding:4px 6px; text-align:center; }`,
};

const LAB_CSV = `시간(s),거리(m)
1,2.1
2,3.9
3,6.2
4,8.1
5,9.8`;
const LAB_DATA_HTML = String.raw`<h2>실험 자료</h2>
<textarea id="labCsv" rows="9" aria-label="측정값 (x,y)">${LAB_CSV}</textarea>
<div class="row"><button id="analyze">분석</button><button id="sendSheet">시트에 저장</button></div>
<p id="labMsg"></p>`;
const LAB_DATA_CSS = String.raw`:scope { padding:12px; overflow:auto; }
textarea { width:100%; font-family:monospace; }
.row { display:flex; gap:8px; margin:8px 0; }
.row button { min-height:40px; padding:0 14px; }`;
const LAB_PARSE = String.raw`const SHEET_URL = 'https://script.google.com/macros/s/AKfycbx-sim-deploy-id/exec';
const dataIn = root.querySelector('#labCsv');
const msg = root.querySelector('#labMsg');
function parse(text) {
  return text.trim().split(/\r?\n/).slice(1)
    .map((l) => l.split(',').map((v) => Number(v.trim())))
    .filter((p) => p.length >= 2 && p.every(Number.isFinite))
    .map(([x, y]) => ({ x, y }));
}
root.querySelector('#analyze').addEventListener('click', () => {
  const pts = parse(dataIn.value);
  app.set('lab', pts);
  msg.textContent = pts.length + '개 측정값을 분석했습니다';
});`;

const LAB_RESULT = {
  html: String.raw`<h2>분석 결과</h2>
<p id="fitText">분석을 누르세요</p>
<p id="sdText"></p>
<canvas id="labChart" width="420" height="260"></canvas>`,
  css: String.raw`:scope { padding:12px; overflow:auto; }
canvas { border:1px solid #e5e7eb; max-width:100%; }`,
  draw: String.raw`function draw(pts, f) {
  const cv = root.querySelector('#labChart');
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  if (!pts.length) return;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(...ys) || 1;
  const X = (x) => 30 + (x - x0) / ((x1 - x0) || 1) * (cv.width - 60), Y = (y) => cv.height - 30 - (y - y0) / ((y1 - y0) || 1) * (cv.height - 60);
  g.fillStyle = '#4f46e5';
  for (const p of pts) { g.beginPath(); g.arc(X(p.x), Y(p.y), 4, 0, 7); g.fill(); }
  if (f && Number.isFinite(f.slope)) { g.strokeStyle = '#ef4444'; g.beginPath(); g.moveTo(X(x0), Y(f.slope * x0 + f.icpt)); g.lineTo(X(x1), Y(f.slope * x1 + f.icpt)); g.stroke(); }
}`,
};

// ─────────────────────────── 버그를 심은 판 ───────────────────────────
export const REGION_CODE = {
  'nav-exam': NAV, 'nav-grade': NAV, 'nav-lab': NAV,

  'exam-input': {
    html: EXAM_HTML, css: EXAM_CSS,
    js: String.raw`const csvIn = root.querySelector('#examCsv');
const info = root.querySelector('#examInfo');
const ch = new BroadcastChannel('exam-board');
let students = [];
let rooms = [];
const today = new Date().toISOString().slice(0, 10); // E6: UTC 날짜 → 한국 시간 아침 9시 전에는 어제
root.querySelector('#examDate').textContent = '시험일 ' + today;
function parseCsv(text) {
  const lines = text.split('\n');                 // E2: 끝 빈 줄도 한 명으로 셈, E3: \r\n 이면 \r 이 남음
  const head = lines[0].split(',');               // E1: 따옴표로 감싼 칸을 그대로 둠
  const iNo = head.indexOf('번호'), iName = head.indexOf('이름'), iCls = head.indexOf('반'); // E3: '반\r' 이라 '반' 을 못 찾음
  return lines.slice(1).map((l) => { const c = l.split(','); return { no: c[iNo], name: c[iName] || '', cls: c[iCls] }; });
}
// 같은 반끼리 한 고사장에 몰리지 않게 섞어서 정원만큼 나눈다
function assignRooms(list, cap) {
  const order = list.slice().sort((a, b) => String(a.cls).localeCompare(String(b.cls)) || a.no - b.no); // E5: 반별로 몰아 놓음
  const count = Math.floor(order.length / cap) || 1; // E4: 나머지 학생이 빠짐
  const out = [];
  for (let r = 0; r < count; r++) out.push({ room: r + 1, seats: order.slice(r * cap, (r + 1) * cap) });
  return out;
}
root.querySelector('#examFile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  csvIn.value = await f.text();
  info.textContent = parseCsv(csvIn.value).length + '명을 불러왔습니다 — 고사장 배정을 누르세요';
});
root.querySelector('#assignBtn').addEventListener('click', async () => {
  const cap = Math.max(1, Number(root.querySelector('#roomCap').value) || 4);
  students = parseCsv(csvIn.value);
  rooms = [];
  info.textContent = '배정 중…';
  await new Promise((r) => setTimeout(r, 200)); // 버튼 누른 표시가 먼저 보이게
  for (const room of assignRooms(students, cap)) rooms.push(room); // E7: 기다리는 동안 또 누르면 두 번 쌓임
  info.textContent = students.length + '명 → ' + rooms.length + '개 고사장';
  app.set('rooms', rooms);
  ch.postMessage({ rooms, date: '시험일 ' + today });
});
root.querySelector('#openBoard').addEventListener('click', () => {
  window.open(location.pathname + '?screen=board', 'exam-board', 'width=1200,height=800');
});`,
  },
  'exam-rooms': ROOMS,
  'exam-board': {
    html: BOARD_HTML, css: BOARD_CSS,
    js: String.raw`${BOARD_SHOW}
const ch = new BroadcastChannel('exam-board');
ch.onmessage = (e) => show(e.data); // W1: 새 창이 열릴 때 지금 배정 결과를 달라고 하지 않음`,
  },

  'grade-input': {
    ...GRADE_INPUT,
    js: String.raw`${GRADE_DEFAULT}
const tbody = root.querySelector('#gradeTable tbody');
const wExam = root.querySelector('#wExam'), wTask = root.querySelector('#wTask');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let rows = app.store.get('grade:rows', null);
if (!Array.isArray(rows)) rows = DEFAULT.map((r) => ({ ...r }));
const undo = [], redo = [];
function publish() { app.set('grades', { rows, weights: { exam: Number(wExam.value) || 0, task: Number(wTask.value) || 0 } }); } // G7: 합이 100 인지 안 봄
function draw() {
  tbody.innerHTML = rows.map((r, i) => '<tr><td>' + esc(r.name) + '</td><td><input type="number" data-i="' + i + '" data-k="exam" value="' + r.exam + '"></td><td><input type="number" data-i="' + i + '" data-k="task" value="' + r.task + '"></td></tr>').join('');
}
function commit() { app.store.set('grade:rows', rows); draw(); publish(); }
function remember() { undo.push(rows); redo.length = 0; } // G6: 복사하지 않고 지금 배열을 그대로 넣음
tbody.addEventListener('change', (e) => {
  const t = e.target;
  if (!t.dataset.k) return;
  remember();
  rows[Number(t.dataset.i)][t.dataset.k] = Number(t.value) || 0;
  commit();
});
root.querySelector('#addRow').addEventListener('click', () => { remember(); rows.push({ name: '새 학생 ' + (rows.length + 1), exam: 0, task: 0 }); commit(); });
root.querySelector('#undoBtn').addEventListener('click', () => { if (!undo.length) return; redo.push(rows); rows = undo.pop(); commit(); });
root.querySelector('#redoBtn').addEventListener('click', () => { if (!redo.length) return; undo.push(rows); rows = redo.pop(); commit(); });
wExam.addEventListener('input', publish);
wTask.addEventListener('input', publish);
draw();
publish();`,
  },
  'grade-rank': {
    ...RANK,
    js: String.raw`const tbody = root.querySelector('#rankTable tbody');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const level = (pct) => pct <= 4 ? 1 : pct <= 11 ? 2 : pct <= 23 ? 3 : pct <= 40 ? 4 : pct <= 60 ? 5 : pct <= 77 ? 6 : pct <= 89 ? 7 : pct <= 96 ? 8 : 9;
app.on('state:grades', (g) => {
  if (!g || !Array.isArray(g.rows)) return;
  const list = g.rows.map((r) => ({ name: r.name, total: r.exam * (g.weights.exam / 100) + r.task * (g.weights.task / 100) }));
  list.sort((a, b) => a.total < b.total);                       // G5: 참/거짓을 돌려주는 비교 함수
  list.forEach((x, i) => { x.rank = i + 1; x.pct = x.rank / (list.length - 1) * 100; }); // G2: 동점 무시, G3: 인원-1 로 나눔
  const totals = list.map((x) => x.total).sort();               // G4: 숫자를 글자 순서로 정렬
  const median = totals[Math.floor(totals.length / 2)];
  tbody.innerHTML = list.map((x) => '<tr><td>' + x.rank + '</td><td>' + esc(x.name) + '</td><td>' + x.total + '</td><td>' + x.pct.toFixed(1) + '</td><td>' + level(x.pct) + '</td></tr>').join(''); // G1: 소수 오차를 그대로 보여 줌
  root.querySelector('#median').textContent = '중앙값 ' + median + '점';
});`,
  },

  'lab-data': {
    html: LAB_DATA_HTML, css: LAB_DATA_CSS,
    js: String.raw`${LAB_PARSE}
async function sendAll(pts, tries = 0) {
  for (const p of pts) {
    try {
      await fetch(SHEET_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ x: p.x, y: p.y }) });
    } catch (e) {
      if (tries < 3) { msg.textContent = '전송 실패, 다시 시도합니다…'; setTimeout(() => sendAll(pts, tries + 1), 1000); return; } // X3: 처음부터 다시 보냄
      msg.textContent = '저장하지 못했습니다: ' + e.message;
      return;
    }
  }
  msg.textContent = pts.length + '줄을 시트에 저장했습니다';
}
root.querySelector('#sendSheet').addEventListener('click', () => { msg.textContent = '저장 중…'; sendAll(parse(dataIn.value)); });`,
  },
  'lab-result': {
    html: LAB_RESULT.html, css: LAB_RESULT.css,
    js: String.raw`${LAB_RESULT.draw}
function fit(pts) {
  const n = pts.length;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (let i = 1; i < n; i++) { const p = pts[i]; sx += p.x; sy += p.y; sxy += p.x * p.y; sxx += p.x * p.x; } // X1: 첫 점을 빠뜨림
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const icpt = (sy - slope * sx) / n;
  const mean = pts.reduce((a, p) => a + p.y, 0) / n;
  let ssTot = 0, ssRes = 0;
  for (const p of pts) { ssTot += (p.y - mean) ** 2; ssRes += (p.y - (slope * p.x + icpt)) ** 2; }
  const r2 = 1 - ssRes / ssTot;                                    // X4: y 가 모두 같으면 0/0
  const sd = Math.sqrt(ssTot / n);                                 // X2: 표본 표준편차는 n-1 로 나눠야 함
  return { slope, icpt, r2, sd };
}
app.on('state:lab', (pts) => {
  if (!Array.isArray(pts)) return;
  const f = fit(pts);
  root.querySelector('#fitText').textContent = '기울기 ' + f.slope.toFixed(3) + ' · 절편 ' + f.icpt.toFixed(3) + ' · R² = ' + f.r2.toFixed(3);
  root.querySelector('#sdText').textContent = 'y 표본 표준편차 ' + f.sd.toFixed(3);
  draw(pts, f);
});`,
  },
};

// ─────────────────────────── 고친 판 (오탐 확인용) ───────────────────────────
export const CLEAN_CODE = {
  ...REGION_CODE,
  'exam-input': {
    html: EXAM_HTML, css: EXAM_CSS,
    js: String.raw`const csvIn = root.querySelector('#examCsv');
const info = root.querySelector('#examInfo');
const ch = new BroadcastChannel('exam-board');
let rooms = [];
let busy = false;
const d = new Date();
const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
root.querySelector('#examDate').textContent = '시험일 ' + today;
// 따옴표로 감싼 칸("김, 민수"), \r\n 줄바꿈, 맨 앞 BOM, 빈 줄을 처리하는 CSV 읽기
function splitCsv(text) {
  const out = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); out.push(row);
  return out.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v));
}
function parseCsv(text) {
  const [head = [], ...body] = splitCsv(text);
  const iNo = head.indexOf('번호'), iName = head.indexOf('이름'), iCls = head.indexOf('반');
  return body.map((c) => ({ no: c[iNo] ?? '', name: c[iName] ?? '', cls: c[iCls] ?? '' })).filter((s) => s.name);
}
// 반마다 줄을 세운 뒤 한 명씩 번갈아 뽑아 같은 반이 한 고사장에 몰리지 않게 한다
function assignRooms(list, cap) {
  const byCls = new Map();
  for (const s of list.slice().sort((a, b) => Number(a.no) - Number(b.no))) byCls.set(s.cls, [...(byCls.get(s.cls) || []), s]);
  const queues = [...byCls.values()];
  const order = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) order.push(q.shift());
  const count = Math.ceil(order.length / cap);
  const out = [];
  for (let r = 0; r < count; r++) out.push({ room: r + 1, seats: order.slice(r * cap, (r + 1) * cap) });
  return out;
}
root.querySelector('#examFile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  csvIn.value = await f.text();
  info.textContent = parseCsv(csvIn.value).length + '명을 불러왔습니다 — 고사장 배정을 누르세요';
});
const btn = root.querySelector('#assignBtn');
btn.addEventListener('click', async () => {
  if (busy) return;
  busy = true; btn.disabled = true;
  try {
    const cap = Math.max(1, Number(root.querySelector('#roomCap').value) || 4);
    const students = parseCsv(csvIn.value);
    info.textContent = '배정 중…';
    await new Promise((r) => setTimeout(r, 200));
    rooms = assignRooms(students, cap);
    info.textContent = students.length + '명 → ' + rooms.length + '개 고사장';
    app.set('rooms', rooms);
    ch.postMessage({ type: 'rooms', rooms, date: '시험일 ' + today });
  } finally { busy = false; btn.disabled = false; }
});
// 칠판 창이 새로 열리며 "지금 상태 주세요" 하면 지금 배정 결과를 보낸다
ch.addEventListener('message', (e) => { if (e.data && e.data.type === 'hello' && rooms.length) ch.postMessage({ type: 'rooms', rooms, date: '시험일 ' + today }); });
root.querySelector('#openBoard').addEventListener('click', () => {
  window.open(location.pathname + '?screen=board', 'exam-board', 'width=1200,height=800');
});`,
  },
  'exam-board': {
    html: BOARD_HTML, css: BOARD_CSS,
    js: String.raw`${BOARD_SHOW}
const ch = new BroadcastChannel('exam-board');
ch.addEventListener('message', (e) => { if (e.data && e.data.type === 'rooms') show(e.data); });
ch.postMessage({ type: 'hello' });`,
  },
  'grade-input': {
    ...GRADE_INPUT,
    js: String.raw`${GRADE_DEFAULT}
const tbody = root.querySelector('#gradeTable tbody');
const wExam = root.querySelector('#wExam'), wTask = root.querySelector('#wTask');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let rows = app.store.get('grade:rows', null);
if (!Array.isArray(rows)) rows = DEFAULT.map((r) => ({ ...r }));
const undo = [], redo = [];
const copy = (list) => list.map((r) => ({ ...r }));
function publish() { app.set('grades', { rows, weights: { exam: Number(wExam.value) || 0, task: Number(wTask.value) || 0 } }); }
function draw() {
  tbody.innerHTML = rows.map((r, i) => '<tr><td>' + esc(r.name) + '</td><td><input type="number" data-i="' + i + '" data-k="exam" value="' + r.exam + '"></td><td><input type="number" data-i="' + i + '" data-k="task" value="' + r.task + '"></td></tr>').join('');
}
function commit() { app.store.set('grade:rows', rows); draw(); publish(); }
function remember() { undo.push(copy(rows)); redo.length = 0; }
tbody.addEventListener('change', (e) => {
  const t = e.target;
  if (!t.dataset.k) return;
  remember();
  rows[Number(t.dataset.i)][t.dataset.k] = Number(t.value) || 0;
  commit();
});
root.querySelector('#addRow').addEventListener('click', () => { remember(); rows.push({ name: '새 학생 ' + (rows.length + 1), exam: 0, task: 0 }); commit(); });
root.querySelector('#undoBtn').addEventListener('click', () => { if (!undo.length) return; redo.push(copy(rows)); rows = undo.pop(); commit(); });
root.querySelector('#redoBtn').addEventListener('click', () => { if (!redo.length) return; undo.push(copy(rows)); rows = redo.pop(); commit(); });
wExam.addEventListener('input', publish);
wTask.addEventListener('input', publish);
draw();
publish();`,
  },
  'grade-rank': {
    ...RANK,
    js: String.raw`const tbody = root.querySelector('#rankTable tbody');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const level = (pct) => pct <= 4 ? 1 : pct <= 11 ? 2 : pct <= 23 ? 3 : pct <= 40 ? 4 : pct <= 60 ? 5 : pct <= 77 ? 6 : pct <= 89 ? 7 : pct <= 96 ? 8 : 9;
const r1 = (v) => Math.round(v * 10) / 10;
app.on('state:grades', (g) => {
  if (!g || !Array.isArray(g.rows)) return;
  const list = g.rows.map((r) => ({ name: r.name, total: r1(r.exam * (g.weights.exam / 100) + r.task * (g.weights.task / 100)) }));
  list.sort((a, b) => b.total - a.total);
  list.forEach((x) => { x.rank = 1 + list.filter((y) => y.total > x.total).length; x.pct = x.rank / list.length * 100; });
  const totals = list.map((x) => x.total).sort((a, b) => a - b);
  const median = totals.length % 2 ? totals[(totals.length - 1) / 2] : r1((totals[totals.length / 2 - 1] + totals[totals.length / 2]) / 2);
  tbody.innerHTML = list.map((x) => '<tr><td>' + x.rank + '</td><td>' + esc(x.name) + '</td><td>' + x.total + '</td><td>' + x.pct.toFixed(1) + '</td><td>' + level(x.pct) + '</td></tr>').join('');
  root.querySelector('#median').textContent = '중앙값 ' + median + '점';
});`,
  },
  'lab-data': {
    html: LAB_DATA_HTML, css: LAB_DATA_CSS,
    js: String.raw`${LAB_PARSE}
// 실패한 줄부터 다시 보낸다 (이미 저장된 줄은 다시 보내지 않음)
async function sendAll(pts, from = 0, tries = 0) {
  for (let i = from; i < pts.length; i++) {
    try {
      await fetch(SHEET_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ x: pts[i].x, y: pts[i].y }) });
    } catch (e) {
      if (tries < 3) { msg.textContent = '전송 실패, ' + (i + 1) + '번째 줄부터 다시 시도합니다…'; setTimeout(() => sendAll(pts, i, tries + 1), 1000); return; }
      msg.textContent = '저장하지 못했습니다 (' + i + '줄까지 저장됨): ' + e.message;
      return;
    }
  }
  msg.textContent = pts.length + '줄을 시트에 저장했습니다';
}
root.querySelector('#sendSheet').addEventListener('click', () => { msg.textContent = '저장 중…'; sendAll(parse(dataIn.value)); });`,
  },
  'lab-result': {
    html: LAB_RESULT.html, css: LAB_RESULT.css,
    js: String.raw`${LAB_RESULT.draw}
function fit(pts) {
  const n = pts.length;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (const p of pts) { sx += p.x; sy += p.y; sxy += p.x * p.y; sxx += p.x * p.x; }
  const den = n * sxx - sx * sx;
  const slope = den ? (n * sxy - sx * sy) / den : NaN;
  const icpt = (sy - slope * sx) / n;
  const mean = sy / n;
  let ssTot = 0, ssRes = 0;
  for (const p of pts) { ssTot += (p.y - mean) ** 2; ssRes += (p.y - (slope * p.x + icpt)) ** 2; }
  return { slope, icpt, r2: ssTot ? 1 - ssRes / ssTot : null, sd: n > 1 ? Math.sqrt(ssTot / (n - 1)) : null };
}
const f3 = (v) => (v == null || !Number.isFinite(v) ? '-' : v.toFixed(3));
app.on('state:lab', (pts) => {
  if (!Array.isArray(pts)) return;
  if (pts.length < 2) { root.querySelector('#fitText').textContent = '측정값이 2개 이상 있어야 직선을 구할 수 있습니다'; root.querySelector('#sdText').textContent = ''; draw(pts, null); return; }
  const f = fit(pts);
  root.querySelector('#fitText').textContent = Number.isFinite(f.slope)
    ? '기울기 ' + f3(f.slope) + ' · 절편 ' + f3(f.icpt) + ' · R² = ' + (f.r2 == null ? '- (y 값이 모두 같음)' : f3(f.r2))
    : 'x 값이 모두 같아 기울기를 구할 수 없습니다';
  root.querySelector('#sdText').textContent = 'y 표본 표준편차 ' + f3(f.sd);
  draw(pts, f);
});`,
  },
};

export const LAYOUT = {
  name: '학교 계산 도우미',
  activeScreen: 'exam',
  regions: [],
  screens: [
    { id: 'exam', title: '시험 배정', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'nav-exam', title: '탭(시험)', x: 0, y: 0, w: 12, h: 1 },
      { id: 'exam-input', title: '명단·배정', x: 0, y: 1, w: 5, h: 11 },
      { id: 'exam-rooms', title: '고사장별 명단', x: 5, y: 1, w: 7, h: 11 },
    ] },
    { id: 'grade', title: '성적 처리', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'nav-grade', title: '탭(성적)', x: 0, y: 0, w: 12, h: 1 },
      { id: 'grade-input', title: '성적 입력', x: 0, y: 1, w: 7, h: 11 },
      { id: 'grade-rank', title: '석차·등급', x: 7, y: 1, w: 5, h: 11 },
    ] },
    { id: 'lab', title: '실험 분석', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'nav-lab', title: '탭(실험)', x: 0, y: 0, w: 12, h: 1 },
      { id: 'lab-data', title: '실험 자료', x: 0, y: 1, w: 4, h: 11 },
      { id: 'lab-result', title: '분석 결과', x: 4, y: 1, w: 8, h: 11 },
    ] },
    { id: 'board', title: '칠판 화면', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'exam-board', title: '칠판 안내', x: 0, y: 0, w: 12, h: 12 },
    ] },
  ],
};

// 영역마다 선생님이 적었을 법한 프롬프트 (모의 AI 가 이 영역 코드를 돌려준다)
export const PROMPTS = {
  'nav-exam': '화면 위 탭 버튼 3개(시험 배정·성적 처리·실험 분석). 누르면 그 화면으로 이동, 지금 화면 버튼은 색칠',
  'nav-grade': '화면 위 탭 버튼 3개(시험 배정·성적 처리·실험 분석). 누르면 그 화면으로 이동, 지금 화면 버튼은 색칠',
  'nav-lab': '화면 위 탭 버튼 3개(시험 배정·성적 처리·실험 분석). 누르면 그 화면으로 이동, 지금 화면 버튼은 색칠',
  'exam-input': '번호,이름,반 CSV 를 붙여 넣거나 파일로 받아서 한 고사장 인원만큼 고사장을 나눈다. 같은 반이 한 고사장에 몰리지 않게 섞기. 오늘 날짜를 시험일로 표시. "칠판에 띄우기" 를 누르면 칠판 화면을 새 창으로 열고, 배정 결과를 그 창에 실시간으로 보낸다(BroadcastChannel)',
  'exam-rooms': 'state:rooms 를 받아 고사장별로 번호·이름·반 목록을 카드로 보여 준다',
  'exam-board': '칠판(프로젝터)용 큰 글씨 화면. 선생님 창에서 BroadcastChannel 로 보낸 배정 결과를 고사장별로 보여 준다',
  'grade-input': '학생별 지필·수행 점수 표(직접 고치기), 반영비율 입력(지필 60%·수행 40%), 학생 추가, 되돌리기·다시 실행. 바뀌면 state:grades 로 보낸다',
  'grade-rank': 'state:grades 를 받아 반영비율로 환산 점수를 내고 석차(동점은 같은 석차)·상위 %·9등급 표, 중앙값을 보여 준다',
  'lab-data': '실험 측정값 x,y CSV 입력, 분석 버튼(state:lab 으로 보냄), 구글 시트(Apps Script 웹 앱)에 한 줄씩 저장. 실패하면 1초 뒤 다시 시도',
  'lab-result': 'state:lab 을 받아 최소제곱 직선(기울기·절편·R²)과 y 의 표본 표준편차를 보여 주고 산점도와 직선을 canvas 에 그린다',
};

export const SKILLS = ['print', 'backup'];

// AI 가 쓴 동작 테스트 (보통 그렇듯 겉모습만 확인해서 계산 실수는 못 잡는다)
export const AI_TESTS = [
  { name: '고사장 배정', steps: [
    { action: 'click', selector: '#assignBtn', value: '' },
    { action: 'expectText', selector: '#examInfo', value: '10명' },
  ] },
  { name: '석차 표가 보임', steps: [
    { action: 'navigate', selector: '', value: 'grade' },
    { action: 'expectCount', selector: '#rankTable tbody tr', value: '8' },
  ] },
  { name: '실험 분석', steps: [
    { action: 'navigate', selector: '', value: 'lab' },
    { action: 'click', selector: '#analyze', value: '' },
    { action: 'expectText', selector: '#fitText', value: '기울기' },
  ] },
];
