// 🎓 기간 한정 연수 모드 (lib/training.js): 날짜·비용·한도·끝나면 모두 지우기, 그리고 강사↔연수자 제작기 두 대를 실제로 띄워 보는 시험
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createTraining, phaseOf, kstDay, costUsd, maskPersonal, checkDates, modelFor } from '../lib/training.js';
import { APP_TEMPLATES } from '../public/templates.js';
import { freePortPair } from './fixtures/free-port.js';

const tmpFile = async () => path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'training-')), 'training.json');
const exists = (f) => fs.access(f).then(() => true, () => false);

test('날짜: 한국 시간으로 시작 전·연수 중·끝남', () => {
  const cfg = { start: '2027-01-19', end: '2027-01-22' };
  assert.equal(phaseOf(cfg, new Date('2027-01-18T14:59:00Z')), 'before'); // 1/18 23:59 KST
  assert.equal(phaseOf(cfg, new Date('2027-01-18T15:00:00Z')), 'active'); // 1/19 00:00 KST
  assert.equal(phaseOf(cfg, new Date('2027-01-22T14:59:00Z')), 'active'); // 1/22 23:59 KST
  assert.equal(phaseOf(cfg, new Date('2027-01-22T15:00:00Z')), 'ended'); // 1/23 00:00 KST
  assert.equal(phaseOf(null), 'none');
  assert.equal(kstDay(new Date('2027-01-18T20:00:00Z')), '2027-01-19');
  assert.throws(() => checkDates('2027-01-22', '2027-01-19', new Date('2027-01-01T00:00:00Z')), /앞이에요/);
  assert.throws(() => checkDates('2027-01-01', '2027-03-01', new Date('2027-01-01T00:00:00Z')), /31일/);
  assert.throws(() => checkDates('2026-01-01', '2026-01-02', new Date('2027-01-01T00:00:00Z')), /지났어요/);
});

test('모델·비용·개인정보 가리기', () => {
  assert.equal(modelFor('region'), 'claude-sonnet-5-5');
  assert.equal(modelFor('plan-review'), 'claude-opus-5-5');
  assert.equal(costUsd('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6 }), 12.1);
  assert.equal(maskPersonal('엄마 010-1234-5678, 주민 080101-3123456'), '엄마 010-****-****, 주민 080101-*******');
});

test('끝날이 지나면 training.json 을 통째로 지운다 (열쇠·이름·기록)', async () => {
  const file = await tmpFile();
  let now = new Date('2027-01-19T01:00:00Z');
  const t = createTraining({ file, now: () => now, generate: async function* () {} });
  await t.setup({ role: 'host', start: '2027-01-19', end: '2027-01-22', apiKey: 'sk-ant-secret' });
  assert.equal(t.view().phase, 'active');
  assert.equal(t.view().hasKey, true);
  assert.equal(JSON.stringify(t.view()).includes('sk-ant-secret'), false, '화면에는 열쇠를 보내지 않음');
  // 연수 중: 강사 자신이 Claude API 로 써도 같은 모델
  assert.equal(t.applySettings({ provider: 'claude', model: 'claude-haiku-5-5' }, 'region').model, 'claude-sonnet-5-5');
  // 구독 Claude Code CLI 도 연수 중에는 같은 모델 (Codex·Gemini CLI·직접 명령은 그대로)
  assert.equal(t.applySettings({ provider: 'cli', cliPreset: 'claude', cliModel: '' }, 'region').cliModel, 'claude-sonnet-5-5');
  assert.equal(t.applySettings({ provider: 'cli', cliPreset: 'codex', cliModel: '' }, 'region').cliModel, '');
  now = new Date('2027-01-22T15:00:01Z');
  assert.equal(await t.expireIfEnded(), true);
  assert.equal(await exists(file), false);
  assert.equal(t.view().phase, 'none');
  // 끝난 뒤에는 설정이 원래대로
  assert.deepEqual(t.applySettings({ provider: 'claude', model: 'claude-haiku-5-5' }, 'region'), { provider: 'claude', model: 'claude-haiku-5-5' });
  assert.deepEqual(t.applySettings({ provider: 'cli', cliPreset: 'claude', cliModel: '' }, 'region'), { provider: 'cli', cliPreset: 'claude', cliModel: '' }, '연수 밖에서는 CLI 기본 모델 그대로');
  // 다시 켤 때 이미 지난 날짜는 거절
  await assert.rejects(() => t.setup({ role: 'host', start: '2027-01-19', end: '2027-01-22' }), /지났어요/);
});

test('서버를 다시 켰을 때 이미 끝난 연수 파일은 읽자마자 지운다', async () => {
  const file = await tmpFile();
  await fs.writeFile(file, JSON.stringify({ role: 'host', start: '2027-01-19', end: '2027-01-22', apiKey: 'sk-ant-x', usage: { 김교사: { total: 1 } } }));
  const t = createTraining({ file, now: () => new Date('2027-02-01T00:00:00Z'), generate: async function* () {} });
  await t.load();
  assert.equal(await exists(file), false);
});

test('연수자 쪽: 강사 연결 뒤 AI 길이 강사 컴퓨터(또는 내 Claude 구독)로 고정된다', async () => {
  const file = await tmpFile();
  const fetchImpl = async () => new Response(JSON.stringify({ start: kstDay(), end: kstDay(new Date(Date.now() + 86400e3)), notice: '번호만 쓰세요', left: 3 }), { status: 200 });
  const t = createTraining({ file, fetchImpl, generate: async function* () {} });
  await t.setup({ role: 'trainee', hostUrl: 'http://192.168.0.10:5180/', code: 'abcd', name: '3번<b>' });
  const v = t.view();
  assert.equal(v.name, '3번b');
  assert.equal(v.hostUrl, 'http://192.168.0.10:5180');
  const s = t.applySettings({ provider: 'gemini', freeMode: { enabled: true } }, 'region');
  assert.equal(s.provider, 'training');
  assert.equal(s.model, 'claude-sonnet-5-5');
  await t.setup({ ai: 'cli' });
  const c = t.applySettings({ provider: 'gemini' }, 'plan-review');
  assert.equal(c.provider, 'cli');
  assert.equal(c.cliPreset, 'claude');
  assert.equal(c.cliModel, 'claude-opus-5-5');
  assert.match(c.cliArgs, /--effort medium/);
  const saved = await fs.readFile(file, 'utf8');
  assert.equal(/apiKey|sk-ant/.test(saved), false, '연수자 컴퓨터에는 열쇠가 없다');
});

// ── 제작기 두 대: 강사(--host) ↔ 연수자. 강사 쪽 Anthropic 은 가짜 서버 ──
const REGION_REPLY = ['머리글을 만들었어요.', '```html', '<h1 class="t">우리 반 실험</h1>', '```', '```css', ':scope { display:block; height:100%; }', '```', '```js', 'root.querySelector(".t").textContent = "우리 반 실험";', '```'].join('\n');

function startMockAnthropic() {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw || '{}');
    calls.push({ url: req.url, key: req.headers['x-api-key'], model: body.model, effort: body.output_config?.effort, prompt: JSON.stringify(body.messages) });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100000, output_tokens: 1 } } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: REGION_REPLY } });
    ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 30000 } }); // 0.2 + 0.3 = 0.5달러
    ev('message_stop', {});
    res.end();
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}`, calls })));
}

async function startIde(dir, port, extraArgs = [], extraEnv = {}) {
  const env = { ...process.env, PROJECTS_DIR: path.join(dir, 'projects'), LOGS_DIR: path.join(dir, 'logs'), SETTINGS_PATH: path.join(dir, 'settings.json'), TRAINING_PATH: path.join(dir, 'training.json'), ...extraEnv };
  delete env.ANTHROPIC_API_KEY;
  const child = spawn(process.execPath, ['server.js', '--port', String(port), ...extraArgs], { cwd: process.cwd(), env, stdio: 'pipe' });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(`${base}/api/settings`)).ok) return { child, base }; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw new Error('시험용 제작기가 켜지지 않았어요');
}
const call = async (base, method, p, body) => {
  const r = await fetch(`${base}${p}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  assert.equal(r.ok, true, `${method} ${p}: ${JSON.stringify(j)}`);
  return j;
};
const generateRegion = async (base, id) => {
  const r = await fetch(`${base}/api/regions/${id}/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ request: '제목을 크게', review: false }) });
  return (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
};

test('연수자 쪽 연결이 끊겨도 강사 컴퓨터는 그 호출을 끝까지 받아 쓴 양을 센다 (한도에서 빠지지 않게)', async () => {
  const file = await tmpFile();
  let started;
  const begun = new Promise((r) => { started = r; });
  let goOn;
  const wait = new Promise((r) => { goOn = r; });
  // 가짜 AI: 첫 글자를 보낸 뒤 기다렸다가 끝낸다 (그 사이에 연수자 쪽 연결이 끊긴다)
  const generate = async function* () {
    yield { type: 'delta', text: '가' };
    started();
    await wait;
    yield { type: 'final', text: '끝까지 받음', usage: { input_tokens: 200000, output_tokens: 20000 } };
  };
  const t = createTraining({ file, generate });
  await t.setup({ role: 'host', start: kstDay(), end: kstDay(new Date(Date.now() + 86400e3)), apiKey: 'sk-ant-secret' });
  const res = Object.assign(new EventEmitter(), {
    writableEnded: false,
    lines: [],
    setHeader() {},
    status() { return this; },
    json(o) { this.lines.push(o); this.writableEnded = true; },
    write(x) { this.lines.push(JSON.parse(x)); return true; },
    end() { this.writableEnded = true; },
  });
  const done = t.handleRelay({ body: { code: t.config.code, name: '3번', prompt: '제목을 크게', purpose: 'chat' } }, res);
  await begun;
  res.emit('close'); // 연수자가 멈췄거나 창을 닫음
  goOn();
  await done;
  const final = res.lines.find((l) => l.type === 'final');
  assert.ok(final, '끊긴 뒤에도 끝까지 받는다');
  assert.ok(final.left < t.config.dailyUsd, `쓴 양이 한도에서 빠져야 한다 (남은 ${final.left} / 하루 ${t.config.dailyUsd})`);
});

test('강사 제작기 ↔ 연수자 제작기: 열쇠는 강사에게만, 모델 고정, 같은 칸 고치기·하루 한도, 지우기', { timeout: 60000 }, async () => {
  const mock = await startMockAnthropic();
  const hostDir = await fs.mkdtemp(path.join(os.tmpdir(), 'training-host-'));
  const traineeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'training-trainee-'));
  // 빈 포트는 서버를 하나 띄운 뒤에 다시 찾는다 (먼저 띄운 강사 서버의 포트를 피하게)
  const host = await startIde(hostDir, await freePortPair(), ['--host', '127.0.0.1'], { ANTHROPIC_BASE_URL: mock.url });
  const trainee = await startIde(traineeDir, await freePortPair());
  try {
    const start = kstDay();
    const end = kstDay(new Date(Date.now() + 2 * 86400e3));
    const hv = await call(host.base, 'PUT', '/api/training', { role: 'host', start, end, apiKey: 'sk-ant-test-123', dailyUsd: 2, fixLimit: 1, notice: '학생 이름 대신 번호' });
    assert.equal(hv.phase, 'active');
    assert.equal(hv.hostMode, true);
    assert.match(hv.code, /^[0-9A-F]{8}$/);

    // 틀린 코드는 거절
    const bad = await fetch(`${trainee.base}/api/training`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'trainee', hostUrl: host.base, code: 'WRONG', name: '3번' }) });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /코드/);

    const tv = await call(trainee.base, 'PUT', '/api/training', { role: 'trainee', hostUrl: host.base, code: hv.code.toLowerCase(), name: '3번 김교사' });
    assert.equal(tv.phase, 'active');
    assert.equal(tv.notice, '학생 이름 대신 번호');
    assert.equal(tv.left, 2);

    // 연수자: 설정의 제공자는 그대로(gemini, 열쇠 없음)여도 AI 준비됨
    const tpl = APP_TEMPLATES.find((t) => t.id === 'dashboard');
    await call(trainee.base, 'POST', '/api/projects', { name: 'lab', template: { layout: tpl.layout, files: tpl.files } });
    const quota = await call(trainee.base, 'GET', '/api/quota');
    assert.equal(quota.aiStatus.ready, true);
    assert.match(quota.aiStatus.label, /연수/);

    // 같은 칸: 처음 만들기 + 고치기 1번까지
    for (let i = 0; i < 2; i++) {
      const evs = await generateRegion(trainee.base, 'header');
      assert.ok(evs.find((e) => e.type === 'done'), JSON.stringify(evs.filter((e) => e.type === 'error')));
    }
    assert.equal(mock.calls.length, 2);
    assert.ok(mock.calls.every((c) => c.key === 'sk-ant-test-123' && c.model === 'claude-sonnet-5-5' && c.effort === 'medium'));
    const third = await generateRegion(trainee.base, 'header');
    assert.match(third.find((e) => e.type === 'error')?.message || '', /강사에게 도움/);
    assert.equal(mock.calls.length, 2, '막힌 뒤에는 AI 를 부르지 않음');

    let st = await call(host.base, 'GET', '/api/training');
    assert.equal(st.trainees[0].name, '3번 김교사');
    assert.equal(st.trainees[0].todayUsd, 1);
    assert.equal(st.trainees[0].stuck.length, 1);
    st = await call(host.base, 'POST', '/api/training/reset-fixes', { name: '3번 김교사' });
    assert.equal(st.trainees[0].stuck.length, 0);

    // 하루 한도 2달러: 두 번 더 쓰면 다 씀 → 다음은 막힘
    for (let i = 0; i < 2; i++) assert.ok((await generateRegion(trainee.base, 'main')).find((e) => e.type === 'done'));
    const over = await generateRegion(trainee.base, 'main');
    assert.match(over.find((e) => e.type === 'error')?.message || '', /오늘 쓸 수 있는/);
    assert.equal(mock.calls.length, 4);

    // 열쇠는 강사 쪽 training.json 에만 (연수자 파일·설정·로그·내보낸 HTML 어디에도 없음)
    const grepKey = async (dir, needle = 'sk-ant-test-123') => {
      const hits = [];
      const walk = async (d) => {
        for (const e of await fs.readdir(d, { withFileTypes: true })) {
          const f = path.join(d, e.name);
          if (e.isDirectory()) await walk(f);
          else if ((await fs.readFile(f, 'utf8').catch(() => '')).includes(needle)) hits.push(path.relative(dir, f));
        }
      };
      await walk(dir);
      return hits;
    };
    assert.deepEqual(await grepKey(traineeDir), []);
    const exported = await (await fetch(`${trainee.base}/api/export/download`)).text();
    assert.equal(exported.includes('sk-ant-test-123'), false);
    assert.deepEqual(await grepKey(hostDir), ['training.json']);
    // 강사 로그에는 연수자 글이 남지 않음
    assert.deepEqual(await grepKey(hostDir, '제목을 크게'), []);
    assert.ok((await grepKey(traineeDir, '제목을 크게')).length > 0, '연수자 자기 기록에는 남음');

    // 지금 끝내고 모두 지우기
    await call(host.base, 'DELETE', '/api/training');
    assert.equal(await exists(path.join(hostDir, 'training.json')), false);
    const gone = await generateRegion(trainee.base, 'header');
    assert.match(gone.find((e) => e.type === 'error')?.message || '', /연수를 열지 않았어요/);
    await call(trainee.base, 'DELETE', '/api/training');
    assert.equal(await exists(path.join(traineeDir, 'training.json')), false);
    assert.equal((await call(trainee.base, 'GET', '/api/quota')).aiStatus.label.includes('연수'), false);
  } finally {
    host.child.kill();
    trainee.child.kill();
    mock.server.close();
  }
});
