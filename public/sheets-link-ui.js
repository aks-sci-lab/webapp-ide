// 🟩 구글 시트 주소를 앱에 넣는 칸 (💾 내보내기 창·📲 나눠 주기 창 안에 펼쳐지는 카드 — 새 창을 띄우지 않는다)
//
// 왜: 길잡이·대화로 "구글 시트로 모으기"를 넣은 앱에 시트 주소를 넣는 곳이 🧩 기능 창 깊숙이 하나뿐이라,
// 주소 없이 나눠 준 앱에서 학생이 눌러도 "선생님이 ⚙ 시트 연결을 먼저…"만 나왔다. 앱 안의 ⚙ 시트 연결은 그 기기에만 저장된다.
// (2026-12-23 수업 현장 검증) 그래서 나눠 주기 직전 화면에서 "주소가 아직 없어요"를 알리고 그 자리에서 넣게 한다.
// 주소는 기능 설정(PUT /api/skills 의 options.sheetsScript)에 저장되고, 그 뒤 만든 파일에 들어간다.
import { api, esc, toast } from './ui-core.js';
import { SHEETS_SCRIPT } from './skills-more.js';
import { shortLink } from './sheets-link.js';

export const SHEETS_STEPS = [
  '<b>구글 시트</b>를 새로 만들어요 (주소 창에 <span class="mono">sheets.new</span>). 수업용으로 따로 하나 만드는 것이 좋아요.',
  '시트 메뉴 <b>확장 프로그램 → Apps Script</b> 를 열고, 들어 있던 글을 지운 뒤 아래 <b>코드를 붙여 넣고</b> 저장(💾)해요.',
  '오른쪽 위 <b>배포 → 새 배포</b> → 유형 <b>웹 앱</b> · 실행 <b>나</b> · 액세스 권한 <b>모든 사용자</b> → <b>배포</b>. 처음에는 구글이 권한을 물어요(내 계정 → 허용).',
  '나온 <b>웹 앱 URL</b>(<span class="mono">https://script.google.com/macros/s/…/exec</span>)을 복사해 아래 칸에 붙여 넣어요.',
];
const CARE = '주소는 앱 파일 안에 들어가요. 앱을 받은 사람(주소를 아는 사람)은 그 시트에 줄을 보태고 시트 내용을 읽을 수 있으니, 수업용 시트를 따로 쓰고 주민번호·연락처 같은 자료는 모으지 마세요.';

// 계획·나눠 주기 결과 줄: 요청 글에 적힌 주소를 설정에 넣었을 때 (서버 linkSheetsFromText 가 준 { script, sheet, on })
export function sheetsLinkedLine(r) {
  const what = [r?.script && '저장할 주소', r?.sheet && '불러올 시트 주소'].filter(Boolean).join('·') || '주소';
  return r?.on
    ? `🟩 적어 주신 구글 시트 ${what}를 앱에 넣어 두었어요. 학생 기기에서 따로 넣지 않아도 돼요 (💾 저장·내보내기 창에서 보고 바꿀 수 있어요).`
    : `🟩 적어 주신 구글 시트 ${what}를 설정에 넣어 두었어요. 🟩 구글 시트 기능을 쓰는 칸이 생기면 그 주소로 보내요.`;
}

// 이 앱의 시트 설정: { on(시트 기능 켬), script(저장 주소), sheet(불러올 주소) }
export async function sheetsLinkState() {
  const s = await api('GET', '/api/skills');
  return { on: (s.enabled || []).includes('sheets'), script: s.options?.sheetsScript || '', sheet: s.options?.sheetsUrl || '' };
}

// 카드 글 (시트 기능을 쓰지 않는 앱이면 '')
export function sheetsNoteHtml(st, { open = false } = {}) {
  if (!st?.on) return '';
  const form = `<ol class="share-steps">${SHEETS_STEPS.map((t) => `<li>${t}</li>`).join('')}</ol>
      <div class="sheets-note-row"><button type="button" class="btn small" data-sheets-copy>📋 Apps Script 코드 복사</button><span class="muted small-note" data-sheets-copied></span></div>
      <label class="sheets-note-in">웹 앱 URL 붙여 넣기
        <input type="url" data-sheets-script autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(st.script)}">
      </label>
      <div class="sheets-note-row"><button type="button" class="btn small primary" data-sheets-save>앱에 넣기</button>${st.script ? '<button type="button" class="btn small ghost" data-sheets-clear>주소 빼기</button>' : ''}<span class="small-note" data-sheets-msg></span></div>
      <p class="muted small-note">${CARE}</p>`;
  if (st.script) {
    return `<div class="sheets-note ok"><details${open ? ' open' : ''}><summary>🟩 구글 시트 주소가 앱에 들어 있어요 <span class="mono muted">${esc(shortLink(st.script))}</span> · 바꾸기</summary>${form}</details></div>`;
  }
  return `<div class="sheets-note need"><p>🟩 <b>이 앱은 구글 시트로 모으게 돼 있는데, 시트 주소가 아직 앱에 없어요.</b>
      지금 넣어 두면 학생 기기에서 따로 넣지 않아도 돼요. 넣지 않고 나눠 주면 학생이 눌러도 시트로 가지 않아요
      (선생님 컴퓨터의 🧑‍🏫 교실 모드로만 모을 거라면 그대로 두어도 됩니다).</p>
    <details${open ? ' open' : ''}><summary>🟩 시트 주소 넣기 <span class="muted">(처음이면 5분쯤)</span></summary>${form}</details></div>`;
}

// box 안에 카드를 그리고 단추를 잇는다. 저장하면 onSaved(새 상태)
export async function mountSheetsNote(box, { onSaved, open = false } = {}) {
  if (!box) return null;
  let st;
  try { st = await sheetsLinkState(); } catch { return null; }
  const draw = (keepOpen) => {
    box.innerHTML = sheetsNoteHtml(st, { open: keepOpen });
    box.hidden = !box.innerHTML;
    const q = (sel) => box.querySelector(sel);
    q('[data-sheets-copy]')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(SHEETS_SCRIPT); q('[data-sheets-copied]').textContent = '복사했어요 — Apps Script 창에 붙여 넣으세요'; }
      catch { q('[data-sheets-copied]').textContent = '복사하지 못했어요. 🧩 기능 넣고 빼기 → 구글 시트에서 코드를 볼 수 있어요.'; }
    });
    const save = async (value) => {
      const msg = q('[data-sheets-msg]');
      const v = String(value || '').trim();
      try {
        const r = await api('PUT', '/api/skills', { options: { sheetsScript: v } });
        const saved = r.options?.sheetsScript || '';
        if (v && saved !== v) { msg.innerHTML = '<span class="err">웹 앱 URL 이 아니에요. <span class="mono">https://script.google.com/macros/s/…/exec</span> 모양이어야 해요 (끝이 /exec).</span>'; return; }
        st = { ...st, script: saved };
        toast(saved ? '🟩 시트 주소를 앱에 넣었어요. 지금부터 만드는 파일에 들어가요' : '🟩 시트 주소를 뺐어요');
        draw(false);
        onSaved?.(st);
      } catch (e) { msg.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
    };
    q('[data-sheets-save]')?.addEventListener('click', () => save(q('[data-sheets-script]').value));
    q('[data-sheets-script]')?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); save(ev.currentTarget.value); } });
    q('[data-sheets-clear]')?.addEventListener('click', () => save(''));
  };
  draw(open);
  return st;
}
