// 🧑‍🏫 선생님 모드 (만든 앱 런타임): 화면마다 "선생님 화면"(layout.screens[].audience === 'teacher') 표시가 있으면
// 학생에게는 그 화면과 그 화면으로 가는 탭을 숨기고, 선생님은 숫자 4개(선생님 숫자)를 눌러 연다.
//
// 이것은 **교실에서 쓰는 편의 잠금**이지 진짜 보안이 아니다: 앱은 HTML 파일 하나라 코드를 볼 줄 아는 사람은
// 잠금을 건너뛸 수 있고, 숫자 4개는 금방 다 눌러 볼 수 있다. 학생이 실수로(또는 장난으로) 선생님 화면을 열지 않게 하는 용도.
// 그래서 성적처럼 학생이 보면 안 되는 자료를 이 잠금 뒤에 숨겨 두는 용도로 쓰면 안 된다.
// 숫자는 그 기기 저장 공간에 소금 친 해시로만 남고(내보낸 HTML 에는 들어가지 않음), 연 상태는 그 탭(sessionStorage)에만 남는다.

import { bigScreenIds, devicesOf, layoutScreens } from '../public/screen-devices.js';
export const TEACHER_SCREEN_RE = /칠판|선생님|교사/;

const ID_OK = /^[a-z][a-z0-9-]{0,39}$/;

// data-teacher-only / data-student-only + 선생님 화면으로 가는 탭(화면 이동 버튼) 숨기기.
// 탭은 영역 코드가 그리므로 흔히 쓰는 표시(data-go="화면ID" 등)를 CSS 로 잡는다 → 영역이 탭을 다시 그려도 그대로 적용된다
export function teacherCss(layout) {
  const ids = (Array.isArray(layout?.screens) && layout.screens.length > 1 ? layout.screens : [])
    .filter((s) => s.audience === 'teacher' && ID_OK.test(s.id)).map((s) => s.id);
  // 큰 글씨: 📺 전자칠판에서 쓰는 화면 (쓰는 기기를 정하지 않은 화면은 예전처럼 선생님 화면). 한 화면 앱은 앱 전체
  const big = bigScreenIds(layout).filter((id) => ID_OK.test(id));
  const bigOne = !(Array.isArray(layout?.screens) && layout.screens.length > 1) && devicesOf(layoutScreens(layout)[0]).includes('board');
  const tab = (id) => `:is([data-go="${id}"], [data-nav="${id}"], [data-to="${id}"], [data-target="${id}"], [data-tab="${id}"], [data-navigate="${id}"], [data-screen-go="${id}"], a[href="#${id}"], :is(button, a, li, [role="tab"], [role="button"])[data-screen="${id}"])`;
  return `/* 🧑‍🏫 선생님 모드 */
html:not([data-role="teacher"]) [data-teacher-only] { display: none !important; }
html[data-role="teacher"] [data-student-only] { display: none !important; }
${ids.map((id) => `html:not([data-role="teacher"]) #app ${tab(id)} { display: none !important; }
html[data-role="teacher"] #app ${tab(id)}:not([data-ide-icon])::before { content: "🧑‍🏫 "; }`).join('\n')}${big.length || bigOne ? `
/* 전자칠판에서 쓰는 화면은 큰 화면에서 기본 글씨를 저절로 키운다 (1920 폭에서 24px). 다른 화면의 글씨 크기는 그대로 */
@media (min-width: 1500px) {
${bigOne ? '  #app { font-size: max(1em, 1.25vw); --font-size: max(1em, 1.25vw); }' : big.map((id) => `  #app > .ide-screen[data-screen="${id}"] { font-size: max(1em, 1.25vw); --font-size: max(1em, 1.25vw); }`).join('\n')}
}` : ''}`;
}

// 잠금 숫자의 지문 계산 (제작기와 만든 앱이 같은 계산을 쓴다). 교실용 편의 잠금이라 가벼운 계산이다
export function hashPin(pin, salt) {
  const s = salt + ':' + pin;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let r = 0; r < 500; r++) {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i) + r;
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  }
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// 내보낼 때 선생님이 정한 숫자 4개 → 앱에 심을 값 (숫자 자체는 넣지 않고 지문만)
export function makeTeacherLock(pin) {
  const p = String(pin || '');
  if (!/^\d{4}$/.test(p)) throw new Error('숫자 4개를 넣어 주세요');
  const salt = Array.from({ length: 4 }, () => Math.floor(Math.random() * 0xffffffff).toString(16)).join('');
  return { salt, hash: hashPin(p, salt) };
}
export const validTeacherLock = (v) => Boolean(v && /^[0-9a-f]{4,40}$/.test(v.salt || '') && /^[0-9a-f]{16}$/.test(v.hash || ''));

// open: 처음부터 선생님으로 시작 (제작기 미리보기·자동 점검 — 잠금에 막히지 않고 모든 화면을 보려고)
// ui: false 면 🧑‍🏫 단추를 그리지 않는다 (자동 점검의 화면 그림·누르기에 끼어들지 않게)
// preset: 내보낼 때 선생님이 정해 둔 잠금 숫자의 지문 { salt, hash }. 있으면 학생 기기에서 숫자를 새로 정할 수 없다
export function teacherRuntime({ open = false, ui = true, preset = null } = {}) {
  return `/* 🧑‍🏫 선생님 모드: 교실용 편의 잠금 (진짜 보안이 아님 — 학생이 실수로 선생님 화면을 열지 않게) */
(() => {
  const A = window.__ideApp;
  if (!A || A.teacher) return;
  const OPEN = ${open ? 'true' : 'false'};
  const UI = ${ui ? 'true' : 'false'};
  const PRESET = ${validTeacherLock(preset) ? JSON.stringify({ salt: preset.salt, hash: preset.hash }) : 'null'};
  // 💾 백업 파일에 딸려 가지 않게 다른 앱 저장 키처럼 보이는 이름을 쓴다 (백업은 '__ideStore:<다른 이름>:' 키를 뺌)
  const PIN_KEY = '__ideStore:~teacher~:pin';
  const ON_KEY = '__ideTeacherOn';
  // 이 기기(전자칠판·선생님 컴퓨터)를 선생님 기기로 기억: 다음에 열 때 숫자 없이 선생님으로 (🔒 를 누르면 잊는다).
  // 숫자를 바꾸면(지문이 달라지면) 기억도 무효 — 그래서 지문을 함께 적어 둔다
  const DEV_KEY = '__ideStore:~teacher~:device';
  const storage = (kind) => { try { const s = window[kind]; s.getItem(ON_KEY); return s; } catch { return null; } };
  const ls = storage('localStorage');
  const ss = storage('sessionStorage');
  let memPin = null; // 저장 공간을 못 쓰는 브라우저: 이 창이 열려 있는 동안만
  const readPin = () => {
    if (PRESET) return PRESET; // 선생님이 내보낼 때 정한 숫자가 먼저 (학생이 먼저 정하지 못하게)
    if (!ls) return memPin;
    try { const v = JSON.parse(ls.getItem(PIN_KEY) || 'null'); return v && v.salt && v.hash ? v : null; } catch { return null; }
  };
  const hashPin = ${hashPin.toString()};
  const savePin = (pin) => {
    const salt = Array.from({ length: 4 }, () => Math.floor(Math.random() * 0xffffffff).toString(16)).join('');
    const v = { salt, hash: hashPin(pin, salt) };
    memPin = v;
    try { if (ls) ls.setItem(PIN_KEY, JSON.stringify(v)); } catch {}
  };
  const checkPin = (pin) => { const v = readPin(); return !!v && hashPin(pin, v.salt) === v.hash; };
  const deviceRemembered = () => { try { const v = readPin(); return !!ls && !!v && ls.getItem(DEV_KEY) === v.hash; } catch { return false; } };
  const rememberDevice = (yes) => { try { if (!ls) return; const v = readPin(); if (yes && v) ls.setItem(DEV_KEY, v.hash); else ls.removeItem(DEV_KEY); } catch {} };

  const screens = () => A.screens || [];
  const teacherIds = () => screens().filter((s) => s.audience === 'teacher').map((s) => s.id);
  const isTeacherScreen = (id) => teacherIds().includes(id);
  const firstStudent = () => (screens().find((s) => s.audience !== 'teacher') || {}).id || '';
  const hideAll = () => document.querySelectorAll('#app > .ide-screen[data-screen]').forEach((el) => { el.hidden = true; el.classList.remove('active'); });

  let role = 'student';
  const setRole = (r, quiet) => {
    const changed = role !== r;
    role = r;
    A.role = r;
    document.documentElement.dataset.role = r;
    if (!OPEN) { try { if (ss) { if (r === 'teacher') ss.setItem(ON_KEY, '1'); else ss.removeItem(ON_KEY); } } catch {} }
    drawFab();
    if (changed && !quiet) A.emit('role:changed', r);
  };

  // 화면 이동: 학생일 때 선생님 화면으로 가려 하면 화면을 보여 주지 않고 잠금 풀기 시트를 연다
  const nav = A.navigate;
  A.navigate = function (id, opts) {
    const ids = screens().map((s) => s.id);
    // 주소 끝에 #teacher: 잠금 풀기 시트 바로 열기 ('teacher' 라는 화면이 따로 없을 때)
    if (id === 'teacher' && !ids.includes('teacher')) {
      if (!A.getScreen()) nav.call(A, firstStudent() || ids[0], { silentHash: true });
      if (role !== 'teacher') openSheet(teacherIds()[0] || '');
      return false;
    }
    const target = ids.includes(id) ? id : ids[0];
    if (role !== 'teacher' && target && isTeacherScreen(target)) {
      const fallback = firstStudent();
      if (!A.getScreen()) { if (fallback) nav.call(A, fallback, { silentHash: true }); else hideAll(); }
      // 앱을 막 열었을 때(주소에 화면을 적지 않았을 때)는 시트를 띄우지 않고 학생 화면에서 시작한다
      if (!(opts && opts.boot) || !fallback) openSheet(target);
      return false;
    }
    return nav.call(this, id, opts);
  };

  // ── 잠금 풀기 창 (화면 가운데 뜨는 <dialog>, 제목을 끌어 옮김 — 제작기 public/float-win.js 의 런타임) ──
  let sheet = null;
  let pending = '';
  let typed = '';
  let first = ''; // 처음 정할 때 첫 번째로 누른 숫자
  let wrong = 0;
  let waitUntil = 0;
  const CSS = '#__ideTeacherSheet{margin:auto;width:min(420px,calc(100vw - 16px));max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px);overflow:auto;border:0;border-radius:20px;padding:18px;background:#fff;color:#1f2330;font:16px system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.3);text-align:center;box-sizing:border-box}'
    + '#__ideTeacherSheet::backdrop{background:rgba(15,18,30,.45)}'
    + '#__ideTeacherSheet h2{margin:0 0 6px;font-size:20px}'
    + '#__ideTeacherSheet p{margin:0 0 12px;color:#555c70;font-size:15px;line-height:1.45;min-height:44px;word-break:keep-all}'
    + '#__ideTeacherSheet p.bad{color:#c62828;font-weight:600}'
    + '#__ideTeacherSheet [data-t=dots]{display:flex;justify-content:center;gap:14px;margin:0 0 14px}'
    + '#__ideTeacherSheet [data-t=dots] i{width:18px;height:18px;border-radius:50%;border:2px solid #9aa1b5;box-sizing:border-box}'
    + '#__ideTeacherSheet [data-t=dots] i.on{background:#3b5bdb;border-color:#3b5bdb}'
    + '#__ideTeacherSheet [data-t=pad]{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}'
    + '#__ideTeacherSheet [data-t=pad] button{height:58px;border:0;border-radius:14px;background:#eef0f6;color:#1f2330;font:600 22px system-ui,"Malgun Gothic",sans-serif;cursor:pointer;touch-action:manipulation}'
    + '#__ideTeacherSheet [data-t=pad] button:active{background:#d9deee}'
    + '#__ideTeacherSheet [data-t=pad] button[data-k=close],#__ideTeacherSheet [data-t=pad] button[data-k=back]{font-size:16px;background:transparent}'
    + '#__ideTeacherSheet [data-t=pad] button:disabled{opacity:.4}'
    + '#__ideTeacherSheet [data-t=keep]{display:flex;gap:8px;align-items:flex-start;justify-content:center;margin:12px 0 0;font-size:14px;color:#555c70;text-align:left;line-height:1.4;cursor:pointer}'
    + '#__ideTeacherSheet [data-t=keep] input{width:20px;height:20px;flex:0 0 auto;margin:0}'
    + '#__ideTeacherFab{position:fixed;left:max(14px,env(safe-area-inset-left,0px));bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147482990;font:14px system-ui,"Malgun Gothic",sans-serif}'
    + '#__ideTeacherFab button{min-width:36px;height:36px;padding:0 8px;border-radius:18px;border:1px solid #ccd;background:#fff;color:#1f2330;box-shadow:0 2px 8px rgba(0,0,0,.18);cursor:pointer;font:inherit;font-size:15px;opacity:.75}'
    + 'html[data-role="teacher"] #__ideTeacherFab button{opacity:1;border-color:#3b5bdb;color:#2a3f9e;font-weight:600}'
    + '#__ideTeacherFab.over button{opacity:.38}#__ideTeacherFab.over:hover button,#__ideTeacherFab.over:focus-within button{opacity:1}'
    + '#__ideTeacherFab .lb{display:none}'
    // 전자칠판·큰 화면: 멀리서도 찾게 크게, 글자와 함께 (작은 🧑‍🏫 를 찾기 어려웠다, 2026-12-14 시뮬레이션)
    + '@media (min-width:1200px){#__ideTeacherFab button{height:48px;padding:0 16px;border-radius:24px;font-size:18px;opacity:.9}#__ideTeacherFab .lb{display:inline}}'
    + '@media print{#__ideTeacherFab,#__ideTeacherSheet{display:none !important}}';
  let cssDone = false;
  const addCss = () => {
    if (cssDone) return;
    cssDone = true;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
  };
  const say = (text, bad) => { const p = sheet.querySelector('p'); p.textContent = text; p.classList.toggle('bad', !!bad); };
  const dots = () => sheet.querySelectorAll('[data-t=dots] i').forEach((el, i) => el.classList.toggle('on', i < typed.length));
  const ask = () => {
    typed = '';
    dots();
    if (!readPin()) say(first ? '같은 숫자를 한 번 더 눌러 주세요.' : '처음이에요. 선생님만 아는 숫자 4개를 정해 주세요. 학생이 실수로 열지 않게 잠가요.');
    else say('선생님 숫자 4개를 눌러 주세요. 학생이 실수로 열지 않게 잠가 두었어요.');
  };
  const closeSheet = () => { if (!sheet) return; try { sheet.close(); } catch { sheet.removeAttribute('open'); } };
  const done = () => {
    const to = pending;
    pending = '';
    wrong = 0;
    const keep = sheet && sheet.querySelector('[data-t=keep] input');
    if (keep) rememberDevice(keep.checked);
    closeSheet();
    setRole('teacher');
    if (to && isTeacherScreen(to)) A.navigate(to);
  };
  const submit = () => {
    const pin = typed;
    if (!readPin()) {
      if (!first) { first = pin; return ask(); }
      if (first !== pin) { first = ''; ask(); return say('두 숫자가 달라요. 처음부터 다시 정해 주세요.', true); }
      first = '';
      savePin(pin);
      return done();
    }
    if (checkPin(pin)) return done();
    wrong++;
    ask();
    if (wrong >= 5) {
      // 아무 숫자나 계속 눌러 보지 못하게 잠깐 쉰다
      wrong = 0;
      waitUntil = Date.now() + 30000;
      sheet.querySelectorAll('[data-k]').forEach((b) => { if (b.dataset.k !== 'close') b.disabled = true; });
      setTimeout(() => { if (sheet) { sheet.querySelectorAll('[data-k]').forEach((b) => { b.disabled = false; }); ask(); } }, 30000);
      return say('여러 번 틀렸어요. 30초 뒤에 다시 눌러 주세요.', true);
    }
    say('숫자가 달라요. 다시 눌러 주세요.', true);
  };
  const press = (k) => {
    if (k === 'close') return closeSheet();
    if (Date.now() < waitUntil) return;
    if (k === 'back') { typed = typed.slice(0, -1); return dots(); }
    if (!/^[0-9]$/.test(k) || typed.length >= 4) return;
    typed += k;
    dots();
    if (typed.length === 4) setTimeout(submit, 120);
  };
  const openSheet = (target) => {
    pending = target || '';
    if (role === 'teacher') { const to = pending; pending = ''; if (to) A.navigate(to); return; }
    addCss();
    if (!sheet) {
      sheet = document.createElement('dialog');
      sheet.id = '__ideTeacherSheet';
      sheet.className = 'no-print';
      sheet.setAttribute('aria-label', '선생님 화면 열기');
      sheet.innerHTML = '<h2>🧑‍🏫 선생님 화면 열기</h2><p></p><div data-t="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div data-t="pad">'
        + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => '<button type="button" data-k="' + n + '">' + n + '</button>').join('')
        + '<button type="button" data-k="close">닫기</button><button type="button" data-k="0">0</button><button type="button" data-k="back" aria-label="하나 지우기">⌫ 지우기</button></div>'
        + '<label data-t="keep"><input type="checkbox"> 이 기기(전자칠판·선생님 컴퓨터)는 다음에도 숫자 없이 선생님 화면으로 열기</label>';
      sheet.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-k]');
        if (b) press(b.dataset.k);
        else if (e.target === sheet) closeSheet(); // 바깥(어두운 곳)을 누르면 닫기
      });
      sheet.addEventListener('keydown', (e) => {
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key); }
        else if (e.key === 'Backspace') { e.preventDefault(); press('back'); }
      });
      sheet.addEventListener('close', () => { first = ''; typed = ''; });
      document.body.appendChild(sheet);
    }
    first = '';
    ask();
    if (!sheet.open) { try { sheet.showModal(); } catch { sheet.setAttribute('open', ''); } }
  };

  // ── 🧑‍🏫 단추 (선생님 화면이나 data-teacher-only 가 있는 앱에만) ──
  let fab = null;
  const needsUi = () => teacherIds().length > 0 || !!document.querySelector('[data-teacher-only]');
  const lift = () => {
    if (!fab) return;
    // 휴대폰에서 화면 아래에 붙은 탭 칸이 보이면 그 위로 올린다 (탭을 가리지 않게)
    const bars = [...document.querySelectorAll('section[data-ide-bar="bottom"]')].filter((el) => {
      if (el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom >= innerHeight - 2 && r.top < innerHeight && getComputedStyle(el).position === 'sticky';
    });
    let bottom = bars.length ? Math.round(innerHeight - Math.min(...bars.map((b) => b.getBoundingClientRect().top)) + 10) : 14;
    fab.style.bottom = bottom + 'px';
    // 그 자리에 앱의 버튼·입력 칸이 있으면 가리지 않게 위로 비킨다 (타이머 버튼·보고서 글 첫머리를 덮던 것)
    const covers = () => {
      const r = fab.getBoundingClientRect();
      const pts = [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + r.width / 2, r.top + r.height / 2], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]];
      return pts.some(([x, y]) => (document.elementsFromPoint(x, y) || []).some((el) => !fab.contains(el) && el.closest && el.closest('button, a[href], textarea, [role="button"], [role="tab"], [contenteditable="true"]')));
    };
    // 두 번까지만 비킨다. 그래도 겹치면 원래 자리(화면 가운데까지 떠오르면 더 거슬림)
    const base = bottom;
    for (let i = 0; i < 2 && covers(); i++) { bottom += 52; fab.style.bottom = bottom + 'px'; }
    if (covers()) fab.style.bottom = base + 'px';
    shade();
  };
  // 글·그림 위에 떠 있으면 흐리게 (아래 글이 비쳐 읽히게, 가리키거나 누르면 또렷하게) — 2026-12-15 앱 5개 시뮬: "✔ 냈어요"·빨간 안내 글을 가림
  const shade = () => {
    if (!fab) return;
    const r = fab.getBoundingClientRect();
    const over = r.width > 0 && [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 6, r.top + 6], [r.right - 6, r.bottom - 6]].some(([x, y]) => {
      const hit = (document.elementsFromPoint(x, y) || []).find((n) => !fab.contains(n));
      if (!hit || hit === document.body || hit === document.documentElement) return false;
      if (/^(img|canvas|svg|video|input|textarea|select|button|path|rect|circle|line|text)$/i.test(hit.tagName)) return true;
      return [...hit.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    });
    fab.classList.toggle('over', over);
  };
  function drawFab() {
    if (!fab) return;
    const b = fab.querySelector('button');
    b.innerHTML = role === 'teacher' ? '🔒<span class="lb"> 잠그기</span>' : '🧑‍🏫<span class="lb"> 선생님 화면</span>';
    b.title = role === 'teacher' ? '학생 화면으로 돌아가고 선생님 화면을 잠가요' : '선생님 화면 열기';
    b.setAttribute('aria-label', b.title);
    lift();
  }
  const mountFab = () => {
    if (!UI || fab || !needsUi()) return;
    addCss();
    fab = document.createElement('div');
    fab.id = '__ideTeacherFab';
    fab.className = 'no-print';
    fab.innerHTML = '<button type="button"></button>';
    fab.addEventListener('click', () => { if (role === 'teacher') A.teacher.lock(); else openSheet(teacherIds()[0] || ''); });
    document.body.appendChild(fab);
    drawFab();
    window.addEventListener('resize', lift);
    let shading = 0;
    window.addEventListener('scroll', () => { if (!shading) shading = requestAnimationFrame(() => { shading = 0; shade(); }); }, { passive: true, capture: true });
    A.on('screen:change', () => setTimeout(lift, 0));
    setTimeout(lift, 300);
  };

  A.isTeacher = () => role === 'teacher';
  A.teacher = {
    // 제작기 미리보기·자동 점검에서만(잠금 없이 연 판): 점검 순서의 "역할 바꾸기" 단계가 학생 눈으로 보게 한다. 내보낸 앱에는 없음
    ...(OPEN ? { as(r) { setRole(r === 'teacher' ? 'teacher' : 'student'); } } : {}),
    // 잠금 풀기 시트를 연다. screenId 를 주면 풀린 뒤 그 선생님 화면으로 간다
    open(screenId) { openSheet(typeof screenId === 'string' ? screenId : ''); },
    // 학생 모드로 돌아간다. 선생님 화면을 보고 있었으면 첫 학생 화면으로
    lock() {
      rememberDevice(false);
      setRole('student');
      if (isTeacherScreen(A.getScreen())) { const to = firstStudent(); if (to) nav.call(A, to); else hideAll(); }
    },
  };
  let on = OPEN;
  if (!OPEN) { try { on = (!!ss && ss.getItem(ON_KEY) === '1' && !!readPin()) || deviceRemembered(); } catch {} }
  setRole(on ? 'teacher' : 'student', true);
  // 탭 글에 이미 🧑‍🏫 가 있으면 CSS 가 하나 더 붙이지 않게 표시한다 (탭 이름에 🧑‍🏫 가 두 번 보이던 것)
  const markTabs = () => {
    for (const el of document.querySelectorAll('#app [data-go], #app [data-nav], #app [data-to], #app [data-target], #app [data-tab], #app [data-navigate], #app [data-screen-go], #app a[href^="#"], #app [role="tab"]')) {
      if (/^\s*🧑‍🏫/.test(el.textContent || '')) el.setAttribute('data-ide-icon', ''); else el.removeAttribute('data-ide-icon');
    }
  };
  let markQueued = false;
  const queueMark = () => { if (markQueued) return; markQueued = true; requestAnimationFrame(() => { markQueued = false; markTabs(); }); };
  A.on('app:ready', () => {
    mountFab();
    markTabs();
    try { const app = document.getElementById('app'); if (app && window.MutationObserver) new MutationObserver(queueMark).observe(app, { childList: true, subtree: true, characterData: true }); } catch {}
    // 선생님 기기로 기억한 곳(전자칠판): 주소에 화면을 적지 않았으면 첫 선생님 화면에서 시작
    if (!OPEN && deviceRemembered() && teacherIds().length && !location.hash) setTimeout(() => A.navigate(teacherIds()[0]), 0);
    // 화면이 하나뿐인 앱: 주소 끝에 #teacher 를 붙여 열면 잠금 풀기 시트를 바로 연다
    if (!screens().length && location.hash === '#teacher' && role !== 'teacher' && needsUi()) openSheet('');
  });
})();`;
}
