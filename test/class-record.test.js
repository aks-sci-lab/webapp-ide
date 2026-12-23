// 🧑‍🏫 교실 모드를 끄기 전에 받는 기록 파일 글 (public/class-record.js): 학생 질문·AI 답·앱 평가 요청·칠판에 낸 결과가 사람이 읽는 글로
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataLines, classRecordText, boardLabel, boardTitle } from '../public/class-record.js';

test('낸 결과 자료를 "이름: 값" 줄로 (여러 줄 글은 들여 쓰고, 작은 묶음은 한 줄로)', () => {
  assert.deepEqual(dataLines({ 모둠: '1모둠', 평균: 2.01, 값: [1, 2], 결론: '첫 줄\n둘째 줄' }), ['모둠: 1모둠', '평균: 2.01', '값: 1, 2', '결론:', '  첫 줄', '  둘째 줄']);
  // 기계 글({"a":1}·1797950141557) 대신 읽는 글로
  assert.deepEqual(dataLines({ 기준: { 길이: 0.25, 주기: 1.01 } }), ['기준: 길이 0.25 · 주기 1.01']);
  assert.match(dataLines({ at: new Date('2026-12-23T09:32:00+09:00').getTime() })[0], /^at: .*12.*23.*/);
  assert.doesNotMatch(dataLines({ at: 1797950141557 })[0], /1797950141557/);
  assert.deepEqual(dataLines({ 횟수: 1797950141557 }), ['횟수: 1797950141557'], '시각 이름이 아닌 큰 수는 그대로');
  assert.deepEqual(dataLines('그냥 글'), ['그냥 글']);
  assert.deepEqual(dataLines(null), []);
  const big = { 표: Array.from({ length: 30 }, (_, i) => ({ 길이: i, 주기: i * 0.2 })) };
  const lines = dataLines(big);
  assert.equal(lines[0], '표:');
  assert.ok(lines.length > 10, '긴 묶음은 풀어서');
});

test('기록 글: 학생 질문과 앱 평가 요청을 나누고, 답 못 한 것·칠판 결과까지', () => {
  const at = new Date('2026-12-15T10:20:00+09:00').getTime();
  const text = classRecordText({
    code: 'ABCD-EFGH-JKMNP',
    log: [
      { at: at + 60000, who: '2모둠', device: 'xy', kind: 'app', ask: '점수를 매기세요', answer: '{"score":8}', ok: true },
      { at, who: '1모둠', device: 'ab', kind: 'chat', ask: '주기는 왜\n길이에 따라 바뀌어요?', answer: '길이가 길면…', ok: true },
      { at: at + 120000, who: '', device: 'cd', kind: '', ask: '안녕', ok: false, error: '시간 초과' },
    ],
    results: [{ name: 'reports', app: '진자의 주기 실험', items: [{ who: '1모둠', at, data: { 결론: '길수록 길다' } }] }],
  }, new Date(at));
  assert.match(text, /수업 코드 ABCD-EFGH-JKMNP/);
  assert.match(text, /■ 학생이 물어본 것 \(2개\)/);
  assert.match(text, /질문: 주기는 왜\n {6}길이에 따라 바뀌어요\?/);
  assert.match(text, /AI 답: 길이가 길면…/);
  assert.match(text, /기기 cd[\s\S]*→ 답 못 함: 시간 초과/);
  assert.match(text, /■ 앱이 보낸 평가·디펜스 요청 \(1개\)[\s\S]*점수를 매기세요/);
  assert.match(text, /■ 칠판에 낸 결과: 진자의 주기 실험 · 보고서 \(1개\)[\s\S]*1모둠[\s\S]*결론: 길수록 길다/);
  // 칠판 이름은 읽는 말로, 모르는 이름은 그대로
  assert.equal(boardLabel('results'), '결과');
  assert.equal(boardLabel('lab-notes'), 'lab-notes');
  assert.equal(boardTitle({ name: 'readings' }), '측정값');
  assert.ok(text.indexOf('1모둠') < text.indexOf('기기 cd'), '시각 차례로');
});
