// 🪟 창 지킴이 시험: 창 두 개로 서로 다른 프로젝트를 볼 때 한쪽의 저장이 다른 프로젝트를 덮어쓰지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { PROJECT_HEADER, PROJECT_SWITCHED, PROJECT_CHANGED, STOP_HEADER, STOP_ID_RE, newStopId, projectMismatch, encodeProjectName, decodeProjectName, createProjectGuard, installProjectGuard, guardNames } from '../public/project-guard.js';
import { Project } from '../lib/project.js';
import { freePortPair } from './fixtures/free-port.js';

const json = (body, { status = 200, project, switched = false } = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(project ? { [PROJECT_HEADER]: encodeProjectName(project) } : {}), ...(switched ? { [PROJECT_SWITCHED]: '1' } : {}) } });

test('projectMismatch: 다른 프로젝트를 보는 창의 요청만 돌려보낸다', () => {
  const base = { current: '출석부', method: 'PUT', path: '/api/layout' };
  assert.equal(projectMismatch({ ...base, header: '' }), null, '이름을 보내지 않은 요청은 예전처럼 받는다');
  assert.equal(projectMismatch({ ...base, header: encodeProjectName('출석부') }), null);
  assert.deepEqual(projectMismatch({ ...base, header: encodeProjectName('성적 계산') }), { yours: '성적 계산', current: '출석부' });
  assert.equal(projectMismatch({ ...base, header: '%E0%A4%A' }), null, '깨진 이름은 없는 것으로 본다');
  // 고르는 일 자체는 어느 창에서든 되어야 한다
  assert.equal(projectMismatch({ header: 'a', current: 'b', method: 'GET', path: '/api/projects' }), null);
  assert.equal(projectMismatch({ header: 'a', current: 'b', method: 'POST', path: '/api/projects/open' }), null);
  assert.equal(projectMismatch({ header: 'a', current: 'b', method: 'POST', path: '/api/log' }), null);
  // 멈춤 알리기는 지금 열린 프로젝트를 읽지도 고치지도 않으므로 어느 창에서 와도 받는다
  assert.equal(projectMismatch({ header: 'a', current: 'b', method: 'POST', path: '/api/stop' }), null);
  // 새 프로젝트를 만드는 일(만들기·HTML 가져오기)은 지금 열린 프로젝트를 건드리지 않으므로 받는다
  assert.equal(projectMismatch({ header: 'a', current: 'b', method: 'POST', path: '/api/projects' }), null);
  assert.equal(projectMismatch({ header: 'a', current: 'b', method: 'POST', path: '/api/import' }), null);
  // 지금 열린 프로젝트를 건드리는 일은 막는다
  for (const [method, p] of [['POST', '/api/projects/reset'], ['POST', '/api/projects/rename'], ['POST', '/api/projects/clone'], ['DELETE', '/api/projects/a'], ['GET', '/api/layout'], ['POST', '/api/regions/x/generate']]) {
    assert.ok(projectMismatch({ header: 'a', current: 'b', method, path: p }), `${method} ${p}`);
  }
  assert.equal(decodeProjectName(encodeProjectName('과학 실험_1-2')), '과학 실험_1-2');
});

test('createProjectGuard: 첫 응답에서 프로젝트를 배우고, 그 뒤 /api 요청에만 이름을 싣는다', async () => {
  const seen = [];
  const guard = createProjectGuard({
    fetch: async (url, init) => { seen.push({ url, header: new Headers(init?.headers || {}).get(PROJECT_HEADER) }); return json({ ok: true }, { project: '출석부' }); },
    ask: () => assert.fail('물어볼 일이 없어야 한다'),
    reload: () => assert.fail('새로 고칠 일이 없어야 한다'),
    origin: 'http://127.0.0.1:5180',
  });
  await guard.fetch('/api/layout');
  assert.equal(guard.project, '출석부');
  await guard.fetch('/api/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  await guard.fetch('http://127.0.0.1:5180/api/settings?x=1');
  await guard.fetch('/modules/index.js');
  await guard.fetch('https://example.com/api/other');
  assert.deepEqual(seen.map((s) => s.header), [null, encodeProjectName('출석부'), encodeProjectName('출석부'), null, null]);
});

test('createProjectGuard: 이 창이 직접 프로젝트를 바꾸면 새 이름으로 갈아탄다 (늦게 온 옛 응답에는 끌려가지 않는다)', async () => {
  const replies = [
    json({}, { project: 'alpha' }),
    json({ ok: true }, { project: 'beta', switched: true }),
    json({}, { project: 'alpha' }),
    json({ ok: true }, { project: 'gamma' }),
    json({ error: '가져오다가 오류' }, { status: 400, project: 'delta', switched: true }),
  ];
  const guard = createProjectGuard({ fetch: async () => replies.shift(), ask: () => 'reload', reload: () => {} });
  await guard.fetch('/api/layout');
  await guard.fetch('/api/projects/open', { method: 'POST', body: '{"name":"beta"}' });
  assert.equal(guard.project, 'beta');
  await guard.fetch('/api/regions/x'); // 바꾸기 전에 떠난 요청의 답이 늦게 와도
  assert.equal(guard.project, 'beta');
  await guard.fetch('/api/projects/reset', { method: 'POST' }); // 서버가 "바꿨다" 고 하지 않은 답에는 끌려가지 않는다
  assert.equal(guard.project, 'beta');
  await guard.fetch('/api/import', { method: 'POST', body: '{}' }); // 프로젝트를 바꾼 뒤에 오류가 나도 서버는 이미 바뀌었으므로 따라간다
  assert.equal(guard.project, 'delta');
});

test('createProjectGuard: 돌려보내진 요청은 한 번만 묻고, "다시 열고 계속하기" 면 프로젝트를 다시 열어 같은 요청을 다시 보낸다', async () => {
  let server = 'alpha';
  const calls = [];
  let asked = 0;
  const fakeFetch = async (url, init = {}) => {
    const header = decodeProjectName(new Headers(init.headers || {}).get(PROJECT_HEADER));
    calls.push(`${init.method || 'GET'} ${url}${header ? ` [${header}]` : ''}`);
    if (url === '/api/projects/open') { server = JSON.parse(init.body).name; return json({ ok: true }, { project: server }); }
    if (header && header !== server) return json({ error: '다른 프로젝트', code: PROJECT_CHANGED, current: server, yours: header }, { status: 409, project: server });
    return json({ saved: init.body || null }, { project: server });
  };
  let reloaded = 0;
  const guard = createProjectGuard({ fetch: fakeFetch, ask: async ({ mine, current }) => { asked++; assert.deepEqual({ mine, current }, { mine: 'alpha', current: 'beta' }); return 'reopen'; }, reload: () => { reloaded++; } });
  await guard.fetch('/api/layout');
  server = 'beta'; // 다른 창이 beta 를 열었다
  const [r1, r2] = await Promise.all([
    guard.fetch('/api/layout', { method: 'PUT', body: '{"n":1}' }),
    guard.fetch('/api/regions/aa', { method: 'PUT', body: '{"n":2}' }),
  ]);
  assert.equal(asked, 1, '팝업은 한 번만');
  assert.equal(reloaded, 0);
  assert.equal(server, 'alpha', '이 창의 프로젝트를 다시 열었다');
  assert.deepEqual([await r1.json(), await r2.json()], [{ saved: '{"n":1}' }, { saved: '{"n":2}' }]);
  assert.equal(guard.project, 'alpha');
  assert.ok(calls.includes('PUT /api/layout [alpha]') && calls.filter((c) => c === 'PUT /api/layout [alpha]').length === 2, '같은 요청을 한 번 더 보냈다');
});

test('createProjectGuard: "보러 가기" 면 새로 고치고, 창을 떠나며 보낸 저장(keepalive)은 묻지 않고 버려진 채로 둔다', async () => {
  const fakeFetch = async (url, init = {}) => {
    const header = decodeProjectName(new Headers(init.headers || {}).get(PROJECT_HEADER));
    if (header && header !== 'beta') return json({ error: 'x', code: PROJECT_CHANGED, current: 'beta', yours: header }, { status: 409, project: 'beta' });
    return json({}, { project: header ? 'beta' : 'alpha' });
  };
  let asked = 0;
  let reloaded = 0;
  const guard = createProjectGuard({ fetch: fakeFetch, ask: () => { asked++; return 'reload'; }, reload: () => { reloaded++; } });
  await guard.fetch('/api/layout');
  const kept = await guard.fetch('/api/project', { method: 'PUT', body: '{}', keepalive: true });
  assert.equal(kept.status, 409);
  assert.equal(asked, 0);
  const hang = guard.fetch('/api/layout', { method: 'PUT', body: '{}' });
  const first = await Promise.race([hang.then(() => 'answered'), new Promise((r) => setTimeout(() => r('waiting'), 80))]);
  assert.equal(first, 'waiting', '새로 고쳐질 때까지 화면에 오류를 내지 않는다');
  assert.equal(asked, 1);
  assert.equal(reloaded, 1);
  // 이 창이 직접 다른 프로젝트로 옮긴 뒤에, 옮기기 전에 떠난 요청이 늦게 돌려보내지면 묻지 않는다
  const late = [json({}, { project: 'alpha' }), json({ ok: true }, { project: 'beta', switched: true }), json({ error: 'x', code: PROJECT_CHANGED, current: 'beta', yours: 'alpha' }, { status: 409, project: 'beta' })];
  const guard3 = createProjectGuard({ fetch: async () => late.shift(), ask: () => assert.fail('묻지 않는다'), reload: () => assert.fail() });
  await guard3.fetch('/api/layout');
  await guard3.fetch('/api/projects/open', { method: 'POST', body: '{"name":"beta"}' });
  assert.equal((await guard3.fetch('/api/layout', { method: 'PUT', body: '{}' })).status, 409);
  assert.equal(guard3.project, 'beta');
  // 다른 이유의 409 는 그대로 돌려준다
  const guard2 = createProjectGuard({ fetch: async () => json({ error: '다른 409' }, { status: 409, project: 'alpha' }), ask: () => assert.fail('묻지 않는다'), reload: () => assert.fail() });
  assert.equal((await guard2.fetch('/api/x')).status, 409);
});

test('createProjectGuard: 멈춤 신호가 붙은 요청에 멈춤 이름표를 싣고, 멈춤을 누르면 서버에 한 번 알린다 (연결만 끊기면 알리지 않는다)', async () => {
  const seen = [];
  let n = 0;
  const guard = createProjectGuard({
    fetch: async (url, init) => {
      const h = new Headers(init?.headers || {});
      seen.push({ url, stop: h.get(STOP_HEADER), project: h.get(PROJECT_HEADER), body: init?.body, keepalive: init?.keepalive });
      return json({ ok: true }, { project: '출석부' });
    },
    ask: () => assert.fail('물어볼 일이 없어야 한다'),
    reload: () => assert.fail('새로 고칠 일이 없어야 한다'),
    newId: () => `stop-id-000${++n}`,
  });
  const ctrl = new AbortController();
  // 이 창의 프로젝트를 아직 몰라도 멈춤 이름표는 싣는다
  await guard.fetch('/api/workflow/distribute', { method: 'POST', signal: ctrl.signal });
  await guard.fetch('/api/regions/aa/generate', { method: 'POST', signal: ctrl.signal });
  await guard.fetch('/api/layout'); // 멈춤 신호가 없는 요청에는 싣지 않는다
  await guard.fetch('/modules/index.js', { signal: ctrl.signal }); // /api 가 아니면 건드리지 않는다
  assert.deepEqual(seen.map((x) => x.stop), ['stop-id-0001', 'stop-id-0001', null, null], '신호 하나에 이름표 하나');
  assert.equal(seen[1].project, encodeProjectName('출석부'), '프로젝트 이름도 함께 싣는다');
  assert.match(seen[0].stop, STOP_ID_RE);

  // 멈춤 단추 = 신호를 끈다 → 서버에 그 이름표를 한 번 알린다 (프로젝트 이름 없이, 창이 닫혀도 가게 keepalive)
  ctrl.abort();
  ctrl.abort();
  await new Promise((r) => setTimeout(r, 10));
  const told = seen.filter((x) => x.url === '/api/stop');
  assert.equal(told.length, 1);
  assert.deepEqual(JSON.parse(told[0].body), { id: 'stop-id-0001' });
  assert.equal(told[0].keepalive, true);
  assert.equal(told[0].project, null);

  // 이미 꺼진 신호로는 요청이 나가지 않으므로 이름표도 알림도 새로 만들지 않는다
  const before = seen.length;
  await guard.fetch('/api/layout', { signal: ctrl.signal });
  assert.equal(seen[before].stop, null);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(seen.filter((x) => x.url === '/api/stop').length, 1);

  // 다른 멈춤 신호는 다른 이름표 · 끄지 않으면(창 닫기·연결 끊김) 서버에 알리지 않는다
  const other = new AbortController();
  await guard.fetch('/api/regions/ab/generate', { method: 'POST', signal: other.signal });
  assert.equal(seen.at(-1).stop, 'stop-id-0002');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(seen.filter((x) => x.url === '/api/stop').length, 1);

  // 서버에 알리지 못해도(끊김) 화면 쪽에 오류를 던지지 않는다
  const quiet = createProjectGuard({ fetch: async (url) => { if (url === '/api/stop') throw new Error('끊김'); return json({}, { project: 'a' }); }, ask: () => 'reload', reload: () => {}, newId: () => 'stop-id-quiet' });
  const c3 = new AbortController();
  await quiet.fetch('/api/layout', { signal: c3.signal });
  c3.abort();
  await new Promise((r) => setTimeout(r, 10));
});

test('newStopId: 이름표는 서버가 받는 모양이고 매번 다르다 (http 로 연 다른 기기 화면에서도 만들 수 있게 getRandomValues 만 씀)', () => {
  const a = newStopId();
  const b = newStopId();
  assert.match(a, STOP_ID_RE);
  assert.notEqual(a, b);
  assert.equal(STOP_ID_RE.test('../x'), false);
  assert.equal(STOP_ID_RE.test('short'), false);
});

test('guardNames: 팝업에는 앱 제목을 보여 주고, 제목이 없으면 폴더 이름을, 두 제목이 같으면 폴더 이름을 붙여 가른다', () => {
  assert.deepEqual(guardNames({ mine: 'my-app', current: 'cooling', mineTitle: '진자의 주기 실험', currentTitle: '식는 물 온도 실험' }), { mine: '진자의 주기 실험', current: '식는 물 온도 실험' });
  assert.deepEqual(guardNames({ mine: 'my-app', current: 'cooling' }), { mine: 'my-app', current: 'cooling' });
  assert.deepEqual(guardNames({ mine: 'my-app', current: 'my-app-2', mineTitle: '진자', currentTitle: '진자' }), { mine: '진자 (my-app)', current: '진자 (my-app-2)' });
});

test('installProjectGuard: 브라우저 창이 없는 곳(node)에서는 아무것도 하지 않는다', () => {
  assert.equal(installProjectGuard(), null);
});

test('Project.enableSkills: 여러 칸을 한꺼번에 만들 때 켠 스킬이 서로 사라지지 않는다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-skills-'));
  try {
    const p = new Project(path.join(tmp, 'p'));
    await p.init({ name: 'p' });
    await p.writeSkills({ enabled: ['print'] });
    const ids = ['timer', 'qr', 'roster', 'groups', 'grades', 'sheets'];
    await Promise.all(ids.map((id) => p.enableSkills([id])));
    await Promise.all([p.enableSkills(['timer', 'timer']), p.enableSkills([])]);
    const { enabled } = await p.readSkills();
    assert.deepEqual([...enabled].sort(), ['print', ...ids].sort());
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

// ── 진짜 서버로: 창 두 개 ──
async function waitForServer(baseUrl) {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${baseUrl}/api/settings`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('시험용 서버가 켜지지 않았습니다');
}

test('서버: 다른 프로젝트를 보는 창의 저장은 들어가지 않고, 다시 열고 계속하면 제 프로젝트에 들어간다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-guard-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const abs = (u, init) => fetch(String(u).startsWith('/') ? baseUrl + u : u, init);
  const put = (body) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const region = (id) => ({ id, title: id, x: 0, y: 0, w: 12, h: 6 });
  const onDisk = async (name) => JSON.parse(await fs.readFile(path.join(tmp, 'projects', name, 'layout.json'), 'utf8'));
  try {
    await waitForServer(baseUrl);
    const answers = [];
    let reloads = 0;
    const tabA = createProjectGuard({ fetch: abs, ask: async (q) => { answers.push(q); return answers.length === 1 ? 'reload' : 'reopen'; }, reload: () => { reloads++; }, origin: baseUrl });
    const tabB = createProjectGuard({ fetch: abs, ask: () => assert.fail('둘째 창은 물을 일이 없다'), reload: () => assert.fail(), origin: baseUrl });

    // 첫 창: "과학 실험" 프로젝트를 만들고 칸 하나를 둔다 (한글·빈칸 이름도 머리글로 오간다)
    assert.equal((await tabA.fetch('/api/projects', post({ name: '과학 실험' }))).status, 200);
    assert.equal(tabA.project, '과학 실험');
    const layoutA = { ...(await (await tabA.fetch('/api/layout')).json()), regions: [region('aa')] };
    assert.equal((await tabA.fetch('/api/layout', put(layoutA))).status, 200);

    // 둘째 창: "beta" 를 만들어 연다 → 서버가 아는 프로젝트는 beta
    assert.equal((await tabB.fetch('/api/projects', post({ name: 'beta' }))).status, 200);
    assert.equal(tabB.project, 'beta');
    const layoutB = { ...(await (await tabB.fetch('/api/layout')).json()), name: '진자의 주기 실험', regions: [region('bb')] };
    assert.equal((await tabB.fetch('/api/layout', put(layoutB))).status, 200);

    // 첫 창이 (아직 "과학 실험" 을 보면서) 저장한다 → 예전에는 beta 의 배치가 바뀌고 bb 칸이 휴지통으로 갔다
    const raw = await abs('/api/layout', { ...put(layoutA), headers: { 'Content-Type': 'application/json', [PROJECT_HEADER]: encodeProjectName('과학 실험') } });
    assert.equal(raw.status, 409);
    const refused = await raw.json();
    assert.equal(refused.code, PROJECT_CHANGED);
    assert.equal(refused.current, 'beta');
    assert.match(refused.error, /저장하지 않았어요/);
    const pending = tabA.fetch('/api/layout', put(layoutA)); // 팝업에서 "보러 가기" → 새로 고침
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(reloads, 1);
    // 팝업은 폴더 이름("beta")이 아니라 선생님이 지은 앱 제목을 보여 준다
    assert.deepEqual(answers[0], { mine: '과학 실험', current: 'beta', mineTitle: '과학 실험', currentTitle: '진자의 주기 실험' });
    assert.equal(refused.currentTitle, '진자의 주기 실험');
    assert.match(refused.error, /"진자의 주기 실험" 프로젝트가 열려 있어서/);
    assert.deepEqual(guardNames(answers[0]), { mine: '과학 실험', current: '진자의 주기 실험' });
    assert.deepEqual((await onDisk('beta')).regions.map((r) => r.id), ['bb'], 'beta 의 배치는 그대로');
    assert.equal(await fs.readdir(path.join(tmp, 'projects', 'beta', '.trash')).catch(() => null), null, 'beta 의 칸이 휴지통으로 가지 않았다');
    void pending;

    // 이번에는 "다시 열고 계속하기" → 제 프로젝트를 다시 열고 같은 저장을 다시 보낸다
    const layoutA2 = { ...layoutA, regions: [region('aa'), { ...region('cc'), y: 6 }] };
    const again = await tabA.fetch('/api/layout', put(layoutA2));
    assert.equal(again.status, 200);
    assert.deepEqual((await onDisk('과학 실험')).regions.map((r) => r.id), ['aa', 'cc']);
    assert.deepEqual((await onDisk('beta')).regions.map((r) => r.id), ['bb']);
    assert.equal((await (await abs('/api/projects')).json()).current, '과학 실험');

    // 이제 둘째 창이 옛 창이 됐다: 초기화처럼 "지금 열린 프로젝트" 를 건드리는 일도 막힌다
    const reset = await abs('/api/projects/reset', { method: 'POST', headers: { [PROJECT_HEADER]: encodeProjectName('beta') } });
    assert.equal(reset.status, 409);
    assert.deepEqual((await onDisk('과학 실험')).regions.map((r) => r.id), ['aa', 'cc']);

    // 이름을 보내지 않는 요청(예전 화면·도구)은 예전처럼 받는다
    const plain = await abs('/api/layout');
    assert.equal(plain.status, 200);
    assert.equal(decodeProjectName(plain.headers.get(PROJECT_HEADER)), '과학 실험', '응답에는 지금 열린 프로젝트 이름이 실린다');
    // 다만 연수 중계 주소는 다른 컴퓨터가 부르는 곳이라 이 컴퓨터의 프로젝트 이름을 싣지 않는다
    const relay = await abs('/api/training/relay/status', post({ code: 'XXXX', name: '누구' }));
    assert.equal(relay.headers.get(PROJECT_HEADER), null);

    // 다른 프로젝트를 지워도 보고 있던 프로젝트는 그대로 열려 있다 (예전에는 목록의 첫 프로젝트로 바뀌었다)
    assert.equal((await tabA.fetch('/api/projects', post({ name: 'aaa-first' }))).status, 200);
    assert.equal((await tabA.fetch('/api/projects/open', post({ name: '과학 실험' }))).status, 200);
    const del = await tabA.fetch('/api/projects/beta', { method: 'DELETE' });
    assert.equal((await del.json()).current, '과학 실험');
    assert.equal(tabA.project, '과학 실험');
    // 열려 있던 프로젝트를 지우면 다른 것이 열리고, 이 창도 그 이름으로 갈아탄다
    const del2 = await tabA.fetch(`/api/projects/${encodeURIComponent('과학 실험')}`, { method: 'DELETE' });
    assert.equal((await del2.json()).current, 'aaa-first');
    assert.equal(tabA.project, 'aaa-first');

    // HTML 가져오기도 새 프로젝트를 연다: 가져온 창은 묻지 않고 그 프로젝트로 갈아탄다 (가져온 뒤의 저장이 막히지 않게)
    const html = '<!doctype html><html><head><title>t</title></head><body><main id="m"><h1>가져온 앱</h1></main></body></html>';
    const imported = await tabA.fetch('/api/import', post({ name: '가져온 앱', fileName: 't.html', html }));
    assert.equal(imported.status, 200);
    assert.equal(tabA.project, '가져온 앱');
    assert.equal((await tabA.fetch('/api/layout')).status, 200);

    // 옛 창(둘째 창은 아직 beta 를 보고 있다)에서 새 프로젝트를 만드는 일은 묻지 않고 된다: 열린 프로젝트를 건드리지 않으므로
    assert.equal(tabB.project, 'beta');
    assert.equal((await tabB.fetch('/api/projects', post({ name: 'gamma' }))).status, 200);
    assert.equal(tabB.project, 'gamma');
    assert.equal((await tabB.fetch('/api/layout')).status, 200);
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
