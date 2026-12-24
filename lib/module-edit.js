// 🧩 제작기 AI 가 모듈(스킬) 자체를 이 프로젝트에 맞게 고친다.
// 모듈 코드는 크므로(수십 KB) 통째로 다시 쓰게 하지 않고 "찾아 바꾸기" 목록만 받는다.
// 하네스: 찾을 글이 정확히 한 번 있는지 · JS 문법 · 모듈이 약속한 사용법(app.<이름>.<함수>)이 그대로 있는지 ·
//         같은 모듈이 두 번 붙지 않게 하는 첫 줄 가드 · 새 바깥 주소 · 비밀값 → 틀리면 문제를 알려 한 번 다시 묻는다.
// 고친 결과는 projects/<이름>/module-overrides/<id>.js·css 에 저장되고, 원래 모듈은 그대로 둔다(되돌리기 = 파일 지우기).
import { extractJson, maskSecrets } from './chat-harness.js';
import { clipText } from '../public/clip-text.js';

export const MODULE_EDIT_SYSTEM = `당신은 웹앱제작기의 모듈 개발자입니다. 앱에 끼워 넣는 모듈(즉시 실행 함수로 window.__ideApp 에 기능을 붙이는 코드)을 사용자 요청대로 고칩니다.
- 코드를 통째로 다시 쓰지 말고, 바꿀 곳만 "찾아 바꾸기" 목록으로 주세요. find 는 지금 코드에 정확히 한 번 나오는 글(공백·줄바꿈까지 그대로, 2~8줄 정도)이어야 합니다.
- 다른 영역이 쓰고 있는 사용법(app.<이름>.<함수> 이름·인자·이벤트 이름)은 바꾸거나 지우지 마세요. 새 옵션은 기본값을 두어 예전 호출도 그대로 동작하게 하세요.
- 첫 부분의 "이미 붙었으면 다시 붙이지 않기" 줄(if (A.<이름>) return;)은 그대로 두세요.
- 새 바깥 주소(인터넷)로 자료를 보내는 코드, API 키·비밀번호는 넣지 마세요.
- 화면 글은 쉬운 우리말로.
- 요청대로 이미 되어 있거나 이 모듈에서 고칠 곳이 없으면 억지로 고치지 말고 "edits": [] 와 "unchanged": true 를 주고, summary 에 까닭(어디가 이미 그렇게 되어 있는지, 또는 어느 칸에서 고쳐야 하는지)을 쓰세요.
- summary 는 선생님이 읽습니다: 화면에서 무엇이 달라지는지 한두 문장, 쉬운 말로. 옵션·함수 이름 같은 코드 낱말은 쓰지 마세요.
- 새 옵션을 더해 영역이 그 옵션을 넘겨야 달라지면, 영역이 부를 방법을 "use" 에 한 줄로 쓰세요 (예: app.lab.bars(el, { …, keepOutliers: true })). 모듈만 고쳐도 화면이 달라지면 "use" 는 빈 글.
반드시 JSON 하나만 출력하세요:
{ "summary": "무엇이 달라지는지 한두 문장(쉬운 말)", "use": "영역이 새 옵션을 켜는 방법 (없으면 빈 글)", "edits": [ { "file": "js" | "css", "find": "지금 코드에 있는 글", "replace": "바꿀 글" } ], "unchanged": false }`;

const NS = { aiChat: 'ai', bluetooth: 'ble', labGraph: 'lab', cameraPulse: 'pulse', phoneMotion: 'motion', micSound: 'sound', lightMeter: 'light', classBoard: 'board', studyCards: 'cards', mathLab: 'math', speechPractice: 'speak', textWork: 'text', socialMap: 'geo', musicBox: 'music', artStudio: 'art', codeLab: 'code', timer: 'timer', qr: 'qr', groups: 'groups', grades: 'grades', sheets: 'sheets', roster: 'roster', formScan: 'form', backup: 'backup' };

// 모듈 사용법(guide)에 적힌 app.<이름>.<함수> → 고친 뒤에도 남아 있어야 할 함수 이름들
export function promisedApi(id, guide = '') {
  const ns = NS[id];
  if (!ns) return [];
  const re = new RegExp(`app\\.${ns}\\.([a-zA-Z_][a-zA-Z0-9_]*)`, 'g');
  return [...new Set([...String(guide).matchAll(re)].map((m) => m[1]))];
}

export function buildModuleEditPrompt({ id, title, request, js, css, guide, usedIn = [] }) {
  return `# 고칠 모듈: ${title} (id: ${id})
# 사용자 요청
${clipText(String(request).trim(), 3000)}

# 이 모듈의 사용법 (영역 코드가 이렇게 부르고 있음 — 바꾸지 말 것)
${clipText(String(guide || ''), 9000)}
${usedIn.length ? `\n# 이 모듈을 쓰는 영역: ${usedIn.join(', ')}\n` : ''}
# 지금 JS (runtime)
\`\`\`js
${js}
\`\`\`

# 지금 CSS
\`\`\`css
${css || '/* (없음) */'}
\`\`\`

(위 형식의 JSON 하나만 출력하세요)`;
}

const hosts = (t) => new Set([...String(t).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase()));

// raw: AI 응답 원문 → { ok, js, css, summary, checks, repair }
export function checkModuleEdit(raw, { id, js, css, guide, syntaxCheck }) {
  const checks = [];
  const repair = [];
  const mark = (cid, label, status, note = '') => checks.push({ id: cid, label, status, ...(note ? { note } : {}) });
  const got = extractJson(raw)?.value;
  if (!got || typeof got !== 'object' || !Array.isArray(got.edits)) {
    mark('format', '응답 형식', 'fail', 'edits 목록이 있는 JSON 이 아님');
    repair.push('응답이 { "summary", "edits": [...] } 모양의 JSON 이 아니었습니다');
    return { ok: false, js, css, summary: '', checks, repair };
  }
  mark('format', '응답 형식', 'ok');
  const edits = got.edits.slice(0, 20);
  const summary = String(got.summary || '').trim().slice(0, 300);
  const use = typeof got.use === 'string' ? got.use.trim().slice(0, 300) : '';
  // "고칠 곳이 없어요"도 답이다: 억지로 고칠 곳을 지어내게 하지 않는다 (센서 실험 수업 시뮬레이션 2026-12-15)
  if (!edits.length && got.unchanged === true && summary) {
    mark('edits', '바꿀 곳', 'ok', '고칠 곳 없음 — 이미 요청대로');
    return { ok: true, unchanged: true, js, css, summary, checks, repair };
  }
  if (!edits.length) {
    mark('edits', '바꿀 곳', 'fail', '바꿀 곳이 없음');
    repair.push('"edits" 가 비어 있었습니다. 요청대로 바꿀 곳을 주거나, 정말 고칠 곳이 없으면 "unchanged": true 와 summary 에 까닭을 주세요');
  }
  let nextJs = js;
  let nextCss = css || '';
  const bad = [];
  for (const [i, e] of edits.entries()) {
    const file = e?.file === 'css' ? 'css' : 'js';
    const find = String(e?.find ?? '');
    const replace = String(e?.replace ?? '');
    const cur = file === 'css' ? nextCss : nextJs;
    if (!find) {
      // CSS 는 끝에 덧붙이기를 허용 (find 가 비면 덧붙임)
      if (file === 'css' && replace.trim()) { nextCss = `${nextCss}\n${replace}`; continue; }
      bad.push(`${i + 1}번: find 가 비어 있음`);
      continue;
    }
    const n = cur.split(find).length - 1;
    if (n !== 1) { bad.push(`${i + 1}번(${file}): 찾을 글이 ${n === 0 ? '없음' : `${n}번 나옴`} — "${find.slice(0, 60).replace(/\n/g, '⏎')}"`); continue; }
    if (file === 'css') nextCss = cur.replace(find, () => replace);
    else nextJs = cur.replace(find, () => replace);
  }
  if (bad.length) {
    mark('apply', '찾아 바꾸기', 'fail', bad.join(' / '));
    repair.push(`찾아 바꾸기가 맞지 않았습니다: ${bad.join(' / ')}. find 는 지금 코드에 정확히 한 번 있는 글을 그대로 복사하세요`);
  } else if (edits.length) mark('apply', '찾아 바꾸기', 'ok', `${edits.length}곳`);

  if (nextJs !== js && typeof syntaxCheck === 'function') {
    const err = syntaxCheck(nextJs);
    if (err) { mark('syntax', 'JS 문법', 'fail', err); repair.push(`고친 JS 에 문법 오류가 있습니다: ${err}`); }
    else mark('syntax', 'JS 문법', 'ok');
  }
  const ns = NS[id];
  if (ns && new RegExp(`if \\(A\\.${ns}\\) return;`).test(js) && !new RegExp(`if \\(A\\.${ns}\\) return;`).test(nextJs)) {
    mark('guard', '두 번 붙지 않게', 'fail', `if (A.${ns}) return; 줄이 사라짐`);
    repair.push(`첫 부분의 if (A.${ns}) return; 줄을 지우면 안 됩니다`);
  }
  const lost = promisedApi(id, guide).filter((fn) => new RegExp(`\\b${fn}\\b`).test(js) && !new RegExp(`\\b${fn}\\b`).test(nextJs));
  if (lost.length) {
    mark('api', '사용법 유지', 'fail', `사라진 함수: ${lost.join(', ')}`);
    repair.push(`영역이 쓰는 함수(${lost.join(', ')})가 사라졌습니다. 이름을 그대로 두세요`);
  } else mark('api', '사용법 유지', 'ok');
  const before = hosts(`${js}\n${css}`);
  const added = [...hosts(`${nextJs}\n${nextCss}`)].filter((h) => !before.has(h));
  if (added.length) {
    mark('network', '바깥 주소', 'fail', `새 주소: ${added.join(', ')}`);
    repair.push(`새 바깥 주소(${added.join(', ')})를 넣으면 안 됩니다`);
  } else mark('network', '바깥 주소', 'ok');
  const m1 = maskSecrets(nextJs);
  const m2 = maskSecrets(nextCss);
  if (m1.count + m2.count) { nextJs = m1.text; nextCss = m2.text; mark('secret', '비밀값', 'fixed', `${m1.count + m2.count}개 [숨김]`); }
  else mark('secret', '비밀값', 'ok');
  const changed = nextJs !== js || nextCss !== (css || '');
  if (!changed && !repair.length) { mark('changed', '바뀐 것', 'fail', '바뀐 글이 없음'); repair.push('바뀐 것이 없었습니다'); }
  return { ok: !repair.length, js: nextJs, css: nextCss, summary, use, checks, repair };
}

// AI 한 번(+ 다시 묻기 한 번)으로 고치기. call({ system, prompt, attempt }) → 원문
export async function runModuleEdit({ id, title, request, js, css, guide, usedIn, call, syntaxCheck, repairs = 1 }) {
  const base = buildModuleEditPrompt({ id, title, request, js, css, guide, usedIn });
  let prompt = base;
  let out = null;
  let attempts = 0;
  for (let attempt = 0; attempt <= repairs; attempt++) {
    attempts++;
    const raw = await call({ system: MODULE_EDIT_SYSTEM, prompt, attempt });
    out = checkModuleEdit(raw, { id, js, css, guide, syntaxCheck });
    if (out.ok) break;
    prompt = `${base}\n\n# 앞 응답의 문제 (하네스 검사 결과)\n${out.repair.map((p) => `- ${p}`).join('\n')}\n\n# 앞 응답 (앞부분)\n${String(raw || '').slice(0, 2000)}\n\n문제를 고친 JSON 하나만 다시 출력하세요.`;
  }
  return { ...out, attempts };
}
