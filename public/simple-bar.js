// ⋯ 더 보기: 쉬운 모드 위쪽 막대를 [앱 고르기·＋ 새 앱] [📐 배치·👁 미리보기] [🎨 디자인] [✅ 점검] [💾 저장·내보내기] [⋯ 더 보기] 로 줄이고,
// 나머지 기능은 휴대폰처럼 아래에서 올라오는 시트에 그림 카드로 모은다. 카드는 원래 버튼을 대신 눌러 줄 뿐이라 기능 코드는 그대로.
// (처음 쓰는 사람 시뮬레이션 2026-12-09: 위쪽 버튼 17개라 어디서 시작할지 모름 / 제작기 기능 지도 F1·F3·F6)

export const MORE_GROUPS = [
  {
    title: '만들기 · 고치기',
    items: [
      { target: '#btnGuide', icon: '🧭', title: '길잡이', desc: '눌러서 고르며 새로 만들거나, 원하는 대로 됐는지 확인해요' },
      { target: '#btnAgent', icon: '🧠', title: '큰 AI 에게 통째로 맡기기', desc: '구독 AI 가 앱 전체를 보고 한꺼번에 고쳐요' },
      { target: '#btnFeatureMap', icon: '🗺', title: '기능 지도', desc: '기능이 어느 화면에 있는지 보고 눌러서 고쳐요' },
      { target: '#btnQuickUndo', icon: '↩', title: '되돌리기', desc: '바로 전 상태로 돌아가요' },
    ],
  },
  {
    title: '넣는 기능 · 점검',
    items: [
      { target: '#btnSkills', icon: '🧩', title: '기능 넣고 빼기', desc: '인쇄·저장·명단·타이머·블루투스·AI 채팅 같은 기능' },
      { target: '#btnFieldErrors', icon: '🐞', title: '쓰다 난 오류', desc: '저장한 앱을 쓰다 생긴 오류를 가져와 고쳐요' },
    ],
  },
  {
    title: '내 앱',
    items: [
      { target: '#btnShare', icon: '📲', title: '학생에게 나눠 주기', desc: 'https 주소와 QR 을 만들어 학생 휴대폰에서 열게 해요' },
      { target: '#btnClassMode', icon: '🧑‍🏫', title: '교실 모드 (수업 중)', desc: '학생 AI 질문을 이 컴퓨터가 대신 묻고, 모둠 결과·보고서를 받아요' },
      { target: '#btnProjectHub', icon: '🗂', title: '모든 앱 보기', desc: '만든 앱을 한눈에 보고 골라요' },
      { target: '#btnManageProject', icon: '✏️', title: '이 앱 관리', desc: '이름 바꾸기 · 복사 · 처음으로 · 지우기' },
    ],
  },
  {
    title: '설정',
    items: [
      { target: '#btnSettings', icon: '⚙️', title: 'AI 연결 · 설정', desc: '어떤 AI 를 쓸지 고르고 연결해요' },
      { target: '#btnProMode', icon: '🧪', title: '전문가 모드', desc: '코드·세부 도구가 모두 보여요 (다시 누르면 쉬운 모드)' },
    ],
  },
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function moreSheetHtml(groups = MORE_GROUPS, has = () => true) {
  return groups.map((g) => {
    const cards = g.items.filter((it) => has(it.target));
    if (!cards.length) return '';
    return `<section><h4>${esc(g.title)}</h4><div class="more-grid">${cards.map((it) => `
      <button type="button" class="more-card" data-more="${esc(it.target)}"><span class="more-ic">${it.icon}</span><b>${esc(it.title)}</b><span>${esc(it.desc)}</span></button>`).join('')}</div></section>`;
  }).join('');
}

function init() {
  const btn = document.querySelector('#btnMore');
  if (!btn || document.querySelector('#moreSheet')) return;
  const root = document.createElement('div');
  root.id = 'moreSheet';
  root.className = 'more-root';
  root.innerHTML = '<div class="more-scrim"></div><div class="more-sheet" role="dialog" aria-label="더 보기"><div class="more-grab"></div><div class="more-head"><b>무엇을 할까요?</b><button type="button" class="btn tiny ghost" data-more-close>닫기</button></div><div class="more-body"></div></div>';
  document.body.append(root);
  const body = root.querySelector('.more-body');
  const close = () => root.classList.remove('on');
  const open = () => {
    body.innerHTML = moreSheetHtml(MORE_GROUPS, (sel) => Boolean(document.querySelector(sel)));
    root.classList.add('on');
  };
  btn.addEventListener('click', () => (root.classList.contains('on') ? close() : open()));
  root.addEventListener('click', (ev) => {
    if (ev.target.closest('.more-scrim, [data-more-close]')) return close();
    const card = ev.target.closest('[data-more]');
    if (!card) return;
    close();
    const target = document.querySelector(card.dataset.more);
    setTimeout(() => target?.click(), 30);
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && root.classList.contains('on')) close(); });
  // 손잡이를 아래로 끌면 닫힘
  let y0 = null;
  root.querySelector('.more-grab').addEventListener('pointerdown', (ev) => { y0 = ev.clientY; });
  window.addEventListener('pointerup', (ev) => { if (y0 !== null && ev.clientY - y0 > 50) close(); y0 = null; });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
