// 실제 브라우저로 눌러 보는 검사를 못 했을 때 "통과"라고 하지 않는지
// (앱 5개 시뮬 2026-12-18 단점 3: 브라우저 시험이 0개 돌았는데 "✅ 검증 통과 (오류 0건, 테스트 0/0)"·기능 62개 모두 "확인됨")
import test from 'node:test';
import assert from 'node:assert/strict';

import { reconcileChecklist, DEFAULT_WORKFLOW } from '../lib/workflow.js';
import { verifyVerdict, notPressedNote, renderVerifyReport } from '../public/app-verifier.js';
import { renderProjectHub } from '../public/project-hub.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const files = { a: { html: '<button id="a-go">시작</button>' }, b: { html: '<p>결과</p>' } };
const checklist = [{ region: 'a', name: '타이머 시작' }, { region: 'b', name: '결과 보기' }];
const base = { ok: true, project: '앱', regions: 2, syntaxErrors: [], duplicateIds: [], securityIssues: [], connectionIssues: [], localCompatibility: { canRunLocally: true, status: 'local-ready', label: '네', issues: [] } };
const noBrowser = { ...base, browser: null, browserRan: false, browserError: '이 컴퓨터에서 Edge/Chrome 을 찾지 못해 실제 브라우저 검사는 건너뛰었습니다', testsUnchecked: 14 };
const withBrowser = { ...base, browser: { runtimeErrors: [], blankScreens: [], regionsMounted: [], testResults: [{ name: 't', ok: true, steps: [{ ok: true, region: 'a', msg: '눌림' }] }] }, browserRan: true, browserError: '', testsUnchecked: 0 };

test('기능 목록: 눌러 보지 못했으면 "코드만 확인"으로 남기고, 눌러 봤으면 예전처럼 확인', () => {
  const off = reconcileChecklist(checklist, noBrowser, files);
  assert.equal(off.pressed, false);
  assert.equal(off.deployReady, true, '브라우저가 없는 컴퓨터·웹 버전에서도 내보낼 수는 있어야 함');
  for (const f of off.checklist) {
    assert.equal(f.verified, true);
    assert.equal(f.pressed, false);
    assert.match(f.note, /코드만 확인/);
  }
  const on = reconcileChecklist(checklist, withBrowser, files);
  assert.equal(on.pressed, true);
  for (const f of on.checklist) {
    assert.equal(f.pressed, true);
    assert.equal(f.note, '');
  }
  assert.equal(DEFAULT_WORKFLOW.lastVerifyPressed, null, '예전 프로젝트는 모름(null) — 화면은 예전처럼 보임');
});

test('판정 글: 통과 · 글로 하는 검사만 통과 · 고칠 곳 있음을 가른다', () => {
  assert.equal(verifyVerdict(withBrowser).kind, 'pass');
  assert.equal(verifyVerdict(noBrowser).kind, 'code-only');
  assert.match(verifyVerdict(noBrowser).text, /눌러 보는 검사는 못 했어요/);
  assert.equal(verifyVerdict({ ...noBrowser, ok: false }).kind, 'fail');
  assert.equal(verifyVerdict(null).kind, 'fail');
  assert.match(notPressedNote(noBrowser), /Edge\/Chrome 을 찾지 못해/);
  assert.match(notPressedNote(noBrowser), /미리보기에서 직접 눌러/);
  assert.equal(notPressedNote(withBrowser), '');
  // 빠른 점검(눌러 보는 검사를 일부러 건너뜀)은 "못 했어요"가 아니라 "하지 않았어요"
  const quick = { ...noBrowser, browserAsked: false, browserError: '' };
  assert.equal(verifyVerdict(quick).kind, 'code-only');
  assert.match(verifyVerdict(quick).text, /빠른 점검이라 눌러 보는 검사는 하지 않았어요/);
  assert.match(notPressedNote(quick), /전체 점검을 하면/);
});

test('점검 창: 눌러 보지 못했으면 초록 "모든 핵심 검증 통과" 대신 노란 표시와 못 돌린 테스트 수', () => {
  const chip = (id) => `<span>${esc(id)}</span>`;
  const off = renderVerifyReport(noBrowser, esc, chip);
  assert.doesNotMatch(off, /모든 핵심 검증 통과/);
  assert.match(off, /verify-badge warn/);
  assert.match(off, /글로 하는 검사만 통과/);
  assert.match(off, /못 돌림 14개/);
  assert.match(off, /동작 테스트 14개가 있지만 이번에는 하나도 돌리지 못했습니다/);
  const on = renderVerifyReport(withBrowser, esc, chip);
  assert.match(on, /✅ 모든 핵심 검증 통과/);
  assert.doesNotMatch(on, /verify-badge warn/);
  // 고칠 곳이 있으면 눌러 봤든 아니든 빨간 표시
  assert.match(renderVerifyReport({ ...noBrowser, ok: false, syntaxErrors: [{ region: 'a', file: 'script.js', error: 'x' }] }, esc, chip), /verify-badge err/);
});

// (2026-12-23 초보 선생님 흐름 고침 3차: 카드의 말을 "코드만 점검" → "글로만 점검"으로 — 화면 글에 코딩 용어를 쓰지 않음)
test('프로젝트 카드: 마지막 점검이 글로 하는 검사만이었으면 "점검 통과" 대신 "글로만 점검"', () => {
  const card = (extra) => renderProjectHub({ current: 'x', esc, details: [{ name: 'my-app', title: '앱', regionsCount: 2, grid: { cols: 12, rows: 12 }, regions: [], workflowStep: 6, checklistTotal: 2, checklistVerified: 2, deployReady: true, ...extra }] });
  assert.match(card({ verifyPressed: false }), /🟡 글로만 점검/);
  assert.doesNotMatch(card({ verifyPressed: false }), /코드만/);
  assert.doesNotMatch(card({ verifyPressed: false }), /✅ 점검 통과/);
  assert.match(card({ verifyPressed: true }), /✅ 점검 통과/);
  assert.match(card({}), /✅ 점검 통과/, '예전 서버 답(값 없음)은 예전처럼');
});

test('대화칸의 "고친 뒤 점검" 한 줄: 눌러 보지 못했으면 그렇게 적는다', async () => {
  const { checkLine, isCheckLine } = await import('../public/chatflow.js');
  const off = checkLine({ totalErrors: 0 }, { where: '타이머', notPressed: true });
  assert.equal(off.text, '✅ 고친 뒤 점검: 문제없어요 (타이머) · 글로 하는 검사만 했어요(눌러 보지는 못했어요)');
  assert.ok(isCheckLine(off.text), '"결과 보기" 단추는 그대로 붙음');
  assert.equal(checkLine({ totalErrors: 0 }, { quick: true, notPressed: true }).text, '✅ 고친 뒤 점검: 문제없어요 · 빠르게만 봤어요', '일부러 빠르게만 본 때는 그 말만');
  assert.equal(checkLine({ totalErrors: 0 }, { where: '타이머' }).text, '✅ 고친 뒤 점검: 문제없어요 (타이머)');
});
