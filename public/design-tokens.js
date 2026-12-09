// 🎨 디자인 토큰: 색·글씨 크기·모서리·간격·그림자를 한곳(shared/global.css 의 :root)에서 관리한다.
// - 사람 말 이름(강조 색, 바탕 색 …)으로 읽고 고친다 (tokens.js 가 실제 :root 블록을 고침)
// - 🎨 디자인 블록(@design-tokens)에 토큰이 실제로 쓰이는 기본 모양(.ui-card, .ui-btn …)을 넣는다
// - 영역 CSS 에 박힌 색을 토큰(var(--…))으로 바꿔 "한 번 바꾸면 앱 전체가 바뀌게" 한다
// - 영역을 만드는 AI 에게 토큰 목록과 규칙을 알려 준다
// 서버(Node)와 브라우저가 함께 쓰는 순수 모듈이라 DOM 을 쓰지 않는다.
import { readTokens, setToken, isColor, toHex6, DESIGN_START, DESIGN_END, semanticTokens, isDarkColor, SERIES_COLORS } from './tokens.js';

export const TOKEN_GROUPS = [
  { id: 'color', label: '색' },
  { id: 'shape', label: '글씨 · 모양' },
];

// type: color | px | choice. 이름(name)은 길잡이·템플릿이 이미 쓰는 이름과 같다
export const TOKEN_DEFS = [
  { name: '--primary', label: '강조 색', help: '주 버튼 · 고른 탭 · 링크', group: 'color', type: 'color', def: '#3b5bdb' },
  { name: '--bg', label: '바탕 색', help: '앱 전체 바탕', group: 'color', type: 'color', def: '#f4f6fb' },
  { name: '--surface', label: '카드 색', help: '카드 · 상자 · 입력칸 바탕', group: 'color', type: 'color', def: '#ffffff' },
  { name: '--text', label: '글자 색', help: '본문 글자', group: 'color', type: 'color', def: '#1c2333' },
  { name: '--muted', label: '흐린 글자 색', help: '설명 · 날짜 같은 작은 글', group: 'color', type: 'color', def: '#64748b' },
  { name: '--border', label: '테두리 색', help: '칸 · 카드 테두리, 나눔 선', group: 'color', type: 'color', def: '#dfe4ee' },
  { name: '--danger', label: '경고 색', help: '삭제 · 결석 · 오류', group: 'color', type: 'color', def: '#e03131' },
  { name: '--ok', label: '좋음 색', help: '맞음 · 저장됨 · 출석', group: 'color', type: 'color', def: '#2f9e44' },
  { name: '--warn', label: '주의 색', help: '튀는 값 · 빈칸 · 확인 필요', group: 'color', type: 'color', def: '#e67700' },
  { name: '--font-size', label: '글씨 크기', help: '본문 글씨 (제목은 이것에 맞춰 커짐)', group: 'shape', type: 'px', min: 12, max: 26, def: 15 },
  { name: '--radius', label: '모서리 둥글기', help: '버튼 · 카드 · 입력칸 모서리', group: 'shape', type: 'px', min: 0, max: 28, def: 10 },
  { name: '--space', label: '간격', help: '칸 사이 · 카드 안쪽 여백', group: 'shape', type: 'px', min: 4, max: 28, def: 12 },
  {
    name: '--shadow', label: '그림자', help: '카드가 떠 보이는 정도', group: 'shape', type: 'choice', def: 'soft',
    options: [
      { id: 'none', label: '없음', v: 'none' },
      { id: 'soft', label: '살짝', v: '0 1px 3px rgba(0, 0, 0, .08)' },
      { id: 'lift', label: '뚜렷하게', v: '0 6px 18px rgba(0, 0, 0, .14)' },
    ],
  },
  // 계열 색: 🎨 창에는 따로 보이지 않고 기본값으로 채워 둔다 (📈 app.lab 그래프의 모둠 순서 색과 같음)
  { name: '--c1', label: '1번째 계열 색', help: '모둠 · 그래프 계열 1', group: 'series', type: 'color', def: SERIES_COLORS[0] },
  { name: '--c2', label: '2번째 계열 색', help: '모둠 · 그래프 계열 2', group: 'series', type: 'color', def: SERIES_COLORS[1] },
  { name: '--c3', label: '3번째 계열 색', help: '모둠 · 그래프 계열 3', group: 'series', type: 'color', def: SERIES_COLORS[2] },
  { name: '--c4', label: '4번째 계열 색', help: '모둠 · 그래프 계열 4', group: 'series', type: 'color', def: SERIES_COLORS[3] },
  { name: '--c5', label: '5번째 계열 색', help: '모둠 · 그래프 계열 5', group: 'series', type: 'color', def: SERIES_COLORS[4] },
  { name: '--c6', label: '6번째 계열 색', help: '모둠 · 그래프 계열 6', group: 'series', type: 'color', def: SERIES_COLORS[5] },
];
const DEF = new Map(TOKEN_DEFS.map((d) => [d.name, d]));
// 사람이 고르지 않고 자동으로 맞추는 토큰 (강조 색 위 글자: 밝기를 보고 흰색/검은색)
export const AUTO_TOKENS = ['--on-primary'];

export const defaultValue = (d) => (d.type === 'px' ? `${d.def}px` : d.type === 'choice' ? d.options.find((o) => o.id === d.def).v : d.def);

// 색 밝기 (0~1). 강조 색 위 글자색 고르기·대비 경고에 쓴다
function rgb(hex) {
  const h = toHex6(String(hex || '').trim()).slice(1);
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
export function luminance(hex) {
  const c = rgb(hex);
  if (!c) return null;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  if (la == null || lb == null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export const onColor = (hex) => ((luminance(hex) ?? 0) > 0.42 ? '#111111' : '#ffffff');

// 지금 앱의 디자인 값 (kind: light | dark). 정하지 않은 토큰은 기본값과 set:false
export function readDesign(css, kind = 'light') {
  const { tokens, hasDark } = readTokens(String(css || ''));
  const byName = new Map(tokens.map((t) => [t.name, t]));
  const values = {};
  const set = {};
  for (const d of TOKEN_DEFS) {
    const t = byName.get(d.name);
    const v = (kind === 'dark' && t?.dark) || t?.light || '';
    values[d.name] = v || defaultValue(d);
    set[d.name] = Boolean(v);
  }
  // 이 앱에만 있는 다른 색 토큰 (가져온 앱 · 직접 만든 토큰)
  const extra = tokens
    .filter((t) => !DEF.has(t.name) && !AUTO_TOKENS.includes(t.name) && isColor((kind === 'dark' && t.dark) || t.light))
    .map((t) => ({ name: t.name, value: (kind === 'dark' && t.dark) || t.light }));
  return { values, set, extra, hasDark, anySet: Object.values(set).some(Boolean) };
}

// px 토큰 → 숫자, choice 토큰 → 옵션 id (화면의 밀대·단추에 쓰려고)
export function pxOf(v, dflt) {
  const m = String(v || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*px\s*$/);
  return m ? Number(m[1]) : dflt;
}
export function choiceOf(d, v) {
  const s = String(v || '').replace(/\s+/g, ' ').trim();
  return (d.options.find((o) => o.v === s) || d.options.find((o) => o.id === 'none' && s === 'none'))?.id || '';
}

// 값 정리: 색은 #rrggbb, px 는 범위 안 숫자, choice 는 옵션 값. 이상한 값은 null
export function cleanValue(name, value) {
  const d = DEF.get(name);
  const v = String(value ?? '').trim();
  if (!d) return /^[#\w\s(),.%-]{1,80}$/.test(v) && !/[;{}]/.test(v) ? v : null;
  if (d.type === 'color') return isColor(v) ? toHex6(v).toLowerCase() : null;
  if (d.type === 'px') {
    const n = typeof value === 'number' ? value : pxOf(v, NaN);
    return Number.isFinite(n) ? `${Math.max(d.min, Math.min(d.max, Math.round(n)))}px` : null;
  }
  const o = d.options.find((x) => x.id === v || x.v === v);
  return o ? o.v : null;
}

// 🎨 디자인 블록: 토큰이 실제로 쓰이는 기본 모양. flow(가져온 앱)는 원래 모습을 지키려고 body 규칙을 넣지 않는다
export function designBaseCss({ flow = false } = {}) {
  return `${flow ? '' : `body { background: var(--bg); color: var(--text); font-size: var(--font-size); }
`}/* 공통 모양: 영역 코드가 이 클래스를 쓰면 🎨 디자인을 바꿀 때 앱 전체가 함께 바뀝니다 */
.ui-card { background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: var(--radius); padding: var(--space); box-shadow: var(--shadow); }
.ui-btn { display: inline-flex; align-items: center; justify-content: center; gap: .4em; min-height: 44px; padding: 0 calc(var(--space) * 1.2); border-radius: var(--radius); border: 1px solid var(--border); background: var(--surface); color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
.ui-btn.primary { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.ui-btn.danger { background: var(--danger); border-color: var(--danger); color: #fff; }
.ui-input { min-height: 44px; padding: 0 .75em; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); font: inherit; }
.ui-chip { display: inline-flex; align-items: center; gap: .3em; padding: .2em .75em; border-radius: 999px; background: color-mix(in srgb, var(--primary) 12%, var(--surface)); color: var(--primary); font-size: .9em; }
.ui-muted { color: var(--muted); }
.ui-title { font-size: 1.35em; font-weight: 800; margin: 0; }`;
}

const blockRe = /\/\* @design-tokens:start[\s\S]*?@design-tokens:end \*\/\n?/;
export const hasDesignBlock = (css) => blockRe.test(String(css || ''));

// 블록이 없으면 만든다: 파일 맨 앞(@charset·@import 뒤). 앞에 둬야 사용자·AI 가 뒤에 쓴 공통 CSS 가 이긴다
export function ensureDesignBlock(css, opts = {}) {
  let s = String(css || '');
  const inner = `${DESIGN_START} (🎨 디자인 창이 관리하는 부분 — 값은 🎨 디자인에서 바꾸세요) */\n:root {\n}\n${designBaseCss(opts)}\n/* ${DESIGN_END}\n`;
  if (blockRe.test(s)) {
    // 기본 모양은 늘 최신으로 (토큰 값이 든 :root 는 그대로)
    return s.replace(blockRe, (blk) => {
      const root = blk.match(/:root\s*\{[^}]*\}/)?.[0] || ':root {\n}';
      return `${DESIGN_START} (🎨 디자인 창이 관리하는 부분 — 값은 🎨 디자인에서 바꾸세요) */\n${root}\n${designBaseCss(opts)}\n/* ${DESIGN_END}\n`;
    });
  }
  // @charset·@import 는 맨 앞에 있어야 하므로 그 뒤에 (그 사이 주석은 건너뛰되, 다른 블록의 시작 주석 안으로 들어가지 않게)
  let end = 0;
  const tok = /\s+|\/\*[\s\S]*?\*\/|@charset[^;]*;|@import[^;]*;/y;
  for (let m; (m = tok.exec(s));) {
    if (/^@/.test(m[0])) end = tok.lastIndex;
  }
  const head = s.slice(0, end);
  return `${head}${head && !head.endsWith('\n') ? '\n' : ''}${inner}${s.slice(head.length)}`;
}

// 값 여러 개를 한 번에 쓴다: { '--primary': '#…', '--radius': 12 } → 새 CSS
// 정하지 않았던 토큰도 지금 보이는 값(기본값)으로 채워 둔다: 기본 모양(.ui-*)이 var() 로 쓰기 때문
export function writeDesign(css, patch = {}, { kind = 'light', flow = false } = {}) {
  let s = ensureDesignBlock(css, { flow });
  const cur = readDesign(s, kind);
  // 상태 색 기본값은 바탕 밝기에 맞춘다 (어두운 바탕이면 밝은 초록·노랑·빨강)
  const sem = semanticTokens({ dark: isDarkColor(cleanValue('--bg', patch['--bg']) || cur.values['--bg']) });
  const semDefault = (name) => sem[name] || '';
  for (const d of TOKEN_DEFS) {
    const want = d.name in patch ? cleanValue(d.name, patch[d.name]) : null;
    if (want) s = setToken(s, kind, d.name, want);
    else if (!cur.set[d.name] && kind === 'light') s = setToken(s, kind, d.name, semDefault(d.name) || defaultValue(d));
  }
  for (const [name, v] of Object.entries(patch)) {
    if (DEF.has(name) || !/^--[\w-]{1,40}$/.test(name)) continue;
    const c = cleanValue(name, v);
    if (c) s = setToken(s, kind, name, c);
  }
  const primary = readDesign(s, kind).values['--primary'];
  if (isColor(primary)) s = setToken(s, kind, '--on-primary', onColor(primary));
  return s;
}

// 분위기 묶음(길잡이 DESIGN_MOODS 처럼 { tokens: {...} })을 한 번에
export function applyPreset(css, preset, opts) {
  return writeDesign(css, { ...(preset?.tokens || {}) }, opts);
}

// 눈으로 확인할 점: 글자와 바탕 대비가 낮으면 쉬운 말로 알려 준다
export function designWarnings(values) {
  const out = [];
  const c1 = contrast(values['--text'], values['--bg']);
  if (c1 != null && c1 < 4.5) out.push('글자 색과 바탕 색이 비슷해서 글이 잘 안 보일 수 있어요');
  const c2 = contrast(values['--text'], values['--surface']);
  if (c2 != null && c2 < 4.5) out.push('글자 색과 카드 색이 비슷해서 카드 안 글이 잘 안 보일 수 있어요');
  const c3 = contrast(values['--muted'], values['--surface']);
  if (c3 != null && c3 < 2.6) out.push('흐린 글자 색이 너무 흐려서 설명 글이 안 보일 수 있어요');
  const px = pxOf(values['--font-size'], 15);
  if (px < 14) out.push('글씨가 작아서 휴대폰·칠판에서 읽기 어려울 수 있어요');
  return out;
}

// ── 박힌 색을 토큰으로 모으기 ──
// 속성마다 바꿔도 되는 토큰이 다르다 (글자색 #fff 를 카드 색으로 바꾸면 어두운 테마에서 글이 사라지므로)
const PROP_TOKENS = [
  [/^(color|fill|caret-color)$/, ['--text', '--muted', '--primary', '--danger']],
  [/^(background|background-color)$/, ['--bg', '--surface', '--primary', '--danger', '--border']],
  [/^(border|border-(top|right|bottom|left)|border(-\w+)?-color|outline|outline-color|box-shadow|stroke|accent-color|text-decoration-color)$/, ['--border', '--primary', '--danger', '--muted']],
];
function rgbDist(a, b) {
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return Infinity;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// css 의 선언 값 안 #색을 같은(near 면 아주 비슷한) 토큰 색 var(--…) 로 바꾼다. :root 안 선언은 건드리지 않는다
// → { css, count, changes: [{ from, to }] }
// also: 다른 값 묶음들(예: 🎨 창을 열 때의 값) — 이미 바꾼 뒤에 모아도 원래 색으로 만든 코드를 찾게
export function tokenizeCss(css, values, { near = true, radius = true, also = [] } = {}) {
  const sets = [values, ...also].filter(Boolean);
  const src = String(css || '');
  let count = 0;
  const changes = [];
  const out = src.replace(/(^|[{;\s])([a-z-]+)\s*:\s*([^;{}]+)/gi, (whole, pre, prop, val, off) => {
    const before = src.slice(0, off);
    if (/:root\s*\{[^}]*$/.test(before) || /^--/.test(prop)) return whole;
    const p = prop.toLowerCase();
    let next = val;
    const allowed = PROP_TOKENS.find(([re]) => re.test(p))?.[1];
    if (allowed) {
      next = next.replace(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi, (hex) => {
        let best = null;
        let bestD = Infinity;
        for (const name of allowed) {
          for (const set of sets) {
            const d = rgbDist(hex, set[name]);
            if (d < bestD) { bestD = d; best = name; }
          }
        }
        if (!best || bestD > (near ? 10 : 0.5)) return hex;
        count++;
        changes.push({ from: hex, to: best });
        return `var(${best})`;
      });
    }
    if (radius && /^border(-(top|bottom)-(left|right))?-radius$/.test(p) && sets.some((set) => pxOf(next, -1) === pxOf(set['--radius'], -2))) {
      count++;
      changes.push({ from: next.trim(), to: '--radius' });
      next = next.replace(/\S+/, 'var(--radius)');
    }
    return next === val ? whole : `${pre}${prop}: ${next}`;
  });
  return { css: out, count, changes };
}

// 영역 CSS 에서 토큰 대신 직접 쓴 색이 몇 개인지 (🎨 창에서 "모으기" 안내용)
export function countLooseColors(css) {
  return (String(css || '').replace(/:root\s*\{[^}]*\}/g, '').match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) || []).length;
}

// ── 영역 AI 에게 ──
export function designPromptSection(css) {
  const { values, set, extra } = readDesign(css);
  if (!Object.values(set).some(Boolean)) return '';
  const SEM = ['--ok', '--warn', '--danger'];
  const isSeries = (d) => d.group === 'series';
  const lines = TOKEN_DEFS.filter((d) => set[d.name] && !isSeries(d) && !SEM.includes(d.name)).map((d) => `- var(${d.name}) ${d.label} = ${values[d.name]}${d.help ? ` (${d.help})` : ''}`);
  if (/--on-primary/.test(css)) lines.push('- var(--on-primary) 강조 색 위에 놓는 글자 색 (자동)');
  // 상태 색·계열 색: 아직 CSS 에 없으면 기본값을 함께 쓰는 꼴(var(--ok, #2f9e44))로 알려 준다 (없는 변수는 색이 사라지므로)
  const dark = isDarkColor(values['--bg']);
  const sem = semanticTokens({ dark });
  const ref = (name) => (set[name] ? `var(${name})` : `var(${name}, ${sem[name]})`);
  lines.push(`- 상태 색: ${SEM.map((n) => `${ref(n)} ${DEF.get(n).label}(${DEF.get(n).help})`).join(' · ')}`);
  const series = TOKEN_DEFS.filter(isSeries).map((d) => ref(d.name));
  lines.push(`- 계열 색 (모둠·조건마다 다른 색, 1모둠 = 첫째 …): ${series.join(' · ')}`);
  const known = new Set([...TOKEN_DEFS.map((d) => d.name)]);
  for (const e of extra.filter((x) => !known.has(x.name)).slice(0, 8)) lines.push(`- var(${e.name}) = ${e.value} (이 앱의 추가 색)`);
  const ui = hasDesignBlock(css)
    ? '\n공통 모양 클래스 (global.css 에 있음 — 새로 만들지 말고 그대로 쓰세요): .ui-card(카드) · .ui-btn / .ui-btn.primary / .ui-btn.danger(버튼) · .ui-input(입력칸) · .ui-chip(꼬리표) · .ui-muted(흐린 글) · .ui-title(제목). 영역에 맞게 크기·배치만 더하세요.'
    : '';
  const shape = ['--space', '--shadow'].filter((n) => set[n]).map((n) => DEF.get(n).label);
  return `\n# 디자인 토큰 (사용자가 🎨 디자인에서 앱 전체에 정한 값 — 반드시 지킬 것)
${lines.join('\n')}
규칙: 색·글씨 크기·모서리${shape.length ? `·${shape.join('·')}` : ''} 값을 직접 쓰지 말고 반드시 위 var(--이름) 을 쓰세요 (사용자가 한곳에서 바꾸면 앱 전체가 함께 바뀝니다). 상태 색·계열 색도 토큰이므로 "모둠마다 다른 색", "튀는 값은 주의 색" 같은 요구는 이것으로 맞춥니다.
📈 app.lab 그래프를 쓰면: 모둠 색을 끝까지 고정하려면 N모둠 계열에 color: 'var(--cN)' (N = 모둠 번호, 예: 3모둠 → 'var(--c3)') 를 넘기고 칩·표의 그 모둠도 같은 var(--cN) 으로 칠하세요 (어떤 모둠만 보여도 색이 바뀌지 않습니다). 모둠이 아닌 계열은 color 를 주지 않으면 계열 색 차례대로 자동으로 칠해집니다.
연한 색이 필요하면 color-mix(in srgb, var(--primary) 15%, var(--surface)) 처럼 토큰에서 만들고, 글씨 크기는 var(--font-size) 기준 em 으로 쓰세요.${ui}
`;
}
