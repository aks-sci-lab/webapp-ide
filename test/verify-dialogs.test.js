// 빛 실험 길잡이(2026-12-09): 앱이 confirm() 을 부르면 머리 없는 브라우저가 멈춰 동작 테스트 10개 결과를 하나도 못 받고 "0/0" 이 됐다.
// 점검 중에는 확인창·알림창을 "예" 로 누른 것으로 보고 끝까지 돌리는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { verifyProject } from '../lib/app-verify.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';

test('verify: tests that click a button using confirm()/alert() still run and report results', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-dialog-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'dialog', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [{ id: 'clr', title: '지우기', x: 0, y: 0, w: 12, h: 12 }] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    await p.writeRegion('clr', {
      html: '<p id="clr-n">3개</p><button type="button" id="clr-btn">모두 지우기</button>',
      css: '',
      js: "root.querySelector('#clr-btn').addEventListener('click', () => { if (!confirm('모두 지울까요?')) return; root.querySelector('#clr-n').textContent = '0개'; alert('지웠어요'); });",
    }, { backup: false });
    await p.writeTests([{ name: '지우기', steps: [{ action: 'click', selector: '#clr-btn', value: '' }, { action: 'expectText', selector: '#clr-n', value: '0개' }] }]);
    const r = await verifyProject(p, { explore: false, viewports: false });
    assert.equal(r.browserError, '');
    assert.deepEqual(r.browser.testResults.map((x) => x.ok), [true]);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
