// 약한 AI 가 흔히 망가뜨리는 JSON 답을 너그럽게 읽는다.
//   - 앞뒤 설명글, ```json 울타리
//   - 설명글 속 다른 괄호 ("[참고] …", "{영역}") 때문에 indexOf/lastIndexOf 로 자르면 깨지는 것
//   - 끝 쉼표, “ ” 따옴표, 줄 주석(// …)
//   - 길이 제한으로 끝이 잘린 답 (열린 괄호를 닫고, 덜 쓴 마지막 항목은 버린다)
// looseJson(text, 'object' | 'array' | 'any') → 값 또는 null

const OPEN = { '{': '}', '[': ']' };

// start 위치의 괄호와 짝이 맞는 끝까지 (문자열 안 괄호는 건너뜀). 끝까지 못 닫으면 { closed: false, stack, inStr }
function scan(src, start) {
  const stack = [];
  let inStr = false;
  let esc = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c);
    else if (c === '}' || c === ']') {
      if (!stack.length || OPEN[stack.at(-1)] !== c) return null;
      stack.pop();
      if (!stack.length) return { text: src.slice(start, i + 1), closed: true };
    }
  }
  return { text: src.slice(start), closed: false, stack, inStr };
}

function repair(s) {
  return s
    .replace(/[“”]/g, '"')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/,\s*([}\]])/g, '$1');
}

function tryParse(s) {
  try { return { ok: true, value: JSON.parse(s) }; } catch {}
  try { return { ok: true, value: JSON.parse(repair(s)) }; } catch {}
  return { ok: false };
}

// 끝이 잘린 JSON: 마지막으로 끝난 값 뒤까지만 남기고 열린 괄호를 닫는다
function closeTruncated(text) {
  let s = text;
  for (let guard = 0; guard < 200 && s.length > 1; guard++) {
    const r = scan(s, 0);
    if (!r) return null;
    if (r.closed) return tryParse(r.text).ok ? r.text : null;
    const body = r.inStr ? s.slice(0, s.lastIndexOf('"')) : s;
    const cut = body.lastIndexOf(',');
    const head = cut > 0 ? body.slice(0, cut) : body;
    const rr = scan(head, 0);
    if (rr && !rr.closed) {
      const closed = head + rr.stack.slice().reverse().map((c) => OPEN[c]).join('');
      if (tryParse(closed).ok) return closed;
    }
    if (cut <= 0) return null;
    s = body.slice(0, cut);
  }
  return null;
}

export function looseJson(text, kind = 'any') {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  const want = (v) => (kind === 'any' ? v !== null && typeof v === 'object' : kind === 'array' ? Array.isArray(v) : Boolean(v) && typeof v === 'object' && !Array.isArray(v));
  // 0) 답 전체가 그대로 JSON 이면 그것을 쓴다. 지시 글(문자열 값) 안에 ```js 코드 울타리가 들어 있어도
  //    그 울타리를 "JSON 이 든 울타리"로 잘못 보지 않게 가장 먼저 본다.
  //    (앱 5개 시뮬 2026-12-18: 코드 블록이 든 계획 답에서 울타리 사이 조각만 읽어 { "target": … } 하나가 계획이 되고,
  //     단계가 빈 "(변경할 세부 단계가 비어 있습니다)" 카드가 떴다. 다시 보내도 같았다)
  const all = tryParse(raw.trim());
  if (all.ok && want(all.value)) return all.value;
  // 울타리는 줄 맨 앞에서 열고 닫는 것만 (문자열 값 가운데의 ``` 는 울타리가 아니다)
  const sources = [...raw.matchAll(/^[ \t]*```(?:json|JSON)?[^\n]*\n([\s\S]*?)^[ \t]*```/gm)].map((m) => m[1]);
  sources.push(raw);
  const firstChars = kind === 'array' ? ['['] : kind === 'object' ? ['{'] : ['{', '['];
  for (const src of sources) {
    // 1) 처음부터 끝까지 그대로
    const whole = tryParse(src.trim());
    if (whole.ok && want(whole.value)) return whole.value;
    // 2) 괄호 짝을 맞춰 하나씩 (바깥 것부터: 맞으면 그 안은 보지 않는다)
    for (let i = 0; i < src.length; i++) {
      if (!firstChars.includes(src[i])) continue;
      const r = scan(src, i);
      if (!r) continue;
      if (r.closed) {
        const t = tryParse(r.text);
        if (t.ok && want(t.value)) return t.value;
        if (t.ok) i += r.text.length - 1;
        continue;
      }
      // 3) 끝이 잘림: 열린 괄호를 닫아 본다
      const fixed = closeTruncated(r.text);
      if (fixed) {
        const t = tryParse(fixed);
        if (t.ok && want(t.value)) return t.value;
      }
    }
  }
  return null;
}
