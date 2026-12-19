// '마이크로비트'를 '마이크'로 읽어 휴대폰 소리·가속도 센서를 미리 고르지 않는지
// (앱 5개 시뮬 2026-12-18 단점 7 가운데 남은 것: 마이크로비트 충격 실험에 🎤 마이크 소리가 함께 골라졌음)
import test from 'node:test';
import assert from 'node:assert/strict';

import { labAnswersFor } from '../public/guide.js';

test('실험 길잡이: 마이크로비트(바깥 장치) 실험에 휴대폰 마이크·가속도 센서를 함께 고르지 않는다', () => {
  for (const said of ['마이크로비트로 충격 가속도를 재는 실험 앱', '마이크로 비트 가속도 충격 실험', 'micro:bit 가속도 충격 실험']) {
    const m = labAnswersFor(said).measure;
    assert.ok(m.includes('sensor'), `${said}: 바깥 장치(센서)`);
    assert.ok(!m.includes('sound'), `${said}: 마이크 소리를 고르면 안 됨`);
    assert.ok(!m.includes('motion'), `${said}: 휴대폰 가속도를 고르면 안 됨`);
  }
});

test('실험 길잡이: 진짜 마이크는 예전처럼 알아듣는다', () => {
  assert.ok(labAnswersFor('마이크로 소리 크기를 재는 실험').measure.includes('sound'));
  assert.ok(labAnswersFor('휴대폰 마이크로 소음 측정').measure.includes('sound'));
  // 마이크로비트와 휴대폰 마이크를 함께 말하면 둘 다
  const both = labAnswersFor('마이크로비트와 휴대폰 마이크로 소리도 같이 재기').measure;
  assert.ok(both.includes('sensor') && both.includes('sound'));
});
