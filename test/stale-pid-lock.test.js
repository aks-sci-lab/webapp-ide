// 잠금 파일(.webapp-ide-<포트>.pid)에 남은 번호가 다른 프로그램의 것이면 제작기가 켜지는지,
// 진짜 제작기가 떠 있으면 예전처럼 두 번째는 켜지지 않는지
// (앱 5개 시뮬 2026-12-18 운영 메모: 컴퓨터가 갑자기 꺼졌다 켜진 뒤 그 번호를 다른 프로그램이 쓰고 있으면
//  "이미 웹앱제작기가 실행 중입니다"로 켜지지 않아 잠금 파일을 손으로 지워야 했음)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

import { freePortPair } from './fixtures/free-port.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function start(port, tmp) {
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: root,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  return { child, exited, text: () => out };
}
const up = async (port) => {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/api/settings`)).ok) return true; } catch {}
    await sleep(150);
  }
  return false;
};

test('잠금 파일의 번호가 살아 있는 다른 프로그램이어도(포트에서 답하는 제작기가 없으면) 켜지고, 진짜 제작기가 있으면 두 번째는 켜지지 않는다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-lock-'));
  const port = await freePortPair();
  const lock = path.join(root, `.webapp-ide-${port}.pid`);
  // 살아 있지만 제작기가 아닌 프로그램: 이 시험을 돌리는 node 자신
  await fs.writeFile(lock, String(process.pid), 'utf8');
  const a = start(port, tmp);
  let b = null;
  try {
    assert.equal(await up(port), true, `남은 잠금 때문에 켜지지 않았어요:\n${a.text()}`);
    assert.match(a.text(), /남은 잠금으로 보고 이어서 켭니다/);
    assert.equal((await fs.readFile(lock, 'utf8')).trim(), String(a.child.pid), '잠금 파일은 새로 켠 제작기의 번호로');

    // 같은 포트로 하나 더: 예전처럼 켜지지 않고, 먼저 켠 제작기의 잠금 파일은 그대로
    b = start(port, path.join(tmp, 'second'));
    assert.equal(await b.exited, 1);
    assert.match(b.text(), /이미 웹앱제작기가 실행 중입니다/);
    assert.equal((await fs.readFile(lock, 'utf8')).trim(), String(a.child.pid), '두 번째가 끝나면서 첫 번째의 잠금 파일을 지우지 않음');
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/settings`)).ok, true, '첫 번째는 계속 돈다');
  } finally {
    a.child.kill();
    b?.child.kill();
    await a.exited;
    await fs.rm(lock, { force: true }).catch(() => {});
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});

test('남은 잠금을 이어받았지만 끝내 켜지 못하면(미리보기 포트가 쓰이는 중) 잠금 파일을 지우지 않고 그 전 번호로 되돌려 놓는다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-lock-'));
  const port = await freePortPair();
  const lock = path.join(root, `.webapp-ide-${port}.pid`);
  // 미리보기 포트(제작기 포트 + 1)를 다른 프로그램이 쓰는 중
  const squatter = net.createServer();
  await new Promise((r) => squatter.listen(port + 1, '127.0.0.1', r));
  await fs.writeFile(lock, String(process.pid), 'utf8');
  const b = start(port, tmp);
  try {
    assert.equal(await b.exited, 1, b.text());
    assert.match(b.text(), /남은 잠금으로 보고 이어서 켭니다/);
    assert.match(b.text(), /미리보기 포트/);
    assert.equal((await fs.readFile(lock, 'utf8').catch(() => '(지워짐)')).trim(), String(process.pid), '먼저 있던 번호로 되돌려 놓음');
  } finally {
    b.child.kill();
    await new Promise((r) => squatter.close(r));
    await fs.rm(lock, { force: true }).catch(() => {});
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
