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
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';
import { countVerifyIssues, easyTestFail, renderVerifyReport } from '../public/app-verifier.js';
import { extractFailingRegions } from '../public/session-panel.js';

const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
const layout = {
  name: '잠금 앱', mode: 'grid', grid,
  screens: [
    { id: 'prep', title: '준비', grid, regions: [{ id: 'prep-safety', title: '안전 확인', x: 0, y: 0, w: 12, h: 8 }] },
    { id: 'measure', title: '측정', grid, regions: [{ id: 'measure-form', title: '빌려주기', x: 0, y: 0, w: 12, h: 8 }] },
  ],
};
const box = ':scope { height: 100%; background: #fff; }';
const SAFETY_HTML = `<h2>안전 확인</h2>
<label><input type="checkbox" id="ps-1"> 보안경을 썼어요</label>
<label><input type="checkbox" id="ps-2"> 추를 살살 걸어요</label>
<label><input type="checkbox" id="ps-3"> 발 위에 떨어뜨리지 않아요</label>
<input type="date" id="ps-date">
<button type="button" id="ps-go">측정하러 가기</button>
<button type="button" id="ps-help">도움말</button>
<dialog id="ps-dlg"><h3>도움말</h3><button type="button" id="ps-dlg-ok">확인</button></dialog>
<details id="ps-more"><summary>더 보기</summary><button type="button" id="ps-more-btn">자세히</button></details>`;
// 세 가지를 모두 체크하기 전에는 다른 화면으로 못 간다 (앱의 화면 잠금)
const SAFETY_JS = `const boxes = [...root.querySelectorAll('input[type=checkbox]')];
const ok = () => boxes.every((b) => b.checked);
app.on('screen:change', (s) => { if (s !== 'prep' && !ok()) setTimeout(() => app.navigate('prep'), 0); });
root.querySelector('#ps-go').addEventListener('click', () => app.navigate('measure'));
root.querySelector('#ps-help').addEventListener('click', () => root.querySelector('#ps-dlg').showModal());`;
const FORM_HTML = `<h2>빌려주기</h2>
<select id="mf-item"></select>
<button type="button" id="mf-add">빌려주기</button>
<p id="mf-msg"></p>`;
// 보기 값은 열 때마다 달라지는 번호 (점검 순서는 보이는 글로 골라야 한다)
const FORM_JS = `const items = [{ id: 'k' + Math.random().toString(36).slice(2), name: '비커' }, { id: 'k' + Math.random().toString(36).slice(2), name: '스탠드' }];
const sel = root.querySelector('#mf-item');
sel.innerHTML = '<option value="">기구를 골라 주세요</option>' + items.map((i) => '<option value="' + i.id + '">' + i.name + ' (남은 6)</option>').join('');
root.querySelector('#mf-add').addEventListener('click', () => {
  const it = items.find((i) => i.id === sel.value);
  root.querySelector('#mf-msg').textContent = it ? it.name + ' 빌려줌' : '기구를 골라 주세요';
});`;

async function makeProject() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-false-alarm-'));
  const p = new Project(dir);
  await p.init(layout);
  await p.saveLayout(layout);
  await p.writeRegion('prep-safety', { html: SAFETY_HTML, css: box, js: SAFETY_JS }, { backup: false });
  await p.writeRegion('measure-form', { html: FORM_HTML, css: box, js: FORM_JS }, { backup: false });
  return { p, dir };
}
const unlock = ['#ps-1', '#ps-2', '#ps-3'].map((selector) => ({ action: 'click', selector, value: '' }));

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
