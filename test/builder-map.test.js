// 제작기 자체의 기능 지도(docs/builder-map.json)가 코드와 어긋나지 않게 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanFacts, checkMap, loadMap, routeShape } from '../lib/builder-map.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('routeShape: 서버 주소와 브라우저 템플릿 주소를 같은 모양으로', () => {
  assert.equal(routeShape('/api/regions/:id/generate'), routeShape('/api/regions/${encodeURIComponent(id)}/generate'));
  assert.equal(routeShape('/api/cli/detect?force=1'), '/api/cli/detect');
});

test('제작기 지도: 모든 서버 주소·파일이 기능 하나에 속하고, 지도에만 있는 것은 없다', () => {
  const map = loadMap(root);
  const r = checkMap(map, scanFacts(root));
  assert.deepEqual(r.unownedRoutes, [], '새 서버 주소는 docs/builder-map.json 의 기능에 넣을 것');
  assert.deepEqual(r.unknownRoutes, [], '지운 주소는 지도에서도 지울 것');
  assert.deepEqual(r.unownedFiles, [], '새 lib/public 파일은 지도에 넣을 것');
  assert.deepEqual(r.missingFiles, []);
  assert.deepEqual(r.dupRoutes, [], '주소 하나는 기능 하나에만');
  assert.deepEqual(r.unroutedAi, [], "새 AI purpose 는 server.js 의 PURPOSE_ROUTE·PURPOSE_SESSION 에 넣을 것 (가벼운 모델·세션 모델 설정이 먹게)");
});

test('제작기 지도: 기능 id 는 하나씩이고 next/uses 는 있는 기능을 가리킨다', () => {
  const map = loadMap(root);
  const ids = new Set(map.features.map((f) => f.id));
  assert.equal(ids.size, map.features.length);
  const groups = new Set(map.groups.map((g) => g.id));
  for (const f of map.features) {
    assert.ok(groups.has(f.group), `${f.id} 의 group`);
    for (const x of [...(f.next || []), ...(f.uses || [])]) assert.ok(ids.has(x), `${f.id} → ${x}`);
  }
});
