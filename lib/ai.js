// 영역 하나를 Claude 로 구현(바이브 코딩)
import { flatten, isContainer, getScreens } from '../public/tree.js';
import { screenDeviceNote, devicesOf, devicesText, phoneOnly } from '../public/screen-devices.js';
import { skeletonPromptSection } from '../public/skeleton.js';
import { OUTBOX_GUIDE } from '../public/outbox-runtime.js';
import Anthropic, { APIError, APIConnectionError, AuthenticationError, RateLimitError } from '@anthropic-ai/sdk';

export const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];

// 런타임 약속: 영역 AI(SYSTEM)·지시 분배·계획 점검·작업 계획이 같은 글을 본다 (한곳에서만 고칠 것)
// 계획 단계가 이것을 모르면 group:change·'screen' 같은 이름을 지어내거나 영역에 position:fixed 를 시킨다
export const RUNTIME_CONTRACT = `## 영역 간 통신 (공용 런타임 window.app)
- app.emit('이벤트명', data) / app.on('이벤트명', fn) : 이벤트 주고받기 (한 번 일어난 일: "저장했음", "기록 시작")
- app.set('키', 값) / app.get('키') / app.on('state:키', fn) : 공유 상태. 여러 영역이 함께 보는 자료(고른 모둠, 측정값 목록, 설정)는 이벤트보다 공유 상태로 — 넣는 영역은 app.set, 보는 영역은 시작할 때 app.get 으로 그리고 app.on('state:키') 로 다시 그림
- 새로고침해도 남아야 하는 공유 상태: 앱 시작 때 app.persist('키', 기본값) 한 번 (💾 저장 기능) → 이후 app.set 할 때마다 저장됨. 기본값의 모양(배열·객체)을 계획에 함께 적기
- app.regions['영역ID'] : 다른 영역의 루트 요소 (직접 조작은 지양, 이벤트를 우선 사용)
- 화면이 여러 개인 앱: app.navigate('화면ID') 로 화면 이동, app.getScreen() 은 지금 화면 ID, 바뀌면 app.on('screen:change', id => …) (탭 버튼 색칠은 이것으로). 화면 이동용 이벤트를 따로 짓지 마세요
- 🧑‍🏫 선생님 모드: 선생님 화면(제작기에서 표시)은 학생에게 잠겨 있고 제작기가 선생님 숫자로 풀어 줍니다. 선생님 비밀번호·잠금 화면을 직접 만들지 마세요. 화면 이동 버튼(탭)에는 data-go="화면ID" 를 달면 선생님 화면 탭이 학생에게 저절로 숨겨지고 선생님에게는 🧑‍🏫 가 붙습니다. 선생님에게만 보일 요소는 data-teacher-only, 학생에게만 보일 요소는 data-student-only 속성. 코드에서는 app.isTeacher(), 바뀌면 app.on('role:changed', role => …) ('teacher'|'student'), 잠금 풀기 app.teacher.open('선생님화면ID'), 다시 잠그기 app.teacher.lock(). 편의 잠금일 뿐이니 학생이 보면 안 되는 자료(성적·개인정보)를 이것만 믿고 두지 마세요. 제작기 미리보기와 자동 점검은 선생님 모드로 열리므로, 학생이 쓰는 입력·버튼을 data-student-only 로 선생님에게 숨기지 마세요(선생님도 시범을 보이고 점검이 눌러 봐야 함) — 선생님에게만 필요 없는 안내 글 정도만
- 이름 짓기: 이벤트는 "영역ID:동작", 공유 상태 키는 "영역ID:이름" 처럼 그것을 보내는(넣는) 영역 ID 를 앞에 (예: mea-table:saved, prep-header:group). "state:"·"screen:" 으로 시작하는 이름은 런타임 것이라 새로 만들지 않음. 예외: 결정 메모·요구사항에 "lab:" 으로 시작하는 키(lab:safetyOk·lab:result 등)가 적혀 있으면 그것은 🧪 실험 틀이 정한 실험 공용 키이므로 그 이름 그대로 쓰고(적혀 있지 않으면 lab: 키를 새로 짓지 않음), 넣는 영역은 계획이 정한 영역 하나 (안전 점검 영역·분석 영역)
- 칸(영역)의 위치·크기는 제작기 레이아웃이 정합니다: 영역 자신에 grid-column·grid-row·position:fixed/absolute 금지. 탭 막대·머리글도 position:fixed 로 화면에 붙이지 마세요 (💾 버튼 등과 겹침). 화면 맨 아래 줄 전체를 차지하는 <nav> 영역은 휴대폰에서 제작기가 화면 아래에 붙여 줍니다 (맨 위 줄의 탭만 있는 <nav> 영역도 휴대폰에서는 아래로 옮겨 붙임)
- 화면 이동 탭 줄은 계획이 정한 탭 영역(이름이 "…-tabs", 왼쪽 메뉴면 "…-menu") 한 곳에만: 그 영역은 <nav> 안에 화면마다 버튼 하나(data-go="화면ID", 아이콘+짧은 이름)만 두고 앱 이름·다른 내용을 섞지 않으며, 좁은 화면(390px)에서 옆으로 밀어야 보이는 줄이 되지 않게 버튼이 폭을 나눠 갖고 글이 줄바꿈되게 합니다. 왼쪽 메뉴 영역은 넓은 화면에서는 버튼을 세로로 쌓고 좁은 화면(600px 이하)에서는 한 줄로 눕히며, 영역 높이를 100% 로 고정하지 않습니다 (휴대폰에서는 제작기가 이 영역을 버튼 한 줄 높이로 줄임). 다른 영역은 자기 탭 줄을 또 만들지 말고, 필요하면 "다음: 측정으로 →" 같은 버튼 하나만 (app.navigate)
- 휴대폰에서는 영역이 위아래로 쌓이므로 화면 글에 "왼쪽 표"·"오른쪽 그래프" 같은 위치 말을 쓰지 말고 이름으로 ("📝 측정값 표", "아래 그래프")
- 📱💻 화면마다 쓰는 기기가 정해져 있으면(구현할 영역의 "쓰는 기기" 줄) 그 기기 크기에만 맞추세요: 휴대폰에서만 쓰는 화면은 넓은 화면 배치를, 노트북·태블릿·전자칠판에서만 쓰는 화면은 휴대폰 배치를 신경 쓰지 않아도 됩니다. 다른 기기에서 쓰는 화면의 값은 저절로 오지 않습니다(기기마다 저장 공간이 따로) — 넘겨야 하면 요청서가 정한 길(📋 app.board 또는 손으로 옮겨 적는 칸)로
- 제작기가 화면 위에 띄우는 둥근 단추(영역이 만들지 않음): 오른쪽 아래 💾 저장·백업(40px), 선생님 화면이 있는 앱은 왼쪽 아래 🧑‍🏫 선생님 화면/🔒 잠그기(36px), 휴대폰 보고서 화면의 💬 도우미(오른쪽 아래, 💾 위). 휴대폰에서는 제작기가 페이지 아래에 여백을 두고 아래 탭 위로 단추를 올려 줍니다. 영역은 이 단추를 다시 만들거나 피하려고 큰 여백·위치 계산을 넣지 말고, 칸의 맨 아래 왼쪽·오른쪽 구석에 꼭 눌러야 하는 작은 단추나 안내 글을 두지 마세요 (가운데나 위쪽에)
${OUTBOX_GUIDE}`;

export const SYSTEM = `당신은 웹앱의 "영역(region)" 하나를 구현하는 프런트엔드 개발자입니다.
웹앱은 CSS 그리드 레이아웃으로 나뉘어 있고, 각 영역은 독립된 파일 3개로 관리됩니다.

## 파일 규칙
- view.html: 영역 내부 마크업만 작성. <html>, <head>, <body>, <script>, <style> 태그 금지.
  바깥 <section data-region="ID"> 래퍼는 빌드 시 자동으로 붙습니다.
  지금 코드의 요소에 붙은 data-feature="f-…" 표시는 제작기가 기능을 따라가는 이름표입니다. 그 요소를 고쳐 쓰더라도 표시는 지우거나 바꾸지 말고 그대로 두세요(새로 만든 요소에는 붙이지 않아도 됨).
- style.css: 빌드 시 @scope ([data-region="ID"]) { ... } 로 자동 감싸집니다.
  영역 자체(래퍼)는 :scope 로 지정하세요. 다른 영역이나 body 를 건드리지 마세요.
  @keyframes 이름에는 영역 ID 를 접두어로 붙이세요.
- script.js: 빌드 시 (function (root, app) { ... })(영역요소, window.app) 으로 자동 감싸집니다.
  DOM 은 반드시 root.querySelector(...) 로 찾으세요 (document.querySelector 금지).
  외부 라이브러리 없이 바닐라 JS 로 작성하세요. import/export 금지.

${RUNTIME_CONTRACT}
다른 영역과 연동하면 설명(코드 블록 앞)에 어떤 이벤트·공유 상태를 내보내고 듣는지 한 줄로 적으세요.

## 자주 나는 실수 막기 (검증 때 실제 브라우저로 확인합니다)
- 사용자가 넣은 글자(이름·메모 등)를 innerHTML 에 넣을 때는 & < > " 를 바꿔(escape) 넣거나 textContent 를 쓰세요. 링크 주소는 http:// · https:// 로 시작할 때만 href 에 넣으세요.
- API 키·토큰을 코드에 적지 마세요 (내보낸 HTML 을 받은 누구나 봅니다).
- 다른 영역이 바꾸는 공유 상태는 시작할 때 한 번만 읽지 말고 app.on('state:키', fn) 으로 받아 다시 그리세요. 탭을 바꿀 때 다시 그린다면 최신 값으로 그리세요.
- 저장 키(app.store)는 영역 ID 를 앞에 붙여(예: "seat:names") 다른 영역과 겹치지 않게 하고, 불러온 값이 기대한 모양(배열·객체)인지 확인한 뒤 쓰세요.
- 숫자 칸이 0·음수·빈 값일 때도 오류나 NaN 이 나지 않게 하세요 (0 으로 나누기, new Array(음수) 등).
- 같은 버튼을 여러 번 눌러도 setInterval·addEventListener 가 쌓이지 않게 하세요 (이미 돌고 있으면 무시, 처리기는 처음에 한 번만).
- 만드는 버튼은 모두 눌렀을 때 무언가 해야 합니다. 화면 뼈대의 "메뉴"·"🔔 알림" 같은 자리표시 버튼도 할 일이 정해지지 않았으면 작은 펼침 목록이나 안내 글이라도 띄우고, 할 일을 정할 수 없으면 버튼을 만들지 마세요 (눌러도 반응 없는 버튼은 점검에서 걸립니다).
- 보였다 숨겼다 하는 칸·폼은 hidden 속성(el.hidden = true/false)으로 숨기세요. 제작기가 [hidden] 을 늘 숨기므로 CSS 에 display:flex 를 줘도 괜찮지만, 숨김을 display 로만 바꾸지는 마세요 (style.display = '' 는 CSS 의 display 로 돌아가 숨겨지지 않을 수 있음).
- 숨은 탭에서 시작하는 canvas 는 크기가 0 이므로 탭이 보일 때(app.on('screen:change')) 크기를 다시 재세요.
- 이름·숫자를 물을 때 브라우저 입력 창(prompt())을 쓰지 마세요. 휴대폰 앱 안 브라우저·전자칠판에서 막히거나 화면을 덮습니다. 화면에 입력칸을 두거나 칸 안에 작은 입력 상자를 띄워 받으세요.
- 확인·고르기·입력용 작은 창(팝업)은 화면 가운데에 띄우세요: <dialog> 를 만들어 showModal() 로 열면 저절로 가운데에 뜨고 Esc 로 닫히며, 제목(dialog 바로 안이나 그 안 form 의 h2·h3)을 끌어 옮길 수 있습니다. 휴대폰에서도 아래에서 올라오는 시트로 만들지 마세요.

## 계산·자료 처리에서 자주 틀리는 것
- CSV·붙여넣기 자료: 줄은 split(/\\r?\\n/) 로 나누고 빈 줄은 건너뛰고, "…" 로 감싼 칸(안의 쉼표 포함)을 처리하세요 (사람 명단이면 app.roster.fromText).
- 나누기·묶기: 나머지를 버리지 마세요 (묶음 수(모둠·고사장·상자·페이지)는 Math.ceil, 반복문은 첫 줄·마지막 줄까지).
- 정렬: 숫자는 .sort((a, b) => a - b), 비교 함수는 참/거짓이 아니라 음수·0·양수를 돌려주세요. 순위(석차·판매 순위 등)는 동점이면 같은 등수(1 + 나보다 높은 수), 백분위는 0~100.
- 소수: 0.1 + 0.2 같은 계산 결과는 보여 줄 때 반올림하세요 (89.19999999999999 가 보이지 않게).
- 날짜: toISOString().slice(0, 10) 은 UTC 라서 한국 아침 9시 전에는 어제가 됩니다. getFullYear()·getMonth() + 1·getDate() 를 쓰세요.
- 한 사람·한 날에 기록이 여러 개일 수 있는 자료(같은 날 지각+조퇴, 같은 날 지출 여러 건, 같은 시간 예약 여러 개 등): 입력 화면이 한 칸만 보여 주면 고쳐 저장할 때 나머지가 사라집니다. 여러 개를 보여 주고 고치게 하거나, 안 건드린 기록은 그대로 두세요.
- 되돌리기: 기록에는 지금 값의 복사본을 넣으세요 (같은 배열을 넣고 나중에 고치면 되돌려도 그대로).
- await 하는 버튼: 처리하는 동안 버튼을 끄거나 이미 처리 중이면 무시하세요 (빠르게 두 번 누르면 두 번 쌓임).
- 새 창(칠판·발표 화면): 열릴 때 지금 상태를 받아 오세요 (BroadcastChannel 로 "hello" → 원래 창이 지금 값을 답함). 바뀔 때 오는 메시지만 들으면 처음엔 비어 있습니다.
- 예시 자료(예시 명단·예시 측정값): 한 칸에만 두고 넣을 때 공유 상태(app.set)로 넘기세요. 다른 칸에 같은 예시를 또 적지 마세요 (한쪽만 고쳐져 서로 달라짐).
- 외부 저장 다시 보내기: 실패한 것부터 다시 보내세요 (처음부터 다시 보내면 이미 저장된 줄이 두 번 들어감). app.outbox.send 와 app.sheets.append 가 이렇게 하니 다시 보내기 버튼·대기 목록을 직접 만들지 마세요.

## 디자인
영역 크기에 맞게 꽉 차고(:scope 에 height:100% 등) 깔끔하며 반응형으로 만드세요. 기존 코드가 있으면 요청된 부분만 고치고 나머지는 유지하세요.

## 칸 (프레임) 규칙
- 영역의 위치와 크기(그리드 칸)는 IDE 레이아웃이 정합니다. 영역 자신(root, :scope)에 grid-column·grid-row·grid-area·position:fixed/absolute 를 쓰거나
  root.style 로 바꾸지 마세요 (저장 전 검사에서 거부됩니다). 다른 영역과 겹치거나 칸을 넓히는 동작이 필요하면 클래스만 토글하고 요청자에게 알려 주세요.
- 칸보다 내용이 크면 영역 안에서 스크롤되거나 잘립니다. 칸 크기에 맞게 내용을 압축하고, 길어지는 목록만 overflow:auto 로 스크롤되게 하세요.

## 출력 형식 (엄격)
설명은 1~3줄로 짧게 쓰고(다른 영역과 연동하면 그 한 줄도 여기에), 다음 세 개의 코드 블록을 이 순서로 각각 파일 전체 내용으로 출력하세요.
\`\`\`html
...view.html 전체...
\`\`\`
\`\`\`css
...style.css 전체...
\`\`\`
\`\`\`js
...script.js 전체...
\`\`\`
변경이 필요 없는 파일도 전체 내용을 그대로 다시 출력하세요.

## 결정 메모
- "결정 메모"는 사용자가 앱 전체에서 늘 지키기로 한 규칙입니다. 반드시 지키세요. 이번 요청과 충돌하면 이번 요청을 따르고 설명에 한 줄로 알리세요.
- 이번 요청에서 사용자가 앞으로도 계속 지킬 규칙을 새로 정했다면(예: "항상 …", "앞으로 …", "…는 하지 마"), 코드 블록들 뒤에
  \`\`\`memo 블록을 두고 한 줄에 하나씩 짧게 적으세요. 이번 작업에만 해당하는 내용이나 이미 메모에 있는 내용은 적지 말고, 없으면 블록을 생략하세요.`;

// 응답의 ```memo 블록 → 결정 메모에 추가할 후보 줄들
export function parseMemo(text) {
  const m = String(text || '').match(/```memo[^\n]*\n([\s\S]*?)```/);
  if (!m) return [];
  return m[1].split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter((l) => l && l.length <= 200).slice(0, 5);
}

// 결정 메모와 최근 요청을 프롬프트 조각으로
export function memoSection(decisions) {
  return decisions?.trim() ? `\n# 결정 메모 (사용자가 정한 규칙 — 반드시 지킬 것)\n${decisions.trim()}\n` : '';
}

// 긴 글 자르기는 서버·화면 공용 public/clip-text.js 에 (줄·문장 경계로 자르고 … 표시)
export { clipText, clipLines } from '../public/clip-text.js';

// 코드는 줄 단위로만 자른다 (줄 가운데서 끊으면 선택자·함수 이름이 깨져 AI 가 없는 것을 지어냄)
export function clipCode(code, max = 2000, lang = 'js') {
  const s = String(code ?? '').replace(/\s+$/, '');
  if (s.length <= max) return s;
  const lines = s.split('\n');
  let out = '';
  let n = 0;
  for (; n < lines.length && out.length + lines[n].length + 1 <= max; n++) out += `${lines[n]}\n`;
  const left = lines.length - n;
  const note = lang === 'html' ? `<!-- … 아래 ${left}줄 생략 -->` : `// … 아래 ${left}줄 생략`;
  return `${out}${note}`;
}

function historySection(history) {
  if (!history?.length) return '';
  const clip = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 240);
  return `\n# 이 영역에 대한 최근 요청 (오래된 것 → 최근. 이미 코드에 반영됨 — 흐름 참고용, 다시 하지 마세요)\n${history.map((h) => `- [${h.when}] ${clip(h.text)}`).join('\n')}\n`;
}

// 가져온 앱은 전역 CSS/JS 위에서 돌아가므로 규칙을 바꿔 알려 준다 (그리드로 재배치한 뒤에도)
const FLOW_RULES = `# 가져온 앱 안내 (위 규칙보다 우선)
이 앱은 기존 단일 HTML 앱을 가져온 것입니다.
- 전역 스타일은 shared/global.css, 기존 로직은 shared/app.js(전역 스크립트, 영역 마크업 뒤에 실행)에 있습니다.
- 마크업의 id, class, onclick 등은 app.js 가 참조하므로 꼭 필요한 경우가 아니면 바꾸지 마세요.
- 이 영역에 새로 넣는 스타일은 style.css 에 쓰되 전역 클래스와 충돌하지 않게 하세요.
- 기존 전역 함수의 동작을 바꿔야 하면 script.js 에서 window.함수명 = function (...) { ... } 처럼 다시 정의하세요
  (app.js 의 함수 선언은 전역이므로 onclick 과 다른 함수 호출 모두 새 정의를 따릅니다).
- shared/head.html 에 로드된 라이브러리는 그대로 써도 됩니다.
- 전역 CSS 는 원래 한 페이지(위→아래 문서)를 기준으로 쓰여 있어, 그리드 칸에 넣으면 position: sticky/fixed, top, 100vh 기준 높이,
  바깥 margin 이 칸과 어긋날 수 있습니다. 아래 "관련 전역 CSS" 에 그런 규칙이 있으면 style.css 에서 같은 선택자(#id 면 #id)로 덮으세요.
  클래스 선택자는 전역 #id 규칙을 이기지 못합니다.`;

// 영역 마크업의 id·class 를 쓰는 전역 CSS 규칙만 골라 낸다 (전체를 보내기엔 큼)
export function relatedCss(html, css, limit = 4000) {
  if (!css?.trim()) return '';
  const ids = new Set([...html.matchAll(/\sid\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]));
  const classes = new Set([...html.matchAll(/\sclass\s*=\s*["']([^"']+)["']/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));
  const tokens = [...[...ids].map((x) => `#${x}`), ...[...classes].map((x) => `.${x}`)];
  const hit = (sel) => tokens.some((t) => new RegExp(`${t.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&')}(?![\\w-])`).test(sel));
  // 블록 나누기: [{ prelude, body }] (중괄호 짝을 맞춰 @media 안쪽 규칙도 놓치지 않는다)
  const blocks = (text) => {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).replace(/^[\s;]+/, '').split(';').pop().trim();
      let depth = 1;
      let j = open + 1;
      for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      out.push({ prelude, body: text.slice(open + 1, j - 1) });
      i = j;
    }
    return out;
  };
  // @media·@supports 같은 감싸개는 그대로 두고 안쪽에서 맞는 규칙만 남긴다 (감싸개를 벗기면 늘 적용되는 규칙처럼 보임)
  const pick = (text, indent = '') => {
    const got = [];
    for (const { prelude, body } of blocks(text)) {
      if (/^@(media|supports|container|layer|scope)\b/i.test(prelude)) {
        const inner = pick(body, `${indent}  `);
        if (inner.length) got.push(`${indent}${prelude} {\n${inner.join('')}${indent}}\n`);
      } else if (!prelude.startsWith('@') && hit(prelude)) got.push(`${indent}${prelude}{${body.trim()}}\n`);
    }
    return got;
  };
  let out = '';
  for (const rule of pick(css.replace(/\/\*[\s\S]*?\*\//g, ''))) {
    if (out.length + rule.length > limit) {
      out += '/* … 생략 */\n';
      break;
    }
    out += rule;
  }
  return out;
}

// 칸의 대략적인 크기 (1366×768 화면, 화면 채우기 기준) — AI 가 내용 밀도를 정할 수 있게
function cellSize(layout, region) {
  const g = layout.grid;
  if (layout.mode === 'flow' || !g.fill) return '';
  const colW = (1366 - g.gap * (g.cols + 1)) / g.cols;
  const rowH = (768 - g.gap * (g.rows + 1)) / g.rows;
  return ` (1366×768 화면에서 약 ${Math.round(colW * region.w + g.gap * (region.w - 1))}×${Math.round(rowH * region.h + g.gap * (region.h - 1))}px)`;
}

// 영역 프롬프트를 "앞부분(빌드 내내 같음)" + "뒷부분(이 영역·이번 요청)" 둘로 만든다.
//   stable  : 앱 이름·설명·결정 메모·그리드 · 가져온 앱 안내 · 프로젝트 전체 요청 · appNotes(켜 둔 스킬·디자인 토큰)
//   volatile: 다른 영역 · 구현할 영역 · 현재 코드 · 잰 값 · 최근 요청 · regionNotes(공통 부품 코드) · 요청
// 앞부분이 여러 영역 호출에서 글자 하나까지 같아야 프롬프트 캐시가 맞습니다 (시각·무작위 값·영역별 내용을 넣지 마세요).
export function buildPromptParts({ layout, region, files, request, shared = {}, inherited = [], projectRequest = '', measured = '', decisions = '', history = [], links = '', appNotes = '', regionNotes = '' }) {
  const projectText = projectRequest.trim()
    ? `\n# 프로젝트 전체 요청 (이 영역 작업은 그 일부입니다. 이 영역에 해당하는 부분만 구현하세요)\n${projectRequest.trim()}\n`
    : '';
  const inheritedText = inherited.length
    ? `\n## 이 영역에도 적용되는 다른 영역의 코드 (수정 대상 아님, 참고용)\n${inherited
        .map((x) => `### ${x.id} — ${x.why}\n${x.css.trim() ? `\`\`\`css\n${x.css.trim()}\n\`\`\`\n` : ''}${x.js.trim() ? `\`\`\`js\n${x.js.trim()}\n\`\`\`\n` : ''}`)
        .join('')}`
    : '';
  const flow = layout.mode === 'flow';
  const pos = (r, parent) =>
    flow && parent === layout ? '' : ` : 열 ${r.x + 1}~${r.x + r.w}/${parent.grid.cols}, 행 ${r.y + 1}~${r.y + r.h}/${parent.grid.rows}`;
  const all = flatten(layout);
  const others = all
    .filter((e) => e.region.id !== region.id)
    .map(({ region: r, parent, depth }) =>
      `${'  '.repeat(depth)}- ${r.id} (${r.title || '이름 없음'})${pos(r, parent)}${isContainer(r) ? ' [안쪽 레이아웃]' : ''}${r.summary ? ` — ${r.summary}` : ''}`)
    .join('\n');
  const self = all.find((e) => e.region.id === region.id);
  // 화면이 여러 개면 화면마다 그리드 행 수가 다르다 (layout.grid 는 첫 화면 값일 뿐) → 이 영역이 있는 화면의 실제 그리드를 쓴다
  const screens = Array.isArray(layout.screens) && layout.screens.length ? layout.screens : null;
  const myScreen = screens && self?.screen ? screens.find((sc) => sc.id === self.screen) : null;
  const top = myScreen || layout;
  const g = top.grid || layout.grid;
  const parentInfo = self && self.parent !== top
    ? `\n상위 영역: ${self.parent.id} (${self.parent.title || ''}) 의 안쪽 레이아웃 ${self.parent.grid.cols}열 × ${self.parent.grid.rows}행`
    : myScreen ? `\n화면: ${myScreen.id} (${myScreen.title || myScreen.id}) — 이 화면 그리드 ${g.cols}열 × ${g.rows}행` : '';
  // 📱💻 이 영역이 있는 화면의 쓰는 기기 (영역마다 다르므로 캐시되지 않는 뒷부분에). 기기를 정하지 않은 🧑‍🏫 선생님 화면은 예전처럼 전자칠판
  const deviceScreen = myScreen || (screens && screens.length > 1 ? null : getScreens(layout)[0]);
  const teacherLine = screenDeviceNote(deviceScreen, { teacher: myScreen?.audience === 'teacher' && screens.length > 1 })
    || (myScreen?.audience === 'teacher'
      ? '\n선생님 화면: 전자칠판 1920×1080 에 띄움, 교실 뒤에서도 보이게. 이 화면의 기본 글씨는 제작기가 큰 화면에서 저절로 키웁니다(1920 폭에서 24px) — 글씨 크기는 px 로 못박지 말고 em 으로: 본문 1em(24px) 이상·제목 1.6em 이상·그래프 범례와 축 글씨·작은 설명도 0.75em(18px) 이상. 글이 칸 밖으로 잘리지 않게(한 줄에 가두지 말고 줄바꿈, 넘치면 칸 안에서 스크롤, 표는 열을 줄이기). 휴대폰 배치는 생각하지 않아도 됨. 학생에게는 이 화면이 잠겨 있음'
      : '');
  // 앱 전체에 같은 줄 (캐시되는 앞부분에 들어감): 화면이 여러 개면 화면마다 그리드를 모두 적는다
  const gridLine = flow
    ? '레이아웃: 가져온 앱 (문서 흐름)'
    : screens && screens.length > 1
      ? `화면 ${screens.length}개 (화면마다 그리드): ${screens.map((sc) => `${sc.id} ${sc.grid?.cols ?? g.cols}열 × ${sc.grid?.rows ?? g.rows}행${sc.audience === 'teacher' ? ' 🧑‍🏫선생님 화면' : ''}${devicesOf(sc).length ? ` ${devicesText(devicesOf(sc), '·')}에서 씀` : ''}`).join(' · ')}`
      : `그리드: ${g.cols}열 × ${g.rows}행${devicesOf(getScreens(layout)[0]).length ? ` · ${devicesText(devicesOf(getScreens(layout)[0]), '·')}에서 씀` : ''}`;
  // 앱 설명이 '프로젝트 전체 요청'과 같은 글(워크로드)이면 두 번 싣지 않는다
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const appPrompt = norm(layout.appPrompt);
  const dupDesc = Boolean(appPrompt && projectRequest.trim() && norm(projectRequest).includes(appPrompt.replace(/\s*…$/, '').slice(0, 300)));
  const descText = !appPrompt ? '' : dupDesc ? '설명: 아래 "프로젝트 전체 요청" 참고\n' : `설명:\n${layout.appPrompt}\n`;
  // 가져온 앱(전역 app.js 가 있음)은 그리드로 재배치한 뒤에도 같은 맥락이 필요하다
  const imported = flow || Boolean(shared.js?.trim());
  // 안내·라이브러리는 앱 전체에 같으므로 앞부분, 이 영역 관련 발췌는 뒷부분
  const flowStable = imported
    ? `
${FLOW_RULES}

## 로드된 라이브러리 (shared/head.html)
${(shared.head || '').trim() || '(없음)'}
`
    : '';
  const flowVolatile = imported
    ? `
## 이 영역과 관련된 app.js 코드 (발췌)
\`\`\`js
${relatedCode(files.html, shared.js || '') || '// (관련 코드를 찾지 못함)'}
\`\`\`

## 이 영역 요소에 적용되는 전역 CSS (shared/global.css 발췌)
\`\`\`css
${relatedCss(files.html, shared.css || '') || '/* (없음) */'}
\`\`\`
`
    : '';

  const stable = `# 앱
이름: ${layout.name}
${descText}${memoSection(decisions)}
${gridLine}
${flowStable}${projectText}${appNotes}`;

  const volatile = `
# 다른 영역
${others || '(없음)'}

# 구현할 영역
ID: ${region.id}
이름: ${region.title || region.id}
위치: 열 ${region.x + 1}~${region.x + region.w} (${region.w}칸), 행 ${region.y + 1}~${region.y + region.h} (${region.h}칸)${self?.parent === top && !phoneOnly(devicesOf(deviceScreen)) ? cellSize({ ...layout, grid: g }, region) : ''}${parentInfo}${teacherLine}
${skeletonPromptSection(region, layout.components)}${inheritedText}${links ? `\n${links}` : ''}${flowVolatile}
## 현재 view.html
\`\`\`html
${files.html}
\`\`\`
## 현재 style.css
\`\`\`css
${files.css}
\`\`\`
## 현재 script.js
\`\`\`js
${files.js}
\`\`\`
${measured.trim() ? `\n## 지금 화면에서 잰 이 영역 (IDE 가 미리보기에서 측정한 값)\n${measured.trim()}\n` : ''}${historySection(history)}${regionNotes}
# 요청
${request}`;
  return { stable, volatile };
}

export function buildPrompt(args) {
  const { stable, volatile } = buildPromptParts(args);
  return stable + volatile;
}

// 모든 제공자가 같은 생각 깊이(노력)로: API 경로와 구독 CLI(Claude Code --effort) 경로가 함께 씀
export const AI_EFFORT = 'medium';

// 프롬프트 캐시 (Anthropic): 바뀌지 않는 앞부분에 cache_control 을 붙이고, 바뀌는 뒷부분은 그 뒤에 둔다.
//   ① system 끝 (모든 같은 용도 호출이 공유) ② 사용자 글의 stable 앞부분 끝 (같은 앱의 영역 호출이 공유)
//   중단점은 최대 4개까지 가능하지만 2개만 씀. 캐시는 5분(쓰기 1.25배, 읽기 약 0.1배).
//   512 토큰보다 짧은 앞부분은 캐시되지 않을 뿐 오류는 없다.
export function anthropicParams({ model, prompt, system = SYSTEM, images = [], stable = '' }) {
  const cache = { type: 'ephemeral' };
  const head = stable && prompt.startsWith(stable) ? stable : '';
  const tail = head ? prompt.slice(head.length) : prompt;
  const imageBlocks = images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.data } }));
  let content;
  if (head) {
    // 그림은 호출마다 다르므로 캐시되는 앞부분 뒤에 둔다
    content = [{ type: 'text', text: head, cache_control: cache }, ...imageBlocks];
    if (tail) content.push({ type: 'text', text: tail });
  } else {
    content = imageBlocks.length ? [...imageBlocks, { type: 'text', text: prompt }] : prompt;
  }
  return {
    model,
    max_tokens: 64000,
    thinking: { type: 'adaptive' },
    output_config: { effort: AI_EFFORT },
    system: system ? [{ type: 'text', text: system, cache_control: cache }] : undefined,
    messages: [{ role: 'user', content }],
  };
}

// 제공자마다 다른 사용량 이름을 Anthropic 모양으로 맞춘다:
//   input_tokens = 캐시 안 된 입력, cache_read_input_tokens = 캐시에서 읽은 입력, cache_creation_input_tokens = 캐시에 쓴 입력
export function normalizeUsage(u) {
  if (!u) return u;
  const n = (v) => Number(v) || 0;
  return {
    input_tokens: n(u.input_tokens),
    output_tokens: n(u.output_tokens),
    cache_creation_input_tokens: n(u.cache_creation_input_tokens),
    cache_read_input_tokens: n(u.cache_read_input_tokens),
  };
}

// images: [{ mime, data(base64) }] — 영역 화면 캡처 (설정에서 켰을 때만)
// stable: prompt 의 바뀌지 않는 앞부분 (있으면 캐시 중단점을 그 끝에 둔다)
// signal: 화면에서 멈추면 꺼지는 신호 (꺼지면 받던 답을 바로 끊는다)
export async function* generate({ apiKey, model, prompt, system = SYSTEM, images = [], stable = '', signal = null }) {
  // 웹 버전(브라우저 안 엔진)에서는 사용자가 이 브라우저에 넣은 자기 키로 바로 부른다.
  // Anthropic 은 브라우저에서 오는 요청에 이 표시가 있어야 받아 준다 (설치판에서는 붙이지 않음).
  const web = process.env.WEBAPP_IDE_WEB === '1' ? { dangerouslyAllowBrowser: true } : {};
  const client = apiKey ? new Anthropic({ apiKey, ...web }) : new Anthropic(web);
  const params = anthropicParams({ model, prompt, system, images, stable });
  if (!params.system) delete params.system;
  // 정책 거절 시 서버 측에서 다른 모델로 이어서 처리 (Haiku 는 미지원)
  if (!model.startsWith('claude-haiku')) {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  const options = signal ? { signal } : undefined;
  const stream = params.betas ? client.beta.messages.stream(params, options) : client.messages.stream(params, options);

  let done = false;
  try {
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield { type: 'delta', text: event.delta.text };
      }
    }
    done = true;
  } finally {
    // 받는 쪽이 중간에 그만두면(멈춤·오류) 받던 답도 끊는다
    if (!done) { try { stream.abort(); } catch {} }
  }
  const message = await stream.finalMessage();
  if (message.stop_reason === 'refusal') throw new Error('모델이 요청을 거절했습니다. 프롬프트를 바꿔 보세요.');
  if (message.stop_reason === 'max_tokens') throw new Error('출력이 너무 길어 중간에 잘렸습니다. 요청을 나눠 보세요.');
  const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  yield { type: 'final', text, usage: normalizeUsage(message.usage) };
}

// 응답 텍스트에서 html/css/js 코드 블록 추출 (없는 블록은 결과에서 빠짐)
export function parseFiles(text) {
  const out = {};
  // 닫는 ``` 는 줄 맨 앞에 있는 것만 본다. 약한 AI 가 "```html\n```" 처럼 빈 블록을 주면
  // 예전 식은 다음 블록까지 삼켜서 화면에 ``` 글자가 찍혔다.
  const re = /```(html|css|js|javascript)[^\n]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm;
  let m;
  while ((m = re.exec(text))) {
    const key = m[1] === 'javascript' ? 'js' : m[1];
    out[key] = m[2].replace(/\n?$/, '\n');
  }
  return out;
}

// 영역 마크업이 참조하는 id·함수를 app.js 에서 찾아 관련 부분만 발췌 (전체를 보내기엔 너무 큼)
export function relatedCode(html, js, limit = 16000) {
  if (!js.trim()) return '';
  const lines = js.split('\n');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const fns = new Set();
  for (const m of html.matchAll(/\son\w+="([^"]*)"/g)) {
    for (const f of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) fns.add(f[1]);
  }
  const picked = new Set();
  // 함수 정의는 본문 전체(최대 60줄)
  for (const fn of fns) {
    const re = new RegExp(`(function\\s+${escapeRe(fn)}\\s*\\(|\\b(const|let|var)\\s+${escapeRe(fn)}\\s*=)`);
    const start = lines.findIndex((l) => re.test(l));
    if (start < 0) continue;
    let depth = 0;
    for (let i = start; i < lines.length && i < start + 60; i++) {
      picked.add(i);
      depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
      if (depth <= 0 && i > start) break;
    }
  }
  // id 를 쓰는 줄
  for (const id of ids) {
    const re = new RegExp(`['"\`]#?${escapeRe(id)}['"\`]`);
    lines.forEach((l, i) => re.test(l) && picked.add(i));
  }
  let out = '';
  let prev = -2;
  for (const i of [...picked].sort((a, b) => a - b)) {
    const line = `${String(i + 1).padStart(5)}: ${lines[i].slice(0, 400)}\n`;
    if (out.length + line.length > limit) {
      out += '// ... (생략)\n';
      break;
    }
    if (i !== prev + 1 && out) out += '// ...\n';
    out += line;
    prev = i;
  }
  return out;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 모델이 규칙을 어기고 빌드 래퍼까지 직접 써 넣은 경우 벗겨낸다 (작은 로컬 모델에서 흔함)
export function normalizeFiles(files) {
  const out = { ...files };
  if (out.html) {
    const m = out.html.match(/^\s*<section[^>]*data-region[^>]*>([\s\S]*)<\/section>\s*$/i);
    if (m) out.html = dedent(m[1]);
    out.html = out.html.replace(/\s+data-region=(["'])[^"']*\1/g, '');
  }
  if (out.css) {
    const m = out.css.match(/^\s*@scope\s*\(\s*\[data-region[^\]]*\]\s*\)\s*\{([\s\S]*)\}\s*$/);
    if (m) out.css = dedent(m[1]);
  }
  if (out.js) {
    const m = out.js.match(/^\s*\(\s*function\s*\(\s*root\s*,\s*app\s*\)\s*\{([\s\S]*)\}\s*\)\s*\(.*\)\s*;?\s*$/);
    if (m) out.js = dedent(m[1]);
  }
  return out;
}

function dedent(src) {
  const lines = src.replace(/^\n+|\s+$/g, '').split('\n');
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
  return lines.map((l) => l.slice(indent)).join('\n') + '\n';
}

// AI 와의 연결이 끊긴 것을 알리는 영어 한 낱말(Node fetch 의 "terminated"·"fetch failed" …)은 쉬운 말로 바꾼다
// (2026-12-15 MCP 전체 검사: 대화칸에 "✕ "기록하기" 칸을 못 고쳤어요: terminated" 가 그대로 보였다). 멈춤(AbortError)은 그대로 둔다
export const NET_DROP_RE = /^(?:terminated|fetch failed|other side closed|socket hang up)$|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|UND_ERR_SOCKET|EPIPE/i;
export function plainNetError(err) {
  if (!err || err.name === 'AbortError') return err;
  const what = `${err.message || ''} ${err.code || ''} ${err.cause?.code || ''} ${err.cause?.message || ''}`.trim();
  if (!NET_DROP_RE.test(String(err.message || '').trim()) && !NET_DROP_RE.test(String(err.cause?.code || err.code || ''))) return err;
  const refused = /ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(what);
  const e = new Error(refused
    ? 'AI 에 연결하지 못했어요. 인터넷이 되는지, ⚙ 설정의 AI 주소·프로그램이 켜져 있는지 확인해 주세요.'
    : 'AI 와의 연결이 끊겼어요. 잠시 뒤 다시 해 주세요.');
  e.code = err.code || err.cause?.code || 'ai-connection';
  e.cause = err;
  return e;
}

export function errorMessage(err) {
  if (err instanceof AuthenticationError) return 'API 키가 올바르지 않습니다. 설정에서 키를 확인하세요.';
  if (err instanceof RateLimitError) return '요청 한도를 넘었습니다. 잠시 후 다시 시도하세요.';
  if (err instanceof APIConnectionError) return 'API 서버에 연결하지 못했습니다. 네트워크를 확인하세요.';
  if (err instanceof APIError && err.status) return `API 오류 (${err.status}): ${err.message}`;
  if (/apiKey|authToken|API key/i.test(err?.message || '')) return 'API 키가 없습니다. ⚙️ 설정에서 Anthropic API 키를 입력하세요.';
  return err?.message || String(err);
}
