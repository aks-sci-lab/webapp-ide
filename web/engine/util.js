// node:util 흉내 (웹판 엔진): 엔진이 쓰는 만큼만
export function promisify(fn) {
  // 웹판에 없는 함수(예: crypto.pbkdf2 를 미리 감싸 두는 곳)도 불러오기만으로는 멈추지 않게, 부를 때 알린다
  if (typeof fn !== 'function') return async () => { throw new Error('웹 버전 제작기에서는 쓸 수 없는 기능이에요'); };
  return (...args) => new Promise((resolve, reject) => {
    fn(...args, (err, ...rest) => (err ? reject(err) : resolve(rest.length > 1 ? rest : rest[0])));
  });
}
export function inspect(v) {
  try { return typeof v === 'string' ? v : JSON.stringify(v); } catch { return String(v); }
}
export const format = (...a) => a.map((x) => (typeof x === 'string' ? x : inspect(x))).join(' ');
export const types = { isPromise: (v) => Boolean(v && typeof v.then === 'function') };
const TE = globalThis.TextEncoder;
const TD = globalThis.TextDecoder;
export { TE as TextEncoder, TD as TextDecoder };
export default { promisify, inspect, format, types, TextEncoder: TE, TextDecoder: TD };
