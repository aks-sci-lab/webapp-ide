// 통합 수정창 스마트 라우터: 사용자의 한 줄 요청이 질문/상담인지, 레이아웃 조정인지, 요소 수정인지, 기능 추가/수정인지 자동 판별

const LAYOUT_RE = /배치|레이아웃|사이드바|넓게|좁게|넓히|좁히|키워|줄여|크기|위치|옮겨|왼쪽|오른쪽|상단|하단|위쪽|아래쪽|높이|너비|칸|그리드|나눠|합쳐|자리/;
const FEATURE_RE = /기능|버튼|추가|삭제|팝업|모달|검색|저장|채점|세특|로그인|만들|표를|표로|파일|불러|내려받|점수|모아|모으|계산|감점|평가|보여\s*주|넣어/;
const STYLE_ONLY_RE = /색|컬러|글꼴|폰트|배경|테두리|둥글|여백|패딩|간격/;
const QUESTION_RE = /[?？]\s*$|^(?:왜|어떻게|뭐|무엇|어디|언제|누가|혹시)\b|(?:알려\s*줘|설명해\s*줘|설명해|가능해|가능한가|될까|할까|어때|어떨까|좋을까|추천해|추천|비교해|차이|상태야|맞아|인가요|할까요|되나요|있나요|없나요|궁금|방법|어느\s*게)/;
const DIRECT_EDIT_RE = /(?:바꿔|고쳐|수정해|추가해|삭제해|지워|넣어|빼줘|만들어|적용해|변경해|키워|줄여|옮겨)\s*(?:줘|주세요|라)?$/;

// 🎯 찍은 곳이 있어도 "모든 칸·앱 전체"처럼 여러 곳을 말하면 찍은 곳 하나만 고치지 않는다
// (2026-12-15 MCP 전체 검사: 찍어 둔 단추가 남은 채 "모든 칸의 버튼을 더 둥글게"를 보내자 그 칸 하나만 고치고 "한 곳만 바꾸는 일"이라고 했다).
// 찍은 곳의 글("전체 보기" 단추 등)은 빼고 본다
const ALL_PLACES_RE = /모든|전체|전부|칸마다|화면마다|곳곳|다른\s*칸(?:도|들)/;
export function saysAllPlaces(text, pickedText = '') {
  let s = String(text || '');
  const picked = String(pickedText || '').trim();
  if (picked) s = s.split(picked).join(' ');
  return ALL_PLACES_RE.test(s);
}

// 고른 보내기 방식(💬 질문만 · ✨ 바로 수정)과 적은 글이 어긋나는지.
// 방식 단추는 한 번 누르면 그대로 남아서, "질문만"인 줄 모르고 "만들어 줘"를 보내면 아무것도 바뀌지 않았다 (2026-12-22 진짜 AI 검증).
// 돌려주는 것: 'edit-in-question'(질문만인데 고쳐 달라는 말) | 'question-in-edit'(바로 수정인데 묻는 말) | ''
const ASKS_TO_DO_RE = /(?:줘|줘요|주세요|주라|해라)$/; // 시키는 말 끝: "크게 해줘", "넣어 주세요"
const TELL_ME_RE = /(?:알려|설명해|가르쳐|말해|추천해|비교해)\s*(?:줘|줘요|주세요|주라)?$/; // 끝이 "줘"여도 묻는 말: "어떻게 쓰는지 알려줘"
export function modeMismatch(text, mode = 'auto') {
  const s = String(text || '').trim().replace(/[.!~\s]+$/, '');
  if (!s || !['question', 'edit'].includes(mode)) return '';
  const tellMe = TELL_ME_RE.test(s);
  const asksToDo = !tellMe && (DIRECT_EDIT_RE.test(s) || ASKS_TO_DO_RE.test(s));
  if (mode === 'question') return asksToDo ? 'edit-in-question' : '';
  return !asksToDo && (tellMe || QUESTION_RE.test(s)) ? 'question-in-edit' : '';
}

export function classifySmartRequest(text, { hasInspected = false, forceMode = 'auto', pickedText = '' } = {}) {
  const s = String(text || '').trim();
  if (!s) return { kind: 'empty', label: '' };
  if (forceMode === 'question') return { kind: 'question', label: 'AI 질문 · 진행방향 상담' };
  if (forceMode === 'auto' && QUESTION_RE.test(s) && !DIRECT_EDIT_RE.test(s)) {
    return { kind: 'question', label: 'AI 질문 · 진행방향 상담' };
  }
  // droppedPick: 찍은 곳을 버리고 여러 곳을 함께 보는 길로 (부르는 쪽이 찍은 곳을 지우고 그렇게 알린다)
  const droppedPick = Boolean(hasInspected && saysAllPlaces(s, pickedText));
  if (hasInspected && !droppedPick) return { kind: 'inspect', label: '선택한 요소 수정' };
  // "○○ 칸에 점수 표를 만들어 주세요"처럼 칸을 말해도 무엇을 만들거나 계산하는 요청은 기능 수정이다 (AI 가 준 보기의 긴 지시도)
  if (LAYOUT_RE.test(s) && !STYLE_ONLY_RE.test(s) && !FEATURE_RE.test(s) && s.length <= 120) {
    return { kind: 'layout', label: '화면 배치 자동 조정', ...(droppedPick ? { droppedPick } : {}) };
  }
  return { kind: 'feature', label: '전체 기능·화면 자동 수정', ...(droppedPick ? { droppedPick } : {}) };
}
