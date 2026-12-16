// node:events 흉내 (웹판 엔진 일꾼): 엔진이 쓰는 만큼의 EventEmitter
export class EventEmitter {
  constructor() { this._ev = new Map(); }
  on(name, fn) {
    if (!this._ev) this._ev = new Map();
    const list = this._ev.get(name) || [];
    list.push(fn);
    this._ev.set(name, list);
    return this;
  }
  addListener(name, fn) { return this.on(name, fn); }
  prependListener(name, fn) { const list = this._ev?.get(name) || []; list.unshift(fn); (this._ev ||= new Map()).set(name, list); return this; }
  once(name, fn) {
    const once = (...a) => { this.off(name, once); fn.apply(this, a); };
    once.listener = fn;
    return this.on(name, once);
  }
  off(name, fn) {
    const list = this._ev?.get(name);
    if (!list) return this;
    const i = list.findIndex((f) => f === fn || f.listener === fn);
    if (i >= 0) list.splice(i, 1);
    if (!list.length) this._ev.delete(name);
    return this;
  }
  removeListener(name, fn) { return this.off(name, fn); }
  removeAllListeners(name) { if (name === undefined) this._ev?.clear(); else this._ev?.delete(name); return this; }
  emit(name, ...args) {
    const list = this._ev?.get(name);
    if (!list?.length) {
      if (name === 'error') throw args[0] instanceof Error ? args[0] : new Error(String(args[0]));
      return false;
    }
    for (const fn of [...list]) fn.apply(this, args);
    return true;
  }
  listeners(name) { return [...(this._ev?.get(name) || [])].map((f) => f.listener || f); }
  listenerCount(name) { return this._ev?.get(name)?.length || 0; }
  eventNames() { return [...(this._ev?.keys() || [])]; }
  setMaxListeners() { return this; }
  getMaxListeners() { return 0; }
}
export const once = (em, name) => new Promise((resolve) => em.once(name, (...a) => resolve(a)));
export default EventEmitter;
EventEmitter.EventEmitter = EventEmitter;
EventEmitter.once = once;
