// 🌐 웹 버전(설치 없이 주소로 쓰는 판) 안전망.
// 웹 버전은 server.js 를 그대로 묶어(lib/web-bundle.js → dist-web/engine-<판>.js) 브라우저 일꾼(Web Worker) 안에서 돌리고,
// 화면(public/web-edition.js)이 /api 요청을 그 일꾼에 넘깁니다. 만든 앱은 그 브라우저 저장 공간(IndexedDB)에 둡니다.
// 예전에는 서버와 따로 쓴 두 번째 구현(public/browser-backend.js)이라 주소의 절반도 답하지 못했습니다 (docs/builder-map.json C15).
// 여기서는
//  ① 만드는 명령이 조용히 틀리지 않는지 (편집기 줄을 못 찾으면 멈춤 · 지워도 되는 폴더에만 · 어떤 길로 불러도 만듦)
//  ② 만든 폴더가 온전한지 (index.html 이 부르는 파일이 다 있는지 · 홈 화면에 추가 · 머리글 · Cloudflare 설정)
//  ③ 엔진이 일꾼 안에서 켜지고 바탕 일(앱·칸·미리보기·내보내기·파일로 저장/불러오기)이 되는지
//  ④ 화면 코드에 적힌 /api 주소마다 엔진이 답하거나(서버 코드 그대로) "웹 버전에서는 아직 안 돼요"(501)로 답하는지
//  ⑤ (크로미움이 있으면) 실제 브라우저에서 편집기가 열리고, 새로 고쳐도 남고, 두 번째 탭은 기다리는지 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EDITOR_TAG, withStandaloneBootstrap, checkOutDir, buildWeb } from '../lib/web-bundle.js';
import { UNAVAILABLE_RULES, WEB_EDITION_CODE } from '../web/engine/unavailable.js';
import { startEngine } from './fixtures/web-engine.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmpDirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `web-edition-${name}-`)); tmpDirs.push(d); return d; };
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

// 여러 시험이 함께 쓰는 만든 폴더 (한 번만 만든다)
let sitePromise = null;
const builtSite = () => (sitePromise ||= buildWeb(path.join(tmp('site'), 'site')));
const engineFileOf = (site) => path.join(site, JSON.parse(fs.readFileSync(path.join(site, 'web-build.json'), 'utf8')).engine);
const json = (o) => JSON.stringify(o);

// 화면 코드(public/ 아래, vendor 와 web-edition.js 빼고)에 글자로 적힌 /api 주소를 모은다.
// `${…}` 자리는 x1 로 바꾸고, 바로 앞 인자나 뒤따르는 method: 에서 보내는 방법을 읽는다 (못 읽으면 GET).
// (web-edition.js 는 요청을 엔진으로 넘기는 곳이라 "부르는 쪽"이 아님)
function screenApiCalls(pubDir) {
  const calls = new Set();
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
  for (const file of walk(pubDir).filter((f) => f.endsWith('.js') && !f.endsWith('web-edition.js'))) {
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

test('웹 버전 만들기: 편집기를 불러오는 줄을 못 찾으면 조용히 넘어가지 않고 멈춘다', () => {
  const real = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.equal(real.split(EDITOR_TAG).length - 1, 1, 'public/index.html 에 편집기를 불러오는 줄이 꼭 한 번 있어야 해요');
  const out = withStandaloneBootstrap(real, { engine: './engine-abc.js', version: 'v1' });
  assert.ok(!out.includes(EDITOR_TAG));
  assert.match(out, /window\.__WEB_STANDALONE__ = true/);
  assert.match(out, /startWebEdition\(\{"engine":"\.\/engine-abc\.js","version":"v1"\}\)/);
  assert.match(out, /import\('\.\/editor\.js'\)/, '엔진이 켜진 뒤에 편집기를 불러와요');
  assert.match(out, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(out, /apple-touch-icon/);
  assert.match(out, /web-edition\.css/);
  assert.throws(() => withStandaloneBootstrap('<html><head></head><script type="module" src="editor.js"></script></html>'), /찾지 못했어요/);
  assert.throws(() => withStandaloneBootstrap(`<html>${EDITOR_TAG}</html>`), /<\/head> 가 없어요/);
});

test('웹 버전 만들기: 지워도 되는 폴더에만 내놓는다', async () => {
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

  // 폴더가 아니라 파일 하나를 주면 그 파일을 지우지 않고 멈춘다
  const oneFile = path.join(mine, '내 문서.txt');
  await assert.rejects(checkOutDir(oneFile), /폴더가 아니라 파일/);
  await assert.rejects(buildWeb(oneFile), /폴더가 아니라 파일/);
  assert.equal(fs.readFileSync(oneFile, 'utf8'), '지우면 안 되는 파일');

  // 맨 위 폴더(/ 나 C:\)도 "제작기 폴더의 위 폴더"로 알아본다
  await assert.rejects(checkOutDir(path.parse(root).root), /제작기 폴더나 그 위 폴더/);
  // 이름이 비슷할 뿐인 옆 폴더는 제작기 폴더 안으로 보지 않는다
  assert.equal(await checkOutDir(root + '-옆-폴더-없음'), root + '-옆-폴더-없음');

  // 다른 곳에 복사해 둔 public/ 폴더(파일 이름은 같지만 이 명령이 만든 것이 아님)는 지우지 않는다
  const copy = tmp('copy');
  fs.writeFileSync(path.join(copy, 'index.html'), fs.readFileSync(path.join(root, 'public', 'index.html')));
  fs.writeFileSync(path.join(copy, 'web-edition.js'), '// 복사본');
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
test('웹 버전 만들기 명령: 어떤 길로 불러도 정말 만들고, 못 만들면 실패로 끝난다', (t) => {
  const script = path.join(root, 'scripts', 'build-web.js');
  const home = tmp('cmd');
  const run = (file, out) => spawnSync(process.execPath, [file, out], { cwd: home, encoding: 'utf8', env: { ...process.env, LANG: 'C.UTF-8' } });
  const built = (out) => fs.existsSync(path.join(out, 'index.html')) && fs.existsSync(path.join(out, 'web-edition.js'))
    && fs.readdirSync(out).some((f) => /^engine-[0-9a-f]{12}\.js$/.test(f));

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
    assert.match(r.stdout, /웹 버전을 만들었어요/);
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

test('웹 버전: 만든 폴더가 온전하다 (부르는 파일·홈 화면에 추가·머리글·Cloudflare 설정)', async () => {
  const site = await builtSite();
  const info = JSON.parse(fs.readFileSync(path.join(site, 'web-build.json'), 'utf8'));
  assert.match(info.version, /^[0-9a-f]{12}$/);
  assert.match(info.engine, /^engine-[0-9a-f]{12}\.js$/);
  assert.ok(fs.existsSync(path.join(site, info.engine)));
  assert.ok(!fs.existsSync(path.join(site, 'browser-backend.js')), '따로 쓴 두 번째 구현은 이제 없어요');

  // index.html 이 부르는 파일이 하나도 빠지지 않았는지 (편집기 부품을 더하고 복사 목록을 잊으면 여기서 잡힘)
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.ok(html.includes(`"engine":"./${info.engine}"`), 'index.html 이 이번에 만든 엔진을 불러요');
  // (파일만 본다: 화면 안의 링크 /preview 같은 것은 엔진·미리보기가 답하는 주소)
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1].replace(/[?].*$/, '')).filter((r) => !r.startsWith('//') && /\.(m?js|css|png|svg|json|webmanifest)$/.test(r));
  assert.ok(refs.filter((r) => r.includes('vendor/')).length > 5);
  for (const ref of refs) assert.ok(fs.existsSync(path.join(site, ref.replace(/^\.?\//, ''))), `${ref} 가 만든 폴더에 없어요`);

  // 홈 화면에 추가: 그림이 모두 있고 앱처럼 열린다
  const manifest = JSON.parse(fs.readFileSync(path.join(site, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(site, icon.src)), `${icon.src} 그림이 없어요`);
  // 오프라인 보관(sw.js): 엔진·편집기를 담고, 판이 바뀌면 이름이 바뀐다
  const sw = fs.readFileSync(path.join(site, 'sw.js'), 'utf8');
  assert.ok(sw.includes(info.version));
  assert.ok(sw.includes(info.engine) && sw.includes('editor.js'));
  assert.match(sw, /skip-waiting/);

  // 머리글: 남의 사이트가 틀(iframe)에 넣지 못하게 · 엔진은 오래 보관 · sw.js 는 늘 새로
  const headers = fs.readFileSync(path.join(site, '_headers'), 'utf8');
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /\/engine-\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
  assert.match(headers, /\/sw\.js\n\s+Cache-Control: no-cache/);

  // Cloudflare: main 에 들어가면 `npm run build:web` 으로 만든 dist-web 을 올린다
  const wrangler = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(wrangler.assets.directory, './dist-web');
  assert.ok(!wrangler.main, '서버 코드(Worker)는 올리지 않아요 — 화면 파일만');
  // Cloudflare 화면에서 만들기 명령을 비워 둔 채 올려도 화면 파일이 빠지지 않게: wrangler deploy 가 먼저 만든다
  assert.equal(wrangler.build?.command, 'npm run build:web');
  // PR 미리보기(npx wrangler preview)는 previews 칸이 없으면 올리기 전에 멈춤 (2026-12-16 PR 61 에서 실패)
  assert.deepEqual(wrangler.previews, {});
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts['build:web'], 'node scripts/build-web.js');

  // 다시 만들어도 된다 (전에 만든 폴더는 지우고 새로)
  fs.writeFileSync(path.join(site, '지난번-찌꺼기.txt'), 'x');
  await buildWeb(site);
  assert.ok(!fs.existsSync(path.join(site, '지난번-찌꺼기.txt')));
});

test('웹 버전 엔진: 서버 코드가 일꾼 안에서 돌아 앱·칸·미리보기·내보내기·파일로 저장/불러오기가 된다', { timeout: 120000 }, async () => {
  const eng = await startEngine(engineFileOf(await builtSite()));
  try {
    assert.equal(eng.info.storage, 'memory', '시험(node)에는 브라우저 저장 공간이 없어 메모리에 둬요');
    const settings = await eng.request('GET', '/api/settings');
    assert.equal(settings.status, 200);
    assert.match(settings.json.projectDir, /^\/data\/projects\//);
    assert.equal(settings.json.browserFound, false, '웹 버전에는 띄울 브라우저 프로그램이 없어요');

    // 아직 아무것도 만들지 않았으면(처음 켜면 생기는 빈 기본 앱뿐) "모두 저장"은 빈 파일을 주지 않고 쉬운 말로 알린다
    const none = await eng.request('GET', '/api/backup');
    assert.equal(none.status, 400);
    assert.match(none.json.error, /아직 만든 앱이 없어요/);

    // 새 앱 → 칸 → 코드
    assert.equal((await eng.request('POST', '/api/projects', json({ name: '웹 시험앱' }))).status, 200);
    const list = (await eng.request('GET', '/api/projects')).json;
    assert.equal(list.current, '웹 시험앱');
    const layout = (await eng.request('GET', '/api/layout')).json;
    layout.regions = [{ id: 'main', title: '기록', x: 0, y: 0, w: 12, h: 6 }];
    assert.equal((await eng.request('PUT', '/api/layout', json(layout))).status, 200);
    const code = { html: '<section><h2>오늘 실험</h2><button id="b">더하기</button></section>', css: 'h2 { color: var(--primary); }', js: "root.querySelector('#b').addEventListener('click', () => {});" };
    assert.equal((await eng.request('PUT', '/api/regions/main', json(code))).status, 200);
    assert.equal((await eng.request('GET', '/api/regions/main')).json.files.html, code.html);

    // 미리보기: 미리보기 쪽 처리기가 만든 HTML 에 칸 코드가 들어 있다
    const preview = await eng.request('GET', '/preview', undefined, { preview: true });
    assert.equal(preview.status, 200);
    assert.match(preview.headers['content-type'] || '', /text\/html/);
    assert.ok(preview.text.includes('오늘 실험'));

    // 내보내기 → 내려받기 (인터넷이 필요 없는 가벼운 파일로)
    const exp = await eng.request('POST', '/api/export', json({ mode: 'online', offline: false }));
    assert.equal(exp.status, 200, exp.text);
    const dl = await eng.request('GET', exp.json.downloadUrl || '/api/export/download?file=index.html');
    assert.equal(dl.status, 200);
    assert.ok(dl.text.includes('오늘 실험'));

    // 파일로 저장 → 불러오기: 같은 이름이 있으니 " 2" 로 들어온다
    const backup = await eng.request('GET', `/api/projects/${encodeURIComponent('웹 시험앱')}/backup`);
    assert.equal(backup.status, 200);
    assert.match(backup.headers['content-disposition'] || '', /attachment/);
    assert.equal(backup.json.format, 'webapp-ide-backup');
    assert.equal(backup.json.apps[0].files['regions/main/view.html'], code.html);
    const restored = await eng.request('POST', '/api/projects/restore', json({ backup: backup.json }));
    assert.equal(restored.status, 200, restored.text);
    assert.deepEqual(restored.json.restored.map((r) => r.name), ['웹 시험앱 2']);
    // 모두 저장: 아직 아무것도 만들지 않은 빈 기본 앱(my-app)은 넣지 않는다 (불러오는 쪽에 빈 앱이 늘던 것)
    const all = await eng.request('GET', '/api/backup');
    assert.deepEqual(all.json.apps.map((a) => a.name).sort(), ['웹 시험앱', '웹 시험앱 2']);
    assert.equal(all.headers['x-ide-backup-apps'], '2');
    // 같은 제목의 앱이 이미 있으니 불러온 앱은 제목에도 숫자가 붙어 목록에서 가려 볼 수 있다
    const titles = all.json.apps.map((a) => a.title).sort();
    assert.equal(new Set(titles).size, 2, `제목이 서로 달라요: ${titles}`);

    // 이 컴퓨터의 프로그램이 있어야 하는 기능은 "웹 버전에서는 아직 안 돼요" (빈 "됐어요"가 아니라)
    const agent = await eng.request('POST', '/api/agent/run', json({}));
    assert.equal(agent.status, 501);
    assert.equal(agent.json.code, WEB_EDITION_CODE);
    assert.match(agent.json.error, /웹 버전 제작기에서는 아직 쓸 수 없어요/);
    // 그래서 화면이 입구를 숨기도록 "웹 버전이라 못 써요"라고 먼저 알려 준다 (단추·창은 있고 눌러야 아는 것이 아니라)
    const agentReady = await eng.request('GET', '/api/agent/ready');
    assert.equal(agentReady.status, 200);
    assert.equal(agentReady.json.ok, false);
    assert.equal(agentReady.json.web, true);
    assert.match(agentReady.json.message, /설치한 제작기에서만/);
    // 구독 CLI 찾기는 화면에서 부르지 않지만, 불려도 엔진이 멈추지 않는다 (프로그램 띄우기 흉내가 잡히지 않은 오류를 내던 것)
    const clis = await eng.request('GET', '/api/cli/detect');
    assert.equal(clis.status, 200);
    assert.ok(clis.json.clis.every((c) => !c.installed));

    // 🗑 지운 앱 되살리기도 엔진 안에서 된다 (폴더 옮기기·목록 읽기 — 웹 버전은 지운 앱도 그 브라우저 저장 공간에 남는다)
    // 열려 있지 않은 앱(위에서 파일로 불러온 "웹 시험앱 2")을 지웠다가 되살린다 → 보던 앱은 그대로
    const gone = await eng.request('DELETE', `/api/projects/${encodeURIComponent('웹 시험앱 2')}`);
    assert.equal(gone.status, 200, gone.text);
    assert.equal(gone.json.current, '웹 시험앱');
    const trash = (await eng.request('GET', '/api/projects/trash')).json.list;
    assert.deepEqual(trash.map((x) => x.name), ['웹 시험앱 2']);
    assert.equal(trash[0].regionsCount, 1);
    const back = await eng.request('POST', '/api/projects/trash/restore', json({ id: trash[0].id }));
    assert.equal(back.status, 200, back.text);
    assert.equal(back.json.name, '웹 시험앱 2');
    assert.ok((await eng.request('GET', '/api/projects')).json.list.includes('웹 시험앱 2'));
    assert.deepEqual((await eng.request('GET', '/api/projects/trash')).json.list, []);

    // 저장 공간에 다 썼는지 · 얼마나 있는지
    assert.equal((await eng.control('flush')).ok, true);
    const info = await eng.control('info');
    assert.ok(info.files > 5);
    assert.equal(info.pending, 0);
    assert.deepEqual(eng.notices.filter((n) => n.kind === 'engine-error'), [], '엔진 안에서 잡히지 않은 오류가 없어야 해요');
  } finally {
    await eng.close();
  }
});

// 서버에 주소를 더하면 웹 버전에도 저절로 생긴다 (같은 코드). 이 컴퓨터의 프로그램·포트가 있어야 하는 것만
// web/engine/unavailable.js 에 적어 "아직 안 돼요"(501)로 답한다. 화면이 부르는 주소마다 그 둘 중 하나여야 한다.
test('웹 버전 엔진: 화면 코드에 적힌 /api 주소마다 엔진이 답하거나 "아직 안 돼요"로 답한다', { timeout: 180000 }, async () => {
  const calls = screenApiCalls(path.join(root, 'public'));
  assert.ok(calls.length > 100, `화면 코드에서 /api 주소를 ${calls.length}개만 찾았어요 — 찾는 방법이 깨졌나요?`);
  const rank = { GET: 0, PUT: 1, POST: 2, PATCH: 2, DELETE: 3 }; // 지우기는 맨 나중에
  calls.sort((a, b) => rank[a.split(' ')[0]] - rank[b.split(' ')[0]] || a.localeCompare(b));
  const eng = await startEngine(engineFileOf(await builtSite()));
  const missing = [];
  const hung = [];
  const unavailable = [];
  try {
    for (const c of calls) {
      const [method, url] = c.split(' ');
      const send = (m) => eng.request(m, url, m === 'GET' ? undefined : '{}', { waitMs: 5000 });
      let r = await send(method);
      // 보내는 방법을 글자로 못 읽은 것(GET 으로 짐작)은 POST 로도 본다
      if (r.status === 404 && /없는 주소예요/.test(r.json?.error || '') && method === 'GET') r = await send('POST');
      if (r.status === 404 && /없는 주소예요/.test(r.json?.error || '')) missing.push(c);
      else if (r.timedOut && !(r.status === 200 && url === '/api/watch')) hung.push(c);
      else if (r.status === 501) {
        assert.equal(r.json?.code, WEB_EDITION_CODE, `${c}: 501 은 웹 버전 안내여야 해요`);
        assert.match(r.json.error, /웹 버전/);
        unavailable.push(c);
      }
    }
    assert.deepEqual(missing, [], '엔진에 없는 주소를 화면이 불러요');
    assert.deepEqual(hung, [], '답이 끝나지 않는 주소가 있어요');
    assert.ok(unavailable.length >= 5 && unavailable.length < calls.length / 4, `"아직 안 돼요"가 ${unavailable.length}개 — 너무 많으면 엔진이 제 일을 못 하는 것`);
    // 안 되는 기능 목록에 적힌 것은 모두 화면에 입구가 있는 기능이다 (지워진 기능이 목록에 남지 않게)
    for (const rule of UNAVAILABLE_RULES) {
      const re = new RegExp(rule.pattern);
      assert.ok(calls.some((c) => (!rule.method || c.startsWith(`${rule.method} `)) && re.test(c.split(' ')[1])), `${rule.name}: 화면에서 부르는 곳이 없어요`);
    }
    assert.equal((await eng.request('GET', '/api/settings')).status, 200, '모두 부른 뒤에도 엔진이 살아 있어요');
    assert.deepEqual(eng.notices.filter((n) => n.kind === 'engine-error').map((n) => n.message.split('\n')[0]), [], '엔진 안에서 잡히지 않은 오류');
  } finally {
    await eng.close();
  }
});

// 만든 폴더를 Cloudflare 처럼 내놓는 작은 정적 서버 (없는 주소는 404)
function serveSite(site, port) {
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(site, p);
    if (!f.startsWith(site) || path.basename(f) === '_headers' || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(fs.readFileSync(f));
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

test('웹 버전: 실제 브라우저에서 열리고, 새로 고쳐도 남고, 두 번째 탭은 기다린다', { timeout: 180000 }, async (t) => {
  const chromium = await findChromium();
  if (!chromium) return t.skip('크로미움을 띄울 수 없는 컴퓨터');
  const site = await builtSite();
  const server = await serveSite(site, await freePortPair());
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ready = (p) => p.waitForFunction(() => !document.getElementById('weCover') && document.querySelector('#btnProjectHub'), null, { timeout: 60000 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/`);
    await ready(page);
    const made = await page.evaluate(async () => {
      const r = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '브라우저 시험앱' }) });
      return { status: r.status, storage: (await window.__webEdition.storageInfo()).engine?.storage };
    });
    assert.deepEqual(made, { status: 200, storage: 'idb' });
    // 🧠 큰 AI 에게 통째로 맡기기는 웹 버전에서 쓸 수 없으니 입구가 없다: 위 막대 단추도, ⋯ 더 보기 카드도
    await page.waitForFunction(() => document.querySelector('#btnAgent')?.dataset.unavailable === '1', null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => document.querySelector('#btnAgent').hidden), true);
    await page.click('#btnMore');
    await page.waitForSelector('[data-more="#btnSettings"]', { timeout: 10000 });
    assert.equal(await page.locator('[data-more="#btnAgent"]').count(), 0, '⋯ 더 보기에 맡기기 카드가 없어요');
    await page.keyboard.press('Escape');
    // "됐어요"를 받자마자 새로 고쳐도 남는다 (답을 끝내기 전에 저장 공간에 다 씀)
    await page.reload();
    await ready(page);
    const list = await page.evaluate(async () => (await (await fetch('/api/projects')).json()).list);
    assert.ok(list.includes('브라우저 시험앱'), `새로 고친 뒤 목록: ${list}`);
    // 화면의 내려받기 링크(/api/…)도 엔진이 답한다
    const backup = await page.evaluate(async () => {
      const res = await window.__webEdition.engineFetch('GET', `/api/projects/${encodeURIComponent('브라우저 시험앱')}/backup`);
      return { status: res.status, format: (await res.json()).format };
    });
    assert.deepEqual(backup, { status: 200, format: 'webapp-ide-backup' });
    // "모두 저장": 손대지 않은 빈 기본 앱(my-app)은 빼고, 이름을 지어 준 앱은 아직 비어 있어도 싣는다
    const all = await page.evaluate(async () => {
      const res = await window.__webEdition.engineFetch('GET', '/api/backup');
      return { ok: res.ok, apps: ((await res.json()).apps || []).map((a) => a.name) };
    });
    assert.deepEqual(all, { ok: true, apps: ['브라우저 시험앱'] });
    // 두 번째 탭은 "다른 탭에서 쓰고 있어요"로 기다린다 (같은 저장 공간을 둘이 동시에 고치지 않게)
    const page2 = await ctx.newPage();
    page2.on('pageerror', (e) => errors.push(e.message));
    await page2.goto(`${base}/`);
    await page2.waitForSelector('#weHere', { timeout: 20000 });
    assert.equal(await page2.evaluate(() => performance.getEntriesByType('resource').some((e) => /\/editor\.js$/.test(e.name))), false, '편집기를 불러오지 않고 기다려요');
    // "여기서 쓰기"를 누르면 옮겨 오고, 먼저 탭은 쉰다
    await page2.click('#weHere');
    await ready(page2);
    await page.waitForSelector('#weHere', { timeout: 20000 });
    assert.ok((await page2.evaluate(async () => (await (await fetch('/api/projects')).json()).list)).includes('브라우저 시험앱'));
    // 쓰던 탭을 닫으면, 기다리던 탭은 누르지 않아도 저절로 넘어온다 (예전에는 "다른 탭에서 쓰고 있어요"가 그대로 남아 눌러야 했다)
    const page3 = await ctx.newPage();
    page3.on('pageerror', (e) => errors.push(e.message));
    await page3.goto(`${base}/`);
    await page3.waitForSelector('#weHere', { timeout: 20000 });
    assert.match(await page3.locator('#weCover').innerText(), /다른 탭을 닫으면 여기로 저절로 넘어와요/);
    await page2.close();
    await ready(page3);
    assert.ok((await page3.evaluate(async () => (await (await fetch('/api/projects')).json()).list)).includes('브라우저 시험앱'), '넘어온 탭에서 그대로 쓸 수 있어요');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
