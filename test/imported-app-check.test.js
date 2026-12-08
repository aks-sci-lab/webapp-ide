// 가져온 앱 점검: 앱이 직접 만든 탭(화면)을 모두 돌고, 예시 자료를 넣고 점검하며, 모양만 바뀌는 토글을 "반응 없음" 으로 보지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { exploreProject, summarizeExplore, seedItems } from '../lib/explore.js';
import { checkViewports } from '../lib/viewport-check.js';
import { findBrowser } from '../lib/shot.js';
import { importToProject } from '../scripts/check-imported.js';
import { ownTabsApp } from './fixtures/own-tabs-app.js';

const SKIP = 'Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀';
const allErrors = (r) => r.regions.flatMap((x) => x.errors.map((e) => ({ region: x.id, ...e })));
const allDead = (r) => r.regions.flatMap((x) => x.deadButtons);

test('가져온 앱: 앱이 직접 만든 탭을 모두 돌고, 예시 자료 버튼으로 자료를 넣어 자료가 있어야 보이는 버튼까지 누른다', async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip(SKIP);
  const { p, tmp } = await importToProject(ownTabsApp({ buggy: true }));
  try {
    const r = await exploreProject(p, browser);
    assert.ok(!r.error, r.error);
    assert.deepEqual(r.screens.map((s) => s.title), ['명단', '통계', '출석']);
    assert.equal(r.seed?.how, 'button');
    assert.match(r.seed.label, /예시 자료/);
    // 1) 둘째 화면 · 자료가 있을 때만 보이는 버튼의 오류
    const err = allErrors(r).find((e) => e.region === 'scr-stats' && /scores|math|undefined/.test(e.message));
    assert.ok(err, JSON.stringify(allErrors(r)));
    assert.match(err.when, /\[통계\] "평균 내기"/);
    // 2) 자료가 있을 때만 보이는 "반응 없음" 버튼 (어느 화면인지 함께)
    assert.ok(allDead(r).includes('[명단] "이름 지우기"'), JSON.stringify(allDead(r)));
    // 3) aria-pressed · class 만 바꾸는 토글은 반응이 있는 것
    assert.ok(!allDead(r).some((d) => /번호순|이름순/.test(d)), JSON.stringify(allDead(r)));
    assert.ok(!r.seedItems || Array.isArray(r.seedItems));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('가져온 앱: 문제를 고친 판은 통과하고, 토글·탭 버튼을 반응 없음으로 보지 않는다', async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip(SKIP);
  const { p, tmp } = await importToProject(ownTabsApp({ buggy: false }));
  try {
    const r = await exploreProject(p, browser);
    assert.ok(!r.error, r.error);
    assert.equal(r.screens.length, 3);
    assert.deepEqual(allErrors(r), []);
    assert.deepEqual(allDead(r), []);
    assert.equal(r.ok, true);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('가져온 앱: 프로젝트의 점검용 예시 자료(seed.json)가 있으면 그 자료로 시작한다', async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip(SKIP);
  const { p, tmp } = await importToProject(ownTabsApp({ buggy: true }));
  try {
    await p.writeSeed({ 'mini-note:v1': { students: [{ no: 1, name: '가나', score: 90 }, { no: 2, name: '다라', score: 80 }] } });
    const r = await exploreProject(p, browser);
    assert.equal(r.seed?.how, 'file');
    assert.ok(allErrors(r).some((e) => e.region === 'scr-stats'), JSON.stringify(allErrors(r)));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('가져온 앱: 화면 크기별 점검도 앱이 직접 만든 탭마다 재고 화면 그림을 찍는다', async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip(SKIP);
  const { p, tmp } = await importToProject(ownTabsApp({ buggy: false }));
  try {
    const shots = tmp + '/shots';
    const r = await checkViewports(p, browser, { shotsDir: shots });
    assert.ok(!r.error, r.error);
    assert.deepEqual(r.screens.map((s) => s.title), ['명단', '통계', '출석']);
    assert.equal(r.shots.filter((s) => s.viewport === 'laptop').length, 3);
    assert.deepEqual(r.shots.filter((s) => s.viewport === 'laptop').map((s) => s.screen), ['명단', '통계', '출석']);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('점검용 예시 자료: 저장 키·값 모양을 받아들이고 웹앱제작기 내부 키는 뺀다', () => {
  assert.deepEqual(seedItems({ a: { x: 1 }, b: 'txt', __ideErrors: 'x' }), [['a', '{"x":1}'], ['b', 'txt']]);
  assert.deepEqual(seedItems({ localStorage: { k: [1, 2] } }), [['k', '[1,2]']]);
  assert.equal(seedItems(null), null);
  assert.equal(seedItems([1, 2]), null);
  assert.equal(seedItems({}), null);
});

test('결과 요약: 반응 없는 버튼과 새로고침 문제에 어느 화면인지 붙인다', () => {
  const r = summarizeExplore({
    clicks: 2, pageErrors: [], screens: [{ id: 'app:0', title: '명단' }],
    regions: {
      main: {
        id: 'main', filled: 0, errors: [], warnings: [], security: [],
        clicks: [{ label: '"지우기"', screen: '명단', reacted: false, idle: false, effects: [], errors: [] }, { label: '"지우기"', screen: '명단', reacted: false, idle: false, effects: [], errors: [] }],
        reload: [{ when: '입력', screen: '명단', message: '처음 화면으로 돌아감' }],
      },
    },
  });
  assert.deepEqual(r.regions[0].deadButtons, ['[명단] "지우기"']);
  assert.equal(r.regions[0].reloadReverted[0].when, '입력 (명단 화면)');
  assert.equal(r.errorCount, 1);
  assert.deepEqual(r.screens, [{ id: 'app:0', title: '명단' }]);
});
