// 📋 칠판에 모으기 모듈: app.board
// 모둠(학생 기기)이 낸 결과를 전자칠판 화면에 모은다. 길은 둘 (주인 결정 2026-12-14 "둘 다 만들기"):
//   ① 선생님 컴퓨터(🧑‍🏫 교실 모드, lib/class-relay.js 의 /class/submit · /class/board): 수업 코드만 넣으면 됨.
//      결과는 선생님 컴퓨터 메모리에만 있고 교실 모드를 끄면 사라진다. 학교 밖으로 나가지 않는다.
//   ② 구글 시트(🟩 app.sheets 가 켜져 있고 선생님이 시트를 연결했을 때): 제작기가 없는 선생님·교실 Wi-Fi 가
//      기기끼리 막힌 학교용. 결과가 선생님 구글 시트에 남는다.
// 둘 다 안 되면 📮 보낼 것 대기함(app.outbox)에 남아 다시 보내거나 파일로 내보낼 수 있다.
// AI 가 매번 새로 짜면 틀리기 쉬운 것(수업 코드 → 주소 계산·끊겼을 때 보관·몇 초마다 다시 읽기·같은 모둠이 다시 내면 바꾸기)을 미리 시험한 코드로 준다.

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.board) return;
  // 저장 이름: 제작기가 넣어 준 이름(window.__ideAppKey — 앱 제목을 바꿔도 이 기기의 기록이 그대로 남게)을 먼저, 없으면 제목
  const APP = String(window.__ideAppKey || document.title || 'app').trim();
  const TITLE = String(document.title || APP).trim(); // 선생님 창에 보여 줄 이름 (지금 제목)
  const KEY = '__ideBoard:' + APP;
  const AI_KEY = '__ideAi:' + APP;
  const ls = (() => { try { return window.localStorage; } catch { return null; } })();
  const readJson = (k, d) => { try { const v = JSON.parse((ls && ls.getItem(k)) || 'null'); return v == null ? d : v; } catch { return d; } };
  const writeJson = (k, v) => { try { ls && ls.setItem(k, JSON.stringify(v)); } catch {} };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAME_RE = /^[a-z][a-z0-9-]{0,39}$/;
  // 구글 시트에 쌓는 줄. 앞 다섯 칸은 앱이 다시 읽는 칸(예전에 내보낸 앱·이미 쓰던 시트와 같은 차례)이고,
  // 뒤 세 칸은 선생님이 시트를 열어 읽으라고 덧붙인다: 낸 때(이 기기 시각)·앱·내용(이름: 값 · …)
  const HEADER = ['시각', '칠판', '이름', '기기', '자료', '낸 때', '앱', '내용'];
  const plainText = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v == null ? '' : v));
  const readable = (data) => {
    if (!data || typeof data !== 'object') return plainText(data);
    return (Array.isArray(data) ? data.map(plainText) : Object.keys(data).map((k) => k + ': ' + plainText(data[k]))).join(' · ').slice(0, 2000);
  };

  // 수업 코드 → 선생님 컴퓨터 주소 (lib/class-relay.js makeCode 와 같은 계산). 틀린 코드면 ''
  const CLASS_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const CLASS_PORT = 47816;
  const classCode = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const classIp = (k) => {
    const code = classCode(k);
    if (code.length !== 13 || typeof BigInt !== 'function') return '';
    let n = BigInt(0);
    for (const ch of code) { const i = CLASS_ALPHA.indexOf(ch); if (i < 0) return ''; n = n * BigInt(31) + BigInt(i); }
    if (n >> BigInt(64)) return '';
    const ip = n >> BigInt(32);
    return [24, 16, 8, 0].map((sft) => Number((ip >> BigInt(sft)) & BigInt(255))).join('.');
  };
  const localUrl = (u) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u);
  // 수업 코드는 💬 AI 채팅에 넣은 것을 그대로 쓴다 (한 번만 넣게). 없으면 여기서 따로 받은 것.
  // stale = 선생님 컴퓨터가 "맞지 않는다"고 답한 코드(지난 수업의 코드). 그 코드로는 다시 묻지 않는다:
  // 수업 코드는 교실 모드를 켤 때마다 바뀌는데, 낡은 코드로 몇 초마다 물으면 이 기기가 "틀린 코드" 잠금에 걸려 맞는 새 코드도 통하지 않았다 (수업 현장 검증 2026-12-23)
  const conf = () => {
    const own = readJson(KEY, {}) || {};
    const stale = classCode(own.stale);
    const ok = (k) => { const c = classCode(k); return classIp(c) && c !== stale ? c : ''; };
    let code = ok(own.code);
    if (code) return { code, url: String(own.url || ''), stale };
    const ai = readJson(AI_KEY, {}) || {};
    if (!ai.provider || ai.provider === 'teacher') { code = ok(ai.key); if (code) return { code, url: String(ai.url || ''), stale }; }
    return { code: '', url: '', stale };
  };
  // 주소는 코드에서 나온다 (시험용으로 이 컴퓨터 주소나, 코드와 같은 주소에 다른 포트를 따로 적어 둔 경우만 그 주소)
  const classUrl = (c) => (c.url && (localUrl(c.url) || c.url.indexOf('http://' + classIp(c.code) + ':') === 0) ? c.url.replace(/\/+$/, '') : 'http://' + classIp(c.code) + ':' + CLASS_PORT);
  const deviceId = () => {
    let v = '';
    try { v = (ls && ls.getItem('__ideAiDevice')) || ''; } catch {}
    if (!/^[a-z0-9]{8,20}$/.test(v)) { v = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4); try { ls && ls.setItem('__ideAiDevice', v); } catch {} }
    return v;
  };
  const sheetsOn = () => !!(A.sheets && A.sheets.configured && A.sheets.configured.write);
  const via = () => (conf().code ? 'teacher' : sheetsOn() ? 'sheets' : '');
  const offline = (message) => Object.assign(new Error(message), { offline: true });
  const stop = (message, code) => Object.assign(new Error(message), { retry: false, code });
  // 구글 시트 쪽 오류를 쉬운 말로 (브라우저의 영어 오류 글 "Failed to fetch"·"HTTP 403" 을 화면에 그대로 내지 않는다)
  // 닿지 못한 것이면 offline → 보낼 것은 보관하고, 읽기는 천천히 다시 해 본다
  const sheetErr = (e, later) => {
    const m = String((e && (e.raw || e.message)) || e);
    if (navigator.onLine === false || (e && e.net) || /Failed to fetch|NetworkError|Load failed|HTTP 5/i.test(m)) return offline('구글 시트에 닿지 못했어요. ' + later);
    if (/HTTP 4|Unexpected|JSON/i.test(m)) return stop('구글 시트가 받아 주지 않았어요. 선생님이 시트 연결 주소를 확인해 주세요.');
    return stop(m.replace(/^시트(에 저장| 불러오기): /, '').replace(/ \(인터넷 연결 없음\)$/, ''));
  };
  const HTTPS = !!(window.location && window.location.protocol === 'https:');
  const STALE_MSG = '수업 코드가 바뀌었어요. 지난 수업의 코드가 남아 있었어요 — 선생님 화면의 새 코드를 넣어 주세요.';
  // 닿지 못한 까닭: 인터넷 주소(https)로 연 앱은 브라우저가 교실 안 컴퓨터로 가는 길을 막거나 허락을 묻는다 (크롬 계열은 허락하면 됨)
  const unreachable = () => (HTTPS
    ? '선생님 컴퓨터에 닿지 못했어요. 이 앱을 인터넷 주소(https)로 열었다면 브라우저가 "주변 기기(로컬 네트워크)에 연결해도 될까요?" 하고 물을 때 [허용]을 눌러야 해요. 묻지 않거나 그래도 안 되면(아이폰·아이패드 등) 앱 파일을 이 기기에 받아서 열어 주세요.'
    : '선생님 컴퓨터에 닿지 못했어요. 같은 교실 Wi-Fi 인지, 선생님이 교실 모드를 켰는지 확인해 주세요.');

  // 연결 상태: checked = 선생님 컴퓨터가 받아 준 코드, reach = 마지막으로 물었을 때 닿았는가
  let checked = '';
  let reach = true;
  const state = () => {
    const c = conf();
    if (c.code) return checked === c.code && reach ? 'connected' : 'saved';
    if (sheetsOn()) return 'sheets';
    return c.stale ? 'stale' : 'none';
  };
  // 상태가 바뀌면 'board:ready' 를 알린다 (앱이 연결 줄을 다시 그리게)
  let lastState = '';
  const note = (force) => { const s = state(); if (force || s !== lastState) { lastState = s; A.emit('board:ready', { via: via(), state: s }); } };
  // 저장해 둔 코드가 거절됨 = 지난 수업 코드. 표시해 두고(다시 묻지 않게) 앱에 알린다
  const markStale = (code) => {
    const own = readJson(KEY, {}) || {};
    const mine = classCode(own.code);
    writeJson(KEY, { ...(mine && mine !== code ? { code: mine, url: String(own.url || '') } : {}), stale: code });
    if (checked === code) checked = '';
    A.emit('board:error', { message: STALE_MSG, code: 'bad-code' });
    note();
  };

  // 선생님 컴퓨터에 묻기. c0 을 주면 그 코드로(코드 창에서 넣어 보는 코드), 없으면 저장해 둔 코드로.
  // 인터넷 주소(https)로 연 앱은 브라우저에 "교실 안 컴퓨터로 간다"고 알려야 허락 창이 뜬다
  const call = async (path, init, c0) => {
    const c = c0 || conf();
    const opt = { cache: 'no-store', ...(init || {}) };
    const base = classUrl(c);
    if (HTTPS && !localUrl(base)) opt.targetAddressSpace = 'local';
    let res;
    try { res = await fetch(base + path, opt); }
    catch (e) { if (!c0) { reach = false; note(); } throw offline(unreachable()); }
    let data = null;
    try { data = await res.json(); } catch {}
    if (!c0) reach = true;
    if (res.ok) { if (!c0) { checked = c.code; note(); } return data || {}; }
    if (res.status === 401) {
      if (c0) throw stop('수업 코드가 맞지 않아요. 선생님 화면의 코드를 다시 넣어 주세요.', 'bad-code');
      markStale(c.code);
      throw stop(STALE_MSG, 'bad-code');
    }
    if (res.status === 503) throw offline('교실 모드가 꺼져 있어요. 선생님이 다시 켜면 보낼게요.');
    if (res.status === 429 && data && data.code === 'rate') throw offline(data.error || '잠시 뒤 다시 보낼게요.');
    throw stop((data && data.error) || '선생님 컴퓨터가 받지 못했어요.', data && data.code);
  };
  const body = (obj) => ({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(obj) });
  const helloPath = (code) => '/class/hello?code=' + encodeURIComponent(code) + '&device=' + encodeURIComponent(deviceId()) + (polls.size ? '&role=board' : '');

  // 실제로 보내기 (📮 대기함이 끊겼을 때 다시 부른다)
  const deliver = async (p) => {
    const how = via();
    if (how === 'teacher') {
      const c = conf();
      await call('/class/submit', body({ code: c.code, device: deviceId(), who: p.who, board: p.board, app: APP, title: TITLE, data: p.data }));
      return { via: 'teacher' };
    }
    if (how === 'sheets') {
      const when = new Date(p.at || Date.now());
      const row = [when.toISOString(), p.board, p.who, deviceId(), JSON.stringify(p.data), when.toLocaleString('ko-KR'), APP, readable(p.data)];
      try { await A.sheets.append([row], { header: HEADER, queue: false }); }
      catch (e) { throw sheetErr(e, '인터넷이 되면 다시 보낼게요.'); }
      return { via: 'sheets' };
    }
    throw stop(conf().stale ? STALE_MSG : '보낼 곳이 정해지지 않았어요. 수업 코드를 넣어 주세요.', conf().stale ? 'bad-code' : 'no-route');
  };
  if (A.outbox) A.outbox.register('board', { label: '📋 칠판에 내기', send: deliver, done: (r, p, info) => A.emit('board:sent', { board: p.board, via: r && r.via, late: !!(info && info.late) }) });

  const hiddenKey = (name) => KEY + ':hidden:' + name;
  // 칠판 이름마다 읽는 줄은 하나: 여러 칸이 같은 칠판을 봐도 한 번만 읽어 나눠 준다
  // (칸 5개가 따로 읽어 기기 한 대가 1분 읽기 한도에 닿던 일, 수업 현장 검증 2026-12-23)
  const polls = new Map(); // 칠판 이름 → { name, subs: Set, timer, key, last, slow, hold, busy, again }
  // 💬 AI 채팅의 ⚙ 연결에 수업 코드를 넣어 연결되면 칠판에 내기도 함께 된다 → 앱이 "연결됨" 을 그리게 board:ready 를 알림
  if (A.on) A.on('ai:ready', () => { note(); B.refresh(); });
  const showCodeText = (c) => c.replace(/(.{4})(.{4})(.{0,5})/, '$1-$2-$3');
  // 코드 창을 닫은 까닭 (넣었는데 연결이 안 된 것과, 아예 안 넣은 것을 가려 말하려고)
  let lastSetup = { failed: '' };
  let staleAsked = false; // 낡은 코드 + 시트 연결: 새 코드를 물어봤는지 (이 창을 연 동안 한 번)
  const noRoute = () => (lastSetup.failed ? '선생님 컴퓨터와 연결하지 못해 내지 못했어요. 수업 코드와 교실 Wi-Fi 를 확인하고 다시 눌러 주세요.'
    : conf().stale ? '수업 코드가 바뀌었어요. 새 코드를 넣어야 낼 수 있어요.' : '수업 코드를 넣지 않아 내지 못했어요.');

  const runPoll = async (p) => {
    if (p.busy) { p.again = true; return; }
    clearTimeout(p.timer);
    if (!p.subs.size) return;
    p.busy = true;
    const how = via();
    try {
      if (how && !(p.hold > Date.now())) {
        const items = await B.read(p.name);
        p.slow = 1;
        const key = JSON.stringify(items);
        const fresh = key !== p.key;
        p.key = key; p.last = { items, via: how };
        for (const s of [...p.subs]) { if (s.key === key) continue; s.key = key; try { s.cb(items, { via: how }); } catch (e) { console.error(e); } }
        if (fresh) A.emit('board:items', { board: p.name, count: items.length, via: how });
      }
    } catch (e) {
      // 지난 수업 코드: call 이 표시하고 알렸다 → 새 코드를 넣을 때까지 묻지 않는다 (via() 가 '' 이 됨)
      if (e && e.code === 'bad-code') p.slow = 1;
      // 잠긴 동안(틀린 코드가 여러 번)에는 1분 쉬었다 다시
      else if (e && e.code === 'locked') { p.hold = Date.now() + 60000; A.emit('board:error', { board: p.name, message: e.message, code: 'locked' }); }
      // "너무 자주" 는 화면에 알리지 않고 천천히 다시 (빨간 글이 되풀이되던 것)
      else if (e && e.offline && /자주|잠시/.test(e.message || '')) p.slow = Math.min(p.slow * 2, 8);
      // 닿지 않으면 알리고 조금씩 천천히 (다시 닿으면 바로 원래대로)
      else { if (e && e.offline) p.slow = Math.min(p.slow * 2, 8); A.emit('board:error', { board: p.name, message: e.message }); }
    }
    p.busy = false;
    if (!p.subs.size) return;
    if (p.again) { p.again = false; return runPoll(p); }
    const every = Math.min(...[...p.subs].map((s) => s.every || (how === 'sheets' ? 8000 : 2500)));
    p.timer = setTimeout(() => runPoll(p), document.hidden ? 15000 : Math.max(1500, every) * p.slow);
  };

  const B = {
    // 지금 어느 길로 가는지: 'teacher'(선생님 컴퓨터) · 'sheets'(구글 시트) · ''(아직 없음)
    via,
    get ready() { return !!via(); },
    // 연결 상태: 'connected'(선생님 컴퓨터가 받아 줌) · 'saved'(코드는 넣었고 선생님 컴퓨터를 찾는 중) · 'sheets'(구글 시트로) · 'stale'(수업 코드가 바뀜) · 'none'
    get state() { return state(); },
    // 연결 줄에 그대로 보여 줄 글 (상태가 바뀌면 'board:ready' 가 오니 그때 다시 읽기)
    statusText() {
      const s = state();
      return s === 'connected' ? '🟢 연결됨 · 수업 코드 ' + B.code
        : s === 'saved' ? '🟡 선생님 컴퓨터를 찾는 중 · 수업 코드 ' + B.code
        : s === 'sheets' ? '🟩 구글 시트로 모으는 중' + (conf().stale ? ' · ⚠ 수업 코드가 바뀌었어요 (새 코드를 넣으면 선생님 컴퓨터로 모여요)' : '')
        : s === 'stale' ? '⚠ 수업 코드가 바뀌었어요 · 새 코드를 넣어 주세요'
        : '⚪ 아직 연결 전이에요';
    },
    // 넣어 둔 수업 코드 (보여 주기용 'ABCD-EFGH-JKMNP', 없으면 ''). 칠판 화면 위쪽에 크게 보여 주면 학생이 따라 넣는다
    get code() { const c = conf().code; return c ? showCodeText(c) : ''; },
    // 아직 못 보내 이 기기에 보관 중인 것의 수 (칠판 이름을 주면 그 칠판 것만)
    pending(name) { return A.outbox ? A.outbox.list('board').filter((x) => !name || (x.payload && x.payload.board === name)).length : 0; },
    // 수업 코드를 화면 가득 크게 (전자칠판에서 학생이 보고 따라 넣게). 아직 코드가 없으면 코드 넣는 창부터
    async showCode() {
      if (!conf().code) { await B.setup(); if (!conf().code) return false; }
      const old = document.querySelector('dialog.ide-board-big'); if (old) old.remove();
      const d = document.createElement('dialog');
      d.className = 'ide-board-big';
      d.innerHTML = '<p>앱의 🔗 수업 코드 넣기 · ⚙ AI 연결 에 넣을 <b>수업 코드</b></p><div class="ide-board-big-code">' + esc(B.code) + '</div><form method="dialog"><button class="primary">닫기</button></form>';
      document.body.appendChild(d);
      d.addEventListener('close', () => d.remove());
      if (d.showModal) d.showModal(); else d.setAttribute('open', '');
      return true;
    },
    // 내기. data 는 숫자·글·목록·객체(작게, 요약한 값). 같은 기기가 같은 칠판에 다시 내면 앞의 것이 바뀐다.
    // → { sent: true, via } 또는 { sent: false, queued: true } (연결이 끊겨 이 기기에 보관, 연결되면 저절로 보냄 → 그때 'board:sent' 가 { late: true } 로 온다)
    async send(name, data, opts = {}) {
      if (!NAME_RE.test(String(name))) throw new Error("app.board.send('칠판이름', 자료): 칠판 이름은 영어 소문자로 시작하는 짧은 이름으로 (예: 'results')");
      if (data === undefined || data === null) throw new Error('app.board.send: 낼 자료가 비어 있습니다');
      const ask = opts.ask !== false;
      lastSetup = { failed: '' };
      if (!via() && ask) await B.setup(conf().stale ? { note: STALE_MSG } : {});
      // 지난 수업 코드가 남아 있었는데 구글 시트도 이어져 있으면 말없이 시트로만 가게 된다 → 한 번은 새 코드를 물어본다
      // (닫으면 시트로 보냄. 선생님이 오늘은 시트로만 모으는 날일 수 있으니 이 창을 연 동안 한 번만)
      else if (ask && !staleAsked && via() === 'sheets' && conf().stale) { staleAsked = true; await B.setup({ note: STALE_MSG + ' (닫으면 구글 시트로 보내요)' }); }
      if (!via()) throw stop(noRoute(), 'no-route');
      const p = { board: String(name), data: JSON.parse(JSON.stringify(data)), who: String(opts.who || '').slice(0, 24), at: Date.now() };
      const go = () => (A.outbox ? A.outbox.send('board', p, { label: '📋 칠판에 내기' + (p.who ? ' (' + p.who + ')' : '') }) : deliver(p).then((result) => ({ sent: true, result })));
      let r;
      try { r = await go(); }
      catch (e) {
        // 지난 수업 코드가 남아 있었으면: 새 코드를 바로 묻고, 연결되면 한 번 더 보낸다
        if (!(e && e.code === 'bad-code') || !ask) throw e;
        await B.setup({ note: STALE_MSG });
        if (!via()) throw e;
        r = await go();
      }
      // 앞서 보관해 둔 것 뒤에 줄을 섰다가 낡은 코드로 막힌 때도 새 코드를 묻는다
      if (r.queued && ask && A.outbox && !via() && conf().stale) {
        await B.setup({ note: STALE_MSG });
        if (via()) { await A.outbox.retry('board'); if (!A.outbox.list('board').some((x) => x.id === r.id)) r = { sent: true, result: { via: via() } }; }
      }
      if (r.queued) { A.emit('board:queued', { board: p.board }); return { sent: false, queued: true, message: '연결이 끊겨 이 기기에 보관했어요. 연결되면 저절로 보내요.' }; }
      if (!A.outbox) A.emit('board:sent', { board: p.board, via: r.result.via, late: false });
      return { sent: true, via: (r.result && r.result.via) || via() };
    },
    // 한 번 읽기 → [{ id, who, at, data }] (낸 차례대로, 기기마다 마지막에 낸 것 하나)
    async read(name) {
      if (!NAME_RE.test(String(name))) throw new Error("app.board.read('칠판이름')");
      const how = via();
      const hidden = new Set(readJson(hiddenKey(name), []));
      let items = [];
      if (how === 'teacher') {
        const c = conf();
        const r = await call('/class/board?code=' + encodeURIComponent(c.code) + '&board=' + encodeURIComponent(name) + '&app=' + encodeURIComponent(APP) + '&device=' + encodeURIComponent(deviceId()));
        items = Array.isArray(r.items) ? r.items : [];
      } else if (how === 'sheets') {
        let out;
        try { out = await A.sheets.read(undefined, { quiet: true }); }
        catch (e) { throw sheetErr(e, '인터넷이 되면 다시 읽을게요.'); }
        const last = new Map();
        for (const o of out.objects || []) {
          if (String(o['칠판'] || '') !== String(name)) continue;
          // 한 시트를 여러 앱이 함께 쓰면 다른 앱의 결과가 섞이지 않게 (앱 칸이 없는 예전 줄은 그대로 보여 줌)
          if (String(o['앱'] || '').trim() && String(o['앱']).trim() !== APP) continue;
          let data; try { data = JSON.parse(o['자료']); } catch { continue; }
          const dev = String(o['기기'] || '');
          last.delete(dev);
          last.set(dev, { id: 's' + dev + ':' + o['시각'], who: String(o['이름'] || ''), at: Date.parse(o['시각']) || 0, data });
        }
        items = [...last.values()].sort((x, y) => x.at - y.at);
      } else throw stop(conf().stale ? STALE_MSG : '수업 코드를 넣지 않아 불러오지 못했어요.', conf().stale ? 'bad-code' : 'no-route');
      return items.filter((it) => !hidden.has(it.id));
    },
    // 계속 보기(전자칠판 화면): 바뀔 때마다 cb(items, { via }) . 돌려주는 함수를 부르면 멈춘다. 오류는 cb 를 부르지 않고 'board:error' 로.
    // 같은 칠판을 여러 칸이 봐도 읽기는 한 줄로 묶인다.
    watch(name, cb, opts = {}) {
      let p = polls.get(name);
      if (!p) { p = { name, subs: new Set(), timer: 0, key: null, last: null, slow: 1, hold: 0, busy: false, again: false }; polls.set(name, p); }
      const sub = { cb, every: Number(opts.every) > 0 ? Math.max(1500, Number(opts.every)) : 0, key: null };
      p.subs.add(sub);
      // 이미 읽어 둔 것이 있으면 새로 건 칸에도 바로 준다
      if (p.last) { sub.key = p.key; try { cb(p.last.items, { via: p.last.via }); } catch (e) { console.error(e); } }
      else if (!p.busy) runPoll(p);
      return () => { p.subs.delete(sub); if (!p.subs.size) { clearTimeout(p.timer); if (polls.get(name) === p) polls.delete(name); } };
    },
    // 하나 지우기(잘못 낸 모둠). 선생님 컴퓨터에서 연 화면만 진짜로 지우고, 그 밖에는 이 화면에서만 감춘다
    async remove(name, id) {
      if (via() === 'teacher') {
        try { await call('/class/board', body({ code: conf().code, board: name, app: APP, remove: id })); B.refresh(name); return { removed: true }; }
        catch (e) { if (e.code !== 'teacher-only') throw e; }
      }
      const list = readJson(hiddenKey(name), []); list.push(id); writeJson(hiddenKey(name), list.slice(-300));
      B.refresh(name);
      return { removed: true, onlyHere: true };
    },
    // 모두 비우기 (새 반 시작). 되돌릴 수 없으니 앱이 먼저 "정말 비울까요?" 를 물어야 한다
    async clear(name) {
      if (via() === 'teacher') {
        try { await call('/class/board', body({ code: conf().code, board: name, app: APP, clear: true })); B.refresh(name); return { cleared: true }; }
        catch (e) { if (e.code !== 'teacher-only') throw e; }
      }
      const items = await B.read(name);
      writeJson(hiddenKey(name), readJson(hiddenKey(name), []).concat(items.map((it) => it.id)).slice(-300));
      B.refresh(name);
      return { cleared: true, onlyHere: true };
    },
    refresh(name) { note(); for (const p of polls.values()) if (!name || p.name === name) { p.hold = 0; p.slow = 1; runPoll(p); } },
    // 수업 코드 넣는 작은 창 (화면 가운데에 뜨고 제목을 끌어 옮김). → 정해진 길('teacher' | 'sheets' | '')
    // opts.note: 창 위에 먼저 보여 줄 한 줄 (예: 수업 코드가 바뀌었어요)
    setup(opts = {}) {
      return new Promise((resolve) => {
        const old = document.querySelector('dialog.ide-board-dlg'); if (old) old.remove();
        const d = document.createElement('dialog');
        d.className = 'ide-board-dlg';
        const c = conf();
        lastSetup = { failed: '' };
        d.innerHTML = '<form method="dialog"><h3>📋 칠판에 모으기</h3>' +
          '<p>선생님 화면에 보이는 <b>수업 코드</b>를 넣어 주세요. 결과는 선생님 컴퓨터로만 갑니다. 수업 코드는 수업마다 바뀌어요.</p>' +
          '<input name="code" inputmode="latin" autocomplete="off" autocapitalize="characters" placeholder="ABCD-EFGH-JKMNP" value="' + esc(showCodeText(c.code)) + '">' +
          '<p class="ide-board-msg" aria-live="polite"></p>' +
          (A.sheets ? '<p class="ide-board-alt"><button type="button" data-b="sheets">🟩 구글 시트로 모으기 (선생님용)</button>' + (sheetsOn() ? ' 연결됨' : '') + '</p>' : '') +
          '<menu><button type="button" data-b="cancel">닫기</button><button type="submit" class="primary">연결</button></menu></form>';
        document.body.appendChild(d);
        const input = d.querySelector('input');
        const msg = d.querySelector('.ide-board-msg');
        if (opts.note || c.stale) msg.textContent = String(opts.note || STALE_MSG);
        const done = () => { if (d.open) d.close(); d.remove(); note(true); B.refresh(); resolve(via()); };
        d.addEventListener('cancel', (e) => { e.preventDefault(); done(); });
        d.querySelector('[data-b=cancel]').onclick = done;
        const sb = d.querySelector('[data-b=sheets]');
        if (sb) sb.onclick = async () => { try { await A.sheets.setup(); } catch {} if (sheetsOn() && !conf().code) done(); };
        // 코드를 저장: 💬 AI 채팅이 지난 수업 코드를 갖고 있으면 그쪽도 새 코드로 (한 번만 넣게)
        const save = (code, url) => {
          writeJson(KEY, { code, url });
          const ai = readJson(AI_KEY, null);
          if (ai && typeof ai === 'object' && (!ai.provider || ai.provider === 'teacher') && classIp(ai.key) && classCode(ai.key) !== code) writeJson(AI_KEY, { ...ai, key: code, url });
        };
        let unsure = ''; // 닿지 못해 확인하지 못한 코드 (한 번 더 누르면 그대로 저장)
        d.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const code = classCode(input.value);
          if (!code && sheetsOn()) { writeJson(KEY, {}); return done(); }
          if (!classIp(code)) { msg.textContent = '수업 코드가 올바르지 않아요. 선생님 화면의 코드 13글자를 그대로 넣어 주세요.'; return; }
          const url = c.code === code ? c.url : '';
          if (unsure === code) { save(code, url); checked = ''; lastSetup = { failed: '' }; return done(); }
          msg.textContent = '선생님 컴퓨터를 찾는 중…';
          msg.classList.remove('ok');
          const btn = d.querySelector('[type=submit]');
          btn.disabled = true;
          try {
            await call(helloPath(code), undefined, { code, url });
            save(code, url);
            checked = code; reach = true; lastSetup = { failed: '' };
            msg.classList.add('ok');
            msg.textContent = '✓ 선생님 컴퓨터와 연결됐어요' + (polls.size ? '. 모둠이 낸 결과가 여기에 모여요.' : '. 이제 칠판에 낼 수 있어요.');
            // 보관해 둔 것이 있으면 바로 다시 보낸다 (낡은 코드로 막혀 있던 것 포함)
            if (A.outbox && A.outbox.count('board')) A.outbox.retry('board');
            setTimeout(done, 1300);
          }
          catch (err) {
            btn.disabled = false;
            lastSetup = { failed: err.message || '연결하지 못했어요' };
            // 닿지 못한 것이면(코드가 틀린 것은 아님) 한 번 더 눌러 그대로 저장해 둘 수 있다 → 연결되면 저절로 보냄
            if (err && err.offline) { unsure = code; msg.textContent = err.message + ' 코드가 맞다면 [연결]을 한 번 더 누르세요. 저장해 두었다가 연결되면 저절로 보내요.'; }
            else { unsure = ''; msg.textContent = err.message; }
          }
        });
        input.addEventListener('input', () => { unsure = ''; });
        if (d.showModal) d.showModal(); else d.setAttribute('open', '');
        input.focus();
      });
    },
    // 시험·선생님 준비용: 수업 코드를 코드로 넣기
    config(v) { if (v && typeof v === 'object') { writeJson(KEY, { code: classCode(v.code), url: String(v.url || '') }); checked = ''; note(); } return { via: via(), code: !!conf().code }; },
  };
  A.board = B;
  lastState = state();
  // 저장해 둔 코드가 지금도 맞는지 열 때 한 번 확인한다 (지난 수업 코드가 남아 "연결됨"으로 보이던 일).
  // 닿지 않으면 그대로 두고(다음에 낼 때 다시), 거절되면 "수업 코드가 바뀌었어요"로 바뀐다.
  const verify = () => { const c = conf(); if (!c.code || checked === c.code || polls.size) return; call(helloPath(c.code)).catch(() => {}); };
  if (typeof setTimeout === 'function') setTimeout(verify, 900);
})();`;

const CSS = `dialog.ide-board-dlg { color-scheme: light; background: #fff; color: #1f2330; box-sizing: border-box; margin: auto; width: min(520px, calc(100vw - 16px)); max-width: calc(100vw - 16px); border: 0; border-radius: 16px; padding: 18px; box-shadow: 0 18px 50px rgba(0,0,0,.3); }
dialog.ide-board-dlg::backdrop { background: rgba(0,0,0,.35); }
dialog.ide-board-dlg h3 { margin: 0 0 6px; font-size: 18px; }
dialog.ide-board-dlg p { margin: 6px 0; font-size: 14px; line-height: 1.5; }
dialog.ide-board-dlg input { display: block; width: 100%; box-sizing: border-box; margin: 10px 0 4px; padding: 12px; font: 600 20px ui-monospace, monospace; letter-spacing: 1px; text-transform: uppercase; border: 1px solid #b8c0d0; border-radius: 10px; }
dialog.ide-board-dlg .ide-board-msg { min-height: 1.5em; color: #b42318; }
dialog.ide-board-dlg .ide-board-alt button { border: 0; background: none; padding: 0; color: #1a5fb4; text-decoration: underline; font-size: 13px; cursor: pointer; }
dialog.ide-board-dlg menu { display: flex; justify-content: flex-end; gap: 8px; padding: 0; margin: 12px 0 0; }
dialog.ide-board-dlg menu button { min-height: 44px; padding: 0 18px; border-radius: 10px; border: 1px solid #b8c0d0; background: #fff; color: #1f2330; font-size: 15px; }
dialog.ide-board-dlg menu button.primary { background: #1a5fb4; border-color: #1a5fb4; color: #fff; }
dialog.ide-board-dlg menu button:disabled { opacity: .5; }
dialog.ide-board-dlg .ide-board-msg.ok { color: #1a7f37; font-weight: 600; }
dialog.ide-board-big { color-scheme: light; background: #fff; color: #1f2330; border: 0; border-radius: 24px; padding: 32px 40px; text-align: center; max-width: 94vw; }
dialog.ide-board-big::backdrop { background: rgba(0,0,0,.6); }
dialog.ide-board-big p { font-size: clamp(18px, 2.6vw, 32px); margin: 0 0 12px; }
dialog.ide-board-big .ide-board-big-code { font: 800 clamp(40px, 10vw, 140px) ui-monospace, monospace; letter-spacing: .06em; margin: 0 0 20px; user-select: all; }
dialog.ide-board-big button { min-height: 48px; padding: 0 28px; border-radius: 12px; border: 0; background: #1a5fb4; color: #fff; font-size: 18px; }`;

export default {
  id: 'classBoard',
  icon: '📋',
  title: '칠판에 모으기',
  desc: '모둠(학생 기기)이 낸 결과를 전자칠판 화면에 바로바로 모읍니다. 학생은 수업 코드만 넣으면 되고, 결과는 선생님 컴퓨터(🧑‍🏫 교실 모드)로만 가서 끄면 사라집니다. 제작기가 없는 선생님은 🟩 구글 시트로 모을 수 있습니다. 연결이 끊기면 그 기기에 보관했다가 다시 보냅니다.',
  keywords: ['칠판에 모으', '칠판에 모아', '칠판으로 모으', '칠판으로 보내', '칠판에 내기', '결과 모으', '결과를 모으', '결과를 모아', '모둠 결과', '결과 내기', '결과 제출', '실시간으로 모', '모둠별 결과', '반 전체 결과', '전체 결과 비교'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['board:sent', 'board:queued', 'board:items', 'board:error', 'board:ready'], states: [] },
  guide: "- 📋 칠판에 모으기: 모둠 결과를 전자칠판에 모을 때 fetch·서버 주소·수업 코드 칸을 직접 만들지 말고 app.board 를 쓰세요. 칠판 이름은 앱 안에서 정한 영어 소문자 이름 하나(예: 'results')를 내는 칸과 보는 칸이 똑같이 씁니다. "
    + "학생 쪽(내는 칸): 버튼을 누르면 const r = await app.board.send('results', { 모둠: 이름, 평균: 값, … }, { who: 모둠이름 }) — 자료는 요약한 작은 객체(측정값 전체가 아니라 평균·기울기 같은 값, 24KB 이하). 수업 코드를 아직 안 넣었거나 지난 수업 코드가 남아 있으면 저절로 코드 창이 뜹니다. r.sent 면 '칠판에 냈어요', r.queued 면 '⏳ 연결되면 저절로 보내요' 라고 보여 주고, 오류(catch)는 e.message 를 그대로 보여 주세요. 보관했던 것이 나중에 보내지면 app.on('board:sent', ({ board, late }) => …) 가 오니 그때 '⏳' 글을 '칠판에 냈어요'로 바꾸세요(안 바꾸면 보낸 뒤에도 '연결되면 보내요'가 남음). 새로 고친 뒤 '⏳' 글을 되살릴 때는 app.board.pending('results') 가 0 보다 클 때만. 같은 기기가 다시 내면 앞의 것이 바뀝니다(고쳐 내기). "
    + "선생님 쪽(전자칠판 화면의 보는 칸): const stop = app.board.watch('results', (items) => { 표·그래프 다시 그리기 }) — items 는 [{ id, who, at, data }] (낸 차례대로). 몇 초마다 저절로 다시 읽으니 setInterval 을 따로 만들지 마세요. 아직 연결 전이면 '🔗 수업 코드 넣기' 버튼으로 app.board.setup() 을 부르고, app.on('board:ready') 는 따로 들을 필요 없습니다(watch 가 이어서 읽음). "
    + "칠판 화면 위쪽(과 학생의 내는 칸)에는 연결 상태를 보여 주세요: 연결 줄의 글은 직접 짓지 말고 app.board.statusText() 를 그대로 보여 줍니다('🟢 연결됨 · 수업 코드 ABCD-…' · '🟡 선생님 컴퓨터를 찾는 중 …' · '🟩 구글 시트로 모으는 중' · '⚠ 수업 코드가 바뀌었어요 …' · '⚪ 아직 연결 전이에요' 를 알아서 가려 줌 — 코드가 저장돼 있다고 '연결됨'이라고 쓰지 말 것). 상태가 바뀔 때마다 'board:ready' 가 오니 app.on('board:ready', 다시 그리기) 로 그 줄과 버튼을 다시 그리고, 그때 앞서 보여 준 오류 글도 지우세요. 버튼: app.board.code 가 있으면 '📺 코드 크게'(app.board.showCode() — 학생이 보고 따라 넣음), app.board.state 가 'connected'·'sheets' 가 아니면 '🔗 수업 코드 넣기'(app.board.setup()). 수업 코드는 수업마다 바뀌므로 '코드를 한 번만 넣으면 된다'고 쓰지 마세요. "
    + "학생 보고서를 선생님이 받아야 하면(보고서 화면이 있을 때): 보고서 화면의 '📤 보고서 내기' 버튼이 app.board.send('reports', { 모둠, 가설, 방법, 결과, 결론, 검토, 붙여넣은 글자 수, AI 질문 수 … }, { who: 모둠 }) 로 보고서 글을 자르지 않고 통째로 냅니다(24KB 안). 선생님은 제작기 🧑‍🏫 교실 모드에서 모둠 보고서를 읽고, 칠판 화면은 app.board.watch('reports', …) 로 낸 모둠에 '보고서 ✔' 만 보여 주세요. 진행판의 '측정 ✔·보고서 ✔' 는 선생님이 누르지 않아도 낸 결과로 저절로 켜지게 하고, 손으로 고치는 길은 덤으로. "
    + "잘못 낸 모둠 지우기는 app.board.remove('results', item.id), 새 반 시작은 '정말 비울까요?' 를 물은 뒤 app.board.clear('results'). 불러오기 오류는 app.on('board:error', ({ message }) => 안내 줄에 표시). "
    + "who·data 의 글은 다른 기기에서 온 것이니 화면에 넣을 때 textContent 로(innerHTML 금지). 파일로 주고받는 길(결과 파일 내보내기·불러오기)이 이미 있으면 지우지 말고 함께 두세요(Wi-Fi 가 막힌 교실용).",
};
