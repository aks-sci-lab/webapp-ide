// 🌐 웹에 올리는 판(Firebase Hosting) 만들기: public/ 을 복사해 서버 없이 도는 판을 내놓습니다 → dist-web/
// 명령은 scripts/build-web.js (npm run build:web) 이고, 여기는 그 명령과 시험이 함께 쓰는 함수만 둡니다.
// (전에는 한 파일이 "명령으로 불렸는지"를 스스로 알아맞혔는데, 바로가기(링크)를 거친 길이나 .js 를 뺀 이름으로
//  부르면 틀리게 알아맞혀 아무것도 만들지 않고 "됐어요"로 끝났습니다. 그래서 알아맞히는 일을 없앴습니다.)
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fsSync.realpathSync(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const DEFAULT_OUT = path.join(root, 'dist-web');

// index.html 에서 이 한 줄을 찾아 "서버 없이 도는 판" 시작 코드로 바꿉니다.
export const EDITOR_TAG = '<script src="editor.js" type="module"></script>';
const STANDALONE_MARK = 'window.__WEB_STANDALONE__';
export const BOOTSTRAP = `<script type="module">
${STANDALONE_MARK} = true;
import { installBrowserBackend } from './browser-backend.js';
installBrowserBackend();
import('./editor.js');
</script>`;

// 바꿀 줄이 없으면 조용히 넘어가지 않고 멈춥니다.
// (그대로 올리면 서버가 없는 곳에서 화면이 서버를 찾다가 아무것도 되지 않는 판이 됩니다)
export function withStandaloneBootstrap(html) {
  if (!String(html).includes(EDITOR_TAG)) {
    throw new Error(`public/index.html 에서 편집기를 불러오는 줄(${EDITOR_TAG})을 찾지 못했어요. 그 줄의 모양이 바뀌었다면 lib/web-bundle.js 의 EDITOR_TAG 도 함께 고쳐 주세요.`);
  }
  return String(html).replace(EDITOR_TAG, BOOTSTRAP);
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
    const made = names.includes('browser-backend.js')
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

export async function buildWeb(outDir = DEFAULT_OUT) {
  const out = await checkOutDir(outDir);
  // 지우기 전에 먼저 확인: 바꿀 줄이 없으면 전에 만든 것을 지우지 않고 멈춥니다
  const html = withStandaloneBootstrap(await fs.readFile(path.join(root, 'public', 'index.html'), 'utf8'));

  await fs.rm(out, { recursive: true, force: true });
  await copyDir(path.join(root, 'public'), out);

  // index.html 에 브라우저 단독 백엔드 부트스트랩 주입
  await fs.writeFile(path.join(out, 'index.html'), html, 'utf8');

  // 🛡 보안 점검용 자바스크립트 파서 (acorn ES 모듈 하나)
  await fs.mkdir(path.join(out, 'vendor', 'acorn'), { recursive: true });
  await fs.copyFile(path.join(root, 'node_modules', 'acorn', 'dist', 'acorn.mjs'), path.join(out, 'vendor', 'acorn', 'acorn.mjs'));

  const cmSrc = path.join(root, 'node_modules', 'codemirror');
  const cmDst = path.join(out, 'vendor', 'codemirror');
  for (const rel of cmFiles) {
    const from = path.join(cmSrc, rel);
    const to = path.join(cmDst, rel);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to);
  }
  return out;
}
