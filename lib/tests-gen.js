// ✅ 점검 2단계: AI 에게 "써 보는 순서"(동작 시험)를 만들게 할 때 넣는 칸 코드와, 받은 순서의 검사.
//
// 왜 따로 두나 (2026-12-22 초보 교사 흐름 검증): 칸이 22개인 앱에서 칸마다 HTML 1,200자·스크립트 800자로 똑같이 잘라 넣었더니
// 프롬프트에 "… 아래 N줄 생략"이 17곳 생겼고, AI 가 보이지 않는 부분의 단추 이름·결과 글("2 cm" — 앱은 "2.00 cm")을 짐작해
// 틀린 시험을 만들었다. 점검은 그 시험이 실패하자 멀쩡한 칸을 고쳤다(3번 중 3번).
//  - 글자 예산을 칸마다 똑같이 나누지 않고, 작은 칸은 통째로 넣고 큰 칸만 줄인다 (HTML 은 선택자의 근거라 먼저 채움)
//  - 줄인 칸은 이름을 알려 주고 "보이지 않는 부분은 짐작하지 말라"는 규칙을 붙인다
//  - 받은 순서가 앱 어디에도 없는 #id 를 찾으면 한 번 다시 묻고, 그래도 남으면 그 순서는 뺀다
import { clipCode } from './ai.js';

// 스크립트에서 시험 순서를 만드는 데 필요 없는 줄(주석만 있는 줄·빈 줄)을 뺀다 → 같은 예산에 코드가 더 들어감
export function stripJsNoise(js) {
  return String(js ?? '').split('\n').filter((l) => l.trim() && !/^\s*\/\//.test(l)).join('\n');
}

// 글자 예산 나누기(물 채우기): 예산보다 작은 것은 통째로, 큰 것들만 남은 예산을 똑같이 나눠 갖는다
export function shareBudget(sizes, total) {
  const out = sizes.map(() => 0);
  let left = Math.max(0, total);
  let open = sizes.map((_, i) => i).sort((a, b) => sizes[a] - sizes[b]);
  while (open.length) {
    const each = Math.floor(left / open.length);
    const i = open[0];
    if (sizes[i] <= each) {
      out[i] = sizes[i];
      left -= sizes[i];
      open = open.slice(1);
    } else {
      for (const k of open) out[k] = each;
      break;
    }
  }
  return out;
}

// 칸 목록 → 프롬프트에 넣을 칸 코드 글과, 줄여 넣은 칸 이름
//  items: [{ id, title, tag(화면 이름표), html, js }]
export function regionCodeSections(items, { total = 60000, htmlShare = 0.45 } = {}) {
  const list = items.map((it) => ({ ...it, html: String(it.html || '').trim(), js: stripJsNoise(it.js) }));
  const htmlNeed = list.reduce((n, it) => n + it.html.length, 0);
  // HTML 이 다 들어가면 남는 예산은 스크립트에. 안 들어가면 정한 몫만큼만
  const htmlTotal = Math.min(htmlNeed, Math.max(Math.round(total * htmlShare), total - list.reduce((n, it) => n + it.js.length, 0)));
  const htmlMax = shareBudget(list.map((it) => it.html.length), htmlTotal);
  const jsMax = shareBudget(list.map((it) => it.js.length), Math.max(0, total - htmlTotal));
  const clipped = [];
  const sections = list.map((it, i) => {
    // 너무 조금 남으면 넣지 않느니만 못하다(끊긴 줄을 보고 짐작함): 적어도 300자는 준다
    const h = clipCode(it.html, Math.max(300, htmlMax[i]), 'html');
    const j = clipCode(it.js, Math.max(300, jsMax[i]));
    const cut = h.length < it.html.length || j.length < it.js.length;
    if (cut) clipped.push(it.id);
    return `## 영역 ${it.id} (${it.title || ''})${it.tag || ''}${cut ? ' ✂ 코드 일부만 실음' : ''}\n\`\`\`html\n${h}\n\`\`\`\n\`\`\`js\n${j}\n\`\`\``;
  });
  return { sections, clipped };
}

// 짐작을 막는 규칙 (프롬프트의 "중요 규칙"에 덧붙임). clipped: 줄여 넣은 칸 id 들
export function noGuessRules(clipped = []) {
  return [
    '- 위에 실린 HTML·JS 에서 직접 확인되는 것만 검증하세요. 단추·창·칸의 이름(선택자)이나 결과로 나올 글을 짐작해서 쓰지 마세요.',
    '- 숫자와 단위는 표기까지 맞아야 통과합니다(2 / 2.0 / 2.00 cm 는 서로 다름). 그 표기를 만드는 코드(toFixed, 유효숫자 함수 등)가 보일 때만 그 결과 그대로 기대하고, 보이지 않으면 expectText 로 숫자를 단정하지 말고 expectVisible 로 결과가 나타나는지만 확인하세요.',
    '- 지우기 확인처럼 브라우저 기본 확인 창(confirm)은 점검 브라우저가 저절로 "확인"을 누릅니다. 확인 창을 누르는 단계를 넣지 마세요. 앱이 직접 그린 확인 창은 그 창의 선택자가 위 HTML·JS 에 보일 때만 누르세요.',
    '- 고르기 상자(<select>)는 "select" 로 value 에 고를 보기의 글(화면에 보이는 글)을 적어 고릅니다. 위 HTML·JS 에 보이는 보기만 고르세요.',
    ...(clipped.length ? [`- ✂ 표시가 붙은 영역(${clipped.join(', ')})은 코드가 길어 일부만 실었습니다("… 아래 N줄 생략" 뒤는 보이지 않음). 이 영역들은 보이는 부분으로 확인되는 것만 검증하고, 보이지 않는 동작의 결과는 expectVisible 까지만 쓰세요.`] : []),
  ].join('\n');
}

const idsOf = (sel) => [...String(sel || '').matchAll(/#([A-Za-z_][\w-]*)/g)].map((m) => m[1]);

// 앱 어디에도 없는 #id 를 찾는 순서 → [{ name, ids:[없는 id] }]
//  corpus: 앱의 모든 HTML·JS 글.
//  스크립트가 번호를 붙여 만드는 id(#row-0, #cell-2-1, 'quiz-q' + n + '-o' → #quiz-q1-o)는 통째로는 코드에 없다.
//  → 번호로 끊은 글 조각이 코드에 있으면 있는 것으로 본다. 번호 앞 조각이 너무 짧아 가릴 수 없으면 탓하지 않는다
//  (없는 것을 있다고 넘기면 눌러 볼 때 드러나지만, 있는 것을 없다고 하면 멀쩡한 순서를 고치게 하거나 빼 버린다 — 2026-12-23 ○× 문제)
export function guessedSelectors(tests, corpus) {
  const text = String(corpus || '');
  const known = new Map();
  const has = (id) => {
    if (known.has(id)) return known.get(id);
    let ok = text.includes(id);
    if (!ok && /\d/.test(id)) {
      const [head, ...rest] = id.split(/\d+/);
      const core = (p) => p.replace(/^[-_]+|[-_]+$/g, '');
      ok = head.length < 3 || (text.includes(head) && rest.every((p) => core(p).length < 3 || text.includes(core(p))));
    }
    known.set(id, ok);
    return ok;
  };
  const out = [];
  for (const t of tests || []) {
    const bad = [...new Set((t.steps || []).flatMap((s) => idsOf(s.selector)).filter((id) => !has(id)))];
    if (bad.length) out.push({ name: t.name, ids: bad });
  }
  return out;
}

// 다시 물을 때 붙일 글
export function guessRepairNote(bad) {
  return `# 앞 응답의 문제 (하네스 검사 결과)\n아래 순서는 앱의 HTML·JS 어디에도 없는 요소를 찾습니다(짐작한 선택자). 실제로 있는 선택자로 바꾸거나, 확인할 수 없으면 그 단계나 순서를 빼세요:\n${bad.slice(0, 12).map((b) => `- "${b.name}": ${b.ids.map((id) => `#${id}`).join(', ')}`).join('\n')}\n\n고친 전체 JSON 배열만 다시 출력하세요.`;
}
