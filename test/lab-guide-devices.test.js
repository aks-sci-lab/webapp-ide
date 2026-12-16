// 실험 길잡이: 바깥 센서(초음파·블루투스) 실험의 한 줄에서 휴대폰 센서를 잘못 고르지 않기, 기기·칠판 말로 '누가 어디서' 미리 고르기,
// 칠판 보기를 고르면 선생님 수업 화면이 따로 생기기
import test from 'node:test';
import assert from 'node:assert/strict';
import { labAnswersFor, buildSpec, labQuestions, recommendModules, questionsFor, applyModulesToSpec } from '../public/guide.js';

const LINE = '초음파 거리 센서(블루투스)로 수레의 속력과 가속도를 재는 실험 수업 앱 만들어 줘. 전자칠판에 띄울 선생님 수업 화면, 학생이 노트북·태블릿에서 센서 연결해서 측정하는 화면, 결과 보고서 쓰는 화면이 필요해';

test('초음파·블루투스 수레 실험: 휴대폰 기울기·마이크를 고르지 않고 블루투스만', () => {
  const a = labAnswersFor(LINE);
  assert.ok(a.measure.includes('sensor'));
  assert.ok(!a.measure.includes('motion'), '가속도 낱말로 휴대폰 기울기를 고르면 안 됨');
  assert.ok(!a.measure.includes('sound'), "'초음파'의 '음파'로 마이크를 고르면 안 됨");
  assert.deepEqual(a.use, ['tablet', 'board']);
  assert.deepEqual(a.result, ['report', 'csv']);
});

test('휴대폰을 직접 말하면 휴대폰 센서는 그대로', () => {
  assert.ok(labAnswersFor('휴대폰으로 진자의 가속도 재기').measure.includes('motion'));
  assert.ok(labAnswersFor('소리굽쇠 진동수 재기').measure.includes('sound'));
  // 휴대폰으로 재면 측정만 휴대폰, 분석·보고서는 노트북·태블릿 (주인 기준 2026-12-16)
  assert.deepEqual(labAnswersFor('모둠 휴대폰으로 재고 칠판에 모아 보기 낙하 실험').use, ['groupPhone', 'tablet', 'board']);
  assert.deepEqual(labAnswersFor('휴대폰으로 적는 실험 기록').use, ['groupPhone', 'tablet', 'board']);
  assert.deepEqual(labAnswersFor('학생이 노트북으로 블루투스 센서를 이어 재는 실험').use, ['tablet']);
});

test('답한 측정 방법이 센서 모듈을 정함 (한 줄 낱말로 다시 켜지지 않음)', () => {
  const qs = labQuestions('');
  const rec = recommendModules({ kind: 'lab', answers: { measure: ['sensor', 'repeat'] }, questions: qs, kw: ['phoneMotion', 'micSound', 'aiChat'] });
  assert.ok(rec.includes('bluetooth'));
  assert.ok(!rec.includes('phoneMotion') && !rec.includes('micSound'));
  assert.ok(rec.includes('aiChat'), '센서가 아닌 추천은 그대로');
  // 답하지 않았으면 예전처럼 낱말 추천을 따름
  assert.ok(recommendModules({ kind: 'lab', answers: {}, kw: ['phoneMotion'] }).includes('phoneMotion'));
});

test('칠판 보기 → 선생님 수업 화면이 첫 화면으로 따로 생기고 타이머가 켜짐', () => {
  const spec = buildSpec({ kind: 'lab', oneLiner: LINE, answers: labAnswersFor(LINE), questions: labQuestions('') });
  assert.equal(spec.screens[0].id, 'board');
  assert.match(spec.screens[0].title, /칠판/);
  assert.ok(spec.screens.length >= 5);
  assert.ok(spec.skills.includes('timer'));
  assert.ok(questionsFor('lab').find((q) => q.id === 'use').options.find((o) => o.id === 'board').screenAdd);
  // 태블릿만이면 칠판 화면 없음
  const plain = buildSpec({ kind: 'lab', answers: { use: ['tablet'] }, questions: labQuestions('') });
  assert.ok(!plain.screens.some((s) => s.id === 'board'));
});

test('AI 채팅은 보고서 화면에, 센서는 측정 화면에 (칠판 화면에 끼지 않게)', () => {
  const spec = buildSpec({ kind: 'lab', oneLiner: LINE, answers: labAnswersFor(LINE), questions: labQuestions('') });
  applyModulesToSpec(spec, [...spec.skills, 'aiChat', 'bluetooth', 'timer']);
  const where = (m) => spec.screens.find((sc) => sc.items.some((it) => it.module === m))?.id;
  assert.equal(where('aiChat'), 'report');
  assert.notEqual(where('bluetooth'), 'board');
  assert.ok(!spec.screens[0].items.some((it) => it.module && it.module !== 'timer'), '칠판 화면에는 타이머 말고 모듈 줄이 없음');
  assert.equal(where('timer'), 'board', '타이머는 칠판 수업 화면에');
});

// 2026-12-14 센서 수업 5개 시뮬레이션: https 주소가 있어야 휴대폰에서 센서가 켜진다는 것을 다 만든 뒤 내보내기 창에서야 알았다
test('길잡이: 휴대폰 센서·블루투스를 고르면 나눠 주기 안내(https·아이폰 블루투스)가 바로 나온다', async () => {
  const { deviceNotices } = await import('../public/guide.js');
  assert.deepEqual(deviceNotices({ measure: ['type', 'repeat'], use: ['groupPhone'] }), [], '손으로 적기만 하면 안내 없음');
  const cam = deviceNotices({ measure: ['camera'], use: ['groupPhone'] });
  assert.deepEqual(cam.map((n) => n.id), ['https']);
  assert.match(cam[0].text, /https 주소/);
  assert.match(cam[0].text, /📲 나눠 주기/);
  const ble = deviceNotices({ measure: ['sensor'], use: ['tablet'] });
  assert.deepEqual(ble.map((n) => n.id), ['https', 'ios']);
  assert.match(ble[1].text, /아이폰·아이패드/);
  assert.deepEqual(deviceNotices({ measure: ['sensor'], use: ['teacher'] }).map((n) => n.id), ['ios'], '선생님 컴퓨터만 쓰면 https 안내는 없이');
});
