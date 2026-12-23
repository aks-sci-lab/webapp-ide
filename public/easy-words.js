// 선생님이 읽는 줄(계획 카드·고친 결과·점검 알림)에서 코드 낱말을 빼는 순수 함수 (브라우저·서버·시험 공용)
// 2026-12-15 앱 5개 시뮬: 계획 줄마다 "이벤트·공유 상태·저장 키 이름(:rows, :axes, …" 로 시작해 무엇을 고치는지 안 보였고,
// 요약에 "(fit-result:lines)", 괄호가 빈 "그래프 칸()" 이 남았다.

// 칸 AI 에게 늘 붙는 당부(이름은 그대로 두라는 말 등) — 사람에게 보일 요점이 아니다
const BOILER = /이벤트[·,\s]*공유\s*상태|저장\s*키(?:의)?\s*이름|이름[^.\n]{0,40}그대로\s*두|요청한\s*부분만\s*고치|고쳐\s*달라고\s*한\s*것입니다|나머지\s*잘\s*되는\s*기능|다른\s*칸과\s*주고받는\s*이름|^\[다시 하기\]/;

// 지시 글 → 계획 카드에 보일 요점 한 줄. 번호 목록(1) … 2) …)이면 항목 머리만 이어서
export function stepGist(text) {
  const src = String(text || '');
  // 한 줄 안에 번호 목록("…고치세요: 1) … 2) …")이 있으면 그것도 나눈다 (1) 과 2) 가 함께 있을 때만)
  const inline = /(^|\s)\(?1\)\s[\s\S]*\s\(?2\)\s/.test(src);
  const parts = src
    .split(inline ? /\n+|(?<=[.!?。])\s+(?=\S)|\s+(?=\(?\d+\)\s)/ : /\n+|(?<=[.!?。])\s+(?=\S)/)
    .map((x) => x.trim())
    .filter(Boolean);
  const good = parts.filter((p) => !BOILER.test(p));
  const numbered = good.filter((p) => /^\(?\d+[).]\s*/.test(p));
  if (numbered.length > 1) {
    return numbered
      .map((p) => p.replace(/^\(?\d+[).]\s*/, '').split(/[:：]\s/)[0].trim())
      .filter(Boolean)
      .slice(0, 4)
      .join(' · ');
  }
  const one = (numbered[0] || good[0] || '').replace(/^\(?\d+[).]\s*/, '');
  return one || (parts.length && !good.length ? '' : parts[0] || '');
}

// 이벤트·저장 키 이름("fit-result:lines", ":rows"), true/false 같은 코드 낱말과 그 뒤에 남는 빈 괄호·외톨이 조사를 뺀다
export function stripCodeTokens(text) {
  return String(text || '')
    // (fit-data:rows, fit-header:axes, …) · (:rows, :axes, …) 처럼 이름만 든 괄호
    .replace(/\(\s*(?:[\w-]*:[\w-]+)(?:\s*,\s*(?:[\w-]*:[\w-]+))*\s*(?:,\s*)?(?:…|\.\.\.)?\s*\)?/g, '')
    .replace(/\b[a-z][\w-]*:[a-z][\w-]*\b/gi, '')
    // 옵션 글 "keepOutliers: true", "tol: 1e9", "fit: 'exp'" (모듈 고친 결과 요약에 남던 것)
    .replace(/\b[a-z][A-Za-z0-9_]+\s*:\s*(?:true|false|null|-?\d[\d.]*(?:e[+-]?\d+)?|'[^'\n]{0,40}'|"[^"\n]{0,40}")(?![\w.])/g, '')
    .replace(/(^|[\s(,]):[a-z]\w*/gi, '$1')
    .replace(/\b(?:true|false|null|undefined|NaN)\b/g, '')
    .replace(/\(\s*[,·]?\s*\)/g, '')
    // 낱말이 빠진 자리에 남은 조사·쉼표 ("은(는) 그대로", ", ,")
    .replace(/(^|\s)(?:은\(는\)|을\(를\)|이\(가\)|와\(과\))(?=\s|$)/g, '$1')
    .replace(/\s*,\s*(?=[,)])/g, '')
    .replace(/\s+([,.·)])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
    // 맨 앞 낱말이 빠져 조사만 남은 것 ("로 부르면 …")
    .replace(/^(?:으로|로|을|를|은|는)\s+/, '');
}

// ── 선생님이 읽는 줄 한 줄 다듬기 (계획 카드·결정 메모·고친 결과) ──
// 코드 낱말을 빼되, 뺀 자리에 붙어 있던 조사·빈 따옴표·빈 괄호까지 함께 정리합니다.
// 예전에는 낱말만 지워 "① 의 가로축 이름", "그래프는 에 (비례…", "표()를", "(공유 상태 '', …)" 처럼 구멍이 남았고,
// 지우지 않은 곳에는 "app.lab.chart 에 fit 'prop'" 이 그대로 보였습니다 (초보 선생님 흐름 검증 2026-12-22).
//   names: [[칸 ID, 칸 이름], …] — 아는 이름은 지우지 않고 "칸 이름"으로 바꿈
//   apis: { lab: '실험 그래프', … } — app.lab.chart(…) → "실험 그래프 기능"
//   ids: false 면 fit-chart 같은 이음표 낱말은 그대로 둠 (요약 글처럼 보통 낱말이 섞인 줄)
const PARTICLE = '(?:에서|에게|으로|이면|이고|의|에|를|을|은|는|이|가|와|과|로|도|만|인)';
const AFTER = `(?:\\s*${PARTICLE}(?=[\\s,.·)\\]]|$))?`;
// 혼자 떨어져 있으면 빈자리로 보는 조사 ("이 칸"·"가"·"도"·"만"처럼 낱말로도 쓰는 것은 뺌)
const LONE = '(?:에서|에게|으로|의|에|를|을|은|는|와|과|로)';
// 바꿔 넣은 이름 뒤의 조사는 그 이름의 받침에 맞게 다시 고른다 ("타이머 기능" + 로 → "타이머 기능으로")
const JOSA_PAIR = { 을: '을/를', 를: '을/를', 은: '은/는', 는: '은/는', 이: '이/가', 가: '이/가', 와: '과/와', 과: '과/와', 로: '으로/로', 으로: '으로/로' };
const CODE_WORDS = [
  '\\b(?:app|root|document|window)\\.[\\w.]+(?:\\([^)\\n]*\\))?', // app.lab.chart(…) · document.querySelector(…)
  '\\bdata-[a-z-]+(?:=\\S+)?', // data-go="x"
  '\\bscreen[A-Z]\\w*\\b(?:\\s*[:=]?\\s*[\'"]?\\w+[\'"]?)?', // screenAudience: 'teacher'
  '[#.][a-z][\\w-]*(?![\\w가-힣])', // #data-table · .btn-primary
  '\\b(?:view\\.html|style\\.css|script\\.js)\\b',
  '\\b[a-z][A-Za-z]*\\s*[:=]?\\s*\'[a-z][\\w-]*\'', // fit 'prop' · mode: 'exp'
  '\'[a-z][\\w-]{2,}\'', // 'prop'
];
const KEBAB = '\\b[a-z]+(?:-[a-z0-9]+)+\\b'; // fit-chart (칸 ID·이벤트 이름)
const reEsc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function plainLine(text, { names = [], apis = {}, ids = true } = {}) {
  let t = String(text || '');
  const marks = []; // 바꿔 넣은 이름 (뒤의 정리 규칙이 건드리지 않게 자리표로 둠)
  const mark = (word) => { marks.push(word); return `\u0001${marks.length - 1}\u0002`; };
  // ① 아는 이름은 쉬운 이름으로: 칸 ID → "칸 이름" (긴 ID 부터 — 겹치지 않게. #data-table 같은 선택자는 아래에서 뺌)
  const known = names.filter(([id, title]) => id && title && String(id).length > 2).sort((a, b) => String(b[0]).length - String(a[0]).length);
  for (const [id, title] of known) {
    t = t.replace(new RegExp(`(^|[^\\w#.\`-])\`?${reEsc(id)}(?![\\w-])\`?|\`${reEsc(id)}\``, 'g'), (m, pre) => `${pre || ''}${mark(`"${title}"`)}`);
  }
  // 누가 보는 화면인지 적은 코드 말 → 선생님 · 학생
  t = t.replace(/`?\bscreenAudience\b`?\s*(?:[:=]+|가|이|는|은)?\s*['"`]?(teacher|student)['"`]?(?:\s*인(?=\s))?/g, (m, who) => (who === 'teacher' ? '선생님' : '학생'));
  // app.lab.chart(…) → 실험 그래프 기능
  t = t.replace(/`?\bapp\.([a-z]\w*)(?:\.[\w.]+)?(?:\([^)\n]*\))?`?/g, (m, ns) => (apis[ns] ? mark(`${apis[ns]} 기능`) : m));
  // ② `…` 안: 한글이 있으면 화면에 보이는 글이므로 작은따옴표로, 아주 짧으면(x · R²) 기호이므로 그대로, 그 밖의 코드는 뒤에 붙은 조사와 함께 뺀다
  t = t.replace(new RegExp(`\`([^\`\\n]*)\`(${AFTER})`, 'g'), (m, inner, after) => {
    const x = inner.trim();
    if (/\u0001/.test(x)) return x + after;
    if (/[가-힣]/.test(x)) return mark(`'${x}'`) + after;
    return x.length <= 3 ? x + after : '';
  });
  // ③ 남은 코드 낱말도 뒤에 붙은 조사와 함께. 꾸밈 표시(<b>표</b>를)는 표시만 뺀다 — 뒤의 조사는 앞 낱말의 것
  t = t.replace(/<\/?[a-z][a-z0-9]*>/gi, '').replace(new RegExp(`<[^>\\n]{1,200}>${AFTER}`, 'g'), '');
  t = t.replace(new RegExp(`(?:${[...CODE_WORDS, ...(ids ? [KEBAB] : [])].join('|')})${AFTER}`, 'g'), '');
  t = stripCodeTokens(t);
  // ④ 빈자리 정리: 빈 따옴표 · 빈 괄호 · 겹친 쉼표 · 혼자 남은 조사
  t = t
    .replace(new RegExp(`(?:''|""|‘\\s*’|“\\s*”)${AFTER}`, 'g'), '')
    .replace(/\(\s*(?:[,·]\s*)*(?:…|\.\.\.)?\s*\)/g, '')
    .replace(/\(\s*[,·]\s*/g, '(')
    .replace(/(?:\s*[,·]\s*){2,}/g, ', ')
    .replace(/\s*[,·]\s*(?:…|\.\.\.)\s*\)/g, ')')
    .replace(/\s*[,·]\s*\)/g, ')')
    .replace(new RegExp(`(^|[(①-⑳]\\s*|\\d[.)]\\s+|[-•]\\s+|[가-힣]\\s+)${LONE}(?=\\s|$)`, 'g'), '$1')
    .replace(/\s+([,.·)])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // 이름 뒤에 띄어 쓴 조사는 붙이고, 받침에 맞게 다시 고른다 ("실험 그래프 기능 에" → "…기능에", "타이머 기능 로" → "…기능으로")
  t = t.replace(new RegExp(`\u0001(\\d+)\u0002\\s*(${PARTICLE})(?=[\\s,.·)\\]]|$)`, 'g'), (m, i, p) => {
    const word = marks[Number(i)] || '';
    return JOSA_PAIR[p] ? josa(word, JOSA_PAIR[p]) : word + p;
  });
  return t.replace(/\u0001(\d+)\u0002/g, (m, i) => marks[Number(i)] || '').replace(/\s{2,}/g, ' ').trim();
}

// 받침에 맞는 조사 붙이기: josa('그래프', '을/를') → '그래프를', josa('"관찰 기록"', '은/는') → '"관찰 기록"은'.
// 쌍은 "받침 있을 때/없을 때" 차례: '을/를' '이/가' '은/는' '과/와' '으로/로'('ㄹ' 받침도 '로').
// 끝의 따옴표·괄호는 건너뛰고 그 앞 글자를 봅니다. 숫자는 읽는 소리(1 일, 2 이 …), 영어는 끝 글자 이름(L 엘, M 엠, N 엔, R 알)으로.
// 알 수 없으면(이모지 등) 예전처럼 '을(를)' 을 붙입니다. (2026-12-15 MCP 전체 검사: 알림 글마다 "을(를)·(으)로"가 그대로 보였다)
export function josa(word, pair) {
  const w = String(word ?? '');
  const [withB, noB] = String(pair || '').split('/');
  if (!withB || !noB) return w;
  const core = w.replace(/[\s"'“”‘’「」『』()[\]{}<>《》〈〉.…,!?]+$/u, '');
  const last = core.slice(-1);
  const rieul = withB === '으로';
  let has = null; // 받침 있음
  let isR = false; // 받침이 ㄹ
  const c = last.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) {
    const jong = (c - 0xac00) % 28;
    has = jong !== 0;
    isR = jong === 8;
  } else if (/[0-9]/.test(last)) {
    has = '013678'.includes(last); // 영·일·삼·육·칠·팔
    isR = '178'.includes(last); // 일·칠·팔
  } else if (/[a-z]/i.test(last)) {
    has = /[lmnr]/i.test(last); // 엘·엠·엔·알
    isR = /[lr]/i.test(last);
  }
  if (has === null) return `${w}${withB}(${noB})`;
  if (rieul && isR) return w + noB;
  return w + (has ? withB : noB);
}
