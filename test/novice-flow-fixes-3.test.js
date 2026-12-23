// 초보 선생님 흐름 검증(2026-12-22)에서 찾은 것 고치기 3차: 쪼개진 화면 · 쉬운 말 · 팝업 · 기다림과 멈춤
//  - 쉬운 말: 계획 카드의 코드 낱말(plainLine) · 🧩 기능 한 줄(SKILL_EASY) · 🗂 모든 앱 보기 카드 · 오류 글
//  - 지운 앱 되살리기 (GET /api/projects/trash · POST /api/projects/trash/restore)
//  - ⏹ 그만 고치기: 대화에서 시작한 고치기를 멈추고, 멈춘 계획은 카드 한 곳에서 남은 곳만 이어서 고침
//  - 쪼개진 화면: 옆에 붙는 창(확인 목록·🎨 디자인)이 뜨면 노트북 너비에서는 대화 칸을 접음 · 📐 배치 화면 위 줄
//  - 손가락 화면: 톡 누른 자리에 막 뜬 단추가 같은 누름으로 눌리지 않게 (칸 도구·부품 창) · 칸 도구가 화면 밖으로 나가지 않게
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plainLine } from '../public/easy-words.js';
import { SKILLS, SKILL_EASY } from '../public/skills.js';
import { hubMetaLine, renderProjectHub } from '../public/project-hub.js';
import { dropAutoParts } from '../public/skeleton.js';
import { planCardState, planCutInfo, PLAN_STATE_TEXT } from '../public/chatflow.js';
import { projectMismatch, encodeProjectName } from '../public/project-guard.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFile(path.join(ROOT, p), 'utf8');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chromium = await findChromium();

// ───────────── 쉬운 말 ─────────────
test('계획 카드의 쉬운 말: 칸 ID 는 칸 이름으로, 코드 낱말은 빼고, 뺀 자리에 조사·빈 괄호가 남지 않는다', () => {
  const names = [['measure-table', '측정값 표'], ['graph-chart', '비례 그래프'], ['class-board', '모둠 진행판']];
  const apis = { lab: '실험 그래프', timer: '타이머', store: '저장' };
  const easy = (t) => plainLine(t, { names, apis, ids: true });
  assert.equal(easy('measure-table 의 표(`.scroll`)를 고치고 app.lab.chart(el, rows) 로 그래프를 다시 그리세요'), '"측정값 표"의 표를 고치고 실험 그래프 기능으로 그래프를 다시 그리세요');
  assert.equal(easy('탭 버튼에 <button data-go="board"> 를 더하고 screenAudience: "teacher" 인 화면으로 가게 하세요'), '탭 버튼에 더하고 선생님 화면으로 가게 하세요');
  assert.equal(easy('`graph-chart` 가 `lab:result` 를 app.set 으로 넣고, class-board 는 app.on("state:lab:result") 로 받아 다시 그립니다'), '"비례 그래프"가 넣고, "모둠 진행판"은 받아 다시 그립니다');
  assert.equal(easy('① `fit-chart` 의 가로축을 전압(V)으로 ② 표(`#measure-table-body`)를 다섯 줄로'), '① 가로축을 전압(V)으로 ② 표를 다섯 줄로');
  assert.equal(easy('`그림 저장` 단추의 글자를 `그래프 그림 저장`으로 바꾸세요 (id `graph-chart-png` 는 그대로)'), "'그림 저장' 단추의 글자를 '그래프 그림 저장'으로 바꾸세요 (id 그대로)");
  assert.equal(easy('app.timer.start(300) 로 5분 타이머를 켜고 끝나면 `timer:done` 이벤트를 보냅니다'), '타이머 기능으로 5분 타이머를 켜고 끝나면 이벤트를 보냅니다');
  // 코드가 아닌 글은 건드리지 않는다
  assert.equal(easy('R² 값과 `x` 축 이름은 그대로 둡니다'), 'R² 값과 x 축 이름은 그대로 둡니다');
  assert.equal(easy('표의 평균(g)과 오차(%)를 굵게'), '표의 평균(g)과 오차(%)를 굵게');
});

test('🧩 기능 창의 쉬운 한 줄: 기능·모듈마다 하나씩 있고 코딩 낱말이 없다', () => {
  for (const s of SKILLS) {
    const line = SKILL_EASY[s.id];
    assert.ok(line && line.length >= 8 && line.length <= 60, `${s.id}: 쉬운 한 줄이 있어야 해요 (${line})`);
    assert.doesNotMatch(line, /CSV|EUC|Ctrl|API|JSON|localStorage|Apps Script|HM-10|dB|Hz|\blx\b|DOM|app\./, `${s.id}: ${line}`);
  }
  assert.deepEqual(Object.keys(SKILL_EASY).filter((id) => !SKILLS.some((s) => s.id === id)), [], '없는 기능의 줄이 남아 있지 않다');
});

test('🗂 모든 앱 보기 카드: 쉬운 말 한 줄 · 지운 앱은 맨 아래에 접혀 있고 펼치면 [되살리기]', () => {
  assert.equal(hubMetaLine({ name: 'my-app', title: '용수철 실험실', regionsCount: 24, checklistTotal: 38, checklistVerified: 38, workflowStep: 6 }), '칸 24개 · 점검 38/38 · 저장 이름 my-app');
  assert.equal(hubMetaLine({ name: '옴의 법칙', title: '옴의 법칙', regionsCount: 3, workflowStep: 4 }), '칸 3개 · 아직 점검 전');
  assert.equal(hubMetaLine({ name: 'x', title: 'x', regionsCount: 0 }), '아직 비어 있어요');
  const details = [{ name: 'my-app', title: '용수철 실험실', regionsCount: 2, grid: { cols: 12, rows: 12 }, regions: [], workflowStep: 6, checklistTotal: 2, checklistVerified: 2 }];
  const trash = [{ id: '옴의 법칙-2026-12-23T01-02-03-004Z', name: '옴의 법칙', title: '옴의 법칙 <실험실>', regionsCount: 5, deletedAt: '2026-12-23T01:02:03.004Z' }];
  const none = renderProjectHub({ current: 'my-app', details, esc });
  assert.doesNotMatch(none, /hubTrashToggle/, '지운 앱이 없으면 줄이 없다');
  assert.doesNotMatch(none, /#my-app|영역 \d|⑥/, '예전 카드의 코드 같은 줄이 없다');
  const shut = renderProjectHub({ current: 'my-app', details, esc, trash });
  assert.match(shut, /id="hubTrashToggle" aria-expanded="false">🗑 지운 앱 1개 보기 ▾</);
  assert.doesNotMatch(shut, /data-hub-untrash/, '접혀 있을 때는 목록을 그리지 않는다');
  const open = renderProjectHub({ current: 'my-app', details, esc, trash, trashOpen: true });
  assert.match(open, /aria-expanded="true">🗑 지운 앱 1개 접기 ▴</);
  assert.match(open, /<b>옴의 법칙 &lt;실험실&gt;<\/b>/, '앱 제목은 글자로만 (태그로 읽히지 않게)');
  assert.match(open, /칸 5개 · 지운 때 \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
  assert.match(open, /data-hub-untrash="옴의 법칙-2026-12-23T01-02-03-004Z">↩ 되살리기</);
  // 방금 되살린 앱은 🆕 표시와 함께 맨 앞에
  const fresh = renderProjectHub({ current: 'my-app', esc, details: [...details, { ...details[0], name: '옴의 법칙', title: '옴의 법칙' }], fresh: ['옴의 법칙'] });
  assert.ok(fresh.indexOf('🆕 방금 들어옴') > 0 && fresh.indexOf('data-hub-open="옴의 법칙"') < fresh.indexOf('data-hub-open="my-app"'));
});

test('창 지킴이: 지운 앱 보기·되살리기는 지금 열린 앱과 상관없는 일이라 다른 앱이 열려 있어도 막지 않는다', () => {
  const header = encodeProjectName('내 앱');
  assert.equal(projectMismatch({ header, current: '다른 앱', method: 'GET', path: '/api/projects/trash' }), null);
  assert.equal(projectMismatch({ header, current: '다른 앱', method: 'POST', path: '/api/projects/trash/restore' }), null);
  assert.deepEqual(projectMismatch({ header, current: '다른 앱', method: 'PUT', path: '/api/layout' }), { yours: '내 앱', current: '다른 앱' }, '앱을 고치는 요청은 그대로 막는다');
});

test('주제가 통째로 바뀌면 AI 가 옛 주제로 채운 🦴 뼈대는 버리고, 사람이 손댄 칸·⭐ 공통 부품이 든 칸은 남긴다', async () => {
  const regions = [
    { id: 'a', parts: [{ t: 'table', cols: ['추 무게(g)'], src: 'ai' }] },
    { id: 'b', parts: [{ t: 'table', cols: ['전압(V)'], src: 'ai' }, { t: 'title', text: '내가 적은 제목', src: 'me' }] },
    { id: 'c', parts: [{ t: 'use', ref: 'c1' }] },
    { id: 'd', parts: [] },
    { id: 'e' },
  ];
  assert.equal(dropAutoParts(regions), 1);
  assert.equal('parts' in regions[0], false);
  assert.equal(regions[1].parts.length, 2);
  assert.equal(regions[2].parts.length, 1);
  assert.equal(dropAutoParts(), 0);
  // 서버의 주제 바꾸기와 화면이 같은 함수를 쓴다 (한쪽만 버리면 다음 배치 저장이 옛 뼈대를 도로 덮어쓴다)
  const server = await read('server.js');
  const route = server.slice(server.indexOf("app.post('/api/guide/retheme'"));
  assert.match(route.slice(0, route.indexOf('\napp.', 10)), /dropAutoParts\(/);
  assert.match(await read('public/editor.js'), /dropAutoParts\(flatten\(state\.layout\)/);
});

// ───────────── ⏹ 그만 고치기 · 계획 카드 ─────────────
test('멈춘 계획 카드: "실행했어요"가 아니라 멈춘 계획으로 · 이어서 고치는 동안에는 처음 카드가 "실행하는 중"', () => {
  const done = { p1: 'stopped' };
  assert.equal(planCardState({ uid: 'p1', done, current: null, latestUid: 'p1' }), 'stopped');
  assert.match(PLAN_STATE_TEXT.stopped, /그만 고치기로 멈춘 계획/);
  // 이어서·다시 고치는 계획은 번호가 따로이고 처음 카드의 번호를 baseUid 로 들고 있다
  const running = { p1: 'running' };
  assert.equal(planCardState({ uid: 'p1', done: running, current: { uid: 'p1-rabc', baseUid: 'p1' } }), 'running');
  assert.equal(planCardState({ uid: 'p1', done: running, current: { uid: 'p1' } }), 'running');
  assert.equal(planCardState({ uid: 'p1', done: running, current: { uid: 'p2' } }), 'cut', '다른 계획이 도는 중이면 이 카드는 도중에 끊긴 것');
  assert.equal(planCardState({ uid: 'p1', done: running, current: null }), 'cut', '새로 고친 뒤(도는 계획 없음)에도 끊긴 것으로');
  assert.equal(planCardState({ uid: 'p1', done: { p1: 'resumed' }, current: null }), 'resumed');
  // 무엇이 됐고 무엇이 남았는지 (멈춘 카드 아래 글)
  const run = { steps: [{ target: 'a', title: '비례 그래프' }, { target: 'b', title: '측정값 표' }, { target: 'c', title: '보고서 쓰기' }], done: { a: 'ok' } };
  const info = planCutInfo(run);
  assert.equal(info.text, '3곳 가운데 1곳("비례 그래프")만 고쳤어요. 남은 곳: "측정값 표", "보고서 쓰기".');
  assert.deepEqual(info.left.map((s) => s.target), ['b', 'c']);
  assert.equal(planCutInfo({ steps: run.steps, done: {} }).text, '3곳 가운데 아직 한 곳도 고치지 못했어요. 남은 곳: "비례 그래프", "측정값 표", "보고서 쓰기".');
});

test('화면 글·규칙: ⏹ 그만 고치기 단추와 📐 ⚙ 세밀하게 단추가 있고, 옆에 붙는 창은 노트북 너비에서 대화 칸을 접는다', async () => {
  const html = await read('public/index.html');
  assert.match(html, /<button[^>]*id="btnChatStop"[^>]*hidden[^>]*>[^<]*그만 고치기/, '멈춤 단추는 고치는 동안에만 보인다 (처음에는 숨김)');
  assert.match(html, /<button[^>]*class="[^"]*easy-only[^"]*"[^>]*id="btnFineGrid"[^>]*>⚙ 세밀하게</);
  assert.match(html, /id="btnProjectHub"[^>]*>🗂 모든 앱</);
  const css = await read('public/editor.css');
  assert.match(css, /body:not\(\.pro-mode\) #stageBar:not\(\.fine\) :is\(#btnDenseGrid, #gridCtrl\) \{ display: none; \}/, '쉬운 모드의 배치 화면 위 줄: 숫자 칸은 ⚙ 세밀하게를 눌러야');
  assert.match(css, /\.pro-mode \.easy-only\s*\{[^}]*display:\s*none/, '쉬운 모드에만 보이는 것은 전문가 모드에서 숨긴다');
  // 옆에 붙는 창(길잡이 확인 목록·만드는 중 = gd-docked, 디자인 = ds-docked)이 열린 동안 900~1599px 에서는 대화 칸을 접는다.
  // 그 사이 대화를 보내거나 대화에서 시작한 고치기가 돌면(dock-chat) 다시 보인다
  // 창을 끌어 다른 곳에 두면(fw-moved) 대화 칸은 그대로 (실제 너비는 아래 브라우저 시험이 잰다)
  const at = css.indexOf('@media (min-width: 900px) and (max-width: 1599px)');
  assert.ok(at > 0, '노트북 너비 규칙');
  const dock = css.slice(at).split('\n}')[0];
  assert.match(dock, /body\.gd-docked:not\(\.dock-chat\):not\(:has\(\.gd-root\.dock \.gd-sheet\.fw-moved\)\) \.preview-main > \.preview-live-panel,/);
  assert.match(dock, /body\.ds-docked:not\(\.dock-chat\):not\(:has\(\.ds-sheet\.fw-moved\)\) \.preview-main > \.preview-live-panel \{ display: none; \}/);
  const editor = await read('public/editor.js');
  assert.match(editor, /if \(!b\.contains\('gd-docked'\) && !b\.contains\('ds-docked'\)\) \{ if \(on\) b\.remove\('dock-chat'\); return; \}/, '창이 닫히면 표시를 지운다');
  // 대화에서 시작한 고치기는 모두 멈춤 신호를 건다: 여러 칸(runPlan) · 한 칸·찍은 곳(withChatStop) · 계획 세우기
  assert.match(editor, /async function runPlan\([^)]*\) \{[\s\S]{0,400}const stopCtrl = beginChatStop\(\);/);
  assert.ok((editor.match(/withChatStop\(\(\) => generateRegion\(/g) || []).length >= 4, '한 칸 고치기·다시 하기');
  assert.match(editor, /withChatStop\(\(signal\) => api\('POST', '\/api\/project\/plan'/);
  // 계획 카드가 남은 곳 이어서 고치기의 한 곳: 이어서 하는 계획은 처음 카드 번호(baseUid)에 적는다
  assert.match(editor, /baseUid: pl\.baseUid \|\| pl\.uid \|\| ''/);
  assert.match(editor, /const cardUid = pl\.baseUid \|\| pl\.uid;/);
});

// ───────────── 서버: 지운 앱 되살리기 · 복사본 제목 · 오류 글 ─────────────
async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-novice3-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 80) throw new Error('서버가 켜지지 않았습니다');
    await new Promise((r) => setTimeout(r, 150));
  }
  const raw = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    let json = null;
    try { json = JSON.parse(t); } catch {}
    return { status: res.status, ok: res.ok, json, text: t };
  };
  const api = async (method, p, body) => {
    const r = await raw(method, p, body);
    if (!r.ok) throw new Error(`${method} ${p} → ${r.status}: ${r.text.slice(0, 200)}`);
    return r.json;
  };
  return { api, raw, base, tmp, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

test('서버: 지운 앱은 목록에 남고 되살릴 수 있다 · 같은 이름이 그새 생겼으면 덮어쓰지 않고 숫자를 붙인다 · 오류 글은 쉬운 말', async () => {
  const srv = await startServer();
  try {
    await srv.api('POST', '/api/projects', { name: '옴의 법칙' });
    const layout = await srv.api('GET', '/api/layout');
    await srv.api('PUT', '/api/layout', { ...layout, name: '옴의 법칙 실험실', regions: [{ id: 'graph', title: '그래프', x: 0, y: 0, w: 12, h: 12, color: '#4f46e5' }] });
    // 복사본: 폴더 이름과 따로 앱 제목을 줄 수 있다 (예전에는 복사본의 제목이 폴더 이름이 됐다)
    await srv.api('POST', '/api/projects/clone', { newName: '옴의 법칙 2반', title: '옴의 법칙 실험실 (2반)' });
    assert.equal((await srv.api('GET', '/api/layout')).name, '옴의 법칙 실험실 (2반)');
    let dup = await srv.raw('POST', '/api/projects/clone', { newName: '옴의 법칙' });
    assert.equal(dup.ok, false);
    assert.match(dup.text, /같은 이름의 앱이 이미 있어요\. 다른 이름을 적어 주세요/);
    dup = await srv.raw('POST', '/api/projects', { name: '옴의 법칙' });
    assert.match(dup.text, /같은 이름의 앱이 이미 있어요\. 다른 이름을 적어 주세요/);
    dup = await srv.raw('POST', '/api/projects/rename', { newName: '옴의 법칙' });
    assert.match(dup.text, /같은 이름의 앱이 이미 있어요\. 다른 이름을 적어 주세요/);
    const gone = await srv.raw('POST', '/api/projects/open', { name: '없는 앱' });
    assert.match(gone.text, /그 앱을 찾지 못했어요\. 🗂 모든 앱 보기에서 다시 골라 주세요/);
    assert.doesNotMatch(dup.text + gone.text, /프로젝트/, '화면에 보이는 오류 글은 "앱"으로');

    // 지우기 전에는 지운 앱이 없다
    assert.deepEqual((await srv.api('GET', '/api/projects/trash')).list, []);
    // 열려 있지 않은 앱을 지운다 → 열린 앱은 그대로, 지운 앱 목록에 제목·칸 수·지운 때와 함께
    const del = await srv.api('DELETE', `/api/projects/${encodeURIComponent('옴의 법칙')}`);
    assert.equal(del.current, '옴의 법칙 2반');
    let trash = (await srv.api('GET', '/api/projects/trash')).list;
    assert.equal(trash.length, 1);
    assert.equal(trash[0].name, '옴의 법칙');
    assert.equal(trash[0].title, '옴의 법칙 실험실');
    assert.equal(trash[0].regionsCount, 1);
    assert.match(trash[0].deletedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.equal((await srv.api('GET', '/api/projects')).list.includes('옴의 법칙'), false);

    // 목록에 없는 것·폴더 밖을 가리키는 것은 되살리지 않는다
    for (const id of ['', '없는 앱-2026-01-01T00-00-00-000Z', '../옴의 법칙 2반', `../.trash/${trash[0].id}`, 'a/../../x-2026-01-01T00-00-00-000Z']) {
      const bad = await srv.raw('POST', '/api/projects/trash/restore', { id });
      assert.equal(bad.ok, false, id);
      assert.match(bad.text, /지운 앱 목록에 없는 앱이에요/);
    }
    // 그새 같은 이름의 앱을 새로 만들었다 → 되살린 것은 숫자를 붙인 이름으로 (새 앱을 덮어쓰지 않는다)
    await srv.api('POST', '/api/projects', { name: '옴의 법칙' });
    const back = await srv.api('POST', '/api/projects/trash/restore', { id: trash[0].id });
    assert.equal(back.ok, true);
    assert.notEqual(back.name, '옴의 법칙');
    assert.match(back.name, /^옴의 법칙/);
    assert.equal(back.title, '옴의 법칙 실험실');
    const list = (await srv.api('GET', '/api/projects')).list;
    assert.ok(list.includes('옴의 법칙') && list.includes(back.name));
    assert.deepEqual((await srv.api('GET', '/api/projects/trash')).list, [], '되살린 앱은 지운 앱 목록에서 빠진다');
    // 되살려도 열린 앱은 바뀌지 않고, 되살린 앱을 열면 지우기 전 그대로다
    assert.equal((await srv.api('GET', '/api/projects')).current, '옴의 법칙');
    await srv.api('POST', '/api/projects/open', { name: back.name });
    const restored = await srv.api('GET', '/api/layout');
    assert.equal(restored.name, '옴의 법칙 실험실');
    assert.deepEqual(restored.regions.map((r) => r.id), ['graph']);
  } finally {
    await srv.stop();
  }
});

// ───────────── 브라우저: 실제로 눌러 본다 ─────────────
const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
const navJs = "root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));";
const card = (id, title) => ({
  html: `<section><h2>${title}</h2><button type="button" id="${id}-add">＋ 넣기</button><ul id="${id}-list"></ul><nav><button type="button" data-go="today">오늘</button><button type="button" data-go="summary">모아 보기</button></nav></section>`,
  css: 'section { padding: 8px; }',
  js: `const l = root.querySelector('#${id}-list'); root.querySelector('#${id}-add').addEventListener('click', () => { const li = document.createElement('li'); li.textContent = '항목'; l.appendChild(li); });\n${navJs}`,
});
const TITLES = { 'today-list': '오늘 출결', 'summary-table': '모아 보기', 'roster-edit': '명단 관리' };
// 두 화면(오늘·모아 보기)에 다 만든 세 칸
async function seedApp(srv) {
  const layout = await srv.api('GET', '/api/layout');
  await srv.api('PUT', '/api/layout', {
    ...layout, name: '우리 반 출결', grid,
    screens: [
      { id: 'today', title: '오늘', grid, regions: [{ id: 'today-list', title: TITLES['today-list'], x: 0, y: 0, w: 12, h: 12, color: '#4f46e5' }] },
      { id: 'summary', title: '모아 보기', grid, regions: [
        { id: 'summary-table', title: TITLES['summary-table'], x: 0, y: 0, w: 12, h: 6, color: '#0f9d6b' },
        { id: 'roster-edit', title: TITLES['roster-edit'], x: 0, y: 6, w: 12, h: 6, color: '#d97706' },
      ] },
    ],
  });
  for (const id of Object.keys(TITLES)) await srv.api('PUT', `/api/regions/${id}`, card(id, TITLES[id]));
  await srv.api('PUT', '/api/workflow', { workload: '우리 반 출결 앱', step: 5, distributed: Object.keys(TITLES).map((region) => ({ region, prompt: `${region} 을 만드세요` })) });
}
const launch = () => chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
const box = async (page, sel) => page.locator(sel).first().boundingBox();
// 캔버스는 고를 때마다 다시 그려진다 → 요소를 잡아 두지 않고, 그때그때 한 번에 자리를 잰다 (보일 때까지 잠깐 기다림)
async function rectOf(page, sel) {
  for (let i = 0; i < 50; i++) {
    const r = await page.evaluate((q) => {
      const e = document.querySelector(q);
      const b = e?.getBoundingClientRect();
      return b && b.width ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
    }, sel);
    if (r) return r;
    await page.waitForTimeout(100);
  }
  throw new Error(`${sel} 이 화면에 없습니다`);
}

test('브라우저: ⏹ 그만 고치기 — 계획을 세우는 중에도 여러 칸을 고치는 중에도 멈추고, 멈춘 계획은 카드 한 곳에서 남은 곳만 이어서 고친다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  // 모의 AI 의 답을 붙잡아 두는 문: hold('plan') · hold('region:<칸>') → 돌려받은 함수를 부르면 풀린다
  const holds = {};
  const hold = (key) => { let open; holds[key] = new Promise((r) => { open = r; }); return () => { delete holds[key]; open(); }; };
  let ai = null;
  const hook = async (kind) => {
    const last = ai.prompts[ai.prompts.length - 1];
    const key = kind === 'region' ? `region:${(last.user.match(/^ID: (\S+)$/m) || [])[1]}` : kind;
    if (holds[key]) await holds[key];
  };
  ai = await startGuideMockAi({ jargonFirst: false, hook });
  const srv = await startServer();
  let browser;
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    await seedApp(srv);
    browser = await launch();
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    const badge = () => page.locator('#plStateBadge').innerText();
    const idle = () => page.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled && /^(대기 중|🙋 계획 확인 기다림)$/.test(document.querySelector('#plStateBadge')?.textContent || ''), null, { timeout: 90000 });
    const stopBtn = page.locator('#btnChatStop');
    const line = (text) => page.locator('#plLiveLog .pl-item', { hasText: text }).last();
    const codeOf = async (id) => (await srv.api('GET', `/api/regions/${id}`)).files.html;
    const send = async (text) => { await page.fill('#previewPromptInput', text); await page.press('#previewPromptInput', 'Enter'); };
    assert.equal(await stopBtn.isVisible(), false, '고치는 일이 없을 때는 멈춤 단추가 없다');

    // ① 계획을 세우는 중에 멈춘다 → 아무것도 바뀌지 않고, 바로 다시 쓸 수 있다
    let letGo = hold('plan');
    await send('버튼을 크게 해줘');
    await line('계획을 세우는 중').waitFor({ state: 'attached', timeout: 60000 });
    await stopBtn.waitFor({ state: 'visible', timeout: 30000 });
    assert.match(await stopBtn.innerText(), /그만 고치기/);
    await stopBtn.click();
    await line('계획 세우기를 멈췄어요. 아직 아무것도 바뀌지 않았어요.').waitFor({ timeout: 30000 });
    await idle();
    assert.equal(await badge(), '대기 중');
    assert.equal(await stopBtn.isVisible(), false);
    assert.equal(await page.locator('#plLiveLog .pl-opt-btn', { hasText: '이 계획대로 실행' }).count(), 0, '멈춘 계획은 카드가 생기지 않는다');
    letGo();
    assert.equal(ai.calls.filter((k) => k === 'region').length, 0, '칸 AI 는 한 번도 부르지 않았다');

    // ② 여러 칸을 고치는 중에 멈춘다: 한 칸("오늘 출결")은 끝났고 다른 칸("모아 보기")은 AI 답을 기다리는 중
    await send('버튼을 크게 해줘');
    const runBtn = page.locator('#plLiveLog .pl-opt-btn', { hasText: '이 계획대로 실행' });
    await runBtn.waitFor({ timeout: 60000 });
    await idle();
    letGo = hold('region:summary-table');
    await runBtn.click();
    await page.waitForSelector('#plLiveLog [data-plan-state="running"]', { timeout: 30000 });
    await stopBtn.waitFor({ state: 'visible', timeout: 30000 });
    await line('"오늘 출결" 칸을 고쳤어요').waitFor({ state: 'attached', timeout: 60000 });
    assert.match(await codeOf('today-list'), /＋ 새로 넣기/, '끝난 칸은 저장됐다');
    await page.waitForFunction(() => /고치는 중/.test(document.querySelector('#plStateBadge')?.textContent || ''), null, { timeout: 30000 });
    await stopBtn.click();
    await page.waitForSelector('#plLiveLog [data-plan-state="stopped"]', { timeout: 60000 });
    await idle();
    assert.equal(await badge(), '대기 중', '멈춘 뒤에는 고친 뒤 점검(몇 분)도 하지 않고 바로 끝난다');
    assert.equal(await stopBtn.isVisible(), false);
    const stoppedCard = page.locator('#plLiveLog [data-plan-state="stopped"]');
    assert.match(await stoppedCard.innerText(), /그만 고치기로 멈춘 계획이에요/);
    assert.match((await stoppedCard.locator('.pl-plan-cut').innerText()).replace(/\s+/g, ' '), /2곳 가운데 1곳\("오늘 출결"\)만 고쳤어요\. 남은 곳: "모아 보기"\./);
    assert.doesNotMatch(await stoppedCard.innerText(), /창이 닫힌 뒤에 마저 끝났을 수도/, '멈춤을 눌러 멈춘 것이라 "끝났을 수도"라고 하지 않는다');
    assert.equal(await page.locator('#plLiveLog button:visible', { hasText: '이어서 고치기' }).count(), 1, '이어서 고치기 단추는 계획 카드 한 곳에만');
    assert.match(await line('고치기를 멈췄어요').innerText(), /1곳은 고쳤고, 1곳이 남았어요\. 위 계획 카드의 "이어서 고치기"를 누르면 남은 곳을 마저 고쳐요/);
    assert.equal(await page.locator('#plLiveLog [data-pl-check]').count(), 0, '멈춘 계획에는 점검 결과 줄이 없다');
    // 붙잡아 둔 AI 답이 뒤늦게 와도 멈춘 칸은 저장되지 않는다 (서버가 그 요청을 끊었다)
    letGo();
    await page.waitForTimeout(1500);
    assert.match(await codeOf('summary-table'), /＋ 넣기/);
    assert.doesNotMatch(await codeOf('summary-table'), /새로 넣기/, '멈춘 칸은 그대로');

    // ③ 카드의 "남은 1곳 이어서 고치기" → 남은 칸만 다시 고치고, 카드는 "이어서 고쳤어요"
    const regionCalls = ai.calls.filter((k) => k === 'region').length;
    await stoppedCard.locator('[data-cf-plan="resume"]').click();
    await page.waitForSelector('#plLiveLog [data-plan-state="resumed"]', { timeout: 120000 });
    await idle();
    assert.match(await codeOf('summary-table'), /＋ 새로 넣기/, '남은 칸을 고쳤다');
    const asked = ai.prompts.filter((p) => p.kind === 'region').slice(regionCalls).map((p) => (p.user.match(/^ID: (\S+)$/m) || [])[1]);
    assert.deepEqual([...new Set(asked)], ['summary-table'], '이미 고친 칸은 다시 시키지 않는다');
    assert.match(await page.locator('#plLiveLog [data-plan-state="resumed"]').innerText(), /남은 곳은 이어서 고쳤어요/);
    assert.equal(await page.locator('#plLiveLog button:visible', { hasText: '이어서 고치기' }).count(), 0);

    // ④ 새로 고쳐도 카드는 그대로 (다시 "도중에 멈췄어요"로 돌아가지 않는다)
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#plLiveLog [data-plan-state="resumed"]', { timeout: 30000 });
    assert.equal(await page.locator('#plLiveLog button:visible', { hasText: '이어서 고치기' }).count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    for (const k of Object.keys(holds)) delete holds[k];
    await browser?.close();
    await srv.stop();
    ai.server.close();
  }
});

test('브라우저(1366px): 🎨 디자인 창 옆에는 앱만 보이고 · 📐 배치 화면은 위 줄 한 줄 · 🗂 모든 앱 보기에서 지우고 되살린다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const ai = await startGuideMockAi({ jargonFirst: false });
  const srv = await startServer();
  let browser;
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    const first = (await srv.api('GET', '/api/projects')).current;
    await srv.api('POST', '/api/projects', { name: '지울 앱' });
    await srv.api('POST', '/api/projects/open', { name: first });
    await seedApp(srv);
    browser = await launch();
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    const bodyHas = (cls, on = true) => page.waitForFunction(([c, want]) => document.body.classList.contains(c) === want, [cls, on], { timeout: 15000 });
    const APP = '.preview-iframe-col';
    const CHAT = '#previewLivePanel';

    // ① 🎨 디자인 창: 앱 옆에 창만 (대화 칸까지 세 칸이 되면 1366px 에서 앱이 600px 로 좁아졌다)
    const app0 = await box(page, APP);
    assert.ok(await page.locator(CHAT).isVisible() && app0.width > 900, `처음: 앱과 대화 칸 (${Math.round(app0.width)})`);
    await page.click('#btnDesign');
    await bodyHas('ds-docked');
    await page.waitForTimeout(500); // 창이 들어오는 움직임
    let sheet = await box(page, '.ds-sheet');
    let app = await box(page, APP);
    assert.equal(await page.locator(CHAT).isVisible(), false, '디자인 창이 붙어 있는 동안 대화 칸은 접힌다');
    assert.ok(app.x + app.width <= sheet.x + 1, `창이 앱을 덮지 않는다 (${Math.round(app.x + app.width)} ≤ ${Math.round(sheet.x)})`);
    assert.ok(app.width > 880, `앱이 넓게 보인다 (${Math.round(app.width)})`);
    // 그 사이에 아래 입력창으로 물으면 답이 보이도록 대화 칸이 다시 나온다 (세 칸이지만 서로 덮지 않는다)
    await page.fill('#previewPromptInput', '출결은 어디에 저장돼요?');
    await page.press('#previewPromptInput', 'Enter');
    await bodyHas('dock-chat');
    await page.locator(CHAT).waitFor({ state: 'visible' });
    await page.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled && /^대기 중$/.test(document.querySelector('#plStateBadge')?.textContent || ''), null, { timeout: 60000 });
    app = await box(page, APP);
    const chat = await box(page, CHAT);
    sheet = await box(page, '.ds-sheet');
    assert.ok(app.x + app.width <= chat.x + 1 && chat.x + chat.width <= sheet.x + 1, '앱 · 대화 · 창이 서로 덮지 않는다');
    // 창을 닫으면 처음대로, 다음에 열면 다시 접힌 채로
    await page.click('.ds-sheet [data-ds="close"]');
    await bodyHas('ds-docked', false);
    await bodyHas('dock-chat', false);
    await page.waitForTimeout(400);
    assert.ok(Math.abs((await box(page, APP)).width - app0.width) <= 2 && await page.locator(CHAT).isVisible(), '닫으면 처음 너비로');
    await page.click('#btnDesign');
    await bodyHas('ds-docked');
    assert.equal(await page.locator(CHAT).isVisible(), false, '다시 열면 대화 칸은 또 접힌 채로');
    await page.click('.ds-sheet [data-ds="close"]');
    await bodyHas('ds-docked', false);

    // ② 📐 배치 화면 (쉬운 모드): 위 줄은 한 줄, 숫자 칸은 ⚙ 세밀하게를 눌러야, 부품 서랍은 🧰 부품을 눌러야
    await page.click('#viewSeg [data-view="design"]');
    await page.waitForSelector('#canvas .region');
    const bar = await box(page, '#stageBar');
    assert.ok(bar.height <= 48, `위 줄이 한 줄 (${Math.round(bar.height)}px)`);
    assert.equal(await page.locator('#gridCtrl').isVisible(), false);
    assert.equal(await page.locator('#btnDenseGrid').isVisible(), false);
    assert.equal(await page.locator('#btnCollapseLayout').isVisible(), false);
    assert.equal(await page.locator('#btnFineGrid').getAttribute('aria-pressed'), 'false');
    await page.click('#btnFineGrid');
    assert.equal(await page.locator('#gridCtrl').isVisible(), true, '⚙ 세밀하게를 누르면 칸 수·간격이 나온다');
    assert.equal(await page.locator('#btnFineGrid').getAttribute('aria-pressed'), 'true');
    await page.click('#btnFineGrid');
    assert.equal(await page.locator('#gridCtrl').isVisible(), false);
    assert.equal(await page.locator('#skDrawer').isVisible(), false, '부품 서랍은 처음에 닫혀 있다 (캔버스를 가리지 않게)');
    const canvas = await box(page, '#canvas');
    assert.ok(canvas.width > 700, `캔버스가 넓다 (${Math.round(canvas.width)})`);
    await page.click('#btnSkDrawer');
    assert.equal(await page.locator('#skDrawer').isVisible(), true);
    await page.click('#btnSkDrawer');
    assert.equal(await page.locator('#skDrawer').isVisible(), false);
    // 칸 도구: 그림 옆에 이름 (손가락으로는 마우스를 올려 이름을 볼 수 없다), 한 줄, 캔버스 안
    await page.locator('#canvas .region .r-title').first().click(); // (칸 안의 부품을 누르면 부품 창이 뜨므로 제목 줄을 누른다)
    const tools = page.locator('#canvas .r-toolbar');
    await tools.waitFor();
    assert.match((await tools.innerText()).replace(/\s+/g, ' '), /좌우로 나누기.*위아래로 나누기.*다른 화면으로.*지우기/);
    const tb = await tools.boundingBox();
    const wrap = await box(page, '#canvasWrap');
    assert.ok(tb.height <= 36, `칸 도구가 한 줄 (${Math.round(tb.height)}px)`);
    assert.ok(tb.x >= wrap.x && tb.x + tb.width <= wrap.x + wrap.width, '칸 도구가 캔버스 안에 있다');
    // ▭ 상자 보기: 칸 ID(#today-list) 같은 코드 이름은 쉬운 모드에서 보이지 않는다
    await page.click('[data-skview="box"]');
    await page.waitForSelector('#canvas .region .r-id');
    assert.equal(await page.locator('#canvas .region .r-id .r-code').first().isVisible(), false);
    assert.match(await page.locator('#canvas .region .r-id').first().innerText(), /^✓ 만들었어요$/);
    await page.click('[data-skview="skel"]');
    await page.click('#viewSeg [data-view="preview"]');

    // ③ 🗂 모든 앱 보기: 지우기를 취소해도 창이 남고, 지운 앱은 같은 창 아래에서 되살린다
    await page.click('#btnMore');
    await page.locator('#moreSheet [data-more]', { hasText: '모든 앱 보기' }).first().click();
    await page.waitForSelector('#hubBody .proj-card');
    assert.equal(await page.locator('#hubTrashToggle').count(), 0, '지운 앱이 없으면 줄이 없다');
    assert.doesNotMatch(await page.locator('#hubBody').innerText(), /#my-app|영역|프로젝트/, '카드에 코드 같은 말이 없다');
    const del = page.locator('#hubBody [data-hub-del="지울 앱"]');
    await del.click();
    const sub = page.locator('dialog.dlg-sub[open]');
    await sub.waitFor();
    assert.match(await sub.innerText(), /"지울 앱" 앱을 지울까요\?/);
    assert.equal(await page.locator('dialog[open]').count(), 2, '확인 창은 목록 창 위에 하나 더 뜬다');
    await sub.locator('button[value="cancel"]').click();
    await sub.waitFor({ state: 'detached' });
    assert.ok(await page.locator('#hubBody').isVisible() && await del.count() === 1, '취소하면 목록 창이 그대로 남는다');
    await del.click();
    await sub.locator('button[value="ok"]').click();
    const toggle = page.locator('#hubTrashToggle');
    await toggle.waitFor();
    assert.match(await toggle.innerText(), /🗑 지운 앱 1개 보기/);
    assert.equal(await del.count(), 0);
    assert.ok(await page.locator('#hubBody').isVisible(), '다른 앱을 지워도 목록 창은 그대로');
    assert.equal((await srv.api('GET', '/api/projects')).current, first, '보던 앱은 그대로 열려 있다');
    await toggle.click();
    assert.match(await page.locator('#hubBody .hub-trash-list li').innerText(), /지울 앱[\s\S]*빈 앱 · 지운 때/);
    await page.click('#hubBody [data-hub-untrash]');
    await page.waitForSelector('#hubBody .proj-card.fresh');
    assert.match(await page.locator('#hubBody .proj-card.fresh').innerText(), /지울 앱[\s\S]*🆕 방금 들어옴/);
    assert.equal(await toggle.count(), 0, '되살리면 지운 앱 줄이 사라진다');
    assert.ok((await srv.api('GET', '/api/projects')).list.includes('지울 앱'));
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.stop();
    ai.server.close();
  }
});

// 손가락으로 톡 누르면(손을 뗄 때) 칸 도구·부품 창이 그 자리에 뜨고, 같은 누름의 click 이 막 뜬 단추에 떨어졌다:
// 칸을 고르기만 했는데 "다른 화면으로 이동" 창이 뜨거나 칸이 둘로 나뉘고, 부품을 누르면 종류가 저절로 바뀌거나 창이 바로 닫혔다
test('브라우저(손가락 화면): 칸·부품을 톡 눌러 고르기만 하면 막 뜬 단추가 눌리지 않고, 칸 도구는 휴대폰 화면 밖으로 나가지 않는다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    // 첫 화면에 네 칸 (위에 한 칸, 아래에 왼쪽·가운데·오른쪽). 가운데 칸("명단 관리")의 도구 줄은 칸보다 길어서 양옆으로 넘친다
    const layout = await srv.api('GET', '/api/layout');
    await srv.api('PUT', '/api/layout', {
      ...layout, name: '우리 반 출결', grid,
      screens: [
        { id: 'today', title: '오늘', grid, regions: [
          { id: 'today-list', title: TITLES['today-list'], x: 0, y: 0, w: 12, h: 4, color: '#4f46e5' },
          { id: 'summary-table', title: TITLES['summary-table'], x: 0, y: 4, w: 4, h: 8, color: '#0f9d6b' },
          { id: 'roster-edit', title: TITLES['roster-edit'], x: 4, y: 4, w: 4, h: 8, color: '#d97706' },
          { id: 'memo-box', title: '메모', x: 8, y: 4, w: 4, h: 8, color: '#64748b' },
        ] },
        { id: 'summary', title: '모아 보기', grid, regions: [{ id: 'note-box', title: '알림', x: 0, y: 0, w: 12, h: 12, color: '#64748b' }] },
      ],
    });
    for (const id of Object.keys(TITLES)) await srv.api('PUT', `/api/regions/${id}`, card(id, TITLES[id]));
    const saved = async () => JSON.stringify((await srv.api('GET', '/api/layout')).screens.map((s) => s.regions));
    const before = await saved();
    browser = await launch();

    // ── 태블릿 (세로 820px) ──
    let ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
    let page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    await page.locator('[data-view="design"]').first().tap();
    await page.waitForSelector('#canvas .region');
    await page.locator('[data-skview="box"]').first().tap();
    await page.waitForSelector('#canvas .region .r-id');
    const regions = page.locator('#canvas .region');
    assert.equal(await regions.count(), 4);
    const R = (id) => `#canvas .region[data-id="${id}"]`;
    const tapAt = async (sel, fx, dy) => { const b = await rectOf(page, sel); const at = { x: b.x + b.width * fx, y: dy == null ? b.y + b.height / 2 : b.y + dy }; await page.touchscreen.tap(at.x, at.y); return at; };
    let hitBar = 0;
    for (const fx of [0.92, 0.5, 0.08]) {
      // 다른 칸을 골라 둔 채로, 도구 줄이 아직 없는 칸의 위쪽(도구 줄이 뜰 자리)을 톡 누른다
      await tapAt(R('today-list'), 0.03, 40);
      await page.waitForSelector(`${R('today-list')}.selected`);
      const at = await tapAt(R('roster-edit'), fx, 14);
      await page.waitForSelector(`${R('roster-edit')}.selected`);
      await page.waitForTimeout(500);
      const tb = await rectOf(page, '#canvas .r-toolbar');
      if (at.x >= tb.x && at.x <= tb.x + tb.width && at.y >= tb.y && at.y <= tb.y + tb.height) hitBar++;
      assert.equal(await page.locator('dialog[open]').count(), 0, `고르기만 했는데 창이 뜨지 않는다 (${fx})`);
      assert.equal(await regions.count(), 4, `칸이 나뉘지 않는다 (${fx})`);
    }
    assert.ok(hitBar >= 1, '누른 자리에 도구 단추가 떴는데도 눌리지 않았다 (이 시험이 그 상황을 실제로 만들었는지)');
    assert.equal(await saved(), before, '배치가 바뀌지 않았다');
    // 도구 단추를 손가락으로 누르면 제대로 눌린다
    await tapAt('#canvas .r-toolbar [data-rcmd="delete"]', 0.5);
    await page.waitForSelector('#dlg[open]');
    assert.match(await page.locator('#dlg').innerText(), /'명단 관리' 칸을 지울까요\?/);
    await page.locator('#dlg button[value="cancel"]').tap();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.equal(await regions.count(), 4);
    // 자판으로도 눌린다 (손가락 누름만 가려낸다)
    await page.locator('#canvas .r-toolbar [data-rcmd="delete"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#dlg[open]');
    await page.locator('#dlg button[value="cancel"]').tap();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));

    // 🦴 뼈대 보기: 부품을 톡 누르면 부품 창이 뜨고 그대로 있다 (바로 닫히거나 종류가 바뀌지 않는다)
    await page.locator('[data-skview="skel"]').first().tap();
    await page.waitForSelector('#canvas .sk-part[data-pk]');
    // 가운데가 실제로 눌리는 부품만 (칸보다 길어 잘린 부품은 빼고), 칸마다 하나씩
    const keys = await page.evaluate(() => {
      const seen = new Set();
      return [...document.querySelectorAll('#canvas .sk-part[data-pk]')].filter((el) => {
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        if (!hit || !el.contains(hit) || seen.has(el.dataset.prid)) return false;
        seen.add(el.dataset.prid);
        return true;
      }).map((el) => el.dataset.pk);
    });
    assert.ok(keys.length >= 2, `누를 부품이 보인다 (${keys.length})`);
    for (const pk of keys) {
      const sel = `#canvas .sk-part[data-pk="${pk}"]`;
      const name = String(await page.locator(sel).getAttribute('title')).split(' · ')[0];
      await tapAt(sel, 0.5);
      await page.waitForSelector('.sk-sheet.on');
      await page.waitForTimeout(600);
      assert.equal(await page.locator('.sk-sheet.on').count(), 1, `부품 창이 바로 닫히지 않는다 (${name})`);
      assert.match(await page.locator('.sk-sheet.on h3').innerText(), new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '누른 부품 그대로');
      assert.equal(await page.locator('.sk-sheet.on .sk-kindpick button.on').count(), 1);
      await page.locator('.sk-sheet.on [data-skact="close"]').tap();
      // 창이 사라지는 움직임이 끝날 때까지 (그 사이에는 사라지는 창이 누름을 받는다)
      await page.waitForFunction(() => { const w = document.querySelector('.sk-sheet'); return w && !w.classList.contains('on') && getComputedStyle(w).visibility === 'hidden'; });
    }
    await page.waitForTimeout(1200); // 바뀐 것이 있으면 저장될 시간
    assert.equal(await saved(), before, '부품을 눌러 보기만 했으면 아무것도 바뀌지 않는다');
    assert.deepEqual(errors, []);
    await ctx.close();

    // ── 휴대폰 (390px): 칸 도구 줄이 화면 밖으로 나가지 않는다 (이름이 붙어 길어진 뒤 왼쪽으로 87px 나갔다) ──
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    await page.locator('[data-view="design"]').first().tap();
    await page.waitForSelector('#canvas .region');
    const bar = await box(page, '#stageBar');
    assert.ok(bar.height <= 52, `휴대폰에서도 위 줄이 한 줄 (${Math.round(bar.height)}px)`);
    for (const id of ['summary-table', 'roster-edit', 'memo-box', 'today-list']) {
      // 칸 제목 줄을 눌러 고른다 (칸 안의 부품을 누르면 부품 창이 뜬다)
      const t = await rectOf(page, `#canvas .region[data-id="${id}"] .r-title`);
      await page.touchscreen.tap(t.x + Math.min(20, t.width / 2), t.y + t.height / 2);
      await page.waitForSelector(`#canvas .region.selected[data-id="${id}"]`);
      await page.waitForTimeout(300);
      const tb = await rectOf(page, '#canvas .r-toolbar');
      assert.ok(tb.x >= 0 && tb.x + tb.width <= 390, `칸 도구가 화면 안에 (${id}: ${Math.round(tb.x)}~${Math.round(tb.x + tb.width)})`);
      assert.equal(await page.locator('dialog[open]').count(), 0);
    }
    assert.equal(await saved(), before);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally {
    await browser?.close();
    await srv.stop();
  }
});
