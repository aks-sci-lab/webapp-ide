// ⋯ 더 보기: 쉬운 모드 위쪽 막대를 [앱 고르기·＋ 새 앱] [📐 배치·👁 미리보기] [🎨 디자인] [✅ 점검] [💾 저장·내보내기] [⋯ 더 보기] 로 줄이고,
// 나머지 기능은 화면 가운데 뜨는 창(제목 줄을 끌어 옮길 수 있음)에 그림 카드로 모은다. 카드는 원래 버튼을 대신 눌러 줄 뿐이라 기능 코드는 그대로.
// (처음 쓰는 사람 시뮬레이션 2026-12-09: 위쪽 버튼 17개라 어디서 시작할지 모름 / 제작기 기능 지도 F1·F3·F6)

import { movable, recenter } from './float-win.js';

export const MORE_GROUPS = [
  {
    title: '만들기 · 고치기',
    items: [
      { target: '#btnGuide', icon: '🧭', title: '길잡이', desc: '눌러서 고르며 새로 만들거나, 원하는 대로 됐는지 확인해요' },
      { target: '#btnAgent', icon: '🧠', title: '큰 AI 에게 통째로 맡기기', desc: '구독 AI 가 앱 전체를 보고 한꺼번에 고쳐요' },
      { target: '#btnFeatureMap', icon: '🗺', title: '기능 지도', desc: '기능이 어느 화면에 있는지 보고 눌러서 고쳐요' },
      { target: '#btnQuickUndo', icon: '↩', title: '되돌리기', desc: '한 일을 취소하고 그 전으로 돌아가요' },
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
      { target: '#btnShare', icon: '📲', title: '나눠 주기 (주소 · QR)', desc: 'https 주소와 QR 을 만들어 휴대폰에서 바로 열게 해요' },
      { target: '#btnClassMode', icon: '🧑‍🏫', title: '교실 모드 (수업 중)', desc: '학생 AI 질문을 이 컴퓨터가 대신 묻고, 모둠 결과·보고서를 받아요' },
      { target: '#btnProjectHub', icon: '🗂', title: '모든 앱 보기', desc: '만든 앱을 한눈에 보고 골라요 · 지운 앱 되살리기' },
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

// 휴대폰처럼 좁은 화면에서는 위 막대가 옆으로 밀려 꼭 쓰는 버튼(📐·👁·🎨·✅·💾·AI 상태)이 화면 밖에 숨는다.
// 그때만 시트 맨 위에 "위 막대에서 안 보이는 것"으로 모은다 (2026-12-15 MCP 전체 검사: 412px 휴대폰 화면)
export const BAR_ITEMS = [
  { target: '#viewSeg [data-view="design"]', icon: '📐', title: '레이아웃', desc: '칸 배치를 보고 옮기거나 나눠요' },
  { target: '#viewSeg [data-view="preview"]', icon: '👁', title: '미리보기', desc: '만든 앱을 눌러 보며 고쳐요' },
  { target: '#btnDesign', icon: '🎨', title: '디자인', desc: '색·글씨·모서리 분위기를 골라요' },
  { target: '#btnAiQaBot', icon: '✅', title: '점검', desc: 'AI 가 앱을 직접 눌러 보고 문제를 찾아 고쳐요' },
  { target: '#btnExport', icon: '💾', title: '저장·내보내기', desc: '앱을 파일 하나로 저장해요' },
  { target: '#quotaBadge', icon: '🤖', title: 'AI 연결 상태', desc: '눌러서 어떤 AI 를 쓰는지 보고 바꿔요' },
];
export const BAR_GROUP_TITLE = '위 막대에서 안 보이는 것';

// 💬 대화 AI 가 "↩ 되돌리기는 여기예요" 하며 주는 단추(선택지 action "open" — lib/chat-harness.js)가 여는 곳.
// 위 두 목록에 있는 단추만 대신 눌러 준다 (목록 밖 선택자는 누르지 않음, 이 판에 없는 기능은 열지 않음)
export const PLACE_TARGETS = [...BAR_ITEMS, ...MORE_GROUPS.flatMap((g) => g.items)].map((it) => it.target).filter((t) => t !== '#quotaBadge');
export function openPlace(target) {
  if (!PLACE_TARGETS.includes(target)) return false;
  const el = document.querySelector(target);
  if (!el || el.dataset.unavailable === '1') return false;
  el.click();
  return true;
}

// el 이 위 막대 안에서 옆으로 밀려 보이지 않는지 (숨김·지금 보고 있는 화면 단추는 빼고)
function clippedInBar(el, moreBtn) {
  const bar = el?.closest('.topbar');
  if (!bar || el.classList.contains('on') || el.hidden) return false;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const b = bar.getBoundingClientRect();
  const m = moreBtn?.getBoundingClientRect();
  const right = m && m.width ? Math.min(b.right, m.left) : b.right;
  return r.left < b.left - 1 || r.right > right + 1;
}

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
  root.innerHTML = '<div class="more-scrim"></div><div class="more-sheet" role="dialog" aria-label="더 보기"><div class="more-grab" title="끌어서 옮기기 · 두 번 누르면 가운데로"></div><div class="more-head"><b>무엇을 할까요?</b><button type="button" class="btn tiny ghost" data-more-close>닫기</button></div><div class="more-body"></div></div>';
  document.body.append(root);
  const body = root.querySelector('.more-body');
  const sheet = root.querySelector('.more-sheet');
  movable(sheet, '.more-grab, .more-head'); // 제목 줄을 끌어 옮기기
  const close = () => root.classList.remove('on');
  const open = () => {
    const hiddenBar = BAR_ITEMS.filter((it) => clippedInBar(document.querySelector(it.target), btn))
      .map((it) => (it.target === '#quotaBadge' ? { ...it, desc: document.querySelector(it.target).textContent.trim() || it.desc } : it));
    // 이 판에서 쓸 수 없는 기능(data-unavailable — 웹 버전의 🧠 통째로 맡기기)은 카드도 보이지 않는다
    body.innerHTML = moreSheetHtml([{ title: BAR_GROUP_TITLE, items: hiddenBar }, ...MORE_GROUPS], (sel) => { const el = document.querySelector(sel); return Boolean(el) && el.dataset.unavailable !== '1'; });
    recenter(sheet);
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
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
