// 🪟 가운데 뜬 창을 제목 줄로 끌어 옮기기 — 제작기 팝업과 만든 앱의 작은 창이 함께 쓰는 한 벌
// 주인 말 2026-12-16: "팝업창 아래서 위로 올라오게 하지 말고 가운데 띄우고 움직일 수 있게".
//
// - 창을 가운데 띄우는 것은 각 창의 CSS 가 합니다 (<dialog> 는 showModal() 로 열면 저절로 가운데).
//   이 파일은 "끌어 옮기기"만 맡습니다: 제목 줄(손잡이)을 누른 채 끌면 창이 따라오고,
//   제목 줄을 두 번 누르면(두 번 탭) 가운데로 돌아갑니다. 제목 줄 안의 단추·입력칸에서는 끌지 않습니다.
// - 옮긴 거리는 CSS translate 속성 하나로만 더합니다 → 창이 쓰는 transform(열기·닫기 움직임)과 섞이지 않습니다.
// - 창이 화면 밖으로 나가지 않게: 화면보다 작은 창은 통째로 화면 안에서만 움직입니다 (단추가 화면 밖으로 사라지지 않게).
//   화면보다 큰 창만 윗부분 44px(제목 줄)은 늘 화면 안에, 옆으로는 96px 이 남게.
// - <dialog> 는 닫으면 옮긴 자리를 잊고 다음에 다시 가운데 뜹니다. 다른 창은 열 때 recenter() 를 부르세요.
// - 만든 앱에도 같은 코드가 들어갑니다 (MOVABLE_RUNTIME → lib/build.js). 그래서 movable·modalDialogOf 는
//   바깥 이름을 쓰지 않는 함수 하나로 두고(toString 으로 옮겨 넣음), 옛 태블릿을 위해 ?. ?? 를 쓰지 않습니다.
//   이 파일 맨 위에서 document 를 만지지 마세요 (node 의 lib/build.js·시험도 이 파일을 읽습니다).

// host 안에서 handle(CSS 선택자)에 맞는 곳을 끌면 창이 옮겨집니다.
// - host: 창 자신, 또는 여러 창을 한꺼번에 맡을 바탕(document 등)
// - opts.target(손잡이) → 옮길 창 (없으면 host 가 창). 창이 아니면 null
// - opts.css: 손잡이 모양 CSS (없으면 handle 선택자에 "끄는 곳" 모양을 붙임)
// - opts.onMove(창, x, y): 옮길 때마다 (가운데로 돌아가면 0, 0)
export function movable(host, handle, opts) {
  opts = opts || {};
  if (!host || !handle || typeof document === 'undefined' || typeof window === 'undefined') return;
  // 진짜 화면이 아닌 곳(시험용 가짜 문서·오래된 브라우저)에서는 아무것도 하지 않음
  if (typeof document.querySelector !== 'function' || typeof document.createElement !== 'function' || typeof host.addEventListener !== 'function') return;
  var doc = document, root = doc.documentElement;
  var NO_DRAG = 'button, a, input, textarea, select, option, label, summary, [contenteditable], [role="button"], [data-no-drag]';
  var canTranslate = false;
  try { canTranslate = !!(window.CSS && CSS.supports && CSS.supports('translate', '1px 1px')); } catch (err) { canTranslate = false; }

  // 손잡이 모양: 끄는 곳 표시 + 터치로 끌 때 화면이 같이 밀리지 않게 (touch-action 은 손이 닿기 전에 정해져 있어야 함).
  // 손잡이 안의 입력칸은 글을 고를 수 있게 그대로 (아이폰에서 막히지 않게)
  var css = opts.css;
  if (!css) {
    var sels = handle.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    var inner = [];
    sels.forEach(function (x) { inner.push(x + ' input', x + ' textarea', x + ' [contenteditable]'); });
    css = sels.join(',') + '{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}'
      + inner.join(',') + '{-webkit-user-select:text;user-select:text;cursor:auto}';
  }
  if (!doc.querySelector('style[data-fw-base]')) {
    var base = doc.createElement('style');
    base.setAttribute('data-fw-base', '');
    base.textContent = 'html.fw-dragging,html.fw-dragging *{cursor:grabbing!important;-webkit-user-select:none!important;user-select:none!important}'
      + '.fw-moving{transition:none!important}';
    (doc.head || root).appendChild(base);
  }
  var style = doc.createElement('style');
  style.setAttribute('data-fw', '');
  style.textContent = css;
  (doc.head || root).appendChild(style);

  var moved = []; // 옮겨 둔 창 (화면 크기가 바뀌면 다시 화면 안으로)
  var drag = null;
  var lastTap = { t: 0, win: null };

  function size() {
    return { w: window.innerWidth || root.clientWidth, h: window.innerHeight || root.clientHeight };
  }
  function cur(win) { return win.__fw || { x: 0, y: 0 }; }
  function put(win, x, y) {
    x = Math.round(x) || 0; y = Math.round(y) || 0;
    var on = !!(x || y);
    var st = win.__fw;
    if (!st) {
      st = win.__fw = { x: 0, y: 0, reset: function () { put(win, 0, 0); } };
      // <dialog> 는 닫으면 옮긴 자리를 잊음 → 다음에 열면 다시 가운데
      // (close 는 조금 늦게 오므로, 닫자마자 다시 열 때를 위해 여는 순간(beforetoggle, 새 브라우저)에도 한 번 더)
      if (win.tagName === 'DIALOG') {
        win.addEventListener('close', function () { put(win, 0, 0); });
        win.addEventListener('beforetoggle', function (ev) { if (ev.newState === 'open') put(win, 0, 0); });
      }
    }
    st.x = x; st.y = y;
    if (canTranslate) win.style.translate = on ? x + 'px ' + y + 'px' : '';
    else win.style.transform = on ? 'translate(' + x + 'px, ' + y + 'px)' : '';
    if (win.classList) win.classList.toggle('fw-moved', on);
    if (on && moved.indexOf(win) < 0) moved.push(win);
    if (opts.onMove) { try { opts.onMove(win, x, y); } catch (err) { /* 알림만 못 할 뿐 */ } }
  }
  // 창의 "옮기기 전" 자리 (지금 자리에서 옮긴 만큼 빼기)
  function home(win) {
    var r = win.getBoundingClientRect(), c = cur(win);
    return { left: r.left - c.x, top: r.top - c.y, right: r.right - c.x, w: r.width, h: r.height };
  }
  // 화면 안에 남을 만큼만 (keep: 지금 자리는 늘 허용 → 누르자마자 튀지 않게)
  // 창이 화면보다 작으면 통째로 화면 안에 둡니다 — 아래로 끌어도 [닫기]·[만들기] 단추가 화면 밖으로 사라지지 않게
  // (초보 선생님 흐름 검증 2026-12-22: 💾 창을 아래로 끌면 아랫부분 단추가 화면 밖으로 나갔음).
  // 화면보다 큰 쪽만 예전처럼: 제목 줄 44px 은 늘 화면 안에, 옆으로는 96px 이 남게.
  function fit(b, x, y, keep) {
    var v = size();
    var minX = 96 - b.right, maxX = v.w - 96 - b.left, minY = -b.top, maxY = v.h - 44 - b.top;
    if (b.w <= v.w) { minX = -b.left; maxX = v.w - b.w - b.left; }
    if (b.h <= v.h) { maxY = v.h - b.h - b.top; }
    if (keep) { minX = Math.min(minX, keep.x); maxX = Math.max(maxX, keep.x); minY = Math.min(minY, keep.y); maxY = Math.max(maxY, keep.y); }
    return { x: Math.min(maxX, Math.max(minX, x)), y: Math.min(maxY, Math.max(minY, y)) };
  }
  function pick(t) {
    if (!t || !t.closest) return null;
    var h = null;
    try { h = t.closest(handle); } catch (err) { return null; }
    if (!h || !host.contains(h)) return null;
    var ctl = t.closest(NO_DRAG);
    if (ctl && h.contains(ctl)) return null; // 제목 줄 안의 ✕·단추는 그대로 누르기
    var win = opts.target ? opts.target(h) : (host.nodeType === 1 ? host : null);
    return win && win.nodeType === 1 ? win : null;
  }
  function stop() {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
  }
  function onDown(e) {
    if (drag || e.button || e.isPrimary === false) return;
    var win = pick(e.target);
    if (!win) return;
    var b = home(win), v = size();
    if (!b.w || (b.w >= v.w - 2 && b.h >= v.h - 2)) return; // 숨은 창·화면을 꽉 채운 창은 옮기지 않음
    // 마우스로 제목을 눌러도 창 안의 입력칸에서 포커스가 빠지지 않게 (Esc·입력이 그대로 되게)
    if (e.pointerType === 'mouse' && e.cancelable) e.preventDefault();
    var c = cur(win);
    drag = { id: e.pointerId, win: win, sx: e.clientX, sy: e.clientY, x0: c.x, y0: c.y, b: b, on: false };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.on) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return; // 살짝 흔들린 것은 누르기
      drag.on = true;
      drag.win.classList.add('fw-moving');
      root.classList.add('fw-dragging');
    }
    if (e.cancelable) e.preventDefault();
    var p = fit(drag.b, drag.x0 + dx, drag.y0 + dy, { x: drag.x0, y: drag.y0 });
    put(drag.win, p.x, p.y);
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    stop();
    d.win.classList.remove('fw-moving');
    root.classList.remove('fw-dragging');
    if (d.on) {
      // 마우스로 끌고 놓을 때 바로 따라오는 click(같은 순간에 옴)이 창 뒤 가림막을 눌러 창을 닫지 않게 그것만 막기
      var kill = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', kill, true);
      setTimeout(function () { window.removeEventListener('click', kill, true); }, 0);
      lastTap.t = 0;
      return;
    }
    if (e.type !== 'pointerup') return;
    // 제목 줄을 두 번 누르면 가운데(처음 자리)로
    var now = Date.now();
    if (lastTap.win === d.win && now - lastTap.t < 400) {
      lastTap.t = 0;
      var c = cur(d.win);
      if (c.x || c.y) {
        if (canTranslate && d.win.animate) {
          try { d.win.animate([{ translate: c.x + 'px ' + c.y + 'px' }, { translate: '0px 0px' }], { duration: 160, easing: 'ease-out' }); } catch (err) { /* 움직임 없이 */ }
        }
        put(d.win, 0, 0);
      }
    } else {
      lastTap.t = now; lastTap.win = d.win;
    }
  }
  host.addEventListener('pointerdown', onDown, true);
  // 화면 크기가 바뀌면(휴대폰 돌리기·창 줄이기) 옮겨 둔 창을 다시 화면 안으로
  window.addEventListener('resize', function () {
    for (var i = moved.length - 1; i >= 0; i--) {
      var w = moved[i], c = cur(w);
      if (!doc.contains(w) || (!c.x && !c.y)) { moved.splice(i, 1); continue; }
      var b = home(w);
      if (!b.w) continue; // 지금 숨은 창
      var p = fit(b, c.x, c.y, null);
      if (p.x !== c.x || p.y !== c.y) put(w, p.x, p.y);
    }
  });
}

// 옮겨 둔 창을 처음 자리(가운데)로 — 창을 다시 열 때 부르세요
export function recenter(win) {
  if (win && win.__fw && win.__fw.reset && (win.__fw.x || win.__fw.y)) win.__fw.reset();
}

// 손잡이 → 옮길 <dialog> (showModal 로 연 것만. data-no-move 가 붙은 창은 그대로)
export function modalDialogOf(el) {
  var d = el && el.closest ? el.closest('dialog') : null;
  if (!d || !d.open || d.hasAttribute('data-no-move')) return null;
  try { if (!d.matches(':modal')) return null; } catch (err) { /* :modal 을 모르는 옛 브라우저 — 열린 창이면 옮김 */ }
  return d;
}

// <dialog> 의 제목 줄: 창 바로 안(또는 form·div·section 한 겹 안)의 제목·header
const HEADS = ['h1', 'h2', 'h3', 'h4', 'header'];
const WRAPS = ['', 'form > ', 'div > ', 'section > '];
const heads = (pre) => WRAPS.map((w) => HEADS.map((h) => pre + w + h).join(', ')).join(', ');
export const DIALOG_HANDLE = heads('dialog > ');
// CSS 는 열린 창만 (닫힌 창 제목에 손 모양이 남지 않게). :is()·:modal 은 옛 태블릿이 몰라 규칙째 버리므로 쓰지 않음
const OPEN_HEADS = heads('dialog[open] > ');
export const DIALOG_HANDLE_CSS = OPEN_HEADS + '{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}'
  + OPEN_HEADS.split(', ').map((x) => `${x} input, ${x} textarea, ${x} [contenteditable]`).join(', ') + '{-webkit-user-select:text;user-select:text;cursor:auto}';

// 모든 <dialog> 창을 제목 줄로 옮길 수 있게 (제작기 화면·만든 앱 둘 다 이것 하나)
export function movableDialogs(doc) {
  movable(doc || document, DIALOG_HANDLE, { target: modalDialogOf, css: DIALOG_HANDLE_CSS });
}

// 만든 앱에 넣는 같은 코드 (lib/build.js 가 RUNTIME 뒤에 붙임)
// A.__movable(바탕 또는 창, 손잡이 선택자, [손잡이 → 창]) · A.__movable.recenter(창) 는 런타임 안쪽 이름 — 앱 코드에 알려 주지 않습니다.
export const MOVABLE_RUNTIME = '/* 🪟 창 끌어 옮기기: 제목 줄을 끌면 창이 따라오고, 두 번 누르면 가운데로 (제작기 public/float-win.js) */\n'
  + '(function () {\n'
  + '  var A = window.__ideApp;\n'
  + '  if (!A || A.__movable) return;\n'
  + '  var movable = ' + movable.toString() + ';\n'
  + '  var modalDialogOf = ' + modalDialogOf.toString() + ';\n'
  + '  A.__movable = function (host, handle, target) { movable(host, handle, target ? { target: target } : null); };\n'
  + '  A.__movable.recenter = function (win) { if (win && win.__fw && win.__fw.reset) win.__fw.reset(); };\n'
  + '  movable(document, ' + JSON.stringify(DIALOG_HANDLE) + ', { target: modalDialogOf, css: ' + JSON.stringify(DIALOG_HANDLE_CSS) + ' });\n'
  + '})();';
