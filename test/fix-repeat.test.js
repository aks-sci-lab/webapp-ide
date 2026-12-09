// 자동 수정 루프가 같은 점검 결과를 같은 영역에 되풀이해 보내지 않는지 (2026-12-09 실험 길잡이: 한 영역이 같은 요청을 3~5번 받음)
import test from 'node:test';
import assert from 'node:assert/strict';
import { softenRepeatedFindings, codeSig } from '../public/session-panel.js';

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
