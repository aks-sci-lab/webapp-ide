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
import { buildSpec, templateAnswers, upsertDesignCss } from '../public/guide.js';
import { ensureSemanticTokens } from '../public/tokens.js';
import { labTemplate } from '../public/lab-templates.js';
import { LAB_PARTS_VERSION, LAB_SCREENS, LAB_REGIONS, LAB_TABS, labPartsPlan, labPartsBuild, setLabRecipeLookup } from '../public/lab-parts.js';
import { LAB_RECIPE_EXAMPLES as RECIPES } from './fixtures/lab-recipe-examples.js';
import { findChromium } from './fixtures/browser.js';
import { checkViewports } from '../lib/viewport-check.js';
import { findBrowser } from '../lib/shot.js';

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
function assertRegionsOk(b, label) {
  const ids = [...Object.values(LAB_REGIONS), ...Object.values(LAB_TABS)];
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
    '모둠 진행판(칠판 화면)': specFor('pendulum', { flow: ['safety', 'board'], use: ['tablet', 'board'] }),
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

test('측정은 휴대폰에서만, 분석은 태블릿에서만이면 값이 건너가지 못해 부품으로 못 만든다', () => {
  const spec = specFor('pendulum');
  spec.screens.find((x) => x.id === 'measure').devices = ['phone', 'tablet'];
  spec.screens.find((x) => x.id === 'analysis').devices = ['tablet'];
  assert.equal(plan(spec).ok, true, '기기가 겹치면 괜찮아요');
  spec.screens.find((x) => x.id === 'measure').devices = ['phone'];
  spec.screens.find((x) => x.id === 'analysis').devices = ['tablet'];
  const p = plan(spec);
  assert.equal(p.ok, false);
  assert.ok(p.reasons.some((r) => /태블릿으로 옮기는 부품은 아직 없어요/.test(r)));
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
