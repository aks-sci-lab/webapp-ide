// 🧭 길잡이 — 길잡이 요청서 없이 만든 앱(💬 대화로 만든 앱)에서도 길을 잃지 않는지 실제 브라우저로 본다.
//
// 2026-12-22 진짜 AI 검증에서 찾은 것:
//  - 대화로 만든 앱에서 길잡이를 열면 25분 전에 끝난 "만드는 중" 화면이 그대로 떴고, 뒤로·그만 만들기도 듣지 않았다 (새로 고쳐야 풀림)
//  - 대화로 만든 앱은 ✨ 한 번 더 다듬기에 갈 길이 없었다 (길잡이가 새 앱 고르기부터 시작)
//  - 처음 열리는 기본 앱("내 웹앱")에서 길잡이를 쓰면 AI 가 지어 준 앱 이름이 버려졌다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ownAppName, buildSpec } from '../public/guide.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromium = await findChromium();

test('앱 이름: 기본 이름("내 웹앱")은 사람이 지은 이름이 아니다 → AI 가 지은 이름을 쓴다', () => {
  assert.equal(ownAppName('내 웹앱'), '');
  assert.equal(ownAppName('내 앱'), '');
  assert.equal(ownAppName('my-app'), '', '폴더 이름 같은 영어 한 낱말도 지은 이름이 아니다');
  assert.equal(ownAppName('우리 반 출결부'), '우리 반 출결부');
  assert.equal(ownAppName('  용수철 실험  '), '용수철 실험');
  assert.equal(ownAppName(''), '');
  // 길잡이가 요청서 제목을 정하는 식 그대로: 지은 이름이 없으면 AI 가 준 제목
  const title = (appName, aiTitle) => buildSpec({ kind: 'custom', oneLiner: '실험 기구 빌려주는 장부', answers: {}, questions: [], title: ownAppName(appName) || aiTitle }).title;
  assert.equal(title('내 웹앱', '실험 기구 대여 장부'), '실험 기구 대여 장부');
  assert.equal(title('과학실 장부', '실험 기구 대여 장부'), '과학실 장부');
});

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-guidechat-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 80) throw new Error('서버가 켜지지 않았습니다');
    await new Promise((r) => setTimeout(r, 150));
  }
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  return { api, base, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

test('대화로 만든 앱에서 🧭 길잡이: 다듬기·찍어서 고치기부터 보이고, 끝난 "만드는 중" 화면이 다시 뜨지 않는다', { timeout: 120000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const srv = await startServer();
  let browser;
  try {
    // 길잡이 요청서 없이 칸과 코드만 있는 앱 (대화 한 줄로 만든 앱과 같은 상태)
    const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), name: '용수철 진동 실험', mode: 'grid', grid, regions: [{ id: 'note', title: '기록', x: 0, y: 0, w: 12, h: 12 }] });
    await srv.api('PUT', '/api/regions/note', { html: '<h2>기록</h2><button type="button" id="note-add">더하기</button>', css: '', js: '' });
    assert.equal((await srv.api('GET', '/api/guide')).spec ?? null, null);

    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    const openGuide = async () => {
      if (await page.locator('#btnGuide').isVisible()) await page.click('#btnGuide');
      else { await page.click('#btnMore'); await page.click('[data-more="#btnGuide"]'); }
      await page.waitForSelector('.gd-sheet .gd-title');
      await page.waitForTimeout(350);
    };
    const title = () => page.locator('.gd-sheet .gd-title').innerText();
    const closeGuide = async () => { await page.click('.gd-sheet [data-gd="close"]'); await page.waitForTimeout(400); };

    // ① 처음 열면: 새 앱 고르기가 아니라 다듬기·고치기 도구
    await openGuide();
    assert.match(await title(), /원하는 대로 됐나요\?/);
    assert.equal(await page.locator('.gd-sheet [data-gd="polish"]').count(), 1, '✨ 한 번 더 다듬기에 갈 수 있다');
    assert.equal(await page.locator('.gd-sheet [data-gd="pointFix"]').count(), 1);
    assert.equal(await page.locator('.gd-sheet [data-gd="newGuide"]').count(), 1);
    assert.match(await page.locator('.gd-sheet .gd-body').innerText(), /대화로 만든 앱이라/);
    await closeGuide();

    // ② 대화로 잡은 배치로 만들기가 끝나 진행판이 닫힌 뒤(closeAfter): 다시 열어도 "만드는 중"이 아니다
    await page.evaluate(async () => {
      const m = await import('/guide-ui.js');
      await m.guideResume(async () => {}, { closeAfter: true, stage: '이 배치로 앱을 만드는 중…', done: '다 만들었어요' });
    });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.gd-sheet').isVisible(), false, '다 만들면 진행판은 닫힌다');
    await openGuide();
    assert.match(await title(), /원하는 대로 됐나요\?/, '끝난 "만드는 중" 화면이 다시 뜨지 않는다');
    assert.equal(await page.locator('.gd-sheet [data-gd="abort"]').count(), 0);
    assert.equal(await page.locator('.gd-sheet [data-gd="polish"]').count(), 1);

    // ③ 길잡이로 새로 만들기: 묻고 나서 고르는 첫 화면으로. 닫았다 열어도 그 자리
    await page.click('.gd-sheet [data-gd="newGuide"]');
    await page.click('.gd-pop [data-pop="0"]');
    await page.waitForTimeout(300);
    assert.match(await title(), /무엇을 만들까요\?/);
    await closeGuide();
    await openGuide();
    assert.match(await title(), /무엇을 만들까요\?/);
    assert.deepEqual(errs, []);
  } finally {
    await browser?.close();
    await srv.stop();
  }
});
