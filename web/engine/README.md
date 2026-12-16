# 웹 버전 엔진 — 설치판 서버를 브라우저 일꾼 안에서

웹 버전 제작기(Cloudflare 에 화면 파일만 올림, 주인 결정 2026-12-16 "Cloudflare 로 (서버 없이)")는
설치판 서버(`server.js` + `lib/`)를 **그대로** 묶어 브라우저 일꾼(Web Worker) 안에서 돌립니다.
그래서 서버에 기능을 더하면 웹 버전에도 저절로 생깁니다. 이 폴더는 그 일꾼이 쓰는 node 흉내입니다.

## 묶기 (`lib/web-bundle.js`, 명령 `npm run build:web` → `dist-web/`)

1. esbuild 로 `worker.js`(이것이 `server.js` 를 부름)를 한 파일로 묶습니다. node 내장 모듈은 아래 흉내로 바꾸고(`NODE_SHIMS`), 흉내가 없는 모듈을 부르면 만들기가 "흉내가 없어요"로 멈춥니다.
2. 묶은 것을 `async` 함수로 감싸 한 번 더 돌려 `async/await` 를 낮춥니다(`supported: { 'async-await': false … }`). `ctx.js` 가 `Promise.prototype.then` 을 감싸 요청마다의 맥락(AsyncLocalStorage 자리)을 잇는데, 진짜 `await` 는 `then` 을 거치지 않기 때문입니다.
3. 이름에 내용의 지문을 붙여 `engine-<12자>.js` 로 둡니다 (오래 보관해도 판이 섞이지 않게).

## 파일

| 파일 | 하는 일 |
|---|---|
| `worker.js` | 일꾼 입구. 환경(`WEBAPP_IDE_WEB=1`, `/data/…` 자리)을 놓고 저장 공간을 읽은 뒤 `server.js` 를 부름. 화면이 보낸 요청을 본 서버(5180)·미리보기(5181) 처리기에 넘기고, **답을 끝내기 전에 바뀐 파일을 저장 공간에 다 씀** |
| `vfs.js` · `idb.js` | 파일 = 메모리. 바뀐 것만 모아(0.25초) IndexedDB(`webapp-ide` / `files`)에 씀. 못 쓰면 화면에 알림, 아직 못 쓴 것이 있으면 창을 닫을 때 브라우저가 물음 |
| `fs.js` · `fs-promises.js` · `path.js` · `os.js` · `url.js` · `util.js` · `events.js` · `crypto.js` · `vm.js` · `http.js` · `process.js` | node 흉내 (필요한 만큼만) |
| `express.js` | 작은 express 흉내. `listen(포트)` 는 포트를 열지 않고 "어느 처리기인지"만 적어 둠 |
| `ctx.js` · `async_hooks.js` | AsyncLocalStorage 흉내 |
| `child_process.js` | 프로그램을 띄울 수 없음 → "없음(ENOENT)". 듣는 곳이 없으면 오류를 내지 않음 (잡히지 않은 오류가 되지 않게) |
| `unavailable.js` | 웹 버전에서 안 되는 기능(구독 CLI 를 쓰는 🧠 통째로 맡기기, AI 연결 다리, 교실·연수 모드, 새 판 받기, 폴더 열기·고르기, .exe) → 서버에 넘기기 전에 501 `web-edition` |

## 함정

- `process.argv` 에 두 번째 값이 있으면 `lib/security.js`·`lib/app-verify.js` 의 "직접 실행" 검사가 걸려 엔진이 꺼집니다. `['node']` 로 둡니다.
- 일꾼의 맨 위에서 `export` 하면 안 됩니다 (묶은 것을 함수로 감싸기 때문).
- 일꾼은 잡히지 않은 오류가 나도 계속 돕니다. `worker.js` 가 그것을 막아 화면에 알림(`engine-error`)만 보내고, 화면은 켜진 뒤의 오류를 "멈춤"으로 보지 않습니다.
- Claude API 는 브라우저에서 부를 때 표시(`dangerouslyAllowBrowser`)가 있어야 받아 줍니다 — `lib/ai.js` 가 `WEBAPP_IDE_WEB` 일 때만 붙입니다.

## 시험

`test/web-edition.test.js` 가 묶은 엔진을 node 일꾼(`test/fixtures/web-engine.js`)에서 켜서 바탕 일과 화면이 부르는 `/api` 주소 전부를 보내 보고, 크로미움이 있으면 실제 브라우저에서도 엽니다.
