// 기능 탐색 점검: AI 가 쓴 테스트와 상관없이, 실제 브라우저에서 영역마다 입력칸을 채우고 버튼을 눌러 보고
// 새로고침까지 해 본다. 찾는 것: 누르면 오류가 나는 버튼(아무것도 넣지 않은 처음 상태·두 번째 클릭 포함),
// 눌러도 아무 반응이 없는 버튼, 자기가 저장한 데이터가 있는데 새로고침하면 처음 화면으로 돌아가거나 입력칸이 비는 영역.
//
// 방식: 작은 서버가 "/" 에 탐색기 페이지, "/app" 에 만든 앱을 준다. 탐색기는 앱을 같은 출처의 iframe 으로 열어
// 조작하고(새로고침해도 localStorage 가 남음), 결과를 DOM 에 적는다. 브라우저는 --dump-dom 으로 그 결과를 읽어 온다.
import { execFile } from 'node:child_process';
import http from 'node:http';
import { buildApp } from './build.js';
import { SANDBOX_ARGS } from './shot.js';
import { logicHook, logicScanners, logicPhases, mergeLogicNotes } from './explore-logic.js';
import { appScreenKit } from './app-screens.js';

// 앱 안에 넣는 훅: 오류 모으기, 대화상자·인쇄·파일 고르기·내려받기·페이지 이동이 탐색을 멈추지 않게 막기
export const APP_HOOK = `<script>(${logicHook.toString()})();</script>
<script>
(() => {
  const errs = window.__exploreErrors = [];
  const fx = window.__exploreEffects = [];
  window.__ideRegionError = (id, e) => {
    if (e && typeof e === 'object') { if (e.__ideRecorded) return; try { e.__ideRecorded = true; } catch {} }
    errs.push({ region: id, message: (e && e.message) || String(e) });
  };
  window.addEventListener('error', (e) => { if (e.error && e.error.__ideRecorded) return; if (!/ResizeObserver loop/.test(e.message)) errs.push({ region: null, message: e.message }); });
  window.addEventListener('unhandledrejection', (e) => errs.push({ region: null, message: String((e.reason && e.reason.message) || e.reason || 'Promise rejected') }));
  window.alert = (m) => fx.push('알림창: ' + String(m).slice(0, 60));
  window.confirm = (m) => { fx.push('확인창: ' + String(m).slice(0, 60)); return true; };
  window.prompt = (m, d) => { fx.push('입력창: ' + String(m).slice(0, 60)); return d == null ? '테스트' : d; };
  window.print = () => fx.push('인쇄');
  // 다른 곳으로 스크롤해 보여 주는 버튼("발주 목록 보기" 등)도 반응이다
  const scrollFx = () => fx.push('스크롤 이동');
  const siv = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...a) { scrollFx(); try { return siv.apply(this, a); } catch {} };
  const est = Element.prototype.scrollTo;
  if (est) Element.prototype.scrollTo = function (...a) { scrollFx(); try { return est.apply(this, a); } catch {} };
  window.open = (u) => { fx.push('새 창'); return window.__ideLogicOpen ? window.__ideLogicOpen(u) : null; };
  const inputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { fx.push('파일 고르기'); return; } return inputClick.call(this); };
  const aClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download || /^blob:|^data:/.test(this.href)) { fx.push('내려받기'); return; } return aClick.call(this); };
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a && !a.getAttribute('href').startsWith('#')) { e.preventDefault(); fx.push('링크 이동'); } }, true);
  document.addEventListener('submit', (e) => { e.preventDefault(); fx.push('폼 제출'); }, true);

  // 점검이 선생님의 실제 구글 시트·외부 서버로 시험 데이터를 보내지 않게 다른 출처로 나가는 요청은 막는다
  // (막은 것도 버튼의 "반응" 으로 친다). 같은 출처 요청은 그대로 둔다
  const external = (u) => { try { return new URL(String(u), location.href).origin !== location.origin; } catch { return false; } };
  const blocked = () => new TypeError('Failed to fetch (점검 중에는 외부로 보내지 않음)');
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (external(u)) {
      const fake = window.__ideLogicNet && window.__ideLogicNet(input, init);
      if (fake) { fx.push('외부 전송 (점검용)'); return fake; }
      fx.push('외부 전송 막음'); return Promise.reject(blocked());
    }
    return origFetch.apply(this, arguments);
  };
  const xOpen = XMLHttpRequest.prototype.open, xSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__ideExt = external(u); return xOpen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    if (!this.__ideExt) return xSend.apply(this, arguments);
    fx.push('외부 전송 막음');
    setTimeout(() => { try { this.dispatchEvent(new ProgressEvent('error')); if (this.onerror) this.onerror(new ProgressEvent('error')); } catch {} }, 0);
  };
  if (navigator.sendBeacon) { const sB = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => { if (external(u)) { fx.push('외부 전송 막음'); return false; } return sB(u, d); }; }

  // 반복 타이머(setInterval)와 이벤트 처리기를 센다: 누를 때마다 하나씩 더 생기는지 보려고
  const ivs = window.__exploreIntervals = new Set();
  window.__exploreTimers = 0;
  const sI = window.setInterval, cI = window.clearInterval, sT = window.setTimeout, cT = window.clearTimeout;
  window.setInterval = function () { const id = sI.apply(window, arguments); ivs.add(id); window.__exploreTimers++; return id; };
  window.clearInterval = function (id) { if (ivs.delete(id)) window.__exploreTimers++; return cI.call(window, id); };
  window.setTimeout = function (fn, ms) { if (Number(ms) >= 300) window.__exploreTimers++; return sT.apply(window, arguments); };
  window.clearTimeout = function (id) { ivs.delete(id); return cT.call(window, id); };
  window.__exploreStopIntervals = (keep) => { for (const id of [...ivs]) if (!keep || !keep.has(id)) { ivs.delete(id); cI.call(window, id); } };
  const reg = new WeakMap();
  window.__exploreDup = { count: 0, region: '' };
  const aEL = EventTarget.prototype.addEventListener, rEL = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opt) {
    try {
      if (fn && !(opt && typeof opt === 'object' && opt.once)) {
        let m = reg.get(this); if (!m) reg.set(this, (m = new Map()));
        const s = m.get(type) || new Set();
        if (!s.has(fn)) {
          if (s.size >= 1) { window.__exploreDup.count++; window.__exploreDup.region = (this.closest && this.closest('section[data-region]')?.dataset.region) || ''; }
          s.add(fn); m.set(type, s);
        }
      }
    } catch {}
    return aEL.apply(this, arguments);
  };
  EventTarget.prototype.removeEventListener = function (type, fn) {
    try { reg.get(this)?.get(type)?.delete(fn); } catch {}
    return rEL.apply(this, arguments);
  };
})();
</script>`;

// 예시 자료 버튼 이름 (빈 앱에 자료를 채워 넣는 버튼)
export const SEED_LABEL = /(예시|샘플|시범|데모|보기용|sample|demo|example)/i;
export const SEED_NOT = /(지우|삭제|비우|초기화|clear|remove|delete|reset)/i;

// 탐색기 페이지 (부모). limits: 영역당 누를 요소 수, 전체 누를 수 (화면이 많으면 화면 수에 맞춰 늘린다)
// seed: 점검용 예시 자료 [[저장 키, 값], ...] (프로젝트의 seed.json). 없으면 앱의 "예시 자료" 버튼을 찾아 누른다
// focus: 이 영역들만 누른다 (🗺 기능 지도에서 고친 곳+이어진 곳)
export function explorerPage({ perRegion = 12, total = 80, seed = null, focus = null } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>
<iframe id="f" src="/app" style="width:1366px;height:768px;border:0"></iframe>
<script>
window.__ideLogicNotes = [];
window.__ideOpenWindow = null;
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const f = document.getElementById('f');
  const loaded = () => new Promise((r) => f.addEventListener('load', () => r(), { once: true }));
  const W = () => f.contentWindow;
  const D = () => f.contentDocument;
  const out = { regions: {}, pageErrors: [], notes: [] };
  const R = (id) => (out.regions[id] ||= { id, filled: 0, clicks: [], errors: [], reload: [], warnings: [], security: [] });
  const pushOnce = (list, item) => { if (!list.some((x) => x.message === item.message)) list.push(item); };
  const takeErrors = () => { const e = W().__exploreErrors || []; return e.splice(0, e.length); };
  const takeEffects = () => { const e = W().__exploreEffects || []; return e.splice(0, e.length); };
  const visible = (el) => !!el && (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !!(el.offsetWidth || el.offsetHeight));
  const regionOf = (el) => el.closest('section[data-region]')?.dataset.region || '';
  // 🗺 기능 지도로 고른 곳(고친 곳 + 이어진 곳)만 점검할 때
  const FOCUS = ${JSON.stringify(focus && focus.length ? focus : null)};
  const leafSections = () => [...D().querySelectorAll('#app section[data-region]')].filter((s) => !s.querySelector('section[data-region]') && (!FOCUS || FOCUS.includes(s.dataset.region)));
  // 글자 조각을 띄어 쓰며 모은다. innerText 는 숨은 탭에서 비어 버리고, textContent 는 표 칸 글자를 붙여 버린다
  // 모듈이 그리는 실시간 화면(❤ 카메라 맥박·📶 장치 목록 = data-ide-live)은 카메라·연결 상태에 따라 글이 바뀌고
  // 새로고침하면 꺼진 처음 안내로 돌아가는 것이 맞다 → 저장 자료와 비교하는 글에서 뺀다 (안 빼면 "새로고침해야 보임" 헛경보)
  const fullText = (el) => {
    const w = D().createTreeWalker(el, 4);
    const parts = [];
    while (w.nextNode()) { const n = w.currentNode; if (n.parentElement && n.parentElement.closest('[data-ide-live]')) continue; const t = n.nodeValue.trim(); if (t) parts.push(t); }
    return parts.join(' ').replace(/\\s+/g, ' ');
  };
  const textOf = (sec) => {
    const vals = [...sec.querySelectorAll('input,textarea,select')].filter((i) => !hiddenIn(i, sec)).map((i) => i.type === 'checkbox' || i.type === 'radio' ? (i.checked ? '1' : '0') : i.value).join('|');
    return fullText(sec) + '#' + vals;
  };
  const snapshotRegions = () => Object.fromEntries(leafSections().map((s) => [s.dataset.region, textOf(s)]));
  // 글을 적는 칸의 값 (새로고침 뒤 "명단은 돌아왔는데 점수칸만 비어 있음" 을 찾을 때 씀)
  const TEXTY = (i) => !['checkbox', 'radio', 'file', 'hidden', 'button', 'submit', 'reset', 'image'].includes((i.type || '').toLowerCase());
  // 영역 안에서 숨겨 둔 칸(닫힌 고치기 창·접힌 칸·hidden)은 뺀다: 새로고침하면 그 창이 닫힌 채로 시작하는 것이 맞고,
  // 숨은 칸에 남은 값이 "새로고침하면 칸이 비어 있습니다" 헛경보를 냈다 (빛 실험 안전 점검 고치기 창, 2026-12-09).
  // 영역 자체가 숨은 화면(탭)에 있어 안 보이는 것은 영역 바깥의 일이므로 따지지 않는다
  const hiddenIn = (el, sec) => {
    for (let x = el; x && x !== sec; x = x.parentElement) {
      if (x.hidden) return true;
      if (x.tagName === 'DIALOG' && !x.open) return true;
      const cs = W().getComputedStyle(x);
      if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    }
    const d = el.closest('details');
    return !!(d && sec.contains(d) && !d.open && !el.closest('summary'));
  };
  const fieldsIn = (sec) => [...sec.querySelectorAll('input,textarea')].filter((i) => TEXTY(i) && !hiddenIn(i, sec));
  const valuesOf = (sec) => fieldsIn(sec).map((i) => i.value);
  // 칸 이름 (AI 에게 "어느 칸" 인지 알려 주려고): #id · 이름표 · 안내 글
  const fieldName = (i) => {
    const lab = (i.id && D().querySelector('label[for="' + i.id + '"]')) || i.closest('label');
    const t = ((lab && lab.innerText) || i.getAttribute('aria-label') || i.placeholder || i.name || '').replace(/\\s+/g, ' ').trim().slice(0, 24);
    return (i.id ? '#' + i.id : i.tagName.toLowerCase() + (i.type && i.tagName === 'INPUT' ? '[' + i.type + ']' : '')) + (t ? ' "' + t + '"' : '');
  };
  const snapshotValues = () => Object.fromEntries(leafSections().map((s) => [s.dataset.region, valuesOf(s)]));
  const snapshotFields = () => Object.fromEntries(leafSections().map((s) => [s.dataset.region, fieldsIn(s).map(fieldName)]));
  // 오류 수집기가 쓰는 기록(__ideErrors:)은 앱 데이터가 아니므로 뺀다
  const storage = () => { try { const ls = W().localStorage; return Object.keys(ls).filter((k) => !k.startsWith('__ideErrors:')).sort().map((k) => k + '=' + ls.getItem(k)).join('\\n'); } catch { return ''; } };
  const storageItems = () => { try { const ls = W().localStorage; return Object.keys(ls).map((k) => [k, ls.getItem(k)]); } catch { return []; } };
  const restoreStorage = (items) => { try { const ls = W().localStorage; ls.clear(); for (const [k, v] of items) ls.setItem(k, v); } catch {} };
  // 모양만 바꾸는 토글(aria-pressed·class·hidden·open·테마)도 반응으로 보려고 속성들을 하나의 수로 줄여 둔다.
  // 예전에는 class 글자 수만 봐서, 두 버튼이 "on" 을 주고받으면 길이가 같아 "반응 없음" 이 됐다
  const LOOK_ATTRS = ['class', 'aria-pressed', 'aria-selected', 'aria-checked', 'aria-expanded', 'aria-current', 'hidden', 'open', 'disabled', 'style', 'data-state', 'data-on', 'data-active', 'data-mode', 'data-theme', 'data-view', 'data-sort'];
  const lookSig = () => {
    let h = 7;
    const add = (t) => { for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; };
    for (const el of [D().documentElement, D().body]) if (el) for (const n of el.getAttributeNames()) add(n + '=' + el.getAttribute(n) + ';');
    for (const el of D().querySelectorAll('#app *')) {
      add('<');
      for (const n of LOOK_ATTRS) { const v = el.getAttribute(n); if (v != null) add(n + '=' + v + ';'); }
    }
    return h;
  };
  const appState = () => (D().querySelector('#app')?.innerText || '') + '|' + D().querySelectorAll('#app *').length + '|' + [...D().querySelectorAll('#app input,#app textarea,#app select')].map((i) => i.value + (i.checked ? '1' : '')).join(',') + '|' + lookSig() + '|' + storage().length;
  const labelOf = (el) => {
    const t = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || '').replace(/\\s+/g, ' ').trim().slice(0, 30);
    return (el.id ? '#' + el.id + ' ' : '') + (t ? '"' + t + '"' : el.tagName.toLowerCase() + (el.type ? '[' + el.type + ']' : ''));
  };
  const nearLabel = (el) => {
    const id = el.id && D().querySelector('label[for="' + el.id + '"]');
    return ((id && id.innerText) || el.closest('label')?.innerText || el.placeholder || el.name || el.id || '').toLowerCase();
  };
  // mode: 없음(보통 값) · 'alt'(탭 전환 점검용 다른 값) · 'xss'(태그·javascript: 글자) · { edge: '0' }(숫자 칸 경계값)
  // null 을 돌려주면 그 칸은 건드리지 않는다
  const XSS_TEXT = '"\\'><b data-ide-xss="1">테스트</b>';
  const XSS_AREA = '김민수\\n<b data-ide-xss="1">이지영</b>\\n박하준';
  const XSS_URL = "javascript:void('ide-xss')";
  // 글 칸마다 다른 글을 넣는다: 모든 칸에 같은 글을 넣으면 다른 영역(요약 메모)이 저장한 값을
  // 이 칸(저장 안 하는 AI 채팅 입력칸)이 저장한 것으로 오해해 "새로고침하면 칸이 비어 있습니다" 헛경보를 냈다 (LED 실험, 2026-12-09)
  let seq = 0;
  const sample = (el, mode) => {
    const hint = nearLabel(el);
    const t = (el.type || '').toLowerCase();
    if (mode === 'xss') {
      if (t === 'url') return XSS_URL;
      if (el.tagName === 'TEXTAREA') return XSS_AREA;
      return ['', 'text', 'search'].includes(t) ? XSS_TEXT : null;
    }
    if (mode && mode.edge != null) return t === 'number' || t === 'range' ? mode.edge : null;
    if (mode === 'alt') {
      if (t === 'number' || t === 'range') return el.min && Number(el.min) > 7 ? el.min : '7';
      if (el.tagName === 'TEXTAREA' || ['', 'text', 'search'].includes(t)) return el.tagName === 'TEXTAREA' && (/이름|명단|학생|name/.test(hint) || !hint) ? '최유진\\n정서연' : '탭전환확인' + (++seq);
    }
    if (el.tagName === 'TEXTAREA') return /이름|명단|학생|name/.test(hint) || !hint ? '김민수\\n이지영\\n박하준' : '테스트 내용입니다 ' + (++seq);
    if (t === 'number' || t === 'range') return el.min && Number(el.min) > 3 ? el.min : '3';
    if (t === 'date') return '2026-11-20';
    if (t === 'time') return '09:30';
    if (t === 'email') return 'test@example.com';
    if (t === 'tel') return '010-1234-5678';
    if (t === 'url') return 'https://example.com';
    if (t === 'color') return '#3366ff';
    if (/이름|name|학생/.test(hint)) return '김민수';
    if (/점수|숫자|개수|수량|score|count|번호/.test(hint)) return '3';
    return '테스트' + (++seq);
  };
  const fire = (el, type) => el.dispatchEvent(new (W().Event)(type, { bubbles: true }));
  const fillRegion = (sec, mode) => {
    let n = 0;
    for (const el of sec.querySelectorAll('input,textarea,select')) {
      if (!visible(el) || el.disabled || el.readOnly) continue;
      const t = (el.type || '').toLowerCase();
      if (['button', 'submit', 'reset', 'file', 'hidden', 'checkbox', 'radio', 'image'].includes(t)) continue;
      if (el.tagName === 'SELECT') { if (mode || el.options.length < 2) continue; el.selectedIndex = 1; }
      else { const v = sample(el, mode); if (v == null) continue; el.value = v; }
      fire(el, 'input'); fire(el, 'change');
      n++;
    }
    return n;
  };
  const clickables = (sec) => [...sec.querySelectorAll('button, input[type=button], input[type=submit], input[type=checkbox], input[type=radio], [role=button], [onclick]')]
    .filter((el) => visible(el) && !el.disabled && !el.closest('.no-print[id^="__ide"], #__ideBackupFab'));

  // ── 화면(탭) ──
  // 웹앱제작기 화면(__ideApp.screens) 또는 가져온 앱이 직접 만든 탭(아래 탭 막대·옆 메뉴·#주소)을 화면으로 쓴다
  const KIT = (${appScreenKit.toString()})(W, D, sleep);
  let appScreens = [];
  let lastScreen = '';
  const screensList = () => (appScreens.length ? appScreens : W().__ideApp?.screens || []);
  const go = async (sid) => {
    lastScreen = sid;
    if (appScreens.length) { await KIT.go(sid); await sleep(60); return; }
    W().__ideApp.navigate(sid, { silentHash: true }); await sleep(80);
  };
  const curScreen = () => (appScreens.length ? KIT.current() || lastScreen : W().__ideApp?.getScreen?.() || '');
  const screenTitle = (sid) => (screensList().find((s) => s.id === sid) || {}).title || sid;
  const onScreen = async (sec) => {
    const sc = sec.closest('.ide-screen[data-screen]');
    if (sc && sc.hidden && W().__ideApp?.navigate) { W().__ideApp.navigate(sc.dataset.screen, { silentHash: true }); await sleep(60); return; }
    // 앱 자체 화면: 이 영역이 지금 화면에 안 보이면 이 영역이 보이는 화면으로 간다
    if (appScreens.length && !clickables(sec).length && !visible(sec)) {
      const u = units.find((x) => x.id === sec.dataset.region && x.screen);
      if (u) await go(u.screen);
    }
  };
  // 점검 단위: 영역 하나 (앱 자체 화면이 있으면 "영역 × 그 영역 모습이 달라지는 화면")
  let units = [];
  const unitSig = (sec) => clickables(sec).map(labelOf).sort().join('|') + '#' + [...sec.querySelectorAll('input,textarea,select')].filter(visible).length;
  const buildUnits = async () => {
    if (!appScreens.length) { units = leafSections().map((s) => ({ id: s.dataset.region, screen: '', title: '' })); return; }
    const cur = curScreen();
    const seen = {};
    units = [];
    for (const sc of appScreens) {
      await go(sc.id);
      takeEffects();
      for (const s of leafSections()) {
        const sig = unitSig(s);
        if (sig === '#0') continue;
        const id = s.dataset.region;
        const set = (seen[id] ||= new Set());
        if (set.has(sig)) continue;
        set.add(sig);
        units.push({ id, screen: sc.id, title: sc.title });
      }
    }
    // 어느 화면에서도 누를 것·입력칸이 없는 영역도 화면 점검(이상한 글자 등)에는 쓰이므로 한 번은 넣는다
    for (const s of leafSections()) if (!units.some((u) => u.id === s.dataset.region)) units.push({ id: s.dataset.region, screen: '', title: '' });
    if (cur) await go(cur);
    errorsTo('화면 돌아보기');
  };
  const onUnit = async (u) => {
    const sec = sectionOf(u.id);
    if (!sec) return null;
    if (u.screen && appScreens.length) { if (curScreen() !== u.screen) await go(u.screen); }
    else await onScreen(sec);
    return sectionOf(u.id);
  };
  const where = (u) => (u && u.screen ? '[' + u.title + '] ' : '');
  const limit = (n) => Math.min(400, Math.max(n, units.length * Math.round(n / 8)));

  const reloadFrame = async () => {
    f.contentWindow.location.reload();
    await loaded();
    await sleep(250);
  };
  const closeDialogs = () => D().querySelectorAll('dialog[open]').forEach((d) => { try { d.close(); } catch {} });
  const errorsTo = (when, fallback, list = 'errors') => {
    for (const e of takeErrors()) { const id = e.region || fallback; (id ? R(id)[list] : out.pageErrors).push({ when, message: e.message }); }
  };

  // 계산 점검: 석차 표(동점·순서·백분위)와 소수 오차 표시 — 화면을 볼 때마다 함께 본다
  const LOGIC = (${logicScanners.toString()})({ R, D, leafSections, fullText, regionOf });
  // 화면에 NaN · undefined · [object Object] · Infinity 가 그대로 보이면 거의 항상 버그다
  const BAD = /\\bNaN\\b|\\bundefined\\b|\\[object Object\\]|\\bInfinity\\b/;
  const scanBadText = (when) => {
    for (const sec of leafSections()) {
      const t = fullText(sec);
      const m = t.match(BAD);
      if (!m) continue;
      const r = R(sec.dataset.region);
      if (r.errors.some((e) => e.kind === 'bad-text' && e.token === m[0])) continue;
      const near = t.slice(Math.max(0, m.index - 14), m.index + m[0].length + 14).trim();
      r.errors.push({ when, kind: 'bad-text', token: m[0], message: '화면에 "' + m[0] + '" 이(가) 그대로 보입니다: "…' + near + '…" (빈 값, 0으로 나누기, 없는 속성을 그대로 보여 주는지 확인)' });
    }
    LOGIC.scan(when);
  };
  // 그림판이 화면에서는 자리를 차지하는데 실제 크기가 0 이면 아무것도 안 그려진다 (숨은 탭에서 clientWidth 로 크기를 잰 경우)
  const checkCanvas = (when) => {
    for (const cv of D().querySelectorAll('#app canvas')) {
      if (!visible(cv) || cv.clientWidth < 4 || cv.clientHeight < 4 || (cv.width > 0 && cv.height > 0)) continue;
      const id = regionOf(cv);
      if (!id || R(id).errors.some((e) => e.kind === 'canvas')) continue;
      R(id).errors.push({ when, kind: 'canvas', message: '그림판(canvas)이 화면에서는 ' + cv.clientWidth + '×' + cv.clientHeight + ' 인데 실제 크기가 ' + cv.width + '×' + cv.height + ' 이라 아무것도 그려지지 않습니다 (숨은 탭에서 시작할 때 clientWidth 로 크기를 정하면 0 이 됨 → 탭이 보일 때 크기를 다시 재기)' });
    }
  };
  // 모든 탭을 한 번씩 열어 보며 그림판·이상한 글자를 확인한다 (화면마다 보이는 글자가 다르므로 화면마다 본다)
  const tour = async (when) => {
    const scs = screensList();
    if (scs.length > 1) {
      const cur = curScreen();
      for (const sc of scs) {
        await go(sc.id);
        errorsTo('"' + (sc.title || sc.id) + '" 탭 열기');
        checkCanvas(when + ' ("' + (sc.title || sc.id) + '" 탭)');
        if (appScreens.length) scanBadText(when + ' ("' + (sc.title || sc.id) + '" 탭)');
      }
      if (cur) await go(cur);
      errorsTo('탭 이동');
    } else checkCanvas(when);
    scanBadText(when);
    takeEffects();
  };
  const sectionOf = (id) => D().querySelector('section[data-region="' + id + '"]');

  // 0) 처음 화면
  await loaded();
  await sleep(250);
  for (const e of takeErrors()) (e.region ? R(e.region).errors : out.pageErrors).push({ when: '앱 시작', message: e.message });
  takeEffects();
  const items0 = storageItems();
  // 가져온 앱이 직접 만든 탭을 찾는다 (웹앱제작기 화면이 있으면 그것을 쓴다)
  try { appScreens = await KIT.detect(); } catch (e) { out.notes.push('앱 화면(탭) 찾기 중단: ' + e.message); }
  takeEffects();
  errorsTo('앱 화면(탭) 찾기');
  if (appScreens.length) {
    out.screens = appScreens.map((s) => ({ id: s.id, title: s.title }));
    out.notes.push('앱이 직접 만든 화면 ' + appScreens.length + '개(' + appScreens.map((s) => s.title).join(' · ') + ')를 찾아 화면마다 점검했습니다');
    restoreStorage(items0);
    await reloadFrame();
    takeErrors(); takeEffects();
  }
  await buildUnits();
  await tour('앱 시작');

  // 0-b) 아무것도 넣지 않은 처음 상태에서 버튼 눌러 보기 (명단이 비었을 때 계산 버튼 등).
  // 여기서는 오류만 본다. 끝나면 저장소를 처음대로 돌리고 새로고침해서 다음 점검에 영향이 없게 한다
  let emptyClicks = 0;
  for (const u of units) {
    const id = u.id;
    const seen = new Set();
    for (let i = 0; i < ${Math.max(1, Math.round(perRegion / 2))} && emptyClicks < limit(${Math.round(total / 2)}); i++) {
      const sec = await onUnit(u);
      if (!sec) break;
      const el = clickables(sec).find((x) => !seen.has(labelOf(x)));
      if (!el) break;
      const label = where(u) + labelOf(el);
      seen.add(labelOf(el));
      try { el.click(); } catch (e) { W().__exploreErrors.push({ region: id, message: e.message }); }
      await sleep(120);
      emptyClicks++;
      for (const e of takeErrors()) R(e.region || id).errors.push({ when: '빈 상태에서 ' + label + ' 클릭', message: e.message });
      takeEffects();
      closeDialogs();
    }
  }
  W().__exploreStopIntervals();
  scanBadText('빈 상태에서 버튼 클릭 뒤');

  // 0-c) 숫자 칸에 0 · 음수 · 빈 값을 넣고 버튼 눌러 보기 (0으로 나누기, new Array(-1), 빈 칸 → NaN 등)
  // 앞 단계에서 이미 한 번 누른 상태가 섞이지 않게 처음 상태로 다시 연다
  restoreStorage(items0);
  await reloadFrame();
  takeErrors(); takeEffects();
  let edgeClicks = 0;
  for (const u of units) {
    const id = u.id;
    let sec = await onUnit(u);
    if (!sec) continue;
    if (![...sec.querySelectorAll('input[type=number],input[type=range]')].some(visible)) continue;
    for (const v of ['0', '-1', '']) {
      const vt = v === '' ? '빈 값' : v;
      sec = await onUnit(u);
      if (!sec) break;
      fillRegion(sec, { edge: v });
      await sleep(40);
      for (const e of takeErrors()) pushOnce(R(e.region || id).errors, { when: '숫자 칸에 ' + vt + ' 입력' + (u.screen ? ' (' + u.title + ' 화면)' : ''), message: e.message });
      const seen = new Set();
      for (let i = 0; i < ${Math.max(1, Math.round(perRegion / 2))} && edgeClicks < limit(${Math.round(total / 2)}); i++) {
        sec = await onUnit(u);
        if (!sec) break;
        const el = clickables(sec).find((x) => !seen.has(labelOf(x)));
        if (!el) break;
        const label = where(u) + labelOf(el);
        seen.add(labelOf(el));
        try { el.click(); } catch (e) { W().__exploreErrors.push({ region: id, message: e.message }); }
        await sleep(100);
        edgeClicks++;
        for (const e of takeErrors()) pushOnce(R(e.region || id).errors, { when: '숫자 칸에 ' + vt + ' 넣고 ' + label + ' 클릭', message: e.message });
        takeEffects();
        closeDialogs();
      }
      W().__exploreStopIntervals();
    }
  }
  // 0-d) 점검용 예시 자료 넣기: 자료가 있어야 보이는 화면(표·그래프·목록·통계)도 점검하려고.
  // 프로젝트의 seed.json 이 있으면 그것을, 없으면 앱의 "예시 자료" 버튼을 찾아 누른다. 빈 상태 점검(0-b, 0-c)은 이미 끝났다
  restoreStorage(items0);
  await reloadFrame();
  takeErrors(); takeEffects();
  let itemsStart = items0;
  const SEED = ${JSON.stringify(Array.isArray(seed) && seed.length ? seed : null).replace(/</g, '\\u003c')};
  if (SEED) {
    restoreStorage([...items0.filter(([k]) => !SEED.some(([s]) => s === k)), ...SEED]);
    itemsStart = storageItems();
    out.seed = { how: 'file', keys: SEED.length };
    out.notes.push('점검용 예시 자료(저장 키 ' + SEED.length + '개)를 넣고 점검했습니다');
  } else {
    const SEED_LABEL = ${SEED_LABEL.toString()}, SEED_NOT = ${SEED_NOT.toString()};
    const findSeed = () => [...D().querySelectorAll('#app button, #app [role=button], #app input[type=button]')]
      .find((el) => visible(el) && !el.disabled && !el.closest('dialog') && SEED_LABEL.test(labelOf(el)) && !SEED_NOT.test(labelOf(el)));
    const trySeed = async () => {
      const el = findSeed();
      if (!el) return null;
      const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 30);
      const s0 = storage();
      try { el.click(); } catch {}
      await sleep(250);
      // 앱이 직접 만든 확인 창(<dialog>)이 뜨면 "넣기·확인·바꾸기" 쪽을 누른다
      for (const d of D().querySelectorAll('dialog[open]')) {
        const btns = [...d.querySelectorAll('button')].filter(visible);
        const yes = btns.find((b) => /넣|확인|바꾸|불러|계속|좋아요|^예$|^네$|ok|yes/i.test(b.innerText.trim()) && !/취소|아니|닫기|cancel|^no$/i.test(b.innerText.trim()));
        if (yes) { try { yes.click(); } catch {} await sleep(250); }
      }
      closeDialogs();
      takeEffects();
      errorsTo('예시 자료 넣기');
      return storage() !== s0 ? label : null;
    };
    let used = await trySeed();
    for (const sc of screensList()) { if (used) break; await go(sc.id); used = await trySeed(); }
    if (used) {
      await sleep(200);
      itemsStart = storageItems();
      out.seed = { how: 'button', label: used };
      out.notes.push('앱의 "' + used + '" 버튼으로 예시 자료를 넣고 점검했습니다 (빈 화면 점검은 그 전에 했습니다)');
    }
  }
  if (itemsStart !== items0) {
    out.seedItems = itemsStart.filter(([k]) => !k.startsWith('__ide'));
    restoreStorage(itemsStart);
    await reloadFrame();
    takeErrors(); takeEffects();
    if (appScreens.length) await buildUnits();
    await tour('예시 자료로 시작');
  }

  // 화면마다 지금 모습 찍기 (앱 자체 화면은 그 화면을 열어서 찍는다. 숨은 화면은 새로고침 뒤 아직 안 그려져 있을 수 있으므로)
  const snapScreens = async (sids) => {
    if (!appScreens.length) return { '': { txt: snapshotRegions(), vals: snapshotValues(), names: snapshotFields(), on: null } };
    const o = {};
    for (const sid of sids) {
      await go(sid);
      o[sid] = { txt: snapshotRegions(), vals: snapshotValues(), names: snapshotFields(), on: new Set(units.filter((u) => u.screen === sid).map((u) => u.id)) };
    }
    takeEffects();
    return o;
  };
  const cur0 = curScreen();
  const pristineBy = await snapScreens(appScreens.map((s) => s.id));
  if (cur0 && appScreens.length) await go(cur0);
  takeErrors(); takeEffects();
  const storage0 = storage();

  // 새로고침해서 화면이 처음으로 돌아간 영역 찾기. 그 영역이 직접 저장한 데이터가 있을 때만 본다
  // (다른 영역만 저장했는데 이 영역 입력칸이 비는 것은 저장하지 않는 칸일 수 있으므로 오류가 아니다)
  const onlyEmptySaved = (a, b) => {
    const map = (t) => new Map(String(t).split('\\n').filter(Boolean).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
    const A = map(a), B = map(b);
    const empty = (v) => v == null || /^(\\[\\]|\\{\\}|""|null|0|)$/.test(String(v).trim());
    for (const [k, v] of B) if (A.get(k) !== v && !empty(v)) return false;
    return true;
  };
  const pushReload = (id, item) => { if (!R(id).reload.some((x) => x.message === item.message && x.kind === item.kind && x.when === item.when)) R(id).reload.push(item); };
  const reloadCheck = async (when, savedBy) => {
    if (storage() === storage0) return; // 저장하는 데이터가 없으면 새로고침 뒤 처음 화면이 맞다
    const cur = curScreen();
    const sids = appScreens.length ? [...new Set(units.filter((u) => savedBy[u.id] && u.screen).map((u) => u.screen))] : [''];
    if (appScreens.length && cur && !sids.includes(cur)) sids.push(cur);
    const B = await snapScreens(sids);
    const storageBefore = storage();
    await reloadFrame();
    for (const e of takeErrors()) (e.region ? R(e.region).errors : out.pageErrors).push({ when: when + ' 뒤 새로고침', message: e.message });
    takeEffects();
    let A = await snapScreens(sids);
    // 저장된 값을 조금 늦게(await·setTimeout 뒤) 채우는 앱도 있다 → 빈 칸이 보이면 한 번 더 기다렸다 다시 본다
    const emptyNow = () => Object.keys(A).some((sid) => B[sid] && Object.entries(B[sid].vals).some(([id, bv]) => bv.some((v, i) => v.trim() && !((A[sid].vals[id] || [])[i] || '').trim())));
    if (emptyNow()) {
      await sleep(700);
      await fetch('/__wait?ms=300').catch(() => {});
      A = await snapScreens(sids);
    }
    if (appScreens.length && cur) await go(cur);
    errorsTo(when + ' 뒤 새로고침');
    for (const sid of Object.keys(A)) {
      if (!B[sid]) continue;
      const before = B[sid].txt, beforeVals = B[sid].vals, after = A[sid].txt, afterVals = A[sid].vals;
      const pristine = (pristineBy[sid] || pristineBy[''] || { txt: {} }).txt;
      const on = B[sid].on;
      const scr = sid ? screenTitle(sid) : '';
      const saved = (v) => storageBefore.includes(v) || storageBefore.includes(JSON.stringify(v).slice(1, -1));
      // 저장하지 않는 칸(찾기·거르기 칸)에 넣은 글이 새로고침으로 비면 목록도 처음처럼 다 보이는 게 맞다 → 이 영역은 비교하지 않는다
      const unsavedReset = (id) => (beforeVals[id] || []).some((v, i) => v.trim() && ((afterVals[id] || [])[i] || '') !== v && !saved(v));
      for (const [id, txt] of Object.entries(after)) {
        if (on && !on.has(id)) continue;
        if (!savedBy[id] || before[id] === undefined || before[id] === pristine[id]) continue;
        if (unsavedReset(id)) continue;
        // 저장된 입력값이 칸에 다시 채워지지 않은 경우 (화면 틀은 돌아왔는데(예: 명단) 점수칸만 빔, 또는 칸 하나뿐인 영역)
        const bv = beforeVals[id] || [], av = afterVals[id] || [];
        // 같은 값이 새로고침 뒤 다른 칸에 그대로 있으면(점검이 날짜 칸 여러 개에 같은 날짜를 넣은 경우: 학기 시작일은 저장, 휴업일 추가 칸은 저장 안 함) 잃은 것이 아님
        // 새로고침 뒤 값이 칸이 아니라 글로 보이면(고치기 창은 닫히고 목록 글로 보임) 잃은 것이 아니다
        const lostIdx = bv.map((v, i) => i).filter((i) => bv[i].trim() && !(av[i] || '').trim() && !av.includes(bv[i]) && saved(bv[i]) && !String(txt).split('#')[0].includes(bv[i].trim()));
        if (txt === pristine[id] && !lostIdx.length) {
          // 저장된 것이 빈 값뿐이면(전체 비우기·삭제 뒤 [] 저장) 처음 화면이 맞다
          if (savedBy[id].from !== undefined && onlyEmptySaved(savedBy[id].from, savedBy[id].to)) continue;
          const btns = savedBy[id].buttons && savedBy[id].buttons.length ? ' (저장한 버튼: ' + savedBy[id].buttons.slice(0, 4).join(', ') + ')' : '';
          pushReload(id, { when, screen: scr, message: '데이터가 저장돼 있는데 새로고침하면 이 영역이 처음 화면으로 돌아갑니다' + btns });
          continue;
        }
        if (lostIdx.length) {
          // AI 가 어느 칸·어떤 값·어느 저장 키인지 알 수 있게 구체적으로 적는다 (전에는 "3개" 만 알려 줘서 같은 요청을 5번 받았다)
          const names = B[sid].names?.[id] || [];
          const keyOf = (v) => { const j = JSON.stringify(v).slice(1, -1); const l = storageBefore.split('\\n').find((x) => x.slice(x.indexOf('=') + 1).includes(v) || x.slice(x.indexOf('=') + 1).includes(j)); return l ? l.slice(0, l.indexOf('=')).replace(/^__ideStore:/, '') : ''; };
          const fields = lostIdx.slice(0, 4).map((i) => (names[i] || (i + 1) + '번째 칸') + ' 에 "' + bv[i].slice(0, 20) + '"' + (keyOf(bv[i]) ? ' (저장 키 "' + keyOf(bv[i]) + '")' : ''));
          const btns = savedBy[id].buttons && savedBy[id].buttons.length ? '누른 버튼: ' + savedBy[id].buttons.slice(0, 4).join(', ') + ' → ' : '';
          const shown = lostIdx.every((i) => i < av.length)
            ? '그 칸들이 빈 칸으로 보이고 값이 화면 어디에도 없습니다'
            : '입력칸이 ' + bv.length + '개에서 ' + av.length + '개로 줄고 값이 화면 어디에도 없습니다 (눌러야 열리는 고치기 창이면 닫힌 채 시작해도 되지만, 저장된 값은 목록·글로 보여야 합니다)';
          pushReload(id, { when, screen: scr, kind: 'input', fields: lostIdx.map((i) => names[i] || ''), message: '입력한 값 ' + lostIdx.length + '개가 저장되는데 새로고침하면 칸이 비어 있습니다: ' + fields.join(', ') + '. ' + btns + '새로고침 → ' + shown + '. 앱 시작 때 그 저장 키에서 값을 읽어 칸에 다시 넣는지 확인하세요' });
        }
      }
      // 새로고침하고 나서야 저장된 데이터가 보이는 영역: 다른 영역(탭)이 바꾼 값을 시작할 때 한 번만 읽고 바뀔 때 다시 그리지 않음
      const words = (txt) => new Set(String(txt).split('#')[0].match(/[A-Za-z가-힣][A-Za-z가-힣0-9_]+/g) || []);
      for (const [id, txt] of Object.entries(after)) {
        if (on && !on.has(id)) continue;
        if (before[id] === undefined || txt === before[id] || unsavedReset(id)) continue;
        const had = words(before[id]);
        // 처음 연 화면에도 있던 낱말(카메라·연결 안내 글처럼 누르면 바뀌고 새로고침하면 처음 글로 돌아오는 것)은 저장 자료가 아니다
        const first = words(pristine[id] || '');
        const fresh = [...words(txt)].filter((w) => !had.has(w) && !first.has(w) && storageBefore.includes(w));
        if (fresh.length) pushReload(id, { when, screen: scr, kind: 'stale', message: '새로고침해야 저장된 데이터(' + fresh.slice(0, 3).join(', ') + ')가 이 영역에 보입니다. 다른 영역·다른 탭이 바꾼 값을 시작할 때 한 번만 읽지 말고 app.on(\\'state:…\\') 로 받아 바로 다시 그리세요' });
      }
    }
    scanBadText(when + ' 뒤 새로고침');
  };

  // 1) 모든 영역 입력칸 채우기 → 새로고침
  const savedByFill = {};
  for (const u of units) {
    const sec = await onUnit(u);
    if (!sec) continue;
    const s0 = storage();
    const n = fillRegion(sec);
    R(u.id).filled += n;
    await sleep(60);
    if (storage() !== s0) savedByFill[u.id] = { from: savedByFill[u.id]?.from ?? s0, to: storage() };
    for (const e of takeErrors()) R(e.region || u.id).errors.push({ when: where(u) + '입력', message: e.message });
  }
  await reloadCheck('입력', savedByFill);

  // 2) 영역마다 누를 수 있는 것 눌러 보기
  let clicks = 0;
  const savedByClick = {};
  const savedBtns = {}; // 영역마다 저장 자료를 바꾼 버튼 (새로고침 점검 글에 "누른 버튼" 으로 적음)
  const ids = [...new Set(units.map((u) => u.id))];
  for (const u of units) {
    const id = u.id;
    let sec = await onUnit(u);
    if (!sec) continue;
    const s0 = storage();
    const keepIv = new Set(W().__exploreIntervals);
    fillRegion(sec);
    await sleep(40);
    takeErrors(); takeEffects();
    const seen = new Set();
    const counters = () => ({ iv: W().__exploreIntervals.size, dup: W().__exploreDup.count, tm: W().__exploreTimers });
    for (let i = 0; i < ${perRegion} && clicks < limit(${total}); i++) {
      sec = u.screen ? await onUnit(u) : sectionOf(id);
      if (!sec) break;
      const el = clickables(sec).find((x) => !seen.has(labelOf(x)));
      if (!el) break;
      const label = labelOf(el);
      seen.add(label);
      const before = appState();
      const st0 = storage();
      const c0 = counters();
      // 반응이 없어도 괜찮은 클릭: 이미 골라진 탭·버튼을 또 누름, 영역이 "비어 있음" 안내를 보이는 중(지울 것·계산할 것이 없음)
      // 꾹 눌러야 하는 단추(학생이 실수로 못 열게 한 선생님 입구 등)는 짧게 한 번 눌러 반응이 없어도 정상이다
      const idle = /꾹|길게 눌|오래 눌|long.?press/i.test((el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '')) ||
        el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-current') === 'true' ||
        /(^|\\s)(on|active|selected|current|is-active|is-on|is-selected|is-current|checked)(\\s|$)/.test(typeof el.className === 'string' ? el.className : '') ||
        [...sec.querySelectorAll('*')].some((x) => !x.children.length && /없습니다|비어 있|먼저 .*(넣|입력|올려|추가)/.test(x.textContent) && visible(x));
      let emitted = 0;
      const app = W().__ideApp;
      const origEmit = app && app.emit;
      if (app) app.emit = function (...a) { emitted++; return origEmit.apply(this, a); };
      try { el.click(); } catch (e) { W().__exploreErrors.push({ region: id, message: e.message }); }
      await sleep(180);
      if (app) app.emit = origEmit;
      clicks++;
      const errs = takeErrors();
      const effects = takeEffects();
      // 버튼이 연 대화상자(스킬 설정 창 등)도 반응으로 보고, 다음 클릭을 막지 않게 닫는다
      const dialogs = [...D().querySelectorAll('dialog[open]')];
      if (dialogs.length) { effects.push('대화상자 열림'); dialogs.forEach((d) => { try { d.close(); } catch {} }); await sleep(30); }
      let changed = appState() !== before;
      // 그림 만들기(toBlob)·파일 읽기처럼 조금 뒤에 반응하는 버튼은 한 번 더 기다려 본다
      if (!changed && !effects.length && !errs.length && emitted === 0) {
        // (가상 시간으로 도는 점검에서는 그림 만들기가 끝나기를 기다려 주지 않아 진짜 시간도 잠깐 기다린다)
        await sleep(300);
        await fetch('/__wait?ms=300').catch(() => {});
        await sleep(200);
        effects.push(...takeEffects());
        changed = appState() !== before;
        for (const e of takeErrors()) errs.push(e);
      }
      const c1 = counters();
      // 누르고 나서 타이머를 건 것도 반응이다 (1초 뒤에 바뀌는 발표 타이머 등)
      if (c1.tm > c0.tm) effects.push('타이머 시작');
      if (storage() !== st0) (savedBtns[id] ||= []).includes(label) || savedBtns[id].push(label);
      R(id).clicks.push({ label, screen: u.screen ? u.title : '', reacted: changed || emitted > 0 || effects.length > 0, idle, effects, errors: errs.map((e) => e.message) });
      for (const e of errs) R(e.region || id).errors.push({ when: where(u) + label + ' 클릭', message: e.message });
      // 처음엔 되는데 두 번째에 오류가 나는 버튼 (다시 섞기, 두 번 만들기 등)
      if (!errs.length && clicks < limit(${total})) {
        const secNow = D().querySelector('section[data-region="' + id + '"]');
        const again = secNow && clickables(secNow).find((x) => labelOf(x) === label);
        if (again) {
          try { again.click(); } catch (e) { W().__exploreErrors.push({ region: id, message: e.message }); }
          await sleep(150);
          clicks++;
          for (const e of takeErrors()) R(e.region || id).errors.push({ when: where(u) + label + ' 두 번째 클릭', message: e.message });
          takeEffects();
          closeDialogs();
          const c2 = counters();
          if (c1.iv > c0.iv && c2.iv > c1.iv) pushOnce(R(id).warnings, { when: label + ' 두 번 클릭', kind: 'interval', message: '누를 때마다 반복 타이머(setInterval)가 하나씩 더 생깁니다 → 두 번 누르면 두 배로 빨라지고 멈춤 버튼으로 다 멈추지 않습니다 (새로 만들기 전에 clearInterval 하거나 이미 돌고 있으면 무시)' });
          if (c2.dup > c1.dup) pushOnce(R(W().__exploreDup.region || id).warnings, { when: label + ' 두 번 클릭', kind: 'listener', message: '누를 때마다 같은 요소에 이벤트 처리기가 하나씩 더 붙습니다 → 여러 번 누른 뒤에는 한 번 클릭이 여러 번 처리됩니다 (처리기는 처음에 한 번만 붙이기)' });
        }
      }
    }
    if (storage() !== s0) savedByClick[id] = { from: savedByClick[id]?.from ?? s0, to: storage(), buttons: savedBtns[id] || [] };
    // 이 영역에서 켠 반복 타이머는 끈다 (계속 돌면 다음 영역의 "반응 없음" 판단을 흐림)
    W().__exploreStopIntervals(keepIv);
    scanBadText(where(u) + id + ' 버튼 클릭 뒤');
  }
  out.clicks = clicks;
  await reloadCheck('클릭', savedByClick);

  // 3) 탭(화면)을 바꿨다 돌아와도 입력한 값이 남아 있는지
  const scs = screensList();
  if (scs.length > 1) {
    for (const sc of scs) {
      await go(sc.id);
      errorsTo('"' + (sc.title || sc.id) + '" 탭 열기');
      const before = {};
      const secs = appScreens.length
        ? units.filter((u) => u.screen === sc.id).map((u) => sectionOf(u.id)).filter(Boolean)
        : leafSections().filter((s) => s.closest('.ide-screen[data-screen]')?.dataset.screen === sc.id);
      for (const sec of secs) {
        if (fillRegion(sec, 'alt')) before[sec.dataset.region] = valuesOf(sec);
      }
      await sleep(60);
      errorsTo('탭 전환 점검 중 입력');
      takeEffects();
      if (!Object.keys(before).length) continue;
      const other = scs.find((x) => x.id !== sc.id);
      await go(other.id);
      await go(sc.id);
      errorsTo('탭 전환');
      takeEffects();
      for (const [id, bv] of Object.entries(before)) {
        const sec = sectionOf(id);
        if (!sec) continue;
        const av = valuesOf(sec);
        // 앱이 직접 만든 탭은 탭을 바꿀 때 쓰던 칸(찾기·빠른 추가)을 일부러 비우는 경우가 많다.
        // 앱이 저장까지 한 값인데 돌아오니 칸이 옛 값일 때만 문제로 본다
        const st = appScreens.length ? storage() : '';
        const lost = bv.filter((v, i) => v.trim() && av[i] !== v && (!appScreens.length || st.includes(v) || st.includes(JSON.stringify(v).slice(1, -1))));
        if (!lost.length) continue;
        const item = { when: '"' + (sc.title || sc.id) + '" 탭에서 "' + (other.title || other.id) + '" 탭에 갔다 돌아옴', kind: 'tab', message: '다른 탭에 갔다 돌아오면 입력한 값 ' + lost.length + '개가 사라지거나 바뀝니다 (탭을 바꿀 때 화면을 다시 그린다면 방금 입력한 최신 값으로 그리세요)' };
        R(id).errors.push(item);
      }
    }
    scanBadText('탭 전환 뒤');
  }

  // 4) 저장된 값의 모양이 다를 때(예전 버전 앱, 다른 백업 파일) 시작하다 멈추는지 — 확인 필요(경고)
  const itemsC = storageItems();
  let corrupted = 0;
  try {
    const ls = W().localStorage;
    for (const [k, v] of itemsC) {
      if (k.startsWith('__ide') && !k.startsWith('__ideStore:')) continue;
      let j;
      try { j = JSON.parse(v); } catch { continue; }
      if (Array.isArray(j)) { ls.setItem(k, '{"__ideBroken":true}'); corrupted++; }
      else if (j && typeof j === 'object') { ls.setItem(k, '[]'); corrupted++; }
    }
  } catch {}
  if (corrupted) {
    await reloadFrame();
    for (const e of takeErrors()) {
      const id = e.region;
      if (!id) continue;
      if (R(id).errors.some((x) => x.message === e.message)) continue;
      pushOnce(R(id).warnings, { when: '저장값 모양을 바꾸고 시작', kind: 'corrupt', message: '저장된 값의 모양이 예상과 다르면(예전 버전, 다른 백업 파일) 시작하다 멈춥니다: ' + e.message + ' (불러온 값이 배열·객체인지 확인하고 아니면 기본값 쓰기)' });
    }
    takeEffects();
    restoreStorage(itemsC);
    await reloadFrame();
    takeErrors(); takeEffects();
  }

  // 5) 보안: 입력한 글자가 HTML 태그나 javascript: 링크로 들어가는지 (실행되는 코드는 넣지 않고 <b data-ide-xss> 표시만 찾는다)
  const checkInjected = (when) => {
    for (const el of D().querySelectorAll('#app [data-ide-xss]')) {
      const id = regionOf(el);
      if (id) pushOnce(R(id).security, { when, kind: 'html', message: '입력한 글자 속 <b> 가 진짜 HTML 태그로 들어갑니다 → 이름·메모에 <img onerror=…> 를 넣으면 스크립트가 실행됩니다 (innerHTML 에 넣기 전에 글자를 escape 하거나 textContent 쓰기)' });
    }
    for (const el of D().querySelectorAll('#app [href*="ide-xss"], #app [src*="ide-xss"], #app [action*="ide-xss"]')) {
      const id = regionOf(el);
      if (id) pushOnce(R(id).security, { when, kind: 'url', message: '입력한 javascript: 주소가 그대로 ' + el.tagName.toLowerCase() + ' 의 주소가 됩니다 → 누르면 스크립트가 실행됩니다 (http:// · https:// 로 시작하는 주소만 받기)' });
    }
  };
  let xssClicks = 0;
  for (const u of units) {
    let sec = await onUnit(u);
    if (!sec) continue;
    if (!fillRegion(sec, 'xss')) continue;
    await sleep(40);
    checkInjected(where(u) + '글자 입력');
    const seen = new Set();
    for (let i = 0; i < ${perRegion} && xssClicks < limit(${total}); i++) {
      sec = await onUnit(u);
      if (!sec) break;
      const el = clickables(sec).find((x) => !seen.has(labelOf(x)));
      if (!el) break;
      seen.add(labelOf(el));
      try { el.click(); } catch {}
      await sleep(100);
      xssClicks++;
      closeDialogs();
    }
    takeErrors(); takeEffects();
    W().__exploreStopIntervals();
    checkInjected(where(u) + '글자 입력 뒤 버튼 클릭');
  }
  if (xssClicks) {
    await reloadFrame();
    takeErrors(); takeEffects();
    checkInjected('저장된 글자로 다시 열기');
    // 앱 자체 화면은 숨은 화면을 새로고침 뒤 다시 그리지 않으므로 화면마다 열어서 본다
    for (const sc of appScreens) { await go(sc.id); checkInjected('저장된 글자로 "' + sc.title + '" 화면 열기'); }
    takeErrors(); takeEffects();
  }

  // 6) 계산·자료 처리 점검 (자료 변형·빠른 두 번 클릭·되돌리기·새 창·다시 보내기) — lib/explore-logic.js
  try {
    await (${logicPhases.toString()})({ D, W, R, sleep, f, restoreStorage, items0: itemsStart, reloadFrame, takeErrors, takeEffects, closeDialogs, leafSections, sectionOf, onScreen, clickables, labelOf, fire, visible, scanBadText, fullText, notes: out.notes, realWait: (ms) => fetch('/__wait?ms=' + ms).then((r) => r.text()).catch(() => '') });
  } catch (e) { out.notes.push('계산 점검 중단: ' + e.message); }
  (${mergeLogicNotes.toString()})(out.regions, window.__ideLogicNotes, null);

  const node = document.createElement('script');
  node.id = '__ideExploreResult';
  node.type = 'application/json';
  node.textContent = JSON.stringify(out);
  document.body.appendChild(node);
})();
</script></body></html>`;
}

// 결과 요약: 영역별로 "오류" (검증 실패) 와 "확인 필요" (경고) 로 나눈다
export function summarizeExplore(raw) {
  if (!raw) return null;
  const withScreen = (x) => (x.screen ? { ...x, when: x.when + ' (' + x.screen + ' 화면)' } : x);
  const regions = Object.values(raw.regions || {}).map((r) => {
    const dead = [...new Set(r.clicks.filter((c) => !c.reacted && !c.idle && !c.errors.length).map((c) => (c.screen ? '[' + c.screen + '] ' : '') + c.label))];
    // 숫자 칸 경계값 점검에서 난 오류가 보통 값으로 눌러도 나는 오류면 경계값 문제가 아니므로 하나만 남긴다
    const plain = new Set(r.errors.filter((e) => !/^숫자 칸에/.test(e.when || '')).map((e) => e.message));
    r = { ...r, errors: r.errors.filter((e) => !/^숫자 칸에/.test(e.when || '') || !plain.has(e.message)) };
    return {
      id: r.id,
      filled: r.filled,
      clicked: r.clicks.length,
      errors: r.errors,
      deadButtons: dead,
      // 입력한 내용은 저장되는데 새로고침하면 화면이 처음으로 돌아가면 오류.
      // 버튼으로 만든 결과(뽑기 결과 등)는 일부러 저장하지 않는 앱이 많아 "확인 필요"로만 둔다
      // 저장된 입력값이 새로고침 뒤 칸에 다시 채워지지 않는 것(kind: 'input')도 오류
      // 새로고침해야 다른 영역이 바꾼 데이터가 보이는 것(kind: 'stale')도 오류
      reloadReverted: r.reload.filter((x) => x.when === '입력' || x.kind === 'input' || x.kind === 'stale').map(withScreen),
      reloadWarnings: r.reload.filter((x) => x.when !== '입력' && x.kind !== 'input' && x.kind !== 'stale').map(withScreen),
      // 확인 필요: 반복 타이머·처리기 누수, 저장값 모양이 다를 때 멈춤
      warnings: r.warnings || [],
      // 보안: 입력 글자가 HTML 태그·javascript: 링크로 들어감 (오류)
      security: r.security || [],
      // 계산·자료 처리 점검 (level: 'error' | 'warn')
      logic: r.logic || [],
      clicks: r.clicks,
    };
  });
  const errorCount = regions.reduce((n, r) => n + r.errors.length + r.reloadReverted.length + r.security.length + r.logic.filter((x) => x.level === 'error').length, 0) + (raw.pageErrors || []).length;
  const warnCount = regions.reduce((n, r) => n + r.deadButtons.length + r.reloadWarnings.length + r.warnings.length + r.logic.filter((x) => x.level !== 'error').length, 0);
  return { regions, pageErrors: raw.pageErrors || [], notes: raw.notes || [], screens: raw.screens || [], seed: raw.seed || null, seedItems: raw.seedItems || null, clicks: raw.clicks || 0, errorCount, warnCount, ok: errorCount === 0 };
}

// 점검용 예시 자료(seed.json)를 [[저장 키, 글자 값], ...] 로 바꾼다. { "키": 값 } 또는 { "localStorage": { "키": 값 } }
export function seedItems(seed) {
  if (!seed || typeof seed !== 'object' || Array.isArray(seed)) return null;
  const map = seed.localStorage && typeof seed.localStorage === 'object' && !Array.isArray(seed.localStorage) ? seed.localStorage : seed;
  const items = Object.entries(map).filter(([k]) => k && !/^(__ide|ide-)/.test(k)).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]);
  return items.length ? items : null;
}

export async function exploreProject(project, browser, { timeoutMs = 300000, seed, focus = null, signal = null } = {}) {
  const appHtml = await buildApp(project, { preview: false, inject: APP_HOOK, teacher: 'check' });
  if (seed === undefined && project.readSeed) seed = await project.readSeed().catch(() => null);
  const page = explorerPage({ seed: seedItems(seed), focus });
  const srv = http.createServer((req, res) => {
    // 탐색기가 "진짜 시간" 을 기다릴 때 쓴다 (가상 시간은 창 사이 BroadcastChannel 메시지를 기다려 주지 않지만 네트워크 요청은 기다려 줌)
    if (req.url.startsWith('/__wait')) {
      const ms = Math.min(2000, Number(new URL(req.url, 'http://x').searchParams.get('ms')) || 100);
      return setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); }, ms);
    }
    const isApp = req.url.startsWith('/app');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(isApp ? appHtml : page);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  try {
    const dom = await new Promise((resolve, reject) => {
      execFile(browser, [
        '--headless=new', ...SANDBOX_ARGS, '--disable-gpu', '--no-first-run', '--no-default-browser-check',
        '--window-size=1400,900',
        '--virtual-time-budget=600000',
        '--dump-dom',
        `http://127.0.0.1:${port}/`,
      ], { timeout: timeoutMs, maxBuffer: 15 * 1024 * 1024, ...(signal ? { signal } : {}) }, (err, stdout) => {
        if (err && !stdout) return reject(err);
        resolve(String(stdout || ''));
      });
    });
    const m = dom.match(/<script id="__ideExploreResult" type="application\/json">([\s\S]*?)<\/script>/);
    return m ? summarizeExplore(JSON.parse(m[1])) : { error: '탐색 점검 결과를 받지 못했습니다 (시간 초과)' };
  } finally {
    srv.close();
  }
}
