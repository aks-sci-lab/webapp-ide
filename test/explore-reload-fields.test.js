// 빛·심장 실험 길잡이 시뮬레이션(2026-12-09)에서 찾은 점검 헛경보와 흐릿한 글:
// "입력한 값 3개가 저장되는데 새로고침하면 칸이 비어 있습니다" 가 같은 영역에 3~5번 갔다.
// 닫힌 고치기 창 속 숨은 칸·새로고침 뒤 목록 글로 보이는 값은 잃은 것이 아니고,
// 진짜로 잃은 값은 어느 칸·어떤 값·어느 저장 키인지 알려 줘야 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { exploreProject } from '../lib/explore.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';

const REGIONS = {
  // 고치기 창: 열어서 저장하면 창은 닫히고(칸은 숨은 채 DOM 에 남음) 항목은 목록 글로 보인다
  editor: {
    html: '<ul id="ed-list"></ul><button type="button" id="ed-edit">✏️ 고치기</button><div id="ed-box" hidden><input id="ed-a" aria-label="1번째 항목"><input id="ed-b" aria-label="2번째 항목"><button type="button" id="ed-save">저장</button></div>',
    css: '',
    js: `const load = () => { try { return JSON.parse(localStorage.getItem('ed:items')) || ['가위', '종이']; } catch { return ['가위', '종이']; } };
const list = root.querySelector('#ed-list'), box = root.querySelector('#ed-box');
const draw = () => { list.textContent = ''; for (const t of load()) { const li = document.createElement('li'); li.textContent = t; list.append(li); } };
root.querySelector('#ed-edit').addEventListener('click', () => { const it = load(); box.hidden = false; root.querySelector('#ed-a').value = it[0] || ''; root.querySelector('#ed-b').value = it[1] || ''; });
root.querySelector('#ed-save').addEventListener('click', () => { localStorage.setItem('ed:items', JSON.stringify([root.querySelector('#ed-a').value, root.querySelector('#ed-b').value])); box.hidden = true; draw(); });
draw();`,
  },
  // 진짜 잘못: "bk:name" 에 저장하고 "bk:nm" 에서 읽는다
  broken: {
    html: '<label>이름 <input id="bk-name"></label>',
    css: '',
    js: `const el = root.querySelector('#bk-name');
el.value = localStorage.getItem('bk:nm') || '';
el.addEventListener('input', () => localStorage.setItem('bk:name', el.value));`,
  },
  // 저장된 값을 조금 늦게(비동기로) 채우는 칸은 잃은 것이 아니다
  late: {
    html: '<label>메모 <input id="lt-memo"></label>',
    css: '',
    js: `const el = root.querySelector('#lt-memo');
setTimeout(() => { el.value = localStorage.getItem('lt:memo') || ''; }, 400);
el.addEventListener('input', () => localStorage.setItem('lt:memo', el.value));`,
  },
};

test('explore reload check: hidden editor inputs and late restore are fine, lost values are named concretely', { timeout: 200000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-reload-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'reload', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'editor', title: '항목', x: 0, y: 0, w: 4, h: 12 },
      { id: 'broken', title: '이름', x: 4, y: 0, w: 4, h: 12 },
      { id: 'late', title: '메모', x: 8, y: 0, w: 4, h: 12 },
    ] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    for (const [id, f] of Object.entries(REGIONS)) await p.writeRegion(id, f, { backup: false });
    const ex = await exploreProject(p, browser);
    assert.ok(!ex.error, ex.error);
    const lost = (id) => (ex.regions.find((r) => r.id === id)?.reloadReverted || []).filter((x) => x.kind === 'input');
    assert.deepEqual(lost('editor'), [], '닫힌 고치기 창의 숨은 칸은 헛경보');
    assert.deepEqual(lost('late'), [], '조금 늦게 채우는 칸은 헛경보');
    const b = lost('broken');
    assert.ok(b.length > 0, '저장 키와 읽는 키가 다른 칸은 잡아야 함');
    assert.match(b[0].message, /#bk-name/);
    assert.match(b[0].message, /김민수/);
    assert.match(b[0].message, /bk:name/);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
