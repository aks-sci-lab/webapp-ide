// ⏹ 멈춤을 누른 뒤에 일이 다시 이어지지 않는지 (public/editor.js 의 만들기·자동 점검 흐름).
// 단계가 바뀔 때 부르는 startWfProgress 는 멈춤 표시(proj.wfAborted)를 지운다. 그래서 단계 사이에
// 멈춤을 확인하지 않고 넘어가면, 멈췄는데도 다음 단계의 AI 작업이 이어졌다
// (자동 점검 1단계에서 멈추면 2단계가 그대로 돌았다 — 따로 한 검증에서 찾은 것).
//
// editor.js 는 화면 전체라 여기서 통째로 불러올 수 없다. 그래서 함수 글만 떼어 내어
// 가짜 화면·가짜 서버와 함께 돌려 본다 (진짜 글을 그대로 돌리므로, 글이 바뀌면 이 시험도 따라간다).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = fs.readFileSync(path.join(root, 'public', 'editor.js'), 'utf8');

// 맨 바깥에 적힌 함수 하나의 글 (맨 앞 칸에서 시작해 맨 앞 칸의 } 로 끝남)
function fnSource(name) {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(SRC);
  assert.ok(m, `editor.js 에서 ${name} 함수를 찾지 못했어요`);
  const end = SRC.indexOf('\n}\n', m.index);
  assert.ok(end > 0);
  return SRC.slice(m.index, end + 2);
}
// ⏹ 작업 중단 단추가 하는 일 (누름 처리 안의 한 묶음)
function stopButtonSource() {
  const head = "if (t.id === 'btnWfAbort') {";
  const at = SRC.indexOf(head);
  assert.ok(at > 0, 'editor.js 에서 ⏹ 작업 중단 단추 처리를 찾지 못했어요');
  return SRC.slice(at + head.length, SRC.indexOf('\n  }\n', at));
}
const MAX_ROUNDS = Number(/^const VERIFY_MAX_ROUNDS = (\d+);/m.exec(SRC)?.[1]);

const FNS = ['startWfProgress', 'tickWfProgress', 'stopWfProgress', 'runTwoRoundVerify', 'runWfAutopilot', 'guideBuild'];

// 함수들을 가짜 화면 위에 올린다. deps 에 없는 이름(그리기·기록 같은 화면 일)은 아무 일도 안 하는 함수가 된다.
function load(deps) {
  const noop = () => {};
  const scope = new Proxy(deps, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : noop),
  });
  const body = `with (scope) {
    let wfProgTimer = null;
    ${FNS.map(fnSource).join('\n')}
    function pressStop() {${stopButtonSource()}\n}
    return { ${FNS.join(', ')}, pressStop };
  }`;
  return new Function('scope', body)(scope);
}

// 가짜 화면 하나: 칸 하나(a)짜리 앱, 점검은 늘 "안 되는 곳 있음"으로 답해서 고치기까지 가게 한다
function world() {
  const w = {
    calls: [], // 서버에 보낸 요청 ("POST /api/…")
    made: [], // AI 에게 만들기·고치기를 시킨 칸
    on: {}, // 요청·칸 만들기가 도는 동안 끼워 넣을 일 (멈춤 누르기)
  };
  const proj = { loaded: true, wfBusy: false, wfAborted: false, wfAbortCtrl: null, wfProgress: null, wfBuildLog: '', tab: 'workflow',
    wf: { step: 5, workload: '출석부', checklist: [], distributed: [{ region: 'a', prompt: '출석 칸' }] } };
  const state = { verify: {}, files: {}, layout: { name: '시험앱' }, selected: null, parallelMode: false, path: [] };
  const workflow = () => ({ step: 5, workload: '출석부', checklist: [], distributed: [{ region: 'a', prompt: '출석 칸' }], deployReady: false, proposed: {} });
  const deps = {
    proj, state,
    VERIFY_MAX_ROUNDS: MAX_ROUNDS,
    inspector: { querySelector: () => null },
    setInterval: () => 1, clearInterval: () => {}, clearTimeout: () => {},
    allRegions: () => [{ id: 'a', title: '출석' }],
    isContainer: () => false,
    region: () => ({ id: 'a', title: '출석' }),
    hasCode: () => false,
    esc: String,
    verifyDataContextNote: () => '',
    originalRequest: () => '출석부',
    repeatGuard: () => (failing) => failing,
    extractFailingRegions: () => new Map([['a', ['단추를 눌러도 아무 일이 없어요']]]),
    buildVerifyFailureBriefing: () => ({ summary: '안 되는 곳이 남았어요', reasons: [], fixText: '' }),
    isConnectionError: () => false,
    activeScreenOf: () => ({ id: 'main' }),
    loadRegion: async (id) => { await w.on.loadRegion?.(id); },
    refreshSessions: async () => {},
    api: async (method, url) => {
      const key = `${method} ${url}`;
      w.calls.push(key);
      await w.on[key]?.();
      if (url === '/api/workflow/verify-features') return { workflow: workflow(), report: { ok: false } };
      if (url === '/api/workflow/propose-layout') return workflow();
      if (url === '/api/workflow/apply-layout' || url === '/api/workflow/distribute') return { layout: state.layout, workflow: workflow() };
      if (url === '/api/tests/generate') return { tests: [] };
      return {};
    },
    generateRegion: async (rid) => {
      w.made.push(rid);
      await w.on.generateRegion?.(rid);
      return { ok: true };
    },
  };
  Object.assign(w, { proj, state }, load(deps));
  return w;
}
const count = (w, key) => w.calls.filter((c) => c === key).length;
const VERIFY = 'POST /api/workflow/verify-features';
const GENERATE = 'POST /api/tests/generate';

test('가짜 화면이 제대로 도는지: 멈추지 않으면 자동 점검이 2단계까지 가서 고치기를 되풀이한다', async () => {
  assert.ok(MAX_ROUNDS >= 2);
  const w = world();
  await w.runTwoRoundVerify();
  assert.equal(count(w, GENERATE), 1, '2단계에서 AI 가 써 보는 순서를 만들어야 해요');
  assert.equal(count(w, VERIFY), 2 + MAX_ROUNDS, '1단계 두 번 + 2단계 끝까지');
  assert.equal(w.made.length, 1 + (MAX_ROUNDS - 1), '1단계 고치기 한 번 + 2단계 고치기');
  assert.equal(w.proj.wfAborted, false);
});

test('자동 점검 1단계에서 멈추면 2단계로 넘어가지 않는다 (점검이 도는 동안 멈춤)', async () => {
  const w = world();
  w.on[VERIFY] = () => { if (count(w, VERIFY) === 1) w.pressStop(); };
  await w.runTwoRoundVerify();
  assert.equal(w.proj.wfAborted, true, '멈춤 표시가 지워지면 안 돼요');
  assert.equal(count(w, GENERATE), 0, '멈췄는데 2단계의 AI 작업(써 보는 순서 만들기)이 시작됐어요');
  assert.equal(count(w, VERIFY), 1);
  assert.deepEqual(w.made, [], '멈췄는데 AI 에게 고치기를 시켰어요');
  assert.equal(w.proj.wfProgress, null, '멈춘 뒤에 진행 표시가 다시 나타나면 안 돼요');
});

test('자동 점검 1단계의 빠른 고치기 도중에 멈춰도 2단계로 넘어가지 않는다', async () => {
  const w = world();
  w.on.generateRegion = () => w.pressStop();
  await w.runTwoRoundVerify();
  assert.equal(w.proj.wfAborted, true);
  assert.deepEqual(w.made, ['a'], '멈춘 그 한 번 말고는 더 고치지 않아야 해요');
  assert.equal(count(w, GENERATE), 0);
  assert.equal(count(w, VERIFY), 1);
});

test('자동 점검 2단계에서 멈추면 더 눌러 보지도 고치지도 않는다', async () => {
  const w = world();
  w.on[GENERATE] = () => w.pressStop();
  await w.runTwoRoundVerify();
  assert.equal(w.proj.wfAborted, true);
  assert.equal(count(w, VERIFY), 2, '1단계의 두 번 뒤로는 더 점검하지 않아야 해요');
  assert.equal(w.made.length, 1, '1단계의 고치기 한 번 뒤로는 더 고치지 않아야 해요');

  // 2단계의 점검이 도는 동안 멈춘 때
  const w2 = world();
  w2.on[VERIFY] = () => { if (count(w2, VERIFY) === 3) w2.pressStop(); };
  await w2.runTwoRoundVerify();
  assert.equal(w2.proj.wfAborted, true);
  assert.equal(count(w2, VERIFY), 3);
  assert.equal(w2.made.length, 1);
});

test('한 번에 자동으로 만들기: 칸을 만들기 전(백업하는 동안)에 멈추면 칸을 만들지 않는다', async () => {
  const w = world();
  w.on['POST /api/snapshots'] = () => w.pressStop();
  const out = await w.runWfAutopilot({ skipDistribute: true, resumeOnly: true });
  assert.equal(w.proj.wfAborted, true, '멈춤 표시가 지워지면 안 돼요');
  assert.deepEqual(w.made, [], '멈췄는데 칸을 만들기 시작했어요');
  assert.equal(count(w, VERIFY), 0);
  assert.equal(out.ok, false);
  assert.equal(out.error, '', '멈춘 것은 오류가 아니에요');

  // 멈추지 않으면 칸을 만들고 점검까지 간다 (위 확인이 헛돌지 않게)
  const w2 = world();
  const out2 = await w2.runWfAutopilot({ skipDistribute: true, resumeOnly: true });
  assert.equal(w2.made[0], 'a');
  assert.ok(count(w2, VERIFY) >= 1);
  assert.equal(out2.ok, true);
});

test('길잡이로 만들기: 화면을 놓는 동안 멈추면 자동 제작을 시작하지 않는다', async () => {
  const w = world();
  w.on.loadRegion = () => w.pressStop();
  await assert.rejects(w.guideBuild('출석부'), { name: 'AbortError' });
  assert.equal(w.proj.wfAborted, true);
  assert.equal(count(w, 'PUT /api/layout'), 0, '멈췄는데 자동 제작이 시작됐어요');
  assert.deepEqual(w.made, []);

  const w2 = world();
  await w2.guideBuild('출석부');
  assert.equal(count(w2, 'PUT /api/layout'), 1);
  assert.equal(w2.made[0], 'a');
});
