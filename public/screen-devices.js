// 📱💻 화면마다 "누가(학생·선생님) · 어떤 기기(휴대폰·태블릿·노트북·전자칠판)" — 순수 함수 (브라우저·서버 공용)
//
// 주인 요청(2026-12-16): "제작할 페이지가 학생용인지 교사용인지 구별해서 태블릿 노트북 전자칠판 휴대폰 화면중 필요한 것만 제작하도록해"
//   이어서 "학생용 화면과 교사용 화면을 따로 제작해 / 센서를 이용한 측정은 노트북이나 태블릿 /
//   스마트폰을 이용한 측정은 측정만 스마트폰으로 하고 분석과 보고서 작성은 노트북이나 태블릿"
//
// 저장 모양: layout.json 의 화면(한 화면 앱은 layout 자신)에 devices: ['phone'|'tablet'|'laptop'|'board'] (이 파일의 DEVICES 차례).
//   없으면 예전처럼 모든 기기로 보고(점검도 모든 크기), 선생님 화면은 예전 규칙(휴대폰·태블릿 크기는 건너뜀)을 따른다.
//   누가 쓰는지는 예전 그대로 audience: 'teacher' 만 저장한다 (학생 화면은 표시 없음, 모든 화면이 선생님 화면이면 표시하지 않음).
// 길잡이 요청서(.sessions/guide.json)의 화면에는 audience: 'teacher'|'student' 와 devices 를 함께 둔다.

export const DEVICES = [
  // size: 점검·AI 지시에 쓰는 크기, hint: 고르기 팝업에 보이는 쉬운 말 (예전에는 팝업에 "세로 390px · 768~1024px" 같은 숫자가 보였음)
  { id: 'phone', icon: '📱', label: '휴대폰', size: '세로 390px', hint: '한 손에 드는 세로 화면', viewports: ['phone'] },
  { id: 'tablet', icon: '📟', label: '태블릿', size: '768~1024px', hint: '손가락으로 누르는 화면', viewports: ['tablet-portrait', 'tablet-landscape'] },
  { id: 'laptop', icon: '💻', label: '노트북', size: '1366×768', hint: '키보드가 있는 넓은 화면', viewports: ['laptop'] },
  { id: 'board', icon: '📺', label: '전자칠판', size: '1920×1080', hint: '교실 앞 큰 화면', viewports: ['desktop'] },
];
export const DEVICE_IDS = DEVICES.map((d) => d.id);
export const deviceOf = (id) => DEVICES.find((d) => d.id === id) || null;

export function normalizeDevices(list) {
  const set = new Set((Array.isArray(list) ? list : []).map(String));
  return DEVICE_IDS.filter((id) => set.has(id));
}
// 화면(또는 한 화면 앱의 layout)의 쓰는 기기. [] = 정하지 않음
export const devicesOf = (sc) => normalizeDevices(sc?.devices);
export const phoneOnly = (devs) => { const d = normalizeDevices(devs); return d.length === 1 && d[0] === 'phone'; };
export const devicesText = (devs, sep = ', ') => normalizeDevices(devs).map((id) => `${deviceOf(id).icon} ${deviceOf(id).label}`).join(sep);
export const devicesIcons = (devs) => normalizeDevices(devs).map((id) => deviceOf(id).icon).join('');

// 한 화면 앱은 layout 자신이 화면이다 (화면이 하나뿐인 screens 배열도 같은 뜻)
export function layoutScreens(layout) {
  const list = Array.isArray(layout?.screens) ? layout.screens : [];
  if (list.length > 1) return list;
  return [{ id: '', title: list[0]?.title || '', devices: layout?.devices ?? list[0]?.devices, audience: undefined }];
}
export const layoutHasDevices = (layout) => layoutScreens(layout).some((sc) => devicesOf(sc).length);

// ───────────── 누가 ─────────────
// 학교 앱이면 학생·선생님, 아니면(가게·모임) 쓰는 사람·관리하는 사람
export const AUDIENCE_LABELS = {
  school: { student: { icon: '🧒', label: '학생' }, teacher: { icon: '🧑‍🏫', label: '선생님' } },
  general: { student: { icon: '🙋', label: '쓰는 사람' }, teacher: { icon: '🔑', label: '관리하는 사람' } },
};
const SCHOOL_KINDS = new Set(['attendance', 'grades', 'quiz', 'poll', 'classtools', 'record', 'lab']);
const SCHOOL_WORDS = /학생|선생님|교사|수업|학급|우리\s*반|모둠|학년|교실|과제|실험/;
export const isSchoolSpec = (spec) => SCHOOL_KINDS.has(spec?.kind) || SCHOOL_WORDS.test(`${spec?.title || ''} ${spec?.oneLiner || ''} ${spec?.purpose || ''}`);
export const audienceLabels = (school = true) => AUDIENCE_LABELS[school ? 'school' : 'general'];

// 화면 이름으로 선생님 화면 알아보기 (lib/teacher-runtime.js TEACHER_SCREEN_RE 와 같은 말)
const TEACHER_TITLE = /칠판|선생님|교사/;
const STUDENT_TITLE = /학생|풀기|투표하기|제출|참여/;
// 관리하는 사람과 쓰는 사람이 함께 쓰는 앱(누가 쓰나요 = 관리자와 쓰는 사람)일 때 종류별 기본 화면을 누가 쓰는지
const KIND_AUDIENCE = {
  quiz: { play: 'student', result: 'student', editor: 'teacher' },
  poll: { vote: 'student', result: 'student', make: 'teacher' },
  attendance: { today: 'student', summary: 'teacher', roster: 'teacher' },
  grades: { input: 'teacher', result: 'student', setting: 'teacher' },
  classtools: { tools: 'teacher', roster: 'teacher' },
  record: { write: 'student', list: 'teacher' },
};

// ───────────── 실험 수업의 기기 (주인 기준 2026-12-16) ─────────────
export const PHONE_SENSORS = ['camera', 'motion', 'sound', 'light'];
const WIDE = ['tablet', 'laptop'];
const TEACHER_DEVICES = ['laptop', 'board'];
const LAB_SCREENS = [{ id: 'prep', title: '실험 준비' }, { id: 'measure', title: '측정 기록' }, { id: 'analysis', title: '그래프 분석' }, { id: 'report', title: '결과 정리' }];

// 실험 수업 '누가 어디서'의 처음 값: 학생은 노트북·태블릿, 선생님은 큰 화면(전자칠판) 화면을 따로.
// 휴대폰 센서(카메라·기울기·소리·빛)로 재면 그 측정에 쓸 모둠 휴대폰도
export function labUseDefault(answers = {}) {
  const m = Array.isArray(answers.measure) ? answers.measure : [];
  return PHONE_SENSORS.some((x) => m.includes(x)) ? ['groupPhone', 'tablet', 'board'] : ['tablet', 'board'];
}

const isMeasureScreen = (sc) => sc.id === 'measure' || /측정/.test(sc.title || '');
const isTeacherScreen = (sc) => Boolean(sc.teacher) || sc.id === 'board' || TEACHER_TITLE.test(sc.title || '');

// answers: { measure:[...], use:[...] } (안 물은 것은 부르는 쪽이 추천 값으로 채워서)
function labPlan(screens, answers) {
  const measure = Array.isArray(answers.measure) ? answers.measure : [];
  const use = Array.isArray(answers.use) && answers.use.length ? answers.use : labUseDefault(answers);
  const usePhone = use.includes('groupPhone');
  const useWide = use.includes('tablet');
  const alone = use.includes('teacher') && !usePhone && !useWide; // 선생님 혼자(시연·받아 적기)
  const phoneSensor = PHONE_SENSORS.some((x) => measure.includes(x));
  const sensor = measure.includes('sensor');
  // 측정이 아닌 학생 화면(준비·분석·보고서): 노트북·태블릿. 학생 기기로 휴대폰만 골랐으면 휴대폰
  const student = useWide || !usePhone ? WIDE : ['phone'];
  let meas;
  if (alone) meas = phoneSensor ? ['phone', 'laptop'] : TEACHER_DEVICES;
  else if (!phoneSensor && !sensor) meas = [...(usePhone ? ['phone'] : []), ...(useWide || !usePhone ? WIDE : [])];
  else {
    meas = [
      // 휴대폰으로 재는 것은 측정만 휴대폰으로 (학생 기기로 태블릿·노트북만 골랐으면 그 기기로)
      ...(phoneSensor ? (usePhone || !useWide ? ['phone'] : WIDE) : []),
      // 센서 장치(블루투스·USB)는 노트북·태블릿으로. 모둠 휴대폰도 골랐으면 휴대폰으로도 잴 수 있게 (휴대폰만 골랐으면 휴대폰)
      ...(sensor ? [...(usePhone ? ['phone'] : []), ...(useWide || !usePhone ? WIDE : [])] : []),
    ];
  }
  return screens.map((sc) => {
    const teacher = alone || isTeacherScreen(sc);
    return { audience: teacher ? 'teacher' : 'student', devices: normalizeDevices(alone ? (isMeasureScreen(sc) ? meas : TEACHER_DEVICES) : teacher ? TEACHER_DEVICES : isMeasureScreen(sc) ? meas : student) };
  });
}

// 공통 질문 '주로 어디서 열까요?'의 보기 → 기기
const DEVICE_ANSWER = { phone: 'phone', tablet: 'tablet', pc: 'laptop', tv: 'board' };

// 요청서 화면마다 누가·어디서 (사용자가 요청서에서 눌러 바꿀 수 있음)
//  screens: [{ id, title, teacher? }] (teacher: 따로 생기는 선생님 화면) · answers: 추천 값까지 채운 답
//  big: 큰 화면(칠판·TV)에 띄우는 보기를 고른 화면 id → 그 화면에 📺 를 더한다
export function planScreens({ kind = 'custom', screens = [], answers = {}, big = [] } = {}) {
  const bigSet = new Set(big);
  const addBig = (sc, p) => (bigSet.has(sc.id) ? { ...p, devices: normalizeDevices([...p.devices, 'board']) } : p);
  if (kind === 'lab') return labPlan(screens, answers).map((p, i) => addBig(screens[i], p));
  const who = (Array.isArray(answers.who) ? answers.who : [])[0] || 'me';
  const dev = Array.isArray(answers.device) && answers.device.length ? answers.device : ['pc', 'phone'];
  const ans = normalizeDevices(dev.map((x) => DEVICE_ANSWER[x]).filter(Boolean));
  const all = ans.length ? ans : ['laptop'];
  const aud = screens.map((sc) => {
    if (sc.teacher) return 'teacher';
    if (who === 'students') return 'student';
    if (who !== 'both') return 'teacher'; // 나만·여럿이 같이: 모든 화면이 쓰는 사람(관리하는 사람) 화면
    if (TEACHER_TITLE.test(sc.title || '') || /관리|설정|채점/.test(sc.title || '')) return 'teacher';
    if (STUDENT_TITLE.test(sc.title || '')) return 'student';
    return KIND_AUDIENCE[kind]?.[sc.id] || 'student';
  });
  const mixed = new Set(aud).size > 1;
  return screens.map((sc, i) => {
    let devices = all;
    if (mixed && aud[i] === 'teacher') { devices = all.filter((x) => x !== 'phone'); if (!devices.length) devices = ['laptop']; }
    else if (mixed) { const s = all.filter((x) => x !== 'board'); devices = s.length ? s : all; }
    return addBig(sc, { audience: aud[i], devices });
  });
}

// 요청서에 새로 더한 화면: 이름이 선생님 화면 같으면 선생님 화면, 아니면 학생 화면 — 기기는 같은 쪽 화면의 마지막 것을 따른다
// (기기를 정한 화면이 하나도 없는 예전 요청서면 기기는 정하지 않음)
export function guessScreenPlan(screens = [], title = '') {
  const teacher = TEACHER_TITLE.test(String(title || ''));
  const list = Array.isArray(screens) ? screens : [];
  const same = list.filter((sc) => (sc.audience === 'teacher') === teacher && devicesOf(sc).length);
  const any = list.some((sc) => devicesOf(sc).length);
  const devices = same.length ? devicesOf(same[same.length - 1]) : any ? (teacher ? TEACHER_DEVICES : WIDE) : [];
  return { audience: teacher ? 'teacher' : 'student', ...(devices.length ? { devices: normalizeDevices(devices) } : {}) };
}

// ───────────── 휴대폰에서 잰 값을 노트북·태블릿으로 ─────────────
// 휴대폰에서만 쓰는 학생 화면(측정)과 휴대폰을 쓰지 않는 학생 화면(분석·보고서)이 함께 있으면 값을 넘기는 길이 있어야 한다
// (기기마다 저장 공간이 따로라 저절로 가지 않음)
export function handoffOf(screens = []) {
  const stu = (Array.isArray(screens) ? screens : []).filter((sc) => sc && sc.audience !== 'teacher' && devicesOf(sc).length);
  const from = stu.filter((sc) => phoneOnly(sc.devices));
  const to = stu.filter((sc) => !devicesOf(sc).includes('phone'));
  return from.length && to.length ? { from, to } : null;
}
// 실험 수업의 답만 보고 (넣을 기능 추천에서 📋 칠판에 모으기를 고를 때). answers 는 추천 값까지 채운 답
export function labHandoff(answers = {}) {
  const plan = labPlan(LAB_SCREENS, answers);
  return Boolean(handoffOf(LAB_SCREENS.map((sc, i) => ({ ...sc, ...plan[i] }))));
}

// 요청서 → AI 에게 갈 "넘기는 길" 줄. board: 📋 칠판에 모으기를 켰는지, safety: 안전 점검 카드가 있는지
export function handoffLines(screens, { lab = false, board = false, safety = false } = {}) {
  const h = handoffOf(screens);
  if (!h) return [];
  const names = (l) => l.map((sc) => `"${sc.title}"`).join('·');
  const did = lab ? '잰' : '적은';
  const what = lab ? '측정값' : '자료';
  const out = [`📲 휴대폰 → 노트북·태블릿: ${names(h.from)} 화면은 휴대폰에서, ${names(h.to)} 화면은 노트북·태블릿에서 씁니다. 기기마다 저장 공간이 따로라 휴대폰에서 ${did} ${what}이 저절로 가지 않으니 넘기는 길을 만드세요:`];
  if (board) out.push(`- 📋 칠판에 모으기(app.board)로 넘기기: 휴대폰 화면에 "📤 노트북으로 보내기" 단추 — 모둠 이름을 붙여 그때까지 ${did} 값(표의 값 그대로, 24KB 안)을 app.board.send('readings', 값, { who: 모둠이름 }) 로 보내고(같은 기기가 다시 보내면 앞의 것이 바뀜), 노트북·태블릿 화면은 app.board.watch('readings', …) 로 받아 우리 모둠 것을 골라 "휴대폰에서 받은 값"으로 표에 넣기(받은 뒤에도 고칠 수 있게)`);
  out.push(`- ${board ? '칠판이 연결되지 않은 교실을 위해' : '손으로 옮기기'}: 휴대폰 화면에 옮겨 적을 값을 표로 크게 보여 주고, 노트북·태블릿 화면에는 그 값을 손으로 적어 넣는 칸을 함께`);
  if (lab && safety) out.push('- 안전 점검: 다른 기기에서 한 체크는 휴대폰에 오지 않으므로, 측정 잠금은 휴대폰 측정 화면 맨 위의 짧은 안전 확인(눌러서 체크)으로 풀기');
  return out;
}

// ───────────── 요청서 글 (AI 에게) ─────────────
// 화면 줄 뒤에 붙는 말: " — 🧑‍🏫 선생님 화면(학생에게는 숨김) · 쓰는 기기: 💻 노트북, 📺 전자칠판"
// mixed: 학생 화면과 선생님 화면이 함께 있는지 (한쪽뿐이면 누구 화면인지는 적지 않음)
export function screenPlanSuffix(sc, { school = true, mixed = false } = {}) {
  const parts = [];
  if (mixed) {
    if (sc.audience === 'teacher') parts.push(school ? '🧑‍🏫 선생님 화면(학생에게는 숨김)' : '🔑 관리하는 사람 화면(쓰는 사람에게는 숨김)');
    else parts.push(school ? '🧒 학생 화면' : '🙋 쓰는 사람 화면');
  }
  const devs = devicesOf(sc);
  if (devs.length) parts.push(`쓰는 기기: ${devicesText(devs)}`);
  return parts.length ? ` — ${parts.join(' · ')}` : '';
}

// 화면 목록 뒤에 붙는 규칙 한 줄 (기기를 정한 화면이 있을 때만)
export function deviceRuleLine(screens = [], { mixed = false } = {}) {
  const used = normalizeDevices(screens.flatMap((sc) => devicesOf(sc)));
  if (!used.length) return '';
  return `쓰는 기기: 화면마다 적은 기기에 맞춰서만 만드세요 — ${used.map((id) => DEVICE_HOW[id]).join(', ')}. 적지 않은 기기의 배치는 신경 쓰지 않아도 됩니다${mixed ? '. 학생 화면과 선생님 화면은 한 화면에 섞지 말고 따로' : ''}.`;
}
// 기기마다 맞출 것 (짧게)
export const DEVICE_HOW = {
  phone: '📱 휴대폰은 세로 390px·한 손(버튼 크게, 옆으로 밀리는 화면 없이)',
  tablet: '📟 태블릿은 768~1024px·손가락으로 누름(버튼 44px 이상)',
  laptop: '💻 노트북은 1366×768',
  board: '📺 전자칠판은 1920×1080·교실 뒤에서도 보이게 글씨 크게',
};
// 편집기에서 화면의 기기를 바꾼 뒤 AI 에게 보내는 고치기 요청 글
export function fitRequest(title, devices) {
  const d = normalizeDevices(devices);
  return `"${title}" 화면을 ${devicesText(d)}에서만 쓰도록 고쳐 주세요 — ${d.map((id) => DEVICE_HOW[id]).join(', ')}. ${d.includes('phone') ? '' : '휴대폰 배치는 신경 쓰지 않아도 됩니다. '}다른 화면과 기능은 그대로 두세요.`;
}

// 요청서(워크로드) 글에서 화면마다 누가·어디서를 다시 읽는다 (레이아웃 추천 AI 가 빠뜨려도 요청서대로 붙이려고)
// "화면 N개 …:" 줄 다음부터 빈 줄 전까지의 "1. 이름 — … · 쓰는 기기: …" 줄
export function planFromWorkload(text) {
  const out = [];
  let on = false;
  for (const line of String(text || '').split('\n')) {
    if (/^화면 \d+개/.test(line)) { on = true; continue; }
    if (!on) continue;
    if (!line.trim()) break;
    const m = line.match(/^(\d+)\.\s+(.+?)\s+—\s+(.+)$/);
    if (!m) continue;
    const rest = m[3];
    const dm = rest.match(/쓰는 기기:\s*(.+)$/);
    const devices = dm ? DEVICES.filter((d) => dm[1].includes(d.label)).map((d) => d.id) : [];
    const audience = /(🧑‍🏫|🔑)[^·]*화면/.test(rest) ? 'teacher' : /(🧒|🙋)[^·]*화면/.test(rest) ? 'student' : '';
    if (!devices.length && !audience) continue;
    out.push({ n: Number(m[1]), title: m[2].trim(), ...(audience ? { audience } : {}), ...(devices.length ? { devices } : {}) });
  }
  return out;
}

// 레이아웃 추천의 화면들에 요청서의 누가·어디서를 붙인다 (이름이 같은 화면 → 비슷한 이름 → 수가 같으면 차례)
// 요청서의 여러 화면을 한 화면에 모은 경우(한 화면에 모두)에는 같은 쪽(학생·선생님) 화면의 기기를 모두
export function applyScreenPlan(screens, plan = []) {
  if (!Array.isArray(screens) || !screens.length || !Array.isArray(plan) || !plan.length) return screens;
  const key = (t) => String(t || '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
  const left = plan.slice();
  const unmatched = [];
  screens.forEach((sc, i) => {
    const k = key(sc.title);
    let j = left.findIndex((p) => key(p.title) === k);
    if (j < 0 && k) j = left.findIndex((p) => key(p.title) && (k.includes(key(p.title)) || key(p.title).includes(k)));
    if (j < 0 && screens.length === plan.length) j = left.findIndex((p) => p.n === i + 1);
    if (j < 0) { unmatched.push(sc); return; }
    const p = left.splice(j, 1)[0];
    if (p.devices) sc.devices = normalizeDevices(p.devices);
    if (p.audience === 'teacher') sc.audience = 'teacher';
    else if (p.audience === 'student') delete sc.audience;
  });
  for (const sc of unmatched) {
    const teacher = sc.audience === 'teacher';
    const same = plan.filter((p) => (p.audience === 'teacher') === teacher && p.devices);
    if (same.length && !devicesOf(sc).length) sc.devices = normalizeDevices(same.flatMap((p) => p.devices));
  }
  // 선생님 화면만 남으면(또는 화면이 하나면) 잠글 까닭이 없다 — 학생이 볼 화면이 하나는 있어야 함
  if (screens.length < 2 || screens.every((sc) => sc.audience === 'teacher')) for (const sc of screens) delete sc.audience;
  return screens;
}

// 휴대폰에서만 쓰는 화면의 기본 배치: 영역을 휴대폰 차례대로 폭 전체로 위→아래 한 줄로 (넓은 화면에서도 휴대폰 모양 그대로)
export function stackRegions(regions = [], order = [], cols = 12) {
  const rank = (r) => { const i = order.indexOf(r.id); return i < 0 ? 1000 + (r.y || 0) * 100 + (r.x || 0) : i; };
  let y = 0;
  return [...regions].sort((a, b) => rank(a) - rank(b)).map((r) => {
    const h = Math.max(1, Number(r.h) || 1);
    const out = { ...r, x: 0, y, w: cols, h };
    y += h;
    return out;
  });
}

// ───────────── 점검·편집기 ─────────────
// 화면 → 점검할 크기(lib/viewport-check.js VIEWPORTS 의 id). null = 정하지 않음(예전처럼)
export function screenViewports(sc) {
  const d = devicesOf(sc);
  return d.length ? d.flatMap((id) => deviceOf(id).viewports) : null;
}
// layout → { 화면ID: [크기 id] } (한 화면 앱은 '' 키). 기기를 정한 화면만
export function viewportPlan(layout) {
  const plan = {};
  for (const sc of layoutScreens(layout)) { const v = screenViewports(sc); if (v) plan[sc.id || ''] = v; }
  return plan;
}
// 열어 볼 크기: 모든 화면이 기기를 정했으면 그 크기들만, 하나라도 안 정했으면 모두 (allIds 차례 그대로)
export function neededViewports(layout, allIds = []) {
  const out = new Set();
  for (const sc of layoutScreens(layout)) {
    const v = screenViewports(sc);
    if (!v) return allIds.slice();
    for (const id of v) out.add(id);
  }
  return allIds.filter((id) => out.has(id));
}
// 📐 레이아웃의 크기별 배치(태블릿 ≤1024 · 휴대폰 ≤600)가 이 화면에 필요한지. 기기를 안 정했으면 둘 다
export function wantsBreakpoint(sc, bp) {
  const d = devicesOf(sc);
  if (!d.length) return true;
  return bp === 'mobile' ? d.includes('phone') : bp === 'tablet' ? d.includes('tablet') : true;
}
// 큰 화면(1500px 넘음)에서 기본 글씨를 저절로 키울 화면 id: 전자칠판에서 쓰는 화면 (기기를 안 정한 화면은 예전처럼 선생님 화면)
export function bigScreenIds(layout) {
  const list = Array.isArray(layout?.screens) && layout.screens.length > 1 ? layout.screens : [];
  return list.filter((s) => (devicesOf(s).length ? devicesOf(s).includes('board') : s.audience === 'teacher')).map((s) => s.id);
}

// 영역 AI 에게 그 화면의 쓰는 기기를 알려 주는 줄 (영역마다 다르므로 캐시되지 않는 뒷부분에). 기기를 안 정했으면 ''
export function screenDeviceNote(sc, { teacher = false } = {}) {
  const d = devicesOf(sc);
  if (!d.length) return '';
  const how = {
    phone: '📱 휴대폰 세로 390px — 한 손·엄지로 누르기 쉽게(버튼 44px 이상), 옆으로 밀리는 화면 없이 위→아래로',
    tablet: '📟 태블릿 768~1024px — 손가락으로 누르므로 버튼 44px 이상, 세로로 세워도 잘리지 않게',
    laptop: '💻 노트북 1366×768 — 스크롤 없이 한눈에',
    board: '📺 전자칠판 1920×1080 — 교실 뒤에서도 보이게. 제작기가 큰 화면에서 이 화면의 기본 글씨를 저절로 키우므로(1920 폭에서 24px) 글씨 크기는 px 로 못박지 말고 em 으로: 본문 1em 이상·제목 1.6em 이상·그래프 범례와 축 글씨·작은 설명도 0.75em 이상. 글이 칸 밖으로 잘리지 않게(한 줄에 가두지 말고 줄바꿈, 넘치면 칸 안에서 스크롤)',
  };
  const skip = DEVICE_IDS.filter((x) => !d.includes(x)).map((x) => deviceOf(x).label);
  return `\n쓰는 기기: 이 화면은 ${d.map((x) => `${deviceOf(x).icon} ${deviceOf(x).label}`).join('·')}에서만 씁니다. ${d.map((x) => how[x]).join(' / ')}.${skip.length ? ` ${skip.join('·')} 배치는 생각하지 않아도 됨.` : ''}${teacher ? ' 🧑‍🏫 선생님 화면: 학생에게는 이 화면이 잠겨 있음' : ''}`;
}
