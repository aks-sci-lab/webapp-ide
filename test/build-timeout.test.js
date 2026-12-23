// 2026-12-15 센서 수업 시뮬레이션에서 드러난 것: 칸이 19~25개인 앱의 "칸마다 할 일 나누기"를
// JSON 하나로 한꺼번에 쓰게 해서 구독 CLI 가 3분(고정) 안에 못 끝내고 5개 수업 모두 첫 제작에서 멈췄다.
// → 기다리는 시간을 설정으로(기본 10분), 칸이 많으면 화면 차례대로 묶어 나눠 묻기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cliTimeoutMs, cliTimeoutError, CLI_TIMEOUT_MIN } from '../lib/cli.js';
import { distributeBatches, buildDistributePrompt, agreedSoFar, DISTRIBUTE_BATCH, DISTRIBUTE_BATCH_DEEP } from '../lib/workflow.js';

test('구독 CLI 기다리는 시간: 기본 10분, 3~60분 안으로, 쉬운 말 오류 + code timeout', () => {
  assert.equal(cliTimeoutMs({}), CLI_TIMEOUT_MIN.default * 60000);
  assert.equal(cliTimeoutMs({ cliTimeoutMin: 20 }), 20 * 60000);
  assert.equal(cliTimeoutMs({ cliTimeoutMin: 1 }), 3 * 60000);
  assert.equal(cliTimeoutMs({ cliTimeoutMin: 999 }), 60 * 60000);
  assert.equal(cliTimeoutMs({ cliTimeoutMin: 'abc' }), 10 * 60000);
  const e = cliTimeoutError('claude', 600000);
  assert.equal(e.code, 'timeout');
  assert.match(e.message, /10분 안에/);
  assert.match(e.message, /다시 하기/);
  assert.doesNotMatch(e.message, /CLI\(/);
});

const screenLayout = (counts) => ({
  name: '시험 앱',
  grid: { cols: 12, rows: 10, fill: true },
  screens: counts.map((n, si) => ({
    id: `s${si + 1}`,
    title: `화면 ${si + 1}`,
    grid: { cols: 12, rows: 10 },
    regions: Array.from({ length: n }, (_, i) => ({ id: `s${si + 1}-r${i + 1}`, title: `칸 ${si + 1}-${i + 1}`, x: 1, y: i + 1, w: 12, h: 1 })),
  })),
});

test('칸 나누기 묶음: 10칸까지는 한 번에, 더 많으면 화면을 깨지 않고 8칸 안쪽 묶음으로', () => {
  assert.equal(distributeBatches(screenLayout([4, 3, 3])).length, 1);
  const five = distributeBatches(screenLayout([5, 5, 4, 5, 5])); // 시뮬레이션 L5 와 비슷한 24칸
  assert.ok(five.length >= 3);
  for (const b of five) assert.ok(b.length <= DISTRIBUTE_BATCH, `묶음 크기 ${b.length}`);
  const flat = five.flat();
  assert.equal(flat.length, 24);
  assert.equal(new Set(flat).size, 24, '빠지거나 겹친 칸 없음');
  // 한 화면의 칸은 한 묶음에 (화면이 8칸을 넘지 않으면)
  for (const s of ['s1', 's2', 's3', 's4', 's5']) {
    const where = new Set(five.map((b, i) => (b.some((id) => id.startsWith(`${s}-`)) ? i : -1)).filter((i) => i >= 0));
    assert.equal(where.size, 1, `${s} 가 한 묶음에`);
  }
  // 한 화면이 8칸을 넘으면 그 화면만 나눈다
  const big = distributeBatches(screenLayout([12, 2]));
  assert.ok(big.every((b) => b.length <= DISTRIBUTE_BATCH));
  assert.equal(big.flat().length, 14);
});

// ✨ 꼼꼼하게: 9칸을 한 번에 물으면 답이 47KB·9분 9초 (2026-12-22 진짜 AI) → 6칸까지만 한 번에
test('칸 나누기 묶음(✨ 꼼꼼하게): 6칸까지는 한 번에, 9칸은 6칸 안쪽 묶음 둘로', () => {
  const deep = (ns) => distributeBatches(screenLayout(ns), DISTRIBUTE_BATCH_DEEP, DISTRIBUTE_BATCH_DEEP);
  assert.equal(deep([3, 3]).length, 1);
  const nine = deep([3, 3, 3]); // 실험 기구 대여 장부와 같은 9칸
  assert.deepEqual(nine.map((b) => b.length), [6, 3]);
  assert.equal(new Set(nine.flat()).size, 9, '빠지거나 겹친 칸 없음');
  assert.ok(deep([4, 3, 3]).every((b) => b.length <= DISTRIBUTE_BATCH_DEEP));
  // 보통 만들기는 예전 그대로 (10칸까지 한 번에)
  assert.equal(distributeBatches(screenLayout([3, 3, 3])).length, 1);
});

test('묶음 질문: 앞부분은 묶음마다 같고(캐시), 이번 칸과 앞 차례 약속만 뒤에 붙는다', () => {
  const layout = screenLayout([5, 5, 4, 5, 5]);
  const batches = distributeBatches(layout);
  const one = buildDistributePrompt({ workload: '진자 실험 앱', layout, batch: { ids: batches[0], index: 0, total: batches.length, agreed: '' } });
  const agreed = agreedSoFar([{ summary: '측정값은 app.persist(\'mea:rows\', []) 로 함께 씀', prompts: [{ region: 's1-r1', prompt: "측정 표. app.set('mea:rows', rows) 로 알림" }] }]);
  const two = buildDistributePrompt({ workload: '진자 실험 앱', layout, batch: { ids: batches[1], index: 1, total: batches.length, agreed } });
  const cut = (p) => p.slice(0, p.indexOf('\n# 이번 차례에 쓸 칸'));
  assert.ok(cut(one).length > 100);
  assert.equal(cut(one), cut(two), '앞부분이 같다');
  assert.match(two, /2\/\d+번째 묶음/);
  assert.match(two, /앞 차례에서 이미 정한 약속/);
  assert.match(two, /mea:rows/);
  for (const id of batches[1]) assert.ok(two.includes(`- ${id}\n`) || two.includes(`- ${id}`), id);
  assert.match(one, /첫 차례/);
  // 한 번에 묻는 작은 앱은 예전 글 그대로 (묶음 안내 없음)
  const small = buildDistributePrompt({ workload: '작은 앱', layout: screenLayout([3]) });
  assert.doesNotMatch(small, /이번 차례에 쓸 칸/);
});
