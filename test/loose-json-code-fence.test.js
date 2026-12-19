// 지시 글 안에 ```js 코드 블록이 든 계획 답을 빈 계획으로 읽지 않는지
// (앱 5개 시뮬 2026-12-18 단점 5: 5번 앱에서 "(변경할 세부 단계가 비어 있습니다)" 카드가 뜨고, 다시 보내도 같았음)
import test from 'node:test';
import assert from 'node:assert/strict';

import { looseJson } from '../lib/loose-json.js';

// 그때 답의 모양: JSON 문자열 값 안에 코드 울타리가 두 번(단계마다 한 번) 들어 있다. 줄바꿈은 \n 으로 적혀 있어 울타리가 줄 가운데에 있다
const step = (target, fn) => ({ target, prompt: `[${target}] 아래 함수를 그대로 두세요.\n\`\`\`js\nconst LIMIT = 25;\nfunction ${fn}(t) {\n  const gaps = [];\n  for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > LIMIT) gaps.push({ from: t[i - 1], to: t[i] });\n  return gaps;\n}\n\`\`\`\n나머지는 그대로.` });
const plan = { summary: '적분을 사다리꼴로 바꾸고 빠진 곳을 표시합니다.', steps: [step('graph-trial', 'findGaps'), step('record-trials', 'countGaps')] };

test('looseJson: 문자열 값 안의 코드 울타리를 JSON 울타리로 잘못 읽지 않는다', () => {
  const pretty = JSON.stringify(plan, null, 2);
  assert.deepEqual(looseJson(pretty, 'object'), plan, '답 전체가 JSON 이면 그대로');
  // 예전에는 두 울타리 사이 조각에서 { "target": "record-trials" } 만 읽혔다
  assert.equal(looseJson(pretty, 'object').steps.length, 2);
  assert.deepEqual(looseJson(`계획입니다.\n${pretty}\n이대로 진행할게요.`, 'object'), plan, '앞뒤에 설명이 붙어도');
  assert.deepEqual(looseJson(`\`\`\`json\n${pretty}\n\`\`\``, 'object'), plan, '답을 통째로 울타리에 넣어도');
  assert.deepEqual(looseJson(JSON.stringify(plan), 'object'), plan, '한 줄로 와도');
});

test('looseJson: 예전에 읽던 모양은 그대로 읽는다 (줄 맨 앞 울타리·끝 쉼표·잘린 답)', () => {
  assert.deepEqual(looseJson('설명입니다\n```json\n{"a":1,}\n```\n끝 {영역}', 'object'), { a: 1 });
  assert.deepEqual(looseJson('  ```\n  [1,2,3]\n  ```', 'array'), [1, 2, 3], '들여 쓴 울타리');
  // 잘린 답: 바깥 것부터 닫아 읽는다 (안쪽 조각 하나만 뽑지 않는다). 덜 쓴 마지막 항목은 다 쓴 값까지만 남는다
  const cut = looseJson('{"steps":[{"target":"a","prompt":"p"},{"target":"b","prom', 'object');
  assert.deepEqual(cut.steps[0], { target: 'a', prompt: 'p' });
  const cutInFence = looseJson('```json\n{"steps":[{"target":"a","prompt":"p"},{"target":"b"\n```', 'object');
  assert.deepEqual(cutInFence.steps[0], { target: 'a', prompt: 'p' }, '울타리 안에서 잘린 답도 같다');
  assert.equal(looseJson('말만 있음', 'object'), null);
});
