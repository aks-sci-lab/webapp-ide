#!/usr/bin/env node
// ⚡ 미리 만든 실험 부품 점검: 9개 실험 틀마다 길잡이 요청서 → 서버 /api/lab-parts/apply(AI 없이) → 제작기 자동 점검(verify-features)
// → 만든 앱을 브라우저(휴대폰 390px·넓은 화면)에서 안전 점검 → 측정(예시 자료) → 분석 → 보고서까지 눌러 보고 결과·경고를 표로 보입니다.
// 쓰는 법: node scripts/check-lab-parts.js [틀 id] [--use default|tablet]
//   --use tablet (기본): "누가 어디서"를 태블릿만으로 (칠판·휴대폰 없음)
//   --use default: 길잡이 처음 값 그대로 (태블릿 + 선생님 큰 화면, 휴대폰 센서 틀은 휴대폰 측정) — 칠판 부품(약속 10절)이 들어간 뒤 확인용
// 진짜 projects/ 는 건드리지 않습니다 (임시 폴더·빈 포트로 서버를 따로 띄움). 브라우저는 playwright 의 chromium.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const R = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { buildSpec, templateAnswers, questionsFor, defaultFor } = await import(R + '/public/guide.js');
const { LAB_TEMPLATES } = await import(R + '/public/lab-templates.js');
const { Project } = await import(R + '/lib/project.js');
const { buildApp } = await import(R + '/lib/build.js');
const { freePortPair } = await import(R + '/test/fixtures/free-port.js');
const { chromium } = createRequire(R + '/package.json')('playwright');

const args = process.argv.slice(2);
const useAt = args.indexOf('--use');
const useMode = useAt >= 0 ? args[useAt + 1] : 'tablet';
const only = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--use');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'e2e9-'));
const projectsDir = path.join(tmp, 'projects');
await fs.mkdir(projectsDir, { recursive: true });
const port = await freePortPair();
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PROJECTS_DIR: projectsDir, LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') };
for (const k of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENAI_API_KEY']) delete env[k];
const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: R, env, stdio: 'ignore' });
const api = async (method, p, body) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status >= 300) throw new Error(`${method} ${p} → ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
};
for (let i = 0; i < 200; i++) { try { if ((await fetch(base + '/api/settings')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }

const browser = await chromium.launch();
const rows = [];
const shown = (page) => page.evaluate(() => document.querySelector('#app > .ide-screen:not([hidden])')?.dataset.screen || '');
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
try {
  for (const t of LAB_TEMPLATES) {
    if (only && t.id !== only) continue;
    const row = { id: t.id, problems: [] };
    rows.push(row);
    try {
      const name = `lab-${t.id}`;
      await api('POST', '/api/projects', { name });
      const answers = { ...templateAnswers(t.id) };
      if (useMode === 'default') { for (const q of questionsFor('lab')) if (!answers[q.id]) answers[q.id] = defaultFor(q, answers, 'lab'); }
      else answers.use = ['tablet'];
      const spec = buildSpec({ kind: 'lab', oneLiner: `${t.title} 실험`, template: t.id, answers });
      await api('POST', '/api/guide/apply', { spec });
      let t0 = Date.now();
      const ap = await api('POST', '/api/lab-parts/apply', {});
      row.applyMs = Date.now() - t0;
      row.skills = ap.skillsAdded.join(',');
      t0 = Date.now();
      const vr = await api('POST', '/api/workflow/verify-features', { runBrowser: true });
      row.verifyMs = Date.now() - t0;
      const rep = vr.report || {};
      const cnt = (v) => Array.isArray(v) ? v.length : (v && typeof v === 'object' ? (Array.isArray(v.issues) ? v.issues.length : Object.keys(v).length) : v);
      row.verify = `ok=${rep.ok} 문법=${cnt(rep.syntaxErrors)} 중복id=${cnt(rep.duplicateIds)} 보안=${cnt(rep.securityIssues)} 저장키=${cnt(rep.storeKeyIssues)} 로직=${cnt(rep.logicIssues)} 연결=${cnt(rep.connectionIssues)} 브라우저오류=${rep.browserError ? 'Y' : '-'} 화면=${cnt(rep.viewport?.issues ?? rep.viewport)} 칸오류=${cnt(rep.fieldErrors)}`;
      const dump = (k) => { const v = rep[k]; const a = Array.isArray(v) ? v : (Array.isArray(v?.issues) ? v.issues : []); if (a.length) row.problems.push(`점검 ${k}: ${JSON.stringify(a).slice(0, 400)}`); };
      ['syntaxErrors', 'duplicateIds', 'securityIssues', 'storeKeyIssues', 'logicIssues', 'connectionIssues', 'fieldErrors'].forEach(dump);
      if (rep.viewport?.issues?.length) row.problems.push('점검 화면 크기: ' + JSON.stringify(rep.viewport.issues).slice(0, 400));
      if (rep.browserError) row.problems.push('점검 브라우저 오류: ' + String(rep.browserError).slice(0, 300));
      if (rep.explore && (rep.explore.issues?.length || rep.explore.errors?.length)) row.problems.push('점검 눌러 보기: ' + JSON.stringify(rep.explore.issues || rep.explore.errors).slice(0, 400));
      const fails = (rep.items || rep.checks || []).filter((x) => x && (x.ok === false || x.status === 'fail'));
      if (fails.length) row.problems.push('점검 실패: ' + fails.map((f) => f.name || f.title || f.id).join(', ').slice(0, 200));

      const p = new Project(path.join(projectsDir, name));
      const file = path.join(tmp, `${name}.html`);
      await fs.writeFile(file, await buildApp(p));
      for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
        const ctx = await browser.newContext({ viewport: vp });
        const page = await ctx.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push(m.text()); });
        await page.goto('file://' + file);
        await page.waitForTimeout(500);
        const tag = vp.width === 390 ? '휴대폰' : '넓은 화면';
        const ov = async (where) => { const o = await overflow(page); if (o > 1) row.problems.push(`${tag} ${where} 옆으로 ${o}px 밀림`); };
        if ((await shown(page)) !== 'prep') row.problems.push(`${tag} 첫 화면이 준비가 아님: ${await shown(page)}`);
        await ov('준비');
        for (const box of await page.$$('.pp-safe input')) await box.check();
        if (!(await page.evaluate(() => window.app.get('lab:safetyOk')))) row.problems.push(`${tag} 안전 점검 뒤에도 lab:safetyOk 아님`);
        await page.evaluate(() => window.app.navigate('measure'));
        await page.waitForTimeout(200);
        await ov('측정(빈)');
        await page.click('.mea-sample');
        if (await page.$('dialog.lp-ask[open] [value="yes"]')) await page.click('dialog.lp-ask[open] [value="yes"]');
        await page.waitForTimeout(300);
        row.sampleRows = await page.locator('.mea-table tbody tr').count();
        await ov('측정(값 있음)');
        await page.evaluate(() => window.app.navigate('analysis'));
        await page.waitForTimeout(400);
        await ov('분석');
        const res = await page.evaluate(() => window.app.get('lab:result'));
        const g = res?.groups?.['1모둠'];
        if (!g) { row.problems.push(`${tag} lab:result 없음`); }
        else if (vp.width === 390) {
          const k = res.primary?.key;
          const v = g.values?.[k];
          row.primary = `${res.primary?.label} = ${typeof v === 'number' ? +v.toPrecision(4) : v} ${res.primary?.unit || ''}`.trim();
          row.err = g.errorRate && g.errorRate[k] != null ? `${(+g.errorRate[k]).toFixed(2)}%` : '';
          row.fit = g.fit?.type ? `${g.fit.type} R²=${g.fit.r2 != null ? (+g.fit.r2).toFixed(4) : '-'}` : '';
        }
        const chart = await page.locator('[data-region="ana-main"] svg').count();
        if (!chart) row.problems.push(`${tag} 그래프 없음`);
        const shownPrimary = (await page.textContent('.ana-card.primary .val').catch(() => '') || '').trim();
        if (!shownPrimary || /NaN|undefined|null/.test(shownPrimary)) row.problems.push(`${tag} 결과 카드 값 이상: "${shownPrimary}"`);
        const cards = await page.$$eval('.ana-card .val', (els) => els.map((e) => e.textContent.trim()));
        const badCards = cards.filter((c) => /NaN|undefined|null|Infinity/.test(c));
        if (badCards.length) row.problems.push(`${tag} 결과 카드에 이상한 값 ${badCards.join(' / ')}`);
        await page.evaluate(() => window.app.navigate('report'));
        await page.waitForTimeout(300);
        await ov('보고서');
        const mine = await page.textContent('.rep-mine-body').catch(() => '');
        if (shownPrimary && !mine.includes(shownPrimary)) row.problems.push(`${tag} 보고서에 분석 값 "${shownPrimary}" 없음`);
        if (/NaN|undefined/.test(mine)) row.problems.push(`${tag} 보고서 내 결과에 NaN/undefined`);
        if (errs.length) row.problems.push(`${tag} 오류: ${[...new Set(errs)].join(' | ').slice(0, 300)}`);
        await ctx.close();
      }
    } catch (e) { row.problems.push('멈춤: ' + e.message.slice(0, 300)); }
  }
} finally {
  await browser.close();
  child.kill();
  await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
}
for (const r of rows) {
  console.log(`## ${r.id}  만들기 ${r.applyMs}ms · 점검 ${r.verifyMs}ms · 예시 ${r.sampleRows}줄 · ${r.primary || ''} ${r.err ? '(오차 ' + r.err + ')' : ''} · ${r.fit || ''}`);
  console.log(`   점검 요약: ${r.verify || ''}`);
  for (const p of r.problems) console.log('   ✗ ' + p);
  if (!r.problems.length) console.log('   ✓ 문제 없음');
}
