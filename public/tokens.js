// 디자인 토큰: global.css 의 :root { --이름: 값 } (라이트)과 @media (prefers-color-scheme: dark) { :root { … } } (다크)를
// 읽고 고친다. 나머지 CSS 는 한 글자도 건드리지 않는다.

// 주석·문자열을 같은 길이의 공백으로 가려 중괄호 위치를 정확히 센다
function mask(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, (m) => ' '.repeat(m.length))
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (m) => ' '.repeat(m.length));
}

function closing(masked, open) {
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    if (masked[i] === '{') depth++;
    else if (masked[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

// :root 블록들의 위치 (문서 순서). kind: 'light'(최상위) | 'dark'(prefers-color-scheme: dark 안)
// 같은 종류의 블록이 여러 개면(템플릿 테마 + 🧭 길잡이 + 🎨 디자인) 뒤의 값이 이긴다 — CSS 와 똑같이.
function rootBlocks(css) {
  const masked = mask(css);
  const out = [];
  for (const m of masked.matchAll(/:root\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    // 이 위치를 감싸는 at-rule 찾기
    let depth = 0;
    let parentOpen = -1;
    for (let i = 0; i < m.index; i++) {
      if (masked[i] === '{') {
        depth++;
        if (depth === 1) parentOpen = i;
      } else if (masked[i] === '}') depth--;
    }
    const close = closing(masked, open);
    if (close < 0) continue;
    let kind = null;
    if (depth === 0) kind = 'light';
    else if (depth === 1) {
      const head = masked.slice(masked.lastIndexOf('}', parentOpen) + 1, parentOpen);
      if (/prefers-color-scheme\s*:\s*dark/.test(head)) kind = 'dark';
    }
    if (kind) out.push({ kind, start: open + 1, end: close });
  }
  return out;
}

const DECL = /(--[\w-]+)\s*:\s*([^;}]+?)\s*(;|(?=\}|$))/g;
const declRe = (name) => new RegExp(`(^|[\\s;{])(${name.replace(/[-]/g, '\\-')})\\s*:\\s*([^;}]+?)\\s*(;|(?=\\}|$))`);

// 🎨 디자인 창이 관리하는 블록 (design-tokens.js). 새 토큰은 이 블록이 있으면 여기에 넣는다
export const DESIGN_START = '/* @design-tokens:start';
export const DESIGN_END = '@design-tokens:end */';

export function readTokens(css) {
  const tokens = new Map();
  const blocks = rootBlocks(css);
  for (const b of blocks) {
    for (const m of css.slice(b.start, b.end).matchAll(DECL)) {
      const t = tokens.get(m[1]) || { name: m[1], light: '', dark: '' };
      t[b.kind] = m[2].trim();
      tokens.set(m[1], t);
    }
  }
  return { tokens: [...tokens.values()], hasDark: blocks.some((b) => b.kind === 'dark') };
}

// 토큰 하나의 값을 바꾼다. 이미 있으면 "이기는"(마지막) 선언을 고치고, 없으면 🎨 디자인 블록(없으면 첫 블록) 끝에 추가,
// 블록이 아예 없으면 만든다. value 가 '' 면 그 종류의 모든 블록에서 지운다
export function setToken(css, kind, name, value) {
  const re = declRe(name);
  const ofKind = () => rootBlocks(css).filter((x) => x.kind === kind);
  if (!value) {
    for (let guard = 0; guard < 20; guard++) {
      const b = ofKind().filter((x) => re.test(css.slice(x.start, x.end))).pop();
      if (!b) break;
      const body = css.slice(b.start, b.end);
      const m = body.match(re);
      const at = m.index + m[1].length;
      css = css.slice(0, b.start) + body.slice(0, at) + body.slice(at + m[0].length - m[1].length).replace(/^\s*\n/, '') + css.slice(b.end);
    }
    return css;
  }
  let blocks = ofKind();
  let b = blocks.filter((x) => re.test(css.slice(x.start, x.end))).pop();
  if (!b) {
    const ds = css.indexOf(DESIGN_START);
    const de = ds >= 0 ? css.indexOf(DESIGN_END, ds) : -1;
    b = blocks.find((x) => ds >= 0 && x.start > ds && x.end < de) || blocks[0];
  }
  if (!b) {
    css = kind === 'light'
      ? `:root {\n}\n${css}`
      : `${css.trimEnd()}\n\n@media (prefers-color-scheme: dark) {\n  :root {\n  }\n}\n`;
    blocks = rootBlocks(css);
    b = blocks.find((x) => x.kind === kind);
  }
  const body = css.slice(b.start, b.end);
  const m = body.match(re);
  let next;
  if (m) {
    const at = m.index + m[1].length;
    next = body.slice(0, at) + `${name}: ${value};` + body.slice(at + m[0].length - m[1].length);
  } else {
    const indent = kind === 'dark' ? '    ' : '  ';
    const trimmed = body.replace(/\s*$/, '');
    // 마지막 선언에 ; 이 없으면 붙여 준다 (아니면 새 줄이 앞 값에 이어져 버린다)
    const sep = !trimmed.trim() || /;$/.test(trimmed) ? '' : ';';
    next = `${trimmed}${sep}\n${indent}${name}: ${value};\n${kind === 'dark' ? '  ' : ''}`;
  }
  return css.slice(0, b.start) + next + css.slice(b.end);
}

// 다크 모드 블록을 라이트 값으로 채워 만든다 (색만 나중에 바꾸면 되게)
export function addDarkFromLight(css) {
  const { tokens } = readTokens(css);
  for (const t of tokens) if (!t.dark && t.light) css = setToken(css, 'dark', t.name, t.light);
  return css;
}

export const isColor = (v) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v).trim());
export const toHex6 = (v) => {
  const s = String(v).trim();
  return s.length === 4 ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}` : s;
};

// ── 상태 색·계열 색 (앱마다 늘 있어야 하는 토큰) ──
// "색은 직접 쓰지 말 것" 규칙과 "모둠마다 다른 색"·"튀는 값은 경고색" 이 부딪치지 않게, 그런 색도 토큰으로 둔다.
// 계열 색 --c1~--c6 은 📈 app.lab 그래프·📶 app.ble 가 모둠 순서대로 쓰는 색과 같다 (칩·표의 모둠 색과 그래프 색이 맞게)
export const SERIES_COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678'];
export const SEMANTIC_NAMES = ['--ok', '--warn', '--danger', '--c1', '--c2', '--c3', '--c4', '--c5', '--c6'];

// dark: 바탕이 어두운 분위기(어두운 화면)면 상태 색을 밝게
export function semanticTokens({ dark = false } = {}) {
  return {
    '--ok': dark ? '#51cf66' : '#2f9e44',
    '--warn': dark ? '#fcc419' : '#e67700',
    '--danger': dark ? '#ff6b6b' : '#e03131',
    ...Object.fromEntries(SERIES_COLORS.map((c, i) => [`--c${i + 1}`, c])),
  };
}

// 바탕 색이 어두운지 (#rgb / #rrggbb 만, 모르면 false)
export function isDarkColor(v) {
  if (!isColor(v)) return false;
  const h = toHex6(v).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35;
}

// 없는 상태 색·계열 색만 채운다 (사람이 정한 값은 그대로). 다크 블록이 있으면 거기도 어두운 바탕용 값으로
export function ensureSemanticTokens(css) {
  let s = String(css || '');
  const { tokens, hasDark } = readTokens(s);
  const by = new Map(tokens.map((t) => [t.name, t]));
  const light = semanticTokens({ dark: isDarkColor(by.get('--bg')?.light) });
  for (const [name, v] of Object.entries(light)) if (!by.get(name)?.light) s = setToken(s, 'light', name, v);
  if (hasDark) {
    const dark = semanticTokens({ dark: true });
    for (const [name, v] of Object.entries(dark)) if (!by.get(name)?.dark) s = setToken(s, 'dark', name, v);
  }
  return s;
}
