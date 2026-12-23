// 레이아웃 + 영역별 파일 → 실행 가능한 단일 HTML
// 각 영역의 CSS 는 @scope 로 감싸서 다른 영역에 새지 않게 하고,
// JS 는 (root, app) 을 받는 함수로 감싸서 자기 영역 DOM 만 다루게 한다.

import { flatten, sorted, isContainer, getScreens, compactRows } from '../public/tree.js';
import { isOverlayHtml } from './features.js';
import { skillsRuntime, skillsCss } from '../public/skills.js';
import { teacherRuntime, teacherCss } from './teacher-runtime.js';
import { devicesOf, phoneOnly } from '../public/screen-devices.js';
import { OUTBOX_RUNTIME } from '../public/outbox-runtime.js';
import { MOVABLE_RUNTIME } from '../public/float-win.js';
import { appStoreKey, appKeyTag } from './app-key.js';
import fsLock from 'node:fs/promises';
import pathLock from 'node:path';

export const TEACHER_LOCK_FILE = '.sessions/teacher-lock.json';
// 내보낼 때 선생님이 정한 잠금 숫자(지문). 없으면 null
export async function readTeacherLock(project) {
  try { return JSON.parse(await fsLock.readFile(pathLock.join(project.root, TEACHER_LOCK_FILE), 'utf8')); } catch { return null; }
}

// 서로 다른 영역이 통신할 때 쓰는 공용 런타임.
// 가져온 앱이 전역 app 을 이미 쓰고 있을 수 있어 내부 이름은 __ideApp, window.app 은 비어 있을 때만 연결
export const RUNTIME = `window.__ideApp = (() => {
  const handlers = {};
  const state = {};
  let currentScreen = '';
  // 앱이 시작되는 동안(모든 영역 스크립트가 실행될 때까지)은 영역 실행 순서 때문에 이벤트를 놓치지 않도록
  // 먼저 보낸 이벤트를 기억했다가 늦게 듣기 시작한 영역에도 전해 준다. 공유 상태(state:키)는 지금 값을 바로 준다.
  let booting = true;
  const early = [];
  // 지금 어느 영역 코드가 돌고 있는지 (점검 도구가 계산 실수를 영역에 붙일 때 씀)
  const call = (fn, data) => {
    const prev = window.__ideActiveRegion;
    window.__ideActiveRegion = fn.__ideRegion || prev || null;
    try { fn(data); } catch (e) { (window.__ideRegionError || ((id, err) => console.error(err)))(fn.__ideRegion || null, e); }
    finally { window.__ideActiveRegion = prev; }
  };
  return {
    state,
    regions: {},
    screens: [],
    get ready() { return !booting; },
    on(evt, fn) {
      if (window.__ideCurrentRegion && !fn.__ideRegion) { try { fn.__ideRegion = window.__ideCurrentRegion; } catch {} }
      (handlers[evt] ||= []).push(fn);
      if (booting) {
        if (evt.startsWith('state:')) {
          const key = evt.slice(6);
          if (Object.prototype.hasOwnProperty.call(state, key)) call(fn, state[key]);
        } else {
          early.filter((e) => e.evt === evt).forEach((e) => call(fn, e.data));
        }
      }
      return () => this.off(evt, fn);
    },
    off(evt, fn) { handlers[evt] = (handlers[evt] || []).filter((f) => f !== fn); },
    emit(evt, data) {
      if (booting && !evt.startsWith('state:') && early.length < 200) early.push({ evt, data });
      [...(handlers[evt] || [])].forEach((fn) => call(fn, data));
    },
    set(key, value) { state[key] = value; this.emit('state:' + key, value); },
    get(key) { return state[key]; },
    // 모든 영역 스크립트가 실행된 뒤 한 번 불린다 → 'app:ready'
    __markReady() { if (!booting) return; booting = false; early.length = 0; this.emit('app:ready'); },
    getScreen() { return currentScreen; },
    navigate(screenId, opts) {
      const nodes = [...document.querySelectorAll('#app > .ide-screen[data-screen]')];
      if (!nodes.length) return false;
      const target = nodes.find((el) => el.dataset.screen === screenId) || nodes[0];
      currentScreen = target.dataset.screen;
      nodes.forEach((el) => {
        const on = el === target;
        el.hidden = !on;
        el.classList.toggle('active', on);
      });
      if (!opts?.silentHash) {
        try { if (location.hash !== '#' + currentScreen) history.replaceState(null, '', '#' + currentScreen); } catch {}
      }
      this.set('screen', currentScreen);
      this.emit('screen:change', currentScreen);
      return true;
    },
    // 나눠진 여러 영역을 한 root 처럼 다루는 객체 (형제로 나눈 영역의 기존 script.js 용)
    multiRoot(ids) {
      const els = () => ids.map((id) => this.regions[id]).filter(Boolean);
      return {
        get elements() { return els(); },
        get firstElement() { return els()[0]; },
        querySelector(s) { for (const e of els()) { const m = e.querySelector(s); if (m) return m; } return null; },
        querySelectorAll(s) { return els().flatMap((e) => [...e.querySelectorAll(s)]); },
        getElementsByClassName(c) { return els().flatMap((e) => [...e.getElementsByClassName(c)]); },
        addEventListener(...a) { els().forEach((e) => e.addEventListener(...a)); },
        removeEventListener(...a) { els().forEach((e) => e.removeEventListener(...a)); },
        contains(n) { return els().some((e) => e.contains(n)); },
        get classList() { return els()[0].classList; },
        get style() { return els()[0].style; },
        get dataset() { return els()[0].dataset; },
      };
    },
  };
})();
if (!window.app || window.app instanceof Element) window.app = window.__ideApp; // <div id="app"> 도 window.app 으로 잡히므로`
  + '\n' + MOVABLE_RUNTIME // 🪟 창(<dialog> 등)을 제목 줄로 끌어 옮기기 (가운데 뜬 창이 뒤를 가리면 옮겨 보게)
  + '\n' + OUTBOX_RUNTIME; // 📮 보낼 것 대기함 (연결이 끊겨도 보낼 것을 잃지 않게)

// 실사용 오류 수집기 (내보낸 앱에만 들어감): 앱을 쓰다가 난 오류를 이 브라우저의 localStorage 에 모아 둔다.
// 학생 화면에는 아무것도 보이지 않는다. 선생님은 Ctrl+Shift+E (또는 💾 백업 메뉴)로 오류 기록 파일을 받아
// 웹앱제작기의 🐞 실사용 오류 에서 가져오면, 해당 영역 자동 수정(Auto-Heal)에 쓰인다.
export const FIELD_ERRORS = `<script>
(() => {
  // 저장 이름: 처음 나눠 줄 때 붙박은 이름표(window.__ideAppKey, lib/app-key.js)가 있으면 그것, 없으면 제목 (예전에 내보낸 앱과 같게)
  const KEY = '__ideErrors:' + String(window.__ideAppKey || document.title || 'app').trim();
  const MAX = 30;
  let ls = null;
  try { ls = window.localStorage; ls.getItem(KEY); } catch { ls = null; }
  const load = () => { try { return JSON.parse((ls && ls.getItem(KEY)) || '[]'); } catch { return []; } };
  const recent = [];
  const describe = (el) => {
    if (!el || !el.closest) return '';
    const region = el.closest('section[data-region]');
    // 화면에 보이는 글자(학생 이름·점수 등)는 남기지 않는다: 만든 사람이 붙인 이름표(aria-label·title)와 id·class 만
    const t = (el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 20);
    const cls = el.classList && el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '';
    return (region ? '[' + region.dataset.region + '] ' : '') + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls + (t ? ' "' + t + '"' : '');
  };
  const remember = (kind) => (e) => {
    const el = e.target && e.target.closest ? e.target.closest('button,a,input,select,textarea,[role=button],[onclick],label') || e.target : null;
    const d = describe(el);
    if (!d) return;
    const line = kind + ' ' + d;
    if (recent[recent.length - 1] === line) return;
    recent.push(line);
    if (recent.length > 5) recent.shift();
  };
  document.addEventListener('click', remember('클릭'), true);
  document.addEventListener('change', remember('입력'), true);
  const record = (region, message, stack) => {
    message = String(message || '알 수 없는 오류').slice(0, 300);
    if (/ResizeObserver loop|Script error\\.?$/.test(message)) return;
    const list = load();
    const now = new Date().toISOString();
    const screen = (window.__ideApp && window.__ideApp.getScreen && window.__ideApp.getScreen()) || '';
    const hit = list.find((x) => x.region === region && x.message === message);
    if (hit) { hit.count = (hit.count || 1) + 1; hit.last = now; hit.recent = recent.slice(); }
    else list.push({ region, message, stack: String(stack || '').split('\\n').slice(0, 4).join('\\n'), first: now, last: now, count: 1, screen, recent: recent.slice() });
    list.sort((a, b) => (a.last < b.last ? 1 : -1));
    try { if (ls) ls.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch {}
  };
  window.__ideRegionError = (id, e) => {
    console.error('[' + id + ']', e);
    if (e && typeof e === 'object') { if (e.__ideRecorded) return; try { e.__ideRecorded = true; } catch {} }
    record(id, e && e.message, e && e.stack);
  };
  // 영역 스크립트가 등록한 이벤트 처리기·타이머에서 난 오류가 어느 영역 것인지 알 수 있게 감싼다
  const wrapped = new WeakMap();
  const guard = (fn, region) => {
    if (typeof fn !== 'function' || !region) return fn;
    if (wrapped.has(fn)) return wrapped.get(fn);
    const g = function (...a) {
      let r;
      const prev = window.__ideActiveRegion;
      window.__ideActiveRegion = region;
      try { r = fn.apply(this, a); }
      catch (e) { window.__ideRegionError(region, e); throw e; }
      finally { window.__ideActiveRegion = prev; }
      // async 처리기(await 하다 실패)도 어느 영역 것인지 남긴다. 여기서 받아 두므로 unhandledrejection 은 다시 나지 않는다
      if (r && typeof r.then === 'function') r.then(null, (e) => window.__ideRegionError(region, e instanceof Error ? e : new Error(String(e))));
      return r;
    };
    wrapped.set(fn, g);
    return g;
  };
  const ET = EventTarget.prototype;
  const add = ET.addEventListener, remove = ET.removeEventListener;
  ET.addEventListener = function (type, fn, opt) { return add.call(this, type, guard(fn, window.__ideCurrentRegion), opt); };
  ET.removeEventListener = function (type, fn, opt) { return remove.call(this, type, (fn && wrapped.get(fn)) || fn, opt); };
  for (const name of ['setTimeout', 'setInterval']) {
    const orig = window[name];
    window[name] = function (fn, ...rest) { return orig.call(this, guard(fn, window.__ideCurrentRegion), ...rest); };
  }
  window.addEventListener('error', (e) => { if (e.error && e.error.__ideRecorded) return; record(null, e.message, e.error && e.error.stack); });
  window.addEventListener('unhandledrejection', (e) => record(null, (e.reason && e.reason.message) || e.reason || 'Promise 오류', e.reason && e.reason.stack));
  const api = window.__ideFieldErrors = {
    list: load,
    count: () => load().length,
    clear() { try { if (ls) ls.removeItem(KEY); } catch {} },
    report() { return { kind: 'webapp-error-report', version: 1, app: (document.title || 'app').trim(), exportedAt: new Date().toISOString(), userAgent: navigator.userAgent, errors: load() }; },
    download() {
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const name = (document.title || 'app').trim().replace(/[\\\\/:*?"<>|]+/g, ' ') + '-오류기록-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.json';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(api.report(), null, 2)], { type: 'application/json' }));
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      return name;
    },
  };
  // 선생님용 단축키: Ctrl+Shift+E → 오류 기록 파일 받기
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'E' || e.key === 'e')) {
      e.preventDefault();
      if (!api.count()) { try { alert('기록된 오류가 없습니다.'); } catch {} return; }
      api.download();
    }
  });
})();
</script>`;

// 편집기 안 숨은 창(점검·실행 오류 확인·칸 재기·품질 보기)에서 앱 코드가 돌 때 선생님 브라우저에 진짜로 일어나면 안 되는 것을 막는다.
// 동작 테스트 실행기와 ?check=1 숨은 창이 함께 쓴다 (앱 5개 시뮬레이션: 확인 창 300번 넘게·모르는 CSV 29개)
const QUIET_BODY = `// 편집기 안 숨은 창에서 점검할 때, 앱의 확인 창·알림 창·인쇄·새 창·내려받기·바깥 전송이 선생님 브라우저에서
  // 진짜로 일어나지 않게 막는다 (점검·고치기 도중 확인 창이 10번 넘게 뜨고 내려받기 폴더에 모르는 CSV 가 생겼다, 2026-12-14).
  // 머리 없는 점검(app-verify·explore)과 같게: 확인은 "예" 로 누른 것으로 본다
  try {
    window.alert = () => {};
    window.confirm = () => true;
    window.prompt = (m, d) => (d == null ? '' : String(d));
    window.print = () => {};
    window.open = () => null;
    const aClick = HTMLAnchorElement.prototype.click;
    const isDownload = (a) => !!a && (a.hasAttribute('download') || /^(blob|data):/i.test(a.getAttribute('href') || ''));
    HTMLAnchorElement.prototype.click = function () { if (isDownload(this)) return; return aClick.call(this); };
    document.addEventListener('click', (e) => { const a = e.target && e.target.closest && e.target.closest('a[href]'); if (a && (isDownload(a) || !a.getAttribute('href').startsWith('#'))) e.preventDefault(); }, true);
    const inputClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { if (this.type === 'file') return; return inputClick.call(this); };
    if (window.showSaveFilePicker) window.showSaveFilePicker = () => Promise.reject(new DOMException('점검 중에는 저장하지 않아요', 'AbortError'));
    const external = (u) => { try { return new URL(String(u), location.href).origin !== location.origin; } catch { return false; } };
    const origFetch = window.fetch;
    window.fetch = function (input, init) {
      const u = typeof input === 'string' ? input : (input && input.url) || String(input);
      if (external(u)) return Promise.reject(new TypeError('Failed to fetch (점검 중에는 바깥으로 보내지 않음)'));
      return origFetch.apply(this, arguments);
    };
    if (navigator.sendBeacon) { const sB = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => (external(u) ? false : sB(u, d)); }
  } catch {}`;
export function quietScript() {
  return `<script>\n(() => {\n  ${QUIET_BODY}\n})();\n</script>`;
}

// 점검 실행기 두 곳(미리보기 안 testRunnerScript · 머리 없는 브라우저의 lib/app-verify.js verifyRunnerScript)이 함께 쓰는 동작.
// 문자열로 페이지에 넣으므로 바깥 이름을 쓰지 않는다 (sleep 만 실행기가 먼저 정해 둔다)
// ── 점검 순서의 글자·값 확인 (expectText·expectValue) ──
// 숫자 표기만 다른 것은 같은 값으로 본다: "2 cm" ↔ "2.00 cm", "1,000" ↔ "1000", 기대 "3.333" ↔ 화면 "3.33"(화면이 보여 주는 자리로 반올림).
// 값이 다른 것(2.4 ↔ 2.5, 12 ↔ 15)은 그대로 실패. AI 가 짠 점검 순서가 자릿수·쉼표·띄어쓰기를 짐작으로 적어
// 멀쩡한 칸을 "고칠 곳"으로 잡던 헛경보를 줄인다 (2026-12-22 진짜 AI 로 써 본 결과).
// 아래 함수들은 글(toString)로 미리보기 페이지에 들어가므로 바깥 이름을 쓰지 않는다 (서로만 부름).
export function ideNumNorm(t) {
  return String(t == null ? '' : t)
    .replace(/\u2212/g, '-') // − (수학 빼기 기호) → -
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1') // 1,000 → 1000
    .replace(/(\d+\.\d*?)0+(?!\d)/g, '$1').replace(/(\d)\.(?!\d)/g, '$1') // 2.50 → 2.5, 2.00 → 2
    .replace(/(\d)\s+(?=[^\d\s])/g, '$1') // "2 cm" → "2cm" (숫자와 단위 사이 띄어쓰기)
    .replace(/\s+/g, ' ').trim();
}
export function ideTextHas(actual, expected) {
  const a = String(actual == null ? '' : actual);
  const e = String(expected == null ? '' : expected);
  if (a.includes(e)) return true;
  const na = ideNumNorm(a);
  if (na.includes(ideNumNorm(e))) return true;
  // 기대한 숫자가 화면보다 자릿수가 많으면, 화면이 보여 주는 자리로 반올림해서 같은지 본다 (화면이 소수 자리를 보여 줄 때만)
  const plain = (t) => t.replace(/\u2212/g, '-').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const places = (n) => { const m = /\.(\d+)$/.exec(n); return m ? m[1].length : 0; };
  const shown = plain(a).match(/-?\d+\.\d+/g) || [];
  let swapped = false;
  const alt = plain(e).replace(/-?\d+\.\d+/g, (num) => {
    for (const s of shown) {
      const d = places(s);
      if (d < places(num) && Number(num).toFixed(d) === Number(s).toFixed(d)) { swapped = true; return s; }
    }
    return num;
  });
  return swapped && na.includes(ideNumNorm(alt));
}

export const STEP_HELPERS = `
  ${ideNumNorm}
  ${ideTextHas}
  // 고르기 상자(select): 보기 값이 무작위 번호일 때가 많아 "값 → 보이는 글이 같음 → 보이는 글에 들어 있음" 차례로 찾아 고른다
  // (예전에는 el.value = 글 이라 아무것도 골라지지 않고, 앱은 "골라 주세요"라고 했다 — 2026-12-22 대여 장부)
  const ideNorm = (t) => String(t == null ? '' : t).replace(/\\s+/g, ' ').trim();
  const idePickOption = (el, v) => {
    const want = ideNorm(v);
    const opts = [...el.options];
    const hit = opts.find((o) => o.value === String(v))
      || opts.find((o) => ideNorm(o.textContent) === want)
      || (want ? opts.find((o) => !o.disabled && ideNorm(o.textContent).includes(want)) : null);
    if (!hit) {
      const e = new Error('고르기 상자에 "' + v + '" 보기가 없음 (지금 있는 보기: ' + (opts.map((o) => ideNorm(o.textContent)).filter(Boolean).slice(0, 6).join(', ') || '없음') + ')');
      e.noOption = true;
      throw e;
    }
    el.value = hit.value;
    hit.selected = true;
    return ideNorm(hit.textContent) || hit.value;
  };
  // 입력: 고르기 상자는 보기를 고르고, 글 상자는 값을 넣는다. 받을 수 없는 값(날짜 칸에 "어제" 등)은 조용히 비지 않게 알린다
  const ideType = (el, v) => {
    el.focus();
    let said = String(v);
    if (el.tagName === 'SELECT') said = idePickOption(el, v);
    else if (el.isContentEditable && !('value' in el)) el.textContent = v;
    else {
      try { el.value = v; } catch (err) { const e = new Error('이 칸에는 글을 넣을 수 없음 (' + (el.type || el.tagName.toLowerCase()) + ')'); e.badValue = true; throw e; }
      if (String(v) !== '' && String(el.value) === '') { const e = new Error('입력칸이 "' + v + '" 값을 받지 않음 (칸 종류: ' + (el.type || 'text') + ')'); e.badValue = true; throw e; }
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return said;
  };
  // 값 확인: 고르기 상자는 값이나 고른 보기의 글 어느 쪽이 같아도 된다
  // 숫자 표기만 다른 값("2" ↔ "2.0", "1000" ↔ "1,000")도 같은 값
  const ideValueIs = (el, v) => String(el.value) === String(v) || (el.tagName === 'SELECT' && el.selectedIndex >= 0 && ideNorm(el.options[el.selectedIndex].textContent) === ideNorm(v)) || (String(v).trim() !== '' && ideNumNorm(el.value) === ideNumNorm(v));
  // 화면 바꾸기: 안전 확인·로그인·단계 넘기기처럼 조건이 안 되면 앱이 다른 화면으로 돌려보낸다(화면 잠금).
  // 돌려보냈으면 어디로 갔는지 알려 준다 ('' 이면 제대로 들어간 것)
  const ideGo = async (id, wait) => {
    const app = window.__ideApp;
    app.navigate(id, { silentHash: true });
    await sleep(wait);
    const now = app.getScreen ? app.getScreen() : id;
    return (app.screens || []).some((x) => x.id === id) && now !== id ? now : '';
  };
  const ideScreenTitle = (id) => { const sc = (window.__ideApp && window.__ideApp.screens || []).find((x) => x.id === id); return (sc && sc.title) || id; };
  const ideGatedError = (id, to) => { const e = new Error('"' + ideScreenTitle(id) + '" 화면에 들어가지 못함 — 앱이 "' + ideScreenTitle(to) + '" 화면으로 돌려보냄 (먼저 채워야 하는 조건이 있는 화면)'); e.gated = true; return e; };
  // 잠긴 화면을 화면만 열어 보기: 앱에 알리지 않고(이벤트 없이) 그 화면 상자만 보이게 한다 → 배치·빈 화면만 잴 때
  const ideForceShow = (id) => {
    for (const el of document.querySelectorAll('#app > .ide-screen[data-screen]')) { const on = el.dataset.screen === id; el.hidden = !on; el.classList.toggle('active', on); }
  };
  // 왜 안 보이는지: 닫힌 팝업(dialog)·접힌 칸(details)·hidden 속성 안에 있으면 "처음에는 안 보이는 것이 맞는" 요소다
  const ideHiddenBy = (el) => {
    if (!el || !el.closest) return '';
    if (el.closest('dialog:not([open])')) return 'dialog';
    try { if (el.closest('[popover]:not(:popover-open)')) return 'popover'; } catch (err) {}
    const d = el.closest('details:not([open])');
    if (d && !(el.closest('summary') && el.closest('summary').parentElement === d)) return 'details';
    if (el.closest('[hidden]')) return el.closest('.ide-screen[hidden]') ? 'screen' : 'hidden';
    return '';
  };
`;

// 동작 테스트 실행기: 미리보기 페이지 안에서 단계를 실행하고 결과를 부모(편집기)에 알린다.
// 단계: navigate / role(학생·선생님 바꾸기) / click / type / select(고르기 상자) / wait / expectText / expectValue / expectVisible / expectCount
export function testRunnerScript(test, index) {
  return `<script>
(() => {
  const test = ${JSON.stringify(test).replace(/</g, '\\u003c')};
  const errors = [];
  const prevHook = window.__ideRegionError;
  window.__ideRegionError = (id, e) => { errors.push('[' + id + '] ' + e.message); prevHook && prevHook(id, e); };
  window.addEventListener('error', (e) => errors.push(e.message));
  ${QUIET_BODY}
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  ${STEP_HELPERS}
  // 칸이 그려지는지만 보는 기본 시험(auto)은 잠긴 화면을 화면만 열어서 본다 (lib/app-verify.js 와 같게)
  const autoTest = Boolean(test.auto);
  const ensureScreen = async (el) => {
    const sc = el?.closest?.('.ide-screen[data-screen]');
    if (sc && sc.hidden && window.__ideApp?.navigate) {
      const to = await ideGo(sc.dataset.screen, 80);
      if (!to) return;
      if (!autoTest) throw ideGatedError(sc.dataset.screen, to);
      ideForceShow(sc.dataset.screen);
      await sleep(30);
    }
  };
  const find = async (sel) => {
    for (let i = 0; i < 30; i++) { const el = document.querySelector(sel); if (el) return el; await sleep(100); }
    throw new Error('요소를 찾지 못함: ' + sel);
  };
  // 보이는지: display:none·닫힌 details/dialog·visibility:hidden 이 아니면 보임 (창이 가려져 크기가 0 으로 재지는 경우에도 정확하게)
  const visible = (el) => !!el && (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const run = async (s) => {
    const v = s.value ?? '';
    switch (s.action) {
      case 'navigate': {
        if (!window.__ideApp?.navigate) throw new Error('화면 전환 런타임이 없습니다');
        const to = await ideGo(v, 120);
        if (!to) return '화면 이동: ' + v;
        if (!autoTest) throw ideGatedError(v, to);
        ideForceShow(v);
        await sleep(30);
        return '화면만 열어 봄(들어가려면 조건이 있는 화면): ' + v;
      }
      case 'role': { const t = window.__ideApp && window.__ideApp.teacher; if (!t || !t.as) return '역할 바꾸기 없음'; t.as(v === 'teacher' ? 'teacher' : 'student'); await sleep(120); return '역할: ' + (v === 'teacher' ? '선생님' : '학생'); }
      case 'click': { const el = await find(s.selector); await ensureScreen(el); el.click(); await sleep(150); return '클릭'; }
      case 'type':
      case 'select': { const el = await find(s.selector); await ensureScreen(el); const said = ideType(el, v); await sleep(100); return (el.tagName === 'SELECT' ? '고름 "' : '입력 "') + said + '"'; }
      case 'wait': await sleep(Number(v) || 300); return v + 'ms 기다림';
      case 'expectText': { const el = await find(s.selector); await ensureScreen(el); let t = ''; for (let i = 0; i < 20; i++) { t = el.textContent.replace(/\\s+/g, ' ').trim(); if (ideTextHas(t, v)) return '글자 확인'; await sleep(100); } throw new Error('"' + v + '" 가 없음 (실제: "' + t.slice(0, 80) + '")'); }
      case 'expectValue': { const el = await find(s.selector); await ensureScreen(el); if (ideValueIs(el, v)) return '값 확인'; throw new Error('값이 "' + v + '" 이 아님 (실제: "' + el.value + '")'); }
      case 'expectVisible': { const el = await find(s.selector); await ensureScreen(el); for (let i = 0; i < 20; i++) { if (visible(el)) return '보임'; await sleep(100); } throw new Error('보이지 않음'); }
      case 'expectCount': { const n = document.querySelectorAll(s.selector).length; if (n === Number(v)) return n + '개'; throw new Error(v + '개가 아니라 ' + n + '개'); }
      default: throw new Error('모르는 단계: ' + s.action);
    }
  };
  window.addEventListener('load', async () => {
    await sleep(300);
    const results = [];
    for (const s of test.steps || []) {
      try { results.push({ ok: true, msg: await run(s) }); }
      catch (e) { results.push({ ok: false, msg: e.message }); break; }
    }
    await sleep(100);
    parent.postMessage({ type: 'test-result', index: ${index}, results, errors }, '*');
  });
})();
</script>`;
}

// overrides: { 영역ID: { html, css, js } } — 검토 중인 AI 결과를 저장하지 않고 미리보기할 때
// inject: <head> 끝에 덧붙일 내용 (동작 테스트 실행기 등)
// teacher: 🧑‍🏫 선생님 모드 — 'open' 은 처음부터 선생님으로(미리보기 기본), 'check' 는 거기에 🧑‍🏫 단추도 빼고(자동 점검), 'lock' 은 내보낸 앱처럼 잠근 채로
export async function buildApp(project, { preview = false, overrides = {}, inject = '', noFieldErrors = false, teacher = preview ? 'open' : 'lock' } = {}) {
  const layout = await project.getLayout();
  const { grid } = layout;
  const flow = layout.mode === 'flow';
  const [globalCss, headHtml, appJs, skills, moduleOverrides] = await Promise.all([
    project.readShared('css'),
    project.readShared('head'),
    project.readShared('js'),
    project.readSkills ? project.readSkills() : null,
    project.readModuleOverrides ? project.readModuleOverrides() : {},
  ]);
  // 가져온 앱(문서 흐름)은 원래 모습을 지키기 위해 인쇄 CSS 는 넣지 않는다 (스킬 기능 자체는 쓸 수 있음)
  const skillCss = flow ? '' : skillsCss(skills, moduleOverrides);
  const skillJs = skillsRuntime(skills, moduleOverrides);
  const all = flatten(layout);
  const files = {};
  for (const { region } of all) files[region.id] = { ...(await project.readRegion(region.id)), ...overrides[region.id] };
  const regions = all.map(({ region }) => ({ ...region, files: files[region.id] }));

  const placement = [];
  // 화면 맨 아래 한 줄을 다 차지하는 탭·메뉴 칸: 휴대폰에서는 화면 아래에 붙여 늘 보이게 한다
  // 맨 위 줄 전체를 차지하는 낮은 머리글 칸은 휴대폰에서 내용만큼만 높이를 갖게 한다(빈 띠가 생기지 않게)
  const barIds = new Map();
  // 맨 위 줄의 '탭만 있는 칸'(위쪽 탭): 휴대폰에서는 아래 탭 칸처럼 화면 아래에 붙인다 (탭이 옆으로 잘려 밀어야 보이던 문제)
  const topTabs = new Set();
  // 옆 메뉴 칸(sideMenuIds): 휴대폰 배치에서 한 줄(내용 높이)로 줄인다
  const sideMenus = new Set();
  if (!flow) {
    const multi = layout.screens?.length > 1;
    for (const sc of getScreens(layout)) {
      const g = sc.grid || grid;
      const bottoms = bottomBarIds(sc.regions || [], g, files, multi ? sc.breakpoints : layout.breakpoints);
      for (const id of bottoms) barIds.set(id, 'bottom');
      // 휴대폰 배치를 따로 정한 화면: 탭만 든 칸이 그 배치에서 맨 아래에 있을 때만 붙인다 (글 맨 끝까지 내려야 탭이 보이던 것)
      const mob = sc.breakpoints?.mobile?.regions;
      const mobBottom = mob ? Math.max(0, ...Object.values(mob).map((p) => p.y + p.h)) : 0;
      if (multi && !bottoms.length) for (const id of topTabIds(sc.regions || [], g, files)) { if (mob && !(mob[id] && mob[id].y + mob[id].h >= mobBottom)) continue; barIds.set(id, 'bottom'); topTabs.add(id); }
      for (const id of topBarIds(sc.regions || [], g, files)) if (!barIds.has(id)) barIds.set(id, 'top');
      // 옆 메뉴 칸(왼쪽·오른쪽에 세로로 긴, 화면 이동 단추만 든 칸)도 휴대폰에서는 내용 높이만큼만 — 메뉴 한 줄 밑이 통째로 비던 일
      for (const id of sideMenuIds(sc.regions || [], g, files)) { if (!barIds.has(id)) barIds.set(id, 'top'); sideMenus.add(id); }
    }
  }
  // 안쪽 레이아웃이 있는 영역은 자기 마크업 대신 하위 그리드를 그린다 (자기 CSS/JS 는 그대로 적용)
  const render = (container, root) =>
    sorted(container.regions) // flow 모드는 위→아래 순서가 곧 문서 순서
      .map((r) => {
        // 대화상자만 있는 영역은 칸을 차지하지 않게 문서 흐름에 그대로 둔다
        const overlay = !isContainer(r) && isOverlayHtml(files[r.id].html);
        const contents = (root && flow) || overlay;
        const area = `${r.y + 1} / ${r.x + 1} / span ${r.h} / span ${r.w}`;
        const style = contents ? 'display:contents' : `grid-area:${area}`;
        // 칸 위치는 스타일시트에도 !important 로 넣는다: 영역 스크립트가 root.style.gridColumn 등을 건드려도 칸이 바뀌지 않게
        if (!contents) placement.push(`section[data-region="${r.id}"] { grid-area: ${area} !important; }`);
        const body = isContainer(r) ? innerGrid(r, root && flow, render(r, false)) : files[r.id].html;
        const bar = root && !flow && barIds.has(r.id) ? ` data-ide-bar="${barIds.get(r.id)}"${topTabs.has(r.id) ? ' data-ide-tabs="top"' : ''}` : '';
        return `<section data-region="${r.id}"${bar} style="${style}">\n${body}\n</section>`;
      })
      .join('\n');
  const css = regions.map((r) => scopeCss(r.id, r.files.css)).join('\n');
  const screensList = getScreens(layout);
  const multiScreen = Array.isArray(layout.screens) && layout.screens.length > 1;
  const sections = multiScreen
    ? screensList.map((sc, i) => `<div class="ide-screen${i === 0 ? ' active' : ''}" data-screen="${escapeHtml(sc.id)}"${i === 0 ? '' : ' hidden'}>\n${render(sc, true)}\n</div>`).join('\n')
    : render(screensList[0], true);
  const scripts = regions
    .filter((r) => r.files.js.trim())
    .map(
      // 한 영역 스크립트의 오류가 어느 영역에서 났는지 알 수 있게 영역 이름을 붙여 알린다
      (r) => `<script>/* region: ${r.id} */
window.__ideCurrentRegion = ${JSON.stringify(r.id)};
(function (root, app) {
try {
${r.files.js}
} catch (e) { (window.__ideRegionError || console.error)(${JSON.stringify(r.id)}, e); }
})(${r.jsRoots?.length > 1 ? `__ideApp.multiRoot(${scriptJson(r.jsRoots)})` : `__ideApp.regions[${JSON.stringify(r.id)}]`}, __ideApp);
window.__ideCurrentRegion = null;
</script>`,
    )
    .join('\n');

  // 가져온 앱은 원래 모습 그대로 보이도록 IDE 기본 스타일을 넣지 않는다
  const overlayIds = new Set(all.filter(({ region: r }) => !isContainer(r) && isOverlayHtml(files[r.id].html)).map(({ region: r }) => r.id));
  const bps = flow ? {} : layout.breakpoints || {};
  const screenCss = multiScreen
    ? `*, *::before, *::after { box-sizing: border-box; }\nhtml, body { margin: 0; height: 100%; }\nbody { font-family: system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; }\n#app { min-height: 100vh; height: 100%; }\n#app > .ide-screen[hidden] { display: none !important; }\n${screensList.map((sc) => {
        const g = sc.grid || grid;
        const rows = g.fill ? `repeat(${g.rows}, minmax(0, 1fr))` : `repeat(${g.rows}, minmax(${g.rowHeight || 60}px, auto))`;
        const scope = `.ide-screen[data-screen="${sc.id}"]`;
        const own = sc.breakpoints || {};
        return `${scope} { display: grid; grid-template-columns: repeat(${g.cols}, minmax(0, 1fr)); grid-template-rows: ${rows}; gap: ${g.gap ?? 8}px; ${g.fill ? 'height: 100vh;' : 'min-height: 100vh; align-content: start;'} padding: ${g.gap ?? 8}px; }\n${scope} section[data-region] { min-width: 0; min-height: 0; overflow: auto; position: relative; }`
          + breakpointCss(own, overlayIds, scope, sc.regions || [], sideMenus)
          // 휴대폰 배치를 따로 정하지 않은 화면은 좁은 화면에서 영역을 위→아래 한 줄로 쌓는다 (12칸 그대로 두면 칸이 손가락보다 좁아짐)
          + (own.mobile?.regions ? '' : `\n@media (max-width: ${BREAKPOINTS.mobile}px) {\n  ${scope}, ${scope} .ide-grid { display: flex !important; flex-direction: column; height: auto !important; min-height: 100vh; }\n  ${scope} section[data-region]:not([data-ide-bar]) { min-height: 120px; }\n}`)
          + phoneFrameCss(sc, scope)
          + phoneBarCss(scope, g.gap ?? 8);
      }).join('\n')}\n${PHONE_CSS}`
    : '';
  const baseCss = flow
    ? `#app { display: contents; }\n${placement.join('\n')}`
    : multiScreen
      ? `${screenCss}\n/* 칸 위치 (영역 코드가 바꾸지 못하게) */\n${placement.join('\n')}\n${HIDDEN_CSS}`
      : `${gridCss(grid, { hasMobile: Boolean(bps.mobile) })}\n/* 칸 위치 (영역 코드가 바꾸지 못하게) */\n${placement.join('\n')}${breakpointCss(bps, overlayIds, '#app', screensList[0].regions || [], sideMenus)}${phoneFrameCss(screensList[0], '#app')}${phoneBarCss('#app', grid.gap ?? 8)}\n${PHONE_CSS}\n${HIDDEN_CSS}`;

  // 미리보기는 제작기에서 보던 화면 그대로, 내보낸 앱은 늘 첫 화면에서 연다 (마지막에 보던 '결과 정리'로 열리던 일)
  // 나눠 준 앱(teacher 'lock')은 화면마다 정해 둔 기기를 보고, 첫 화면이 이 기기용이 아니면 이 기기용 첫 학생 화면에서 연다
  // (휴대폰으로 재는 실험 앱이 휴대폰에서 태블릿용 "실험 준비" 화면부터 열리던 것 — 2026-12-23 수업 현장 검증). 점검·미리보기는 예전 그대로
  const deviceStart = !preview && teacher === 'lock' && screensList.some((sc) => devicesOf(sc).length);
  const screenInit = multiScreen
    ? `
(() => {
  const q = new URLSearchParams(location.search).get('screen') || location.hash.replace(/^#/, '');${deviceStart ? `
  const forDevice = () => {
    try {
      const list = (__ideApp.screens || []).filter((s) => s.audience !== 'teacher');
      const first = (__ideApp.screens || [])[0];
      if (!first || !first.devices || !first.devices.length) return '';
      const w = Math.min(window.innerWidth || 9999, (window.screen && window.screen.width) || 9999);
      const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const kinds = w <= ${BREAKPOINTS.mobile} ? ['phone'] : touch && w <= 1400 ? ['tablet', 'laptop'] : w >= 1800 ? ['laptop', 'board', 'tablet'] : ['laptop', 'tablet'];
      if (first.audience !== 'teacher' && first.devices.some((d) => kinds.includes(d))) return '';
      for (const k of kinds) { const hit = list.find((s) => s.devices && s.devices.includes(k)); if (hit) return hit.id; }
    } catch {}
    return '';
  };` : ''}
  __ideApp.navigate(q || ${deviceStart ? 'forDevice() || ' : ''}${scriptJson((preview && layout.activeScreen) || screensList[0].id)}, { silentHash: true, boot: !q });
  window.addEventListener('hashchange', () => { const h = location.hash.replace(/^#/, ''); if (h) __ideApp.navigate(h, { silentHash: true }); });
  window.addEventListener('message', (e) => { if (e.source === parent && parent !== window && e.data?.type === 'switch-screen' && typeof e.data.screen === 'string') __ideApp.navigate(e.data.screen, { silentHash: true }); });${preview ? `
  // 앱 안에서 화면을 옮기면 제작기 미리보기 위 "화면:" 단추도 따라가게 (2026-12-15 앱 5개 시뮬: '측정 기록'에 불이 켜진 채 분석 화면)
  __ideApp.on('screen:change', (s) => { try { if (parent !== window) parent.postMessage({ type: 'screen-changed', screen: s }, '*'); } catch {} });` : ''}
})();`
    : '';

  return `<!doctype html>
<html lang="${escapeHtml(layout.lang || 'ko')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(layout.name)}</title>
${appKeyTag(project.root ? await appStoreKey(project.root) : '')}${preview || noFieldErrors ? '' : FIELD_ERRORS}
${headHtml}
<style>
${baseCss}
</style>
<style>
${teacherCss(layout)}
</style>
<style>
${globalCss}
</style>
<style>
${css}
</style>
${skillCss ? `<style>\n/* 스킬: 인쇄 스타일 */\n${skillCss}\n</style>` : ''}
${preview ? PREVIEW_HELPER : ''}
${inject}
</head>
<body${(layout.bodyAttrs || []).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('')}>
<div id="app">
${sections}
</div>
<script>
${RUNTIME}
document.querySelectorAll('#app section[data-region]').forEach((el) => { __ideApp.regions[el.dataset.region] = el; });
if (window.__ideFieldErrors) __ideApp.errors = window.__ideFieldErrors;${multiScreen ? `\n__ideApp.screens = ${scriptJson(screensList.map((s) => ({ id: s.id, title: s.title || s.id, ...(s.audience === 'teacher' ? { audience: 'teacher' } : {}), ...(devicesOf(s).length ? { devices: devicesOf(s) } : {}) })))};` : ''}
${teacherRuntime({ open: teacher !== 'lock', ui: teacher !== 'check', preset: teacher === 'lock' && project.root ? await readTeacherLock(project) : null })}${screenInit}
</script>
${skillJs ? `<script>/* 스킬 */\n${skillJs}\n</script>` : ''}
${appJs.trim() ? `<script${layout.appJsModule ? ' type="module"' : ''}>\n${appJs}\n</script>` : ''}
${scripts}
<script>__ideApp.__markReady();</script>
</body>
</html>
`;
}

// 높이가 정해진 그리드 칸 안에서는 행을 균등 분배, 문서 흐름 안에서는 내용 높이를 따른다
function innerGrid(r, inFlow, children) {
  const g = r.grid;
  const rows = inFlow ? `repeat(${g.rows}, auto)` : `repeat(${g.rows}, minmax(0, 1fr))`;
  return `<div class="ide-grid" style="display:grid;grid-template-columns:repeat(${g.cols}, minmax(0, 1fr));grid-template-rows:${rows};gap:${g.gap ?? 8}px;${inFlow ? '' : 'height:100%;'}">
${children}
</div>`;
}

// 휴대폰 공통: 한글이 글자 중간에서 끊기지 않게, 그림·영상이 칸 밖으로 넘치지 않게
const PHONE_CSS = `@media (max-width: 600px) {
  html { -webkit-text-size-adjust: 100%; }
  body { word-break: keep-all; overflow-wrap: anywhere; }
  #app { max-width: 100vw; }
  #app section[data-region] :is(img, video, canvas, iframe) { max-width: 100%; }
}`;

// 아래 탭 칸(data-ide-bar)은 휴대폰에서 화면 아래에 붙인다. 아이폰 홈 막대(safe-area)만큼 띄운다
// 📱 휴대폰에서만 쓰는 화면(devices: ['phone']): 넓은 화면(노트북 미리보기 등)에서도 휴대폰 폭으로 가운데에 보인다
function phoneFrameCss(sc, scope) {
  if (!phoneOnly(sc?.devices)) return '';
  return `\n/* 📱 휴대폰에서만 쓰는 화면 */\n@media (min-width: ${BREAKPOINTS.mobile + 1}px) {\n  ${scope} { max-width: 480px; margin-left: auto !important; margin-right: auto !important; box-shadow: 0 0 0 1px rgba(127, 127, 127, .25); }\n}`;
}

function phoneBarCss(scope, gap) {
  return `
@media (max-width: ${BREAKPOINTS.mobile}px) {
  ${scope} > section[data-ide-bar] { min-height: 0 !important; height: auto !important; }
  ${scope} > section[data-ide-bar="bottom"] { position: sticky !important; bottom: 0; z-index: 40; overflow: visible !important; margin: auto -${gap}px -${gap}px; padding-bottom: env(safe-area-inset-bottom, 0px); background: var(--surface, var(--bg, #fff)); box-shadow: 0 -2px 10px rgba(0, 0, 0, .08); }
  /* 위쪽 탭 칸은 휴대폰에서 맨 아래로 옮기고, 탭이 폭을 나눠 가져 모두 보이게 (옆으로 밀지 않게) */
  ${scope} > section[data-ide-tabs="top"] { order: 99; position: sticky !important; bottom: 0; z-index: 40; overflow: visible !important; margin: auto -${gap}px -${gap}px; padding-bottom: env(safe-area-inset-bottom, 0px); background: var(--surface, var(--bg, #fff)); box-shadow: 0 -2px 10px rgba(0, 0, 0, .08); }
  ${scope} > section[data-ide-tabs="top"] :is(nav, [role="tablist"]) { display: flex !important; flex-wrap: nowrap !important; gap: 2px !important; width: 100%; margin: 0; padding: 4px !important; box-sizing: border-box; overflow: visible !important; }
  ${scope} > section[data-ide-tabs="top"] :is(nav, [role="tablist"]) > * { flex: 1 1 0 !important; min-width: 0 !important; margin: 0 !important; padding: 6px 2px !important; font-size: 12px !important; line-height: 1.25; white-space: normal !important; word-break: keep-all; overflow-wrap: anywhere; text-align: center; }
}`;
}

// 화면 맨 아래 줄 전체를 차지하는 낮은 칸 + 그 안에 누를 것(탭·메뉴)이 있으면 '아래 탭 칸'으로 본다.
// 휴대폰 배치를 따로 정했는데 거기서 맨 아래가 아니면 붙이지 않는다
export function bottomBarIds(regions, g, files, bps) {
  const out = [];
  const maxH = Math.max(1, Math.round((g.rows || 12) / 8));
  for (const r of regions) {
    if (isContainer(r) || !files[r.id]) continue;
    if (r.y + r.h < g.rows || r.w < g.cols || r.h > maxH) continue;
    const html = files[r.id].html || '';
    if (isOverlayHtml(html)) continue;
    const taps = (html.match(/<(button|a)\b/gi) || []).length;
    if (!(/<nav\b|role=["']?(tablist|navigation)/i.test(html) || taps >= 2 || (/tab|nav|menu|bottom|footer/i.test(r.id) && taps >= 1))) continue;
    const m = bps?.mobile?.regions?.[r.id];
    if (m && bps.mobile.grid) {
      const bottom = Math.max(...Object.values(bps.mobile.regions).map((p) => p.y + p.h));
      if (m.y + m.h < bottom) continue;
    }
    out.push(r.id);
  }
  // 한 화면에 아래 탭 칸은 하나만 (가장 아래·오른쪽 것 대신 처음 것)
  return out.slice(0, 1);
}

// 맨 위 줄(또는 낮은 머리글 칸 바로 아래 줄) 전체를 차지하는 낮은 칸이 '탭만 있는 칸'인지: <nav>·tablist 이거나 이름이 -tabs/-nav 이고, 누를 것이 2개 이상, 앱 이름·머리글(h1·h2·header)은 없음.
// 앱 이름과 탭이 한 칸에 섞여 있으면 옮기지 않는다 (앱 이름까지 아래로 내려가므로)
export function topTabIds(regions, g, files) {
  if (regions.length < 2) return [];
  const maxH = Math.max(1, Math.round((g.rows || 12) / 6));
  const out = [];
  for (const r of regions) {
    if (isContainer(r) || !files[r.id] || r.w < g.cols || r.h > maxH) continue;
    // 맨 위 줄이거나, 낮은 머리글 칸(앱 이름) 바로 아래 줄 ("제목 아래 탭 줄")
    if (r.y > maxH || !regions.every((o) => o === r || o.y >= r.y || (o.w >= g.cols && o.y + o.h <= r.y))) continue;
    const html = files[r.id].html || '';
    if (isOverlayHtml(html) || /<(h1|h2|header)\b/i.test(html)) continue;
    const taps = (html.match(/<(button|a)\b/gi) || []).length;
    if (taps < 2 || !(/<nav\b|role=["']?(tablist|navigation)/i.test(html) || /(^|-)(tabs?|nav|tabbar)$/i.test(r.id))) continue;
    out.push(r.id);
  }
  return out.slice(0, 1);
}

// 옆 메뉴 칸: 컴퓨터에서는 왼쪽(오른쪽)에 세로로 긴 좁은 칸인데, 안에는 화면을 옮기는 단추만 있는 칸
// (폭이 전체의 1/3 이하·높이가 60% 이상, <nav>·tablist 이거나 이름이 -menu/-nav/-tabs, 누를 것 2개 이상, 입력칸·표·그림판 없음).
// 휴대폰에서는 한 줄로 쌓이면서 단추가 옆으로 눕는데 칸 높이는 컴퓨터 높이를 따라가, 메뉴 한 줄 밑이 크게 비었다
// (2026-12-22 대여 장부: 길잡이 디자인에서 "왼쪽 메뉴"를 고르면 화면마다 약 270px)
export function sideMenuIds(regions, g, files) {
  const out = [];
  for (const r of regions) {
    if (isContainer(r) || !files[r.id]) continue;
    if (r.w > (g.cols || 12) / 3 || r.h < (g.rows || 12) * 0.6) continue;
    const html = files[r.id].html || '';
    if (isOverlayHtml(html) || /<(input|select|textarea|table|canvas|form|video|iframe)\b/i.test(html)) continue;
    const taps = (html.match(/<(button|a)\b/gi) || []).length;
    if (taps < 2 || !(/<nav\b|role=["']?(tablist|navigation)/i.test(html) || /(^|-)(menu|nav|tabs?|tabbar|sidebar)$/i.test(r.id))) continue;
    out.push(r.id);
  }
  return out.slice(0, 1);
}

export function topBarIds(regions, g, files) {
  const maxH = Math.max(1, Math.round((g.rows || 12) / 6));
  return regions.filter((r) => !isContainer(r) && files[r.id] && r.y === 0 && r.w >= g.cols && r.h <= maxH && !isOverlayHtml(files[r.id].html || '')).map((r) => r.id).slice(0, 1);
}

// 화면 크기별 배치 (최상위 영역만). 데스크톱이 기본이고 좁아질수록 덮어쓴다
export const BREAKPOINTS = { tablet: 1024, mobile: 600 };

// regions: 그 화면의 최상위 영역들. 크기별 배치를 정한 뒤 새로 생긴 영역은 맨 아래 한 줄씩 붙인다 (원래 칸 좌표가 남아 겹치지 않게)
// slimIds: 옆 메뉴 칸(sideMenuIds). 휴대폰의 쌓는 배치(스크롤 페이지)에서는 이 칸이 한 줄만 차지하게 하고(줄 높이는 내용만큼)
// 통째로 빈 줄을 없앤다 — 여러 줄을 차지하면 줄마다 최소 높이가 있어 내용이 한 줄이어도 그만큼 비어 보였다. 저장된 배치는 그대로 두고 만들 때만 줄인다
function breakpointCss(bps, overlayIds, scope = '#app', regions = [], slimIds = new Set()) {
  let out = '';
  for (const [name, maxWidth] of Object.entries(BREAKPOINTS)) {
    const bp = bps[name];
    if (!bp?.regions) continue;
    const live = new Set(regions.map((r) => r.id));
    let placed = Object.fromEntries(Object.entries(bp.regions).filter(([id]) => !live.size || live.has(id)).map(([id, p]) => [id, { ...p }]));
    let bottom = Math.max(0, ...Object.values(placed).map((p) => p.y + p.h));
    for (const r of sorted(regions)) {
      if (placed[r.id] || overlayIds.has(r.id)) continue;
      const h = Math.max(2, Math.min(r.h || 2, 6));
      placed[r.id] = { x: 0, y: bottom, w: bp.grid.cols || 12, h };
      bottom += h;
    }
    let rowsNeeded = Math.max(bp.grid.rows || 1, bottom);
    // 옆 메뉴 칸이 차지한 줄: 내용 높이로 고정한다 (화면보다 짧은 쪽에서 남는 높이를 줄마다 나눠 가질 때 메뉴 줄까지 늘어나 다시 비어 보이지 않게)
    const barRows = new Set();
    if (name === 'mobile' && !bp.grid.fill) {
      for (const [id, p] of Object.entries(placed)) if (slimIds.has(id) && p.w >= (bp.grid.cols || 12)) p.h = 1;
      const packed = compactRows({ grid: { ...bp.grid, rows: rowsNeeded }, regions: placed }, { skip: [...overlayIds] });
      placed = packed.regions;
      rowsNeeded = packed.grid.rows;
      for (const [id, p] of Object.entries(placed)) if (slimIds.has(id) && p.h === 1 && p.w >= (bp.grid.cols || 12)) barRows.add(p.y);
    }
    const g = { ...bp.grid, rows: rowsNeeded };
    const track = `minmax(${g.rowHeight || 48}px, auto)`;
    const rows = g.fill
      ? `repeat(${g.rows}, minmax(0, 1fr))`
      : barRows.size
        ? Array.from({ length: g.rows }, (_, y) => (barRows.has(y) ? 'max-content' : track)).join(' ')
        : `repeat(${g.rows}, ${track})`;
    const areas = Object.entries(placed)
      .filter(([id]) => !overlayIds.has(id))
      .map(([id, p]) => `  ${scope} > section[data-region="${id}"] { grid-area: ${p.y + 1} / ${p.x + 1} / span ${p.h} / span ${p.w} !important; }`)
      .join('\n');
    out += `
/* ${name} (≤ ${maxWidth}px) */
@media (max-width: ${maxWidth}px) {
  html, body { height: ${g.fill ? '100%' : 'auto'}; }
  ${scope} { display: grid !important; grid-template-columns: repeat(${g.cols}, minmax(0, 1fr)); grid-template-rows: ${rows}; height: ${g.fill ? '100vh' : 'auto'} !important; min-height: 100vh; }${name === 'mobile' ? `\n  ${scope} .ide-grid { display: flex !important; flex-direction: column; height: auto !important; }` : ''}
${areas}
}`;
  }
  return out;
}

// 영역 CSS 의 display(.x { display: flex })가 hidden 속성을 이겨 숨긴 칸·폼이 늘 보이는 일을 막는다 (2026-12-09 식는 물 앱)
export const HIDDEN_CSS = '/* hidden 속성은 늘 숨김 */\nsection[data-region][hidden], section[data-region] [hidden] { display: none !important; }';

function gridCss(grid, { hasMobile = false } = {}) {
  const rows = grid.fill
    ? `repeat(${grid.rows}, minmax(0, 1fr))`
    : `repeat(${grid.rows}, minmax(${grid.rowHeight}px, auto))`;
  return `*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; ${grid.fill ? 'height: 100%;' : ''} }
body { font-family: system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; }
#app {
  display: grid;
  grid-template-columns: repeat(${grid.cols}, minmax(0, 1fr));
  grid-template-rows: ${rows};
  gap: ${grid.gap}px;
  ${grid.fill ? 'height: 100vh;' : 'min-height: 100vh; align-content: start;'}
  padding: ${grid.gap}px;
}
#app section[data-region] { min-width: 0; min-height: 0; overflow: auto; position: relative; }
${hasMobile
    // 모바일 배치를 따로 정했으면 안쪽 레이아웃만 세로로 쌓는다
    ? `@media (max-width: 600px) {
  #app .ide-grid { display: flex !important; flex-direction: column; height: auto !important; }
}`
    // 정하지 않았으면 좁은 화면에서는 전부 세로로 쌓는다
    : `@media (max-width: ${BREAKPOINTS.mobile}px) {
  #app, #app .ide-grid { display: flex !important; flex-direction: column; height: auto !important; }
  #app section[data-region]:not([data-ide-bar]) { min-height: 120px; }
}`}`;
}

// 미리보기에서 영역 경계 표시 + 요소 직접 선택(Inspect-to-Edit) + 에러를 부모 창에 전달
const PREVIEW_HELPER = `<style>
body.show-regions [data-region] { outline: 1px dashed rgba(99,102,241,.6); outline-offset: -1px; }
body.ide-inspect-on, body.ide-inspect-on * { cursor: crosshair !important; }
@keyframes __ideBusyPulse {
  0%, 100% { box-shadow: inset 0 0 0 2px #5b5bd6, 0 0 0 0 rgba(91,91,214,.35); }
  50% { box-shadow: inset 0 0 0 2px #7c3aed, 0 0 0 6px rgba(91,91,214,.15); }
}
section[data-region].ide-busy {
  outline: 2px dashed #5b5bd6 !important;
  outline-offset: -2px;
  animation: __ideBusyPulse 1.3s ease-in-out infinite;
}
section[data-region].ide-busy::after {
  content: "⚡ 작업 중…";
  position: sticky; top: 6px; float: right; margin: 6px 6px 0 0; z-index: 2147483640;
  background: #5b5bd6; color: #fff; font: 700 11px/1.3 system-ui, "Malgun Gothic", sans-serif;
  padding: 3px 8px; border-radius: 999px; pointer-events: none;
  box-shadow: 0 2px 8px rgba(91,91,214,.4);
}
#__ideInspectBox {
  position: fixed; pointer-events: none; z-index: 2147483646; display: none;
  border: 2px solid #5b5bd6; background: rgba(91,91,214,.14); border-radius: 3px;
  box-shadow: 0 0 0 1px rgba(255,255,255,.7);
}
#__ideInspectTip {
  position: fixed; pointer-events: none; z-index: 2147483647; display: none;
  background: #1f2430; color: #fff; font: 11px/1.4 ui-monospace, Consolas, monospace;
  padding: 2px 6px; border-radius: 4px; white-space: nowrap; max-width: 80vw; overflow: hidden; text-overflow: ellipsis;
}
/* 🔭 만드는 중간 과정 보기: 만드는 동안 칸마다 지금 하는 일을 칸 위에 얹는다 (누르는 것은 그대로 앱으로 — pointer-events 없음) */
body.ide-live-on section[data-region].ide-busy { outline: none !important; animation: none !important; }
body.ide-live-on section[data-region].ide-busy::after { display: none !important; }
#__ideLive { position: fixed; inset: 0; pointer-events: none; z-index: 2147483600; overflow: hidden; }
#__ideLive .lv { position: fixed; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; border-radius: 8px; overflow: hidden; pointer-events: none;
  font: 12px/1.35 system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; }
#__ideLive .lv-chip { align-self: flex-start; margin: 6px; padding: 3px 10px; border-radius: 999px; background: #5b5bd6; color: #fff; font-weight: 700; font-size: 11.5px;
  box-shadow: 0 2px 8px rgba(40,40,120,.3); max-width: calc(100% - 12px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#__ideLive .lv.think, #__ideLive .lv.write { border: 2px solid #5b5bd6; animation: __ideLvPulse 1.6s ease-in-out infinite; }
#__ideLive .lv.fix { border: 2px solid #d97706; animation: __ideLvPulseFix 1.6s ease-in-out infinite; }
#__ideLive .lv.fix .lv-chip { background: #d97706; }
#__ideLive .lv.check { border: 2px dashed #0284c7; }
#__ideLive .lv.check .lv-chip { background: #0284c7; }
#__ideLive .lv.wait { border: 2px dashed rgba(91,91,214,.38); }
#__ideLive .lv.wait .lv-chip { background: rgba(255,255,255,.94); color: #45458a; box-shadow: none; border: 1px solid rgba(91,91,214,.3); font-weight: 600; }
#__ideLive .lv.wait.empty { background: linear-gradient(100deg, rgba(91,91,214,.03) 30%, rgba(91,91,214,.13) 50%, rgba(91,91,214,.03) 70%) 0 0 / 300% 100%; animation: __ideLvShimmer 1.8s linear infinite; }
#__ideLive .lv.done { border: 2px solid #16a34a; animation: __ideLvDone 2.2s ease-out forwards; }
#__ideLive .lv.done .lv-chip { background: #16a34a; }
#__ideLive .lv.fail { border: 2px solid #dc2626; }
#__ideLive .lv.fail .lv-chip { background: #dc2626; }
#__ideLive .lv-code { padding: 18px 10px 6px; background: linear-gradient(to bottom, rgba(18,20,32,0), rgba(18,20,32,.8) 18px); color: #e6e8f5;
  font: 11px/1.45 ui-monospace, Consolas, "D2Coding", monospace; white-space: pre; overflow: hidden; max-height: 58%; }
#__ideLive .lv-code span { display: block; overflow: hidden; text-overflow: ellipsis; opacity: .5; }
#__ideLive .lv-code span:nth-last-child(-n+3) { opacity: .78; }
#__ideLive .lv-code span:last-child { opacity: 1; }
#__ideLive .lv-code span:last-child::after { content: "\u258d"; color: #a5b4fc; animation: __ideLvCaret 1s steps(1) infinite; }
#__ideLive .lv.small .lv-code { display: none !important; }
@keyframes __ideLvPulse { 0%, 100% { box-shadow: inset 0 0 0 9999px rgba(91,91,214,.03); } 50% { box-shadow: inset 0 0 0 9999px rgba(91,91,214,.10); } }
@keyframes __ideLvPulseFix { 0%, 100% { box-shadow: inset 0 0 0 9999px rgba(217,119,6,.03); } 50% { box-shadow: inset 0 0 0 9999px rgba(217,119,6,.10); } }
@keyframes __ideLvShimmer { to { background-position: -300% 0; } }
@keyframes __ideLvDone { 0% { opacity: 1; box-shadow: inset 0 0 0 9999px rgba(22,163,74,.14); } 65% { opacity: 1; } 100% { opacity: 0; box-shadow: none; } }
@keyframes __ideLvCaret { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { #__ideLive .lv, #__ideLive .lv-code span::after { animation: none !important; } #__ideLive .lv.done { opacity: 0; } }
</style>
<script>
window.addEventListener('error', (e) => {
  if (/ResizeObserver loop/.test(e.message)) return; // 브라우저가 내는 무해한 경고
  parent.postMessage({ type: 'preview-error', message: e.message, line: e.lineno }, '*');
});
window.__ideRegionError = (id, e) => { console.error('[' + id + ']', e); parent.postMessage({ type: 'preview-error', region: id, message: e.message }, '*'); };
// IDE 가 숨은 미리보기 안을 재는 통로: IDE 와 출처가 달라 직접 읽을 수 없으므로 부모 창이 보낸 점검 함수만 실행해 결과를 돌려준다
window.addEventListener('message', (e) => { if (e.source !== parent || e.data?.type !== 'ide-run' || typeof e.data.src !== 'string') return; let out; try { out = { result: new Function('args', e.data.src)(e.data.args || {}) }; } catch (err) { out = { error: String(err && err.message || err) }; } try { parent.postMessage({ type: 'ide-run-result', id: e.data.id, ...out }, '*'); } catch (err) { parent.postMessage({ type: 'ide-run-result', id: e.data.id, error: String(err && err.message || err) }, '*'); } });
window.addEventListener('message', (e) => {
  if (e.data?.type === 'toggle-regions') document.body.classList.toggle('show-regions', e.data.on);
  // 🧪 점검용 예시 자료: 웹앱제작기 화면(부모 창, 같은 컴퓨터 주소)이 물을 때만 지금 저장된 자료를 알려 준다
  // (ide-… 은 미리보기와 같은 주소에서 도는 웹앱제작기 자신의 설정이라 뺀다)
  if (e.data?.type === 'ide-get-storage' && e.source === window.parent) {
    let ok = false;
    try { const o = new URL(e.origin); ok = e.origin === location.origin || o.hostname === location.hostname; } catch {}
    if (ok) {
      const items = [];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!/^(__ide|ide-)/.test(k)) items.push([k, localStorage.getItem(k)]); } } catch {}
      e.source.postMessage({ type: 'ide-storage', id: e.data.id, items }, e.origin);
    }
  }
  if (e.data?.type === 'busy-regions') {
    const set = new Set(Array.isArray(e.data.regions) ? e.data.regions : []);
    document.querySelectorAll('#app section[data-region]').forEach((el) => {
      el.classList.toggle('ide-busy', set.has(el.dataset.region));
    });
  }
});
// 🔭 만드는 중간 과정 보기: 제작기(부모 창)가 칸마다 지금 하는 일을 보내 주면 그 칸 위에 얹는다
// { type: 'ide-build-live', on, code, regions: [{ id, state: wait|think|write|fix|check|done|fail, label, tail: [줄…] }] }
// 칸(section) 안에 아무것도 넣지 않고 따로 떠 있는 층에 그린다: 칸 스크립트가 root 안을 세거나 다시 그려도 섞이지 않게. 글은 textContent 로만
(() => {
  let layer = null;
  const items = new Map();
  let raf = 0;
  const secOf = (id) => document.querySelector('section[data-region="' + CSS.escape(id) + '"]');
  const place = () => {
    raf = 0;
    for (const [id, it] of items) {
      const sec = secOf(id);
      const r = sec && sec.getBoundingClientRect();
      if (!r || r.width < 8 || r.height < 8) { it.el.style.display = 'none'; continue; }
      it.el.style.display = '';
      it.el.style.left = r.left + 'px';
      it.el.style.top = r.top + 'px';
      it.el.style.width = r.width + 'px';
      it.el.style.height = r.height + 'px';
      it.el.classList.toggle('small', r.height < 110 || r.width < 150);
    }
  };
  const schedule = () => { if (layer && !raf) raf = requestAnimationFrame(place); };
  const empty = (sec) => !sec || (!(sec.textContent || '').trim() && !sec.querySelector('img,svg,canvas,video,input,button,select,textarea,iframe'));
  const off = () => {
    if (layer) layer.remove();
    layer = null;
    items.clear();
    document.body.classList.remove('ide-live-on');
  };
  // 화면을 바꾸면(제작기가 따라가기·앱 안 탭) 숨은 칸의 표시가 새 화면 칸 위에 남지 않게 곧바로 다시 잰다
  const kick = () => { schedule(); setTimeout(schedule, 60); setTimeout(schedule, 250); };
  window.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('click', kick, true);
  window.addEventListener('hashchange', kick);
  setInterval(schedule, 400); // 칸 안 내용이 늘어 크기가 바뀌었을 때
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== parent) return;
    if (d?.type === 'switch-screen') return kick();
    if (d?.type !== 'ide-build-live') return;
    if (!d.on || !Array.isArray(d.regions)) return off();
    if (!layer) {
      layer = document.createElement('div');
      layer.id = '__ideLive';
      layer.setAttribute('aria-hidden', 'true');
    }
    if (!layer.isConnected) document.body.appendChild(layer);
    document.body.classList.add('ide-live-on');
    const keep = new Set();
    for (const g of d.regions.slice(0, 80)) {
      if (!g || typeof g.id !== 'string') continue;
      keep.add(g.id);
      let it = items.get(g.id);
      if (!it) {
        const el = document.createElement('div');
        el.dataset.lv = g.id;
        const chip = document.createElement('div');
        chip.className = 'lv-chip';
        const code = document.createElement('div');
        code.className = 'lv-code';
        el.append(chip, code);
        it = { el, chip, code, sig: '' };
        items.set(g.id, it);
      }
      if (!it.el.isConnected) layer.appendChild(it.el);
      const st = String(g.state || '').replace(/[^a-z]/g, '');
      const cls = 'lv ' + st + (st === 'wait' && empty(secOf(g.id)) ? ' empty' : '') + (it.el.classList.contains('small') ? ' small' : '');
      if (it.el.className !== cls) it.el.className = cls;
      const label = String(g.label || '').slice(0, 80);
      if (it.chip.textContent !== label) it.chip.textContent = label;
      const lines = d.code && Array.isArray(g.tail) ? g.tail.slice(-8).map((l) => String(l).slice(0, 160)) : [];
      const sig = JSON.stringify(lines);
      if (sig !== it.sig) {
        it.sig = sig;
        it.code.replaceChildren(...lines.map((l) => { const s = document.createElement('span'); s.textContent = l || ' '; return s; }));
      }
      it.code.style.display = lines.length ? '' : 'none';
    }
    for (const [id, it] of items) if (!keep.has(id)) { it.el.remove(); items.delete(id); }
    place();
  });
})();
// 편집기에서 기능을 고르면 해당 요소로 스크롤하고 깜빡여 보여 준다
window.addEventListener('message', (e) => {
  const d = e.data;
  if (d?.type !== 'highlight') return;
  let el = document.querySelector('section[data-region="' + CSS.escape(d.region) + '"]');
  for (let i = 0; i < (d.depth || 0) && el; i++) el = el.firstElementChild;
  const t = d.index == null ? el : el?.children[d.index]; // index 가 없으면 영역 전체 (🗺 기능 지도 "화면에서 보기")
  if (!t) return;
  if (t.tagName === 'DIALOG' && !t.open) { t.show(); setTimeout(() => t.close(), 1800); }
  t.scrollIntoView({ block: 'center', behavior: 'smooth' });
  t.animate([{ outline: '3px solid #5b5bd6', outlineOffset: '2px' }, { outline: '3px solid transparent', outlineOffset: '2px' }], { duration: 1800 });
});
// Inspect-to-Edit: 미리보기 요소 직접 선택 & 실시간 스타일 프리뷰
(() => {
  let active = false;
  let box, tip;
  const ensureUi = () => {
    if (!box) {
      box = document.createElement('div');
      box.id = '__ideInspectBox';
      tip = document.createElement('div');
      tip.id = '__ideInspectTip';
      document.body.append(box, tip);
    }
  };
  const hideUi = () => { if (box) box.style.display = 'none'; if (tip) tip.style.display = 'none'; };
  const escSel = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/([^\\w-])/g, '\\\\$1'));
  const selectorIn = (el, root) => {
    if (el === root) return ':scope';
    if (el.id) return '#' + escSel(el.id);
    const parts = [];
    let cur = el;
    while (cur && cur !== root && parts.length < 5) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift('#' + escSel(cur.id)); break; }
      const cls = [...cur.classList].filter((c) => c && !c.startsWith('__ide')).slice(0, 2);
      if (cls.length) part += '.' + cls.map(escSel).join('.');
      const parent = cur.parentElement;
      if (parent && parent !== root) {
        const same = [...parent.children].filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')';
      }
      parts.unshift(part);
      const test = parts.join(' > ');
      try { if (root.querySelectorAll(test).length === 1) return test; } catch {}
      cur = parent;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  };
  const regionOf = (el) => {
    let cur = el;
    while (cur && cur !== document.body) {
      if (cur.tagName === 'SECTION' && cur.dataset?.region && !cur.querySelector(':scope > .ide-grid')) return cur;
      cur = cur.parentElement;
    }
    return el?.closest?.('section[data-region]') || null;
  };
  const showBox = (el, reg) => {
    ensureUi();
    const r = el.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
    const sel = selectorIn(el, reg);
    tip.textContent = reg.dataset.region + ' · ' + sel + ' (' + Math.round(r.width) + '×' + Math.round(r.height) + ')';
    tip.style.display = 'block';
    tip.style.left = Math.max(4, Math.min(window.innerWidth - 260, r.left)) + 'px';
    tip.style.top = (r.top > 24 ? r.top - 22 : Math.min(window.innerHeight - 24, r.bottom + 4)) + 'px';
  };
  document.addEventListener('mousemove', (ev) => {
    if (!active) return;
    const t = ev.target;
    if (!t || t === box || t === tip) return;
    const reg = regionOf(t);
    if (!reg) return hideUi();
    showBox(t, reg);
  }, true);
  document.addEventListener('click', (ev) => {
    if (!active) return;
    const t = ev.target;
    if (t === box || t === tip) return;
    const reg = regionOf(t);
    if (!reg) {
      // 칸 밖의 것(제작기가 띄운 🔒·💾 같은 공통 단추·탭 줄 밖 여백): 찍는 동안에는 눌리지 않게 막고, 찍을 수 없다고 알린다
      // (예전에는 뜬 🔒 를 찍으면 찍히지 않고 그냥 눌려 선생님 화면이 잠겼다)
      ev.preventDefault();
      ev.stopPropagation();
      const b = t.closest ? t.closest('button, a, [role="button"]') : null;
      parent.postMessage({ type: 'inspect-miss', text: String((b || t).innerText || (b || t).getAttribute?.('aria-label') || (b || t).title || '').replace(/\\s+/g, ' ').trim().slice(0, 24), button: Boolean(b) }, '*');
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    const cs = getComputedStyle(t);
    const r = t.getBoundingClientRect();
    const sel = selectorIn(t, reg);
    const info = {
      region: reg.dataset.region,
      selector: sel,
      tag: t.tagName.toLowerCase(),
      id: t.id || '',
      classes: [...t.classList].slice(0, 5),
      text: (t.innerText || t.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
      html: (t.outerHTML || '').slice(0, 500),
      rect: { w: Math.round(r.width), h: Math.round(r.height) },
      styles: {
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        padding: cs.padding,
        borderRadius: cs.borderRadius,
      },
    };
    showBox(t, reg);
    parent.postMessage({ type: 'inspect-pick', info }, '*');
  }, true);
  window.addEventListener('keydown', (ev) => {
    if (active && ev.key === 'Escape') {
      active = false;
      document.body.classList.remove('ide-inspect-on');
      hideUi();
      parent.postMessage({ type: 'inspect-cancel' }, '*');
    }
  });
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d?.type === 'toggle-inspect') {
      active = Boolean(d.on);
      document.body.classList.toggle('ide-inspect-on', active);
      if (!active) hideUi();
    } else if (d?.type === 'inspect-live-style') {
      const reg = document.querySelector('section[data-region="' + escSel(d.region) + '"]');
      if (!reg) return;
      const target = d.selector === ':scope' ? reg : reg.querySelector(d.selector);
      if (!target) return;
      for (const [k, v] of Object.entries(d.styles || {})) {
        if (v !== '' && v != null) target.style.setProperty(k, String(v));
      }
    }
  });
})();
</script>`;

// @keyframes, @font-face, @import 는 @scope 안에 둘 수 없으므로 바깥으로 꺼낸다
export function scopeCss(id, src) {
  if (!src.trim()) return '';
  const hoisted = [];
  const scoped = [];
  for (const block of splitTopLevel(src)) {
    if (/^\s*@(keyframes|-webkit-keyframes|font-face|import|property)\b/.test(block)) hoisted.push(block);
    else scoped.push(block);
  }
  return `/* region: ${id} */\n${hoisted.join('\n')}\n@scope ([data-region="${id}"]) {\n${scoped.join('\n')}\n}`;
}

function splitTopLevel(src) {
  const blocks = [];
  let depth = 0;
  let start = 0;
  let quote = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 1;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        blocks.push(src.slice(start, i + 1));
        start = i + 1;
      }
    } else if (c === ';' && depth === 0) {
      blocks.push(src.slice(start, i + 1));
      start = i + 1;
    }
  }
  const rest = src.slice(start);
  if (rest.trim()) blocks.push(rest);
  return blocks;
}

// <script> 안에 넣는 JSON: 값 속 </script> · <!-- 가 태그를 닫지 못하게 < 와 줄 구분 문자를 바꾼다
export function scriptJson(v) {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
