// 💬 대화로 고치기·만들기 흐름: 진행 목록 · 만들다가 멈춘 앱 · 계획 카드 상태 · 묻지 않고 실행 · 고친 뒤 점검 한 줄
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  buildStageIndex, buildStageList, interruptedBuild, isConnectionError, appHasOwnTabs,
  planAskReason, planWorkCount, planWhyLine, planUidOf, planCardState, PLAN_STATE_TEXT, checkLine, isCheckLine, mergeFocus, planCutInfo, isCutRunLine,
} from '../public/chatflow.js';
import { buildSpec } from '../public/guide.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 브라우저를 실제로 띄울 수 있을 때만 화면 시험을 한다 (꾸러미만 있고 브라우저가 없으면 건너뜀)
const chromium = await findChromium();

test('진행 목록: 점검·고치기·다듬기 단계 글도 제 단계로, 단계는 뒤로 가지 않고 끝난 단계는 done', () => {
  // 전에는 이 글들이 0단계(요청서 저장)로 떨어져 처음 상태처럼 보였다
  for (const label of [
    '⚡ [1단계/2] 앱이 열리고 버튼이 이어지는지 빠르게 보는 중…',
    '🔬 [2단계/2] 실제로 써 보는 순서를 만들어 하나씩 눌러 보는 중…',
    '🔬 [2단계/2] 실제로 눌러 보며 점검하는 중… (2번째 · 많아야 5번)',
    '🩺 [2단계] 1번째 써 보기(최대 5번)에서 안 되는 곳 2군데를 고치는 중…',
  ]) assert.equal(buildStageIndex(label), 4, label);
  assert.equal(buildStageIndex('3/4 제작 중 · 오늘 출결'), 3);
  // 칸 이름에 "점검"·"다듬기"·"써 보기" 가 들어 있어도 칸 만들기 단계 (2026-12-21 심박 실험 앱: "안전 점검" 칸에서 진행판이 점검으로 넘어감)
  for (const label of ['3/4 제작 중 · 안전 점검', '제작 중 · 결과 다듬기', '3/4 제작 중 · 써 보기 안내', '3/4 제작 중 (11/24)']) {
    assert.equal(buildStageIndex(label), 3, label);
  }
  assert.equal(buildStageList({ label: '3/4 제작 중 · 안전 점검', prevAt: 3, total: 24, current: 11 }).at, 3);
  assert.equal(buildStageIndex('2/4 화면 칸마다 할 일을 나누는 중…'), 2);
  assert.equal(buildStageIndex('화면을 설계하는 중… (AI 가 화면과 기능을 나누고 있어요)'), 1);
  assert.equal(buildStageIndex('🔍 다듬기 1번째: 앱 전체와 휴대폰·컴퓨터 화면을 살펴보는 중…'), 5);
  assert.equal(buildStageIndex('무슨 말인지 모르는 글'), -1);

  const check = buildStageList({ label: '⚡ [1단계/2] 앱이 열리고 버튼이 이어지는지 빠르게 보는 중…', prevAt: 3 });
  assert.deepEqual(check.items.map((i) => i.state), ['done', 'done', 'done', 'done', 'on']);
  // 모르는 글이 와도 앞 단계로 돌아가지 않는다
  assert.equal(buildStageList({ label: '…', prevAt: 4 }).at, 4);
  assert.equal(buildStageList({ label: '요청서를 저장하는 중…', prevAt: 4 }).at, 4);
  // 칸을 쓰는 동안: 칸 7/18
  const regions = buildStageList({ label: '3/4 제작 중 (7/18)', prevAt: 2, current: 7, total: 18 });
  assert.equal(regions.items[3].text, '화면마다 만들기 · 칸 7/18');
  assert.equal(regions.items[3].state, 'on');
  assert.equal(regions.items[4].state, 'todo');
  // ✨ 다듬기 단계: 여섯 번째 줄이 생기고 앞은 모두 끝
  const polish = buildStageList({ label: '🔧 다듬기 1번째: 3곳 고치는 중…', prevAt: 4, quality: true });
  assert.equal(polish.items.length, 6);
  assert.deepEqual(polish.items.map((i) => i.state), ['done', 'done', 'done', 'done', 'done', 'on']);
});

test('만들다가 멈춘 앱: 나눈 칸 가운데 못 만든 칸 · 표시가 남았으면 배치 뒤·점검 중 끊긴 것도 알아본다', () => {
  const leafIds = Array.from({ length: 18 }, (_, i) => `r${i}`);
  const wf = { workload: '출결 앱', distributed: leafIds.map((region) => ({ region, prompt: 'x' })) };
  const half = interruptedBuild({ wf, leafIds, built: leafIds.slice(0, 11) });
  assert.equal(half.text, '18칸 가운데 11칸을 만들었어요.');
  assert.equal(half.left.length, 7);
  assert.equal(half.stage, 'regions');
  // 다 만든 앱 · 요청서가 없는 앱(손으로 그린 배치) · 칸이 없는 앱은 멈춘 것이 아니다
  assert.equal(interruptedBuild({ wf, leafIds, built: leafIds }), null);
  assert.equal(interruptedBuild({ wf: { workload: '', distributed: wf.distributed }, leafIds, built: [] }), null);
  assert.equal(interruptedBuild({ wf, leafIds: [], built: [] }), null);
  // 손으로 더한 칸(나눈 목록에 없음)은 세지 않는다
  assert.equal(interruptedBuild({ wf, leafIds: [...leafIds, 'extra'], built: leafIds }), null);
  // 할 일을 나누기 전에 꺼졌으면: "만드는 중" 표시가 있을 때만
  assert.equal(interruptedBuild({ wf: { workload: 'x', distributed: [] }, leafIds, built: [] }), null);
  const early = interruptedBuild({ wf: { workload: 'x', distributed: [] }, leafIds, built: [], marker: { stage: 'regions' } });
  assert.equal(early.text, '18칸을 만들기 전에 멈췄어요.');
  // 칸은 다 만들고 점검하다가 꺼짐
  const chk = interruptedBuild({ wf, leafIds, built: leafIds, marker: { stage: 'check' } });
  assert.equal(chk.stage, 'check');
  assert.match(chk.text, /점검하다가 멈췄어요/);

  assert.ok(isConnectionError('Failed to fetch'));
  assert.ok(isConnectionError('로컬 LLM 서버(http://127.0.0.1:1/v1)에 연결하지 못했습니다.'));
  assert.ok(!isConnectionError('코드에 문법 오류가 있습니다'));
});

test('계획 카드: 왜 묻는지 · 지우는 계획은 묻지 않고 실행하지 않는다 · 실행/취소/지난 계획은 누를 수 없는 상태', () => {
  const edit = { uid: 'p1', steps: [{ target: 'a', prompt: '버튼을 크게', enabled: true, valid: true }, { target: 'b', prompt: '버튼을 크게', enabled: true, valid: true }] };
  const del = { uid: 'p2', steps: [], deleteRegions: [{ id: 'c', enabled: true, valid: true }] };
  const delStep = { uid: 'p3', request: '저장된 기록을 모두 지워 줘', steps: [{ target: 'a', prompt: '기록을 비웁니다', enabled: true, valid: true }] };
  // 지시 글 속 낱말(버튼 이름 "모두 지우기")만으로는 지우는 계획으로 보지 않는다
  assert.equal(planAskReason({ uid: 'p4', request: '점수 화면을 하나 더 만들어 줘', steps: [{ target: 'a', prompt: '"모두 지우기" 버튼 옆에 점수 화면으로 가는 버튼을 넣으세요', enabled: true, valid: true }] }), '');
  assert.equal(planAskReason(edit), '');
  assert.match(planAskReason(del), /지우는/);
  assert.match(planAskReason(delStep), /지우는/);
  // 꺼 둔(못 쓰는) 지우기는 세지 않는다
  assert.equal(planAskReason({ steps: [], deleteRegions: [{ id: 'c', enabled: true, valid: false }] }), '');
  assert.equal(planWorkCount(edit), 2);
  assert.equal(planWorkCount(del), 1);

  assert.match(planWhyLine(edit), /여러 칸을 함께 고쳐야 해서 먼저 계획을 보여 드려요\. 한 칸만 고칠 때는 묻지 않고 바로 고칩니다/);
  assert.match(planWhyLine(edit, { autoRun: true }), /바로 실행해요.*끄려면/);
  assert.match(planWhyLine(del, { autoRun: true }), /실행하기 전에 한 번 여쭤봐요/);

  const options = [{ action: 'run-plan', planUid: 'p1' }, { action: 'cancel-plan' }];
  assert.equal(planUidOf(options), 'p1');
  assert.equal(planUidOf([{ action: 'build-app' }]), '');
  const st = (o) => planCardState({ uid: 'p1', latestUid: 'p1', ...o });
  assert.equal(st({ current: { uid: 'p1' } }), 'open');
  assert.equal(st({ current: { uid: 'p1', ran: true }, done: { p1: 'running' } }), 'running');
  assert.equal(st({ current: { uid: 'p1', ran: true }, done: { p1: 'ran' } }), 'ran');
  assert.equal(st({ current: null, done: { p1: 'ran' } }), 'ran', '다시 연 뒤에도 실행한 계획');
  // 실행 중에 창·제작기가 닫혔다 열리면: 처음부터 다시 누르게 하지는 않지만, "✓ 실행했어요"라고도 하지 않는다 (일부만 고쳐졌을 수 있음)
  assert.equal(st({ current: null, done: { p1: 'running' } }), 'cut');
  assert.equal(st({ current: { uid: 'p2' }, done: { p1: 'running' } }), 'cut');
  assert.equal(st({ current: null, done: { p1: 'left' } }), 'left');
  assert.equal(st({ current: null, done: { p1: 'resumed' } }), 'resumed');
  assert.doesNotMatch(PLAN_STATE_TEXT.cut, /실행했어요/);
  for (const k of ['cut', 'left', 'resumed']) assert.ok(PLAN_STATE_TEXT[k]);
  assert.equal(st({ current: null, done: { p1: 'cancelled' } }), 'cancelled');
  assert.equal(st({ current: null }), 'old', '다시 연 뒤 사라진 계획');
  assert.equal(planCardState({ uid: 'p1', latestUid: 'p9', current: { uid: 'p9' } }), 'old', '아래에 새 계획이 있음');
  for (const k of ['running', 'ran', 'cancelled', 'old']) assert.ok(PLAN_STATE_TEXT[k]);
});

test('도중에 멈춘 계획: 무엇이 됐고 무엇이 남았는지 · 지난 진행 줄을 "끝났어요"라고 하지 않기', () => {
  const run = { steps: [{ target: 'prep', title: '실험 준비', prompt: 'a' }, { target: 'graph', title: '그래프', prompt: 'b' }, { target: 'report', title: '보고서', prompt: 'c' }], done: { prep: 'ok' } };
  const info = planCutInfo(run);
  assert.equal(info.total, 3);
  assert.deepEqual(info.left.map((s) => s.target), ['graph', 'report']);
  assert.match(info.text, /3곳 가운데 1곳\("실험 준비"\)만 고쳤어요\. 남은 곳: "그래프", "보고서"\./);
  assert.match(planCutInfo({ steps: run.steps, done: {} }).text, /아직 한 곳도 고치지 못했어요/);
  assert.match(planCutInfo({ steps: run.steps, done: { prep: 'ok', graph: 'fail', report: 'ok' } }).text, /못 고친 곳: "그래프"/);
  assert.equal(planCutInfo(null), null);
  assert.equal(planCutInfo({ steps: [] }), null);

  // 함께 시작한 세 칸의 진행 줄 뒤에 한 칸의 결과 줄만 온 채 제작기가 꺼졌다 (2026-12-23 수업 현장 검증에서 본 모습)
  const before = 1000;
  const list = [
    { kind: 'run', ts: before, text: '⚡ 계획대로 3가지를 고치는 중…' },
    { kind: 'run', ts: before, text: '🔧 1/3 "실험 준비" 고치는 중… (한 곳에 1~3분쯤 걸려요)' },
    { kind: 'run', ts: before, text: '🔧 2/3 "그래프" 고치는 중… (한 곳에 1~3분쯤 걸려요)' },
    { kind: 'run', ts: before, text: '🔧 3/3 "보고서" 고치는 중… (한 곳에 1~3분쯤 걸려요)' },
    { kind: 'ok', ts: before, text: '✓ "실험 준비" 칸을 고쳤어요' },
  ];
  const cut = ['그래프', '보고서'];
  assert.equal(isCutRunLine(list, 1, 2000, cut), false, '끝난 칸의 줄은 끝난 줄');
  assert.equal(isCutRunLine(list, 2, 2000, cut), true);
  assert.equal(isCutRunLine(list, 3, 2000, cut), true);
  assert.equal(isCutRunLine(list, 3, 500, cut), false, '이 창에서 생긴 줄은 건드리지 않는다');
  // 뒤에 결과 줄이 하나도 없이 맨 끝에 남은 진행 줄도 끝난 것이 아니다
  assert.equal(isCutRunLine([{ kind: 'run', ts: before, text: '✨ 표 고치는 중…' }], 0, 2000), true);
  assert.equal(isCutRunLine([{ kind: 'run', ts: before, text: '✨ 표 고치는 중…' }, { kind: 'ok', ts: before, text: '✓' }], 0, 2000), false);
});

test('고친 뒤 점검 한 줄 · 연달아 고친 곳 합치기 · 앱에 탭이 있는지', () => {
  const ok = checkLine({ totalErrors: 0 }, { where: '오늘 출결' });
  assert.equal(ok.kind, 'ok');
  assert.equal(ok.text, '✅ 고친 뒤 점검: 문제없어요 (오늘 출결)');
  const bad = checkLine({ totalErrors: 2 });
  assert.equal(bad.kind, 'err');
  assert.equal(bad.text, '⚠ 고친 뒤 점검에서 2가지를 찾았어요');
  assert.ok(isCheckLine(ok.text) && isCheckLine(bad.text));
  assert.ok(!isCheckLine('✓ 계획대로 고쳤어요'));
  assert.equal(checkLine(null).kind, 'err');

  assert.deepEqual(mergeFocus({ regions: ['a'], modules: [] }, { regions: ['b', 'a'], modules: ['m'] }), { regions: ['a', 'b'], modules: ['m'] });
  assert.equal(mergeFocus(null, { regions: ['a'] }), null, '한쪽이 앱 전체면 전체');

  const nav = "root.querySelector('button').addEventListener('click', () => app.navigate('b'));";
  assert.ok(appHasOwnTabs([[nav, ''], ['', nav]]));
  assert.ok(!appHasOwnTabs([[nav], ['']]), '다른 화면으로 못 가는 화면이 있으면 제작기 줄을 숨기지 않는다');
  assert.ok(!appHasOwnTabs([[nav]]));
});

// ───────────── 실제 브라우저 ─────────────
async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-chatflow-'));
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
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  return { api, base, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
const navJs = "root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));";
const card = (id, title, nav = true) => ({
  html: `<section><h2>${title}</h2><button type="button" id="${id}-add">＋ 넣기</button><ul id="${id}-list"></ul>${nav ? '<nav><button type="button" data-go="today">오늘</button><button type="button" data-go="summary">모아 보기</button></nav>' : ''}</section>`,
  css: 'section { padding: 8px; }',
  js: `const l = root.querySelector('#${id}-list'); root.querySelector('#${id}-add').addEventListener('click', () => { const li = document.createElement('li'); li.textContent = '항목'; l.appendChild(li); });${nav ? `\n${navJs}` : ''}`,
});

// 두 화면(오늘·모아 보기)에 세 칸. built: 코드를 넣을 칸
async function seedApp(srv, built) {
  const layout = await srv.api('GET', '/api/layout');
  await srv.api('PUT', '/api/layout', {
    ...layout, name: '우리 반 출결', grid,
    screens: [
      { id: 'today', title: '오늘', grid, regions: [{ id: 'today-list', title: '오늘 출결', x: 0, y: 0, w: 12, h: 12, color: '#4f46e5' }] },
      { id: 'summary', title: '모아 보기', grid, regions: [
        { id: 'summary-table', title: '모아 보기', x: 0, y: 0, w: 12, h: 6, color: '#0f9d6b' },
        { id: 'roster-edit', title: '명단 관리', x: 0, y: 6, w: 12, h: 6, color: '#d97706' },
      ] },
    ],
  });
  const titles = { 'today-list': '오늘 출결', 'summary-table': '모아 보기', 'roster-edit': '명단 관리' };
  for (const id of built) await srv.api('PUT', `/api/regions/${id}`, card(id, titles[id]));
  await srv.api('PUT', '/api/workflow', { workload: '우리 반 출결 앱', step: 5, distributed: Object.keys(titles).map((region) => ({ region, prompt: `${region} 을 만드세요` })) });
}

test('브라우저: 만들다가 멈춘 앱은 다시 열면 "멈춘 곳부터 이어서 만들기"를 안내하고, 나중에를 누르면 얇은 띠로 남는다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    await seedApp(srv, ['today-list']);
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    // 이 기기에 "만드는 중" 표시가 없으면(다른 기기에서 만들던 앱): 미리보기 위 얇은 띠
    await page.waitForSelector('.cf-resume.mini');
    assert.match(await page.locator('.cf-resume').innerText(), /3칸 가운데 1칸을 만들었어요/);
    // 만드는 도중 꺼졌다 켜진 것처럼: 표시를 남기고 다시 연다 → 큰 안내 카드
    await page.evaluate(() => localStorage.setItem(`ide-building:${document.querySelector('#projectSel').value}`, JSON.stringify({ stage: 'regions', at: Date.now() })));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.cf-resume:not(.mini)');
    const text = await page.locator('.cf-resume').innerText();
    assert.match(text, /만들다가 멈췄어요/);
    assert.match(text, /3칸 가운데 1칸을 만들었어요/);
    assert.equal(await page.locator('.cf-resume [data-cf="resume"]').innerText(), '▶ 멈춘 곳부터 이어서 만들기');
    assert.ok(await page.locator('.cf-resume [data-cf="resume"]').isVisible(), '쉬운 모드에서도 보인다');
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('pro-mode'))));
    await page.click('.cf-resume [data-cf="later"]');
    await page.waitForSelector('.cf-resume.mini');
    // 띠는 미리보기를 덮지 않고 그 위에 한 줄로
    const bar = await page.locator('.cf-resume.mini').boundingBox();
    const frame = await page.locator('#preview').boundingBox();
    assert.ok(bar.y + bar.height <= frame.y + 1, '띠가 미리보기 위에 있다');
    assert.ok(await page.locator('.cf-resume.mini [data-cf="resume"]').isVisible());
  } finally {
    await browser?.close();
    await srv.stop();
  }
});

test('브라우저: 계획 카드는 실행한 뒤 "✓ 실행했어요"로 바뀌어 다시 눌리지 않고, 점검 결과가 대화칸에 한 줄로 남는다 · 확인 목록은 미리보기를 덮지 않는다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const ai = await startGuideMockAi({ jargonFirst: false });
  const srv = await startServer();
  let browser;
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    await seedApp(srv, ['today-list', 'summary-table', 'roster-edit']);
    await srv.api('PUT', '/api/guide', { spec: buildSpec({ kind: 'attendance', oneLiner: '우리 반 출결', answers: {}, questions: [], title: '우리 반 출결' }) });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('.cf-resume').count(), 0, '다 만든 앱에는 안내가 없다');
    // 할 일이 끝난 표시: 실행을 기다리는 계획이 있으면 "대기 중" 이 아니라 "🙋 계획 확인 기다림" (끝난 줄 알고 승인을 늦게 누르지 않게)
    const idle = () => page.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled && /^(대기 중|🙋 계획 확인 기다림)$/.test(document.querySelector('#plStateBadge')?.textContent || ''), null, { timeout: 90000 });

    // 여러 칸을 고치는 요청 → 계획 카드 (왜 묻는지 첫 줄)
    await page.fill('#previewPromptInput', '버튼을 크게 해줘');
    await page.press('#previewPromptInput', 'Enter');
    const runBtn = page.locator('#plLiveLog .pl-opt-btn', { hasText: '이 계획대로 실행' });
    await runBtn.waitFor({ timeout: 60000 });
    await idle();
    assert.equal(await page.locator('#plStateBadge').innerText(), '🙋 계획 확인 기다림', '계획을 기다리는 동안은 "대기 중" 이 아니다');
    assert.match(await page.locator('#plLiveLog .pl-item.ai').last().innerText(), /여러 칸을 함께 고쳐야 해서 먼저 계획을 보여 드려요/);
    assert.equal(await page.locator('#plLiveLog .pl-opt-btn', { hasText: '다음부터는 묻지 않고 바로 실행' }).count(), 1);
    await runBtn.click();
    await page.waitForSelector('#plLiveLog [data-plan-state="ran"]', { timeout: 120000 });
    await page.waitForSelector('#plLiveLog [data-pl-check]', { timeout: 120000 });
    await idle();
    assert.equal(await page.locator('#plStateBadge').innerText(), '대기 중', '실행한 뒤에는 대기 중');
    assert.equal(await runBtn.count(), 0, '실행한 계획은 누르는 단추가 없다');
    assert.match(await page.locator('#plLiveLog [data-plan-state="ran"]').innerText(), /✓ 실행했어요/);
    assert.match(await page.locator('#plLiveLog .pl-item:has([data-pl-check])').last().innerText(), /고친 뒤 점검/);
    assert.equal(await page.locator('#dlg[open]').count(), 0, '점검 결과 창이 저절로 뜨지 않는다');
    // 결과 보기 → 이미 있는 ✅ 점검 창 (쉬운 말)
    await page.locator('#plLiveLog [data-pl-check]').last().click();
    await page.waitForSelector('#qaBotBody #qaRun2');
    const dlg = await page.locator('#dlg').innerText();
    assert.match(dlg, /점검 시작 \(빠르게 본 뒤, 실제로 눌러 보며 꼼꼼히\)/);
    assert.match(dlg, /연습용 자료 넣어 보기/);
    assert.doesNotMatch(dlg, /2단 검증|심층 시나리오|가상 자료 자동 생성/);
    await page.keyboard.press('Escape');

    // 한 칸만 고치는 요청 → 묻지 않고 바로, 왜 바로 했는지 + 점검 한 줄 더
    // (모의 AI 는 늘 같은 코드를 쓴다 — 방금 계획 실행이 쓴 코드 그대로면 "칸이 그대로예요"가 맞으므로, 처음 코드로 되돌려 두고 고친다)
    await srv.api('PUT', '/api/regions/today-list', card('today-list', '오늘 출결'));
    const checks = await page.locator('#plLiveLog [data-pl-check]').count();
    await page.fill('#previewPromptInput', '오늘 출결 제목을 바꿔줘');
    await page.press('#previewPromptInput', 'Enter');
    await page.waitForFunction((n) => document.querySelectorAll('#plLiveLog [data-pl-check]').length > n, checks, { timeout: 120000 });
    assert.match(await page.locator('#plLiveLog').innerText(), /한 칸만 바꾸는 일이라 묻지 않고 바로 고쳤어요/);

    // (모의 AI 가 칸을 다시 쓰면서 탭이 사라졌으므로, 탭이 있는 칸 코드를 다시 넣는다)
    for (const [id, title] of [['today-list', '오늘 출결'], ['summary-table', '모아 보기'], ['roster-edit', '명단 관리']]) await srv.api('PUT', `/api/regions/${id}`, card(id, title));
    // 다시 열어도 실행한 계획은 눌리지 않는다
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#plLiveLog [data-plan-state]');
    assert.equal(await page.locator('#plLiveLog .pl-opt-btn', { hasText: '이 계획대로 실행' }).count(), 0);

    // 🧭 원하는 대로 됐나요?: 넓은 화면에서 미리보기를 덮지 않고, 접으면 작은 띠가 된다. 앱에 탭이 있으면 "화면:" 줄은 숨긴다
    assert.ok(await page.locator('#previewScreenBar').isVisible());
    await page.$eval('#btnGuide', (b) => b.click());
    await page.waitForSelector('.gd-root.dock.on');
    await page.waitForTimeout(500);
    const frame = await page.locator('#preview').boundingBox();
    const sheet = await page.locator('.gd-sheet').boundingBox();
    assert.ok(frame.x + frame.width <= sheet.x + 1, `미리보기(${Math.round(frame.x + frame.width)})가 확인 목록(${Math.round(sheet.x)}) 왼쪽에서 끝난다`);
    assert.ok(frame.width > 400, '미리보기가 쓸 만한 너비');
    assert.ok(!(await page.locator('#previewScreenBar').isVisible()), '앱에 탭이 있어 제작기의 화면 줄은 숨김');
    // 손잡이를 끌면 닫히거나 접히지 않고 창이 따라 옮겨진다 (주인 말 2026-12-16 "가운데 띄우고 움직일 수 있게").
    // 옮겨 두면 편집 화면이 다시 넓어지고, 제목을 두 번 누르면 오른쪽 제자리로 돌아온다
    const grab = await page.locator('.gd-grab').boundingBox();
    const gx = grab.x + grab.width / 2;
    const gy = grab.y + grab.height / 2;
    await page.mouse.move(gx, gy);
    await page.mouse.down();
    await page.mouse.move(gx - 300, gy + 80, { steps: 6 });
    await page.mouse.up();
    const moved = await page.locator('.gd-sheet').boundingBox();
    assert.ok(Math.abs(moved.x - (sheet.x - 300)) <= 2 && Math.abs(moved.y - (sheet.y + 80)) <= 2, `창이 손을 따라 옮겨진다 (${Math.round(moved.x)},${Math.round(moved.y)})`);
    assert.ok(await page.locator('.gd-root.dock.on:not(.mini)').count(), '끌어도 닫히거나 접히지 않는다');
    await page.waitForTimeout(300);
    const wide = await page.locator('#preview').boundingBox();
    assert.ok(wide.width > frame.width + 200, `옮겨 두면 미리보기가 다시 넓어진다 (${Math.round(frame.width)} → ${Math.round(wide.width)})`);
    await page.dblclick('.gd-head .gd-title');
    await page.waitForTimeout(300);
    const back = await page.locator('.gd-sheet').boundingBox();
    assert.ok(Math.abs(back.x - sheet.x) <= 2 && Math.abs(back.y - sheet.y) <= 2, '제목을 두 번 누르면 제자리');
    // 접기는 머리의 단추로 → 다시 펼침
    await page.click('[data-gd="mini"]');
    await page.waitForSelector('.gd-root.dock.mini');
    assert.ok(await page.locator('.gd-sheet').isVisible(), '접어도 닫히지 않는다');
    await page.click('[data-gd="mini"]');
    await page.waitForSelector('.gd-root.dock:not(.mini)');
    await page.click('[data-gd="mini"]');
    await page.waitForTimeout(400);
    assert.match(await page.locator('[data-gd="mini"]').innerText(), /확인 목록 펼치기/);
    const small = await page.locator('.gd-sheet').boundingBox();
    assert.ok(small.height < 90, '접으면 작은 띠');
    const send = await page.locator('#btnPreviewPromptRun').boundingBox();
    assert.ok(small.y + small.height <= send.y, '접은 띠가 보내기 버튼을 가리지 않는다');
    await page.click('.gd-icon-btn[data-gd="close"]');
    await page.waitForTimeout(400);
    assert.ok(await page.locator('#previewScreenBar').isVisible(), '닫으면 화면 줄이 돌아온다');
  } finally {
    await browser?.close();
    await srv.stop();
    ai.server.close();
  }
});
