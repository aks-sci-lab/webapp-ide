// IDE 로 만든 웹앱 자체를 검증하는 실행기 (정적 검사 + 연결 지도 + 실제 헤드리스 브라우저 시나리오 테스트)
// 외부 패키지 없이 시스템 Edge/Chrome(--headless=new --dump-dom)으로 실제 DOM·CSS·JS 동작을 검증한다.
import { execFile } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Project } from './project.js';
import { buildApp, STEP_HELPERS } from './build.js';
import { jsSyntaxError, cssBraceError } from './validate.js';
import { scanConnections } from './analysis.js';
import { findBrowser, SANDBOX_ARGS, isWebEdition } from './shot.js';
import { flatten, isContainer, getScreens } from '../public/tree.js';
import { parseFragment } from 'parse5';
import { skillsProvides } from '../public/skills.js';
import { exploreProject } from './explore.js';
export { scanLogic };
import { scanLogic } from './explore-logic.js';
import { checkViewports } from './viewport-check.js';
import { checkProjectSecurity } from './security.js';
import { SECRET_PATTERNS, maskSecret } from '../public/security-check.js';

// AI 없이 영역 HTML 구조를 분석해 즉시 실행 가능한 기본 동작 테스트(스모크 테스트)를 자동 생성한다
export async function generateAutoTests(project) {
  const layout = await project.getLayout();
  const screens = getScreens(layout);
  const multiScreen = Array.isArray(layout.screens) && layout.screens.length > 1;
  const tests = [];

  for (const sc of screens) {
    const leaves = flatten(sc).filter((e) => !isContainer(e.region)).map((e) => e.region);
    for (const r of leaves) {
      const f = await project.readRegion(r.id);
      if (!f.html.trim()) continue;
      const frag = parseFragment(f.html);
      const steps = [];
      if (multiScreen) steps.push({ action: 'navigate', selector: '', value: sc.id });
      steps.push({ action: 'expectVisible', selector: `section[data-region="${r.id}"]`, value: '' });

      // 첫 제목(h1~h4) 또는 id 가 있는 주요 요소의 텍스트/표시 확인 (초기 hidden 요소는 제외)
      // 처음에는 안 보이는 것이 맞는 곳도 뺀다: 닫힌 팝업(<dialog> 에 open 없음)·접힌 칸(<details> 에 open 없음, 제목 줄은 보임)·
      // <template>·popover·aria-hidden·inert. 예전에는 hidden 속성만 봐서 팝업 안 [저장] 단추를 "처음부터 보여야 한다"고 검사했다
      // (2026-12-22 대여 장부: 고치기 팝업 단추 2개로 헛경보 → 멀쩡한 칸에 AI 고치기 2번)
      const has = (n, k) => (n.attrs || []).some((a) => a.name === k);
      const hasHidden = (n) => (n.attrs || []).some((a) => a.name === 'hidden' || a.name === 'inert' || a.name === 'popover' || (a.name === 'aria-hidden' && a.value === 'true') || (a.name === 'style' && /display\s*:\s*none/i.test(a.value || '')))
        || (n.tagName === 'dialog' && !has(n, 'open')) || n.tagName === 'template';
      const walk = (n, cb, hiddenParent = false) => {
        const isHid = hiddenParent || hasHidden(n);
        if (isHid) return;
        cb(n);
        const folded = n.tagName === 'details' && !has(n, 'open');
        for (const c of n.childNodes || []) { if (folded && c.tagName !== 'summary') continue; walk(c, cb, isHid); }
      };
      const attr = (n, k) => n.attrs?.find((a) => a.name === k)?.value || '';
      const textOf = (n) => (n.nodeName === '#text' ? n.value : (n.childNodes || []).map(textOf).join(' '));

      let headingChecked = false;
      let firstBtnId = '';
      walk(frag, (n) => {
        if (!n.tagName) return;
        const id = attr(n, 'id');
        if (!headingChecked && /^h[1-4]$/.test(n.tagName)) {
          const txt = textOf(n).replace(/\s+/g, ' ').trim().slice(0, 20);
          if (txt) {
            const sel = id ? `#${id}` : `section[data-region="${r.id}"] ${n.tagName}`;
            steps.push({ action: 'expectText', selector: sel, value: txt });
            headingChecked = true;
          }
        }
        if (!firstBtnId && n.tagName === 'button' && id) {
          firstBtnId = id;
        }
      });
      if (firstBtnId) {
        steps.push({ action: 'expectVisible', selector: `#${firstBtnId}`, value: '' });
      }
      tests.push({
        name: `${multiScreen ? `[${sc.title || sc.id}] ` : ''}${r.title || r.id} 화면 렌더링 확인`,
        // auto: 칸이 그려지는지만 보는 기본 시험 — 잠금이 있는 화면은 조건을 채우지 않고 화면만 열어서 본다 (verifyRunnerScript)
        auto: true,
        steps,
      });
    }
  }
  return tests;
}

// 모든 동작 테스트(tests.json)와 초기 런타임·레이아웃 상태를 한 번에 검사해 DOM(#__ideVerifyResult)에 기록하는 주입 스크립트
export function verifyRunnerScript(tests = []) {
  return `<script>
(() => {
  const tests = ${JSON.stringify(tests).replace(/</g, '\\u003c')};
  const runtimeErrors = [];
  const prevHook = window.__ideRegionError;
  window.__ideRegionError = (id, e) => {
    runtimeErrors.push({ region: id, message: e?.message || String(e) });
    if (prevHook) prevHook(id, e);
  };
  window.addEventListener('error', (e) => {
    if (/ResizeObserver loop/.test(e.message)) return;
    runtimeErrors.push({ region: null, message: e.message });
  });
  window.addEventListener('unhandledrejection', (e) => {
    runtimeErrors.push({ region: null, message: String(e.reason?.message || e.reason || 'Promise rejected') });
  });
  // 진짜 확인창·알림창·인쇄 창이 뜨면 머리 없는 브라우저는 거기서 영원히 멈춘다 → 테스트 결과를 하나도 못 받고 "0/0" 이 됐다
  // (빛 실험: "지우기 → 되돌리기" 테스트가 confirm() 에서 멈춤, 2026-12-09). 확인은 "예" 로 누른 것으로 본다
  window.alert = () => {};
  window.confirm = () => true;
  window.prompt = (m, d) => (d == null ? '' : String(d));
  window.print = () => {};

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  ${STEP_HELPERS}
  // 지금 돌리는 시험이 "칸이 그려지는지만 보는 기본 시험"인지 (잠긴 화면은 화면만 열어서 본다)
  let autoTest = false;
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
  const ownerRegion = (sel) => {
    if (!sel) return '';
    try {
      const el = document.querySelector(sel);
      return el?.closest?.('section[data-region]')?.dataset?.region || '';
    } catch { return ''; }
  };
  const find = async (sel) => {
    for (let i = 0; i < 20; i++) {
      const el = document.querySelector(sel);
      if (el) return el;
      await sleep(50);
    }
    throw new Error('요소를 찾지 못함: ' + sel);
  };
  const visible = (el) => !!el && (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length));

  const runStep = async (s) => {
    const v = s.value ?? '';
    switch (s.action) {
      case 'navigate': {
        if (!window.__ideApp?.navigate) throw new Error('화면 전환 런타임이 없습니다');
        const to = await ideGo(v, 100);
        if (!to) return '화면 이동: ' + v;
        // 조건이 안 돼 앱이 돌려보낸 화면: 기본 시험은 화면만 열어서 그려졌는지 보고, 써 보는 순서는 "조건부터 채워야 한다"고 알린다
        if (!autoTest) throw ideGatedError(v, to);
        ideForceShow(v);
        await sleep(30);
        return '화면만 열어 봄(들어가려면 조건이 있는 화면): ' + v;
      }
      case 'role': {
        // 점검은 🧑‍🏫 선생님 모드로 시작한다. 학생에게만 보이는 입력을 시험할 때는 학생으로 바꾼다
        const t = window.__ideApp?.teacher;
        if (!t?.as) return '역할 바꾸기 없음 (선생님 화면이 없는 앱)';
        t.as(v === 'teacher' ? 'teacher' : 'student');
        await sleep(100);
        return '역할: ' + (v === 'teacher' ? '선생님' : '학생');
      }
      case 'click': {
        const el = await find(s.selector);
        await ensureScreen(el);
        el.click();
        await sleep(80);
        return '클릭: ' + s.selector;
      }
      case 'type':
      case 'select': {
        const el = await find(s.selector);
        await ensureScreen(el);
        const said = ideType(el, v);
        await sleep(60);
        return (el.tagName === 'SELECT' ? '고름("' + said + '"): ' : '입력: ') + s.selector;
      }
      case 'wait': await sleep(Math.min(1000, Number(v) || 100)); return (Number(v) || 100) + 'ms 대기';
      case 'expectText': {
        const el = await find(s.selector);
        await ensureScreen(el);
        let t = '';
        for (let i = 0; i < 15; i++) {
          t = (el.textContent || '').replace(/\\s+/g, ' ').trim();
          if (ideTextHas(t, v)) return '텍스트 확인 ("' + v + '")';
          await sleep(50);
        }
        throw new Error('"' + v + '" 가 없음 (실제: "' + t.slice(0, 80) + '")');
      }
      case 'expectValue': {
        const el = await find(s.selector);
        await ensureScreen(el);
        if (ideValueIs(el, v)) return '값 확인 ("' + v + '")';
        throw new Error('값이 "' + v + '" 이 아님 (실제: "' + el.value + '")');
      }
      case 'expectVisible': {
        const el = await find(s.selector);
        await ensureScreen(el);
        for (let i = 0; i < 15; i++) {
          if (visible(el)) return '표시 확인: ' + s.selector;
          await sleep(50);
        }
        // 닫힌 팝업·접힌 칸·hidden 안에 있으면 그 까닭을 함께 남긴다 (여는 단계 없이 확인한 점검 순서를 가려내려고)
        throw Object.assign(new Error('요소가 보이지 않음: ' + s.selector), { hiddenBy: ideHiddenBy(el) });
      }
      case 'expectCount': {
        const n = document.querySelectorAll(s.selector).length;
        if (n === Number(v)) return '개수 확인 (' + n + '개)';
        throw new Error(v + '개가 아니라 ' + n + '개');
      }
      default: throw new Error('알 수 없는 동작: ' + s.action);
    }
  };

  // 테스트마다 깨끗한 저장 공간에서 앱을 새로 열어 돌린다 (앞 테스트가 저장한 자료가 다음 테스트를 깨뜨리지 않게).
  // 바깥 창: 첫 화면 검사 → 테스트마다 저장 공간을 비우고 ?__ideTest=번호 로 앱을 iframe 에 새로 띄움
  // 안쪽 창: 그 테스트 하나만 돌리고 결과를 바깥 창에 알림
  const only = new URLSearchParams(location.search).get('__ideTest');
  const runTest = async (t) => {
    const firstScreen = window.__ideApp?.screens?.[0]?.id || '';
    if (firstScreen && window.__ideApp?.navigate) {
      window.__ideApp.navigate(firstScreen, { silentHash: true });
      await sleep(40);
    }
    const steps = [];
    let ok = true;
    autoTest = Boolean(t.auto);
    for (const s of t.steps || []) {
      try {
        steps.push({ ok: true, action: s.action, selector: s.selector, region: ownerRegion(s.selector), msg: await runStep(s) });
      } catch (e) {
        ok = false;
        // gated: 잠긴 화면에 못 들어감 · hiddenBy: 닫힌 팝업 등 안에 있음 · badValue/noOption: 넣을 수 없는 값 — 점검 순서가 틀린 것인지 가릴 때 쓴다
        const why = {};
        for (const k of ['gated', 'hiddenBy', 'badValue', 'noOption']) if (e && e[k]) why[k] = e[k];
        steps.push({ ok: false, action: s.action, selector: s.selector, region: ownerRegion(s.selector), msg: e.message, ...why });
        break;
      }
    }
    return { name: t.name, ok, steps, ...(t.auto ? { auto: true } : {}) };
  };
  const clearStorage = () => {
    try { localStorage.clear(); } catch {}
    try { sessionStorage.clear(); } catch {}
  };
  if (only !== null) {
    window.addEventListener('load', async () => {
      await sleep(120);
      const t = tests[Number(only)];
      const result = t ? await runTest(t) : { name: '?', ok: false, steps: [{ ok: false, msg: '테스트 번호가 없습니다' }] };
      parent.postMessage({ type: 'ide-verify-test', i: Number(only), result, runtimeErrors }, '*');
    });
    return;
  }
  const runIsolated = (i) => new Promise((resolve) => {
    clearStorage();
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:0;top:0;width:1366px;height:768px;border:0;z-index:2147483647;background:#fff';
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMsg);
      f.remove();
      resolve(r);
    };
    const onMsg = (e) => { if (e.data?.type === 'ide-verify-test' && e.data.i === i) finish(e.data); };
    window.addEventListener('message', onMsg);
    setTimeout(() => finish(null), 15000);
    f.src = location.pathname + '?__ideTest=' + i;
    document.body.appendChild(f);
  });

  window.addEventListener('load', async () => {
    await sleep(120);
    const regionsMounted = [...document.querySelectorAll('#app section[data-region]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.region, children: el.children.length, width: Math.round(r.width), height: Math.round(r.height) };
    });
    // 모든 화면을 실제로 전환하며 빈 화면(렌더링 안 됨) 여부를 시각적으로 검사한다
    const blankScreens = [];
    // 조건(안전 확인·로그인·앞 단계)을 채워야 들어갈 수 있는 화면: 들어가려 하면 앱이 다른 화면으로 돌려보낸다.
    // 예전에는 이것을 "빈 화면"으로 잘못 봐서 멀쩡한 칸에 AI 고치기를 되풀이했다 (2026-12-22 용수철 실험: 헛고치기 6번).
    // 그런 화면은 앱에 알리지 않고 화면만 열어서 그려졌는지 보고, 오류가 아니라 gatedScreens 로 따로 알린다
    const gatedScreens = [];
    const multi = Boolean(window.__ideApp?.screens?.length && window.__ideApp?.navigate);
    const screenList = window.__ideApp?.screens?.length ? window.__ideApp.screens : [{ id: 'main', title: '메인 화면' }];
    for (const sc of screenList) {
      let gatedTo = '';
      if (multi) {
        gatedTo = await ideGo(sc.id, 30);
        if (gatedTo) { ideForceShow(sc.id); await sleep(20); }
      }
      const container = window.__ideApp?.screens?.length
        ? document.querySelector('#app > .ide-screen[data-screen="' + sc.id + '"]')
        : document.querySelector('#app');
      if (!container) continue;
      const look = () => {
        const regs = [...container.querySelectorAll('section[data-region]')];
        const nonEmptyRegs = regs.filter((el) => el.children.length > 0 && getComputedStyle(el).display !== 'contents');
        const visibleRegs = nonEmptyRegs.filter((el) => {
          const r = el.getBoundingClientRect();
          return visible(el) && r.width > 10 && r.height > 10;
        });
        const textLen = visibleRegs.reduce((sum, el) => sum + (el.innerText || '').trim().length, 0);
        const hasVisual = visibleRegs.some((el) => el.querySelector('input,textarea,button,canvas,svg,img,table,select'));
        return { nonEmptyRegs, visibleRegs, blank: !visibleRegs.length || (textLen === 0 && !hasVisual) };
      };
      let seen = look();
      if (!seen.nonEmptyRegs.length) continue;
      // 조금 늦게 돌려보내는 앱(저장된 값을 읽은 뒤 판단 등)도 있다: 비어 보이면 한 번 더 기다렸다가 다시 본다
      if (seen.blank && multi && !gatedTo) {
        await sleep(120);
        const now = window.__ideApp.getScreen ? window.__ideApp.getScreen() : sc.id;
        if (now !== sc.id) { gatedTo = now; ideForceShow(sc.id); await sleep(20); seen = look(); }
      }
      if (gatedTo) {
        gatedScreens.push({ screen: sc.id, title: sc.title || sc.id, to: gatedTo, toTitle: ideScreenTitle(gatedTo), blank: seen.blank });
        continue;
      }
      if (seen.blank) {
        blankScreens.push({
          screen: sc.id,
          title: sc.title || sc.id,
          regions: seen.nonEmptyRegs.map((el) => el.dataset.region),
          reason: !seen.visibleRegs.length ? '영역 크기가 0이거나 화면에 보이지 않습니다' : '표시되는 텍스트나 UI 요소가 없습니다(빈 화면)',
        });
      }
    }
    const testResults = [];
    for (let i = 0; i < tests.length; i++) {
      const r = await runIsolated(i);
      if (!r) {
        testResults.push({ name: tests[i].name, ok: false, steps: [{ ok: false, action: 'open', msg: '테스트용으로 앱을 새로 열지 못했습니다 (시간 초과)' }] });
        continue;
      }
      testResults.push({ ...r.result, isolated: true });
      for (const e of r.runtimeErrors || []) if (!runtimeErrors.some((x) => x.region === e.region && x.message === e.message)) runtimeErrors.push(e);
    }
    clearStorage();
    const out = document.createElement('script');
    out.id = '__ideVerifyResult';
    out.type = 'application/json';
    out.textContent = JSON.stringify({ runtimeErrors, regionsMounted, blankScreens, gatedScreens, testResults });
    document.body.appendChild(out);
  });
})();
</script>`;
}

// 로컬 단독 실행(file:// HTML 1개) 호환성 검사:
// 백엔드 서버 API(/api/...) 호출, file:// CORS 차단 상대 fetch/import, 절대경로 pushState, 외부 CDN/API 의존성을 판정한다.
export async function checkLocalCompatibility(project) {
  const layout = await project.getLayout();
  const leaves = flatten(layout).filter((e) => !isContainer(e.region)).map((e) => e.region);
  const issues = [];
  const add = (level, region, kind, detail, fix) => {
    const key = `${level}|${region}|${kind}|${detail}`;
    if (issues.some((i) => `${i.level}|${i.region}|${i.kind}|${i.detail}` === key)) return;
    issues.push({ level, region, kind, detail, fix });
  };

  const scanJs = (region, src) => {
    if (!src || !src.trim()) return;
    // 주석만 있는 오탐 최소화를 위해 한 줄 주석 제거(문자열 속 // 는 유지)
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
    for (const m of code.matchAll(/\b(?:fetch|axios(?:\.(?:get|post|put|delete|patch))?)\s*\(\s*(['"`])(\/api\/[^'"`\s?]*)/g)) {
      add('error', region, 'server-api', `제작기 서버에 묻는 코드: ${m[2]}`, '내보낸 파일에는 서버(/api)가 없어요. 이 기기 저장 공간(localStorage·IndexedDB)에 저장하고 읽게 바꾸세요');
    }
    for (const m of code.matchAll(/\bnew\s+(?:EventSource|WebSocket)\s*\(\s*(['"`])(\/[^'"`\s]*)/g)) {
      add('error', region, 'server-socket', `서버와 실시간 연결: ${m[2]}`, '파일 하나 앱에는 서버가 없어 실시간 연결(소켓·SSE)이 안 돼요. 앱 안 이벤트(app.emit)로 바꾸세요');
    }
    for (const m of code.matchAll(/\bfetch\s*\(\s*(['"`])(\.\.?\/[^'"`\s]*)/g)) {
      add('error', region, 'relative-fetch', `옆 파일 읽기: ${m[2]}`, '파일로 열면 브라우저가 옆 파일 읽기를 막아요(CORS). 자료를 코드 안에 넣거나 파일 올리기(FileReader)로 받으세요');
    }
    for (const m of code.matchAll(/\bhistory\.(?:pushState|replaceState)\s*\([^)]*,\s*(['"`])(\/[^'"`]*)\1/g)) {
      add('error', region, 'history-path', `주소 바꾸기: ${m[2]}`, '파일로 열면 주소 바꾸기가 막혀요(SecurityError). 화면 이동은 해시(#화면ID)나 app.navigate() 로 하세요');
    }
    for (const m of code.matchAll(/\bimport\s+[^;\n]*?from\s*(['"`])(\.\.?\/[^'"`\s]*)\1/g)) {
      add('error', region, 'relative-import', `옆 파일 불러오기(import): ${m[2]}`, '파일로 열면 브라우저가 막아요(CORS). 그 코드를 이 칸 안에 함께 두세요');
    }
    for (const m of code.matchAll(/\bfetch\s*\(\s*(['"`])(https?:\/\/[^'"`\s)]+)/g)) {
      const host = (() => { try { return new URL(m[2]).host; } catch { return m[2].slice(0, 40); } })();
      add('warn', region, 'external-api', `바깥 주소에 묻기 (${host})`, '파일로 열리지만, 쓰는 동안 인터넷이 필요하고 그 서비스가 허락해야(키·CORS) 해요');
    }
  };

  const scanHtml = (region, html) => {
    if (!html || !html.trim()) return;
    for (const m of html.matchAll(/<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
      const host = (() => { try { return new URL(m[1]).host; } catch { return m[1].slice(0, 40); } })();
      add('warn', region, 'external-cdn', `바깥 라이브러리 (${host})`, '인터넷 없는 PC 에서도 쓰려면 "💼 웹 파일 1개 (인터넷 없이도)"로 내보내세요 — 라이브러리를 파일 안에 넣어요');
    }
  };

  for (const r of leaves) {
    const f = await project.readRegion(r.id);
    scanJs(r.id, f.js);
    scanHtml(r.id, f.html);
  }
  scanJs('app.js', await project.readShared('js'));
  scanHtml('head.html', await project.readShared('head'));

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warnCount = issues.filter((i) => i.level === 'warn').length;
  const status = errorCount > 0 ? 'server-required' : warnCount > 0 ? 'internet-needed' : 'local-ready';
  const label = status === 'local-ready'
    ? '네 — 서버 없이 파일 하나로 열려요. 바깥 라이브러리도 쓰지 않아 인터넷이 없어도 돼요'
    : status === 'internet-needed'
      ? '열려요 — 다만 바깥 라이브러리·바깥 주소를 써서, 가볍게 내보내면 인터넷이 필요해요'
      : `${errorCount}곳은 파일 하나로는 안 돼요 — 제작기 서버에 묻는 코드가 있어요`;

  return { status, label, canRunLocally: errorCount === 0, errorCount, warnCount, issues };
}

// 보안: 내보낸 HTML 은 받은 사람 누구나 열어 볼 수 있으므로 코드에 적힌 API 키·토큰을 찾는다
export function scanSecrets(sources) {
  const issues = [];
  for (const [region, src] of Object.entries(sources)) {
    if (!src) continue;
    const seen = new Set();
    for (const [re, label] of SECRET_PATTERNS) {
      const m = String(src).match(re);
      if (!m || seen.has(m[0])) continue;
      seen.add(m[0]);
      const masked = maskSecret(m[0]);
      issues.push({
        level: 'error', region, kind: 'secret',
        detail: `코드에 ${label}가 그대로 적혀 있습니다 (${masked})`,
        fix: '내보낸 HTML 을 받은 사람 누구나 키를 볼 수 있습니다. 키를 지우고, 앱 화면에서 쓰는 사람이 직접 넣게 해 app.store 에만 저장하거나 Apps Script 웹 앱처럼 키가 필요 없는 방식을 쓰세요. 이미 퍼진 키는 발급한 곳에서 새로 바꾸세요',
      });
    }
  }
  return issues;
}

// 두 영역이 같은 저장 키에 쓰면 한쪽이 저장할 때 다른 쪽 데이터를 덮어쓴다 (app.persist 공유 상태는 일부러 같이 쓰므로 뺀다)
const STORE_SET_RE = /\b(?:(?:app|__ideApp|window\.app)\s*\.\s*store\s*\.\s*set|localStorage\s*\.\s*setItem)\s*\(\s*(['"`])([^'"`]+)\1/g;
export function scanStoreKeys(sources) {
  const writers = new Map();
  for (const [region, src] of Object.entries(sources)) {
    for (const m of String(src || '').matchAll(STORE_SET_RE)) writers.set(m[2], new Set([...(writers.get(m[2]) || []), region]));
  }
  return [...writers].filter(([, set]) => set.size > 1).map(([key, set]) => ({
    level: 'warn', key, regions: [...set],
    text: `저장 키 "${key}" 를 ${[...set].join(', ')} 이(가) 함께 씁니다 → 한쪽이 저장하면 다른 쪽 데이터를 덮어써서 다음에 열 때 엉뚱한 값을 읽습니다. 같은 데이터를 일부러 나눠 쓰는 게 아니라면 영역마다 다른 키(예: "${[...set][0]}:${key}")를 쓰세요`,
  }));
}

// signal: ⏹ 화면에서 멈추면 꺼지는 신호. 떠 있는 점검 브라우저를 바로 끝내고 code: 'stopped' 오류로 나간다
// (예전에는 멈춘 뒤에도 점검 브라우저가 길게는 몇 분 동안 혼자 돌았다)
const stoppedError = () => Object.assign(new Error('화면에서 멈춰서 점검을 그만두었어요.'), { code: 'stopped' });
export async function verifyProject(project, { runBrowser = true, explore = true, viewports = true, viewportShots = true, focus = null, changed = [], signal = null } = {}) {
  // 점검을 시작한 때 (서버 시각). 화면은 이 뒤에 앱 파일이 바뀌었는지(/api/watch 의 at)와 견줘 "그 뒤로 고친 것"을 알린다
  const startedAt = Date.now();
  const layout = await project.getLayout();
  const leaves = flatten(layout).filter((e) => !isContainer(e.region)).map((e) => e.region);
  const syntaxErrors = [];
  const jsSources = {};
  const idOwners = new Map();
  const duplicateIds = [];

  for (const r of leaves) {
    const f = await project.readRegion(r.id);
    jsSources[r.id] = f.js;
    const je = jsSyntaxError(f.js);
    const ce = cssBraceError(f.css);
    if (je) syntaxErrors.push({ region: r.id, file: 'script.js', error: je });
    if (ce) syntaxErrors.push({ region: r.id, file: 'style.css', error: ce });
    for (const m of f.html.matchAll(/\sid\s*=\s*["']([^"']+)["']/g)) {
      const id = m[1];
      const prev = idOwners.get(id);
      if (prev) duplicateIds.push({ id, regions: [prev, r.id] });
      else idOwners.set(id, r.id);
    }
  }
  const appJs = await project.readShared('js');
  if (appJs.trim()) jsSources['app.js'] = appJs;
  const overrides = project.readModuleOverrides ? await project.readModuleOverrides().catch(() => ({})) : {};
  const connections = scanConnections(jsSources, skillsProvides(project.readSkills ? await project.readSkills() : null, overrides));
  const htmlSources = {};
  for (const r of leaves) htmlSources[r.id] = (await project.readRegion(r.id)).html;
  const securityIssues = scanSecrets({ ...jsSources, ...Object.fromEntries(Object.entries(htmlSources).filter(([k]) => !jsSources[k])), 'head.html': await project.readShared('head') });
  for (const [id, h] of Object.entries(htmlSources)) if (jsSources[id] !== undefined) for (const i of scanSecrets({ [id]: h })) if (!securityIssues.some((x) => x.region === id && x.detail === i.detail)) securityIssues.push(i);
  const storeKeyIssues = scanStoreKeys(jsSources);
  // 🛡 보안 점검 (XSS·파일 불러오기·바깥 연결·키/개인정보). 결과는 보여 주기만 하고 통과 여부(ok)에는 넣지 않는다
  let security = null;
  try { security = await checkProjectSecurity(project); } catch (e) { security = { error: e.message }; }
  const logicIssues = scanLogic(jsSources);
  const localCompatibility = await checkLocalCompatibility(project);
  const tests = await project.readTests();

  let browserResult = null;
  let browserError = '';
  let exploreResult = null;
  let viewportResult = null;
  const browser = runBrowser ? await findBrowser() : null;
  if (runBrowser && !browser) browserError = isWebEdition()
    ? '웹 버전 제작기에서는 실제 브라우저로 눌러 보는 검사를 건너뛰어요 (글로 하는 검사는 모두 했어요. 눌러 보는 검사는 컴퓨터에 설치한 제작기에서 돼요)'
    : '이 컴퓨터에서 Edge/Chrome 을 찾지 못해 실제 브라우저 검사는 건너뛰었습니다';
  if (browser) try {
    const html = await buildApp(project, { preview: true, inject: verifyRunnerScript(tests), teacher: 'check' });
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const { port } = srv.address();
    try {
      const dom = await new Promise((resolve, reject) => {
        execFile(browser, [
          '--headless=new', ...SANDBOX_ARGS, '--disable-gpu', '--no-first-run', '--no-default-browser-check',
          '--window-size=1366,768',
          `--virtual-time-budget=${12000 + tests.length * 3000}`,
          '--dump-dom',
          `http://127.0.0.1:${port}/`,
        ], { timeout: 25000 + tests.length * 6000, maxBuffer: 15 * 1024 * 1024, ...(signal ? { signal } : {}) }, (err, stdout) => {
          if (err && !stdout) return reject(err);
          resolve(String(stdout || ''));
        });
      });
      const m = dom.match(/<script id="__ideVerifyResult" type="application\/json">([\s\S]*?)<\/script>/);
      if (m) browserResult = JSON.parse(m[1]);
      // 브라우저는 떴는데 결과 표시가 없으면 테스트를 끝까지 못 돌린 것: 조용히 '통과'로 두지 않고 알린다
      // (예: 블루투스 가짜 장치·그래프 애니메이션처럼 계속 도는 코드가 있으면 가상 시간 안에 끝나지 않는다)
      else browserError = `실제 브라우저 검사가 시간 안에 끝나지 않아 동작 테스트 ${tests.length}개 결과를 받지 못했습니다 (계속 도는 타이머·애니메이션이 있는지 확인)`;
    } finally {
      srv.close();
    }
    // AI 가 쓴 테스트와 별개로 영역마다 직접 입력·클릭·새로고침해 본다
    if (signal?.aborted) throw stoppedError();
    if (explore) exploreResult = await exploreProject(project, browser, { focus, signal }).catch((e) => ({ error: e.message }));
    if (signal?.aborted) throw stoppedError();
    // 직접 조작 점검이 넣은 예시 자료(seed.json 또는 앱의 "예시 자료" 버튼)로 화면 크기 점검도 한다. 결과에는 자료를 남기지 않는다
    const seed = exploreResult?.seedItems || null;
    if (exploreResult) delete exploreResult.seedItems;
    // 노트북·데스크톱·태블릿 크기에서 모든 탭의 배치를 재고 화면 그림을 찍는다
    if (viewports) viewportResult = await checkViewports(project, browser, { seed, signal, shotsDir: viewportShots && project.root ? path.join(project.root, 'verify-shots') : '' }).catch((e) => ({ error: e.message }));
  } catch (e) {
    if (signal?.aborted) throw stoppedError();
    // 브라우저가 뜨지 않아도 문법·연결 검사 결과는 그대로 돌려준다
    browserError = `실제 브라우저 검사를 하지 못했습니다: ${String(e.message || e).split('\n')[0].slice(0, 200)}`;
  }
  if (signal?.aborted) throw stoppedError();

  // AI 가 쓴 테스트가 앱 코드 어디에도 없는 #id 를 찾다가 실패하면 앱이 아니라 테스트 문제일 가능성이 크다.
  // 영역 자동 수정으로는 고칠 수 없으므로 "테스트 확인 필요"로 표시하고 통과 여부에서는 뺀다
  if (browserResult?.testResults?.length) {
    const allSrc = [...Object.values(jsSources), ...await Promise.all(leaves.map(async (r) => (await project.readRegion(r.id)).html)), await project.readShared('head')].join('\n');
    for (const t of browserResult.testResults) {
      if (t.ok) continue;
      const failed = (t.steps || []).find((st) => !st.ok);
      if (!failed || !/^요소를 찾지 못함/.test(failed.msg || '')) continue;
      const missing = [...String(failed.selector || '').matchAll(/#([A-Za-z_][\w-]*)/g)].map((m) => m[1]).filter((id) => !allSrc.includes(id));
      if (missing.length) t.suspect = `테스트가 앱 코드 어디에도 없는 ${missing.map((id) => '#' + id).join(', ')} 를 찾습니다. 테스트를 고치거나 지우세요 (그 기능이 꼭 필요하면 영역에 요청)`;
    }
  }

  // 점검 순서가 틀려서 난 실패를 가려낸다 (앱은 맞는데 멀쩡한 칸에 AI 고치기를 되풀이하던 것, 2026-12-22):
  //  · 아무것도 하지 않고 곧장 잠긴 화면(조건을 채워야 들어가는 화면)으로 가려 함
  //  · 여는 단계 없이 닫힌 팝업·접힌 칸 안의 요소가 처음부터 보이기를 기다림
  //  · 입력칸이 받을 수 없는 값을 넣음 (날짜 칸에 글 등)
  // 앞에서 무엇인가 누르거나 넣은 뒤라면(조건을 채웠는데도 못 들어감·팝업을 열었는데 안 열림) 앱 문제일 수 있으니 그대로 실패로 둔다.
  // testIssue 가 붙은 것은 "사라진 요소를 찾는 낡은 테스트" 수(staleTests)에 넣지 않는다
  if (browserResult?.testResults?.length) {
    for (const t of browserResult.testResults) {
      if (t.ok || t.suspect) continue;
      const at = (t.steps || []).findIndex((st) => !st.ok);
      const failed = at >= 0 ? t.steps[at] : null;
      if (!failed) continue;
      const acted = t.steps.slice(0, at).some((st) => ['click', 'type', 'select'].includes(st.action));
      if (failed.gated && !acted) {
        t.suspect = '이 화면은 먼저 채워야 하는 조건(안전 확인·로그인·앞 단계)이 있어 바로 들어갈 수 없어요. 점검 순서가 조건을 채우는 단계 없이 들어가려 했어요';
        t.testIssue = 'gated';
      } else if (failed.action === 'expectVisible' && ['dialog', 'popover', 'details', 'hidden'].includes(failed.hiddenBy) && !acted) {
        t.suspect = `처음에는 닫혀 있는 ${failed.hiddenBy === 'details' ? '접힌 칸' : failed.hiddenBy === 'hidden' ? '숨겨 둔 곳' : '팝업 창'} 안의 요소라 안 보이는 것이 맞아요. 점검 순서가 그곳을 여는 단계 없이 보이는지 확인했어요`;
        t.testIssue = 'hidden-at-start';
      } else if (failed.badValue) {
        t.suspect = '점검 순서가 이 입력칸이 받을 수 없는 값을 넣었어요 (칸 종류에 맞는 값이어야 해요)';
        t.testIssue = 'bad-value';
      }
    }
  }

  // 방금 선생님이 바꿔 달라고 한 칸(changed)의 값·글·개수를 기다리다 실패한 옛 테스트는 앱 문제가 아니라
  // "바뀐 요청과 어긋난 옛 점검 순서" 다 (2026-12-15 시뮬레이션: "0:00" 으로 바꿔 달라 했는데 "0" 이 아니라고 실패,
  // 8모둠으로 바꿨는데 6개가 아니라고 실패 → 선생님은 앱이 틀린 줄 알았음). 실패에서 빼고 staleExpect 로 표시한다
  if (browserResult?.testResults?.length && changed?.length) {
    const changedSrc = await Promise.all(changed.map(async (id) => { const f = await project.readRegion(id).catch(() => null); return f ? `${f.html}\n${f.js}` : ''; }));
    const inChanged = (sel) => {
      const sx = String(sel || '');
      if (changed.some((id) => sx.includes(`data-region="${id}"`) || sx.includes(`data-region='${id}'`))) return true;
      const ids = [...sx.matchAll(/#([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
      const classes = [...sx.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
      const keys = ids.length ? ids : classes;
      return keys.length > 0 && keys.some((k) => changedSrc.some((src) => new RegExp(`(["'\\s#.])${k.replace(/[-]/g, '\\-')}(["'\\s.:\\[]|$)`).test(src)));
    };
    for (const t of browserResult.testResults) {
      if (t.ok || t.suspect) continue;
      const failed = (t.steps || []).find((st) => !st.ok);
      if (!failed || !/^expect(Text|Value|Count)$/.test(failed.action || '') || /^요소를 찾지 못함/.test(failed.msg || '')) continue;
      if (!inChanged(failed.selector)) continue;
      t.suspect = '방금 바꿔 달라고 하신 곳이라, 이 점검 순서는 바뀌기 전 모습을 기다립니다. 다음 ✅ 점검 때 새로 만들어요';
      t.staleExpect = true;
    }
  }

  // 테스트 대부분이 "사라진 요소"를 찾는다면 테스트가 낡은 것만이 아니라 기능이 통째로 빠졌을 수 있다
  // (약한 AI 가 부품 빼기·고치기에서 입력 칸과 버튼을 함께 지워도 '통과'로 보이던 것)
  const tr = browserResult?.testResults || [];
  const suspectCount = tr.filter((t) => !t.ok && t.suspect && !t.staleExpect && !t.testIssue).length;
  const staleTests = tr.length >= 2 && suspectCount * 2 >= tr.length
    ? `테스트 ${tr.length}개 중 ${suspectCount}개가 앱에서 사라진 요소를 찾습니다. 기능이 빠졌는지 확인하고, 일부러 뺀 것이면 🤖 테스트를 다시 만드세요`
    : '';
  const ok =
    !staleTests &&
    syntaxErrors.length === 0 &&
    duplicateIds.length === 0 &&
    securityIssues.length === 0 &&
    connections.issues.filter((i) => i.level === 'error').length === 0 &&
    localCompatibility.canRunLocally &&
    (!browserResult || (
      browserResult.runtimeErrors.length === 0 &&
      (browserResult.blankScreens || []).length === 0 &&
      browserResult.testResults.every((t) => t.ok || t.suspect)
    )) &&
    (!exploreResult || exploreResult.error || exploreResult.ok) &&
    (!viewportResult || viewportResult.error || viewportResult.ok);

  return {
    ok,
    startedAt,
    project: layout.name,
    regions: leaves.length,
    syntaxErrors,
    duplicateIds,
    securityIssues,
    security,
    storeKeyIssues,
    logicIssues,
    connectionIssues: connections.issues,
    localCompatibility,
    browser: browserResult,
    browserError,
    // 실제 브라우저로 눌러 보는 검사를 했는지. 못 했으면(브라우저 없음·웹 버전·시간 초과) ok 는 그대로 두되
    // 화면과 기록은 "통과"가 아니라 "글로 하는 검사만 통과"라고 한다 (public/app-verifier.js verifyVerdict)
    browserRan: Boolean(browserResult),
    // 눌러 보는 검사를 해 달라고 했는지 (빠른 점검은 일부러 건너뛴다 — "못 했어요"가 아니라 "하지 않았어요"라고 말하려고)
    browserAsked: Boolean(runBrowser),
    // 테스트가 있는데 결과를 못 받았으면 '확인 안 됨' (ok 를 막지는 않지만 점검 요약에 드러낸다).
    // 브라우저를 못 찾은 때도 센다 — 예전에는 0 으로 두어 "테스트 0/0, 오류 0건 → 통과"로 보였다
    testsUnchecked: runBrowser && !browserResult ? tests.length : 0,
    staleTests,
    explore: exploreResult,
    viewport: viewportResult,
  };
}

// CLI 로 직접 실행: node lib/app-verify.js [프로젝트이름]
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const name = process.argv[2] || 'my-app';
  const proj = new Project(path.join(here, 'projects', name));
  const res = await verifyProject(proj);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
