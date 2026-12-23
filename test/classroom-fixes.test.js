// 수업 현장 검증(2026-12-23)에서 찾은 고장 고치기 — 서버를 켜서 길 전체를 본다:
//  · 대화 요청 글에 적은 구글 시트(Apps Script) 주소가 기능 설정을 거쳐 만든 앱에 들어가는지
//  · AI 채팅 기능을 켠 앱의 📲 나눠 주기 준비가 "열쇠가 들어 있어요"로 헛막히지 않는지
//  · 📦 내보낸 뒤에 앱 제목을 바꿔도 학생 기기 저장 이름(window.__ideAppKey)이 그대로인지, 복사본은 따로 짓는지
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { freePortPair } from './fixtures/free-port.js';
import { sheetsLinksIn, shortLink } from '../public/sheets-link.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const SCRIPT = 'https://script.google.com/macros/s/AKfycbx0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ/exec';
const SCRIPT2 = 'https://script.google.com/macros/s/AKfycbyZZZZ56789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ/exec';
const SHEET = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd/edit#gid=0';

test('구글 시트 주소 찾기: 글 속의 주소만, 여럿이면 나중 것, 본보기 글은 아님', () => {
  assert.deepEqual(sheetsLinksIn('아무 말'), { sheetsScript: '', sheetsUrl: '' });
  assert.deepEqual(sheetsLinksIn(`시트는 ${SHEET} 이고, 저장은 ${SCRIPT}.`), { sheetsScript: SCRIPT, sheetsUrl: SHEET });
  assert.equal(sheetsLinksIn(`${SCRIPT} 말고 ${SCRIPT2} 로 바꿔 줘`).sheetsScript, SCRIPT2);
  // 사용법 글의 본보기(…/macros/s/…/exec)나 구글이 아닌 주소는 주소가 아니다
  assert.equal(sheetsLinksIn('https://script.google.com/macros/s/…/exec').sheetsScript, '');
  assert.equal(sheetsLinksIn('https://evil.example/macros/s/AKfycbx0123456789abcdefghijklmnop/exec').sheetsScript, '');
  assert.ok(shortLink(SCRIPT).length < SCRIPT.length && shortLink(SCRIPT).startsWith('https://script.google.com/macros/s/AKfy'));
});

// 계획 AI 인 척: 어떤 요청에도 칸 aa 를 고치는 계획 하나를 답한다
function startPlanAi() {
  const PLAN = JSON.stringify({ summary: '구글 시트로도 모으기', steps: [{ target: 'aa', prompt: '결과를 app.sheets.append 로 시트에 한 줄 보냅니다' }] });
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
    for await (const _ of req) { /* 본문은 쓰지 않음 */ }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: PLAN }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.write('data: [DONE]\n\n');
    res.end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/v1` })));
}

test('서버: 요청 글의 시트 주소가 앱에 들어가고 · AI 채팅 앱도 나눠 주기 준비가 되고 · 내보낸 뒤 제목을 바꿔도 저장 이름이 그대로다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-classfix-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const ai = await startPlanAi();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    assert.equal(res.ok, true, `${method} ${p} (${res.status}): ${JSON.stringify(data)}`);
    return data;
  };
  const keyOf = (html) => { const m = html.match(/window\.__ideAppKey=("(?:[^"\\]|\\.)*")/); return m ? JSON.parse(m[1]) : null; };
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {}
      if (i > 60) throw new Error('시험용 서버가 켜지지 않았습니다');
      await sleep(150);
    }
    await call('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'k', localModel: 'm' });
    await call('POST', '/api/projects', { name: 'lab' });
    await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')), name: '진자의 주기 실험', regions: [{ id: 'aa', title: '결과', x: 0, y: 0, w: 12, h: 6 }] });
    const sk0 = await call('GET', '/api/skills');
    await call('PUT', '/api/skills', { enabled: [...new Set([...sk0.enabled, 'sheets', 'aiChat', 'classBoard'])] });

    // 1) 📲 나눠 주기 준비: AI 채팅을 켠 앱(입력 칸 본보기 "sk-ant-…" 가 들어 있음)이 막히지 않고, 주소가 없을 때는 시트 알림도 없다
    const prep0 = await call('POST', '/api/share/prepare');
    assert.deepEqual(prep0.blockers, [], 'AI 채팅 기능을 켰다고 막히지 않는다');
    assert.ok(!prep0.warnings.some((w) => /구글 시트/.test(w)), '시트 주소를 넣지 않았는데 "주소가 들어 있어요"라고 하지 않는다');

    // 2) 대화 요청 글에 적은 주소 → 기능 설정 → 만든 앱
    const plan = await call('POST', '/api/project/plan', { request: `모둠 결과를 구글 시트로도 모아 줘. 내 주소는 ${SCRIPT} 야.` });
    assert.deepEqual(plan.sheetsLinked, { script: true, sheet: false, on: true });
    assert.equal((await call('GET', '/api/skills')).options.sheetsScript, SCRIPT);
    // 같은 주소를 다시 말하면 "넣었어요"를 되풀이하지 않고, 새 주소를 말하면 바꾼다
    assert.equal((await call('POST', '/api/project/plan', { request: `주소는 ${SCRIPT} 그대로야` })).sheetsLinked, undefined);
    assert.equal((await call('POST', '/api/project/plan', { request: `주소를 ${SCRIPT2} 로 바꿔 줘` })).sheetsLinked?.script, true);
    assert.equal((await call('GET', '/api/skills')).options.sheetsScript, SCRIPT2);
    const prep1 = await call('POST', '/api/share/prepare');
    assert.ok(prep1.warnings.some((w) => /구글 시트에 쓰는 주소가 앱 안에/.test(w)), '진짜 주소가 들어가면 알린다');
    assert.deepEqual(prep1.blockers, []);

    // 3) 📦 내보내기: 그때의 제목을 저장 이름으로 붙박는다. 살펴보기(prepare)만으로는 붙박지 않는다
    const keyFile = path.join(tmp, 'projects', 'lab', 'app-key.json');
    await assert.rejects(fs.access(keyFile), '나눠 주기 전에는 이름표가 없다');
    const e1 = await call('POST', '/api/export', { offline: false });
    const html1 = await fs.readFile(e1.path, 'utf8');
    assert.equal(keyOf(html1), '진자의 주기 실험');
    assert.ok(html1.includes(SCRIPT2), '시트 주소가 내보낸 앱에 들어 있다');
    await call('POST', '/api/projects/rename', { title: '진자 주기 실험 (2반)' });
    const html2 = await fs.readFile((await call('POST', '/api/export', { offline: false })).path, 'utf8');
    assert.match(html2, /<title>진자 주기 실험 \(2반\)<\/title>/);
    assert.equal(keyOf(html2), '진자의 주기 실험', '제목을 바꿔도 학생 기기 저장 이름은 그대로');

    // 4) 복사본은 다른 앱: 이름표를 가져가지 않고 제 이름으로 새로 붙박는다
    await call('POST', '/api/projects/clone', { newName: 'lab-copy' });
    await assert.rejects(fs.access(path.join(tmp, 'projects', 'lab-copy', 'app-key.json')));
    const html3 = await fs.readFile((await call('POST', '/api/export', { offline: false })).path, 'utf8');
    assert.equal(keyOf(html3), 'lab-copy');
    // 처음으로(초기화)하면 다음에 나눠 줄 때의 제목으로 새로 짓는다
    await call('POST', '/api/projects/reset', {});
    assert.equal(JSON.parse(await fs.readFile(path.join(tmp, 'projects', 'lab-copy', 'app-key.json'), 'utf8')).storeKey, '');
  } finally {
    child.kill();
    ai.server.closeAllConnections?.();
    ai.server.close();
    await sleep(200);
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

// 휴대폰으로 재는 실험 앱이 휴대폰에서 태블릿용 "실험 준비" 화면부터 열리던 것: 나눠 준 앱은 이 기기용 첫 학생 화면에서 연다
const { findChromium } = await import('./fixtures/browser.js');
const chromium = await findChromium();
test('앱(진짜 브라우저): 화면마다 정해 둔 기기를 보고, 이 기기용 첫 학생 화면에서 연다 (미리보기·점검은 예전 그대로)', { skip: !chromium && '브라우저가 없어 건너뜀' }, async () => {
  const { Project } = await import('../lib/project.js');
  const { buildApp } = await import('../lib/build.js');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-device-start-'));
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const p = new Project(dir);
    const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
    const one = (id, title) => [{ id: `${id}-main`, title, x: 0, y: 0, w: 12, h: 8 }];
    const layout = {
      name: '진자의 주기 실험', mode: 'grid', grid,
      screens: [
        { id: 'prep', title: '실험 준비', grid, devices: ['tablet', 'laptop'], regions: one('prep', '준비') },
        { id: 'measure', title: '측정', grid, devices: ['phone'], regions: one('measure', '측정') },
        { id: 'board', title: '칠판', grid, audience: 'teacher', devices: ['board', 'phone'], regions: one('board', '칠판') },
      ],
    };
    await p.init(layout);
    await p.saveLayout(layout);
    for (const id of ['prep', 'measure', 'board']) await p.writeRegion(`${id}-main`, { html: `<h2>${id}</h2>` }, { backup: false });
    const open = async (html, width, url = 'http://app.test/') => {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.route('**/*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
      await page.goto(url);
      const screen = await page.evaluate(() => window.__ideApp.getScreen());
      await page.close();
      return screen;
    };
    const shared = await buildApp(p); // 나눠 주는 앱
    assert.equal(await open(shared, 390), 'measure', '휴대폰에서는 휴대폰용 측정 화면부터 (선생님 화면 "칠판"은 고르지 않는다)');
    assert.equal(await open(shared, 1280), 'prep', '노트북에서는 첫 화면 그대로');
    assert.equal(await open(shared, 390, 'http://app.test/#prep'), 'prep', '주소로 화면을 정했으면 그대로');
    assert.equal(await open(await buildApp(p, { preview: true }), 390), 'prep', '제작기 미리보기는 예전 그대로 첫 화면');
    assert.equal(await open(await buildApp(p, { preview: false, teacher: 'check' }), 390), 'prep', '점검도 예전 그대로');
    // 첫 화면이 기기를 정하지 않은 앱(예전에 만든 앱)은 어디서나 첫 화면
    const l2 = await p.getLayout();
    delete l2.screens[0].devices;
    await p.saveLayout(l2);
    assert.equal(await open(await buildApp(p), 390), 'prep');
  } finally {
    await browser.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// 같은 태블릿을 다음 반·다음 모둠이 쓸 때: 💾 안의 "새로 시작"이 이 앱의 기록만 지우고 연결 설정은 남긴다
test('앱(진짜 브라우저): 💾 새로 시작 — 묻고 나서 이 앱의 기록만 지우고, 수업 코드·AI 연결·다른 앱 기록은 남긴다', { skip: !chromium && '브라우저가 없어 건너뜀' }, async () => {
  const { RUNTIME } = await import('../lib/build.js');
  const { skillsRuntime } = await import('../public/skills.js');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>교실 앱</title></head><body><div id="app"></div>
    <script>${RUNTIME}</script><script>${skillsRuntime({ enabled: ['backup'], options: { backupButton: true } })}</script></body></html>`;
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await page.goto('http://app.test/');
    const seed = () => page.evaluate(() => {
      window.__ideApp.store.set('records', [1, 2, 3]);
      localStorage.setItem('__ideAiChat:교실 앱:helper', '[{"q":"질문"}]');
      localStorage.setItem('__ideBoard:교실 앱', '{"code":"ABCD"}');
      localStorage.setItem('__ideAi:교실 앱', '{"provider":"teacher"}');
      localStorage.setItem('__ideAiUse:교실 앱', '{"day":"x","n":3}');
      localStorage.setItem('__ideStore:~teacher~:pin', '"지문"');
      localStorage.setItem('__ideStore:다른 앱:records', '[9]');
    });
    await seed();
    // 취소하면 그대로
    await page.click('#__ideBackupFab [data-b=toggle]');
    await page.click('#__ideBackupFab [data-b=fresh]');
    const dlg = page.locator('dialog.ide-fresh-dlg');
    await dlg.waitFor();
    assert.match(await dlg.innerText(), /되돌릴 수 없어요/);
    assert.match(await dlg.innerText(), /연결 설정은 그대로/);
    await dlg.locator('button[value=cancel]').click();
    assert.deepEqual(await page.evaluate(() => window.__ideApp.store.get('records')), [1, 2, 3]);
    // 지우면: 이 앱의 기록·AI 대화만 사라지고, 연결 설정·선생님 잠금·다른 앱 기록은 남는다 (지운 뒤 앱을 다시 연다)
    await page.click('#__ideBackupFab [data-b=toggle]');
    await page.click('#__ideBackupFab [data-b=fresh]');
    await Promise.all([page.waitForNavigation(), page.locator('dialog.ide-fresh-dlg button[value=plain]').click()]);
    const left = await page.evaluate(() => Object.keys(localStorage).sort());
    assert.deepEqual(left, ['__ideAi:교실 앱', '__ideAiUse:교실 앱', '__ideBoard:교실 앱', '__ideStore:~teacher~:pin', '__ideStore:다른 앱:records']);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
