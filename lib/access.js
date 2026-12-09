// /api 요청을 받을지 정한다: IDE 화면(같은 출처)에서 온 것만.
// 브라우저는 다른 출처에서 보낸 요청에 Origin / Sec-Fetch-Site 를 붙이므로 이것으로 다른 웹사이트·미리보기 속 앱을 거른다.
// 둘 다 없는 요청(테스트 스크립트·curl 처럼 브라우저가 아닌 이 컴퓨터의 프로그램)은 통과한다. --host 모드에서는 그 앞에서 접속 코드를 본다.
export function apiRequestAllowed({ origin = '', fetchSite = '', own = '' } = {}) {
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false;
  if (origin && origin.toLowerCase() !== String(own).toLowerCase()) return false;
  return true;
}
