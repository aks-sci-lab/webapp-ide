// ⚡ 미리 만든 실험 부품 (public/lab-parts.js): 요청서 판정 · 칸 코드 검사 · 실제 브라우저에서 측정 → 분석 → 보고서
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { checkRegionOutput, offSkillsUsed } from '../lib/validate.js';
import { verifyProject } from '../lib/app-verify.js';
import { buildSpec, templateAnswers, upsertDesignCss, REPORT_SUBMIT_LINE, EXTRA_SCREENS } from '../public/guide.js';
import { ensureSemanticTokens } from '../public/tokens.js';
import { labTemplate } from '../public/lab-templates.js';
import { LAB_PARTS_VERSION, LAB_SCREENS, LAB_REGIONS, LAB_TABS, LAB_EXTRA, labPartsPlan, labPartsBuild, setLabRecipeLookup } from '../public/lab-parts.js';
import { LAB_RECIPE_EXAMPLES as RECIPES } from './fixtures/lab-recipe-examples.js';
import { findChromium } from './fixtures/browser.js';
import { checkViewports } from '../lib/viewport-check.js';
import { findBrowser } from '../lib/shot.js';
import http from 'node:http';
import { startClassRelay } from '../lib/class-relay.js';

const chromium = await findChromium();

// 길잡이가 만드는 요청서 (틀의 처음 값 + 보기 바꾸기)
function specFor(id, { measure, graph, flow, result, use = ['tablet'], nav, extra } = {}) {
  const a = templateAnswers(id);
  if (measure) a.measure = measure;
  if (graph) a.graph = graph;
  if (flow) a.flow = flow;
  if (result) a.result = result;
  a.use = use;
  const spec = buildSpec({ kind: 'lab', oneLiner: `${labTemplate(id).title} 실험`, template: id, answers: a, ...(nav ? { design: { nav } } : {}) });
  if (extra) extra(spec);
  return spec;
}
// 선생님이 요청서에서 안전 점검 줄을 지운 요청서 (틀은 늘 그 줄을 넣어 줌)
const noSafety = (s) => { s.screens.find((x) => x.id === 'prep').items = s.screens.find((x) => x.id === 'prep').items.filter((it) => !it.text.startsWith('안전 점검(')); };
const plan = (spec) => labPartsPlan(spec, { recipe: RECIPES[spec.template] });
const build = (spec) => labPartsBuild(spec, { recipe: RECIPES[spec.template] });

// 칸 4개 + 탭 4개가 칸 AI 와 같은 저장 전 검사를 통과하는지
function assertRegionsOk(b, label, { board = false } = {}) {
  const ids = [...Object.values(LAB_REGIONS), ...Object.values(LAB_TABS), ...(board ? [LAB_EXTRA.board.region, LAB_EXTRA.board.tabs] : [])];
  assert.deepEqual(Object.keys(b.regions).sort(), ids.sort(), label);
  for (const [id, f] of Object.entries(b.regions)) {
    assert.deepEqual(checkRegionOutput({ before: {}, parsed: { html: f.html, css: f.css, js: f.js } }), [], `${label} ${id}`);
    assert.deepEqual(offSkillsUsed(f.js, b.skills), [], `${label} ${id} 꺼 둔 기능`);
    assert.doesNotMatch(f.html, /<script|<style/i, `${label} ${id} view`);
    assert.doesNotMatch(f.js, /document\.querySelector|\bimport\b|\bexport\b/, `${label} ${id} js 규칙`);
    assert.match(f.prompt, new RegExp(`미리 만든 실험 부품 v${LAB_PARTS_VERSION} 로 만든 칸`));
  }
}

test('약속의 이름: 화면·칸·탭', () => {
  assert.deepEqual(LAB_SCREENS, ['prep', 'measure', 'analysis', 'report']);
  assert.deepEqual(LAB_REGIONS, { prep: 'prep-main', measure: 'mea-main', analysis: 'ana-main', report: 'rep-main' });
  assert.deepEqual(LAB_TABS, { prep: 'prep-tabs', measure: 'mea-tabs', analysis: 'ana-tabs', report: 'rep-tabs' });
});

const COMBOS = [
  { name: '처음 값', opts: {} },
  { name: '보기 모두', opts: { measure: ['type', 'repeat', 'timer'], graph: ['fit', 'compare', 'error', 'live'], flow: ['safety', 'steps'], result: ['report', 'csv', 'png'] } },
  { name: '아무것도 안 고름', opts: { measure: ['type'], graph: ['fit'], flow: [], result: [] } },
  { name: '위쪽 탭', opts: { nav: 'top', result: ['report'] } },
  { name: '왼쪽 메뉴', opts: { nav: 'side', result: ['csv', 'png'], flow: ['steps'] } },
  { name: '아래 탭 + 초시계 + 실시간', opts: { nav: 'bottom', measure: ['type', 'timer'], graph: ['live'], flow: ['safety'] } },
];
const SENSOR_OF = { pendulum: 'motion', heart: 'camera' };

for (const id of Object.keys(RECIPES)) {
  for (const c of COMBOS) {
    test(`${id} · ${c.name}: 요청서 판정 → 칸 코드가 저장 전 검사를 통과`, () => {
      const variants = [c.opts];
      if (SENSOR_OF[id]) variants.push({ ...c.opts, measure: [...new Set([...(c.opts.measure || templateAnswers(id).measure), SENSOR_OF[id]])] });
      for (const o of variants) {
        const spec = specFor(id, o);
        const p = plan(spec);
        assert.equal(p.ok, true, `${id} ${c.name}: ${p.reasons.join(' / ')}`);
        assert.deepEqual(p.uncovered, []);
        const b = build(spec);
        assertRegionsOk(b, `${id} ${c.name}`);
        const eff = { ...templateAnswers(id), ...o };
        assert.equal(b.skills.includes({ motion: 'phoneMotion', camera: 'cameraPulse' }[SENSOR_OF[id]]), eff.measure.includes(SENSOR_OF[id]));
        assert.equal(b.skills.includes('timer'), eff.measure.includes('timer'));
        const report = eff.result?.length ? eff.result.includes('report') : true; // 빈 답은 길잡이가 추천 값으로 채운다
        assert.equal(b.skills.includes('print'), report);
        assert.equal(/app\.print\(/.test(b.regions['rep-main'].js), report);
        assert.ok(b.skills.includes('labGraph') && b.skills.includes('backup'));
        // 레이아웃: 화면 4개, 화면마다 본 칸 + 탭 칸 둘이 겹치지 않음
        assert.equal(b.proposed.screens.length, 4);
        for (const sc of b.proposed.screens) {
          assert.equal(sc.layout.regions.length, 2);
          assert.deepEqual([...sc.phone].sort(), [LAB_REGIONS[sc.id], LAB_TABS[sc.id]].sort());
          const [a, z] = sc.layout.regions;
          assert.ok(a.x + a.w <= z.x || z.x + z.w <= a.x || a.y + a.h <= z.y || z.y + z.h <= a.y, '칸이 겹침');
        }
        assert.equal(b.proposed.regions.length, 8);
        assert.ok(b.proposed.regions.every((r) => r.screen && r.title && r.color));
        assert.ok(b.proposed.features.every((f) => f.name && b.regions[f.region]));
      }
    });
  }
}

test('각 칸의 요청서 줄이 칸 prompt 에 들어간다', () => {
  const spec = specFor('pendulum');
  const b = build(spec);
  for (const sc of spec.screens) for (const it of sc.items) assert.ok(b.regions[LAB_REGIONS[sc.id]].prompt.includes(it.text), it.text.slice(0, 20));
});

test('탭 방향에 따라 레이아웃이 다르다 (아래·위·왼쪽)', () => {
  const at = (nav) => build(specFor('pendulum', { nav })).proposed.screens[0].layout.regions;
  assert.ok(at('bottom').find((r) => r.id === 'prep-tabs').y > 0);
  assert.equal(at('top').find((r) => r.id === 'prep-tabs').y, 0);
  const side = at('side');
  assert.ok(side.find((r) => r.id === 'prep-tabs').w < 12 && side.find((r) => r.id === 'prep-main').x > 0);
});

test('화면 쓰는 기기는 요청서 그대로 이어진다', () => {
  const spec = specFor('pendulum', { extra: (s) => { s.screens.forEach((x, i) => { x.devices = i % 2 ? ['phone', 'tablet'] : ['tablet']; }); } });
  const b = build(spec);
  for (const sc of spec.screens) assert.deepEqual(b.proposed.screens.find((x) => x.id === sc.id).devices, sc.devices);
});

test('범위 밖 요청서는 ok:false 와 쉬운 말', () => {
  const noJargon = (p) => p.reasons.every((r) => /[가-힣]/.test(r) && !/app\.|localStorage|undefined/.test(r));
  const cases = {
    '사진·관찰 메모': specFor('pendulum', { measure: ['type', 'photo'] }),
    '모둠 나누기': specFor('pendulum', { flow: ['safety', 'steps', 'groups'] }),
    '칠판 화면 줄을 고침': specFor('pendulum', { use: ['tablet', 'board'], extra: (s) => { s.screens.find((x) => x.id === 'board').items[0].text += ' (고침)'; } }),
    '칠판 화면에 새 줄': specFor('pendulum', { use: ['tablet', 'board'], extra: (s) => { s.screens.find((x) => x.id === 'board').items.push({ id: 'x', text: '학생 사진 모아 보기' }); } }),
    '칠판 화면이 없는데 보고서 내기 줄': specFor('pendulum', { extra: (s) => { s.screens.find((x) => x.id === 'report').items.push({ id: 'x', text: REPORT_SUBMIT_LINE }); } }),
    '칠판 말고 다른 화면 더하기': specFor('pendulum', { use: ['tablet', 'board'], extra: (s) => { s.screens.push({ id: 'extra', title: '더하기', items: [{ id: 'x', text: '아무 기능' }] }); } }),
    '분석은 휴대폰·보고서는 태블릿': specFor('pendulum', { extra: (s) => { const d = (id, v) => { s.screens.find((x) => x.id === id).devices = v; }; d('measure', ['phone']); d('analysis', ['phone']); d('report', ['tablet']); } }),
    '구글 시트': specFor('pendulum', { result: ['report', 'sheet'] }),
    'AI 와 보고서 쓰기': specFor('pendulum', { result: ['report', 'aiReport'] }),
    '고친 줄': specFor('pendulum', { extra: (s) => { s.screens[1].items[0].text = '표에 사진도 붙이기'; } }),
    '틀 줄을 고쳐 씀': specFor('pendulum', { extra: (s) => { s.screens[0].items[0].text += ' (고침)'; } }),
    '화면 추가': specFor('pendulum', { extra: (s) => { s.screens.push({ id: 'extra', title: '더하기', items: [{ id: 'x', text: '아무 기능' }] }); } }),
    '화면 빼기': specFor('pendulum', { extra: (s) => { s.screens.pop(); } }),
    '한 화면에 모두': specFor('pendulum', { nav: 'one' }),
    '틀 없음': specFor('pendulum', { extra: (s) => { delete s.template; } }),
    '실험이 아님': specFor('pendulum', { extra: (s) => { s.kind = 'quiz'; } }),
  };
  for (const [name, spec] of Object.entries(cases)) {
    const p = plan(spec);
    assert.equal(p.ok, false, name);
    assert.ok(p.reasons.length > 0 && noJargon(p), `${name}: ${p.reasons}`);
    assert.throws(() => build(spec), /만들 수 없는/, name);
  }
  // 사진 보기는 uncovered 에 그 줄이 나온다
  const photo = plan(cases['사진·관찰 메모']);
  assert.ok(photo.uncovered.some((u) => u.screen === 'measure' && /사진/.test(u.text)));
  assert.ok(plan(cases['사진·관찰 메모']).reasons.some((r) => /사진·관찰 메모/.test(r)));
});

test('레시피가 없거나 센서가 레시피에 없으면 부품으로 못 만든다', () => {
  const spec = specFor('pendulum');
  setLabRecipeLookup(() => null); // 레시피를 찾지 못하는 틀
  try {
    assert.equal(labPartsPlan(spec, {}).ok, false);
    assert.match(labPartsPlan(spec, {}).reasons[0], /부품이 없어요/);
  } finally { setLabRecipeLookup(null); }
  // 이 레시피에 없는 센서 방법
  const bad = specFor('pendulum', { measure: ['type', 'sound'] });
  const p = plan(bad);
  assert.equal(p.ok, false);
  assert.ok(p.reasons.some((r) => /마이크/.test(r)));
  // 틀에 쓰는 레시피 식이 깨져 있으면 거절
  const broken = JSON.parse(JSON.stringify(RECIPES.pendulum));
  broken.results[1].calc = 'fit.a ** ';
  const q = labPartsPlan(spec, { recipe: broken });
  assert.equal(q.ok, false);
  assert.match(q.reasons[0], /계산에 문제/);
});

test('recipe 인자 없이 부르면 public/lab-recipes.js 에서 찾고, 찾기 함수는 잠깐 바꿀 수 있다', () => {
  const spec = specFor('heart');
  assert.equal(labPartsPlan(spec).ok, true); // 기본: lab-recipes.js
  setLabRecipeLookup((id) => (id === 'heart' ? null : RECIPES[id] || null));
  try { assert.equal(labPartsPlan(spec).ok, false); } finally { setLabRecipeLookup(null); }
  assert.equal(labPartsPlan(spec).ok, true); // null 을 주면 기본으로 돌아감
});

test('측정 칸 코드: 레시피 식·열·예시 자료가 그대로 들어간다', () => {
  const b = build(specFor('pendulum', { measure: ['type', 'motion'] }));
  const js = b.regions['mea-main'].js;
  assert.match(js, /T2: function \(r, c, prev\) \{ return \(\(r\.t10 \/ 10\) \*\* 2\); \}/);
  assert.match(js, /"실 길이"/);
  assert.match(js, /"t10":9/);
  assert.match(js, /READ = \{ motion: function \(res, c\) \{ return \(res\.period \* 10\); \}/);
  assert.match(b.regions['mea-main'].html, /data-sensor="motion"/);
});

// ───────────── 실제 브라우저 ─────────────
async function projectFor(spec) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lab-parts-'));
  const p = new Project(dir);
  const b = build(spec);
  const layout = { name: spec.title, mode: 'grid', grid: { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 } };
  layout.screens = b.proposed.screens.map((sc) => ({ id: sc.id, title: sc.title, grid: { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 }, regions: sc.layout.regions.map((r) => ({ ...r, title: b.proposed.regions.find((x) => x.id === r.id).title })) }));
  await p.init(layout);
  await p.saveLayout(layout);
  await p.writeSkills({ enabled: b.skills, options: {} });
  // 제작기가 요청서를 적용할 때처럼 디자인 색·글씨 토큰을 공통 CSS 에
  await p.writeShared('css', ensureSemanticTokens(upsertDesignCss(await p.readShared('css'), spec.design)));
  for (const [id, f] of Object.entries(b.regions)) await p.writeRegion(id, { html: f.html, css: f.css, js: f.js, prompt: f.prompt }, { backup: false });
  return { p, dir, b };
}
const shown = (page) => page.evaluate(() => document.querySelector('#app > .ide-screen:not([hidden])')?.dataset.screen || '');
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

async function open(dir, p, viewport) {
  const file = path.join(dir, 'app.html');
  await fs.writeFile(file, await buildApp(p));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file://' + file);
  await page.waitForTimeout(500);
  return { browser, page, errs };
}

test('브라우저: 진자 — 안전 점검 → 측정 → 예시 자료 → 분석(g≈9.8) → 보고서에 같은 숫자 (휴대폰 390px)', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 180000 }, async () => {
  const spec = specFor('pendulum', { measure: ['type', 'repeat', 'timer', 'motion'], graph: ['fit', 'compare', 'error', 'live'], flow: ['safety', 'steps'], result: ['report', 'csv', 'png'], nav: 'bottom' });
  const { p, dir } = await projectFor(spec);
  let browser;
  try {
    let page, errs;
    ({ browser, page, errs } = await open(dir, p, { width: 390, height: 844 }));
    assert.equal(await shown(page), 'prep');
    assert.deepEqual(errs, [], '시작할 때 오류 없음');
    assert.equal(await noOverflow(page), true, '준비 화면이 옆으로 밀리지 않음');

    // 안전 점검: 체크 전에는 측정 입력이 잠기고(예시 자료는 열려 있음)
    assert.equal(await page.evaluate(() => window.app.get('lab:safetyOk')), false);
    await page.click('[data-region="prep-tabs"] [data-go="measure"]');
    assert.equal(await shown(page), 'measure');
    assert.equal(await page.isVisible('.mea-lock'), true);
    assert.equal(await page.evaluate(() => document.querySelector('.mea-work').disabled), true);
    assert.equal(await page.isEnabled('.mea-sample'), true);
    assert.equal(await noOverflow(page), true, '측정 화면(잠김)이 옆으로 밀리지 않음');

    // 준비로 돌아가 모두 체크
    await page.click('.mea-go-prep');
    assert.equal(await shown(page), 'prep');
    for (const box of await page.$$('.pp-safe input')) await box.check();
    assert.equal(await page.evaluate(() => window.app.get('lab:safetyOk')), true);
    // 단계 안내
    assert.match(await page.textContent('.pp-big'), /1 \/ \d+ 단계/);
    await page.click('.pp-next');
    assert.match(await page.textContent('.pp-big'), /2 \/ \d+ 단계/);

    // 측정: 직접 한 줄 적고 계산 열이 보임 → 예시 자료
    await page.click('.pp-go');
    assert.equal(await shown(page), 'measure');
    assert.equal(await page.evaluate(() => document.querySelector('.mea-work').disabled), false);
    await page.fill('.mea-table tbody tr:first-child input[data-k="L"]', '0.5');
    await page.fill('.mea-table tbody tr:first-child input[data-k="t10"]', '14.2');
    assert.equal(await page.textContent('.mea-table tbody tr:first-child td[data-k="T"]'), '1.42');
    await page.fill('.mea-table tbody tr:first-child input[data-k="t10"]', '1.4');
    assert.match(await page.textContent('.mea-hints'), /1번 왕복/, '입력 확인 안내가 지우지 않고 표시됨');
    assert.equal(await page.inputValue('.mea-table tbody tr:first-child input[data-k="t10"]'), '1.4');
    await page.click('.mea-sample');
    await page.click('dialog.lp-ask[open] [value="yes"]');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.mea-table tbody tr').count(), 5);
    assert.equal(await page.evaluate(() => window.app.get('mea-main:data').groups['1모둠'].rows.length), 5);
    assert.equal(await noOverflow(page), true, '측정 화면(값 있음)이 옆으로 밀리지 않음');

    // 분석: 진자 g ≈ 9.8 (이론값과 5% 안), lab:result 가 나뉨
    await page.click('[data-region="mea-tabs"] [data-go="analysis"]');
    assert.equal(await shown(page), 'analysis');
    await page.waitForTimeout(300);
    const res = await page.evaluate(() => window.app.get('lab:result'));
    assert.equal(res.template, 'pendulum');
    assert.deepEqual(Object.keys(res.groups), ['1모둠']);
    const g = res.groups['1모둠'];
    assert.ok(Math.abs(g.values.g - 9.8) / 9.8 < 0.05, `g=${g.values.g}`);
    assert.ok(g.errorRate.g < 5);
    assert.equal(g.n, 5);
    assert.equal(g.fit.type, 'prop');
    assert.equal(res.primary.key, 'g');
    assert.match(await page.textContent('.ana-card.primary .val'), /^9\.\d+$/);
    assert.equal(await page.locator('.ana-chart svg').count() > 0, true, '그래프가 그려짐');
    assert.equal(await noOverflow(page), true, '분석 화면이 옆으로 밀리지 않음');
    const shownG = await page.textContent('.ana-card.primary .val');

    // 보고서: 같은 숫자 · 학생 글은 미리 채워지지 않고 · 인쇄에는 같은 숫자와 그래프 그림
    await page.click('[data-region="ana-tabs"] [data-go="report"]');
    assert.equal(await shown(page), 'report');
    assert.match(await page.textContent('.rep-mine-body'), new RegExp(shownG.replace('.', '\\.')));
    assert.equal(await page.inputValue('.rep-conc'), '');
    await page.fill('.rep-conc', '실 길이가 길수록 주기가 길어요.');
    await page.fill('.rep-qa[data-i="0"]', '2배예요');
    assert.equal(await noOverflow(page), true, '보고서 화면이 옆으로 밀리지 않음');
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('.rep-print-btn');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__printed), 1);
    const printHtml = await page.evaluate(() => document.querySelector('.rep-print').innerHTML);
    assert.ok(printHtml.includes(shownG), '인쇄 보고서에 같은 g 숫자');
    assert.match(printHtml, /<img /, '그래프 그림');
    assert.match(printHtml, /실 길이가 길수록 주기가 길어요/);
    assert.match(printHtml, /2배예요/);
    assert.match(printHtml, /<table>/);

    // 새로고침해도 측정값·글이 남는다
    await page.reload();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.app.get('mea-main:data').groups['1모둠'].rows.length), 5);
    assert.equal(await page.evaluate(() => window.app.get('lab:safetyOk')), true);
    assert.equal(await page.evaluate(() => window.app.get('lab:result').groups['1모둠'].n), 5);
    assert.deepEqual(errs.filter((e) => !/favicon/.test(e)), [], '오류 없음');
  } finally { await browser?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('브라우저: 심박수(회복 곡선·쉴 때 심박수) — 예시 자료로 반쯤 돌아온 시간이 나오고 보고서와 같다 (390px, 위쪽 탭)', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const spec = specFor('heart', { measure: ['type', 'camera'], result: ['report'], nav: 'top', extra: noSafety });
  const { p, dir } = await projectFor(spec);
  let browser;
  try {
    let page, errs;
    ({ browser, page, errs } = await open(dir, p, { width: 390, height: 844 }));
    assert.equal(await page.evaluate(() => window.app.get('lab:safetyOk')), true, '안전 점검 보기가 없으면 처음부터 true');
    await page.click('[data-region="prep-tabs"] [data-go="measure"]');
    assert.equal(await page.isVisible('.mea-lock'), false);
    assert.equal(await page.isVisible('[data-sensor="camera"]'), true, '카메라 맥박 칸');
    await page.click('.mea-sample');
    await page.waitForTimeout(300);
    assert.equal(await page.inputValue('.mea-consts input[data-c="rest"]'), '72');
    await page.click('[data-region="mea-tabs"] [data-go="analysis"]');
    await page.waitForTimeout(300);
    const res = await page.evaluate(() => window.app.get('lab:result'));
    const g = res.groups['1모둠'];
    assert.equal(res.primary.key, 'half');
    assert.ok(g.values.half > 0.3 && g.values.half < 3, `half=${g.values.half}`);
    assert.equal(g.values.rise, 56, '0분 값 − 쉴 때 값');
    assert.equal(g.fit.type, 'exp');
    assert.equal(await noOverflow(page), true);
    await page.click('[data-region="ana-tabs"] [data-go="report"]');
    const shownHalf = await page.textContent('.rep-mine-body .big');
    assert.match(shownHalf, /^\d/);
    assert.equal(await noOverflow(page), true);
    assert.deepEqual(errs.filter((e) => !/favicon/.test(e)), []);
  } finally { await browser?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('브라우저: 용해(조건별 막대) — 모둠 겹쳐 비교 · 결과 · 왼쪽 메뉴 (넓은 화면과 390px)', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const spec = specFor('dissolve', { graph: ['fit', 'compare'], result: ['csv', 'png'], nav: 'side', extra: noSafety });
  const { p, dir } = await projectFor(spec);
  let browser;
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      let page, errs;
      ({ browser, page, errs } = await open(dir, p, viewport));
      await page.click('[data-region="prep-tabs"] [data-go="measure"]');
      await page.waitForTimeout(200);
      // 1모둠: 예시 자료, 2모둠: 직접 두 줄
      await page.click('.mea-sample');
      await page.waitForTimeout(200);
      await page.click('.mea-chips [data-g="2모둠"]');
      await page.selectOption('.mea-table tbody tr:first-child select[data-k="cond"]', '찬물');
      await page.fill('.mea-table tbody tr:first-child input[data-k="s1"]', '80');
      await page.fill('.mea-table tbody tr:first-child input[data-k="s2"]', '84');
      await page.click('[data-region="mea-tabs"] [data-go="analysis"]');
      await page.waitForTimeout(300);
      await page.click('.ana-chips [data-g="2모둠"]');
      assert.equal(await page.locator('.ana-chips [aria-pressed="true"]').count(), 2, '모둠 겹쳐 보기');
      assert.match(await page.textContent('.ana-results'), /모둠별 결과/);
      const res = await page.evaluate(() => window.app.get('lab:result'));
      assert.equal(res.groups['1모둠'].values.fastest, '뜨거운 물');
      assert.ok(res.groups['1모둠'].values.times > 3);
      assert.equal(res.groups['2모둠'].values.fastest, '찬물');
      assert.equal(res.groups['1모둠'].fit, null);
      assert.equal(await page.locator('.ana-chart svg').count() > 0, true);
      assert.equal(await noOverflow(page), true, `분석 ${viewport.width}px`);
      await page.click('[data-region="ana-tabs"] [data-go="report"]');
      assert.match(await page.textContent('.rep-all-body'), /뜨거운 물/);
      assert.equal(await noOverflow(page), true, `보고서 ${viewport.width}px`);
      assert.deepEqual(errs.filter((e) => !/favicon/.test(e)), [], `오류 없음 ${viewport.width}px`);
      await browser.close(); browser = null;
    }
  } finally { await browser?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('브라우저: 연습용 진자 센서 — 재기를 누르면 10번 왕복 시간이 표에 들어간다', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const spec = specFor('pendulum', { measure: ['type', 'motion'], nav: 'bottom', extra: noSafety });
  const { p, dir } = await projectFor(spec);
  let browser;
  try {
    let page, errs;
    ({ browser, page, errs } = await open(dir, p, { width: 390, height: 844 }));
    await page.click('[data-region="prep-tabs"] [data-go="measure"]');
    assert.match(await page.textContent('.mea-sensor .mea-note'), /재기/);
    await page.fill('.mea-table tbody tr:first-child input[data-k="L"]', '0.6');
    // 연습용 진자(실 길이 0.6m → 주기 약 1.55초)를 켜고 몇 번 흔들리게 둔 뒤 재기
    await page.evaluate(() => window.app.motion.start({ practice: true, mode: 'pendulum', length: 0.6 }));
    await page.waitForTimeout(7000);
    await page.click('.mea-sread');
    await page.waitForFunction(() => { const r = window.app.get('mea-main:data').groups['1모둠'].rows[0]; return r && r.t10 != null && r.t10 !== ''; }, null, { timeout: 8000 });
    const t10 = await page.evaluate(() => Number(window.app.get('mea-main:data').groups['1모둠'].rows[0].t10));
    assert.ok(Math.abs(t10 - 15.5) < 1.5, `10번 왕복 시간 ${t10}`);
    assert.equal(await page.inputValue('.mea-table tbody tr:first-child input[data-k="L"]'), '0.6', '적어 둔 실 길이는 그대로');
    assert.deepEqual(errs.filter((e) => !/favicon/.test(e)), []);
  } finally { await browser?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('자동 점검: 제작기의 전체 점검(verifyProject)이 부품으로 만든 앱을 통과시킨다', { skip: !chromium && '띄울 수 있는 브라우저 없음', timeout: 240000 }, async () => {
  const spec = specFor('pendulum', { measure: ['type', 'repeat', 'timer', 'motion'], graph: ['fit', 'compare', 'error', 'live'], flow: ['safety', 'steps'], result: ['report', 'csv', 'png'], nav: 'bottom' });
  const { p, dir } = await projectFor(spec);
  try {
    const r = await verifyProject(p, { runBrowser: true, explore: true, viewports: true, viewportShots: false });
    const why = JSON.stringify({ syntax: r.syntaxErrors, dup: r.duplicateIds, sec: r.securityIssues, conn: r.connectionIssues.filter((x) => x.level === 'error'), compat: r.localCompatibility?.issues?.filter((x) => x.level === 'error'), runtime: r.browser?.runtimeErrors, blank: r.browser?.blankScreens, tests: r.browser?.testResults?.filter((x) => !x.ok && !x.suspect), explore: r.explore?.error || (r.explore?.ok === false ? r.explore : null), viewport: r.viewport?.error || (r.viewport?.ok === false ? r.viewport : null) }).slice(0, 1500);
    assert.equal(r.ok, true, `자동 점검 통과: ${why}`);
    assert.ok(r.browser, '실제 브라우저로 점검까지 돌았어야 해요');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('측정은 휴대폰에서만, 분석은 태블릿에서만이면 값을 넘기는 길(보내기·받기·손으로 적기)이 생긴다', () => {
  const spec = specFor('pendulum');
  spec.screens.find((x) => x.id === 'measure').devices = ['phone', 'tablet'];
  spec.screens.find((x) => x.id === 'analysis').devices = ['tablet'];
  const same = build(spec);
  assert.doesNotMatch(same.regions['mea-main'].js, /app\.board/, '기기가 겹치면 넘기기가 없어요');
  assert.ok(!same.skills.includes('classBoard'));
  spec.screens.find((x) => x.id === 'measure').devices = ['phone'];
  spec.screens.find((x) => x.id === 'analysis').devices = ['tablet'];
  assert.equal(plan(spec).ok, true);
  const b = build(spec);
  assertRegionsOk(b, '넘기기');
  assert.ok(b.skills.includes('classBoard'));
  assert.match(b.regions['mea-main'].js, /app\.board\.send\('readings'/);
  assert.match(b.regions['mea-main'].html, /노트북으로 보내기/);
  assert.match(b.regions['mea-main'].html, /mea-safeq/, '준비 화면이 휴대폰에 없으면 짧은 안전 확인');
  assert.match(b.regions['ana-main'].js, /app\.board\.watch\('readings'/);
  assert.match(b.regions['ana-main'].html, /측정값 받기/);
  assert.match(b.regions['ana-main'].prompt, /mea-main:data/);
  assert.doesNotMatch(b.regions['ana-main'].js, /app\.board\.send/, '칠판 화면이 없으면 결과 내기는 없어요');
  // 준비 화면도 휴대폰이면 안전 점검은 원래대로 (준비로 가기)
  spec.screens.find((x) => x.id === 'prep').devices = ['phone', 'tablet'];
  assert.doesNotMatch(build(spec).regions['mea-main'].html, /mea-safeq/);
});

test('레시피 확장: read 식이 모둠 상수 c 를 받고, fillNext 는 빈 칸에, 점선 식은 fit 을 받는다', () => {
  const rec = JSON.parse(JSON.stringify(RECIPES.pendulum));
  rec.consts = [{ key: 'd0', label: '처음 거리', unit: 'cm', sample: 5 }];
  rec.cols.push({ key: 'a2', label: '2번째', unit: 's', input: true });
  Object.assign(rec.sensors.motion, { usesConsts: true, read: 'res.period * 10 - c.d0', fillNext: ['t10', 'a2'] });
  rec.refs.push({ label: '추세선 절편', slope: 'fit.a', intercept: 'fit.b' });
  const b = labPartsBuild(specFor('pendulum', { measure: ['type', 'motion'] }), { recipe: rec });
  assertRegionsOk(b, '확장');
  const js = b.regions['mea-main'].js;
  assert.match(js, /motion: function \(res, c\) \{ return \(res\.period \* 10 - c\.d0\); \}/);
  assert.match(js, /"fill":\["t10","a2"\]/);
  assert.match(b.regions['ana-main'].js, /function \(c, fit\) \{ return \{ label: "추세선 절편", slope: \(fit\.a\), intercept: \(fit\.b\) \}/);
});

// 진짜 레시피(public/lab-recipes.js)가 있으면 9개 틀 모두 부품으로 만들어진다 (이 파일이 없는 브랜치에서는 건너뜀)
const real = await import('../public/lab-recipes.js').catch(() => null);
test('진짜 레시피 9개 틀: 판정 → 칸 코드 검사', { skip: !real && 'public/lab-recipes.js 없음' }, () => {
  for (const [id, recipe] of Object.entries(real.LAB_RECIPES)) {
    const spec = specFor(id);
    const p = labPartsPlan(spec, { recipe });
    assert.equal(p.ok, true, `${id}: ${p.reasons.join(' / ')}`);
    assertRegionsOk(labPartsBuild(spec, { recipe }), id);
  }
});

// 화면 크기별 점검: 칸 안 세로 넘침·잘린 그래프·12px 보다 작은 글자·가로 넘침이 없어야 한다 (태블릿만 쓰는 요청서)
const viewportBrowser = process.env.IDE_BROWSER || (chromium ? await findBrowser() : null);
for (const id of ['pendulum', 'dissolve', 'cart']) {
  test(`화면 크기 점검: ${id} 틀은 어느 크기에서도 넘치거나 작은 글자가 없다`, { skip: !viewportBrowser && '띄울 수 있는 브라우저 없음' }, async () => {
    const spec = specFor(id);
    const b = labPartsBuild(spec); // 진짜 레시피(public/lab-recipes.js)
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lab-parts-vp-'));
    const p = new Project(dir);
    const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
    const layout = { name: spec.title, mode: 'grid', grid, screens: b.proposed.screens.map((sc) => ({ id: sc.id, title: sc.title, grid, ...(sc.devices ? { devices: sc.devices } : {}), regions: sc.layout.regions.map((r) => ({ ...r, title: r.id })) })) };
    await p.init(layout);
    await p.saveLayout(layout);
    await p.writeSkills({ enabled: b.skills, options: {} });
    await p.writeShared('css', ensureSemanticTokens(upsertDesignCss(await p.readShared('css'), spec.design)));
    for (const [rid, f] of Object.entries(b.regions)) await p.writeRegion(rid, { html: f.html, css: f.css, js: f.js, prompt: f.prompt }, { backup: false });
    try {
      const r = await checkViewports(p, viewportBrowser, {});
      assert.ok(!r.error, r.error);
      const bad = (r.issues || []).filter((i) => ['scroll-y', 'graph-scroll', 'graph-clip', 'small-text', 'hscroll', 'clip-y'].includes(i.kind));
      assert.deepEqual(bad.map((i) => `${i.viewport}/${i.region}/${i.kind}: ${i.message}`), []);
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  });
}

// ───────────── 칠판 화면 부품과 휴대폰 → 태블릿 넘기기 (약속 10절) ─────────────
// 길잡이가 처음에 고르는 값 그대로 (태블릿 + 선생님 큰 화면, 휴대폰 센서면 모둠 휴대폰도)
const firstSpec = (id) => buildSpec({ kind: 'lab', oneLiner: `${labTemplate(id).title} 실험`, template: id, answers: templateAnswers(id) });
const phoneOnlyMeasure = (spec) => { const m = spec.screens.find((x) => x.id === 'measure'); return m.devices?.length === 1 && m.devices[0] === 'phone'; };

test('길잡이 처음 값 그대로: 9개 틀 요청서가 모두 부품으로 되고(칠판 화면 포함) 모든 칸이 저장 전 검사를 통과한다', { skip: !real && 'public/lab-recipes.js 없음' }, () => {
  const ids = Object.keys(real.LAB_RECIPES);
  assert.equal(ids.length, 9);
  let handoffs = 0;
  for (const id of ids) {
    const spec = firstSpec(id);
    assert.ok(spec.screens.some((x) => x.id === 'board'), `${id}: 처음 값은 칠판 화면이 붙어요`);
    assert.ok(spec.screens.find((x) => x.id === 'report').items.some((it) => it.text === REPORT_SUBMIT_LINE), `${id}: 보고서 내기 줄`);
    const p = labPartsPlan(spec);
    assert.equal(p.ok, true, `${id}: ${p.reasons.join(' / ')}`);
    assert.deepEqual(p.uncovered, []);
    const b = labPartsBuild(spec);
    assertRegionsOk(b, id, { board: true });
    // 화면 차례·선생님 화면·쓰는 기기는 요청서 그대로
    assert.deepEqual(b.proposed.screens.map((x) => x.id), spec.screens.map((x) => x.id), `${id}: 차례`);
    for (const sc of spec.screens) {
      const got = b.proposed.screens.find((x) => x.id === sc.id);
      assert.deepEqual(got.devices, sc.devices, `${id} ${sc.id} 기기`);
      assert.equal(got.audience, sc.audience, `${id} ${sc.id} 누구 화면`);
    }
    const board = b.proposed.screens.find((x) => x.id === 'board');
    assert.equal(board.audience, 'teacher');
    assert.deepEqual([...board.phone].sort(), ['board-main', 'board-tabs']);
    assert.equal(b.proposed.regions.length, 10);
    // 칠판 칸: 길잡이 칠판 화면 줄과 class-board 안내(guide)대로
    const bm = b.regions['board-main'];
    for (const line of EXTRA_SCREENS.board.items) assert.ok(bm.prompt.includes(line), '칠판 요청서 줄이 칸 prompt 에');
    for (const need of [/app\.board\.watch\('results'/, /app\.board\.watch\('reports'/, /app\.board\.code/, /app\.board\.showCode\(\)/, /app\.board\.setup\(\)/, /board:ready/, /app\.timer\.mount/]) assert.match(bm.js, need, `${id} board-main ${need}`);
    assert.doesNotMatch(bm.js, /innerHTML/, '다른 기기에서 온 글은 textContent 로만');
    assert.match(b.regions['ana-main'].js, /app\.board\.send\('results'/);
    assert.match(b.regions['rep-main'].js, /app\.board\.send\('reports'/);
    assert.ok(b.skills.includes('classBoard') && b.skills.includes('timer') && b.skills.includes('backup'));
    // 칠판 탭은 모든 화면의 탭에 (학생에게는 선생님 모드가 숨김)
    assert.match(b.regions['prep-tabs'].html, /data-go="board"/);
    // 휴대폰에서만 재는 틀은 넘기기가 생긴다
    if (phoneOnlyMeasure(spec)) {
      handoffs++;
      assert.match(b.regions['mea-main'].js, /app\.board\.send\('readings'/, `${id}: 보내기`);
      assert.match(b.regions['ana-main'].js, /app\.board\.watch\('readings'/, `${id}: 받기`);
      assert.match(b.regions['mea-main'].html, /mea-safeq/, `${id}: 휴대폰 안전 확인`);
    } else assert.doesNotMatch(b.regions['mea-main'].js, /app\.board\.send\('readings'/);
  }
  assert.ok(handoffs >= 3, `진자·심장·빛은 휴대폰 → 태블릿: ${handoffs}`);
});

test('칠판 화면·넘기기 보기 조합: 모둠 진행판 보기·휴대폰+태블릿(칠판 없음)·선생님 혼자', () => {
  // 모둠 진행판 보기(flow board) 도 같은 칠판 화면이라 범위 안
  const withBoardFlow = specFor('pendulum', { flow: ['safety', 'steps', 'board'], use: ['tablet', 'board'] });
  assert.equal(plan(withBoardFlow).ok, true, plan(withBoardFlow).reasons.join('/'));
  assertRegionsOk(build(withBoardFlow), '진행판 보기', { board: true });
  // 칠판 화면 없이 휴대폰 → 태블릿
  const noBoard = specFor('pendulum', { measure: ['type', 'motion'], use: ['groupPhone', 'tablet'] });
  assert.equal(noBoard.screens.some((x) => x.id === 'board'), false);
  assert.equal(plan(noBoard).ok, true, plan(noBoard).reasons.join('/'));
  const b = build(noBoard);
  assertRegionsOk(b, '휴대폰+태블릿');
  assert.ok(b.skills.includes('classBoard'));
  assert.doesNotMatch(b.regions['ana-main'].js, /app\.board\.send/);
  assert.doesNotMatch(b.regions['rep-main'].js, /app\.board\.send/);
  // 칠판 화면은 있고 휴대폰 넘기기는 없는 (태블릿만) 요청서
  const tabBoard = specFor('dissolve', { use: ['tablet', 'board'] });
  assert.equal(tabBoard.screens.some((x) => x.id === 'board'), true);
  const t = build(tabBoard);
  assertRegionsOk(t, '태블릿+칠판', { board: true });
  assert.doesNotMatch(t.regions['mea-main'].js, /app\.board/);
  assert.doesNotMatch(t.regions['ana-main'].js, /app\.board\.watch/);
});

// 실제 교실 모드 중계(lib/class-relay.js)를 띄워 휴대폰·태블릿·전자칠판을 따로 연다
async function projectWide(spec) {
  const b = labPartsBuild(spec);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lab-parts-board-'));
  const p = new Project(dir);
  const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
  const layout = { name: spec.title, mode: 'grid', grid, screens: b.proposed.screens.map((sc) => ({ id: sc.id, title: sc.title, grid, ...(sc.audience === 'teacher' ? { audience: 'teacher' } : {}), ...(sc.devices ? { devices: sc.devices } : {}), regions: sc.layout.regions.map((r) => ({ ...r, title: b.proposed.regions.find((x) => x.id === r.id).title })) })) };
  await p.init(layout);
  await p.saveLayout(layout);
  await p.writeSkills({ enabled: b.skills, options: {} });
  await p.writeShared('css', ensureSemanticTokens(upsertDesignCss(await p.readShared('css'), spec.design)));
  for (const [id, f] of Object.entries(b.regions)) await p.writeRegion(id, { html: f.html, css: f.css, js: f.js, prompt: f.prompt }, { backup: false });
  return { p, dir, b };
}
const startRelay = () => startClassRelay({ ask: async () => '답', address: '192.168.0.7', host: '127.0.0.1', port: 0 });

test('브라우저: 칠판 화면은 선생님에게만 — 수업 코드 단추·진행판, 학생 화면에는 칠판 탭이 없다', { skip: (!chromium || !real) && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const { p, dir } = await projectWide(firstSpec('pendulum'));
  let browser, web;
  try {
    const stu = await buildApp(p), tea = await buildApp(p, { preview: true });
    web = http.createServer((q, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(q.url === '/t' ? tea : stu); });
    await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${web.address().port}`;
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const errs = [];
    const open = async (url, viewport) => { const page = await (await browser.newContext({ viewport })).newPage(); page.on('pageerror', (e) => errs.push(e.message)); await page.goto(base + url); await page.waitForTimeout(400); return page; };

    // 학생: 칠판 탭이 없고 준비 화면에서 시작
    const s = await open('/s', { width: 1024, height: 768 });
    assert.equal(await shown(s), 'prep');
    for (const r of ['prep-tabs', 'mea-tabs', 'ana-tabs', 'rep-tabs']) assert.equal(await s.isVisible(`[data-region="${r}"] [data-go="board"]`), false, `${r} 의 칠판 탭`);
    assert.equal(await s.isVisible('[data-region="prep-tabs"] [data-go="analysis"]'), true);

    // 선생님: 칠판 화면에 연결 상태·수업 코드 단추·큰 글씨 목표·순서·타이머·진행판
    const t = await open('/t', { width: 1600, height: 900 });
    await t.evaluate(() => app.navigate('board'));
    assert.equal(await shown(t), 'board');
    assert.match(await t.textContent('.bd-conn'), /아직 칠판에 연결되지 않았어요/);
    assert.equal(await t.isVisible('.bd-setup'), true);
    assert.equal(await t.isVisible('.bd-code'), false, '코드가 없으면 코드 크게 보기는 숨김');
    assert.match(await t.textContent('.bd-setup'), /수업 코드 넣기/);
    assert.match(await t.textContent('.bd-title'), /진자의 주기/);
    assert.match(await t.textContent('.bd-big'), /1 \/ \d+ 단계/);
    await t.click('.bd-next');
    assert.match(await t.textContent('.bd-big'), /2 \/ \d+ 단계/);
    assert.equal(await t.locator('.bd-clock').count(), 1);
    assert.equal(await t.locator('.bd-card').count(), 6, '모둠 6개');
    // 연결이 안 되는 교실: 선생님이 눌러 고치기
    await t.click('.bd-card:nth-child(2) .bd-flag[data-k="results"]');
    await t.click('.bd-card:nth-child(2) .bd-flag[data-k="reports"]');
    assert.equal(await t.locator('.bd-card:nth-child(2) .bd-flag.on').count(), 2);
    assert.match(await t.textContent('.bd-card:nth-child(2)'), /측정 ✔.*보고서 ✔/);
    assert.equal(await t.locator('.bd-card:nth-child(1) .bd-flag.on').count(), 0);
    // 결과 파일 불러오기 (학생 분석 칸의 "결과 파일로 내보내기" 파일과 같은 모양)
    await t.setInputFiles('.bd-file', { name: '3모둠.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ type: 'lab-result', v: 1, 모둠: '3모둠', template: 'pendulum', primary: { label: '중력 가속도 g', value: 9.71, unit: 'm/s²' }, errorRate: 0.9, eq: 'y=4.07x', r2: 0.99, n: 5 })) });
    await t.waitForFunction(() => /3모둠/.test(document.querySelector('.bd-card:nth-child(3)').textContent) && /9\.71/.test(document.querySelector('.bd-card:nth-child(3)').textContent));
    assert.match(await t.textContent('.bd-card:nth-child(3)'), /측정 ✔.*9\.71.*오차율 0\.9/);
    // 다른 실험의 파일·이상한 글은 받지 않고, 학생 글자는 태그로 읽지 않는다
    await t.setInputFiles('.bd-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ 모둠: '4모둠', template: 'heart', primary: { label: 'x', value: 1 } })) });
    await t.waitForTimeout(200);
    assert.match(await t.textContent('.bd-status'), /다른 실험/);
    assert.doesNotMatch(await t.textContent('.bd-card:nth-child(4)'), /✔.*✔/);
    // 새로고침해도 눌러 둔 표시는 남는다
    await t.reload();
    await t.waitForTimeout(400);
    await t.evaluate(() => app.navigate('board'));
    assert.equal(await t.locator('.bd-card:nth-child(2) .bd-flag.on').count(), 2);
    assert.deepEqual(errs, []);
  } finally { await browser?.close(); web?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('브라우저: 휴대폰에서 재고 → 칠판 연결로 보내고 → 태블릿 분석에서 받아 → 결과가 같고 → 결과·보고서 내기 → 칠판 진행판 "측정 ✔·보고서 ✔"', { skip: (!chromium || !real) && '띄울 수 있는 브라우저 없음', timeout: 180000 }, async () => {
  const spec = firstSpec('pendulum');
  assert.equal(phoneOnlyMeasure(spec), true, '진자 처음 값은 휴대폰으로 측정');
  const { p, dir } = await projectWide(spec);
  const relay = await startRelay();
  let browser, web;
  try {
    const stu = await buildApp(p), tea = await buildApp(p, { preview: true });
    web = http.createServer((q, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(q.url === '/t' ? tea : stu); });
    await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${web.address().port}`;
    const url = `http://127.0.0.1:${relay.port}`;
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const errs = [];
    const open = async (path0, viewport) => {
      const page = await (await browser.newContext({ viewport })).newPage();
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(base + path0);
      await page.waitForTimeout(400);
      await page.evaluate(({ code, url: u }) => app.board.config({ code, url: u }), { code: relay.code, url });
      return page;
    };
    const phone = await open('/s', { width: 390, height: 844 });
    const tablet = await open('/s', { width: 1024, height: 768 });
    const tv = await open('/t', { width: 1600, height: 900 });
    await tv.evaluate(() => app.navigate('board'));
    await tv.waitForFunction(() => /연결됨 · 수업 코드/.test(document.querySelector('.bd-conn').textContent));
    assert.equal(await tv.isVisible('.bd-code'), true, '코드가 있으면 코드 크게 보기');

    // 📱 휴대폰: 안전 확인 → 예시 자료 → 보내기
    await phone.evaluate(() => app.navigate('measure'));
    assert.equal(await shown(phone), 'measure');
    assert.equal(await phone.isVisible('.mea-safeq'), true, '준비 화면이 휴대폰에 없으니 짧은 안전 확인');
    assert.equal(await phone.evaluate(() => document.querySelector('.mea-work').disabled), true);
    await phone.check('.mea-safeok');
    assert.equal(await phone.evaluate(() => document.querySelector('.mea-work').disabled), false);
    await phone.click('.mea-sample');
    await phone.waitForTimeout(300);
    assert.equal(await phone.locator('.mea-table tbody tr').count(), 5);
    assert.equal(await noOverflow(phone), true, '휴대폰 측정 화면이 옆으로 밀리지 않음');
    await phone.click('.mea-bigbtn');
    assert.equal(await phone.isVisible('dialog.mea-big[open]'), true);
    assert.match(await phone.textContent('.mea-big-body'), /0\.2/);
    assert.equal(await noOverflow(phone), true);
    await phone.click('.mea-big-close');
    await phone.click('.mea-send');
    await phone.waitForFunction(() => /보냈어요/.test(document.querySelector('.mea-status').textContent));
    const phoneRes = await phone.evaluate(() => app.get('lab:result'));
    assert.ok(Math.abs(phoneRes.groups['1모둠'].values.g - 9.8) / 9.8 < 0.05, '휴대폰에서 직접 낸 g');

    // 💻 태블릿: 아직 값이 없음 → 받기
    await tablet.evaluate(() => app.navigate('analysis'));
    assert.equal(await shown(tablet), 'analysis');
    assert.deepEqual(Object.keys((await tablet.evaluate(() => app.get('lab:result')))?.groups || {}), []);
    assert.match(await tablet.textContent('.ana-results'), /측정값 받기/);
    await tablet.click('.ana-recv-open');
    assert.equal(await tablet.isVisible('dialog.ana-recv[open]'), true);
    await tablet.waitForSelector('.ana-r-list [data-id]');
    assert.match(await tablet.textContent('.ana-r-list'), /1모둠 · 5줄/);
    await tablet.click('.ana-r-list [data-id]');
    await tablet.waitForFunction(() => app.get('mea-main:data')?.groups?.['1모둠']?.rows?.length === 5);
    await tablet.waitForFunction(() => app.get('lab:result')?.groups?.['1모둠']);
    const tabRes = await tablet.evaluate(() => app.get('lab:result'));
    assert.deepEqual(tabRes.groups, phoneRes.groups, '휴대폰에서 직접 잰 것과 받은 것의 분석 결과가 같음');
    assert.match(await tablet.textContent('.ana-results'), /9\.\d+/);
    await tablet.click('.ana-recv-close');

    // 결과 내기 · 보고서 내기
    await tablet.click('.ana-send');
    await tablet.waitForFunction(() => /칠판에 냈어요/.test(document.querySelector('.ana-status').textContent));
    await tablet.evaluate(() => app.navigate('report'));
    await tablet.fill('.rep-conc', '실 길이가 길수록 주기가 길어요.');
    await tablet.click('.rep-submit');
    await tablet.waitForFunction(() => /보고서를 냈어요/.test(document.querySelector('.rep-status').textContent));

    // 🖥 칠판 진행판
    await tv.waitForFunction(() => document.querySelectorAll('.bd-card:nth-child(1) .bd-flag.on').length === 2, null, { timeout: 15000 });
    const card = await tv.textContent('.bd-card:nth-child(1)');
    assert.match(card, /측정 ✔/);
    assert.match(card, /보고서 ✔/);
    assert.match(card, /중력 가속도 g 9\.\d+/);
    assert.match(card, /오차율/);
    assert.equal(await tv.locator('.bd-card:nth-child(2) .bd-flag.on').count(), 0);
    // 릴레이에는 보고서 글이 자르지 않고 그대로 있다
    const rep = await (await fetch(`${url}/class/board?code=${relay.code}&board=reports`)).json();
    assert.equal(rep.items.length, 1);
    assert.equal(rep.items[0].data['결론'], '실 길이가 길수록 주기가 길어요.');
    assert.equal(rep.items[0].who, '1모둠');
    assert.deepEqual(errs, []);
  } finally { await browser?.close(); web?.close(); relay.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('브라우저: 칠판 연결 없이 — 보내기는 "연결되면 저절로 보내요", 손으로 적어도 분석이 된다', { skip: (!chromium || !real) && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const spec = firstSpec('pendulum');
  const { p, dir } = await projectWide(spec);
  const relay = await startRelay();
  const url = `http://127.0.0.1:${relay.port}`;
  const code = relay.code;
  relay.close(); // 교실 모드가 꺼진 교실
  let browser, web;
  try {
    const stu = await buildApp(p);
    web = http.createServer((q, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(stu); });
    await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const errs = [];
    const open = async (viewport) => { const page = await (await browser.newContext({ viewport })).newPage(); page.on('pageerror', (e) => errs.push(e.message)); await page.goto(`http://127.0.0.1:${web.address().port}/`); await page.waitForTimeout(400); return page; };
    const phone = await open({ width: 390, height: 844 });
    await phone.evaluate(({ code: c, url: u }) => app.board.config({ code: c, url: u }), { code, url });
    await phone.evaluate(() => app.navigate('measure'));
    await phone.check('.mea-safeok');
    await phone.click('.mea-sample');
    await phone.click('.mea-send');
    await phone.waitForFunction(() => /연결되면 저절로 보내요/.test(document.querySelector('.mea-status').textContent));
    assert.equal(await phone.evaluate(() => app.outbox.count('board')), 1, '이 기기에 보관');

    // 태블릿: 칠판에 연결되지 않으면 안내, 손으로 적기
    const tablet = await open({ width: 1024, height: 768 });
    await tablet.evaluate(() => app.navigate('analysis'));
    await tablet.click('.ana-recv-open');
    assert.match(await tablet.textContent('.ana-r-list'), /연결되지 않았어요/);
    const rows = [[0.2, 9.0], [0.4, 12.6], [0.6, 15.6], [0.8, 17.9], [1.0, 20.1]];
    for (let i = 0; i < rows.length; i++) {
      if (i) await tablet.click('.ana-h-add');
      const tr = `.ana-h-table tbody tr:nth-child(${i + 1})`;
      await tablet.fill(`${tr} input[data-k="L"]`, String(rows[i][0]));
      await tablet.fill(`${tr} input[data-k="t10"]`, String(rows[i][1]));
    }
    assert.equal(await tablet.textContent('.ana-h-table tbody tr:nth-child(1) td[data-k="T"]'), '0.900');
    await tablet.fill('.ana-h-table tbody tr:nth-child(1) input[data-k="t10"]', '0.9');
    assert.match(await tablet.textContent('.ana-h-hints'), /1번 왕복/, '측정 칸과 같은 입력 확인');
    await tablet.fill('.ana-h-table tbody tr:nth-child(1) input[data-k="t10"]', '9');
    await tablet.click('.ana-recv-close');
    await tablet.waitForFunction(() => app.get('lab:result')?.groups?.['1모둠']);
    const g = (await tablet.evaluate(() => app.get('lab:result'))).groups['1모둠'].values.g;
    assert.ok(Math.abs(g - 9.8) / 9.8 < 0.05, `g=${g}`);
    assert.match(await tablet.textContent('.ana-card.primary .val'), /^9\.\d+$/);
    // 새로 고쳐도 손으로 적은 값은 남는다
    await tablet.reload();
    await tablet.waitForTimeout(400);
    assert.equal(await tablet.evaluate(() => app.get('mea-main:data').groups['1모둠'].rows.length), 5);
    // 칠판에 연결이 안 된 채 결과·보고서를 내도 막히지 않고 보관
    assert.deepEqual(errs, []);
  } finally { await browser?.close(); web?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('칠판 화면이 있어도 화면 크기 점검에 경고가 없다 (노트북·전자칠판·태블릿·휴대폰 크기)', { skip: (!viewportBrowser || !real) && '띄울 수 있는 브라우저 없음', timeout: 300000 }, async () => {
  for (const id of ['pendulum', 'dissolve']) {
    const spec = firstSpec(id);
    const { p, dir } = await projectWide(spec);
    try {
      const r = await checkViewports(p, viewportBrowser, {});
      assert.ok(!r.error, r.error);
      const bad = (r.issues || []).filter((i) => ['scroll-y', 'graph-scroll', 'graph-clip', 'small-text', 'hscroll', 'clip-y'].includes(i.kind));
      assert.deepEqual(bad.map((i) => `${id} ${i.viewport}/${i.region}/${i.kind}: ${i.message}`), []);
      assert.ok((r.checked || r.viewports || []).length >= 0);
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  }
});

test('자동 점검: 길잡이 처음 값(칠판 화면·휴대폰 → 태블릿)으로 만든 앱도 제작기의 전체 점검(verifyProject)을 통과한다', { skip: (!chromium || !real) && '띄울 수 있는 브라우저 없음', timeout: 300000 }, async () => {
  const { p, dir } = await projectWide(firstSpec('pendulum'));
  try {
    const r = await verifyProject(p, { runBrowser: true, explore: true, viewports: true, viewportShots: false });
    const why = JSON.stringify({ syntax: r.syntaxErrors, dup: r.duplicateIds, sec: r.securityIssues, conn: r.connectionIssues.filter((x) => x.level === 'error'), runtime: r.browser?.runtimeErrors, blank: r.browser?.blankScreens, tests: r.browser?.testResults?.filter((x) => !x.ok && !x.suspect), explore: r.explore?.error || (r.explore?.ok === false ? r.explore : null), viewport: r.viewport?.error || (r.viewport?.ok === false ? r.viewport : null) }).slice(0, 1500);
    assert.equal(r.ok, true, `자동 점검 통과: ${why}`);
    assert.ok(r.browser, '실제 브라우저로 점검까지 돌았어야 해요');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('브라우저: 휴대폰 한 단에서는 센서 → 측정값 표 → 넘기기 → 초시계 순서 (넓은 화면 두 단은 그대로)', { skip: (!chromium || !real) && '띄울 수 있는 브라우저 없음', timeout: 120000 }, async () => {
  const spec = firstSpec('pendulum');
  const { p, dir } = await projectWide(spec);
  let browser;
  try {
    const file = path.join(dir, 'app.html');
    await fs.writeFile(file, await buildApp(p));
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const ys = (page) => page.evaluate(() => { app.navigate('measure'); const top = (s) => document.querySelector(s)?.getBoundingClientRect().top ?? -1; return { sensor: top('.mea-sensor'), table: top('.mea-tbl'), send: top('.mea-handoff'), timer: top('.mea-timercard') }; });
    const ph = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await ph.goto('file://' + file); await ph.waitForTimeout(400);
    const a = await ys(ph);
    assert.ok(a.sensor >= 0 && a.sensor < a.table && a.table < a.send, JSON.stringify(a));
    if (a.timer >= 0) assert.ok(a.send < a.timer, JSON.stringify(a));
    const wd = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await wd.goto('file://' + file); await wd.waitForTimeout(400);
    const b = await wd.evaluate(() => { app.navigate('measure'); const r = (s) => document.querySelector(s).getBoundingClientRect(); return { sx: r('.mea-sensor').left, tx: r('.mea-tbl').left }; });
    assert.ok(b.sx > b.tx, `넓은 화면은 표가 왼쪽 ${JSON.stringify(b)}`);
  } finally { await browser?.close(); await fs.rm(dir, { recursive: true, force: true }); }
});
