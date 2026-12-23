// 레이아웃 트리 (서버·편집기 공용)
// 앱(layout) 과 "안쪽 레이아웃"을 가진 영역은 둘 다 { grid, regions } 를 가진 컨테이너.
// 영역 ID 는 트리 전체에서 유일하고, 파일은 regions/<id>/ 에 평평하게 저장된다.

export const DEFAULT_INNER_GRID = { cols: 12, rows: 12, gap: 8 };

export const isContainer = (r) => Array.isArray(r?.regions) && r.regions.length > 0;

export function getScreens(layout) {
  if (Array.isArray(layout?.screens) && layout.screens.length) return layout.screens;
  return [{
    id: 'main',
    title: '메인 화면',
    grid: layout?.grid || { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 },
    regions: layout?.regions || [],
    ...(Array.isArray(layout?.devices) && layout.devices.length ? { devices: layout.devices } : {}), // 📱💻 한 화면 앱의 쓰는 기기
  }];
}

export function activeScreenOf(layout, screenId) {
  const list = getScreens(layout);
  return list.find((s) => s.id === (screenId || layout?.activeScreen)) || list[0];
}

// 말로 배치를 고칠 때 어느 화면을 고칠지 고른다 (보고 있는 화면이 아닌 화면의 칸을 말하는 일이 흔하다).
//  ① 대화 AI 가 고칠 칸(targets)을 알려 줬으면 그 칸이 가장 많이 있는 화면
//  ② 말에 "분석 화면"처럼 화면 이름이 있으면 그 화면 (지금 화면 이름이 아닐 때)
//  ③ 말에 든 칸 이름이 다른 화면에만 있으면 그 화면. 화면마다 똑같이 있는 이름("위 탭"·"머리글")은 세지 않는다
//     (예전에는 "위 탭은 그대로" 한마디가 지금 화면에 걸려, 다른 화면을 고치라는 말인데 지금 화면의 칸 목록을 AI 에게 보냈다)
//  그 밖에는 지금 보고 있는 화면. screens: [{ id, title, regions }], current: 그중 하나
export function pickLayoutScreen(screens, current, instruction = '', targets = []) {
  const list = Array.isArray(screens) ? screens : [];
  if (list.length < 2) return current || list[0] || null;
  const text = String(instruction || '');
  const idsOf = (sc) => flatten(sc).map((x) => x.region.id);
  const best = (score) => {
    let top = null;
    let max = 0;
    for (const sc of list) {
      const n = score(sc);
      if (n > max || (n === max && n > 0 && sc === current)) { top = sc; max = n; }
    }
    return top;
  };
  // ① 대화 AI 가 준 칸
  const want = new Set((targets || []).map(String));
  if (want.size) {
    const hit = best((sc) => idsOf(sc).filter((id) => want.has(id)).length);
    if (hit) return hit;
  }
  // ② 화면 이름 ("분석 화면에서", "분석 탭의", "analysis 화면")
  const esc = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = (sc) => [sc.title, sc.id].filter(Boolean).some((n) => new RegExp(`${esc(n)}\\s*(화면|페이지|탭)`).test(text));
  const byName = list.filter(named);
  if (byName.length && !byName.includes(current)) return byName[0];
  // ③ 그 화면에만 있는 칸 이름
  const count = new Map();
  for (const sc of list) for (const r of sc.regions || []) { const k = String(r.title || r.id); count.set(k, (count.get(k) || 0) + 1); }
  const own = (sc) => (sc.regions || []).filter((r) => {
    const title = String(r.title || '');
    const byTitle = title && count.get(title) === 1 && text.includes(title);
    return byTitle || text.includes(r.id);
  }).length;
  if (current && own(current)) return current;
  return best(own) || current || list[0];
}

// 트리를 깊이 우선으로 펼친 목록 [{ region, parent, depth, screen }]
export function flatten(container, depth = 0, out = [], screen = null) {
  if (depth === 0 && Array.isArray(container?.screens) && container.screens.length) {
    for (const sc of container.screens) {
      flatten(sc, 0, out, sc.id);
    }
    return out;
  }
  for (const region of sorted(container?.regions || [])) {
    out.push({ region, parent: container, depth, screen });
    if (isContainer(region)) flatten(region, depth + 1, out, screen);
  }
  return out;
}

export function find(root, id) {
  return flatten(root).find((e) => e.region.id === id) || null;
}

// 루트에서 id 영역까지 거치는 컨테이너 영역 id 목록 (자기 자신 제외)
export function ancestors(root, id) {
  const walk = (c, trail) => {
    for (const r of c?.regions || []) {
      if (r.id === id) return trail;
      if (isContainer(r)) {
        const t = walk(r, [...trail, r.id]);
        if (t) return t;
      }
    }
    return null;
  };
  if (Array.isArray(root?.screens) && root.screens.length) {
    for (const sc of root.screens) {
      const t = walk(sc, []);
      if (t) return t;
    }
    return [];
  }
  return walk(root, []) || [];
}

export function containerAt(root, path) {
  let c = root;
  for (const id of path) {
    const next = (c.regions || []).find((r) => r.id === id);
    if (!next) break;
    c = next;
  }
  return c;
}

export function sorted(regions) {
  return [...regions].sort((a, b) => a.y - b.y || a.x - b.x);
}

export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function fits(container, rect, ignore = []) {
  const { cols, rows } = container.grid;
  if (rect.x < 0 || rect.y < 0 || rect.w < 1 || rect.h < 1) return false;
  if (rect.x + rect.w > cols || rect.y + rect.h > rows) return false;
  return !container.regions.some((r) => !ignore.includes(r.id) && overlaps(r, rect));
}

// 여러 영역이 빈틈없이 하나의 직사각형을 이루는지 (합치기 조건)
export function unionRect(regions) {
  const x = Math.min(...regions.map((r) => r.x));
  const y = Math.min(...regions.map((r) => r.y));
  const w = Math.max(...regions.map((r) => r.x + r.w)) - x;
  const h = Math.max(...regions.map((r) => r.y + r.h)) - y;
  const area = regions.reduce((s, r) => s + r.w * r.h, 0);
  return area === w * h ? { x, y, w, h } : null;
}

// size 칸을 n 조각으로 (앞쪽 조각이 나머지를 하나씩 더 가짐)
export function splitSizes(size, n) {
  const base = Math.floor(size / n);
  return Array.from({ length: n }, (_, i) => base + (i < size % n ? 1 : 0));
}

export function uniqueId(root, base) {
  const ids = new Set(flatten(root).map((e) => e.region.id));
  let id = base.slice(0, 36);
  for (let k = 2; ids.has(id); k++) id = `${base.slice(0, 33)}-${k}`;
  return id;
}

// 화면을 옮기는 메뉴·탭만 든 칸인지 (이름과 자리로 — 코드가 생기기 전, 배치를 잡을 때 쓴다).
//  - 옆 메뉴: 왼쪽·오른쪽에 세로로 긴 좁은 칸 (폭이 전체의 1/3 이하, 높이가 60% 이상)
//  - 탭 줄: 폭 전체를 차지하는 낮은 칸 (높이가 전체의 1/6 이하)
// 이름: id 가 -menu·-nav·-tabs·-tabbar·-sidebar 로 끝나거나 제목에 "메뉴"·"탭"이 있음
export function isNavRegion(r, grid) {
  const cols = grid?.cols || 12;
  const rows = grid?.rows || 12;
  const named = /(^|-)(menu|nav|tabs?|tabbar|sidebar)$/i.test(String(r?.id || '')) || /메뉴|탭/.test(String(r?.title || ''));
  if (!named || isContainer(r)) return false;
  const side = r.w <= cols / 3 && r.h >= rows * 0.6;
  const strip = r.w >= cols && r.h <= Math.max(1, Math.round(rows / 6));
  return side || strip;
}

// 휴대폰 배치: 영역을 한 줄(가로 꽉 차게)로 위에서 아래로 쌓는다.
// order 가 있으면 그 순서(AI 가 정한 휴대폰 순서), 없으면 데스크톱의 위→아래, 왼쪽→오른쪽 순서.
// 높이는 데스크톱 높이를 2~6칸으로 눌러 담는다 (스크롤 페이지, 칸 하나 48px).
// grid(데스크톱 격자)를 주면 메뉴·탭만 든 칸은 한 줄(내용 높이)로: 컴퓨터에서 세로로 긴 왼쪽 메뉴가 휴대폰에서 6줄을 차지해
// 메뉴 한 줄 밑이 270px 쯤 비던 일 (2026-12-22 대여 장부)
export function stackBreakpoint(regions, { order = [], gap = 8, skip = [], grid = null } = {}) {
  const list = sorted((regions || []).filter((r) => !skip.includes(r.id)));
  const rank = new Map((order || []).map((id, i) => [String(id), i]));
  list.sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 999) - (rank.has(b.id) ? rank.get(b.id) : 999));
  let y = 0;
  const out = {};
  for (const r of list) {
    const h = grid && isNavRegion(r, grid) ? 1 : Math.max(2, Math.min(Number(r.h) || 2, 6));
    out[r.id] = { x: 0, y, w: 12, h };
    y += h;
  }
  return { grid: { cols: 12, rows: Math.max(y, 1), gap, fill: false, rowHeight: 48 }, regions: out };
}

// 쌓는 배치(스크롤 페이지: fill 이 아님)에서 통째로 빈 줄을 없앤다: 칸을 줄이거나 옮긴 자리에 빈 줄이 남아
// 만든 앱에 빈 띠가 생기고, 아래 칸을 하나하나 끌어 올려야 했다. 화면 채우기(fill) 배치는 빈 줄도 비율이라 건드리지 않는다.
// bp: { grid, regions: { id: {x,y,w,h} } 또는 [{ id,x,y,w,h }] } — 새 것을 돌려준다 (바뀐 것이 없으면 같은 모양 그대로)
// skip: 자리를 차지하지 않는 칸(대화상자만 든 칸)의 id — 이 칸만 있는 줄은 빈 줄로 보고, 이 칸의 좌표는 그대로 둔다
// keepTail: 맨 아래에 남겨 둔 빈 줄은 그대로 둔다 (📐 레이아웃에서 칸을 늘리거나 옮겨 올 자리 — 만들 때는 이것도 없앤다)
export function compactRows(bp, { skip = [], keepTail = false } = {}) {
  if (!bp?.grid || bp.grid.fill || !bp.regions) return bp;
  const isList = Array.isArray(bp.regions);
  const items = isList ? bp.regions.map((r) => ({ ...r })) : Object.entries(bp.regions).map(([id, p]) => ({ id, ...p }));
  const live = items.filter((r) => !skip.includes(r.id));
  if (!live.length) return bp;
  const bottom = Math.max(...live.map((r) => r.y + r.h));
  const used = new Array(Math.max(bottom, 0)).fill(false);
  for (const r of live) for (let y = Math.max(0, r.y); y < r.y + r.h; y++) used[y] = true;
  // shift[y] = y 줄 위에 있는 빈 줄 수
  const shift = [];
  let empty = 0;
  for (let y = 0; y < used.length; y++) { shift[y] = empty; if (!used[y]) empty++; }
  for (const r of live) r.y -= shift[Math.max(0, r.y)] || 0;
  const tail = keepTail ? Math.max(0, (Number(bp.grid.rows) || 0) - bottom) : 0;
  const rows = Math.max(1, bottom - empty + tail);
  const regions = isList ? items : Object.fromEntries(items.map(({ id, ...p }) => [id, p]));
  return { ...bp, grid: { ...bp.grid, rows }, regions };
}

// 쌓는 배치에서 칸 높이 바꾸기: 폭을 다 쓰는 칸이면 그 아래 칸들이 함께 밀리거나 당겨진다 (겹치거나 빈 줄이 남지 않게).
// container: { grid, regions: [{ id,x,y,w,h }] } 를 그 자리에서 고친다. 못 하는 경우(채우기 배치·옆에 다른 칸이 있음)는 false
export function resizeInStack(container, id, h) {
  const g = container?.grid;
  const r = (container?.regions || []).find((x) => x.id === id);
  const next = Math.max(1, Math.round(Number(h) || 0));
  if (!g || g.fill || !r || r.x !== 0 || r.w < (g.cols || 12) || next === r.h) return false;
  const oldBottom = r.y + r.h;
  const delta = next - r.h;
  r.h = next;
  for (const o of container.regions) if (o !== r && o.y >= oldBottom) o.y += delta;
  g.rows = Math.max(1, ...container.regions.map((o) => o.y + o.h));
  return true;
}

// 화면 크기별 배치(태블릿·휴대폰)를 가진 곳: 여러 화면 앱은 화면마다, 한 화면 앱은 앱(layout) 자신
export function breakpointHost(layout, screenId) {
  if (Array.isArray(layout?.screens) && layout.screens.length) return activeScreenOf(layout, screenId);
  return layout;
}
