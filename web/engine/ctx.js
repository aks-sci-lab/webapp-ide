// 웹판 엔진(일꾼) 안에서 요청마다의 맥락을 이어 주기: node 의 AsyncLocalStorage 대신.
// 엔진 코드는 만들 때 async/await 를 Promise.then 으로 바꿔 두므로(esbuild), then·타이머만 감싸면
// "이 코드를 부른 요청"이 기다림(await) 뒤에도 그대로 이어진다.
let current;
const wrap = (fn) => {
  if (typeof fn !== 'function') return fn;
  const saved = current;
  return function (...a) {
    const prev = current;
    current = saved;
    try { return fn.apply(this, a); } finally { current = prev; }
  };
};
let installed = false;
export function installAsyncContext(g = globalThis) {
  if (installed) return;
  installed = true;
  const then0 = g.Promise.prototype.then;
  g.Promise.prototype.then = function (a, b) { return then0.call(this, wrap(a), wrap(b)); };
  for (const name of ['setTimeout', 'setInterval', 'queueMicrotask', 'requestAnimationFrame', 'setImmediate']) {
    const f = g[name];
    if (typeof f !== 'function') continue;
    g[name] = function (fn, ...rest) { return f.call(g, wrap(fn), ...rest); };
  }
}
export class AsyncLocalStorage {
  run(store, fn, ...args) {
    const prev = current;
    current = { owner: this, store, parent: prev };
    try { return fn(...args); } finally { current = prev; }
  }
  getStore() {
    for (let c = current; c; c = c.parent) if (c.owner === this) return c.store;
    return undefined;
  }
  enterWith(store) { current = { owner: this, store, parent: current }; }
  disable() {}
}
export default { AsyncLocalStorage };
