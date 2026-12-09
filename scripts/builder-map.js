// 🗺 제작기 지도 검사: node scripts/builder-map.js [--json]
// docs/builder-map.json(제작기 자체의 기능 지도)과 실제 코드가 맞는지, 안 쓰는 주소·가벼운 모델 길 밖의 AI 호출이 있는지 보여 준다.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanFacts, checkMap, loadMap } from '../lib/builder-map.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const map = loadMap(root);
const facts = scanFacts(root);
const r = checkMap(map, facts);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ features: map.features.length, routes: facts.routes.length, files: facts.files.length, aiPurposes: facts.purposes, ...r }, null, 2));
} else {
  const line = (title, list, fmt = (x) => x) => console.log(`\n${title} (${list.length})${list.length ? `\n  - ${list.map(fmt).join('\n  - ')}` : ''}`);
  console.log(`기능 ${map.features.length}개 · 서버 주소 ${facts.routes.length}개 · 파일 ${facts.files.length}개 · AI 목적 ${facts.purposes.length}개`);
  line('지도에 없는 서버 주소', r.unownedRoutes);
  line('지도에만 있는 주소(코드에 없음)', r.unknownRoutes);
  line('지도에 없는 파일', r.unownedFiles);
  line('지도에만 있는 파일', r.missingFiles);
  line('화면에서 부르지 않는 주소(시험·스크립트 전용이거나 죽은 길)', r.uncalledRoutes, (x) => `${x.route} [${x.feature}]`);
  line('가벼운 모델·세션 길을 안 타는 AI 목적', r.unroutedAi);
  line('입구가 3곳 이상인 기능', r.manyEntries, (x) => `${x.feature}: ${x.entries.join(' / ')}`);
}
const broken = r.unownedRoutes.length + r.unknownRoutes.length + r.unownedFiles.length + r.missingFiles.length;
process.exitCode = broken ? 1 : 0;
