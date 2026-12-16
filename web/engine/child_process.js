// 웹판에는 컴퓨터 프로그램을 띄울 수 없다: 띄우려 하면 "없음(ENOENT)" 으로 끝난다
import { EventEmitter } from './events.js';
function fake(cmd) {
  const c = new EventEmitter();
  c.pid = 0; c.exitCode = null; c.killed = false;
  const stream = () => Object.assign(new EventEmitter(), { setEncoding() {}, write() { return true; }, end() {}, pipe() {} });
  c.stdout = stream(); c.stderr = stream(); c.stdin = stream();
  c.kill = () => true; c.unref = () => {}; c.ref = () => {};
  // 듣는 곳이 없으면 'error' 를 내지 않는다: execFile(…, 콜백) 은 콜백으로 알리므로 돌려준 것에는 듣는 곳이 없다
  // (진짜 node 의 execFile 도 그 안에서 오류를 받아 콜백에 넘긴다). 내 버리면 엔진 안의 잡히지 않은 오류가 된다
  setTimeout(() => {
    if (c.listenerCount('error')) c.emit('error', Object.assign(new Error(`웹판에서는 컴퓨터 프로그램(${cmd})을 실행할 수 없어요`), { code: 'ENOENT' }));
    c.emit('exit', -1, null);
    c.emit('close', -1, null);
  }, 0);
  return c;
}
export const spawn = (cmd) => fake(cmd);
export const execFile = (cmd, args, opts, cb) => { const done = [args, opts, cb].find((x) => typeof x === 'function'); setTimeout(() => done?.(Object.assign(new Error('웹판에서는 실행할 수 없어요'), { code: 'ENOENT' }), '', ''), 0); return fake(cmd); };
export const exec = (cmd, opts, cb) => execFile(cmd, [], opts, cb);
export const execSync = () => { throw Object.assign(new Error('웹판에서는 실행할 수 없어요'), { code: 'ENOENT' }); };
export const spawnSync = () => ({ status: -1, error: Object.assign(new Error('웹판에서는 실행할 수 없어요'), { code: 'ENOENT' }), stdout: '', stderr: '' });
export default { spawn, execFile, exec, execSync, spawnSync };
