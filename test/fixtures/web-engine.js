// 시험용: 묶은 웹판 엔진(dist-web/engine-<판>.js)을 node 의 일꾼(worker_threads) 안에서 브라우저 일꾼처럼 돌린다.
// 엔진은 Promise.then 을 감싸므로(요청마다의 맥락) 시험 쪽과 섞이지 않게 꼭 따로 된 일꾼에서 돌린다.
// 저장 공간(IndexedDB)이 없으니 엔진은 메모리에만 둔다 — 브라우저 저장 공간은 크로미움 시험이 따로 본다.
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const BOOT = `
const { parentPort, workerData } = require('node:worker_threads');
// 브라우저 일꾼처럼: 잡히지 않은 오류가 나도 일꾼은 계속 돌고, 화면에는 알림만 간다 (node 는 기본으로 일꾼을 끝내 버림)
const notice = (e) => parentPort.postMessage({ t: 'notice', kind: 'engine-error', message: String((e && e.stack) || e).slice(0, 2000) });
process.on('uncaughtException', notice);
process.on('unhandledRejection', notice);
globalThis.self = globalThis;
self.postMessage = (m, t) => parentPort.postMessage(m, t);
parentPort.on('message', (m) => { if (typeof self.onmessage === 'function') self.onmessage({ data: m.data, ports: m.ports || [] }); });
import(workerData.url).catch((e) => parentPort.postMessage({ t: 'boot-error', error: String(e && e.stack || e) }));
`;

export async function startEngine(engineFile, { timeoutMs = 30000 } = {}) {
  const w = new Worker(BOOT, { eval: true, workerData: { url: pathToFileURL(engineFile).href } });
  const notices = [];
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('엔진이 제때 켜지지 않음')), timeoutMs);
    w.on('message', (m) => {
      if (m?.t === 'ready') { clearTimeout(t); resolve(m); }
      else if (m?.t === 'boot-error') { clearTimeout(t); reject(new Error(m.error)); }
      else if (m?.t === 'notice') notices.push(m);
    });
    w.on('error', (e) => { clearTimeout(t); reject(e); });
  });
  const info = await ready;

  // 화면(public/web-edition.js)과 같은 모양으로 보낸다: { t:'req', method, url, headers, body(글자), preview } + 답 받을 통로
  // waitMs 를 주면 그 시간 안에 끝나지 않는 답(실시간 감시 등)은 받기를 그만두고 { timedOut: true } 로 돌려준다
  function request(method, url, body, { headers = {}, preview = false, onChunk = null, waitMs = 0 } = {}) {
    return new Promise((resolve, reject) => {
      const { port1, port2 } = new MessageChannel();
      let head = null;
      const parts = [];
      const t = setTimeout(() => {
        if (waitMs) { try { port1.postMessage({ t: 'cancel' }); } catch {} }
        port1.close();
        if (waitMs) resolve({ status: head?.status ?? 0, headers: head?.headers || {}, text: parts.join(''), json: null, timedOut: true });
        else reject(new Error(`답이 없음: ${method} ${url}`));
      }, waitMs || timeoutMs);
      port1.on('message', (m) => {
        if (m.t === 'head') head = m;
        else if (m.t === 'chunk') {
          const text = typeof m.chunk === 'string' ? m.chunk : Buffer.from(m.chunk).toString('utf8');
          parts.push(text);
          onChunk?.(text, () => port1.postMessage({ t: 'cancel' }));
        } else if (m.t === 'end') {
          clearTimeout(t);
          port1.close();
          const text = parts.join('');
          let json = null;
          try { json = JSON.parse(text); } catch {}
          resolve({ status: head?.status ?? 0, headers: head?.headers || {}, text, json });
        }
      });
      w.postMessage({ data: { t: 'req', method, url, headers: { 'content-type': 'application/json', ...headers }, body, preview }, ports: [port2] }, [port2]);
    });
  }
  function control(t) {
    return new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.once('message', (m) => { port1.close(); resolve(m); });
      w.postMessage({ data: { t }, ports: [port2] }, [port2]);
    });
  }
  return { info, notices, request, control, close: () => w.terminate() };
}
