// 실험 앱 HTML 한 파일을 휴대폰(390×844)·컴퓨터(1440×900)로 열어 화면마다 그림을 찍고 오류를 모은다 (품질 비교용).
//   node scripts/lab-bench-shots.js <앱.html> <그림 폴더> [이름 앞붙임]
// 화면 넘기기: 제작기 앱은 window.app.navigate, 직접 만든 앱은 아래 탭·[role=tab]·nav 버튼을 차례로 누른다.
// 결과: <폴더>/<앞붙임>-phone-N.png, -pc-N.png, shots.json { errors, screens, overflowX }
import fs from 'node:fs/promises';
import path from 'node:path';

const [file, outDir, prefix = 'app'] = process.argv.slice(2);
if (!file || !outDir) throw new Error('사용법: node scripts/lab-bench-shots.js <앱.html> <그림 폴더> [이름]');
const PW = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = await import(PW.endsWith('.mjs') || PW.includes('/') ? path.join(PW, 'index.mjs') : PW);
await fs.mkdir(outDir, { recursive: true });
const url = 'file://' + path.resolve(file);
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const result = { file, errors: [], views: {} };

async function screensOf(p) {
  return p.evaluate(() => {
    const ide = [...document.querySelectorAll('#app > .ide-screen[data-screen]')];
    if (ide.length && window.app?.navigate) return { kind: 'ide', ids: ide.map((e) => e.dataset.screen), titles: ide.map((e) => e.dataset.screen) };
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const cands = [...document.querySelectorAll('[role=tab], nav button, nav a, .tabbar button, .tabs button, [data-tab], [data-view], [data-screen]')].filter(vis);
    return { kind: 'tabs', ids: cands.map((_, i) => i), titles: cands.map((e) => e.textContent.trim().slice(0, 20)) };
  });
}

for (const [view, opt] of [['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }], ['pc', { viewport: { width: 1440, height: 900 } }]]) {
  const ctx = await b.newContext({ ...opt, permissions: ['camera', 'microphone'] });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => result.errors.push(`${view}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') result.errors.push(`${view} console: ${m.text().slice(0, 200)}`); });
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(800);
  const sc = await screensOf(p);
  const shots = [];
  for (let i = 0; i < Math.min(sc.ids.length || 1, 8); i++) {
    if (sc.kind === 'ide') await p.evaluate((id) => window.app.navigate(id), sc.ids[i]);
    else if (sc.ids.length) {
      await p.evaluate((i) => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const c = [...document.querySelectorAll('[role=tab], nav button, nav a, .tabbar button, .tabs button, [data-tab], [data-view], [data-screen]')].filter(vis);
        c[i]?.click();
      }, i);
    }
    await p.waitForTimeout(500);
    await p.evaluate(() => window.scrollTo(0, 0));
    const name = `${prefix}-${view}-${i + 1}.png`;
    await p.screenshot({ path: path.join(outDir, name), fullPage: true });
    const overflowX = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    shots.push({ name, title: sc.titles[i] || '', overflowX });
  }
  result.views[view] = shots;
  await ctx.close();
}
await b.close();
await fs.writeFile(path.join(outDir, `${prefix}-shots.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ errors: result.errors.length, phone: result.views.phone.length, overflow: result.views.phone.filter((s) => s.overflowX > 2).map((s) => s.name) }));
