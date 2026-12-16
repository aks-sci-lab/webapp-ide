# 웹판 엔진 (시험 단계, 멈춤)

설치판 제작기 서버(`server.js`)를 그대로 묶어 브라우저 일꾼(Web Worker) 안에서 돌리려는 시험 코드입니다.
2026-12-15 시험에서 길잡이 질문과 하네스의 다시 묻기까지 브라우저 안에서 돌았습니다.

2026-12-16 주인 말("일단 멈추고 다른 호스팅 플랫폼과도 비교해봐")에 따라 여기서 멈췄습니다. 호스팅을 고른 뒤 이어서 만듭니다.

- 여기 있는 것: node 흉내(`fs` = 메모리, `path`, `events`, `crypto`, `child_process`, `http`, `os`, `vm`, `url`), 작은 express 흉내(`express.js`), AsyncLocalStorage 흉내(`ctx.js`: `then`·타이머를 감싸 요청마다 맥락을 이어 줌).
- 아직 없는 것: 일꾼 입구(`worker.js`), 브라우저 저장 공간(IndexedDB)에 쓰기, 묶는 명령(esbuild 2단계: 묶은 뒤 async 함수로 감싸고 async/await 를 낮춤), 화면 쪽 연결(`public/web-edition.js`), 시험.
- 함정: `process.argv` 에 두 번째 값이 있으면 `lib/security.js`·`lib/app-verify.js` 의 "직접 실행" 검사가 걸려 엔진이 꺼집니다. `['node']` 로 둡니다.
- 시험 때 쓴 전체 코드(일꾼 입구·묶는 명령·브라우저 시험)는 프로젝트 파일 `hosted-web/engine-wip/` 에 보관해 두었습니다.
- 지금은 어떤 시험·빌드에도 쓰이지 않습니다 (`npm test` 는 `test/` 만, 기능 지도 검사는 `lib/`·`public/` 만 봅니다).
