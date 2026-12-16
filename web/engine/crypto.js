// node:crypto 흉내: 엔진이 쓰는 것만 (임의 바이트·같은지 비교·sha1)
import { Buffer } from 'buffer';
export function randomBytes(n) { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return Buffer.from(b); }
export const randomUUID = () => globalThis.crypto.randomUUID();
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
function sha1(bytes) {
  const ml = bytes.length * 8;
  const withOne = bytes.length + 1;
  const total = Math.ceil((withOne + 8) / 64) * 64;
  const m = new Uint8Array(total);
  m.set(bytes); m[bytes.length] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 4, ml >>> 0); dv.setUint32(total - 8, Math.floor(ml / 2 ** 32));
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  const odv = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((h, i) => odv.setUint32(i * 4, h));
  return out;
}
export function createHash(alg) {
  if (String(alg).toLowerCase() !== 'sha1') throw new Error('웹판에서는 sha1 만 됩니다: ' + alg);
  const parts = [];
  return {
    update(d) { parts.push(typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d)); return this; },
    digest(enc) {
      const len = parts.reduce((s, p) => s + p.length, 0);
      const all = new Uint8Array(len);
      let off = 0; for (const p of parts) { all.set(p, off); off += p.length; }
      const b = Buffer.from(sha1(all));
      return enc ? b.toString(enc) : b;
    },
  };
}
export const webcrypto = globalThis.crypto;
// 웹판에 없는 것(설치판 새 판 받기의 암호 풀기 등): 불러오기만으로는 멈추지 않고, 부르면 알린다
const notHere = (name) => () => { throw new Error(`웹 버전 제작기에서는 쓸 수 없는 기능이에요 (${name})`); };
export const pbkdf2 = (...a) => { const cb = a.find((x) => typeof x === 'function'); setTimeout(() => cb?.(new Error('웹 버전 제작기에서는 쓸 수 없는 기능이에요 (pbkdf2)')), 0); };
export const createDecipheriv = notHere('createDecipheriv');
export const createCipheriv = notHere('createCipheriv');
export const createHmac = notHere('createHmac');
export default { randomBytes, randomUUID, timingSafeEqual, createHash, webcrypto, pbkdf2, createDecipheriv, createCipheriv, createHmac };
