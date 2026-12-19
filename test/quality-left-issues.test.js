// ✨ 꼼꼼하게 만들기 요약 카드: 마지막 살펴보기가 찾은 "더 고칠 곳"을 보여 주는지
// (앱 5개 시뮬 2026-12-18 단점 12: 마지막 검토가 고칠 곳 4개(중요 3개)를 남겼는데 요약 카드에는 나오지 않았음)
import test from 'node:test';
import assert from 'node:assert/strict';

import { qualitySummaryHtml } from '../public/quality-ui.js';

const brief = { mustHave: [{ id: 'm1', what: '명단 넣기' }, { id: 'm2', what: '점수 그래프' }] };
const review = (over = {}) => ({ round: 3, avg: 7, met: ['m1', 'm2'], missing: [], unsure: [], issues: [], done: false, ...over });

test('마지막 살펴보기가 찾은 더 고칠 곳을 요약 카드에 적는다 (중요한 것 표시, 4곳까지)', () => {
  const issues = [
    { target: 'a', level: 'high', problem: '선택반 명단의 번호가 겹쳐요' },
    { target: 'b', level: 'mid', problem: '그래프 축에 단위가 없어요' },
    { target: 'c', level: 'mid', problem: '저장 단추가 휴대폰에서 잘려요' },
    { target: 'd', level: 'low', problem: '<b>굵은</b> 글이 많아요' },
    { target: 'e', level: 'low', problem: '색이 흐려요' },
  ];
  const html = qualitySummaryHtml({ brief, reviews: [review({ round: 1, avg: 6, issues: [{ target: 'a', level: 'high', problem: '처음 지적' }] }), review({ issues })] });
  assert.match(html, /더 고칠 곳 <b>5곳<\/b>/);
  assert.match(html, /중요 1곳/);
  assert.match(html, /❗ 선택반 명단의 번호가 겹쳐요/);
  assert.match(html, /그 밖에 1곳/);
  assert.doesNotMatch(html, /처음 지적/, '앞 바퀴 지적은 이미 고치러 갔으므로 적지 않음');
  assert.doesNotMatch(html, /<b>굵은<\/b>/, 'AI 가 쓴 글은 글자 그대로');
  assert.match(html, /한 번 더 다듬기/);
});

test('더 고칠 곳이 없거나 검토가 "다 됐다"로 끝났으면 적지 않는다', () => {
  assert.doesNotMatch(qualitySummaryHtml({ brief, reviews: [review()] }), /더 고칠 곳/);
  assert.doesNotMatch(qualitySummaryHtml({ brief, reviews: [review({ done: true, issues: [] })] }), /더 고칠 곳/);
  // 옛 기록(issues 없음)·검토 실패 기록이 섞여도 그대로 그린다
  assert.match(qualitySummaryHtml({ brief, reviews: [{ round: 1, avg: 5, met: ['m1'], missing: ['m2'] }, { round: 2, error: '검토 답을 읽지 못했어요' }] }), /아직 안 된 것: 점수 그래프/);
});
