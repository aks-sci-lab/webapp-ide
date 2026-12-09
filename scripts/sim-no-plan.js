// "계획 없는 초보" 시뮬레이션: 코딩 계획 없이 한 줄만 적고, 보이는 대로 눌러 가며 앱을 만들어 본다.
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
const RELEVANT = /블루투스|센서|실험|그래프|측정|기록|값|데이터|자료|학생|모둠/;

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
    if ((await aiItems()) <= seen) { trail.push({ ai: '(새 AI 답 없음)', live: (await p.locator('#plLiveLog').innerText().catch(() => '')).slice(-400) }); break; }
    seen = await aiItems();
    const ai = await lastAi();
    const opts = await p.locator('#plLiveLog .pl-item.ai').last().locator('.pl-opt-btn').allInnerTexts().catch(() => []);
    trail.push({ ai: ai.slice(0, 1200), options: opts.map((o) => o.replace(/\s+/g, ' ')) });
    if (!opts.length) break;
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


// ── 넣고 빼기 반복: 모듈(🧩 스킬 창 체크) · 레이아웃 영역(그리기→🗑) · 뼈대 부품(서랍→🗑 빼기) · 화면(＋ 화면→✕) · ↩ 되돌리기 ──
const projDir = async () => { const d = path.join(data, 'projects'); const names = await fs.readdir(d).catch(() => []); return path.join(d, names.find((n) => !n.startsWith('.')) || 'my-app'); };
async function previewErrors(tag) {
  const pg = await (await b.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Permissions policy|status of 4/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await pg.goto(`${base}/preview`, { waitUntil: 'networkidle' }).catch((e) => errs.push(e.message));
  await pg.waitForTimeout(1500);
  const visible = await pg.evaluate(() => ({ ble: Boolean(document.querySelector('[class*="ble"], [data-ble]')), timer: Boolean(document.querySelector('[class*="timer"]')), qr: Boolean(document.querySelector('[class*="qr"], canvas.qr')), text: document.body.innerText.slice(0, 200) })).catch(() => ({}));
  await pg.context().close();
  return { tag, errs: [...new Set(errs)], visible };
}
async function closeDialogs() { for (let k = 0; k < 3; k++) { if (!(await p.$('#dlg[open]'))) break; await p.click('#dlgOk').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300); } }
async function churn(rounds = 5) {
  const res = { modules: [], regions: [], parts: [], screens: [], undo: [] };
  await p.click('.gd-icon-btn[data-gd="close"]').catch(() => {});
  // 1) 모듈 켜고 끄기
  const order = ['bluetooth', 'timer', 'qr', 'bluetooth', 'timer'];
  for (let i = 0; i < rounds * 2; i++) {
    const id = order[i % order.length];
    await p.$eval('#btnSkills', (b) => b.click()) /* 쉬운 모드에선 ⋯ 더 보기 안에 숨은 버튼 */;
    await p.waitForSelector(`[data-skill="${id}"]`, { timeout: 10000 });
    const was = await p.locator(`[data-skill="${id}"]`).isChecked();
    await p.locator(`[data-skill="${id}"]`).click();
    await p.waitForTimeout(700);
    if (i === 0) await shot('반복_모듈창');
    await closeDialogs();
    const mods = (await api('GET', '/api/modules')).modules;
    const m = mods.find((x) => x.id === id);
    const pe = await previewErrors(`${id} ${was ? '끔' : '켬'}`);
    res.modules.push({ i, id, action: was ? '끔' : '켬', on: m.on, usedIn: m.usedIn, offButUsed: mods.filter((x) => !x.on && x.usedIn.length).map((x) => `${x.id}@${x.usedIn.join(',')}`), previewErrors: pe.errs, visible: pe.visible });
  }
  step('🔁 모듈 넣고 빼기', { list: res.modules });
  await save();
  // 2) 레이아웃: 영역 그리기 → 지우기 반복
  await p.locator('button', { hasText: '레이아웃' }).first().click();
  await p.waitForTimeout(1000);
  const layout0 = await api('GET', '/api/layout');
  const sc0 = (layout0.screens || [])[0];
  const first = sc0?.regions?.[0];
  const box = await p.locator('#canvas').boundingBox();
  if (first && box) {
    // 첫 영역을 위쪽 절반으로 줄여 빈 자리를 만든다 (손잡이 끌기)
    const h = p.locator(`#canvas [data-region-id="${first.id}"] [data-handle], #canvas [data-id="${first.id}"] [data-handle]`).first();
    const hb = await h.boundingBox().catch(() => null);
    if (hb) { await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down(); await p.mouse.move(hb.x, box.y + box.height * 0.5, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(800); }
    await shot('반복_영역줄임');
    for (let i = 0; i < rounds; i++) {
      const before = await api('GET', '/api/layout');
      const n0 = (before.screens[0].regions || []).length;
      await p.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.65); await p.mouse.down();
      await p.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.9, { steps: 10 }); await p.mouse.up();
      await p.waitForTimeout(1200);
      const mid = await api('GET', '/api/layout');
      const added = (mid.screens[0].regions || []).filter((r) => !before.screens[0].regions.some((x) => x.id === r.id));
      if (i === 0) await shot('반복_영역그림');
      let deleted = false;
      if (added[0]) {
        const del = p.locator(`#canvas [data-rcmd="delete"]`).last();
        await p.locator(`#canvas [data-region-id="${added[0].id}"], #canvas [data-id="${added[0].id}"]`).first().hover().catch(() => {});
        await del.click({ force: true }).catch(() => {});
        await p.waitForTimeout(400);
        if (await p.$('#dlg[open]')) { await p.click('#dlgOk'); deleted = true; }
        await p.waitForTimeout(1200);
      }
      const after = await api('GET', '/api/layout');
      const dirs = await fs.readdir(path.join(await projDir(), 'regions')).catch(() => []);
      res.regions.push({ i, before: n0, added: added.map((r) => r.id), deleted, after: (after.screens[0].regions || []).length, regionDirs: dirs.length, layoutIds: (after.screens || []).flatMap((s) => (s.regions || []).map((r) => r.id)) });
    }
  }
  const pe2 = await previewErrors('영역 반복 뒤');
  step('🔁 영역 그리고 지우기', { list: res.regions, preview: pe2 });
  await shot('반복_영역뒤');
  await save();
  // 3) 뼈대 부품 넣고 빼기 (첫 영역)
  if (first) {
    for (let i = 0; i < rounds; i++) {
      await p.locator(`#canvas [data-region-id="${first.id}"], #canvas [data-id="${first.id}"]`).first().click({ position: { x: 30, y: 12 } }).catch(() => {});
      if (!(await p.locator('[data-skkind="button"]').isVisible().catch(() => false))) await p.click('#btnSkDrawer').catch(() => {});
      const kind = ['button', 'input', 'list', 'chart', 'button'][i % 5];
      const n0 = ((await api('GET', '/api/layout')).screens[0].regions.find((r) => r.id === first.id)?.parts || []).length;
      await p.locator(`[data-skkind="${kind}"], [data-skkind="button"]`).first().click().catch((e) => res.parts.push({ i, err: e.message.slice(0, 120) }));
      await p.waitForTimeout(900);
      const mid = ((await api('GET', '/api/layout')).screens[0].regions.find((r) => r.id === first.id)?.parts || []);
      if (i === 0) await shot('반복_부품넣음');
      await p.locator(`#canvas [data-pk]`).last().click().catch(() => {});
      await p.waitForTimeout(500);
      await p.locator('[data-skact="del"]').first().click().catch(() => {});
      await p.waitForTimeout(900);
      const after = ((await api('GET', '/api/layout')).screens[0].regions.find((r) => r.id === first.id)?.parts || []);
      res.parts.push({ i, kind, before: n0, mid: mid.length, after: after.length });
      await p.keyboard.press('Escape').catch(() => {});
    }
    step('🔁 부품 넣고 빼기', { list: res.parts });
  }
  // 4) 화면 넣고 빼기
  for (let i = 0; i < Math.min(rounds, 3); i++) {
    const n0 = (await api('GET', '/api/layout')).screens.length;
    await p.click('#btnAddScreen');
    await p.waitForTimeout(500);
    if (await p.$('#dlg[open]')) { await p.fill('#promptBoxInput', `시험 화면 ${i + 1}`).catch(() => {}); await p.click('#dlgOk'); }
    await p.waitForTimeout(900);
    const n1 = (await api('GET', '/api/layout')).screens.length;
    await p.locator('[data-del-screen]').last().click().catch(() => {});
    await p.waitForTimeout(400);
    if (await p.$('#dlg[open]')) await p.click('#dlgOk');
    await p.waitForTimeout(900);
    res.screens.push({ i, before: n0, added: n1, after: (await api('GET', '/api/layout')).screens.length });
  }
  step('🔁 화면 넣고 빼기', { list: res.screens });
  // 5) ↩ 되돌리기 여러 번
  for (let i = 0; i < 4; i++) {
    const l0 = await api('GET', '/api/layout');
    await p.$eval('#btnQuickUndo', (b) => b.click()) /* 쉬운 모드에선 ⋯ 더 보기 안에 숨은 버튼 */.catch(() => {});
    await p.waitForTimeout(600);
    if (await p.$('#dlg[open]')) await p.click('#dlgOk');
    await p.waitForTimeout(1200);
    const l1 = await api('GET', '/api/layout');
    const ids = (l) => (l.screens || []).map((s) => `${s.title}[${(s.regions || []).map((r) => `${r.id}:${r.h}/${(r.parts || []).length}`).join(',')}]`).join(' ');
    res.undo.push({ i, before: ids(l0), after: ids(l1), toast: await p.locator('.toast').last().innerText().catch(() => '') });
  }
  const pe3 = await previewErrors('되돌리기 뒤');
  await shot('반복_되돌리기뒤');
  step('↩ 되돌리기 반복', { list: res.undo, preview: pe3 });
  await save();
  await p.locator('button', { hasText: '미리보기' }).first().click().catch(() => {});
}

try {
  await p.goto(base, { waitUntil: 'networkidle' });
  if (!resume) {
    await shot('처음화면');
    // ① 아래 입력창에 한 줄 그대로
    await say(oneLiner, '한줄_입력창');
    const built = await regionCount();
    step('① 결과', { regions: built });
    if (!(await p.$('.gd-root.on'))) await p.reload({ waitUntil: 'networkidle' });
    // ② 아직 아무것도 없으면 길잡이로
    if (!(await regionCount())) {
      if (!(await p.$('.gd-root.on'))) {
        if (!(await p.$('[data-start-kind="custom"]'))) await p.$eval('#btnGuide', (b) => b.click()) /* 쉬운 모드에선 ⋯ 더 보기 안에 숨은 버튼 */.catch(() => {});
        await p.click('[data-start-kind="custom"]');
        await p.fill('[data-gd-in="oneLiner"]', oneLiner);
        await shot('길잡이_한줄');
        await p.click('[data-gd="toQuestions"]');
      }
      await p.waitForSelector('.gd-q, .gd-mods', { timeout: LONG });
      const qs = [];
      for (let i = 0; i < 20 && !(await p.$('.gd-mods')); i++) {
        const q = (await p.locator('.gd-q').first().innerText().catch(() => '')).trim();
        const help = await p.locator('.gd-q-help').innerText().catch(() => '');
        const opts = await p.locator('.gd-chip:not(.dk)').evaluateAll((els) => els.map((e) => ({ id: e.dataset.opt, label: e.querySelector('.gd-chip-t')?.childNodes[0]?.textContent.trim(), sub: e.querySelector('small')?.textContent || '', on: e.classList.contains('on') })));
        if (i === 0) await shot('길잡이_첫질문');
        const many = Boolean(await p.$('[data-gd="next"]')) && /더하거나 빼/.test(help);
        const want = opts.filter((o) => RELEVANT.test(o.label));
        let picked;
        if (many) {
          for (const o of want) if (!o.on) await p.click(`.gd-chip[data-opt="${o.id}"]`);
          picked = await p.locator('.gd-chip.on:not(.dk) .gd-chip-t').evaluateAll((els) => els.map((e) => e.childNodes[0]?.textContent.trim()));
          await p.click('[data-gd="next"]:not([disabled])');
        } else {
          const o = opts.find((x) => x.on) || want[0] || opts[0];
          picked = [o.label];
          await p.click(`.gd-chip[data-opt="${o.id}"]`);
          await p.waitForTimeout(600);
        }
        qs.push({ q, help, options: opts.map((o) => `${o.label}${o.sub ? ` (${o.sub})` : ''}`), picked });
        await p.waitForTimeout(400);
      }
      step('길잡이 질문', { questions: qs });
      await p.waitForSelector('.gd-mods');
      const cards = await p.locator('.gd-mod').evaluateAll((els) => els.map((e) => `${e.classList.contains('on') ? '☑' : '☐'} ${e.dataset.mod}: ${e.innerText.replace(/\s+/g, ' ')}`));
      await shot('길잡이_넣을기능');
      // 초보는 블루투스가 꺼져 있으면 눈에 띄니 켠다 (적은 말에 있으니까)
      const bt = p.locator('.gd-mod[data-mod="bluetooth"]:not(.on)');
      const btWasOff = Boolean(await bt.count());
      if (btWasOff) await bt.click();
      step('넣을 기능', { cards, bluetoothRecommended: !btWasOff });
      await p.click('[data-gd="toDesign"]');
      await shot('길잡이_디자인');
      await p.click('[data-gd="toSpec"]');
      await p.waitForSelector('.gd-screens');
      await shot('길잡이_요청서');
      step('요청서', { screens: await p.locator('.gd-screen').evaluateAll((els) => els.map((e) => e.innerText.replace(/\n+/g, ' | ').slice(0, 500))), notes: await p.locator('.gd-note span').allTextContents() });
      await save();
      await p.click('[data-gd="build"]');
      await p.waitForTimeout(3000);
      await shot('만드는중');
      await p.waitForSelector('.gd-root.dock', { timeout: LONG * 3 });
      await p.waitForTimeout(2000);
      const layout = await api('GET', '/api/layout');
      const v0 = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries || [];
      await shot('만들기끝');
      step('만들기 끝', { screens: (layout.screens || []).map((s) => `${s.title}: ${(s.regions || []).map((r) => `${r.id}(${r.title})`).join(', ')}`), verify: v0.map((e) => e.summary), modules: (await api('GET', '/api/modules')).modules.filter((m) => m.on).map((m) => `${m.id}→${m.usedIn.join(',') || '어디에도 안 씀'}`) });
      await p.click('.gd-icon-btn[data-gd="close"]').catch(() => {});
      // 만든 화면 하나하나 보기
      const screens = layout.screens || [];
      for (const sc of screens) {
        await p.click(`[data-preview-screen="${sc.id}"]`).catch(() => {});
        await p.waitForTimeout(1200);
        await shot(`화면_${sc.title}`);
      }
      await save();
      await phoneShots('만든직후');
    }
  }
  // ③ 초보의 반응
  let i = 0;
  for (const s of sayList) await say(s, `반응${++i}`).catch((e) => report.errors.push(`say ${s}: ${e.message}`));
  if (has('--churn')) await churn(Number(arg('--rounds') || 5)).catch((e) => report.errors.push(`churn: ${e.stack}`));
  if (sayList.length || has('--churn')) {
    await phoneShots('반응뒤');
    try {
      const rep = await api('POST', '/api/verify', {});
      const tests = rep.browser?.testResults || [];
      step('✅ 전체 점검', { ok: rep.ok, tests: `${tests.filter((t) => t.ok).length}/${tests.length}`, failed: tests.filter((t) => !t.ok).map((t) => `${t.name}: ${String(t.error || '').slice(0, 160)}`), runtime: (rep.browser?.runtimeErrors || []).slice(0, 8), checklist: (rep.checklist || []).filter((c) => c.status !== 'ok' && c.status !== 'pass').slice(0, 15) });
      await fs.writeFile(path.join(out, 'verify.json'), JSON.stringify(rep, null, 2));
    } catch (e) { report.errors.push(`verify: ${e.message}`); }
    try {
      await api('POST', '/api/export', { outputDir: path.join(out, 'dist'), fileName: 'bluetooth-lab' });
      const files = await fs.readdir(path.join(out, 'dist')).catch(() => []);
      const html = files.find((f) => /\.html$/.test(f));
      if (html) await fs.copyFile(path.join(out, 'dist', html), path.join(out, 'app.html'));
      step('내보내기', { files });
    } catch (e) { report.errors.push(`export: ${e.message}`); }
  }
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
