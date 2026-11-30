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
