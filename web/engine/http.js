import { EventEmitter } from './events.js';
export function createServer() {
  const s = new EventEmitter();
  s.listen = (...a) => { const cb = a.find((x) => typeof x === 'function'); if (cb) setTimeout(cb, 0); return s; };
  s.close = (cb) => { cb?.(); return s; };
  s.address = () => ({ port: 0, address: '127.0.0.1' });
  s.closeAllConnections = () => {};
  return s;
}
export const STATUS_CODES = {};
export default { createServer, STATUS_CODES };
