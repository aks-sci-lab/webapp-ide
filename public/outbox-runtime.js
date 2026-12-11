// 📮 보낼 것 대기함 (app.outbox): 만든 앱이 바깥으로 보내는 것(AI 질문·시트 저장·결과 내기)이
// 연결이 끊겨 실패하면 이 기기에 보관했다가, 연결이 돌아오면 저절로 차례대로 다시 보낸다.
// 교실 한 공유기에 기기 30대가 붙으면 Wi-Fi 가 자주 끊긴다 → 학생이 쓴 것이 사라지지 않게.
//  - 보관: localStorage '__ideOutbox:<앱 이름>' (💾 백업 파일에도 함께 들어감)
//  - 다시 보내기: 연결이 돌아올 때(online)·앱으로 돌아올 때·시간 간격(5초→15초→…→5분)마다, 같은 종류는 들어온 차례대로
//  - 화면: 보관된 것이 있을 때만 위쪽 가운데 작은 알림(📮 못 보낸 것 N개) → 누르면 아래에서 올라오는 시트
//    (지금 다시 보내기 · 파일로 저장 · 빼기(한 번 더 확인))
// 보내는 방법(함수)은 저장할 수 없으므로 앱이 열릴 때마다 app.outbox.register(종류, { send, done }) 로 다시 알려 준다.
// 서버(lib/build.js)·브라우저(public/browser-backend.js) 조립기가 함께 쓰는 순수 글자 (node 전용 모듈 없음)

export const OUTBOX_RUNTIME = String.raw`/* 📮 보낼 것 대기함 */
(() => {
  const A = window.__ideApp;
  if (!A || A.outbox) return;
  const APP = (document.title || 'app').trim();
  const KEY = '__ideOutbox:' + APP;
  const ls = (() => { try { const s = window.localStorage; s.getItem(KEY); return s; } catch (e) { return null; } })();
  let mem = [];
  const load = () => {
    if (!ls) return mem.slice();
    try { const v = JSON.parse(ls.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => x && x.id && x.kind) : []; } catch (e) { return []; }
  };
  const save = (list) => {
    mem = list.slice();
    if (!ls) return;
    try { if (list.length) ls.setItem(KEY, JSON.stringify(list)); else ls.removeItem(KEY); }
    catch (e) { A.emit('outbox:error', { message: '이 기기 저장 공간이 모자라 못 보낸 것을 창을 닫으면 잃을 수 있어요. 📮 에서 파일로 저장해 두세요.' }); }
  };
  // 브라우저가 아닌 곳(점검용 가상 환경)에서도 앱 런타임이 멈추지 않게
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const later = (f, t) => (typeof setTimeout === 'function' ? setTimeout(f, t) : 0);
  const cancel = (h) => { if (h && typeof clearTimeout === 'function') clearTimeout(h); };
  const listen = (t, f) => { try { if (typeof window.addEventListener === 'function') window.addEventListener(t, f); } catch (e) {} };
  const handlers = {};
  const BACKOFF = [5, 15, 30, 60, 120, 300];
  const FETCH_FAIL = /failed to fetch|networkerror|load failed|network request failed|network error|err_internet|err_network/i;
  // 다시 보내면 될 실패인가: 연결 끊김·서버에 닿지 않음 (주소·키가 틀린 것처럼 다시 보내도 안 될 것은 아님)
  const isNetworkError = (e) => {
    if (!e) return false;
    if (e.retry === false && !e.offline) return false;
    if (e.offline === true || e.retry === true) return true;
    if (e.name === 'TypeError' && FETCH_FAIL.test(String(e.message || ''))) return true;
    return nav.onLine === false;
  };
  const plain = (e) => String((e && e.message) || e || '').slice(0, 200);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ago = (t) => {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    return s < 60 ? '방금' : s < 3600 ? Math.floor(s / 60) + '분 전' : s < 86400 ? Math.floor(s / 3600) + '시간 전' : new Date(t).toLocaleString('ko-KR');
  };

  const add = (kind, payload, opts = {}) => {
    const item = { id: uid(), kind: String(kind), label: String(opts.label || (handlers[kind] && handlers[kind].label) || kind).slice(0, 120), payload: payload === undefined ? null : payload, at: Date.now(), tries: opts.error ? 1 : 0, nextAt: Date.now() + BACKOFF[0] * 1000, state: 'wait', error: opts.error ? plain(opts.error) : '' };
    const list = load();
    list.push(item);
    save(list);
    A.emit('outbox:queued', { id: item.id, kind: item.kind, label: item.label, count: list.length });
    changed();
    return item.id;
  };

  // 차례대로 다시 보내기 (같은 종류는 앞의 것이 실패하면 뒤의 것도 기다림 — 순서가 뒤바뀌거나 두 번 들어가지 않게)
  let flushing = null;
  const flush = (kind, force) => {
    if (flushing) return flushing.then(() => (force ? flush(kind, force) : 0));
    const run = async () => {
      const now = Date.now();
      const blocked = new Set();
      let sent = 0;
      for (const it of load()) {
        if (kind && it.kind !== kind) continue;
        if (blocked.has(it.kind)) continue;
        const h = handlers[it.kind];
        if (!h) { blocked.add(it.kind); continue; }
        if (!force && (it.state === 'stuck' || it.nextAt > now)) { blocked.add(it.kind); continue; }
        if (!load().some((x) => x.id === it.id)) continue; // 그사이 다른 창이 보냈거나 사람이 뺌
        let result;
        try {
          result = await h.send(it.payload, { id: it.id, late: true });
        } catch (e) {
          const net = isNetworkError(e);
          const list = load();
          const cur = list.find((x) => x.id === it.id);
          if (cur) {
            cur.tries = (cur.tries || 0) + 1;
            cur.error = plain(e);
            cur.state = net ? 'wait' : 'stuck';
            cur.nextAt = Date.now() + BACKOFF[Math.min(cur.tries - 1, BACKOFF.length - 1)] * 1000;
            save(list);
          }
          blocked.add(it.kind);
          continue;
        }
        save(load().filter((x) => x.id !== it.id));
        sent++;
        try { if (h.done) h.done(result, it.payload, { id: it.id, late: true }); } catch (e) { console.error(e); }
        A.emit('outbox:sent', { id: it.id, kind: it.kind, label: it.label, payload: it.payload, result, late: true });
      }
      return sent;
    };
    const locked = () => (nav.locks && nav.locks.request ? nav.locks.request(KEY, { ifAvailable: true }, (lock) => (lock ? run() : 0)) : run());
    flushing = Promise.resolve().then(locked).catch(() => 0).then((n) => {
      flushing = null;
      changed();
      if (n) toast('📮 보관했던 ' + n + '개를 보냈어요 ✓');
      return n;
    });
    return flushing;
  };

  let timer = 0;
  const schedule = () => {
    cancel(timer);
    const list = load().filter((x) => x.state !== 'stuck' && handlers[x.kind]);
    if (!list.length) return;
    const wait = nav.onLine === false ? 60000 : Math.max(3000, Math.min(...list.map((x) => x.nextAt)) - Date.now());
    timer = later(() => flush(), wait);
  };

  const O = {
    // 보내는 방법 알리기: send(payload) → 결과 (실패면 오류를 던지기), done(결과, payload, { late }) → 보낸 뒤 할 일
    register(kind, h) {
      if (!kind || !h || typeof h.send !== 'function') throw new Error('app.outbox.register(종류, { send: async (내용) => …, done: (결과, 내용) => … })');
      handlers[kind] = { send: h.send, done: h.done, label: h.label || '' };
      if (load().some((x) => x.kind === kind)) later(() => flush(kind), A.ready ? 200 : 1200);
      return O;
    },
    // 보내기: 바로 보내 보고, 연결이 끊겨 실패하면 보관 → { sent: true, result } 또는 { sent: false, queued: true, id }
    async send(kind, payload, opts = {}) {
      const h = handlers[kind];
      if (!h) throw new Error('app.outbox.send: 먼저 app.outbox.register(' + JSON.stringify(kind) + ', { send }) 로 보내는 방법을 알려 주세요');
      if (load().some((x) => x.kind === kind)) {
        // 앞에 못 보낸 것이 있으면 그 뒤에 줄 세운 뒤 차례대로
        const id = add(kind, payload, opts);
        await flush(kind, true);
        return load().some((x) => x.id === id) ? { sent: false, queued: true, id } : { sent: true };
      }
      let result;
      try {
        result = await h.send(payload, { late: false });
      } catch (e) {
        if (opts.queue === false || !isNetworkError(e)) throw e;
        const id = add(kind, payload, { ...opts, error: e });
        return { sent: false, queued: true, id, message: '연결이 끊겨 이 기기에 보관했어요. 연결되면 저절로 보내요.' };
      }
      try { if (h.done) h.done(result, payload, { late: false }); } catch (e) { console.error(e); }
      A.emit('outbox:sent', { kind, payload, result, late: false });
      return { sent: true, result };
    },
    add,
    list(kind) { return load().filter((x) => !kind || x.kind === kind).map((x) => ({ ...x, waiting: !handlers[x.kind] })); },
    count(kind) { return load().filter((x) => !kind || x.kind === kind).length; },
    retry(kind) { return flush(kind, true); },
    remove(id) {
      const list = load();
      const it = list.find((x) => x.id === id);
      if (!it) return false;
      save(list.filter((x) => x.id !== id));
      A.emit('outbox:removed', { id, kind: it.kind, label: it.label, payload: it.payload });
      changed();
      return true;
    },
    download(id) {
      const items = load().filter((x) => !id || x.id === id).map(({ kind, label, payload, at }) => ({ kind, label, payload, savedAt: new Date(at).toISOString() }));
      const d = new Date();
      const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
      const name = APP.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '-못보낸것-' + stamp + '.json';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'webapp-outbox', app: APP, items }, null, 2)], { type: 'application/json' }));
      a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      return name;
    },
    isNetworkError,
    open() { openSheet(); },
  };
  A.outbox = O;

  // ── 화면: 위쪽 가운데 작은 알림 + 아래에서 올라오는 시트 ──
  const css = '#__ideOutbox{position:fixed;left:50%;top:calc(8px + env(safe-area-inset-top, 0px));transform:translateX(-50%);z-index:2147483100;max-width:calc(100% - 24px);display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:8px 14px;min-height:40px;background:#fff7e6;color:#7a4b00;box-shadow:0 3px 14px rgba(0,0,0,.18);font:600 14px/1.2 system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '#__ideOutbox.off{background:#fdecec;color:#9b1c1c}#__ideOutbox.ok{background:#e9f8ef;color:#1f7a4d}#__ideOutbox small{font-weight:400;opacity:.85}'
    + '#__ideOutboxSheet{position:fixed;inset:0;z-index:2147483300;background:rgba(20,22,30,.38);display:flex;align-items:flex-end;justify-content:center;font:14px/1.45 system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif}'
    + '#__ideOutboxSheet .ob-card{background:#fff;color:#222;width:100%;max-width:560px;max-height:80vh;display:flex;flex-direction:column;border-radius:18px 18px 0 0;box-shadow:0 -8px 30px rgba(0,0,0,.25);padding:0 14px calc(14px + env(safe-area-inset-bottom, 0px));animation:ide-ob-up .18s ease-out}'
    + '@keyframes ide-ob-up{from{transform:translateY(40px);opacity:.4}}'
    + '#__ideOutboxSheet .ob-grip{display:flex;justify-content:center;padding:8px 0 4px;cursor:grab;touch-action:none}#__ideOutboxSheet .ob-grip i{width:44px;height:5px;border-radius:999px;background:#c5cad6}'
    + '#__ideOutboxSheet .ob-head{display:flex;align-items:center;justify-content:space-between;gap:8px}#__ideOutboxSheet h3{margin:4px 0;font-size:17px}'
    + '#__ideOutboxSheet .ob-note{color:#5b6270;margin:2px 0 10px;font-size:13px}#__ideOutboxSheet ul{list-style:none;margin:0;padding:0;overflow-y:auto;display:grid;gap:8px}'
    + '#__ideOutboxSheet li{border:1px solid #e6e8ee;border-radius:12px;padding:10px}#__ideOutboxSheet li b{display:block;word-break:break-word}#__ideOutboxSheet li small{display:block;color:#6b7280;margin:2px 0 6px}#__ideOutboxSheet li.stuck{border-color:#f3c4c4;background:#fff8f8}'
    + '#__ideOutboxSheet .ob-row{display:flex;flex-wrap:wrap;gap:6px}#__ideOutboxSheet button{min-height:38px;padding:0 12px;border-radius:10px;border:1px solid #d5d9e0;background:#fff;font:inherit;cursor:pointer;color:inherit}'
    + '#__ideOutboxSheet button.primary{background:#5b5bd6;border-color:#5b5bd6;color:#fff;font-weight:600}#__ideOutboxSheet button.danger{border-color:#e5a3a3;color:#b42318}#__ideOutboxSheet .ob-foot{display:flex;gap:8px;margin-top:12px}#__ideOutboxSheet .ob-foot button.primary{flex:1;min-height:46px}'
    + '@media (prefers-color-scheme: dark){#__ideOutboxSheet .ob-card{background:#1d2027;color:#e6e8ee}#__ideOutboxSheet li{border-color:#2d313b}#__ideOutboxSheet button{background:#15171c;border-color:#2d313b}}'
    + '@media print{#__ideOutbox,#__ideOutboxSheet{display:none!important}}';
  let styled = false;
  const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let chip = null;
  let toastTimer = 0;
  const chipEl = () => {
    if (chip) return chip;
    style();
    chip = el('button');
    chip.id = '__ideOutbox';
    chip.type = 'button';
    chip.className = 'no-print';
    chip.setAttribute('aria-live', 'polite');
    chip.hidden = true;
    chip.addEventListener('click', () => { if (O.count()) openSheet(); else chip.hidden = true; });
    document.body.appendChild(chip);
    return chip;
  };
  const renderChip = () => {
    if (!document.body) return;
    const n = O.count();
    if (!n && !chip) return;
    const c = chipEl();
    if (toastTimer) return; // 잠깐 보이는 알림이 끝나면 다시 그림
    if (!n) { c.hidden = true; return; }
    const stuck = load().some((x) => x.state === 'stuck');
    const off = nav.onLine === false;
    c.className = 'no-print' + (off || stuck ? ' off' : '');
    c.textContent = '';
    c.append(off ? '📴 인터넷 끊김 · 못 보낸 것 ' + n + '개 ' : stuck ? '⚠ 보내지 못한 것 ' + n + '개 ' : '📮 못 보낸 것 ' + n + '개 ', el('small', '', stuck && !off ? '눌러서 확인' : '연결되면 저절로 보내요'));
    c.title = '눌러서 보기 · 적은 내용은 이 기기에 저장되어 있어요';
    c.hidden = false;
  };
  const toast = (msg) => {
    if (!document.body) return;
    const c = chipEl();
    cancel(toastTimer);
    c.className = 'no-print ok';
    c.textContent = msg;
    c.hidden = false;
    toastTimer = later(() => { toastTimer = 0; renderChip(); }, 2600);
  };
  let sheet = null;
  const closeSheet = () => { if (sheet) { sheet.remove(); sheet = null; } };
  const renderSheet = () => {
    if (!sheet) return;
    const ul = sheet.querySelector('ul');
    ul.textContent = '';
    const list = O.list();
    if (!list.length) { closeSheet(); return; }
    for (const it of list) {
      const li = el('li', it.state === 'stuck' ? 'stuck' : '');
      li.appendChild(el('b', '', it.label));
      const why = it.waiting ? '그 기능이 있는 화면을 열면 보내요' : it.state === 'stuck' ? '보내지 못함: ' + (it.error || '알 수 없는 까닭') : nav.onLine === false ? '인터넷 연결을 기다리는 중' : it.tries ? '연결을 기다리는 중 (' + it.tries + '번 시도)' : '보낼 차례를 기다리는 중';
      li.appendChild(el('small', '', ago(it.at) + ' · ' + why));
      const row = el('div', 'ob-row');
      const b = (text, cls, fn) => { const x = el('button', cls, text); x.type = 'button'; x.onclick = fn; row.appendChild(x); return x; };
      if (!it.waiting) b('↻ 다시 보내기', '', async (e) => { e.target.disabled = true; e.target.textContent = '보내는 중…'; await O.retry(it.kind); renderSheet(); });
      b('💾 파일로 저장', '', () => O.download(it.id));
      b('빼기', 'danger', () => {
        row.textContent = '';
        row.appendChild(el('span', '', '정말 뺄까요? 보내지 않은 이 내용은 사라져요. '));
        b('빼기', 'danger', () => { O.remove(it.id); renderSheet(); });
        b('그대로 두기', '', () => renderSheet());
      });
      li.appendChild(row);
      ul.appendChild(li);
    }
  };
  const openSheet = () => {
    if (sheet) { renderSheet(); return; }
    style();
    sheet = el('div');
    sheet.id = '__ideOutboxSheet';
    sheet.className = 'no-print';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', '아직 못 보낸 것');
    const card = el('div', 'ob-card');
    const grip = el('div', 'ob-grip'); grip.title = '아래로 끌면 닫혀요'; grip.appendChild(el('i'));
    const head = el('div', 'ob-head');
    head.appendChild(el('h3', '', '📮 아직 못 보낸 것'));
    const x = el('button', '', '✕'); x.type = 'button'; x.setAttribute('aria-label', '닫기'); x.onclick = closeSheet;
    head.appendChild(x);
    const note = el('p', 'ob-note', '적은 내용은 이 기기에 그대로 저장되어 있어요. 연결이 돌아오면 저절로 차례대로 보내요. 오래 안 되면 파일로 저장해 선생님께 직접 드려도 돼요.');
    const ul = el('ul');
    const foot = el('div', 'ob-foot');
    const all = el('button', 'primary', '↻ 지금 모두 다시 보내기'); all.type = 'button';
    all.onclick = async () => { all.disabled = true; all.textContent = '보내는 중…'; await O.retry(); all.disabled = false; all.textContent = '↻ 지금 모두 다시 보내기'; renderSheet(); };
    foot.appendChild(all);
    card.append(grip, head, note, ul, foot);
    sheet.appendChild(card);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
    sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
    // 손잡이를 아래로 끌면 닫기 (휴대폰처럼)
    let drag = null;
    grip.addEventListener('pointerdown', (e) => { drag = e.clientY; try { grip.setPointerCapture(e.pointerId); } catch (er) {} });
    grip.addEventListener('pointermove', (e) => { if (drag != null) card.style.transform = 'translateY(' + Math.max(0, e.clientY - drag) + 'px)'; });
    grip.addEventListener('pointerup', (e) => { if (drag != null && e.clientY - drag > 80) closeSheet(); else card.style.transform = ''; drag = null; });
    document.body.appendChild(sheet);
    renderSheet();
    x.focus();
  };
  const changed = () => { renderChip(); renderSheet(); schedule(); A.emit('outbox:change', { count: O.count() }); };

  listen('online', () => { renderChip(); flush(undefined, true); });
  listen('offline', renderChip);
  if (document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && O.count()) flush(); });
  listen('storage', (e) => { if (e.key === KEY) { renderChip(); renderSheet(); } });
  const start = () => { renderChip(); schedule(); };
  if (document.body) start(); else if (document.addEventListener) document.addEventListener('DOMContentLoaded', start);
})();`;

// 영역을 만드는 AI 에게 줄 사용법 (늘 들어 있는 기능이므로 런타임 약속에 함께 붙인다)
export const OUTBOX_GUIDE = `- 📮 바깥으로 보내기(연결이 끊겨도 잃지 않게): 교실 Wi-Fi 는 자주 끊깁니다. 결과 내기·제출·다른 서버로 보내기처럼 바깥으로 보내는 것은 fetch 를 바로 부르지 말고 app.outbox 로: 시작할 때 app.outbox.register('영역ID:종류', { label: '📤 결과 내기', send: async (내용) => { const r = await fetch(…); if (!r.ok) throw new Error('…'); return 결과; }, done: (결과, 내용) => { 보낸 뒤 할 일 } }) 한 번, 보낼 때 const r = await app.outbox.send('영역ID:종류', 내용, { label: '1모둠 결과' }). 연결이 끊겨 실패하면 이 기기에 보관하고 연결이 돌아오면 저절로 차례대로 다시 보냅니다(r.queued 가 true — "연결되면 저절로 보내요"라고만 알리고 오류로 다루지 마세요). done 은 바로 보냈을 때도, 나중에 다시 보냈을 때도 불리니 보낸 뒤 할 일은 done 한 곳에. 못 보낸 것 알림·다시 보내기·파일로 저장 화면은 런타임이 이미 띄우므로 따로 만들지 마세요. 💬 app.ai 채팅과 🟩 app.sheets.append 는 이미 이렇게 합니다. 보낼 내용과 학생이 쓴 글·측정값은 보내기 전에 먼저 app.store/app.persist 로 이 기기에 저장해 두세요.`;
