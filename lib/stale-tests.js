// 고친 영역에서 사라진 요소를 찾는 옛 동작 테스트 정리.
// 사용자가 "이 버튼 지워 줘" 해서 AI 가 지웠는데, 예전에 만든 테스트가 그 버튼(#id)을 계속 찾으면
// 점검에 "문제 1건"이 계속 뜬다 (계획 없는 초보 시뮬레이션, 2026-12-09). 영역을 저장할 때 그런 테스트를 뺀다.
const ID_ATTR = /\bid\s*=\s*["']([^"']+)["']/g;

export const idsIn = (html) => new Set([...String(html || '').matchAll(ID_ATTR)].map((m) => m[1]));

// 선택자 안의 #id 들 (CSS 이스케이프 없는 보통 id 만)
export const selectorIds = (sel) => [...String(sel || '').matchAll(/#([A-Za-z_][\w-]*)/g)].map((m) => m[1]);

// oldHtml 에 있었고 newHtml 과 앱의 다른 곳(otherHtml) 어디에도 없는 id 를 찾는 테스트를 뺀다.
export function pruneStaleTests(tests, { oldHtml, newHtml, otherHtml = '' }) {
  const before = idsIn(oldHtml);
  const now = new Set([...idsIn(newHtml), ...idsIn(otherHtml)]);
  // 다른 곳 JS 가 만드는 요소일 수도 있으니 글 어딘가에 이름이 남아 있으면 지우지 않는다
  const gone = new Set([...before].filter((id) => !now.has(id) && !String(newHtml).includes(id) && !String(otherHtml).includes(id)));
  if (!gone.size) return { keep: tests, removed: [] };
  const keep = [];
  const removed = [];
  for (const t of tests || []) {
    const hit = (t.steps || []).flatMap((s) => selectorIds(s.selector)).find((id) => gone.has(id));
    if (hit) removed.push({ name: t.name, id: hit });
    else keep.push(t);
  }
  return { keep, removed };
}
