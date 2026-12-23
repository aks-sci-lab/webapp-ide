// 긴 글을 AI 프롬프트에 넣을 때 자르는 순수 함수 (서버·브라우저 공용, node 전용 모듈 없이)
// 문장 가운데서 끊긴 글("모둠을 골라 측")은 AI 를 헷갈리게 하고, 줄 가운데서 끊긴 메모 줄은 규칙을 거꾸로 읽게 한다
// (센서 실험 수업 시뮬레이션 2026-12-15: 결정 메모 끝줄·설계서·지난 작업 기록이 중간에서 끊겨 AI 에게 감).

// 긴 글을 max 글자 안에서 줄·문장 경계로 자르고 "…" 를 붙인다
export function clipText(text, max = 600, mark = ' …') {
  const s = String(text ?? '').trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const floor = Math.floor(max * 0.55);
  const at = (re) => {
    let best = -1;
    for (const m of head.matchAll(re)) if (m.index + m[0].length >= floor) best = m.index + m[0].length;
    return best;
  };
  // 줄 끝 → 문장 끝(다./요./.!?) → 나눔 기호(· / , ;) → 낱말 사이
  const cut = [/\n/g, /(?:[다요죠음함]\.|[.!?。])(?=\s)/g, /\s*(?:[·/,;—]|→)\s/g, /\s/g].map(at).find((i) => i > 0) || max;
  return `${head.slice(0, cut).trimEnd()}${mark}`;
}

// 설명 글의 첫 문장만 (길면 낱말·기호 경계에서 자르고 말줄임표). 기능 고르기 카드와 AI 에게 주는 기능 목록에 쓴다.
// 예전에는 70·80자에서 그냥 잘라 "…앱 데", "…등급(9등급 또는 A~E)을 붙" 처럼 낱말 가운데서 끊겼다 (2026-12-22 진짜 AI 검증)
export function firstSentence(text, max = 70) {
  const first = String(text ?? '').trim().split(/(?<=[.。])\s|(?<=니다\.)/)[0] || '';
  if (first.length <= max) return first;
  // 쉼표·가운뎃점 바로 뒤에서 잘렸으면 그 기호는 떼고 말줄임표를 붙인다
  return `${clipText(first, max, '').replace(/[\s·/,;—→]+$/, '')}…`;
}

// 줄로 된 글(결정 메모·기록 목록)은 줄 단위로만 자르고, 몇 줄을 뺐는지 적는다.
// 첫 줄 하나가 max 보다 길면 그 줄만 문장 경계로 줄인다.
export function clipLines(text, max = 2000) {
  const s = String(text ?? '').trim();
  if (s.length <= max) return s;
  const lines = s.split('\n');
  const out = [];
  let n = 0;
  for (const line of lines) {
    if (n + line.length + 1 > max - 24) break;
    out.push(line);
    n += line.length + 1;
  }
  if (!out.length) return clipText(lines[0], Math.max(40, max - 24));
  const left = lines.length - out.length;
  return `${out.join('\n')}\n…(뒤 ${left}줄 생략)`;
}
