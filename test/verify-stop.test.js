// ⏹ 점검을 멈추면 떠 있는 점검 브라우저도 바로 끝나는지.
// 2026-12-22 진짜 AI 검증에서 본 것: ✅ 점검에서 ⏹ 그만하기를 눌러도 서버의 점검 브라우저는 끝까지 돌았다
// (직접 눌러 보는 검사는 길게는 5분 — 그 사이 다시 점검하면 브라우저 둘이 함께 돎).
// 이제 멈춤 신호가 점검 브라우저까지 닿아 바로 끝나고, 점검 결과는 기록하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { verifyProject } from '../lib/app-verify.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';
import { freePortPair } from './fixtures/free-port.js';
import { layout, box, SAFETY_HTML, SAFETY_JS, FORM_HTML, FORM_JS } from './fixtures/lock-app.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeProject() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-verify-stop-'));
  const p = new Project(dir);
  await p.init(layout);
  await p.saveLayout(layout);
  await p.writeRegion('prep-safety', { html: SAFETY_HTML, css: box, js: SAFETY_JS }, { backup: false });
  await p.writeRegion('measure-form', { html: FORM_HTML, css: box, js: FORM_JS }, { backup: false });
  return { p, dir };
}

test('점검: 멈춤 신호가 이미 꺼져 있으면 결과를 내지 않고 code stopped 로 끝난다', async () => {
  const { p, dir } = await makeProject();
  try {
    const ctrl = new AbortController();
    ctrl.abort();
    await assert.rejects(verifyProject(p, { signal: ctrl.signal }), (e) => e.code === 'stopped' && /멈춰서 점검을 그만두었어요/.test(e.message));
    // 신호를 주지 않으면 예전 그대로 (글로 하는 검사만)
    const r = await verifyProject(p, { runBrowser: false });
    assert.equal(typeof r.ok, 'boolean');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('점검: 실제 브라우저로 보는 도중에 멈추면 브라우저를 끝내고 바로 나온다', { timeout: 120000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const { p, dir } = await makeProject();
  try {
    const ctrl = new AbortController();
    const started = Date.now();
    const run = verifyProject(p, { signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 600);
    await assert.rejects(run, (e) => e.code === 'stopped');
    // 멈추지 않으면 브라우저 세 가지(순서대로 눌러 보기·직접 눌러 보기·화면 크기)를 다 돌아 10초를 넘긴다
    assert.ok(Date.now() - started < 8000, `멈춘 뒤 ${Date.now() - started}ms 만에 나옴`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('서버: ✅ 점검 요청을 멈추면 점검 결과 대신 "멈췄어요"로 답하고, 멈추지 않은 점검은 예전처럼 끝까지 한다', { timeout: 180000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-verify-stop-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(baseUrl + p, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json() };
  };
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {}
      await sleep(150);
    }
    assert.equal((await call('POST', '/api/projects', { name: 'lock-app' })).status, 200);
    assert.equal((await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')).data, ...layout })).status, 200);
    assert.equal((await call('PUT', '/api/regions/prep-safety', { html: SAFETY_HTML, css: box, js: SAFETY_JS })).status, 200);
    assert.equal((await call('PUT', '/api/regions/measure-form', { html: FORM_HTML, css: box, js: FORM_JS })).status, 200);

    // 1) 화면의 ⏹ 그만하기: 멈춤 이름표가 붙은 점검 요청 → /api/stop
    const started = Date.now();
    const running = call('POST', '/api/verify', { runBrowser: true }, { 'X-IDE-Stop': 'stop-verify-0001' });
    await sleep(700);
    const stop = await call('POST', '/api/stop', { id: 'stop-verify-0001' });
    assert.equal(stop.data.stopped, 1, '멈출 점검 요청 하나를 찾아 멈췄다');
    const r1 = await running;
    assert.equal(r1.status, 400);
    assert.equal(r1.data.code, 'stopped');
    assert.ok(Date.now() - started < 9000, `멈춘 뒤 ${Date.now() - started}ms 만에 답함`);

    // 2) 멈추지 않은 점검은 그대로 끝까지 (멈춤 이름표가 붙어 있어도)
    const r2 = await call('POST', '/api/verify', { runBrowser: true }, { 'X-IDE-Stop': 'stop-verify-0002' });
    assert.equal(r2.status, 200, JSON.stringify(r2.data).slice(0, 300));
    assert.ok(r2.data.browser, '실제 브라우저로 본 결과가 있다');
    assert.ok(Array.isArray(r2.data.browser.testResults));
  } finally {
    child.kill();
    await new Promise((r) => { child.once('exit', r); setTimeout(r, 3000); });
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
