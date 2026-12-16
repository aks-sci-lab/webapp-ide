// 웹판에는 컴퓨터 프로그램을 띄울 수 없다: 띄우려 하면 "없음(ENOENT)" 으로 끝난다
import { EventEmitter } from './events.js';
function fake(cmd) {
  const c = new EventEmitter();
  c.pid = 0; c.exitCode = null; c.killed = false;
  const stream = () => Object.assign(new EventEmitter(), { setEncoding() {}, write() { return true; }, end() {}, pipe() {} });
  c.stdout = stream(); c.stderr = stream(); c.stdin = stream();
  c.kill = () => true; c.unref = () => {}; c.ref = () => {};
  setTimeout(() => { c.emit('error', Object.assign(new Error(`웹판에서는 컴퓨터 프로그램(${cmd})을 실행할 수 없어요`), { code: 'ENOENT' })); c.emit('close', -1); }, 0);
  return c;
}
export const spawn = (cmd) => fake(cmd);
export const execFile = (cmd, args, opts, cb) => { const done = [args, opts, cb].find((x) => typeof x === 'function'); setTimeout(() => done?.(Object.assign(new Error('웹판에서는 실행할 수 없어요'), { code: 'ENOENT' }), '', ''), 0); return fake(cmd); };
export const exec = (cmd, opts, cb) => execFile(cmd, [], opts, cb);
export const execSync = () => { throw Object.assign(new Error('웹판에서는 실행할 수 없어요'), { code: 'ENOENT' }); };
export const spawnSync = () => ({ status: -1, error: Object.assign(new Error('웹판에서는 실행할 수 없어요'), { code: 'ENOENT' }), stdout: '', stderr: '' });
export default { spawn, execFile, exec, execSync, spawnSync };
