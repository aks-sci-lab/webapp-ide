// node:path 흉내 (웹판 엔진 일꾼): 엔진의 파일 자리는 모두 / 로 시작하는 리눅스 모양입니다 (/data/projects/<앱>/…)
const CWD = '/app';

function normalizeArray(parts, allowAboveRoot) {
  const out = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') {
      if (out.length && out[out.length - 1] !== '..') out.pop();
      else if (allowAboveRoot) out.push('..');
    } else out.push(p);
  }
  return out;
}

export const sep = '/';
export const delimiter = ':';
export const isAbsolute = (p) => String(p).startsWith('/');

export function normalize(p) {
  const s = String(p);
  if (!s) return '.';
  const abs = isAbsolute(s);
  const trailing = s.endsWith('/');
  let out = normalizeArray(s.split('/'), !abs).join('/');
  if (!out && !abs) out = '.';
  if (out && trailing) out += '/';
  return (abs ? '/' : '') + out;
}

export function join(...parts) {
  const s = parts.filter((x) => {
    if (typeof x !== 'string') throw new TypeError('Path must be a string');
    return x !== '';
  }).join('/');
  return s ? normalize(s) : '.';
}

export function resolve(...parts) {
  let acc = '';
  let abs = false;
  for (let i = parts.length - 1; i >= -1 && !abs; i--) {
    const p = i >= 0 ? String(parts[i]) : CWD;
    if (!p) continue;
    acc = `${p}/${acc}`;
    abs = isAbsolute(p);
  }
  const out = normalizeArray(acc.split('/'), !abs).join('/');
  return (abs ? '/' : '') + out || '.';
}

export function relative(from, to) {
  const a = resolve(from).split('/').filter(Boolean);
  const b = resolve(to).split('/').filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('/');
}

export function dirname(p) {
  const s = String(p);
  if (!s) return '.';
  const t = s.length > 1 ? s.replace(/\/+$/, '') : s;
  const i = t.lastIndexOf('/');
  if (i < 0) return '.';
  if (i === 0) return '/';
  return t.slice(0, i);
}

export function basename(p, ext) {
  const t = String(p).replace(/\/+$/, '');
  let b = t.slice(t.lastIndexOf('/') + 1);
  if (ext && b.endsWith(ext) && b !== ext) b = b.slice(0, -ext.length);
  return b;
}

export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i);
}

export function parse(p) {
  const s = String(p);
  const base = basename(s);
  const ext = extname(s);
  const dir = dirname(s);
  return { root: isAbsolute(s) ? '/' : '', dir: dir === '.' && !s.includes('/') ? '' : dir, base, ext, name: ext ? base.slice(0, -ext.length) : base };
}

export function format(o = {}) {
  const dir = o.dir || o.root || '';
  const base = o.base || `${o.name || ''}${o.ext || ''}`;
  return dir ? (dir.endsWith('/') ? dir + base : `${dir}/${base}`) : base;
}

export const toNamespacedPath = (p) => p;
const path = { sep, delimiter, isAbsolute, normalize, join, resolve, relative, dirname, basename, extname, parse, format, toNamespacedPath };
path.posix = path;
path.win32 = path;
export const posix = path;
export const win32 = path;
export default path;
