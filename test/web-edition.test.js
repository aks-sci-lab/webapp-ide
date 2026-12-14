// 🌐 웹에 올리는 판(서버 없이 브라우저만으로 도는 판) 안전망.
// 이 판은 `npm run build:web` 이 public/ 을 복사해 만들고, 화면의 /api 요청을 서버 대신
// public/browser-backend.js 가 브라우저 저장 공간으로 답합니다. 지금까지 이 길을 지나는 시험이 없어서
// index.html 한 줄만 달라져도 "만들어지긴 하는데 아무것도 안 되는 판"이 조용히 나올 수 있었습니다.
// 여기서는 ① 만드는 명령이 조용히 틀리지 않는지 ② 이 판이 스스로 한다고 하는 바탕 일
// (프로젝트·칸 저장·되돌릴 지점·내보내기·AI 연결 저장)이 실제로 되는지만 봅니다.
// ③ 이 판이 모르는 주소(길잡이·대화·칸 나누기 등)에 빈 "됐어요"로 답하지 않고 "이 판에서는 아직 안 돼요"라고 답하는지도 봅니다
// (빈 "됐어요"는 눌러도 아무 일이 없거나 화면 상태를 깨뜨렸습니다 — docs/builder-map.json 의 C15).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EDITOR_TAG, withStandaloneBootstrap, checkOutDir, buildWeb } from '../lib/web-bundle.js';
import { flatten, isContainer } from '../public/tree.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmpDirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `web-edition-${name}-`)); tmpDirs.push(d); return d; };
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

// 화면 코드(public/ 아래, vendor 와 browser-backend.js 빼고)에 글자로 적힌 /api 주소를 모은다.
// `${…}` 자리는 x1 로 바꾸고, 바로 앞 인자나 뒤따르는 method: 에서 보내는 방법을 읽는다 (못 읽으면 GET).
function screenApiCalls(pubDir) {
  const calls = new Set();
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
  for (const file of walk(pubDir).filter((f) => f.endsWith('.js') && !f.endsWith('browser-backend.js'))) {
    const src = fs.readFileSync(file, 'utf8');
    let from = 0;
    for (;;) {
      const i = src.indexOf('/api/', from);
      if (i < 0) break;
      from = i + 5;
      const q = src[i - 1];
      if (!["'", '"', '`'].includes(q)) continue;
      let j = i;
      let out = '';
      let closed = false;
      while (j < src.length) {
        const c = src[j];
        if (q === '`' && c === '$' && src[j + 1] === '{') {
          let depth = 1;
          j += 2;
          while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
          out += 'x1';
          continue;
        }
        if (c === q) { closed = true; break; }
        if (c === '\n' && q !== '`') break;
        out += c;
        j++;
      }
      if (!closed) continue;
      const bare = out.replace(/\?.*$/, '');
      const p = bare.endsWith('/x1') ? bare : bare.replace(/x1$/, '');
      if (p === '/api/') continue; // 주소 앞부분만 적은 글자
      const before = src.slice(Math.max(0, i - 60), i - 1);
      const after = src.slice(j, j + 260);
      const m1 = /\(\s*['"`](GET|POST|PUT|DELETE|PATCH)['"`]\s*,\s*$/.exec(before);
      const m2 = /^[^;]{0,200}?method:\s*['"`](GET|POST|PUT|DELETE|PATCH)['"`]/.exec(after);
      calls.add(`${m1 ? m1[1] : m2 ? m2[1] : 'GET'} ${p}`);
    }
  }
  return [...calls].sort();
}

// 웹에 올리는 판이 실제로 답하는 주소 (화면 코드에 적힌 것 가운데). 여기 없는 주소는 "이 판에서는 아직 안 돼요"로 답해야 한다.
// 이 판에 기능을 더하면 여기에 그 주소를 더하고, README·AGENTS.md 의 "웹에 올리는 판" 설명도 함께 고치세요.
const WEB_ANSWERS = `
DELETE /api/projects/x1
DELETE /api/seed
DELETE /api/sessions/x1
DELETE /api/snapshots/x1
GET /api/analysis/appjs
GET /api/analysis/connections
GET /api/gemini/models
GET /api/layout
GET /api/layout/backups
GET /api/local/models
GET /api/logs
GET /api/logs/day/x1
GET /api/project
GET /api/projects
GET /api/quota
GET /api/regions/x1
GET /api/regions/x1/features
GET /api/regions/x1/pending
GET /api/security-check
GET /api/seed
GET /api/sessions
GET /api/sessions/verify
GET /api/settings
GET /api/shared/css
GET /api/shared/head
GET /api/shared/x1
GET /api/skills
GET /api/skills/runtime.js
GET /api/snapshots
GET /api/tests
GET /api/usage
GET /api/workflow
POST /api/export
POST /api/log
POST /api/project/plan
POST /api/projects
POST /api/projects/clone
POST /api/projects/open
POST /api/projects/rename
POST /api/regions/x1/generate
POST /api/regions/x1/pending/apply
POST /api/regions/x1/pending/discard
POST /api/regions/x1/restore
POST /api/security-check/html
POST /api/sessions/region
POST /api/shared/css/generate
POST /api/snapshots
POST /api/snapshots/x1/restore
POST /api/tests/auto
POST /api/verify
PUT /api/layout
PUT /api/project
PUT /api/regions/x1
PUT /api/seed
PUT /api/settings
PUT /api/shared/css
PUT /api/shared/head
PUT /api/shared/x1
PUT /api/skills
PUT /api/tests
PUT /api/workflow
`.trim().split('\n');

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

  // 폴더가 아니라 파일 하나를 주면 그 파일을 지우지 않고 멈춘다 (전에는 "빈 폴더"로 보고 지웠다)
  const oneFile = path.join(mine, '내 문서.txt');
  await assert.rejects(checkOutDir(oneFile), /폴더가 아니라 파일/);
  await assert.rejects(buildWeb(oneFile), /폴더가 아니라 파일/);
  assert.equal(fs.readFileSync(oneFile, 'utf8'), '지우면 안 되는 파일');

  // 맨 위 폴더(/ 나 C:\)도 "제작기 폴더의 위 폴더"로 알아본다 (전에는 안에 파일이 있다는 것으로만 막혔다)
  await assert.rejects(checkOutDir(path.parse(root).root), /제작기 폴더나 그 위 폴더/);
  // 이름이 비슷할 뿐인 옆 폴더는 제작기 폴더 안으로 보지 않는다
  assert.equal(await checkOutDir(root + '-옆-폴더-없음'), root + '-옆-폴더-없음');

  // 다른 곳에 복사해 둔 public/ 폴더(파일 이름은 같지만 이 명령이 만든 것이 아님)는 지우지 않는다
  const copy = tmp('copy');
  fs.writeFileSync(path.join(copy, 'index.html'), fs.readFileSync(path.join(root, 'public', 'index.html')));
  fs.writeFileSync(path.join(copy, 'browser-backend.js'), '// 복사본');
  await assert.rejects(checkOutDir(copy), /다른 파일이 있어서/);
  // 전에 이 명령이 만든 폴더(시작 표시가 있음)는 다시 내놓아도 된다
  fs.writeFileSync(path.join(copy, 'index.html'), withStandaloneBootstrap(fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8')));
  assert.equal(await checkOutDir(copy), copy);

  // 바로가기(링크)를 거친 길로 제작기 폴더 안을 가리켜도 속지 않는다 (링크를 만들 수 없는 컴퓨터에서는 이 부분만 건너뜀)
  const link = path.join(tmp('link'), '제작기-바로가기');
  let linked = true;
  try { fs.symlinkSync(root, link, 'junction'); } catch { linked = false; }
  if (linked) {
    await assert.rejects(checkOutDir(path.join(link, 'public')), /dist-web 에만/);
    await assert.rejects(checkOutDir(link), /내놓을 수 없어요/);
    assert.ok(fs.existsSync(path.join(root, 'public', 'index.html')));
  }
});

// 만드는 명령은 어떤 길로 불러도 정말 만들어야 한다. 전에는 "명령으로 불렸는지"를 스스로 알아맞히다가
// 바로가기(링크)를 거친 길이나 .js 를 뺀 이름으로 부르면 아무것도 만들지 않고 "됐어요"(0)로 끝났다.
test('웹판 만들기 명령: 어떤 길로 불러도 정말 만들고, 못 만들면 실패로 끝난다', (t) => {
  const script = path.join(root, 'scripts', 'build-web.js');
  const home = tmp('cmd');
  const run = (file, out) => spawnSync(process.execPath, [file, out], { cwd: home, encoding: 'utf8', env: { ...process.env, LANG: 'C.UTF-8' } });
  const built = (out) => fs.existsSync(path.join(out, 'index.html')) && fs.existsSync(path.join(out, 'browser-backend.js'));

  const ways = [['그대로', script], ['.js 를 빼고', script.replace(/\.js$/, '')]];
  const fileLink = path.join(home, 'build-web-바로가기.js');
  try { fs.symlinkSync(script, fileLink); ways.push(['파일 바로가기로', fileLink]); } catch { t.diagnostic('이 컴퓨터에서는 파일 바로가기를 만들 수 없어 그 길은 건너뜀'); }
  const dirLink = path.join(home, '제작기-바로가기');
  try { fs.symlinkSync(root, dirLink, 'junction'); ways.push(['폴더 바로가기를 거쳐', path.join(dirLink, 'scripts', 'build-web.js')]); } catch { t.diagnostic('이 컴퓨터에서는 폴더 바로가기를 만들 수 없어 그 길은 건너뜀'); }

  ways.forEach(([name, file], i) => {
    const out = path.join(home, `out-${i}`);
    const r = run(file, out);
    assert.equal(r.status, 0, `${name} 불렀을 때 실패: ${r.stderr}`);
    assert.ok(built(out), `${name} 불렀는데 아무것도 만들지 않았어요 (출력: ${r.stdout.trim() || '없음'})`);
    assert.match(r.stdout, /Built/);
  });

  // 못 만들 때는 조용히 "됐어요"로 끝나지 않는다: 지우면 안 되는 폴더를 주면 실패(0 이 아님)로 끝나고 까닭을 말한다
  const keep = path.join(home, 'keep');
  fs.mkdirSync(keep);
  fs.writeFileSync(path.join(keep, '내 문서.txt'), '지우면 안 되는 파일');
  const bad = run(script, keep);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /만들지 못했어요.*다른 파일이 있어서/);
  assert.ok(fs.existsSync(path.join(keep, '내 문서.txt')));
});

test('웹판: 만든 폴더가 온전하고, 바탕 일이 서버 없이 브라우저 저장 공간만으로 된다', async (t) => {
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

  const { installBrowserBackend, webEditionMissing, WEB_EDITION_CODE } = await import(pathToFileURL(path.join(site, 'browser-backend.js')).href);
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
  await new Promise((r) => setTimeout(r, 5)); // 지점 이름표가 시각이라 같은 순간에 둘을 만들지 않게
  const extra = (await call('POST', '/api/snapshots', { label: '지울 지점' })).json;
  assert.equal((await call('GET', '/api/snapshots')).json.list.length, 2);
  // 지점 지우기: 고른 것만 지워진다 (전에는 "됐어요"라고만 하고 지우지 않았음)
  assert.equal((await call('DELETE', `/api/snapshots/${encodeURIComponent(extra.id)}`)).status, 200);
  const left = (await call('GET', '/api/snapshots')).json.list;
  assert.deepEqual(left.map((x) => x.label), ['시험 지점']);

  // 내보내기: 방금 고친 칸이 들어간 HTML 파일 하나 + 🛡 보안 점검(복사해 둔 파서로)이 돈다
  const exp = (await call('POST', '/api/export', {})).json;
  assert.match(exp.path, /\.html/);
  assert.ok(exp.bytes > 500);
  assert.ok(exp.security && !exp.security.error, `보안 점검이 돌아야 해요: ${exp.security?.error || ''}`);
  // 내보내기 창의 "바로 다운로드" 링크는 서버 주소가 아니라 방금 만든 파일을 가리킨다 (서버 주소는 이 판에 없음)
  assert.equal(exp.downloadUrl, 'blob:web-test');
  assert.equal(exp.file, '웹판-시험앱.html');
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

  await t.test('모르는 주소에는 빈 "됐어요" 대신 "이 판에서는 아직 안 돼요"라고 답한다', async () => {
    globalThis.addEventListener ||= () => {}; // ui-core.js 가 불러올 때 창의 오류 알림을 듣기 시작한다
    const { api, friendlyError } = await import(pathToFileURL(path.join(site, 'ui-core.js')).href);
    const storeBefore = mem.get('webapp-builder-standalone-v1');
    const layoutBefore = (await call('GET', '/api/layout')).json;
    const cases = [
      ['POST', '/api/chat/ask', '대화'],
      ['GET', '/api/guide', '길잡이'],
      ['POST', '/api/guide/questions', '길잡이'],
      ['POST', '/api/workflow/propose-layout', '한 번에 자동으로 만들기'],
      ['POST', '/api/workflow/verify-features', '자동 점검'],
      ['POST', '/api/layout/ai-adjust', '말로 배치 고치기'],
      ['POST', `/api/regions/${rid}/split`, '칸 나누기'],
      ['POST', `/api/regions/${rid}/unwrap`, '안쪽 배치 풀기'],
      ['POST', `/api/regions/${rid}/rename`, '칸 이름 바꾸기'],
      ['POST', '/api/regions/merge', '칸 합치기'],
      ['GET', '/api/agent/ready', '통째로 맡기기'],
      ['GET', '/api/field-errors', '실사용 오류'],
      ['GET', '/api/teacher-lock', '선생님 화면 잠금'],
      ['POST', '/api/아직-없는-주소', '이 기능은'],
    ];
    for (const [method, url, word] of cases) {
      const r = await call(method, url, method === 'GET' ? undefined : { dir: 'h', count: 2, ids: [leaf.id], newId: 'zz', request: 'x' });
      assert.equal(r.status, 501, `${method} ${url} 는 "아직 안 돼요"로 답해야 해요`);
      assert.equal(r.json.code, WEB_EDITION_CODE);
      assert.ok(!('ok' in r.json), `${method} ${url} 에 "됐어요"가 섞이면 안 돼요`);
      assert.match(r.json.error, /웹 버전 제작기에서는 아직 쓸 수 없어요\. 컴퓨터에 설치한 제작기에서 써 주세요\./);
      assert.ok(r.json.error.includes(word), `${method} ${url} 의 안내에 "${word}" 가 있어야 해요: ${r.json.error}`);
      assert.equal(r.json.error, webEditionMissing(new URL(url, 'http://web.test').pathname));
      // 화면의 알림 글 고치기(friendlyError)가 이 안내를 "AI 한도" 같은 다른 말로 바꾸지 않는다
      assert.equal(friendlyError(r.json.error), r.json.error);
    }
    // 화면이 쓰는 요청 도우미(api)는 이 답을 받으면 그 글로 멈춘다 → 화면 상태(state.layout 등)에 빈 답이 들어가지 않는다
    await assert.rejects(api('POST', `/api/regions/${rid}/split`, { dir: 'h', count: 2 }), /"칸 나누기" 기능은 웹 버전 제작기에서는 아직 쓸 수 없어요/);
    await assert.rejects(api('POST', '/api/chat/ask', { text: '안녕' }), /웹 버전 제작기에서는 아직 쓸 수 없어요/);
    // 안 되는 일을 눌렀다고 저장된 것이 달라지지 않는다 (칸 합치기 주소가 "merge" 라는 칸을 만들어 두지 않음)
    assert.deepEqual((await call('GET', '/api/layout')).json, layoutBefore);
    assert.equal(mem.get('webapp-builder-standalone-v1'), storeBefore);
    // 조용히 받아 두는 기록 주소는 그대로 "됐어요"
    assert.deepEqual(await call('POST', '/api/log', { kind: 'toast' }), { status: 200, json: { ok: true } });
  });

  await t.test('화면 코드에 적힌 /api 주소는 모두 제대로 답하거나 "아직 안 돼요"라고 답한다', async (tt) => {
    const calls = screenApiCalls(path.join(root, 'public'));
    assert.ok(calls.length > 100, `화면 코드에서 주소를 너무 적게 찾았어요 (${calls.length}개) — 찾는 방법이 깨졌을 수 있어요`);
    const answered = [];
    const missing = [];
    for (const key of calls) {
      const [method, p] = key.split(' ');
      const res = await webFetch(p, { method, body: method === 'GET' ? undefined : JSON.stringify({ name: 'zz-new', newName: 'zz-new2', request: 'x', enabled: [], tests: [], text: '', html: '', regionId: 'x1' }) });
      const type = res.headers.get('content-type') || '';
      const json = type.includes('json') && !type.includes('ndjson') ? await res.json() : null;
      if (res.status === 501) {
        assert.equal(json?.code, WEB_EDITION_CODE, `${key}: 501 인데 이 판의 안내가 아니에요`);
        assert.match(json.error, /웹 버전 제작기에서는 아직 쓸 수 없어요/);
        missing.push(key);
      } else {
        // 빈 "됐어요"가 "이 판이 모르는 주소"의 답으로 다시 쓰이지 않게: 답하는 주소는 아래 목록에 있는 것뿐
        answered.push(key);
      }
    }
    assert.deepEqual(answered, WEB_ANSWERS, '웹에 올리는 판이 답하는 주소가 달라졌어요. 일부러 바꿨으면 이 시험의 WEB_ANSWERS 와 README·AGENTS.md 의 설명을 함께 고치세요');
    tt.diagnostic(`화면 코드에 적힌 주소 ${calls.length}개 가운데 이 판이 답하는 것 ${answered.length}개, "아직 안 돼요"로 답하는 것 ${missing.length}개`);
  });
});
