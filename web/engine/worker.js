// 🌐 웹판 엔진 일꾼: 설치판 서버(server.js)를 이 브라우저의 일꾼(Web Worker) 안에서 그대로 돌린다.
// 화면(public/web-edition.js)이 보낸 /api 요청을 server.js 의 처리기에 넘기고, 답(머리글 + 본문 조각)을 돌려준다.
// - 파일: 메모리(vfs.js)에 두고, 바뀐 것만 이 브라우저 저장 공간(IndexedDB, idb.js)에 모아서 씀
// - 포트를 열지 않음: server.js 가 열려던 포트(본 서버 5180 · 미리보기 5181)로 어느 쪽 처리기인지 알아봄
// - 웹판에서 안 되는 기능(unavailable.js)은 server.js 에 넘기지 않고 "아직 안 돼요"로 답함
// - 이 컴퓨터 주소로 가는 요청(💻 AI 연결 등)은 화면이 대신 보냄 (net.js)
// lib/web-bundle.js 가 이 파일을 server.js 와 함께 한 파일(engine-<판>.js)로 묶는다.
import './process.js';
import { installAsyncContext } from './ctx.js';
import * as vfs from './vfs.js';
import { makeRequest, EngineResponse, listeningApps } from './express.js';
import { openIdbStore, memoryStore } from './idb.js';
import { unavailableAnswer } from './unavailable.js';
import { installLoopbackFetch } from './net.js';

installAsyncContext();
// 이 컴퓨터 주소(💻 AI 연결·LM Studio·Ollama)로 가는 요청은 화면에 맡긴다 (크롬 "이 기기의 앱 접근" 허락은 창에서 묻기 때문 — net.js)
installLoopbackFetch((m, transfer) => self.postMessage(m, transfer));

const DATA = '/data';
const MAIN_PORT = 5180;
const PREVIEW_PORT = 5181;
Object.assign(process.env, {
  WEBAPP_IDE_WEB: '1',
  PORT: String(MAIN_PORT),
  PREVIEW_PORT: String(PREVIEW_PORT),
  SETTINGS_PATH: `${DATA}/settings.json`,
  PROJECTS_DIR: `${DATA}/projects`,
  LOGS_DIR: `${DATA}/logs`,
});

const post = (m) => self.postMessage(m);
const keep = (p) => p === DATA || p.startsWith(`${DATA}/`);
let store = null;

async function boot() {
  // 저장 공간을 못 열면(막아 둔 브라우저·사생활 보호 창 일부) 메모리에만 두고, 화면에 알린다
  let storage = 'idb';
  if (globalThis.indexedDB) {
    store = await openIdbStore().catch((e) => {
      storage = 'memory';
      post({ t: 'notice', kind: 'no-storage', message: String(e?.message || e) });
      return memoryStore();
    });
  } else {
    storage = 'memory';
    store = memoryStore();
  }
  vfs.loadEntries(await store.loadAll());
  vfs.configurePersistence({ filter: keep, backend: store });
  vfs.onFlush((r) => { if (!r.ok) post({ t: 'notice', kind: 'save-failed', message: String(r.error?.message || r.error || '') }); });
  vfs.onUnsavedChange((on) => post({ t: 'notice', kind: 'unsaved', on }));
  for (const d of [DATA, '/tmp', '/app', '/home']) vfs.mkdir(d, { recursive: true });

  await import('../../server.js');

  const apps = listeningApps();
  const main = apps.get(MAIN_PORT);
  const preview = apps.get(PREVIEW_PORT);
  if (!main || !preview) throw new Error('제작기 엔진이 제대로 켜지지 않았어요');
  return { main, preview, storage };
}
const booted = boot();

function answer(port, status, body) {
  port.postMessage({ t: 'head', status, headers: { 'content-type': 'application/json; charset=utf-8' } });
  port.postMessage({ t: 'chunk', chunk: JSON.stringify(body) });
  port.postMessage({ t: 'end' });
}

async function handleRequest(msg, port) {
  const { main, preview } = await booted;
  const url = new URL(String(msg.url || '/'), `http://127.0.0.1:${MAIN_PORT}`);
  if (!msg.preview) {
    const miss = unavailableAnswer(msg.method, url.pathname);
    if (miss) return answer(port, 501, miss);
  }
  // 서버의 express.json() 자리: 글자로 온 본문은 JSON 이면 읽어 둔다 (못 읽으면 글자 그대로)
  let body = msg.body;
  if (typeof body === 'string') {
    if (!body.trim()) body = undefined;
    else try { body = JSON.parse(body); } catch {}
  }
  const req = makeRequest({
    method: msg.method,
    url: url.pathname + url.search,
    // 화면에서 온 요청: 같은 출처(lib/access.js) · 이 컴퓨터 주소(guardHost) 로 보이게
    headers: { ...(msg.headers || {}), host: `127.0.0.1:${msg.preview ? PREVIEW_PORT : MAIN_PORT}`, 'sec-fetch-site': 'same-origin' },
    body,
  });
  let ended = false;
  const res = new EngineResponse(
    (head) => port.postMessage({ t: 'head', ...head }),
    (chunk) => {
      if (chunk instanceof Uint8Array) {
        const copy = chunk.slice();
        port.postMessage({ t: 'chunk', chunk: copy }, [copy.buffer]);
      } else port.postMessage({ t: 'chunk', chunk });
    },
    // 답을 끝내기 전에 이 요청이 바꾼 파일을 저장 공간에 다 쓴다 → 화면이 "됐어요"를 본 뒤 곧바로 창을 닫아도 남는다
    () => { ended = true; vfs.flush().then(() => port.postMessage({ t: 'end' })); },
  );
  // 화면이 받기를 그만두면(실시간 감시 끄기 등) 연결이 끊긴 것으로 알린다.
  // 멈춤(⏹)은 이것이 아니라 POST /api/stop 으로만 온다 (AGENTS.md "멈추면 정말 멈추게, 끊긴 것만으로는 멈추지 않게")
  port.onmessage = (e) => {
    if (e.data?.t !== 'cancel' || ended) return;
    req.aborted = true;
    req.emit('aborted');
    req.emit('close');
    res.emit('close');
  };
  (msg.preview ? preview : main).handle(req, res);
}

// 저장 공간 쓰기를 바로 끝내기 (창을 닫거나 숨길 때·새 판으로 바꾸기 전)
async function handleControl(msg, port) {
  if (msg.t === 'flush') {
    await booted.catch(() => {});
    await vfs.flush();
    return port?.postMessage({ ok: true, pending: vfs.pendingWrites() });
  }
  if (msg.t === 'info') {
    const { storage } = await booted;
    return port?.postMessage({ ok: true, storage, bytes: vfs.bytesUnder(DATA), files: vfs.allFiles(DATA).length, pending: vfs.pendingWrites() });
  }
  port?.postMessage({ ok: false, error: `모르는 요청: ${msg.t}` });
}

self.onmessage = (ev) => {
  const msg = ev.data || {};
  const port = ev.ports?.[0];
  const work = msg.t === 'req' ? handleRequest(msg, port) : handleControl(msg, port);
  work.catch((e) => {
    if (!port) return;
    if (msg.t === 'req') answer(port, 500, { error: `제작기 엔진에서 문제가 생겼어요: ${String(e?.message || e)}` });
    else port.postMessage({ ok: false, error: String(e?.message || e) });
  });
};

// 요청 밖에서 난 오류(타이머 등)는 엔진을 멈추지 않고 화면에만 알린다
// (브라우저 일꾼은 잡히지 않은 오류가 나도 계속 돈다. 막지 않으면 화면 쪽 Worker 의 'error' 로 넘어감)
self.addEventListener?.('unhandledrejection', (e) => {
  e.preventDefault?.();
  post({ t: 'notice', kind: 'engine-error', message: String(e.reason?.stack || e.reason || '').slice(0, 2000) });
});
self.addEventListener?.('error', (e) => {
  e.preventDefault?.();
  post({ t: 'notice', kind: 'engine-error', message: String(e.error?.stack || e.message || '').slice(0, 2000) });
});

booted.then(
  ({ storage }) => post({ t: 'ready', storage }),
  (e) => post({ t: 'boot-error', error: String(e?.stack || e?.message || e).slice(0, 4000) }),
);
