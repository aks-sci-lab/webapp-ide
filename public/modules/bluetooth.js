// 📶 블루투스 장치 연결 모듈: app.ble
// 모듈 하나 = 파일 하나: 스킬 목록 항목 + 앱에 붙는 코드(runtime) + CSS + AI 사용법(guide) + 보내는 이벤트(provides).
// public/modules/index.js 에 올리면 🧩 스킬 창에 나타나고, 켜 둔 앱에만 들어간다.
// 모둠마다 하나씩, 여러 장치(micro:bit·ESP32·HM-10 을 단 아두이노·HC-06/USB 시리얼)를 한 화면에 동시에 연결하고
// 장치마다 받은 줄(센서 값)을 나눠 준다. 외부 라이브러리 없이 Web Bluetooth / Web Serial 만 쓴다.
// 크롬·엣지(PC·안드로이드)에서 되고, 안 되는 곳(아이폰 사파리, http 주소, 막힌 iframe)에서는 이유와 방법을 쉬운 말로 알려 준다.

const RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.ble) return;
  const NUS = '6e400001-b5a3-f393-e0a9-e50e24dcca9e'; // Nordic UART: micro:bit, ESP32 BLE UART, nRF 보드
  const HM10 = 0xffe0;                               // HM-10·AT-09·BT05·JDY 모듈 (아두이노에 다는 BLE 모듈)
  const KNOWN = [NUS, HM10];
  const PROFILE_NAME = { uart: 'UART', hm10: 'HM-10', custom: '사용자 지정', serial: '시리얼', fake: '연습용' };
  const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678', '#d6336c', '#5c7cfa', '#868e96', '#74b816'];
  const nav = window.navigator || {};
  const ua = String(nav.userAgent || '');
  const KEY = '__ideBle:' + String(window.__ideAppKey || document.title || 'app').trim();
  const ls = (() => { try { return window.localStorage; } catch { return null; } })();
  const mem = (() => { try { return JSON.parse((ls && ls.getItem(KEY)) || '{}') || {}; } catch { return {}; } })();
  mem.names = mem.names || {}; mem.order = mem.order || []; mem.known = mem.known || [];
  const saveMem = () => { try { ls && ls.setItem(KEY, JSON.stringify(mem)); } catch {} };
  const opts = { max: 7, history: 300, baudRate: 9600, fakeInterval: 500, retryDelays: [1000, 2000, 4000, 8000, 15000] }; // retryDelays: 저절로 끊겼을 때 다시 연결해 보는 간격
  const devs = new Map();
  let seq = 0;

  // ── 이 브라우저에서 되는지 ──
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const isMobile = isIOS || /Android/i.test(ua);
  // 브라우저가 모르는 기능 이름이면 allowsFeature 가 false 를 주므로, 아는 이름일 때만 막힘으로 본다
  const policyAllows = (f) => { try { const p = document.permissionsPolicy || document.featurePolicy; if (!p || !p.allowsFeature) return true; if (p.features && !p.features().includes(f)) return true; return p.allowsFeature(f); } catch { return true; } };
  const REASON = {
    insecure: '블루투스·시리얼 연결은 https:// 주소나 이 컴퓨터(localhost)에서 연 화면에서만 됩니다. 지금 주소(' + ((window.location && location.protocol) || '') + '//)에서는 브라우저가 막아요.',
    ios: '아이폰·아이패드의 사파리·크롬은 블루투스 연결을 지원하지 않아요. App Store 의 "Bluefy" 브라우저로 이 주소를 열거나, 안드로이드 폰·PC 의 크롬/엣지를 쓰세요.',
    browser: '이 브라우저는 블루투스 연결을 지원하지 않아요. 크롬이나 엣지(PC·안드로이드)로 여세요.',
    frame: '다른 화면 안에 끼워진 칸이라 브라우저가 막고 있어요. 앱을 새 창으로 열어 주세요.',
    mobile: '휴대폰 브라우저에서는 시리얼(USB·HC-06) 연결을 쓸 수 없어요. PC 의 크롬/엣지를 쓰세요. BLE 장치는 휴대폰에서도 됩니다.',
    serialBrowser: '이 브라우저는 시리얼 연결을 지원하지 않아요. PC 의 크롬이나 엣지로 여세요.',
    off: '이 기기의 블루투스가 꺼져 있거나 없어요. 블루투스를 켜고 다시 해 보세요.',
  };
  const support = () => {
    const out = { ble: false, serial: false, bleReason: '', serialReason: '' };
    if (window.isSecureContext === false) { out.bleReason = out.serialReason = 'insecure'; return out; }
    if (!nav.bluetooth) out.bleReason = isIOS ? 'ios' : 'browser';
    else if (!policyAllows('bluetooth')) out.bleReason = 'frame';
    else out.ble = true;
    // 막힌 칸(iframe)에서 navigator.serial 을 건드리면 크롬이 콘솔에 "Permissions policy violation" 을 쏟아 낸다 → 허용 여부부터 본다
    if (isIOS) out.serialReason = isMobile ? 'mobile' : 'serialBrowser';
    else if (!policyAllows('serial')) out.serialReason = 'frame';
    else if (!nav.serial) out.serialReason = isMobile ? 'mobile' : 'serialBrowser';
    else out.serial = true;
    return out;
  };
  // 제작기 미리보기처럼 다른 화면 안에 끼워 열렸으면, 새 창에서는 될 수 있다고 함께 알린다
  // (미리보기 칸에서 "지원하지 않아요"를 보고 우리 컴퓨터에서 센서가 안 되는 줄 알았다, 2026-12-14 시뮬레이션)
  const inFrame = (() => { try { return window.top !== window.self; } catch { return true; } })();
  const reasonText = (code) => (REASON[code] ? REASON[code] + (inFrame && (code === 'browser' || code === 'serialBrowser') ? ' (지금은 다른 화면 안에 끼워 열려 있어요. 앱을 새 창으로 열면 될 수도 있어요)' : '') : '');

  // ── 오류를 쉬운 말로 ──
  const friendly = (e, r) => {
    if (e && e.friendly) return e;
    const n = (e && e.name) || 'Error';
    const m = String((e && e.message) || e || '');
    let text = m, cancelled = false;
    // 장치가 안 보여서 고르기 창을 닫은 것도 브라우저는 "취소"로 알린다 → 그냥 닫히지 않게 무엇을 해 볼지 알려 준다 (센서 실험 수업 시뮬레이션 2026-12-15)
    if (n === 'NotFoundError' && /cancel|select|취소/i.test(m)) { cancelled = true; text = '장치를 고르지 않았어요. 목록에 장치가 안 보였다면: 장치 전원을 켜고 가까이 두기 · 다른 휴대폰·태블릿에 이미 연결돼 있으면 끊기 · 그래도 안 되면 🧪 연습용 장치로 먼저 해 보기'; }
    else if (n === 'NotFoundError') text = '근처에서 장치를 찾지 못했어요. 장치 전원을 켜고 가까이 두세요';
    else if (n === 'SecurityError' || n === 'NotAllowedError') text = '이 화면에서는 장치 연결이 막혀 있어요. ' + REASON.frame;
    else if (n === 'NetworkError') text = (r && r.via === 'serial')
      ? '시리얼 포트를 열지 못했어요. 아두이노 IDE 의 시리얼 모니터 같은 다른 프로그램을 닫고 다시 해 보세요'
      : '장치와 연결하지 못했어요. 전원·거리를 확인하고, 다른 기기(휴대폰 등)에 이미 연결돼 있지 않은지 보세요';
    else if (n === 'InvalidStateError') text = '이미 열려 있는 장치예요. 다른 탭이나 프로그램을 닫고 다시 해 보세요';
    else if (n === 'NotSupportedError') text = '이 장치는 지원하지 않는 방식이에요';
    const err = new Error(text);
    err.name = n; err.cancelled = cancelled; err.friendly = true; err.cause = e;
    return err;
  };
  const fail = (e, r) => {
    const err = friendly(e, r);
    if (!err.cancelled && !(r && r.quiet)) A.emit('ble:error', { id: r ? r.id : null, label: r ? label(r) : '', message: err.message });
    return err;
  };

  // ── 받은 글 한 줄 → 숫자 ──
  const NUM = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
  const parse = (line) => {
    const s = String(line == null ? '' : line).trim();
    if (!s) return null;
    const pairs = s.match(/[^\s,;:=]+\s*[:=]\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/gi);
    if (pairs) {
      const o = {};
      for (const p of pairs) { const i = p.search(/[:=]/); o[p.slice(0, i).trim()] = Number(p.slice(i + 1)); }
      return o;
    }
    const parts = s.split(/[\s,;]+/).filter(Boolean);
    return parts.length && parts.every((x) => NUM.test(x)) ? parts.map(Number) : null;
  };
  const first = (v) => { if (v == null) return null; if (Array.isArray(v)) return v.length ? v[0] : null; const k = Object.keys(v); return k.length ? v[k[0]] : null; };

  const label = (r) => mem.names[r.id] || r.name;
  const STATUS = { connecting: '연결 중…', connected: '연결됨', reconnecting: '다시 연결 중…', lost: '끊김', off: '연결 안 됨' };
  const view = (r) => ({ id: r.id, name: r.name, label: label(r), via: r.via, profile: r.profile, profileText: PROFILE_NAME[r.profile] || '', status: r.status, statusText: STATUS[r.status] + (r.status === 'reconnecting' ? ' (' + r.retryN + '/' + opts.retryDelays.length + ')' : ''), connected: r.status === 'connected', color: r.color, last: r.last, count: r.count, canSend: r.via !== 'ble' || !!r.tx, error: r.error || '' });
  const ordered = () => [...devs.values()].sort((a, b) => {
    const ia = mem.order.indexOf(a.id), ib = mem.order.indexOf(b.id);
    return (ia < 0 ? 1e6 + a.seq : ia) - (ib < 0 ? 1e6 + b.seq : ib);
  });
  let changeT = null;
  const emitChange = () => { clearTimeout(changeT); changeT = null; const list = ordered().map(view); A.set('ble', list); A.emit('ble:change', list); };
  const changeSoon = () => { if (!changeT) changeT = setTimeout(emitChange, 200); };
  const setStatus = (r, s, error) => { r.status = s; r.error = error || (s === 'connected' ? '' : r.error); emitChange(); };
  const usedColors = () => new Set([...devs.values()].map((r) => r.color));
  const nextColor = () => COLORS.find((c) => !usedColors().has(c)) || COLORS[seq % COLORS.length];

  const onLine = (r, line) => {
    const values = parse(line);
    const d = { id: r.id, label: label(r), color: r.color, line, values, value: first(values), at: Date.now() };
    r.last = d; r.count++;
    r.history.push(d);
    if (r.history.length > opts.history) r.history.splice(0, r.history.length - opts.history);
    A.emit('ble:data', d);
    changeSoon();
  };
  // 조각조각 오는 글을 줄 단위로 (줄바꿈 없이 보내는 장치는 0.4초 쉬면 한 줄로 본다)
  const feed = (r, text) => {
    r.buf += text;
    const parts = r.buf.split(/\r\n|\r|\n/);
    r.buf = parts.pop();
    if (r.buf.length > 2000) r.buf = r.buf.slice(-2000);
    parts.forEach((l) => { if (l.trim()) onLine(r, l.trim()); });
    clearTimeout(r.flushT);
    if (r.buf) r.flushT = setTimeout(() => { const l = r.buf.trim(); r.buf = ''; if (l) onLine(r, l); }, 400);
  };
  const bytes = (v) => (v instanceof Uint8Array ? v : v && v.buffer ? new Uint8Array(v.buffer, v.byteOffset || 0, v.byteLength) : new Uint8Array(0));

  const make = (o) => {
    const r = { id: o.id, name: o.name, via: o.via, profile: o.profile || o.via, status: 'off', color: o.color || nextColor(), last: null, count: 0, history: [], buf: '', dec: new TextDecoder(), retryN: 0, seq: ++seq, bt: o.bt || null, port: o.port || null, custom: o.custom || null, baud: o.baudRate || null, sent: [], outLog: [], error: '' };
    r.onValue = (ev) => feed(r, r.dec.decode(bytes(ev.target.value), { stream: true }));
    if (r.bt && r.bt.addEventListener) r.bt.addEventListener('gattserverdisconnected', () => lost(r));
    devs.set(r.id, r);
    return r;
  };

  // ── 연결 방식별 ──
  const uuidOf = (x, kind) => {
    if (x == null || x === '') return null;
    try { if (window.BluetoothUUID) return kind === 'service' ? BluetoothUUID.getService(x) : BluetoothUUID.getCharacteristic(x); } catch {}
    return typeof x === 'number' ? '0000' + x.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb' : String(x).toLowerCase();
  };
  const connectBle = async (r) => {
    const server = await r.bt.gatt.connect();
    let svc = null, prof = 'custom';
    const tries = r.custom && r.custom.service != null ? [r.custom.service] : KNOWN;
    for (const s of tries) {
      try { svc = await server.getPrimaryService(s); prof = s === NUS ? 'uart' : s === HM10 ? 'hm10' : 'custom'; break; } catch {}
    }
    if (!svc) {
      try { r.bt.gatt.disconnect(); } catch {}
      const e = new Error('이 장치에서 데이터 통로(UART·HM-10)를 찾지 못했어요. micro:bit 이면 UART 서비스를 켠 프로그램을 올렸는지 확인하세요');
      e.friendly = true; e.noService = true;
      throw e;
    }
    const chars = await svc.getCharacteristics();
    const pick = (want, test) => (want != null ? chars.find((c) => c.uuid === uuidOf(want)) : null) || chars.find(test);
    // micro:bit 은 UART 의 보내기/받기 통로가 표준과 반대라서, 이름 대신 성질(알림·쓰기)로 고른다
    const rx = pick(r.custom && r.custom.notify, (c) => c.properties && (c.properties.notify || c.properties.indicate));
    const tx = pick(r.custom && r.custom.write, (c) => c.properties && (c.properties.writeWithoutResponse || c.properties.write));
    if (r.rx && r.rx !== rx) { try { r.rx.removeEventListener('characteristicvaluechanged', r.onValue); } catch {} }
    r.rx = rx || null; r.tx = tx || null; r.profile = prof;
    if (r.rx) { r.rx.removeEventListener('characteristicvaluechanged', r.onValue); r.rx.addEventListener('characteristicvaluechanged', r.onValue); await r.rx.startNotifications(); }
  };
  const connectSerial = async (r) => {
    if (!r.port.readable) await r.port.open({ baudRate: r.baud || opts.baudRate });
    r.reader = r.port.readable.getReader();
    r.writer = r.port.writable ? r.port.writable.getWriter() : null;
    const reader = r.reader;
    (async () => {
      try {
        for (;;) { const { value, done } = await reader.read(); if (done) break; if (value) feed(r, r.dec.decode(value, { stream: true })); }
      } catch {}
      try { reader.releaseLock(); } catch {}
      try { r.writer && r.writer.releaseLock(); } catch {}
      r.reader = r.writer = null;
      try { await r.port.close(); } catch {}
      lost(r);
    })();
  };
  // 연습 장치가 보내는 값의 종류. t = 연결한 뒤 흐른 시간(초). 실험에 맞는 값을 보내야 계산·그래프를 미리 시험할 수 있다
  const rnd = (a) => (Math.random() - 0.5) * 2 * a;
  const LEDS = [[630, 1.72], [590, 1.85], [525, 2.11], [470, 2.39]]; // 빛깔(nm)과 켜지기 시작하는 전압(V). 전압–진동수 직선의 기울기로 h 가 6.6×10⁻³⁴ 쯤 나오는 값
  const FAKE_KINDS = {
    // 방 온도·밝기가 천천히 오르내림 (처음부터 있던 것)
    basic: (t, r) => 'temp:' + (r.fk.base + Math.sin(t * 2 / 6) * 2 + rnd(0.15)).toFixed(1) + ',light:' + Math.round(r.fk.lux + 150 * Math.sin(t * 2 / 11) + rnd(8)),
    // 뜨거운 물이 식는 곡선: 방 온도로 다가감 (3분쯤에 반)
    cooling: (t, r) => 'temp:' + (r.fk.base + (80 - r.fk.base) * Math.exp(-t / 260) + rnd(0.1)).toFixed(1),
    // 빗면 수레: 6초마다 10cm 에서 출발해 일정하게 빨라지며 멀어짐 (가속도 10 cm/s², 거리 = 10 + 5·t²), 4.2초에 끝에 닿아 멈춤
    distance: (t) => { const u = Math.min(t % 6, 4.2); const d = 10 + 0.5 * 10 * u * u; return 'dist:' + (d + rnd(0.3)).toFixed(1); },
    // LED 문턱 전압: 12초마다 0V 에서 문턱 조금 위까지 올리며 전류를 잼. 색(빛깔 nm)이 차례로 바뀜
    voltage: (t) => { const [nm, v0] = LEDS[Math.floor(t / 12) % LEDS.length]; const u = t % 12; const v = u < 2 ? u * (v0 - 0.2) / 2 : Math.min(3.3, v0 - 0.2 + (u - 2) * 0.05); /* 문턱 가까이에서는 0.025V 씩 천천히 */ return 'v:' + (v + rnd(0.005)).toFixed(2) + ',i:' + Math.max(0, (v - v0) * 22 + rnd(0.03)).toFixed(2) + ',nm:' + nm; },
    // 광원에서 멀어질수록 어두워짐: 20초 동안 10→60cm (거리 제곱에 반비례)
    light: (t) => { const d = 10 + (t % 20) * 2.5; return 'dist:' + d.toFixed(1) + ',light:' + Math.round(40000 / (d * d) * 10 + rnd(3)); },
    // 용수철에 추를 하나씩: 5초마다 힘 0.5N 씩, 늘어난 길이는 힘에 비례
    force: (t) => { const n = Math.floor(t / 5) % 7; return 'force:' + (n * 0.5 + rnd(0.01)).toFixed(2) + ',len:' + (n * 2.1 + rnd(0.05)).toFixed(1); },
  };
  let fakeDefault = 'basic';
  const fakeMaker = (k) => (typeof k === 'function' ? k : FAKE_KINDS[k] || null);
  const connectFake = async (r) => {
    await new Promise((ok) => setTimeout(ok, 250));
    if (r.removed) return;
    const make = fakeMaker(r.kind) || fakeMaker(fakeDefault) || FAKE_KINDS.basic;
    const step = r.interval || opts.fakeInterval;
    // 시간은 보낸 횟수로 센다 (탭이 가려져 타이머가 느려져도 곡선 모양이 그대로)
    let n = Math.floor(Math.random() * 20);
    r.fk = r.fk || { base: 18 + Math.random() * 8, lux: 300 + Math.random() * 400 };
    if (make !== FAKE_KINDS.basic) n = 0;
    clearInterval(r.fakeT);
    r.fakeT = setInterval(() => {
      n++;
      let line = '';
      try { line = make(n * Math.max(step, 500) / 1000, r); } catch (e) { line = ''; }
      if (line != null && line !== '') feed(r, String(line).replace(/\r?\n$/, '') + '\n');
    }, step);
  };
  const connect = async (r) => {
    clearTimeout(r.retryT);
    r.manualOff = false;
    setStatus(r, r.retryN ? 'reconnecting' : 'connecting');
    try {
      if (r.via === 'ble') await connectBle(r);
      else if (r.via === 'serial') await connectSerial(r);
      else await connectFake(r);
    } catch (e) {
      throw fail(e, r);
    }
    if (r.removed) return;
    r.retryN = 0; r.quiet = false;
    setStatus(r, 'connected');
    // again: 이 장치가 앞서 한 번 연결됐다가 끊긴 뒤 다시 이어진 것이면 true (처음 연결 때도 "다시 연결됐어요"라고 말하는 앱이 있었다)
    A.emit('ble:connected', { id: r.id, label: label(r), again: Boolean(r.everOn) });
    r.everOn = true;
  };
  // 저절로 끊겼을 때: 몇 번 다시 연결해 보고, 안 되면 '끊김' 으로 두고 사용자가 누르면 다시 연결
  const lost = (r) => {
    if (r.removed) return;
    if (r.status === 'off' || r.status === 'lost') return;
    if (r.manualOff) { setStatus(r, 'off'); A.emit('ble:disconnected', { id: r.id, label: label(r), willRetry: false }); return; }
    retry(r);
  };
  const retry = (r) => {
    clearTimeout(r.retryT);
    if (r.retryN >= opts.retryDelays.length) {
      r.retryN = 0;
      setStatus(r, 'lost', r.error || '여러 번 다시 연결해 봤지만 안 됐어요. 장치 전원을 확인하고 다시 연결을 누르세요');
      A.emit('ble:disconnected', { id: r.id, label: label(r), willRetry: false });
      return;
    }
    if (r.retryN === 0) A.emit('ble:disconnected', { id: r.id, label: label(r), willRetry: true });
    const wait = opts.retryDelays[r.retryN];
    r.retryN++;
    setStatus(r, 'reconnecting');
    r.quiet = true; // 저절로 다시 해 보는 동안에는 실패할 때마다 알리지 않는다
    r.retryT = setTimeout(() => {
      if (r.removed || r.manualOff) return;
      connect(r).catch((e) => { r.error = e.message; if (!r.removed && !r.manualOff && r.status !== 'connected') retry(r); });
    }, wait);
  };

  // ── 바깥에 보이는 기능 ──
  const find = (x) => {
    if (x && typeof x === 'object' && x.id) x = x.id;
    if (typeof x === 'number') return ordered()[x] || null;
    return devs.get(x) || ordered().find((r) => label(r) === x || r.name === x) || null;
  };
  const need = (x) => { const r = find(x); if (!r) throw new Error('그런 장치가 없어요: ' + x); return r; };
  const handle = (r) => r.h || (r.h = {
    get id() { return r.id; }, get name() { return r.name; }, get label() { return label(r); }, get via() { return r.via; },
    get status() { return r.status; }, get connected() { return r.status === 'connected'; }, get color() { return r.color; },
    get last() { return r.last; }, get count() { return r.count; }, get history() { return r.history.slice(); },
    send: (t) => B.send(r.id, t), sendLine: (t) => B.sendLine(r.id, t), rename: (n) => B.rename(r.id, n),
    reconnect: () => B.reconnect(r.id), disconnect: () => B.disconnect(r.id), remove: () => B.remove(r.id),
    series: (key, n) => B.series(r.id, key, n),
    // 연습용 가짜 장치만: 일부러 끊어 자동 다시 연결을 시험
    drop() { if (r.via !== 'fake' || r.status !== 'connected') return; clearInterval(r.fakeT); r.fakeT = null; lost(r); },
  });
  const remember = (r) => {
    if (r.via !== 'ble') return;
    mem.known = mem.known.filter((k) => k.id !== r.id);
    mem.known.push({ id: r.id, name: r.name, custom: r.custom || null });
    saveMem();
  };
  const full = () => devs.size >= opts.max;

  const B = {
    support, reasonText, parse,
    get max() { return opts.max; },
    configure(o) { Object.assign(opts, o || {}); return { ...opts }; },
    // 사용자가 버튼을 누른 그 순간에 불러야 한다 (브라우저가 장치 고르기 창을 띄우는 규칙)
    async add(o = {}) {
      if (typeof o === 'string') o = { via: o };
      const via = o.via === 'serial' || o.via === 'fake' ? o.via : 'ble';
      if (full()) throw fail(new Error('한 번에 ' + opts.max + '개까지 연결할 수 있어요. 안 쓰는 장치를 목록에서 빼 주세요'));
      if (via === 'fake') return B.simulate(1, o)[0];
      const st = support();
      if (via === 'serial') {
        if (!st.serial) throw fail(new Error(reasonText(st.serialReason)));
        let port;
        try { port = await nav.serial.requestPort(o.filters ? { filters: o.filters } : {}); } catch (e) { throw fail(e); }
        const ex = [...devs.values()].find((x) => x.port === port);
        if (ex) { if (ex.status !== 'connected') await B.reconnect(ex.id); return handle(ex); }
        const info = (port.getInfo && port.getInfo()) || {};
        const n = [...devs.values()].filter((x) => x.via === 'serial').length + 1;
        const r = make({ id: 'serial-' + Date.now().toString(36) + seq, name: (info.bluetoothServiceClassId ? '블루투스 시리얼 ' : 'USB 시리얼 ') + n, via: 'serial', port, baudRate: o.baudRate });
        if (o.name) mem.names[r.id] = String(o.name);
        try { await connect(r); } catch (e) { setStatus(r, 'lost', e.message); throw e; }
        return handle(r);
      }
      if (!st.ble) throw fail(new Error(reasonText(st.bleReason)));
      const svc = o.service != null ? [o.service] : [];
      const req = { optionalServices: [...new Set([...svc, ...KNOWN])] };
      if (o.namePrefix) req.filters = [{ namePrefix: String(o.namePrefix) }]; else req.acceptAllDevices = true;
      let bt;
      try { bt = await nav.bluetooth.requestDevice(req); } catch (e) { throw fail(e); }
      const ex = devs.get(bt.id);
      if (ex) { if (ex.status !== 'connected') await B.reconnect(ex.id); return handle(ex); }
      const r = make({ id: bt.id, name: bt.name || '이름 없는 장치', via: 'ble', bt, custom: o.service != null ? { service: o.service, notify: o.notify, write: o.write } : null });
      if (o.name) mem.names[r.id] = String(o.name);
      remember(r);
      try { await connect(r); } catch (e) { setStatus(r, 'lost', e.message); throw e; }
      return handle(r);
    },
    // 장치 없이 화면을 시험하는 가짜 장치 (0.5초마다 한 줄). o.kind 로 보낼 값을 고름:
    // 'basic'(temp·light) · 'cooling'(temp) · 'distance'(dist cm) · 'voltage'(v·i·nm) · 'light'(dist·light) · 'force'(force·len)
    // 또는 o.make = (t초) => 'ph:7.2' 처럼 한 줄을 돌려주는 함수
    simulate(n = 1, o = {}) {
      if (typeof n === 'object' && n) { o = n; n = 1; }
      const out = [];
      for (let i = 0; i < n && !full(); i++) {
        const k = [...devs.values()].filter((x) => x.via === 'fake').length + 1;
        const r = make({ id: 'fake-' + Date.now().toString(36) + '-' + seq, name: (o.name && n === 1 ? String(o.name) : '연습 장치 ' + k), via: 'fake' });
        r.interval = o.interval;
        r.kind = typeof o.make === 'function' ? o.make : o.kind;
        connect(r).catch(() => {});
        out.push(handle(r));
      }
      emitChange();
      return out;
    },
    // 장치 목록의 '연습용 가짜 장치'가 보낼 값: app.ble.practice('distance') 또는 app.ble.practice((t) => 'ph:' + …)
    practice(k) { if (fakeMaker(k)) fakeDefault = k; return typeof fakeDefault === 'function' ? 'custom' : fakeDefault; },
    practiceKinds: Object.keys(FAKE_KINDS),
    list() { return ordered().map(handle); },
    get(x) { const r = find(x); return r ? handle(r) : null; },
    connected() { return ordered().filter((r) => r.status === 'connected').map(handle); },
    latest() { return Object.fromEntries(ordered().map((r) => [r.id, r.last ? r.last.values : null])); },
    // 그래프용: series(장치, 'temp') → [{ t, v }] (키를 빼면 첫 숫자)
    series(x, key, n) {
      const r = need(x);
      const pickV = (d) => { const v = d.values; if (v == null) return null; if (key == null) return d.value; return Array.isArray(v) ? v[key] : v[key]; };
      const out = r.history.map((d) => ({ t: d.at, v: pickV(d) })).filter((p) => typeof p.v === 'number' && isFinite(p.v));
      return n ? out.slice(-n) : out;
    },
    history(x) { return need(x).history.slice(); },
    clearHistory(x) { (x == null ? [...devs.values()] : [need(x)]).forEach((r) => { r.history = []; r.count = 0; r.last = null; }); emitChange(); },
    send(x, text) {
      const r = need(x);
      if (r.status !== 'connected') return Promise.reject(fail(new Error(label(r) + ' 은(는) 지금 연결되어 있지 않아요'), r));
      const data = new TextEncoder().encode(String(text == null ? '' : text));
      r.q = (r.q || Promise.resolve()).catch(() => {}).then(async () => {
        r.outLog.push({ at: Date.now(), line: String(text).replace(/\r?\n$/, '') });
        if (r.outLog.length > 50) r.outLog.shift();
        if (r.via === 'fake') { r.sent.push(String(text)); return; }
        if (r.via === 'serial') { if (!r.writer) throw new Error('이 포트에는 보낼 수 없어요'); await r.writer.write(data); return; }
        const c = r.tx;
        if (!c) throw new Error('이 장치는 받기만 할 수 있어요');
        // BLE 한 번에 20바이트씩, 앞 것이 끝난 뒤 다음 것 (동시에 쓰면 "GATT operation already in progress")
        for (let i = 0; i < data.length; i += 20) {
          const part = data.slice(i, i + 20);
          if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(part);
          else if (c.writeValueWithResponse) await c.writeValueWithResponse(part);
          else await c.writeValue(part);
        }
      }).catch((e) => { throw fail(e, r); });
      return r.q;
    },
    sendLine(x, text) { return B.send(x, String(text == null ? '' : text) + '\n'); },
    sendAll(text, { line = false } = {}) { return Promise.allSettled(ordered().filter((r) => r.status === 'connected').map((r) => (line ? B.sendLine(r.id, text) : B.send(r.id, text)))); },
    rename(x, name) {
      const r = need(x);
      const n = String(name == null ? '' : name).trim().slice(0, 40);
      if (n && n !== r.name) mem.names[r.id] = n; else delete mem.names[r.id];
      saveMem(); emitChange();
      return label(r);
    },
    move(x, to) {
      const r = need(x);
      const ids = ordered().map((d) => d.id).filter((id) => id !== r.id);
      ids.splice(Math.max(0, Math.min(ids.length, Number(to) || 0)), 0, r.id);
      B.setOrder(ids);
    },
    setOrder(ids) {
      const keep = mem.order.filter((id) => !ids.includes(id) && !devs.has(id));
      mem.order = [...ids.filter((id) => devs.has(id)), ...keep].slice(0, 200);
      saveMem(); emitChange();
    },
    async reconnect(x) {
      const r = need(x);
      if (r.status === 'connected' || r.status === 'connecting') return handle(r);
      clearTimeout(r.retryT);
      r.retryN = 0; r.quiet = false;
      try { await connect(r); } catch (e) { setStatus(r, 'lost', e.message); throw e; }
      return handle(r);
    },
    async reconnectAll() { return Promise.allSettled(ordered().filter((r) => r.status === 'lost' || r.status === 'off').map((r) => B.reconnect(r.id))); },
    async disconnect(x) {
      const r = need(x);
      r.manualOff = true;
      clearTimeout(r.retryT);
      if (r.via === 'ble') { try { r.bt.gatt.connected ? r.bt.gatt.disconnect() : lost(r); } catch { lost(r); } }
      else if (r.via === 'serial') { try { r.reader ? await r.reader.cancel() : lost(r); } catch { lost(r); } }
      else { clearInterval(r.fakeT); r.fakeT = null; lost(r); }
      if (r.status !== 'off') setStatus(r, 'off');
      return handle(r);
    },
    async remove(x) {
      const r = need(x);
      await B.disconnect(r.id).catch(() => {});
      r.removed = true;
      clearTimeout(r.retryT); clearTimeout(r.flushT); clearInterval(r.fakeT);
      devs.delete(r.id);
      delete mem.names[r.id];
      mem.known = mem.known.filter((k) => k.id !== r.id);
      mem.order = mem.order.filter((id) => id !== r.id);
      saveMem(); emitChange();
      return true;
    },
    async availability() {
      try { return nav.bluetooth && nav.bluetooth.getAvailability ? await nav.bluetooth.getAvailability() : !!nav.bluetooth; } catch { return true; }
    },
    onData(fn) { return A.on('ble:data', fn); },
    mount: (el, o) => mount(el, o),
    get count() { return devs.size; },
  };

  // 지난번에 허락받은 BLE 장치는 (브라우저가 getDevices 를 지원하면) 목록에 다시 올리고 조용히 연결해 본다
  const restore = async () => {
    if (!nav.bluetooth || !nav.bluetooth.getDevices || !mem.known.length) return;
    try {
      const list = await nav.bluetooth.getDevices();
      for (const bt of list) {
        const k = mem.known.find((x) => x.id === bt.id);
        if (!k || devs.has(bt.id)) continue;
        const r = make({ id: bt.id, name: bt.name || k.name, via: 'ble', bt, custom: k.custom });
        r.status = 'off'; r.quiet = true;
        connect(r).catch(() => { if (r.status !== 'connected') setStatus(r, 'off'); });
      }
      emitChange();
    } catch {}
  };
  if (policyAllows('serial') && nav.serial && nav.serial.addEventListener) {
    // USB 를 다시 꽂으면 그 포트를 쓰던 장치를 다시 연결
    nav.serial.addEventListener('connect', (e) => {
      const r = [...devs.values()].find((x) => x.port === e.target && (x.status === 'lost' || x.status === 'reconnecting'));
      if (r) B.reconnect(r.id).catch(() => {});
    });
  }

  // ── 장치 목록 화면: app.ble.mount('#칸') ──
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtVal = (d) => {
    if (!d) return '';
    const v = d.values;
    if (v && !Array.isArray(v)) return Object.entries(v).slice(0, 3).map(([k, x]) => k + ' ' + x).join(' · ');
    if (Array.isArray(v)) return v.slice(0, 4).join(', ');
    return d.line.slice(0, 28);
  };
  const spark = (r) => {
    const pts = r.history.slice(-40).map((d) => d.value).filter((x) => typeof x === 'number' && isFinite(x));
    if (pts.length < 2) return '';
    const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
    const p = pts.map((y, i) => (i * 100 / (pts.length - 1)).toFixed(1) + ',' + (22 - (y - lo) / span * 20).toFixed(1)).join(' ');
    return '<svg class="ide-ble-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + p + '"/></svg>';
  };
  // 팝업은 한 번에 하나: 새로 열면 앞 것은 닫는다. 처리기는 요소마다 종류별로 하나만 붙인다
  const sheet = (html, cls, onClick, onClose) => {
    document.querySelectorAll('dialog.ide-ble-sheet').forEach((x) => x.close());
    const d = document.createElement('dialog');
    d.className = 'ide-ble-sheet ' + (cls || '');
    d.innerHTML = html;
    document.body.appendChild(d);
    d.addEventListener('close', () => { if (onClose) onClose(); d.remove(); });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); else if (onClick) onClick(e); }); // 바깥(어두운 곳)을 누르면 닫기
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    return d;
  };
  const mount = (el, mo = {}) => {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return null;
    const title = mo.title || '연결된 장치';
    const allowFake = mo.fake !== false;
    el.setAttribute('data-ide-live', 'ble'); // 제작기 자동 점검: 연결 상태 글은 저장 자료가 아님
    el.innerHTML = '<div class="ide-ble">' +
      '<div class="ide-ble-head"><b class="ide-ble-title"></b><span class="ide-ble-count"></span>' +
      '<button type="button" class="ide-ble-again" data-ble="again" hidden></button>' +
      '<button type="button" class="ide-ble-add" data-ble="add">＋ 장치 추가</button></div>' +
      '<p class="ide-ble-warn" hidden></p>' +
      '<ul class="ide-ble-list" aria-label="연결한 장치 목록"></ul>' +
      '<p class="ide-ble-empty">아직 연결한 장치가 없어요. <b>＋ 장치 추가</b>를 눌러 모둠 장치를 하나씩 연결하세요. 여러 대를 한꺼번에 쓸 수 있어요.</p>' +
      '<div class="ide-ble-toast" role="status" aria-live="polite" hidden></div></div>';
    const root = el.querySelector('.ide-ble'), list = el.querySelector('.ide-ble-list');
    el.querySelector('.ide-ble-title').textContent = '📶 ' + title;
    const toastEl = el.querySelector('.ide-ble-toast');
    let toastT = null;
    const toast = (msg, bad) => { toastEl.textContent = msg; toastEl.classList.toggle('bad', !!bad); toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, Math.max(4000, String(msg).length * 70)); };
    let dragging = null, devSheet = null;
    const draw = () => {
      if (!root.isConnected) return;
      const all = ordered();
      el.querySelector('.ide-ble-count').textContent = all.length ? all.filter((r) => r.status === 'connected').length + '/' + all.length + ' 연결' : '';
      const lostN = all.filter((r) => r.status === 'lost').length;
      const again = el.querySelector('[data-ble=again]');
      again.hidden = lostN < 2; again.textContent = '↻ 끊긴 ' + lostN + '개 다시 연결';
      el.querySelector('.ide-ble-add').disabled = all.length >= opts.max;
      el.querySelector('.ide-ble-add').title = all.length >= opts.max ? '최대 ' + opts.max + '개까지' : '';
      el.querySelector('.ide-ble-empty').hidden = !!all.length;
      if (!dragging) {
        list.innerHTML = all.map((r) => {
          const v = view(r);
          return '<li class="ide-ble-card" data-id="' + esc(r.id) + '" data-status="' + esc(r.status) + '" style="--ble-c:' + esc(r.color) + '">' +
            '<span class="ide-ble-grip" title="끌어서 순서 바꾸기" aria-hidden="true">⠿</span>' +
            '<button type="button" class="ide-ble-main" data-ble="open" aria-label="' + esc(v.label) + ' 자세히">' +
              '<span class="ide-ble-dot"></span><span class="ide-ble-name">' + esc(v.label) + '</span>' +
              '<span class="ide-ble-state">' + esc(v.statusText) + (v.profileText ? ' · ' + esc(v.profileText) : '') + '</span>' +
              '<span class="ide-ble-val">' + esc(fmtVal(r.last)) + '</span>' + spark(r) +
            '</button>' +
            (r.status === 'lost' || r.status === 'off' ? '<button type="button" class="ide-ble-quick" data-ble="reconnect"><span>↻</span>다시<br>연결</button>' : '') +
          '</li>';
        }).join('');
      }
      if (devSheet) devSheet.refresh();
    };
    const showWarn = () => {
      const st = support(), w = el.querySelector('.ide-ble-warn');
      const msg = !st.ble ? reasonText(st.bleReason) : '';
      w.hidden = !msg; w.textContent = msg ? '⚠ ' + msg : '';
      if (st.ble) B.availability().then((ok) => { if (!ok && root.isConnected) { w.hidden = false; w.textContent = '⚠ ' + REASON.off; } });
    };
    // 취소(장치를 고르지 않음)도 조용히 닫지 않고 해 볼 것을 알려 준다 (빨간 오류가 아니라 안내로)
    const tryAdd = (o) => B.add(o).then((h) => { if (h) toast(h.label + ' 연결됨'); }).catch((e) => { toast(e.message, !e.cancelled); });
    const openAdd = () => {
      if (full()) { toast('한 번에 ' + opts.max + '개까지 연결할 수 있어요', true); return; }
      const st = support();
      const choice = (k, icon, name, small, ok, why) => '<button type="button" class="ide-ble-choice" data-add="' + k + '"' + (ok ? '' : ' disabled') + '><span class="ide-ble-ci">' + icon + '</span><span><b>' + name + '</b><small>' + small + '</small>' + (ok ? '' : '<em>' + esc(why) + '</em>') + '</span></button>';
      const d = sheet('<form method="dialog"><h3>장치 추가</h3>' +
        choice('ble', '📶', '블루투스 (BLE)', 'micro:bit · ESP32 · HM-10/AT-09 모듈을 단 아두이노', st.ble, reasonText(st.bleReason)) +
        choice('serial', '🔌', '시리얼 (HC-05·HC-06 / USB)', 'HC-06 은 먼저 PC 블루투스 설정에서 페어링하세요', st.serial, reasonText(st.serialReason)) +
        (allowFake ? choice('fake', '🧪', '연습용 가짜 장치', '장치 없이 화면과 그래프를 시험해 봅니다', true, '') : '') +
        '<p class="ide-ble-tip">장치를 하나 고르면 목록에 올라가요. 모둠 수만큼 <b>＋ 장치 추가</b>를 반복하세요 (최대 ' + opts.max + '개).</p>' +
        '<menu><button value="cancel" autofocus>닫기</button></menu></form>', 'ide-ble-addsheet', (e) => {
        const b = e.target.closest('[data-add]');
        if (!b || b.disabled) return;
        d.close();
        tryAdd({ via: b.dataset.add }); // 누른 그 순간에 불러야 브라우저가 장치 고르기 창을 띄운다
      });
    };
    const openDevice = (id) => {
      const r = devs.get(id);
      if (!r) return;
      const d = sheet('<form method="dialog" class="ide-ble-dev">' +
        '<header class="ide-ble-devhead"><span class="ide-ble-dot"></span><input class="ide-ble-nick" maxlength="40" aria-label="장치 이름"></header>' +
        '<p class="ide-ble-devstate"></p><p class="ide-ble-err" hidden></p>' +
        '<div class="ide-ble-btns"><button type="button" data-d="reconnect">↻ 다시 연결</button><button type="button" data-d="disconnect">연결 끊기</button><button type="button" data-d="remove" class="danger">목록에서 빼기</button></div>' +
        '<pre class="ide-ble-log" aria-label="받은 글"></pre>' +
        '<div class="ide-ble-send"><input placeholder="장치로 보낼 글 (예: LED ON)" aria-label="장치로 보낼 글"><button type="button" data-d="send">보내기</button></div>' +
        '<menu><button value="cancel" autofocus>닫기</button></menu></form>', 'ide-ble-devsheet', (e) => onClick(e), () => { if (devSheet && devSheet.d === d) devSheet = null; });
      d.style.setProperty('--ble-c', r.color);
      const nick = d.querySelector('.ide-ble-nick');
      nick.value = label(r);
      nick.placeholder = r.name;
      nick.addEventListener('change', () => B.rename(r.id, nick.value));
      nick.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nick.blur(); } });
      const refresh = () => {
        if (!devs.has(r.id)) { d.close(); return; }
        const v = view(r);
        d.dataset.status = r.status;
        d.querySelector('.ide-ble-devstate').textContent = v.statusText + (v.profileText ? ' · ' + v.profileText : '') + ' · 받은 줄 ' + r.count + '개' + (r.name !== v.label ? ' · 원래 이름 ' + r.name : '');
        const er = d.querySelector('.ide-ble-err');
        er.hidden = !(r.error && r.status !== 'connected'); er.textContent = r.error || '';
        d.querySelector('[data-d=reconnect]').hidden = r.status === 'connected' || r.status === 'connecting';
        d.querySelector('[data-d=disconnect]').hidden = !(r.status === 'connected' || r.status === 'reconnecting');
        d.querySelector('.ide-ble-send').hidden = r.status !== 'connected' || (r.via === 'ble' && !r.tx);
        const log = d.querySelector('.ide-ble-log');
        const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 4;
        const rows = r.history.slice(-30).map((x) => ({ at: x.at, t: '  ' + x.line })).concat(r.outLog.slice(-10).map((x) => ({ at: x.at, t: ' → ' + x.line }))).sort((a, b) => a.at - b.at).slice(-30);
        log.textContent = rows.map((x) => new Date(x.at).toLocaleTimeString('ko-KR', { hour12: false }) + x.t).join('\n') || '(아직 받은 글이 없어요)';
        if (atEnd) log.scrollTop = log.scrollHeight;
      };
      let confirmT = null;
      const onClick = async (e) => {
        const b = e.target.closest('[data-d]');
        if (!b) return;
        const k = b.dataset.d;
        try {
          if (k === 'reconnect') await B.reconnect(r.id);
          else if (k === 'disconnect') await B.disconnect(r.id);
          else if (k === 'remove') {
            if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 빠져요'; clearTimeout(confirmT); confirmT = setTimeout(() => { delete b.dataset.sure; b.textContent = '목록에서 빼기'; }, 3000); return; }
            await B.remove(r.id); d.close(); toast(label(r) + ' 을(를) 목록에서 뺐어요');
          } else if (k === 'send') {
            const inp = d.querySelector('.ide-ble-send input');
            if (!inp.value) return;
            await B.sendLine(r.id, inp.value); inp.value = ''; inp.focus();
          }
        } catch (err) { if (!err.cancelled) toast(err.message, true); }
      };
      d.querySelector('.ide-ble-send input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('[data-d=send]').click(); } });
      devSheet = { d, refresh };
      refresh();
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ble]');
      if (!b || !root.contains(b)) return;
      const id = b.closest('[data-id]') && b.closest('[data-id]').dataset.id;
      if (b.dataset.ble === 'add') openAdd();
      else if (b.dataset.ble === 'again') B.reconnectAll();
      else if (b.dataset.ble === 'open' && id) openDevice(id);
      else if (b.dataset.ble === 'reconnect' && id) B.reconnect(id).then((h) => toast(h.label + ' 다시 연결됨')).catch((err) => toast(err.message, true));
    });
    // 끌어서 순서 바꾸기 (손가락·마우스 모두: 왼쪽 ⠿ 손잡이를 잡고 끈다)
    list.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('.ide-ble-grip');
      if (!g) return;
      const li = g.closest('li');
      dragging = { li, pid: e.pointerId };
      li.classList.add('dragging');
      try { g.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    });
    list.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const cards = [...list.children].filter((x) => x !== dragging.li);
      if (!cards.length) return;
      const rect = (x) => x.getBoundingClientRect();
      const oneCol = new Set(cards.map((x) => Math.round(rect(x).left))).size === 1;
      let target = null, before = true;
      for (const c of cards) {
        const b = rect(c);
        if (e.clientY < b.top || e.clientY > b.bottom || (!oneCol && (e.clientX < b.left || e.clientX > b.right))) continue;
        target = c; before = oneCol ? e.clientY < b.top + b.height / 2 : e.clientX < b.left + b.width / 2;
        break;
      }
      if (!target) {
        const last = cards[cards.length - 1];
        if (e.clientY > rect(last).bottom) { if (list.lastElementChild !== dragging.li) list.appendChild(dragging.li); }
        else if (e.clientY < rect(cards[0]).top && list.firstElementChild !== dragging.li) list.insertBefore(dragging.li, cards[0]);
        return;
      }
      const ref = before ? target : target.nextElementSibling;
      if (ref !== dragging.li && dragging.li.nextElementSibling !== ref) list.insertBefore(dragging.li, ref);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging.li.classList.remove('dragging');
      dragging = null;
      B.setOrder([...list.children].map((x) => x.dataset.id));
    };
    list.addEventListener('pointerup', endDrag);
    list.addEventListener('pointercancel', endDrag);
    A.on('ble:change', draw);
    A.on('ble:error', (x) => { if (x && x.message && root.isConnected && x.id) toast((x.label ? x.label + ': ' : '') + x.message, true); });
    showWarn();
    draw();
    return { element: root, redraw: draw, openAdd, openDevice, toast };
  };

  A.ble = B;
  emitChange();
  restore();
})();`;

const CSS = `.ide-ble { position: relative; display: flex; flex-direction: column; gap: 10px; font-size: 15px; }
.ide-ble-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ide-ble-title { font-size: 16px; }
.ide-ble-count { color: #666; font-size: 13px; }
.ide-ble-count { margin-right: auto; }
.ide-ble-add, .ide-ble-again { min-height: 40px; padding: 0 16px; border-radius: 20px; border: 0; background: #1c7ed6; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
.ide-ble-again { background: #fff4e6; color: #d9480f; border: 1px solid #ffc078; }
.ide-ble-add:disabled { background: #adb5bd; cursor: not-allowed; }
.ide-ble-warn { margin: 0; padding: 10px 12px; border-radius: 10px; background: #fff9db; color: #7c5e00; font-size: 14px; line-height: 1.5; }
.ide-ble-empty { margin: 0; padding: 22px 14px; border: 2px dashed #ced4da; border-radius: 14px; color: #666; text-align: center; line-height: 1.6; }
.ide-ble-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
.ide-ble-card { position: relative; display: flex; align-items: stretch; border-radius: 14px; background: #fff; border: 1px solid #e3e6ea; border-left: 6px solid var(--ble-c, #1c7ed6); box-shadow: 0 1px 3px rgba(0,0,0,.06); overflow: hidden; color: #1f2330; }
.ide-ble-card.dragging { opacity: .85; box-shadow: 0 8px 24px rgba(0,0,0,.2); transform: scale(1.02); z-index: 2; }
.ide-ble-grip { display: flex; align-items: center; padding: 0 6px; color: #adb5bd; cursor: grab; touch-action: none; user-select: none; font-size: 18px; }
.ide-ble-main { flex: 1; min-width: 0; display: grid; grid-template-columns: auto 1fr; column-gap: 8px; row-gap: 2px; align-items: center; text-align: left; padding: 10px 10px 8px 2px; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; min-height: 64px; }
.ide-ble-dot { width: 10px; height: 10px; border-radius: 50%; background: #adb5bd; }
.ide-ble-card[data-status=connected] .ide-ble-dot, .ide-ble-sheet[data-status=connected] .ide-ble-dot { background: #2f9e44; box-shadow: 0 0 0 3px rgba(47,158,68,.18); }
.ide-ble-card[data-status=connecting] .ide-ble-dot, .ide-ble-card[data-status=reconnecting] .ide-ble-dot, .ide-ble-sheet[data-status=reconnecting] .ide-ble-dot { background: #f08c00; animation: ide-ble-blink 1s infinite; }
.ide-ble-card[data-status=lost] .ide-ble-dot, .ide-ble-sheet[data-status=lost] .ide-ble-dot { background: #e03131; }
.ide-ble-card[data-status=lost], .ide-ble-card[data-status=off] { background: #f8f9fa; }
@keyframes ide-ble-blink { 50% { opacity: .3; } }
.ide-ble-name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ide-ble-state, .ide-ble-val { grid-column: 2; font-size: 13px; color: #666; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ide-ble-val { color: #222; font-variant-numeric: tabular-nums; font-size: 14px; }
.ide-ble-spark { grid-column: 1 / -1; width: 100%; height: 22px; margin-top: 2px; }
.ide-ble-spark polyline { fill: none; stroke: var(--ble-c, #1c7ed6); stroke-width: 2; vector-effect: non-scaling-stroke; }
.ide-ble-quick { border: 0; background: #fff4e6; color: #d9480f; font: 600 12px/1.3 system-ui, "Malgun Gothic", sans-serif; width: 58px; cursor: pointer; }
.ide-ble-quick span { display: block; font-size: 20px; }
.ide-ble-toast { position: sticky; bottom: 8px; align-self: center; max-width: 100%; padding: 8px 14px; border-radius: 18px; background: #212529; color: #fff; font-size: 14px; box-shadow: 0 4px 14px rgba(0,0,0,.2); }
.ide-ble-toast.bad { background: #c92a2a; }
.ide-ble-sheet { box-sizing: border-box; border: 0; border-radius: 18px; padding: 18px; width: min(460px, calc(100% - 24px)); max-height: 86vh; box-shadow: 0 10px 40px rgba(0,0,0,.25); font: 15px system-ui, "Malgun Gothic", sans-serif; color: #222; }
.ide-ble-sheet::backdrop { background: rgba(0,0,0,.35); }
.ide-ble-sheet h3 { margin: 0 0 12px; font-size: 18px; }
.ide-ble-sheet menu { display: flex; justify-content: flex-end; gap: 8px; padding: 0; margin: 14px 0 0; }
.ide-ble-sheet menu button, .ide-ble-btns button, .ide-ble-send button { min-height: 40px; padding: 0 14px; border-radius: 10px; border: 1px solid #ced4da; background: #f1f3f5; font: inherit; cursor: pointer; color: #1f2330; }
.ide-ble-choice { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; padding: 12px; margin: 0 0 8px; border: 1px solid #dee2e6; border-radius: 14px; background: #fff; font: inherit; color: inherit; cursor: pointer; }
.ide-ble-choice:hover:not(:disabled) { border-color: #1c7ed6; background: #e7f5ff; }
.ide-ble-choice:disabled { opacity: .6; cursor: not-allowed; }
.ide-ble-choice b, .ide-ble-choice small, .ide-ble-choice em { display: block; }
.ide-ble-choice small { color: #666; margin-top: 2px; }
.ide-ble-choice em { color: #c92a2a; font-style: normal; font-size: 13px; margin-top: 4px; }
.ide-ble-ci { font-size: 26px; }
.ide-ble-tip { color: #666; font-size: 13px; margin: 6px 2px 0; }
.ide-ble-devhead { display: flex; align-items: center; gap: 10px; }
.ide-ble-nick { flex: 1; font: 700 18px system-ui, "Malgun Gothic", sans-serif; border: 0; border-bottom: 2px solid var(--ble-c, #1c7ed6); padding: 4px 2px; min-width: 0; }
.ide-ble-devstate { color: #666; font-size: 13px; margin: 6px 0; }
.ide-ble-err { color: #c92a2a; font-size: 13px; margin: 4px 0; }
.ide-ble-btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.ide-ble-btns .danger { color: #c92a2a; }
.ide-ble-log { background: #f8f9fa; border-radius: 10px; padding: 8px 10px; height: 180px; overflow: auto; font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; margin: 8px 0; white-space: pre-wrap; color: #1f2330; }
.ide-ble-send { display: flex; gap: 6px; }
.ide-ble-send input { flex: 1; min-width: 0; min-height: 40px; padding: 0 10px; border: 1px solid #ced4da; border-radius: 10px; font: inherit; }
@media (max-width: 600px) {
  .ide-ble-list { grid-template-columns: 1fr; }
}
@media print { .ide-ble-add, .ide-ble-again, .ide-ble-quick, .ide-ble-grip, .ide-ble-toast { display: none !important; } }`;


export default {
  id: 'bluetooth',
  icon: '📶',
  title: '블루투스 장치 연결',
  desc: '모둠마다 micro:bit·ESP32·아두이노(HM-10, HC-06) 같은 장치를 여러 대 한꺼번에 연결해 센서 값을 장치별로 받고, 명령을 보냅니다. 장치 목록 화면(추가·이름 바꾸기·끌어서 순서·끊기면 자동 다시 연결)과 연습용 가짜 장치가 들어 있습니다. 크롬·엣지(PC·안드로이드)에서 됩니다.',
  // 'ble' 만 쓰면 table·possible 에도 걸린다. '센서' 한 낱말은 휴대폰 센서 앱에도 걸려서 넣지 않는다
  keywords: ['블루투스', 'bluetooth', '아두이노', 'arduino', '마이크로비트', 'micro:bit', 'microbit', 'esp32', 'hm-10', 'hm10', 'hc-06', 'hc-05', '무선 연결', '센서 보드', '센서 연결', '센서 장치'],
  default: false,
  runtime: RUNTIME,
  css: CSS,
  provides: { events: ['ble:change', 'ble:connected', 'ble:disconnected', 'ble:data', 'ble:error'], states: ['ble'] },
  guide: "- 📶 블루투스 장치: navigator.bluetooth·navigator.serial 을 직접 쓰지 말고 app.ble 을 쓰세요. 장치 목록 화면은 app.ble.mount('#칸') 한 줄이면 됩니다(＋ 장치 추가 → 블루투스 BLE·시리얼(HC-06·USB)·연습용 가짜 장치 고르기, 여러 대 동시에(최대 7), 이름 바꾸기, 끌어서 순서 바꾸기, 끊기면 자동 다시 연결, 안 되는 브라우저 안내까지 들어 있음). 장치가 보내는 줄은 app.on('ble:data', d => …) 로 받습니다: d = { id, label(장치 이름), color, line(받은 글 한 줄), values('temp:23.5,hum:40' → { temp: 23.5, hum: 40 }, '1,2,3' → [1, 2, 3], 숫자가 아니면 null), value(첫 숫자), at(ms) }. 장치 목록: app.ble.list() 또는 공유 상태 'ble' (app.on('state:ble', list => …)) — 각 항목 { id, label, status('connected'|'connecting'|'reconnecting'|'lost'|'off'), statusText, color, last, count }. 장치마다 다른 color 를 그래프 선·표 색으로 쓰세요. 연결·끊김을 알릴 때: app.on('ble:connected', e => …) 의 e = { id, label, again } — again 이 true 일 때만 '다시 연결됐어요'(처음 연결은 '연결됐어요'), app.on('ble:disconnected', e => …) 의 e.willRetry 가 true 면 '저절로 다시 연결해 보는 중'. 그래프용 숫자: app.ble.series(id, 'temp') → [{ t, v }]. 장치로 보내기: app.ble.sendLine(id, 'LED ON') (줄바꿈 붙임) / app.ble.send(id, 글) / app.ble.sendAll(글, { line: true }). 장치 연결은 사용자가 버튼을 누른 순간에만 열 수 있으므로(브라우저 규칙) 앱이 시작할 때 app.ble.add() 를 부르지 말고, 따로 버튼을 만들 때는 그 click 처리 안에서 곧바로 await app.ble.add() 하세요. app.ble.mount 를 쓰는 화면에는 따로 '장치 찾기·연결' 버튼을 또 만들지 마세요(목록 안 ＋ 장치 추가와 겹쳐 사용자가 헷갈립니다). 장치 없이 시험: 연습 장치가 **이 실험이 재는 값**을 보내게 꼭 맞추세요 — 앱 시작 때 app.ble.practice('종류') 한 줄(목록의 🧪 연습용 가짜 장치가 그 값을 보냄). 종류: 'basic'(temp:23.5,light:410 — 기본) · 'cooling'(temp, 뜨거운 물이 식음) · 'distance'(dist cm, 빗면 수레가 빨라지며 멀어짐) · 'voltage'(v 전압·i 전류 mA·nm LED 빛깔, 전압을 올리며 켜지는 순간) · 'light'(dist cm·light, 멀수록 어두움) · 'force'(force N·len cm, 용수철). 맞는 종류가 없으면 app.ble.practice((t) => 'ph:' + (7 - t / 30).toFixed(2)) 처럼 t(초)를 받아 진짜 장치와 같은 모양의 한 줄을 돌려주는 함수를 주세요. 코드에서 바로 띄우기: app.ble.simulate(3) 또는 app.ble.simulate(1, { kind: 'distance' }). 받은 값의 키 이름(temp·dist·v …)은 진짜 장치가 보낼 이름과 같게 쓰고, 다른 값으로 대신 계산하지 마세요. 오류는 try/catch 로 받아 e.message(쉬운 말)를 보여 주세요. e.cancelled(장치를 고르지 않고 창을 닫음 — 장치가 목록에 안 보였을 때도 이렇게 옴)이면 빨간 오류 대신 e.message 의 '해 볼 것' 안내를 가볍게 보여 주세요(아무 말 없이 넘기지 말 것).",
};
