// 🧭 길잡이: 처음 적은 말에 있는데 요청서에 빠진 것 찾기 (public/guide-missing.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMissing, addMissingToSpec, buildMissingPrompt } from '../public/guide-missing.js';

const spec = () => ({ screens: [
  { id: 's1', title: '측정', items: [{ id: 'a', text: '블루투스 센서 연결' }] },
  { id: 's2', title: '결과 정리', items: [{ id: 'b', text: '보고서 인쇄' }] },
] });

test('빠진 것 검사: 이미 있는 카드·코딩 용어·겹침을 거르고 화면 이름을 맞춘다', () => {
  assert.equal(checkMissing('글').value, null);
  const r = checkMissing({ missing: [
    { text: '보고서 인쇄', screen: '결과 정리' },
    { text: '붙여넣은 글자를 찾아 감점', screen: '결과정리' },
    { text: '붙여넣은 글자를 찾아 감점', screen: '결과 정리' },
    { text: 'localStorage 에 저장', screen: '측정' },
    { text: '선생님 전자칠판 수업 안내', screen: '수업 화면' },
    { text: '화면 안 적음' },
  ] }, { spec: spec() });
  assert.equal(r.repair.length, 1, '코딩 용어는 다시 묻기');
  assert.deepEqual(r.value.missing, [
    { text: '붙여넣은 글자를 찾아 감점', screen: '결과 정리', newScreen: false },
    { text: '선생님 전자칠판 수업 안내', screen: '수업 화면', newScreen: true },
    { text: '화면 안 적음', screen: '결과 정리', newScreen: false },
  ]);
  assert.deepEqual(checkMissing({ missing: [] }, { spec: spec() }), { value: { missing: [] }, repair: [] });
});

test('빠진 것 넣기: 있는 화면에 붙이고 새 화면은 만든다, 프롬프트는 자료 울타리 안에', () => {
  const s = addMissingToSpec(spec(), [
    { text: '붙여넣은 글자를 찾아 감점', screen: '결과 정리' },
    { text: '수업 안내', screen: '수업 화면', newScreen: true },
    { text: '모둠 점수 모아 보기', screen: '수업 화면', newScreen: true },
  ], 1);
  assert.deepEqual(s.screens.map((x) => [x.title, x.items.length]), [['측정', 1], ['결과 정리', 2], ['수업 화면', 2]]);
  assert.equal(new Set(s.screens.flatMap((x) => x.items.map((i) => i.id))).size, 5, 'id 가 겹치지 않음');
  const p = buildMissingPrompt({ oneLiner: '전자칠판 화면과 붙여넣기 감점', spec: spec() });
  assert.match(p, /<자료 이름="처음 적은 요청">\n전자칠판 화면과 붙여넣기 감점\n<\/자료>/);
  assert.match(p, /## 결과 정리\n- 보고서 인쇄/);
});
