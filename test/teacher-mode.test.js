// 🧑‍🏫 선생님 모드: 선생님 화면은 학생에게 잠기고(숫자 4개로 풀기), data-teacher-only 는 학생에게 숨고,
// 선생님 화면이 없는 앱에는 아무것도 생기지 않고, 화면 크기 점검은 선생님 화면을 휴대폰·태블릿 크기로 재지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { checkViewports } from '../lib/viewport-check.js';
import { parseProposeResponse } from '../lib/workflow.js';
import { parsePlan } from '../lib/planner.js';
import { buildPromptParts } from '../lib/ai.js';
import { buildSpec, specToWorkload } from '../public/guide.js';
import { findChromium } from './fixtures/browser.js';
import { verifyProject } from '../lib/app-verify.js';

// 브라우저를 실제로 띄울 수 있을 때만 화면 시험을 한다 (꾸러미만 있고 브라우저가 없으면 건너뜀)
const chromium = await findChromium();

const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
const tabs = '<nav class="tabs"><button type="button" data-go="stu">측정</button><button type="button" data-go="board">수업 화면</button></nav>';
const tabsJs = "root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));";

async function project({ teacher = true } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'teacher-mode-'));
  const p = new Project(dir);
  const layout = {
    name: '선생님 모드 시험', mode: 'grid', grid,
    screens: [
      { id: 'stu', title: '측정', grid, regions: [
        { id: 'stu-main', title: '측정', x: 0, y: 0, w: 12, h: 7 },
        { id: 'stu-tabs', title: '아래 탭', x: 0, y: 7, w: 12, h: 1 },
      ] },
      { id: 'board', title: '수업 화면', grid, ...(teacher ? { audience: 'teacher' } : {}), regions: [
        { id: 'board-main', title: '칠판', x: 0, y: 0, w: 12, h: 7 },
        { id: 'board-tabs', title: '아래 탭', x: 0, y: 7, w: 12, h: 1 },
      ] },
    ],
  };
  await p.init(layout);
  await p.saveLayout(layout);
  const box = ':scope { height: 100%; background: #fff; border: 1px solid #ccd; }';
  await p.writeRegion('stu-main', { html: `<h2>모둠 측정</h2><p>값을 적어요</p>${teacher ? '<button type="button" class="t-only" data-teacher-only>모둠 값 모두 지우기</button><span class="s-only" data-student-only>학생 안내</span>' : ''}`, css: box }, { backup: false });
  await p.writeRegion('stu-tabs', { html: tabs, js: tabsJs, css: box }, { backup: false });
  // 휴대폰 크기에서는 넘치는 넓은 표: 선생님 화면이 휴대폰 크기로 재지면 가로 넘침 경고가 난다
  await p.writeRegion('board-main', { html: '<h1 class="board-title">오늘의 실험</h1><div style="width:1200px;height:40px;background:#def">넓은 칠판 표</div>', css: box }, { backup: false });
  await p.writeRegion('board-tabs', { html: tabs, js: tabsJs, css: box }, { backup: false });
  return { p, dir };
}

const shown = (page) => page.evaluate(() => document.querySelector('#app > .ide-screen:not([hidden])')?.dataset.screen || '');
const press = async (page, digits) => {
  for (const d of digits) await page.click(`#__ideTeacherSheet [data-k="${d}"]`);
  await page.waitForTimeout(250);
};

test('레이아웃: audience 는 teacher 만 남고 저장·다시 읽기에서 살아남는다', async () => {
  const { p, dir } = await project();
  try {
    const l = await p.getLayout();
    assert.equal(l.screens[1].audience, 'teacher');
    l.screens[0].audience = 'everyone';
    await p.saveLayout(l);
    const again = await p.getLayout();
    assert.equal('audience' in again.screens[0], false);
    assert.equal(again.screens[1].audience, 'teacher');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('빌드: 내보낸 앱은 잠근 채로, 미리보기·점검은 선생님으로. 숫자는 HTML 에 없다', async () => {
  const { p, dir } = await project();
  try {
    const html = await buildApp(p);
    assert.match(html, /"audience":"teacher"/);
    assert.match(html, /const OPEN = false;/);
    assert.match(html, /\[data-go="board"\]/);
    assert.match(html, /html:not\(\[data-role="teacher"\]\) \[data-teacher-only\] \{ display: none !important; \}/);
    assert.doesNotMatch(html, /"hash":/);
    assert.match(await buildApp(p, { preview: true }), /const OPEN = true;\n\s*const UI = true;/);
    assert.match(await buildApp(p, { teacher: 'check' }), /const OPEN = true;\n\s*const UI = false;/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('계획·추천: 선생님 화면 표시가 전해진다', () => {
  const raw = (screens) => JSON.stringify({ summary: '', screens, features: [] });
  const reg = (id) => [{ id, title: id, purpose: '' }];
  // AI 가 적어 준 audience
  let prop = parseProposeResponse(raw([{ id: 'stu', title: '측정', regions: reg('a') }, { id: 'big', title: '모아 보기', audience: 'teacher', regions: reg('b') }]));
  assert.deepEqual(prop.screens.map((s) => s.audience), [undefined, 'teacher']);
  // 안 적었으면 화면 이름으로
  prop = parseProposeResponse(raw([{ id: 'stu', title: '측정', regions: reg('a') }, { id: 'board', title: '수업 화면(칠판)', regions: reg('b') }]));
  assert.deepEqual(prop.screens.map((s) => s.audience), [undefined, 'teacher']);
  // 모든 화면 이름에 교사가 들어간 앱(교사 업무 앱)은 잠그지 않는다
  prop = parseProposeResponse(raw([{ id: 'a', title: '교사 시간표', regions: reg('a') }, { id: 'b', title: '교사 업무', regions: reg('b') }]));
  assert.deepEqual(prop.screens.map((s) => s.audience), [undefined, undefined]);
  // 대화 계획의 새 화면
  const layout = { name: 'x', grid, regions: [{ id: 'main-a', title: 'a', x: 0, y: 0, w: 12, h: 4 }] };
  const plan = parsePlan(JSON.stringify({ steps: [], newRegions: [{ id: 'board-main', title: '수업 안내', purpose: '큰 글씨', screen: 'board', screenTitle: '수업 화면', screenAudience: 'teacher' }] }), ['main-a'], { layout });
  assert.equal(plan.newRegions[0].screenAudience, 'teacher');
  // 길잡이: 칠판 수업 화면은 요청서에 선생님 화면으로 적힌다
  const spec = buildSpec({ kind: 'lab', oneLiner: '용수철 실험', answers: { use: ['tablet', 'board'] } });
  if (spec.screens.some((s) => s.id === 'board')) assert.match(specToWorkload(spec), /수업 화면\(칠판\) — 🧑‍🏫 선생님 화면/);
});

test('영역 프롬프트: 선생님 화면 안내는 바뀌는 뒷부분에만', async () => {
  const { p, dir } = await project();
  try {
    const layout = await p.getLayout();
    const parts = (id) => buildPromptParts({ layout, region: layout.screens.flatMap((s) => s.regions).find((r) => r.id === id), files: { html: '', css: '', js: '' }, request: '만들어 줘' });
    const board = parts('board-main');
    const stu = parts('stu-main');
    assert.match(board.volatile, /선생님 화면: 전자칠판 1920×1080/);
    assert.doesNotMatch(stu.volatile, /선생님 화면: 전자칠판/);
    assert.equal(board.stable, stu.stable, '앞부분은 영역마다 같아야 캐시가 된다');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('학생은 선생님 화면을 못 보고, 숫자를 정한 뒤 맞게 눌러야 열린다', { timeout: 90000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const { p, dir } = await project();
  let browser;
  try {
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, await buildApp(p));
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + file);
    await page.waitForTimeout(400);

    // (a) 학생: 선생님 화면 탭이 안 보이고, 가려고 하면 화면은 그대로이고 시트가 열린다
    assert.equal(await page.evaluate(() => [window.app.role, window.app.isTeacher(), document.documentElement.dataset.role].join()), 'student,false,student');
    assert.equal(await page.evaluate(() => typeof window.app.teacher.as), 'undefined', '내보낸 앱에는 점검용 역할 바꾸기가 없다');
    assert.equal(await shown(page), 'stu');
    assert.equal(await page.isVisible('[data-region="stu-tabs"] [data-go="board"]'), false, '선생님 화면 탭은 학생에게 숨김');
    assert.equal(await page.isVisible('[data-region="stu-tabs"] [data-go="stu"]'), true);
    // (c) data-teacher-only 는 숨고 data-student-only 는 보인다
    assert.equal(await page.isVisible('.t-only'), false);
    assert.equal(await page.isVisible('.s-only'), true);
    assert.equal(await page.evaluate(() => window.app.navigate('board')), false);
    assert.equal(await shown(page), 'stu');
    assert.equal(await page.evaluate(() => document.querySelector('#__ideTeacherSheet').open), true);
    assert.match(await page.innerText('#__ideTeacherSheet p'), /처음이에요/);
    if (process.env.TEACHER_SHOT_DIR) await page.screenshot({ path: path.join(process.env.TEACHER_SHOT_DIR, 'teacher-unlock-sheet-phone.png') });

    // (b) 처음: 두 번 눌러 정한다. 두 번이 다르면 다시
    await press(page, '1234');
    assert.match(await page.innerText('#__ideTeacherSheet p'), /한 번 더/);
    await press(page, '1235');
    assert.match(await page.innerText('#__ideTeacherSheet p'), /달라요/);
    assert.equal(await shown(page), 'stu');
    await press(page, '1234');
    await press(page, '1234');
    assert.equal(await shown(page), 'board', '정하고 나면 가려던 선생님 화면으로');
    assert.equal(await page.evaluate(() => window.app.role), 'teacher');
    assert.equal(await page.isVisible('.board-title'), true);
    const saved = await page.evaluate(() => localStorage.getItem('__ideStore:~teacher~:pin'));
    assert.doesNotMatch(saved, /1234/, '숫자 그대로 저장하지 않는다');
    assert.match(saved, /"salt":"[0-9a-f]+","hash":"[0-9a-f]{16}"/);
    // 선생님: 탭이 보이고 🧑‍🏫 표시, data-teacher-only 보임, data-student-only 숨음
    assert.equal(await page.isVisible('[data-region="board-tabs"] [data-go="board"]'), true);
    assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('[data-region="board-tabs"] [data-go="board"]'), '::before').content), /🧑‍🏫/);
    await page.evaluate(() => window.app.navigate('stu'));
    assert.equal(await page.isVisible('.t-only'), true);
    assert.equal(await page.isVisible('.s-only'), false);

    // 새로고침해도 이 탭에서는 선생님 그대로
    await page.reload();
    // 정해 둔 시간(0.4초)만 기다리면 바쁠 때(전체 시험) 앱이 역할을 되살리기 전에 읽어 가끔 student 였다 → 될 때까지(최대 5초) 기다린 뒤 확인
    await page.waitForFunction(() => window.app?.role === 'teacher', null, { timeout: 5000 }).catch(() => {});
    assert.equal(await page.evaluate(() => window.app.role), 'teacher');

    // 잠그기: 🧑‍🏫 단추 → 학생으로, 선생님 화면을 보고 있었으면 학생 화면으로
    await page.evaluate(() => window.app.navigate('board'));
    const roles = [];
    await page.exposeFunction('__noteRole', (r) => roles.push(r));
    await page.evaluate(() => window.app.on('role:changed', (r) => window.__noteRole(r)));
    await page.click('#__ideTeacherFab button');
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => window.app.role), 'student');
    assert.equal(await shown(page), 'stu');
    assert.deepEqual(roles, ['student']);

    // 틀린 숫자로는 안 열리고, 맞는 숫자로 열린다 (탭이 숨어 있으니 🧑‍🏫 단추로)
    await page.click('#__ideTeacherFab button');
    await page.waitForTimeout(150);
    assert.match(await page.innerText('#__ideTeacherSheet p'), /선생님 숫자 4개를/);
    await press(page, '9999');
    assert.equal(await shown(page), 'stu');
    assert.equal(await page.evaluate(() => window.app.role), 'student');
    assert.match(await page.innerText('#__ideTeacherSheet p'), /숫자가 달라요/);
    await press(page, '1234');
    assert.equal(await shown(page), 'board');
    assert.deepEqual(roles, ['student', 'teacher']);

    // 새 탭(새 수업 시간): 다시 학생으로 시작. 주소에 선생님 화면을 적어도 시트만 열리고, #teacher 로도 시트가 열린다
    const page2 = await ctx.newPage();
    await page2.goto('file://' + file + '#board');
    await page2.waitForTimeout(400);
    assert.equal(await shown(page2), 'stu');
    assert.equal(await page2.evaluate(() => document.querySelector('#__ideTeacherSheet')?.open), true);
    await page2.goto('file://' + file + '?x=1#teacher');
    await page2.waitForTimeout(400);
    assert.equal(await shown(page2), 'stu');
    assert.equal(await page2.evaluate(() => document.querySelector('#__ideTeacherSheet')?.open), true);
    assert.deepEqual(errs, []);

    // 제작기 미리보기: 잠금 없이 선생님 화면이 바로 열린다
    const prev = path.join(dir, 'preview.html');
    await fs.writeFile(prev, await buildApp(p, { teacher: 'check' }));
    const page3 = await (await browser.newContext()).newPage();
    await page3.goto('file://' + prev);
    await page3.waitForTimeout(300);
    assert.equal(await page3.evaluate(() => window.app.navigate('board')), true);
    assert.equal(await shown(page3), 'board');
    assert.equal(await page3.$('#__ideTeacherFab'), null);
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('자동 점검: 선생님 모드로 열고, 점검 순서의 "role" 단계로 학생 눈으로 볼 수 있다 (2026-12-15)', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const { p, dir } = await project();
  try {
    await p.writeTests([
      { name: '선생님 모드 그대로: 학생 안내는 안 보임', steps: [{ action: 'expectVisible', selector: '.s-only', value: '' }] },
      { name: '학생으로 바꾸면 학생 안내가 보이고 선생님 단추는 숨음', steps: [{ action: 'role', selector: '', value: 'student' }, { action: 'expectVisible', selector: '.s-only', value: '' }, { action: 'expectCount', selector: '.t-only:not([hidden])', value: '1' }] },
      { name: '다시 선생님으로', steps: [{ action: 'role', selector: '', value: 'student' }, { action: 'role', selector: '', value: 'teacher' }, { action: 'expectVisible', selector: '.t-only', value: '' }] },
    ]);
    const r = await verifyProject(p, { runBrowser: true, explore: false, viewports: false });
    const res = Object.fromEntries((r.browser?.testResults || []).map((t) => [t.name, t.ok]));
    assert.equal(res['선생님 모드 그대로: 학생 안내는 안 보임'], false, JSON.stringify(r.browser?.testResults));
    assert.equal(res['학생으로 바꾸면 학생 안내가 보이고 선생님 단추는 숨음'], true, JSON.stringify(r.browser?.testResults));
    assert.equal(res['다시 선생님으로'], true, JSON.stringify(r.browser?.testResults));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('선생님 화면이 없는 앱: 🧑‍🏫 단추·시트가 없고 화면 이동은 예전 그대로', { timeout: 60000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const { p, dir } = await project({ teacher: false });
  let browser;
  try {
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, await buildApp(p));
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + file);
    await page.waitForTimeout(400);
    assert.equal(await page.$('#__ideTeacherFab'), null);
    assert.equal(await page.$('#__ideTeacherSheet'), null);
    assert.equal(await page.isVisible('[data-region="stu-tabs"] [data-go="board"]'), true);
    await page.click('[data-region="stu-tabs"] [data-go="board"]');
    assert.equal(await shown(page), 'board');
    assert.equal(await page.evaluate(() => location.hash), '#board');
    assert.equal(await page.$('#__ideTeacherSheet'), null);
    assert.deepEqual(errs, []);
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('화면 크기 점검: 선생님 화면은 노트북·전자칠판 크기로만 (휴대폰·태블릿 경고·그림 없음)', { timeout: 180000 }, async (t) => {
  if (!process.env.IDE_BROWSER) return t.skip('IDE_BROWSER 없음');
  const { p, dir } = await project();
  const { p: p2, dir: dir2 } = await project({ teacher: false });
  try {
    const shotsDir = path.join(dir, 'shots');
    const r = await checkViewports(p, process.env.IDE_BROWSER, { shotsDir });
    assert.equal(r.error, undefined);
    const touch = new Set(['tablet-portrait', 'tablet-landscape', 'phone']);
    const bad = r.issues.filter((i) => touch.has(i.viewport) && (/^board-/.test(i.region) || i.screen === '수업 화면'));
    assert.deepEqual(bad, [], '선생님 화면은 휴대폰·태블릿 크기에서 재지 않는다');
    const boardShots = r.shots.filter((s) => s.screen === '수업 화면').map((s) => s.viewport).sort();
    assert.deepEqual(boardShots, ['desktop', 'laptop']);
    assert.equal(r.shots.filter((s) => s.screen === '측정').length, 5, '학생 화면은 그대로 모든 크기');
    // 선생님 화면 그림은 잠금 시트가 아니라 진짜 화면 (잠겨 있으면 학생 화면이 찍혀 두 그림이 같아진다)
    const [a, b] = await Promise.all(['desktop_board.png', 'desktop_stu.png'].map((f) => fs.readFile(path.join(shotsDir, f))));
    assert.equal(a.equals(b), false);
    // 같은 앱을 표시 없이 점검하면 휴대폰에서 그 화면의 넘침이 잡힌다 (건너뛴 것이 맞는지 대조)
    const r2 = await checkViewports(p2, process.env.IDE_BROWSER, {});
    assert.ok(r2.issues.some((i) => touch.has(i.viewport) && (/^board-/.test(i.region) || i.screen === '수업 화면')), JSON.stringify(r2.issues.map((i) => [i.viewport, i.region, i.kind])));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(dir2, { recursive: true, force: true });
  }
});

test('잠금 숫자를 내보낼 때 정해 두면: 앱에는 지문만 들어가고, 학생 기기에서 새로 정할 수 없고, 그 숫자로만 열린다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const { makeTeacherLock, validTeacherLock, hashPin, teacherRuntime } = await import('../lib/teacher-runtime.js');
  const lock = makeTeacherLock('4826');
  assert.ok(validTeacherLock(lock));
  assert.equal(hashPin('4826', lock.salt), lock.hash);
  assert.notEqual(hashPin('4827', lock.salt), lock.hash);
  assert.throws(() => makeTeacherLock('12'));
  assert.throws(() => makeTeacherLock('abcd'));
  const code = teacherRuntime({ preset: lock });
  assert.doesNotMatch(code, /4826/);
  assert.match(code, new RegExp(lock.hash));
  assert.match(teacherRuntime({}), /const PRESET = null;/);
  assert.match(teacherRuntime({ preset: { salt: '<script>', hash: 'x' } }), /const PRESET = null;/, '이상한 값은 넣지 않음');
  assert.doesNotThrow(() => new Function(code));
});

test('내보낼 때 정한 숫자가 있는 앱: 학생 기기에서 처음 눌러도 "정해 주세요"가 아니라 숫자를 묻고, 맞는 숫자로만 열린다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const { makeTeacherLock } = await import('../lib/teacher-runtime.js');
  const { TEACHER_LOCK_FILE, readTeacherLock } = await import('../lib/build.js');
  const { p, dir } = await project();
  let browser;
  try {
    await fs.mkdir(path.dirname(path.join(dir, TEACHER_LOCK_FILE)), { recursive: true });
    await fs.writeFile(path.join(dir, TEACHER_LOCK_FILE), JSON.stringify(makeTeacherLock('4826')));
    assert.ok((await readTeacherLock(p)).hash);
    const html = await buildApp(p);
    assert.doesNotMatch(html, /4826/);
    // 미리보기·점검용 빌드에는 넣지 않는다 (잠금 없이 모든 화면을 봄)
    assert.match(await buildApp(p, { preview: true }), /const PRESET = null;/);
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, html);
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await page.goto('file://' + file);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.app.navigate('board')), false);
    assert.match(await page.innerText('#__ideTeacherSheet p'), /선생님 숫자 4개를/);
    assert.doesNotMatch(await page.innerText('#__ideTeacherSheet p'), /처음이에요|정해 주세요/);
    await press(page, '1111');
    assert.match(await page.innerText('#__ideTeacherSheet p'), /숫자가 달라요/);
    assert.equal(await shown(page), 'stu');
    // 학생이 이 기기 저장 공간에 자기 숫자를 심어 두어도 통하지 않는다
    await page.evaluate(() => localStorage.setItem('__ideStore:~teacher~:pin', JSON.stringify({ salt: 'aa', hash: '0000000000000000' })));
    await press(page, '4826');
    assert.equal(await shown(page), 'board');
    assert.equal(await page.evaluate(() => window.app.role), 'teacher');
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
