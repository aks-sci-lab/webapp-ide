// 🧭 길잡이: 처음 적은 말에서 "알아들은 것"을 AI 없이 낱말로 찾는다 (순수 — 브라우저·서버 공용).
// 긴 요청을 적었는데 실험 틀 미리보기에 전자칠판·블루투스·AI 평가 이야기가 하나도 안 보여 "내 말 다 알아들은 건가?" 하던 불안을 줄인다.
// 여기서 찾은 것은 guide.js 의 labAnswersFor 가 같은 낱말로 보기를 미리 골라 요청서에 들어간다 (✓ 로 보였는데 빠지는 일이 없게).
// 낱말로 못 찾는 것(비교할 조건 이름 등)은 요청서 화면의 💡 빠진 것 찾기(guide-missing.js, AI)가 맡는다.

// USB 선(웹 시리얼)으로 잇는 장치도 바깥 센서 장치 (📶 app.ble 이 시리얼도 함). 'USB 로 파일 주기' 같은 말은 빼려고 잇는 말이 붙을 때만
export const SERIAL_SAID = /USB\s*(줄|선|케이블|시리얼|serial|연결|로\s*연결|로\s*이어)|시리얼\s*(통신|연결|포트|모니터)?|web\s*serial|웹\s*시리얼|유선\s*(연결|으로)/i;
const OUTSIDE = /블루투스|bluetooth|마이크로비트|micro:?bit|아두이노|arduino|esp32|초음파|거리\s*센서/i;
// 'email'·'detail' 같은 영어 낱말 안의 ai 는 빼고
const AI = /\bAI\b|에이아이|인공지능|챗봇|\bGPT\b|클로드|제미나이/i;

// 차례는 늘 같게 (화면·시험이 흔들리지 않게)
export const UNDERSTOOD = [
  { id: 'board', icon: '📺', label: '전자칠판에 띄울 수업 화면', into: '선생님 화면을 따로 만들어요', test: (t) => /전자\s*칠판|칠판|큰\s*화면|tv|티비|프로젝터|빔/i.test(t), inSpec: (s) => s.screens.some((sc) => sc.id === 'board' || /칠판|수업 화면/.test(sc.title)) },
  { id: 'tablet', icon: '💻', label: '학생은 태블릿·노트북으로', into: '넓은 화면에 맞춰요', test: (t) => /노트북|태블릿|크롬북|패드/.test(t), inSpec: (s) => s.notes.some((n) => /태블릿|노트북/.test(n)) || s.screens.some((sc) => (sc.devices || []).some((d) => d === 'tablet' || d === 'laptop') && sc.audience !== 'teacher') },
  { id: 'phone', icon: '📱', label: '학생은 휴대폰으로', into: '한 손으로 쓰기 쉽게', test: (t) => /휴대폰|스마트폰|핸드폰/.test(t) && !/노트북|태블릿|크롬북|패드/.test(t), inSpec: (s) => s.notes.some((n) => /휴대폰/.test(n)) || s.screens.some((sc) => (sc.devices || []).includes('phone')) },
  { id: 'sensor', icon: '📶', label: '센서 장치(블루투스·USB)로 재기', into: '값이 저절로 들어와요', test: (t) => OUTSIDE.test(t) || SERIAL_SAID.test(t), inSpec: (s) => s.skills.includes('bluetooth') },
  { id: 'aiReport', icon: '💬', label: 'AI 도우미와 보고서 쓰기', into: '보고서 쓰는 화면에', test: (t) => (AI.test(t) && /보고서/.test(t)) || PASTE.test(t) || PROMPT.test(t) || DEFENCE.test(t), inSpec: (s) => s.skills.includes('aiChat') && has(s, /보고서/) },
  { id: 'paste', icon: '📋', label: '붙여넣은 글 찾아 감점', into: '보고서 쓰는 화면에', test: (t) => PASTE.test(t), inSpec: (s) => has(s, /붙여\s*넣/) },
  { id: 'prompt', icon: '❓', label: '질문(프롬프트) 평가', into: '보고서 쓰는 화면에', test: (t) => PROMPT.test(t), inSpec: (s) => has(s, /질문[^,.]{0,12}평가|프롬프트/) },
  { id: 'defence', icon: '🎓', label: '결론 디펜스(질문으로 평가)', into: '보고서 쓰는 화면에', test: (t) => DEFENCE.test(t), inSpec: (s) => has(s, /디펜스|심사/) },
];
// '붙여넣은 글 찾아 감점' 만 — '학생 글을 붙여 넣으면 바이트를 세요' 처럼 앱에 글을 넣는 말은 빼려고 감점·찾기 같은 말이 함께 있을 때만
// (2026-12-15 앱 5개 시뮬: 세특 점검 앱에 '말씀하신 2가지 중 1가지가 빠졌어요 — AI 도우미와 보고서 쓰기' 헛경고)
const PASTE = /(붙여\s*넣|복붙|복사해\s*붙)[^.\n]{0,24}(감점|찾|잡|막|표시|탐지|금지|못\s*하게|점수)|(감점|탐지|금지|막)[^.\n]{0,16}(붙여\s*넣|복붙|복사해\s*붙)/;
const PROMPT = /프롬프트|질문\s*(을|를|도)?\s*(평가|채점)/;
const DEFENCE = /디펜스|defen[cs]e|구술\s*(평가|시험)|질문으로\s*평가|심사\s*위원/i;
const has = (s, re) => s.screens.some((sc) => sc.items.some((it) => re.test(it.text)));

// 적어 준 말 → [{ id, icon, label, into }] (없으면 빈 배열)
export function understood(text) {
  const t = String(text || '');
  if (!t.trim()) return [];
  return UNDERSTOOD.filter((u) => u.test(t)).map(({ id, icon, label, into }) => ({ id, icon, label, into }));
}

// 요청서에 정말 들어갔는지까지 → [{ …, ok }] (보기를 꺼서 빠졌으면 ok: false)
export function understoodInSpec(text, spec) {
  if (!spec?.screens) return understood(text).map((u) => ({ ...u, ok: true }));
  const s = { screens: spec.screens, notes: spec.notes || [], skills: spec.skills || [] };
  return understood(text).map((u) => ({ ...u, ok: Boolean(UNDERSTOOD.find((x) => x.id === u.id).inSpec(s)) }));
}
