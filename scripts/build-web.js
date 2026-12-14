// 웹앱제작기 정적 웹(Firebase Hosting) 배포 번들 빌더 → dist-web/
// 쓰는 법: node scripts/build-web.js [내놓을 폴더]   (폴더를 안 주면 dist-web/)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DEFAULT_OUT = path.join(root, 'dist-web');

// index.html 에서 이 한 줄을 찾아 "서버 없이 도는 판" 시작 코드로 바꿉니다.
export const EDITOR_TAG = '<script src="editor.js" type="module"></script>';
export const BOOTSTRAP = `<script type="module">
window.__WEB_STANDALONE__ = true;
import { installBrowserBackend } from './browser-backend.js';
installBrowserBackend();
import('./editor.js');
</script>`;

// 바꿀 줄이 없으면 조용히 넘어가지 않고 멈춥니다.
// (그대로 올리면 서버가 없는 곳에서 화면이 서버를 찾다가 아무것도 되지 않는 판이 됩니다)
export function withStandaloneBootstrap(html) {
  if (!String(html).includes(EDITOR_TAG)) {
    throw new Error(`public/index.html 에서 편집기를 불러오는 줄(${EDITOR_TAG})을 찾지 못했어요. 그 줄의 모양이 바뀌었다면 scripts/build-web.js 의 EDITOR_TAG 도 함께 고쳐 주세요.`);
  }
  return String(html).replace(EDITOR_TAG, BOOTSTRAP);
}

// 내놓을 폴더는 먼저 통째로 지우므로, 지워도 되는 곳인지 봅니다:
// 저장소 안에서는 dist-web 만, 저장소 밖에서는 빈 폴더이거나 전에 이 명령이 만든 폴더만.
export async function checkOutDir(outDir) {
  const out = path.resolve(outDir);
  const inside = (parent, child) => child === parent || child.startsWith(parent + path.sep);
  if (inside(out, root)) throw new Error(`이 폴더에는 내놓을 수 없어요 (제작기 폴더나 그 위 폴더예요): ${out}`);
  if (inside(root, out) && out !== DEFAULT_OUT) throw new Error(`제작기 폴더 안에서는 dist-web 에만 내놓을 수 있어요: ${out}`);
  const names = await fs.readdir(out).catch(() => []);
  if (names.length && !(names.includes('index.html') && names.includes('browser-backend.js'))) {
    throw new Error(`이 폴더에는 다른 파일이 있어서 지우고 내놓을 수 없어요: ${out}`);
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

// 명령으로 직접 부를 때만 만듭니다 (시험에서 가져다 쓸 때는 만들지 않음)
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = await buildWeb(process.argv[2] || DEFAULT_OUT);
  console.log(`Built 웹앱제작기 standalone web bundle → ${out}`);
}
