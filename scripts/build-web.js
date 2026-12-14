// 🌐 웹에 올리는 판 만들기 명령 → dist-web/
// 쓰는 법: node scripts/build-web.js [내놓을 폴더]   (폴더를 안 주면 dist-web/. npm run build:web 도 같습니다)
// 이 파일은 불리면 언제나 만듭니다. 만드는 함수는 lib/web-bundle.js 에 있습니다.
import { buildWeb, DEFAULT_OUT } from '../lib/web-bundle.js';

try {
  const out = await buildWeb(process.argv[2] || DEFAULT_OUT);
  console.log(`Built 웹앱제작기 standalone web bundle → ${out}`);
} catch (e) {
  console.error(`✗ 웹에 올리는 판을 만들지 못했어요: ${e.message}`);
  process.exitCode = 1;
}
