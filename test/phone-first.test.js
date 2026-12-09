// 만든 앱 휴대폰 화면: 한 줄로 쌓기 + 아래 탭 칸은 화면 아래에 붙고 💾 가 탭을 가리지 않음 + 안전 영역 + 가로 넘침 없음
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Project } from '../lib/project.js';
import { buildApp, bottomBarIds, topBarIds } from '../lib/build.js';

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
