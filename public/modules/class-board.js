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
  const APP = (document.title || 'app').trim();
  const KEY = '__ideBoard:' + APP;
  const AI_KEY = '__ideAi:' + APP;
  const ls = (() => { try { return window.localStorage; } catch { return null; } })();
  const readJson = (k, d) => { try { const v = JSON.parse((ls && ls.getItem(k)) || 'null'); return v == null ? d : v; } catch { return d; } };
  const writeJson = (k, v) => { try { ls && ls.setItem(k, JSON.stringify(v)); } catch {} };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAME_RE = /^[a-z][a-z0-9-]{0,39}$/;
  const HEADER = ['시각', '칠판', '이름', '기기', '자료'];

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
  // 수업 코드는 💬 AI 채팅에 넣은 것을 그대로 쓴다 (한 번만 넣게). 없으면 여기서 따로 받은 것
  const conf = () => {
    const own = readJson(KEY, {}) || {};
    if (classIp(own.code)) return { code: classCode(own.code), url: String(own.url || '') };
    const ai = readJson(AI_KEY, {}) || {};
    if ((!ai.provider || ai.provider === 'teacher') && classIp(ai.key)) return { code: classCode(ai.key), url: String(ai.url || '') };
    return { code: '', url: '' };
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

  // 선생님 컴퓨터에 묻기. 인터넷 주소(https)로 연 앱은 브라우저에 "교실 안 컴퓨터로 간다"고 알려야 허락 창이 뜬다
  const call = async (path, init) => {
    const c = conf();
    const opt = { cache: 'no-store', ...(init || {}) };
    if (window.location && window.location.protocol === 'https:') opt.targetAddressSpace = 'local';
    let res;
    try { res = await fetch(classUrl(c) + path, opt); }
    catch (e) { throw offline('선생님 컴퓨터에 닿지 못했어요. 같은 교실 Wi-Fi 인지, 선생님이 교실 모드를 켰는지 확인해 주세요.'); }
    let data = null;
    try { data = await res.json(); } catch {}
    if (res.ok) return data || {};
    if (res.status === 401) throw stop('수업 코드가 맞지 않아요. 선생님 화면의 코드를 다시 넣어 주세요.', 'bad-code');
    if (res.status === 503) throw offline('교실 모드가 꺼져 있어요. 선생님이 다시 켜면 보낼게요.');
    if (res.status === 429 && data && data.code === 'rate') throw offline(data.error || '잠시 뒤 다시 보낼게요.');
    throw stop((data && data.error) || '선생님 컴퓨터가 받지 못했어요.', data && data.code);
  };
  const body = (obj) => ({ method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(obj) });

  // 실제로 보내기 (📮 대기함이 끊겼을 때 다시 부른다)
  const deliver = async (p) => {
    const how = via();
    if (how === 'teacher') {
      const c = conf();
      await call('/class/submit', body({ code: c.code, device: deviceId(), who: p.who, board: p.board, data: p.data }));
      return { via: 'teacher' };
    }
    if (how === 'sheets') {
      const row = [new Date(p.at || Date.now()).toISOString(), p.board, p.who, deviceId(), JSON.stringify(p.data)];
      try { await A.sheets.append([row], { header: HEADER, queue: false }); }
      catch (e) { throw (navigator.onLine === false || /Failed to fetch|NetworkError|Load failed|HTTP 5/i.test(String(e && e.message)) ? offline('구글 시트에 닿지 못했어요. 인터넷이 되면 다시 보낼게요.') : stop(String((e && e.message) || e))); }
      return { via: 'sheets' };
    }
    throw stop('보낼 곳이 정해지지 않았어요. 수업 코드를 넣어 주세요.', 'no-route');
  };
  if (A.outbox) A.outbox.register('board', { label: '📋 칠판에 내기', send: deliver, done: (r, p, info) => A.emit('board:sent', { board: p.board, via: r && r.via, late: !!(info && info.late) }) });

  const hiddenKey = (name) => KEY + ':hidden:' + name;
  const watchers = new Set();

  const B = {
    // 지금 어느 길로 가는지: 'teacher'(선생님 컴퓨터) · 'sheets'(구글 시트) · ''(아직 없음)
    via,
    get ready() { return !!via(); },
    // 내기. data 는 숫자·글·목록·객체(작게, 요약한 값). 같은 기기가 같은 칠판에 다시 내면 앞의 것이 바뀐다.
    // → { sent: true, via } 또는 { sent: false, queued: true } (연결이 끊겨 이 기기에 보관, 연결되면 저절로 보냄)
    async send(name, data, opts = {}) {
      if (!NAME_RE.test(String(name))) throw new Error("app.board.send('칠판이름', 자료): 칠판 이름은 영어 소문자로 시작하는 짧은 이름으로 (예: 'results')");
      if (data === undefined || data === null) throw new Error('app.board.send: 낼 자료가 비어 있습니다');
      if (!via() && opts.ask !== false) await B.setup();
      if (!via()) throw stop('수업 코드를 넣지 않아 내지 못했어요.', 'no-route');
      const p = { board: String(name), data: JSON.parse(JSON.stringify(data)), who: String(opts.who || '').slice(0, 24), at: Date.now() };
      let r;
      try { r = A.outbox ? await A.outbox.send('board', p, { label: '📋 칠판에 내기' + (p.who ? ' (' + p.who + ')' : '') }) : { sent: true, result: await deliver(p) }; }
      catch (e) {
        if (e && e.code === 'bad-code' && opts.ask !== false) { writeJson(KEY, {}); A.emit('board:error', { message: e.message }); }
        throw e;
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
        const r = await call('/class/board?code=' + encodeURIComponent(c.code) + '&board=' + encodeURIComponent(name));
        items = Array.isArray(r.items) ? r.items : [];
      } else if (how === 'sheets') {
        const out = await A.sheets.read(undefined, { quiet: true });
        const last = new Map();
        for (const o of out.objects || []) {
          if (String(o['칠판'] || '') !== String(name)) continue;
          let data; try { data = JSON.parse(o['자료']); } catch { continue; }
          const dev = String(o['기기'] || '');
          last.delete(dev);
          last.set(dev, { id: 's' + dev + ':' + o['시각'], who: String(o['이름'] || ''), at: Date.parse(o['시각']) || 0, data });
        }
        items = [...last.values()].sort((x, y) => x.at - y.at);
      } else throw stop('수업 코드를 넣지 않아 불러오지 못했어요.', 'no-route');
      return items.filter((it) => !hidden.has(it.id));
    },
    // 계속 보기(전자칠판 화면): 바뀔 때마다 cb(items, { via }) . 돌려주는 함수를 부르면 멈춘다. 오류는 cb 를 부르지 않고 'board:error' 로.
    watch(name, cb, opts = {}) {
      let alive = true, timer = 0, lastKey = null;
      const w = { name, tick: null };
      const tick = async () => {
        if (!alive) return;
        clearTimeout(timer);
        const how = via();
        try {
          if (how) {
            const items = await B.read(name);
            const key = JSON.stringify(items);
            if (alive && key !== lastKey) { lastKey = key; try { cb(items, { via: how }); } catch (e) { console.error(e); } A.emit('board:items', { board: name, count: items.length, via: how }); }
          }
        } catch (e) { if (alive) A.emit('board:error', { board: name, message: e.message }); }
        if (alive) timer = setTimeout(tick, document.hidden ? 15000 : Math.max(1500, Number(opts.every) || (how === 'sheets' ? 8000 : 2500)));
      };
      w.tick = tick;
      watchers.add(w);
      tick();
      return () => { alive = false; clearTimeout(timer); watchers.delete(w); };
    },
    // 하나 지우기(잘못 낸 모둠). 선생님 컴퓨터에서 연 화면만 진짜로 지우고, 그 밖에는 이 화면에서만 감춘다
    async remove(name, id) {
      if (via() === 'teacher') {
        try { await call('/class/board', body({ code: conf().code, board: name, remove: id })); B.refresh(name); return { removed: true }; }
        catch (e) { if (e.code !== 'teacher-only') throw e; }
      }
      const list = readJson(hiddenKey(name), []); list.push(id); writeJson(hiddenKey(name), list.slice(-300));
      B.refresh(name);
      return { removed: true, onlyHere: true };
    },
    // 모두 비우기 (새 반 시작). 되돌릴 수 없으니 앱이 먼저 "정말 비울까요?" 를 물어야 한다
    async clear(name) {
      if (via() === 'teacher') {
        try { await call('/class/board', body({ code: conf().code, board: name, clear: true })); B.refresh(name); return { cleared: true }; }
        catch (e) { if (e.code !== 'teacher-only') throw e; }
      }
      const items = await B.read(name);
      writeJson(hiddenKey(name), readJson(hiddenKey(name), []).concat(items.map((it) => it.id)).slice(-300));
      B.refresh(name);
      return { cleared: true, onlyHere: true };
    },
    refresh(name) { for (const w of watchers) if (!name || w.name === name) w.tick(); },
    // 수업 코드 넣는 작은 창 (아래에서 올라옴). → 정해진 길('teacher' | 'sheets' | '')
    setup() {
      return new Promise((resolve) => {
        const old = document.querySelector('dialog.ide-board-dlg'); if (old) old.remove();
        const d = document.createElement('dialog');
        d.className = 'ide-board-dlg';
        const c = conf();
        d.innerHTML = '<form method="dialog"><h3>📋 칠판에 모으기</h3>' +
          '<p>선생님 화면에 보이는 <b>수업 코드</b>를 넣어 주세요. 결과는 선생님 컴퓨터로만 갑니다.</p>' +
          '<input name="code" inputmode="latin" autocomplete="off" autocapitalize="characters" placeholder="ABCD-EFGH-JKMNP" value="' + esc(c.code.replace(/(.{4})(.{4})(.{0,5})/, '$1-$2-$3')) + '">' +
          '<p class="ide-board-msg" aria-live="polite"></p>' +
          (A.sheets ? '<p class="ide-board-alt"><button type="button" data-b="sheets">🟩 구글 시트로 모으기 (선생님용)</button>' + (sheetsOn() ? ' 연결됨' : '') + '</p>' : '') +
          '<menu><button type="button" data-b="cancel">닫기</button><button type="submit" class="primary">연결</button></menu></form>';
        document.body.appendChild(d);
        const input = d.querySelector('input');
        const msg = d.querySelector('.ide-board-msg');
        const done = () => { if (d.open) d.close(); d.remove(); B.refresh(); A.emit('board:ready', { via: via() }); resolve(via()); };
        d.addEventListener('cancel', (e) => { e.preventDefault(); done(); });
        d.querySelector('[data-b=cancel]').onclick = done;
        const sb = d.querySelector('[data-b=sheets]');
        if (sb) sb.onclick = async () => { try { await A.sheets.setup(); } catch {} if (sheetsOn() && !conf().code) done(); };
        d.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const code = classCode(input.value);
          if (!code && sheetsOn()) { writeJson(KEY, {}); return done(); }
          if (!classIp(code)) { msg.textContent = '수업 코드가 올바르지 않아요. 선생님 화면의 코드 13글자를 그대로 넣어 주세요.'; return; }
          const before = readJson(KEY, {});
          writeJson(KEY, { code, url: c.code === code ? c.url : '' });
          msg.textContent = '선생님 컴퓨터를 찾는 중…';
          try { await call('/class/hello?code=' + encodeURIComponent(code)); done(); }
          catch (err) { writeJson(KEY, before); msg.textContent = err.message; }
        });
        if (d.showModal) d.showModal(); else d.setAttribute('open', '');
        input.focus();
      });
    },
    // 시험·선생님 준비용: 수업 코드를 코드로 넣기
    config(v) { if (v && typeof v === 'object') writeJson(KEY, { code: classCode(v.code), url: String(v.url || '') }); return { via: via(), code: !!conf().code }; },
  };
  A.board = B;
})();`;

const CSS = `dialog.ide-board-dlg { color-scheme: light; background: #fff; color: #1f2330; box-sizing: border-box; margin: auto auto 0; width: min(520px, 100%); max-width: 100%; border: 0; border-radius: 16px 16px 0 0; padding: 18px 18px calc(18px + env(safe-area-inset-bottom, 0px)); box-shadow: 0 -8px 30px rgba(0,0,0,.25); }
dialog.ide-board-dlg::backdrop { background: rgba(0,0,0,.35); }
dialog.ide-board-dlg h3 { margin: 0 0 6px; font-size: 18px; }
dialog.ide-board-dlg p { margin: 6px 0; font-size: 14px; line-height: 1.5; }
dialog.ide-board-dlg input { display: block; width: 100%; box-sizing: border-box; margin: 10px 0 4px; padding: 12px; font: 600 20px ui-monospace, monospace; letter-spacing: 1px; text-transform: uppercase; border: 1px solid #b8c0d0; border-radius: 10px; }
dialog.ide-board-dlg .ide-board-msg { min-height: 1.5em; color: #b42318; }
dialog.ide-board-dlg .ide-board-alt button { border: 0; background: none; padding: 0; color: #1a5fb4; text-decoration: underline; font-size: 13px; cursor: pointer; }
dialog.ide-board-dlg menu { display: flex; justify-content: flex-end; gap: 8px; padding: 0; margin: 12px 0 0; }
dialog.ide-board-dlg menu button { min-height: 44px; padding: 0 18px; border-radius: 10px; border: 1px solid #b8c0d0; background: #fff; color: #1f2330; font-size: 15px; }
dialog.ide-board-dlg menu button.primary { background: #1a5fb4; border-color: #1a5fb4; color: #fff; }`;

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
    + "학생 쪽(내는 칸): 버튼을 누르면 const r = await app.board.send('results', { 모둠: 이름, 평균: 값, … }, { who: 모둠이름 }) — 자료는 요약한 작은 객체(측정값 전체가 아니라 평균·기울기 같은 값, 24KB 이하). 수업 코드를 아직 안 넣었으면 저절로 코드 창이 뜹니다. r.sent 면 '칠판에 냈어요', r.queued 면 '연결되면 저절로 보내요' 라고 보여 주고, 오류(catch)는 e.message 를 그대로 보여 주세요. 같은 기기가 다시 내면 앞의 것이 바뀝니다(고쳐 내기). "
    + "선생님 쪽(전자칠판 화면의 보는 칸): const stop = app.board.watch('results', (items) => { 표·그래프 다시 그리기 }) — items 는 [{ id, who, at, data }] (낸 차례대로). 몇 초마다 저절로 다시 읽으니 setInterval 을 따로 만들지 마세요. 아직 연결 전이면 '🔗 수업 코드 넣기' 버튼으로 app.board.setup() 을 부르고, app.on('board:ready') 는 따로 들을 필요 없습니다(watch 가 이어서 읽음). "
    + "잘못 낸 모둠 지우기는 app.board.remove('results', item.id), 새 반 시작은 '정말 비울까요?' 를 물은 뒤 app.board.clear('results'). 불러오기 오류는 app.on('board:error', ({ message }) => 안내 줄에 표시). "
    + "who·data 의 글은 다른 기기에서 온 것이니 화면에 넣을 때 textContent 로(innerHTML 금지). 파일로 주고받는 길(결과 파일 내보내기·불러오기)이 이미 있으면 지우지 말고 함께 두세요(Wi-Fi 가 막힌 교실용).",
};
