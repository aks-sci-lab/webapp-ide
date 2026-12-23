// 🌐 웹 버전 ⚙ 설정 → 💻 내 컴퓨터 AI 의 [연결 끊기] (2026-12-23 진짜 AI 로 써 보며 찾은 것):
// 누르자마자 묻지 않고 끊겼고(설정 창을 [취소]로 닫아도 끊긴 채), 위 막대는 계속 "🟢 💻 내 컴퓨터 AI" 였다.
// → 먼저 묻고, 끊거나 이은 뒤에는 위 막대 표시를 고치라고 알린다 (onChange).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChromium } from './fixtures/browser.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8' };

// public/ 을 그대로 내주는 작은 서버 + 빈 시험 화면 (/api 는 브라우저 쪽에서 가짜로 답한다)
function serve() {
  const server = http.createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/' || p === '/blank.html') {
      res.writeHead(200, { 'Content-Type': TYPES['.html'] });
      return res.end('<!doctype html><meta charset="utf-8"><title>시험</title><body><div id="box"></div></body>');
    }
    const file = path.join(PUBLIC, path.normalize(p));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    try {
      const data = await fs.readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('💻 내 컴퓨터 AI [연결 끊기]: 먼저 묻고, [그대로 두기]면 끊지 않고, 끊은 뒤에는 위 막대를 고치라고 알린다', { timeout: 120000 }, async (t) => {
  const chromium = await findChromium();
  if (!chromium) return t.skip('크로미움을 띄울 수 없는 컴퓨터');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // 가짜 엔진: 이어진 상태로 시작 → unpair 를 받으면 끊긴 상태
    const posts = [];
    const linked = { web: true, running: true, versionOk: true, paired: true, saved: true, pairedAt: '2026-12-22T01:02:03.000Z', url: 'http://127.0.0.1:47815', clis: [{ id: 'claude', label: 'Claude Code', installed: true, loggedIn: true }] };
    let state = linked;
    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const u = new URL(req.url());
      if (u.pathname === '/api/bridge-link' && req.method() === 'POST') {
        const body = JSON.parse(req.postData() || '{}');
        posts.push(body.action);
        if (body.action === 'unpair') state = { ...linked, paired: false, saved: false, pairedAt: '', clis: [] };
        return route.fulfill({ json: state });
      }
      if (u.pathname === '/api/bridge-link') return route.fulfill({ json: state });
      return route.fulfill({ json: {} });
    });
    await page.goto(`${base}/blank.html`);
    await page.evaluate(async () => {
      const { mountBridgeLink } = await import('/bridge-link-ui.js');
      window.changes = 0;
      mountBridgeLink(document.getElementById('box'), { getPreset: () => 'claude', setPreset: () => {}, onChange: () => { window.changes += 1; } });
    });
    const unlink = page.locator('[data-bl="unpair"]');
    await unlink.waitFor({ timeout: 20000 });
    assert.match(await page.locator('#box').innerText(), /2026-12-22에 연결/);

    // ① 누르면 바로 끊지 않고 묻는다
    await unlink.click();
    await page.locator('[data-bl="unpair-yes"]').waitFor();
    assert.match(await page.locator('#box').innerText(), /연결을 끊을까요\?[\s\S]*바로 끊겨요[\s\S]*허락 창을 한 번 더/);
    assert.deepEqual(posts, [], '묻는 동안에는 아무것도 보내지 않아요');

    // ② [그대로 두기] → 이어진 채, 보낸 것 없음
    await page.click('[data-bl="unpair-no"]');
    await unlink.waitFor();
    assert.deepEqual(posts, []);
    assert.equal(await page.evaluate(() => window.changes), 0);
    assert.equal(await page.locator('[data-bl="test"]').count(), 1, '쓸 AI 줄도 그대로');

    // ③ 다시 눌러 [네, 연결 끊기] → 끊고, 위 막대를 고치라고 한 번 알린다
    await unlink.click();
    await page.click('[data-bl="unpair-yes"]');
    await page.locator('[data-bl="pair"]').waitFor({ timeout: 20000 });
    assert.deepEqual(posts, ['unpair']);
    assert.equal(await page.evaluate(() => window.changes), 1);
    assert.match(await page.locator('#box').innerText(), /연결을 끊었어요/);
    assert.equal(await page.locator('[data-bl="unpair"], [data-bl="unpair-yes"]').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
