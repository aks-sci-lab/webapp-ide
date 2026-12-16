// 🌐 웹판 제작기 만들기 → dist-web/ (Cloudflare 에 올림: 저장소의 wrangler.jsonc)
// 설치판 서버(server.js)를 그대로 묶어 브라우저 일꾼(Web Worker)에서 돌리는 "엔진" 한 파일(engine-<판>.js)을 만들고,
// public/ 화면 파일·홈 화면에 추가(PWA) 파일·Cloudflare 머리글(_headers)을 함께 내놓습니다.
// 서버 쪽과 따로 쓴 두 번째 구현이 없습니다: 기능을 server.js 에 더하면 웹판에도 저절로 생깁니다
// (컴퓨터 프로그램·진짜 브라우저·포트가 있어야 하는 것만 web/engine/unavailable.js 가 "아직 안 돼요"로 답함).
// 명령은 scripts/build-web.js (npm run build:web) 이고, 여기는 그 명령과 시험이 함께 쓰는 함수만 둡니다.
// (전에는 한 파일이 "명령으로 불렸는지"를 스스로 알아맞혔는데, 바로가기(링크)를 거친 길이나 .js 를 뺀 이름으로
//  부르면 틀리게 알아맞혀 아무것도 만들지 않고 "됐어요"로 끝났습니다. 그래서 알아맞히는 일을 없앴습니다.)
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fsSync.realpathSync(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const DEFAULT_OUT = path.join(root, 'dist-web');
const ENGINE_DIR = path.join(root, 'web', 'engine');

// index.html 에서 이 한 줄을 찾아 "웹판" 시작 코드로 바꿉니다.
export const EDITOR_TAG = '<script src="editor.js" type="module"></script>';
const STANDALONE_MARK = 'window.__WEB_STANDALONE__';
// 엔진을 켜고(다른 탭에서 쓰고 있으면 먼저 묻고) 나서 편집기를 불러옵니다
export function bootstrapScript({ engine = './engine.js', version = '' } = {}) {
  return `<script type="module">
${STANDALONE_MARK} = true;
import { startWebEdition } from './web-edition.js';
startWebEdition(${JSON.stringify({ engine, version })}).then((ok) => { if (ok) import('./editor.js'); });
</script>`;
}
const HEAD_TAGS = `<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#5b5bd6">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="stylesheet" href="web-edition.css">
</head>`;

// 바꿀 줄이 없으면 조용히 넘어가지 않고 멈춥니다.
// (그대로 올리면 서버가 없는 곳에서 화면이 서버를 찾다가 아무것도 되지 않는 판이 됩니다)
export function withStandaloneBootstrap(html, opts = {}) {
  const s = String(html);
  if (!s.includes(EDITOR_TAG)) {
    throw new Error(`public/index.html 에서 편집기를 불러오는 줄(${EDITOR_TAG})을 찾지 못했어요. 그 줄의 모양이 바뀌었다면 lib/web-bundle.js 의 EDITOR_TAG 도 함께 고쳐 주세요.`);
  }
  if (!s.includes('</head>')) throw new Error('public/index.html 에 </head> 가 없어요');
  return s.replace('</head>', HEAD_TAGS).replace(EDITOR_TAG, bootstrapScript(opts));
}

// 바로가기(링크)를 거쳐 온 길도 진짜 자리로 바꿔서 봅니다 (아직 없는 폴더는 있는 데까지만 바꿈).
// 안 그러면 링크를 거친 길로 제작기 폴더 안을 가리켜도 "제작기 밖"으로 보여 지워 버립니다.
async function realPlace(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(await fs.realpath(cur), ...rest); } catch { /* 아직 없는 폴더 */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.unshift(path.basename(cur));
    cur = up;
  }
}

// 내놓을 폴더는 먼저 통째로 지우므로, 지워도 되는 곳인지 봅니다:
// 저장소 안에서는 dist-web 만, 저장소 밖에서는 빈 폴더이거나 전에 이 명령이 만든 폴더만.
// "전에 이 명령이 만든 폴더"는 index.html 에 이 판의 시작 표시가 있는 것으로 알아봅니다
// (파일 이름만 보면 다른 곳에 복사해 둔 public/ 폴더도 같은 것으로 보여 지워 버립니다).
export async function checkOutDir(outDir) {
  const out = path.resolve(outDir);
  const real = await realPlace(out);
  // 맨 위 폴더(/ 나 C:\)는 이름 끝에 이미 구분 글자가 있어서, 글자를 이어 붙여 견주면 "그 위 폴더"로 보이지 않습니다.
  // 그래서 두 자리 사이의 길(path.relative)로 봅니다.
  const inside = (parent, child) => {
    const rel = path.relative(parent, child);
    return rel === '' || !(rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel));
  };
  if (inside(real, root)) throw new Error(`이 폴더에는 내놓을 수 없어요 (제작기 폴더나 그 위 폴더예요): ${out}`);
  if (inside(root, real) && real !== DEFAULT_OUT) throw new Error(`제작기 폴더 안에서는 dist-web 에만 내놓을 수 있어요: ${out}`);
  // 폴더가 아닌 것(파일 하나)을 주면 그 파일을 지우게 되므로 막습니다. 아직 없는 곳은 새로 만들면 되니 괜찮습니다.
  // 안을 들여다볼 수 없는 폴더(읽을 권한 없음 등)도 "비었다"고 여기지 않고 멈춥니다.
  const st = await fs.stat(out).catch((e) => { if (e.code === 'ENOENT') return null; throw new Error(`이 자리를 확인할 수 없어요: ${out} (${e.code || e.message})`); });
  if (!st) return out;
  if (!st.isDirectory()) throw new Error(`폴더가 아니라 파일이에요. 내놓을 폴더를 알려 주세요: ${out}`);
  let names;
  try { names = await fs.readdir(out); } catch (e) { throw new Error(`이 폴더 안을 볼 수 없어서 지우고 내놓을 수 없어요: ${out} (${e.code || e.message})`); }
  if (names.length) {
    const made = names.includes('web-edition.js')
      && (await fs.readFile(path.join(out, 'index.html'), 'utf8').catch(() => '')).includes(STANDALONE_MARK);
    if (!made) throw new Error(`이 폴더에는 다른 파일이 있어서 지우고 내놓을 수 없어요: ${out}`);
  }
  return out;
}

async function copyDir(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  for (const e of await fs.readdir(src, { withFileTypes: true })) {
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory()) await copyDir(a, b);
    else await fs.copyFile(a, b);
  }
}

// CodeMirror 필수 파일만 dist-web/vendor/codemirror 로 복사
const cmFiles = [
  'lib/codemirror.css',
  'lib/codemirror.js',
  'theme/material-darker.css',
  'mode/xml/xml.js',
  'mode/javascript/javascript.js',
  'mode/css/css.js',
  'mode/htmlmixed/htmlmixed.js',
  'addon/edit/matchbrackets.js',
  'addon/edit/closebrackets.js',
  'addon/fold/xml-fold.js',
  'addon/edit/closetag.js',
  'addon/dialog/dialog.css',
  'addon/dialog/dialog.js',
  'addon/search/searchcursor.js',
  'addon/search/search.js',
  'addon/search/jump-to-line.js',
  'addon/hint/show-hint.css',
  'addon/hint/show-hint.js',
  'addon/hint/javascript-hint.js',
  'addon/hint/css-hint.js',
  'addon/hint/xml-hint.js',
  'addon/hint/html-hint.js',
  'addon/comment/comment.js',
  'addon/selection/active-line.js',
];

// ── 엔진 묶기 ──
// node 부품 → web/engine/ 의 흉내. 여기 없는 node 부품을 엔진 코드가 쓰면 묶다가 멈추고 무엇이 문제인지 말합니다.
const NODE_SHIMS = {
  fs: 'fs.js', 'fs/promises': 'fs-promises.js', path: 'path.js', url: 'url.js', crypto: 'crypto.js', child_process: 'child_process.js',
  http: 'http.js', https: 'http.js', os: 'os.js', vm: 'vm.js', async_hooks: 'async_hooks.js', events: 'events.js', util: 'util.js',
};
const NODE_BUILTIN = /^(node:)?(assert|buffer|child_process|cluster|crypto|dgram|dns|events|fs|fs\/promises|http|http2|https|module|net|os|path|perf_hooks|process|querystring|readline|stream|stream\/promises|string_decoder|timers|timers\/promises|tls|tty|url|util|v8|vm|worker_threads|zlib|async_hooks)$/;

function shimPlugin() {
  const req = createRequire(path.join(root, 'package.json'));
  return {
    name: 'webapp-ide-node-shims',
    setup(b) {
      b.onResolve({ filter: /^express$/ }, () => ({ path: path.join(ENGINE_DIR, 'express.js') }));
      b.onResolve({ filter: NODE_BUILTIN }, (a) => {
        const name = a.path.replace(/^node:/, '');
        if (name === 'buffer') return { path: req.resolve('buffer/') };
        const shim = NODE_SHIMS[name];
        if (shim) return { path: path.join(ENGINE_DIR, shim) };
        return { errors: [{ text: `웹판 엔진에 "${a.path}" 흉내가 없어요 (${path.relative(root, a.importer)}). web/engine/ 에 흉내를 더하거나, 그 코드를 웹판에서 부르지 않게 해 주세요.` }] };
      });
    },
  };
}

async function loadEsbuild() {
  try {
    return await import('esbuild');
  } catch {
    throw new Error('웹판을 만들려면 esbuild 가 필요해요. 제작기 폴더에서 npm install 을 먼저 해 주세요.');
  }
}

// 묶은 엔진 코드(글)를 돌려줍니다. 2단계로 묶습니다:
// ① server.js 와 lib/ 를 일꾼 입구(web/engine/worker.js)와 함께 한 파일로 ② 그 전체를 async 함수 하나로 감싼 뒤
// async/await 를 Promise.then 으로 낮춥니다 — 요청마다의 맥락(AsyncLocalStorage 흉내, web/engine/ctx.js)이 then 을 감싸서 이어지게.
export async function bundleEngine({ minify = true } = {}) {
  const esbuild = await loadEsbuild();
  const r = await esbuild.build({
    entryPoints: [path.join(ENGINE_DIR, 'worker.js')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
    plugins: [shimPlugin()],
    define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    legalComments: 'eof',
  });
  const code = r.outputFiles[0].text;
  const wrapped = `(async () => {\n${code}\n})().catch((e) => { try { self.postMessage({ t: 'boot-error', error: String((e && e.stack) || e) }); } catch {} });\n`;
  const low = await esbuild.transform(wrapped, {
    loader: 'js',
    format: 'esm',
    target: 'es2022',
    supported: { 'async-await': false, 'async-generator': false, 'for-await': false },
    minify,
    legalComments: 'eof',
  });
  return low.code;
}

// 📷 QR 읽개 jsQR(Apache-2.0, https://github.com/cozmo/jsQR)을 화면이 import 로 부를 수 있는 ES 모듈 하나로 (export default jsQR).
// 휴대폰에서 📱 AI 설정을 받을 때, 브라우저에 QR 읽개(BarcodeDetector)가 없으면(사파리 등) 그때 한 번 불러옵니다.
export async function bundleJsQr() {
  const esbuild = await loadEsbuild();
  const r = await esbuild.build({
    entryPoints: [path.join(root, 'node_modules', 'jsqr', 'dist', 'jsQR.js')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    write: false,
    logLevel: 'silent',
    banner: { js: '/*! jsQR 1.4.0 — https://github.com/cozmo/jsQR — Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0) */' },
    legalComments: 'none',
  });
  return r.outputFiles[0].text;
}

// 💻 "AI 연결" 파일 하나: scripts/ai-bridge.js 와 그것이 쓰는 lib/ai-bridge.js·lib/cli-setup.js 를 node 로 바로 돌릴 수 있는 한 파일로 묶습니다.
// 웹 버전 ⚙ 설정 → 💻 내 컴퓨터 AI 에서 Node 가 있는 맥·리눅스 사용자가 받아 `node webapp-ide-ai-connect.mjs --open` 으로 켭니다.
// 윈도우용 "AI 연결" 설치 파일(installer/build-ai-connect.sh)도 이 함수로 만든 파일을 넣습니다 (scripts/build-ai-connect.js).
// node 기본 모듈만 쓰므로 npm install 없이 돕니다. 읽기 쉽게 줄이지 않습니다 (받은 사람이 열어 볼 수 있게).
export const AI_CONNECT_FILE = 'webapp-ide-ai-connect.mjs';
export async function bundleAiConnect() {
  const esbuild = await loadEsbuild();
  const r = await esbuild.build({
    entryPoints: [path.join(root, 'scripts', 'ai-bridge.js')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node18',
    write: false,
    logLevel: 'silent',
    banner: { js: '// 💻 웹앱제작기 "AI 연결" — 이 컴퓨터에 로그인된 Claude Code · Codex · Gemini CLI 를 웹앱제작기와 만든 앱이 쓸 수 있게 이어 줍니다.\n// 켜기: node webapp-ide-ai-connect.mjs --open   (Node 18 이상. 끄기: 열린 페이지의 [AI 연결 끄기] 또는 Ctrl+C)\n// 이 컴퓨터(127.0.0.1)에서만 열리고, AI 는 대화만 합니다 (파일·명령·웹 도구 꺼짐). 원본: https://github.com/aks-sci-lab/webapp-ide (scripts/ai-bridge.js)' },
    legalComments: 'eof',
  });
  return r.outputFiles[0].text;
}

// 판 정보: 어느 커밋에서 만들었는지 (Cloudflare 가 만들 때는 저장소를 받아 오므로 git 으로 알 수 있음)
function commitInfo() {
  const env = process.env;
  let sha = env.WORKERS_CI_COMMIT_SHA || env.CF_PAGES_COMMIT_SHA || env.GITHUB_SHA || '';
  let date = '';
  try {
    if (!sha) sha = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    date = execFileSync('git', ['-C', root, 'log', '-1', '--format=%cI', sha], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { /* git 이 없는 곳 */ }
  return { commit: sha.slice(0, 40), commitDate: date };
}

const MANIFEST = {
  name: '웹앱제작기',
  short_name: '웹앱제작기',
  description: '화면 칸을 그리고 AI 에게 말로 시켜 학교에서 쓸 웹앱을 만드는 도구',
  lang: 'ko',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#f6f7fb',
  theme_color: '#5b5bd6',
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

// Cloudflare(정적 파일)에 줄 머리글: 다른 사이트가 제작기를 몰래 품지 못하게, 판 이름이 붙은 엔진은 오래 두고,
// 오프라인 일꾼(sw.js)은 늘 새로 확인하게
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  X-Frame-Options: DENY
  Content-Security-Policy: frame-ancestors 'none'
  Cross-Origin-Opener-Policy: same-origin-allow-popups
/sw.js
  Cache-Control: no-cache
/web-build.json
  Cache-Control: no-cache
/engine-*
  Cache-Control: public, max-age=31536000, immutable
`;

// 오프라인 일꾼: 처음 열 때 화면 파일을 모두 받아 두고(인터넷이 끊겨도 열림), 새 판이 올라오면 화면에 알려 바꿉니다.
// /api·/preview 는 여기서 받지 않습니다 (화면의 web-edition.js 가 엔진으로 보냄).
function serviceWorker({ version, files }) {
  return `// 🌐 웹판 제작기 오프라인 일꾼 — lib/web-bundle.js 가 만들 때마다 새로 씁니다 (손으로 고치지 마세요)
const VERSION = ${JSON.stringify(version)};
const CACHE = 'webapp-ide-' + VERSION;
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('webapp-ide-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
// 화면에서 "새 판으로 바꾸기"를 누르면 기다리지 않고 바로 바꾼다
self.addEventListener('message', (e) => { if (e.data && e.data.t === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/preview' || url.pathname === '/web-build.json') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('./') : null);
    if (hit) return hit;
    return fetch(req);
  })());
});
`;
}

async function listFiles(dir, base = dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await listFiles(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

export async function buildWeb(outDir = DEFAULT_OUT, { minify = true } = {}) {
  const out = await checkOutDir(outDir);
  // 지우기 전에 먼저 확인: 바꿀 줄이 없으면 전에 만든 것을 지우지 않고 멈춥니다
  const html0 = await fs.readFile(path.join(root, 'public', 'index.html'), 'utf8');
  withStandaloneBootstrap(html0);
  // 엔진도 지우기 전에 묶어 봅니다 (못 묶으면 전에 만든 것을 그대로 둠)
  const engineCode = await bundleEngine({ minify });
  const engineName = `engine-${crypto.createHash('sha256').update(engineCode).digest('hex').slice(0, 12)}.js`;
  const aiConnectCode = await bundleAiConnect();

  await fs.rm(out, { recursive: true, force: true });
  await copyDir(path.join(root, 'public'), out);
  await fs.writeFile(path.join(out, engineName), engineCode, 'utf8');
  // 💻 맥·리눅스용 "AI 연결" 파일 하나 (⚙ 설정 → 💻 내 컴퓨터 AI 의 내려받기)
  await fs.mkdir(path.join(out, 'ai-connect'), { recursive: true });
  await fs.writeFile(path.join(out, 'ai-connect', AI_CONNECT_FILE), aiConnectCode, 'utf8');

  // 🛡 보안 점검용 자바스크립트 파서 (acorn ES 모듈 하나)
  await fs.mkdir(path.join(out, 'vendor', 'acorn'), { recursive: true });
  await fs.copyFile(path.join(root, 'node_modules', 'acorn', 'dist', 'acorn.mjs'), path.join(out, 'vendor', 'acorn', 'acorn.mjs'));
  // 📷 QR 읽개 (📱 AI 설정 받기 — 브라우저에 QR 읽개가 없는 사파리 등에서만 불러옴, public/ai-transfer-ui.js). ES 모듈 하나로 줄여서
  await fs.mkdir(path.join(out, 'vendor', 'jsqr'), { recursive: true });
  await fs.writeFile(path.join(out, 'vendor', 'jsqr', 'jsqr.js'), await bundleJsQr(), 'utf8');
  await fs.copyFile(path.join(root, 'node_modules', 'jsqr', 'LICENSE'), path.join(out, 'vendor', 'jsqr', 'LICENSE'));
  const cmSrc = path.join(root, 'node_modules', 'codemirror');
  const cmDst = path.join(out, 'vendor', 'codemirror');
  for (const rel of cmFiles) {
    const to = path.join(cmDst, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(path.join(cmSrc, rel), to);
  }
  await fs.writeFile(path.join(out, 'manifest.webmanifest'), `${JSON.stringify(MANIFEST, null, 2)}\n`, 'utf8');

  // 판 이름: 올릴 파일 전체의 지문 (같은 것을 다시 올리면 같은 판 → 쓰는 사람에게 "새 판" 알림이 가지 않음)
  const files = await listFiles(out);
  const hash = crypto.createHash('sha256');
  for (const f of files) hash.update(f).update('\0').update(await fs.readFile(path.join(out, f))).update('\0');
  const version = hash.digest('hex').slice(0, 12);
  const html = withStandaloneBootstrap(html0, { engine: `./${engineName}`, version });
  await fs.writeFile(path.join(out, 'index.html'), html, 'utf8');

  // 오프라인 일꾼이 받아 둘 파일: index.html 은 "./" 로 (Cloudflare 는 /index.html 을 / 로 돌려보내서, 돌려보낸 답을 넣어 두면 쓸 때 오류)
  const cached = ['./', ...files.filter((f) => f !== 'index.html').map((f) => `./${f}`)];
  await fs.writeFile(path.join(out, 'sw.js'), serviceWorker({ version, files: cached }), 'utf8');
  await fs.writeFile(path.join(out, '_headers'), HEADERS, 'utf8');
  await fs.writeFile(path.join(out, 'web-build.json'), `${JSON.stringify({ version, engine: engineName, builtAt: new Date().toISOString(), ...commitInfo() }, null, 2)}\n`, 'utf8');
  return out;
}
