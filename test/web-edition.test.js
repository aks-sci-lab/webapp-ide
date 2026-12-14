// 🌐 웹에 올리는 판(서버 없이 브라우저만으로 도는 판) 안전망.
// 이 판은 `npm run build:web` 이 public/ 을 복사해 만들고, 화면의 /api 요청을 서버 대신
// public/browser-backend.js 가 브라우저 저장 공간으로 답합니다. 지금까지 이 길을 지나는 시험이 없어서
// index.html 한 줄만 달라져도 "만들어지긴 하는데 아무것도 안 되는 판"이 조용히 나올 수 있었습니다.
// 여기서는 ① 만드는 명령이 조용히 틀리지 않는지 ② 이 판이 스스로 한다고 하는 바탕 일
// (프로젝트·칸 저장·되돌릴 지점·내보내기·AI 연결 저장)이 실제로 되는지만 봅니다.
// 이 판이 답하지 않는 주소(길잡이·기능 지도·통째로 맡기기 등)는 docs/builder-map.json 의 C15 에 적어 두었습니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EDITOR_TAG, withStandaloneBootstrap, checkOutDir, buildWeb } from '../scripts/build-web.js';
import { flatten, isContainer } from '../public/tree.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmpDirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `web-edition-${name}-`)); tmpDirs.push(d); return d; };
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

test('웹판 만들기: 편집기를 불러오는 줄을 못 찾으면 조용히 넘어가지 않고 멈춘다', () => {
  const real = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.equal(real.split(EDITOR_TAG).length - 1, 1, 'public/index.html 에 편집기를 불러오는 줄이 꼭 한 번 있어야 해요');
  const out = withStandaloneBootstrap(real);
  assert.ok(!out.includes(EDITOR_TAG));
  assert.match(out, /window\.__WEB_STANDALONE__ = true/);
  assert.match(out, /installBrowserBackend\(\)/);
  assert.throws(() => withStandaloneBootstrap('<html><script type="module" src="editor.js"></script></html>'), /찾지 못했어요/);
});

test('웹판 만들기: 지워도 되는 폴더에만 내놓는다', async () => {
  await assert.rejects(checkOutDir(root), /내놓을 수 없어요/);
  await assert.rejects(checkOutDir(path.dirname(root)), /내놓을 수 없어요/);
  await assert.rejects(checkOutDir(path.join(root, 'public')), /dist-web 에만/);
  await assert.rejects(checkOutDir(path.join(root, 'projects')), /dist-web 에만/);
  assert.equal(await checkOutDir(path.join(root, 'dist-web')), path.join(root, 'dist-web'));

  const mine = tmp('other');
  fs.writeFileSync(path.join(mine, '내 문서.txt'), '지우면 안 되는 파일');
  await assert.rejects(checkOutDir(mine), /다른 파일이 있어서/);
  assert.ok(fs.existsSync(path.join(mine, '내 문서.txt')));

  const empty = tmp('empty');
  assert.equal(await checkOutDir(empty), empty);
  assert.equal(await checkOutDir(path.join(empty, '아직-없는-폴더')), path.join(empty, '아직-없는-폴더'));
});

test('웹판: 만든 폴더가 온전하고, 바탕 일이 서버 없이 브라우저 저장 공간만으로 된다', async () => {
  const home = tmp('site');
  // 임시 폴더 안의 .js 를 모듈로 읽게 (저장소의 package.json 이 닿지 않는 곳이라)
  fs.writeFileSync(path.join(home, 'package.json'), JSON.stringify({ type: 'module' }));
  const site = await buildWeb(path.join(home, 'site'));

  // ── 만든 폴더 ──
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.ok(!html.includes(EDITOR_TAG) && html.includes('__WEB_STANDALONE__'));
  for (const f of ['browser-backend.js', 'editor.js', 'project-guard.js', 'security-check.js', 'vendor/acorn/acorn.mjs']) {
    assert.ok(fs.existsSync(path.join(site, f)), `${f} 가 있어야 해요`);
  }
  // index.html 이 가리키는 /vendor/ 파일이 하나도 빠지지 않았는지 (편집기 부품을 더하고 복사 목록을 잊으면 여기서 잡힘)
  const vendorRefs = [...html.matchAll(/(?:src|href)="(\/vendor\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(vendorRefs.length > 5);
  for (const ref of vendorRefs) assert.ok(fs.existsSync(path.join(site, ref)), `${ref} 가 만든 폴더에 없어요`);
  // 다시 만들어도 된다 (전에 만든 폴더는 지우고 새로)
  fs.writeFileSync(path.join(site, '지난번-찌꺼기.txt'), 'x');
  await buildWeb(site);
  assert.ok(!fs.existsSync(path.join(site, '지난번-찌꺼기.txt')));

  // ── 가짜 브라우저 ──
  const mem = new Map();
  const outside = []; // 바깥(인터넷)으로 나간 요청
  let lastBlob = null;
  globalThis.window = globalThis;
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
  globalThis.location = { origin: 'http://web.test', reload() {} };
  globalThis.document = { createElement: () => ({ click() {} }) };
  globalThis.fetch = async (input) => { outside.push(String(input?.url || input)); return new Response('{}', { status: 599 }); };
  URL.createObjectURL = (blob) => { lastBlob = blob; return 'blob:web-test'; };
  URL.revokeObjectURL = () => {};
  globalThis.__WEB_STANDALONE__ = true;

  const { installBrowserBackend } = await import(pathToFileURL(path.join(site, 'browser-backend.js')).href);
  installBrowserBackend();
  const webFetch = globalThis.fetch;
  const call = async (method, url, body) => {
    const res = await webFetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };

  // 창 지킴이는 이 판에서 끼어들지 않는다 (서버가 없어 프로젝트 이름표·멈춤 알림을 받을 곳이 없음)
  const { installProjectGuard } = await import(pathToFileURL(path.join(site, 'project-guard.js')).href);
  assert.equal(installProjectGuard(), null);
  assert.equal(globalThis.fetch, webFetch);

  // AI 연결: 처음에는 "연결 안 됨", 각자 넣은 키는 이 브라우저 저장 공간에만
  assert.equal((await call('GET', '/api/settings')).json.hasKey, false);
  assert.equal((await call('PUT', '/api/settings', { provider: 'gemini', geminiKey: 'web-test-key-1234', geminiModel: 'gemini-x' })).json.ok, true);
  const s = (await call('GET', '/api/settings')).json;
  assert.equal(s.hasKey, true);
  assert.equal(s.geminiKeySource, 'settings');
  assert.ok([...mem.values()].some((v) => v.includes('web-test-key-1234')), '키는 브라우저 저장 공간에 있어야 해요');
  assert.deepEqual(outside, [], '설정을 저장하는 것만으로 바깥에 요청이 나가면 안 돼요');

  // 프로젝트: 처음 것 하나가 있고, 새로 만들면 그 앱이 열린다
  const first = (await call('GET', '/api/projects')).json;
  assert.deepEqual(first.list, ['my-app']);
  assert.equal((await call('POST', '/api/projects', { name: '웹판-시험앱' })).json.ok, true);
  assert.equal((await call('POST', '/api/projects', { name: '웹판-시험앱' })).status, 400, '같은 이름으로 또 만들 수 없어요');
  const after = (await call('GET', '/api/projects')).json;
  assert.equal(after.current, '웹판-시험앱');
  assert.deepEqual(after.list, ['my-app', '웹판-시험앱']);

  // 칸 고치기 → 다시 읽기 → 이전 것이 남는지
  const layout = (await call('GET', '/api/layout')).json;
  const leaf = flatten(layout).map((e) => e.region).find((r) => !isContainer(r));
  assert.ok(leaf, '기본 앱에 칸이 하나는 있어야 해요');
  const rid = encodeURIComponent(leaf.id);
  assert.equal((await call('PUT', `/api/regions/${rid}`, { html: '<p class="mark">웹판 시험 표시</p>' })).json.ok, true);
  const region = (await call('GET', `/api/regions/${rid}`)).json;
  assert.equal(region.files.html, '<p class="mark">웹판 시험 표시</p>');
  assert.equal(region.history.length, 1, '고치기 전 것이 하나 남아야 해요');

  // 되돌릴 지점
  await call('POST', '/api/snapshots', { label: '시험 지점' });
  assert.equal((await call('GET', '/api/snapshots')).json.list.length, 1);

  // 내보내기: 방금 고친 칸이 들어간 HTML 파일 하나 + 🛡 보안 점검(복사해 둔 파서로)이 돈다
  const exp = (await call('POST', '/api/export', {})).json;
  assert.match(exp.path, /\.html/);
  assert.ok(exp.bytes > 500);
  assert.ok(exp.security && !exp.security.error, `보안 점검이 돌아야 해요: ${exp.security?.error || ''}`);
  const exported = await lastBlob.text();
  assert.match(exported, /^<!doctype html>/i);
  assert.ok(exported.includes('웹판 시험 표시'));
  assert.ok(!exported.includes('web-test-key-1234'), '내보낸 파일에 키가 들어가면 안 돼요');

  // 다른 프로젝트로 돌아가도 방금 것이 남아 있다 (프로젝트끼리 섞이지 않음)
  await call('POST', '/api/projects/open', { name: 'my-app' });
  const other = (await call('GET', `/api/regions/${rid}`)).json;
  assert.notEqual(other.files.html, '<p class="mark">웹판 시험 표시</p>');
  await call('POST', '/api/projects/open', { name: '웹판-시험앱' });
  assert.equal((await call('GET', `/api/regions/${rid}`)).json.files.html, '<p class="mark">웹판 시험 표시</p>');
  assert.deepEqual(outside, [], '바탕 일은 바깥 요청 없이 되어야 해요');
});
