// 채팅 위주 초보 교사 시뮬레이션 (블루투스 센서 실험 + 보고서 + AI 채팅 앱):
//   아래 대화창에 한 줄 → (실험 말이면 🧪 길잡이가 열림 → 추천 그대로, 틀은 '다른 실험') → 만들기 → 대화창으로 계속 요청.
//   node scripts/sim-ble-report.js --out D --relay R --line "한 줄" --say say.json [--resume]
// (아래는 sim-no-plan.js 에서 가져온 설명)
//   ① 빈 제작기의 아래 입력창에 한 줄을 그대로 친다 (실제 사용자가 처음 한 일)
//   ② 안 만들어지면 🧭 길잡이 → 직접 적을래요 → 질문은 관련 있어 보이는 것/기본값 → 추천 기능·기본 디자인 그대로 → 만들기
//   ③ 만든 앱을 보고 초보가 할 법한 말을 대화창에 친다 (막연한 말 그대로, 선택지가 나오면 맨 위 것)
//   ④ 전체 점검 · 휴대폰 화면 · 내보내기
//   node scripts/sim-no-plan.js --out D --relay R [--say say.json] [--resume]
//     --resume: 이전 실행의 D/data 를 그대로 쓰고 ①② 를 건너뜀 (③부터)
//     say.json: ["대화창에 칠 말", ...]
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAi } from './ai-relay.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const has = (k) => process.argv.includes(k);
const oneLiner = arg('--line') || '블루투스 모듈을 이용한 실험용 웹앱 제작';
const out = path.resolve(arg('--out') || 'sim-no-plan');
const relayDir = arg('--relay') ? path.resolve(arg('--relay')) : '';
const resume = has('--resume');
const sayList = arg('--say') ? JSON.parse(await fs.readFile(path.resolve(arg('--say')), 'utf8')) : [];
const PW = process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright';
const { chromium } = await import(PW.includes('/') ? path.join(PW, 'index.mjs') : PW);

const t0 = Date.now();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const reportPath = path.join(out, resume ? 'report-2.json' : 'report.json');
const report = { line: oneLiner, steps: [], errors: [] };
const step = (name, data = {}) => { report.steps.push({ name, min: Math.round((Date.now() - t0) / 6000) / 10, ...data }); log('▶', name, JSON.stringify(data).slice(0, 300)); };
const save = () => fs.writeFile(reportPath, JSON.stringify(report, null, 2));

if (!resume) { await fs.rm(out, { recursive: true, force: true }); }
await fs.mkdir(out, { recursive: true });
const mock = has('--mock') ? await (await import('../test/fixtures/guide-mock-ai.js')).startGuideMockAi({ jargonFirst: false }) : null;
const relay = relayDir ? await relayAi(relayDir, { model: 'claude-sonnet-5-5' }) : mock;
if (!relay) throw new Error('--relay <폴더> 또는 --mock 이 필요합니다');
const port = 5300 + Math.floor(Math.random() * 600);
const data = path.join(out, 'data');
const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: ROOT, env: { ...process.env, PROJECTS_DIR: path.join(data, 'projects'), LOGS_DIR: path.join(data, 'logs'), SETTINGS_PATH: path.join(data, 'settings.json') }, stdio: ['ignore', 'ignore', 'inherit'] });
const base = `http://127.0.0.1:${port}`;
const api = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${p} → ${r.status}: ${t.slice(0, 300)}`); try { return JSON.parse(t); } catch { return t; } };
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
await api('PUT', '/api/settings', { provider: 'local', localUrl: relay.url, localKey: 'relay', localModel: 'claude-sonnet-5-5' });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
p.on('pageerror', (e) => report.errors.push(`page: ${e.message}`));
p.on('console', (m) => { if (m.type() === 'error' && !/status of 400/.test(m.text())) report.errors.push(`console: ${m.text().slice(0, 300)}`); });
let shotN = resume ? 50 : 0;
const shot = async (n, page = p) => { await page.waitForTimeout(500); const f = `${String(++shotN).padStart(2, '0')}_${n}.png`; await page.screenshot({ path: path.join(out, f) }); return f; };
const LONG = 60 * 60 * 1000;
const verifyCount = async () => (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries?.length || 0;
const regionCount = async () => { const l = await api('GET', '/api/layout').catch(() => ({})); return (l.screens || [{ regions: l.regions || [] }]).flatMap((s) => s.regions || []).length; };
const lastAi = () => p.locator('#plLiveLog .pl-item.ai').last().innerText().catch(() => '');
const RELEVANT = /블루투스|센서|실험|그래프|측정|기록|값|데이터|자료|학생|모둠|거리|속력|속도|가속|수레|보고서|채팅|AI|칠판|결론/;

// 대화창에 초보처럼 말하고, 나오는 대로(선택지는 맨 위, 계획은 실행) 따라간다
async function say(text, label) {
  const before = await verifyCount();
  const aiItems = () => p.locator('#plLiveLog .pl-item.ai').count();
  let seen = await aiItems();
  const trail = [];
  await p.fill('#previewPromptInput', text);
  await p.press('#previewPromptInput', 'Enter');
  await p.waitForTimeout(800);
  if (await p.$('.gd-pop-card')) {
    const pop = await p.locator('.gd-pop-card').innerText();
    trail.push({ popup: pop.replace(/\n+/g, ' | ') });
    await shot(`${label}_막연한요청팝업`);
    await p.locator('.gd-pop-opt').first().click();
  }
  await p.waitForTimeout(1500);
  if (await p.$('.gd-q, .gd-wait, [data-gd="toQuestions"]')) {
    const f = await shot(`${label}_길잡이로감`);
    step(`💬 ${label}`, { said: text, wentToGuide: true, shot: f });
    return 'guide';
  }
  for (let round = 0; round < 4; round++) {
    await p.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled, null, { timeout: LONG });
    await p.waitForTimeout(1500);
    if (await p.$('.gd-root.on:not(.pop-only)')) { trail.push({ openedSheet: (await p.locator('.gd-root.on').innerText().catch(() => '')).slice(0, 300) }); await shot(`${label}_창열림`); await p.click('.gd-icon-btn[data-gd="close"]').catch(() => p.keyboard.press('Escape')); break; }
    for (let w = 0; w < 30 && (await aiItems()) <= seen; w++) await p.waitForTimeout(1000);
    if ((await aiItems()) <= seen) { trail.push({ ai: '(새 AI 답 없음)', live: (await p.locator('#plLiveLog').innerText().catch(() => '')).slice(-400) }); break; }
    seen = await aiItems();
    const ai = await lastAi();
    const opts = await p.locator('#plLiveLog .pl-item.ai').last().locator('.pl-opt-btn').allInnerTexts().catch(() => []);
    trail.push({ ai: ai.slice(0, 1200), options: opts.map((o) => o.replace(/\s+/g, ' ')) });
    if (!opts.length) {
      // ⚡ 바로 실행이면 끝날 때까지, 그 뒤에 🧭 계획이 따로 붙으면 다음 바퀴에서 따라간다
      await p.waitForTimeout(4000);
      await p.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled, null, { timeout: LONG });
      if ((await aiItems()) > seen) continue;
      break;
    }
    const run = p.locator('#plLiveLog .pl-item.ai').last().locator('.pl-opt-btn', { hasText: /이 계획대로 실행/ });
    if (await run.count()) {
      await shot(`${label}_계획`);
      await run.click();
      for (let t = 0; t < 360; t++) { if ((await verifyCount()) > before) break; await p.waitForTimeout(10000); }
      const v = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries || [];
      trail.push({ ran: true, verify: v.length > before ? v.at(-1)?.summary : '(점검 없음)' });
      break;
    }
    await shot(`${label}_선택지${round + 1}`);
    await p.locator('#plLiveLog .pl-item.ai').last().locator('.pl-opt-btn').first().click();
    trail.push({ clicked: opts[0].replace(/\s+/g, ' ').slice(0, 120) });
    await p.waitForTimeout(1500);
  }
  const f = await shot(`${label}_결과`);
  step(`💬 ${label}`, { said: text, trail, regions: await regionCount(), shot: f });
  await save();
}

async function phoneShots(tag) {
  const ph = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })).newPage();
  await ph.goto(`${base}/preview`, { waitUntil: 'networkidle' }).catch(() => {});
  await ph.waitForTimeout(1200);
  const f1 = await shot(`${tag}_휴대폰_앱`, ph);
  const tabs = await ph.locator('nav button, [role="tab"], .tab, .tabs button').count().catch(() => 0);
  const overflow = await ph.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 2 && getComputedStyle(e).position !== 'fixed').slice(0, 8).map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${[...e.classList].join('.')}`)).catch(() => []);
  await ph.goto(base, { waitUntil: 'networkidle' });
  await ph.waitForTimeout(800);
  const f2 = await shot(`${tag}_휴대폰_제작기`, ph);
  step(`📱 ${tag} 휴대폰`, { shots: [f1, f2], tabs, overflow });
  await ph.context().close();
}



// 🧪/🧭 길잡이를 화면에 보이는 대로 따라간다: 틀 카드는 '다른 실험'(수레 틀이 없음), 질문은 추천+관련 낱말, 기능은 추천+블루투스·AI 채팅
const TOPIC = /거리|속력|속도|가속|수레|블루투스|보고서|채팅|칠판|실시간 그래프|추세선/;
const UNRELATED = /마이크|맥박|빛 세기|기울기|사진/;
const vis = async (sel) => p.locator(sel).first().isVisible().catch(() => false);
async function runGuide() {
  const qs = []; const pops = [];
  for (let i = 0; i < 80; i++) {
    await p.waitForTimeout(800);
    if (await vis('.gd-pop-card')) {
      const t = (await p.locator('.gd-pop-card').innerText().catch(() => '')).replace(/\n+/g, ' | ');
      pops.push(t.slice(0, 600)); await shot('길잡이_팝업');
      if (await p.$('.gd-pop-card [data-pop="ok"]')) await p.click('.gd-pop-card [data-pop="ok"]'); else await p.locator('.gd-pop-opt').first().click();
      continue;
    }
    // 적어 준 말과 맞는 실험 틀 미리보기 단계 (시트 안): 그대로 시작
    if (await vis('[data-gd="tplStart"]')) {
      pops.push((await p.locator('.gd-tplv').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, 600)); await shot('길잡이_틀미리보기');
      await p.click('[data-gd="tplStart"]');
      continue;
    }
    if (await vis('.gd-wait')) { const w = await p.locator('.gd-wait').innerText().catch(() => ''); if (/멈췄어요/.test(w)) { step('길잡이 멈춤', { w }); return false; } await p.waitForTimeout(2000); continue; }
    if (await vis('.gd-tpl')) {
      const cards = await p.locator('.gd-tpl').allInnerTexts();
      await shot('길잡이_실험틀카드');
      step('실험 틀 카드', { cards: cards.map((c) => c.replace(/\s+/g, ' ').slice(0, 80)), note: '수레·초음파 틀 없음 → 다른 실험' });
      await p.click('[data-tpl="__free"]');
      continue;
    }
    if (await vis('.gd-q')) {
      const q = (await p.locator('.gd-q').first().innerText().catch(() => '')).trim();
      const help = await p.locator('.gd-q-help').innerText().catch(() => '');
      const opts = await p.locator('.gd-chip:not(.dk)').evaluateAll((els) => els.map((e) => ({ id: e.dataset.opt, label: e.querySelector('.gd-chip-t')?.childNodes[0]?.textContent.trim(), sub: e.querySelector('small')?.textContent || '', on: e.classList.contains('on') })));
      if (!qs.length) await shot('길잡이_첫질문');
      const many = Boolean(await p.$('[data-gd="next"]')) && /더하거나 빼/.test(help);
      // 적어 준 한 줄에 있는 낱말과 겹치는 보기를 고른다 (교사라면 자기가 말한 것을 고름). 말하지 않은 센서가 미리 골라져 있으면 끈다
      const lineWords = oneLiner.split(/[\s,.·()]+/).filter((w) => w.length >= 2).map((w) => w.replace(/(으로|에서|로|를|을|의|가|이|은|는|해|줘|만들어)$/, '')).filter((w) => w.length >= 2 && !/^(센서|선생님|학생|실험|화면|수업|필요|결과|측정)/.test(w));
      const score = (o) => lineWords.filter((w) => (o.label + o.sub).includes(w)).length;
      const want = opts.filter((o) => score(o) > 0 || TOPIC.test(o.label));
      const unwanted = opts.filter((o) => o.on && UNRELATED.test(o.label) && !score(o));
      let picked;
      if (many) {
        for (const o of want) if (!o.on) await p.click(`.gd-chip[data-opt="${o.id}"]`);
        for (const o of unwanted) await p.click(`.gd-chip[data-opt="${o.id}"]`);
        if (unwanted.length) step('⚠ 잘못 추천된 보기를 직접 끔', { q, off: unwanted.map((o) => o.label) });
        picked = await p.locator('.gd-chip.on:not(.dk) .gd-chip-t').evaluateAll((els) => els.map((e) => e.childNodes[0]?.textContent.trim()));
        await p.click('[data-gd="next"]:not([disabled])');
      } else {
        const best = [...opts].sort((a, b) => score(b) - score(a))[0];
        const o = opts.find((x) => x.on) || (best && score(best) > 0 ? best : null) || want[0] || opts[0];
        picked = [o.label];
        await p.click(`.gd-chip[data-opt="${o.id}"]`);
        await p.waitForTimeout(500);
        if (await vis('[data-gd="next"]:not([disabled])')) await p.click('[data-gd="next"]:not([disabled])').catch(() => {});
      }
      qs.push({ q, help, options: opts.map((o) => `${o.on ? '●' : '○'} ${o.label}${o.sub ? ` (${o.sub})` : ''}`), picked });
      await shot(`길잡이_질문${qs.length}`);
      continue;
    }
    if (await vis('.gd-mods')) {
      step('길잡이 질문', { questions: qs, popups: pops });
      const cards = await p.locator('.gd-mod').evaluateAll((els) => els.map((e) => `${e.classList.contains('on') ? '☑' : '☐'} ${e.dataset.mod}: ${e.innerText.replace(/\s+/g, ' ')}`));
      await shot('길잡이_넣을기능');
      const turned = [];
      for (const id of ['bluetooth', 'aiChat', 'labGraph']) { const c = p.locator(`.gd-mod[data-mod="${id}"]:not(.on)`); if (await c.count()) { await c.click(); turned.push(id); } }
      step('넣을 기능', { cards, 직접켬: turned });
      await p.click('[data-gd="toDesign"]');
      continue;
    }
    if (await vis('[data-gd="toSpec"]')) { await shot('길잡이_디자인'); await p.click('[data-gd="toSpec"]'); continue; }
    if (await vis('.gd-screens')) {
      await shot('길잡이_요청서');
      const quality = await p.locator('[data-gd="toggleQuality"]').innerText().catch(() => '');
      step('요청서', { quality, screens: await p.locator('.gd-screen').evaluateAll((els) => els.map((e) => e.innerText.replace(/\n+/g, ' | ').slice(0, 700))), notes: await p.locator('.gd-note span').allTextContents() });
      await save();
      await p.click('[data-gd="build"]');
      return true;
    }
    if (await vis('[data-gd="toQuestions"]:not([disabled])')) { await shot('길잡이_종류'); await p.click('[data-gd="toQuestions"]'); continue; }
  }
  step('길잡이 길 잃음', { qs }); await shot('길잡이_길잃음');
  return false;
}
try {
  await p.goto(base, { waitUntil: 'networkidle' });
  if (!resume) {
    await shot('처음화면');
    // ① 아래 대화창에 한 줄 그대로
    await p.fill('#previewPromptInput', oneLiner);
    await shot('한줄_입력');
    await p.press('#previewPromptInput', 'Enter');
    await p.waitForTimeout(2500);
    await shot('한줄_보낸뒤');
    const toast0 = await p.locator('.toast').last().innerText().catch(() => '');
    step('① 대화창 한 줄', { said: oneLiner, guideOpened: await vis('.gd-root.on'), toast: toast0 });
    if (!(await vis('.gd-root.on'))) {
      // 길잡이가 안 열리면 일반 대화로 처리된 것 → 그 결과를 따라가 본다
      await say(oneLiner, '한줄_재시도');
    }
    if (!(await regionCount())) {
      if (!(await vis('.gd-root.on'))) { await p.$eval('#btnGuide', (b) => b.click()).catch(() => {}); await p.click('[data-start-kind="lab"]').catch(() => {}); }
      if (await runGuide()) {
        await p.waitForTimeout(3000);
        await shot('만드는중');
        let lastLabel = '';
        for (let t = 0; t < 400; t++) {
          if (await p.$('.gd-root.dock')) break;
          const w = await p.locator('.gd-wait').innerText().catch(() => '');
          if (/멈췄어요/.test(w)) { step('만들기 멈춤', { w }); await shot('만들기_멈춤'); break; }
          const lbl = w.split('\n')[0];
          if (lbl && lbl !== lastLabel && t % 6 === 0) { lastLabel = lbl; await shot('만드는중'); }
          await p.waitForTimeout(10000);
        }
        await p.waitForTimeout(2000);
        const layout = await api('GET', '/api/layout');
        const v0 = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries || [];
        await shot('만들기끝');
        step('만들기 끝', { dockText: (await p.locator('.gd-root').innerText().catch(() => '')).slice(0, 800), screens: (layout.screens || []).map((s) => `${s.title}: ${(s.regions || []).map((r) => `${r.id}(${r.title})`).join(', ')}`), verify: v0.map((e) => e.summary), modules: (await api('GET', '/api/modules')).modules.filter((m) => m.on).map((m) => `${m.id}→${m.usedIn.join(',') || '어디에도 안 씀'}`) });
        await p.click('.gd-icon-btn[data-gd="close"]').catch(() => {});
        for (const sc of layout.screens || []) { await p.click(`[data-preview-screen="${sc.id}"]`).catch(() => {}); await p.waitForTimeout(1200); await shot(`화면_${sc.title}`); }
        await save();
        await phoneShots('만든직후');
      }
    }
  }
  // ② 대화창으로 계속 요청
  let i = 0;
  for (const s of sayList) await say(s, `요청${++i}`).catch((e) => report.errors.push(`say ${s}: ${e.message}`));
  await phoneShots('요청뒤');
  try {
    const rep = await api('POST', '/api/verify', {});
    const tests = rep.browser?.testResults || [];
    step('✅ 전체 점검', { ok: rep.ok, tests: `${tests.filter((t) => t.ok).length}/${tests.length}`, failed: tests.filter((t) => !t.ok).map((t) => `${t.name}: ${String(t.error || '').slice(0, 160)}`), runtime: (rep.browser?.runtimeErrors || []).slice(0, 8) });
    await fs.writeFile(path.join(out, 'verify.json'), JSON.stringify(rep, null, 2));
  } catch (e) { report.errors.push(`verify: ${e.message}`); }
  try {
    await api('POST', '/api/export', { outputDir: path.join(out, 'dist'), fileName: 'app' });
    const files = await fs.readdir(path.join(out, 'dist')).catch(() => []);
    const html = files.find((f) => /\.html$/.test(f));
    if (html) await fs.copyFile(path.join(out, 'dist', html), path.join(out, 'app.html'));
    step('내보내기', { files });
  } catch (e) { report.errors.push(`export: ${e.message}`); }
} catch (e) {
  report.errors.push(`script: ${e.stack || e.message}`);
  await shot('error').catch(() => {});
} finally {
  report.aiCalls = relay?.calls?.length;
  report.minutes = Math.round((Date.now() - t0) / 60000);
  await save();
  if (relayDir) await fs.writeFile(path.join(relayDir, 'DONE'), '');
  await b.close();
  child.kill();
  relay?.server.close();
  log('끝', report.errors.length ? `오류 ${report.errors.length}` : '오류 없음');
  process.exit(0);
}
