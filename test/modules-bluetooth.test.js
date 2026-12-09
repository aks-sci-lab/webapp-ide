import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { SKILLS, normalizeSkills, recommendSkills, skillsRuntime, skillsCss, skillsPromptSection, skillsProvides } from '../public/skills.js';
import { MODULES } from '../public/modules/index.js';

const NUS = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 2000) => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error('시간 초과'); await sleep(5); } };

// 가짜 BLE 장치: micro:bit 처럼 UART 의 알림/쓰기 통로가 표준과 반대인 것(swap)도 만든다
function fakeBle({ id, name, service = NUS, swap = false, failConnect = 0 }) {
  const dev = new EventTarget();
  const notifyUuid = swap ? '6e400002-b5a3-f393-e0a9-e50e24dcca9e' : '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
  const writeUuid = swap ? '6e400003-b5a3-f393-e0a9-e50e24dcca9e' : '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
  const rx = Object.assign(new EventTarget(), { uuid: notifyUuid, properties: swap ? { indicate: true } : { notify: true }, async startNotifications() { dev.notifying = true; } });
  const writes = [];
  let busy = false;
  const tx = {
    uuid: writeUuid,
    properties: { writeWithoutResponse: true },
    async writeValueWithoutResponse(bytes) {
      if (busy) throw new Error('GATT operation already in progress');
      busy = true;
      await sleep(2);
      writes.push(Buffer.from(bytes).toString());
      busy = false;
    },
  };
  const chars = service === 0xffe0 ? [{ ...tx, uuid: '0000ffe1-0000-1000-8000-00805f9b34fb', properties: { notify: true, writeWithoutResponse: true } }] : [rx, tx];
  if (service === 0xffe0) { Object.assign(rx, { uuid: chars[0].uuid, properties: chars[0].properties }); chars[0] = Object.assign(rx, { writeValueWithoutResponse: tx.writeValueWithoutResponse }); }
  Object.assign(dev, {
    id, name, writes, rx, connects: 0,
    gatt: {
      connected: false,
      async connect() {
        dev.connects++;
        if (dev.failConnect > 0) { dev.failConnect--; const e = new Error('Connection failed'); e.name = 'NetworkError'; throw e; }
        this.connected = true;
        return { getPrimaryService: async (s) => { if (s !== service) { const e = new Error('No Services'); e.name = 'NotFoundError'; throw e; } return { getCharacteristics: async () => chars }; } };
      },
      disconnect() { this.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); },
    },
    failConnect,
    // 장치가 글을 보냄 (BLE 는 20바이트씩 쪼개져 온다)
    say(text) { const b = Buffer.from(text); for (let i = 0; i < b.length; i += 20) { const part = b.subarray(i, i + 20); rx.value = new DataView(part.buffer, part.byteOffset, part.byteLength); rx.dispatchEvent(new Event('characteristicvaluechanged')); } },
    // 장치 전원이 꺼짐
    drop() { this.gatt.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); },
  });
  return dev;
}

function sandbox({ navigator = {}, secure = true, policy = null } = {}) {
  const store = new Map();
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const win = {
    document: { title: '모둠실험', body: null, addEventListener() {}, featurePolicy: policy },
    localStorage, console, TextDecoder, TextEncoder, Blob, Event, EventTarget, DataView, Uint8Array, Promise,
    setTimeout, clearTimeout, setInterval, clearInterval, location: { protocol: secure ? 'https:' : 'http:' }, navigator, isSecureContext: secure, addEventListener() {},
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['bluetooth'] })}`, win);
  return { win, app: win.__ideApp, store };
}

test('module registry: bluetooth shows up as a skill with runtime, css, events, guide', () => {
  assert.ok(MODULES.find((m) => m.id === 'bluetooth'));
  assert.ok(SKILLS.find((s) => s.id === 'bluetooth' && s.icon === '📶'));
  assert.deepEqual(normalizeSkills({ enabled: ['bluetooth', 'nope'] }).enabled, ['bluetooth']);
  assert.match(skillsRuntime({ enabled: ['bluetooth'] }), /A\.ble = B/);
  assert.equal(skillsRuntime({ enabled: [] }), '');
  assert.match(skillsCss({ enabled: ['bluetooth'] }), /\.ide-ble-card/);
  assert.equal(skillsCss({ enabled: ['qr'] }).includes('ide-ble'), false);
  const p = skillsProvides({ enabled: ['bluetooth'] });
  assert.ok(p.events.includes('ble:data') && p.states.includes('ble'));
  assert.match(skillsPromptSection({ enabled: ['bluetooth'] }), /app\.ble\.mount/);
  assert.ok(recommendSkills('아두이노 센서 값을 블루투스로 모둠별로 받는 앱').includes('bluetooth'));
  assert.ok(recommendSkills('micro:bit 온도 측정').includes('bluetooth'));
  assert.equal(recommendSkills('성적 table 을 possible 하게 정리').includes('bluetooth'), false, "'ble' 글자에 걸리면 안 됨");
});

test('parse: key:value, number lists, plain text', () => {
  const { app } = sandbox();
  const p = (s) => JSON.parse(JSON.stringify(app.ble.parse(s)));
  assert.deepEqual(p('temp:23.5,hum:40'), { temp: 23.5, hum: 40 });
  assert.deepEqual(p('온도=21.5; 습도 = 40'), { 온도: 21.5, 습도: 40 });
  assert.deepEqual(p('1, 2.5, -3'), [1, 2.5, -3]);
  assert.deepEqual(p('512'), [512]);
  assert.equal(app.ble.parse('hello'), null);
  assert.equal(app.ble.parse(''), null);
});

test('unsupported browsers get a plain reason, never a crash', async () => {
  const ios = sandbox({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' } });
  assert.equal(ios.app.ble.support().bleReason, 'ios');
  await assert.rejects(ios.app.ble.add(), /Bluefy/);
  const http = sandbox({ secure: false, navigator: { bluetooth: {} } });
  assert.equal(http.app.ble.support().bleReason, 'insecure');
  await assert.rejects(http.app.ble.add({ via: 'serial' }), /https/);
  const framed = sandbox({ navigator: { bluetooth: {} }, policy: { features: () => ['bluetooth', 'serial'], allowsFeature: (f) => f !== 'bluetooth' } });
  assert.equal(framed.app.ble.support().bleReason, 'frame');
  const ff = sandbox({ navigator: { userAgent: 'Firefox/130' } });
  await assert.rejects(ff.app.ble.add(), /크롬이나 엣지/);
});

test('several BLE devices at once: separate data streams, send, rename, order, reconnect', async () => {
  const pool = [fakeBle({ id: 'A', name: 'BBC micro:bit [zogav]', swap: true }), fakeBle({ id: 'B', name: 'HMSoft', service: 0xffe0 }), fakeBle({ id: 'C', name: 'ESP32-3모둠' })];
  let n = 0;
  const requests = [];
  const bluetooth = { requestDevice: async (req) => { requests.push(req); return pool[n++]; }, getAvailability: async () => true };
  const { app, store } = sandbox({ navigator: { bluetooth } });
  app.ble.configure({ retryDelays: [10, 10, 10] });
  const data = [], conn = [], disc = [], errs = [];
  app.on('ble:data', (d) => data.push(d));
  app.on('ble:connected', (d) => conn.push(d.id));
  app.on('ble:disconnected', (d) => disc.push(d));
  app.on('ble:error', (d) => errs.push(d));

  const a = await app.ble.add({ name: '1모둠' });
  const b = await app.ble.add();
  const c = await app.ble.add();
  assert.equal(requests[0].acceptAllDevices, true);
  assert.ok(requests[0].optionalServices.includes(NUS) && requests[0].optionalServices.includes(0xffe0));
  assert.deepEqual(conn, ['A', 'B', 'C']);
  assert.equal(app.ble.list().length, 3);
  assert.equal(a.label, '1모둠');
  assert.equal(app.ble.get('B').connected, true);
  assert.equal(new Set(app.ble.list().map((d) => d.color)).size, 3, '장치마다 다른 색');
  assert.equal(app.get('ble').find((d) => d.id === 'B').profileText, 'HM-10');
  assert.equal(app.get('ble').find((d) => d.id === 'A').profileText, 'UART');

  // 한 줄이 20바이트씩 쪼개져 와도 한 줄로, 장치마다 따로
  pool[0].say('temp:23.5,light:512,hum:40\n');
  pool[1].say('1,2,3\r\n');
  pool[2].say('temp:19.0');
  await until(() => data.length === 3, 1500);
  const by = Object.fromEntries(data.map((d) => [d.id, d]));
  assert.equal(by.A.label, '1모둠');
  assert.equal(by.A.values.temp, 23.5);
  assert.equal(by.A.values.hum, 40);
  assert.deepEqual([...by.B.values], [1, 2, 3]);
  assert.equal(by.C.value, 19, '줄바꿈 없이 보내도 잠시 뒤 한 줄로');
  assert.deepEqual([...app.ble.series('A', 'temp').map((p) => p.v)], [23.5]);

  // 긴 글은 20바이트씩, 앞 것이 끝난 뒤 다음 것 (동시에 쓰면 오류 나는 장치)
  await Promise.all([a.sendLine('LED ON 1234567890 abcdefghij'), a.send('X')]);
  assert.equal(pool[0].writes.join(''), 'LED ON 1234567890 abcdefghij\nX');
  assert.ok(pool[0].writes.every((w) => Buffer.byteLength(w) <= 20));
  const all = await app.ble.sendAll('GO', { line: true });
  assert.ok(all.every((r) => r.status === 'fulfilled'));
  assert.ok(pool[1].writes.join('').endsWith('GO\n'));

  // 이름 바꾸기·순서는 브라우저에 저장된다
  app.ble.rename('C', '3모둠');
  app.ble.move('C', 0);
  assert.deepEqual([...app.ble.list().map((d) => d.label)], ['3모둠', '1모둠', 'HMSoft']);
  const saved = JSON.parse(store.get('__ideBle:모둠실험'));
  assert.equal(saved.names.C, '3모둠');
  assert.deepEqual(saved.order.slice(0, 3), ['C', 'A', 'B']);
  assert.equal(app.ble.get(0).id, 'C', '숫자는 목록 순서');

  // 장치가 저절로 끊기면 다시 연결해 본다
  pool[1].drop();
  assert.equal(app.ble.get('B').status, 'reconnecting');
  await until(() => app.ble.get('B').status === 'connected');
  assert.equal(disc.filter((d) => d.id === 'B' && d.willRetry).length, 1);

  // 다시 연결이 계속 안 되면 '끊김' 으로 두고, 시도마다 오류를 띄우지 않는다
  pool[2].failConnect = 99;
  pool[2].drop();
  await until(() => app.ble.get('C').status === 'lost');
  assert.equal(errs.filter((e) => e.id === 'C').length, 0, '자동 재시도 실패는 조용히');
  assert.match(app.get('ble').find((d) => d.id === 'C').error, /연결하지 못했어요/);
  pool[2].failConnect = 0;
  await app.ble.reconnect('C');
  assert.equal(app.ble.get('C').connected, true);

  // 사용자가 끊으면 다시 연결하지 않는다
  await app.ble.disconnect('A');
  await sleep(40);
  assert.equal(app.ble.get('A').status, 'off');
  await assert.rejects(app.ble.send('A', 'x'), /연결되어 있지 않아요/);

  // 같은 장치를 또 고르면 새로 늘지 않고 다시 연결
  n = 0;
  await app.ble.add();
  assert.equal(app.ble.list().length, 3);
  assert.equal(app.ble.get('A').connected, true);

  await app.ble.remove('B');
  assert.equal(app.ble.list().length, 2);
  assert.equal(JSON.parse(store.get('__ideBle:모둠실험')).names.B, undefined);
  for (const d of app.ble.list()) await d.remove();
});

test('chooser cancel is silent; no UART service is explained; max devices', async () => {
  let mode = 'cancel';
  const bluetooth = {
    requestDevice: async () => {
      if (mode === 'cancel') { const e = new Error('User cancelled the requestDevice() chooser.'); e.name = 'NotFoundError'; throw e; }
      return fakeBle({ id: 'Z' + Math.random(), name: 'Heart', service: 0x180d });
    },
  };
  const { app } = sandbox({ navigator: { bluetooth } });
  const errs = [];
  app.on('ble:error', (e) => errs.push(e));
  const e1 = await app.ble.add().catch((e) => e);
  assert.equal(e1.cancelled, true);
  assert.equal(errs.length, 0);
  mode = 'other';
  const e2 = await app.ble.add().catch((e) => e);
  assert.match(e2.message, /데이터 통로/);
  assert.equal(app.ble.list()[0].status, 'lost', '연결 못 한 장치도 목록에 남아 다시 연결할 수 있다');

  app.ble.configure({ max: 3 });
  app.ble.simulate(5, { interval: 20 });
  assert.equal(app.ble.list().length, 3);
  await assert.rejects(app.ble.add({ via: 'fake' }), /3개까지/);
  for (const d of app.ble.list()) await d.remove();
});

test('practice devices stream data, survive a drop, and stop when removed', async () => {
  const { app } = sandbox();
  app.ble.configure({ retryDelays: [10] });
  const got = {};
  app.on('ble:data', (d) => { got[d.id] = (got[d.id] || 0) + 1; });
  const [x, y] = app.ble.simulate(2, { interval: 15 });
  await until(() => got[x.id] >= 3 && got[y.id] >= 3);
  assert.equal(typeof x.last.values.temp, 'number');
  assert.equal(typeof x.last.values.light, 'number');
  x.drop();
  await until(() => x.status === 'connected');
  const before = got[x.id];
  await until(() => got[x.id] > before);
  await x.sendLine('hi');
  await x.remove();
  await y.remove();
  const frozen = { ...got };
  await sleep(60);
  assert.deepEqual(got, frozen, '빼면 더 이상 값이 오지 않음 (타이머 정리)');
  assert.equal(app.ble.count, 0);
});

test('serial (HC-06 / USB): reads lines, writes, unplug → lost', async () => {
  const enc = new TextEncoder();
  let push = null, endRead = null;
  const written = [];
  const port = {
    readable: null, writable: null, opened: 0,
    getInfo: () => ({ bluetoothServiceClassId: '00001101-0000-1000-8000-00805f9b34fb' }),
    async open({ baudRate }) {
      this.opened++; this.baud = baudRate;
      if (this.opened > 1) { const e = new Error('Failed to open serial port.'); e.name = 'NetworkError'; throw e; }
      const queue = [];
      let wake = null;
      push = (t) => { queue.push(enc.encode(t)); wake && wake(); };
      endRead = () => { queue.push(null); wake && wake(); };
      this.readable = { getReader: () => ({
        read: async () => { while (!queue.length) await new Promise((r) => (wake = r)); const v = queue.shift(); if (v === null) throw new Error('device lost'); return { value: v, done: false }; },
        cancel: async () => { queue.push(null); wake && wake(); }, releaseLock() {},
      }) };
      this.writable = { getWriter: () => ({ write: async (b) => written.push(Buffer.from(b).toString()), releaseLock() {} }) };
    },
    async close() { this.readable = null; this.writable = null; },
  };
  const serial = { requestPort: async () => port, addEventListener() {} };
  const { app } = sandbox({ navigator: { serial } });
  app.ble.configure({ retryDelays: [5, 5] });
  const lines = [];
  app.on('ble:data', (d) => lines.push(d.line));
  const h = await app.ble.add({ via: 'serial', baudRate: 115200 });
  assert.equal(port.baud, 115200);
  assert.match(h.label, /블루투스 시리얼/);
  push('10,20\n30,');
  push('40\n');
  await until(() => lines.length === 2);
  assert.deepEqual(lines, ['10,20', '30,40']);
  await h.sendLine('ON');
  assert.deepEqual(written, ['ON\n']);
  endRead();
  await until(() => h.status === 'lost');
  await h.remove();
});

test('연습 장치 종류: 실험에 맞는 값(거리·전압·식는 온도)과 직접 만든 값', async () => {
  const { app } = sandbox();
  const rows = {};
  app.on('ble:data', (d) => { (rows[d.id] = rows[d.id] || []).push(d.values); });
  const [dist] = app.ble.simulate(1, { kind: 'distance', interval: 5 });
  const [volt] = app.ble.simulate({ kind: 'voltage', interval: 5 });
  const [cool] = app.ble.simulate(1, { kind: 'cooling', interval: 5 });
  const [mine] = app.ble.simulate(1, { make: (t) => 'ph:' + (7 - t / 10).toFixed(2), interval: 5 });
  await until(() => [dist, volt, cool, mine].every((h) => (rows[h.id] || []).length >= 30));
  // 수레: 출발 뒤 거리 차이가 점점 커짐 (일정하게 빨라짐)
  const d = rows[dist.id].slice(0, 8).map((v) => v.dist);
  assert.ok(d[7] - d[6] > d[2] - d[1] + 1, JSON.stringify(d));
  // LED: 문턱 전압 아래에서는 전류 0, 위에서는 흐름
  const v = rows[volt.id].slice(0, 20);
  assert.equal(v[0].nm, 630);
  assert.ok(v.filter((x) => x.v < 1.6).every((x) => x.i < 0.1));
  assert.ok(v.some((x) => x.v > 2.2 && x.i > 5));
  // 식는 물: 계속 내려감
  const c = rows[cool.id].map((x) => x.temp);
  assert.ok(c[0] > 70 && c[29] < c[0] - 1);
  assert.ok(rows[mine.id][0].ph < 7 && rows[mine.id][0].ph > 6.8);
  // 목록의 연습 장치가 보낼 값 바꾸기
  assert.equal(app.ble.practice('nope'), 'basic');
  assert.equal(app.ble.practice('distance'), 'distance');
  const h = await app.ble.add({ via: 'fake', interval: 5 });
  await until(() => (rows[h.id] || []).length >= 2);
  assert.equal(typeof rows[h.id][0].dist, 'number');
  for (const x of app.ble.list()) await x.remove();
});
