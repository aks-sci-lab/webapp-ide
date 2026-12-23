// 💬 대화로 고치기·만들기 흐름에서 쓰는 순수 함수 (브라우저·시험 공용, 화면을 건드리지 않음)
//  - 만드는 중 진행 목록: 끝난 단계 ✓ · 지금 단계 · 남은 단계 ○
//  - 만들다가 멈춘 앱 알아보기
//  - 계획 카드: 왜 묻는지 · 묻지 않고 실행해도 되는지 · 카드 상태(실행함·취소함·지난 계획)
//  - 고친 뒤 점검 한 줄

// ───────────── AI 답 글 ─────────────
// AI 가 답에 넣은 굵게 표시(**글**)를 굵은 글로 보여 준다 (예전에는 "**↩ 되돌리기**로 되살릴 수 있어요"처럼 별표가 그대로 보였다).
// 그 밖의 글자는 모두 글자 그대로 (꺾쇠 등은 풀어 쓴 글자로 바꿔 화면에 코드로 들어가지 않게)
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function answerHtml(text) {
  return escHtml(text).replace(/\*\*([^*\n]{1,80}?)\*\*/g, '<b>$1</b>');
}

// ───────────── 만드는 중 진행 목록 ─────────────
export function buildStages({ quality = false, polishing = false } = {}) {
  return ['요청서 저장', quality ? '설계서·화면 설계' : '화면 설계', '화면 배치', '화면마다 만들기', '자동 점검·고치기', ...(quality || polishing ? ['앱 전체 보며 다듬기'] : [])];
}

// 진행 글 → 몇 번째 단계인지 (모르는 글이면 -1: 앞 단계를 그대로 둔다)
export function buildStageIndex(label) {
  const s = String(label || '');
  // "3/4 제작 중 · 안전 점검" 처럼 칸 이름이 뒤에 붙은 글은 칸 만들기 단계다. 칸 이름(안전 점검·다듬기 연습…)으로 단계를 정하면
  // 칸이 13개 남았는데 진행판이 "✓ 만들기 ● 점검"으로 넘어가 다시 돌아오지 않았다 (2026-12-21 심박 실험 앱 시뮬)
  if (/^\s*(\d\/\d\s*)?제작 중/.test(s)) return 3;
  if (/다듬|살펴보는/.test(s)) return 5;
  if (/점검|검증|시나리오|수정 중|\d단계|써 보|눌러 보|빠르게 보는|안 되는 곳/.test(s)) return 4;
  if (/제작|만드는|만들기|구현|이어서/.test(s)) return 3;
  if (/배치|반영|분배|백업|나누는/.test(s)) return 2;
  if (/설계|추천|레이아웃/.test(s)) return 1;
  if (/저장|준비/.test(s)) return 0;
  return -1;
}

// 목록 한 벌: 단계는 뒤로 가지 않는다 (점검 단계에서 처음 상태처럼 보이던 것 막기). prevAt 은 지난번에 돌려준 at
export function buildStageList({ label = '', prevAt = 0, quality = false, polishing = false, current = 0, total = 0 } = {}) {
  const stages = buildStages({ quality, polishing });
  const at = Math.min(stages.length - 1, Math.max(Number(prevAt) || 0, buildStageIndex(label)));
  const items = stages.map((text, i) => ({
    text: i === 3 && total > 0 && at === 3 ? `${text} · 칸 ${Math.min(current, total)}/${total}` : text,
    state: i < at ? 'done' : i === at ? 'on' : 'todo',
  }));
  return { at, items };
}

// ───────────── 만들다가 멈춘 앱 ─────────────
// wf: /api/workflow 가 준 것 · leafIds: 내용이 들어갈 칸 · built: 코드가 있는 칸 · marker: 이 기기에 남긴 "만드는 중" 표시
// 돌려주는 것: null(멈춘 것 없음) 또는 { total, built, left, stage: 'regions'|'check', text }
export function interruptedBuild({ wf = {}, leafIds = [], built = [], marker = null } = {}) {
  const leaves = [...new Set(leafIds)];
  if (!leaves.length || !String(wf?.workload || '').trim()) return null;
  const has = new Set(built);
  const planned = (wf.distributed || []).map((d) => d.region).filter((id) => leaves.includes(id));
  // 할 일을 나눈 칸이 있으면 그 칸만, 아직 나누기 전(배치만 끝남)에 멈췄으면 모든 칸
  const want = planned.length ? planned : (marker ? leaves : []);
  const left = want.filter((id) => !has.has(id));
  if (left.length) {
    const total = want.length;
    const done = total - left.length;
    return {
      total, built: done, left, stage: 'regions',
      text: done ? `${total}칸 가운데 ${done}칸을 만들었어요.` : `${total}칸을 만들기 전에 멈췄어요.`,
      keep: done ? '만든 칸은 그대로 있어요. 처음부터 다시 하지 않고 남은 칸만 이어서 만들 수 있어요.' : '화면 배치까지는 끝났어요. 여기서부터 이어서 칸을 만들 수 있어요.',
    };
  }
  if (marker && marker.stage !== 'done') {
    return { total: want.length || leaves.length, built: want.length || leaves.length, left: [], stage: 'check', text: '칸은 모두 만들었고, 잘 되는지 점검하다가 멈췄어요.', keep: '만든 칸은 그대로 있어요. 이어서 하면 점검부터 다시 해요.' };
  }
  return null;
}

// AI·서버와 이어진 줄이 끊긴 오류인지 (이럴 때는 "이어서 만들기"를 안내한다)
export function isConnectionError(message) {
  return /failed to fetch|networkerror|network error|load failed|econnre|socket hang up|fetch failed|연결이 끊|연결할 수 없|연결하지 못|연결되어 있지|응답이 끝나지 않/i.test(String(message || ''));
}

// 만든 앱이 스스로 화면을 오가는 탭을 가졌는지: 모든 화면에 다른 화면으로 가는 칸이 있어야 한다
// (그럴 때만 제작기의 "화면:" 줄을 숨겨도 길을 잃지 않는다). screenCodes: 화면마다 그 화면 칸들의 스크립트 글
export function appHasOwnTabs(screenCodes = []) {
  return screenCodes.length > 1 && screenCodes.every((list) => (list || []).some((js) => /\bnavigate\s*\(/.test(String(js || ''))));
}

// ───────────── 계획 카드 ─────────────
const on = (list) => (list || []).filter((x) => x && x.enabled !== false && x.valid !== false);

// 묻지 않고 실행하면 안 되는 계획이면 이유(쉬운 말), 괜찮으면 ''
export function planAskReason(plan) {
  if (!plan) return '';
  const del = [...on(plan.deleteRegions), ...on(plan.removeRegions)];
  if (del.length) return `칸 ${del.length}개를 지우는 계획이라`;
  // 칸에게 주는 지시 글 속의 낱말("모두 지우기" 버튼 이름 등)로는 판단하지 않는다 (새 화면 계획이 "지우는 계획"으로 잘못 나옴).
  // 사용자의 요청 말 자체가 지우기·초기화일 때만 한 번 더 묻는다
  if (/(지워|지우|삭제해|없애|초기화|비워)\s*(줘|주세요|라|요|$)/.test(String(plan.request || ''))) return '무언가를 지우는 요청이라';
  return '';
}

// 계획에 든 일의 수 (칸 고치기 + 칸 만들기·지우기·옮기기·배치)
export function planWorkCount(plan) {
  if (!plan) return 0;
  return on(plan.steps).length + (plan.newRegions || []).filter((n) => n && n.enabled !== false).length + on(plan.deleteRegions).length + on(plan.removeRegions).length + on(plan.featureMoves).length + (plan.layout?.enabled && plan.layout.valid ? 1 : 0);
}

// 계획 카드 첫 줄: 왜 바로 하지 않고 묻는지
// 대화 AI 가 "⚡ 바로 할게요"라고 답한 일이 계획으로 왔을 때 다시 묻지 않아도 되는가:
// 이미 있는 칸 하나만 고치는 계획일 때만 (여러 칸·새 칸·지우기·옮기기·배치는 그대로 계획을 먼저 보여 준다)
// (2026-12-15 앱 5개 시뮬: 고칠 칸이 하나뿐인데도 "바로 할게요" 10초 뒤에 계획 확인을 또 물었다)
export function nowRunsPlan(plan) {
  if (!plan || planAskReason(plan)) return false;
  return on(plan.steps).length === 1 && planWorkCount(plan) === 1;
}

export function planWhyLine(plan, { autoRun = false, now = false } = {}) {
  const reason = planAskReason(plan);
  if ((autoRun || now) && reason) return `🙋 ${reason} 실행하기 전에 한 번 여쭤봐요. (지우는 일은 늘 먼저 묻습니다)`;
  if (now && !autoRun && nowRunsPlan(plan)) return '⚡ 말씀하신 대로 바로 고쳐요 (고칠 칸이 하나라 다시 묻지 않아요).';
  if (autoRun) return '⚡ "묻지 않고 바로 실행"을 켜 두셔서 바로 실행해요. (끄려면 대화칸 위의 "⚡ 바로 실행 켜짐"을 눌러 주세요)';
  if (reason) return `🙋 ${reason} 먼저 계획을 보여 드려요. 한 칸만 고칠 때는 묻지 않고 바로 고칩니다.`;
  if (planWorkCount(plan) <= 1) return '🙋 새로 만들 것이 있거나 어디를 고칠지 정해야 해서 먼저 계획을 보여 드려요. 고칠 칸이 분명할 때는 묻지 않고 바로 고칩니다.';
  return '🙋 여러 칸을 함께 고쳐야 해서 먼저 계획을 보여 드려요. 한 칸만 고칠 때는 묻지 않고 바로 고칩니다.';
}

// 카드에 든 선택지에서 계획 번호 찾기 (없으면 '')
export function planUidOf(options) {
  return (options || []).find((o) => o?.action === 'run-plan')?.planUid || '';
}

// 계획 카드 상태. done: { [uid]: 'ran'|'cancelled'|'running'|'left'|'resumed' } · current: 지금 기다리는 계획 { uid, ran } · latestUid: 대화에서 가장 아래 계획
// 돌려주는 것: 'open'(누를 수 있음) | 'running' | 'ran' | 'cancelled' | 'old'(지난 계획·다시 켠 뒤 사라진 계획)
//   | 'cut'(실행하다가 창·제작기가 닫혀 도중에 멈춤) | 'left'(멈춘 채 그대로 두기로 함) | 'resumed'(남은 곳을 이어서 고침)
//   | 'stopped'(⏹ 그만 고치기를 눌러 멈춤 — 남은 곳 이어서 고치기 단추가 붙는다)
// 'running' 으로 적힌 채 지금 실행 중인 계획이 아니면 끝난 것이 아니라 도중에 멈춘 것이다 — 예전에는 이것을 "✓ 실행했어요"로 보여 줘,
// 3곳 가운데 1곳만 고쳐진 앱이 다 고쳐진 것처럼 보였다 (계획은 화면이 한 칸씩 시키므로 창을 닫으면 남은 칸은 시작되지 않는다)
export function planCardState({ uid = '', done = {}, current = null, latestUid = '' } = {}) {
  if (!uid) return 'open';
  // (이어서·다시 고치는 계획은 번호가 따로이고 처음 계획 카드의 번호를 baseUid 로 들고 있다)
  if (done[uid] === 'running') return current && (current.uid === uid || current.baseUid === uid) ? 'running' : 'cut';
  if (done[uid] === 'ran') return 'ran';
  if (done[uid] === 'left' || done[uid] === 'resumed' || done[uid] === 'stopped') return done[uid];
  if (done[uid] === 'cancelled') return 'cancelled';
  if (latestUid && uid !== latestUid) return 'old';
  if (!current || current.uid !== uid) return 'old';
  return current.ran ? 'ran' : 'open';
}

export const PLAN_STATE_TEXT = {
  running: '⏳ 이 계획을 실행하는 중이에요…',
  ran: '✓ 실행했어요',
  cut: '⚠ 실행하다가 도중에 멈췄어요. 일부만 고쳐졌을 수 있어요.',
  stopped: '⏹ 그만 고치기로 멈춘 계획이에요. 일부만 고쳐졌을 수 있어요.',
  left: '⚠ 도중에 멈춘 계획이에요 (그대로 두기로 했어요).',
  resumed: '↻ 도중에 멈춘 계획이에요. 남은 곳은 이어서 고쳤어요 (아래 결과 줄을 보세요).',
  cancelled: '✕ 취소한 계획이에요',
  old: '지난 계획이에요. 다시 하려면 아래 입력창에 새로 적어 주세요.',
};

// 도중에 멈춘 계획에서 무엇이 됐고 무엇이 남았는지. run = { steps: [{ target, title, prompt }], done: { [target]: 'ok'|'fail' } } (chatflow-ui.js 가 이 기기에 적어 둔 것)
// 돌려주는 것: { total, okTitles, left: [{ target, title, prompt }], text } 또는 null(적어 둔 것이 없음)
export function planCutInfo(run) {
  const steps = Array.isArray(run?.steps) ? run.steps.filter((s) => s && s.target) : [];
  if (!steps.length) return null;
  const done = run.done && typeof run.done === 'object' ? run.done : {};
  const name = (s) => `"${s.title || s.target}"`;
  const okTitles = steps.filter((s) => done[s.target] === 'ok').map(name);
  const left = steps.filter((s) => !done[s.target]);
  const failed = steps.filter((s) => done[s.target] === 'fail').map(name);
  const parts = [
    okTitles.length ? `${steps.length}곳 가운데 ${okTitles.length}곳(${okTitles.join(', ')})만 고쳤어요.` : `${steps.length}곳 가운데 아직 한 곳도 고치지 못했어요.`,
    left.length ? `남은 곳: ${left.map(name).join(', ')}.` : '',
    failed.length ? `못 고친 곳: ${failed.join(', ')}.` : '',
  ].filter(Boolean);
  return { total: steps.length, okTitles, left, text: parts.join(' ') };
}

// 지난번에 남은 진행 줄("… 고치는 중…")을 다시 열었을 때 "— 끝났어요"라고 해도 되는지.
// 뒤에 결과 줄이 하나도 없이 맨 끝에 남은 줄이거나, 도중에 멈춘 계획의 남은 칸 줄이면 끝난 것이 아니다.
// list: 대화 기록 · openedAt: 이 창을 연 때(그 전에 생긴 줄만 봄) · cutTitles: 도중에 멈춘 계획에서 남은 칸 이름들
// 돌려주는 것: 'cut'(이 기기에 적어 둔 기록으로 도중에 멈춘 것을 앎) · 'lost'(결과 줄이 남아 있지 않음 — 도중에 멈춘 것 같음) · ''(끝났거나 이 창에서 생긴 줄)
// 줄이 생긴 때는 at(숫자, 화면이 붙임)을 본다 — 화면의 ts 는 "09:59:45" 같은 글이라 때를 알 수 없다
export function cutRunLineKind(list, idx, openedAt, cutTitles = []) {
  const a = list?.[idx];
  if (!a || a.kind !== 'run') return '';
  const t = typeof a.at === 'number' ? a.at : typeof a.ts === 'number' ? a.ts : Date.parse(a.ts);
  if (!(t < openedAt)) return '';
  const later = list.slice(idx + 1);
  const m = /^🔧 \d+\/\d+ "(.+?)" 고치는 중/.exec(String(a.text || ''));
  if (m) {
    if (cutTitles.includes(m[1])) return 'cut';
    // 계획의 한 단계: 그 칸의 결과 줄(✓ "칸" 칸을 고쳤어요 · ✗ "칸" … · ＝ "칸" …)이 뒤에 있어야 끝난 것.
    // 여러 칸을 함께 고칠 때는 진행 줄(1/3·2/3·3/3)이 먼저 다 적히고 결과가 뒤따라와서, "뒤에 결과 줄이 하나라도 있으면 끝"으로 보면
    // 1곳만 고쳐진 채 꺼진 계획의 3/3 줄도 "끝났어요"가 됐다 (수업 현장 검증의 그 기록으로 다시 확인)
    return later.some((x) => (x.kind === 'ok' || x.kind === 'err') && String(x.text || '').includes(`"${m[1]}"`)) ? '' : 'lost';
  }
  return later.some((x) => ['ok', 'err', 'ai', 'user'].includes(x.kind)) ? '' : 'lost';
}
export const isCutRunLine = (list, idx, openedAt, cutTitles = []) => Boolean(cutRunLineKind(list, idx, openedAt, cutTitles));
// 지난 진행 줄 뒤에 붙일 말
export const RUN_LINE_END = {
  '': ' — 끝났어요',
  cut: ' — 도중에 멈췄어요 (창이나 제작기가 닫혔어요)',
  lost: ' — 도중에 멈춘 것 같아요 (결과가 남아 있지 않아요)',
};

// ───────────── 지난 선택 단추 ─────────────
// 배치 제안 카드("✨ 이 배치로 앱 만들기"·"🔄 배치 다시 잡기")는 그 뒤에 만들기를 시작했거나 새 배치가 나오면 누르지 못한다.
// 예전에는 다 만든 뒤에도, 새로 고친 뒤에도 그대로 눌려 앱을 통째로 다시 만들거나 만든 앱의 배치를 새로 잡았다 (2026-12-22 진짜 AI 검증).
// 대화 기록만 보고 정하므로 새로 고쳐도 같은 답이 나온다.
export const BUILD_START_MARK = '🚀 이 배치로 앱을 만드는 중';
const LAYOUT_ACTIONS = ['build-app', 'relayout'];
export const isLayoutOption = (o) => LAYOUT_ACTIONS.includes(o?.action);
// 돌려주는 것: '' (배치 카드가 아니거나 아직 누를 수 있음) | 'built' (이 배치로 만들기를 시작함) | 'old' (아래에 새 배치가 있음)
export function layoutCardState(activities, idx) {
  const list = Array.isArray(activities) ? activities : [];
  if (!(list[idx]?.options || []).some(isLayoutOption)) return '';
  let state = '';
  for (let i = idx + 1; i < list.length; i++) {
    if ((list[i]?.options || []).some((o) => o?.action === 'build-app')) return 'old';
    if (String(list[i]?.text || '').startsWith(BUILD_START_MARK)) state = 'built';
  }
  return state;
}
export const LAYOUT_CARD_TEXT = {
  built: '✓ 이 배치로 앱 만들기를 시작했어요. 고치고 싶은 것은 아래 입력창에 적어 주세요.',
  old: '지난 배치예요. 가장 아래의 새 배치에서 골라 주세요.',
};
// 그 밖의 선택지: 그 뒤에 대화가 이어졌으면(사람이 새로 말했거나 AI 가 새로 답함) 지난 선택지 — 흐리게 보이고, 누르면 한 번 묻는다.
// 보기만 하거나 창을 여는 것(점검 창·내보내기·휴대폰 배치 보기·그대로 두기)은 언제 눌러도 되므로 뺀다.
const HARMLESS_ACTIONS = ['verify', 'export', 'show-phone', 'noop', 'focus-input', 'open']; // open: 제작기의 창을 여는 것뿐 (📍 열기)
// 계획 카드(실행·취소·지난 계획은 planCardState 가 따로 정함)와 배치 카드(위)도 뺀다.
export function oldOption(activities, idx, option) {
  if (!option || HARMLESS_ACTIONS.includes(option.action) || isLayoutOption(option)) return false;
  const list = Array.isArray(activities) ? activities : [];
  if (planUidOf(list[idx]?.options) || (list[idx]?.options || []).some((o) => o?.action === 'run-plan')) return false;
  for (let i = idx + 1; i < list.length; i++) if (list[i]?.kind === 'user' || list[i]?.kind === 'ai') return true;
  return false;
}

// ───────────── 고친 뒤 점검 한 줄 ─────────────
// counts: countVerifyIssues(report) 가 준 것 · where: 점검한 곳 이름들 · quick: 눌러 보지 않고 빠르게만 봤는지
// notPressed: 눌러 보려 했지만 실제 브라우저 검사를 못 했는지 (브라우저 없는 컴퓨터·웹 버전) — "문제없어요"만 보이면 눌러 본 줄 안다
export function checkLine(counts, { where = '', quick = false, stale = 0, notPressed = false } = {}) {
  if (!counts) return { kind: 'err', text: '⚠ 고친 뒤 점검을 하지 못했어요. 위쪽 ✅ 점검을 눌러 직접 점검해 주세요.' };
  const n = Number(counts.totalErrors) || 0;
  // 바꿔 달라고 한 곳의 옛 점검 순서는 실패로 세지 않고 뺐다는 것만 알린다
  const tail = `${where ? ` (${where})` : ''}${quick ? ' · 빠르게만 봤어요' : notPressed ? ' · 글로 하는 검사만 했어요(눌러 보지는 못했어요)' : ''}${stale ? ` · 바꾼 곳의 옛 점검 순서 ${stale}개는 다음 ✅ 점검 때 새로 만들어요` : ''}`;
  return n
    ? { kind: 'err', text: `⚠ 고친 뒤 점검에서 ${n}가지를 찾았어요${tail}` }
    : { kind: 'ok', text: `✅ 고친 뒤 점검: 문제없어요${tail}` };
}
// (이어서 만들기 끝 줄도: 그때 다시 한 자동 점검의 결과를 같은 단추로 본다)
export const isCheckLine = (text) => /^(?:✅ 고친 뒤 점검:|⚠ 고친 뒤 점검에서|✓ 이어서 만들기 끝:)/.test(String(text || ''));

// 연달아 고칠 때 점검을 한 번만 돌리게 모으는 도우미: 고친 곳을 더하고, 마지막 것만 실행
export function mergeFocus(a, b) {
  if (!a || !b) return null; // 한쪽이 "전체"면 전체
  return { regions: [...new Set([...(a.regions || []), ...(b.regions || [])])], modules: [...new Set([...(a.modules || []), ...(b.modules || [])])] };
}
