// ↩ 되돌리기 창이 쓰는 순수 함수 (화면 없이도 돌아감 — 시험: test/novice-flow-fixes.test.js)
//  되돌릴 지점(스냅샷) 목록을 사람이 읽는 차례·이름으로 바꾸고, 되돌리면 달라지는 것을 쉬운 말 줄로 만든다.

const REDO_RE = /^되돌리기 전 자동 저장/;
// 한 번의 일이 되돌릴 지점을 둘 남기는 곳이 있다 (계획 실행 전 → 0.1초 뒤 화면 재구성 전). 사람에게는 하나로 보여 준다
const SAME_WORK_MS = 5000;
const INNER_RE = /^(화면 재구성 전|워크플로우 레이아웃 추천 반영 전|레이아웃 재배치 전|레이아웃 되돌리기 전)/;

// 되돌릴 지점의 이름을 화면 글로: 코딩·내부 용어를 쉬운 말로 바꾼다 (모르는 이름은 그대로)
export function undoPointText(label) {
  const s = String(label || '').trim();
  const rules = [
    [/^계획 실행 전:\s*/, 'AI 가 고치기 전 — '],
    [/^(원클릭 자동 제작 전 백업|앱 제작 전 자동 백업)$/, 'AI 가 앱을 만들기 전'],
    [/^이어서 제작 전 백업$/, 'AI 가 이어서 만들기 전'],
    [/^워크플로우 레이아웃 추천 반영 전$/, '추천받은 칸 배치를 넣기 전'],
    [/^화면 재구성 전$/, '화면과 칸을 다시 짜기 전'],
    [/^레이아웃 재배치 전$/, '칸 배치를 다시 하기 전'],
    [/^레이아웃 되돌리기 전$/, '칸 배치를 되돌리기 전'],
    [/^프로젝트 초기화 전$/, '앱을 비우기 전'],
    [/^페이지 병합 전/, '화면 합치기 전'],
    [/^검증 세션 자동 수정 전.*$/, '점검이 스스로 고치기 전'],
    [/^기능 이동 전/, '기능 옮기기 전'],
    [/^직접 저장$/, '직접 저장해 둔 때'],
  ];
  for (const [re, to] of rules) if (re.test(s)) return s.replace(re, to);
  return s;
}

// "되돌리기 전 자동 저장 (→ 그때 고른 지점)" → 사람이 읽는 이름. 맨 위(방금 한 되돌리기)는 창이 "↪ 되돌리기 취소"로 따로 보여 준다
export function redoPointText(label) {
  const inner = String(label || '').replace(REDO_RE, '').replace(/^\s*\(→\s*/, '').replace(/\)\s*$/, '').trim();
  if (!inner) return '↩ 되돌리기를 누르기 직전';
  if (REDO_RE.test(inner)) return '↪ 되돌리기 취소를 누르기 직전';
  return `↩ 되돌리기를 누르기 직전 (그때 고른 것: ${undoPointText(inner)})`;
}

// 스냅샷 목록(새것부터) → 화면에 보일 되돌릴 지점. 같은 일로 생긴 것은 가장 앞선 상태 하나로 묶는다
export function undoPoints(list) {
  const out = [];
  for (const m of [...(list || [])].sort((a, b) => String(b.id).localeCompare(String(a.id)))) {
    const redo = REDO_RE.test(m.label || '');
    const last = out.at(-1);
    const near = last && !last.redo && !redo && Math.abs(new Date(last.createdAt) - new Date(m.createdAt)) < SAME_WORK_MS;
    if (near) {
      // 더 앞선 상태로 돌아가야 그 일이 통째로 취소된다. 이름은 사람이 시킨 일 쪽을 쓴다
      const label = INNER_RE.test(m.label || '') ? last.label : m.label;
      Object.assign(last, { id: m.id, createdAt: m.createdAt, label });
      continue;
    }
    out.push({ id: m.id, label: m.label || '', createdAt: m.createdAt, redo, auto: Boolean(m.auto) });
  }
  return out;
}

const hm = (d) => new Date(d).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
export function agoText(d, now = Date.now()) {
  const min = Math.max(0, Math.round((now - new Date(d).getTime()) / 60000));
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
  return `${Math.floor(min / 60 / 24)}일 전`;
}
export const whenText = (d) => {
  const t = new Date(d);
  const today = new Date().toDateString() === t.toDateString();
  return `${today ? '' : `${t.getMonth() + 1}월 ${t.getDate()}일 `}${hm(t)} · ${agoText(t)}`;
};
const some = (names, n = 4) => `${names.slice(0, n).join(', ')}${names.length > n ? ` 외 ${names.length - n}개` : ''}`;

// 되돌리면 달라지는 것 → 쉬운 말 줄들 (서버의 diff 답)
export function diffLines(d) {
  if (!d) return [];
  const lines = [];
  if (d.screensGone?.length) lines.push({ warn: true, text: `화면 ${d.screensGone.length}개가 사라져요: ${some(d.screensGone)}` });
  if (d.gone?.length) lines.push({ warn: true, text: `칸 ${d.gone.length}개가 사라져요: ${some(d.gone)}` });
  if (d.screensBack?.length) lines.push({ text: `지웠던 화면이 다시 생겨요: ${some(d.screensBack)}` });
  if (d.back?.length) lines.push({ text: `지웠던 칸 ${d.back.length}개가 다시 생겨요: ${some(d.back)}` });
  if (d.changed?.length) lines.push({ text: `칸 ${d.changed.length}개의 내용이 그때로 돌아가요: ${some(d.changed)}` });
  if (d.layout) lines.push({ text: '칸 배치와 화면 구성이 그때로 돌아가요' });
  if (d.about || d.sheet) lines.push({ text: `${[d.about ? '앱 이름·설명' : '', d.sheet ? '길잡이 요청서' : ''].filter(Boolean).join('과 ')}${d.sheet ? '가' : '이'} 그때로 돌아가요` });
  if (d.skills) lines.push({ text: '켜 둔 기능이 그때로 돌아가요' });
  if (d.memo) lines.push({ text: 'AI 가 기억해 둔 규칙(결정 메모)이 그때로 돌아가요' });
  if (d.shared) lines.push({ text: '앱 전체에 쓰는 모양·공통 설정이 그때로 돌아가요' });
  if (!lines.length && d.other) lines.push({ text: '요청 글·점검 기록 같은 작은 것만 그때로 돌아가요' });
  return lines;
}
