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
