// 화면 이동(app.navigate)으로 다른 화면에 가면 맨 위부터 보인다 (2026-12-18).
// 휴대폰에서는 화면이 한 줄로 쌓여 문서가 내려가 있는데, 예전에는 아래 탭을 눌러 다른 화면으로 가도
// 내려간 자리가 그대로라 새 화면의 중간부터 보였다. 같은 화면으로 다시 가는 것(주소 # 바뀜 등)은 자리를 그대로 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { findChromium } from './fixtures/browser.js';

const chromium = await findChromium();

test('화면 이동: 다른 화면으로 가면 맨 위로, 같은 화면이면 그대로 (휴대폰 390px)', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 60000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'navigate-scroll-'));
  let browser;
  try {
    const p = new Project(dir);
    const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
    const layout = {
      name: '화면 이동', mode: 'grid', grid,
      screens: [
        { id: 'one', title: '첫 화면', grid, regions: [{ id: 'one-main', title: '긴 글', x: 0, y: 0, w: 12, h: 8 }] },
        { id: 'two', title: '둘째 화면', grid, regions: [{ id: 'two-main', title: '긴 글', x: 0, y: 0, w: 12, h: 8 }] },
      ],
    };
    await p.init(layout);
    await p.saveLayout(layout);
    const tall = (t) => `<h2>${t}</h2>${'<p>줄</p>'.repeat(120)}`;
    await p.writeRegion('one-main', { html: tall('첫 화면'), css: ':scope { display: block; }' }, { backup: false });
    await p.writeRegion('two-main', { html: tall('둘째 화면'), css: ':scope { display: block; }' }, { backup: false });
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, await buildApp(p));

    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + file);
    await page.waitForTimeout(300);
    const scrollY = () => page.evaluate(() => (document.scrollingElement || document.documentElement).scrollTop);
    const scrollDown = () => page.evaluate(() => { (document.scrollingElement || document.documentElement).scrollTop = 1500; });

    await scrollDown();
    assert.ok(await scrollY() > 500, '휴대폰에서 첫 화면이 내려감');
    await page.evaluate(() => window.app.navigate('two'));
    assert.equal(await page.evaluate(() => window.app.getScreen()), 'two');
    assert.equal(await scrollY(), 0, '다른 화면으로 가면 맨 위');

    await scrollDown();
    const before = await scrollY();
    await page.evaluate(() => window.app.navigate('two'));
    assert.equal(await scrollY(), before, '같은 화면이면 자리 그대로');
    assert.deepEqual(errs, []);
  } finally {
    await browser?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
