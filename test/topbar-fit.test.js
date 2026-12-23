// 위 막대가 화면 너비에 맞는지 실제 브라우저로 본다 (쉬운 모드).
//
// 2026-12-22 진짜 AI 검증에서 찾은 것:
//  - 휴대폰 너비(412px): 앱 고르기·＋ 새 앱·앱 이름이 첫 화면을 다 차지해 📐 레이아웃·👁 미리보기·AI 상태가 화면 밖에 있었고,
//    늘 보이는 ⋯ 더 보기가 📐 를 덮었다 (AI 를 연결해도 🟢 표시는 막대를 밀어야 보임)
//  - 넓은 화면(1280px): 🆕 새 판 알약이 생기거나 AI 이름이 길면 위 막대가 두 줄이 되어 아래 화면이 밀렸다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromium = await findChromium();

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-topbar-'));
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

// 위 막대에서 보이는 것들의 자리 (왼쪽·오른쪽 끝)와 막대 높이
const barState = (page) => page.evaluate(() => {
  const bar = document.querySelector('.topbar');
  const box = (sel) => { const el = document.querySelector(sel); const r = el?.getBoundingClientRect(); return r && r.width ? { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) } : null; };
  return {
    vw: document.documentElement.clientWidth,
    docW: document.documentElement.scrollWidth,
    barH: Math.round(bar.getBoundingClientRect().height),
    sel: box('#projectSel'), design: box('#viewSeg [data-view="design"]'), preview: box('#viewSeg [data-view="preview"]'), badge: box('#quotaBadge'), more: box('#btnMore'),
    name: box('#appName'), share: box('#btnShare'),
  };
});

test('위 막대: 휴대폰 너비 첫 화면에 앱 고르기·화면 바꾸기·AI 상태·더 보기가 겹치지 않고 다 보인다', { timeout: 120000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), name: '용수철 진동 실험', mode: 'grid', grid, regions: [{ id: 'note', title: '기록', x: 0, y: 0, w: 12, h: 12 }] });
    await srv.api('PUT', '/api/regions/note', { html: '<h2>기록</h2><button type="button" id="note-add">더하기</button>', css: '', js: '' });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    for (const width of [412, 360]) {
      const ctx = await browser.newContext({ viewport: { width, height: 915 }, isMobile: true, hasTouch: true });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(srv.base, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => !/확인 중/.test(document.querySelector('#quotaBadge')?.textContent || ''), null, { timeout: 20000 });
      const s = await barState(page);
      const order = [s.sel, s.design, s.preview, s.badge, s.more];
      assert.ok(order.every(Boolean), `${width}px: 넷이 모두 보인다 ${JSON.stringify(s)}`);
      for (let i = 0; i < order.length; i++) {
        assert.ok(order[i].left >= 0 && order[i].right <= s.vw + 1, `${width}px: ${i + 1}번째가 화면 안에 있다 ${JSON.stringify(order[i])}`);
        if (i) assert.ok(order[i].left >= order[i - 1].right - 1, `${width}px: ${i}번째와 ${i + 1}번째가 겹치지 않는다 ${JSON.stringify(order)}`);
      }
      assert.ok(s.sel.width >= 56 && s.badge.width >= 60, `${width}px: 앱 고르기와 AI 상태가 읽을 만큼 넓다 ${JSON.stringify(s)}`);
      assert.equal(s.docW, s.vw, `${width}px: 화면이 옆으로 밀리지 않는다`);
      assert.ok(s.barH <= 48, `${width}px: 위 막대는 한 줄 (${s.barH}px)`);
      // 화면 바꾸기가 눌린다 (예전에는 ⋯ 더 보기에 덮여 있었다)
      await page.tap('#viewSeg [data-view="design"]');
      await page.waitForFunction(() => document.querySelector('#stage')?.dataset.view === 'design');
      await page.tap('#viewSeg [data-view="preview"]');
      await page.waitForFunction(() => document.querySelector('#stage')?.dataset.view === 'preview');
      // 밀려 있는 단추(🎨·✅·💾)는 ⋯ 더 보기 맨 위에 모이고, 이미 보이는 화면 바꾸기·AI 상태는 거기에 또 나오지 않는다
      await page.tap('#btnMore');
      await page.waitForSelector('.more-root.on [data-more="#btnExport"]');
      for (const sel of ['#btnDesign', '#btnAiQaBot', '#btnExport']) assert.equal(await page.locator(`.more-root.on [data-more="${sel}"]`).count(), 1, `${width}px: ${sel} 카드`);
      assert.equal(await page.locator('.more-root.on [data-more="#quotaBadge"]').count(), 0, `${width}px: 보이는 AI 상태는 카드로 또 나오지 않는다`);
      assert.equal(await page.locator('.more-root.on [data-more*="data-view"]').count(), 0, `${width}px: 보이는 화면 바꾸기도 카드로 또 나오지 않는다`);
      assert.deepEqual(errs, []);
      await ctx.close();
    }
  } finally {
    await browser?.close();
    await srv.stop();
  }
});

test('위 막대: 넓은 화면에서 🆕 새 판 알약이 생기고 AI 이름이 길어도 한 줄로 남는다 (앱 이름·앱 고르기·AI 알약이 먼저 줄어듦)', { timeout: 120000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), name: '용수철 진동 실험', mode: 'grid', grid, regions: [{ id: 'note', title: '기록', x: 0, y: 0, w: 12, h: 12 }] });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !/확인 중/.test(document.querySelector('#quotaBadge')?.textContent || '') && document.querySelector('#updatePill'), null, { timeout: 20000 });
    const before = await barState(page);
    assert.ok(before.barH <= 48, `처음에는 한 줄 (${before.barH}px)`);
    assert.equal(before.name.width, 160, '자리가 넉넉하면 앱 이름은 제 크기');
    // 새 판을 받아 둔 때와 같은 모양으로: 🆕 알약이 보이고, 연결한 AI 이름이 길다
    await page.evaluate(() => {
      const pill = document.querySelector('#updatePill');
      pill.hidden = false;
      pill.textContent = '🆕 새 판으로 바꾸기';
      document.querySelector('#quotaBadge').textContent = '🟢 💻 내 컴퓨터 AI (claude) · 오늘 23회';
    });
    const after = await barState(page);
    assert.ok(after.barH <= 48, `알약이 생겨도 한 줄 (${after.barH}px)`);
    assert.ok(after.more.right <= after.vw + 1 && after.share.right <= after.vw + 1, '오른쪽 단추들이 화면 안에 있다');
    assert.ok(after.name.width < 160 && after.name.width >= 60, `앱 이름이 줄어들어 자리를 내준다 (${after.name.width}px)`);
    assert.equal(after.docW, after.vw);
    // 교실 모드 단추까지 보여도 1280 에서는 한 줄
    await page.evaluate(() => { document.querySelector('#btnClassMode').hidden = false; });
    const all = await barState(page);
    assert.ok(all.barH <= 48, `교실 모드 단추까지 있어도 한 줄 (${all.barH}px)`);
  } finally {
    await browser?.close();
    await srv.stop();
  }
});
