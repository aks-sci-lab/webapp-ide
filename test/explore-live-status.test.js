// 심장박동 길잡이 시뮬레이션(2026-12-09)에서 찾은 점검 헛경보:
// 카메라·연결 안내 글처럼 누르면 바뀌고 새로고침하면 처음 글로 돌아오는 칸을
// "새로고침해야 저장된 데이터가 보입니다" 로 몰아 AI 가 고칠 것 없는 칸을 5번 고쳤다.
// 처음 화면에도 있던 글은 저장 자료로 보지 않되, 진짜로 한 번만 읽는 칸은 계속 잡는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { exploreProject } from '../lib/explore.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';

const REGIONS = {
  // 메모를 저장한다 (저장 자료에 "손가락" 이 들어감)
  saver: {
    html: '<button type="button" id="sv-add">＋ 메모 더하기</button><p id="sv-n"></p>',
    css: '',
    js: `const load = () => { try { return JSON.parse(localStorage.getItem('live:notes')) || []; } catch { return []; } };
const draw = () => { root.querySelector('#sv-n').textContent = load().length + '개'; };
root.querySelector('#sv-add').addEventListener('click', () => { localStorage.setItem('live:notes', JSON.stringify([...load(), '손가락 위치 메모'])); app.emit('notes'); draw(); });
draw();`,
  },
  // 카메라 안내 글: 누르면 바뀌고, 새로고침하면 처음 글("손가락을 대 주세요")로 돌아오는 것이 맞다
  camera: {
    html: '<button type="button" id="cm-start">▶ 카메라 켜기</button><p id="cm-msg">손가락 끝으로 카메라를 덮어 주세요</p>',
    css: '',
    js: `root.querySelector('#cm-start').addEventListener('click', () => { root.querySelector('#cm-msg').textContent = '재는 중이에요'; const n = JSON.parse(localStorage.getItem('live:notes') || '[]'); localStorage.setItem('live:notes', JSON.stringify([...n, '손가락 위치 메모'])); });`,
  },
  // 진짜 잘못: 저장된 메모를 시작할 때 한 번만 읽고 바뀌어도 다시 그리지 않는다
  reader: {
    html: '<ul id="rd-list"></ul>',
    css: '',
    js: `const ul = root.querySelector('#rd-list');
for (const t of JSON.parse(localStorage.getItem('live:notes') || '[]')) { const li = document.createElement('li'); li.textContent = t; ul.append(li); }`,
  },
};

test('explore: status text that resets to its first words on reload is not "stale", a read-once list still is', { timeout: 200000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-live-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'live', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'saver', title: '메모', x: 0, y: 0, w: 4, h: 12 },
      { id: 'camera', title: '카메라', x: 4, y: 0, w: 4, h: 12 },
      { id: 'reader', title: '목록', x: 8, y: 0, w: 4, h: 12 },
    ] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    for (const [id, f] of Object.entries(REGIONS)) await p.writeRegion(id, f, { backup: false });
    const ex = await exploreProject(p, browser);
    assert.ok(!ex.error, ex.error);
    const stale = (id) => (ex.regions.find((r) => r.id === id)?.reloadReverted || []).filter((x) => /새로고침해야 저장된/.test(x.message));
    assert.deepEqual(stale('camera'), [], '처음 안내 글로 돌아온 카메라 칸은 헛경보');
    assert.ok(stale('reader').length > 0, '한 번만 읽는 목록은 여전히 잡아야 함');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
