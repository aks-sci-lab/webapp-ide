// 🗺 제작기 지도: 웹앱제작기 "자체"의 기능 지도(docs/builder-map.json)를 코드에서 읽은 사실과 맞춰 본다.
// (만든 앱의 기능 지도는 lib/feature-map.js — 이름이 비슷하지만 다른 것)
// - 서버 주소(app.get/post/put/delete) · 브라우저가 부르는 /api 주소 · lib/public 파일 · AI 호출 목적(purpose)을 읽는다.
// - 지도에 없는 주소·파일, 지도에만 있는(지워진) 주소·파일, 화면에서 부르지 않는 주소, 가벼운 모델 길을 안 타는 AI 목적을 찾는다.
// 사람·AI 가 "이 기능은 어디서 시작해 어디를 거치나"를 지도 하나로 찾게 하는 것이 목적.
import fs from 'node:fs';
import path from 'node:path';

const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');
const listJs = (root, dir) => {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs).filter((f) => /\.(js|css|html)$/.test(f)).map((f) => `${dir}/${f}`);
};
// '/api/regions/:id/x' 와 '/api/regions/${id}/x' 를 같은 모양으로
export const routeShape = (p) => String(p)
  .replace(/\/:[A-Za-z_]+/g, '/:x')
  .replace(/\/\$\{[^}]*\}/g, '/:x') // '/${id}' = 주소 한 칸
  .replace(/\$\{[^}]*\}/g, '') // 'detect${q}' = 뒤에 붙는 물음표 글
  .replace(/\$\{.*$/, '') // 끝까지 못 읽은 ${…
  .replace(/\?.*$/, '');

export function scanFacts(root) {
  const server = read(root, 'server.js');
  const routes = [...server.matchAll(/^app\.(get|post|put|delete)\('([^']+)'/gm)].map((m) => `${m[1].toUpperCase()} ${m[2]}`);
  const files = [
    ...listJs(root, 'public'), ...listJs(root, 'public/modules'), ...listJs(root, 'lib'),
  ].filter((f) => !f.endsWith('lib/builder-map.js'));
  // 브라우저 쪽에서 부르는 주소 (web-edition.js 는 웹 버전이 화면의 요청을 브라우저 안 엔진으로 넘기는 곳이라 "부르는 쪽"이 아님)
  const called = new Map();
  for (const f of files.filter((x) => x.startsWith('public/') && x.endsWith('.js') && !x.endsWith('web-edition.js'))) {
    const src = read(root, f);
    for (const m of src.matchAll(/(['"`])(\/(?:api\/|preview)[^'"`\s]*)/g)) {
      const shape = routeShape(m[2]);
      if (!called.has(shape)) called.set(shape, new Set());
      called.get(shape).add(f);
    }
  }
  // AI 호출 목적: purpose: '…' (서버) 와 가벼운 모델·세션 길 표
  const purposes = new Set([...server.matchAll(/purpose:\s*(?:attempt[^?]*\?\s*'([a-z-]+)'\s*:\s*)?'([a-z-]+)'/g)].flatMap((m) => [m[1], m[2]].filter(Boolean)));
  for (const m of server.matchAll(/'([a-z]+-[a-z-]+)'\s*:\s*'[a-z-]+'\)/g)) purposes.add(m[1]);
  const table = (name) => {
    const m = server.match(new RegExp(`const ${name} = \\{([^}]*)\\}`));
    return new Set(m ? [...m[1].matchAll(/'?([a-z-]+)'?\s*:/g)].map((x) => x[1]) : []);
  };
  return { routes, files, called, purposes: [...purposes].sort(), routed: table('PURPOSE_ROUTE'), sessioned: table('PURPOSE_SESSION') };
}

export function checkMap(map, facts) {
  const owner = new Map();
  const dupRoutes = [];
  for (const f of map.features) {
    for (const r of f.routes || []) {
      if (owner.has(r)) dupRoutes.push({ route: r, features: [owner.get(r), f.id] });
      owner.set(r, f.id);
    }
  }
  const fileOwners = new Map();
  for (const f of map.features) {
    for (const x of [...(f.client || []), ...(f.lib || [])]) {
      const file = x.split('#')[0];
      if (!fileOwners.has(file)) fileOwners.set(file, []);
      fileOwners.get(file).push(f.id);
    }
  }
  const routeSet = new Set(facts.routes);
  const unownedRoutes = facts.routes.filter((r) => !owner.has(r));
  const unknownRoutes = [...owner.keys()].filter((r) => !routeSet.has(r));
  const unownedFiles = facts.files.filter((f) => !fileOwners.has(f));
  const incoming = new Set(map.incoming?.files || []); // 열린 PR 이 더할 파일: 아직 없어도 됨
  const missingFiles = [...fileOwners.keys()].filter((f) => !facts.files.includes(f) && !incoming.has(f));
  const uncalledRoutes = facts.routes.filter((r) => !facts.called.has(routeShape(r.split(' ')[1]))).map((r) => ({ route: r, feature: owner.get(r) || null }));
  const unroutedAi = facts.purposes.filter((p) => !facts.routed.has(p) && !facts.sessioned.has(p));
  // 화면 입구가 둘 이상인 기능 (같은 일을 여러 곳에서 시작 = 쪼개진 화면 후보)
  const manyEntries = map.features.filter((f) => (f.ui || []).length >= 3).map((f) => ({ feature: f.id, entries: f.ui }));
  return { unownedRoutes, unknownRoutes, dupRoutes, unownedFiles, missingFiles, uncalledRoutes, unroutedAi, manyEntries };
}

export function loadMap(root) {
  return JSON.parse(read(root, 'docs/builder-map.json'));
}
