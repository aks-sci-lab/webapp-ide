// 배포용 설치 파일 잠그기·풀기 (브라우저·node 공용, 바깥 라이브러리 없음)
// 모양: "WIDE1"(5) + 반복 횟수(4, big-endian) + salt(16) + iv(12) + 암호문(AES-256-GCM, 끝 16바이트가 검사값)
// 암호는 파일 어디에도 들어가지 않습니다. 암호가 틀리면 GCM 검사값이 맞지 않아 풀리지 않습니다.
const MAGIC = [0x57, 0x49, 0x44, 0x45, 0x31]; // "WIDE1"
const HEAD = MAGIC.length + 4 + 16 + 12;
export const DEFAULT_ITERATIONS = 600000;

const subtle = () => globalThis.crypto.subtle;

async function deriveKey(password, salt, iterations) {
  const base = await subtle().importKey('raw', new TextEncoder().encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function lock(bytes, password, { iterations = DEFAULT_ITERATIONS } = {}) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iterations);
  const enc = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(HEAD + enc.length);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(MAGIC.length, iterations);
  out.set(salt, MAGIC.length + 4);
  out.set(iv, MAGIC.length + 20);
  out.set(enc, HEAD);
  return out;
}

export async function unlock(bytes, password) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < HEAD + 16 || MAGIC.some((b, i) => u8[i] !== b)) throw new Error('잠긴 설치 파일 모양이 아니에요');
  const iterations = new DataView(u8.buffer, u8.byteOffset).getUint32(MAGIC.length);
  const salt = u8.slice(MAGIC.length + 4, MAGIC.length + 20);
  const iv = u8.slice(MAGIC.length + 20, HEAD);
  const key = await deriveKey(password, salt, iterations);
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv }, key, u8.subarray(HEAD)));
  } catch {
    throw new Error('암호가 맞지 않아요');
  }
}
