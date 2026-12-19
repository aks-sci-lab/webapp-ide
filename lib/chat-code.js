// 💬 대화창 AI 에게 보여 줄 칸 코드 고르기 (서버: chatContext → lib/chat-harness.js 의 "영역 코드" 자료)
// 대화창 AI 는 칸 코드를 한 줄도 보지 못했다: 고른 칸의 코드를 읽어 놓고도 자료에 싣지 않았고, 고른 칸이 없으면 읽지도 않았다.
// 그래서 "정답률 계산 부분을 보여 줘"에 코드가 나오지 않고 바로 고치기 계획으로 넘어갔고, 이미 맞게 되어 있는 곳을 "고치겠다"고 했다
// (앱 5개 시뮬 2026-12-18 단점 4). 여기서는 ① 미리보기에서 고른 칸 ② 🗺 기능 지도에서 누른 칸 ③ 질문의 낱말이 든 칸 순서로
// 몇 칸만 골라, 긴 코드는 질문 낱말이 든 줄 둘레만 싣는다 (앞 5,000자만 자르면 뒤쪽 함수는 영영 안 보임).
// 다른 꾸러미를 쓰지 않는 순수 함수라 화면 없이 시험할 수 있다.

// 질문에 흔히 붙지만 어느 칸인지 알려 주지 않는 말
const NOISE = new Set(['보여', '보여줘', '코드', '함수', '부분', '어디', '어떻게', '무엇', '뭐야', '알려', '알려줘', '설명', '설명해', '지금', '해줘', '주세요', '줘', '확인', '확인해', '있어', '있나요', '어떤', '이거', '그거', '여기', '칸', '영역', '화면', 'the', 'show', 'code', 'function']);
const PARTICLE = /(으로|에서|에게|까지|부터|처럼|하고|이랑|랑|을|를|이|가|은|는|의|에|와|과|도|로|만)$/;

// 질문 → 찾을 낱말 (한글·영문·숫자 2자 이상. 조사는 떼고, 영문은 소문자로)
export function chatTerms(question) {
  const out = new Set();
  for (const raw of String(question || '').split(/[^0-9A-Za-z_$가-힣]+/)) {
    if (!raw) continue;
    const w = raw.toLowerCase();
    // 조사를 떼도 두 글자 이상이면 뗀 것으로 ("정답률을" → "정답률". 뗀 말은 늘 원래 말의 앞부분이라 줄 찾기에는 더 넓게 맞는다)
    const bare = w.replace(PARTICLE, '');
    const t = bare.length >= 2 ? bare : w;
    if (t.length >= 2 && !NOISE.has(t) && !NOISE.has(w) && !/^\d+$/.test(t)) out.add(t);
  }
  return [...out];
}

const count = (hay, needle, cap = 5) => {
  let n = 0;
  for (let i = hay.indexOf(needle); i >= 0 && n < cap; i = hay.indexOf(needle, i + needle.length)) n++;
  return n;
};

// 코드를 보여 달라는 질문인지 (아무 낱말도 맞지 않을 때 지금 화면의 칸이라도 보여 주려고)
export const asksForCode = (question) => /코드|함수|계산식|수식|소스|스크립트|script|function|로직/i.test(String(question || ''));

/**
 * 긴 글에서 낱말이 든 줄 둘레만 모은다. 글이 max 안쪽이면 그대로.
 * @returns {{ text: string, partial: boolean }}
 */
export function excerptAround(text, terms = [], max = 5000, { before = 4, after = 16 } = {}) {
  const src = String(text || '');
  if (src.length <= max) return { text: src, partial: false };
  const lines = src.split('\n');
  const low = lines.map((l) => l.toLowerCase());
  const hits = [];
  for (let i = 0; i < lines.length; i++) if (terms.some((t) => low[i].includes(t))) hits.push(i);
  const clipLine = (l) => (l.length > 400 ? `${l.slice(0, 400)} …` : l);
  if (!hits.length) {
    // 맞는 줄이 없으면 앞에서부터 줄 단위로
    const out = [];
    let used = 0;
    for (const l of lines) {
      const c = clipLine(l);
      if (used + c.length + 1 > max - 30) break;
      out.push(c);
      used += c.length + 1;
    }
    return { text: `${out.join('\n')}\n… (뒤 ${lines.length - out.length}줄 생략)`, partial: true };
  }
  // 낱말이 든 줄마다 앞 몇 줄·뒤 여러 줄(함수 몸통은 선언 뒤에 오므로) → 겹치면 합치고, 예산 안에서 앞에서부터 담는다
  const spans = [];
  for (const i of hits) {
    const a = Math.max(0, i - before), b = Math.min(lines.length - 1, i + after);
    const last = spans.at(-1);
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  const out = [];
  let used = 0, prevEnd = -1, cut = false;
  for (const [a, b] of spans) {
    const head = a > prevEnd + 1 ? `… (${prevEnd + 2}~${a}줄 생략)` : '';
    const body = [];
    let size = head.length + 1;
    for (let i = a; i <= b; i++) {
      const c = clipLine(lines[i]);
      if (used + size + c.length + 1 > max - 40) { cut = true; break; }
      body.push(c);
      size += c.length + 1;
    }
    if (!body.length) { cut = true; break; }
    if (head) out.push(head);
    out.push(...body);
    used += size;
    prevEnd = a + body.length - 1;
    if (cut) break;
  }
  if (prevEnd < lines.length - 1) out.push(`… (${prevEnd + 2}줄부터 생략)`);
  return { text: out.join('\n'), partial: true };
}

/**
 * 대화에 실을 칸 코드 고르기.
 * @param regions  [{ id, title, summary, screen, html, css, js }] (잎 칸 모두)
 * @param inspected 미리보기에서 고른 칸 id
 * @param focus    🗺 기능 지도에서 누른 칸 id 들
 * @param screenId 지금 보고 있는 화면 id
 * @returns [{ id, title, why: 'picked'|'focus'|'match'|'screen', html, css, js, partial }]  (앞의 것이 더 중요)
 */
export function pickChatCode({ question = '', regions = [], inspected = '', focus = [], screenId = '', max = 3 } = {}) {
  const terms = chatTerms(question);
  const focusSet = new Set(focus || []);
  const scored = [];
  for (const r of regions) {
    if (!r?.id) continue;
    const js = String(r.js || '').toLowerCase(), html = String(r.html || '').toLowerCase();
    if (!js.trim() && !html.trim() && !(r.css || '').trim()) continue; // 아직 만들지 않은 칸
    const name = `${r.id} ${r.title || ''} ${r.summary || ''}`.toLowerCase();
    // 점수: 질문 낱말을 여러 개 가진 칸이 먼저 (한 낱말이 화면 글에 여러 번 나오는 칸이 계산 코드가 있는 칸을 밀어내지 않게).
    // 스크립트에 있으면 크게, 화면 글에만 있으면 작게, 같은 낱말이 되풀이되는 것은 조금만
    let score = 0;
    for (const t of terms) {
      const inName = name.includes(t), nJs = count(js, t, 3), inHtml = html.includes(t);
      score += (inName ? 4 : 0) + (nJs ? 3 + nJs : 0) + (inHtml ? 1 : 0) + (inName || nJs || inHtml ? 3 : 0);
    }
    const why = r.id === inspected ? 'picked' : focusSet.has(r.id) ? 'focus' : score > 0 ? 'match' : '';
    if (!why) continue;
    scored.push({ r, why, score: score + (why === 'picked' ? 1000 : why === 'focus' ? 500 : 0) });
  }
  scored.sort((a, b) => b.score - a.score);
  let chosen = scored.slice(0, max);
  // 코드를 보여 달라는데 어느 칸인지 알 수 없으면: 지금 보고 있는 화면의 칸(코드가 많은 것부터 2개까지)
  if (!chosen.length && asksForCode(question)) {
    chosen = regions
      .filter((r) => r?.id && (!screenId || !r.screen || r.screen === screenId) && String(r.js || r.html || '').trim())
      .sort((a, b) => String(b.js || '').length - String(a.js || '').length)
      .slice(0, 2)
      .map((r) => ({ r, why: 'screen', score: 0 }));
  }
  return chosen.map(({ r, why }, i) => {
    const main = i === 0;
    // 첫 칸은 넉넉히, 나머지는 스크립트 위주로. 대화 맥락 예산(기본 14,000자)의 절반쯤을 넘지 않게: 첫 칸 6,000자 + 나머지 칸마다 2,200자
    // (하네스가 예산을 넘으면 한 번 더 줄인다 — 첫 칸은 지난 대화 다음으로 늦게, 나머지 칸은 먼저)
    const js = excerptAround(r.js, terms, main ? 4000 : 1800);
    const html = excerptAround(r.html, terms, main ? 1200 : 400, { before: 2, after: 8 });
    const css = main && why === 'picked' ? excerptAround(r.css, terms, 800, { before: 1, after: 6 }) : { text: '', partial: Boolean(String(r.css || '').trim()) };
    return { id: r.id, title: r.title || '', why, html: html.text, css: css.text, js: js.text, partial: js.partial || html.partial || css.partial };
  });
}
