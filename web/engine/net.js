// 🌐 이 컴퓨터 주소(127.0.0.1 · localhost · [::1])로 가는 요청은 화면(창)이 대신 보낸다.
// 공개 사이트(웹 버전 제작기)가 이 컴퓨터의 프로그램 — 💻 AI 연결(lib/ai-bridge.js), LM Studio·Ollama — 에 묻는 것은
// 크롬이 사람에게 "이 기기의 다른 앱에 접근" 허락을 받아야 하는데, 그 허락은 창에서만 물을 수 있다 (일꾼에서 보내면 묻지 못하고 막힐 수 있음).
// 그래서 엔진(일꾼)의 fetch 를 감싸서, 이 컴퓨터 주소면 화면(public/web-edition.js 의 proxyLoopback)에 보내 달라고 한다.
// 답은 엔진이 보내는 /api 답과 같은 모양(머리 → 조각 → 끝)으로 돌아오고, 멈춤 신호(signal)가 꺼지면 화면 쪽 요청도 끊는다.
const LOOPBACK = /^(127(?:\.\d{1,3}){3}|localhost|\[::1\])$/i;
const NULL_BODY = new Set([101, 204, 205, 304]);

export function isLoopbackUrl(href) {
  try {
    const u = new URL(String(href));
    return u.protocol === 'http:' && LOOPBACK.test(u.hostname);
  } catch {
    return false;
  }
}

const abortError = () => new DOMException('요청을 그만뒀어요', 'AbortError');

async function bodyOf(input, init, method) {
  let b = init.body;
  if (b === undefined && input instanceof Request && !['GET', 'HEAD'].includes(method)) b = await input.clone().arrayBuffer();
  if (b == null) return undefined;
  if (typeof b === 'string') return b;
  if (b instanceof URLSearchParams) return b.toString();
  if (b instanceof ArrayBuffer) return b.slice(0);
  if (ArrayBuffer.isView(b)) return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  if (typeof Blob !== 'undefined' && b instanceof Blob) return b.arrayBuffer();
  return String(b);
}

// post(message, transfer): 화면으로 보내는 길 (브라우저 일꾼의 self.postMessage)
export function installLoopbackFetch(post) {
  const native = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null;
  async function viaPage(href, input, init) {
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = {};
    new Headers((input instanceof Request ? input.headers : undefined) || {}).forEach((v, k) => { headers[k] = v; });
    new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v; });
    const body = await bodyOf(input, init, method);
    const signal = init.signal || (input instanceof Request ? input.signal : null);
    if (signal?.aborted) throw (signal.reason instanceof Error || signal.reason instanceof DOMException ? signal.reason : abortError());
    return new Promise((resolve, reject) => {
      const { port1, port2 } = new MessageChannel();
      let ctrl = null;
      let gotHead = false;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        signal?.removeEventListener('abort', onAbort);
        try { port1.close(); } catch {}
      };
      const fail = (err) => {
        if (!gotHead) { gotHead = true; reject(err); } else { try { ctrl?.error(err); } catch {} }
        done();
      };
      // 멈춘 까닭을 그대로 (시간 초과면 TimeoutError — lib/bridge-client.js 가 "꺼져 있어요"로 알아봄)
      const onAbort = () => {
        try { port1.postMessage({ t: 'abort' }); } catch {}
        fail(signal.reason instanceof Error || signal.reason instanceof DOMException ? signal.reason : abortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      const stream = new ReadableStream({
        start(c) { ctrl = c; },
        cancel() { try { port1.postMessage({ t: 'abort' }); } catch {} done(); },
      });
      port1.onmessage = (e) => {
        const m = e.data || {};
        if (m.t === 'head') {
          gotHead = true;
          resolve(new Response(NULL_BODY.has(m.status) ? null : stream, { status: m.status, statusText: m.statusText || '', headers: m.headers || [] }));
        } else if (m.t === 'chunk') {
          try { ctrl.enqueue(new Uint8Array(m.chunk)); } catch {}
        } else if (m.t === 'end') {
          try { ctrl.close(); } catch {}
          done();
        } else if (m.t === 'error') {
          // 화면에서 보내지 못함: 프로그램이 꺼져 있음·브라우저가 허락을 막음(permission 'denied') 등 — fetch 처럼 TypeError 로
          const err = m.aborted ? abortError() : Object.assign(new TypeError(m.message || 'Failed to fetch'), { cause: { code: 'LOOPBACK_FAILED', permission: m.permission || '' } });
          fail(err);
        }
      };
      post({ t: 'net', url: href, method, headers, body, port: port2 }, [port2, ...(body instanceof ArrayBuffer ? [body] : [])]);
    });
  }
  globalThis.fetch = function fetch(input, init = {}) {
    const href = input instanceof Request ? input.url : String(input?.href ?? input);
    if (!isLoopbackUrl(href)) {
      if (!native) return Promise.reject(new TypeError('fetch 가 없어요'));
      return native(input, init);
    }
    return viaPage(new URL(href).href, input, init || {});
  };
}
