// 보온 실험 수업 앱 시뮬레이션(2026-12-09)에서 찾은 점검 헛경보:
// 학생이 실수로 못 열게 "1초 꾹 눌러야" 열리는 선생님 칠판 입구(🧑‍🏫)를 "눌러도 반응 없음" 으로 잡았다.
// title·aria-label 에 꾹/길게 누르기가 적힌 단추는 짧게 한 번 눌러 반응이 없어도 정상으로 보되, 진짜 죽은 단추는 계속 잡는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { exploreProject } from '../lib/explore.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';

const REGIONS = {
  head: {
    html: '<h1>보온 실험</h1><button type="button" id="hd-t" title="선생님 칠판 화면 (1초 꾹 누르기)" aria-label="선생님 칠판 화면 열기 (1초 꾹 누르기)">🧑‍🏫</button><button type="button" id="hd-dead">새로 고침</button>',
    css: '',
    js: `let tm = null;
const b = root.querySelector('#hd-t');
b.addEventListener('pointerdown', () => { tm = setTimeout(() => app.navigate('main'), 1000); });
b.addEventListener('pointerup', () => clearTimeout(tm));`,
  },
};

test('explore: a long-press-only button is not reported dead, a real dead button still is', { timeout: 200000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-longpress-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'lp', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [{ id: 'head', title: '제목', x: 0, y: 0, w: 12, h: 12 }] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    for (const [id, f] of Object.entries(REGIONS)) await p.writeRegion(id, f, { backup: false });
    const ex = await exploreProject(p, browser);
    assert.ok(!ex.error, ex.error);
    const dead = ex.regions.find((r) => r.id === 'head')?.deadButtons || [];
    assert.ok(!dead.some((d) => d.includes('🧑‍🏫')), `꾹 누르는 단추는 헛경보: ${dead.join(', ')}`);
    assert.ok(dead.some((d) => d.includes('새로 고침')), '아무 일도 안 하는 단추는 여전히 잡아야 함');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
