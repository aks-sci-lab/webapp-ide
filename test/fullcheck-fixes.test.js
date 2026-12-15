// 브라우저로 제작기 전체를 눌러 보며 찾은 문제(2026-12-15 MCP 전체 검사)를 고친 것이 그대로인지 보는 시험.
// 서버·브라우저를 띄우지 않고 순수 함수와 파일 글만 봅니다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILLS, SKILL_NAMESPACES, skillApiName, skillUsedInCode } from '../public/skills.js';
import { SKILL_NAMESPACES as VALIDATE_NAMESPACES, offSkillsUsed } from '../lib/validate.js';
import { SKILL_API } from '../public/guide.js';
import { MODULES } from '../public/modules/index.js';
import { classifySmartRequest, saysAllPlaces } from '../public/smart-router.js';
import { josa } from '../public/easy-words.js';
import { moreSheetHtml, BAR_ITEMS, BAR_GROUP_TITLE, MORE_GROUPS } from '../public/simple-bar.js';
import { plainNetError } from '../lib/ai.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('기능 이름 표: 앱에서 부르는 이름(app.lab …)이 모듈 런타임·길잡이·검사와 같다', () => {
  // 모든 기능(스킬·모듈)에 이름이 있다
  for (const k of SKILLS) assert.ok(SKILL_NAMESPACES[k.id], `${k.id} 의 앱 이름이 SKILL_NAMESPACES 에 없음`);
  // 검사(validate.js)는 같은 표를 쓴다
  assert.equal(VALIDATE_NAMESPACES, SKILL_NAMESPACES);
  // 모듈 런타임은 그 이름으로 붙는다 (가드 if (A.<이름>) return;)
  for (const m of MODULES) {
    const code = typeof m.runtime === 'function' ? m.runtime({}) : String(m.runtime);
    assert.match(code, new RegExp(`if \\(A\\.${skillApiName(m.id)}\\) return`), `${m.id} 런타임이 app.${skillApiName(m.id)} 가 아님`);
  }
  // 길잡이가 "앱에서 쓰는지" 찾는 글(SKILL_API)도 같은 이름을 잡는다
  for (const [id, re] of Object.entries(SKILL_API)) {
    const ns = skillApiName(id);
    const sample = { print: 'app.print()', micSound: 'app.sound.start()', lightMeter: 'app.light.start()' }[id] || `app.${ns}.x()`;
    assert.match(sample, re, `${id}: 길잡이 SKILL_API 와 이름(${ns})이 다름`);
  }
  assert.equal(skillApiName('labGraph'), 'lab');
  assert.equal(skillApiName('cameraPulse'), 'pulse');
  assert.equal(skillApiName('backup'), 'store');
  assert.deepEqual(offSkillsUsed('app.lab.plot(1)', []), ['labGraph']);
});

test('기능 넣기: 고친 코드가 그 기능을 정말 부르는지', () => {
  assert.equal(skillUsedInCode('labGraph', { js: 'app.lab.mount(root, {})' }), true);
  assert.equal(skillUsedInCode('labGraph', { js: '// app.lab.mount(root)\n/* app.lab.x() */' }), false, '주석은 세지 않음');
  assert.equal(skillUsedInCode('labGraph', { js: 'app.labGraph.mount(root)' }), false, '틀린 이름은 세지 않음');
  assert.equal(skillUsedInCode('labGraph', { js: 'fetch("https://x"); app.lab.plot()' }), true, '주소 안의 // 는 주석이 아님');
  assert.equal(skillUsedInCode('backup', { html: '<button onclick="app.persist()">' }), true);
  // 편집기·대화 하네스·기능 지도는 표의 이름을 쓴다 (예전엔 app.labGraph 처럼 기능 ID 를 그대로 알려 줌)
  const editor = read('public/editor.js');
  assert.doesNotMatch(editor, /const MODULE_API\b/);
  assert.match(editor, /app\.\$\{skillApiName\(moduleId\)\}/);
  assert.match(editor, /skillUsedInCode\(moduleId, state\.files\[rid\]\)/);
  assert.match(read('lib/chat-harness.js'), /app\.\$\{skillApiName\(m\.id\)\}/);
  assert.match(read('lib/feature-map.js'), /app\.\$\{skillApiName\(m\.id\)\}/);
});

test('대화칸: 🎯 찍어 둔 채 "모든 칸…"이라고 하면 찍은 곳 하나만 고치지 않는다', () => {
  const r1 = classifySmartRequest('모든 칸의 버튼을 더 둥글게 해 줘', { hasInspected: true, pickedText: '＋ 넣기' });
  assert.notEqual(r1.kind, 'inspect');
  assert.equal(r1.droppedPick, true);
  const r2 = classifySmartRequest('이 버튼을 빨갛게 바꿔 줘', { hasInspected: true, pickedText: '＋ 넣기' });
  assert.equal(r2.kind, 'inspect');
  assert.ok(!r2.droppedPick);
  // 찍은 글 안의 낱말("전체 보기")은 "여러 곳"으로 보지 않는다
  assert.equal(saysAllPlaces('전체 보기 버튼을 크게 해 줘', '전체 보기'), false);
  assert.equal(classifySmartRequest('전체 보기 버튼을 크게 해 줘', { hasInspected: true, pickedText: '전체 보기' }).kind, 'inspect');
  assert.equal(saysAllPlaces('다른 칸도 같은 색으로'), true);
});

test('조사: 받침에 맞게 을/를·이/가·은/는·과/와·으로/로', () => {
  assert.equal(josa('그래프', '을/를'), '그래프를');
  assert.equal(josa('"관찰 기록"', '은/는'), '"관찰 기록"은');
  assert.equal(josa('"모아 보기"', '으로/로'), '"모아 보기"로');
  assert.equal(josa('"아래 탭"', '으로/로'), '"아래 탭"으로');
  assert.equal(josa('서울', '으로/로'), '서울로', 'ㄹ 받침은 로');
  assert.equal(josa('「＋ 넣기」', '을/를'), '「＋ 넣기」를');
  assert.equal(josa('칸 3', '이/가'), '칸 3이');
  assert.equal(josa('Gemini CLI', '이/가'), 'Gemini CLI가');
  assert.equal(josa('data.json', '을/를'), 'data.json을');
  assert.equal(josa('모아 보기', '과/와'), '모아 보기와');
  assert.equal(josa('🎯', '을/를'), '🎯을(를)', '모르면 예전 모양');
  // 사람이 읽는 알림에 "을(를)·(으)로" 가 남지 않는다
  for (const f of ['public/editor.js', 'public/skeleton-ui.js', 'public/skeleton.js', 'lib/cli.js']) {
    assert.doesNotMatch(read(f), /을\(를\)|\(으\)로|이\(가\)|은\(는\)|와\(과\)/, f);
  }
});

test('⋯ 더 보기: 위 막대에서 밀려 안 보이는 버튼을 시트 맨 위에 모은다', () => {
  const html = moreSheetHtml([{ title: BAR_GROUP_TITLE, items: BAR_ITEMS.filter((x) => x.target === '#btnExport') }, ...MORE_GROUPS]);
  assert.ok(html.indexOf(BAR_GROUP_TITLE) >= 0 && html.indexOf(BAR_GROUP_TITLE) < html.indexOf(MORE_GROUPS[0].title));
  assert.match(html, /data-more="#btnExport"/);
  // 빈 묶음은 그리지 않는다 (컴퓨터처럼 다 보일 때)
  assert.doesNotMatch(moreSheetHtml([{ title: BAR_GROUP_TITLE, items: [] }]), new RegExp(BAR_GROUP_TITLE));
  // 가리키는 버튼이 실제로 있다 (index.html 또는 🎨 디자인 단추를 만드는 design-ui.js)
  const index = read('public/index.html');
  for (const it of BAR_ITEMS) {
    const id = it.target.match(/#([\w-]+)/)[1];
    const inIndex = index.includes(`id="${id}"`);
    assert.ok(inIndex || read('public/design-ui.js').includes(`'${id}'`), `${it.target} 가 없음`);
    const view = it.target.match(/data-view="(\w+)"/)?.[1];
    if (view) assert.ok(index.includes(`data-view="${view}"`), it.target);
  }
});

test('💾 내보내기 카드: 앱이 쓰는 것에 맞춘 한두 줄', async () => {
  // share-ui.js 는 화면 도구(ui-core)를 함께 불러오므로 창이 있는 것처럼 해 둔다
  globalThis.window ||= { addEventListener() {} };
  const { shareLine } = await import('../public/share-ui.js');
  const plain = shareLine({ camera: false, sensor: false, bluetooth: false, https: false });
  assert.match(plain, /카메라·센서를 쓰지 않아/);
  assert.doesNotMatch(plain, /아이폰/);
  const ble = shareLine({ bluetooth: true, https: true });
  assert.match(ble, /<b>블루투스<\/b>는 휴대폰에서/);
  assert.match(ble, /아이폰·아이패드/);
  assert.match(shareLine({ camera: true, https: true }), /<b>카메라<\/b>는/);
  assert.match(shareLine({ https: false, board: true }), /교실 모드/);
  assert.match(shareLine({ https: false, serial: true }), /USB 선/);
  assert.equal(shareLine(null), '');
  assert.match(read('public/editor.js'), /id="expShareWhy"/);
});

test('AI 연결이 끊긴 영어 한 낱말은 쉬운 말로, 멈춤은 그대로', () => {
  assert.match(plainNetError(new Error('terminated')).message, /연결이 끊겼어요/);
  assert.match(plainNetError(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })).message, /연결하지 못했어요/);
  const stop = Object.assign(new Error('terminated'), { name: 'AbortError' });
  assert.equal(plainNetError(stop), stop);
  const other = new Error('API 오류 (500): 서버 오류');
  assert.equal(plainNetError(other), other);
  // 화면의 "이어서 만들기" 안내가 이 글을 연결 끊김으로 알아본다 (public/chatflow.js isConnectionError)
  assert.match(read('public/chatflow.js'), /연결이 끊\|연결할 수 없\|연결하지 못/);
});

test('점검: 그 뒤에 고친 것·빈 칸을 알리고, 결과에 시작 시각이 있다', () => {
  const editor = read('public/editor.js');
  assert.match(editor, /function editedSinceCheck\(report\)/);
  assert.match(editor, /그 뒤에 고친 것이 있어요/);
  assert.match(editor, /id="qaEmptyNote"/);
  assert.match(read('lib/app-verify.js'), /startedAt/);
  // 파일 감시는 바뀐 파일 목록과 처음 바뀐 시각을 보낸다
  assert.match(read('server.js'), /type: 'change', file: lastFile, files/);
});

test('레이아웃: 여러 칸 고르기 막대·꾹 누르기, 되돌리기 이름표는 칸 이름', () => {
  const editor = read('public/editor.js');
  assert.match(editor, /function renderMultiBar\(\)/);
  assert.match(editor, /data-multi="merge"/);
  assert.match(editor, /LONG_PRESS_MS/);
  const server = read('server.js');
  assert.match(server, /칸 합치기 전: \$\{await regionTitles\(req\.body\.ids\)\}/);
  assert.doesNotMatch(server, /합치기 전: \$\{\(req\.body\.ids/);
});

test('이 앱 관리: 쉬운 말, 이름 바꾸기는 앱 제목도 함께 (서버·웹 판 모두)', () => {
  const editor = read('public/editor.js');
  assert.doesNotMatch(editor, /프로젝트 복제|프로젝트 초기화|\.trash 이동/);
  assert.match(editor, /title: next \}/);
  assert.match(read('server.js'), /const title = typeof req\.body\.title === 'string'/);
  assert.match(read('public/browser-backend.js'), /const title = typeof body\.title === 'string'/);
});

test('시험: 서버를 띄우는 시험은 빈 포트를 얻어 쓴다 (무작위 포트끼리 겹치지 않게)', () => {
  const dir = path.join(root, 'test');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(src, /(?:port|p0)\s*=\s*\d{3,5}\s*\+\s*Math\.floor\(Math\.random\(\)/i, `${f}: freePortPair() 를 쓰세요`);
  }
});
