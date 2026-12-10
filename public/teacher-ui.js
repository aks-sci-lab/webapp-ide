// 🧑‍🏫 선생님 모드 (편집기 쪽): 화면 목록에서 화면을 "선생님 화면"으로 표시하거나 "학생 화면"으로 되돌린다.
// 선생님 화면은 만든 앱에서 학생에게 숨겨지고(선생님 숫자로 잠금), 화면 크기 점검은 전자칠판·컴퓨터 크기로만 한다.
// 표시는 layout.screens[].audience === 'teacher' (없으면 모두가 보는 화면).
import { esc, api, askTeacherPin, toast } from './ui-core.js';

// 선생님 화면을 처음 표시했을 때 바로 잠금 숫자를 정하게 하고, 화면 줄의 🔑 로 나중에 바꾼다
export async function setTeacherPin({ onlyIfMissing = false } = {}) {
  try {
    const st = await api('GET', '/api/teacher-lock');
    if (onlyIfMissing && (st.set || !st.needed)) return;
    const pin = await askTeacherPin({ change: st.set });
    if (pin === null) { if (!st.set) toast('잠금 숫자는 내보낼 때 다시 여쭤볼게요'); return; }
    await api('POST', '/api/teacher-lock', { pin });
    toast('🧑‍🏫 선생님 화면 잠금 숫자를 정했어요. 다음에 내보내는 앱부터 이 숫자로 열려요');
  } catch (e) { toast(e.message, true); }
}
export const pinButtonHtml = (screens) => (screens.some((s) => s.audience === 'teacher') ? '<button type="button" class="sc-aud" data-teacher-pin title="선생님 화면 잠금 숫자 정하기·바꾸기">🔑 잠금 숫자</button>' : '');

export const isTeacherScreen = (sc) => sc?.audience === 'teacher';

// 화면 목록 한 줄의 앞 그림: 선생님 화면이면 🧑‍🏫
export const screenIcon = (sc, depth = 0) => (isTeacherScreen(sc) ? '🧑‍🏫' : depth > 0 ? '↳' : '📄');

// 화면 목록 한 줄에 붙는 단추 (화면이 2개 이상일 때만)
export function audienceButtonHtml(sc) {
  const on = isTeacherScreen(sc);
  return `<button type="button" class="sc-aud ${on ? 'on' : ''}" data-audience-screen="${esc(sc.id)}" aria-pressed="${on}" title="${on
    ? '지금: 선생님 화면 (학생에게는 숨겨요). 누르면 학생 화면으로 되돌려요'
    : '누르면 선생님 화면으로 표시해요 (학생에게는 숨기고, 전자칠판 크기로 점검해요)'}">${on ? '🧑‍🏫 선생님' : '🧑‍🏫'}</button>`;
}

// 표시를 바꾸고 알림 글을 돌려준다. 모든 화면을 선생님 화면으로 만들 수는 없다 (학생이 볼 화면이 하나는 있어야 함)
export function toggleAudience(screens, id) {
  const sc = screens.find((s) => s.id === id);
  if (!sc) return '';
  const name = sc.title || sc.id;
  if (isTeacherScreen(sc)) {
    delete sc.audience;
    return `"${name}" 화면을 학생 화면으로 되돌렸어요. 이제 누구나 볼 수 있어요`;
  }
  if (!screens.some((s) => s !== sc && !isTeacherScreen(s))) return '학생이 볼 화면이 하나는 있어야 해요. 다른 화면을 먼저 학생 화면으로 되돌려 주세요';
  sc.audience = 'teacher';
  return `"${name}" 화면을 🧑‍🏫 선생님 화면으로 표시했어요. 만든 앱에서 학생에게는 숨겨지고, 선생님은 🧑‍🏫 단추를 눌러 숫자 4개로 열어요. 점검은 전자칠판 크기로 해요`;
}
