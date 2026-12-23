// 📱💻 화면마다 누가(학생·선생님)·어떤 기기(휴대폰·태블릿·노트북·전자칠판)에서 쓰는지 정하고, 그 기기만 만들고 점검한다
// (주인 말 2026-12-16 "학생용인지 교사용인지 구별해서 태블릿 노트북 전자칠판 휴대폰 화면중 필요한 것만 제작하도록해",
//  "센서를 이용한 측정은 노트북이나 태블릿 / 스마트폰을 이용한 측정은 측정만 스마트폰으로 하고 분석과 보고서 작성은 노트북이나 태블릿")
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  normalizeDevices, devicesText, labUseDefault, planScreens, guessScreenPlan, handoffOf, planFromWorkload, applyScreenPlan,
  stackRegions, viewportPlan, neededViewports, wantsBreakpoint, bigScreenIds, screenDeviceNote, fitRequest,
} from '../public/screen-devices.js';
import { buildSpec, specToWorkload, recommendModules, defaultFor, LAB_USE, normalizeSpec, KIND_QUESTIONS, questionsFor } from '../public/guide.js';
import { labTemplate } from '../public/lab-templates.js';
import { parseProposeResponse } from '../lib/workflow.js';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { buildPromptParts } from '../lib/ai.js';
import { teacherCss } from '../lib/teacher-runtime.js';
import { buildFeatureMap, mapText } from '../lib/feature-map.js';
import { buildProjectAgentsMd } from '../lib/agents-md.js';
import { checkViewports, viewportJobs, pickShots, VIEWPORTS } from '../lib/viewport-check.js';
import { findBrowser } from '../lib/shot.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const chromium = await findChromium();
const plan = (spec) => Object.fromEntries(spec.screens.map((sc) => [sc.id, `${sc.audience}:${(sc.devices || []).join('+')}`]));
const labSpec = (tpl, answers = {}) => buildSpec({ kind: 'lab', template: tpl, answers: { ...(labTemplate(tpl)?.answers || {}), ...answers } });

test('기기 목록: 차례를 맞추고 모르는 이름·겹친 것은 뺀다', () => {
  assert.deepEqual(normalizeDevices(['board', 'phone', 'x', 'phone', 'laptop']), ['phone', 'laptop', 'board']);
  assert.deepEqual(normalizeDevices('phone'), []);
  assert.equal(devicesText(['laptop', 'phone']), '📱 휴대폰, 💻 노트북');
});

test('실험 수업 처음 값: 학생 노트북·태블릿 + 선생님 전자칠판, 휴대폰 센서로 재면 모둠 휴대폰도', () => {
  assert.deepEqual(labUseDefault({ measure: ['type'] }), ['tablet', 'board']);
  assert.deepEqual(labUseDefault({ measure: ['sensor', 'type'] }), ['tablet', 'board']);
  assert.deepEqual(labUseDefault({ measure: ['camera'] }), ['groupPhone', 'tablet', 'board']);
  assert.deepEqual(defaultFor(LAB_USE, { measure: ['motion'] }, 'lab'), ['groupPhone', 'tablet', 'board']);
  // 퀴즈·설문은 학생 화면과 선생님 화면을 따로 (누가 쓰나요 → 둘 다)
  const who = questionsFor('quiz').find((q) => q.id === 'who');
  assert.ok(who?.options.some((o) => o.id === 'both'));
  assert.deepEqual(defaultFor(who, {}, 'quiz'), ['both']);
  assert.notDeepEqual(defaultFor(questionsFor('attendance').find((q) => q.id === 'who'), {}, 'attendance'), ['both'], '출결 같은 선생님 일은 그대로');
});

test('실험 수업: 휴대폰으로 재면 측정만 휴대폰, 분석·보고서는 노트북·태블릿, 선생님 화면은 노트북·전자칠판', () => {
  const heart = labSpec('heart');
  assert.deepEqual(plan(heart), {
    board: 'teacher:laptop+board', prep: 'student:tablet+laptop', measure: 'student:phone', analysis: 'student:tablet+laptop', report: 'student:tablet+laptop',
  });
  // 재는 동안 그려지는 그래프는 측정 화면에 (분석 화면은 노트북이라 그때 값이 아직 없음)
  const live = KIND_QUESTIONS.lab.find((q) => q.id === 'graph').options.find((o) => o.id === 'live').feature;
  if (heart.screens.some((sc) => sc.items.some((it) => it.text === live))) {
    assert.ok(heart.screens.find((sc) => sc.id === 'measure').items.some((it) => it.text === live));
    assert.ok(!heart.screens.find((sc) => sc.id === 'analysis').items.some((it) => it.text === live));
  }
  // 휴대폰에서 잰 값을 노트북으로 넘기는 길: 📋 칠판에 모으기 추천 + 요청서에 넘기는 줄(손으로 옮기기도)
  assert.ok(recommendModules({ kind: 'lab', answers: labTemplate('heart').answers }).includes('classBoard'));
  const w = specToWorkload({ ...heart, skills: [...heart.skills, 'classBoard'] });
  assert.match(w, /3\. 측정 기록 — 🧒 학생 화면 · 쓰는 기기: 📱 휴대폰\n/);
  assert.match(w, /1\. 수업 화면\(칠판\) — 🧑‍🏫 선생님 화면\(학생에게는 숨김\) · 쓰는 기기: 💻 노트북, 📺 전자칠판/);
  assert.match(w, /📲 휴대폰 → 노트북·태블릿: "측정 기록" 화면은 휴대폰에서/);
  assert.match(w, /app\.board\.send\('readings'/);
  assert.match(w, /손으로 적어 넣는 칸/);
  assert.match(w, /학생 화면과 선생님 화면은 한 화면에 섞지 말고 따로/);
  // 센서 장치(블루투스)로 재면 측정도 노트북·태블릿 — 넘길 것이 없음
  const cart = labSpec('cart', { use: ['tablet', 'board'] });
  assert.equal(plan(cart).measure, 'student:tablet+laptop');
  assert.equal(handoffOf(cart.screens), null);
  assert.doesNotMatch(specToWorkload(cart), /📲 휴대폰 →/);
  // 센서 장치인데 모둠 휴대폰도 골랐으면 측정 화면은 휴대폰으로도 (분석·보고서는 그대로 노트북·태블릿)
  assert.equal(plan(labSpec('cart', { use: ['groupPhone', 'tablet', 'board'] })).measure, 'student:phone+tablet+laptop');
  // 모둠 휴대폰만 고르면 모든 학생 화면이 휴대폰 (선생님 화면 없음)
  assert.deepEqual(Object.values(plan(labSpec('heart', { use: ['groupPhone'] }))), ['student:phone', 'student:phone', 'student:phone', 'student:phone']);
  // 손으로 적기만: 모둠 휴대폰 + 태블릿이면 측정 화면은 둘 다
  assert.equal(plan(buildSpec({ kind: 'lab', answers: { measure: ['type'], use: ['groupPhone', 'tablet'] } })).measure, 'student:phone+tablet+laptop');
  // 선생님 혼자: 모든 화면이 선생님 쪽 기기
  const alone = plan(labSpec('cooling', { use: ['teacher'] }));
  assert.ok(Object.values(alone).every((v) => v.startsWith('teacher:') && !v.includes('tablet')), JSON.stringify(alone));
});

test('실험이 아닌 앱: 누가 쓰나요·어디서 열까요 답으로 화면마다 정한다', () => {
  // 퀴즈(처음 값 둘 다): 풀기·결과는 학생, 만들기는 선생님. 선생님 화면은 휴대폰을 빼고
  assert.deepEqual(plan(buildSpec({ kind: 'quiz', answers: {} })), { play: 'student:phone+laptop', result: 'student:phone+laptop', editor: 'teacher:laptop' });
  // 출결(나만): 모든 화면이 선생님이 쓰는 화면, 고른 기기 그대로 — 한쪽뿐이면 요청서에 누구 화면인지 적지 않음
  const att = buildSpec({ kind: 'attendance', answers: { device: ['phone'] } });
  assert.ok(att.screens.every((sc) => sc.devices.join() === 'phone'));
  assert.doesNotMatch(specToWorkload(att), /선생님 화면|학생 화면/);
  // 칠판·TV 에 띄우는 보기를 고른 화면에는 📺
  const big = planScreens({ kind: 'custom', screens: [{ id: 'a', title: '가' }, { id: 'b', title: '나' }], answers: { device: ['pc'] }, big: ['b'] });
  assert.deepEqual(big.map((p) => p.devices.join('+')), ['laptop', 'laptop+board']);
  // 요청서에 새로 더한 화면: 이름으로 누가, 기기는 같은 쪽 화면을 따라
  const screens = [{ audience: 'teacher', devices: ['laptop', 'board'] }, { audience: 'student', devices: ['phone'] }];
  assert.deepEqual(guessScreenPlan(screens, '전자칠판 화면'), { audience: 'teacher', devices: ['laptop', 'board'] });
  assert.deepEqual(guessScreenPlan(screens, '모둠 기록'), { audience: 'student', devices: ['phone'] });
  assert.deepEqual(guessScreenPlan([{ title: '예전 화면' }], '새 화면'), { audience: 'student' }, '기기를 정한 화면이 없는 예전 요청서는 기기를 정하지 않음');
  // 저장했다 다시 읽어도 남는다
  const back = normalizeSpec(JSON.parse(JSON.stringify(labSpec('heart'))));
  assert.deepEqual(plan(back), plan(labSpec('heart')));
});

test('요청서 글 → 레이아웃 추천: AI 가 기기를 빠뜨리거나 화면을 합쳐도 요청서대로 붙는다', () => {
  const w = specToWorkload(labSpec('heart'));
  const p = planFromWorkload(w);
  assert.equal(p.length, 5);
  assert.deepEqual(p.find((x) => x.title === '측정 기록'), { n: 3, title: '측정 기록', audience: 'student', devices: ['phone'] });
  assert.deepEqual(p[0].devices, ['laptop', 'board']);
  // 이름이 같으면 이름으로, 비슷하면 비슷한 것으로 (차례가 달라도)
  const s1 = applyScreenPlan([{ id: 'm', title: '측정' }, { id: 'b', title: '수업 화면(칠판)' }, { id: 'r', title: '결과 정리' }], p);
  assert.deepEqual(s1.map((sc) => [sc.id, sc.audience || '', (sc.devices || []).join('+')]), [['m', '', 'phone'], ['b', 'teacher', 'laptop+board'], ['r', '', 'tablet+laptop']]);
  // 학생 화면 여럿을 한 화면에 합쳤으면 학생 화면 기기를 모두
  const s2 = applyScreenPlan([{ id: 'all', title: '실험 하기' }, { id: 'b', title: '칠판' }], p);
  assert.deepEqual(s2[0].devices, ['phone', 'tablet', 'laptop']);
  // 선생님 화면만 남으면 잠글 까닭이 없다
  const s3 = applyScreenPlan([{ id: 'b', title: '수업 화면(칠판)' }], p);
  assert.equal(s3[0].audience, undefined);
  assert.deepEqual(s3[0].devices, ['laptop', 'board']);
  // AI 답의 devices 는 차례를 맞추고 모르는 것은 뺀다
  const prop = parseProposeResponse(JSON.stringify({
    screens: [{ id: 'm', title: '측정', devices: ['board', 'phone', 'watch'], regions: [{ id: 'a', title: '가', purpose: '가' }] }],
  }));
  assert.deepEqual(prop.screens[0].devices, ['phone', 'board']);
});

test('휴대폰에서만 쓰는 화면은 위→아래 한 줄, 크기별 배치·점검 크기·큰 글씨는 고른 기기만', () => {
  const st = stackRegions([{ id: 'a', x: 0, y: 0, w: 6, h: 3 }, { id: 'b', x: 6, y: 0, w: 6, h: 2 }, { id: 'c', x: 0, y: 3, w: 12, h: 1 }], ['b', 'a']);
  assert.deepEqual(st.map((r) => [r.id, r.x, r.y, r.w, r.h]), [['b', 0, 0, 12, 2], ['a', 0, 2, 12, 3], ['c', 0, 5, 12, 1]]);
  const layout = { screens: [{ id: 'stu', title: '측정', devices: ['phone'] }, { id: 'board', title: '칠판', audience: 'teacher', devices: ['laptop', 'board'] }] };
  assert.deepEqual(viewportPlan(layout), { stu: ['phone'], board: ['laptop', 'desktop'] });
  const all = VIEWPORTS.map((v) => v.id);
  assert.deepEqual(neededViewports(layout, all), all.filter((id) => ['phone', 'laptop', 'desktop'].includes(id)));
  assert.deepEqual(neededViewports({ screens: [...layout.screens, { id: 'x', title: '예전 화면' }] }, all), all, '기기를 안 정한 화면이 있으면 모두');
  assert.deepEqual(viewportJobs(layout).viewports.map((v) => v.id).sort(), ['desktop', 'laptop', 'phone']);
  assert.equal(wantsBreakpoint(layout.screens[0], 'mobile'), true);
  assert.equal(wantsBreakpoint(layout.screens[0], 'tablet'), false);
  assert.equal(wantsBreakpoint(layout.screens[1], 'mobile'), false);
  assert.equal(wantsBreakpoint({ id: 'old' }, 'mobile'), true, '예전 화면은 그대로');
  // 큰 글씨: 전자칠판에서 쓰는 화면. 노트북에서만 쓰는 선생님 화면은 아님, 기기를 안 정한 선생님 화면은 예전처럼
  assert.deepEqual(bigScreenIds({ screens: [{ id: 'a', audience: 'teacher', devices: ['laptop'] }, { id: 'b', devices: ['tablet', 'board'] }, { id: 'c', audience: 'teacher' }] }), ['b', 'c']);
  const css = teacherCss({ screens: [{ id: 'stu', devices: ['phone'] }, { id: 'board', audience: 'teacher', devices: ['laptop', 'board'] }] });
  assert.match(css, /\.ide-screen\[data-screen="board"\] \{ font-size: max\(1em, 1\.25vw\)/);
  assert.doesNotMatch(css, /data-screen="stu"\] \{ font-size/);
  assert.match(teacherCss({ name: '칠판 앱', devices: ['board'], regions: [] }), /#app \{ font-size: max\(1em, 1\.25vw\)/, '한 화면 앱도 전자칠판이면');
  assert.doesNotMatch(teacherCss({ name: '노트북 앱', devices: ['laptop'], regions: [] }), /font-size/);
  // 품질 검토 그림: 화면마다 그 화면의 크기부터 돌아가며
  const shots = [['측정', 'phone'], ['칠판', 'desktop'], ['칠판', 'laptop'], ['측정', 'laptop']].map(([screen, viewport]) => ({ screen, viewport }));
  assert.deepEqual(pickShots(shots, 3).map((s) => `${s.screen}/${s.viewport}`), ['측정/phone', '칠판/laptop', '측정/laptop']);
  // 편집기에서 기기를 바꾼 뒤 AI 에게 보내는 글
  assert.match(fitRequest('측정', ['tablet', 'laptop']), /"측정" 화면을 📟 태블릿, 💻 노트북에서만 쓰도록 고쳐 주세요[\s\S]*휴대폰 배치는 신경 쓰지 않아도/);
});

test('만들기: 영역 AI 는 그 화면의 기기만 듣고(뒷부분), 앞부분은 영역마다 같다 · 빌드·기능 지도·AGENTS.md', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'screen-devices-'));
  try {
    const p = new Project(dir);
    const grid = { cols: 12, rows: 6, gap: 8, fill: true };
    const layout = {
      name: '기기 시험', mode: 'grid', grid,
      screens: [
        { id: 'stu', title: '측정', grid, devices: ['laptop', 'phone', 'phone', 'watch'], regions: [{ id: 'stu-main', title: '측정', x: 0, y: 0, w: 12, h: 6 }] },
        { id: 'board', title: '수업 화면', grid, audience: 'teacher', devices: ['board', 'laptop'], regions: [{ id: 'board-main', title: '칠판', x: 0, y: 0, w: 12, h: 6 }] },
      ],
    };
    await p.init(layout);
    await p.saveLayout(layout);
    const saved = await p.getLayout();
    assert.deepEqual(saved.screens.map((sc) => sc.devices), [['phone', 'laptop'], ['laptop', 'board']], '저장할 때 차례를 맞추고 모르는 것은 뺀다');
    // 휴대폰에서만 쓰는 화면으로 바꿔 빌드
    saved.screens[0].devices = ['phone'];
    await p.saveLayout(saved);
    const L = await p.getLayout();
    const parts = (id) => buildPromptParts({ layout: L, region: L.screens.flatMap((s) => s.regions).find((r) => r.id === id), files: { html: '', css: '', js: '' }, request: '만들어 줘' });
    const stu = parts('stu-main');
    const board = parts('board-main');
    assert.equal(stu.stable, board.stable, '앞부분은 영역마다 같아야 캐시가 된다');
    assert.match(stu.stable, /stu 12열 × 6행 📱 휴대폰에서 씀 · board 12열 × 6행 🧑‍🏫선생님 화면 💻 노트북·📺 전자칠판에서 씀/);
    assert.match(stu.volatile, /쓰는 기기: 이 화면은 📱 휴대폰에서만 씁니다/);
    assert.match(board.volatile, /쓰는 기기: 이 화면은 💻 노트북·📺 전자칠판에서만 씁니다[\s\S]*휴대폰·태블릿 배치는 생각하지 않아도 됨/);
    assert.match(screenDeviceNote({ devices: ['board'] }), /em 으로/);
    await p.writeRegion('stu-main', { html: '<p>측정</p>' }, { backup: false });
    await p.writeRegion('board-main', { html: '<p>칠판</p>' }, { backup: false });
    const html = await buildApp(p, { preview: false });
    assert.match(html, /📱 휴대폰에서만 쓰는 화면[\s\S]*max-width: 480px/);
    assert.match(html, /"devices":\["phone"\]/);
    const map = buildFeatureMap({ layout: L, files: {} });
    assert.match(mapText(map), /\[화면 측정\][^\n]*📱 휴대폰에서 씀/);
    assert.match(buildProjectAgentsMd({ layout: L, mapText: '', modules: [] }), /쓰는 기기/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('서버: 레이아웃 추천을 적용하면 휴대폰 화면은 한 줄로 쌓고, 휴대폰에서 안 쓰는 화면에는 휴대폰 배치를 만들지 않는다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'screen-devices-srv-'));
  const projectsDir = path.join(tmp, 'projects');
  const app = path.join(projectsDir, 'devices-app');
  await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'layout.json'), JSON.stringify({ name: '기기 앱', grid: { cols: 12, rows: 12 }, regions: [{ id: 'old', title: '예전', x: 0, y: 0, w: 12, h: 12 }] }));
  const port = await freePortPair();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: projectsDir, LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const api = async (method, p, body) => {
    const r = await fetch(`${base}${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    assert.ok(r.ok, `${method} ${p} → ${r.status} ${JSON.stringify(j)}`);
    return j;
  };
  try {
    let up = false;
    for (let i = 0; i < 200 && !up; i++) {
      try { up = (await fetch(`${base}/api/settings`)).ok; } catch {}
      if (!up) await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(up, '서버가 뜸');
    const regions = [
      { id: 'meas-input', title: '입력', screen: 'measure', purpose: '값 적기' },
      { id: 'meas-chart', title: '그래프', screen: 'measure', purpose: '그래프' },
      { id: 'board-main', title: '모둠 결과', screen: 'board', purpose: '모둠 결과' },
      { id: 'board-side', title: '단계', screen: 'board', purpose: '단계' },
    ];
    const proposed = {
      screens: [
        { id: 'measure', title: '측정 기록', devices: ['phone'], phone: ['meas-chart', 'meas-input'], layout: { cols: 12, rows: 8, regions: [{ id: 'meas-input', x: 0, y: 0, w: 6, h: 8 }, { id: 'meas-chart', x: 6, y: 0, w: 6, h: 8 }] } },
        { id: 'board', title: '수업 화면(칠판)', audience: 'teacher', devices: ['laptop', 'board'], layout: { cols: 12, rows: 8, regions: [{ id: 'board-main', x: 0, y: 0, w: 8, h: 8 }, { id: 'board-side', x: 8, y: 0, w: 4, h: 8 }] } },
      ],
      regions,
    };
    await api('POST', '/api/workflow/apply-layout', { proposed, keepSkills: true });
    const L = await api('GET', '/api/layout');
    const [meas, board] = L.screens;
    assert.deepEqual(meas.devices, ['phone']);
    assert.deepEqual(meas.regions.map((r) => [r.id, r.x, r.y, r.w]), [['meas-chart', 0, 0, 12], ['meas-input', 0, 8, 12]], '휴대폰 차례대로 폭 전체로 쌓기');
    assert.equal(meas.grid.rows, 16);
    assert.equal(meas.grid.fill, false);
    assert.ok(meas.breakpoints?.mobile, '휴대폰 화면은 휴대폰 배치를 만든다');
    assert.deepEqual(board.devices, ['laptop', 'board']);
    assert.equal(board.audience, 'teacher');
    assert.equal(board.breakpoints?.mobile, undefined, '휴대폰에서 안 쓰는 화면은 휴대폰 배치 없음');
    assert.deepEqual(board.regions.map((r) => [r.id, r.w]), [['board-main', 8], ['board-side', 4]], '넓은 화면 배치는 그대로');
    // 한 화면 앱: 쓰는 기기는 앱에
    await api('POST', '/api/workflow/apply-layout', { proposed: { screens: [{ ...proposed.screens[1], audience: undefined, devices: ['tablet', 'laptop'] }], regions: regions.filter((r) => r.screen === 'board') }, keepSkills: true });
    const one = await api('GET', '/api/layout');
    assert.equal(one.screens, undefined);
    assert.deepEqual(one.devices, ['tablet', 'laptop']);
    assert.equal(one.breakpoints?.mobile, undefined);
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('화면 크기 점검: 화면마다 고른 기기 크기에서만 재고 찍는다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'screen-devices-vp-'));
  try {
    const p = new Project(dir);
    const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
    const tabs = '<nav><button type="button" data-go="stu">측정</button><button type="button" data-go="board">수업 화면</button></nav>';
    const tabsJs = "root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));";
    const layout = {
      name: '기기 점검', mode: 'grid', grid,
      screens: [
        { id: 'stu', title: '측정', grid, devices: ['phone'], regions: [{ id: 'stu-main', title: '측정', x: 0, y: 0, w: 12, h: 7 }, { id: 'stu-tabs', title: '탭', x: 0, y: 7, w: 12, h: 1 }] },
        { id: 'board', title: '수업 화면', grid, audience: 'teacher', devices: ['laptop', 'board'], regions: [{ id: 'board-main', title: '칠판', x: 0, y: 0, w: 12, h: 7 }, { id: 'board-tabs', title: '탭', x: 0, y: 7, w: 12, h: 1 }] },
      ],
    };
    await p.init(layout);
    await p.saveLayout(layout);
    const box = ':scope { height: 100%; background: #fff; }';
    await p.writeRegion('stu-main', { html: '<h2>측정</h2><p>값을 적어요</p>', css: box }, { backup: false });
    await p.writeRegion('stu-tabs', { html: tabs, js: tabsJs, css: box }, { backup: false });
    // 휴대폰·태블릿에서는 넘치는 넓은 표 — 이 화면은 노트북·전자칠판에서만 쓰므로 잡지 않아야 한다
    await p.writeRegion('board-main', { html: '<h1>오늘의 실험</h1><div style="width:1200px;height:40px;background:#def">넓은 칠판 표</div>', css: box }, { backup: false });
    await p.writeRegion('board-tabs', { html: tabs, js: tabsJs, css: box }, { backup: false });
    // IDE_BROWSER 를 주지 않은 컴퓨터에서도 돌게: 제작기가 찾는 브라우저 → 없으면 playwright 의 크로미움
    // (예전에는 process.env.IDE_BROWSER 를 그대로 넘겨, 값이 없으면 실행 파일 이름이 비어 시험이 실패했다)
    const browserPath = (await findBrowser()) || chromium.executablePath();
    const r = await checkViewports(p, browserPath, { shotsDir: path.join(dir, 'shots') });
    assert.equal(r.error, undefined);
    assert.deepEqual(r.sizes.map((v) => v.id).sort(), ['desktop', 'laptop', 'phone']);
    const shots = (name) => r.shots.filter((s) => s.screen === name).map((s) => s.viewport).sort();
    assert.deepEqual(shots('측정'), ['phone']);
    assert.deepEqual(shots('수업 화면'), ['desktop', 'laptop']);
    assert.deepEqual(r.issues.filter((i) => /^board-/.test(i.region || '') && /phone|tablet/.test(i.viewport)), []);
    assert.deepEqual(r.plan.map((x) => `${x.screen}:${x.devices.join('+')}`), ['측정:phone', '수업 화면:laptop+board']);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
