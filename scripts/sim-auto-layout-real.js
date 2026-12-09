// 진짜 AI 로 "한 줄 요청 → AI 가 알아서 레이아웃" 과 📐 레이아웃 화면의 AI 대화창을 눌러 본다.
//   키가 없으면: node scripts/sim-auto-layout-real.js --out <폴더> --relay <폴더>   (다른 AI 세션이 node scripts/ai-relay.js next <폴더> 로 답함)
// 결과: <out>/report.json, <out>/*.png
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAi } from './ai-relay.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const out = path.resolve(arg('--out') || 'sim-auto-layout-out');
const relayDir = arg('--relay') ? path.resolve(arg('--relay')) : '';
const model = arg('--model') || 'claude-sonnet-5-5';
const request = arg('--request') || '블루투스 모듈을 이용한 실험용 웹앱 제작';
const PW = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = await import(PW.includes('/') ? path.join(PW, 'index.mjs') : PW);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const report = { request, steps: [], errors: [] };
const step = (name, data = {}) => { report.steps.push({ name, ...data }); log('▶', name, JSON.stringify(data).slice(0, 400)); };

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });
const relay = relayDir ? await relayAi(relayDir, { model }) : null;
if (!relay && !process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY 가 없습니다. --relay <폴더> 로 다른 AI 세션이 답하게 하세요.');
const port = 5300 + Math.floor(Math.random() * 300);
const data = path.join(out, 'data');
const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: ROOT, env: { ...process.env, PROJECTS_DIR: path.join(data, 'projects'), LOGS_DIR: path.join(data, 'logs'), SETTINGS_PATH: path.join(data, 'settings.json') }, stdio: ['ignore', 'ignore', 'inherit'] });
const base = `http://127.0.0.1:${port}`;
const api = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${p} → ${r.status}: ${t.slice(0, 300)}`); return JSON.parse(t); };
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
await api('PUT', '/api/settings', relay ? { provider: 'local', localUrl: relay.url, localKey: 'relay', localModel: model } : { provider: 'anthropic', model });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
p.on('pageerror', (e) => report.errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) report.errors.push(`console: ${m.text()}`); });
const shot = async (n, page = p) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(out, `${n}.png`) }); };
const LONG = 30 * 60 * 1000;
const send = async (text) => {
  await p.fill('#previewPromptInput', text);
  await p.press('#previewPromptInput', 'Enter');
};
const lastAi = () => p.locator('#plLiveLog .pl-item.ai').last().innerText().catch(() => '');

try {
  await p.goto(base, { waitUntil: 'networkidle' });
  // 길잡이 시작 카드가 떠 있으면 닫는다 (대화창으로 바로 요청하는 흐름)
  await p.click('.gd-icon-btn[data-gd="close"]', { timeout: 3000 }).catch(() => {});
  await p.keyboard.press('Escape').catch(() => {});
  await p.click('#viewSeg [data-view="design"]');
  await p.waitForSelector('#designChat #previewPromptInput');
  step('레이아웃 화면에 AI 대화창', { placeholder: await p.getAttribute('#previewPromptInput', 'placeholder') });
  await shot('1_레이아웃_대화창_처음');

  // 1) 한 줄 요청 → AI 가 화면·칸 배치
  await send(request);
  await p.waitForSelector('[data-pl-opt]', { timeout: LONG });
  const layout = await api('GET', '/api/layout');
  const screens = layout.screens || [{ id: 'main', title: '메인', regions: layout.regions, breakpoints: layout.breakpoints }];
  step('AI 가 잡은 배치', {
    screens: screens.map((s) => ({ id: s.id, title: s.title, regions: s.regions.map((r) => `${r.id}(${r.title}) ${r.x},${r.y} ${r.w}x${r.h}`), phone: Object.entries(s.breakpoints?.mobile?.regions || {}).sort((a, b) => a[1].y - b[1].y).map(([id]) => id) })),
    skills: (await api('GET', '/api/skills')).enabled,
    message: await lastAi(),
  });
  await shot('2_한줄요청_배치완성');

  // 2) 휴대폰 배치 보기
  await p.locator('[data-pl-opt]', { hasText: '휴대폰 배치 보기' }).click();
  await p.waitForTimeout(800);
  await shot('3_휴대폰_배치');

  // 3) 레이아웃 화면 대화창으로 휴대폰 배치 고치기
  const before = (await api('GET', '/api/layout'));
  await send('휴대폰에서는 연결 칸을 맨 위로 올려줘');
  await p.waitForFunction(() => /배치 조정 완료|✗/.test(document.querySelector('#plLiveLog')?.innerText || ''), null, { timeout: LONG });
  const after = await api('GET', '/api/layout');
  const host = (l) => (l.screens?.length ? l.screens.find((s) => s.id === (l.activeScreen || l.screens[0].id)) : l);
  const order = (l) => Object.entries(host(l).breakpoints?.mobile?.regions || {}).sort((a, b) => a[1].y - b[1].y).map(([id]) => id);
  step('말로 휴대폰 배치 고치기', { before: order(before), after: order(after), desktopSame: JSON.stringify(host(before).regions.map((r) => [r.x, r.y, r.w, r.h])) === JSON.stringify(host(after).regions.map((r) => [r.x, r.y, r.w, r.h])), log: (await p.locator('#plLiveLog').innerText()).slice(-500) });
  await shot('4_말로_휴대폰배치_고침');

  // 4) 휴대폰으로 연 제작기 (레이아웃 + 대화창이 아래로)
  const ph = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  await ph.goto(base, { waitUntil: 'networkidle' });
  await ph.click('.gd-icon-btn[data-gd="close"]', { timeout: 3000 }).catch(() => {});
  await ph.click('#viewSeg [data-view="design"]').catch(() => {});
  await shot('5_휴대폰으로_연_제작기', ph);
} catch (e) {
  report.errors.push(`FAIL: ${e.stack || e.message}`);
  await shot('error').catch(() => {});
} finally {
  report.aiCalls = relay?.calls || [];
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  await b.close();
  child.kill();
  relay?.server.close();
  log('DONE', report.errors.length ? `오류 ${report.errors.length}` : '오류 없음');
  process.exit(0);
}
