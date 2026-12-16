// node:vm 흉내: 엔진은 문법 검사에만 쓴다 (new vm.Script(코드) 가 오류를 던지는지).
// 웹판에서는 실행하지 않고 acorn 으로 읽어 보기만 한다 (eval 을 쓰지 않음)
import { parse } from 'acorn';
export class Script {
  constructor(code, opts = {}) {
    try {
      parse(String(code), { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
    } catch (e) {
      const se = new SyntaxError(String(e.message || e).replace(/\s*\(\d+:\d+\)$/, ''));
      se.loc = e.loc;
      se.stack = `${opts.filename || 'script'}${e.loc ? `:${e.loc.line}` : ''}\nSyntaxError: ${se.message}`;
      throw se;
    }
    this.code = code;
  }
  runInNewContext() { throw new Error('웹판에서는 쓸 수 없어요'); }
  runInThisContext() { throw new Error('웹판에서는 쓸 수 없어요'); }
}
export const createContext = (o = {}) => o;
export const runInNewContext = () => { throw new Error('웹판에서는 쓸 수 없어요'); };
export default { Script, createContext, runInNewContext };
