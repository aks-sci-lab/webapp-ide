// express 흉내 (웹판 엔진 일꾼 안): 엔진(server.js)이 쓰는 만큼만.
// 화면의 /api 요청을 받아 같은 처리기를 돌리고, 답(머리글 + 본문 조각)을 돌려준다.
import { EventEmitter } from './events.js';
import * as vfs from './vfs.js';

const TYPES = { html: 'text/html; charset=utf-8', text: 'text/plain; charset=utf-8', json: 'application/json; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };

function compile(pattern, end) {
  if (pattern instanceof RegExp) return { re: pattern, keys: [] };
  const keys = [];
  const src = String(pattern).replace(/\/+$/, '').split('/').map((seg) => {
    if (!seg) return '';
    if (seg === '*') { keys.push('0'); return '(.*)'; }
    return seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\?:([A-Za-z_][A-Za-z0-9_]*)(\\\?)?/g, (_m, k, opt) => { keys.push(k); return opt ? '?([^/]*)' : '([^/]+)'; });
  }).join('/');
  return { re: new RegExp(`^${src}${end ? '/?$' : '(?=/|$)'}`, 'i'), keys };
}

function parseQuery(search) {
  const q = {};
  for (const [k, v] of new URLSearchParams(search)) {
    if (k in q) q[k] = [].concat(q[k], v); else q[k] = v;
  }
  return q;
}

export class EngineResponse extends EventEmitter {
  constructor(onHead, onChunk, onEnd) {
    super();
    this.statusCode = 200;
    this.headers = {};
    this.locals = {};
    this.headersSent = false;
    this.writableEnded = false;
    this.finished = false;
    this._onHead = onHead; this._onChunk = onChunk; this._onEnd = onEnd;
  }
  status(n) { this.statusCode = n; return this; }
  sendStatus(n) { this.statusCode = n; return this.end(String(n)); }
  setHeader(k, v) { this.headers[String(k).toLowerCase()] = String(v); return this; }
  set(k, v) { if (typeof k === 'object') { for (const [a, b] of Object.entries(k)) this.setHeader(a, b); return this; } return this.setHeader(k, v); }
  header(k, v) { return this.set(k, v); }
  getHeader(k) { return this.headers[String(k).toLowerCase()]; }
  removeHeader(k) { delete this.headers[String(k).toLowerCase()]; }
  type(t) { return this.setHeader('content-type', TYPES[t] || (t.includes('/') ? t : TYPES.text)); }
  writeHead(code, h = {}) { this.statusCode = code; for (const [k, v] of Object.entries(h)) this.setHeader(k, v); this._head(); return this; }
  flushHeaders() { this._head(); }
  _head() { if (this.headersSent) return; this.headersSent = true; this._onHead({ status: this.statusCode, headers: { ...this.headers } }); }
  write(chunk) {
    if (this.writableEnded) return false;
    this._head();
    if (chunk != null && chunk !== '') this._onChunk(typeof chunk === 'string' ? chunk : chunk instanceof Uint8Array ? chunk : String(chunk));
    return true;
  }
  end(chunk) {
    if (this.writableEnded) return this;
    if (chunk != null && chunk !== '') this.write(chunk); else this._head();
    this.writableEnded = true; this.finished = true;
    this._onEnd();
    queueMicrotask(() => { this.emit('finish'); this.emit('close'); });
    return this;
  }
  json(obj) { if (!this.getHeader('content-type')) this.type('json'); return this.end(JSON.stringify(obj)); }
  send(body) {
    if (body == null) return this.end();
    if (typeof body === 'object' && !(body instanceof Uint8Array)) return this.json(body);
    if (!this.getHeader('content-type')) this.type(typeof body === 'string' ? 'html' : 'application/octet-stream');
    return this.end(body);
  }
  redirect(a, b) { const [code, url] = typeof a === 'number' ? [a, b] : [302, a]; this.statusCode = code; this.setHeader('location', url); return this.end(); }
  sendFile(p) {
    try { const data = vfs.readFile(p); if (!this.getHeader('content-type')) this.type(/\.html?$/.test(p) ? 'html' : /\.json$/.test(p) ? 'json' : 'application/octet-stream'); return this.end(new Uint8Array(data)); }
    catch { return this.status(404).json({ error: '파일이 없어요' }); }
  }
  download(p, name) { this.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name || p.split('/').pop())}`); return this.sendFile(p); }
  attachment(name) { this.setHeader('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name || '')}`); return this; }
}

const listening = new Map();
// 엔진(server.js)이 열려고 한 포트 → 그 앱 (일꾼 입구 worker.js 가 요청을 어느 앱에 넘길지 고를 때 씀)
export const listeningApps = () => listening;

function makeApp() {
  const stack = [];
  const add = (method, path, fns, end) => {
    const { re, keys } = compile(path, end);
    for (const fn of fns.flat()) stack.push({ method, path, re, keys, fn, end });
  };
  const app = function (req, res, next) { return app.handle(req, res, next); };
  app.use = (a, ...rest) => { if (typeof a === 'function' || Array.isArray(a)) add(null, '/', [a, ...rest], false); else add(null, a, rest, false); return app; };
  for (const m of ['get', 'post', 'put', 'delete', 'patch', 'options', 'head']) app[m] = (path, ...fns) => { add(m.toUpperCase(), path, fns, true); return app; };
  app.all = (path, ...fns) => { add('ALL', path, fns, true); return app; };
  app.set = () => app;
  app.disable = () => app;
  app.enable = () => app;
  app.locals = {};
  // 진짜로 포트를 열지는 않고, 어느 포트로 열려고 했는지만 적어 둔다 (본 서버 5180 · 미리보기 5181 을 이것으로 알아봄)
  app.listen = (...a) => {
    const s = new EventEmitter();
    const port = Number(a[0]) || 0;
    s.close = (cb) => { cb?.(); return s; };
    s.address = () => ({ port, address: '127.0.0.1' });
    s.closeAllConnections = () => {};
    if (port && !listening.has(port)) listening.set(port, app);
    const cb = a.find((x) => typeof x === 'function');
    if (cb) setTimeout(cb, 0);
    return s;
  };
  app.handle = (req, res, done) => {
    let i = 0;
    const fullPath = req.path;
    const next = (err) => {
      while (i < stack.length) {
        const L = stack[i++];
        if (L.method && L.method !== 'ALL' && L.method !== req.method && !(L.method === 'GET' && req.method === 'HEAD')) continue;
        const m = L.re.exec(fullPath);
        if (!m) continue;
        const isErrHandler = L.fn.length === 4;
        if (err && !isErrHandler) continue;
        if (!err && isErrHandler) continue;
        if (L.end) {
          req.params = {};
          L.keys.forEach((k, j) => { req.params[k] = m[j + 1] === undefined ? undefined : decodeURIComponent(m[j + 1]); });
        }
        const base = L.end ? '' : m[0].replace(/\/$/, '');
        req.baseUrl = L.end ? req.baseUrl || '' : base;
        if (!L.end) req.path = fullPath.slice(base.length) || '/';
        const restore = () => { req.path = fullPath; req.baseUrl = ''; };
        try {
          const r = isErrHandler ? L.fn(err, req, res, (e) => { restore(); next(e); }) : L.fn(req, res, (e) => { restore(); next(e); });
          if (r && typeof r.catch === 'function') r.catch((e) => { restore(); next(e); });
        } catch (e) {
          restore();
          return next(e);
        }
        return;
      }
      if (done) return done(err);
      if (err) {
        if (!res.headersSent) res.status(err.status || 500).json({ error: err.message || String(err) });
        else res.end();
        return;
      }
      if (!res.headersSent) res.status(404).json({ error: `없는 주소예요: ${req.method} ${fullPath}` });
    };
    next();
  };
  return app;
}

export function makeRequest({ method = 'GET', url, headers = {}, body }) {
  const u = new URL(url, 'http://127.0.0.1');
  const req = new EventEmitter();
  Object.assign(req, {
    method: method.toUpperCase(),
    url: u.pathname + u.search,
    originalUrl: u.pathname + u.search,
    path: u.pathname,
    baseUrl: '',
    query: parseQuery(u.search),
    params: {},
    body: body === undefined ? {} : body,
    headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])),
    socket: { remoteAddress: '127.0.0.1' },
    connection: { remoteAddress: '127.0.0.1' },
    ip: '127.0.0.1',
    protocol: 'http',
    hostname: '127.0.0.1',
  });
  req.headers.host ||= '127.0.0.1:5180';
  req.get = (k) => req.headers[String(k).toLowerCase()];
  return req;
}

export default function express() { return makeApp(); }
express.json = () => (req, res, next) => next();
express.urlencoded = () => (req, res, next) => next();
express.static = () => (req, res, next) => next();
express.Router = () => makeApp();
