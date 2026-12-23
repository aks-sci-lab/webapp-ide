// 초보 선생님 흐름 검증(2026-12-22)에서 찾은 "틀린 안내" 고장을 고친 것 (2차):
//  - 💻 구독 CLI 를 깔기만 하고 로그인하지 않았는데 🟢 로 보이던 것, 영어 오류가 그대로 나오던 것
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCliLogin, definiteLogin } from '../lib/cli-login.js';
import { looksLikeLoginError, cliLoginMessage } from '../lib/cli.js';
import { freePortPair } from './fixtures/free-port.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// ───────────── 💻 구독 CLI 로그인 상태 ─────────────
test('로그인 상태 기억: 분명할 때만 "안 됨", 모르면 막지 않는다', async () => {
  assert.equal(definiteLogin({ loggedIn: true }), true);
  assert.equal(definiteLogin({ loggedIn: false, sure: true }), false, '상태 명령이 분명히 "안 됨"이라고 답함');
  assert.equal(definiteLogin({ loggedIn: false, detail: '로그인 안 됨' }), null, '명령이 실패했거나 알 수 없는 로그인 방식 → 모름');
  assert.equal(definiteLogin(null), null);

  let t = 1000;
  let answer = { loggedIn: false, sure: true };
  let asked = 0;
  const note = createCliLogin({ check: async () => { asked++; return answer; }, now: () => t, staleMs: 4000, unknownMs: 60000 });
  assert.equal(note.known('claude'), null, '한 번도 안 봤으면 모름');
  assert.equal(await note.settle('claude'), false, '처음 물으면 확인한다');
  assert.equal(asked, 1);
  t += 1000;
  assert.equal(await note.settle('claude'), false);
  assert.equal(asked, 1, '방금 확인한 "안 됨"은 다시 묻지 않는다');
  answer = { loggedIn: true };
  t += 5000;
  assert.equal(await note.settle('claude'), true, '"안 됨"이 낡으면 다시 확인해, 방금 로그인한 것을 알아본다');
  assert.equal(asked, 2);
  t += 3600000;
  answer = { loggedIn: false, sure: true };
  assert.equal(await note.settle('claude'), true, '로그인 된 것은 호출이 실패할 때까지 믿는다 (상태 명령을 자꾸 띄우지 않음)');
  assert.equal(asked, 2);
  note.set('claude', false); // 진짜 AI 호출이 로그인 오류로 실패
  assert.equal(note.known('claude'), false);

  // 확인하지 못한 것(모름)은 한동안 다시 묻지 않고, 막지도 않는다
  answer = { loggedIn: false, detail: '로그인 안 됨' };
  assert.equal(await note.settle('gemini'), null);
  const before = asked;
  t += 10000;
  assert.equal(await note.settle('gemini'), null);
  assert.equal(asked, before, '"모름"은 1분 안에 다시 묻지 않는다');

  // 확인하는 사이에 진짜 호출이 성공했으면 그쪽을 믿는다
  let release;
  const slow = createCliLogin({ check: () => new Promise((r) => { release = () => r({ loggedIn: false, sure: true }); }), now: () => t });
  const p = slow.refresh('codex');
  await new Promise((r) => setImmediate(r)); // 상태 명령이 돌기 시작할 때까지
  t += 10;
  slow.set('codex', true);
  release();
  assert.equal(await p, true, '늦게 온 상태 답이 더 새로운 호출 결과를 덮지 않는다');

  // 상태 명령이 오래 걸려도 기다리는 시간은 정해져 있다
  const hang = createCliLogin({ check: () => new Promise(() => {}) });
  const t0 = Date.now();
  assert.equal(await hang.settle('claude', 60), null);
  assert.ok(Date.now() - t0 < 1000);
});

test('CLI 의 로그인 오류 글을 알아보고 쉬운 말로 바꾼다', () => {
  for (const t of ['Not logged in · Please run /login', 'Invalid API key · Please run /login', 'Authentication error · …', 'OAuth token has expired', 'Error: Not logged in. Run codex login', 'Please set an Auth method in your settings.json', 'API Error: 401 Unauthorized']) {
    assert.equal(looksLikeLoginError(t), true, t);
  }
  for (const t of ['Rate limit exceeded', 'Credit balance is too low', 'overloaded_error', 'spawn claude ENOENT', 'error 4010 occurred', '']) {
    assert.equal(looksLikeLoginError(t), false, t);
  }
  const msg = cliLoginMessage('claude');
  assert.match(msg, /^Claude Code에 로그인이 되어 있지 않아요/);
  assert.match(msg, /⚙️ 설정\(AI 연결\).*\[로그인\]/);
  assert.doesNotMatch(msg, /\(claude\)|login|auth/i, '화면 글에 명령 이름·영어가 없다');
  assert.match(cliLoginMessage('x', 'my-ai'), /my-ai/);
});

// ───────────── 서버로 이어서 ─────────────
async function waitForServer(baseUrl) {
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(`${baseUrl}/api/settings`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('시험용 서버가 켜지지 않았습니다');
}

test('서버: 구독 CLI 를 깔기만 하고 로그인하지 않았으면 "연결됨"이 아니고, 무엇을 누를지 알려 준다', { skip: process.platform === 'win32' && '가짜 CLI 를 sh 로 띄움' }, async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-novice2-'));
  const bin = path.join(tmp, 'bin');
  const loginDir = path.join(tmp, 'login');
  await fs.mkdir(bin, { recursive: true });
  await fs.mkdir(loginDir, { recursive: true });
  // 이 컴퓨터에 깔린 Claude Code 흉내 (test/fixtures/fake-ai-cli.js): 로그인은 loginDir 에 claude 파일이 있을 때만
  await fs.writeFile(path.join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(here, 'fixtures', 'fake-ai-cli.js')}" claude "$@"\n`, { mode: 0o755 });
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: tmp, USERPROFILE: tmp, FAKE_LOGIN_DIR: loginDir, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const raw = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
  };
  const call = async (method, p, body) => {
    const r = await raw(method, p, body);
    assert.equal(r.ok, true, `${method} ${p} (${r.status}): ${JSON.stringify(r.data).slice(0, 300)}`);
    return r.data;
  };
  try {
    await waitForServer(baseUrl);
    // ① 로그인하지 않고 저장: 저장은 되지만 "로그인 필요"라고 알려 준다 (예전에는 🟢 로컬 CLI (claude))
    const saved = await call('PUT', '/api/settings', { provider: 'cli', cliPreset: 'claude' });
    assert.equal(saved.aiStatus.ready, false);
    assert.equal(saved.aiStatus.need, 'login');
    assert.match(saved.aiStatus.hint, /Claude Code에 로그인이 되어 있지 않아요/);
    let q = await call('GET', '/api/quota');
    assert.deepEqual([q.aiStatus.ready, q.aiStatus.need], [false, 'login'], '위 막대도 연결됨이 아니다');
    const g = await call('GET', '/api/guide');
    assert.equal(g.aiReady, false, '길잡이도 만들기 전에 알려 준다');
    assert.match(g.aiHint, /\[로그인\]/);

    // ② 그래도 AI 를 부르면: 영어 원문 대신 쉬운 안내 + code
    await call('POST', '/api/projects', { name: '로그인 시험' });
    const r = await raw('POST', '/api/workflow/refine-workload', { workload: '우리 반 출석부를 만들어 줘' });
    assert.equal(r.ok, false);
    assert.equal(r.data.code, 'cli-login');
    assert.match(r.data.error, /Claude Code에 로그인이 되어 있지 않아요.*⚙️ 설정\(AI 연결\)/);
    assert.doesNotMatch(r.data.error, /Not logged in|Please run/);

    // ③ ⚙ 설정 창에서 로그인하면(창이 ② 로그인을 다시 확인) 바로 연결됨으로
    await fs.writeFile(path.join(loginDir, 'claude'), '');
    const st = await call('GET', '/api/ai-bridge');
    assert.equal(st.clis.find((c) => c.id === 'claude').loggedIn, true);
    q = await call('GET', '/api/quota');
    assert.equal(q.aiStatus.ready, true);
    assert.equal(q.aiStatus.need, undefined);
    assert.equal((await call('GET', '/api/guide')).aiReady, true);

    // ④ 쓰다가 로그인이 풀리면: 실패한 그 호출로 알아채고 다시 "로그인 필요"로
    await fs.rm(path.join(loginDir, 'claude'));
    const r2 = await raw('POST', '/api/workflow/refine-workload', { workload: '우리 반 출석부를 만들어 줘' });
    assert.equal(r2.data.code, 'cli-login');
    q = await call('GET', '/api/quota');
    assert.deepEqual([q.aiStatus.ready, q.aiStatus.need], [false, 'login']);
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
