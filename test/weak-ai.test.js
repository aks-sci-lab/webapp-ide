// 가장 약한 AI(Haiku·낮은 노력)로 제작기를 돌려 보며 찾은 문제들의 회귀 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import { looseJson } from '../lib/loose-json.js';
import { checkChatResponse, riskySentences } from '../lib/chat-harness.js';
import { parsePlan, parseLayoutJson } from '../lib/planner.js';

const reply = (...a) => checkChatResponse(...a).reply;

test('looseJson: 설명글·울타리·끝 쉼표·다른 괄호·잘린 답을 읽는다', () => {
  assert.deepEqual(looseJson('네! {"summary":"a","layout":{"rows":[]}} [참고] 끝', 'object'), { summary: 'a', layout: { rows: [] } });
  assert.deepEqual(looseJson('```json\n{"a":1,}\n```\n설명 {영역}', 'object'), { a: 1 });
  assert.deepEqual(looseJson('[참고] 아래와 같습니다\n[{"index":0,"name":"x"}]', 'array'), [{ index: 0, name: 'x' }]);
  assert.deepEqual(looseJson('{"a":"문자열 안 } 괄호"}', 'object'), { a: '문자열 안 } 괄호' });
  assert.deepEqual(looseJson('{“a”: “b”}', 'object'), { a: 'b' });
  const cut = looseJson('{"steps":[{"target":"a","prompt":"x"},{"target":"b","prom', 'object');
  assert.deepEqual(cut.steps[0], { target: 'a', prompt: 'x' });
  assert.equal(looseJson('JSON 없음', 'object'), null);
  assert.equal(looseJson('', 'array'), null);
});

test('planner: 설명 속 괄호와 끝 쉼표가 있어도 계획·배치를 읽는다', () => {
  const plan = parsePlan('계획입니다 {"summary":"s","steps":[{"target":"a","prompt":"버튼 추가"},]} [끝]', new Set(['a']));
  assert.equal(plan.steps.length, 1);
  assert.ok(parseLayoutJson('배치: {"fill":true,"rows":[{"height":1,"cells":[{"id":"a","width":12}]}]} (참고: {영역})'));
});

test('위험 판정: "API 키는 코드에 적지 마세요" 같은 조심하라는 말은 위험이 아니다', () => {
  assert.deepEqual(riskySentences('API 키는 코드에 적지 마세요.'), []);
  assert.deepEqual(riskySentences('기록은 지우지 말고 그대로 두세요'), []);
  assert.equal(riskySentences('자료를 전부 지우고, 다른 건 건드리지 마세요').length, 1);
  const safe = reply(JSON.stringify({ replyType: 'execute', answer: '힌트 버튼을 넣을게요', executeAction: 'edit', executePrompt: '힌트 버튼을 추가하세요. API 키는 코드에 적지 마세요.', targets: ['quiz'], options: [] }), { regionIds: ['quiz'] });
  assert.equal(safe.replyType, 'execute');
  const risky = reply(JSON.stringify({ replyType: 'execute', answer: '지울게요', executeAction: 'edit', executePrompt: '저장된 자료를 전부 지우세요', targets: ['quiz'], options: [] }), { regionIds: ['quiz'] });
  assert.equal(risky.replyType, 'clarify');
});

test('되묻는 답에 든 기능 켜기는 미리 하지 않고 고른 선택지에 싣는다', () => {
  const out = reply(JSON.stringify({
    replyType: 'clarify', answer: '어디에 둘까요?', executeAction: '', executePrompt: '', targets: [],
    options: [{ title: '오른쪽에 두기', desc: '', action: 'edit', prompt: '오른쪽에 채팅 창' }, { title: '하지 않기', desc: '', action: 'ask', prompt: '' }],
    modules: [{ id: 'aiChat', on: true }],
  }), { regionIds: ['quiz'], knownModules: ['aiChat'] });
  assert.equal(out.replyType, 'clarify');
  assert.deepEqual(out.modules, []);
  assert.deepEqual(out.options.find((o) => o.title === '오른쪽에 두기').modules, [{ id: 'aiChat', on: true }]);
  // 위험해서 확인 받는 실행도 같다
  const held = reply(JSON.stringify({ replyType: 'execute', answer: '인쇄를 켜고 표를 지울게요', executeAction: 'edit', executePrompt: '요일 표 자료를 삭제하세요', targets: ['quiz'], options: [], modules: [{ id: 'print', on: true }] }), { regionIds: ['quiz'], knownModules: ['print'] });
  assert.equal(held.replyType, 'clarify');
  assert.deepEqual(held.modules, []);
  assert.deepEqual(held.options[0].modules, [{ id: 'print', on: true }]);
  // 바로 실행하는 답은 그대로 켠다
  const run = reply(JSON.stringify({ replyType: 'execute', answer: '켤게요', executeAction: 'edit', executePrompt: '채팅 창을 넣으세요', targets: ['quiz'], options: [], modules: [{ id: 'aiChat', on: true }] }), { regionIds: ['quiz'], knownModules: ['aiChat'] });
  assert.deepEqual(run.modules, [{ id: 'aiChat', on: true }]);
});

test('코드 블록: 빈 ```html 블록이 다음 블록을 삼키지 않는다 (화면에 ``` 가 찍히던 것)', async () => {
  const { parseFiles } = await import('../lib/ai.js');
  const f = parseFiles('없앴습니다.\n\n```html\n```\n\n```css\n:scope { display: block; }\n```\n\n```js\n```\n');
  assert.equal(f.html.trim(), '');
  assert.equal(f.css.trim(), ':scope { display: block; }');
  assert.equal(f.js.trim(), '');
  const g = parseFiles('```html\n<div>a</div>\n```\n```js\nconst s = `x`;\n```');
  assert.equal(g.html, '<div>a</div>\n');
  assert.equal(g.js, 'const s = `x`;\n');
});
