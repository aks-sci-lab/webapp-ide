// 🔑 앱 저장 이름표 (lib/app-key.js): 나눠 준 뒤에 앱 제목을 바꿔도 학생 기기의 기록이 이어지는지
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { pinAppKey, resetAppKey, readAppKey, appStoreKey, appKeyTag, handedOutTitle, APP_KEY_FILE } from '../lib/app-key.js';
import { findChromium } from './fixtures/browser.js';

const chromium = await findChromium();

async function tmpProject(name = '진자의 주기 실험') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'appkey-'));
  const project = new Project(root);
  await project.init?.();
  const layout = await project.getLayout();
  layout.name = name;
  await project.saveLayout(layout);
  return { root, project };
}
const rename = async (project, name) => { const l = await project.getLayout(); l.name = name; await project.saveLayout(l); };
const keyIn = (html) => (html.match(/window\.__ideAppKey=("(?:[^"\\]|\\.)*")/) || [])[1];

test('이름표: 나눠 주기 전에는 넣지 않고(예전 그대로 제목), 붙박은 뒤에는 제목을 바꿔도 그대로', async () => {
  const { root, project } = await tmpProject();
  try {
    assert.equal(keyIn(await buildApp(project)), undefined, '나눠 주기 전에는 이름표를 넣지 않는다');
    assert.equal(await pinAppKey(root, '진자의 주기 실험'), '진자의 주기 실험');
    await rename(project, '진자 주기 실험 (2반)');
    assert.equal(await pinAppKey(root, '진자 주기 실험 (2반)'), '진자의 주기 실험', '이미 붙박은 이름표는 바뀌지 않는다');
    const html = await buildApp(project);
    assert.match(html, /<title>진자 주기 실험 \(2반\)<\/title>/);
    assert.equal(JSON.parse(keyIn(html)), '진자의 주기 실험');
    // 이름표 줄은 제목 바로 뒤 — 오류 수집기·런타임이 읽기 전에 있어야 한다
    assert.ok(html.indexOf('window.__ideAppKey=') < html.indexOf('__ideErrors:'));
    assert.ok(html.indexOf('window.__ideAppKey=') < html.indexOf('__ideStore:'));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('이름표: 이 판 전에 이미 나눠 준 앱은 그때의 제목을 찾아 붙박는다 (올린 기록·남은 내보낸 파일)', async () => {
  const a = await tmpProject('새 제목');
  const b = await tmpProject('새 제목');
  try {
    await fs.writeFile(path.join(a.root, 'share.json'), JSON.stringify({ url: 'https://x.netlify.app/', appName: '올릴 때 제목' }), 'utf8');
    assert.equal(await handedOutTitle(a.root), '올릴 때 제목');
    assert.equal(await pinAppKey(a.root, '새 제목'), '올릴 때 제목');
    await fs.mkdir(path.join(b.root, 'dist'), { recursive: true });
    await fs.writeFile(path.join(b.root, 'dist', 'index-offline.html'), '<!doctype html><html><head><title>내보낼 때 제목 &amp; 반</title></head></html>', 'utf8');
    assert.equal(await pinAppKey(b.root, '새 제목'), '내보낼 때 제목 & 반');
  } finally { await fs.rm(a.root, { recursive: true, force: true }); await fs.rm(b.root, { recursive: true, force: true }); }
});

test('이름표: 이름을 짓지 않은 앱("내 웹앱")은 붙박지 않고, 초기화·주제 바꾸기 뒤에는 새로 짓는다', async () => {
  const { root, project } = await tmpProject('내 웹앱');
  try {
    assert.equal(await pinAppKey(root, '내 웹앱'), '');
    assert.equal(await readAppKey(root), null);
    assert.equal(await resetAppKey(root), false, '나눠 준 적 없는 앱은 건드리지 않는다');
    await rename(project, '용수철 실험');
    assert.equal(await pinAppKey(root, '용수철 실험'), '용수철 실험');
    // 주제를 통째로 바꾸면(또는 처음으로) 옛 앱의 이름표·흔적을 물려받지 않는다
    await fs.writeFile(path.join(root, 'share.json'), JSON.stringify({ url: 'https://x.netlify.app/', appName: '용수철 실험' }), 'utf8');
    assert.equal(await resetAppKey(root), true);
    assert.equal(await appStoreKey(root), '');
    assert.equal(keyIn(await buildApp(project)), undefined);
    assert.equal(await pinAppKey(root, '옴의 법칙 실험'), '옴의 법칙 실험');
    assert.equal(JSON.parse(await fs.readFile(path.join(root, APP_KEY_FILE), 'utf8')).storeKey, '옴의 법칙 실험');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('이름표 줄: 따옴표·</script> 가 든 제목도 안전하게', () => {
  const tag = appKeyTag('가"나</script><script>alert(1)//');
  assert.doesNotMatch(tag.slice(8, -10), /<\/script>/i);
  const ctx = { window: {} };
  vm.runInNewContext(tag.replace(/^<script>|<\/script>\n$/g, ''), ctx);
  assert.equal(ctx.window.__ideAppKey, '가"나</script><script>alert(1)//');
  assert.equal(appKeyTag(''), '');
});

test('런타임: 저장 이름을 만드는 곳마다 이름표를 먼저 본다 (제목만 쓰는 줄이 남아 있지 않다)', async () => {
  for (const f of ['../public/skills.js', '../public/skills-more.js', '../public/modules/bluetooth.js', '../public/modules/class-board.js', '../public/modules/ai-chat.js', '../public/outbox-runtime.js', '../lib/build.js']) {
    const text = await fs.readFile(new URL(f, import.meta.url), 'utf8');
    const bad = text.split('\n').filter((l) => /'__ide[A-Za-z]+:'\s*\+\s*\(document\.title/.test(l) || /const APP = \(document\.title/.test(l));
    assert.deepEqual(bad, [], `${f}: 제목만으로 저장 이름을 만드는 줄`);
  }
});

// 진짜 브라우저: 나눠 준 앱(제목 A)에 학생이 기록을 남긴 뒤, 선생님이 제목을 B 로 바꿔 같은 주소에 다시 올려도 기록이 보인다
test('앱(진짜 브라우저): 나눠 준 뒤 제목을 바꿔도 학생 기록·백업 파일이 이어진다', { skip: !chromium && '브라우저가 없어 건너뜀' }, async () => {
  const { root, project } = await tmpProject('진자의 주기 실험');
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    await project.writeSkills({ enabled: ['backup'], options: {} });
    const oldHtml = await buildApp(project); // 이 판 전에 내보낸 앱처럼: 이름표 없음
    assert.equal(keyIn(oldHtml), undefined);
    let html = oldHtml;
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await page.goto('http://app.test/');
    await page.evaluate(() => window.__ideApp.store.set('records', [{ 길이: 0.25, 주기: 1.01 }]));
    const backup = await page.evaluate(() => JSON.stringify(window.__ideApp.backup.snapshot()));

    // 올린 기록이 남아 있는 앱의 제목을 바꾸고 다시 나눠 준다
    await fs.writeFile(path.join(root, 'share.json'), JSON.stringify({ url: 'https://x.netlify.app/', appName: '진자의 주기 실험' }), 'utf8');
    await rename(project, '진자 주기 실험 (2반)');
    await pinAppKey(root, '진자 주기 실험 (2반)');
    html = await buildApp(project);
    await page.reload();
    assert.equal(await page.title(), '진자 주기 실험 (2반)');
    assert.deepEqual(await page.evaluate(() => window.__ideApp.store.get('records')), [{ 길이: 0.25, 주기: 1.01 }], '제목을 바꾼 뒤에도 기록이 보인다');
    // 예전 제목으로 받아 둔 백업 파일도 그대로 불러온다 ("다른 앱의 백업 파일"이라고 하지 않음)
    await page.evaluate(() => window.__ideApp.store.remove('records'));
    const ok = await page.evaluate(async (text) => window.__ideApp.backup.restore(new File([text], 'b.json'), { reload: false }), backup);
    assert.equal(ok, true);
    assert.deepEqual(await page.evaluate(() => window.__ideApp.store.get('records')), [{ 길이: 0.25, 주기: 1.01 }]);

    // 견줌: 이름표 없이 제목만 바꾼 앱(고치기 전)은 기록을 찾지 못했다
    await fs.rm(path.join(root, APP_KEY_FILE));
    html = await buildApp(project);
    await page.reload();
    assert.equal(await page.evaluate(() => window.__ideApp.store.get('records', null)), null);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});
