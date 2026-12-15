// 화면 크기 점검이 "모두 통과" 인데 선생님이 눈으로 찾은 것 (2026-12-15 센서 수업 시뮬레이션):
// 떠 있는 둥근 단추가 버튼을 가림 · 어두운 화면에서 흰 바탕 단추의 흰 글자 · 72.61769315524177 같은 긴 소수
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Project } from '../lib/project.js';
import { checkViewports } from '../lib/viewport-check.js';
import { findBrowser } from '../lib/shot.js';

async function oneScreen(html, css = ':scope { padding: 10px; border: 1px solid #ccc; background: #fff; }') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-vpvis-'));
  const p = new Project(dir);
  const grid = { cols: 12, rows: 12, gap: 8, fill: true };
  const regions = [{ id: 'meas', title: '측정', x: 0, y: 0, w: 12, h: 12 }];
  const layout = { name: '보이기 점검', mode: 'grid', grid, regions };
  await p.init(layout);
  await p.saveLayout(layout);
  await p.writeRegion('meas', { html, css }, { backup: false });
  return { p, dir };
}

test('화면 크기 점검: 떠 있는 단추에 가린 버튼, 안 보이는 글자, 너무 긴 소수를 잡는다', { timeout: 180000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const bad = await oneScreen(`<h2>측정</h2>
    <p>평균 심박수 <b>72.61769315524177</b> 회/분</p>
    <button type="button" class="ghost">흰 글자 단추</button>
    <div style="height:70vh"></div>
    <div style="display:flex;justify-content:flex-end"><button type="button" id="add-row">표에 넣기</button></div>
    <div class="fab" aria-label="백업" style="position:fixed;right:6px;bottom:6px;width:120px;height:90px;background:#ddd;border-radius:20px">💾</div>`,
  ':scope { padding: 10px; background: #fff; border: 1px solid #ccc; } .ghost { background: #fff; color: #fdfdfd; border: 1px solid #ccc; padding: 10px 16px; } #add-row { padding: 14px 24px; }');
  try {
    const r = await checkViewports(bad.p, browser);
    assert.ok(!r.error, r.error);
    const kinds = (k) => r.issues.filter((i) => i.kind === k);
    assert.ok(kinds('contrast').some((i) => /흰 글자 단추/.test(i.message) && i.level === 'error'), JSON.stringify(r.issues.map((i) => i.message)));
    assert.ok(kinds('long-decimal').some((i) => /72\.617693/.test(i.message)), '긴 소수');
    assert.ok(kinds('covered').some((i) => /표에 넣기/.test(i.message) && /백업/.test(i.message)), '가린 버튼');
  } finally { await fs.rm(bad.dir, { recursive: true, force: true }); }
  // 멀쩡한 앱은 셋 다 없음
  const good = await oneScreen(`<h2>측정</h2><p>평균 심박수 <b>72.6</b> 회/분</p><button type="button">잘 보이는 단추</button>`);
  try {
    const r = await checkViewports(good.p, browser);
    assert.deepEqual(r.issues.filter((i) => ['contrast', 'long-decimal', 'covered'].includes(i.kind)), []);
  } finally { await fs.rm(good.dir, { recursive: true, force: true }); }
});
