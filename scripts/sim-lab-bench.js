// 🧪 실험 틀 카드 하나를 길잡이로 처음부터 끝까지 눌러 만들고, 만든 앱을 내보내 화면 그림을 남긴다 (품질 비교용).
//   진짜 AI(중계):  node scripts/sim-lab-bench.js --tpl pendulum --out <폴더> --relay <폴더>
//                   (다른 AI 세션이 node scripts/ai-relay.js next <relay폴더> 로 질문을 받아 답함)
//   모의 AI:        node scripts/sim-lab-bench.js --tpl heart --out <폴더> --mock
//   키:             ANTHROPIC_API_KEY=… node scripts/sim-lab-bench.js --tpl heart --out <폴더>
// 결과: <out>/app.html (내보낸 앱), <out>/report.json (길잡이 단계·점검 결과·AI 호출), <out>/guide-*.png
// 화면 그림·점수는 scripts/lab-bench-shots.js 로 (만든 앱·기준판 같은 방법으로)
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAi } from './ai-relay.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const tpl = arg('--tpl') || 'heart';
const out = path.resolve(arg('--out') || `lab-bench-${tpl}`);
const relayDir = arg('--relay') ? path.resolve(arg('--relay')) : '';
const mock = process.argv.includes('--mock');
const model = arg('--model') || 'claude-sonnet-5-5';
const PW = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = await import(PW.endsWith('.mjs') || PW.includes('/') ? path.join(PW, 'index.mjs') : PW);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const report = { tpl, steps: [], errors: [] };
const step = (name, data = {}) => { report.steps.push({ name, at: new Date().toISOString(), ...data }); log('▶', name, JSON.stringify(data).slice(0, 300)); };

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });
let relay = null;
let mockAi = null;
if (relayDir) relay = await relayAi(relayDir, { model });
else if (mock) mockAi = await (await import('../test/fixtures/guide-mock-ai.js')).startGuideMockAi({ jargonFirst: false });
else if (!process.env.ANTHROPIC_API_KEY) throw new Error('--relay <폴더> 나 --mock 이나 ANTHROPIC_API_KEY 가 필요합니다.');
const port = 5300 + Math.floor(Math.random() * 600);
const data = path.join(out, 'data');
const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: ROOT, env: { ...process.env, PROJECTS_DIR: path.join(data, 'projects'), LOGS_DIR: path.join(data, 'logs'), SETTINGS_PATH: path.join(data, 'settings.json') }, stdio: ['ignore', 'ignore', 'inherit'] });
const base = `http://127.0.0.1:${port}`;
const api = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${p} → ${r.status}: ${t.slice(0, 300)}`); return JSON.parse(t); };
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
const aiUrl = relay?.url || mockAi?.url;
await api('PUT', '/api/settings', aiUrl
  ? { provider: 'local', localUrl: aiUrl, localKey: 'relay', localModel: model }
  : { provider: 'anthropic', model });

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => report.errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) report.errors.push(`console: ${m.text()}`); });
const shot = async (n) => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, `guide-${n}.png`) }); };
const LONG = 3 * 60 * 60 * 1000;
const t0 = Date.now();

try {
  await p.goto(base, { waitUntil: 'networkidle' });
  // 1) 🧪 과학 실험 수업 → 실험 틀 카드 → 미리보기에서 "이 실험으로 시작"
  await p.click('[data-start-kind="lab"]');
  await p.waitForSelector(`[data-tpl="${tpl}"], [data-gd="toQuestions"]`);
  if (!(await p.$(`[data-tpl="${tpl}"]`))) await p.click('[data-gd="toQuestions"]');
  await p.waitForSelector(`[data-tpl="${tpl}"]`);
  await shot('1-cards');
  await p.click(`[data-tpl="${tpl}"]`);
  // 미리보기는 팝업이 아니라 길잡이 시트 안의 한 단계
  await p.waitForSelector('[data-gd="tplStart"]');
  await shot('2-preview');
  await p.click('[data-gd="tplStart"]');
  // 2) 질문은 추천(미리 골라 둔 것) 그대로 다음
  await p.waitForSelector('.gd-q', { timeout: LONG });
  const qs = [];
  for (let i = 0; i < 12 && !(await p.$('.gd-mods')); i++) {
    const q = await p.locator('.gd-q').first().innerText().catch(() => '');
    const picked = await p.locator('.gd-chip.on .gd-chip-t').allInnerTexts().catch(() => []);
    qs.push({ q, picked: picked.map((x) => x.split('\n')[0]) });
    const next = await p.$('[data-gd="next"]:not([disabled])');
    if (next) await next.click(); else await p.locator('.gd-chip:not(.dk)').first().click();
    await p.waitForTimeout(400);
  }
  step('질문', { count: qs.length, qs });
  await p.waitForSelector('.gd-mods');
  const mods = await p.locator('.gd-mod.on').evaluateAll((els) => els.map((e) => e.dataset.mod));
  step('넣을 기능(추천 그대로)', { mods });
  await shot('3-modules');
  await p.click('[data-gd="toDesign"]');
  await p.click('[data-gd="toSpec"]');
  await p.waitForSelector('.gd-screens');
  const screens = await p.locator('.gd-screen').evaluateAll((els) => els.map((e) => ({ title: e.querySelector('.gd-link')?.textContent.replace('✏️', '').trim(), items: [...e.querySelectorAll('.gd-item-t')].map((x) => x.textContent.trim()) })));
  step('요청서', { screens });
  await shot('4-spec');
  // 3) ✨ 이대로 만들기 → 다 만들 때까지
  await p.click('[data-gd="build"]');
  await p.waitForFunction(() => document.querySelector('.gd-root.dock') || /다시 해 보기/.test(document.querySelector('.gd-sheet')?.innerText || ''), null, { timeout: LONG });
  if (!(await p.$('.gd-root.dock'))) throw new Error(`만들기 실패: ${(await p.locator('.gd-sheet').innerText()).slice(0, 400)}`);
  await p.waitForTimeout(2500);
  const layout = await api('GET', '/api/layout');
  step('만들기 끝', { minutes: Math.round((Date.now() - t0) / 6000) / 10, screens: (layout.screens || []).map((s) => `${s.title}: ${(s.regions || []).map((r) => r.id).join(',')}`) });
  await shot('5-built');
  // 4) 사람이 하듯 ✅ 전체 점검 한 번 (보고만, 고치기는 안 함 — 길잡이가 이미 자동 점검·수정을 돌림)
  const v = await api('POST', '/api/verify', {});
  const tests = v.browser?.testResults || [];
  report.verify = { ok: v.ok, syntax: v.syntaxErrors?.length || 0, connection: v.connectionIssues?.length || 0, runtime: v.browser?.runtimeErrors?.length || 0, tests: `${tests.filter((x) => x.ok).length}/${tests.length}`, viewportIssues: (v.viewports?.issues || v.viewportIssues || []).length };
  step('전체 점검', report.verify);
  // 5) 내보내기 → app.html
  const exp = await api('POST', '/api/export', { outputDir: path.join(out, 'dist'), fileName: 'app' });
  const files = await fs.readdir(path.join(out, 'dist'));
  const html = files.find((f) => f.endsWith('.html'));
  await fs.copyFile(path.join(out, 'dist', html), path.join(out, 'app.html'));
  step('내보내기', { file: html, security: exp.security ? { red: exp.security.counts?.red ?? exp.security.red, orange: exp.security.counts?.orange ?? exp.security.orange } : null });
  // 결정 메모·요청서도 남김 (빈틈 찾기용)
  const proj = (await api('GET', '/api/projects')).current || '';
  report.project = proj;
} catch (e) {
  report.errors.push(`script: ${e.message}`);
  await shot('error').catch(() => {});
} finally {
  report.minutes = Math.round((Date.now() - t0) / 6000) / 10;
  report.aiCalls = relay?.calls || mockAi?.calls || [];
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  if (relay) await fs.writeFile(path.join(relayDir, 'DONE'), '');
  await b.close();
  child.kill();
  relay?.server.close();
  mockAi?.server.close();
  log('끝', report.errors.length ? `오류 ${report.errors.length}: ${report.errors.slice(0, 3).join(' | ')}` : '오류 없음');
}
