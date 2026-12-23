// 🧑‍🏫 교실 모드 (학생 AI 중계)
// 학생 기기의 앱은 AI 를 직접 부르지 않는다. 질문 글만 선생님 컴퓨터로 보내고, 선생님 컴퓨터가 자기 설정(⚙ AI 연결)으로
// AI 를 불러 답만 돌려준다. 그래서 AI 키·구독 로그인은 선생님 컴퓨터 밖으로 나가지 않는다.
//
// 제작기 본 서버(127.0.0.1 전용, AGENTS.md 4절)와는 따로 떨어진 작은 서버다. 선생님이 [교실 모드 켜기] 를 눌렀을 때만
// 교실 Wi-Fi 쪽으로 열리고, 받는 것은 아래 주소뿐이다. 제작기의 /api, 프로젝트 파일, 설정에는 닿지 않는다.
//   GET  /class/hello?code=…&device=…&role=board   연결 확인 (기기 번호·칠판 화면인지는 선생님 판의 "연결된 기기" 세기에만)
//   POST /class/ask            { code, device, who, kind, system, messages } → { text }
//                              kind: 'chat'(학생이 채팅 창에 친 질문) · 'app'(앱이 만든 평가·디펜스 요청) — 선생님 판에서 따로 보여 준다
// 📋 칠판에 모으기 (주인 결정 2026-12-14 "둘 다 만들기"): 모둠 결과를 받아 메모리에만 두고, 수업 코드를 아는 기기에 돌려준다.
//   POST /class/submit         { code, device, who, board, app, data } → { ok, count }   한 기기가 한 칠판에 하나(다시 내면 바뀜)
//   GET  /class/board?code=…&board=…&app=…&device=…   → { rev, items: [{ id, who, at, data }] }   (device 는 "결과를 보는 화면 N대" 세기에만)
//   POST /class/board          { code, board, app, remove: id | clear: true }   지우기는 이 컴퓨터(선생님)에서 보낸 것만
//   app = 앱 이름(저장 이름). 교실 모드를 켠 채 다른 앱으로 수업을 이어 가도 칠판 이름(results·reports)이 같은 두 앱의 결과가 섞이지 않게
//   앱마다 따로 모은다 (수업 현장 검증 2026-12-23). 앱 이름을 안 보내는 예전에 내보낸 앱은 예전처럼 칠판 이름으로만 모이고,
//   새 앱의 칠판에는 자기 앱 것과 이름 없이 낸 것이 함께 보인다 (학생은 예전 파일·선생님은 새 파일인 때에도 결과가 보이게).
//
// 지키는 것
//  - 수업 코드 없이는 아무것도 하지 않는다. 서로 다른 틀린 코드를 여러 번 넣은 기기는 잠시 막는다(같은 틀린 코드 되풀이는 한 번으로 셈). 코드는 켤 때마다 새로 만든다.
//  - 저절로 꺼진다 (기본 3시간). 제작기를 닫아도 꺼진다.
//  - 글자 수·대화 수·기기별 1분 횟수·동시 실행 수 한도.
//  - AI 를 부르는 일은 밖에서 넣어 준 ask() 가 한다 (구독 CLI 는 도구를 모두 끈 대화 전용 실행).
//  - 답에서 비밀값을 가린다. 기록은 메모리에만 (누가·언제·학생이 친 질문·AI 답), 끄면 사라진다. 선생님은 끄기 전에 제작기에서 파일로 받을 수 있다.
// node 기본 모듈만 쓴다.
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';

export const CLASS_PORT = 47816;
export const LIMITS = { bodyBytes: 192 * 1024, systemChars: 12000, messages: 16, messageChars: 16000, perMinute: 8, concurrent: 4, queue: 24, badCodes: 10, lockMs: 5 * 60000, hoursOn: 3, log: 300, whoChars: 24, appChars: 60, boards: 24, boardItems: 120, dataBytes: 24 * 1024, submitPerMinute: 30, readPerMinute: 120, readPerMinuteIp: 600, askChars: 1200, answerChars: 2000, watchMs: 30000 };

// 헷갈리는 글자(0·O, 1·I·L)를 뺀 31글자
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// 수업 코드 = 선생님 컴퓨터 주소(4바이트) + 비밀 숫자(4바이트)를 31진법 글자로. 학생은 이 코드 하나만 넣으면 된다.
export function makeCode(ip, secret = crypto.randomBytes(4)) {
  const parts = String(ip).split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) throw new Error('주소가 올바르지 않습니다');
  let n = 0n;
  for (const b of [...parts, ...secret]) n = (n << 8n) | BigInt(b);
  let s = '';
  for (let i = 0; i < 13; i++) { s = ALPHA[Number(n % 31n)] + s; n /= 31n; }
  return s;
}
export const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const showCode = (c) => normCode(c).replace(/(.{4})(.{4})(.{0,5})/, '$1-$2-$3');
// 코드 → 주소 (앱 쪽과 같은 계산. 틀린 글자가 있으면 null)
export function codeToIp(code) {
  const c = normCode(code);
  if (c.length !== 13) return null;
  let n = 0n;
  for (const ch of c) { const i = ALPHA.indexOf(ch); if (i < 0) return null; n = n * 31n + BigInt(i); }
  if (n >> 64n) return null;
  const ip = n >> 32n;
  return [24n, 16n, 8n, 0n].map((s) => Number((ip >> s) & 255n)).join('.');
}

// 이 컴퓨터의 교실 Wi-Fi·랜 주소 (192.168 같은 안쪽 주소 먼저. 학교 망은 바깥 주소를 그대로 쓰기도 해서 나머지도 뒤에 둔다)
export function lanAddresses(ifs = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifs || {})) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push({ name, address: a.address });
    }
  }
  const rank = (a) => (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : a.address.startsWith('172.') ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b) || a.address.localeCompare(b.address));
}

const SECRET_RES = [/sk-ant-[A-Za-z0-9_-]{10,}/g, /sk-[A-Za-z0-9]{20,}/g, /AIza[0-9A-Za-z_-]{30,}/g, /gh[pousr]_[A-Za-z0-9]{30,}/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g];
export function redact(text, code) {
  let s = String(text ?? '');
  for (const re of SECRET_RES) s = s.replace(re, '[숨김]');
  if (code) s = s.split(code).join('[숨김]').split(showCode(code)).join('[숨김]');
  return s;
}
const clean = (s, max) => String(s ?? '').replace(/\u0000/g, '').slice(0, max);
// 대화 글이 한도를 넘으면 끝을 자르지 않고 가운데를 덜어 표시 (앱이 붙인 </자료> 닫는 표시와 끝의 질문이 남게)
const fit = (s, max) => {
  const t = String(s ?? '').replace(/\u0000/g, '');
  if (t.length <= max) return t;
  const mark = `\n…(가운데 ${t.length - max}자 줄임)…\n`;
  const keep = Math.max(0, max - mark.length);
  const head = Math.ceil(keep * 0.6);
  return t.slice(0, head) + mark + t.slice(t.length - (keep - head));
};
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// 선생님 기록에 보일 글: 앱이 붙인 <자료>…</자료> 묶음(화면 자료)은 빼고 학생이 친 말만 (줄바꿈은 살림, 너무 길면 뒤를 줄이고 표시)
export const askLine = (text, max = LIMITS.askChars) => {
  const t = String(text || '');
  const tidy = (x) => x.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  const bare = tidy(t.replace(/<자료[^>]*>[\s\S]*?<\/자료>/g, ' ').replace(/^#.*$/gm, ' '));
  const out = bare || tidy(t);
  return out.length > max ? out.slice(0, max) + ' …(뒤 생략)' : out;
};
// 기기 번호·칠판 화면 표시 다듬기 (주소 뒤 물음표 값으로 오는 것)
const cleanDevice = (v) => String(v || '').slice(0, 40).replace(/[^A-Za-z0-9_-]/g, '');

// 받은 글 검사·다듬기. 문제가 있으면 { error }
export function checkAsk(body) {
  const b = body && typeof body === 'object' ? body : {};
  const list = (Array.isArray(b.messages) ? b.messages : []).slice(-LIMITS.messages)
    .map((m) => ({ role: m && m.role === 'assistant' ? 'assistant' : 'user', content: fit(m && m.content, LIMITS.messageChars) }))
    .filter((m) => m.content.trim());
  if (!list.length || list.at(-1).role !== 'user') return { error: '질문이 비어 있습니다' };
  return {
    value: {
      system: clean(b.system, LIMITS.systemChars),
      messages: list,
      device: clean(b.device, 40).replace(/[^A-Za-z0-9_-]/g, '') || 'x',
      who: clean(b.who, LIMITS.whoChars).replace(/[\r\n<>]/g, ' ').trim(),
      kind: b.kind === 'chat' || b.kind === 'app' ? b.kind : '',
    },
  };
}

const BOARD_RE = /^[a-z][a-z0-9-]{0,39}$/;
// 앱 이름(앱 제목에서 온 글): 줄바꿈·제어 글자를 빼고 짧게. 없으면 '' (예전에 내보낸 앱)
export const cleanApp = (v) => clean(v, 400).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.appChars);
// 낸 결과 다듬기: 칠판 이름은 정해진 모양만, 자료는 JSON 으로 바꿀 수 있고 한도 안인 것만
export function checkSubmit(body) {
  const b = body && typeof body === 'object' ? body : {};
  const board = String(b.board || '');
  if (!BOARD_RE.test(board)) return { error: '칠판 이름이 올바르지 않습니다' };
  if (b.data === undefined || b.data === null) return { error: '낼 결과가 비어 있습니다' };
  let json;
  try { json = JSON.stringify(b.data); } catch { return { error: '결과를 읽을 수 없습니다' }; }
  if (!json || Buffer.byteLength(json) > LIMITS.dataBytes) return { error: '결과가 너무 큽니다. 요약한 값만 내 주세요.' };
  return {
    value: {
      board, app: cleanApp(b.app), title: cleanApp(b.title), data: JSON.parse(json),
      device: clean(b.device, 40).replace(/[^A-Za-z0-9_-]/g, '') || 'x',
      who: clean(b.who, LIMITS.whoChars).replace(/[\r\n<>]/g, ' ').trim(),
    },
  };
}

// 켜기. ask({ system, messages }) → 답 글. 돌려주는 것: { url, code, address, port, until, log(), stats(), close() }
export async function startClassRelay({ ask, address, port = CLASS_PORT, hours = LIMITS.hoursOn, host, now = Date.now, onClose } = {}) {
  if (typeof ask !== 'function') throw new Error('ask 가 필요합니다');
  const addr = address || lanAddresses()[0]?.address;
  if (!addr) throw Object.assign(new Error('이 컴퓨터가 교실 Wi-Fi(또는 랜)에 연결되어 있지 않습니다. 연결한 뒤 다시 켜 주세요.'), { status: 409, code: 'no-lan' });
  const code = makeCode(addr);
  const until = now() + Math.max(0.1, Math.min(12, Number(hours) || LIMITS.hoursOn)) * 3600000;
  const log = [];
  const bad = new Map(); // ip → { codes: Set(서로 다른 틀린 코드), until }
  const rate = new Map(); // device|ip → [시각…]
  const devices = new Set();
  const watching = new Map(); // 칠판 화면(결과를 계속 읽는 기기) → 마지막으로 읽은 시각
  const boards = new Map(); // 앱 이름 + 줄바꿈 + 칠판 이름 → { app, name, rev, items: Map(기기|주소 → { id, who, at, data }) }
  let boardSeq = 0;
  const boardKey = (app, name) => app + '\n' + name;
  // 이 앱에 보이는 칠판 묶음: 자기 앱 것 + 앱 이름 없이 낸 것(예전에 내보낸 앱). 앱 이름을 안 보내는 예전 앱은 그 칠판 이름 전부(예전 그대로)
  const boardsFor = (app, name) => [...boards.values()].filter((b) => b.name === name && (!app || b.app === app || b.app === ''));
  // 이 컴퓨터(선생님)에서 온 요청인가: 지우기는 여기서만
  const fromHere = (ip) => ip === addr || ip === '127.0.0.1' || ip === '::1';
  let running = 0;
  const waiting = [];
  let closed = false;

  const send = (res, status, obj) => {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      // 학생 앱은 파일로 열거나(null) 어디서든 열릴 수 있다. 막는 것은 수업 코드다
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600', 'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  };
  const ipOf = (req) => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const locked = (ip) => { const b = bad.get(ip); return b && b.until > now(); };
  // 틀린 코드는 "서로 다른 것"만 센다. 지난 수업 코드가 남은 기기가 같은 코드로 되풀이해 물어도 스스로 잠기지 않게
  // (수업 현장 검증 2026-12-23: 낡은 코드로 몇 초마다 묻던 기기가 5분 잠금에 걸려 맞는 새 코드도 통하지 않았다).
  // 코드를 맞히려는 시도는 코드가 매번 달라야 하므로 그대로 10번에서 막힌다.
  const codeOk = (ip, given) => {
    const c = normCode(given);
    if (same(c, code)) return true;
    const b = bad.get(ip) || { codes: new Set(), until: 0 };
    b.codes.add(c.slice(0, 40));
    if (b.codes.size >= LIMITS.badCodes) { b.until = now() + LIMITS.lockMs; b.codes.clear(); }
    bad.set(ip, b);
    return false;
  };
  const tooFast = (key, limit = LIMITS.perMinute) => {
    const t = now();
    const list = (rate.get(key) || []).filter((x) => x > t - 60000);
    if (list.length >= limit) { rate.set(key, list); return true; }
    list.push(t); rate.set(key, list);
    return false;
  };
  const slot = () => new Promise((resolve, reject) => {
    if (running < LIMITS.concurrent) { running++; return resolve(); }
    if (waiting.length >= LIMITS.queue) return reject(Object.assign(new Error('지금 질문이 너무 많이 몰렸어요. 잠시 뒤 다시 보내 주세요.'), { status: 429 }));
    waiting.push(resolve);
  });
  const release = () => { const next = waiting.shift(); if (next) next(); else running--; };
  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > LIMITS.bodyBytes) { reject(Object.assign(new Error('글이 너무 깁니다'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('형식이 올바르지 않습니다'), { status: 400 })); } });
    req.on('error', reject);
  });

  const server = http.createServer(async (req, res) => {
    const ip = ipOf(req);
    try {
      if (req.method === 'OPTIONS') return send(res, 204, {});
      const u = new URL(req.url, 'http://x');
      if (now() > until) { res.once('finish', close); return send(res, 503, { error: '교실 모드가 꺼졌습니다. 선생님께 다시 켜 달라고 하세요.', code: 'off' }); }
      if (locked(ip)) return send(res, 429, { error: '수업 코드를 여러 번 틀려 잠시 막혔습니다. 5분 뒤 다시 해 주세요.', code: 'locked' });
      if (req.method === 'GET' && u.pathname === '/class/hello') {
        if (!codeOk(ip, u.searchParams.get('code'))) return send(res, 401, { error: '수업 코드가 맞지 않습니다.', code: 'bad-code' });
        // 코드를 넣고 [연결] 한 기기도 "연결된 기기"로 센다 (질문·결과를 내기 전에도 선생님이 몇 대가 들어왔는지 보게).
        // 기기 번호를 안 보내는 옛 앱은 세지 않는다 (질문할 때 기기 번호로 다시 세면 한 대가 두 대로 보이므로)
        const devId = cleanDevice(u.searchParams.get('device'));
        if (devId) {
          devices.add(devId + '|' + ip);
          if (u.searchParams.get('role') === 'board') watching.set(devId + '|' + ip, now());
        }
        return send(res, 200, { ok: true, until });
      }
      if (req.method === 'POST' && u.pathname === '/class/ask') {
        const body = await readBody(req);
        if (!codeOk(ip, body.code)) return send(res, 401, { error: '수업 코드가 맞지 않습니다. 선생님 화면의 코드를 다시 넣어 주세요.', code: 'bad-code' });
        const got = checkAsk(body);
        if (got.error) return send(res, 400, { error: got.error });
        const q = got.value;
        if (tooFast(q.device + '|' + ip)) return send(res, 429, { error: '질문을 너무 빨리 보내고 있어요. 1분 뒤 다시 보내 주세요.', code: 'rate' });
        devices.add(q.device + '|' + ip);
        const entry = { at: now(), who: q.who, device: q.device.slice(0, 6), kind: q.kind, ask: askLine(q.messages.at(-1).content), answer: '', ok: null, ms: 0 };
        log.push(entry); if (log.length > LIMITS.log) log.shift();
        await slot();
        const t0 = now();
        try {
          const text = redact(await ask({ system: q.system, messages: q.messages, who: q.who }), code);
          entry.ok = true; entry.ms = now() - t0;
          entry.answer = text.length > LIMITS.answerChars ? text.slice(0, LIMITS.answerChars) + ' …(뒤 생략)' : text;
          return send(res, 200, { text });
        } catch (e) {
          entry.ok = false; entry.ms = now() - t0; entry.error = redact(e.message, code).slice(0, 200);
          // 선생님 컴퓨터 쪽 사정(키·한도·설치)은 학생에게 자세히 알리지 않는다
          return send(res, 502, { error: '선생님 컴퓨터의 AI 가 답하지 못했습니다. 선생님께 알려 주세요.', code: 'ai' });
        } finally { release(); }
      }
      if (req.method === 'POST' && u.pathname === '/class/submit') {
        const body = await readBody(req);
        if (!codeOk(ip, body.code)) return send(res, 401, { error: '수업 코드가 맞지 않습니다. 선생님 화면의 코드를 다시 넣어 주세요.', code: 'bad-code' });
        const got = checkSubmit(body);
        if (got.error) return send(res, 400, { error: got.error });
        const v = got.value;
        if (tooFast('s|' + v.device + '|' + ip, LIMITS.submitPerMinute)) return send(res, 429, { error: '너무 빨리 내고 있어요. 잠시 뒤 다시 내 주세요.', code: 'rate' });
        let b = boards.get(boardKey(v.app, v.board));
        if (!b) {
          if (boards.size >= LIMITS.boards) return send(res, 429, { error: '칠판이 너무 많습니다. 선생님께 알려 주세요.', code: 'full' });
          b = { app: v.app, title: '', name: v.board, rev: 0, items: new Map() }; boards.set(boardKey(v.app, v.board), b);
        }
        // 묶는 이름(app)은 제목을 바꿔도 그대로인 저장 이름이고, 선생님 창에 보여 줄 이름(title)은 지금 제목 — 가장 최근에 낸 것으로
        if (v.title) b.title = v.title;
        const key = v.device + '|' + ip;
        const old = b.items.get(key);
        if (!old && b.items.size >= LIMITS.boardItems) return send(res, 429, { error: '이 칠판에 낸 결과가 너무 많습니다. 선생님께 알려 주세요.', code: 'full' });
        devices.add(key);
        b.items.set(key, { id: old ? old.id : 'r' + (++boardSeq), who: v.who, at: now(), data: v.data });
        b.rev++;
        return send(res, 200, { ok: true, count: b.items.size });
      }
      if (req.method === 'GET' && u.pathname === '/class/board') {
        if (!codeOk(ip, u.searchParams.get('code'))) return send(res, 401, { error: '수업 코드가 맞지 않습니다.', code: 'bad-code' });
        const name = String(u.searchParams.get('board') || '');
        if (!BOARD_RE.test(name)) return send(res, 400, { error: '칠판 이름이 올바르지 않습니다' });
        const dev = (cleanDevice(u.searchParams.get('device')) || '?') + '|' + ip;
        // 불러오기 한도는 기기마다 (한 주소 뒤에 기기 여럿이 있으면 — 같은 공유기·같은 컴퓨터의 탭 — 서로의 몫을 먹어 학생 화면에
        // "너무 자주 불러오고 있어요"가 되풀이되고 닫힘을 13~20초 늦게 알았다, 앱 5개 시뮬레이션 2026-12-14). 주소 하나의 전체 한도도 따로 둔다
        if (tooFast('r|' + dev, LIMITS.readPerMinute) || tooFast('ri|' + ip, LIMITS.readPerMinuteIp)) return send(res, 429, { error: '너무 자주 불러오고 있어요.', code: 'rate' });
        devices.add(dev);
        watching.set(dev, now());
        const seen = boardsFor(cleanApp(u.searchParams.get('app')), name);
        // 낸 기기를 알아볼 값(기기 번호·주소)은 돌려주지 않는다
        return send(res, 200, { rev: seen.reduce((n, b) => n + b.rev, 0), items: seen.flatMap((b) => [...b.items.values()]).sort((x, y) => x.at - y.at), until });
      }
      if (req.method === 'POST' && u.pathname === '/class/board') {
        const body = await readBody(req);
        if (!codeOk(ip, body.code)) return send(res, 401, { error: '수업 코드가 맞지 않습니다.', code: 'bad-code' });
        if (!fromHere(ip)) return send(res, 403, { error: '지우기는 선생님 컴퓨터에서만 할 수 있습니다.', code: 'teacher-only' });
        const name = String(body.board || '');
        const seen = BOARD_RE.test(name) ? boardsFor(cleanApp(body.app), name) : [];
        for (const b of seen) {
          if (body.clear === true) b.items.clear();
          else for (const [k, it] of b.items) if (it.id === String(body.remove || '')) b.items.delete(k);
          b.rev++;
        }
        return send(res, 200, { ok: true, count: seen.reduce((n, b) => n + b.items.size, 0) });
      }
      return send(res, 404, { error: '없는 주소입니다' });
    } catch (e) {
      return send(res, e.status || 500, { error: e.status ? e.message : '처리하지 못했습니다' });
    }
  });
  server.requestTimeout = 240000;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    // 고른 주소 하나에만 연다 (host 는 시험용)
    server.listen(port, host || addr, resolve);
  });
  const timer = setTimeout(() => close(), Math.max(1000, until - now()));
  timer.unref?.();
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    server.close();
    server.closeAllConnections?.();
    onClose?.();
  }
  const realPort = server.address().port;
  const itemsOf = (b) => [...b.items.values()].sort((x, y) => x.at - y.at).map((it) => ({ id: it.id, who: it.who, at: it.at, data: it.data }));
  return {
    address: addr, port: realPort, url: `http://${addr}:${realPort}`, code, until,
    log: () => log.slice(),
    stats: () => ({
      devices: devices.size,
      // 최근 30초 안에 결과를 읽어 간 기기 = 지금 켜져 있는 칠판 화면
      boardScreens: [...watching.values()].filter((t) => t > now() - LIMITS.watchMs).length,
      asked: log.length, chat: log.filter((l) => l.kind !== 'app').length, app: log.filter((l) => l.kind === 'app').length,
      failed: log.filter((l) => l.ok === false).length, waiting: waiting.length, running,
      results: [...boards.values()].reduce((n, b) => n + b.items.size, 0),
    }),
    // 선생님이 제작기에서 보는 칠판 목록·낸 결과 (기기 번호·주소는 빼고). app = 그 결과를 낸 앱 이름('' 는 예전에 내보낸 앱)
    boards: () => [...boards.values()].sort((x, y) => x.app.localeCompare(y.app) || x.name.localeCompare(y.name)).map((b) => ({ name: b.name, app: b.app, title: b.title || b.app, rev: b.rev, count: b.items.size })),
    // app 을 주면 그 앱의 그 칠판만, 안 주면 그 이름의 칠판 전부
    boardItems: (name, app) => [...boards.values()].filter((b) => b.name === String(name || '') && (app === undefined || app === null || b.app === String(app))).flatMap(itemsOf).sort((x, y) => x.at - y.at),
    get closed() { return closed; },
    close,
  };
}
