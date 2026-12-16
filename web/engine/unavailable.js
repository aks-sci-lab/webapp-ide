// 🌐 웹판에서 안 되는 기능: 이 컴퓨터의 프로그램을 띄우거나(구독 CLI·실행 파일 만들기),
// 이 컴퓨터에서 따로 서버를 열거나(교실 모드·AI 연결 다리·연수 중계), 설치판에만 있는 것(새 판 받기·폴더 열기).
// 엔진(server.js)에 넘기기 전에 여기서 "웹 버전에서는 아직 안 돼요"(501, code: 'web-edition')로 답합니다.
// 화면의 api() 가 이 글을 알림으로 그대로 보여 주므로 화면 쪽에서 따로 막지 않아도 됩니다.
// 그 밖의 기능은 설치판과 같은 코드(server.js)가 그대로 답합니다. 진짜 브라우저로 눌러 보는 점검·화면 찍기만
// 엔진 안에서 "브라우저가 없어 건너뜀"으로 줄어듭니다 (lib/shot.js · lib/app-verify.js).
export const WEB_EDITION_CODE = 'web-edition';

// [보내는 방법(없으면 모두), 주소 모양, 화면에서 부르는 이름, 덧붙일 한마디]
const RULES = [
  ['POST', /^\/api\/agent\/run\/?$/, '🧠 큰 AI 에게 통째로 맡기기'],
  [null, /^\/api\/ai-bridge(\/|$)/, '💻 AI 연결 다리 켜기'],
  [null, /^\/api\/class-relay(\/|$)/, '🧑‍🏫 교실 모드'],
  [null, /^\/api\/training(\/|$)/, '🎓 연수 모드'],
  [null, /^\/api\/update(\/|$)/, '🆕 제작기 새 판 받기', '웹 버전은 열 때마다 저절로 새 판이에요.'],
  ['POST', /^\/api\/open-folder\/?$/, '📂 저장 폴더 열기', '만든 앱은 이 브라우저 저장 공간에 있어요. 📦 파일로 저장해서 옮길 수 있어요.'],
  ['POST', /^\/api\/export\/pick-folder\/?$/, '📂 내보낼 폴더 고르기', '내보낸 파일은 내려받기로 받아요.'],
  [null, /^\/api\/export\/electron(\/|$)/, '🖥 실행 파일(.exe) 만들기'],
];

export function unavailableAnswer(method, path) {
  const m = String(method || 'GET').toUpperCase();
  const hit = RULES.find(([rm, re]) => (!rm || rm === m) && re.test(String(path || '')));
  if (!hit) return null;
  const [, , name, extra = ''] = hit;
  return {
    error: `"${name}" 기능은 웹 버전 제작기에서는 아직 쓸 수 없어요. 컴퓨터에 설치한 제작기에서 써 주세요.${extra ? ` ${extra}` : ''}`,
    code: WEB_EDITION_CODE,
  };
}

// 시험·문서용: 웹판에서 막는 주소 모양 목록
export const UNAVAILABLE_RULES = RULES.map(([method, re, name]) => ({ method, pattern: re.source, name }));
