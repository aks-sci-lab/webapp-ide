// 웹판 엔진 일꾼의 node 흉내: process · Buffer (엔진 코드보다 먼저 불러야 함)
import { Buffer } from 'buffer';
const listeners = new Map();
const proc = {
  argv: ['node'],
  env: {},
  platform: 'browser',
  version: 'v22.0.0',
  versions: { node: '22.0.0' },
  pid: 1,
  arch: 'wasm',
  execPath: '/node',
  title: 'webapp-ide-web',
  exitCode: undefined,
  cwd: () => '/app',
  chdir() {},
  umask: () => 0o22,
  uptime: () => performance.now() / 1000,
  hrtime: Object.assign((prev) => {
    const t = performance.now();
    const s = Math.floor(t / 1000), ns = Math.floor((t % 1000) * 1e6);
    if (!prev) return [s, ns];
    let ds = s - prev[0], dn = ns - prev[1];
    if (dn < 0) { ds--; dn += 1e9; }
    return [ds, dn];
  }, { bigint: () => BigInt(Math.floor(performance.now() * 1e6)) }),
  memoryUsage: () => ({ rss: 0, heapTotal: 0, heapUsed: 0, external: 0 }),
  nextTick: (fn, ...a) => queueMicrotask(() => fn(...a)),
  on(ev, fn) { (listeners.get(ev) || listeners.set(ev, []).get(ev)).push(fn); return proc; },
  once(ev, fn) { return proc.on(ev, fn); },
  off(ev, fn) { listeners.set(ev, (listeners.get(ev) || []).filter((f) => f !== fn)); return proc; },
  removeListener(ev, fn) { return proc.off(ev, fn); },
  emit() { return false; },
  emitWarning() {},
  exit(code) { throw Object.assign(new Error(`엔진이 끝내려 했어요 (process.exit ${code})`), { code: 'EXIT' }); },
  kill() { throw Object.assign(new Error('없는 프로그램'), { code: 'ESRCH' }); },
  stdout: { write() { return true; }, isTTY: false },
  stderr: { write() { return true; }, isTTY: false },
  stdin: { on() {}, isTTY: false },
};
globalThis.process = proc;
globalThis.Buffer = Buffer;
globalThis.global = globalThis;
export default proc;
