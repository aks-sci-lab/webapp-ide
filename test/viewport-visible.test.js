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

// 2026-12-15 앱 5개 시뮬: 고친 뒤 그래프 아래(x 축)가 안쪽 상자에 잘림, 칸 안을 내려야 잔차 그래프가 보임,
// 크게 보기 숫자 "01:0(" 이 잘림 — 셋 다 "잘 됨" 이었다
test('화면 크기 점검: 안쪽 상자에 잘린 그래프·칸 안 스크롤 뒤 그래프·잘린 큰 숫자를 잡는다', { timeout: 180000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const bad = await oneScreen(`<h2>그래프</h2>
    <div class="wrap"><canvas id="fit" width="600" height="400" style="width:100%;height:400px"></canvas></div>
    <div class="scroller"><div style="height:120px">결과 글</div><svg id="res" viewBox="0 0 300 200" style="width:100%;height:220px"><line x1="0" y1="100" x2="300" y2="100" stroke="#333"/></svg></div>
    <div class="big">01:05</div>`,
  ':scope { padding: 10px; border: 1px solid #ccc; background: #fff; } .wrap { height: 200px; overflow: hidden; } .scroller { height: 160px; overflow: auto; } .big { font-size: 120px; width: 160px; overflow: hidden; white-space: nowrap; line-height: 1.2; }');
  try {
    const r = await checkViewports(bad.p, browser);
    assert.ok(!r.error, r.error);
    const kinds = (k) => r.issues.filter((i) => i.kind === k);
    assert.ok(kinds('graph-clip').some((i) => /잘립니다/.test(i.message) && i.level === 'error'), JSON.stringify(r.issues.map((i) => `${i.kind}:${i.message}`)));
    assert.ok(kinds('graph-scroll').some((i) => /내려야 보입니다/.test(i.message)), '칸 안 스크롤 뒤 그래프');
    assert.ok(kinds('text-clip').some((i) => /01:05/.test(i.message) && i.level === 'error'), '잘린 큰 숫자');
  } finally { await fs.rm(bad.dir, { recursive: true, force: true }); }
  // 넉넉한 상자·한 줄 말줄임(…)은 문제 아님
  const good = await oneScreen(`<h2>그래프</h2><div class="wrap"><canvas width="600" height="300" style="width:100%;height:180px"></canvas></div>
    <p class="chip">아주 긴 이름표 글자는 말줄임으로 줄여 보여 줍니다 아주 긴 이름표</p><div class="big">01:05</div>`,
  ':scope { padding: 10px; border: 1px solid #ccc; background: #fff; } .wrap { height: 200px; overflow: hidden; border-radius: 12px; } .chip { width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .big { font-size: 64px; overflow: hidden; }');
  try {
    const r = await checkViewports(good.p, browser);
    assert.deepEqual(r.issues.filter((i) => ['graph-clip', 'graph-scroll', 'text-clip'].includes(i.kind)).map((i) => `${i.viewport} ${i.kind}: ${i.message}`), []);
  } finally { await fs.rm(good.dir, { recursive: true, force: true }); }
});
