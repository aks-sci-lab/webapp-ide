// ✅ 점검이 스스로 고칠 때: 고친 뒤에도 같은 문제가 그대로면 되풀이하지 않고 멈춰서 알리는지,
// AI 가 코드를 그대로 뒀는데 "고쳤어요"라고 적지 않는지 (public/editor.js 의 runTwoRoundVerify + 되풀이 지킴이).
//
// 2026-12-22 진짜 AI 검증: 점검이 찾은 문제 5건이 모두 점검 쪽 잘못이었는데, 멀쩡한 칸을 거듭 고치고
// 바뀐 것이 없어도 "칸을 고쳤어요"라고 적었다. 주인 2026-12-23 "고칠건 다 고쳐" → 되풀이하지 않고 알리기.
//
// editor.js 는 화면 전체라 통째로 불러올 수 없어, test/editor-stop.test.js 처럼 함수 글만 떼어 가짜 화면 위에서 돌린다.
// 지킴이(session-panel.js)는 진짜를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { softenRepeatedFindings, noteFixResult, codeSig } from '../public/session-panel.js';
import { buildVerifyFailureBriefing } from '../public/app-verifier.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = fs.readFileSync(path.join(root, 'public', 'editor.js'), 'utf8');

function fnSource(name) {
  const m = new RegExp(`^(?:async )?function ${name}\\(`, 'm').exec(SRC);
  assert.ok(m, `editor.js 에서 ${name} 함수를 찾지 못했어요`);
  const end = SRC.indexOf('\n}\n', m.index);
  assert.ok(end > 0);
  return SRC.slice(m.index, end + 2);
}
const MAX_ROUNDS = Number(/^const VERIFY_MAX_ROUNDS = (\d+);/m.exec(SRC)?.[1]);
const FNS = ['startWfProgress', 'tickWfProgress', 'stopWfProgress', 'repeatGuard', 'noteFix', 'guardStopNote', 'fixResultLine', 'runTwoRoundVerify'];

function load(deps) {
  const noop = () => {};
  const scope = new Proxy(deps, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : noop),
  });
  const body = `with (scope) {
    let wfProgTimer = null;
    ${FNS.map(fnSource).join('\n')}
    return { ${FNS.join(', ')} };
  }`;
  return new Function('scope', body)(scope);
}

// 가짜 화면: 칸 a·b. findings(n) = n번째 점검이 찾은 문제 (칸 → 글 목록), fix(rid, n) = AI 가 고친 결과
function world({ findings, fix }) {
  const w = { verifies: 0, made: [], logs: [], news: [], briefingArgs: null };
  const proj = { wfBusy: false, wfAborted: false, wfAbortCtrl: null, wfProgress: null, wf: { step: 5, checklist: [] } };
  const state = { verify: {}, files: { a: { html: '<p>a</p>', css: '', js: 'a0' }, b: { html: '<p>b</p>', css: '', js: 'b0' } } };
  const titles = { a: '안전 확인', b: '측정' };
  const deps = {
    proj, state,
    VERIFY_MAX_ROUNDS: MAX_ROUNDS,
    softenRepeatedFindings, noteFixResult, codeSig,
    buildVerifyFailureBriefing: (...args) => { w.briefingArgs = args; return buildVerifyFailureBriefing(...args); },
    inspector: { querySelector: () => null },
    setInterval: () => 1, clearInterval: () => {},
    allRegions: () => [{ id: 'a', title: titles.a }, { id: 'b', title: titles.b }],
    isContainer: () => false,
    region: (id) => ({ id, title: titles[id] }),
    esc: String,
    verifyDataContextNote: () => '',
    originalRequest: () => '실험 앱',
    liveNews: (icon, text) => w.news.push(`${icon} ${text}`),
    toast: (text) => { w.toast = text; },
    // 점검 보고서 → 칸마다 문제: 가짜 보고서에 그대로 실어 둔다
    extractFailingRegions: (report) => new Map(Object.entries(report.found || {})),
    api: async (method, url) => {
      if (url === '/api/workflow/verify-features') {
        w.verifies++;
        const found = findings(w.verifies, state) || {};
        const ok = !Object.keys(found).length;
        return { workflow: { step: 5, checklist: [], deployReady: ok }, report: { ok, found, browser: { testResults: [] } } };
      }
      if (url === '/api/tests/generate') return { tests: [{ name: '써 보기' }] };
      return {};
    },
    generateRegion: async (rid, request) => {
      w.made.push({ rid, request });
      return fix(rid, w.made.length, state);
    },
  };
  Object.assign(w, { proj, state }, load(deps));
  w.run = () => w.runTwoRoundVerify({ onLog: (line) => w.logs.push(line) });
  return w;
}
const BLANK = '화면 "측정"이 빈 화면으로 표시됩니다 (화면의 모든 영역이 보이지 않음). CSS display/visibility/높이를 확인해 화면에 정상 표시되도록 수정하세요';

test('AI 가 코드를 그대로 두면: 같은 문제를 다시 보내지 않고 멈추고, "수정 완료"라고 적지 않는다', async () => {
  const w = world({
    findings: () => ({ b: [BLANK] }), // 점검이 틀려서 늘 같은 말을 함
    fix: () => ({ ok: true, same: true }), // AI: 코드가 맞아서 그대로 둠
  });
  await w.run();
  assert.equal(w.made.length, 1, '같은 문제는 한 번만 보낸다 (예전에는 원래 글로 두 번)');
  assert.equal(w.verifies, 3, '빠르게 보기 2번 + 눌러 보기 1번에서 멈춤');
  assert.ok(!w.logs.join('').includes('자동 수정 완료'), '바뀐 것이 없는데 고쳤다고 적으면 안 돼요');
  const why = w.briefingArgs[3];
  assert.match(why, /"측정" 칸은 AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못했어요/);
  assert.match(w.proj.wfVerifyBriefing.summary, /점검이 틀렸을 수도/);
  assert.ok(w.news.some((n) => /고칠 곳을 찾지 못했어요/.test(n)), '만드는 중 진행판에도 알림');
  assert.equal(w.proj.wf.deployReady, false);
});

test('AI 가 고쳤는데도 같은 문제가 그대로면: 한 번 더 보내지 않고 멈춰서 알린다', async () => {
  const w = world({
    findings: () => ({ b: [BLANK] }),
    fix: (rid, n, state) => { state.files[rid] = { ...state.files[rid], js: `fixed${n}` }; return { ok: true, same: false }; },
  });
  await w.run();
  assert.equal(w.made.length, 1, '고친 뒤에도 그대로면 되풀이하지 않는다 (예전에는 부드러운 메모로 한 번 더)');
  assert.equal(w.verifies, 3);
  assert.match(w.briefingArgs[3], /"측정" 칸은 고친 뒤에도 같은 문제가 그대로예요/);
  assert.match(w.toast, /멈췄어요/);
});

test('고치기가 실패(오류)한 것은 한 번 더 보내고, 그래도 안 되면 그만둔다', async () => {
  const w = world({
    findings: () => ({ a: ['단추를 눌러도 아무 일이 없어요'] }),
    fix: () => ({ ok: false, error: 'AI 와 연결이 끊겼어요' }),
  });
  await w.run();
  assert.equal(w.made.length, 2, '실패한 고치기는 원래 글로 한 번 더');
  assert.ok(w.made.every((m) => !m.request.includes('점검이 틀렸을 수도')));
  assert.match(w.briefingArgs[3], /같은 결과가 세 번째/);
});

test('진짜 문제는 그대로 고친다: 고치면 통과하고, 새 문제가 나오면 그 칸도 고친다', async () => {
  const w = world({
    // 1번째 점검: a 문제 → 고침 → 2번째(빠르게 다시): 통과 → 3번째(눌러 보기): b 에 새 문제 → 고침 → 4번째: 통과
    findings: (n) => (n === 1 ? { a: ['저장 단추를 누르면 오류: x is not defined'] } : n === 3 ? { b: ['동작 테스트 "기록 넣기" 실패: expectText(#list) — 기대한 글이 없음'] } : {}),
    fix: (rid, n, state) => { state.files[rid] = { ...state.files[rid], js: `fixed${n}` }; return { ok: true, same: false }; },
  });
  await w.run();
  assert.deepEqual(w.made.map((m) => m.rid), ['a', 'b']);
  assert.equal(w.verifies, 4);
  assert.equal(w.proj.wf.deployReady, true);
  assert.equal(w.proj.wfVerifyBriefing, null);
  assert.equal(w.logs.join('').match(/자동 수정 완료/g).length, 1, '2단계에서 고친 칸 하나');
});

test('한 칸은 그대로여도 다른 칸의 새 문제는 계속 고친다 (멈춰 둔 칸만 건너뜀)', async () => {
  let bFixed = false;
  const w = world({
    findings: (n) => ({ a: ['늘 같은 헛경보'], ...(n >= 3 && !bFixed ? { b: ['저장 단추를 누르면 오류'] } : {}) }),
    fix: (rid, n, state) => {
      if (rid === 'a') return { ok: true, same: true };
      bFixed = true;
      state.files.b = { ...state.files.b, js: 'fixed' };
      return { ok: true, same: false };
    },
  });
  await w.run();
  assert.deepEqual(w.made.map((m) => m.rid), ['a', 'b'], 'a 는 한 번만, b 는 새 문제라 고침');
  assert.equal(w.verifies, 4, '빠르게 2번 + 눌러 보기 2번(b 고친 뒤 a 만 남아 멈춤)');
  assert.match(w.briefingArgs[3], /"안전 확인" 칸은 AI 가 코드를 살펴봤지만/);
});
