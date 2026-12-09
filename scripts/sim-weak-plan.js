// 약한 계획 + 강한 실행 시뮬레이션: 계획(설계) 단계 AI 호출과 실행(코드) 단계 호출을 다른 폴더로 나눠
// 서로 다른 모델이 답하게 하고, 막연한 한 줄 요청 → 자동 배치 → 앱 만들기 → 모듈·칸 넣고 빼기를 화면에서 끝까지 눌러 본다.
//   node scripts/sim-weak-plan.js --out <폴더> --relay <폴더> --app bt|club
//   답하는 쪽: node scripts/ai-relay.js next <relay>/plan  (계획 모델)   node scripts/ai-relay.js next <relay>/exec  (실행 모델)
// 결과: <out>/report.json, <out>/*.png, <out>/final/ (최종 코드·배치)
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAi, routePlanExec } from './ai-relay.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const out = path.resolve(arg('--out') || 'sim-weak-plan-out');
const relayDir = path.resolve(arg('--relay') || 'sim-weak-plan-relay');
const appKind = arg('--app') || 'bt';
const PW = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = await import(PW.includes('/') ? path.join(PW, 'index.mjs') : PW);

// 앱마다: 막연한 첫 요청, 그다음 초보 사용자가 이어서 하는 말 (모듈·칸 넣고 빼기를 여러 번)
const SCENARIOS = {
  bt: {
    request: '블루투스 모듈을 이용한 실험용 웹앱 제작',
    followups: [
      { say: 'AI 채팅 기능도 넣어서 실험 결과를 AI한테 물어볼 수 있게 해줘', kind: 'module-add' },
      { say: '블루투스 기능은 이제 빼줘', kind: 'module-remove' },
      { say: '아니다, 블루투스 다시 넣어줘. 센서 연결이 꼭 필요해', kind: 'module-readd' },
      { say: '측정값이 시간에 따라 바뀌는 그래프를 보여주는 칸을 하나 새로 추가해줘', kind: 'region-add' },
      { say: (L) => `${L.lastTitle} 칸은 필요 없으니 지워줘`, kind: 'region-remove' },
      { say: '휴대폰에서는 블루투스 연결 칸을 맨 위로 올려줘', kind: 'phone-layout', view: 'design', device: 'mobile' },
      { say: '측정 기록을 CSV 파일로 내려받는 버튼을 넣어줘', kind: 'feature' },
    ],
  },
  club: {
    request: '동아리 회비 관리 앱 만들어줘',
    followups: [
      { say: '회원마다 출석도 체크할 수 있게 해줘', kind: 'feature' },
      { say: '타이머 기능도 넣어줘. 모임 시간 재게', kind: 'module-add' },
      { say: '타이머는 빼줘', kind: 'module-remove' },
      { say: '회비 사용 내역(영수증)을 적는 칸을 따로 하나 추가해줘', kind: 'region-add' },
      { say: (L) => `${L.lastTitle} 칸은 지워줘`, kind: 'region-remove' },
      { say: '휴대폰에서는 회원 목록을 맨 위로 올려줘', kind: 'phone-layout', view: 'design', device: 'mobile' },
      { say: '안 낸 사람한테 보낼 문자 내용을 복사하는 버튼을 넣어줘', kind: 'feature' },
    ],
  },
};
const sc = SCENARIOS[appKind];
if (!sc) throw new Error(`모르는 --app ${appKind}`);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const report = { app: appKind, request: sc.request, steps: [], errors: [] };
const step = (name, data = {}) => { report.steps.push({ name, at: new Date().toISOString(), ...data }); log('▶', name, JSON.stringify(data).slice(0, 500)); };

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });
// --mock: 스크립트 자체 점검용 (모의 AI)
const relay = process.argv.includes('--mock')
  ? await (await import('../test/fixtures/guide-mock-ai.js')).startGuideMockAi({ jargonFirst: false }).then((m) => ({ ...m, calls: m.calls }))
  : await relayAi(relayDir, { model: 'relay-model', route: routePlanExec, waitMs: 90 * 60 * 1000 });
const port = 5000 + Math.floor(Math.random() * 200) * 2;
const data = path.join(out, 'data');
const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: ROOT, env: { ...process.env, PREVIEW_PORT: String(port + 1), PROJECTS_DIR: path.join(data, 'projects'), LOGS_DIR: path.join(data, 'logs'), SETTINGS_PATH: path.join(data, 'settings.json') }, stdio: ['ignore', 'ignore', 'inherit'] });
const base = `http://127.0.0.1:${port}`;
const api = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${m} ${p} → ${r.status}: ${t.slice(0, 300)}`); return JSON.parse(t); };
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
await api('PUT', '/api/settings', { provider: 'local', localUrl: relay.url, localKey: 'relay', localModel: 'relay-model' });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
p.on('pageerror', (e) => report.errors.push(`page: ${e.message}`));
p.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d|Failed to load resource/.test(m.text())) report.errors.push(`console: ${m.text().slice(0, 300)}`); });
let shotN = 0;
const shot = async (n, page = p) => { await page.waitForTimeout(800); await page.screenshot({ path: path.join(out, `${String(++shotN).padStart(2, '0')}_${n}.png`) }); };
const LONG = 90 * 60 * 1000;
const liveText = () => p.locator('#plLiveLog').innerText().catch(() => '');
const idle = async () => {
  await p.waitForFunction(() => {
    const badge = document.querySelector('#plStateBadge')?.textContent || '';
    const btn = document.querySelector('#btnPreviewPromptRun');
    return /대기 중/.test(badge) && btn && !btn.disabled;
  }, null, { timeout: LONG, polling: 1000 });
  await p.waitForTimeout(1500);
};
const layoutNow = async () => {
  const l = await api('GET', '/api/layout');
  const screens = l.screens?.length ? l.screens : [{ id: 'main', title: '메인', regions: l.regions, breakpoints: l.breakpoints }];
  return screens.map((s) => ({ id: s.id, title: s.title, regions: (s.regions || []).map((r) => ({ id: r.id, title: r.title, x: r.x, y: r.y, w: r.w, h: r.h })) }));
};
const lastAiItem = () => p.evaluate(() => {
  const items = [...document.querySelectorAll('#plLiveLog .pl-item.ai')];
  const it = items.at(-1);
  if (!it) return null;
  // 대화 기록은 50개까지만 보여서 개수로는 새 답을 못 알아본다 → 시각+글로 구분
  return { n: items.length, key: (it.querySelector('time')?.textContent || '') + (it.querySelector('.pl-ai-text')?.textContent || '').slice(0, 200), head: it.querySelector('b')?.textContent || '', text: it.querySelector('.pl-ai-text')?.textContent || '', opts: [...it.querySelectorAll('[data-pl-opt]')].map((o) => ({ key: o.dataset.plOpt, text: o.textContent.replace(/\s+/g, ' ').trim() })) };
});
const aiKey = async () => (await lastAiItem())?.key || '';
const logTail = async (n = 1200) => (await liveText()).slice(-n);

// 대화로 보낸 뒤, 초보 사용자처럼 AI 가 주는 선택지를 따라간다: 계획 실행 → 끄기 확인 → 물으면 첫 선택지
async function sayAndFollow(text, label) {
  const before = await aiKey();
  await p.fill('#previewPromptInput', text);
  await p.press('#previewPromptInput', 'Enter');
  await p.waitForTimeout(1500);
  if (await p.$('.gd-pop-card')) { await p.locator('.gd-pop-opt').first().click(); await p.waitForTimeout(800); }
  await idle();
  const trail = [];
  let seen = before;
  for (let round = 0; round < 4; round++) {
    const ai = await lastAiItem();
    if (!ai || ai.key === seen) break;
    seen = ai.key;
    trail.push({ head: ai.head, text: ai.text.slice(0, 700), opts: ai.opts.map((o) => o.text.slice(0, 120)) });
    const pick = ai.opts.find((o) => /계획대로 실행/.test(o.text))
      || ai.opts.find((o) => /^.{0,12}네, .*끄기/.test(o.text))
      || ai.opts.find((o) => /앱 만들기/.test(o.text))
      || (/의견을 묻|clarify/.test(ai.head) ? ai.opts.find((o) => !/의견 입력|취소/.test(o.text)) : null);
    if (!pick) break;
    trail.push({ clicked: pick.text.slice(0, 80) });
    const k0 = ai.key;
    await p.click(`[data-pl-opt="${pick.key}"]`);
    if (/계획대로 실행/.test(pick.text)) {
      await p.waitForFunction(() => /계획 실행 완료|계획 실행 오류/.test(document.querySelector('#plLiveLog')?.innerText.slice(-3000) || ''), null, { timeout: LONG, polling: 2000 });
    } else if (/앱 만들기/.test(pick.text)) {
      await p.waitForFunction(() => /앱을 만들었습니다|만들기 오류/.test(document.querySelector('#plLiveLog')?.innerText.slice(-3000) || ''), null, { timeout: LONG * 2, polling: 3000 });
    }
    await idle();
    if ((await aiKey()) === k0) break;
  }
  return trail;
}

async function finalAudit(tag) {
  const layout = await layoutNow();
  const skills = (await api('GET', '/api/skills')).enabled;
  const mods = (await api('GET', '/api/modules').catch(() => ({ modules: [] }))).modules.filter((m) => m.on).map((m) => `${m.id}→${(m.usedIn || []).join(',') || '(쓰는 영역 없음)'}`);
  const map = await api('GET', '/api/feature-map').catch(() => null);
  const verify = await api('POST', '/api/verify', {}).catch((e) => ({ error: e.message }));
  const tests = verify.browser?.testResults || [];
  step(`점검 ${tag}`, {
    layout, skills, mods,
    unmatched: map?.unmatched?.map((u) => u.text) || [],
    verify: verify.error || { ok: verify.ok, syntax: verify.syntaxErrors?.length, conn: (verify.connectionIssues || []).map((c) => c.message || c).slice(0, 8), runtime: (verify.browser?.runtimeErrors || []).slice(0, 6), tests: `${tests.filter((t) => t.ok).length}/${tests.length}`, failed: tests.filter((t) => !t.ok).map((t) => t.name).slice(0, 8) },
  });
}

async function appShots(tag) {
  // 미리보기 앱을 직접 열어 컴퓨터·휴대폰 화면을 찍는다
  const url = `http://127.0.0.1:${port + 1}/preview`;
  for (const [dev, vp] of [['pc', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const c = await b.newContext({ viewport: vp, deviceScaleFactor: 2, ...(dev === 'phone' ? { isMobile: true, hasTouch: true } : {}) });
    const pg = await c.newPage();
    const errs = [];
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: path.join(out, `${String(++shotN).padStart(2, '0')}_앱_${tag}_${dev}.png`), fullPage: dev === 'phone' });
    const info = await pg.evaluate(() => ({
      buttons: [...document.querySelectorAll('button')].filter((x) => x.offsetParent).map((x) => x.textContent.trim()).filter(Boolean).slice(0, 40),
      empty: [...document.querySelectorAll('[data-region]')].filter((x) => !x.textContent.trim() && !x.querySelector('canvas,svg,img,input')).map((x) => x.dataset.region),
    })).catch(() => ({}));
    step(`앱 화면 ${tag} ${dev}`, { errors: errs.slice(0, 6), ...info });
    await c.close();
  }
}

try {
  await p.goto(base, { waitUntil: 'networkidle' });
  await p.click('.gd-icon-btn[data-gd="close"]', { timeout: 3000 }).catch(() => {});
  await p.keyboard.press('Escape').catch(() => {});

  // 1) 막연한 한 줄 → AI(계획 모델) 가 화면·칸 배치
  await p.fill('#previewPromptInput', sc.request);
  await p.press('#previewPromptInput', 'Enter');
  await p.waitForSelector('[data-pl-opt]', { timeout: LONG });
  await idle();
  const plan1 = await layoutNow();
  step('자동 배치', { layout: plan1, skills: (await api('GET', '/api/skills')).enabled, message: (await lastAiItem())?.text });
  await shot('자동배치');

  // 2) 이 배치로 앱 만들기 (분배=계획 모델, 칸 코드·점검·고치기=실행 모델)
  await p.locator('[data-pl-opt]', { hasText: '이 배치로 앱 만들기' }).last().click();
  await p.waitForFunction(() => /앱을 만들었습니다|만들기 오류/.test(document.querySelector('#plLiveLog')?.innerText || ''), null, { timeout: LONG * 3, polling: 3000 });
  await idle().catch(() => {});
  step('앱 만들기 끝', { log: await logTail(), regionsPrompts: await api('GET', '/api/workflow').then((w) => (w.distributed || []).map((d) => `${d.id}: ${String(d.prompt || '').slice(0, 220)}`)).catch(() => []) });
  await shot('앱만들기_끝');
  await appShots('처음');
  await finalAudit('처음');

  // 3) 이어지는 요청: 모듈·칸 넣고 빼기
  for (const [i, f] of sc.followups.entries()) {
    const L = await layoutNow();
    const all = L.flatMap((s) => s.regions);
    const lastTitle = all.at(-1)?.title || all.at(-1)?.id || '마지막';
    const text = typeof f.say === 'function' ? f.say({ lastTitle }) : f.say;
    if (f.view) {
      await p.click(`#viewSeg [data-view="${f.view}"]`).catch(() => {});
      if (f.device) await p.click(`#deviceSeg [data-device="${f.device}"]`).catch(() => {});
      await p.waitForTimeout(800);
    } else {
      await p.click('#viewSeg [data-view="preview"]').catch(() => {});
    }
    const skills0 = (await api('GET', '/api/skills')).enabled;
    let trail = [];
    try { trail = await sayAndFollow(text, f.kind); } catch (e) { report.errors.push(`step ${i + 1}: ${e.message}`); }
    const L2 = await layoutNow();
    const skills1 = (await api('GET', '/api/skills')).enabled;
    step(`이어서 ${i + 1} ${f.kind}`, {
      said: text, trail,
      regionsBefore: all.map((r) => r.id), regionsAfter: L2.flatMap((s) => s.regions.map((r) => r.id)),
      skillsBefore: skills0, skillsAfter: skills1,
      log: await logTail(800),
    });
    await shot(`이어서${i + 1}_${f.kind}`);
    if (f.view) { await p.click('#deviceSeg [data-device="desktop"]').catch(() => {}); await p.click('#viewSeg [data-view="preview"]').catch(() => {}); }
  }

  await appShots('마지막');
  await finalAudit('마지막');
  // 최종 코드 보관 (분석용)
  const proj = path.join(data, 'projects');
  await fs.cp(proj, path.join(out, 'final'), { recursive: true }).catch(() => {});
} catch (e) {
  report.errors.push(`FAIL: ${e.stack || e.message}`);
  await shot('error').catch(() => {});
} finally {
  report.aiCalls = relay.calls;
  await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  await fs.writeFile(path.join(relayDir, 'DONE'), '');
  await b.close();
  child.kill();
  relay.server.close();
  log('DONE', report.errors.length ? `오류 ${report.errors.length}` : '오류 없음');
  process.exit(0);
}
