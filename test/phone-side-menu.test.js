// 📱 "왼쪽 메뉴"로 만든 앱의 휴대폰 화면: 메뉴 한 줄 밑이 통째로 비지 않고, 휴대폰 배치에서 칸을 줄여도 빈 줄이 남지 않는다.
//
// 2026-12-22 진짜 AI 검증(실험 기구 대여 장부): 길잡이 디자인에서 "왼쪽 메뉴"를 고르면 컴퓨터에서는 세로로 긴 왼쪽 칸인데,
// 휴대폰 배치가 그 높이(6줄)를 그대로 따라가 화면마다 메뉴 한 줄 밑이 270px 쯤 비었다.
// 📐 레이아웃의 📱 모바일에서 메뉴 칸을 3줄로 줄이면 빈 줄 3개가 남아, 아래 칸을 하나하나 끌어 올려야 했다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Project } from '../lib/project.js';
import { buildApp, sideMenuIds } from '../lib/build.js';
import { tabRegions, buildDistributePrompt } from '../lib/workflow.js';
import { isNavRegion, stackBreakpoint, compactRows, resizeInStack } from '../public/tree.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromium = await findChromium();

const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
const SCREENS = [['equip', '기구 목록'], ['lend', '빌려주기']];
// AI 가 흔히 쓰는 모양: 컴퓨터에서는 세로로 쌓고, 좁은 화면에서는 한 줄로 눕히기
const MENU_HTML = (on) => `<nav class="menu" aria-label="화면 이동">${SCREENS.map(([id, title]) => `<button type="button" data-go="${id}" class="${id === on ? 'on' : ''}">${title}</button>`).join('')}</nav>`;
const MENU_CSS = ':scope { height: 100%; padding: 8px; background: #eef; }\n.menu { display: flex; flex-direction: column; gap: 6px; }\n.menu button { min-height: 44px; }\n@media (max-width: 600px) { :scope { height: auto; } .menu { flex-direction: row; } .menu button { flex: 1 1 0; min-width: 0; } }';
const MENU_JS = "root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => app.navigate(b.dataset.go)));";
const FORM_HTML = '<h2>기구 넣기</h2><label>이름 <input id="eq-name"></label><button type="button" id="eq-add">넣기</button>';
const LIST_HTML = '<h2>기구 목록</h2><ul><li>비커 10개</li><li>삼각 플라스크 5개</li></ul>';

// 컴퓨터 배치: 왼쪽에 폭 3·높이 전체인 메뉴 칸
const deskRegions = (s) => [
  { id: `${s}-menu`, title: '왼쪽 메뉴', x: 0, y: 0, w: 3, h: 12 },
  { id: `${s}-form`, title: '적는 곳', x: 3, y: 0, w: 9, h: 6 },
  { id: `${s}-list`, title: '목록', x: 3, y: 6, w: 9, h: 6 },
];
// 고치기 전 제작기가 만들어 저장해 둔 휴대폰 배치 (메뉴가 6줄) — 이미 만든 앱도 다시 만들면 나아져야 한다
const oldMobile = (s) => ({ grid: { cols: 12, rows: 18, gap: 8, fill: false, rowHeight: 48 }, regions: { [`${s}-menu`]: { x: 0, y: 0, w: 12, h: 6 }, [`${s}-form`]: { x: 0, y: 6, w: 12, h: 6 }, [`${s}-list`]: { x: 0, y: 12, w: 12, h: 6 } } });
// 사람이 메뉴 칸을 3줄로 줄여 빈 줄 3개가 남은 배치
const holeMobile = (s) => ({ grid: { cols: 12, rows: 18, gap: 8, fill: false, rowHeight: 48 }, regions: { [`${s}-menu`]: { x: 0, y: 0, w: 12, h: 3 }, [`${s}-form`]: { x: 0, y: 6, w: 12, h: 6 }, [`${s}-list`]: { x: 0, y: 12, w: 12, h: 6 } } });

function appLayout({ equip, lend } = {}) {
  return {
    name: '대여 장부', mode: 'grid', grid,
    screens: [
      { id: 'equip', title: '기구 목록', grid, regions: deskRegions('equip'), ...(equip ? { breakpoints: { mobile: equip } } : {}) },
      { id: 'lend', title: '빌려주기', grid, regions: deskRegions('lend'), ...(lend ? { breakpoints: { mobile: lend } } : {}) },
    ],
  };
}

async function project(layout) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'phone-menu-'));
  const p = new Project(dir);
  await p.init(layout);
  await p.saveLayout(layout);
  for (const [s] of SCREENS) {
    await p.writeRegion(`${s}-menu`, { html: MENU_HTML(s), css: MENU_CSS, js: MENU_JS }, { backup: false });
    await p.writeRegion(`${s}-form`, { html: FORM_HTML, css: ':scope { padding: 8px; }' }, { backup: false });
    await p.writeRegion(`${s}-list`, { html: LIST_HTML, css: ':scope { padding: 8px; }' }, { backup: false });
  }
  return { p, dir };
}

test('메뉴·탭 칸 알아보기 (이름과 자리로): 왼쪽 메뉴·낮은 탭 줄만', () => {
  assert.equal(isNavRegion({ id: 'equip-menu', title: '왼쪽 메뉴', x: 0, y: 0, w: 3, h: 12 }, grid), true);
  assert.equal(isNavRegion({ id: 'side', title: '메뉴', x: 0, y: 0, w: 2, h: 8 }, grid), true, '제목에 "메뉴"');
  assert.equal(isNavRegion({ id: 'a-tabs', title: '아래 탭', x: 0, y: 11, w: 12, h: 1 }, grid), true);
  // 이름이 메뉴가 아니면 좁고 길어도 아님 (명단·목록 칸)
  assert.equal(isNavRegion({ id: 'roster', title: '학생 명단', x: 0, y: 0, w: 3, h: 12 }, grid), false);
  // 이름이 메뉴여도 넓은 칸(급식 메뉴 표)은 아님
  assert.equal(isNavRegion({ id: 'lunch-menu', title: '급식 메뉴', x: 0, y: 2, w: 8, h: 6 }, grid), false);
  // 안쪽 레이아웃이 있는 칸은 아님
  assert.equal(isNavRegion({ id: 'x-menu', title: '메뉴', x: 0, y: 0, w: 3, h: 12, grid, regions: [{ id: 'x-in', x: 0, y: 0, w: 12, h: 12 }] }, grid), false);
});

test('휴대폰 기본 쌓기: 메뉴 칸은 한 줄, 다른 칸은 예전처럼 2~6줄 (격자를 주지 않으면 예전 그대로)', () => {
  const regs = deskRegions('equip');
  const bp = stackBreakpoint(regs, { grid });
  assert.deepEqual(bp.regions['equip-menu'], { x: 0, y: 0, w: 12, h: 1 });
  assert.deepEqual(bp.regions['equip-form'], { x: 0, y: 1, w: 12, h: 6 });
  assert.deepEqual(bp.regions['equip-list'], { x: 0, y: 7, w: 12, h: 6 });
  assert.equal(bp.grid.rows, 13);
  // 격자를 모르면(옛 호출) 높이를 그대로 눌러 담는다
  assert.equal(stackBreakpoint(regs).regions['equip-menu'].h, 6);
});

test('빈 줄 없애기: 가운데·끝의 빈 줄이 사라지고 차례는 그대로, 화면 채우기 배치는 건드리지 않는다', () => {
  const out = compactRows(holeMobile('equip'));
  assert.deepEqual(out.regions, { 'equip-menu': { x: 0, y: 0, w: 12, h: 3 }, 'equip-form': { x: 0, y: 3, w: 12, h: 6 }, 'equip-list': { x: 0, y: 9, w: 12, h: 6 } });
  assert.equal(out.grid.rows, 15);
  // 목록 모양(📐 레이아웃 화면)도 같은 차례로 돌려준다
  const list = compactRows({ grid: { cols: 12, rows: 20, fill: false }, regions: [{ id: 'a', x: 0, y: 2, w: 12, h: 2 }, { id: 'b', x: 0, y: 8, w: 12, h: 2 }] });
  assert.deepEqual(list.regions.map((r) => [r.id, r.y]), [['a', 0], ['b', 2]]);
  assert.equal(list.grid.rows, 4);
  // 맨 아래에 남겨 둔 빈 줄은 📐 레이아웃에서는 둔다 (칸을 늘리거나 옮겨 올 자리)
  assert.equal(compactRows({ grid: { cols: 12, rows: 20, fill: false }, regions: [{ id: 'a', x: 0, y: 2, w: 12, h: 2 }] }, { keepTail: true }).grid.rows, 18);
  // 옆으로 나란한 칸이 한 줄이라도 걸쳐 있으면 그 줄은 빈 줄이 아니다
  const side = compactRows({ grid: { cols: 12, rows: 6, fill: false }, regions: { a: { x: 0, y: 0, w: 6, h: 4 }, b: { x: 6, y: 3, w: 6, h: 3 } } });
  assert.deepEqual(side.regions, { a: { x: 0, y: 0, w: 6, h: 4 }, b: { x: 6, y: 3, w: 6, h: 3 } });
  // 대화상자만 든 칸은 자리를 차지하지 않는다
  const dlg = compactRows({ grid: { cols: 12, rows: 6, fill: false }, regions: { a: { x: 0, y: 0, w: 12, h: 2 }, d: { x: 0, y: 2, w: 12, h: 2 }, b: { x: 0, y: 4, w: 12, h: 2 } } }, { skip: ['d'] });
  assert.equal(dlg.regions.b.y, 2);
  assert.equal(dlg.grid.rows, 4);
  // 화면 채우기 배치: 빈 줄도 화면 비율이라 그대로
  const fill = { grid: { cols: 12, rows: 6, fill: true }, regions: { a: { x: 0, y: 3, w: 12, h: 1 } } };
  assert.equal(compactRows(fill), fill);
});

test('쌓는 배치에서 높이 바꾸기: 아래 칸이 함께 올라오거나 밀려 내려간다', () => {
  const c = { grid: { cols: 12, rows: 18, fill: false }, regions: [{ id: 'm', x: 0, y: 0, w: 12, h: 6 }, { id: 'f', x: 0, y: 6, w: 12, h: 6 }, { id: 'l', x: 0, y: 12, w: 12, h: 6 }] };
  assert.equal(resizeInStack(c, 'm', 2), true);
  assert.deepEqual(c.regions.map((r) => [r.id, r.y, r.h]), [['m', 0, 2], ['f', 2, 6], ['l', 8, 6]]);
  assert.equal(c.grid.rows, 14);
  assert.equal(resizeInStack(c, 'f', 8), true, '늘리면 아래 칸이 밀려 내려간다 (겹치지 않게)');
  assert.deepEqual(c.regions.map((r) => [r.id, r.y, r.h]), [['m', 0, 2], ['f', 2, 8], ['l', 10, 6]]);
  assert.equal(c.grid.rows, 16);
  // 화면 채우기 배치·폭을 다 쓰지 않는 칸은 하지 않는다 (예전 방식 그대로)
  assert.equal(resizeInStack({ grid: { cols: 12, rows: 6, fill: true }, regions: [{ id: 'a', x: 0, y: 0, w: 12, h: 2 }] }, 'a', 1), false);
  assert.equal(resizeInStack({ grid: { cols: 12, rows: 6, fill: false }, regions: [{ id: 'a', x: 0, y: 0, w: 6, h: 2 }] }, 'a', 1), false);
});

test('옆 메뉴 칸 찾기(코드로): 좁고 긴 칸 + 화면 이동 단추만. 입력칸·표가 있거나 넓으면 아님', () => {
  const regions = deskRegions('equip');
  const files = { 'equip-menu': { html: MENU_HTML('equip') }, 'equip-form': { html: FORM_HTML }, 'equip-list': { html: LIST_HTML } };
  assert.deepEqual(sideMenuIds(regions, grid, files), ['equip-menu']);
  // 검색칸이 든 옆 칸은 메뉴가 아니다 (내용이 있는 칸)
  assert.deepEqual(sideMenuIds(regions, grid, { ...files, 'equip-menu': { html: `${MENU_HTML('equip')}<input type="search">` } }), []);
  // 단추가 하나뿐이면 메뉴가 아니다
  assert.deepEqual(sideMenuIds(regions, grid, { ...files, 'equip-menu': { html: '<nav><button>하나</button></nav>' } }), []);
  // <nav> 도 아니고 이름도 메뉴가 아니면 아님
  assert.deepEqual(sideMenuIds([{ id: 'tools', x: 0, y: 0, w: 3, h: 12 }], grid, { tools: { html: '<div><button>가</button><button>나</button></div>' } }), []);
  // 넓은 칸은 아님
  assert.deepEqual(sideMenuIds([{ id: 'equip-menu', x: 0, y: 0, w: 6, h: 12 }], grid, files), []);
});

test('계획 쪽: 왼쪽 메뉴 칸도 화면 이동 영역으로 본다 (다른 칸에 탭 줄을 또 만들지 않게)', () => {
  const layout = appLayout();
  assert.deepEqual(tabRegions(layout), [{ id: 'equip-menu', screen: 'equip', side: true }, { id: 'lend-menu', screen: 'lend', side: true }]);
  // 칸마다 지시를 나눠 주는 AI 에게: 메뉴 영역은 같은 지시로, 좁은 화면에서는 한 줄로 눕히기
  const prompt = buildDistributePrompt({ appPrompt: '', workload: '대여 장부', layout });
  assert.match(prompt, /# 왼쪽 메뉴 영역 \(화면마다 하나 — 모두 같은 메뉴입니다\)\n- equip-menu \[화면:equip\]\n- lend-menu \[화면:lend\]/);
  assert.match(prompt, /좁은 화면\(600px 이하\)에서는 버튼이 한 줄로 누워/);
  assert.match(prompt, /다른 영역 지시에는 화면 이동 탭을 넣지 마세요/);
  // 아래 탭은 예전 그대로
  const g8 = { cols: 12, rows: 8 };
  assert.deepEqual(tabRegions({ grid: g8, screens: [{ id: 'a', grid: g8, regions: [{ id: 'a-tabs', x: 0, y: 7, w: 12, h: 1 }, { id: 'a-main', x: 0, y: 0, w: 12, h: 7 }] }] }), [{ id: 'a-tabs', screen: 'a' }]);
});

test('빌드: 저장해 둔 옛 휴대폰 배치(메뉴 6줄·빈 줄)도 메뉴는 한 줄·빈 줄 없이, 컴퓨터 배치는 그대로', async () => {
  const { p, dir } = await project(appLayout({ equip: oldMobile('equip'), lend: holeMobile('lend') }));
  try {
    const html = await buildApp(p);
    assert.match(html, /<section data-region="equip-menu" data-ide-bar="top"/);
    const mobile = html.slice(html.indexOf('/* mobile (≤ 600px) */'));
    // 메뉴: 1줄, 그 아래 칸이 바로 이어진다 (6줄 → 1줄, 빈 줄 3개 → 0개)
    assert.match(mobile, /\[data-screen="equip"\] > section\[data-region="equip-menu"\] \{ grid-area: 1 \/ 1 \/ span 1 \/ span 12 !important; \}/);
    assert.match(mobile, /\[data-screen="equip"\] > section\[data-region="equip-form"\] \{ grid-area: 2 \/ 1 \/ span 6 \/ span 12 !important; \}/);
    assert.match(mobile, /\[data-screen="lend"\] > section\[data-region="lend-menu"\] \{ grid-area: 1 \/ 1 \/ span 1 \/ span 12 !important; \}/);
    assert.match(mobile, /\[data-screen="lend"\] > section\[data-region="lend-form"\] \{ grid-area: 2 \/ 1 \/ span 6 \/ span 12 !important; \}/);
    assert.match(mobile, /\[data-screen="lend"\] > section\[data-region="lend-list"\] \{ grid-area: 8 \/ 1 \/ span 6 \/ span 12 !important; \}/);
    // 메뉴 줄은 내용 높이로 고정 (짧은 화면에서 남는 높이를 나눠 가질 때 메뉴 줄이 다시 늘어나지 않게)
    assert.match(mobile, /grid-template-rows: max-content minmax\(48px, auto\)/);
    // 컴퓨터 배치: 왼쪽에 세로로 긴 칸 그대로
    assert.match(html, /section\[data-region="equip-menu"\] \{ grid-area: 1 \/ 1 \/ span 12 \/ span 3 !important; \}/);
    // 저장된 배치는 바꾸지 않는다 (만들 때만 줄임)
    assert.equal((await p.getLayout()).screens[0].breakpoints.mobile.regions['equip-menu'].h, 6);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('휴대폰에서 열기: 메뉴 칸은 단추 한 줄 높이, 바로 아래에 다음 칸 (빈 띠 없음) — 옛 배치·빈 줄 배치·배치 없음 모두', { timeout: 90000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  let browser;
  const dirs = [];
  try {
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    for (const [name, layout] of [['옛 배치(메뉴 6줄)와 빈 줄 배치', appLayout({ equip: oldMobile('equip'), lend: holeMobile('lend') })], ['휴대폰 배치를 따로 정하지 않음', appLayout()]]) {
      const { p, dir } = await project(layout);
      dirs.push(dir);
      const file = path.join(dir, 'app.html');
      await fs.writeFile(file, await buildApp(p));
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto('file://' + file);
      await page.waitForTimeout(500);
      const measure = (s) => page.evaluate((sid) => {
        const box = (id) => document.querySelector(`[data-region="${id}"]`).getBoundingClientRect();
        const menu = box(`${sid}-menu`);
        const nav = document.querySelector(`[data-region="${sid}-menu"] nav`).getBoundingClientRect();
        const form = box(`${sid}-form`);
        const list = box(`${sid}-list`);
        return { menuH: Math.round(menu.height), navH: Math.round(nav.height), gapToForm: Math.round(form.top - menu.bottom), gapToList: Math.round(list.top - form.bottom), docW: document.documentElement.scrollWidth };
      }, s);
      for (const s of ['equip', 'lend']) {
        if (s === 'lend') { await page.click('[data-region="equip-menu"] [data-go="lend"]'); await page.waitForTimeout(200); }
        const m = await measure(s);
        // 메뉴 칸 = 단추 한 줄 + 안쪽 여백(8px×2). 고치기 전: 옛 배치 328px, 줄인 배치 160px
        assert.ok(m.menuH <= m.navH + 20, `${name} · ${s}: 메뉴 칸이 내용보다 크지 않다 ${JSON.stringify(m)}`);
        assert.ok(m.menuH < 100, `${name} · ${s}: 메뉴 칸은 단추 한 줄 높이 ${JSON.stringify(m)}`);
        assert.ok(m.gapToForm >= 0 && m.gapToForm <= 10, `${name} · ${s}: 메뉴 바로 아래에 다음 칸 ${JSON.stringify(m)}`);
        assert.ok(m.gapToList >= 0 && m.gapToList <= 10, `${name} · ${s}: 칸 사이에 빈 줄이 없다 ${JSON.stringify(m)}`);
        assert.equal(m.docW, 390, '가로로 넘치지 않음');
      }
      assert.deepEqual(errs, []);
      // 컴퓨터 크기에서는 왼쪽에 세로로 긴 메뉴 그대로
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.waitForTimeout(200);
      const desk = await page.evaluate(() => { const b = document.querySelector('[data-region="lend-menu"]').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; });
      assert.ok(desk.h > 700 && desk.w < 400, `${name}: 컴퓨터에서는 왼쪽 세로 메뉴 ${JSON.stringify(desk)}`);
      await page.close();
    }
  } finally {
    await browser?.close();
    for (const d of dirs) await fs.rm(d, { recursive: true, force: true });
  }
});

// ───────────── 📐 레이아웃의 📱 모바일 화면 (실제 제작기를 띄워 끌어 본다) ─────────────
async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-phonemenu-'));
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
  return { api, base, preview: `http://127.0.0.1:${port + 1}/preview`, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

test('📐 레이아웃 → 📱 모바일: 기본 배치에서 메뉴는 한 줄, 칸을 줄이면 아래 칸이 따라 올라오고 늘리면 밀려 내려간다', { timeout: 120000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), ...appLayout() });
    for (const [s] of SCREENS) {
      await srv.api('PUT', `/api/regions/${s}-menu`, { html: MENU_HTML(s), css: MENU_CSS, js: MENU_JS });
      await srv.api('PUT', `/api/regions/${s}-form`, { html: FORM_HTML, css: '', js: '' });
      await srv.api('PUT', `/api/regions/${s}-list`, { html: LIST_HTML, css: '', js: '' });
    }
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    await page.click('#viewSeg [data-view="design"]');
    await page.click('#deviceSeg [data-device="mobile"]');
    await page.waitForSelector('#canvas .region[data-id="equip-menu"]');
    const sizeOf = (id) => page.locator(`#canvas .region[data-id="${id}"] .r-size`).innerText();
    // 처음 여는 휴대폰 배치: 메뉴 칸은 한 줄 (예전에는 12×6)
    assert.equal(await sizeOf('equip-menu'), '12×1');
    assert.equal(await sizeOf('equip-form'), '12×6');

    // 칸의 오른쪽 아래 손잡이를 끌어 높이를 바꾼다 (줄 수만큼 위·아래로)
    const dragHandle = async (id, rowsDelta) => {
      const canvas = await page.locator('#canvas').boundingBox();
      const rows = Number(await page.locator('#gridRows').inputValue());
      const rowPx = canvas.height / rows;
      const h = await page.locator(`#canvas .region[data-id="${id}"] .handle`).boundingBox();
      const x = h.x + h.width / 2;
      const y = h.y + h.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + (rowsDelta * rowPx) / 2, { steps: 4 });
      await page.mouse.move(x, y + rowsDelta * rowPx, { steps: 4 });
      await page.mouse.up();
    };
    const saved = async () => (await srv.api('GET', '/api/layout')).screens[0].breakpoints?.mobile;
    const waitSaved = async (check) => {
      for (let i = 0; i < 40; i++) {
        const m = await saved();
        if (m && check(m)) return m;
        await new Promise((r) => setTimeout(r, 150));
      }
      return saved();
    };

    // ① "적는 곳"(6줄)을 3줄 줄인다 → 그 아래 "목록"이 따라 올라온다 (빈 줄이 남지 않음)
    await dragHandle('equip-form', -3);
    let m = await waitSaved((x) => x.regions['equip-form']?.h === 3);
    assert.deepEqual(m.regions['equip-form'], { x: 0, y: 1, w: 12, h: 3 }, JSON.stringify(m));
    assert.deepEqual(m.regions['equip-list'], { x: 0, y: 4, w: 12, h: 6 }, '아래 칸이 따라 올라온다');
    assert.equal(m.grid.rows, 10, '빈 줄이 남지 않는다');
    assert.equal(await sizeOf('equip-form'), '12×3');

    // 캔버스 높이도 줄 수를 바로 따라간다 (줄마다 34px)
    assert.ok(Math.abs((await page.locator('#canvas').boundingBox()).height - 10 * 34) <= 2, '캔버스 높이가 줄 수를 따라간다');

    // ② 곧바로 다시 2줄 늘린다 → 아래 칸이 밀려 내려간다 (예전에는 겹친다며 되돌아갔다).
    //    앞서 저장한 것의 "파일이 바뀌었어요" 알림이 이때쯤 오는데, 방금 옮긴 것을 예전 배치로 덮지 않아야 한다
    await dragHandle('equip-form', 2);
    m = await waitSaved((x) => x.regions['equip-form']?.h === 5);
    assert.deepEqual(m.regions['equip-form'], { x: 0, y: 1, w: 12, h: 5 }, JSON.stringify(m));
    assert.deepEqual(m.regions['equip-list'], { x: 0, y: 6, w: 12, h: 6 });
    assert.equal(m.grid.rows, 12);

    // ③ 저장 요청이 나가자마자(그 "파일이 바뀌었어요" 알림이 오기 전에) 한 번 더 옮겨도 사라지지 않는다
    //    (예전에는 알림을 받고 배치를 다시 읽으면서, 아직 저장되지 않은 두 번째 고침을 예전 배치로 덮었다)
    await page.waitForTimeout(900);
    const sent = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/api/layout'));
    await dragHandle('equip-list', -2);
    await sent;
    await dragHandle('equip-form', -1);
    m = await waitSaved((x) => x.regions['equip-form']?.h === 4 && x.regions['equip-list']?.h === 4);
    assert.deepEqual([m.regions['equip-form'], m.regions['equip-list']], [{ x: 0, y: 1, w: 12, h: 4 }, { x: 0, y: 5, w: 12, h: 4 }], `두 번 옮긴 것이 모두 남는다 ${JSON.stringify(m)}`);
    await page.waitForTimeout(900);
    assert.equal(await sizeOf('equip-form'), '12×4');
    assert.equal(await sizeOf('equip-list'), '12×4');
    assert.deepEqual(errs, []);

    // ④ 이 배치로 만든 앱을 휴대폰 크기로 열면 메뉴 바로 아래에 다음 칸
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.goto(srv.preview, { waitUntil: 'load' });
    await phone.waitForSelector('[data-region="equip-menu"]');
    await phone.waitForTimeout(300);
    const g = await phone.evaluate(() => {
      const box = (id) => document.querySelector(`[data-region="${id}"]`).getBoundingClientRect();
      return { menuH: Math.round(box('equip-menu').height), gap: Math.round(box('equip-form').top - box('equip-menu').bottom) };
    });
    assert.ok(g.menuH < 100 && g.gap >= 0 && g.gap <= 10, JSON.stringify(g));
  } finally {
    await browser?.close();
    await srv.stop();
  }
});
