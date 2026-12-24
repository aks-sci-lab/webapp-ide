// 🧭 초보 길잡이 (순수 함수 — 브라우저·서버 공용)
// 바이브 코딩을 모르는 사람도 원하는 디자인·기능을 얻도록:
//  1) 앱 종류 카드 → 2) 눌러서 고르는 질문 → 3) 눈으로 보고 고르는 디자인 → 4) 쉬운 말 요청서 확인 → 만들기
//  5) 만든 뒤 요청서 항목마다 👍/👎 → 👎 이유를 골라 고치기 지시로 바꾼다.
// 대화창 쪽: 막연한 요청("예쁘게", "안 돼")은 AI 에게 보내기 전에 고르기 팝업으로 구체화하고,
//            AI 답의 어려운 말은 쉬운 말(원래 말)로 바꾼다.

import { LAB_TEMPLATES, labTemplate, detectTemplate, templateItems, templateShare, TEMPLATE_KEEP } from './lab-templates.js';
import { understood, SERIAL_SAID } from './guide-understood.js';
import { planScreens, labUseDefault, labHandoff, handoffLines, screenPlanSuffix, deviceRuleLine, normalizeDevices, isSchoolSpec, phoneOnly } from './screen-devices.js';

export { LAB_TEMPLATES, labTemplate, detectTemplate };

// ───────────── 앱 종류 ─────────────
// screens[].items: 기본으로 들어가는 기능(쉬운 말). 질문의 선택지가 기능을 더한다.
export const APP_KINDS = [
  {
    id: 'attendance', icon: '✅', title: '출결·명단', example: '우리 반 출석을 휴대폰으로 체크하고 월별로 모아 보기',
    purpose: '학급 학생의 출결을 날마다 체크하고 모아 보는 앱',
    screens: [
      { id: 'today', title: '오늘 출결', items: ['명단에서 학생마다 출결 버튼 한 번에 누르기', '오늘 출석·결석 인원 요약'] },
      { id: 'summary', title: '모아 보기', items: ['날짜를 골라 지난 출결 다시 보기'] },
      { id: 'roster', title: '명단 관리', items: ['학생 추가·이름 고치기·빼기'] },
    ],
  },
  {
    id: 'grades', icon: '📊', title: '성적·평가', example: '수행평가 점수를 넣으면 합계와 등급이 바로 나오기',
    purpose: '학생 점수를 넣으면 합계·평균·등급을 계산해 보여 주는 앱',
    screens: [
      { id: 'input', title: '점수 넣기', items: ['학생마다 평가 항목 점수 칸', '잘못 넣은 점수(만점 초과·빈칸) 표시'] },
      { id: 'result', title: '결과 보기', items: ['합계·평균이 자동으로 계산된 표'] },
      { id: 'setting', title: '평가 설정', items: ['평가 항목 이름·만점 정하기'] },
    ],
  },
  {
    id: 'quiz', icon: '🎮', title: '퀴즈·문제 풀기', example: '학생이 퀴즈를 풀고 바로 점수와 오답을 확인',
    purpose: '학생이 문제를 풀고 바로 결과를 확인하는 퀴즈 앱',
    screens: [
      { id: 'play', title: '문제 풀기', items: ['한 문제씩 크게 보여 주기', '몇 번째 문제인지 진행 막대'] },
      { id: 'result', title: '결과', items: ['맞힌 개수와 점수', '다시 풀기 버튼'] },
      { id: 'editor', title: '문제 만들기', items: ['문제·보기·정답 넣고 고치기'] },
    ],
  },
  {
    id: 'poll', icon: '📮', title: '설문·투표', example: '학급 회의 안건을 투표하고 결과를 그래프로',
    purpose: '질문을 만들고 투표를 받아 결과를 바로 보여 주는 앱',
    screens: [
      { id: 'vote', title: '투표하기', items: ['질문과 보기를 크게 보여 주고 눌러서 투표'] },
      { id: 'result', title: '결과', items: ['보기마다 몇 표인지'] },
      { id: 'make', title: '질문 만들기', items: ['질문·보기 추가하고 고치기', '결과 처음부터 다시 하기(확인 후)'] },
    ],
  },
  {
    id: 'classtools', icon: '⏱', title: '수업 도구', example: '타이머, 발표자 뽑기, 모둠 나누기를 한 화면에',
    purpose: '수업 시간에 칠판 화면에 띄워 쓰는 도구 모음',
    screens: [
      { id: 'tools', title: '도구', items: ['도구를 큰 버튼으로 골라 바로 쓰기'] },
      { id: 'roster', title: '명단', items: ['우리 반 명단 넣어 두기'] },
    ],
  },
  {
    id: 'schedule', icon: '📅', title: '일정·할 일', example: '학년 행사 일정과 내 할 일을 달력으로',
    purpose: '일정과 할 일을 정리하고 놓치지 않게 보여 주는 앱',
    screens: [
      { id: 'list', title: '할 일', items: ['할 일 추가·완료 체크·지우기'] },
      { id: 'calendar', title: '달력', items: ['날짜마다 일정 표시'] },
    ],
  },
  {
    id: 'record', icon: '📝', title: '관찰·기록장', example: '학생 관찰 내용을 날짜별로 적고 학생별로 모아 보기',
    purpose: '날짜별로 기록을 남기고 사람·날짜별로 모아 보는 기록장',
    screens: [
      { id: 'write', title: '기록하기', items: ['날짜·대상·내용 적고 저장'] },
      { id: 'list', title: '모아 보기', items: ['지난 기록 목록'] },
    ],
  },
  {
    id: 'lab', icon: '🧪', title: '과학 실험 수업', example: '모둠별로 측정값을 적고 그래프·추세선으로 비교한 뒤 보고서까지',
    appTitle: '실험 수업 도우미',
    purpose: '과학 실험 수업에서 준비·안전 점검 → 측정 기록 → 그래프 분석 → 결과 정리를 한 앱으로',
    screens: [
      { id: 'prep', title: '실험 준비', items: ['오늘 실험 목표·준비물 보기(실험을 골라 바꾸기)'] },
      { id: 'measure', title: '측정 기록', items: ['모둠을 골라 측정값 표에 적기(단위가 붙은 열 이름)', '빈칸·글자·튀는 값은 색으로 표시'] },
      { id: 'analysis', title: '그래프 분석', items: ['실험·모둠을 골라 측정값 그래프 보기'] },
      { id: 'report', title: '결과 정리', items: ['결론·오차 원인 적는 칸', '모둠 결과 한눈에 비교'] },
    ],
  },
  {
    id: 'custom', icon: '✏️', title: '직접 적을래요', example: '가게·가계부·모임 예약 등 무엇이든',
    purpose: '',
    screens: [{ id: 'main', title: '메인 화면', items: [] }],
  },
];

// "직접 적을래요"에서 눌러 바로 채우는 예시 (학교 밖 앱도 된다는 것을 보여 줌). 누른 뒤 고쳐 써도 된다
export const IDEA_EXAMPLES = [
  { icon: '☕', label: '가게 주문·재고', text: '작은 가게에서 주문을 받아 금액을 계산하고, 하루 매출과 재료 재고를 관리하기. 재고가 모자라면 알려 주기' },
  { icon: '💰', label: '가계부', text: '집 수입·지출을 적고 분류별로 얼마 썼는지 그래프로 보고, 예산을 넘으면 알려 주기' },
  { icon: '🏸', label: '모임·예약', text: '동호회 회원 명단과 회비 납부를 체크하고, 날짜·시간별 장소 예약이 겹치지 않게 받기' },
  { icon: '📦', label: '물품 대여', text: '물품을 누가 언제 빌려 갔는지 적고, 반납 날짜가 지나면 빨갛게 보여 주기' },
  { icon: '🧪', label: '실험 기록', text: '실험 결과를 모둠별로 적고 그래프로 비교하기' },
];

// ───────────── 질문 모음 ─────────────
// 선택지: { id, label, icon?, desc?, feature?, screen?, skills?, text?, design? }
//  feature: 요청서에 들어갈 기능(쉬운 말) · screen: 들어갈 화면 id(없으면 첫 화면)
//  text: 요청서 "알아 둘 점"에 들어갈 문장 · skills: 켤 스킬 · design: 디자인 추천에 쓰는 힌트
// merge: 여러 개 고른 보기를 기능 하나로 묶는 글('{}' 자리에 "출석·지각"처럼 들어감)
const Q = (id, q, type, options, def, extra = {}) => ({ id, q, type, options, default: def, ...extra });

export const KIND_QUESTIONS = {
  attendance: [
    Q('marks', '어떤 걸 표시할까요?', 'many', [
      { id: 'present', label: '출석', icon: '🟢', feature: '출석 표시' },
      { id: 'late', label: '지각', icon: '🟡', feature: '지각 표시' },
      { id: 'early', label: '조퇴', icon: '🟠', feature: '조퇴 표시' },
      { id: 'absent', label: '결석', icon: '🔴', feature: '결석 표시와 사유(질병·인정·기타) 고르기' },
      { id: 'skip', label: '결과', icon: '⚪', feature: '결과(수업 빠짐) 표시' },
    ], ['present', 'late', 'early', 'absent'], { merge: '학생마다 누르는 출결 버튼: {}' }),
    Q('roster', '학생 명단은 어떻게 넣을까요?', 'one', [
      { id: 'file', label: '엑셀·표 파일 올리기', icon: '📄', feature: '엑셀·CSV 명단 파일을 올려 한 번에 넣기', screen: 'roster', skills: ['roster'] },
      { id: 'paste', label: '복사해서 붙여넣기', icon: '📋', feature: '이름 목록을 붙여넣어 한 번에 넣기', screen: 'roster', skills: ['roster'] },
      { id: 'type', label: '한 명씩 입력', icon: '⌨️', feature: '이름을 한 명씩 입력해 추가', screen: 'roster' },
    ], ['file']),
    Q('views', '어떻게 모아 볼까요?', 'many', [
      { id: 'month', label: '월별 표', icon: '🗓', feature: '한 달 출결을 학생×날짜 표로 보기', screen: 'summary' },
      { id: 'student', label: '학생별 합계', icon: '🧑', feature: '학생별 지각·결석 횟수 합계', screen: 'summary' },
      { id: 'print', label: '인쇄용 표', icon: '🖨', feature: '출결 표 인쇄하기', screen: 'summary', skills: ['print'] },
    ], ['month', 'student']),
  ],
  grades: [
    Q('calc', '무엇을 계산할까요?', 'many', [
      { id: 'sum', label: '합계·평균', icon: '➕', feature: '학생별 합계와 평균', screen: 'result', skills: ['grades'] },
      { id: 'weight', label: '반영 비율 환산', icon: '⚖️', feature: '항목마다 반영 비율(%)로 환산한 점수', screen: 'result', skills: ['grades'] },
      { id: 'rank', label: '석차·등급', icon: '🏅', feature: '석차(동점은 같은 등수)와 등급', screen: 'result', skills: ['grades'] },
      { id: 'stats', label: '항목별 통계', icon: '📈', feature: '항목별 평균·최고·최저 점수', screen: 'result', skills: ['grades'] },
    ], ['sum']),
    Q('input', '점수는 어떻게 넣을까요?', 'one', [
      { id: 'type', label: '앱에서 직접 입력', icon: '⌨️', feature: '표 칸에 바로 점수 입력(엔터로 다음 칸)', screen: 'input' },
      { id: 'file', label: '엑셀 파일 올리기', icon: '📄', feature: '엑셀·CSV 점수 파일을 올려 한 번에 넣기', screen: 'input', skills: ['grades'] },
    ], ['type']),
    Q('show', '결과는 어떻게 보여 줄까요?', 'many', [
      { id: 'table', label: '표', icon: '📋', feature: '점수 높은 순·이름 순으로 바꿔 보는 표', screen: 'result' },
      { id: 'chart', label: '그래프', icon: '📊', feature: '점수 분포 막대그래프', screen: 'result' },
      { id: 'card', label: '학생별 성적표 인쇄', icon: '🖨', feature: '학생 한 명씩 성적표 인쇄', screen: 'result', skills: ['print'] },
    ], ['table']),
  ],
  quiz: [
    Q('types', '문제 종류는요?', 'many', [
      { id: 'choice', label: '객관식', icon: '🔘', feature: '보기 4~5개 중 고르는 객관식' },
      { id: 'ox', label: 'O / X', icon: '⭕', feature: 'O·X 문제' },
      { id: 'short', label: '단답형', icon: '✍️', feature: '짧게 답을 적는 단답형(띄어쓰기 무시하고 채점)' },
    ], ['choice', 'ox'], { merge: '문제 종류: {}' }),
    Q('after', '다 풀고 나면?', 'many', [
      { id: 'explain', label: '바로 정답·해설', icon: '💡', feature: '한 문제 풀 때마다 정답과 해설 보여 주기', screen: 'play' },
      { id: 'wrong', label: '오답 노트', icon: '📒', feature: '틀린 문제만 모아 다시 풀기', screen: 'result' },
      { id: 'timer', label: '시간 제한', icon: '⏱', feature: '문제마다 시간 제한', screen: 'play', skills: ['timer'] },
      { id: 'rank', label: '점수 순위', icon: '🏆', feature: '이 기기에서 푼 사람들 점수 순위', screen: 'result' },
    ], ['explain', 'wrong']),
    Q('author', '문제는 어떻게 만들까요?', 'one', [
      { id: 'app', label: '앱에서 직접', icon: '⌨️', feature: '앱 안에서 문제 추가·고치기', screen: 'editor' },
      { id: 'file', label: '표 파일로 한꺼번에', icon: '📄', feature: '엑셀·CSV 문제 파일 올리기(문제·보기·정답 열)', screen: 'editor', skills: ['formScan'] },
      { id: 'ai', label: 'AI가 만들어 줌', icon: '🤖', feature: '주제를 적으면 AI가 문제 초안 만들기(고친 뒤 저장)', screen: 'editor', skills: ['aiChat'] },
    ], ['app']),
  ],
  poll: [
    Q('qtype', '어떤 식으로 답하나요?', 'many', [
      { id: 'one', label: '하나 고르기', icon: '🔘', feature: '보기 하나 고르기' },
      { id: 'many', label: '여러 개 고르기', icon: '☑️', feature: '보기 여러 개 고르기' },
      { id: 'text', label: '짧은 글', icon: '💬', feature: '짧은 의견 적기' },
      { id: 'star', label: '별점', icon: '⭐', feature: '별 1~5개로 점수 주기' },
    ], ['one'], { merge: '답하는 방법: {}' }),
    Q('join', '어떻게 참여하나요?', 'one', [
      { id: 'pass', label: '한 기기를 돌려 가며', icon: '📱', feature: '한 기기에서 차례로 투표(누를 때마다 화면 초기화)', screen: 'vote' },
      // 교실 Wi-Fi 로 선생님 컴퓨터에 모으는 길(📋 칠판에 모으기 + 교실 모드)도 보이게 — 예전에는 구글 시트 길만 있었다 (2026-12-15 앱 5개 시뮬)
      { id: 'board', label: '각자 기기 → 선생님 컴퓨터', icon: '📋', desc: '교실 Wi-Fi · 수업 코드만 넣으면 돼요', feature: '학생은 각자 기기에서 수업 코드를 넣고 투표, 표는 선생님 컴퓨터(교실 모드)로 바로 모여 칠판 화면에 보이기(가입·인터넷 없이 같은 Wi-Fi 에서)', screen: 'vote', skills: ['classBoard'] },
      { id: 'qr', label: 'QR 찍고 각자 휴대폰', icon: '🔳', desc: '구글 시트에 모아요 (구글 계정 필요)', feature: 'QR 코드를 띄우고 각자 휴대폰에서 투표(구글 시트에 모음)', screen: 'make', skills: ['qr', 'sheets'] },
    ], ['pass']),
    Q('show', '결과는요?', 'many', [
      { id: 'bar', label: '막대그래프', icon: '📊', feature: '결과 막대그래프', screen: 'result' },
      { id: 'pct', label: '비율(%)', icon: '％', feature: '보기마다 비율(%)', screen: 'result' },
      { id: 'big', label: '칠판에 크게', icon: '📺', feature: '칠판·TV에 띄우는 큰 결과 화면', screen: 'result', design: 'big' },
      { id: 'hide', label: '끝날 때까지 숨기기', icon: '🙈', feature: '투표가 끝날 때까지 결과 숨기기', screen: 'result' },
    ], ['bar', 'pct']),
  ],
  classtools: [
    Q('tools', '어떤 도구가 필요해요?', 'many', [
      { id: 'timer', label: '타이머', icon: '⏱', feature: '큰 숫자 타이머(1·3·5분 버튼, 끝나면 소리)', skills: ['timer'] },
      { id: 'pick', label: '발표자 뽑기', icon: '🎯', feature: '명단에서 발표자 무작위 뽑기(뽑힌 사람 다시 안 나오게)' },
      { id: 'groups', label: '모둠 나누기', icon: '👥', feature: '명단을 원하는 모둠 수로 고르게 나누기', skills: ['groups'] },
      { id: 'seats', label: '자리 바꾸기', icon: '🪑', feature: '자리표 무작위로 바꾸고 인쇄', skills: ['groups', 'print'] },
      { id: 'qr', label: 'QR 띄우기', icon: '🔳', feature: '주소를 넣으면 QR 코드 크게 띄우기', skills: ['qr'] },
    ], ['timer', 'pick', 'groups']),
    Q('roster', '명단은 어떻게 넣을까요? (여러 개 골라도 돼요)', 'many', [
      { id: 'file', label: '엑셀·표 파일', icon: '📄', feature: '명단 파일 올리기', screen: 'roster', skills: ['roster'] },
      { id: 'paste', label: '붙여넣기', icon: '📋', feature: '이름 목록 붙여넣기', screen: 'roster', skills: ['roster'] },
      { id: 'number', label: '번호만(1~30번)', icon: '🔢', feature: '이름 대신 번호만 쓰기(인원 수만 입력)', screen: 'roster' },
    ], ['paste']),
  ],
  schedule: [
    Q('what', '무엇을 관리할까요?', 'many', [
      { id: 'todo', label: '할 일 체크', icon: '☑️', feature: '할 일 완료 체크와 오늘 완료율', screen: 'list' },
      { id: 'due', label: '마감일', icon: '⏰', feature: '마감일과 마감 임박(3일 이내) 강조', screen: 'list' },
      { id: 'repeat', label: '매주 반복', icon: '🔁', feature: '매주 반복되는 일정', screen: 'calendar' },
      { id: 'tag', label: '분류(업무·수업·개인)', icon: '🏷', feature: '분류별 색과 분류로 걸러 보기', screen: 'list' },
    ], ['todo', 'due']),
    Q('view', '어떻게 볼까요?', 'many', [
      { id: 'today', label: '오늘 목록', icon: '📋', feature: '오늘 할 일 목록', screen: 'list' },
      { id: 'week', label: '이번 주', icon: '🗓', feature: '이번 주 일정 한눈에', screen: 'calendar' },
      { id: 'month', label: '한 달 달력', icon: '📅', feature: '한 달 달력', screen: 'calendar' },
    ], ['today', 'month']),
  ],
  record: [
    Q('what', '무엇을 기록하나요?', 'one', [
      { id: 'observe', label: '학생 관찰', icon: '👀', feature: '학생을 골라 관찰 내용 적기', screen: 'write' },
      { id: 'counsel', label: '상담', icon: '💬', feature: '상담 날짜·학생·내용·후속 조치 적기', screen: 'write' },
      { id: 'lab', label: '실험 결과', icon: '🧪', feature: '실험 날짜·모둠·측정값 적기', screen: 'write' },
      { id: 'reading', label: '독서', icon: '📚', feature: '책 제목·읽은 날·느낀 점 적기', screen: 'write' },
    ], ['observe']),
    Q('how', '어떻게 적나요?', 'many', [
      { id: 'text', label: '짧은 글', icon: '✍️', feature: '짧은 글 적기', screen: 'write' },
      { id: 'check', label: '체크 항목', icon: '☑️', feature: '자주 쓰는 항목은 눌러서 체크', screen: 'write' },
      { id: 'photo', label: '사진 붙이기', icon: '📷', feature: '사진 한 장 붙이기(작게 줄여 저장)', screen: 'write' },
    ], ['text', 'check']),
    Q('find', '나중에 어떻게 찾나요?', 'many', [
      { id: 'person', label: '사람별로', icon: '🧑', feature: '사람별로 모아 보기', screen: 'list' },
      { id: 'search', label: '낱말 검색', icon: '🔎', feature: '낱말로 찾기', screen: 'list' },
      { id: 'export', label: '파일로 내보내기', icon: '📤', feature: '엑셀에서 여는 CSV 파일로 내보내기', screen: 'list' },
      { id: 'print', label: '인쇄', icon: '🖨', feature: '고른 기록 인쇄', screen: 'list', skills: ['print'] },
    ], ['person', 'search']),
  ],
  lab: [
    Q('measure', '측정값은 어떻게 얻나요?', 'many', [
      { id: 'type', label: '보고 직접 적기', icon: '⌨️', desc: '자·저울·온도계', feature: '측정값을 표 칸에 바로 적기(엔터로 다음 칸, 휴대폰은 숫자 자판)', screen: 'measure' },
      { id: 'sensor', label: '센서 장치(블루투스·USB)', icon: '📶', desc: 'micro:bit·아두이노 (무선 또는 USB 선)', feature: '모둠마다 센서 장치를 연결해 값이 자동으로 들어오기(장치 없을 때 연습용 가짜 장치)', screen: 'measure', skills: ['bluetooth'] },
      { id: 'camera', label: '휴대폰 카메라로 맥박', icon: '❤', desc: '손가락을 카메라에', feature: '휴대폰 뒤 카메라·플래시에 손가락을 덮어 맥박 그림과 심박수 재기(카메라 없으면 연습용 맥박·손목 맥박 직접 세기)', screen: 'measure', skills: ['cameraPulse'] },
      { id: 'motion', label: '휴대폰 기울기·흔들림', icon: '📱', desc: '진자·낙하·빗면', feature: '휴대폰 움직임 센서로 기울기·흔들림·가속도 재기(센서 없으면 연습용 값)', screen: 'measure', skills: ['phoneMotion'] },
      { id: 'sound', label: '마이크로 소리', icon: '🎤', desc: '크기 dB·높이 Hz', feature: '마이크로 소리 크기(dB)와 높이(진동수 Hz) 재기(마이크 없으면 연습용 소리)', screen: 'measure', skills: ['micSound'] },
      { id: 'light', label: '빛 세기', icon: '💡', desc: '빛 센서·카메라', feature: '휴대폰으로 빛의 세기 재기(빛 센서가 없으면 카메라 밝기로 어림, 연습용 값)', screen: 'measure', skills: ['lightMeter'] },
      { id: 'repeat', label: '여러 번 재서 평균', icon: '🔁', feature: '같은 조건을 여러 번 재서 평균 (몇 번인지는 실험 틀을 따름)', screen: 'measure', skills: ['labGraph'] },
      { id: 'timer', label: '시간 재며 측정', icon: '⏱', feature: '측정용 초시계·타이머(이 실험에 맞게: 걸린 시간 재기, 또는 정해진 시간마다 값 적기 알림)', screen: 'measure', skills: ['timer'] },
      { id: 'photo', label: '사진·관찰 메모', icon: '📷', feature: '관찰 사진 한 장과 짧은 메모 붙이기(작게 줄여 저장)', screen: 'measure' },
    ], ['type', 'repeat']),
    Q('graph', '결과는 어떻게 분석할까요?', 'many', [
      { id: 'fit', label: '그래프와 추세선', icon: '📈', desc: '비례·일차·이차', feature: '산점도에 추세선(비례·일차·이차 중 고르기)과 식·R²', screen: 'analysis', skills: ['labGraph'] },
      { id: 'compare', label: '모둠끼리 비교', icon: '👥', feature: '모둠마다 다른 색으로 한 그래프에 겹쳐 비교', screen: 'analysis', skills: ['labGraph'] },
      { id: 'error', label: '이론값과 오차율', icon: '🎯', feature: '이론값을 넣으면 기울기에서 구한 값과 오차율(%) 계산', screen: 'analysis', skills: ['labGraph'] },
      { id: 'live', label: '실시간 그래프', icon: '📉', desc: '센서 값이 바로 그려짐', feature: '측정하는 동안 값이 들어오는 대로 그래프가 그려지기', screen: 'analysis', skills: ['labGraph'] },
    ], ['fit', 'compare']),
    Q('flow', '수업 진행도 도와줄까요?', 'many', [
      { id: 'safety', label: '안전 점검', icon: '🦺', feature: '실험 전 안전 수칙 체크(그 실험에 맞는 항목으로: 불·약품은 보안경·장갑, 운동·몸 재기는 몸 상태·넓은 자리 등, 실험마다 고치기)', screen: 'prep' },
      { id: 'steps', label: '단계 안내', icon: '🪜', feature: '실험 순서를 한 단계씩 크게 보여 주기(지금 단계 표시)', screen: 'prep' },
      { id: 'groups', label: '모둠 나누기', icon: '🎲', feature: '명단으로 실험 모둠 편성(역할: 측정·기록·발표)', screen: 'prep', skills: ['groups', 'roster'] },
      // 선생님이 보는 것이라 학생 화면(결과 정리)이 아니라 따로 생기는 선생님 수업 화면(칠판)에 (주인 말 2026-12-16 "학생용 화면과 교사용 화면을 따로")
      { id: 'board', label: '모둠 진행판', icon: '📺', feature: '모둠마다 지금 몇 단계인지 선생님 화면에 한눈에', screen: 'board', screenAdd: 'board', skills: ['timer', 'classBoard'] },
    ], ['safety', 'steps']),
    Q('result', '결과는 어떻게 남길까요?', 'many', [
      { id: 'report', label: '보고서 인쇄', icon: '🖨', feature: '가설·측정값 표·그래프·결론이 들어간 A4 실험 보고서 인쇄', screen: 'report', skills: ['print'] },
      { id: 'csv', label: '엑셀 파일로', icon: '📄', feature: '측정값을 엑셀에서 여는 CSV 로 내려받기', screen: 'report', skills: ['labGraph'] },
      { id: 'png', label: '그래프 그림 저장', icon: '🖼', feature: '그래프를 그림(PNG)으로 저장', screen: 'analysis', skills: ['labGraph'] },
      { id: 'sheet', label: '선생님께 모으기', icon: '🟩', desc: '구글 시트', feature: '모둠 결과를 구글 시트 한곳에 모으기(학생 이름 대신 모둠·번호)', screen: 'report', skills: ['sheets'] },
      // 주인 요청(2026-12-09): 보고서를 AI 와 대화하며 쓰고, 붙여넣기 감점·질문(프롬프트) 평가·결론 디펜스 평가까지
      { id: 'aiReport', label: 'AI 와 보고서 쓰기', icon: '💬', desc: '붙여넣기 감점·디펜스', feature: '보고서(가설·방법·결과·결론·검토)를 직접 쓰면서 AI 도우미에게 물어보기(AI 는 답을 대신 써 주지 않고 생각을 도움). 붙여넣은 글자는 표시·감점, 학생이 한 질문을 AI 가 평가, 마지막에 결론·검토를 AI 심사 위원이 질문하는 디펜스식 평가, 점수표', screen: 'report', screenTitle: '보고서 쓰기', skills: ['aiChat'] },
    ], ['report', 'csv']),
  ],
  custom: [
    Q('parts', '꼭 있어야 할 것을 골라 주세요', 'many', [
      { id: 'list', label: '목록 보기', icon: '📋', feature: '항목 목록 보기' },
      { id: 'form', label: '입력 칸', icon: '⌨️', feature: '입력 칸에 적고 저장' },
      { id: 'search', label: '검색', icon: '🔎', feature: '낱말로 찾기' },
      { id: 'chart', label: '그래프', icon: '📊', feature: '숫자를 그래프로 보기' },
      { id: 'file', label: '파일 올리기', icon: '📄', feature: '엑셀·CSV 파일 올려 읽기', skills: ['formScan'] },
      { id: 'print', label: '인쇄', icon: '🖨', feature: '화면 인쇄', skills: ['print'] },
    ], ['list', 'form']),
  ],
};

// 모든 앱에 공통으로 묻는 것 (종류별 질문 뒤에)
export const COMMON_QUESTIONS = [
  // 학교 밖(가게·가계부·모임)에서도 맞는 말로. id 는 예전 요청서와 맞추려고 그대로 둔다
  Q('who', '누가 쓰나요?', 'one', [
    { id: 'me', label: '나만 써요', icon: '🙋', desc: '선생님·사장님·총무 혼자', text: '한 사람이 관리하며 쓰는 앱' },
    { id: 'team', label: '여럿이 같이', icon: '👥', desc: '가족·동료·운영진', text: '여러 사람이 함께 적고 보는 앱. 누가 적었는지 고를 수 있게' },
    { id: 'both', label: '관리자와 쓰는 사람', icon: '🧑‍🏫', desc: '선생님과 학생, 가게와 손님', text: '관리하는 사람과 쓰는 사람(학생·손님·회원)이 함께 쓰는 앱. 쓰는 사람이 관리 기능(설정·지우기)을 실수로 누르지 않게 숨기거나 잠금' },
    { id: 'students', label: '쓰는 사람만', icon: '🧒', desc: '학생·손님이 직접', text: '관리자 없이 쓰는 사람(학생·손님·회원)이 직접 쓰는 앱. 글은 짧고 쉽게, 버튼은 크게', design: 'big' },
  ], ['me']),
  Q('device', '주로 어디서 열까요?', 'many', [
    { id: 'phone', label: '휴대폰', icon: '📱', text: '휴대폰 세로 화면에서 한 손으로 쓰기 쉽게(버튼은 손가락으로 누르기 좋게 크게, 옆으로 밀리는 화면 없이)', design: 'phone' },
    { id: 'tablet', label: '태블릿', icon: '📟', text: '태블릿 가로·세로 화면 모두에서 보기 좋게' },
    { id: 'pc', label: '컴퓨터', icon: '💻', text: '컴퓨터 화면에서 넓게 보기' },
    { id: 'tv', label: '큰 화면(TV·칠판)', icon: '📺', text: 'TV·전자칠판·매장 모니터에 띄워 멀리서도 보이게(글씨 크게)', design: 'big' },
  ], ['pc', 'phone']),
  Q('save', '적은 자료는 어떻게 남길까요?', 'one', [
    { id: 'local', label: '이 기기에 자동 저장', icon: '💾', desc: '추천 · 백업 파일로 옮길 수 있어요', text: '적은 자료는 이 기기에 자동 저장하고, 백업 파일로 내려받기·불러오기', skills: ['backup'] },
    { id: 'sheets', label: '구글 시트에도', icon: '🟩', desc: '여러 기기에서 모아 보기', text: '자료를 구글 시트에도 저장해 여러 기기에서 모아 보기', skills: ['backup', 'sheets'] },
    { id: 'board', label: '선생님 컴퓨터로 모으기', icon: '📋', desc: '교실 Wi-Fi · 수업 코드만', text: '학생 기기에서 낸 자료를 선생님 컴퓨터(교실 모드)로 모아 큰 화면에 보이기 — 가입·인터넷 없이 같은 Wi-Fi 에서 수업 코드만 넣고. 이 기기에도 자동 저장', skills: ['backup', 'classBoard'] },
    { id: 'none', label: '남기지 않아도 돼요', icon: '🫧', text: '자료는 저장하지 않음(새로고침하면 처음부터)' },
  ], ['local']),
];

export const DONT_KNOW = { id: '__auto', label: '잘 모르겠어요', icon: '🤷', desc: '추천대로 할게요' };

// 학생이 쓰는 화면과 선생님이 쓰는 화면이 함께 있는 종류 (퀴즈 풀기·투표하기 ↔ 문제·질문 만들기)
const STUDENT_KINDS = new Set(['quiz', 'poll']);
// 질문의 처음 고른 값(추천). 몇몇은 앞의 답·앱 종류를 보고 정한다 (주인 기준 2026-12-16)
//  - 실험 수업 '누가 어디서': 학생은 노트북·태블릿 + 선생님 큰 화면 화면을 따로, 휴대폰 센서로 재면 모둠 휴대폰도
//  - 퀴즈·설문의 '누가 쓰나요': 관리자(선생님)와 쓰는 사람(학생) — 학생 화면과 선생님 화면을 따로 만들게
export function defaultFor(q, answers = {}, kind = '') {
  if (!q) return [];
  if (q.id === 'use' && (q.options || []).some((o) => o.id === 'groupPhone')) return labUseDefault(answers);
  if (q.id === 'who' && STUDENT_KINDS.has(kind) && (q.options || []).some((o) => o.id === 'both')) return ['both'];
  return [...(q.default || [])];
}

// 실험 수업은 "누가·어느 기기" 두 질문 대신 하나로 묻는다 (질문 수를 줄이려고). 저장은 묻지 않고 자동 저장(실험실은 인터넷이 끊길 수 있음)
// 처음 고른 값은 측정 방법을 보고 정한다(defaultFor → screen-devices.js labUseDefault, 주인 기준 2026-12-16):
// 학생은 노트북·태블릿 + 선생님 큰 화면(전자칠판) 화면을 따로, 휴대폰 센서로 재면 모둠 휴대폰도 (그 휴대폰은 측정 화면에만)
export const LAB_USE = Q('use', '누가 어디서 쓰나요? (여러 개 골라도 돼요)', 'many', [
  { id: 'groupPhone', label: '모둠이 휴대폰으로', icon: '📱', desc: '학생이 직접 재고 적어요', text: '모둠 학생이 휴대폰으로 직접 측정·기록 — 휴대폰에서 쓰는 화면만 휴대폰 세로 화면에 맞춰 한 손으로(버튼 크게, 옆으로 밀리는 화면 없이)', design: 'phone' },
  { id: 'tablet', label: '모둠마다 태블릿·노트북', icon: '💻', desc: '넓은 화면에서 표와 그래프를 함께', text: '모둠마다 태블릿·노트북 한 대로 — 그 기기에서 쓰는 화면은 가로 화면에서 표와 그래프를 나란히' },
  // 예전에는 '모둠 휴대폰 + 선생님 큰 화면' 한 칸이라 태블릿과 칠판을 함께 고를 수 없었다 (LED 실험 시뮬, 2026-12-09) → 여러 개 고르기로
  { id: 'board', label: '선생님 큰 화면(전자칠판)도', icon: '📺', desc: '칠판에 식·단계·모둠 결과', text: '선생님은 전자칠판·TV 에 실험 식과 단계, 모둠 결과를 크게 모아 보여 주기(멀리서 보이는 글씨, 모둠 값은 📋 칠판에 모으기로 수업 코드만 넣고 바로 모으고, Wi-Fi 가 막힌 교실을 위해 결과 파일로 모으는 길도 함께). 학생 화면과 같은 앱이면 선생님 화면에는 모둠 고르기·입력 칸을 숨기기', screenAdd: 'board', skills: ['timer', 'classBoard'] },
  { id: 'teacher', label: '선생님 혼자', icon: '🧑‍🏫', desc: '시연·모둠 값 받아 적기', text: '선생님이 컴퓨터에서 모둠 값을 받아 적고 칠판에 크게 띄우기(글씨 크게)', design: 'big' },
], ['tablet', 'board']);
const LAB_SAVE = Q('save', '적은 자료는 어떻게 남길까요?', 'one', [
  { id: 'local', label: '이 기기에 자동 저장', icon: '💾', text: '측정값은 적는 즉시 이 기기에 자동 저장하고, 백업 파일로 내려받기·불러오기', skills: ['backup'] },
], ['local']);

export function questionsFor(kind) {
  const list = kind === 'lab' ? [...KIND_QUESTIONS.lab, LAB_USE, LAB_SAVE] : [...(KIND_QUESTIONS[kind] || KIND_QUESTIONS.custom), ...COMMON_QUESTIONS];
  return list.map((q) => JSON.parse(JSON.stringify(q)));
}

// 🧪 짧은 실험 길잡이: 실험 틀을 골랐으면 3개(측정·결과·누가 어디서), 직접 정하면 그래프까지 4개만 묻는다.
// 안 묻는 것(그래프 모양·수업 진행·저장)은 틀의 값이나 추천으로 채우고, 요청서에서 끌어 옮기거나 지울 수 있다.
export function labQuestions(templateId = '') {
  const ids = labTemplate(templateId) ? ['measure', 'result', 'use'] : ['measure', 'graph', 'result', 'use'];
  const all = questionsFor('lab');
  return ids.map((id) => all.find((q) => q.id === id));
}

// 실험 틀의 처음 고른 값 (사용자가 바꿀 수 있음)
export function templateAnswers(templateId) {
  const t = labTemplate(templateId);
  return t ? JSON.parse(JSON.stringify(t.answers)) : {};
}

// ───────────── 디자인 고르기 (눈으로 보고 고름) ─────────────
export const DESIGN_MOODS = [
  { id: 'calm', label: '차분한 파랑', tokens: { '--bg': '#f4f6fb', '--surface': '#ffffff', '--text': '#1c2333', '--muted': '#64748b', '--primary': '#3b5bdb', '--border': '#dfe4ee' } },
  { id: 'fresh', label: '산뜻한 초록', tokens: { '--bg': '#f2faf6', '--surface': '#ffffff', '--text': '#15302a', '--muted': '#5f7a70', '--primary': '#0f9d6b', '--border': '#d5ebe1' } },
  { id: 'warm', label: '따뜻한 주황', tokens: { '--bg': '#fff8f1', '--surface': '#ffffff', '--text': '#3a2618', '--muted': '#8a6f5c', '--primary': '#e8590c', '--border': '#f1e0d0' } },
  { id: 'cute', label: '귀여운 분홍', tokens: { '--bg': '#fff5f8', '--surface': '#ffffff', '--text': '#3b1f2b', '--muted': '#8f6878', '--primary': '#e64980', '--border': '#f6dbe5' } },
  { id: 'mono', label: '깔끔한 흑백', tokens: { '--bg': '#f7f7f8', '--surface': '#ffffff', '--text': '#111111', '--muted': '#6b6b6b', '--primary': '#222222', '--border': '#e2e2e2' } },
  { id: 'night', label: '어두운 화면', tokens: { '--bg': '#14161c', '--surface': '#1e2129', '--text': '#eef0f5', '--muted': '#9aa2b2', '--primary': '#7c9cff', '--border': '#2e3340' } },
];
export const DESIGN_SIZES = [
  { id: 'normal', label: '보통', px: 15 },
  { id: 'big', label: '크게', px: 18 },
  { id: 'huge', label: '아주 크게(TV·칠판)', px: 22 },
];
export const DESIGN_CORNERS = [
  { id: 'round', label: '둥글게', px: 16 },
  { id: 'soft', label: '살짝 둥글게', px: 8 },
  { id: 'square', label: '반듯하게', px: 2 },
];
export const DESIGN_NAVS = [
  { id: 'bottom', label: '아래 탭', desc: '휴대폰 앱처럼 화면 아래에 탭 막대', rule: '화면 이동은 휴대폰 앱처럼 화면 아래쪽에 고정된 탭 막대(아이콘+짧은 이름)로' },
  { id: 'top', label: '위쪽 탭', desc: '제목 아래에 탭 줄', rule: '화면 이동은 제목 아래 가로 탭 줄로(지금 탭은 색으로 표시, 탭만 있는 영역으로 — 휴대폰에서는 제작기가 화면 아래로 옮겨 붙임)' },
  { id: 'side', label: '왼쪽 메뉴', desc: '컴퓨터용 왼쪽 메뉴', rule: '화면 이동은 왼쪽 세로 메뉴로(화면마다 맨 왼쪽에 좁고 긴 메뉴 영역 하나, 메뉴만 있는 영역으로 — 휴대폰에서는 제작기가 이 영역을 버튼 한 줄 높이로 줄여 맨 위에 둠)' },
  { id: 'one', label: '한 화면에 모두', desc: '스크롤로 내려 보기', rule: '화면을 나누지 않고 한 페이지에 차례로 놓고 스크롤로 보기' },
];

const pick = (list, id) => list.find((x) => x.id === id) || list[0];

// 답을 보고 디자인 추천 (사용자가 바꿀 수 있다)
export function suggestDesign(answers = {}, kind = '') {
  const hints = new Set();
  for (const q of questionsFor(kind)) {
    for (const id of answers[q.id] || []) {
      const o = q.options.find((x) => x.id === id);
      if (o?.design) hints.add(o.design);
    }
  }
  const phoneOnly = (answers.device || []).length === 1 && hints.has('phone');
  // 실험 수업에서 모둠 태블릿·노트북도 쓰면 휴대폰은 측정 화면에만 쓰이므로 위쪽 탭 (휴대폰에서는 제작기가 탭을 아래로 옮겨 붙임)
  const labWide = kind === 'lab' && (answers.use || []).includes('tablet');
  return {
    mood: kind === 'quiz' || kind === 'classtools' || kind === 'lab' ? 'fresh' : kind === 'poll' ? 'warm' : 'calm',
    size: hints.has('big') ? 'big' : 'normal',
    corner: kind === 'quiz' || answers.who?.includes('students') ? 'round' : 'soft',
    nav: labWide ? 'top' : hints.has('phone') && !hints.has('big') ? 'bottom' : phoneOnly ? 'bottom' : 'top',
  };
}

export function normalizeDesign(d = {}) {
  return {
    mood: pick(DESIGN_MOODS, d.mood).id,
    size: pick(DESIGN_SIZES, d.size).id,
    corner: pick(DESIGN_CORNERS, d.corner).id,
    nav: pick(DESIGN_NAVS, d.nav).id,
  };
}

// 공통 CSS 에 넣을 변수 값
export function designTokens(design) {
  const d = normalizeDesign(design);
  return {
    ...pick(DESIGN_MOODS, d.mood).tokens,
    '--radius': `${pick(DESIGN_CORNERS, d.corner).px}px`,
    '--font-size': `${pick(DESIGN_SIZES, d.size).px}px`,
  };
}

// 공통 CSS 의 길잡이 블록: 변수(:root) + 변수를 실제로 쓰는 기본 규칙. 다시 고르면 이 블록만 바뀐다.
export function designCssBlock(design) {
  const d = normalizeDesign(design);
  const t = designTokens(d);
  const dark = d.mood === 'night';
  const vars = Object.entries(t).map(([k, v]) => `  ${k}: ${v};`).join('\n');
  return `/* @guide-design:start (🧭 길잡이에서 고른 디자인 — 다시 고르면 이 부분만 바뀝니다) */
:root {
${vars}
  color-scheme: ${dark ? 'dark' : 'light'};
}
body { background: var(--bg); color: var(--text); font-size: var(--font-size); line-height: 1.55; }
button, input, select, textarea { font-size: inherit; border-radius: var(--radius); }
button { min-height: 44px; }
/* @guide-design:end */`;
}

export function upsertDesignCss(css, design) {
  const block = designCssBlock(design);
  const s = String(css || '');
  const re = /\/\* @guide-design:start[\s\S]*?@guide-design:end \*\//;
  // 뒤에 둬야 앞쪽의 테마 변수보다 이긴다
  return re.test(s) ? s.replace(re, block) : `${s.trim()}\n\n${block}\n`.replace(/^\n+/, '');
}

// 영역 AI 에게 늘 가는 결정 메모 줄
export function designDecisionLines(design) {
  const d = normalizeDesign(design);
  const mood = pick(DESIGN_MOODS, d.mood);
  return [
    `- [디자인 길잡이] 분위기 "${mood.label}": 색은 직접 쓰지 말고 반드시 var(--primary)·var(--bg)·var(--surface)·var(--text)·var(--muted)·var(--border), 알림 색은 var(--ok)·var(--warn)·var(--danger), 모둠·계열 색은 var(--c1)~var(--c6) 를 쓸 것 (그래야 나중에 분위기를 바꾸면 바로 바뀜)`,
    `- [디자인 길잡이] 글씨 ${pick(DESIGN_SIZES, d.size).label}: 글씨 크기는 var(--font-size) 기준 em 으로, 모서리는 var(--radius)`,
    `- [디자인 길잡이] ${pick(DESIGN_NAVS, d.nav).rule}`,
    '- [디자인 길잡이] 쉬운 말: 화면 글은 코딩 용어 없이 짧은 우리말로, 버튼에는 아이콘과 짧은 이름을 함께',
  ];
}

export function upsertDesignDecisions(decisions, design) {
  const kept = String(decisions || '').split('\n').filter((l) => !/\[디자인 길잡이\]/.test(l)).join('\n').trim();
  return `${kept ? `${kept}\n` : ''}${designDecisionLines(design).join('\n')}\n`;
}

// ───────────── 🧪 실험 수업 가이드라인 ─────────────
// 실험 수업 앱이면 결정 메모에 이 줄들을 넣는다 → 영역 AI·계획 AI·AGENTS.md 가 늘 읽는다.
// 사람이 읽는 긴 판: docs/guidelines/실험수업.md (둘을 함께 고칠 것)
export const LAB_RULES = [
  '측정값 표: 열 이름에 단위를 괄호로 (예: 시간(s), 온도(°C)). 숫자 칸은 inputmode="decimal", 엔터로 다음 칸. 빈칸·글자·튀는 값은 지우지 말고 색으로 표시하고 계산에서만 뺄 것(튀는 값은 같은 조건을 여러 번 잰 값끼리만 — 시간에 따라 변하는 곡선의 값에는 쓰지 않기)',
  '원래 측정값은 반올림하지 말고 그대로 저장하고, 화면에 보일 때만 유효숫자 3자리로. 평균·표준편차·추세선·R²·오차율은 📈 실험 그래프 모듈(app.lab)이 켜져 있으면 그것으로 계산 (직접 짜지 말 것). 계산 결과는 분석 영역 한 곳이 계산해 app.set 으로 나누고 다른 화면은 읽기만 (같은 값이 화면마다 다르지 않게)',
  '그래프: 축 이름에 단위, 점(측정값)과 추세선(점선)을 함께, 모둠마다 정해진 색 하나로 끝까지(N모둠 계열에 color: \'var(--cN)\', 칩·표도 같은 색). 추세선은 🧪 실험 틀 메모가 정한 종류를 기본으로 (틀이 없으면 비례·일차·이차 중 사람이 고르게), 식과 R² 를 그래프 아래에 쉬운 풀이와 함께 ("R² 가 1에 가까울수록 선에 잘 맞아요")',
  '자료는 실험(주제)마다, 그 안에서 모둠마다 따로 모은다. 모둠은 이름 대신 "1모둠" 처럼, 학생은 번호만으로도 쓸 수 있게. 예시 자료의 이름은 "학생01" 같은 가짜 이름',
  '실험실은 인터넷이 끊길 수 있다: 그래프·계산은 바깥 라이브러리(CDN) 없이, 적는 즉시 이 기기에 자동 저장해 새로고침·꺼짐에도 측정값이 남게. 학생 자료를 바깥(구글 시트 등)으로 보내는 것은 사람이 고른 경우에만',
  '실험 중에는 장갑 낀 손·태블릿으로 누른다: 버튼은 44px 이상, 측정 중 쓰는 버튼(기록·멈춤)은 크게, 지우기·다시 하기는 꼭 확인 팝업과 되돌리기',
  '센서 장치(📶 app.ble)·휴대폰 카메라(❤ app.pulse)·휴대폰 내장 센서(📱 app.motion·🎤 app.sound·💡 app.light)를 쓰면: 장치 없이도 연습용 가짜 장치·가짜 맥박으로 수업 흐름 전체를 시험할 수 있게, 연결이 끊겨도 받은 값은 지우지 말 것, 모둠-장치 짝을 화면에 보이게, 카메라·센서가 안 되면 쉬운 말 안내와 손으로 적는 길을 함께',
  '수업 흐름은 준비(목표·준비물·안전 점검) → 측정 → 분석 → 정리(결론·오차 원인) 순서 가운데 요청서에 있는 단계만. 요청서에 안전 점검이 있으면 모두 체크하기 전에는 측정 입력을 잠그고(app.set(\'lab:safetyOk\')), 항목과 실험 순서는 교사가 고칠 수 있게. 사람이 요청서에서 뺀 단계·기능은 이 규칙들 때문에 다시 넣지 말 것',
  '보고서 인쇄(A4): 실험 제목·모둠·날짜 → 목표·가설 → 변인(바꾼 것·잰 것·같게 한 것) → 측정값 표 → 그래프 → 계산값(이론값·오차율) → 결론 → 질문 답·오차 원인 순서. 화면 버튼은 인쇄에 나오지 않게',
  '보고서 칸: 예시는 placeholder(흐린 안내)로만 두고 칸에 진짜 글자를 미리 넣지 않기. 방법·자료 정리 칸을 따로 두고 측정값 표는 보고서에 저절로 넣기. 학생 글 칸에 AI 가 문장을 써 넣는 단추(예: 결론 첫 문장 만들기)는 만들지 말고 힌트는 칸 밖에 따로. 가설 예시에 정답을 쓰지 않기',
  '앱이 매기는 AI 평가는 "연습용 피드백 — 선생님 채점과 다를 수 있어요"로 보이기. 배점·만점은 결정 메모(선생님 채점 기준)가 정한 것만(없으면 점수 대신 의견), 붙여넣기 감점처럼 채점 기준이 정한 규칙은 결정 메모 그대로 따르기',
  '칠판(선생님) 화면: 스크롤 없이 모둠 8개까지 한눈에(표 줄·글씨를 칸 높이에 맞춰), 그래프 세로축은 값 둘레로(zero: \'x\'), 값마다 어느 방법(센서·초시계 등)으로 구했는지 이름표, 학생 화면과 같은 값. 수업 단계 타이머는 단계를 넘기면 그 단계 시간으로 바로 시작, 단계 시간은 요청서대로(선생님이 ± 로 바꾸게)',
];

export function labDecisionLines() {
  return LAB_RULES.map((r) => `- [실험 수업] ${r}`);
}

// on=false 면 실험 수업 줄만 뺀다 (다른 결정 메모는 그대로)
export function upsertLabDecisions(decisions, on = true) {
  const kept = String(decisions || '').split('\n').filter((l) => !/\[실험 수업\]/.test(l)).join('\n').trim();
  if (!on) return kept ? `${kept}\n` : '';
  return `${kept ? `${kept}\n` : ''}${labDecisionLines().join('\n')}\n`;
}

// 한 줄 설명이 실험 수업 앱인지 (길잡이에서 "🧪 과학 실험 수업으로 맞출까요?" 를 띄우고, 적용할 때 규칙을 넣는 데 씀)
// '실험' 이 들어가도 "A/B 실험"·"실험적인 디자인" 처럼 수업과 먼 말은 빼기 어렵지 않게 짧은 목록으로 둔다
const LAB_WORDS = /(과학|화학|물리|생명|지구과학|탐구)\s*(실험|수업)|실험\s*(수업|결과|기록|보고서|데이터|용|실|모둠|앱|웹앱)|측정값|측정\s*기록|추세선|오차율|센서\s*(값|실험|측정)|마이크로비트|micro:?bit|아두이노|arduino|심박\s*(수|센서|측정)|심장\s*박동|맥박\s*(측정|재기|센서)|진자\s*(실험|주기|운동)|자유\s*낙하|낙하\s*(실험|시간)|가속도\s*(센서|측정|실험)|소리\s*(크기|높이|의\s*(크기|높이))\s*(측정|재기|실험)|소음\s*(측정|실험)|진동수\s*(측정|재기)|조도\s*(측정|센서)|빛의?\s*세기|휴대폰\s*센서|스마트폰\s*센서/i;
export function detectLab(text) {
  const t = String(text || '');
  if (/A\/B\s*실험|실험적/i.test(t) && !/과학|측정|센서/.test(t)) return false;
  // "…녹는 시간을 비교하는 실험 앱" 처럼 실험 틀과 맞는 말 + 실험·측정이면 실험 수업
  return LAB_WORDS.test(t) || (/실험|측정|재는|재기/.test(t) && Boolean(detectTemplate(t)));
}

// 한 줄 설명에 센서·실시간 같은 말이 있으면 실험 수업 질문의 처음 고른 값을 맞춰 둔다 (사용자가 바꿀 수 있음)
export function labAnswersFor(text) {
  const t = String(text || '');
  const out = {};
  // 휴대폰 안에 있는 센서로 되는 실험 → 그 모듈 (여러 개면 함께). 바깥 장치 말이 없으면 '센서' 낱말만으로 블루투스를 고르지 않는다
  const phone = [];
  // 초음파 거리 센서·블루투스 장치처럼 바깥 장치로 재는 실험이면, '가속도'·'음파' 같은 낱말로 휴대폰 센서를 함께 고르지 않는다 (휴대폰을 직접 말했을 때만)
  const outside = /블루투스|bluetooth|마이크로비트|micro:?bit|아두이노|arduino|esp32|초음파|거리\s*센서/i.test(t) || SERIAL_SAID.test(t);
  const phoneSaid = /휴대폰|스마트폰|핸드폰|(^|\s)폰|마이크/.test(t);
  if (/심박|심장\s*박동|맥박/.test(t)) phone.push('camera');
  if (/진자|낙하|가속도|자이로|수평계|나침반|방위|경사각|빗면|흔들림|기울기\s*센서|(휴대폰|폰|스마트폰)\S*\s*기울/.test(t)) phone.push('motion');
  if (/소리|소음|데시벨|진동수|음높이|소리굽쇠|공명|(?<!초)음파|음속|마이크/.test(t)) phone.push('sound');
  if (outside && !phoneSaid) for (const x of ['motion', 'sound', 'light']) { const i = phone.indexOf(x); if (i >= 0) phone.splice(i, 1); }
  if (/빛의?\s*(세기|밝기)|조도|밝기\s*(측정|재|센서)|광합성|역제곱|럭스|lux/i.test(t)) phone.push('light');
  const device = outside || (/센서/.test(t) && !phone.length);
  if (device || phone.length) {
    out.measure = [...(device ? ['sensor'] : []), ...phone, 'repeat'];
    out.graph = ['fit', 'compare', 'live'];
  }
  // 적어 준 말에서 알아들은 것(guide-understood.js)과 같은 낱말로 고른다 → 화면에 ✓ 로 보인 것이 요청서에 꼭 들어가게
  const got = new Set(understood(t).map((x) => x.id));
  // AI 와 보고서 쓰기(붙여넣기 감점·질문 평가·디펜스)를 적었으면 그 보기까지 미리 고른다
  if (got.has('aiReport')) out.result = ['report', 'csv', 'aiReport'];
  else if (/보고서/.test(t)) out.result = ['report', 'csv'];
  // 누가 어디서: 적어 준 말에 기기·큰 화면이 있으면 그 보기를 미리 고른다
  // (주인 기준 2026-12-16: 센서 장치로 재면 노트북·태블릿, 휴대폰으로 재면 측정만 휴대폰이고 분석·보고서는 노트북·태블릿)
  const big = got.has('board');
  const wide = /노트북|태블릿|크롬북|패드/.test(t);
  const phoneWord = /휴대폰|스마트폰|핸드폰/.test(t);
  if (wide) out.use = [...(phoneWord ? ['groupPhone'] : []), 'tablet', ...(big ? ['board'] : [])];
  // 큰 화면 + 학생·모둠(기기는 안 적음) → 학생 기기(재는 방법에 맞는 처음 값)와 선생님 큰 화면을 함께. 학생 이야기가 없을 때만 '선생님 혼자'
  else if (big) out.use = phoneWord ? ['groupPhone', 'tablet', 'board'] : /폰|학생|모둠/.test(t) ? labUseDefault(out) : ['teacher'];
  else if (phoneWord) out.use = ['groupPhone', 'tablet', 'board'];
  return out;
}

// 실험 틀을 고른 뒤 질문의 처음 값: 틀의 값 + 적어 준 말에서 알아들은 것(센서 장치·결과 남기기·누가 어디서). prev.use 는 이미 고른 값
export function labStartAnswers(templateId, oneLiner, prev = {}) {
  const said = labAnswersFor(oneLiner);
  if (!labTemplate(templateId)) return { ...said };
  const a = templateAnswers(templateId);
  a.measure = [...new Set([...(a.measure || []), ...(said.measure || []).filter((x) => x === 'sensor')])];
  if (said.result) a.result = said.result;
  const use = prev.use || said.use;
  if (use) a.use = use;
  return a;
}

// 이 실험을 센서 장치(📶 블루투스)로 재는지: 고른 답 → 적어 준 말 → 틀의 처음 값 차례로 본다 (미리보기의 준비물·안전 점검 글을 고르는 데 씀)
export function labUsesSensor({ template = '', oneLiner = '', answers = {} } = {}) {
  if (Array.isArray(answers.measure) && answers.measure.length) return answers.measure.includes('sensor');
  return labStartAnswers(template, oneLiner).measure?.includes('sensor') || false;
}

export const isLabSpec = (spec) => Boolean(spec) && (spec.kind === 'lab' || detectLab(`${spec.oneLiner || ''} ${spec.purpose || ''}`));

// 휴대폰·태블릿에서 센서·카메라·블루투스를 쓰는 앱은 학생에게 주는 방법이 달라진다. 예전에는 다 만든 뒤 내보내기 창에서야 알았다
// (센서 수업 5개 시뮬레이션 2026-12-14: 5수업 모두 내보내기 창에서 처음 봄, 모둠 태블릿이 아이패드면 블루투스를 못 씀).
// 고를 때 바로 알린다. 요청서의 "알아 둘 점"(AI 에게 가는 글)에는 넣지 않는다 — 선생님이 알아 둘 일이라서
// text: 처음 적은 말 — USB 선(시리얼)로 잇는다고 했으면 그 안내도 (USB 는 휴대폰·태블릿에서 안 됨)
export function deviceNotices(answers = {}, text = '') {
  const m = new Set(Array.isArray(answers.measure) ? answers.measure : []);
  const use = new Set([...(Array.isArray(answers.use) ? answers.use : []), ...(Array.isArray(answers.device) ? answers.device : [])]);
  const phoneSensor = ['camera', 'motion', 'sound', 'light'].some((x) => m.has(x));
  const ble = m.has('sensor');
  const out = [];
  if (phoneSensor || (ble && ['groupPhone', 'tablet', 'phone'].some((x) => use.has(x)))) {
    out.push({ id: 'https', text: '📷 휴대폰·태블릿에서는 카메라·센서·블루투스가 https 주소로 연 앱에서만 켜져요. 앱 파일을 메신저로 보내 휴대폰에서 열면 막혀요. 다 만든 뒤 📲 나눠 주기에서 주소와 QR 을 만들 수 있어요(올릴 곳에 가입이 필요할 수 있어요). 노트북·컴퓨터의 크롬·엣지는 파일 하나로도 돼요.' });
  }
  if (ble) out.push({ id: 'ios', text: '📶 블루투스 장치는 아이폰·아이패드에서는 연결되지 않아요. 안드로이드 휴대폰·태블릿, 윈도우·크롬북·맥의 크롬·엣지에서 써 주세요.' });
  if (ble && SERIAL_SAID.test(String(text || ''))) out.push({ id: 'usb', text: '🔌 USB 선(시리얼)으로 잇는 장치는 컴퓨터(윈도우·크롬북·맥)의 크롬·엣지에서만 돼요. 휴대폰·태블릿에서는 안 되니, 그 기기로 잰다면 블루투스로 이어 주세요. 컴퓨터에서는 내보낸 파일 하나로도 돼요.' });
  return out;
}

// ───────────── 요청서 ─────────────
let seq = 0;
const fid = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;

// 보기를 고르면 따로 생기는 화면 (예: 전자칠판에 띄울 선생님 수업 화면). 학생 화면과 섞지 않고 화면 하나로 둔다
export const EXTRA_SCREENS = {
  board: {
    id: 'board', title: '수업 화면(칠판)', teacher: true, items: [
      '전자칠판에 띄울 선생님 화면: 오늘 실험 목표·실험 순서(지금 단계 강조)·남은 시간 타이머를 멀리서도 보이게 아주 큰 글씨로 (⛶ 전체 화면 버튼). 위쪽에 칠판 연결 상태와 수업 코드(학생이 보고 따라 넣게 크게 보여 주는 버튼)',
      // 예전에는 "선생님이 눌러 표시하기 — 다른 기기 값은 저절로 오지 않으니" 였다. 📋 칠판에 모으기가 생긴 뒤에도 그대로라 보고서 제출을 선생님이 손으로 눌렀다 (센서 실험 수업 시뮬레이션 2026-12-15)
      '모둠별 진행판: 모둠이 결과와 보고서를 내면 저절로 모여 "측정 ✔·보고서 ✔" 로 켜지기 (칠판이 연결되지 않은 교실을 위해 선생님이 눌러 고치기·모둠 결과 파일 불러오기도 함께)',
    ],
  },
};

// 선생님 큰 화면(칠판)과 보고서 화면이 함께 있으면: 보고서도 선생님 컴퓨터로 내게 (선생님은 제작기 교실 모드에서 읽고, 칠판에는 낸 모둠만 ✔)
export const REPORT_SUBMIT_LINE = '📤 보고서 내기: 다 쓴 보고서를 글 그대로(자르지 않고) 선생님 컴퓨터로 내기 — 선생님은 제작기 교실 모드에서 모둠 보고서를 읽고, 칠판 화면에는 낸 모둠에 "보고서 ✔" 만';

// 실험 틀이 그 실험에 맞는 줄로 바꿔 넣는 것: 질문 보기(안전 점검·단계 안내·추세선)와 종류의 기본 줄
const TPL_COVERS = new Set(['flow:safety', 'flow:steps', 'graph:fit']);
const TPL_REPLACES = /^(오늘 실험 목표·준비물 보기|실험·모둠을 골라 측정값 그래프 보기)/;

// 처음 적은 말(oneLiner)을 담는 길이. 코딩에 익숙한 사람은 계획을 길게 적어 오는데 500자에서 잘려 뒤쪽 요청이 사라졌다 (2026-12-15 앱 5개 시뮬)
export const ONE_LINER_MAX = 4000;
// 자세히 적은 요청인지 (길이·여러 줄·번호 목록) — 빈 앱 대화칸에 이런 글을 쓰면 길잡이로 바로 넘기지 않고 "적은 그대로 / 골라 가며" 를 묻는다
export const detailedRequest = (t) => {
  const s = String(t || '').trim();
  const lines = s.split(/\n/).filter((l) => l.trim()).length;
  return s.length >= 160 || lines >= 3 || /(^|\n)\s*(?:\d+[.)]|[-•*·])\s/.test(s);
};
// 너무 길면 자르되 잘렸다는 표시를 남긴다 (여러 번 불러도 같은 결과)
export const clipNote = (v, n = ONE_LINER_MAX) => {
  const t = String(v ?? '').trim();
  return t.length > n ? `${t.slice(0, n)} …(뒤 생략)` : t;
};

// { kind, oneLiner, answers:{qid:[optionId]}, questions?, design, template? } → 요청서
// screens·purpose 를 주면(AI 가 제안한 화면) 종류의 기본 화면 대신 쓴다.
export function buildSpec({ kind = 'custom', oneLiner = '', answers = {}, questions = null, design = null, title = '', screens: baseScreens = null, purpose = '', template = '' } = {}) {
  const k = APP_KINDS.find((x) => x.id === kind) || APP_KINDS.find((x) => x.id === 'custom');
  let qs = Array.isArray(questions) && questions.length ? questions : questionsFor(k.id);
  // 실험 수업: 짧은 길잡이에서 안 물은 질문도 틀·추천 값으로 채운다
  if (k.id === 'lab') qs = [...qs, ...questionsFor('lab').filter((q) => !qs.some((x) => x.id === q.id))];
  const tpl = k.id === 'lab' ? labTemplate(template) : null;
  const srcScreens = Array.isArray(baseScreens) && baseScreens.length ? baseScreens : k.screens;
  const screens = srcScreens.map((s) => ({ id: s.id, title: s.title, items: s.items.map((text) => ({ id: fid(), text })) }));
  if (tpl) {
    // 틀이 더 구체적으로 채우는 기본 줄은 뺀다 (목표·준비물 보기, 그냥 "측정값 그래프 보기")
    for (const sc of screens) sc.items = sc.items.filter((it) => !TPL_REPLACES.test(it.text));
    // 센서 장치(📶 블루투스)로 재면 준비물·안전 점검을 센서에 맞는 글로 (유리 온도계 기준 글이 나오지 않게)
    const sensor = (answers.measure?.length ? answers.measure : tpl.answers.measure || []).includes('sensor');
    for (const [sid, lines] of Object.entries(templateItems(tpl, { sensor }))) {
      const sc = screens.find((x) => x.id === sid) || screens[0];
      sc.items.unshift(...lines.map((text, i) => ({ id: fid(), text, ...(sid === 'analysis' && i === 0 ? { module: 'labGraph' } : {}) })));
    }
  }
  const notes = [];
  const skills = new Set();
  const chosen = [];
  const eff = {}; // 추천 값까지 채운 답 (화면마다 누가·어디서를 정하는 데 씀)
  const big = new Set(); // 큰 화면(칠판·TV)에 띄우는 보기를 고른 화면
  for (const q of qs) {
    const ids = answers[q.id]?.length ? answers[q.id] : defaultFor(q, answers, k.id);
    eff[q.id] = ids;
    const opts = ids.map((id) => q.options.find((o) => o.id === id)).filter(Boolean);
    for (const o of opts) if (o.design === 'big' && o.screen) big.add(o.screen);
    if (opts.length) chosen.push({ q: q.q, a: opts.map((o) => o.label) });
    if (q.merge && opts.length) {
      const sc = screens.find((x) => x.id === q.screen) || screens[0];
      sc.items.push({ id: fid(), text: q.merge.replace('{}', opts.map((o) => o.label).join('·')) });
    }
    for (const o of opts) {
      for (const s of o.skills || []) skills.add(s);
      const extra = EXTRA_SCREENS[o.screenAdd];
      if (extra && !screens.some((x) => x.id === extra.id)) screens.unshift({ id: extra.id, title: extra.title, items: extra.items.map((text) => ({ id: fid(), text })) });
      if (o.text) notes.push(o.text);
      if (o.feature && !q.merge && !(tpl && TPL_COVERS.has(`${q.id}:${o.id}`))) {
        const sc = screens.find((x) => x.id === o.screen) || screens[0];
        const mod = (o.skills || []).find((x) => MODULE_FEATURES[x]);
        if (!sc.items.some((it) => it.text === o.feature)) sc.items.push({ id: fid(), text: o.feature, ...(mod ? { module: mod } : {}) });
        // 보기가 화면의 쓰임을 바꾸면 이름도 (AI 와 보고서 쓰기 → '결과 정리' 가 아니라 '보고서 쓰기'). 종류의 처음 이름일 때만
        if (o.screenTitle && sc.id === o.screen && sc.title === srcScreens.find((x) => x.id === sc.id)?.title) sc.title = o.screenTitle;
      }
    }
  }
  if (tpl) skills.add('labGraph');
  // USB 선(시리얼)으로 잇는다고 적었으면: 📶 기능이 시리얼도 하니 그것을 쓰게 (예전에는 '블루투스'만 보고 AI 가 navigator.serial 을 직접 짰다)
  if (skills.has('bluetooth') && SERIAL_SAID.test(String(oneLiner || ''))) notes.push('센서 장치는 USB 선(시리얼)으로 잇습니다: 📶 app.ble 의 시리얼 연결(＋ 장치 추가 → 시리얼)을 쓰고, USB 가 안 되는 기기(휴대폰·태블릿·사파리)에는 쉬운 안내와 연습 장치를 함께');
  // 틀 없이 고른 실험(✏️ 다른 실험): 적어 준 실험을 첫 화면 맨 위 줄로 — 예전에는 요청서에 실험 내용이 하나도 없어
  // (약품·부피·센서 없음) 선생님이 카드 12개를 직접 써야 했다 (2026-12-14 중화 반응 시뮬레이션)
  const labLine = k.id === 'lab' && !tpl ? String(oneLiner || '').trim() : '';
  if (labLine && screens[0] && !screens[0].items.some((it) => it.text.includes(labLine))) {
    screens[0].items.unshift({ id: fid(), text: `실험: ${labLine} — 준비물·안전 점검·실험 순서·측정값 표 열(바꾸는 것·재는 것과 단위)을 이 실험에 맞게` });
  }
  const labTitle = labLine && labLine.length <= 24 && !/[,.:·—]/.test(labLine) ? (/실험$/.test(labLine) ? labLine : `${labLine} 실험`) : '';
  // 선생님 큰 화면(칠판)과 보고서 화면이 함께면 보고서도 선생님 컴퓨터로 내게 (센서 실험 수업 시뮬레이션: 보고서 제출이 앱마다 달라 선생님이 손으로 표시)
  const repScreen = screens.find((x) => x.id === 'report');
  if (k.id === 'lab' && repScreen && screens.some((x) => x.id === 'board') && !repScreen.items.some((it) => it.text === REPORT_SUBMIT_LINE)) {
    repScreen.items.push({ id: fid(), text: REPORT_SUBMIT_LINE });
  }
  // 화면마다 누가(학생·선생님)·어떤 기기(휴대폰·태블릿·노트북·전자칠판) — 요청서에서 눌러 바꿀 수 있다 (screen-devices.js)
  const plan = planScreens({ kind: k.id, screens: screens.map((sc) => ({ id: sc.id, title: sc.title, teacher: Boolean(EXTRA_SCREENS[sc.id]?.teacher) })), answers: eff, big: [...big] });
  screens.forEach((sc, i) => Object.assign(sc, plan[i]));
  // 휴대폰에서만 재고 분석은 노트북·태블릿에서 하면: 재는 동안 그려지는 그래프는 측정 화면에 (분석 화면에는 그때 값이 아직 없음)
  const meas = screens.find((x) => x.id === 'measure');
  const ana = screens.find((x) => x.id === 'analysis');
  if (k.id === 'lab' && meas && ana && phoneOnly(meas.devices) && !ana.devices.includes('phone')) {
    const live = KIND_QUESTIONS.lab.find((q) => q.id === 'graph').options.find((o) => o.id === 'live').feature;
    const i = ana.items.findIndex((it) => it.text === live);
    if (i >= 0) meas.items.push(...ana.items.splice(i, 1));
  }
  return {
    kind: k.id,
    ...(tpl ? { template: tpl.id } : {}),
    title: String(title || '').trim() || (tpl ? `${tpl.title} 실험` : '') || labTitle || (k.id === 'custom' ? '내 앱' : k.appTitle || `우리 반 ${k.title.split('·')[0]}`),
    oneLiner: String(oneLiner || '').trim(),
    purpose: String(purpose || '').trim() || (tpl ? `${tpl.goal} — 준비·안전 점검 → 측정 → 그래프 분석 → 결과 정리를 한 앱으로` : '') || k.purpose || String(oneLiner || '').trim(),
    screens: screens.filter((s) => s.items.length || s.id === screens[0].id),
    notes: [...new Set(notes)],
    chosen,
    skills: [...skills],
    design: normalizeDesign(design || suggestDesign(answers, k.id)),
  };
}

// 앱 이름이 사람이 직접 지은 이름인지: 한글·띄어쓰기가 든 이름이면 그렇다고 보고 요청서 제목으로 그대로 쓴다(없으면 '').
// 처음 열리는 앱의 기본 이름("내 웹앱")은 지은 이름이 아니다 → AI 가 지어 준 이름을 쓰게
// (2026-12-22: 기본 앱에서 길잡이를 쓰면 AI 가 지은 이름이 버려지고 "내 웹앱"이 앱 이름이 됐다. 서버는 "내 웹앱"을 이름 없음으로 봄)
export const DEFAULT_APP_NAMES = ['내 웹앱', '내 앱'];
export function ownAppName(name) {
  const n = String(name || '').trim();
  return n && !DEFAULT_APP_NAMES.includes(n) && /[^\x00-\x7F]|\s/.test(n) ? n.slice(0, 40) : '';
}

export function normalizeSpec(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const screens = (Array.isArray(s.screens) ? s.screens : []).slice(0, 6).map((sc, i) => ({
    id: String(sc?.id || `s${i + 1}`).replace(/[^a-z0-9-]/gi, '').slice(0, 30) || `s${i + 1}`,
    title: String(sc?.title || `화면 ${i + 1}`).slice(0, 30),
    ...(sc?.audience === 'teacher' || sc?.audience === 'student' ? { audience: sc.audience } : {}),
    ...(normalizeDevices(sc?.devices).length ? { devices: normalizeDevices(sc.devices) } : {}),
    // 이 요청서 화면과 짝인 앱(배치) 화면의 id — 화면 이름을 바꿔도 짝을 잃지 않게 (syncSpecScreens)
    ...(typeof sc?.layoutId === 'string' && /^[a-z0-9-]{1,40}$/i.test(sc.layoutId) ? { layoutId: sc.layoutId } : {}),
    items: (Array.isArray(sc?.items) ? sc.items : []).slice(0, 20).map((it) => ({
      id: String(it?.id || fid()).slice(0, 40),
      text: String(it?.text ?? it ?? '').trim().slice(0, 400),
      ...(it?.vote === 'up' || it?.vote === 'down' ? { vote: it.vote } : {}),
      ...(it?.fix ? { fix: String(it.fix).slice(0, 300) } : {}),
      ...(it?.reason ? { reason: String(it.reason).slice(0, 20) } : {}),
      ...(it?.note ? { note: String(it.note).slice(0, 300) } : {}),
      ...(typeof it?.module === 'string' && /^[a-zA-Z]{2,20}$/.test(it.module) ? { module: it.module } : {}),
    })).filter((it) => it.text),
  })).filter((sc) => sc.items.length || sc.title);
  return {
    kind: String(s.kind || 'custom').slice(0, 30),
    ...(labTemplate(s.template) ? { template: s.template } : {}),
    title: String(s.title || '내 앱').trim().slice(0, 40),
    oneLiner: clipNote(s.oneLiner),
    purpose: String(s.purpose || '').trim().slice(0, 300),
    screens: screens.length ? screens : [{ id: 'main', title: '메인 화면', items: [] }],
    notes: (Array.isArray(s.notes) ? s.notes : []).map((n) => String(n).trim().slice(0, 300)).filter(Boolean).slice(0, 20),
    chosen: (Array.isArray(s.chosen) ? s.chosen : []).slice(0, 20),
    skills: (Array.isArray(s.skills) ? s.skills : []).map(String).filter((x) => /^[a-zA-Z]{2,20}$/.test(x)).slice(0, 12),
    design: normalizeDesign(s.design),
  };
}

// 요청서 → AI 에게 갈 앱 요구사항 (기존 ② 레이아웃 추천의 입력)
// 요청서에서 틀을 얼마나 남겼는지 → { tpl(남겼으면), purpose(틀이 정한 목적을 남은 카드에 맞춘 것), safety(안전 점검 카드가 있나) }
// 틀이 정한 목적("…중력 가속도도 구해 봐요 — 준비·안전 점검 → …")이 뺀 카드를 되살리던 것을 막는다
export function specTemplateView(spec) {
  const s = normalizeSpec(spec);
  const items = s.screens.flatMap((sc) => sc.items.map((it) => it.text));
  const safety = items.some((t) => /안전\s*점검/.test(t));
  const t = labTemplate(s.template);
  if (!t) return { tpl: null, purpose: s.purpose, safety };
  const on = templateShare(t.id, items, { sensor: s.skills.includes('bluetooth') }) >= TEMPLATE_KEEP;
  let purpose = s.purpose;
  if (purpose.startsWith(t.goal)) {
    const goalKept = items.some((x) => x.includes(t.goal));
    if (!on || !goalKept) purpose = '';
    else if (!safety) purpose = purpose.replace('준비·안전 점검 → ', '준비 → ');
  }
  return { tpl: on ? t : null, purpose, safety };
}

// 학생에게 숨기는 선생님 화면인지: 요청서에 누가 쓰는지 적혀 있으면 그것으로(모든 화면이 선생님 화면이면 숨길 것이 없음),
// 예전 요청서는 따로 생기는 선생님 수업 화면(칠판)만
export function hiddenTeacherScreen(spec, sc) {
  const list = spec?.screens || [];
  if (list.some((x) => x.audience)) return sc?.audience === 'teacher' && list.some((x) => x.audience !== 'teacher');
  return Boolean(EXTRA_SCREENS[sc?.id]?.teacher);
}

// 요청서의 화면 수를 AI 에게 말하는 줄. 화면 이동을 "한 화면에 모두"로 골랐으면 선생님 화면만 빼고 한 페이지로
export function oneScreenLine(s) {
  const n = s.screens.length;
  if (normalizeDesign(s.design).nav !== 'one' || n < 2) return `화면 ${n}개 (이 순서·이 이름 그대로):`;
  const teacher = s.screens.filter((sc) => hiddenTeacherScreen(s, sc)).length;
  return teacher && teacher < n
    ? `화면 2개: 🧑‍🏫 선생님 화면은 따로, 나머지 ${n - teacher}묶음은 한 페이지에 이 차례로 놓고 스크롤로 봄 (탭 없이). 묶음 이름은 칸 머리글로:`
    : `화면 1개 — 아래 ${n}묶음을 한 페이지에 이 차례로 놓고 스크롤로 봄 (탭·화면 나누기 없이). 묶음 이름은 칸 머리글로:`;
}

// 처음 적은 말에서 공통 질문(어느 기기)의 답을 미리 고른다 — "전자칠판(1920×1080)"이라고 적었는데 휴대폰·컴퓨터가 골라져 있던 것
export function commonAnswersFor(text) {
  const t = String(text || '');
  const device = [];
  if (/휴대폰|스마트폰|핸드폰/.test(t)) device.push('phone');
  if (/태블릿|패드|크롬북/.test(t)) device.push('tablet');
  if (/노트북|컴퓨터|PC|데스크톱|모니터/i.test(t)) device.push('pc');
  if (/전자\s*칠판|칠판|TV|티비|프로젝터|큰\s*화면|1920\s*[×x*]\s*1080/i.test(t)) device.push('tv');
  return device.length ? { device } : {};
}

export function specToWorkload(spec) {
  const s = normalizeSpec(spec);
  const d = s.design;
  const tv = specTemplateView(s);
  // 화면마다 누가·어디서를 정한 요청서인지 (예전에 저장한 요청서는 없음 → 예전 글 그대로)
  const planned = s.screens.some((sc) => sc.audience || sc.devices?.length);
  const mixed = s.screens.some((sc) => hiddenTeacherScreen(s, sc));
  const school = isSchoolSpec(s);
  const lines = [
    `앱 이름: ${s.title}`,
    s.oneLiner ? `만들고 싶은 것(사용자가 직접 쓴 말): ${s.oneLiner}` : '',
    tv.purpose ? `목적: ${tv.purpose}` : '',
    tv.tpl ? `실험 틀: ${tv.tpl.icon} ${tv.tpl.title} (표 열·그래프 모양${tv.safety ? '·안전 점검 항목' : ''}은 아래 화면 줄 그대로 — 선생님이 요청서에서 뺀 틀 내용은 넣지 말 것)` : '',
    '',
    // "한 화면에 모두"를 골랐으면 화면을 나누지 않게 (예전에는 디자인 규칙 한 줄만 바뀌고 '화면 2개'가 그대로 갔다 — 2026-12-15 앱 5개 시뮬)
    oneScreenLine(s),
    ...s.screens.map((sc, i) => `${i + 1}. ${sc.title}${planned ? screenPlanSuffix(sc, { school, mixed }) : EXTRA_SCREENS[sc.id]?.teacher ? ' — 🧑‍🏫 선생님 화면(학생에게는 숨김, 전자칠판에 띄움)' : ''}\n${sc.items.map((it) => `   - ${it.text}`).join('\n') || '   - (자유롭게)'}`),
    '',
    // 화면마다 쓰는 기기 → 그 기기에 맞춰서만 (주인 요청 2026-12-16 "태블릿 노트북 전자칠판 휴대폰 화면중 필요한 것만")
    planned ? deviceRuleLine(s.screens, { mixed }) : '',
    ...handoffLines(s.screens, { lab: isLabSpec(s), board: s.skills.includes('classBoard'), safety: tv.safety }),
    '',
    s.notes.length ? `알아 둘 점:\n${s.notes.map((n) => `- ${n}`).join('\n')}` : '',
    `디자인: 분위기 "${pick(DESIGN_MOODS, d.mood).label}", 글씨 ${pick(DESIGN_SIZES, d.size).label}, 모서리 ${pick(DESIGN_CORNERS, d.corner).label}, ${pick(DESIGN_NAVS, d.nav).rule}.`,
    '처음 여는 사람도 바로 알 수 있게: 빈 화면에는 "무엇을 하면 되는지" 안내 글과 예시 자료 넣기 버튼, 지우기 전에는 꼭 확인.',
  ];
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

// ───────────── 요청서의 화면 목록을 지금 앱에 맞추기 ─────────────
// 요청서를 쓴 뒤 💬 대화·📐 배치로 화면을 더하거나 빼거나, 이름·쓰는 기기를 바꾸면 요청서(와 거기서 나온 "화면 N개 (이 순서·이 이름 그대로)" 글)가
// 옛 화면 그대로 남아, AI 가 읽는 앱 설명과 🧭 길잡이 확인 목록이 실제 앱과 달라졌다 (2026-12-22 초보 선생님 흐름 검증: 화면은 6개인데 "화면 5개").
// layoutScreens: [{ id, title, audience?, devices?, regions: [{ title, summary }] }] (지금 앱의 화면, 차례대로)
// → 바뀐 것이 있으면 { spec, added: [제목], removed: [제목], changed: [제목] }, 없거나 맞출 수 없으면 null
// 짝 찾기: 한 번 짝이 된 화면은 layoutId 로(이름을 바꿔도 같은 화면). 처음에는 제목이 같은 것끼리, 남은 것은 자리(차례)가 같을 때만.
// 조심하는 쪽으로: 짝을 못 찾은 요청서 화면이 남아 있으면 새 화면을 더하지 않고, 짝이 있던 화면이 앱에서 사라졌을 때만 뺀다.
const screenKey = (t) => String(t || '').replace(/\s+/g, '').toLowerCase();
const THIN_REGION = /(머리글|제목\s*줄|탭|메뉴)\s*$/;
function regionItemText(r) {
  const title = String(r?.title || '').trim();
  const first = String(r?.summary || '').split(/(?<=[.。!?])\s|\n/)[0].trim();
  // 칸 설명 첫 문장이 쉬운 말이면 덧붙인다 (id·태그 같은 코드 말이 든 문장은 빼고 제목만)
  const plain = first && !/[<>#`{}=]|[a-z]+-[a-z]+|\bid\b/i.test(first) ? first.replace(/\s*\([^)]*\)\s*\.?$/, '').replace(/\s*칸입니다\.?$/, '').replace(/[.。]$/, '').trim() : '';
  return (plain && plain !== title && !plain.startsWith(title) ? `${title}: ${plain}` : plain || title).slice(0, 140);
}
export function syncSpecScreens(spec0, layoutScreens = []) {
  if (!spec0 || typeof spec0 !== 'object') return null;
  const spec = normalizeSpec(spec0);
  const live = (Array.isArray(layoutScreens) ? layoutScreens : []).filter((s) => s && typeof s.id === 'string' && s.id);
  if (live.length < 2) return null; // 화면이 하나뿐인 앱은 맞출 화면 목록이 없다
  const liveIds = new Set(live.map((s) => s.id));
  const pair = new Map(); // 앱 화면 id → 요청서 화면
  const taken = new Set();
  for (const sc of spec.screens) if (sc.layoutId && liveIds.has(sc.layoutId) && !pair.has(sc.layoutId)) { pair.set(sc.layoutId, sc); taken.add(sc); }
  // 짝이 없는 요청서 화면: 한 번도 짝이 없었거나, 짝이던 앱 화면이 사라진 것(배치를 새로 잡아 id 가 바뀌었을 수 있으니 제목으로 한 번 더 찾는다)
  const stale = (sc) => Boolean(sc.layoutId) && !liveIds.has(sc.layoutId);
  const loose = () => spec.screens.filter((sc) => (!sc.layoutId || stale(sc)) && !taken.has(sc));
  for (const ls of live) {
    if (pair.has(ls.id)) continue;
    const hit = loose().find((sc) => screenKey(sc.title) === screenKey(ls.title));
    if (hit) { pair.set(ls.id, hit); taken.add(hit); }
  }
  // 제목이 같은 화면이 하나도 없으면 이 요청서로 만든 앱이 아니다 (아직 만들기 전의 빈 칸 모양이거나 다른 길로 만든 앱) → 건드리지 않는다
  if (!pair.size) return null;
  // 제목이 달라도 자리가 같으면 같은 화면으로 (만들 때 AI 가 이름을 조금 바꾼 경우). 화면 수가 같을 때만
  if (spec.screens.length === live.length) {
    live.forEach((ls, i) => { const sc = spec.screens[i]; if (!pair.has(ls.id) && !sc.layoutId && !taken.has(sc)) { pair.set(ls.id, sc); taken.add(sc); } });
  }
  const unpaired = spec.screens.filter((sc) => !sc.layoutId && !taken.has(sc)); // 한 번도 짝이 없던 요청서 화면 (그대로 둔다)
  const planned = spec.screens.some((sc) => sc.audience || sc.devices?.length);
  const added = [];
  const changed = [];
  const out = [];
  for (const ls of live) {
    const sc = pair.get(ls.id);
    const devices = normalizeDevices(ls.devices);
    const title = String(ls.title || '').trim().slice(0, 30);
    if (sc) {
      const next = { ...sc, layoutId: ls.id, ...(title ? { title } : {}) };
      if (ls.audience === 'teacher') next.audience = 'teacher';
      else if (sc.audience === 'teacher') next.audience = 'student';
      if (devices.length) next.devices = devices; else delete next.devices;
      if (next.title !== sc.title || next.audience !== sc.audience || (next.devices || []).join() !== (sc.devices || []).join()) changed.push(next.title);
      out.push(next);
    } else if (!unpaired.length) {
      const regions = (Array.isArray(ls.regions) ? ls.regions : []).filter((r) => r && String(r.title || '').trim());
      const body = regions.filter((r) => !THIN_REGION.test(String(r.title).trim()));
      const items = (body.length ? body : regions).slice(0, 8).map((r) => ({ id: fid(), text: regionItemText(r) })).filter((it) => it.text);
      out.push({
        id: `s-${String(ls.id).replace(/[^a-z0-9-]/gi, '').slice(0, 26)}`, layoutId: ls.id, title: title || ls.id,
        ...(ls.audience === 'teacher' ? { audience: 'teacher' } : planned ? { audience: 'student' } : {}),
        ...(devices.length ? { devices } : {}),
        items,
      });
      added.push(title || ls.id);
    }
  }
  const removed = spec.screens.filter((sc) => stale(sc) && !taken.has(sc)).map((sc) => sc.title); // 짝이던 화면이 앱에서 사라짐
  const next = normalizeSpec({ ...spec, screens: [...out, ...unpaired] });
  // 짝만 새로 적은 것(layoutId)도 "바뀐 것"이다 — 저장해 두어야 다음에 이름이 바뀌어도 짝을 안다 (added·removed·changed 는 비어 있음)
  if (JSON.stringify(next.screens) === JSON.stringify(spec.screens)) return null;
  return { spec: next, added, removed, changed };
}

// ───────────── 만든 뒤 확인: 👎 이유 → 고치기 지시 ─────────────
export const FIX_REASONS = [
  { id: 'missing', icon: '🫥', label: '화면에 안 보여요', prompt: (t) => `"${t}" 기능이 화면에 보이지 않습니다. 사용자가 바로 찾을 수 있는 자리에 보이게 만들어 주세요.` },
  { id: 'dead', icon: '👆', label: '눌러도 반응이 없어요', prompt: (t) => `"${t}" 기능의 버튼을 눌러도 아무 반응이 없습니다. 누르면 동작하고, 결과가 화면에 바로 보이게 고쳐 주세요.` },
  { id: 'wrong', icon: '🔢', label: '결과가 틀려요', prompt: (t) => `"${t}" 기능의 결과(숫자·목록)가 틀립니다. 계산·처리 방법을 다시 확인해 고쳐 주세요.` },
  { id: 'lost', icon: '💨', label: '저장이 안 돼요', prompt: (t) => `"${t}" 기능에서 입력한 내용이 새로고침하면 사라집니다. 자동 저장하고 다시 열면 그대로 보이게 고쳐 주세요.` },
  { id: 'look', icon: '🎨', label: '모양이 생각과 달라요', prompt: (t) => `"${t}" 기능의 모양을 더 알아보기 쉽게 바꿔 주세요: 글씨와 버튼을 크게, 관련된 것끼리 카드로 묶고, 공통 색 변수(var(--primary) 등)를 써 주세요.` },
  { id: 'hard', icon: '🤔', label: '쓰기 어려워요', prompt: (t) => `"${t}" 기능을 처음 쓰는 사람이 헷갈립니다. 단계를 줄이고, 무엇을 누르면 되는지 짧은 안내 글을 붙여 주세요.` },
];

// 사용자가 적은 말이 있으면 그것을 먼저 (고른 이유의 정해진 지시문이 사용자 말과 어긋나 엉뚱한 곳을 고치던 것 — 2026-12-15 앱 5개 시뮬:
// "눌러도 반응이 없어요" 를 골랐는데 실제 문제는 적은 말에 있었다). 이유는 참고로 뒤에
export function fixPromptFor(itemText, reasonId, note = '') {
  const r = FIX_REASONS.find((x) => x.id === reasonId) || FIX_REASONS[0];
  const extra = String(note || '').trim().slice(0, 300);
  const item = String(itemText || '').trim();
  if (extra) return `"${item}" 기능에서 사용자가 말한 문제: ${extra}\n(사용자가 고른 이유: ${r.label} — 적은 말과 다르면 적은 말을 따르세요)\n다른 기능은 그대로 두세요.`;
  return `${r.prompt(item)}\n다른 기능은 그대로 두세요.`;
}

// ───────────── 대화창: 막연한 요청 → 고르기 팝업 ─────────────
// 돌려주는 것: null(그대로 보내도 됨) 또는 { kind, q, options:[{ id, icon, label, prompt?, action? }] }
//  action: 'design'(디자인 카드 열기) · 'inspect'(요소 찍기) · 'guide'(길잡이 열기)
const LOOK_RE = /(예쁘게|이쁘게|멋지게|멋있게|깔끔하게|세련되게|보기\s*좋게|화려하게|귀엽게|고급스럽게|산뜻하게|디자인\s*(좀|을)?\s*(바꿔|고쳐|좋게|예쁘게)|꾸며)/;
const BROKEN_RE = /(안\s*돼|안되|안\s*됨|이상해|이상하|고장|작동\s*(을\s*)?안|오류|에러|먹통|멈춰|안\s*나와|안\s*떠)/;
const GENERIC_RE = /^(좀\s*)?(더\s*)?(좋게|낫게|잘|알아서|고쳐|바꿔|수정|개선|업그레이드|손봐)\s*(해\s*)?(줘|주세요|줄래|봐|요)?[.!?~ ]*$/;
// 구체적인 대상(화면 부품·색·크기·숫자 등)이 들어 있으면 막연하지 않다
const CONCRETE_RE = /(버튼|글씨|글자|색|제목|표|목록|칸|입력|그래프|차트|메뉴|탭|사진|그림|아이콘|배경|테두리|여백|간격|크기|위치|왼쪽|오른쪽|위쪽|아래쪽|위로|아래로|가운데|\d|#[0-9a-f]{3}|빨강|파랑|초록|노랑|검정|흰|회색|주황|분홍|보라|헤더|화면|명단|점수|합계|평균|저장|인쇄|타이머|달력)/i;

export function detectVague(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const concrete = CONCRETE_RE.test(t);
  if (LOOK_RE.test(t) && !concrete && t.length <= 30) {
    return {
      kind: 'look',
      q: '어떻게 바꾸면 좋을까요?',
      options: [
        { id: 'mood', icon: '🎨', label: '색·분위기 고르기', action: 'design' },
        { id: 'bigger', icon: '🔠', label: '글씨를 크게', prompt: '앱 전체 글씨를 한 단계 크게 하고 제목은 더 크고 굵게 해 주세요.' },
        { id: 'buttons', icon: '👆', label: '버튼을 크고 누르기 쉽게', prompt: '모든 버튼을 높이 44px 이상으로 크게, 아이콘과 짧은 이름을 함께 넣어 누르기 쉽게 해 주세요.' },
        { id: 'cards', icon: '🗂', label: '카드로 깔끔하게 묶기', prompt: '관련된 것끼리 흰 카드(둥근 모서리, 옅은 그림자)로 묶고 카드 사이 여백을 넉넉하게 해 주세요. 색은 var(--primary) 등 공통 변수만 쓰세요.' },
        { id: 'point', icon: '🎯', label: '고칠 곳을 직접 찍기', action: 'inspect' },
      ],
    };
  }
  if (BROKEN_RE.test(t) && t.length <= 24) {
    return {
      kind: 'broken',
      q: '어떤 일이 있었나요?',
      options: [
        { id: 'dead', icon: '👆', label: '눌러도 반응이 없어요', prompt: '버튼을 눌러도 아무 반응이 없습니다. 어느 버튼이 동작하지 않는지 찾아 누르면 동작하게 고쳐 주세요.' },
        { id: 'blank', icon: '⬜', label: '화면이 비어 있어요', prompt: '화면 일부가 비어 보입니다. 내용이 안 그려지는 원인을 찾아 고치고, 자료가 없을 때는 안내 글을 보여 주세요.' },
        { id: 'wrong', icon: '🔢', label: '숫자·결과가 틀려요', prompt: '계산 결과나 목록이 틀리게 나옵니다. 계산·정렬·합계 처리를 다시 확인해 고쳐 주세요.' },
        { id: 'lost', icon: '💨', label: '저장한 게 사라져요', prompt: '입력한 내용이 새로고침하면 사라집니다. 자동 저장하고 다시 열면 그대로 보이게 고쳐 주세요.' },
        { id: 'point', icon: '🎯', label: '문제 있는 곳을 찍을게요', action: 'inspect' },
      ],
      note: '어느 부분인지 한 줄 더 적어 주면 더 정확해요 (안 적어도 돼요)',
    };
  }
  if ((GENERIC_RE.test(t) || (t.length <= 6 && !concrete))) {
    return {
      kind: 'general',
      q: '무엇을 바꾸고 싶으세요?',
      options: [
        { id: 'look', icon: '🎨', label: '모양·색', action: 'design' },
        { id: 'add', icon: '➕', label: '기능 더하기', action: 'guide' },
        { id: 'fix', icon: '🛠', label: '안 되는 걸 고치기', next: 'broken' },
        { id: 'point', icon: '🎯', label: '화면에서 찍어서 말하기', action: 'inspect' },
      ],
    };
  }
  return null;
}

// ───────────── AI 답: 어려운 말 → 쉬운 말(원래 말) ─────────────
export const PLAIN_WORDS = [
  [/localStorage|로컬\s*스토리지/i, '이 기기(브라우저) 저장 공간'],
  [/IndexedDB/i, '이 기기(브라우저) 저장 공간'],
  [/\bDOM\b/, '화면 요소'],
  [/이벤트\s*리스너|event\s*listener/i, '누름·입력 감지 코드'],
  [/렌더링/, '화면에 그리기'],
  [/리렌더/, '다시 그리기'],
  [/컴포넌트/, '화면 부품'],
  [/\bAPI\b/, '바깥 서비스 연결'],
  [/\bJSON\b/, '자료 파일 형식'],
  [/\bCSV\b/, '엑셀에서 여는 표 파일'],
  [/\bCSS\b/, '모양 코드'],
  [/디버깅/, '오류 찾기'],
  [/리팩(?:터|토)링/, '코드 정리'],
  [/배포/, '공유용 파일 만들기'],
  [/(?:반응형|responsive)/i, '화면 크기에 맞춰 바뀌는 배치'],
  [/파싱|parsing/i, '글 읽어 나누기'],
  [/비동기/, '기다렸다 이어서 하는 처리'],
  [/콘솔/, '개발자 기록 창'],
  [/뷰포트|viewport/i, '보이는 화면 크기'],
  [/모달/, '팝업 창'],
];

// 처음 나온 어려운 말만 "쉬운 말(원래 말)" 로. 코드 블록(```)과 이미 괄호로 풀린 말은 건드리지 않는다.
export function plainWords(text) {
  const src = String(text || '');
  const parts = src.split(/(```[\s\S]*?```|`[^`\n]*`)/);
  const done = new Set();
  let n = 0;
  for (let i = 0; i < parts.length; i += 2) {
    let seg = parts[i];
    for (const [re, easy] of PLAIN_WORDS) {
      if (done.has(easy)) continue;
      const m = seg.match(re);
      if (!m) continue;
      const after = seg.slice(m.index + m[0].length, m.index + m[0].length + 1);
      const before = seg.slice(Math.max(0, m.index - easy.length - 1), m.index);
      if (after === ')' || before.endsWith(`${easy}(`)) { done.add(easy); continue; }
      seg = `${seg.slice(0, m.index)}${easy}(${m[0]})${seg.slice(m.index + m[0].length)}`;
      done.add(easy);
      n++;
    }
    parts[i] = seg;
  }
  return { text: parts.join(''), count: n };
}

// ───────────── AI 가 만든 질문 검사 (하네스) ─────────────
export const GUIDE_QUESTION_SYSTEM = `당신은 코딩을 모르는 사람(교사, 가게 주인, 동호회 총무, 집안 살림 등)이 원하는 웹앱을 정확히 얻도록 돕는 기획 도우미입니다.
학교 앱이 아니면 학교 말(학생·반·선생님)을 쓰지 말고 그 분야의 말(손님·회원·메뉴·지출 등)로 물으세요.
사용자가 짧게 적은 아이디어를 보고, 무엇을 만들지 정하는 데 꼭 필요한 질문 2~4개를 만드세요.
- 질문은 글로 답하는 것이 아니라 "눌러서 고르는" 질문입니다. 질문마다 보기 2~6개.
- 보기는 화면에서 눈으로 확인할 수 있는 구체적인 것(예: "월별 표", "막대그래프", "엑셀 파일 올리기")으로, 18자 이내 쉬운 우리말.
- 코딩 용어(API, JSON, DOM, 데이터베이스, 프레임워크, 컴포넌트 등)를 쓰지 마세요.
- 누가 쓰는지·어느 기기인지·저장 방법은 따로 묻습니다. 그것은 빼고 앱의 핵심 기능만 물으세요.
- feature 는 그 보기를 고르면 앱에 들어갈 기능을 한 문장으로.
반드시 JSON 만 출력하세요.`;

// 정해 둔 종류는 질문 모음을 먼저 묻는다 → AI 가 같은 것(예: 몇 번 재나요 ↔ 여러 번 재서 평균)을 또 물으면 요청서에 서로 다른 답이 함께 들어간다
function askedBlock(kind) {
  const qs = questionsFor(kind).filter((q) => !COMMON_QUESTIONS.some((c) => c.id === q.id));
  if (!qs.length) return '';
  return `\n# 이미 묻는 질문 (이것과 같은 것·겹치는 것은 다시 묻지 말 것)\n${qs.map((q) => `- ${q.q}: ${q.options.map((o) => o.label).join(' / ')}`).join('\n')}\n누가 쓰는지·기기·저장도 따로 묻습니다. 위에 없는, 이 앱에만 필요한 것(예: 무엇과 무엇을 비교하나)만 1~2개 물으세요.\n`;
}

export function buildGuideQuestionPrompt({ oneLiner, kind }) {
  const k = APP_KINDS.find((x) => x.id === kind);
  return `# 사용자가 적은 말
${clipNote(oneLiner)}
${k && k.id !== 'custom' ? `\n# 고른 앱 종류\n${k.title} (${k.purpose})\n` : ''}${k && k.id !== 'custom' ? askedBlock(k.id) : ''}
# 출력 형식 (JSON 하나만)
{
  "title": "앱 이름 제안 (12자 이내)",
  "purpose": "앱 목적 한 문장",
  "screens": [{ "id": "영문소문자", "title": "화면 이름(8자 이내)", "items": ["이 화면의 기본 기능 한 문장"] }],
  "questions": [
    { "id": "영문소문자", "q": "질문(20자 이내)", "type": "one | many",
      "options": [{ "id": "영문소문자", "label": "보기(18자 이내)", "icon": "이모지 하나", "feature": "고르면 들어갈 기능 한 문장", "screen": "들어갈 화면 id" }],
      "default": ["추천 보기 id"] }
  ]
}`;
}

const JARGON = /(API|JSON|DOM|데이터베이스|프레임워크|컴포넌트|백엔드|프론트엔드|서버리스|SDK|쿼리|스키마|로컬\s*스토리지|localStorage)/i;
const SLUG = (s, d) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || d;

// AI 응답(객체) → { value:{title,purpose,screens,questions}, checks:[], repair:[] }
export function checkGuideQuestions(obj) {
  const checks = [];
  const repair = [];
  const mark = (id, label, status, note = '') => checks.push({ id, label, status, ...(note ? { note } : {}) });
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    mark('format', '응답 형식', 'fail', 'JSON 객체가 아님');
    repair.push('응답이 JSON 객체 하나가 아니었습니다');
    return { value: null, checks, repair };
  }
  mark('format', '응답 형식', 'ok');
  const fixes = [];
  const screens = (Array.isArray(obj.screens) ? obj.screens : []).slice(0, 5).map((s, i) => ({
    id: SLUG(s?.id, `s${i + 1}`),
    title: String(s?.title || `화면 ${i + 1}`).trim().slice(0, 16),
    items: (Array.isArray(s?.items) ? s.items : []).map((x) => String(x?.text ?? x ?? '').trim().slice(0, 120)).filter(Boolean).slice(0, 6),
  }));
  const screenIds = new Set(screens.map((s) => s.id));
  let jargonHits = 0;
  const questions = [];
  const qSeen = new Set();
  for (const [qi, q] of (Array.isArray(obj.questions) ? obj.questions : []).entries()) {
    const text = String(q?.q || '').trim();
    if (!text) { fixes.push('질문 글이 빈 것 뺌'); continue; }
    let id = SLUG(q.id, `q${qi + 1}`);
    while (qSeen.has(id) || ['who', 'device', 'save'].includes(id)) id = `${id}x`;
    qSeen.add(id);
    const oSeen = new Set();
    const options = [];
    for (const [oi, o] of (Array.isArray(q.options) ? q.options : []).entries()) {
      let label = String(o?.label || '').trim();
      if (!label) continue;
      if (label.length > 18) { label = label.slice(0, 18); fixes.push('긴 보기 줄임'); }
      if (JARGON.test(label)) jargonHits++;
      if (oSeen.has(label)) { fixes.push('겹친 보기 뺌'); continue; }
      oSeen.add(label);
      const screen = screenIds.has(SLUG(o?.screen, '')) ? SLUG(o.screen, '') : undefined;
      options.push({
        id: SLUG(o?.id, `o${oi + 1}`) + (options.some((x) => x.id === SLUG(o?.id, `o${oi + 1}`)) ? `${oi}` : ''),
        label,
        icon: [...String(o?.icon || '•')].slice(0, 2).join(''),
        ...(o?.feature ? { feature: String(o.feature).trim().slice(0, 140) } : { feature: label }),
        ...(screen ? { screen } : {}),
      });
    }
    if (options.length < 2) { fixes.push(`보기가 모자란 질문 뺌("${text.slice(0, 12)}")`); continue; }
    if (options.length > 6) { options.length = 6; fixes.push('보기 6개로 줄임'); }
    if (JARGON.test(text)) jargonHits++;
    const type = q.type === 'many' ? 'many' : 'one';
    let def = (Array.isArray(q.default) ? q.default : [q.default]).map((x) => SLUG(x, '')).filter((x) => options.some((o) => o.id === x));
    if (!def.length) def = [options[0].id];
    if (type === 'one') def = def.slice(0, 1);
    questions.push({ id, q: text.slice(0, 40), type, options, default: def });
  }
  if (questions.length > 4) { questions.length = 4; fixes.push('질문 4개로 줄임'); }
  if (!questions.length) {
    mark('questions', '질문', 'fail', '쓸 수 있는 질문이 없음');
    repair.push('"questions" 에 보기 2개 이상인 질문이 하나도 없었습니다');
  } else mark('questions', '질문', fixes.length ? 'fixed' : 'ok', [...new Set(fixes)].join(', ') || `${questions.length}개`);
  if (jargonHits) {
    mark('plain', '쉬운 말', 'fail', `코딩 용어 ${jargonHits}곳`);
    repair.push('질문·보기에 코딩 용어가 들어 있었습니다. 쉬운 우리말로 바꾸세요');
  } else mark('plain', '쉬운 말', 'ok');
  return {
    value: {
      title: String(obj.title || '').trim().slice(0, 20),
      purpose: String(obj.purpose || '').trim().slice(0, 200),
      screens,
      questions,
    },
    checks,
    repair,
  };
}

// ───────────── 길잡이에서 고르던 것 (새로 고쳐도 이어서) ─────────────
// 정해 둔 질문 모음 + AI 가 더 만든 질문 → 길잡이가 물을 차례.
// 서버(/api/guide/questions)와, 저장해 둔 고르던 것을 다시 여는 화면이 같은 차례를 쓰게 한 곳에 둔다
export function withAiQuestions(kind, aiQs = []) {
  const isCommon = (q) => COMMON_QUESTIONS.some((c) => c.id === q.id);
  const kindQs = kind === 'custom' ? [] : questionsFor(kind).filter((q) => !isCommon(q));
  const list = Array.isArray(aiQs) ? aiQs : [];
  const extra = kind === 'custom' ? list : list.filter((q) => !kindQs.some((k) => k.q === q.q || k.id === q.id)).slice(0, 2);
  return [...kindQs, ...extra, ...questionsFor('custom').filter(isCommon)];
}
// 고르던 것: { step, kind, template?, tplPicked, oneLiner, qi, answers, source, ai?, design?, modules?, modulesTouched, specFresh }
// 프로젝트에 저장했다가 다시 읽는 자료라 아는 칸만 하나하나 검사해 남긴다 (AI 가 만든 질문은 처음 받을 때와 같은 검사 checkGuideQuestions 로).
// 질문 모음에서 나온 질문은 저장하지 않고 kind·template 으로 다시 만든다 (draftQuestions)
export const DRAFT_STEPS = ['tpl', 'q', 'modules', 'design', 'spec'];
export function normalizeGuideDraft(raw) {
  const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!d || !DRAFT_STEPS.includes(d.step)) return null;
  if (!APP_KINDS.some((k) => k.id === d.kind)) return null;
  const idOk = (x) => typeof x === 'string' && /^[\w-]{1,40}$/.test(x);
  const answers = {};
  for (const [k, v] of Object.entries(d.answers && typeof d.answers === 'object' && !Array.isArray(d.answers) ? d.answers : {}).slice(0, 30)) {
    if (idOk(k) && Array.isArray(v)) answers[k] = v.filter(idOk).slice(0, 12);
  }
  const ai = d.source === 'ai' && d.ai && typeof d.ai === 'object' ? checkGuideQuestions({ title: d.ai.title, purpose: d.ai.purpose, screens: d.ai.screens, questions: d.ai.questions }).value : null;
  const ids = (x) => (Array.isArray(x) ? x.map(String).filter((t) => /^[a-zA-Z]{2,20}$/.test(t)).slice(0, 20) : null);
  return {
    step: d.step,
    kind: d.kind,
    ...(d.kind === 'lab' && labTemplate(d.template) ? { template: d.template } : {}),
    tplPicked: Boolean(d.tplPicked),
    oneLiner: clipNote(d.oneLiner),
    qi: Math.max(0, Math.min(20, Math.round(Number(d.qi)) || 0)),
    answers,
    source: ai ? 'ai' : 'bank',
    ...(ai ? { ai } : {}),
    ...(d.design && typeof d.design === 'object' ? { design: normalizeDesign(d.design) } : {}),
    ...(ids(d.modules) ? { modules: ids(d.modules) } : {}),
    modulesTouched: Boolean(d.modulesTouched),
    specFresh: Boolean(d.specFresh),
  };
}
export function draftQuestions(draft) {
  const d = normalizeGuideDraft(draft);
  if (!d) return [];
  if (d.kind === 'lab') return labQuestions(d.template || '');
  return d.ai ? withAiQuestions(d.kind, d.ai.questions) : questionsFor(d.kind);
}

// ───────────── 넣을 기능(모듈·스킬) ─────────────
// 앱 코드에서 그 모듈을 쓰는지 알아보는 표시 (app.ai.mount → aiChat 을 쓰는 영역)
export const SKILL_API = {
  print: /\bapp\.print\s*\(/,
  backup: /\bapp\.(?:store|persist|backup)\b/,
  roster: /\bapp\.roster\b/,
  formScan: /\bapp\.form\b/,
  grades: /\bapp\.grades\b/,
  groups: /\bapp\.groups\b/,
  timer: /\bapp\.timer\b/,
  sheets: /\bapp\.sheets\b/,
  qr: /\bapp\.qr\b/,
  bluetooth: /\bapp\.ble\b/,
  aiChat: /\bapp\.ai\b/,
  labGraph: /\bapp\.lab\b/,
  cameraPulse: /\bapp\.pulse\b/,
  phoneMotion: /\bapp\.motion\b/,
  micSound: /\bapp\.sound\.(?:start|mount|measure|stop|pipe|spectrum|calibrate|supported)\b/,
  lightMeter: /\bapp\.light\.(?:start|mount|measure|stop|pipe|supported)\b/,
  classBoard: /\bapp\.board\b/,
  studyCards: /\bapp\.cards\b/,
  mathLab: /\bapp\.math\b/,
  speechPractice: /\bapp\.speak\b/,
  textWork: /\bapp\.text\b/,
  socialMap: /\bapp\.geo\b/,
  musicBox: /\bapp\.music\b/,
  artStudio: /\bapp\.art\b/,
  codeLab: /\bapp\.code\b/,
};

// 앱 종류마다 먼저 추천하는 것
export const KIND_MODULES = {
  attendance: ['backup', 'roster', 'print'],
  grades: ['backup', 'grades', 'print'],
  quiz: ['backup', 'timer', 'aiChat'],
  poll: ['backup', 'qr'],
  classtools: ['timer', 'groups', 'roster', 'qr'],
  schedule: ['backup', 'print'],
  record: ['backup', 'print'],
  lab: ['backup', 'labGraph', 'print'],
  custom: ['backup'],
};

// 화면에 보이는 모듈은 요청서에 기능 한 줄로도 넣는다 (어느 화면에 둘지 사용자가 옮길 수 있게)
export const MODULE_FEATURES = {
  aiChat: '💬 AI 에게 물어보는 채팅 창',
  bluetooth: '📶 센서 장치(블루투스·USB) 연결과 받은 값 보기',
  timer: '⏱ 큰 숫자 타이머',
  qr: '🔳 QR 코드 크게 띄우기',
  groups: '🎲 모둠·자리 나누기',
  sheets: '🟩 구글 시트에 저장하기',
  labGraph: '📈 측정값 그래프·추세선',
  cameraPulse: '❤ 카메라로 맥박·심박수 재기',
  phoneMotion: '📱 휴대폰 기울기·가속도 재기',
  micSound: '🎤 마이크로 소리 크기·높이 재기',
  lightMeter: '💡 빛 세기 재기',
  classBoard: '📋 모둠 결과를 칠판에 바로 모으기 (학생은 내기 버튼, 선생님 화면은 모인 결과 표)',
  studyCards: '🃏 낱말 카드·짝 맞추기로 외우기 (틀린 것만 다시)',
  mathLab: '🧮 함수 그래프·자료 정리·확률 실험',
  speechPractice: '🗣 문장 듣고 따라 말하기·받아쓰기',
  textWork: '📝 지문에 표시하기·글 고쳐 쓰기',
  socialMap: '🗺 통계 지도·지역 이름 맞히기·연표',
  musicBox: '🎵 건반·리듬·메트로놈',
  artStudio: '🎨 그림판·색상환·작품 벽',
  codeLab: '🤖 블록 로봇·정렬 보기·이진수 카드',
};

const SENSOR_MODULES = new Set(['bluetooth', 'cameraPulse', 'phoneMotion', 'micSound', 'lightMeter']);

// kind·답·한 줄 설명(키워드 추천 결과 kw)으로 추천할 것 → id 목록 (known 에 있는 것만)
export function recommendModules({ kind = 'custom', answers = {}, questions = null, kw = [], known = null } = {}) {
  const qs = Array.isArray(questions) && questions.length ? questions : questionsFor(kind);
  // 보기로 고르는 기능(⏱ 타이머·🔳 QR …)은 그 보기를 골랐을 때만 — 종류의 기본 추천이 고르지 않은 QR 을 넣던 것 (2026-12-15 앱 5개 시뮬)
  const offered = new Set();
  const picked = new Set();
  const eff = {};
  for (const q of qs) {
    const ids = answers[q.id]?.length ? answers[q.id] : defaultFor(q, answers, kind);
    eff[q.id] = ids;
    for (const o of q.options || []) for (const s of o.skills || []) { offered.add(s); if (ids.includes(o.id)) picked.add(s); }
  }
  const out = new Set((KIND_MODULES[kind] || KIND_MODULES.custom).filter((s) => !offered.has(s) || picked.has(s)));
  for (const s of picked) out.add(s);
  // 실험 수업에서 '측정값은 어떻게 얻나요?'에 답했으면 그 답이 센서 모듈을 정한다 (한 줄 설명의 '가속도' 같은 낱말로 끈 센서가 다시 켜지지 않게)
  const measured = kind === 'lab' && Array.isArray(answers.measure);
  for (const s of kw) if (!(measured && SENSOR_MODULES.has(s))) out.add(s);
  // 휴대폰으로 잰 값을 노트북·태블릿의 분석·보고서 화면으로 넘기려면 📋 칠판에 모으기 (주인 기준 2026-12-16: 측정만 휴대폰)
  if (kind === 'lab' && labHandoff(eff)) out.add('classBoard');
  const list = [...out];
  return known ? list.filter((id) => known.includes(id)) : list;
}

// 모듈 기능 줄이 들어갈 화면: 💬 AI 채팅은 보고서·결과 화면, 센서는 측정 화면, 🎲 모둠 나누기·⏱ 타이머는 선생님 수업 화면(있을 때), 없으면 칠판 수업 화면이 아닌 첫 화면
const MODULE_HOME = { aiChat: ['report'], timer: ['board'], groups: ['board'], bluetooth: ['measure'], cameraPulse: ['measure'], phoneMotion: ['measure'], micSound: ['measure'], lightMeter: ['measure'], studyCards: ['play'] };
function moduleHome(spec, id) {
  for (const sid of MODULE_HOME[id] || []) { const sc = spec.screens.find((x) => x.id === sid); if (sc) return sc; }
  return spec.screens.find((x) => !EXTRA_SCREENS[x.id]) || spec.screens[0];
}

// 고른 모듈을 요청서에 반영: skills 를 바꾸고, 화면에 보이는 모듈은 기능 줄이 없으면 첫 화면에 더한다
// 보기가 남기는 "알아 둘 점" 글 → 그 보기가 켜는 기능(백업 빼고). 기능을 빼면 그 글도 빼려고
// (2026-12-15 앱 5개 시뮬: 🟩 구글 시트를 뺐는데 "구글 시트에도 저장" 알아 둘 점이 남아 AI 가 시트를 다시 넣음)
let NOTE_SKILLS = null;
function noteSkills() {
  if (NOTE_SKILLS) return NOTE_SKILLS;
  NOTE_SKILLS = new Map();
  for (const k of [...APP_KINDS.map((x) => x.id), 'lab']) {
    for (const q of questionsFor(k)) for (const o of q.options || []) {
      const sk = (o.skills || []).filter((x) => x !== 'backup');
      if (o.text && sk.length) NOTE_SKILLS.set(o.text, sk);
    }
  }
  return NOTE_SKILLS;
}

export function applyModulesToSpec(spec, modules = []) {
  const s = spec;
  s.skills = [...new Set(modules)];
  if (Array.isArray(s.notes)) s.notes = s.notes.filter((n) => { const sk = noteSkills().get(n); return !sk || sk.some((x) => s.skills.includes(x)); });
  const all = () => s.screens.flatMap((sc) => sc.items);
  for (const [id, text] of Object.entries(MODULE_FEATURES)) {
    const has = all().find((it) => it.module === id);
    if (s.skills.includes(id) && !has) moduleHome(s, id).items.push({ id: fid(), text, module: id });
    if (!s.skills.includes(id) && has) for (const sc of s.screens) sc.items = sc.items.filter((it) => it.module !== id);
  }
  return s;
}
