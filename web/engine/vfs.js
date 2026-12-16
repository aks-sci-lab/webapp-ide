// 웹판 엔진의 파일 저장소: 모든 파일을 메모리에 두고(빠르게·동기 읽기도 되게), 바뀐 것만 브라우저 저장소(IndexedDB)에 모아서 씁니다.
// 설치판이 컴퓨터 폴더에 쓰는 것(projects/<앱>/layout.json, regions/… , settings.json)을 같은 모양으로 둡니다.
import path from './path.js';

const nodes = new Map([['/', { t: 'd', m: Date.now() }]]);
const watchers = new Set();
let persistFilter = () => false;
let store = null; // { put(entries), del(paths) }
const dirty = new Map();
let flushTimer = null;
let flushing = Promise.resolve();
const flushListeners = new Set();
// 아직 저장 공간에 다 쓰지 못한 것이 있는지 (화면이 창을 닫을 때 "나갈까요?"를 묻는 데 씀)
let unsavedNow = false;
const unsavedListeners = new Set();
function setUnsaved(v) {
  if (v === unsavedNow) return;
  unsavedNow = v;
  for (const f of unsavedListeners) try { f(v); } catch {}
}
export function onUnsavedChange(fn) { unsavedListeners.add(fn); return () => unsavedListeners.delete(fn); }

export const norm = (p) => path.resolve('/app', String(p ?? ''));
const err = (code, msg, p) => Object.assign(new Error(`${code}: ${msg}, '${p}'`), { code, errno: -1, syscall: msg, path: p });

export function configurePersistence({ filter, backend }) { persistFilter = filter; store = backend; }
export function onFlush(fn) { flushListeners.add(fn); return () => flushListeners.delete(fn); }
function markDirty(p) {
  if (!store || !persistFilter(p)) return;
  dirty.set(p, nodes.get(p) || null);
  setUnsaved(true);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 250);
}
export function flush() {
  clearTimeout(flushTimer);
  if (!dirty.size) return flushing;
  const batch = [...dirty.entries()];
  dirty.clear();
  const run = flushing.then(() => store.write(batch)).then(() => { for (const f of flushListeners) f({ ok: true, count: batch.length }); }, (e) => {
    for (const [p, v] of batch) if (!dirty.has(p)) dirty.set(p, v);
    for (const f of flushListeners) f({ ok: false, error: e });
  }).then(() => { if (flushing === run && !dirty.size) setUnsaved(false); });
  flushing = run;
  return run;
}
export const pendingWrites = () => dirty.size;
export function loadEntries(entries) {
  for (const [p, v] of entries) {
    if (!v) continue;
    ensureParents(p);
    nodes.set(p, v);
  }
}
function ensureParents(p) {
  const parts = [];
  for (let d = path.dirname(p); d !== '/' && !nodes.has(d); d = path.dirname(d)) parts.unshift(d);
  for (const d of parts) { nodes.set(d, { t: 'd', m: Date.now() }); markDirty(d); }
}
function emit(type, p) {
  for (const w of watchers) {
    if (p === w.root || p.startsWith(w.root === '/' ? '/' : w.root + '/')) {
      const rel = path.relative(w.root, p);
      if (!w.recursive && rel.includes('/')) continue;
      try { w.fn(type, rel); } catch {}
    }
  }
}

export const exists = (p) => nodes.has(norm(p));
export function stat(p0) {
  const p = norm(p0);
  const n = nodes.get(p);
  if (!n) throw err('ENOENT', 'no such file or directory', p0);
  const size = n.t === 'f' ? (typeof n.d === 'string' ? new TextEncoder().encode(n.d).length : n.d.length) : 0;
  const mtime = new Date(n.m);
  return { isFile: () => n.t === 'f', isDirectory: () => n.t === 'd', isSymbolicLink: () => false, size, mtime, mtimeMs: n.m, ctime: mtime, ctimeMs: n.m, birthtime: mtime, birthtimeMs: n.m, atime: mtime, atimeMs: n.m, mode: n.t === 'd' ? 0o40755 : 0o100644 };
}
export function readFile(p0, enc) {
  const p = norm(p0);
  const n = nodes.get(p);
  if (!n) throw err('ENOENT', 'open', p0);
  if (n.t === 'd') throw err('EISDIR', 'illegal operation on a directory, read', p0);
  const encoding = typeof enc === 'string' ? enc : enc?.encoding;
  if (encoding) {
    if (typeof n.d === 'string') return n.d;
    return new TextDecoder().decode(n.d);
  }
  return Buffer.from(typeof n.d === 'string' ? new TextEncoder().encode(n.d) : n.d);
}
function toData(data) {
  if (typeof data === 'string') return data;
  if (data instanceof Uint8Array) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  return String(data);
}
export function writeFile(p0, data, opts) {
  const p = norm(p0);
  const parent = nodes.get(path.dirname(p));
  if (!parent) throw err('ENOENT', 'open', p0);
  if (parent.t !== 'd') throw err('ENOTDIR', 'not a directory', p0);
  const had = nodes.get(p);
  if (had?.t === 'd') throw err('EISDIR', 'illegal operation on a directory, open', p0);
  if (opts?.flag === 'wx' && had) throw err('EEXIST', 'file already exists', p0);
  nodes.set(p, { t: 'f', d: toData(data), m: Date.now() });
  markDirty(p);
  emit(had ? 'change' : 'rename', p);
}
export function appendFile(p0, data) {
  const p = norm(p0);
  const n = nodes.get(p);
  if (n?.t === 'f') {
    const a = typeof n.d === 'string' ? n.d : new TextDecoder().decode(n.d);
    const b = typeof data === 'string' ? data : new TextDecoder().decode(toData(data));
    n.d = a + b; n.m = Date.now();
    markDirty(p); emit('change', p);
    return;
  }
  writeFile(p0, data);
}
export function mkdir(p0, opts) {
  const p = norm(p0);
  const recursive = typeof opts === 'object' ? Boolean(opts?.recursive) : false;
  const n = nodes.get(p);
  if (n) {
    if (n.t !== 'd') throw err('EEXIST', 'file already exists', p0);
    if (!recursive) throw err('EEXIST', 'file already exists', p0);
    return undefined;
  }
  const parent = path.dirname(p);
  if (!nodes.has(parent)) {
    if (!recursive) throw err('ENOENT', 'no such file or directory', p0);
    mkdir(parent, { recursive: true });
  } else if (nodes.get(parent).t !== 'd') throw err('ENOTDIR', 'not a directory', p0);
  nodes.set(p, { t: 'd', m: Date.now() });
  markDirty(p);
  emit('rename', p);
  return recursive ? p : undefined;
}
function children(p) {
  const pre = p === '/' ? '/' : p + '/';
  const out = [];
  for (const k of nodes.keys()) if (k !== p && k.startsWith(pre) && !k.slice(pre.length).includes('/')) out.push(k);
  return out;
}
export function readdir(p0, opts) {
  const p = norm(p0);
  const n = nodes.get(p);
  if (!n) throw err('ENOENT', 'scandir', p0);
  if (n.t !== 'd') throw err('ENOTDIR', 'not a directory, scandir', p0);
  const kids = children(p).sort();
  if (opts?.withFileTypes) {
    return kids.map((k) => {
      const c = nodes.get(k);
      return { name: path.basename(k), parentPath: p, path: p, isFile: () => c.t === 'f', isDirectory: () => c.t === 'd', isSymbolicLink: () => false };
    });
  }
  return kids.map((k) => path.basename(k));
}
export function rm(p0, opts = {}) {
  const p = norm(p0);
  const n = nodes.get(p);
  if (!n) { if (opts.force) return; throw err('ENOENT', 'no such file or directory, rm', p0); }
  if (n.t === 'd') {
    const kids = children(p);
    if (kids.length && !opts.recursive) throw err(opts.dirOnly ? 'ENOTEMPTY' : 'EISDIR', 'rm', p0);
    const pre = p + '/';
    for (const k of [...nodes.keys()]) if (k.startsWith(pre)) { nodes.delete(k); markDirty(k); }
  }
  if (p === '/') return;
  nodes.delete(p);
  markDirty(p);
  emit('rename', p);
}
export function unlink(p0) {
  const n = nodes.get(norm(p0));
  if (n?.t === 'd') throw err('EISDIR', 'unlink', p0);
  rm(p0);
}
export function rmdir(p0, opts = {}) {
  const n = nodes.get(norm(p0));
  if (n && n.t !== 'd') throw err('ENOTDIR', 'rmdir', p0);
  rm(p0, { recursive: Boolean(opts.recursive), dirOnly: true });
}
export function rename(a0, b0) {
  const a = norm(a0), b = norm(b0);
  const n = nodes.get(a);
  if (!n) throw err('ENOENT', 'rename', a0);
  if (a === b) return;
  if (!nodes.has(path.dirname(b))) throw err('ENOENT', 'rename', b0);
  const target = nodes.get(b);
  if (target?.t === 'd' && n.t === 'd' && children(b).length) throw err('ENOTEMPTY', 'rename', b0);
  if (target) rm(b, { recursive: true, force: true });
  const moves = [[a, n]];
  if (n.t === 'd') for (const [k, v] of nodes) if (k.startsWith(a + '/')) moves.push([k, v]);
  for (const [k] of moves) { nodes.delete(k); markDirty(k); }
  for (const [k, v] of moves) { const nk = b + k.slice(a.length); nodes.set(nk, v); markDirty(nk); }
  emit('rename', a);
  emit('rename', b);
}
export function copyFile(a0, b0) {
  const a = norm(a0);
  const n = nodes.get(a);
  if (!n) throw err('ENOENT', 'copyfile', a0);
  if (n.t === 'd') throw err('EISDIR', 'copyfile', a0);
  writeFile(b0, typeof n.d === 'string' ? n.d : new Uint8Array(n.d));
}
export function cp(a0, b0, opts = {}) {
  const a = norm(a0), b = norm(b0);
  const n = nodes.get(a);
  if (!n) throw err('ENOENT', 'cp', a0);
  if (n.t === 'f') return copyFile(a, b);
  if (!opts.recursive) throw err('EISDIR', 'cp', a0);
  mkdir(b, { recursive: true });
  for (const k of children(a)) cp(k, path.join(b, path.basename(k)), opts);
}
export function watch(root0, opts, fn) {
  const w = { root: norm(root0), recursive: Boolean(opts?.recursive), fn };
  watchers.add(w);
  return { close: () => watchers.delete(w), on() { return this; }, unref() { return this; } };
}
export function allFiles(prefix = '/') {
  const out = [];
  for (const [k, v] of nodes) if (v.t === 'f' && (k === prefix || k.startsWith(prefix.endsWith('/') ? prefix : prefix + '/'))) out.push(k);
  return out.sort();
}
export const entryOf = (p) => nodes.get(norm(p));
// 저장해 두는 파일들의 크기 (글자는 UTF-8 바이트로) — 저장 공간 안내용
export function bytesUnder(prefix = '/data') {
  let n = 0;
  const pre = prefix.endsWith('/') ? prefix : `${prefix}/`;
  for (const [k, v] of nodes) {
    if (v.t !== 'f' || !(k === prefix || k.startsWith(pre))) continue;
    n += typeof v.d === 'string' ? new TextEncoder().encode(v.d).length : v.d.length;
  }
  return n;
}
