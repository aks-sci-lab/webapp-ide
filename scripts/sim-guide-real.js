// 진짜 AI 로 🧭 길잡이 → 🧩 모듈 고치기 → 🗺 기능 지도 고치기를 화면에서 끝까지 눌러 본다.
//   키가 있으면:   ANTHROPIC_API_KEY=… node scripts/sim-guide-real.js --out <폴더>
//   키가 없으면:   node scripts/sim-guide-real.js --out <폴더> --relay <폴더>   (다른 AI 세션이 node scripts/ai-relay.js next <폴더> 로 답함)
// 결과: <out>/report.json, <out>/*.png
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAi } from './ai-relay.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const out = path.resolve(arg('--out') || 'sim-guide-out');
const relayDir = arg('--relay') ? path.resolve(arg('--relay')) : '';
const model = arg('--model') || 'claude-sonnet-5-5';
const PW = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = await import(PW.endsWith('.mjs') || PW.includes('/') ? path.join(PW, 'index.mjs') : PW);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const report = { steps: [], errors: [] };
const step = (name, data = {}) => { report.steps.push({ name, at: new Date().toISOString(), ...data }); log('▶', name, JSON.stringify(data).slice(0, 300)); };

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
await api('PUT', '/api/settings', relay
  ? { provider: 'local', localUrl: relay.url, localKey: 'relay', localModel: model }
  : { provider: 'anthropic', model });

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => report.errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/status of 400/.test(m.text())) report.errors.push(`console: ${m.text()}`); });
const shot = async (n) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, `${n}.png`) }); };
const LONG = 60 * 60 * 1000;
const liveText = () => p.locator('#plLiveLog').innerText().catch(() => '');

try {
  await p.goto(base, { waitUntil: 'networkidle' });
  // 1) 길잡이: 출결 앱, AI 가 만든 질문에 답하고, 넣을 기능에 AI 채팅을 더한다
  await p.click('[data-start-kind="attendance"]');
  await p.waitForSelector('.gd-q', { timeout: LONG });
  const qs = [];
  for (let i = 0; i < 20 && !(await p.$('.gd-mods')); i++) {
    qs.push(await p.locator('.gd-q').first().innerText().catch(() => ''));
    const txt = await p.$('.gd-q textarea, .gd-q input[type="text"]');
    if (txt && !(await txt.inputValue())) await txt.fill('한 반 25명, 담임이 아침마다 체크');
    const next = await p.$('[data-gd="next"]:not([disabled])');
    if (next) await next.click(); else await p.locator('.gd-chip').first().click();
    await p.waitForTimeout(400);
  }
  step('길잡이 질문', { count: qs.length, questions: qs.map((q) => q.split('\n')[0]) });
  await p.waitForSelector('.gd-mods');
  const rec = await p.locator('.gd-mod.on').evaluateAll((els) => els.map((e) => e.dataset.mod));
  if (!rec.includes('aiChat')) await p.click('.gd-mod[data-mod="aiChat"]');
  step('넣을 기능', { recommended: rec, picked: await p.locator('.gd-mod.on').evaluateAll((els) => els.map((e) => e.dataset.mod)) });
  await shot('01-modules');
  await p.click('[data-gd="toDesign"]');
  await p.click('[data-design="mood:warm"]').catch(() => {});
  await p.click('[data-gd="toSpec"]');
  await p.waitForSelector('.gd-screens');
  step('요청서', { items: await p.locator('.gd-item-t').allTextContents() });
  await shot('02-spec');
  await p.click('[data-gd="build"]');
  await p.waitForSelector('.gd-root.dock', { timeout: LONG * 2 });
  await p.waitForTimeout(2000);
  const layout = await api('GET', '/api/layout');
  step('만들기 끝', { screens: (layout.screens || []).map((s) => `${s.title}: ${(s.regions || []).map((r) => r.id).join(',')}`) });
  await shot('03-built');
  await p.click('.gd-icon-btn[data-gd="close"]').catch(() => {});

  // 2) 제작기 AI 대화로 넣은 기능(AI 채팅) 자체를 고치기
  const mods0 = await api('GET', '/api/modules');
  step('모듈 상태', { on: mods0.modules.filter((m) => m.on).map((m) => `${m.id}→${m.usedIn.join(',') || '-'}`) });
  await p.fill('#previewPromptInput', 'AI 채팅 창의 내 말풍선 색을 초록색으로, 보내기 버튼 글자를 "물어보기"로 바꿔 줘');
  await p.press('#previewPromptInput', 'Enter');
  await p.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled, null, { timeout: LONG });
  await p.waitForTimeout(1500);
  const mods1 = await api('GET', '/api/modules');
  step('모듈 고치기', { customized: mods1.modules.filter((m) => m.customized).map((m) => m.id), live: (await liveText()).slice(-900) });
  await shot('04-module-edit');

  // 3) 🗺 기능 지도에서 칸을 골라 "이거 고쳐 줘"
  await p.$eval('#btnFeatureMap', (b) => b.click()) /* 쉬운 모드에선 ⋯ 더 보기 안에 숨은 버튼 */;
  await p.waitForSelector('.fm-card', { timeout: 60000 });
  const map = await api('GET', '/api/feature-map');
  step('기능 지도', { regions: Object.keys(map.regions).length, edges: map.edges.map((e) => `${e.from}→${e.to} ${e.kind}:${e.name}`), unmatched: map.unmatched.map((u) => u.text) });
  // 이어진 곳이 가장 많은 칸
  const deg = (id) => map.edges.filter((e) => e.from === id || e.to === id).length;
  const target = Object.keys(map.regions).sort((x, y) => deg(y) - deg(x))[0];
  await p.click('[data-fm-tab="all"], .fm-tab >> nth=0').catch(() => {});
  await p.click(`.fm-card[data-fm-region="${target}"] header`);
  await shot('05-map');
  await p.click('[data-fm="fix"]');
  await p.waitForSelector('.gd-pop-card');
  await p.fill('.gd-pop-input', '저장 버튼을 더 크게, 저장하면 "저장했어요" 알림');
  await p.locator('.gd-pop-opt', { hasText: '쓰기 어려워요' }).click();
  await p.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled, null, { timeout: LONG });
  await p.waitForTimeout(1500);
  step('지도에서 고치기 요청', { target, live: (await liveText()).slice(-900) });
  await shot('06-map-fix-plan');
  const runBtn = p.getByText(/이 계획대로 실행/).last();
  if (await runBtn.count()) {
    await runBtn.click();
    // 계획 실행은 오른쪽 패널(🧭 통합)에서 진행된다: 검증 기록이 하나 늘 때까지 기다린다
    const before = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries.length;
    for (let t = 0; t < 360; t++) {
      const v = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries;
      if (v.length > before) { step('계획 실행 뒤 점검', { last: v.at(-1)?.summary }); break; }
      await p.waitForTimeout(10000);
    }
  } else step('계획 없음', {});
  await shot('07-after-plan');
  report.planLog = await p.locator('.proj-log, #projLog, .run-log').first().innerText().catch(() => '');
} catch (e) {
  report.errors.push(`script: ${e.message}`);
  await shot('error').catch(() => {});
} finally {
  report.aiCalls = relay?.calls || [];
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  if (relay) await fs.writeFile(path.join(relayDir, 'DONE'), '');
  await b.close();
  child.kill();
  relay?.server.close();
  log('끝', report.errors.length ? `오류 ${report.errors.length}` : '오류 없음');
}
