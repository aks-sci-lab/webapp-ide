// ⚙ 설정(AI 연결) 창의 안내 글 두 가지 (순수 함수 — 화면은 editor.js 의 설정 창이 그린다)
//  - 맨 위 띠: 처음 켠 컴퓨터에서 "아직 연결된 AI 가 없어요". 예전에는 AI 를 고르고 [시험]까지 끝나도 [저장] 전까지 그 글 그대로였다
//    → 고른 것에 따라 "다음에 할 일"로 바뀌고, 준비가 끝나면 [저장]을 눌러야 연결된다고 알려 준다.
//  - 구독 AI 줄의 표시: 예전에는 고르기만 해도(저장 전·로그인 전에도) "✓ 사용 중"이라고 나왔다
//    → 정말 저장되어 쓰이고 있을 때만 "✓ 사용 중", 그 밖에는 무엇이 남았는지.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// provider: 지금 창에서 고른 AI 제공자('' = 아직 안 고름) · web: 🌐 웹 버전 · cli: 고른 구독 AI { label, installed, loggedIn } (설치판에서만 앎)
// → { ok, html }  ok: 준비가 끝나 [저장]만 남았는가 (띠를 초록으로)
export function firstBand({ provider = '', web = false, cli = null } = {}) {
  if (!provider) {
    return {
      ok: false,
      html: `🔌 <b>아직 연결된 AI 가 없어요.</b> ${web
        ? 'Claude·ChatGPT·Gemini 구독이 있으면 <b>💻 내 컴퓨터의 구독 AI</b>를, AI 회사의 API 키가 있으면 그 회사를 골라 주세요. 다른 기기에 넣어 둔 키는 바로 아래 <b>📷 컴퓨터에서 받기</b>로 옮겨 올 수 있어요.'
        : '이 컴퓨터에 Claude Code·Gemini CLI 같은 구독 프로그램이 있으면 <b>💻 로컬 구독 CLI</b>를, AI 회사의 API 키가 있으면 그 회사를 골라 주세요.'}`,
    };
  }
  if (provider === 'cli') {
    if (web) return { ok: false, html: '💻 아래 순서대로 이 컴퓨터의 AI 와 연결한 뒤, 맨 아래 <b>[저장]</b>을 눌러 주세요. <b>저장해야 연결돼요.</b>' };
    if (cli?.installed && cli?.loggedIn) return { ok: true, html: `✅ <b>${esc(cli.label)}</b> 쓸 준비가 됐어요. 맨 아래 <b>[저장]</b>을 눌러 주세요. <b>저장해야 연결돼요.</b>` };
    const next = !cli ? '쓸 AI 를 고르고 <b>① 설치 → ② 로그인</b>' : !cli.installed ? `<b>${esc(cli.label)}</b>의 <b>① 설치</b>부터` : `<b>${esc(cli.label)}</b>의 <b>② 로그인</b>`;
    return { ok: false, html: `💻 아래에서 ${next}을 마친 뒤, 맨 아래 <b>[저장]</b>을 눌러 주세요.` };
  }
  return { ok: false, html: '🔑 아래에 키를 넣고 모델을 고른 뒤, 맨 아래 <b>[저장]</b>을 눌러 주세요. <b>저장해야 연결돼요.</b>' };
}

// 구독 AI 줄 이름 옆 표시 → { kind: 'badge' | 'note' | 'warn' | 'hint', text }
//  picked: 이 창에서 고른 줄인가 · inUse: 저장된 설정이 이미 이 AI 를 쓰고 있는가(그리고 창에서도 그대로 골라져 있는가)
export function cliPickNote({ picked = false, installed = false, loggedIn = false, inUse = false } = {}) {
  if (!picked) return { kind: 'hint', text: '눌러서 쓰기' };
  if (!installed) return { kind: 'warn', text: '골랐어요 — ① 설치부터 해 주세요' };
  if (!loggedIn) return { kind: 'warn', text: '골랐어요 — ② 로그인을 해야 쓸 수 있어요' };
  if (inUse) return { kind: 'badge', text: '✓ 사용 중' };
  return { kind: 'note', text: '골랐어요 — 맨 아래 [저장]을 누르면 이 AI 로 만들어요' };
}
