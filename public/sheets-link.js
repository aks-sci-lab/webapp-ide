// 🟩 구글 시트 주소 찾기 (서버·화면 공용 순수 함수 — node 전용 모듈 없이)
// 선생님이 요청 글·대화에 적은 주소를 찾아 🟩 구글 시트 기능 설정(skills.json options)에 넣을 때 쓴다.
// 구글 주소만 받는다 (public/skills.js 의 SHEET_URL_RE·SCRIPT_URL_RE 와 같은 잣대: 다른 곳으로 자료를 보내는 앱이 되지 않게).

// 저장용: 시트에 붙인 Apps Script 웹 앱 주소 (…/macros/s/<긴 배포 이름>/exec)
const SCRIPT_IN = /https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec/g;
// 불러오기용: 구글 시트 주소 (…/spreadsheets/d/<시트 이름>/…)
const SHEET_IN = /https:\/\/docs\.google\.com\/spreadsheets\/d\/(?:e\/)?[\w-]{20,}[\w\-./?=&#%]*/g;

const last = (text, re) => {
  const all = String(text || '').match(re) || [];
  // 문장 끝의 마침표·쉼표가 주소에 붙어 오지 않게
  return all.length ? all[all.length - 1].replace(/[.,]+$/, '') : '';
};

// 글에 적힌 주소 (여럿이면 가장 나중 것). 없으면 ''
export function sheetsLinksIn(text) {
  return { sheetsScript: last(text, SCRIPT_IN), sheetsUrl: last(text, SHEET_IN) };
}

// 화면에 보여 줄 때는 가운데를 줄인다 (긴 주소가 창을 밀어내지 않게)
export const shortLink = (u) => {
  const s = String(u || '');
  return s.length > 64 ? `${s.slice(0, 44)}…${s.slice(-12)}` : s;
};
