// 📱 미리보기 크기: 휴대폰·태블릿·전자칠판(1920×1080) 크기로 바로 보기 (배치는 바꾸지 않고 보기만 바꿈)
// 예전에는 휴대폰 크기 보기가 📐 레이아웃(전문가용 화면) 안에만 있고 전자칠판 크기는 없어서, 칠판에서 글이 잘리는 것을
// 내보낸 파일을 칠판에 띄운 뒤에야 알았다 (2026-12-14 센서 수업 5개 시뮬레이션).
// 전자칠판은 1920×1080 으로 그린 뒤 미리보기 칸에 맞게 줄여 보여 준다 (앱 안에서는 진짜 1920 폭으로 보임).

export const PREVIEW_SIZES = [
  { id: 'fit', label: '💻 그대로', title: '이 창 크기 그대로 보기' },
  { id: 'phone', label: '📱 휴대폰', title: '휴대폰 세로 화면 폭(390)으로 보기', w: 390 },
  { id: 'tablet', label: '📟 태블릿', title: '태블릿 폭(820)으로 보기', w: 820 },
  { id: 'board', label: '📺 전자칠판', title: '전자칠판·TV 크기(1920×1080)로 줄여 보기', w: 1920, h: 1080 },
];

let current = 'fit';
let els = null;

export const previewSizeActive = () => current !== 'fit';
export const previewSize = () => current;

// 칸 폭에 맞춰 얼마나 줄일지 (1 보다 크게 키우지는 않는다)
export function fitScale(size, availW, availH) {
  if (!size?.w) return 1;
  const sw = availW > 0 ? availW / size.w : 1;
  const sh = size.h && availH > 0 ? availH / size.h : 1;
  return Math.max(0.1, Math.min(1, sw, sh));
}

function apply() {
  if (!els) return;
  const { frame, col, seg } = els;
  const s = PREVIEW_SIZES.find((x) => x.id === current) || PREVIEW_SIZES[0];
  seg.querySelectorAll('[data-pv-size]').forEach((b) => {
    b.classList.toggle('on', b.dataset.pvSize === current);
    b.setAttribute('aria-pressed', String(b.dataset.pvSize === current));
  });
  col.classList.toggle('pv-sized', Boolean(s.w));
  col.dataset.pvSize = current;
  Object.assign(frame.style, { width: '', height: '', flex: '', transform: '', transformOrigin: '', margin: '', marginBottom: '', marginRight: '' });
  if (!s.w) return;
  if (!s.h) {
    // 휴대폰·태블릿: 그 폭으로, 높이는 칸 가득
    Object.assign(frame.style, { width: `${s.w}px`, margin: '0 auto' });
    return;
  }
  // 전자칠판: 진짜 크기로 그리고 칸에 맞게 줄인다. 줄어든 만큼 빈자리가 남지 않게 바깥 여백을 당긴다
  const scale = fitScale(s, col.clientWidth - 12, col.clientHeight - 12);
  Object.assign(frame.style, {
    width: `${s.w}px`, height: `${s.h}px`, flex: '0 0 auto',
    transform: scale < 1 ? `scale(${scale})` : '', transformOrigin: 'top left',
    marginBottom: scale < 1 ? `${-s.h * (1 - scale)}px` : '', marginRight: scale < 1 ? `${-s.w * (1 - scale)}px` : '',
  });
}

// bar: 크기 단추를 붙일 줄 · frame: 미리보기 iframe · col: iframe 을 감싼 칸
export function initPreviewSize({ bar, frame, col, before = null, onChange = null }) {
  if (!bar || !frame || !col) return;
  const seg = document.createElement('span');
  seg.className = 'pv-size-seg';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', '미리보기 크기');
  seg.innerHTML = PREVIEW_SIZES.map((s) => `<button type="button" class="pv-size-btn" data-pv-size="${s.id}" title="${s.title}">${s.label}</button>`).join('');
  bar.insertBefore(seg, before && before.parentElement === bar ? before : null);
  els = { frame, col, seg };
  seg.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pv-size]');
    if (!b) return;
    current = b.dataset.pvSize;
    apply();
    onChange?.(current);
  });
  // 창 크기가 바뀌면 칠판 줄임 비율을 다시
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (current === 'board') apply(); }).observe(col);
  apply();
}

// 다른 곳(📐 레이아웃의 기기 단추)이 미리보기 폭을 바꾼 뒤 다시 맞출 때
export function reapplyPreviewSize() {
  if (previewSizeActive()) apply();
}

// 📱💻 지금 화면이 쓰는 기기(screen-devices.js)를 단추에 표시: 그 화면이 쓰지 않는 기기 크기는 흐리게 (눌러 볼 수는 있음)
const SIZE_DEVICE = { phone: 'phone', tablet: 'tablet', board: 'board' };
export function markPreviewSizes(devices = []) {
  if (!els) return;
  const set = new Set(Array.isArray(devices) ? devices : []);
  els.seg.querySelectorAll('[data-pv-size]').forEach((b) => {
    const dev = SIZE_DEVICE[b.dataset.pvSize];
    const off = Boolean(dev && set.size && !set.has(dev));
    const base = PREVIEW_SIZES.find((x) => x.id === b.dataset.pvSize)?.title || '';
    b.classList.toggle('sd-unused', off);
    b.title = off ? `${base} — 이 화면은 이 기기에서 쓰지 않아요` : base;
  });
}
