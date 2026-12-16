// 웹판 엔진의 오래 두는 저장소: 이 브라우저 저장 공간(IndexedDB) 하나에 파일 하나를 한 줄로 둡니다.
// 열쇠 = 파일 자리(/data/projects/<앱>/layout.json 같은 것), 값 = vfs.js 의 { t: 'f'|'d', d: 내용, m: 고친 시각 }.
// 켤 때 모두 읽어 메모리(vfs.js)에 올리고, 그 뒤로는 바뀐 것만 모아서(write) 한 번에 씁니다.
const DB_NAME = 'webapp-ide';
const STORE = 'files';

const done = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

export async function openIdbStore(name = DB_NAME) {
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('이 브라우저 저장 공간을 열지 못했어요'));
    r.onblocked = () => reject(new Error('다른 탭이 저장 공간을 붙잡고 있어요'));
  });
  return {
    kind: 'idb',
    async loadAll() {
      const st = db.transaction(STORE, 'readonly').objectStore(STORE);
      // 같은 읽기 묶음 안의 두 요청은 같은 차례(열쇠 순서)로 답한다
      const [keys, values] = await Promise.all([done(st.getAllKeys()), done(st.getAll())]);
      return keys.map((k, i) => [String(k), values[i]]);
    },
    // batch: [[자리, 값 또는 null(지움)], …] 을 한 묶음(transaction)으로: 중간에 끊겨도 반만 써지지 않게
    write(batch) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const st = tx.objectStore(STORE);
        for (const [p, v] of batch) {
          if (v) st.put(v, p);
          else st.delete(p);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('저장하지 못했어요'));
        tx.onabort = () => reject(tx.error || new Error('저장이 중간에 멈췄어요'));
      });
    },
    async clear() {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    },
  };
}

// 저장 공간이 없는 곳(시험·저장 공간을 막은 브라우저): 메모리에만 둡니다 (탭을 닫으면 사라짐)
export function memoryStore(initial = []) {
  const m = new Map(initial);
  const copy = (v) => (v && typeof v === 'object' ? { ...v, d: v.d instanceof Uint8Array ? new Uint8Array(v.d) : v.d } : v);
  return {
    kind: 'memory',
    async loadAll() { return [...m].map(([k, v]) => [k, copy(v)]); },
    async write(batch) { for (const [p, v] of batch) { if (v) m.set(p, copy(v)); else m.delete(p); } },
    async clear() { m.clear(); },
  };
}
