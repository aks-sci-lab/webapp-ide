import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFeatureMap, relatedRegions, regionLinksText, linkShapesText, mapText, scanStorage, words } from '../lib/feature-map.js';
import { buildPlanPrompt } from '../lib/planner.js';
import { buildChatPrompt, runChatHarness } from '../lib/chat-harness.js';

const layout = {
  name: '우리 반',
  screens: [
    { id: 'today', title: '오늘 출결', grid: { cols: 12, rows: 12 }, regions: [{ id: 'check', title: '오늘 출결 체크', x: 0, y: 0, w: 12, h: 6 }, { id: 'clock', title: '수업 타이머', x: 0, y: 6, w: 12, h: 6 }] },
    { id: 'sum', title: '모아 보기', grid: { cols: 12, rows: 12 }, regions: [{ id: 'table', title: '월별 출결표', x: 0, y: 0, w: 12, h: 12 }] },
  ],
};
const files = {
  check: { html: '<div><h2>오늘 출결</h2><ul id="att-list"></ul><button id="save">저장</button></div>', js: "const KEY = 'att:changed';\napp.store.set('attendance', list);\napp.emit(KEY, list);\napp.set('today', d);", css: '' },
  clock: { html: '<div id="timer"></div>', js: "app.timer.mount('#timer', { seconds: 60 });", css: '' },
  table: { html: '<table id="month"></table>', js: "app.on('att:changed', draw);\nconst rows = app.store.get('attendance', []);\nlocalStorage.getItem('memo');", css: '' },
};
const modules = [{ id: 'timer', icon: '⏱', title: '타이머', on: true, usedIn: ['clock'] }, { id: 'qr', icon: '🔳', title: 'QR', on: false, usedIn: [] }];
const spec = { screens: [{ title: '오늘 출결', items: [{ id: 'a', text: '오늘 출결 체크하기' }, { id: 'b', text: '월별 출결표 보기' }, { id: 'c', text: '⏱ 큰 숫자 타이머', module: 'timer' }, { id: 'd', text: '학부모 문자 보내기' }] }] };

test('기능 지도: 화면·영역·작은 기능·저장 키·이벤트·모듈을 코드에서 읽어 잇는다', () => {
  assert.deepEqual(scanStorage(files.table.js), { writes: [], reads: ['attendance', 'memo'] });
  assert.ok(words('출결을 저장하기').includes('출결'));
  const map = buildFeatureMap({ layout, files, modules, spec });
  assert.deepEqual(map.screens.map((s) => s.regions), [['check', 'clock'], ['table']]);
  assert.equal(map.regions.table.screen, 'sum');
  assert.ok(map.regions.check.blocks.length >= 1);
  const kinds = map.edges.filter((e) => e.from === 'check' && e.to === 'table').map((e) => `${e.kind}:${e.name}`).sort();
  assert.deepEqual(kinds, ['event:att:changed', 'store:attendance']);
  assert.deepEqual(map.regions.clock.modules, ['timer']);
  assert.deepEqual(map.modules.map((m) => m.id), ['timer'], '꺼 둔 모듈은 지도에 없음');
  // 요청서 항목이 맞는 영역에 붙고, 못 찾은 것은 따로
  assert.deepEqual(map.regions.check.items.map((i) => i.id), ['a']);
  assert.deepEqual(map.regions.table.items.map((i) => i.id), ['b']);
  assert.deepEqual(map.regions.clock.items.map((i) => i.id), ['c']);
  assert.deepEqual(map.unmatched.map((u) => u.id), ['d']);
});

test('기능 지도: 고친 곳 → 이어진 곳, 영역 AI 에게 줄 약속, 짧은 지도 글', () => {
  const map = buildFeatureMap({ layout, files, modules, spec });
  assert.deepEqual(relatedRegions(map, ['check']).sort(), ['check', 'table']);
  assert.deepEqual(relatedRegions(map, ['clock']), ['clock'], '이어진 곳이 없으면 자기만');
  assert.deepEqual(relatedRegions(map, [], { modules: ['timer'] }), ['clock'], '모듈을 고치면 그 모듈을 쓰는 곳');
  const links = regionLinksText(map, 'table');
  assert.match(links, /check\(오늘 출결 체크\) 의 이벤트 "att:changed"/);
  assert.match(links, /저장 키 "attendance"/);
  assert.equal(regionLinksText(map, 'nope'), '');
  // 받는 칸에게 보내는 칸의 코드(자료 모양)를 발췌해 준다
  const shapes = linkShapesText(map, 'table', { check: "const rows = [];\nfunction save() {\n  const list = rows.map((r) => ({ no: r.no, state: r.state, at: Date.now() }));\n  app.store.set('attendance', list);\n}" });
  assert.match(shapes, /저장 키 "attendance" — check 가 내보내는 곳/);
  assert.match(shapes, /\{ no: r\.no, state: r\.state, at: Date\.now\(\) \}/, '모양이 보이는 앞줄까지');
  assert.equal(linkShapesText(map, 'clock', { check: 'x' }), '');
  assert.equal(linkShapesText(map, 'table', {}), '');
  const all = mapText(map);
  assert.match(all, /\[화면 오늘 출결\]/);
  assert.match(all, /이벤트 att:changed→table/);
  const focused = mapText(map, { focus: ['clock'] });
  assert.match(focused, /clock "수업 타이머" ★/);
  assert.doesNotMatch(focused, /table/, '초점이 있으면 이어진 곳만');
});

test('기능 지도가 계획·대화 AI 에게 간다: 고른 곳과 이어진 곳, 실행 대상이 비면 고른 곳으로', async () => {
  const map = buildFeatureMap({ layout, files, modules, spec });
  const p = buildPlanPrompt({ layout: { ...layout, grid: { cols: 12, rows: 12 } }, regions: {}, request: '출결 저장 방식 바꿔', sharedCss: '', featureMap: mapText(map, { focus: ['check'] }), focus: { regions: ['check'], modules: [], related: relatedRegions(map, ['check']) } });
  assert.match(p, /# 🗺 기능 지도/);
  assert.match(p, /고른 곳: check/);
  assert.match(p, /이어진 곳: table/);
  const ctx = { projectName: 'x', screens: [], featureMap: mapText(map), focus: { regions: [{ id: 'check', title: '오늘 출결 체크' }], modules: [], related: ['table'] } };
  const built = buildChatPrompt({ question: '버튼 크게', ctx });
  assert.match(built.prompt, /기능 지도에서 누른 곳: 영역 check/);
  assert.ok(built.parts.some((x) => x.key === 'map'));
  const out = await runChatHarness({ question: '버튼 크게', ctx, regionIds: ['check', 'clock', 'table'], call: async () => JSON.stringify({ replyType: 'execute', answer: '크게 할게요', executeAction: 'edit', executePrompt: '버튼을 크게', targets: [] }) });
  assert.deepEqual(out.targets, ['check']);
  assert.ok(out.checks.some((c) => c.id === 'focus'));
});

test('다시 점검할 곳은 고친 곳이 보내는 쪽만 (값을 주는 쪽은 그대로)', () => {
  const map = buildFeatureMap({ layout, files, modules, spec });
  assert.deepEqual(relatedRegions(map, ['table'], { direction: 'out' }), ['table'], 'table 은 받기만 하므로 자기만');
  assert.deepEqual(relatedRegions(map, ['table']).sort(), ['check', 'table'], 'AI 에게는 주고받는 곳 모두');
  assert.deepEqual(relatedRegions(map, ['check'], { direction: 'out' }).sort(), ['check', 'table']);
});

test('기능 지도: 요청서 항목은 칸 이름이 맞는 칸에 — 지시가 긴 칠판 칸이 다른 칸 항목을 끌어가지 않는다', () => {
  const lay = {
    name: '진자',
    screens: [
      { id: 'board', title: '수업 화면(칠판)', grid: { cols: 12, rows: 12 }, regions: [{ id: 'board-steps', title: '수업 단계와 타이머', x: 0, y: 0, w: 4, h: 12 }, { id: 'board-results', title: '모둠 결과 모아 보기', x: 4, y: 0, w: 8, h: 12 }] },
      { id: 'graph', title: '그래프', grid: { cols: 12, rows: 12 }, regions: [{ id: 'graph-charts', title: '주기²-길이 그래프', x: 0, y: 0, w: 12, h: 12 }] },
    ],
  };
  const fl = {
    'board-steps': { html: '<div><h2>수업 단계</h2></div>', js: '', prompt: '수업 단계: 도입 → 측정(모둠마다 주기 재기, 결과 표에 적기) → 정리(모둠 결과 비교, 그래프 보기, 오차 이야기) → 보고서 제출. 단계마다 타이머' },
    'board-results': { html: '<div><h2>모둠 결과</h2></div>', js: '', prompt: '모은 결과' },
    'graph-charts': { html: '<div><h2>그래프</h2></div>', js: '', prompt: '그래프' },
  };
  const sp = { screens: [
    { id: 'board', title: '수업 화면(칠판)', items: [{ id: 'x', text: '모둠 결과 모아 보기: 칠판에 모으기로 들어온 모둠의 주기·오차를 표와 그래프로 비교' }] },
    { id: 'graph', title: '그래프', items: [{ id: 'y', text: '모둠마다 다른 색으로 한 그래프에 겹쳐 비교' }] },
  ] };
  const map = buildFeatureMap({ layout: lay, files: fl, modules: [], spec: sp });
  assert.deepEqual(map.regions['board-results'].items.map((i) => i.id), ['x']);
  assert.deepEqual(map.regions['graph-charts'].items.map((i) => i.id), ['y']);
  assert.deepEqual(map.regions['board-steps'].items, []);
});
