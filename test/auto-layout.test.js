// 🤖 AI 가 알아서 레이아웃 잡기: 휴대폰 순서(phone) → 휴대폰 배치, 여러 화면 앱의 휴대폰 접기, 화면 크기 점검의 휴대폰
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { parseProposeResponse, PROPOSE_LAYOUT_SYSTEM } from '../lib/workflow.js';
import { stackBreakpoint } from '../public/tree.js';
import { checkViewports } from '../lib/viewport-check.js';
import { findBrowser } from '../lib/shot.js';
import { buildChatPrompt } from '../lib/chat-harness.js';

test('휴대폰 배치: 한 줄로 쌓고, AI 가 준 순서를 따르고, 높이는 2~6칸', () => {
  const regs = [
    { id: 'head', x: 0, y: 0, w: 12, h: 1 },
    { id: 'log', x: 8, y: 1, w: 4, h: 11 },
    { id: 'graph', x: 0, y: 1, w: 8, h: 11 },
  ];
  const plain = stackBreakpoint(regs);
  assert.deepEqual(Object.keys(plain.regions), ['head', 'graph', 'log'], '순서가 없으면 위→아래, 왼쪽→오른쪽');
  assert.ok(Object.values(plain.regions).every((p) => p.x === 0 && p.w === 12));
  assert.deepEqual(plain.regions.head, { x: 0, y: 0, w: 12, h: 2 });
  assert.equal(plain.regions.graph.h, 6);
  assert.equal(plain.grid.fill, false);
  const ordered = stackBreakpoint(regs, { order: ['head', 'log', 'graph'] });
  assert.deepEqual(Object.entries(ordered.regions).sort((a, b) => a[1].y - b[1].y).map(([id]) => id), ['head', 'log', 'graph']);
});

test('배치 추천: 시스템 글이 쪼개지지 않는 배치와 휴대폰 순서를 요구하고, phone 은 그 화면 영역만 남긴다', () => {
  assert.match(PROPOSE_LAYOUT_SYSTEM, /phone/);
  assert.match(PROPOSE_LAYOUT_SYSTEM, /쪼개지지 않게/);
  const p = parseProposeResponse(JSON.stringify({
    summary: '실험 1화면',
    screens: [{
      id: 'lab', title: '실험',
      regions: [{ id: 'lab-head', title: '머리글' }, { id: 'lab-graph', title: '그래프' }, { id: 'lab-connect', title: '연결' }],
      layout: { fill: true, rows: [{ height: 1, cells: [{ id: 'lab-head', width: 12 }] }, { height: 11, cells: [{ id: 'lab-graph', width: 8 }, { id: 'lab-connect', width: 4 }] }] },
      phone: ['lab-head', 'lab-connect', 'nope', 'lab-graph', 'lab-connect'],
    }],
  }));
  assert.deepEqual(p.screens[0].phone, ['lab-head', 'lab-connect', 'lab-graph']);
});

test('채팅 하네스: 레이아웃 화면에서 물으면 배치 요청은 layout 으로 실행하라고 알려 준다', () => {
  const { prompt } = buildChatPrompt({ question: '연결 버튼을 위로', ctx: { view: { name: 'layout', device: 'mobile' } } });
  assert.match(prompt, /📐 레이아웃/);
  assert.match(prompt, /휴대폰 배치/);
  assert.match(prompt, /executeAction "layout"/);
  const plain = buildChatPrompt({ question: '연결 버튼을 위로', ctx: {} });
  assert.doesNotMatch(plain.prompt, /📐 레이아웃\(칸 배치\)/);
});

async function multiScreenProject({ phoneBp = false } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-autolayout-'));
  const p = new Project(dir);
  const grid = { cols: 12, rows: 12, gap: 8, fill: true };
  const lab = [
    { id: 'lab-head', title: '머리글', x: 0, y: 0, w: 12, h: 1 },
    { id: 'lab-graph', title: '그래프', x: 0, y: 1, w: 6, h: 11 },
    { id: 'lab-table', title: '표', x: 6, y: 1, w: 3, h: 11 },
    { id: 'lab-connect', title: '연결', x: 9, y: 1, w: 3, h: 11 },
  ];
  const layout = {
    name: '센서 실험', mode: 'grid', grid, regions: lab, activeScreen: 'lab',
    screens: [
      { id: 'lab', title: '실험', grid, regions: lab, ...(phoneBp ? { breakpoints: { mobile: stackBreakpoint(lab, { order: ['lab-head', 'lab-connect', 'lab-graph', 'lab-table'] }) } } : {}) },
      { id: 'notes', title: '기록', grid, regions: [{ id: 'notes-list', title: '목록', x: 0, y: 0, w: 12, h: 12 }] },
    ],
  };
  await p.init(layout);
  await p.saveLayout(layout);
  const box = ':scope { padding: 10px; border: 1px solid #ccc; background: #fff; }';
  for (const r of [...lab, { id: 'notes-list' }]) await p.writeRegion(r.id, { html: `<h2>${r.title || r.id}</h2><p>센서 값을 여기에 보여 줍니다. 온도 습도 조도</p>`, css: box }, { backup: false });
  return { p, dir };
}

test('여러 화면 앱: 휴대폰 폭이면 칸을 한 줄로 쌓고(배치가 없을 때), 화면마다 정한 휴대폰 배치는 그 화면에만', async () => {
  const a = await multiScreenProject();
  try {
    const html = await buildApp(a.p, { preview: false });
    assert.match(html, /@media \(max-width: 600px\) \{\n {2}\.ide-screen\[data-screen="lab"\], \.ide-screen\[data-screen="lab"\] \.ide-grid \{ display: flex !important; flex-direction: column/);
    assert.match(html, /#app > \.ide-screen\[hidden\] \{ display: none !important; \}/, '숨은 화면은 휴대폰에서도 숨김');
  } finally { await fs.rm(a.dir, { recursive: true, force: true }); }
  const b = await multiScreenProject({ phoneBp: true });
  try {
    const html = await buildApp(b.p, { preview: false });
    assert.match(html, /\.ide-screen\[data-screen="lab"\] > section\[data-region="lab-connect"\] \{ grid-area: 3 \/ 1 \/ span 6 \/ span 12 !important; \}/);
    assert.doesNotMatch(html, /\.ide-screen\[data-screen="lab"\], \.ide-screen\[data-screen="lab"\] \.ide-grid \{ display: flex/, '배치를 정한 화면은 그 배치를 씀');
    assert.match(html, /\.ide-screen\[data-screen="notes"\], \.ide-screen\[data-screen="notes"\] \.ide-grid \{ display: flex/, '정하지 않은 화면은 쌓기');
  } finally { await fs.rm(b.dir, { recursive: true, force: true }); }
});

test('화면 크기 점검: 휴대폰 크기를 재고, 여러 화면 앱이 휴대폰에서 쪼개지지 않는다', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const { p, dir } = await multiScreenProject();
  try {
    const r = await checkViewports(p, browser);
    assert.ok(!r.error, r.error);
    assert.ok(r.sizes.some((v) => v.id === 'phone'));
    assert.deepEqual(r.issues.filter((i) => i.kind === 'phone-narrow' || i.kind === 'hscroll'), []);
    // 접기를 빼면(옛 빌드처럼) 휴대폰 점검이 좁은 칸을 잡는다
    const layout = await p.getLayout();
    layout.screens[0].breakpoints = { mobile: { grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: Object.fromEntries(layout.screens[0].regions.map((x) => [x.id, { x: x.x, y: x.y, w: x.w, h: x.h }])) } };
    await p.saveLayout(layout);
    const bad = await checkViewports(p, browser);
    const narrow = bad.issues.filter((i) => i.kind === 'phone-narrow');
    assert.ok(narrow.some((i) => i.region === 'lab-table' && i.level === 'error'), JSON.stringify(bad.issues));
    assert.ok(narrow.every((i) => i.viewport === 'phone'));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
