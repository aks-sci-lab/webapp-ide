// 🛡 보안 점검: 만든(또는 가져온) 단일 HTML 학교 앱을 코드만 읽어서 살펴본다 (실행하지 않음)
// 1) 입력·가져온 파일 내용을 innerHTML 등에 그대로 넣는 곳 (XSS)
// 2) 백업·자료 파일을 불러올 때 내용·이름(키)을 확인하지 않는 곳
// 3) 인터넷에서 코드를 불러오거나 바깥 주소로 정보를 보내는 곳
// 4) API 키·학생 개인정보가 파일이나 브라우저 저장소(localStorage)에 그대로 남는 곳
// 서버(Node)와 브라우저 전용 빌드가 함께 쓰므로 외부 의존성 없이, 파서(acorn)는 부르는 쪽이 넘긴다: createSecurityChecker(acorn)

export const LEVELS = {
  high: { icon: '🔴', label: '꼭 고치기' },
  medium: { icon: '🟠', label: '확인하기' },
  low: { icon: '🔵', label: '알아 두기' },
};
export const CATEGORIES = {
  xss: '입력한 글이 코드로 바뀔 수 있음',
  'code-exec': '글자를 코드로 실행',
  import: '파일 불러오기 확인 부족',
  external: '인터넷 연결 · 바깥으로 보내기',
  secret: 'API 키 · 비밀번호',
  privacy: '개인정보',
  parse: '점검하지 못한 코드',
};

// 내보낸 HTML 은 받은 사람 누구나 열어 볼 수 있으므로 코드에 적힌 API 키·토큰을 찾는다
export const SECRET_PATTERNS = [
  [/sk-ant-[A-Za-z0-9_-]{20,}/, 'Anthropic API 키'],
  [/\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/, 'OpenAI API 키'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, '구글 API 키'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub 토큰'],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/, 'GitHub 토큰'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack 토큰'],
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, '개인 키'],
];
export const maskSecret = (s) => (s.length > 12 ? s.slice(0, 6) + '…' + s.slice(-4) : s.slice(0, 3) + '…');

// ── HTML 에서 스크립트·이벤트 속성·바깥 자원 뽑기 ──
const lineAt = (text, offset) => {
  let n = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
};
const attrOf = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
};
const decodeEntities = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function extractFromHtml(html, name = 'index.html') {
  const scripts = [];
  const handlers = [];
  const resources = [];
  const src = String(html || '');
  // 주석 속 태그는 건너뛴다
  const masked = src.replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length));
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  for (const m of masked.matchAll(scriptRe)) {
    const attrs = m[1];
    const type = (attrOf('<x' + attrs, 'type') || '').toLowerCase();
    const s = attrOf('<x' + attrs, 'src');
    const line = lineAt(src, m.index);
    if (s != null) resources.push({ tag: 'script', url: decodeEntities(s), integrity: attrOf('<x' + attrs, 'integrity') != null, line });
    if (type && !/^(text\/javascript|module|application\/javascript)$/.test(type)) continue;
    const body = src.slice(m.index + m[0].indexOf('>') + 1, m.index + m[0].length - m[0].match(/<\/script\s*>$/i)[0].length);
    if (!body.trim()) continue;
    const label = body.match(/^\s*\/\*\s*region:\s*([^*]+?)\s*\*\//);
    const skill = /^\s*\/\*\s*스킬\s*\*\//.test(body);
    scripts.push({
      name: label ? `영역 ${label[1]}` : skill ? '웹앱제작기 스킬 코드' : name,
      region: label ? label[1] : '',
      builtin: !label && (skill || /__ideApp|__ideCurrentRegion|__ideRegionError/.test(body.slice(0, 4000))),
      code: body,
      line: lineAt(src, m.index + m[0].indexOf('>') + 1),
      module: type === 'module',
    });
  }
  // 이벤트 속성 (onclick="...")
  const noScripts = masked.replace(scriptRe, (m) => ' '.repeat(m.length)).replace(/<style\b[\s\S]*?<\/style\s*>/gi, (m) => ' '.repeat(m.length));
  for (const t of noScripts.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const tag = t[1].toLowerCase();
    const attrs = t[2];
    for (const a of attrs.matchAll(/\s(on[a-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      handlers.push({ attr: a[1].toLowerCase(), code: decodeEntities(a[2] ?? a[3] ?? ''), line: lineAt(src, t.index) });
    }
    const line = lineAt(src, t.index);
    const href = attrOf(t[0], 'href');
    if (tag === 'link' && href != null) resources.push({ tag: 'link', rel: (attrOf(t[0], 'rel') || '').toLowerCase(), url: decodeEntities(href), integrity: attrOf(t[0], 'integrity') != null, line });
    if (tag === 'iframe' || tag === 'embed' || tag === 'object') {
      const u = attrOf(t[0], 'src') ?? attrOf(t[0], 'data');
      if (u != null) resources.push({ tag, url: decodeEntities(u), line });
    }
    if (tag === 'form') {
      const u = attrOf(t[0], 'action');
      if (u != null) resources.push({ tag: 'form', url: decodeEntities(u), line });
    }
    if (tag === 'base' && href != null) resources.push({ tag: 'base', url: decodeEntities(href), line });
    if (tag === 'a' && href != null && /^\s*javascript:/i.test(decodeEntities(href)) && /[+`$]|\{\{/.test(href)) handlers.push({ attr: 'href', code: decodeEntities(href).replace(/^\s*javascript:/i, ''), line });
  }
  return { scripts, handlers, resources };
}

// ── 바깥 주소 분류 ──
const hostOf = (url) => {
  const m = String(url).trim().match(/^(?:(https?|wss?):)?\/\/([^/?#:\s]+)/i);
  return m ? { scheme: (m[1] || '').toLowerCase(), host: m[2].toLowerCase() } : null;
};
const GOOGLE_SHEETS = /(^|\.)(docs\.google\.com|script\.google\.com|script\.googleusercontent\.com|sheets\.googleapis\.com)$/;
const FONT_HOSTS = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net\/gh\/orioncactus|spoqa\.github\.io)$/;
const AI_HOSTS = /(^|\.)(api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|openrouter\.ai|api\.groq\.com|api\.mistral\.ai|aiplatform\.googleapis\.com)$/;
const LOCAL_HOSTS = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/;

// ── 자바스크립트 분석 도구 ──
const isNode = (v) => v && typeof v === 'object' && typeof v.type === 'string';
function walk(node, visit, parent = null) {
  if (!isNode(node)) return;
  if (visit(node, parent) === false) return;
  for (const key of Object.keys(node)) {
    if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') continue;
    const v = node[key];
    if (Array.isArray(v)) { for (const c of v) if (isNode(c)) walk(c, visit, node); }
    else if (isNode(v)) walk(v, visit, node);
  }
}
const FN_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const propName = (m) => (m && m.type === 'MemberExpression' ? (m.computed ? (m.property.type === 'Literal' ? String(m.property.value) : '') : m.property.name) : '');
const calleeName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' ? propName(c) : c.type === 'ChainExpression' ? calleeName(c.expression) : '');
const unchain = (n) => (n && n.type === 'ChainExpression' ? n.expression : n);
const patternNames = (p, out = []) => {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') for (const q of p.properties) patternNames(q.type === 'RestElement' ? q.argument : q.value, out);
  else if (p.type === 'ArrayPattern') for (const q of p.elements) patternNames(q, out);
  else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
  else if (p.type === 'RestElement') patternNames(p.argument, out);
  return out;
};

const ESC_RE = /(^esc|escape|sanitiz|purif|encodehtml|htmlencode|safehtml|^h$|^he$|^e$|^encode$|totext|plaintext)/i;
// 숫자·참거짓만 돌려주는 함수·메서드 (결과에 < 가 들어갈 수 없음)
const NUMERIC_CALLS = new Set(['toFixed', 'toPrecision', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'toISOString', 'toDateString', 'toTimeString', 'toUTCString', 'getTime', 'getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds', 'getMilliseconds', 'valueOf', 'indexOf', 'lastIndexOf', 'findIndex', 'findLastIndex', 'charCodeAt', 'codePointAt', 'round', 'floor', 'ceil', 'max', 'min', 'abs', 'sqrt', 'pow', 'trunc', 'sign', 'random', 'log', 'exp', 'Number', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'isInteger', 'Boolean', 'includes', 'some', 'every', 'test', 'startsWith', 'endsWith', 'has', 'now', 'encodeURIComponent', 'encodeURI', 'reduce']);
// 받은 값의 위험을 그대로 물려주는 메서드
const PASS_RECEIVER = new Set(['trim', 'trimStart', 'trimEnd', 'toUpperCase', 'toLowerCase', 'slice', 'substring', 'substr', 'padStart', 'padEnd', 'repeat', 'at', 'charAt', 'normalize', 'toString', 'split', 'filter', 'sort', 'reverse', 'flat', 'toSorted', 'toReversed', 'find', 'findLast', 'pop', 'shift', 'concat', 'join', 'replace', 'replaceAll', 'fill']);
const SAFE_PROPS = new Set(['length', 'size', 'byteLength', 'childElementCount', 'clientWidth', 'clientHeight', 'offsetWidth', 'offsetHeight', 'scrollTop', 'selectedIndex', 'checked', 'valueAsNumber', 'PI']);
const NUMERIC_FIELD = /^(i|j|k|n|rank|no|num|number|count|cnt|total|sum|avg|mean|average|score|exam|point|points|room|seat|idx|index|age|percent|pct|ratio|rate|x|y|w|h|width|height|min|max|level|order|year|month|hour|minute|sec|seconds|weight|qty|price|sd|std)$/i;
// repScore·pasteCount·quiz_total 처럼 끝이 숫자 낱말인 이름도 계산한 숫자로 본다 (🔴 가 아니라 '확인하기')
const NUMERIC_SUFFIX = /[a-z0-9](Score|Scores|Count|Total|Sum|Avg|Mean|Num|Idx|Index|Pct|Percent|Rate|Ratio|Penalty|Points)$|_(score|count|total|sum|avg|num|idx|pct|rate)$/;
const SAFE_GLOBALS = new Set(['undefined', 'NaN', 'Infinity']);
const ITER_INDEX = { map: 1, forEach: 1, filter: 1, flatMap: 1, some: 1, every: 1, find: 1, findIndex: 1, reduce: 2, from: 1 };

function makeAnalyzer(ast, code) {
  const parent = new Map();
  walk(ast, (n, p) => { parent.set(n, p); });
  const text = (n) => code.slice(n.start, n.end);
  const fnOf = (n) => { let p = parent.get(n); while (p && !FN_TYPES.has(p.type) && p.type !== 'Program') p = parent.get(p); return p; };

  // 이름 → 선언 찾기: 안쪽 함수부터 바깥으로
  const declCache = new Map();
  function declsIn(scope) {
    if (declCache.has(scope)) return declCache.get(scope);
    const map = new Map();
    const add = (name, d) => { if (!map.has(name)) map.set(name, []); map.get(name).push(d); };
    if (FN_TYPES.has(scope.type)) {
      scope.params.forEach((p, i) => {
        // ({ title, html }) 처럼 풀어 받은 매개변수는 어느 속성에서 왔는지(key) 기억해 둔다 (부르는 곳에서 그 속성 값을 보려고)
        const keys = new Map();
        const op = p.type === 'AssignmentPattern' ? p.left : p;
        if (op.type === 'ObjectPattern') {
          for (const q of op.properties) {
            if (q.type !== 'Property' || q.computed) continue;
            const v = q.value.type === 'AssignmentPattern' ? q.value.left : q.value;
            if (v.type === 'Identifier') keys.set(v.name, q.key.name ?? String(q.key.value));
          }
        }
        patternNames(p).forEach((nm) => add(nm, { kind: 'param', fn: scope, index: i, simple: p.type === 'Identifier' || (p.type === 'AssignmentPattern' && p.left.type === 'Identifier'), key: keys.get(nm) }));
      });
      if (scope.type === 'FunctionExpression' && scope.id) add(scope.id.name, { kind: 'fn', node: scope });
    }
    const body = scope.type === 'Program' ? scope : scope.body;
    walk(body, (n) => {
      if (n !== body && FN_TYPES.has(n.type)) {
        if (n.type === 'FunctionDeclaration' && n.id) add(n.id.name, { kind: 'fn', node: n });
        return false;
      }
      if (n.type === 'VariableDeclarator') {
        const loop = parent.get(parent.get(n));
        const forOf = loop && (loop.type === 'ForOfStatement' || loop.type === 'ForInStatement') && loop.left === parent.get(n);
        for (const nm of patternNames(n.id)) add(nm, forOf ? { kind: 'loop', node: n, loop } : { kind: 'var', node: n, init: n.id.type === 'Identifier' ? n.init : null, destructured: n.id.type !== 'Identifier', from: n.init });
      }
      if (n.type === 'CatchClause' && n.param) for (const nm of patternNames(n.param)) add(nm, { kind: 'catch' });
      if (n.type === 'ClassDeclaration' && n.id) add(n.id.name, { kind: 'fn', node: n });
    });
    declCache.set(scope, map);
    return map;
  }
  function resolve(idNode) {
    let s = fnOf(idNode);
    while (s) {
      const d = declsIn(s).get(idNode.name);
      if (d?.length) return { decls: d, scope: s };
      s = s.type === 'Program' ? null : fnOf(s);
    }
    return null;
  }
  const assignCache = new Map();
  function assignmentsTo(name, scope) {
    const k = scope;
    if (!assignCache.has(k)) {
      const m = new Map();
      walk(scope, (n) => {
        if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') {
          if (!m.has(n.left.name)) m.set(n.left.name, []);
          m.get(n.left.name).push(n);
        }
      });
      assignCache.set(k, m);
    }
    return assignCache.get(k).get(name) || [];
  }
  function returnsOf(fn) {
    if (fn.type === 'ArrowFunctionExpression' && fn.expression) return [fn.body];
    const out = [];
    walk(fn.body, (n) => {
      if (n !== fn.body && FN_TYPES.has(n.type)) return false;
      if (n.type === 'ReturnStatement' && n.argument) out.push(n.argument);
    });
    return out;
  }
  const constObject = (n) => (n.type === 'ObjectExpression' && n.properties.every((p) => p.type === 'Property' && (p.value.type === 'Literal' || (p.value.type === 'TemplateLiteral' && !p.value.expressions.length))))
    || (n.type === 'ArrayExpression' && n.elements.every((e) => e && e.type === 'Literal'));

  // 식이 HTML 에 넣어도 안전한지: { risk: 'safe' | 'unknown' | 'data', culprit }
  const SAFE = { risk: 'safe' };
  const fnNodeOf = (d) => (d?.kind === 'fn' ? d.node : d?.kind === 'var' && d.init && FN_TYPES.has(d.init.type) ? d.init : null);

  // 넘긴 값에서 속성 하나 꺼내기: { html: … } → … . 못 찾으면(없는 속성) SAFE, 알 수 없으면 unknown
  function propOf(arg, key) {
    const a = unchain(arg);
    if (a.type === 'ObjectExpression') {
      let found = null;
      for (const q of a.properties) {
        if (q.type === 'SpreadElement') return { risk: 'unknown', culprit: q };
        const k = q.computed ? null : q.key.name ?? String(q.key.value);
        if (q.computed) return { risk: 'unknown', culprit: q };
        if (k === key) found = q.value;
      }
      return found ? { node: found } : SAFE;
    }
    if (a.type === 'Identifier') {
      const r = resolve(a);
      const d = r?.decls[r.decls.length - 1];
      if (d?.kind === 'var' && d.init && unchain(d.init).type === 'ObjectExpression' && !assignmentsTo(a.name, r.scope).length && !memberAssigns(a).length) return propOf(d.init, key);
    }
    return { risk: 'unknown', culprit: a };
  }

  // 이름(같은 선언)을 가리키는 모든 곳
  const allIds = [];
  walk(ast, (n) => { if (n.type === 'Identifier') allIds.push(n); });
  const sameDecl = (idNode, decl) => { const r = resolve(idNode); return !!r && r.decls.includes(decl); };
  const isRef = (id) => {
    const p = parent.get(id);
    if (!p) return false;
    if (p.type === 'MemberExpression' && p.property === id && !p.computed) return false;
    if (p.type === 'Property' && p.key === id && !p.shorthand) return false;
    if ((p.type === 'FunctionDeclaration' || p.type === 'FunctionExpression' || p.type === 'ClassDeclaration') && p.id === id) return false;
    if (p.type === 'VariableDeclarator' && p.id === id) return false;
    if (FN_TYPES.has(p.type) && p.params.includes(id)) return false;
    return true;
  };
  function refsOf(idNode) {
    const r = resolve(idNode);
    if (!r) return null;
    const decl = r.decls[r.decls.length - 1];
    return allIds.filter((x) => x.name === idNode.name && isRef(x) && sameDecl(x, decl));
  }
  // X.k = … · X['k'] = … 로 표에 넣는 곳
  function memberAssigns(idNode) {
    const refs = refsOf(idNode) || [];
    return refs.map((x) => parent.get(x)).filter((m) => m && m.type === 'MemberExpression' && m.object === unchain(m.object) && parent.get(m)?.type === 'AssignmentExpression' && parent.get(m).left === m).map((m) => parent.get(m));
  }
  // 함수 모음표: var T = { a: function…, b: () => … } 와 T.c = function… 로 넣은 것이 모두 함수일 때 그 함수들
  function tableFunctions(idNode) {
    const r = resolve(idNode);
    const d = r?.decls[r.decls.length - 1];
    if (d?.kind !== 'var' || !d.init || unchain(d.init).type !== 'ObjectExpression' || assignmentsTo(idNode.name, r.scope).length) return null;
    const vals = [];
    for (const q of unchain(d.init).properties) { if (q.type !== 'Property') return null; vals.push(q.value); }
    for (const a of memberAssigns(idNode)) { if (a.operator !== '=') return null; vals.push(a.right); }
    const fns = [];
    for (const v0 of vals) {
      const v = unchain(v0);
      if (FN_TYPES.has(v.type)) { fns.push(v); continue; }
      if (v.type === 'Identifier') { const f = fnNodeOf(resolve(v)?.decls.at(-1)); if (f) { fns.push(f); continue; } }
      return null;
    }
    return fns.length ? fns : null;
  }
  // 함수를 부르는 모든 곳. 함수를 값으로 넘기거나(콜백·표에 넣기) 부르는 곳이 없으면 null (부르는 쪽을 다 알 수 없음)
  function callSitesOf(fn) {
    const p = parent.get(fn);
    const nameNode = fn.type === 'FunctionDeclaration' ? fn.id : p?.type === 'VariableDeclarator' && p.init === fn && p.id.type === 'Identifier' ? p.id : null;
    if (!nameNode) return null;
    const refs = refsOf(nameNode);
    if (!refs || !refs.length) return null;
    const calls = [];
    for (const ref of refs) {
      const c = parent.get(ref);
      if (!c || c.type !== 'CallExpression' || c.callee !== ref) return null;
      calls.push(c);
    }
    return calls;
  }
  // 이름이 같은 칸(속성)에 값을 넣는 모든 곳: { trials: … } · x.trials = …
  let fieldMap = null;
  function fieldWrites(name) {
    if (!fieldMap) {
      fieldMap = new Map();
      const add = (k, v) => { if (!fieldMap.has(k)) fieldMap.set(k, []); fieldMap.get(k).push(v); };
      walk(ast, (n) => {
        if (n.type === 'Property' && !n.computed && n.kind === 'init' && parent.get(n)?.type === 'ObjectExpression') add(n.key.name ?? String(n.key.value), n.value);
        if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && !n.left.computed) add(propName(n.left), n.operator === '=' ? n.right : n);
      });
    }
    return fieldMap.get(name) || [];
  }
  const fieldStack = new Set();

  // 글자·숫자만 든 고정 표 (const STATUS = [{ id: 'ready', icon: '⏳', label: '준비' }, …]): 앱이 바꾸지 않으면 그 안의 값은 안전하다
  const constLike = (v) => {
    v = unchain(v);
    if (v.type === 'Literal' || (v.type === 'TemplateLiteral' && !v.expressions.length)) return true;
    if (v.type === 'UnaryExpression') return constLike(v.argument);
    if (v.type === 'ArrayExpression') return v.elements.every((e) => e && constLike(e));
    if (v.type === 'ObjectExpression') return v.properties.every((q) => q.type === 'Property' && !q.computed && constLike(q.value));
    return false;
  };
  const MUTATORS = new Set(['push', 'unshift', 'splice', 'fill', 'copyWithin', 'set']);
  function mutated(idNode) {
    const refs = refsOf(idNode);
    if (!refs) return true;
    for (const ref of refs) {
      let cur = ref, climbed = 0;
      while (parent.get(cur)?.type === 'MemberExpression' && parent.get(cur).object === cur) { cur = parent.get(cur); climbed++; }
      const p = parent.get(cur);
      if (!climbed) continue;
      if (p?.type === 'AssignmentExpression' && p.left === cur) return true;
      if (p?.type === 'UpdateExpression' || (p?.type === 'UnaryExpression' && p.operator === 'delete')) return true;
      if (p?.type === 'CallExpression' && p.callee === cur && climbed === 1 && MUTATORS.has(propName(cur))) return true;
    }
    return false;
  }
  function isConstTable(node, depth = 0) {
    node = unchain(node);
    if (!node || depth > 5) return false;
    if (node.type === 'ArrayExpression' || node.type === 'ObjectExpression') return constLike(node);
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && ['filter', 'slice', 'concat', 'toSorted', 'toReversed', 'sort', 'reverse'].includes(propName(node.callee))) return isConstTable(node.callee.object, depth + 1);
    if (node.type === 'Identifier') {
      const r = resolve(node);
      const d = r?.decls[r.decls.length - 1];
      // 도우미 함수의 매개변수로 받은 표: 부르는 곳마다 고정 표를 넘기면 고정 표 (opt(FITS, …))
      if (d?.kind === 'param' && d.simple && !assignmentsTo(node.name, r.scope).length) {
        const calls = callSitesOf(d.fn);
        return !!calls && calls.every((c) => c.arguments[d.index] && isConstTable(c.arguments[d.index], depth + 1));
      }
      return d?.kind === 'var' && !!d.init && !d.destructured && !assignmentsTo(node.name, r.scope).length && isConstTable(d.init, depth + 1) && !mutated(node);
    }
    return false;
  }
  // 고정 표에서 꺼낸 한 줄인지: STATUS.map(function (st) {…}) 의 st, FITS.filter(…)[0], TABLE[k], for (const t of TABLE)
  const EACH = { map: 0, forEach: 0, filter: 0, find: 0, findLast: 0, some: 0, every: 0, flatMap: 0, reduce: 1 };
  // 목록의 값이 모두 안전한 값(숫자 등)으로 바뀌어 나오는가: ….map(값을 숫자로 바꾸는 함수) 뒤에 걸러 내기·자르기·줄 세우기만 이어진 것
  const KEEP_ELEMS = new Set(['filter', 'slice', 'sort', 'reverse', 'toSorted', 'toReversed']);
  function safeElems(node, c, hops = 0) {
    const o = unchain(node);
    if (!o || hops > 6 || o.type !== 'CallExpression' || o.callee.type !== 'MemberExpression') return false;
    const m = propName(o.callee);
    if (KEEP_ELEMS.has(m)) return safeElems(o.callee.object, c, hops + 1);
    const fn = m === 'map' ? o.arguments[0] : null;
    if (!fn || !FN_TYPES.has(fn.type)) return false;
    const rets = returnsOf(fn);
    return rets.length > 0 && rets.every((r) => c(r).risk === 'safe');
  }
  function isConstElem(node, depth = 0) {
    node = unchain(node);
    if (!node || depth > 5) return false;
    if (node.type === 'Identifier') {
      const r = resolve(node);
      const d = r?.decls[r.decls.length - 1];
      if (!d) return false;
      if (d.kind === 'param') {
        const call = parent.get(d.fn);
        if (!d.simple || !call || call.type !== 'CallExpression' || call.arguments[0] !== d.fn || call.callee.type !== 'MemberExpression') return false;
        const m = propName(call.callee);
        return EACH[m] === d.index && isConstTable(call.callee.object, depth + 1);
      }
      if (d.kind === 'loop') return d.loop.type === 'ForOfStatement' && isConstTable(d.loop.right, depth + 1);
      if (d.kind === 'var' && d.init && !d.destructured && !assignmentsTo(node.name, r.scope).length) return isConstElem(d.init, depth + 1);
      return false;
    }
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && ['find', 'findLast', 'at'].includes(propName(node.callee))) return isConstTable(node.callee.object, depth + 1);
    if (node.type === 'MemberExpression' && node.computed) return isConstTable(node.object, depth + 1);
    if (node.type === 'LogicalExpression') return isConstElem(node.left, depth + 1) && (isConstElem(node.right, depth + 1) || constLike(node.right));
    if (node.type === 'ConditionalExpression') return isConstElem(node.consequent, depth + 1) && isConstElem(node.alternate, depth + 1);
    return false;
  }

  // "부르는 쪽에 달림" 인 결과를 부르는 곳마다 넘긴 값을 보고 정한다 (도우미 함수 openSheet({ html }) · setTopActions(html) 등)
  // 모든 곳이 안전하면 safe, 한 곳이라도 데이터를 그대로 넘기면 그곳을 알려 준다
  function settle(res, depth = 0, seen = new Set()) {
    if (res.risk !== 'unknown' || !res.param || depth > 3) return res;
    const pd = res.param;
    if (seen.has(pd.fn)) return res;
    if (!pd.simple && !res.key) return res;
    const calls = callSitesOf(pd.fn);
    if (!calls) return res;
    seen.add(pd.fn);
    const out = calls.map((call) => {
      const arg = call.arguments[pd.index];
      if (!arg) return SAFE;
      if (arg.type === 'SpreadElement' || call.arguments.slice(0, pd.index).some((a) => a.type === 'SpreadElement')) return { risk: 'unknown', culprit: call };
      let r;
      if (res.key) { const v = propOf(arg, res.key); r = v === SAFE ? SAFE : v.node ? classify(v.node) : v; }
      else r = classify(arg);
      r = settle(r, depth + 1, seen);
      return r.risk === 'safe' ? SAFE : { ...r, site: r.site || call };
    });
    seen.delete(pd.fn);
    const w = worst(out);
    return w.risk === 'safe' ? { risk: 'safe', settled: calls.length } : w;
  }
  const worst = (list) => list.find((r) => r.risk === 'data') || list.find((r) => r.risk === 'unknown') || SAFE;
  // depth 는 이름·함수를 따라 들어갈 때만 늘린다 (긴 + 연결은 깊이로 치지 않음). stack 은 순환 방지
  function classify(n, depth = 0, stack = new Set()) {
    if (!n) return SAFE;
    n = unchain(n);
    if (depth > 8) return { risk: 'unknown', culprit: n };
    const c = (x) => classify(x, depth, stack);
    const follow = (key, fn) => {
      if (stack.has(key)) return SAFE; // 자기 자신을 다시 더하는 경우(html += …)는 다른 부분만 본다
      stack.add(key);
      try { return fn((x) => classify(x, depth + 1, stack)); } finally { stack.delete(key); }
    };
    switch (n.type) {
      case 'Literal': return SAFE;
      case 'TemplateLiteral': return worst(n.expressions.map(c));
      case 'TaggedTemplateExpression': return ESC_RE.test(calleeName(n.tag)) || /^(html|safe|svg)$/i.test(calleeName(n.tag)) ? SAFE : worst(n.quasi.expressions.map(c));
      case 'BinaryExpression': return n.operator === '+' ? worst([c(n.left), c(n.right)]) : SAFE;
      case 'LogicalExpression': return worst([c(n.left), c(n.right)]);
      case 'ConditionalExpression': return worst([c(n.consequent), c(n.alternate)]);
      case 'UnaryExpression': case 'UpdateExpression': return SAFE;
      case 'SequenceExpression': return c(n.expressions[n.expressions.length - 1]);
      case 'AssignmentExpression': return c(n.right);
      case 'AwaitExpression': return c(n.argument);
      case 'ArrayExpression': return worst(n.elements.filter(Boolean).map((e) => c(e.type === 'SpreadElement' ? e.argument : e)));
      case 'ObjectExpression': return SAFE; // [object Object]
      case 'ArrowFunctionExpression': case 'FunctionExpression': return SAFE;
      case 'ThisExpression': return { risk: 'unknown', culprit: n };
      case 'NewExpression': return calleeName(n.callee) === 'Date' || calleeName(n.callee) === 'Number' ? SAFE : { risk: 'unknown', culprit: n };
      case 'Identifier': {
        if (SAFE_GLOBALS.has(n.name)) return SAFE;
        const r = resolve(n);
        if (!r) return { risk: 'unknown', culprit: n };
        const d = r.decls[r.decls.length - 1];
        // [1, 2, 3].map(function (n) {…}) 의 n 처럼 고정 표의 값
        if ((d.kind === 'param' || d.kind === 'loop') && isConstElem(n)) return SAFE;
        if (d.kind === 'param') {
          const call = parent.get(d.fn);
          const isCallback = call && (call.type === 'CallExpression' || call.type === 'NewExpression') && call.arguments.includes(d.fn);
          const method = isCallback ? calleeName(call.callee) : '';
          if (d.simple && ITER_INDEX[method] !== undefined && d.index === ITER_INDEX[method]) return SAFE; // 순번(index)
          // 숫자로 바꾼 목록의 값: presets.map((x) => Math.round(Number(x))).filter((n) => n > 0).map((n) => …) 의 n
          // (제작기 타이머 기본 코드가 이 모양이라, 내보낸 앱을 다시 가져오면 🔴 로 잡혔음 — 2026-12-22 검증)
          if (isCallback && d.simple && d.index === 0 && ITER_INDEX[method] !== undefined && call.callee.type === 'MemberExpression' && safeElems(call.callee.object, c)) return SAFE;
          // 배열 메서드·이벤트 콜백의 값(학생 한 명, 이벤트)은 데이터, 그냥 함수의 매개변수는 부르는 쪽에 달림
          return { risk: isCallback ? 'data' : 'unknown', culprit: n, param: d, key: d.key };
        }
        if (d.kind === 'loop') {
          const right = d.loop.right;
          if (d.loop.type === 'ForOfStatement' && right.type === 'CallExpression' && calleeName(right.callee) === 'range') return SAFE;
          return { risk: 'data', culprit: n };
        }
        if (d.kind === 'catch') return { risk: 'unknown', culprit: n };
        if (d.kind === 'fn') return SAFE;
        return follow(d.node, (cc) => {
          if (d.destructured) return cc(d.from).risk === 'safe' ? SAFE : { risk: 'data', culprit: n };
          const parts = [d.init, ...assignmentsTo(n.name, r.scope).map((a) => a.right)].filter(Boolean);
          const w = worst(parts.map(cc));
          return w.risk === 'safe' ? SAFE : { ...w, culprit: w.culprit || n };
        });
      }
      case 'MemberExpression': {
        const p = propName(n);
        if (SAFE_PROPS.has(p)) return SAFE;
        const obj = unchain(n.object);
        if (obj.type === 'Identifier' && obj.name === 'Math') return SAFE;
        // 고정 표에서 꺼낸 줄의 값 (st.icon, fit.eq) 은 앱이 정한 글자라 안전하다
        if ((!n.computed || unchain(n.property).type === 'Literal') && isConstElem(obj)) return SAFE;
        // 함수가 돌려준 묶음의 값: seatPos(room, i).c → seatPos 가 돌려주는 { r: …, c: … } 의 c 를 본다
        if (!n.computed && obj.type === 'CallExpression' && unchain(obj.callee).type === 'Identifier') {
          const f = fnNodeOf(resolve(unchain(obj.callee))?.decls.at(-1));
          const rets = f ? returnsOf(f) : [];
          if (rets.length && rets.every((r) => unchain(r).type === 'ObjectExpression')) {
            return follow(f, (cc) => worst(rets.map((r) => { const v = propOf(r, p); return v === SAFE ? SAFE : v.node ? cc(v.node) : v; })));
          }
        }
        if (obj.type === 'Identifier') {
          const r = resolve(obj);
          const d = r?.decls[r.decls.length - 1];
          if (d?.kind === 'var' && d.init && constObject(d.init) && !assignmentsTo(obj.name, r.scope).length) return SAFE;
        }
        if (obj.type === 'ObjectExpression' || obj.type === 'ArrayExpression') return constObject(obj) ? SAFE : c(obj);
        // 앱이 이 칸을 숫자로 다듬어 넣고(불러온 자료도 { trials: int(e.trials, 1, 5, 3) } 처럼 다시 다듬음),
        // 이 칸에 넣는 다른 값도 모두 숫자·고정 글자뿐이면 안전하다. 다듬는 곳이 없으면(불러온 자료 그대로 씀) 데이터로 본다
        if (!n.computed && p && fieldStack.has(p)) return SAFE; // 같은 칸을 다시 읽음: 다른 넣는 곳이 모두 안전하면 이것도 안전
        if (!n.computed && p) {
          const writes = fieldWrites(p);
          const readsSelf = (w) => { let hit = false; walk(w, (x) => { if (x.type === 'MemberExpression' && !x.computed && propName(x) === p) hit = true; }); return hit; };
          const normalizes = (w) => { const u = unchain(w); return u.type === 'CallExpression' && u.arguments.some(readsSelf); };
          if (writes.length && writes.length <= 40 && writes.some(normalizes)) {
            fieldStack.add(p);
            let ok = false;
            try { ok = writes.every((w) => w.type !== 'AssignmentExpression' && classify(w, depth + 1, stack).risk === 'safe'); } finally { fieldStack.delete(p); }
            if (ok) return SAFE;
          }
        }
        // 그냥 함수의 매개변수 속성(opts.max)은 부르는 곳에서 넘긴 값을 볼 수 있게 매개변수 정보를 남긴다
        if (NUMERIC_FIELD.test(p) || NUMERIC_SUFFIX.test(p)) {
          let root0 = obj;
          while (root0.type === 'MemberExpression') root0 = unchain(root0.object);
          const r0 = root0.type === 'Identifier' ? classify(root0, depth, stack) : null;
          if (r0 && r0.param && r0.risk === 'unknown') return { ...r0, culprit: n, key: obj === root0 && r0.param.simple ? p : r0.key };
          // 이름이 숫자 자리(순위·번호·점수)로 보이는 값은 대개 계산한 숫자라 '확인하기' 로 낮춘다
          return { risk: 'unknown', culprit: n };
        }
        // 맨 앞 이름이 매개변수면 그 매개변수의 위험을 따른다 (opts.color 등)
        let root = obj;
        while (root.type === 'MemberExpression') root = unchain(root.object);
        if (root.type === 'Identifier') {
          const r0 = classify(root, depth, stack);
          // o.html 처럼 매개변수의 속성 하나면 그 이름을 기억해 둔다 (부르는 곳에서 { html: … } 만 보려고)
          if (r0.param) return { ...r0, culprit: n, key: obj === root && r0.param.simple ? p : r0.key };
        }
        return { risk: 'data', culprit: n };
      }
      case 'CallExpression': {
        const name = calleeName(n.callee);
        const callee = unchain(n.callee);
        if (ESC_RE.test(name)) return SAFE;
        if (NUMERIC_CALLS.has(name)) return SAFE;
        if (callee.type === 'MemberExpression') {
          const recv = unchain(callee.object);
          if ((name === 'replace' || name === 'replaceAll') && n.arguments[0] && /[<&]/.test(text(n.arguments[0]))) return SAFE;
          if (name === 'map' || name === 'flatMap') {
            const fn = n.arguments[0];
            if (fn && FN_TYPES.has(fn.type)) return worst(returnsOf(fn).map(c));
            if (fn?.type === 'Identifier' && ESC_RE.test(fn.name)) return SAFE;
            // list.map(roomPrintHtml): 그 함수가 돌려주는 값을 본다. 매개변수(목록의 한 줄)를 그대로 넣으면 데이터
            if (fn?.type === 'Identifier') {
              const f = fnNodeOf(resolve(fn)?.decls.at(-1));
              if (f) return follow(f, (cc) => { const res = worst(returnsOf(f).map(cc)); return res.param && res.param.fn === f ? { risk: 'data', culprit: res.culprit } : res; });
            }
            return { risk: 'unknown', culprit: n };
          }
          if (name === 'from' && recv.type === 'Identifier' && recv.name === 'Array') {
            const fn = n.arguments[1];
            return fn && FN_TYPES.has(fn.type) ? worst(returnsOf(fn).map(c)) : c(n.arguments[0]);
          }
          if ((name === 'keys' || name === 'values' || name === 'entries') && recv.type === 'Identifier' && recv.name === 'Object') return c(n.arguments[0]);
          if (name === 'stringify' && recv.type === 'Identifier' && recv.name === 'JSON') return c(n.arguments[0]);
          if (name === 'String' ) return c(n.arguments[0]);
          if (PASS_RECEIVER.has(name)) return worst([c(recv), ...(name === 'concat' ? n.arguments.map(c) : [])]);
          // SCREENS[지금탭]() · RENDER.list() 처럼 함수 모음표에서 골라 부르기: 표에 든 함수들이 돌려주는 값을 모두 본다
          if (recv.type === 'Identifier') {
            const fns = tableFunctions(recv);
            if (fns) {
              return follow(recv.name + '[]', (cc) => worst(fns.map((fn) => {
                const res = worst(returnsOf(fn).map(cc));
                const pd = res.param;
                if (res.risk === 'safe' || !pd || pd.fn !== fn) return res;
                const arg = n.arguments[pd.index];
                if (!arg) return SAFE;
                if (res.key) { const v = propOf(arg, res.key); return v === SAFE ? SAFE : v.node ? cc(v.node) : v; }
                return pd.simple ? cc(arg) : res;
              })));
            }
          }
          return { risk: 'unknown', culprit: n };
        }
        if (callee.type === 'Identifier') {
          if (name === 'String') return c(n.arguments[0]);
          const r = resolve(callee);
          const d = r?.decls[r.decls.length - 1];
          const fn = d?.kind === 'fn' ? d.node : d?.kind === 'var' && d.init && FN_TYPES.has(d.init.type) ? d.init : null;
          if (fn && FN_TYPES.has(fn.type)) {
            return follow(fn, (cc) => {
              const res = worst(returnsOf(fn).map(cc));
              // 함수 안의 매개변수가 원인이면 부르는 곳에서 넘긴 값을 본다
              const pd = res.param;
              if (res.risk !== 'safe' && pd && pd.fn === fn && (pd.simple || res.key)) {
                const arg = n.arguments[pd.index];
                if (!arg) return SAFE;
                if (res.key) { const v = propOf(arg, res.key); return v === SAFE ? SAFE : v.node ? cc(v.node) : v; }
                const a = unchain(arg);
                if (a.type === 'ObjectExpression') return worst(a.properties.map((q) => cc(q.type === 'SpreadElement' ? q.argument : q.value)));
                const ar = cc(arg);
                return ar.risk === 'safe' ? SAFE : ar;
              }
              return res;
            });
          }
        }
        return { risk: 'unknown', culprit: n };
      }
      default: return { risk: 'unknown', culprit: n };
    }
  }
  return { parent, text, fnOf, resolve, classify, settle, assignmentsTo, returnsOf };
}

// 파일에서 읽은 내용인지 (FileReader · file.text() · 끌어 놓기)
const FILE_HINT = /\bFileReader\b|\.text\(\)|readAsText|readAsArrayBuffer|\.files\b|\.files\[|dataTransfer|\.result\b|showOpenFilePicker|getFile\(\)/;
const SENSITIVE_KEY = /(api[-_ ]?key|apikey|secret|token|password|passwd|\bpw\b|비밀번호|암호|인증키|_key$|Key$)/i;
const PERSONAL_KEY = /(주민|resident|rrn|phone|전화|연락처|휴대|주소|address|birth|생년|생일|건강|health|상담|counsel|장애|가정환경|family|parent.?phone|보호자)/i;
const STUDENT_KEY = /(student|roster|명단|학생|이름|name|score|점수|성적|grade|출결|attend)/i;
const KOREAN_NAME = /^[가-힣]{2,4}$/;
// 사람 이름은 대부분 흔한 성으로 시작한다 ("식비·교통·통신" 같은 분류·메뉴 이름을 명단으로 잘못 보지 않게)
const SURNAMES = new Set([...'김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용봉예경봉사부가복태목형계피두감음빈동온호범좌팽승간상갈시화견당']);
const looksLikePerson = (v) => KOREAN_NAME.test(v) && SURNAMES.has(v[0]) && !NOT_NAME.has(v);
const NOT_NAME = new Set(['저장', '삭제', '취소', '확인', '추가', '수정', '시작', '멈춤', '다시', '닫기', '열기', '이름', '번호', '학번', '점수', '합계', '평균', '순위', '등급', '국어', '수학', '영어', '과학', '사회', '역사', '도덕', '음악', '미술', '체육', '기술', '가정', '정보', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일', '오전', '오후', '출석', '결석', '지각', '조퇴', '남자', '여자', '전체', '선택', '없음', '완료', '진행', '대기', '오늘', '내일', '어제', '이번주', '다음', '이전', '처음', '마지막', '불러오기', '내보내기', '설정', '도움말', '모둠', '자리', '타이머', '메모', '학년', '반']);

// 불러온 파일 확인 고치는 법: 이 앱 코드가 실제로 꺼내 쓰는 이름으로 예를 든다 (예전엔 모든 앱에 obj.students 예시)
export function importFixText(varName, scopeText = '') {
  const v = String(varName).replace(/\$/g, '\\$');
  const props = [...new Set([...String(scopeText).matchAll(new RegExp(`${v}\\??\\.(\\w+)`, 'g'))].map((m) => m[1]).filter((p) => !/^(kind|type|app|version|format|magic|length)$/.test(p)))];
  const ex = props.length
    ? props.slice(0, 2).map((p) => `${varName}.${p} 가 있어야 할 모양(목록이면 Array.isArray, 숫자면 Number.isFinite, 글이면 typeof … === "string")인지`).join(', ')
    : `${varName} 안의 값이 있어야 할 모양(목록이면 Array.isArray, 숫자면 Number.isFinite, 글이면 typeof … === "string")인지`;
  return `불러온 ${varName} 를 쓰기 전에 ${ex} 확인하세요. 맞지 않으면 "이 앱의 파일이 아니에요" 라고 알리고 멈추세요.`;
}

export function createSecurityChecker(acorn) {
  function parseJs(code, isModule) {
    const opts = { ecmaVersion: 'latest', locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, allowHashBang: true };
    try { return acorn.parse(code, { ...opts, sourceType: isModule ? 'module' : 'script' }); }
    catch (e1) {
      try { return acorn.parse(code, { ...opts, sourceType: 'module' }); }
      catch { return { error: e1.message }; }
    }
  }

  function checkJs(code, ctx, push) {
    const ast = parseJs(code, ctx.module);
    if (ast.error) {
      push({ level: 'low', category: 'parse', title: '문법 오류가 있어 이 코드는 보안 점검을 하지 못했습니다', detail: ast.error, fix: '✅ 전체 자동 점검으로 문법 오류를 먼저 고친 뒤 다시 점검하세요', line: 0 });
      return { storageWrites: [] };
    }
    const A = makeAnalyzer(ast, code);
    const lineOf = (n) => (n.loc?.start.line || 1);
    const snip = (n) => A.text(n).replace(/\s+/g, ' ').slice(0, 140);
    // 값 하나가 들어 있는 줄 둘레 (긴 HTML 글자 사이의 한 값을 가리킬 때)
    const around = (n) => '…' + code.slice(Math.max(0, n.start - 60), Math.min(code.length, n.end + 30)).replace(/\s+/g, ' ').trim() + '…';
    const storageWrites = [];

    // 1) 화면에 HTML 로 넣는 곳
    const sinkRisk = (sinkNode, value, how) => {
      // 도우미 함수의 매개변수라서 모르면, 그 함수를 부르는 곳을 모두 찾아 넘긴 값을 본다
      const r = A.settle(A.classify(value));
      if (r.risk === 'safe') return;
      const culprit = r.culprit ? snip(r.culprit).slice(0, 60) : '';
      // 부르는 곳에서 데이터를 넘기면 그 부르는 곳을, 다른 함수 안에서 이스케이프 없이 넣은 값이면 그 값이 있는 줄을 알려 준다 (고칠 곳이 거기라서)
      const deep = r.culprit && !r.site && A.fnOf(r.culprit) !== A.fnOf(sinkNode) && r.risk === 'data';
      const at = r.site || (deep ? r.culprit : sinkNode);
      const via = r.site || deep ? ` (${snip(sinkNode).slice(0, 50)} 로 들어감)` : '';
      if (r.risk === 'data') {
        push({
          level: 'high', category: 'xss', line: lineOf(at), snippet: (deep ? around(at) : snip(at)) + via,
          // 선생님이 먼저 읽는 말을 앞에, 코드 낱말은 괄호 뒤로 (2026-12-15 앱 5개 시뮬: "innerHTML에 넣는 값(s.highlight(…))" 로 시작해 무슨 말인지 몰랐다)
          title: `이름·입력값 같은 자료를 화면에 HTML 로 그대로 넣는 곳이 있어요 (코드: ${culprit} → ${how})`,
          detail: `이 값에 < > 같은 글자가 들어 있으면 화면 글자가 아니라 HTML·코드로 실행됩니다. 가져온 명단·백업 파일·입력칸 내용에 <img src=x onerror=…> 같은 글이 섞여 오면 앱 안에서 다른 사람의 코드가 돌아 학생 정보가 새거나 바뀔 수 있습니다.`,
          fix: `값을 esc(…) 처럼 < > & " 를 바꾸는 함수로 감싸 넣거나, 글자는 textContent 로 넣으세요. AI 에게 "innerHTML 에 넣는 ${culprit} 를 이스케이프해 줘" 라고 하면 됩니다.`,
        });
      } else {
        push({
          level: 'medium', category: 'xss', line: lineOf(at), snippet: snip(at) + via,
          title: `화면에 HTML 로 넣는 값이 안전한지 코드만 보고는 알 수 없어요 (코드: ${culprit} → ${how})`,
          detail: '다른 함수가 만든 HTML 을 그대로 넣고 있습니다. 그 안에 이름·입력값이 이스케이프 없이 들어가면 위와 같은 위험이 있습니다.',
          fix: '그 함수가 데이터를 esc(…) 로 감싸는지 확인하세요. 잘 모르겠으면 AI 에게 "이 innerHTML 을 textContent·createElement 로 바꿔 줘" 라고 하세요.',
        });
      }
    };

    // 4) 저장 키 · 3) 바깥 주소
    const literalPrefix = (n) => {
      n = unchain(n);
      if (!n) return null;
      if (n.type === 'Literal' && typeof n.value === 'string') return n.value;
      if (n.type === 'TemplateLiteral') return n.quasis[0].value.cooked;
      if (n.type === 'BinaryExpression' && n.operator === '+') return literalPrefix(n.left);
      if (n.type === 'Identifier') {
        const r = A.resolve(n);
        const d = r?.decls[r.decls.length - 1];
        if (d?.kind === 'var' && d.init && !A.assignmentsTo(n.name, r.scope).length) return literalPrefix(d.init);
      }
      return null;
    };
    const netCall = (node, urlNode, how, sendsBody) => {
      const url = literalPrefix(urlNode);
      if (url == null) return;
      const h = hostOf(url);
      if (!h || LOCAL_HOSTS.test(h.host)) return;
      ctx.net.push({ host: h.host, scheme: h.scheme, how, line: lineOf(node), snippet: snip(node), sendsBody, source: ctx.name });
    };

    walk(ast, (n) => {
      // innerHTML / outerHTML / srcdoc
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') {
        const p = propName(n.left);
        if (p === 'innerHTML' || p === 'outerHTML' || p === 'srcdoc') sinkRisk(n, n.right, p === 'srcdoc' ? 'iframe srcdoc' : p);
        if ((p === 'href' || p === 'src' || p === 'action') && A.classify(n.right).risk === 'data') {
          const fn = A.fnOf(n);
          const guarded = /https\?|\^https|startsWith\(\s*['"]http|new URL\(/.test(A.text(fn.type === 'Program' ? n : fn));
          if (!guarded) push({ level: 'medium', category: 'xss', line: lineOf(n), snippet: snip(n), title: `입력값을 그대로 주소(${p})로 씁니다`, detail: '"javascript:" 로 시작하는 글을 넣으면 누르는 순간 코드가 실행됩니다.', fix: '주소가 http:// 또는 https:// 로 시작하는지 먼저 확인하세요 (/^https?:\\/\\//i.test(주소)).' });
        }
        if (p === 'src' && /^(script|s|js|tag)$/i.test(A.text(n.left.object))) netCall(n, n.right, '스크립트 추가', false);
        if (p === 'src' || p === 'href') {
          const u = literalPrefix(n.right);
          if (u != null && /createElement\(\s*['"]script['"]\s*\)/.test(A.text(A.fnOf(n)))) netCall(n, n.right, '스크립트 추가', false);
        }
      }
      if (n.type === 'CallExpression') {
        const name = calleeName(n.callee);
        const callee = unchain(n.callee);
        const recvText = callee.type === 'MemberExpression' ? A.text(callee.object) : '';
        if (name === 'insertAdjacentHTML' && n.arguments[1]) sinkRisk(n, n.arguments[1], 'insertAdjacentHTML');
        if ((name === 'write' || name === 'writeln') && /document$/.test(recvText) && n.arguments[0]) sinkRisk(n, n.arguments[0], 'document.write');
        if (name === 'createContextualFragment' && n.arguments[0]) sinkRisk(n, n.arguments[0], 'createContextualFragment');
        if (name === 'html' && /^\$|jQuery/.test(recvText) && n.arguments[0]) sinkRisk(n, n.arguments[0], 'jQuery .html()');
        if (name === 'setAttribute' && n.arguments[0]?.type === 'Literal' && /^on/i.test(String(n.arguments[0].value)) && n.arguments[1] && A.classify(n.arguments[1]).risk !== 'safe') {
          push({ level: 'high', category: 'code-exec', line: lineOf(n), snippet: snip(n), title: '이벤트 속성(on…)에 글자를 넣어 코드로 실행합니다', detail: '들어간 글자가 그대로 코드가 됩니다.', fix: 'addEventListener 로 함수를 연결하세요.' });
        }
        // 글자를 코드로 실행
        if ((name === 'eval' && callee.type === 'Identifier') || ((name === 'setTimeout' || name === 'setInterval') && n.arguments[0] && n.arguments[0].type !== 'Identifier' && !FN_TYPES.has(n.arguments[0].type) && n.arguments[0].type !== 'MemberExpression' && n.arguments[0].type !== 'CallExpression')) {
          const arg = n.arguments[0];
          const r = arg ? A.classify(arg) : { risk: 'safe' };
          if (name === 'eval' || r.risk !== 'safe' || arg.type === 'Literal' || arg.type === 'TemplateLiteral' || arg.type === 'BinaryExpression') {
            push({ level: r.risk === 'safe' ? 'medium' : 'high', category: 'code-exec', line: lineOf(n), snippet: snip(n), title: `${name}(…) 로 글자를 코드로 실행합니다`, detail: '실행하는 글자에 입력값·파일 내용이 섞이면 누구의 코드든 그대로 돌아갑니다.', fix: name === 'eval' ? 'eval 대신 JSON.parse(자료) 나 함수 호출을 쓰세요.' : `${name}(() => { … }, 시간) 처럼 함수를 넘기세요.` });
          }
        }
        // 네트워크
        if (name === 'fetch' && callee.type === 'Identifier' && n.arguments[0]) netCall(n, n.arguments[0], '정보 주고받기(fetch)', Boolean(n.arguments[1] && /body\s*:/.test(A.text(n.arguments[1]))));
        if (name === 'open' && /xhr|XMLHttpRequest|req|request/i.test(recvText) && n.arguments[1]) netCall(n, n.arguments[1], '정보 주고받기(XMLHttpRequest)', /POST|PUT/i.test(A.text(n.arguments[0])));
        if (name === 'sendBeacon' && n.arguments[0]) netCall(n, n.arguments[0], '몰래 보내기(sendBeacon)', true);
        if (name === 'importScripts' && n.arguments[0]) netCall(n, n.arguments[0], '스크립트 불러오기', false);
        // 저장
        const isLsSet = name === 'setItem' && /localStorage|sessionStorage|\bls\b|storage/i.test(recvText);
        const isStoreSet = (name === 'set' && /store$/.test(recvText)) || (name === 'persist' && /app$/.test(recvText));
        if ((isLsSet || isStoreSet) && n.arguments[0]) storageWrites.push({ node: n, key: literalPrefix(n.arguments[0]), value: n.arguments[1], line: lineOf(n), snippet: snip(n) });
        // JSON.parse 로 파일 내용 불러오기
        if (name === 'parse' && recvText === 'JSON' && n.arguments[0]) checkImport(n);
      }
      if (n.type === 'ImportExpression') netCall(n, n.source, '스크립트 불러오기', false);
      if (n.type === 'ImportDeclaration') netCall(n, n.source, '스크립트 불러오기', false);
      if (n.type === 'NewExpression') {
        const name = calleeName(n.callee);
        if ((name === 'WebSocket' || name === 'EventSource') && n.arguments[0]) netCall(n, n.arguments[0], `실시간 연결(${name})`, name === 'WebSocket');
        if (name === 'Worker' && n.arguments[0]) netCall(n, n.arguments[0], '스크립트 불러오기', false);
        if (name === 'Function' && callee(n)) push({ level: 'high', category: 'code-exec', line: lineOf(n), snippet: snip(n), title: 'new Function(…) 으로 글자를 코드로 실행합니다', detail: '실행하는 글자에 입력값·파일 내용이 섞이면 누구의 코드든 그대로 돌아갑니다.', fix: '함수를 직접 쓰세요.' });
      }
      // 이름 목록·전화번호가 코드에 그대로
      if (n.type === 'ArrayExpression' && n.elements.length >= 5) {
        const vals = n.elements.map((e) => (e && e.type === 'Literal' && typeof e.value === 'string' ? e.value.trim() : e && e.type === 'ObjectExpression' ? nameField(e) : null));
        const names = vals.filter((v) => v && looksLikePerson(v));
        if (names.length >= 5 && names.length >= vals.length * 0.6) ctx.nameLists.push({ count: names.length, sample: names.slice(0, 2), line: lineOf(n), source: ctx.name });
      }
    });
    function callee(n) { return n.callee.type === 'Identifier' && !A.resolve(n.callee); }
    function nameField(obj) {
      const p = obj.properties.find((q) => q.type === 'Property' && /^(name|이름|studentName|학생)$/.test(q.key.name || q.key.value || '') && q.value.type === 'Literal');
      return p ? String(p.value.value).trim() : null;
    }

    // 2) 파일에서 불러온 자료를 확인 없이 쓰는지
    function checkImport(parseCall) {
      const fn = A.fnOf(parseCall);
      const fnText = A.text(fn);
      const argText = A.text(parseCall.arguments[0]);
      const outerText = fn.type === 'Program' ? '' : A.text(A.fnOf(fn));
      if (/getItem|localStorage|sessionStorage|\.data\b|responseText|res\.json|response/.test(argText)) return;
      if (!(FILE_HINT.test(argText) || FILE_HINT.test(fnText) || (fnText.length < 3000 && FILE_HINT.test(outerText.slice(0, 6000))))) return;
      // 불러온 값을 받은 이름
      const up = A.parent.get(parseCall);
      let varName = '';
      let scope = fn;
      let p = up;
      while (p && (p.type === 'AwaitExpression' || p.type === 'ChainExpression')) p = A.parent.get(p);
      if (p?.type === 'VariableDeclarator' && p.id.type === 'Identifier') varName = p.id.name;
      else if (p?.type === 'AssignmentExpression' && p.left.type === 'Identifier') {
        varName = p.left.name;
        const r = A.resolve(p.left);
        if (r) scope = r.scope;
      }
      const scopeText = A.text(scope);
      const used = varName ? new RegExp(`\\b${varName}\\b`) : null;
      const line = parseCall.loc.start.line;
      const where = { line, snippet: snip(A.parent.get(parseCall) || parseCall) };
      // (a) 자료 안의 모든 이름(키)을 그대로 저장
      let loopSink = null;
      let loopGuarded = false;
      walk(scope, (n) => {
        if (loopSink) return false;
        const isLoop = (n.type === 'ForOfStatement' || n.type === 'ForInStatement') && (!used || used.test(A.text(n.right)));
        const isEach = n.type === 'CallExpression' && calleeName(n.callee) === 'forEach' && n.callee.type === 'MemberExpression' && (!used || used.test(A.text(n.callee.object))) && /Object\.(entries|keys)/.test(A.text(n.callee.object));
        if (!isLoop && !isEach) return;
        const body = isLoop ? n.body : n.arguments[0];
        const keyNames = isLoop ? patternNames(n.left.type === 'VariableDeclaration' ? n.left.declarations[0].id : n.left) : body && FN_TYPES.has(body.type) ? patternNames(body.params[0]) : [];
        const key = keyNames[0];
        if (!key || !body) return;
        const bodyText = A.text(body);
        const sinkRe = new RegExp(`(setItem|\\.set)\\(\\s*${key}\\b|\\[\\s*${key}\\s*\\]\\s*=(?!=)`);
        if (!sinkRe.test(bodyText)) return;
        loopSink = n;
        const guardRe = new RegExp(`if\\s*\\([^)]*\\b${key}\\b[\\s\\S]{0,200}?(continue|return|throw)|\\b(ALLOWED|allow|keys|KEYS|whitelist|valid)\\w*\\.(includes|has)\\(\\s*${key}\\b|${key}\\s*\\.startsWith\\(|\\.filter\\(`);
        loopGuarded = guardRe.test(bodyText) || /\.filter\(/.test(isLoop ? A.text(n.right) : A.text(n.callee.object));
        return false;
      });
      if (loopSink) {
        // 키를 걸러 내는 반복문이면 그것으로 확인한 것으로 본다
        if (loopGuarded) return;
        push({
          level: 'high', category: 'import', line: loopSink.loc.start.line, snippet: snip(loopSink).slice(0, 140),
          title: '백업·자료 파일 안에 적힌 저장 이름(키)을 확인하지 않고 모두 저장합니다',
          detail: '누군가 만든 가짜 백업 파일을 불러오면 이 앱이 쓰지 않는 칸이나 다른 앱의 저장 칸까지 덮어써서 자료가 사라지거나, 이상한 값이 저장되어 앱이 고장 나거나 화면에서 코드가 실행될 수 있습니다.',
          fix: '이 앱이 쓰는 저장 이름만 되살리세요. 예: if (!허용할키.includes(k) || typeof v !== "string") continue; 또는 키가 이 앱 이름으로 시작하는지 확인하세요.',
        });
        return;
      }
      if (!varName) return;
      // 확인하는 흔적
      const v = varName.replace(/\$/g, '\\$');
      const deep = new RegExp(`Array\\.isArray\\(\\s*${v}|typeof\\s+${v}\\b[^=]*[=!]==?\\s*['"]object|typeof\\s+${v}\\.\\w+(\\.\\w+)*\\s*[=!]==?|${v}(\\.\\w+)*\\.(every|filter|some)\\(|Number\\.is\\w+\\(\\s*${v}|\\b\\w*(valid|check|sanit|normal|clean|schema|parse[A-Z])\\w*\\(\\s*${v}`, 'i');
      // 칸이 스스로 만든 확인 함수(isNumber(data.slope) · isObject(data))와 "정해 둔 값 가운데 하나인지"(GROUPS.includes(data.group))도 확인으로 본다
      // (2026-12-22 검증: AI 가 이렇게 값 검사를 넣어 고쳤는데도 "1건이 아직 남았어요"가 남았음). 대소문자를 가려야 해서 따로 본다
      const helperCheck = new RegExp(`\\bis[A-Z]\\w*\\(\\s*${v}(\\.\\w+)*\\s*[,)]|\\.(includes|has)\\(\\s*${v}(\\.\\w+)+\\s*\\)`);
      const shallow = new RegExp(`${v}\\??\\.(kind|type|app|version|format|magic)\\b|!\\s*${v}\\b|${v}\\s*(===|!==|==|!=)|${v}\\s+instanceof`);
      const adopts = new RegExp(`Object\\.assign\\([^,]+,\\s*${v}|\\.\\.\\.${v}\\b|=\\s*${v}(\\.\\w+)*\\s*[;,\\n)]|(setItem|\\.set|\\.persist)\\([^,]+,\\s*(JSON\\.stringify\\()?${v}`);
      if (deep.test(scopeText) || helperCheck.test(scopeText)) return;
      // 불러온 것을 바로 쓰지 않고 바꾸는 함수(toEntry·cleanData 같은)에 넘긴 뒤 그 결과가 없으면 멈추는 것도 확인으로 본다
      // (2026-12-15 시뮬레이션: 이미 걸러 쓰는 칸을 🔴 로 잡아, AI 에게 고치게 해도 경고가 남았음)
      const convNames = [
        ...[...scopeText.matchAll(new RegExp(`\\b(?:const|let|var)\\s+(\\w+)\\s*=\\s*(?:await\\s+)?[\\w.]+\\(\\s*${v}\\b`, 'g'))].map((m) => m[1]),
        ...[...scopeText.matchAll(/\b(?:const|let|var)\s+(\w+)\s*=[^;\n]*\b\w*(?:valid|check|sanit|normal|clean|schema)\w*\(/gi)].map((m) => m[1]),
      ];
      if (convNames.some((c) => new RegExp(`if\\s*\\(\\s*!\\s*${c}\\b|if\\s*\\(\\s*${c}\\s*(?:===|==)\\s*null`).test(scopeText))) return;
      if (!adopts.test(scopeText) && !/\.(set|setItem|emit)\(/.test(scopeText)) return;
      push({
        level: shallow.test(scopeText) ? 'medium' : 'high', category: 'import', ...where,
        title: shallow.test(scopeText) ? '파일 종류만 확인하고, 안에 든 값은 확인하지 않고 그대로 씁니다' : '불러온 파일 내용을 전혀 확인하지 않고 그대로 씁니다',
        detail: '목록이 있어야 할 자리에 글자가, 숫자 자리에 긴 HTML 이 들어 있는 파일을 불러오면 앱이 멈추거나 저장된 자료가 망가지고, 화면에 그 값을 넣는 곳에서 코드가 실행될 수 있습니다.',
        fix: importFixText(varName, scopeText),
      });
    }
    return { storageWrites };
  }

  function checkStorage(writes, ctx, push) {
    for (const w of writes) {
      const key = w.key || '';
      const valueText = w.snippet;
      if (SENSITIVE_KEY.test(key) || /\b(api[-_]?key|apiKey|token|password|secret)\b/i.test(valueText.split(',').slice(1).join(','))) {
        push({ level: 'medium', category: 'secret', line: w.line, snippet: w.snippet, title: `API 키·비밀번호를 브라우저 저장소에 그대로 저장합니다${key ? ` ("${key}")` : ''}`, detail: '암호 없이 저장되어 같은 컴퓨터를 쓰는 사람, 개발자 도구, 백업 파일로 누구나 볼 수 있습니다. 학교 공용 PC 라면 다음 사람이 그대로 쓸 수도 있습니다.', fix: '공용 PC 에서는 저장하지 말고 쓸 때마다 넣게 하거나, "이 PC 에 기억하기" 체크를 두어 끌 수 있게 하세요. 백업 파일에는 넣지 마세요.' });
      } else if (PERSONAL_KEY.test(key)) {
        push({ level: 'medium', category: 'privacy', line: w.line, snippet: w.snippet, title: `민감한 개인정보("${key}")를 브라우저 저장소에 암호 없이 저장합니다`, detail: '전화번호·주소·상담 기록 같은 정보는 같은 PC 를 쓰는 사람이 볼 수 있고 백업 파일에도 그대로 들어갑니다.', fix: '꼭 필요한 정보만 저장하고, 공용 PC 에서 쓴다면 "기록 지우기" 버튼을 두세요. 상담·건강 기록은 이 앱에 저장하지 않는 것이 안전합니다.' });
      } else if (STUDENT_KEY.test(key)) ctx.studentStore.push(w);
    }
  }

  // 메인: sources = [{ name, code, kind: 'js' | 'html', region, builtin }]
  // html: 단일 HTML 파일 전체 (가져온 앱·내보낸 파일)
  // sources: 프로젝트 영역 코드 [{ name, code, kind: 'js' | 'html', region }]
  // resourceHtml: 완성된 HTML 에서 <script src>·<link> 같은 바깥 자원과 적힌 키만 본다 (내보내기 결과)
  function check({ html = '', sources = [], fileName = 'index.html', resourceHtml = '' } = {}) {
    const findings = [];
    const ctx = { net: [], nameLists: [], studentStore: [] };
    const units = [];
    const allText = [];
    if (html) {
      const ex = extractFromHtml(html, fileName);
      for (const s of ex.scripts) units.push({ name: s.name, region: s.region, builtin: s.builtin, code: s.code, lineOffset: s.line - 1, module: s.module });
      for (const h of ex.handlers) units.push({ name: `${fileName} ${h.attr} 속성`, code: h.code, lineOffset: h.line - 1, handler: true, displayLine: h.line });
      ctx.resources = ex.resources.map((r) => ({ ...r, source: fileName }));
      allText.push({ name: fileName, text: html });
    } else ctx.resources = [];
    if (resourceHtml) {
      ctx.resources.push(...extractFromHtml(resourceHtml, fileName).resources.map((r) => ({ ...r, source: fileName })));
      allText.push({ name: fileName, text: resourceHtml });
    }
    for (const s of sources) {
      if (!s.code || !String(s.code).trim()) continue;
      if (s.kind === 'html') {
        const ex = extractFromHtml(s.code, s.name);
        for (const sc of ex.scripts) units.push({ name: s.name, region: s.region, code: sc.code, lineOffset: sc.line - 1, module: sc.module });
        for (const h of ex.handlers) units.push({ name: `${s.name} ${h.attr} 속성`, region: s.region, code: h.code, lineOffset: h.line - 1, handler: true, displayLine: h.line });
        ctx.resources.push(...ex.resources.map((r) => ({ ...r, source: s.name, region: s.region })));
      } else units.push({ name: s.name, region: s.region, builtin: s.builtin, code: s.code, lineOffset: 0 });
      allText.push({ name: s.name, region: s.region, text: s.code });
    }

    for (const u of units) {
      // 웹앱제작기 기본 코드(런타임·스킬)는 선생님이 고칠 수 없으므로 확실한 문제(🔴)만 알린다
      const push = (f) => (u.builtin && f.level !== 'high' && f.category !== 'privacy') ? null : findings.push({ ...f, source: u.name, region: u.region || '', builtin: Boolean(u.builtin), line: u.handler ? u.displayLine : f.line ? f.line + u.lineOffset : 0 });
      const c = { ...ctx, name: u.name, module: u.module };
      const { storageWrites } = checkJs(u.code, c, push);
      checkStorage(storageWrites, ctx, push);
    }

    // 3) 바깥 자원
    for (const r of ctx.resources) {
      const h = hostOf(r.url);
      const base = { source: r.source, region: r.region || '', line: r.line, snippet: `<${r.tag} … ${r.url.slice(0, 100)}>` };
      if (!h) {
        if (r.tag === 'iframe' && /^\s*javascript:/i.test(r.url)) findings.push({ ...base, level: 'high', category: 'code-exec', title: 'iframe 주소에 javascript: 코드를 넣었습니다', detail: '', fix: '일반 주소를 쓰세요.' });
        continue;
      }
      if (LOCAL_HOSTS.test(h.host)) continue;
      if (r.tag === 'script') {
        findings.push({ ...base, level: h.scheme === 'http' ? 'high' : 'medium', category: 'external',
          title: `인터넷(${h.host})에서 코드를 불러와 실행합니다${h.scheme === 'http' ? ' — 암호화되지 않은 http 주소' : ''}`,
          detail: `앱을 열 때마다 ${h.host} 에 있는 코드를 받아 실행합니다. 그 사이트가 해킹되거나 내용이 바뀌면 이 앱의 자료(이름·기록)를 마음대로 읽고 보낼 수 있고, 인터넷이 없으면 앱이 동작하지 않습니다.${r.integrity ? '' : ' 받은 코드가 바뀌지 않았는지 확인하는 integrity 표시도 없습니다.'}`,
          fix: '📦 내보내기에서 "오프라인" 을 고르면 이 코드를 파일 안에 넣어 인터넷에서 받지 않습니다.' });
      } else if (r.tag === 'link' && /stylesheet|preload|modulepreload|import/.test(r.rel)) {
        if (/modulepreload|import/.test(r.rel) || /\.m?js(\?|$)/.test(r.url)) findings.push({ ...base, level: 'medium', category: 'external', title: `인터넷(${h.host})에서 코드를 미리 불러옵니다`, detail: '그 사이트의 코드가 바뀌면 앱이 그대로 실행합니다.', fix: '📦 오프라인 내보내기를 쓰세요.' });
        else findings.push({ ...base, level: 'low', category: 'external', title: `글꼴·디자인 파일을 인터넷(${h.host})에서 받습니다`, detail: '코드는 아니라서 위험은 작지만, 앱을 열 때마다 이 사이트에 접속 기록이 남고 인터넷이 없으면 모양이 달라집니다.', fix: '인터넷 없는 교실에서 쓸 거라면 📦 오프라인 내보내기를 쓰세요.' });
      } else if (r.tag === 'iframe' || r.tag === 'embed' || r.tag === 'object') {
        findings.push({ ...base, level: 'low', category: 'external', title: `다른 사이트(${h.host}) 화면을 앱 안에 띄웁니다`, detail: '그 사이트 내용은 이 앱이 정할 수 없습니다.', fix: '믿을 수 있는 사이트인지 확인하세요.' });
      } else if (r.tag === 'form') {
        findings.push({ ...base, level: 'medium', category: 'external', title: `입력한 내용을 다른 사이트(${h.host})로 보내는 양식이 있습니다`, detail: '제출 버튼을 누르면 입력칸 내용이 그 사이트로 넘어갑니다.', fix: '학생 정보가 들어 있다면 보내도 되는 곳인지 확인하세요.' });
      } else if (r.tag === 'base') {
        findings.push({ ...base, level: 'medium', category: 'external', title: `<base> 로 모든 상대 주소가 ${h.host} 를 가리킵니다`, detail: '', fix: '필요 없으면 지우세요.' });
      }
    }
    const netGroups = new Map();
    for (const n of ctx.net) {
      const k = n.host + '|' + n.how;
      if (!netGroups.has(k)) netGroups.set(k, n);
    }
    for (const n of netGroups.values()) {
      const base = { source: n.source, region: '', line: n.line, snippet: n.snippet };
      const unit = units.find((u) => u.name === n.source);
      if (unit) { base.region = unit.region || ''; base.line = n.line + unit.lineOffset; base.builtin = Boolean(unit.builtin); }
      if (unit?.builtin && !/스크립트/.test(n.how)) continue;
      if (/스크립트/.test(n.how)) findings.push({ ...base, level: n.scheme === 'http' ? 'high' : 'medium', category: 'external', title: `실행 중에 인터넷(${n.host})에서 코드를 불러옵니다`, detail: '그 사이트의 코드가 바뀌거나 해킹되면 이 앱의 자료(이름·기록)를 마음대로 읽고 보낼 수 있습니다.', fix: '필요한 코드는 파일 안에 넣으세요 (📦 오프라인 내보내기는 <script src> 만 넣어 줍니다).' });
      else if (GOOGLE_SHEETS.test(n.host)) findings.push({ ...base, level: 'low', category: 'external', title: `구글 시트(${n.host})와 자료를 주고받습니다`, detail: '보낸 이름·점수는 내 구글 계정의 시트에 저장됩니다. 시트를 "링크가 있는 모든 사용자" 로 공유하면 링크를 아는 누구나 볼 수 있습니다.', fix: '읽기용 시트에는 꼭 필요한 열만 두고, 공유 범위를 학교 계정으로 좁히세요.' });
      else if (AI_HOSTS.test(n.host)) findings.push({ ...base, level: 'medium', category: 'external', title: `AI 회사(${n.host})로 내용을 보냅니다`, detail: '보내는 글에 사람 이름·전화번호·성적·상담 내용이 들어가면 바깥 회사 서버로 나갑니다.', fix: '이름은 번호로 바꾸는 등 개인정보를 빼고 보내세요. API 키가 코드에 적혀 있지 않은지도 확인하세요.' });
      else findings.push({ ...base, level: n.scheme === 'http' || n.scheme === 'ws' ? 'high' : 'medium', category: 'external', title: `바깥 사이트(${n.host})로 ${n.sendsBody ? '정보를 보냅니다' : '접속합니다'}${n.scheme === 'http' || n.scheme === 'ws' ? ' — 암호화되지 않은 주소' : ''}`, detail: n.sendsBody ? '이름·전화번호·점수가 들어 있으면 밖으로 나갑니다.' : '앱을 쓸 때 이 사이트에 접속 기록이 남습니다.', fix: '어떤 정보가 어디로 가는지 확인하고, 필요 없으면 지우세요.' });
    }

    // 4) 키·개인정보가 파일에 그대로
    const seenSecret = new Set();
    for (const t of allText) {
      const text = String(t.text || '');
      for (const [re, label] of SECRET_PATTERNS) {
        const m = text.match(re);
        if (!m || seenSecret.has(m[0])) continue;
        seenSecret.add(m[0]);
        findings.push({ level: 'high', category: 'secret', source: t.name, region: t.region || '', line: lineAt(text, m.index), snippet: maskSecret(m[0]),
          title: `코드에 ${label}가 그대로 적혀 있습니다 (${maskSecret(m[0])})`,
          detail: '내보낸 HTML 을 받은 사람 누구나 파일을 열어 키를 볼 수 있고, 그 키로 선생님 이름으로 요금이 나가는 일을 할 수 있습니다.',
          fix: '키를 지우고, 앱 화면에서 쓰는 사람이 직접 넣게 하세요. 이미 퍼진 키는 발급한 곳에서 새로 바꾸세요.' });
      }
      const rrn = text.match(/(?<![\d-])\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])-?[1-4]\d{6}(?![\d-])/);
      if (rrn) findings.push({ level: 'high', category: 'privacy', source: t.name, region: t.region || '', line: lineAt(text, rrn.index), snippet: rrn[0].slice(0, 8) + '******', title: '주민등록번호로 보이는 숫자가 파일 안에 그대로 있습니다', detail: '파일을 받은 누구나 볼 수 있습니다.', fix: '지우세요. 학생 구분은 학번·번호로 충분합니다.' });
      const phones = [...text.matchAll(/(?<!\d)01[016789]-\d{3,4}-\d{4}(?!\d)/g)];
      if (phones.length) findings.push({ level: phones.length >= 3 ? 'high' : 'medium', category: 'privacy', source: t.name, region: t.region || '', line: lineAt(text, phones[0].index), snippet: phones[0][0].slice(0, 4) + '****-****', title: `휴대전화 번호 ${phones.length}개가 파일 안에 그대로 있습니다`, detail: '내보낸 파일을 받은 누구나 볼 수 있습니다.', fix: '번호는 파일에 넣지 말고, 필요하면 앱에서 불러오게 하세요.' });
    }
    for (const l of ctx.nameLists) {
      const unit = units.find((u) => u.name === l.source);
      findings.push({ level: 'medium', category: 'privacy', source: l.source, region: unit?.region || '', builtin: Boolean(unit?.builtin), line: l.line + (unit?.lineOffset || 0), snippet: l.sample.join(', ') + ' …',
        title: `사람 이름으로 보이는 목록(${l.count}명)이 코드 안에 그대로 들어 있습니다`,
        detail: '이 HTML 파일을 받거나 열어 본 사람은 누구나 명단을 볼 수 있습니다. 앱을 다른 사람(다른 반·다른 가게·다른 모임)과 나누면 명단도 함께 나갑니다.',
        fix: '명단은 코드에서 빼고 앱 화면에서 불러오게 하세요 (🧩 기능 넣고 빼기의 "명단 업로드" 를 켜면 엑셀·붙여넣기로 받을 수 있습니다). 예시가 필요하면 "회원1, 회원2" 처럼 가짜 이름을 쓰세요.' });
    }
    if (ctx.studentStore.length) {
      const w = ctx.studentStore[0];
      const keys = [...new Set(ctx.studentStore.map((x) => x.key).filter(Boolean))].slice(0, 5);
      findings.push({ level: 'low', category: 'privacy', source: units.find((u) => w.snippet && u.code.includes(w.snippet.slice(0, 30)))?.name || '', region: '', line: 0, snippet: keys.join(', '),
        title: `학생·사람 정보를 이 기기 브라우저에 저장해요${keys.length ? ` (저장 이름: ${keys.join(', ')})` : ' (명단·점수)'}`,
        detail: '브라우저 저장소는 암호가 없어 같은 컴퓨터·같은 브라우저를 쓰는 사람이 볼 수 있고, 백업 파일에도 그대로 들어갑니다.',
        fix: '여러 사람이 함께 쓰는 PC 에서는 쓰지 않거나 쓴 뒤 브라우저 기록을 지우세요. 백업 파일은 내 PC·개인 USB 등 안전한 곳에만 두세요.' });
    }

    // 파일 전체에서 찾은 것(키·전화번호)은 그 줄이 들어 있는 스크립트(영역) 이름으로 바꿔 보여 준다
    if (html) {
      for (const f of findings) {
        if (f.source !== fileName || !f.line || f.region) continue;
        const u = units.find((x) => !x.handler && f.line > x.lineOffset && f.line <= x.lineOffset + x.code.split('\n').length);
        if (u) { f.source = u.name; f.region = u.region || ''; f.builtin = Boolean(u.builtin); }
      }
    }
    return summarize(dedupe(findings));
  }

  return { check, checkJs: (code) => { const out = []; checkJs(code, { net: [], nameLists: [], studentStore: [] }, (f) => out.push(f)); return out; } };
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const f of list) {
    const k = [f.level, f.category, f.source, f.line, f.title].join('|');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return out;
}

const ORDER = { high: 0, medium: 1, low: 2 };
export function summarize(findings) {
  findings.sort((a, b) => ORDER[a.level] - ORDER[b.level] || Number(a.builtin) - Number(b.builtin) || String(a.source).localeCompare(String(b.source)) || a.line - b.line);
  const counts = { high: 0, medium: 0, low: 0 };
  for (const f of findings) counts[f.level]++;
  const status = counts.high ? 'danger' : counts.medium ? 'caution' : 'ok';
  const label = status === 'danger'
    ? `🔴 꼭 고칠 곳이 ${counts.high}곳 있습니다`
    : status === 'caution'
      ? `🟠 확인할 곳이 ${counts.medium}곳 있습니다`
      : '🟢 큰 보안 문제는 찾지 못했습니다';
  return { status, label, counts, findings, checkedAt: new Date().toISOString() };
}

// 사람이 읽는 글 (CLI · 로그 · AI 에게 고치기 요청용)
export function formatSecurityReport(report, { max = 30 } = {}) {
  const lines = [`🛡 보안 점검: ${report.label}`, `  (🔴 꼭 고치기 ${report.counts.high} · 🟠 확인하기 ${report.counts.medium} · 🔵 알아 두기 ${report.counts.low})`];
  for (const f of report.findings.slice(0, max)) {
    lines.push('', `${LEVELS[f.level].icon} [${CATEGORIES[f.category] || f.category}] ${f.title}`);
    lines.push(`   위치: ${f.source || '-'}${f.line ? ` ${f.line}번째 줄` : ''}${f.builtin ? ' (웹앱제작기 기본 코드)' : ''}`);
    if (f.snippet) lines.push(`   코드: ${f.snippet}`);
    if (f.detail) lines.push(`   왜 위험한가: ${f.detail}`);
    if (f.fix) lines.push(`   고치는 법: ${f.fix}`);
  }
  if (report.findings.length > max) lines.push('', `… 그 밖에 ${report.findings.length - max}건`);
  return lines.join('\n');
}

// AI 에게 넘길 고치기 요청 (한 영역 분)
export function securityFixPrompt(findings) {
  return '보안 점검에서 아래 문제가 나왔습니다. 동작은 그대로 두고 이 문제만 고쳐 주세요.\n'
    + findings.map((f, i) => `${i + 1}. ${f.title}${f.line ? ` (${f.line}번째 줄 근처)` : ''}\n   코드: ${f.snippet || ''}\n   고치는 법: ${f.fix}`).join('\n');
}
