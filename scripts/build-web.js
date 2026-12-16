// 🌐 웹 버전(설치 없이 주소로 쓰는 판) 만들기 명령 → dist-web/
// 쓰는 법: node scripts/build-web.js [내놓을 폴더]   (폴더를 안 주면 dist-web/. npm run build:web 도 같습니다)
// Cloudflare 가 main 에 들어갈 때마다 이 명령으로 만들어 올립니다 (wrangler.jsonc).
// 이 파일은 불리면 언제나 만듭니다. 만드는 함수는 lib/web-bundle.js 에 있습니다.
import { buildWeb, DEFAULT_OUT } from '../lib/web-bundle.js';

try {
  const out = await buildWeb(process.argv[2] || DEFAULT_OUT);
  console.log(`✓ 웹 버전을 만들었어요 → ${out}`);
} catch (e) {
  console.error(`✗ 웹에 올리는 판을 만들지 못했어요: ${e.message}`);
  process.exitCode = 1;
}
