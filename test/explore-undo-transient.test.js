// 자유 낙하 길잡이 시뮬레이션(2026-12-09)에서 찾은 되돌리기 점검 헛경보:
// 모둠 고르기 버튼 뒤 되돌리기, 잠깐 뜨는 알림 글("지웠어요" → "되돌렸어요") 차이로 "바로 앞 화면으로 돌아가지 않습니다" 가 나고
// 엉뚱한 조언("복사본을 넣으세요")이 갔다. 고르기 버튼·알림 글은 빼고, 진짜 잘못은 맞는 조언으로 알려 주는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { exploreProject } from '../lib/explore.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';

const region = (p, record) => ({
  html: `<div class="${p}-groups"><button type="button" data-g="1모둠">1모둠</button><button type="button" data-g="2모둠">2모둠</button></div>
<ul class="${p}-list"></ul><button type="button" class="${p}-del">🗑 맨 위 지우기</button><button type="button" class="${p}-undo">↶ 되돌리기</button><p class="toast" aria-live="polite"></p>`,
  css: '',
  js: `const KEY = '${p}:rows', GK = '${p}:g';
let rows; try { rows = JSON.parse(localStorage.getItem(KEY)) || ['사과', '배', '감']; } catch { rows = ['사과', '배', '감']; }
const hist = [];
const list = root.querySelector('.${p}-list'), toast = root.querySelector('.toast');
const save = () => localStorage.setItem(KEY, JSON.stringify(rows));
const draw = () => {
  list.textContent = '';
  for (const r of rows) { const li = document.createElement('li'); li.textContent = r; list.append(li); }
  root.querySelectorAll('[data-g]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.g === (localStorage.getItem(GK) || '1모둠') ? 'true' : 'false'));
};
root.querySelector('.${p}-del').addEventListener('click', () => { if (!rows.length) return; ${record ? 'hist.push(rows.slice());' : ''} rows = rows.slice(1); save(); toast.textContent = '지웠어요'; draw(); });
root.querySelector('.${p}-undo').addEventListener('click', () => { if (!hist.length) return; rows = hist.pop(); save(); toast.textContent = '되돌렸어요'; draw(); });
root.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { localStorage.setItem(GK, b.dataset.g); toast.textContent = b.dataset.g + '로 바꿨어요'; draw(); }));
draw();`,
});

test('explore undo check: ignores pick buttons and toast text, explains an unrecorded action', { timeout: 200000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-undo-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'undo', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'good', title: '바른 되돌리기', x: 0, y: 0, w: 6, h: 12 },
      { id: 'bad', title: '기록 없는 지우기', x: 6, y: 0, w: 6, h: 12 },
    ] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    await p.writeRegion('good', region('gd', true), { backup: false });
    await p.writeRegion('bad', region('bd', false), { backup: false });
    const ex = await exploreProject(p, browser);
    assert.ok(!ex.error, ex.error);
    const undo = (id) => (ex.regions.find((r) => r.id === id)?.logic || []).filter((x) => x.kind === 'undo');
    assert.deepEqual(undo('good'), [], '고르기 버튼·알림 글 차이는 헛경보');
    const bad = undo('bad');
    assert.ok(bad.length > 0, '되돌리기가 지우기를 기록하지 않으면 잡아야 함');
    assert.match(bad[0].message, /기록을 남기지 않/);
    assert.doesNotMatch(bad[0].message, /모둠/);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
