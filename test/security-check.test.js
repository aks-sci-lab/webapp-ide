// 🛡 보안 점검 (만든 앱 코드 읽기) 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { securityChecker, checkHtmlSecurity } from '../lib/security.js';
import { REGION_CODE, CLEAN_CODE } from './fixtures/school-calc-app.js';

const js = (code) => securityChecker.check({ sources: [{ name: '영역 t', region: 't', kind: 'js', code }] }).findings;
const highs = (code) => js(code).filter((f) => f.level === 'high');

test('XSS: 데이터를 이스케이프 없이 innerHTML 에 넣으면 🔴', () => {
  const f = highs(`function draw(list) { box.innerHTML = list.map((h) => '<li>' + h.day + '</li>').join(''); }`);
  assert.equal(f.length, 1);
  assert.equal(f[0].category, 'xss');
  assert.match(f[0].title, /h\.day/);
});

test('XSS: esc()·숫자·순번·상수는 안전으로 본다', () => {
  const code = `
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const LABEL = { a: '가', b: '나' };
function draw(list, kind) {
  el.innerHTML = list.map((s, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(s.name) + '</td><td>' + s.avg.toFixed(1) + '</td><td>' + LABEL[kind] + '</td></tr>').join('');
  let html = '';
  for (let k = 0; k < 3; k++) html += '<b>' + k + '</b>';
  el2.innerHTML = html;
  el3.innerHTML = \`<p>\${list.length}명</p>\`;
  el4.innerHTML = '';
}`;
  assert.deepEqual(js(code).filter((f) => f.category === 'xss'), []);
});

test('XSS: 입력칸 값·이벤트 값은 🔴, 모르는 함수 결과는 🟠', () => {
  assert.equal(highs(`btn.addEventListener('click', (e) => { out.innerHTML = '<b>' + input.value + '</b>'; });`).length, 1);
  assert.equal(highs(`el.insertAdjacentHTML('beforeend', \`<li>\${e.target.value}</li>\`)`).length, 1);
  const m = js(`out.innerHTML = makeRow(x);`);
  assert.equal(m[0].level, 'medium');
});

test('글자를 코드로 실행 (eval · setTimeout 문자열)', () => {
  assert.ok(highs(`const v = input.value; eval(v);`).some((f) => f.category === 'code-exec'));
  assert.ok(js(`setTimeout('go()', 100)`).some((f) => f.category === 'code-exec'));
  assert.ok(!js(`setTimeout(() => go(), 100)`).some((f) => f.category === 'code-exec'));
});

test('백업 불러오기: 키 확인 없이 모두 저장하면 🔴, 걸러 내면 통과', () => {
  const bad = `async function restore(file) { const data = JSON.parse(await file.text()); if (data.kind !== 'backup') return; for (const [k, v] of Object.entries(data.items)) localStorage.setItem(k, v); }`;
  assert.ok(highs(bad).some((f) => f.category === 'import'));
  const good = `async function restore(file) { const data = JSON.parse(await file.text()); for (const [k, v] of Object.entries(data.items)) { if (!k.startsWith('myapp:') || typeof v !== 'string') continue; localStorage.setItem(k, v); } }`;
  assert.ok(!js(good).some((f) => f.category === 'import'));
});

test('백업 불러오기: 내용 확인 없이 그대로 쓰면 🔴, 종류만 보면 🟠, 모양을 보면 통과', () => {
  const none = `reader.onload = () => { const d = JSON.parse(reader.result); state = d; app.store.set('all', d); };`;
  assert.equal(js(none).find((f) => f.category === 'import')?.level, 'high');
  const shallow = `reader.onload = () => { const d = JSON.parse(reader.result); if (d.kind !== 'x') return; state = d; app.store.set('all', d); };`;
  assert.equal(js(shallow).find((f) => f.category === 'import')?.level, 'medium');
  const deep = `reader.onload = () => { const d = JSON.parse(reader.result); if (!Array.isArray(d.students) || !d.students.every((s) => typeof s.name === 'string')) return; state = d; };`;
  assert.ok(!js(deep).some((f) => f.category === 'import'));
  // localStorage 에서 읽는 JSON.parse 는 파일 불러오기가 아님
  assert.ok(!js(`const s = JSON.parse(localStorage.getItem('k') || '{}'); state = s;`).some((f) => f.category === 'import'));
});

test('바깥 연결: CDN 스크립트·http·AI 회사·구글 시트를 구분한다', () => {
  const html = `<!doctype html><html><head>
<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
<script src="http://example.com/x.js"></script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto">
</head><body><script>
fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', body: '{}' });
fetch('https://script.google.com/macros/s/abc/exec', { method: 'POST', body: '{}' });
fetch('./local.json');
</script></body></html>`;
  const r = checkHtmlSecurity(html);
  const ext = r.findings.filter((f) => f.category === 'external');
  assert.ok(ext.some((f) => f.level === 'medium' && /cdn\.jsdelivr\.net/.test(f.title)));
  assert.ok(ext.some((f) => f.level === 'high' && /example\.com/.test(f.title)));
  assert.ok(ext.some((f) => f.level === 'low' && /fonts\.googleapis/.test(f.title)));
  assert.ok(ext.some((f) => f.level === 'medium' && /AI 회사/.test(f.title)));
  assert.ok(ext.some((f) => f.level === 'low' && /구글 시트/.test(f.title)));
  assert.equal(ext.length, 5);
});

test('키·개인정보: 코드 속 API 키, localStorage 의 키, 명단·전화번호', () => {
  const key = 'AIza' + 'Sy'.padEnd(35, 'x');
  const r = js(`const KEY = '${key}'; localStorage.setItem('apiKey', input.value);
const names = ['김민수', '이서연', '박지훈', '최유진', '정하늘', '한도윤'];
const tel = '010-1234-5678';`);
  assert.ok(r.some((f) => f.category === 'secret' && f.level === 'high' && !f.title.includes(key)));
  assert.ok(r.some((f) => f.category === 'secret' && f.level === 'medium' && /apiKey/.test(f.title)));
  assert.ok(r.some((f) => f.category === 'privacy' && /6명/.test(f.title)));
  assert.ok(r.some((f) => f.category === 'privacy' && /휴대전화/.test(f.title)));
  // 버튼 이름 같은 낱말 목록은 명단이 아님
  assert.ok(!js(`const tabs = ['저장', '삭제', '취소', '확인', '추가', '수정'];`).some((f) => f.category === 'privacy'));
  // 학교 밖 앱: 가계부 분류·카페 메뉴·재료 이름은 사람 명단이 아니다
  assert.ok(!js(`const CATS = ['식비', '교통', '통신', '주거', '의료', '문화생활', '쇼핑'];`).some((f) => f.category === 'privacy'));
  assert.ok(!js(`const MENU = [{ name: '아메리카노' }, { name: '카페라떼' }, { name: '바닐라라떼' }, { name: '녹차' }, { name: '초코' }];`).some((f) => f.category === 'privacy'));
  assert.ok(js(`const MEMBERS = [{ name: '김민준' }, { name: '이서연' }, { name: '박도윤' }, { name: '최하은' }, { name: '정우진' }];`).some((f) => f.category === 'privacy' && /사람 이름/.test(f.title)));
});

test('우리반 운영판(고친판): 알려진 두 문제(1297줄 innerHTML 날짜, 백업 키 무검사)를 찾는다', async () => {
  const html = await fs.readFile(new URL('./fixtures/class-hub-before-security.html', import.meta.url), 'utf8');
  const r = checkHtmlSecurity(html, '우리반운영판_고친판.html');
  const high = r.findings.filter((f) => f.level === 'high');
  assert.equal(r.status, 'danger');
  assert.equal(high.length, 2, high.map((f) => f.title).join('\n'));
  const xss = high.find((f) => f.category === 'xss');
  assert.equal(xss.region, 'stats');
  assert.equal(xss.line, 1297);
  const imp = high.find((f) => f.category === 'import');
  assert.equal(imp.builtin, true);
  assert.equal(imp.line, 471);
  // 선생님 영역 코드에서는 🟠 헛경보가 없다
  assert.deepEqual(r.findings.filter((f) => f.level === 'medium' && !f.builtin), []);
});

test('보안 수정을 넣으면 🔴 이 사라진다', async () => {
  let html = await fs.readFile(new URL('./fixtures/class-hub-before-security.html', import.meta.url), 'utf8');
  html = html.replace(`'<li>' + h.day + ' '`, `'<li>' + esc(h.day) + ' '`).replace('function drawHist()', "const esc = (s) => String(s ?? '').replace(/[&<>\"]/g, (c) => '&#' + c.charCodeAt(0) + ';');\nfunction drawHist()")
    .replace('for (const [k, v] of Object.entries(data.localStorage)) { try {', 'for (const [k, v] of Object.entries(data.localStorage)) { if (!k.startsWith(NS) || typeof v !== "string") continue; try {');
  const r = checkHtmlSecurity(html);
  assert.equal(r.counts.high, 0, r.findings.filter((f) => f.level === 'high').map((f) => f.title).join('\n'));
});

test('학교 계산 도우미 영역 코드: 값 속성에 그대로 넣는 r.task 만 🔴', () => {
  const sources = [];
  for (const [id, c] of Object.entries({ ...REGION_CODE, ...(CLEAN_CODE || {}) })) {
    sources.push({ name: `영역 ${id}`, region: id, kind: 'js', code: c.js || '' }, { name: `영역 ${id} 화면`, region: id, kind: 'html', code: c.html || '' });
  }
  const high = securityChecker.check({ sources }).findings.filter((f) => f.level === 'high');
  assert.deepEqual(high.map((f) => f.region), ['grade-input']);
  assert.match(high[0].title, /r\.task/);
});

// ── 여러 곳에서 같이 쓰는 화면 그리기 함수 (부르는 곳을 모두 찾아 넘긴 값을 본다) ──
const ESC = `const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');\n`;
const xss = (code) => js(ESC + code).filter((f) => f.category === 'xss');

test('XSS 도우미 함수: 부르는 곳이 모두 이스케이프하면 🟠 를 남기지 않는다 (풀어 받은 매개변수 · o.html)', () => {
  const code = `
function openSheet({ title, html, actions = [] }) { titleEl.textContent = title; body.innerHTML = html; }
function sheet2(o) { body2.innerHTML = o.html || ''; }
function setTop(html) { top.innerHTML = html; }
function a(s) { openSheet({ title: s.name, html: '<p>' + esc(s.name) + '</p>' }); }
function b() { const html = '<b>' + esc(input.value) + '</b>'; openSheet({ title: '추가', html }); sheet2({ html: '<i>안내</i>', wide: true }); }
function c(list) { setTop(list.map((x) => '<li>' + esc(x.memo) + '</li>').join('')); sheet2({ title: 'x' }); }`;
  assert.deepEqual(xss(code), []);
});

test('XSS 도우미 함수: 한 곳이라도 데이터를 그대로 넘기면 🔴 를 그 부르는 줄에 알린다', () => {
  const code = `function openSheet({ title, html }) { body.innerHTML = html; }
function a(s) { openSheet({ title: s.name, html: '<p>' + esc(s.name) + '</p>' }); }
function b(id) {
  const s = S.items.find((x) => x.id === id);
  openSheet({ title: '메모', html: '<p>' + s.memo + '</p>' });
}`;
  const f = xss(code);
  assert.equal(f.length, 1);
  assert.equal(f[0].level, 'high');
  assert.match(f[0].title, /s\.memo/);
  assert.equal(f[0].line, 6); // 데이터를 넘기는 openSheet(…) 줄
  assert.match(f[0].snippet, /body\.innerHTML = html 로 들어감/);
});

test('XSS 도우미 함수: 함수를 값으로 넘겨 부르는 곳을 다 알 수 없으면 그대로 🟠', () => {
  const code = `function show(html) { body.innerHTML = html; }
function a() { show('<b>안내</b>'); }
ACT.show = show;`;
  const f = xss(code);
  assert.equal(f.length, 1);
  assert.equal(f[0].level, 'medium');
});

test('XSS 화면 표: SCREENS[지금탭]() 은 표에 든 함수들이 돌려주는 값을 모두 본다', () => {
  const safe = `var SCREENS = {}, S = { ui: { tab: 'a' }, list: [] };
SCREENS.a = function () { return '<h2>목록</h2>' + S.list.map(function (x) { return '<li>' + esc(x.name) + '</li>'; }).join(''); };
SCREENS.b = function () { return '<p>' + S.list.length + '명</p>'; };
function render() { scr.innerHTML = SCREENS[S.ui.tab](); }`;
  assert.deepEqual(xss(safe), []);
  const bad = safe.replace("esc(x.name)", 'x.name');
  const f = xss(bad);
  assert.equal(f.length, 1);
  assert.equal(f[0].level, 'high');
  assert.equal(f[0].line, 3); // 값이 있는 줄 (표 안의 함수)
});

test('XSS 고정 표: 앱이 정한 글자 표에서 꺼낸 값은 안전, 표에 자료를 넣으면 데이터', () => {
  const code = `const STATUS = [{ id: 'ready', icon: '⏳', label: '준비' }, { id: 'done', icon: '✅', label: '끝' }];
const FITS = [{ id: 'lin', eq: 'y = ax + b' }];
function draw(e) {
  const fit = FITS.filter(function (f) { return f.id === e.fit; })[0];
  box.innerHTML = STATUS.map(function (st) { return '<b>' + st.icon + ' ' + st.label + '</b>'; }).join('') + (fit ? fit.eq : '') + [[1, '작게'], [2, '크게']].map(function (f) { return '<i data-f="' + f[0] + '">' + f[1] + '</i>'; }).join('');
}`;
  assert.deepEqual(xss(code), []);
  const mutated = code + `\nfunction add(v) { STATUS.push({ id: 'x', icon: v, label: v }); }`;
  assert.equal(xss(mutated).filter((f) => f.level === 'high').length, 1);
});

test('XSS 숫자로 다듬는 칸: 불러온 자료를 int(…) 로 다시 다듬는 칸은 안전, 다듬지 않는 칸은 데이터', () => {
  const code = `function int(v, lo, hi, d) { var n = Math.round(Number(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; }
function normalize(e) { return { title: String(e.title || ''), trials: int(e.trials, 1, 5, 3), note: e.note }; }
function more(e, d) { var n = e.trials + Number(d); e.trials = n; }
function draw(e) { box.innerHTML = '<b>' + e.trials + '회</b>'; }
function draw2(e) { box2.innerHTML = '<i>' + e.note + '</i>'; }`;
  const f = xss(code);
  assert.equal(f.length, 1);
  assert.match(f[0].title, /e\.note/);
});
