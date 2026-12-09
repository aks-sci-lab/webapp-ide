// 만든 앱 휴대폰 화면: 한 줄로 쌓기 + 아래 탭 칸은 화면 아래에 붙고 💾 가 탭을 가리지 않음 + 안전 영역 + 가로 넘침 없음
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Project } from '../lib/project.js';
import { buildApp, bottomBarIds, topBarIds, topTabIds } from '../lib/build.js';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright'));
} catch {}

const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
const nav = (on) => `<nav class="tabs">${['a', 'b'].map((s) => `<button type="button" data-go="${s}" class="${s === on ? 'on' : ''}">${s === 'a' ? '측정' : '정리'}</button>`).join('')}</nav>`;
const navJs = "root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));";

async function project() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'phone-first-'));
  const p = new Project(dir);
  const layout = {
    name: '휴대폰 시험', mode: 'grid', grid,
    screens: [
      { id: 'a', title: '측정', grid, regions: [
        { id: 'a-head', title: '머리글', x: 0, y: 0, w: 12, h: 1 },
        { id: 'a-left', title: '왼쪽', x: 0, y: 1, w: 5, h: 6 },
        { id: 'a-right', title: '오른쪽', x: 5, y: 1, w: 7, h: 6 },
        { id: 'a-tabs', title: '아래 탭', x: 0, y: 7, w: 12, h: 1 },
      ] },
      { id: 'b', title: '정리', grid, regions: [
        { id: 'b-note', title: '정리', x: 0, y: 0, w: 12, h: 7 },
        { id: 'b-tabs', title: '아래 탭', x: 0, y: 7, w: 12, h: 1 },
      ] },
    ],
  };
  await p.init(layout);
  await p.saveLayout(layout);
  const long = '<p>심장 박동을 여러 번 재서 평균을 구합니다.</p>'.repeat(30);
  await p.writeRegion('a-head', { html: '<h1>심장박동 탐구</h1>', css: ':scope { height: 100%; background: #0a7; }' }, { backup: false });
  await p.writeRegion('a-left', { html: `<h2>측정</h2>${long}<button type="button">▶ 카메라 켜기</button>`, css: ':scope { height: 100%; }' }, { backup: false });
  await p.writeRegion('a-right', { html: '<table><tr><th>조건</th><th>1회(회/분)</th><th>2회(회/분)</th><th>3회(회/분)</th><th>평균(회/분)</th></tr></table><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="900" height="10" alt="">', css: '' }, { backup: false });
  await p.writeRegion('a-tabs', { html: nav('a'), js: navJs, css: ':scope { height: 100%; }' }, { backup: false });
  await p.writeRegion('b-note', { html: '<p>짧은 정리 화면</p>', css: '' }, { backup: false });
  await p.writeRegion('b-tabs', { html: nav('b'), js: navJs, css: ':scope { height: 100%; }' }, { backup: false });
  await p.writeSkills({ enabled: ['backup'], options: { backupButton: true } });
  return { p, dir };
}

test('아래 탭 칸·머리글 칸 찾기: 맨 아래 줄 전체 + 누를 것, 휴대폰 배치에서 아래가 아니면 뺀다', () => {
  const files = { t: { html: nav('a') }, c: { html: '<p>글</p>' }, h: { html: '<h1>제목</h1>' } };
  const regions = [{ id: 'h', x: 0, y: 0, w: 12, h: 1 }, { id: 'c', x: 0, y: 1, w: 12, h: 6 }, { id: 't', x: 0, y: 7, w: 12, h: 1 }];
  assert.deepEqual(bottomBarIds(regions, grid, files), ['t']);
  assert.deepEqual(topBarIds(regions, grid, files), ['h']);
  // 누를 것이 없는 맨 아래 줄(설명 글)은 탭 칸이 아님
  assert.deepEqual(bottomBarIds(regions, grid, { ...files, t: { html: '<p>도움말</p>' } }), []);
  // 반쪽 너비는 탭 칸이 아님
  assert.deepEqual(bottomBarIds([{ id: 't', x: 0, y: 7, w: 6, h: 1 }], grid, files), []);
  // 휴대폰 배치에서 탭을 맨 위로 올렸으면 아래에 붙이지 않는다
  const bps = { mobile: { grid, regions: { t: { x: 0, y: 0, w: 12, h: 1 }, c: { x: 0, y: 1, w: 12, h: 6 } } } };
  assert.deepEqual(bottomBarIds(regions, grid, files, bps), []);
});

test('빌드: 탭 칸 표시, 휴대폰 CSS(아래 붙이기·안전 영역·한글 줄바꿈), viewport-fit', async () => {
  const { p, dir } = await project();
  try {
    const html = await buildApp(p);
    assert.match(html, /<section data-region="a-tabs" data-ide-bar="bottom"/);
    assert.match(html, /<section data-region="b-tabs" data-ide-bar="bottom"/);
    assert.match(html, /<section data-region="a-head" data-ide-bar="top"/);
    assert.match(html, /section\[data-ide-bar="bottom"\] \{ position: sticky !important; bottom: 0;[^}]*safe-area-inset-bottom/);
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /word-break: keep-all/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('휴대폰에서 열기: 한 줄, 탭은 늘 화면 아래, 💾 는 탭 위, 가로 넘침 없음', { timeout: 60000 }, async (t) => {
  if (!chromium) return t.skip('playwright 없음');
  const { p, dir } = await project();
  let browser;
  try {
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, await buildApp(p));
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + file);
    await page.waitForTimeout(700);
    const measure = () => page.evaluate(() => {
      const scr = document.querySelector('#app > .ide-screen:not([hidden])');
      const bar = scr.querySelector('section[data-ide-bar="bottom"]').getBoundingClientRect();
      const fab = document.querySelector('#__ideBackupFab').getBoundingClientRect();
      const lefts = new Set([...scr.querySelectorAll(':scope > section:not([data-ide-bar])')].map((s) => Math.round(s.getBoundingClientRect().left)));
      const head = scr.querySelector('section[data-ide-bar="top"]');
      return { barBottom: Math.round(bar.bottom), barTop: Math.round(bar.top), fabBottom: Math.round(fab.bottom), h: innerHeight, cols: lefts.size, docW: document.documentElement.scrollWidth, headH: head ? Math.round(head.getBoundingClientRect().height) : 0 };
    });
    // 긴 화면: 맨 위에서도, 끝까지 내려도 탭이 화면 아래에 있고 💾 는 그 위
    let m = await measure();
    assert.equal(m.cols, 1, '한 줄로 쌓기');
    assert.equal(m.docW, 390, '가로로 넘치지 않음');
    assert.equal(m.barBottom, m.h, '탭이 화면 아래에 붙음');
    assert.ok(m.fabBottom <= m.barTop, `💾 가 탭을 가리지 않음 ${JSON.stringify(m)}`);
    assert.ok(m.headH < 120, '머리글 칸에 빈 띠가 생기지 않음');
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(200);
    m = await measure();
    assert.equal(m.barBottom, m.h);
    assert.ok(m.fabBottom <= m.barTop);
    // 짧은 화면으로 가도 탭은 화면 아래
    await page.click('section[data-ide-bar="bottom"] [data-go="b"]');
    await page.waitForTimeout(200);
    m = await measure();
    assert.equal(m.barBottom, m.h, '짧은 화면에서도 탭이 화면 아래');
    assert.ok(m.fabBottom <= m.barTop, `짧은 화면 💾 ${JSON.stringify(m)}`);
    assert.deepEqual(errs, []);
    // 컴퓨터 크기에서는 그대로 칸 배치 (탭은 붙이지 않음)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => window.__ideApp.navigate('a'));
    await page.waitForTimeout(200);
    const pos = await page.evaluate(() => getComputedStyle(document.querySelector('[data-region="a-tabs"]')).position);
    assert.equal(pos, 'relative');
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ───────────── 위쪽 탭 칸 → 휴대폰에서는 아래 탭, 💬 AI 도우미 float: 'phone', 선생님 화면 큰 글씨 ─────────────
// 전자칠판 수업 화면 + 측정 + 보고서 앱에서: 위쪽 탭이 '그래프 분석'부터 잘려 옆으로 밀어야 보이고, AI 도우미가 보고서 맨 끝에 있어 글 쓰다가 묻기 어려웠다
const SC = [['board', '수업 화면(칠판)'], ['prep', '실험 준비'], ['measure', '측정 기록'], ['analysis', '그래프 분석'], ['report', '보고서 쓰기']];
const topNav = (on) => `<nav class="tabs">${SC.map(([id, t]) => `<button type="button" data-go="${id}" class="${id === on ? 'on' : ''}">${t}</button>`).join('')}</nav>`;
const topNavCss = ':scope { height: 100%; } .tabs { display: flex; gap: 8px; overflow-x: auto; } .tabs button { padding: 10px 18px; white-space: nowrap; }';

async function reportProject({ float = true } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'phone-report-'));
  const p = new Project(dir);
  const layout = { name: '식는 물 실험', mode: 'grid', grid, screens: SC.map(([id, title]) => ({ id, title, grid, ...(id === 'board' ? { audience: 'teacher' } : {}), regions: [
    { id: `${id}-tabs`, title: '위쪽 탭', x: 0, y: 0, w: 12, h: 1 },
    { id: `${id}-main`, title, x: 0, y: 1, w: id === 'report' ? 8 : 12, h: 7 },
    ...(id === 'report' ? [{ id: 'report-ai', title: 'AI 도우미', x: 8, y: 1, w: 4, h: 7 }] : []),
  ] })) };
  await p.init(layout);
  await p.saveLayout(layout);
  for (const [id, title] of SC) {
    await p.writeRegion(`${id}-tabs`, { html: topNav(id), css: topNavCss, js: navJs }, { backup: false });
    const body = id === 'report'
      ? `<h2>📝 보고서 쓰기</h2>${['가설', '방법', '결과', '결론', '검토'].map((n, i) => `<label style="display:block;margin:10px 0"><b>${n}</b><textarea id="rep-${i}" rows="5" style="display:block;width:100%;box-sizing:border-box"></textarea></label>`).join('')}<p>점수표</p>`
      : `<h2>${title}</h2><p class="body">${'내용입니다. '.repeat(40)}</p>`;
    await p.writeRegion(`${id}-main`, { html: body, css: ':scope { height: 100%; }' }, { backup: false });
  }
  await p.writeRegion('report-ai', { html: '<div id="rep-chat"></div>', css: ':scope { height: 100%; } #rep-chat { height: 100%; min-height: 360px; border: 3px solid red; }', js: `window.__chat = app.ai.mount(root.querySelector('#rep-chat'), { title: '💬 보고서 도우미', greeting: '쓰다가 막히면 물어보세요!'${float ? ", float: 'phone'" : ''} });` }, { backup: false });
  await p.writeSkills({ enabled: ['backup', 'aiChat'], options: { backupButton: true } });
  return { p, dir };
}

test('위쪽 탭 칸 찾기: 맨 위 줄 전체의 탭만 있는 <nav>, 앱 이름과 섞인 머리글은 아님', () => {
  const files = { t: { html: topNav('prep') }, c: { html: '<p>글</p>' }, h: { html: `<h1>앱 이름</h1>${topNav('prep')}` }, one: { html: '<nav><button>하나</button></nav>' } };
  const top = (id) => [{ id, x: 0, y: 0, w: 12, h: 1 }, { id: 'c', x: 0, y: 1, w: 12, h: 7 }];
  assert.deepEqual(topTabIds(top('t'), grid, files), ['t']);
  assert.deepEqual(topTabIds(top('h'), grid, files), [], '앱 이름이 함께 있으면 옮기지 않음');
  assert.deepEqual(topTabIds(top('one'), grid, files), [], '누를 것이 하나뿐이면 탭이 아님');
  assert.deepEqual(topTabIds(top('c'), grid, files), []);
  assert.deepEqual(topTabIds([{ id: 't', x: 0, y: 0, w: 12, h: 1 }], grid, files), [], '탭 칸만 있는 화면');
  // 낮은 머리글 칸(앱 이름) 바로 아래 줄의 탭 칸도 ("제목 아래 탭 줄")
  assert.deepEqual(topTabIds([{ id: 'hd', x: 0, y: 0, w: 12, h: 1 }, { id: 't', x: 0, y: 1, w: 12, h: 1 }, { id: 'c', x: 0, y: 2, w: 12, h: 6 }], grid, files), ['t']);
  assert.deepEqual(topTabIds([{ id: 'c', x: 0, y: 0, w: 6, h: 1 }, { id: 't', x: 0, y: 1, w: 12, h: 1 }, { id: 'c2', x: 0, y: 2, w: 12, h: 6 }], grid, files), [], '위에 반쪽 칸이 있으면 아님');
  assert.deepEqual(topTabIds([{ id: 'c', x: 0, y: 0, w: 12, h: 4 }, { id: 't', x: 0, y: 4, w: 12, h: 1 }, { id: 'c2', x: 0, y: 5, w: 12, h: 3 }], grid, files), [], '화면 가운데 줄은 아님');
});

test('휴대폰: 위쪽 탭 칸이 화면 아래에 붙고 탭이 모두 보임, 💬 도우미는 단추 → 글 쓰던 칸을 가리지 않는 시트', { timeout: 90000 }, async (t) => {
  if (!chromium) return t.skip('playwright 없음');
  const { p, dir } = await reportProject();
  let browser;
  try {
    const html = await buildApp(p);
    assert.match(html, /<section data-region="prep-tabs" data-ide-bar="bottom" data-ide-tabs="top"/);
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, html);
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + file + '#prep');
    await page.waitForTimeout(700);
    // 탭: 화면 아래에 붙고, 학생에게 보이는 탭 4개가 모두 화면 안에 (옆으로 밀지 않음)
    const tabs = await page.evaluate(() => {
      const scr = document.querySelector('#app > .ide-screen:not([hidden])');
      const bar = scr.querySelector('section[data-ide-tabs="top"]').getBoundingClientRect();
      const btns = [...scr.querySelectorAll('section[data-ide-tabs="top"] [data-go]')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: b.textContent }; });
      const nav = scr.querySelector('section[data-ide-tabs="top"] nav');
      return { barBottom: Math.round(bar.bottom), barTop: Math.round(bar.top), h: innerHeight, btns, scrollW: nav.scrollWidth, clientW: nav.clientWidth, docW: document.documentElement.scrollWidth, firstTop: Math.round(scr.querySelector('[data-region="prep-main"]').getBoundingClientRect().top) };
    });
    assert.equal(tabs.barBottom, tabs.h, '위쪽 탭 칸이 휴대폰에서는 화면 아래에 붙음');
    assert.equal(tabs.btns.length, 4, '선생님 화면 탭은 학생에게 숨김');
    assert.ok(tabs.btns.every((b) => b.l >= 0 && b.r <= 390), `탭이 모두 화면 안 ${JSON.stringify(tabs.btns)}`);
    assert.ok(tabs.scrollW <= tabs.clientW + 1, '탭 줄을 옆으로 밀 필요 없음');
    assert.equal(tabs.docW, 390);
    assert.ok(tabs.firstTop < 40, '내용이 화면 맨 위에서 시작');
    // 보고서 화면: 도우미 칸 대신 💬 단추, 💾 와 탭 위
    await page.tap('section[data-ide-tabs="top"] [data-go="report"]:visible');
    await page.waitForTimeout(1500);
    const fab = await page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
      const scr = document.querySelector('#app > .ide-screen:not([hidden])');
      return { fab: r(document.querySelector('.ide-ai-fab')), save: r(document.querySelector('#__ideBackupFab')), bar: r(scr.querySelector('section[data-ide-bar="bottom"]')), boxShown: document.querySelector('.ide-ai').getClientRects().length, hostBorder: document.querySelector('#rep-chat').getClientRects().length };
    });
    assert.equal(fab.boxShown, 0, '좁은 화면에서는 채팅 칸을 접어 둠');
    assert.equal(fab.hostBorder, 0, '빈 칸 테두리도 남지 않음');
    assert.ok(fab.fab.bottom <= fab.save.top, `💬 단추가 💾 위 ${JSON.stringify(fab)}`);
    assert.ok(fab.save.bottom <= fab.bar.top, '💾 는 탭 위');
    assert.ok(fab.fab.right <= 390 && fab.fab.left > 200);
    // 결론 칸에 쓰다가 💬 → 시트가 올라오고 쓰던 칸은 시트 위에 그대로 보임
    await page.tap('#rep-3');
    await page.keyboard.type('물이 식는 빠르기는');
    await page.tap('.ide-ai-fab');
    await page.waitForTimeout(500);
    let st = await page.evaluate(() => { const f = document.querySelector('#rep-3').getBoundingClientRect(); const b = document.querySelector('.ide-ai.open').getBoundingClientRect(); return { fTop: Math.round(f.top), fBottom: Math.round(f.bottom), sTop: Math.round(b.top), sBottom: Math.round(b.bottom), h: innerHeight, fabShown: document.querySelector('.ide-ai-fab').getClientRects().length, open: window.__chat.isOpen(), value: document.querySelector('#rep-3').value }; });
    assert.ok(st.open && st.fabShown === 0);
    assert.equal(st.sBottom, st.h, '시트는 화면 아래에');
    assert.ok(st.sTop >= st.h * 0.3, `위쪽은 비워 둠 ${JSON.stringify(st)}`);
    assert.ok(st.fTop >= 0 && st.fBottom <= st.sTop, `쓰던 칸이 시트에 가리지 않음 ${JSON.stringify(st)}`);
    assert.equal(st.value, '물이 식는 빠르기는');
    assert.ok(await page.locator('.ide-ai.open .ide-ai-input textarea').isVisible(), '질문 입력칸이 보임');
    // 손잡이를 아래로 조금 끌면 낮아지고, 많이 끌면 닫힘
    const grip = await page.locator('.ide-ai-grip').boundingBox();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 10);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 90, { steps: 4 });
    await page.mouse.up();
    const lower = await page.evaluate(() => Math.round(document.querySelector('.ide-ai.open').getBoundingClientRect().top));
    assert.ok(lower > st.sTop + 60, `끌어서 낮춤 ${lower}`);
    await page.tap('.ide-ai-close');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__chat.isOpen()), false);
    assert.ok(await page.locator('.ide-ai-fab').isVisible());
    assert.equal(await page.locator('.ide-ai-spacer').count(), 0, '닫으면 아래 여백도 없앰');
    // 넓은 화면: 칸 그대로 (단추 없음), 탭은 위에
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => ({ box: document.querySelector('#rep-chat .ide-ai').getBoundingClientRect().height, fab: document.querySelector('.ide-ai-fab').getClientRects().length, pos: getComputedStyle(document.querySelector('#rep-chat .ide-ai')).position, tabsTop: Math.round(document.querySelector('[data-region="report-tabs"]').getBoundingClientRect().top), grip: document.querySelector('.ide-ai-grip').getClientRects().length }));
    assert.ok(wide.box >= 320 && wide.fab === 0 && wide.grip === 0 && wide.pos !== 'fixed', JSON.stringify(wide));
    assert.ok(wide.tabsTop < 20, '넓은 화면에서는 위쪽 탭 그대로');
    // 전자칠판(1920): 선생님 화면의 기본 글씨가 저절로 24px, 학생 화면은 그대로
    await page.setViewportSize({ width: 1920, height: 1080 });
    const sizes = await page.evaluate(() => ({ board: getComputedStyle(document.querySelector('[data-region="board-main"] .body')).fontSize, prep: getComputedStyle(document.querySelector('[data-region="prep-main"] .body')).fontSize }));
    assert.equal(sizes.board, '24px');
    assert.equal(sizes.prep, '16px');
    assert.deepEqual(errs, []);
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('💬 도우미: float 를 주지 않으면 휴대폰에서도 예전처럼 칸 안에 (이전에 만든 앱 그대로)', { timeout: 60000 }, async (t) => {
  if (!chromium) return t.skip('playwright 없음');
  const { p, dir } = await reportProject({ float: false });
  let browser;
  try {
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, await buildApp(p));
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.goto('file://' + file + '#report');
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => ({ fab: document.querySelectorAll('.ide-ai-fab').length, box: document.querySelector('#rep-chat .ide-ai').getBoundingClientRect().height, pos: getComputedStyle(document.querySelector('#rep-chat .ide-ai')).position, open: window.__chat.isOpen() }));
    assert.equal(st.fab, 0);
    assert.ok(st.box >= 320 && st.pos !== 'fixed' && st.open === false, JSON.stringify(st));
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
