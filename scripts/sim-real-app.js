// 진짜 AI 로 앱 하나를 제작기 화면에서 처음부터 끝까지 만들어 본다 (학교 밖 앱 검증용).
//   🧭 길잡이(직접 적기) → 넣을 기능 → 디자인 → 요청서 → 만들기 → 🎨 디자인 토큰 → ⭐ 공통 부품 + 코드에 반영
//   → 💬 대화로 기능 고치기 → 🗺 기능 지도에서 고치기 → ✅ 전체 점검 → 🛡 보안 점검 → 내보내기
//   키가 있으면:   ANTHROPIC_API_KEY=… node scripts/sim-real-app.js --config app.json --out <폴더>
//   키가 없으면:   node scripts/sim-real-app.js --config app.json --out <폴더> --relay <폴더>
//                  (다른 AI 세션이 node scripts/ai-relay.js next <relay> 로 답함)
// config: { name, oneLiner, prefer: [정규식 글자...], modulesOn: [], modulesOff: [], mood, nav,
//           chat: "대화로 고칠 말", mapFix: "지도에서 고칠 말", mapReason: "쓰기 어려워요", component: { name, add: "더할 버튼 이름" } }
// 결과: <out>/report.json, <out>/*.png, <out>/app.html (내보낸 앱)
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAi } from './ai-relay.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const cfg = JSON.parse(await fs.readFile(path.resolve(arg('--config')), 'utf8'));
const out = path.resolve(arg('--out') || `sim-${cfg.name || 'app'}`);
const relayDir = arg('--relay') ? path.resolve(arg('--relay')) : '';
const model = arg('--model') || 'claude-sonnet-5-5';
const PW = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = await import(PW.endsWith('.mjs') || PW.includes('/') ? path.join(PW, 'index.mjs') : PW);

const t0 = Date.now();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const report = { app: cfg.name, steps: [], errors: [] };
const step = (name, data = {}) => { report.steps.push({ name, min: Math.round((Date.now() - t0) / 6000) / 10, ...data }); log('▶', name, JSON.stringify(data).slice(0, 400)); };

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });
// --mock: 스크립트 자체를 고칠 때만 쓰는 모의 AI (검증 결과로 쓰지 않음)
const mock = process.argv.includes('--mock') ? await (await import('../test/fixtures/guide-mock-ai.js')).startGuideMockAi({ jargonFirst: false }) : null;
const relay = relayDir ? await relayAi(relayDir, { model }) : mock ? { url: mock.url, calls: mock.calls, server: mock.server } : null;
if (!relay && !process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY 가 없습니다. --relay <폴더> 로 다른 AI 세션이 답하게 하세요.');
const port = 5300 + Math.floor(Math.random() * 600);
const data = path.join(out, 'data');
const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: ROOT, env: { ...process.env, PROJECTS_DIR: path.join(data, 'projects'), LOGS_DIR: path.join(data, 'logs'), SETTINGS_PATH: path.join(data, 'settings.json') }, stdio: ['ignore', 'ignore', 'inherit'] });
const base = `http://127.0.0.1:${port}`;
const api = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${p} → ${r.status}: ${t.slice(0, 300)}`); try { return JSON.parse(t); } catch { return t; } };
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
await api('PUT', '/api/settings', relay
  ? { provider: 'local', localUrl: relay.url, localKey: 'relay', localModel: model }
  : { provider: 'anthropic', model });

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.on('pageerror', (e) => report.errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/status of 400/.test(m.text())) report.errors.push(`console: ${m.text().slice(0, 300)}`); });
const shot = async (n) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, `${n}.png`) }); };
const LONG = 60 * 60 * 1000;
const liveText = () => p.locator('#plLiveLog').innerText().catch(() => '');
const verifyCount = async () => (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries?.length || 0;
const prefer = (cfg.prefer || []).map((s) => new RegExp(s));
const flat = (layout) => (layout.screens || [{ id: 'main', regions: layout.regions || [] }]).flatMap((sc) => (sc.regions || []).map((r) => ({ screen: sc, region: r })));

// 대화창에 보내고, 계획이 나오면 실행해서 점검까지 기다린다.
// 이번 답에 새로 나온 버튼만 본다 (예전 답의 "이 계획대로 실행"을 다시 누르지 않게). AI 가 되물으면 첫 보기를 골라 한 번 더 간다.
async function chatAndRun(text, label, depth = 0) {
  const before = await verifyCount();
  const optsBefore = await p.locator('[data-pl-opt]').count();
  if (text) {
    await p.fill('#previewPromptInput', text);
    await p.press('#previewPromptInput', 'Enter');
    await p.waitForTimeout(800);
    // 막연한 요청 팝업이 뜨면 첫 보기를 고른다
    if (await p.$('.gd-pop-card')) { report.steps.push({ name: `${label}: 막연한 요청 팝업`, text: await p.locator('.gd-pop-card').innerText() }); await p.locator('.gd-pop-opt').first().click(); }
  }
  await p.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled, null, { timeout: LONG });
  await p.waitForTimeout(1500);
  const live = (await liveText()).slice(-1500);
  const fresh = p.locator('[data-pl-opt]');
  const n = await fresh.count();
  const newOpts = [];
  for (let i = optsBefore; i < n; i++) newOpts.push({ i, text: (await fresh.nth(i).innerText()).replace(/\s+/g, ' ').trim() });
  const run = newOpts.find((o) => /이 계획대로 실행|네, 그대로 실행/.test(o.text));
  let ran = false;
  let picked = '';
  if (run) {
    await fresh.nth(run.i).click();
    ran = true;
    picked = run.text;
  } else if (newOpts.length && depth < 1) {
    const first = newOpts.find((o) => !/하지 않기|취소/.test(o.text)) || newOpts[0];
    step(`${label} (되물음 → "${first.text.slice(0, 40)}" 고름)`, { request: text, options: newOpts.map((o) => o.text.slice(0, 80)), live: live.slice(-500) });
    await fresh.nth(first.i).click();
    await p.waitForTimeout(800);
    return chatAndRun('', `${label} ↳`, depth + 1);
  }
  if (ran) {
    await p.waitForTimeout(1500);
    for (let t = 0; t < 360; t++) {
      if ((await verifyCount()) > before) break;
      if (!(await p.locator('#btnPreviewPromptRun[disabled]').count()) && t > 3 && !/실행 중|수정 실행/.test((await liveText()).slice(-200))) { if ((await verifyCount()) > before) break; }
      await p.waitForTimeout(10000);
    }
  }
  const v = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries || [];
  step(label, { request: text, plan: ran, picked: picked.slice(0, 60), newOptions: newOpts.map((o) => o.text.slice(0, 60)), live: live.slice(-700), verify: v.length > before ? v.at(-1)?.summary : '(점검 없음)' });
}

try {
  await p.goto(base, { waitUntil: 'networkidle' });
  // ── 1) 🧭 길잡이: 직접 적기 ──
  const kinds = await p.locator('[data-start-kind]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  step('시작 카드', { kinds });
  await p.click('[data-start-kind="custom"]');
  await p.fill('[data-gd-in="oneLiner"]', cfg.oneLiner);
  await p.click('[data-gd="toQuestions"]');
  await p.waitForSelector('.gd-q, .gd-mods', { timeout: LONG });
  const qs = [];
  for (let i = 0; i < 20 && !(await p.$('.gd-mods')); i++) {
    const q = (await p.locator('.gd-q').first().innerText().catch(() => '')).trim();
    const opts = await p.locator('.gd-chip:not(.dk)').evaluateAll((els) => els.map((e) => ({ id: e.dataset.opt, label: e.querySelector('.gd-chip-t')?.childNodes[0]?.textContent.trim(), on: e.classList.contains('on') })));
    const many = Boolean(await p.$('[data-gd="next"]')) && /더하거나 빼/.test(await p.locator('.gd-q-help').innerText().catch(() => ''));
    const want = opts.filter((o) => prefer.some((re) => re.test(`${q}|${o.label}`)));
    const picked = [];
    if (many) {
      for (const o of want) if (!o.on) await p.click(`.gd-chip[data-opt="${o.id}"]`);
      picked.push(...await p.locator('.gd-chip.on:not(.dk) .gd-chip-t').evaluateAll((els) => els.map((e) => e.childNodes[0]?.textContent.trim())));
      await p.click('[data-gd="next"]:not([disabled])');
    } else {
      const o = want[0] || opts.find((x) => x.on) || opts[0];
      picked.push(o.label);
      await p.click(`.gd-chip[data-opt="${o.id}"]`); // 하나 고르기는 0.22초 뒤 저절로 다음 질문으로
      await p.waitForTimeout(600);
    }
    qs.push({ q, options: opts.map((o) => o.label), picked: [...new Set(picked)] });
    await p.waitForTimeout(400);
  }
  step('길잡이 질문', { questions: qs });
  await shot('01-questions-done');
  // ── 2) 넣을 기능 ──
  await p.waitForSelector('.gd-mods');
  const rec = await p.locator('.gd-mod.on').evaluateAll((els) => els.map((e) => e.dataset.mod));
  for (const id of cfg.modulesOn || []) if (!rec.includes(id)) await p.click(`.gd-mod[data-mod="${id}"]`);
  for (const id of cfg.modulesOff || []) if (rec.includes(id)) await p.click(`.gd-mod[data-mod="${id}"]`);
  const modTexts = await p.locator('.gd-mod').evaluateAll((els) => els.map((e) => `${e.dataset.mod}: ${e.querySelector('small')?.textContent || ''}`));
  step('넣을 기능', { recommended: rec, picked: await p.locator('.gd-mod.on').evaluateAll((els) => els.map((e) => e.dataset.mod)), cards: modTexts });
  await shot('02-modules');
  // ── 3) 디자인 ──
  await p.click('[data-gd="toDesign"]');
  if (cfg.mood) await p.click(`[data-design="mood:${cfg.mood}"]`).catch(() => {});
  if (cfg.nav) await p.click(`[data-design="nav:${cfg.nav}"]`).catch(() => {});
  await shot('03-design');
  await p.click('[data-gd="toSpec"]');
  await p.waitForSelector('.gd-screens');
  const spec = await api('GET', '/api/guide').catch(() => ({}));
  step('요청서', { screens: await p.locator('.gd-screen').evaluateAll((els) => els.map((e) => e.innerText.replace(/\n+/g, ' | ').slice(0, 400))), notes: await p.locator('.gd-note span').allTextContents(), title: spec?.spec?.title });
  await shot('04-spec');
  // ── 4) 만들기 ──
  await p.click('[data-gd="build"]');
  await p.waitForSelector('.gd-root.dock', { timeout: LONG * 3 });
  await p.waitForTimeout(2000);
  let layout = await api('GET', '/api/layout');
  const v0 = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries || [];
  step('만들기 끝', { name: layout.name, screens: (layout.screens || []).map((s) => `${s.title}: ${(s.regions || []).map((r) => r.id).join(',')}`), verify: v0.map((e) => e.summary) });
  await shot('05-built');
  await p.click('.gd-icon-btn[data-gd="close"]').catch(() => {});
  const mods = await api('GET', '/api/modules');
  step('모듈 상태', { on: mods.modules.filter((m) => m.on).map((m) => `${m.id}→${m.usedIn.join(',') || '-'}`) });

  // ── 5) 🎨 디자인 토큰 창: 강조 색 바꾸고 색 모으기 ──
  try {
    await p.click('#btnDesign');
    await p.waitForSelector('.ds-moods', { timeout: 20000 });
    const before = await api('GET', '/api/shared/css');
    await shot('06-design-open');
    const loose = (await p.locator('.ds-tip').innerText().catch(() => '')).match(/(\d+)군데/)?.[1] || '0';
    await p.locator('[data-quick]').nth(cfg.swatch ?? 2).click();
    await p.waitForTimeout(800);
    let unified = '';
    const unify = p.locator('[data-ds="unify"]:not([disabled])');
    if (await unify.count()) {
      await unify.click();
      await p.waitForTimeout(800);
      // 확인 창이 뜨면 확인
      const ok = p.locator('.ide-confirm .primary, .confirm-ok, [data-confirm="ok"]').first();
      if (await ok.count()) await ok.click().catch(() => {});
      await p.waitForTimeout(3000);
      unified = await p.locator('.ds-tip').innerText().catch(() => '');
    }
    await shot('07-design-after');
    await p.click('[data-ds="close"] >> nth=-1').catch(() => {});
    const after = await api('GET', '/api/shared/css');
    const primary = (c) => [...String(c?.content ?? c?.css ?? c).matchAll(/--primary:\s*([^;]+);/g)].map((m) => m[1].trim());
    step('🎨 디자인 토큰', { hardcodedBefore: Number(loose), primaryBefore: primary(before), primaryAfter: primary(after), afterUnify: unified.slice(0, 300) });
  } catch (e) { report.errors.push(`design: ${e.message}`); }

  // ── 6) ⭐ 공통 부품: 첫 화면 머리글 부품을 공통 부품으로 → 모든 화면 머리글에 쓰기 → 원본에 버튼 더하기 → 코드에 반영 ──
  try {
    layout = await api('GET', '/api/layout');
    const leaves = flat(layout);
    const isHead = (r) => (r.parts || []).some((x) => x.t === 'appbar' || x.t === 'title') || /header|head|top/.test(r.id);
    const heads = (layout.screens || []).map((sc) => (sc.regions || []).filter((r) => isHead(r)).sort((a, b) => a.y - b.y)[0]).filter(Boolean);
    step('⭐ 머리글 후보', { heads: heads.map((r) => `${r.id}: ${JSON.stringify(r.parts || []).slice(0, 160)}`), allParts: leaves.map(({ region: r }) => `${r.id}:${(r.parts || []).map((x) => x.t).join('+') || '-'}`) });
    if (heads.length >= 2 && (heads[0].parts || []).length) {
      const cid = `c${Math.random().toString(36).slice(2, 8)}`;
      const parts = heads[0].parts.filter((x) => x.t !== 'use').map((x) => ({ ...x, k: x.k || Math.random().toString(36).slice(2, 9), src: 'me' }));
      const add = cfg.component?.add || '🔔 알림';
      const bar = parts.find((x) => x.t === 'appbar' || x.t === 'title');
      if (bar?.t === 'appbar') bar.items = [...(bar.items || []), add];
      else if (bar) bar.actions = [...(bar.actions || []), add];
      else parts.push({ t: 'buttons', items: [add], k: 'addbtn', src: 'me' });
      layout.components = [...(layout.components || []), { id: cid, name: cfg.component?.name || '머리글', parts, rev: 2 }];
      for (const r of heads) { r.parts = [{ t: 'use', ref: cid, k: Math.random().toString(36).slice(2, 9), src: 'me' }]; r.cmpBuilt = { [cid]: 1 }; }
      await api('PUT', '/api/layout', layout);
      const req = `⭐ 공통 부품 "${cfg.component?.name || '머리글'}"(class="cmp-${cid}")의 원본 모양이 바뀌었습니다. 화면 뼈대의 ⭐ 설계도대로 이 부품 부분만 새 모양으로 고치고, 다른 부분의 기능·글자·자료 처리는 그대로 두세요.`;
      const results = [];
      for (const r of heads) {
        const res = await fetch(`${base}/api/regions/${encodeURIComponent(r.id)}/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: req, review: false }) });
        const lines = (await res.text()).trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return {}; } });
        const done = lines.find((l) => l.type === 'done');
        const files = done?.files || {};
        results.push({ id: r.id, ok: Boolean(done), error: lines.find((l) => l.type === 'error')?.message, hasClass: String(files.html || '').includes(`cmp-${cid}`), hasButton: String(files.html || '').includes(add.replace(/^\S+\s/, '')) });
      }
      // 편집기가 성공 때 적는 cmpBuilt 를 같은 규칙으로 적는다
      layout = await api('GET', '/api/layout');
      for (const { region: r } of flat(layout)) if (results.find((x) => x.id === r.id && x.ok)) r.cmpBuilt = { ...(r.cmpBuilt || {}), [cid]: 2 };
      await api('PUT', '/api/layout', layout);
      step('⭐ 공통 부품 코드에 반영', { component: cid, results });
      await p.reload({ waitUntil: 'networkidle' });
      await shot('08-component');
    } else step('⭐ 공통 부품 건너뜀', { reason: '머리글 영역이 2곳 이상 없거나 부품이 없음' });
  } catch (e) { report.errors.push(`component: ${e.message}`); }

  // ── 7) 💬 대화로 기능 고치기 (이 분야에 맞는 요청) ──
  if (cfg.chat) await chatAndRun(cfg.chat, '💬 대화로 고치기').catch((e) => report.errors.push(`chat: ${e.message}`));
  await shot('09-after-chat');

  // ── 8) 🗺 기능 지도에서 고치기 ──
  try {
    await p.$eval('#btnFeatureMap', (b) => b.click()) /* 쉬운 모드에선 ⋯ 더 보기 안에 숨은 버튼 */;
    await p.waitForSelector('.fm-card', { timeout: 60000 });
    const map = await api('GET', '/api/feature-map');
    step('기능 지도', { regions: Object.keys(map.regions).length, edges: map.edges.map((e) => `${e.from}→${e.to} ${e.kind}:${e.name}`).slice(0, 40), unmatched: (map.unmatched || []).map((u) => u.text) });
    const deg = (id) => map.edges.filter((e) => e.from === id || e.to === id).length;
    const target = cfg.mapTarget && map.regions[cfg.mapTarget] ? cfg.mapTarget : Object.keys(map.regions).sort((x, y) => deg(y) - deg(x))[0];
    await p.click(`.fm-card[data-fm-region="${target}"] header`);
    await shot('10-map');
    const before = await verifyCount();
    await p.click('[data-fm="fix"]');
    await p.waitForSelector('.gd-pop-card');
    await p.fill('.gd-pop-input', cfg.mapFix || '버튼을 더 크게');
    await p.locator('.gd-pop-opt', { hasText: cfg.mapReason || '쓰기 어려워요' }).first().click({ timeout: 5000 }).catch(() => p.locator('.gd-pop-opt').first().click());
    await p.waitForFunction(() => !document.querySelector('#btnPreviewPromptRun')?.disabled, null, { timeout: LONG });
    await p.waitForTimeout(1500);
    const runBtn = p.getByText(/이 계획대로 실행/).last();
    if (await runBtn.count()) {
      await runBtn.click();
      for (let t = 0; t < 360; t++) { if ((await verifyCount()) > before) break; await p.waitForTimeout(10000); }
    }
    const v = (await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }))).entries || [];
    step('🗺 지도에서 고치기', { target, request: cfg.mapFix, verify: v.length > before ? v.at(-1)?.summary : '(점검 없음)', live: (await liveText()).slice(-600) });
    await shot('11-after-map');
    await p.keyboard.press('Escape').catch(() => {});
  } catch (e) { report.errors.push(`map: ${e.message}`); }

  // ── 8.5) 넣고 빼기 반복 (config.churn): 대화·모듈 고치기·AI 배치·뼈대 부품 넣기/빼기 ──
  //   { chat: "말" } | { moduleEdit: "id", request: "말" } | { aiLayout: "말" } | { skeleton: true } | { partAdd: {t:..}, region?: "id" } | { partRemove: true, region?: "id" }
  for (const [i, c] of (cfg.churn || []).entries()) {
    const label = `🔁 ${i + 1}`;
    try {
      if (c.chat) { await chatAndRun(c.chat, `${label} 대화: ${c.chat}`); await shot(`13-churn-${i + 1}`); continue; }
      if (c.moduleEdit) {
        const r = await api('POST', `/api/modules/${encodeURIComponent(c.moduleEdit)}/edit`, { request: c.request }).catch((e) => ({ error: e.message }));
        step(`${label} 모듈 고치기 ${c.moduleEdit}`, { request: c.request, result: JSON.stringify(r).slice(0, 600) });
        continue;
      }
      layout = await api('GET', '/api/layout');
      const leaves = flat(layout);
      if (c.aiLayout) {
        const sc = (layout.screens || [])[c.screen || 0];
        const r = await api('POST', '/api/layout/ai-adjust', { instruction: c.aiLayout, screenId: sc?.id || '' }).catch((e) => ({ error: e.message }));
        const after = await api('GET', '/api/layout');
        const regs = flat(after).filter((x) => !sc || x.screen.id === sc.id).map(({ region: g }) => `${g.id}@${g.x},${g.y},${g.w}x${g.h}`);
        // 겹침·밖으로 나감 검사
        const boxes = flat(after).filter((x) => !sc || x.screen.id === sc.id).map(({ region: g, screen }) => ({ ...g, cols: screen.grid?.cols || after.grid?.cols || 12 }));
        const overlap = [];
        for (const a of boxes) for (const bb of boxes) if (a.id < bb.id && a.x < bb.x + bb.w && bb.x < a.x + a.w && a.y < bb.y + bb.h && bb.y < a.y + a.h) overlap.push(`${a.id}×${bb.id}`);
        const outside = boxes.filter((g) => g.x + g.w > g.cols || g.x < 0 || g.w < 1 || g.h < 1).map((g) => g.id);
        step(`${label} AI 배치: ${c.aiLayout}`, { error: r.error, summary: r.summary, regions: regs, overlap, outside });
        await p.reload({ waitUntil: 'networkidle' });
        await shot(`13-churn-${i + 1}`);
        continue;
      }
      const target = (c.region && leaves.find((x) => x.region.id === c.region)) || leaves[(i * 3) % leaves.length];
      const r = target.region;
      if (c.skeleton) {
        const res = await api('POST', `/api/regions/${encodeURIComponent(r.id)}/skeleton`, {}).catch((e) => ({ error: e.message }));
        step(`${label} 뼈대 제안 ${r.id}`, { source: res.source, warn: res.warn, error: res.error, parts: JSON.stringify(res.parts || []).slice(0, 400) });
        continue;
      }
      const before = JSON.stringify(r.parts || []);
      if (c.partAdd) r.parts = [...(r.parts || []), { ...c.partAdd, k: Math.random().toString(36).slice(2, 9), src: 'me' }];
      if (c.partRemove) r.parts = (r.parts || []).slice(0, -1);
      await api('PUT', '/api/layout', layout);
      const req = c.partAdd
        ? `화면 뼈대에 부품을 더했습니다: ${JSON.stringify(c.partAdd)}. 뼈대대로 이 부품을 영역에 넣고, 다른 기능·자료 처리는 그대로 두세요.`
        : `화면 뼈대에서 마지막 부품(${JSON.stringify((JSON.parse(before).at(-1)) || {})})을 뺐습니다. 그 부품을 영역에서 없애고, 다른 기능·자료 처리는 그대로 두세요.`;
      const res = await fetch(`${base}/api/regions/${encodeURIComponent(r.id)}/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: req, review: false }) });
      const lines = (await res.text()).trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return {}; } });
      const done = lines.find((l) => l.type === 'done');
      step(`${label} 부품 ${c.partAdd ? '넣기' : '빼기'} ${r.id}`, { request: req, ok: Boolean(done), error: lines.find((l) => l.type === 'error')?.message, warn: lines.filter((l) => /warn|retry|heal/.test(l.type || '')).map((l) => l.message || l.text).slice(0, 5), htmlLen: String(done?.files?.html || '').length });
      await p.reload({ waitUntil: 'networkidle' });
      await shot(`13-churn-${i + 1}`);
    } catch (e) { report.errors.push(`churn ${i + 1}: ${e.message}`); }
  }

  // ── 9) ✅ 전체 점검 (AI 테스트 + 직접 조작 + 화면 크기) ──
  try {
    const rep = await api('POST', '/api/verify', {});
    const tests = rep.browser?.testResults || [];
    const ex = rep.explore || rep.browser?.explore || {};
    const vp = rep.viewports || rep.browser?.viewports || {};
    step('✅ 전체 점검', {
      ok: rep.ok,
      tests: `${tests.filter((t) => t.ok).length}/${tests.length}`,
      failedTests: tests.filter((t) => !t.ok).map((t) => `${t.name}: ${String(t.error || '').slice(0, 160)}`),
      syntax: rep.syntaxErrors, connection: (rep.connectionIssues || []).map((c) => c.message || c).slice(0, 10),
      runtime: (rep.browser?.runtimeErrors || []).slice(0, 8),
      checklist: (rep.checklist || []).filter((c) => c.status !== 'ok' && c.status !== 'pass').slice(0, 15),
      explore: JSON.stringify(ex.summary || ex.problems || ex.issues || ex).slice(0, 2500),
      viewports: JSON.stringify(vp.summary || vp.problems || vp).slice(0, 1200),
    });
    await fs.writeFile(path.join(out, 'verify.json'), JSON.stringify(rep, null, 2));
  } catch (e) { report.errors.push(`verify: ${e.message}`); }

  // ── 10) 🛡 보안 점검 ──
  try {
    const sec = await api('GET', '/api/security-check?built=1');
    await fs.writeFile(path.join(out, 'security.json'), JSON.stringify(sec, null, 2));
    const f = sec.findings || [];
    step('🛡 보안 점검', { counts: sec.counts || sec.summary, findings: f.map((x) => `${x.level || x.severity}: ${x.title || x.id} @${x.region || x.where || ''}`).slice(0, 20) });
  } catch (e) { report.errors.push(`security: ${e.message}`); }

  // ── 11) 내보내기 ──
  try {
    const ex = await api('POST', '/api/export', { outputDir: path.join(out, 'dist'), fileName: cfg.name || 'app' });
    const files = await fs.readdir(path.join(out, 'dist')).catch(() => []);
    const html = files.find((f) => /\.html$/.test(f));
    if (html) await fs.copyFile(path.join(out, 'dist', html), path.join(out, 'app.html'));
    step('내보내기', { files, security: ex?.security?.counts || ex?.security?.summary });
  } catch (e) { report.errors.push(`export: ${e.message}`); }
  // 미리보기 화면 몇 장
  try {
    await p.goto(`${base}/preview`, { waitUntil: 'networkidle' });
    await shot('12-preview');
    // 휴대폰 너비에서도 한 장씩 (화면 크기 점검에 휴대폰이 없어서 눈으로 본다)
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${base}/preview`, { waitUntil: 'networkidle' });
    const scr = ((await api('GET', '/api/layout')).screens || []).map((x) => x.id);
    for (const [i, id] of (scr.length ? scr : ['']).entries()) {
      if (id) await p.evaluate((sid) => window.app?.navigate?.(sid), id).catch(() => {});
      await shot(`14-phone-${i + 1}`);
    }
  } catch {}
} catch (e) {
  report.errors.push(`script: ${e.message}`);
  await shot('error').catch(() => {});
} finally {
  report.aiCalls = relay?.calls || [];
  report.minutes = Math.round((Date.now() - t0) / 60000);
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  if (relayDir) await fs.writeFile(path.join(relayDir, 'DONE'), '');
  await b.close();
  child.kill();
  relay?.server.close();
  log('끝', report.errors.length ? `오류 ${report.errors.length}` : '오류 없음');
  process.exit(0);
}
