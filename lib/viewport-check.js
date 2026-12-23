// 화면 크기별 점검: 노트북·데스크톱·태블릿(세로·가로) 크기에서 모든 탭을 열어 보고 배치 문제를 찾는다.
// 찾는 것: 가로 스크롤, 칸 밖으로 넘치거나 잘리는 내용, 안 그려지는 그림(canvas·이미지),
// 경계가 안 보이는 영역, 지금 탭 표시가 없는 탭 버튼, 손가락으로 누르기 작은 버튼·입력칸, 큰 화면에서 많이 비는 칸,
// 떠 있는 둥근 단추(💾·🔒·💬)에 가려 누를 수 없는 버튼·입력칸, 글자색이 바탕색과 거의 같아 안 보이는 글, 소수점 아래가 너무 긴 숫자.
// (뒤 셋은 2026-12-15 센서 수업 시뮬레이션에서 "모두 통과" 인데 선생님이 눈으로 찾은 것)
// 크기마다 탭마다 화면 그림(PNG)도 찍어 둔다 (shotsDir 를 줄 때).
//
// 방식: 작은 서버가 "/" 에 점검 페이지, "/app" 에 만든 앱을 준다. 점검 페이지가 크기마다 그 크기의 iframe 을 열어
// (iframe 너비가 곧 앱의 화면 너비라 @media 도 그대로 적용됨) 탭을 바꿔 가며 재고, 결과를 DOM 에 적는다.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from './build.js';
import { SANDBOX_ARGS } from './shot.js';
import { appScreenKit } from './app-screens.js';
import { viewportPlan, neededViewports, layoutScreens, devicesOf } from '../public/screen-devices.js';

export const VIEWPORTS = [
  { id: 'laptop', label: '노트북', width: 1366, height: 768 },
  { id: 'desktop', label: '데스크톱·전자칠판', width: 1920, height: 1080 },
  { id: 'tablet-portrait', label: '태블릿 세로', width: 768, height: 1024, touch: true },
  { id: 'tablet-landscape', label: '태블릿 가로', width: 1024, height: 768, touch: true },
  { id: 'phone', label: '휴대폰', width: 390, height: 844, touch: true, phone: true },
];

// 기준값 (바꾸기 쉽게 한곳에)
export const VIEWPORT_LIMITS = {
  minTouch: 32, // 터치 화면에서 버튼·입력칸 최소 높이·너비 (WCAG 2.5.8 최소 24px 보다 넉넉하게, 교실 태블릿용)
  minFont: 12, // 이보다 작은 글자
  phoneMinWidth: 200, // 휴대폰에서 이보다 좁은 칸 (12칸 격자가 한 줄로 안 접혀 칸이 잘게 쪼개짐)
  emptyRatio: 0.4, // 큰 화면에서 칸 높이 중 내용이 이 비율보다 적고
  emptyPx: 360, // 빈 높이가 이보다 크면 "많이 빔"
  scrollRatio: 1.5, // 내용이 칸 높이의 이 배수를 넘으면 "칸 안에서 많이 스크롤"
  minContrast: 1.6, // 글자와 바탕의 밝기 대비가 이보다 낮으면 "글자가 안 보임" (WCAG 권장 4.5 — 여기선 거의 안 보이는 것만)
  longDecimals: 6, // 소수점 아래 이 자리 넘게 보이면 "너무 긴 소수"
  phoneEmptyMin: 160, // 휴대폰에서 이보다 높은 칸만 "많이 빔"을 본다
  phoneEmptyRatio: 0.5, // 칸 높이 중 내용이 이 비율보다 적고
  phoneEmptyPx: 140, // 빈 높이가 이보다 크면 "휴대폰에서 많이 빔"
};

// 브라우저 안에서 도는 점검 코드. 바깥 변수를 쓰지 않는다 (문자열로 넣음)
// PLAN: { 화면ID: [크기 id] } — 화면마다 쓰는 기기(📱💻 screen-devices.js)의 크기만 잰다 (한 화면 앱·앱이 직접 만든 탭은 '' 키)
function inBrowser(VIEWPORTS, L, appScreenKit, PLAN = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { issues: [], sizes: [] };
  const add = (vp, screen, region, level, kind, message) => {
    const key = [vp ? vp.id : '', screen, region, kind, message].join('|');
    if (out.issues.some((i) => i.key === key)) return;
    // 모든 탭에 늘 보이는 영역(탭 막대·머리글)의 같은 문제는 탭마다 따로 적지 않고 한 줄에 탭 이름을 모은다
    const same = out.issues.find((i) => i.viewport === (vp ? vp.id : '') && i.region === region && i.kind === kind && i.message === message);
    if (same) { if (screen && !same.screens.includes(screen)) { same.screens.push(screen); same.screen = same.screens.length > 3 ? same.screens.length + '개 탭' : same.screens.join(', '); } return; }
    out.issues.push({ key, viewport: vp ? vp.id : '', size: vp ? vp.label + ' ' + vp.width + '×' + vp.height : '', screen, screens: screen ? [screen] : [], region, level, kind, message });
  };
  const px = (v) => parseFloat(v) || 0;
  const transparent = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);

  const measure = (vp, W, D, screen, opts) => {
    const vis = (el) => !!el && (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !!(el.offsetWidth || el.offsetHeight));
    // 가져온 앱(흐름형)의 영역은 display: contents 라 상자가 없다 → 안에 든 요소가 보이면 보이는 영역. 칸 넘침·빈 칸 재기는 건너뛴다
    const contents = (s) => W.getComputedStyle(s).display === 'contents';
    const shown = (s) => vis(s) || (contents(s) && [...s.children].some(vis));
    const leaves = [...D.querySelectorAll('#app section[data-region]')].filter((s) => !s.querySelector('section[data-region]') && shown(s));
    // 1) 페이지 전체 가로 스크롤
    const docW = D.documentElement.scrollWidth;
    if (docW > W.innerWidth + 1) {
      const right = (s) => (contents(s) ? Math.max(0, ...[...s.children].map((c) => c.getBoundingClientRect().right)) : s.getBoundingClientRect().right);
      const wide = leaves.filter((s) => right(s) > W.innerWidth + 1).map((s) => s.dataset.region);
      add(vp, screen, wide[0] || '', 'error', 'hscroll', '화면이 ' + (docW - W.innerWidth) + 'px 넓어 가로 스크롤이 생깁니다' + (wide.length ? ' (넘치는 영역: ' + wide.join(', ') + ')' : ''));
    }
    for (const sec of leaves) {
      const id = sec.dataset.region;
      const cs = W.getComputedStyle(sec);
      const r = sec.getBoundingClientRect();
      const box = !contents(sec);
      // 1-1) 휴대폰에서 칸이 너무 좁음: 데스크톱 격자가 그대로 남아 여러 칸이 옆으로 나란히 쪼개짐
      if (vp.phone && box && r.width > 0 && r.width < L.phoneMinWidth && (sec.textContent || '').trim()) {
        add(vp, screen, id, r.width < 140 ? 'error' : 'warn', 'phone-narrow', '휴대폰에서 칸 폭이 ' + Math.round(r.width) + 'px 밖에 안 됩니다 (옆 칸과 나란히 쪼개져 있음). 레이아웃 → 📱 모바일에서 한 줄로 쌓으세요');
      }
      // 2) 칸 밖으로 넘치는 내용
      if (box && sec.scrollWidth > sec.clientWidth + 2) {
        const clipped = /hidden|clip/.test(cs.overflowX);
        add(vp, screen, id, clipped ? 'error' : 'warn', 'overflow-x', clipped
          ? '내용이 칸보다 ' + (sec.scrollWidth - sec.clientWidth) + 'px 넓어 오른쪽이 잘립니다'
          : '내용이 칸보다 ' + (sec.scrollWidth - sec.clientWidth) + 'px 넓어 칸 안에서 옆으로 밀어야 보입니다');
      }
      if (box && sec.scrollHeight > sec.clientHeight + 2) {
        if (/hidden|clip/.test(cs.overflowY)) add(vp, screen, id, 'error', 'clip-y', '내용이 칸보다 ' + (sec.scrollHeight - sec.clientHeight) + 'px 길어 아래가 잘립니다 (스크롤도 안 됨)');
        else if (sec.scrollHeight > sec.clientHeight * L.scrollRatio) add(vp, screen, id, 'warn', 'scroll-y', '내용이 칸 높이의 ' + (sec.scrollHeight / sec.clientHeight).toFixed(1) + '배라 칸 안에서 많이 내려야 합니다');
      }
      // 2-1) 안쪽 상자에 가려 잘리는 그래프 / 칸 안을 내려야 보이는 그래프 (2026-12-15 앱 5개 시뮬: 고친 뒤 잔차 그래프·x 축이 잘렸는데 "잘 됨")
      //      그래프(canvas·svg)에서 칸까지 올라가며, 넘침을 숨기는 상자에 가려진 높이·폭과 스크롤 상자 밖에 있는 높이를 잰다
      for (const g of sec.querySelectorAll('canvas, svg')) {
        if (!vis(g) || (g.tagName.toLowerCase() === 'svg' && g.parentElement && g.parentElement.closest('svg'))) continue;
        const gb = g.getBoundingClientRect();
        if (gb.width < 60 || gb.height < 40) continue; // 아이콘·작은 그림은 빼고
        let clipPx = 0, hiddenPx = 0;
        for (let a = g.parentElement; a && a !== sec.parentElement; a = a.parentElement) {
          const acs = W.getComputedStyle(a);
          const ab = a.getBoundingClientRect();
          const outY = Math.max(0, gb.bottom - ab.bottom) + Math.max(0, ab.top - gb.top);
          const outX = Math.max(0, gb.right - ab.right) + Math.max(0, ab.left - gb.left);
          const hides = (v) => /hidden|clip/.test(v);
          const scrolls = (v) => /auto|scroll/.test(v);
          if ((hides(acs.overflowY) && outY > 8) || (hides(acs.overflowX) && outX > 8)) clipPx = Math.max(clipPx, hides(acs.overflowY) ? outY : 0, hides(acs.overflowX) ? outX : 0);
          else if (scrolls(acs.overflowY) && a.scrollHeight > a.clientHeight + 2) hiddenPx = Math.max(hiddenPx, outY);
          if (a === sec) break;
        }
        const what = g.tagName.toLowerCase() === 'canvas' ? '그래프(그림판)' : '그래프(그림)';
        if (clipPx > 8) add(vp, screen, id, 'error', 'graph-clip', what + ' 가 둘레 상자보다 커서 ' + Math.round(clipPx) + 'px 잘립니다 (축·눈금 글자가 안 보일 수 있음)');
        else if (hiddenPx > gb.height * 0.25) add(vp, screen, id, 'warn', 'graph-scroll', what + ' 의 ' + Math.round(hiddenPx / gb.height * 100) + '%가 칸 안을 내려야 보입니다 (칸을 키우거나 그래프를 줄이세요)');
      }
      // 2-2) 잘리는 큰 글자·글 묶음 (크게 보기 숫자 "01:0(" , 모둠 카드의 6번째 이름처럼)
      {
        const clippedText = [];
        for (const el of sec.querySelectorAll('*')) {
          if (clippedText.length > 2 || !vis(el) || el.closest('svg') || /^(SELECT|TEXTAREA|INPUT|OPTION|CANVAS)$/.test(el.tagName)) continue;
          const ecs = W.getComputedStyle(el);
          const hy = /hidden|clip/.test(ecs.overflowY), hx = /hidden|clip/.test(ecs.overflowX);
          if (!hy && !hx) continue;
          if (el.clientWidth < 20 || el.clientHeight < 12) continue; // 읽기 도우미용 숨은 글
          const txt = (el.innerText || '').trim().replace(/\s+/g, ' ');
          if (!txt) continue;
          const big = px(ecs.fontSize) >= 24;
          const overY = hy ? el.scrollHeight - el.clientHeight : 0;
          const overX = hx ? el.scrollWidth - el.clientWidth : 0;
          // 한 줄 말줄임(…)은 일부러 줄인 것 — 큰 글자(숫자판)일 때만 문제로
          const ellipsis = ecs.textOverflow === 'ellipsis' && /nowrap|pre/.test(ecs.whiteSpace);
          if ((big && (overX > 2 || overY > 4)) || (!ellipsis && (overY > 12 || overX > 12))) {
            if (clippedText.some((c) => c.el.contains(el) || el.contains(c.el))) continue;
            clippedText.push({ el, t: txt.slice(0, 16), big, over: Math.max(overX, overY) });
          }
        }
        if (clippedText.length) add(vp, screen, id, clippedText.some((c) => c.big) ? 'error' : 'warn', 'text-clip', '상자보다 긴 글이 잘립니다: ' + clippedText.map((c) => '"' + c.t + '" ' + Math.round(c.over) + 'px').join(', '));
      }
      // 3) 안 그려지는 그림
      for (const cv of sec.querySelectorAll('canvas')) {
        if (vis(cv) && cv.clientWidth > 4 && cv.clientHeight > 4 && (!cv.width || !cv.height)) add(vp, screen, id, 'error', 'canvas', '그림판(canvas)이 ' + cv.clientWidth + '×' + cv.clientHeight + ' 자리를 차지하지만 실제 크기가 ' + cv.width + '×' + cv.height + ' 이라 아무것도 안 보입니다');
      }
      for (const im of sec.querySelectorAll('img')) {
        if (vis(im) && im.complete && !im.naturalWidth && im.getAttribute('src')) add(vp, screen, id, 'error', 'image', '그림을 불러오지 못했습니다: ' + im.getAttribute('src').slice(0, 60));
      }
      for (const svg of sec.querySelectorAll('svg')) {
        const b = svg.getBoundingClientRect();
        if (vis(svg) && svg.closest('section') === sec && svg.childElementCount && (b.width < 2 || b.height < 2)) add(vp, screen, id, 'warn', 'svg', 'SVG 그림 크기가 ' + Math.round(b.width) + '×' + Math.round(b.height) + ' 이라 거의 안 보입니다');
      }
      // 4) 누르기 작은 버튼·입력칸 (터치 화면), 너무 작은 글자
      if (vp.touch) {
        const small = [...sec.querySelectorAll('button, input:not([type=hidden]), select, textarea, a[href], [role=button]')].filter((el) => {
          if (!vis(el)) return false;
          const b = el.getBoundingClientRect();
          if (el.type === 'checkbox' || el.type === 'radio') return b.width < 16 || b.height < 16;
          return b.height < L.minTouch || b.width < L.minTouch;
        });
        if (small.length) add(vp, screen, id, 'warn', 'small-control', '손가락으로 누르기 작은 버튼·입력칸 ' + small.length + '개 (높이나 너비 ' + L.minTouch + 'px 미만: ' + small.slice(0, 3).map((el) => (el.innerText || el.value || el.placeholder || el.tagName.toLowerCase()).trim().slice(0, 12)).join(', ') + ')');
      }
      const tiny = [...sec.querySelectorAll('*')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) && vis(el) && px(W.getComputedStyle(el).fontSize) < L.minFont);
      if (tiny.length) add(vp, screen, id, 'warn', 'small-text', L.minFont + 'px 보다 작은 글자 ' + tiny.length + '곳');
      // 5) 큰 화면에서 칸이 내용보다 훨씬 큼
      const usedHeight = () => {
        let bottom = r.top + px(cs.paddingTop);
        for (const el of sec.querySelectorAll('*')) { if (!vis(el)) continue; const b = el.getBoundingClientRect(); if (b.height && b.bottom > bottom) bottom = b.bottom; }
        return Math.min(r.height, bottom - r.top + px(cs.paddingBottom));
      };
      if (box && opts.biggest && r.height > 200) {
        const used = usedHeight();
        if (used / r.height < L.emptyRatio && r.height - used > L.emptyPx) opts.empty.push(id + ' ' + Math.round(used / r.height * 100) + '%');
      }
      // 5-1) 휴대폰에서 칸이 내용보다 훨씬 큼: 컴퓨터에서 세로로 길던 칸(왼쪽 메뉴 등)을 한 줄로 쌓으면 탭 한 줄 아래가 통째로 빈다
      //      (2026-12-22 대여 장부: 화면마다 메뉴 밑 270px 빈칸이 찍혔는데 점검은 짚지 않았다)
      //      표·목록·그래프처럼 쓰면서 채워지는 것이 든 칸은 처음에 비어 있는 것이 맞으므로 보지 않는다 (메뉴·탭 칸은 목록으로 만들어도 본다)
      if (box && vp.phone && r.height > L.phoneEmptyMin) {
        const menu = !!sec.querySelector('nav, [role="tablist"], [role="navigation"]') || /(^|-)(tabs?|nav|menu|tabbar)$/i.test(id);
        const grows = !!sec.querySelector('table, ul, ol, canvas, svg, textarea, video, iframe, output, [aria-live], [role="log"], [role="list"]');
        const used = menu || !grows ? usedHeight() : r.height;
        if (used / r.height < L.phoneEmptyRatio && r.height - used > L.phoneEmptyPx) add(vp, screen, id, 'warn', 'phone-empty', '휴대폰에서 이 칸이 내용보다 훨씬 커서 아래 ' + Math.round(r.height - used) + 'px 가 비어 있습니다 (칸 높이 ' + Math.round(r.height) + 'px). 📐 레이아웃의 📱 모바일에서 이 칸의 높이를 줄이세요');
      }
    }
    // 8) 글자색이 바탕색과 거의 같음 (어두운 화면에서 흰 단추에 흰 글자 등)
    const rgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return p.length >= 3 ? { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } : null; };
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const bgOf = (el) => {
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        const c = W.getComputedStyle(e);
        if (c.backgroundImage && c.backgroundImage !== 'none') return null; // 그림·그라데이션 바탕은 잴 수 없음
        const b = rgb(c.backgroundColor);
        if (b && b.a > 0.6) return b;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    for (const sec of leaves) {
      const faint = [];
      for (const el of sec.querySelectorAll('button, a, label, span, p, b, strong, td, th, li, h1, h2, h3, h4, div, small')) {
        if (faint.length > 4 || !vis(el)) continue;
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue;
        const c = W.getComputedStyle(el);
        if (px(c.opacity) < 0.3 && c.opacity !== '') continue;
        const fg = rgb(c.color);
        const bg = bgOf(el);
        if (!fg || !bg || fg.a < 0.3) continue;
        const l1 = lum(fg), l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        if (ratio < L.minContrast) faint.push({ t: (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 14), ratio });
      }
      // 흰 바탕에 흰 글자처럼 아예 안 보이면 오류, 아주 옅으면 확인
      if (faint.length) add(vp, screen, sec.dataset.region, faint.some((f) => f.ratio < 1.25) ? 'error' : 'warn', 'contrast', '글자색이 바탕색과 거의 같아 글자가 안 보입니다: ' + faint.slice(0, 3).map((f) => '"' + f.t + '"').join(', ') + ' (어두운 화면이면 흰 바탕 단추·창의 글자색을 함께 정하세요)');
    }
    // 9) 소수점 아래가 너무 긴 숫자 (예: 72.61769315524177)
    const longRe = new RegExp('-?\\d+\\.\\d{' + (L.longDecimals + 1) + ',}');
    for (const sec of leaves) {
      const texts = [sec.innerText || '', ...[...sec.querySelectorAll('input, output')].filter(vis).map((i) => i.value || '')];
      const hit = texts.map((t) => longRe.exec(t)).find(Boolean);
      if (hit) add(vp, screen, sec.dataset.region, 'warn', 'long-decimal', '소수점 아래가 너무 긴 숫자가 보입니다 (' + hit[0].slice(0, 18) + '…). 알맞은 자리에서 반올림해 보여 주세요');
    }
    // 10) 떠 있는 둥근 단추(💾 백업·🔒 선생님·💬 AI 등)가 버튼·입력칸을 가림 — 맨 위와 맨 아래로 내려 본 두 자리에서 잰다
    //     (페이지 끝의 버튼은 더 내릴 수 없어 늘 가려짐. 화면 채우기 앱은 내릴 수 없어 처음 자리에서 늘 가려짐)
    const fabs = [...D.querySelectorAll('body *')].filter((el) => {
      if (!vis(el) || W.getComputedStyle(el).position !== 'fixed') return false;
      const b = el.getBoundingClientRect();
      return b.width > 8 && b.height > 8 && b.width < W.innerWidth * 0.6 && b.height < W.innerHeight * 0.3 && W.getComputedStyle(el).pointerEvents !== 'none';
    });
    if (fabs.length) {
      const covered = new Map();
      const sy = W.scrollY;
      for (const y of [0, D.documentElement.scrollHeight]) {
        W.scrollTo(0, y);
        for (const sec of leaves) {
          for (const el of sec.querySelectorAll('button, input:not([type=hidden]), select, textarea, a[href], [role=button]')) {
            if (!vis(el) || fabs.some((f) => f.contains(el))) continue;
            const b = el.getBoundingClientRect();
            if (b.bottom <= 0 || b.top >= W.innerHeight || b.width < 4 || b.height < 4) continue;
            const pts = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 4, b.top + 4], [b.right - 4, b.top + 4], [b.left + 4, b.bottom - 4], [b.right - 4, b.bottom - 4]];
            let hits = 0, by = null;
            for (const [x, yy] of pts) {
              if (x < 0 || yy < 0 || x > W.innerWidth || yy > W.innerHeight) continue;
              const top = D.elementFromPoint(x, yy);
              const f = top && fabs.find((fb) => fb.contains(top));
              if (f && !el.contains(top)) { hits++; by = f; }
            }
            if (hits >= 2 || (hits === 1 && pts[0] && (() => { const t = D.elementFromPoint(pts[0][0], pts[0][1]); return t && by && by.contains(t); })())) {
              const key = sec.dataset.region;
              const label = (el.innerText || el.value || el.placeholder || el.getAttribute('aria-label') || el.tagName.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 14);
              const fab = (by.getAttribute('aria-label') || by.getAttribute('title') || by.innerText || '떠 있는 단추').trim().replace(/\s+/g, ' ').slice(0, 12);
              if (!covered.has(key)) covered.set(key, []);
              const list = covered.get(key);
              if (!list.some((x) => x.label === label)) list.push({ label, fab });
            }
          }
        }
      }
      W.scrollTo(0, sy);
      for (const [rid, list] of covered) add(vp, screen, rid, 'error', 'covered', '화면 구석에 떠 있는 단추(' + [...new Set(list.map((x) => x.fab))].join(', ') + ')가 ' + list.slice(0, 3).map((x) => '"' + x.label + '"').join(', ') + ' 을(를) 가려 누르기 어렵습니다. 칸 아래쪽에 여백을 두거나 그 단추를 구석에서 비켜 두세요');
    }
    // 6) 영역 경계가 안 보임: 붙어 있는 두 영역이 둘 다 테두리·그림자·배경색 없이 페이지 배경과 같을 때
    if (opts.first) {
      const pageBg = (() => { for (const el of [D.querySelector('#app'), D.body, D.documentElement]) { const c = el && W.getComputedStyle(el).backgroundColor; if (!transparent(c)) return c; } return 'rgb(255, 255, 255)'; })();
      const plain = (s) => {
        const c = W.getComputedStyle(s);
        const border = ['Top', 'Right', 'Bottom', 'Left'].some((k) => px(c['border' + k + 'Width']) > 0 && c['border' + k + 'Style'] !== 'none' && !transparent(c['border' + k + 'Color']) && c['border' + k + 'Color'] !== pageBg);
        const bg = !transparent(c.backgroundColor) && c.backgroundColor !== pageBg;
        return !border && !bg && c.boxShadow === 'none' && (s.textContent || '').trim() !== '';
      };
      const flat = leaves.filter((s) => !contents(s)).filter(plain);
      const near = (a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); const gapX = Math.max(0, Math.max(x.left, y.left) - Math.min(x.right, y.right)); const gapY = Math.max(0, Math.max(x.top, y.top) - Math.min(x.bottom, y.bottom)); return gapX <= 24 && gapY <= 24; };
      const pairs = [];
      for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) if (near(flat[i], flat[j])) pairs.push(flat[i].dataset.region + '·' + flat[j].dataset.region);
      if (pairs.length) add(null, screen, flat[0].dataset.region, 'warn', 'boundary', '붙어 있는 영역 사이에 테두리·배경색·그림자가 없어 어디까지가 한 칸인지 알기 어렵습니다 (' + pairs.slice(0, 4).join(', ') + ')');
    }
  };

  // 7) 지금 탭 표시: 탭 이름과 같은 글자의 버튼이 2개 이상 보이는데, 지금 탭 버튼의 모양이 다른 탭 버튼과 똑같을 때
  const checkActiveTab = (W, D, screens, cur) => {
    const vis = (el) => !!el && (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !!(el.offsetWidth || el.offsetHeight));
    // 탭 이름 비교는 아이콘(이모지)·개수 배지를 빼고 한다
    const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*\(?\d+\)?$/, '').trim();
    const titles = new Map(screens.map((s) => [norm(s.title || s.id), s.id]));
    const nameOf = (el) => norm(el.innerText || el.textContent);
    const tabs = [...D.querySelectorAll('#app button, #app a, #app [role=tab], #app [role=button]')].filter((el) => vis(el) && titles.has(nameOf(el)));
    if (new Set(tabs.map((t) => titles.get(nameOf(t)))).size < 2) return null;
    const look = (el) => { const c = W.getComputedStyle(el); return [c.backgroundColor, c.color, c.borderTopColor, c.borderBottomColor, c.borderBottomWidth, c.fontWeight, c.textDecorationLine, c.boxShadow, c.opacity, el.getAttribute('aria-current') || '', el.getAttribute('aria-selected') || ''].join('|'); };
    const mine = tabs.filter((t) => titles.get(nameOf(t)) === cur);
    const others = tabs.filter((t) => titles.get(nameOf(t)) !== cur);
    if (!mine.length || !others.length) return null;
    return mine.every((m) => others.some((o) => look(o) === look(m))) ? tabs[0].closest('section[data-region]')?.dataset.region || '' : null;
  };

  // 이 화면을 이 크기에서 재는지: 쓰는 기기를 정했으면 그 크기만, 아니면 예전처럼(선생님 화면은 휴대폰·태블릿 크기 빼고)
  const wants = (sc, vp, own) => {
    const p = PLAN[own ? '' : (sc.id || '')];
    if (Array.isArray(p)) return p.includes(vp.id);
    return !(sc.audience === 'teacher' && vp.touch);
  };
  // 화면마다 재는 크기 가운데 가장 넓은 것(1024 이상일 때만 "큰 화면에서 많이 빔"을 본다)
  const widest = (sc, own) => Math.max(0, ...VIEWPORTS.filter((v) => wants(sc, v, own)).map((v) => v.width));
  const firstDone = new Set();
  (async () => {
    const box = document.getElementById('box');
    for (let n = 0; n < VIEWPORTS.length; n++) {
      const vp = VIEWPORTS[n];
      const f = document.createElement('iframe');
      f.style.cssText = 'border:0;width:' + vp.width + 'px;height:' + vp.height + 'px';
      box.replaceChildren(f);
      await new Promise((r) => { f.addEventListener('load', r, { once: true }); f.src = '/app'; });
      await sleep(250);
      const W = f.contentWindow, D = f.contentDocument;
      const app = W.__ideApp;
      // 웹앱제작기 화면이 없으면 앱이 직접 만든 탭(아래 탭 막대·옆 메뉴·#주소)을 찾아 화면마다 잰다
      // (화면 너비마다 탭 막대 모양이 달라지므로 크기마다 다시 찾는다)
      const kit = appScreenKit(() => W, () => D, sleep);
      const own = app && app.screens && app.screens.length ? [] : await kit.detect().catch(() => []);
      if (own.length && !out.appScreens) out.appScreens = own.map((s) => ({ id: s.id, title: s.title }));
      const screens = own.length ? own : app && app.screens && app.screens.length ? app.screens : [{ id: '', title: '' }];
      for (const sc of screens) {
        // 그 화면을 쓰는 기기 크기만 (🧑‍🏫 기기를 정하지 않은 선생님 화면은 전자칠판·컴퓨터에만 띄우므로 태블릿·휴대폰 크기에서는 재지 않는다 — 헛경보 막기)
        if (!wants(sc, vp, own.length > 0)) continue;
        if (own.length) { await kit.go(sc.id); await sleep(150); }
        else if (sc.id && app.navigate) {
          app.navigate(sc.id, { silentHash: true }); await sleep(150);
          // 조건(안전 확인·로그인·앞 단계)을 채워야 들어가는 화면은 앱이 다른 화면으로 돌려보낸다 → 예전에는 돌아간 화면을 이 화면 이름으로 쟀다.
          // 앱에 알리지 않고 화면 상자만 열어서 이 화면의 배치를 잰다 (lib/build.js STEP_HELPERS 의 ideForceShow 와 같은 일)
          if (app.getScreen && app.getScreen() !== sc.id) {
            for (const el of D.querySelectorAll('#app > .ide-screen[data-screen]')) { const on = el.dataset.screen === sc.id; el.hidden = !on; el.classList.toggle('active', on); }
            if (!out.gated) out.gated = [];
            if (!out.gated.includes(sc.id)) out.gated.push(sc.id);
            await sleep(60);
          }
        }
        const empty = [];
        const key = sc.id || '';
        const first = !firstDone.has(key);
        firstDone.add(key);
        const top = widest(sc, own.length > 0);
        measure(vp, W, D, sc.title || sc.id, { first, biggest: vp.width === top && top >= 1024, empty });
        // 큰 화면에서 칸이 내용보다 훨씬 큰 영역은 탭마다 한 줄로 모은다
        if (empty.length) add(vp, sc.title || sc.id, empty[0].split(' ')[0], 'warn', 'empty', '큰 화면에서 칸이 내용보다 훨씬 커서 아래가 많이 빕니다 (칸 높이 중 내용 비율: ' + empty.join(', ') + '). 칸 높이를 줄이거나, 레이아웃을 "페이지형"(내용 높이에 맞춤)으로 바꾸거나, 내용을 키우세요');
        if (first && screens.length > 1) {
          const region = checkActiveTab(W, D, screens, sc.id);
          if (region != null) add(null, sc.title || sc.id, region, 'warn', 'active-tab', '"' + (sc.title || sc.id) + '" 탭을 보고 있는데 탭 버튼 모양이 다른 탭과 똑같아 지금 어느 탭인지 알 수 없습니다 (색·굵기·밑줄 또는 aria-current 로 표시)');
        }
      }
      if (own.length) await kit.go(own[0].id);
      out.sizes.push(vp.id);
    }
    const node = document.createElement('script');
    node.id = '__ideViewportResult';
    node.type = 'application/json';
    node.textContent = JSON.stringify(out);
    document.body.appendChild(node);
  })();
}

function run(browser, args, timeout, signal = null) {
  return new Promise((resolve, reject) => {
    execFile(browser, ['--headless=new', ...SANDBOX_ARGS, '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', ...args],
      { timeout, maxBuffer: 15 * 1024 * 1024, ...(signal ? { signal } : {}) }, (err, stdout) => (err && !stdout && !args.some((a) => a.startsWith('--screenshot')) ? reject(err) : resolve(String(stdout || ''))));
  });
}

// plan: [{ screen: 화면 이름, devices: [...] }] — 화면마다 쓰는 기기를 정했으면 점검 결과에 함께 보인다
export function summarizeViewport(raw, shots = [], plan = []) {
  const issues = (raw?.issues || []).map(({ key, screens, ...i }) => i);
  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warnCount = issues.length - errorCount;
  return { sizes: VIEWPORTS.filter((v) => (raw?.sizes || []).includes(v.id)), screens: raw?.appScreens || [], issues, errorCount, warnCount, ok: errorCount === 0, shots, ...(plan.length ? { plan } : {}), ...(raw?.gated?.length ? { gated: raw.gated } : {}) };
}

// 📱💻 화면마다 쓰는 기기 → 잴 크기 (기기를 정한 화면이 없으면 예전처럼 모두)
export function viewportJobs(layout) {
  const plan = viewportPlan(layout);
  const vps = VIEWPORTS.filter((v) => neededViewports(layout, VIEWPORTS.map((x) => x.id)).includes(v.id));
  const named = layoutScreens(layout).filter((sc) => devicesOf(sc).length).map((sc) => ({ screen: sc.title || layout.name || '이 앱', devices: devicesOf(sc) }));
  return { plan, viewports: vps, named };
}

// 품질 검토에 보낼 화면 그림 고르기: 화면마다 그 화면의 첫 기기 크기(휴대폰 → 노트북 → 태블릿 가로 → 전자칠판 → 태블릿 세로 차례)부터 돌아가며
export function pickShots(shots = [], limit = 8) {
  const pref = ['phone', 'laptop', 'tablet-landscape', 'desktop', 'tablet-portrait'];
  const byScreen = new Map();
  for (const s of shots) { if (!byScreen.has(s.screen)) byScreen.set(s.screen, []); byScreen.get(s.screen).push(s); }
  for (const l of byScreen.values()) l.sort((a, b) => pref.indexOf(a.viewport) - pref.indexOf(b.viewport));
  const out = [];
  for (let round = 0; round < pref.length && out.length < limit; round++) {
    for (const l of byScreen.values()) if (l[round] && out.length < limit) out.push(l[round]);
  }
  return out;
}
export const viewportSize = (id) => { const v = VIEWPORTS.find((x) => x.id === id) || VIEWPORTS[0]; return [v.width, v.height]; };

// shotsDir: 주면 크기마다·탭마다 화면 그림을 <shotsDir>/<크기>_<탭>.png 로 저장한다
// seed: 점검용 예시 자료 [[저장 키, 값], ...] — 주면 앱이 열릴 때마다 그 자료로 시작한다 (자료가 있어야 보이는 표·목록의 배치도 재려고)
export async function checkViewports(project, browser, { shotsDir = '', timeoutMs = 90000, seed = null, signal = null } = {}) {
  const seedHook = Array.isArray(seed) && seed.length
    ? `<script>(() => { try { const items = ${JSON.stringify(seed).replace(/</g, '\\u003c')}; for (const [k, v] of items) localStorage.setItem(k, v); } catch {} })();</script>\n`
    : '';
  const appHtml = await buildApp(project, { preview: false, noFieldErrors: true, inject: seedHook + SHOT_HOOK, teacher: 'check' });
  const jobs = viewportJobs(await project.getLayout());
  const page = `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="box"></div><script>(${inBrowser.toString()})(${JSON.stringify(jobs.viewports)}, ${JSON.stringify(VIEWPORT_LIMITS)}, ${appScreenKit.toString()}, ${JSON.stringify(jobs.plan)});</script></body></html>`;
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url.startsWith('/app') ? appHtml : page);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  try {
    const big = Math.max(...jobs.viewports.map((v) => v.width)) + 40;
    const dom = await run(browser, [`--window-size=${big},1200`, '--virtual-time-budget=20000', '--dump-dom', `http://127.0.0.1:${port}/`], timeoutMs, signal);
    const m = dom.match(/<script id="__ideViewportResult" type="application\/json">([\s\S]*?)<\/script>/);
    if (!m) return { error: '화면 크기별 점검 결과를 받지 못했습니다 (시간 초과)' };
    const raw = JSON.parse(m[1]);
    const shots = shotsDir && !signal?.aborted ? await takeShots(browser, port, project, shotsDir, raw.appScreens, jobs, signal) : [];
    return summarizeViewport(raw, shots, jobs.named);
  } finally {
    srv.close();
  }
}

// 화면 그림을 찍을 때 앱이 직접 만든 탭으로 가기: 주소에 ?__ideAppScreen=app:2 를 붙이면 그 탭을 눌러 둔다.
// ?screen=화면ID 로 열었는데 앱이 다른 화면으로 돌려보냈으면(조건을 채워야 들어가는 화면) 화면 상자만 열어서 그 화면을 찍는다
// — 예전에는 "측정" 그림이라며 돌아간 "준비" 화면이 찍혔다
const SHOT_HOOK = `<script>(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const forced = new URLSearchParams(location.search).get('screen');
  if (forced) window.addEventListener('load', async () => {
    await sleep(150);
    const app = window.__ideApp;
    if (!app || !app.getScreen || app.getScreen() === forced || !(app.screens || []).some((x) => x.id === forced)) return;
    for (const el of document.querySelectorAll('#app > .ide-screen[data-screen]')) { const on = el.dataset.screen === forced; el.hidden = !on; el.classList.toggle('active', on); }
  });
  const want = new URLSearchParams(location.search).get('__ideAppScreen');
  if (!want) return;
  window.addEventListener('load', async () => {
    await sleep(100);
    const kit = (${appScreenKit.toString()})(() => window, () => document, sleep);
    const list = await kit.detect().catch(() => []);
    if (list.some((s) => s.id === want)) await kit.go(want);
  });
})();</script>`;

async function takeShots(browser, port, project, dir, appScreens, jobs = { plan: {}, viewports: VIEWPORTS }, signal = null) {
  const layout = await project.getLayout();
  const own = Array.isArray(appScreens) && appScreens.length ? appScreens : null;
  const screens = own || (Array.isArray(layout.screens) && layout.screens.length ? layout.screens : [{ id: '', title: '' }]);
  await fs.mkdir(dir, { recursive: true });
  for (const f of await fs.readdir(dir)) if (f.endsWith('.png')) await fs.rm(path.join(dir, f), { force: true });
  const shots = [];
  for (const vp of jobs.viewports) {
    for (const sc of screens) {
      // 그 화면을 쓰는 기기 크기만 (기기를 정하지 않은 선생님 화면은 전자칠판·컴퓨터 크기만)
      const p = jobs.plan[own || screens.length < 2 ? '' : (sc.id || '')];
      if (Array.isArray(p) ? !p.includes(vp.id) : (!own && sc.audience === 'teacher' && vp.touch)) continue;
      if (signal?.aborted) break; // ⏹ 멈췄으면 남은 화면 그림은 찍지 않는다
      const file = `${vp.id}${sc.id ? '_' + sc.id.replace(/[^\w-]/g, '-') : ''}.png`;
      const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-vp-'));
      try {
        await run(browser, [`--user-data-dir=${profile}`, `--window-size=${vp.width},${vp.height}`, '--virtual-time-budget=3000', `--screenshot=${path.join(dir, file)}`,
          `http://127.0.0.1:${port}/app${sc.id ? (own ? '?__ideAppScreen=' : '?screen=') + encodeURIComponent(sc.id) : ''}`], 30000, signal);
        await fs.access(path.join(dir, file));
        shots.push({ viewport: vp.id, size: `${vp.label} ${vp.width}×${vp.height}`, screen: sc.title || sc.id, file });
      } catch {} finally {
        fs.rm(profile, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
  return shots;
}
