// 2026-12-15 센서 수업 시뮬레이션: 선생님이 "0:00 으로 보이게", "8모둠으로" 바꿔 달라고 한 뒤의 점검에서
// 옛 점검 순서가 바뀌기 전 값("0", "6개")을 기다리다 실패 → 선생님은 앱이 틀린 줄 알았다.
// 방금 바꾼 칸(changed)의 값·글·개수를 기다리던 실패는 앱 문제로 세지 않고 staleExpect 로 표시하는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { verifyProject } from '../lib/app-verify.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';
import { easyTestFail } from '../public/app-verifier.js';

test('verify: failures that wait for the old value of a just-changed region are marked stale, others stay failures', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-stale-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'stale', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [
      { id: 'tim', title: '타이머', x: 0, y: 0, w: 6, h: 12 },
      { id: 'grp', title: '모둠', x: 6, y: 0, w: 6, h: 12 },
    ] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    await p.writeRegion('tim', { html: '<input id="tim-v" value="0:00">', css: '', js: '' }, { backup: false });
    await p.writeRegion('grp', { html: '<ul id="grp-list"><li>1모둠</li><li>2모둠</li></ul>', css: '', js: '' }, { backup: false });
    await p.writeTests([
      { name: '타이머 처음 값', steps: [{ action: 'expectValue', selector: '#tim-v', value: '0' }] },
      { name: '모둠 수', steps: [{ action: 'expectCount', selector: '#grp-list li', value: '6' }] },
    ]);
    const r = await verifyProject(p, { explore: false, viewports: false, changed: ['tim'] });
    const byName = Object.fromEntries(r.browser.testResults.map((x) => [x.name, x]));
    assert.equal(byName['타이머 처음 값'].ok, false);
    assert.equal(byName['타이머 처음 값'].staleExpect, true);
    assert.match(byName['타이머 처음 값'].suspect, /바꿔 달라고 하신 곳/);
    assert.equal(byName['모둠 수'].staleExpect, undefined, '바꾸지 않은 칸의 실패는 그대로 실패');
    assert.ok(!byName['모둠 수'].suspect);

    const r2 = await verifyProject(p, { explore: false, viewports: false });
    assert.ok(r2.browser.testResults.every((x) => !x.staleExpect), '바꾼 칸을 모르면 표시하지 않음');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('easyTestFail: check failures read as plain sentences', () => {
  const mk = (action, msg, selector = '#x') => ({ ok: false, steps: [{ action, selector, ok: false, msg }] });
  assert.match(easyTestFail(mk('expectValue', '값이 "0" 이 아님 (실제: "0:00")')), /"0" 이어야 하는데 "0:00"/);
  assert.match(easyTestFail(mk('expectCount', '6개가 아니라 8개')), /6개.*8개/);
  assert.doesNotMatch(easyTestFail(mk('expectText', '"합계" 가 없음 (실제: "총점 12")')), /실제:/);
});
