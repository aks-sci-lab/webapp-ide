// 자동 수정 루프가 같은 점검 결과를 같은 영역에 되풀이해 보내지 않는지 (2026-12-09 실험 길잡이: 한 영역이 같은 요청을 3~5번 받음)
import test from 'node:test';
import assert from 'node:assert/strict';
import { softenRepeatedFindings, codeSig, noteFixResult, findingKey, SOFT_NOTE } from '../public/session-panel.js';

test('같은 점검 결과: 처음은 그대로, 고친 뒤 또 나오면 부드러운 메모, 세 번째부터는 보내지 않음', () => {
  const seen = new Map();
  let files = { html: '<p>1</p>', css: '', js: 'a()' };
  const sig = () => codeSig(files);
  const msg = '입력한 값 3개가 저장되는데 새로고침하면 칸이 비어 있습니다';
  const r1 = softenRepeatedFindings(new Map([['prep', [msg, '다른 문제']]]), seen, sig);
  assert.deepEqual(r1.failing.get('prep'), [msg, '다른 문제']);

  files = { ...files, js: 'a(); b()' }; // AI 가 고침
  const r2 = softenRepeatedFindings(new Map([['prep', [msg]]]), seen, sig);
  assert.equal(r2.failing.get('prep').length, 1);
  assert.match(r2.failing.get('prep')[0], /점검이 틀렸을 수도/);
  assert.ok(r2.failing.get('prep')[0].endsWith(msg));

  files = { ...files, js: 'a(); b(); c()' };
  const r3 = softenRepeatedFindings(new Map([['prep', [msg]], ['other', ['새 문제']]]), seen, sig);
  assert.equal(r3.failing.has('prep'), false, '세 번째에는 이 영역을 다시 부르지 않음');
  assert.deepEqual(r3.failing.get('other'), ['새 문제']);
  assert.deepEqual(r3.dropped, [{ region: 'prep', message: msg }]);
});

test('코드가 그대로면(고치기 실패) 두 번째도 원래 글 그대로 보낸다', () => {
  const seen = new Map();
  const sig = () => 'same';
  softenRepeatedFindings(new Map([['a', ['x']]]), seen, sig);
  assert.deepEqual(softenRepeatedFindings(new Map([['a', ['x']]]), seen, sig).failing.get('a'), ['x']);
});

test('AI 가 코드를 살펴보고 그대로 둔 문제는 다시 보내지 않는다 (점검이 틀렸을 수 있음)', () => {
  const seen = new Map();
  const sig = () => 'same';
  const msg = '화면 "측정"이 빈 화면으로 표시됩니다';
  const r1 = softenRepeatedFindings(new Map([['a', [msg, '다른 문제']]]), seen, sig, { strict: true });
  assert.deepEqual(r1.failing.get('a'), [msg, '다른 문제']);
  noteFixResult(seen, 'a', r1.failing.get('a'), { ok: true, same: true });
  const r2 = softenRepeatedFindings(new Map([['a', [msg]], ['b', ['처음 보는 문제']]]), seen, sig, { strict: true });
  assert.equal(r2.failing.has('a'), false, '같은 말을 또 보내지 않음');
  assert.deepEqual(r2.kept, [{ region: 'a', message: msg }]);
  assert.deepEqual(r2.failing.get('b'), ['처음 보는 문제']);
  // 그 뒤로도 계속 보내지 않음
  assert.equal(softenRepeatedFindings(new Map([['a', [msg]]]), seen, sig, { strict: true }).kept.length, 1);
});

test('고치기가 실패한 것(오류)은 원래 글로 한 번 더 보내고, 세 번째에는 그만둔다', () => {
  const seen = new Map();
  const sig = () => 'same';
  const r1 = softenRepeatedFindings(new Map([['a', ['x']]]), seen, sig, { strict: true });
  noteFixResult(seen, 'a', r1.failing.get('a'), { ok: false, error: 'AI 와 연결이 끊겼어요' });
  const r2 = softenRepeatedFindings(new Map([['a', ['x']]]), seen, sig, { strict: true });
  assert.deepEqual(r2.failing.get('a'), ['x']);
  noteFixResult(seen, 'a', ['x'], { ok: false });
  const r3 = softenRepeatedFindings(new Map([['a', ['x']]]), seen, sig, { strict: true });
  assert.equal(r3.failing.size, 0);
  assert.deepEqual(r3.dropped, [{ region: 'a', message: 'x' }]);
});

test('엄격하게: 고쳤는데도 같은 문제면 다시 보내지 않고 멈춰 두고, 사람이 한 번 더를 고르면 부드러운 메모로 한 번만', () => {
  const seen = new Map();
  let code = 'v1';
  const sig = () => code;
  const msg = '동작 테스트 "기록 넣기" 실패: expectText(#list) — 기대한 글이 없음 (지금 화면 글: 아직 기록이 없어요)';
  const r1 = softenRepeatedFindings(new Map([['a', [msg]]]), seen, sig, { strict: true });
  assert.deepEqual(r1.failing.get('a'), [msg]);
  code = 'v2';
  noteFixResult(seen, 'a', [msg], { ok: true, same: false });
  // 고친 뒤 까닭 글(그때 화면 글)이 달라져도 같은 순서·같은 단계면 같은 문제
  const msg2 = '동작 테스트 "기록 넣기" 실패: expectText(#list) — 기대한 글이 없음 (지금 화면 글: 기록 0개)';
  const r2 = softenRepeatedFindings(new Map([['a', [msg2]]]), seen, sig, { strict: true });
  assert.equal(r2.failing.size, 0, '다시 보내지 않음');
  assert.deepEqual(r2.again, [{ region: 'a', message: msg2 }]);
  // 그대로 또 점검해도 계속 멈춰 둠
  assert.equal(softenRepeatedFindings(new Map([['a', [msg2]]]), seen, sig, { strict: true }).again.length, 1);
  // 사람이 "한 번 더 고쳐 보기"를 고름 → 부드러운 메모로 한 번
  const r3 = softenRepeatedFindings(new Map([['a', [msg2]]]), seen, sig, { strict: false });
  assert.ok(r3.failing.get('a')[0].startsWith(SOFT_NOTE));
  code = 'v3';
  noteFixResult(seen, 'a', r3.failing.get('a'), { ok: true, same: false });
  // 그래도 그대로면 그만
  const r4 = softenRepeatedFindings(new Map([['a', [msg2]]]), seen, sig, { strict: false });
  assert.equal(r4.failing.size, 0);
  assert.equal(r4.dropped.length, 1);
});

test('같은 차례에 열쇠가 겹치는 두 문제는 되풀이로 세지 않는다 · 다른 단계에서 실패하면 새 문제', () => {
  const seen = new Map();
  const sig = () => 's';
  const a = '화면 크기 노트북 1366×768 · 측정 탭: 화면이 37px 넓어 가로 스크롤이 생깁니다';
  const b = '화면 크기 노트북 1366×768 · 측정 탭: 화면이 12px 넓어 가로 스크롤이 생깁니다';
  assert.equal(findingKey('a', a), findingKey('a', b));
  assert.deepEqual(softenRepeatedFindings(new Map([['a', [a, b]]]), seen, sig, { strict: true }).failing.get('a'), [a, b]);
  const t1 = '동작 테스트 "기록 넣기" 실패: click(#add) — 요소를 찾지 못함';
  const t2 = '동작 테스트 "기록 넣기" 실패: expectText(#list) — 기대한 글이 없음';
  assert.notEqual(findingKey('a', t1), findingKey('a', t2));
});
