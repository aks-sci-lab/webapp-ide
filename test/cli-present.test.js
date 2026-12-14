// 💻 구독 CLI 가 "연결됨" 인지: 고르기만 하고 설치하지 않은 CLI 를 연결된 것으로 보지 않는지,
// 프로그램이 없을 때 무엇을 누르면 되는지 쉬운 말로 알려 주는지 (AI 는 제작기를 받은 사람이 저마다 연결한다)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { freePortPair } from './fixtures/free-port.js';

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `cli-present-${name}-`));
// 이 시험이 진짜로 깔린 CLI 를 부르는 일이 없게: 제작기 전용 설치 폴더를 빈 임시 폴더로 돌려 둔다 (lib 를 읽기 전에)
const TOOLS = tmp('tools');
process.env.WEBAPP_IDE_CLI_DIR = TOOLS;
const { findOnPath, cliPresent, generate } = await import('../lib/cli.js');

const touch = (file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '#!/bin/sh\n', { mode: 0o755 }); return file; };

test('findOnPath: PATH 의 폴더에서 프로그램 파일을 찾는다 (윈도우는 .cmd·.exe 같은 꼬리까지)', () => {
  const a = tmp('a');
  const b = tmp('b');
  touch(path.join(b, 'my-ai'));
  assert.equal(findOnPath('my-ai', { env: { PATH: `${a}:${b}` }, platform: 'linux' }), path.join(b, 'my-ai'));
  assert.equal(findOnPath('my-ai', { env: { PATH: a }, platform: 'linux' }), null);
  assert.equal(findOnPath('', { env: { PATH: b }, platform: 'linux' }), null);
  assert.equal(findOnPath('my-ai', { env: {}, platform: 'linux' }), null, 'PATH 가 없어도 오류 없이 없다고 답한다');
  fs.mkdirSync(path.join(a, 'folder-ai'));
  assert.equal(findOnPath('folder-ai', { env: { PATH: a }, platform: 'linux' }), null, '폴더는 프로그램이 아니다');
  // 경로를 직접 적은 명령
  assert.equal(findOnPath(path.join(b, 'my-ai'), { env: {}, platform: 'linux' }), path.join(b, 'my-ai'));
  assert.equal(findOnPath(path.join(b, 'none'), { env: {}, platform: 'linux' }), null);
  // 윈도우: ; 로 나눈 PATH(Path), 따옴표로 감싼 폴더, PATHEXT 꼬리
  touch(path.join(a, 'win-ai.CMD'));
  assert.equal(findOnPath('win-ai', { env: { Path: `"${a}";${b}`, PATHEXT: '.COM;.EXE;.BAT;.CMD' }, platform: 'win32', cwd: b }), path.join(a, 'win-ai.CMD'));
  assert.equal(findOnPath('win-ai', { env: { PATH: a }, platform: 'linux' }), null, '리눅스에서는 꼬리를 붙여 찾지 않는다');
});

test('cliPresent: 고르기만 한 CLI 는 없는 것, 제작기 폴더에 깔면 바로 있는 것', () => {
  const empty = tmp('empty');
  const env = { PATH: empty };
  const dir = tmp('dir');
  assert.equal(cliPresent({ preset: 'codex' }, { env, platform: 'linux', dir, keepMs: 0 }), false, '설치 전');
  assert.equal(cliPresent({ preset: 'custom' }, { env, platform: 'linux', dir, keepMs: 0 }), false, '명령을 적지 않은 커스텀');
  assert.equal(cliPresent({ preset: 'no-such-preset' }, { env, platform: 'linux', dir, keepMs: 0 }), false);
  // ⚙ 설정의 [설치] 가 까는 자리 (lib/cli-setup.js localEntry 가 읽는 모양)
  const root = path.join(dir, 'node_modules', '@openai', 'codex');
  fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: '@openai/codex', version: '1.0.0', bin: { codex: 'bin/codex.js' } }));
  fs.writeFileSync(path.join(root, 'bin', 'codex.js'), '');
  assert.equal(cliPresent({ preset: 'codex' }, { env, platform: 'linux', dir }), true, '깔자마자 (기억해 둔 "없음" 에 막히지 않고)');
  assert.equal(cliPresent({ preset: 'claude' }, { env, platform: 'linux', dir, keepMs: 0 }), false, '다른 CLI 는 여전히 없다');
  // 컴퓨터에 이미 깔린 것(PATH)
  const bin = tmp('bin');
  touch(path.join(bin, 'claude'));
  assert.equal(cliPresent({ preset: 'claude' }, { env: { PATH: bin }, platform: 'linux', dir, keepMs: 0 }), true);
  // 직접 적은 명령
  assert.equal(cliPresent({ preset: 'custom', command: process.execPath }, { env, platform: 'linux', dir, keepMs: 0 }), true);
  assert.equal(cliPresent({ preset: 'codex', command: path.join(empty, 'nope') }, { env, platform: 'linux', dir, keepMs: 0 }), false, '적어 둔 명령이 없으면 프리셋이 깔려 있어도 없는 것 (실제로 그 명령을 부르므로)');
});

test('CLI 제공자: 프로그램이 없으면 무엇을 누르면 되는지 쉬운 말로 알린다', async () => {
  const none = path.join(tmp('none'), 'no-such-ai');
  const ask = async (opts) => { try { for await (const _ of generate({ prompt: '안녕', system: '', timeoutMs: 5000, ...opts })) { /* 흘려보냄 */ } return ''; } catch (e) { return e.message; } };
  const m1 = await ask({ preset: 'codex', invocation: { command: none, args: [], ownCommand: false } });
  assert.match(m1, /아직 설치되어 있지 않아요/);
  assert.match(m1, /AI 연결/, '길잡이가 "⚙️ AI 연결하기" 단추를 보여 주는 낱말이 들어 있다');
  assert.match(m1, /\[설치\]/);
  assert.doesNotMatch(m1, /ENOENT|spawn/);
  const m2 = await ask({ preset: 'agy', invocation: { command: none, args: [], ownCommand: false } });
  assert.match(m2, /찾지 못했어요/);
  assert.doesNotMatch(m2, /\[설치\] 를 누른/, '설치 단추가 없는 CLI 에는 누르라고 하지 않는다');
  const m3 = await ask({ preset: 'custom', command: none });
  assert.match(m3, /적어 둔 AI 프로그램/);
  assert.match(m3, /고급 칸/);
});

test('서버: 구독 CLI 를 고르기만 하면 "AI 연결 필요", 프로그램이 있으면 연결됨', async () => {
  const dir = tmp('server');
  const port = await freePortPair();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    // PATH 를 빈 폴더로: 이 컴퓨터에 진짜 CLI 가 깔려 있어도 시험 결과가 달라지지 않게
    env: { ...process.env, PATH: tmp('path'), Path: '', WEBAPP_IDE_CLI_DIR: tmp('server-tools'), PROJECTS_DIR: path.join(dir, 'projects'), LOGS_DIR: path.join(dir, 'logs'), SETTINGS_PATH: path.join(dir, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  };
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/api/projects`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
    assert.equal((await call('GET', '/api/quota')).aiStatus.ready, false, '처음에는 아무 AI 도 연결되어 있지 않다');
    await call('PUT', '/api/settings', { provider: 'cli', cliPreset: 'codex' });
    const q1 = await call('GET', '/api/quota');
    assert.equal(q1.aiStatus.ready, false, '고르기만 하고 설치하지 않았다');
    assert.equal((await call('GET', '/api/settings')).hasKey, false);
    assert.equal((await call('GET', '/api/guide')).aiReady, false, '길잡이도 만들기 전에 알려 줄 수 있다');
    await call('PUT', '/api/settings', { provider: 'cli', cliPreset: 'custom', cliCommand: process.execPath });
    assert.equal((await call('GET', '/api/quota')).aiStatus.ready, true);
    assert.equal((await call('GET', '/api/guide')).aiReady, true);
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
