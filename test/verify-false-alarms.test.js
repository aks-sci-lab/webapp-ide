// 2026-12-22 고급 모드·웹판 검증에서 본 ✅ 점검의 헛경보 세 가지가 다시 생기지 않는지 (실제 브라우저로):
//  ① 조건을 채워야 들어가는 화면(안전 확인 → 측정)을 "빈 화면"으로 봄 → 멀쩡한 칸에 AI 고치기 6번
//  ② 닫힌 팝업 안의 단추를 "처음부터 보여야 한다"고 검사
//  ③ 고르기 상자(select)에 글을 값으로 넣어 아무것도 골라지지 않음
// 점검 순서가 틀려서 난 실패(잠긴 화면에 곧장 들어감·여는 단계 없이 팝업 안을 봄·받을 수 없는 값)는
// 앱 문제로 세지 않고 "점검 순서 확인"으로 표시하는지도 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { verifyProject, generateAutoTests } from '../lib/app-verify.js';
import { ideTextHas, ideNumNorm, STEP_HELPERS, testRunnerScript } from '../lib/build.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';
import { countVerifyIssues, easyTestFail, renderVerifyReport } from '../public/app-verifier.js';
import { extractFailingRegions } from '../public/session-panel.js';
import { layout, box, SAFETY_HTML, SAFETY_JS, FORM_HTML, FORM_JS, unlock } from './fixtures/lock-app.js';

async function makeProject() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-false-alarm-'));
  const p = new Project(dir);
  await p.init(layout);
  await p.saveLayout(layout);
  await p.writeRegion('prep-safety', { html: SAFETY_HTML, css: box, js: SAFETY_JS }, { backup: false });
  await p.writeRegion('measure-form', { html: FORM_HTML, css: box, js: FORM_JS }, { backup: false });
  return { p, dir };
}

test('기본 시험: 닫힌 팝업·접힌 칸 안의 단추는 "처음부터 보여야 하는 것"으로 고르지 않는다', async () => {
  const { p, dir } = await makeProject();
  try {
    const tests = await generateAutoTests(p);
    const safety = tests.find((t) => /안전 확인/.test(t.name));
    const sels = safety.steps.map((s) => s.selector);
    assert.ok(sels.includes('#ps-go'), '처음부터 보이는 첫 단추를 고름');
    assert.ok(!sels.some((s) => /ps-dlg-ok|ps-more-btn/.test(s)));
    assert.ok(tests.every((t) => t.auto === true), '기본 시험 표시');
    // 팝업 안 단추가 맨 앞에 있어도 건너뛴다 (대여 장부의 고치기 팝업)
    await p.writeRegion('prep-safety', { html: `<dialog><button type="button" id="ps-dlg-first">저장</button></dialog><template><button type="button" id="ps-tpl">틀</button></template>${SAFETY_HTML}`, css: box, js: SAFETY_JS }, { backup: false });
    const again = (await generateAutoTests(p)).find((t) => /안전 확인/.test(t.name));
    assert.ok(again.steps.some((s) => s.selector === '#ps-go'));
    assert.ok(!again.steps.some((s) => /ps-dlg-first|ps-tpl/.test(s.selector)));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('잠금이 있는 앱: 잠긴 화면을 빈 화면으로 보지 않고, 기본 시험은 화면만 열어서 통과', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const { p, dir } = await makeProject();
  try {
    await p.writeTests(await generateAutoTests(p));
    const r = await verifyProject(p, { explore: false, viewports: false });
    assert.deepEqual(r.browser.blankScreens, [], '잠긴 화면은 빈 화면이 아님');
    assert.deepEqual(r.browser.gatedScreens.map((g) => `${g.screen}>${g.to}:${g.blank}`), ['measure>prep:false']);
    assert.ok(r.browser.testResults.every((x) => x.ok), JSON.stringify(r.browser.testResults.filter((x) => !x.ok)));
    assert.equal(r.ok, true);
    assert.equal(extractFailingRegions(r, ['prep-safety', 'measure-form']).size, 0, '고쳐 달라고 보낼 칸이 없음');
    const html = renderVerifyReport(r, (s) => String(s ?? ''), (id) => id);
    assert.match(html, /조건을 채워야 들어갈 수 있는 화면/);
    assert.match(html, /측정/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('써 보는 순서: 고르기 상자는 보이는 글로 고르고, 틀린 순서는 앱 문제로 세지 않는다', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const { p, dir } = await makeProject();
  try {
    await p.writeTests([
      { name: '조건을 채우고 빌려주기', steps: [...unlock, { action: 'navigate', selector: '', value: 'measure' }, { action: 'type', selector: '#mf-item', value: '비커' }, { action: 'click', selector: '#mf-add', value: '' }, { action: 'expectText', selector: '#mf-msg', value: '비커 빌려줌' }, { action: 'expectValue', selector: '#mf-item', value: '비커 (남은 6)' }] },
      { name: 'select 동작으로 고르기', steps: [...unlock, { action: 'click', selector: '#ps-go', value: '' }, { action: 'select', selector: '#mf-item', value: '스탠드 (남은 6)' }, { action: 'click', selector: '#mf-add', value: '' }, { action: 'expectText', selector: '#mf-msg', value: '스탠드 빌려줌' }] },
      { name: '없는 보기 고르기', steps: [...unlock, { action: 'click', selector: '#ps-go', value: '' }, { action: 'type', selector: '#mf-item', value: '현미경' }] },
      { name: '곧장 잠긴 화면으로', steps: [{ action: 'navigate', selector: '', value: 'measure' }, { action: 'expectVisible', selector: '#mf-add', value: '' }] },
      { name: '잠긴 화면의 단추를 바로 누름', steps: [{ action: 'expectVisible', selector: '#mf-add', value: '' }] },
      { name: '하나만 체크하고 들어가기', steps: [unlock[0], { action: 'navigate', selector: '', value: 'measure' }] },
      { name: '닫힌 팝업 안 단추', steps: [{ action: 'expectVisible', selector: '#ps-dlg-ok', value: '' }] },
      { name: '접힌 칸 안 단추', steps: [{ action: 'expectVisible', selector: '#ps-more-btn', value: '' }] },
      { name: '팝업을 열고 확인', steps: [{ action: 'click', selector: '#ps-help', value: '' }, { action: 'expectVisible', selector: '#ps-dlg-ok', value: '' }] },
      { name: '날짜 칸에 글', steps: [{ action: 'type', selector: '#ps-date', value: '어제' }] },
      { name: '날짜 칸에 날짜', steps: [{ action: 'type', selector: '#ps-date', value: '2026-12-22' }, { action: 'expectValue', selector: '#ps-date', value: '2026-12-22' }] },
    ]);
    const r = await verifyProject(p, { explore: false, viewports: false });
    const by = Object.fromEntries(r.browser.testResults.map((x) => [x.name, x]));
    const failMsg = (n) => (by[n].steps.find((s) => !s.ok) || {}).msg || '';

    assert.equal(by['조건을 채우고 빌려주기'].ok, true, failMsg('조건을 채우고 빌려주기'));
    assert.equal(by['select 동작으로 고르기'].ok, true, failMsg('select 동작으로 고르기'));
    assert.equal(by['팝업을 열고 확인'].ok, true, failMsg('팝업을 열고 확인'));
    assert.equal(by['날짜 칸에 날짜'].ok, true, failMsg('날짜 칸에 날짜'));

    // 없는 보기: 지금 있는 보기를 알려 주는 진짜 실패
    assert.equal(by['없는 보기 고르기'].ok, false);
    assert.match(failMsg('없는 보기 고르기'), /고르기 상자에 "현미경" 보기가 없음 \(지금 있는 보기: 기구를 골라 주세요, 비커 \(남은 6\), 스탠드 \(남은 6\)\)/);
    assert.ok(!by['없는 보기 고르기'].suspect);

    // 점검 순서가 틀린 것: 앱 문제로 세지 않음
    for (const [name, issue, why] of [
      ['곧장 잠긴 화면으로', 'gated', /조건을 채우는 단계 없이/],
      ['잠긴 화면의 단추를 바로 누름', 'gated', /조건을 채우는 단계 없이/],
      ['닫힌 팝업 안 단추', 'hidden-at-start', /팝업 창 안의 요소라 안 보이는 것이 맞아요/],
      ['접힌 칸 안 단추', 'hidden-at-start', /접힌 칸 안의 요소라/],
      ['날짜 칸에 글', 'bad-value', /받을 수 없는 값/],
    ]) {
      assert.equal(by[name].ok, false, name);
      assert.equal(by[name].testIssue, issue, `${name}: ${failMsg(name)}`);
      assert.match(by[name].suspect, why, name);
    }
    assert.match(failMsg('곧장 잠긴 화면으로'), /"측정" 화면에 들어가지 못함 — 앱이 "준비" 화면으로 돌려보냄/);

    // 무엇인가 한 뒤에도 못 들어가면 앱 문제일 수 있으니 그대로 실패
    assert.equal(by['하나만 체크하고 들어가기'].ok, false);
    assert.ok(!by['하나만 체크하고 들어가기'].suspect);

    const c = countVerifyIssues(r);
    assert.equal(c.testFail, 2, '진짜 실패는 둘(없는 보기·하나만 체크)');
    assert.equal(c.testSuspect, 5);
    assert.equal(r.staleTests, '', '점검 순서가 틀린 것은 "사라진 요소를 찾는 낡은 테스트"로 세지 않음');
    assert.match(easyTestFail(by['하나만 체크하고 들어가기']), /"측정" 화면에 들어가지 못했어요/);
    assert.match(easyTestFail(by['없는 보기 고르기']), /고르기 상자에 "현미경" 보기가 없어요/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('화면 크기 점검: 잠긴 화면도 화면만 열어서 재고 찍고, 휴대폰에서 많이 비는 칸을 짚는다', { timeout: 180000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const { checkViewports } = await import('../lib/viewport-check.js');
  const { p, dir } = await makeProject();
  try {
    // 측정 화면: 휴대폰 배치에서 6줄 높이(약 330px)인데 내용은 메뉴 한 줄 (컴퓨터의 왼쪽 메뉴를 휴대폰에서 한 줄로 쌓았을 때와 같은 모양)
    const layout = await p.getLayout();
    layout.screens[1].breakpoints = { mobile: { grid: { cols: 12, rows: 6, gap: 8, fill: false, rowHeight: 48 }, regions: { 'measure-form': { x: 0, y: 0, w: 12, h: 6 } } } };
    await p.saveLayout(layout);
    await p.writeRegion('measure-form', { html: '<nav><button type="button" id="mf-a" style="min-height:44px">빌려주기</button><button type="button" id="mf-b" style="min-height:44px">돌려받기</button></nav>', css: ':scope { background: #fff; }', js: '' }, { backup: false });
    const r = await checkViewports(p, browser, { shotsDir: path.join(dir, 'shots') });
    assert.equal(r.error, undefined);
    assert.deepEqual(r.gated, ['measure'], '잠긴 화면을 알아봄');
    const empty = r.issues.filter((i) => i.kind === 'phone-empty');
    assert.equal(empty.length, 1, JSON.stringify(r.issues.map((i) => `${i.viewport}/${i.region}/${i.kind}`)));
    assert.equal(empty[0].region, 'measure-form', '돌아간 준비 화면이 아니라 측정 화면의 칸을 잼');
    assert.equal(empty[0].level, 'warn');
    assert.match(empty[0].message, /비어 있습니다/);
    assert.equal(empty[0].viewport, 'phone', '휴대폰 크기에서만');
    // 화면 그림: "측정" 그림에 측정 화면이 찍힘 (돌려보내진 "준비" 화면과 그림이 달라야 함)
    const shot = (screen) => r.shots.find((s) => s.viewport === 'phone' && s.screen === screen);
    const [a, b] = await Promise.all([fs.readFile(path.join(dir, 'shots', shot('준비').file)), fs.readFile(path.join(dir, 'shots', shot('측정').file))]);
    assert.ok(!a.equals(b), '준비와 측정의 그림이 같으면 측정 화면을 못 연 것');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ④ 숫자 표기만 다른 것 (초보 교사 흐름 검증에서도 같은 헛경보): AI 가 짠 점검 순서가 "2 cm"·"1000원"·"3.333"처럼
//    자릿수·쉼표·띄어쓰기를 짐작으로 적어, 화면의 "2.00 cm"·"1,000원"·"3.33"을 틀렸다고 하고 멀쩡한 칸을 고치게 했다
test('글자 확인: 숫자 표기만 다르면 같은 값, 값이 다르면 그대로 실패', () => {
  const same = [
    ['길이: 2.00 cm', '2 cm'], ['길이: 2 cm', '2.00 cm'], ['합계 1,000원', '1000원'], ['합계 1000원', '1,000원'], ['1,234,567원', '1234567원'],
    ['평균 3.33 cm', '평균 3.333 cm'], ['평균 3.3', '3.333'], ['평균 3.30', '3.296'], ['주기 1.42 s', '1.42s'], ['−3.50 ℃', '-3.5℃'], ['2개 남음', '2 개 남음'],
    ['값 2.4', '2'], // 원래도 "들어 있으면 통과"
  ];
  for (const [shown, want] of same) assert.equal(ideTextHas(shown, want), true, `"${shown}" 에서 "${want}"`);
  const differ = [
    ['값 2', '2.4'], ['값 2.5', '2.4'], ['12명', '15명'], ['1, 2, 3', '12'], ['평균 3.30', '3.34'], ['주기 1.42 s', '1.4s'], ['3.14', '3.146'],
    ['1', '0.5'], // 화면이 소수 자리를 보여 주지 않으면 반올림으로 맞춰 주지 않는다
    ['합계 1,000원', '합계 100원'],
  ];
  for (const [shown, want] of differ) assert.equal(ideTextHas(shown, want), false, `"${shown}" 에서 "${want}"`);
  assert.equal(ideNumNorm('  1,000.50  원 '), '1000.5원');
  assert.equal(ideNumNorm('1, 2, 3'), '1, 2, 3', '목록의 쉼표는 그대로');
  // 미리보기 안 실행기·실제 브라우저 실행기 둘 다 같은 함수를 쓴다
  assert.match(STEP_HELPERS, /function ideTextHas\(/);
  assert.match(testRunnerScript({ name: 't', steps: [] }, 0), /ideTextHas\(t, v\)/);
});

test('써 보는 순서: 숫자 표기만 다른 기대 값은 통과하고, 다른 값은 잡는다 (실제 브라우저)', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-number-format-'));
  const p = new Project(dir);
  const one = { name: '숫자 표기', grid: { cols: 12, rows: 12 }, regions: [{ id: 'nums', title: '결과', x: 0, y: 0, w: 12, h: 12 }] };
  try {
    await p.init(one);
    await p.saveLayout(one);
    await p.writeRegion('nums', {
      html: '<section><p id="n-avg">평균: 3.33 cm</p><p id="n-sum">합계 1,000원</p><p id="n-len">길이 2.00 cm</p><label>횟수 <input id="n-in" type="number" value="2.0"></label></section>',
      css: 'p { margin: 4px 0; }', js: '',
    }, { backup: false });
    const expect = (selector, value, action = 'expectText') => ({ action, selector, value });
    await p.writeTests([
      { name: '표기만 다른 숫자', steps: [expect('#n-avg', '평균: 3.333 cm'), expect('#n-sum', '1000원'), expect('#n-len', '2 cm'), expect('#n-in', '2', 'expectValue')] },
      { name: '길이가 다른 값', steps: [expect('#n-len', '2.4 cm')] },
      { name: '평균이 다른 값', steps: [expect('#n-avg', '3.34')] },
    ]);
    const r = await verifyProject(p, { explore: false, viewports: false });
    const by = Object.fromEntries(r.browser.testResults.map((x) => [x.name, x]));
    const failMsg = (n) => (by[n].steps.find((s) => !s.ok) || {}).msg || '';
    assert.equal(by['표기만 다른 숫자'].ok, true, failMsg('표기만 다른 숫자'));
    assert.equal(by['길이가 다른 값'].ok, false);
    assert.match(failMsg('길이가 다른 값'), /"2\.4 cm" 가 없음 \(실제: "길이 2\.00 cm"\)/);
    assert.equal(by['평균이 다른 값'].ok, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
