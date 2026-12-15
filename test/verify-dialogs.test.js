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

// 편집기 안 숨은 창 점검(미리보기 ?test=N)도 같게: 2026-12-14 센서 수업 5개 시뮬레이션에서 점검·고치기 도중
// 선생님 브라우저에 확인 창이 10~12번 뜨고 내려받기 폴더에 모르는 CSV 파일이 생겼다.
test('editor test runner: confirm/alert/download inside the hidden check window never reach the teacher', { timeout: 120000 }, async (t) => {
  const { findChromium } = await import('./fixtures/browser.js');
  const chromium = await findChromium();
  if (!chromium) return t.skip('브라우저가 없어 건너뜀');
  const { buildApp, testRunnerScript } = await import('../lib/build.js');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-runner-'));
  const browser = await chromium.launch();
  try {
    const p = new Project(tmp);
    const layout = { name: 'runner', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [{ id: 'clr', title: '지우기', x: 0, y: 0, w: 12, h: 12 }] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    await p.writeRegion('clr', {
      html: '<p id="clr-n">3개</p><button type="button" id="clr-btn">모두 지우고 표 받기</button>',
      css: '',
      js: [
        "root.querySelector('#clr-btn').addEventListener('click', () => {",
        "  if (!confirm('모두 지울까요?')) return;",
        "  root.querySelector('#clr-n').textContent = '0개'; alert('지웠어요');",
        "  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['이름,값'], { type: 'text/csv' })); a.download = '측정.csv'; document.body.appendChild(a); a.click(); a.remove();",
        "  fetch('https://example.com/sheet', { method: 'POST', body: 'x' }).catch(() => { root.querySelector('#clr-n').dataset.blocked = '1'; });",
        "});",
      ].join('\n'),
    }, { backup: false });
    const tst = { name: '지우기', steps: [{ action: 'click', selector: '#clr-btn', value: '' }, { action: 'expectText', selector: '#clr-n', value: '0개' }] };
    const html = await buildApp(p, { preview: true, inject: testRunnerScript(tst, 0) });
    const page = await browser.newPage({ acceptDownloads: true });
    const seen = [];
    page.on('dialog', (d) => { seen.push('창: ' + d.message()); d.dismiss().catch(() => {}); });
    page.on('download', () => seen.push('내려받기'));
    page.on('request', (r) => { if (r.url().startsWith('https://example.com')) seen.push('바깥 전송'); });
    await page.route('https://example.com/**', (r) => r.abort());
    // 부모 창에 보내는 결과를 받으려고 iframe 없이 바로 열고 postMessage 를 가로챈다
    await page.addInitScript(() => { window.__results = []; const pm = window.postMessage.bind(window); Object.defineProperty(window, 'parent', { value: { postMessage: (m) => window.__results.push(m) } }); void pm; });
    await page.route('http://runner.test/', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto('http://runner.test/');
    await page.waitForFunction(() => window.__results.length > 0, null, { timeout: 15000 });
    const res = await page.evaluate(() => window.__results[0]);
    assert.equal(res.type, 'test-result');
    assert.deepEqual(res.results.map((x) => x.ok), [true, true], JSON.stringify(res.results));
    assert.deepEqual(seen, []);
    await page.close();
  } finally {
    await browser.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
