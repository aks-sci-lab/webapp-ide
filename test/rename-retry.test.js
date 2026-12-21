// Windows 에서 파일 바꾸기가 잠깐 막혀도(EPERM) 만들기가 멈추지 않게 (2026-12-21 심박 실험 앱 시뮬: 다듬기 중 layout.json)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { renameWithRetry } from '../lib/rename-retry.js';

const busy = (code, times) => {
  let n = 0;
  const calls = [];
  return { calls, rename: async (a, b) => { calls.push([a, b]); if (n++ < times) throw Object.assign(new Error(code), { code }); } };
};

test('rename-retry: Windows busy errors are retried, then the rename goes through', async () => {
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    const r = busy(code, 2);
    await renameWithRetry('a.tmp', 'a', { platform: 'win32', rename: r.rename, waits: [1, 1, 1] });
    assert.equal(r.calls.length, 3, code);
  }
});

test('rename-retry: gives up after the waits, other errors and other systems fail at once', async () => {
  const r = busy('EPERM', 99);
  await assert.rejects(renameWithRetry('a.tmp', 'a', { platform: 'win32', rename: r.rename, waits: [1, 1] }), /EPERM/);
  assert.equal(r.calls.length, 3);
  const other = busy('ENOENT', 1);
  await assert.rejects(renameWithRetry('a.tmp', 'a', { platform: 'win32', rename: other.rename, waits: [1] }), /ENOENT/);
  assert.equal(other.calls.length, 1);
  const linux = busy('EPERM', 1);
  await assert.rejects(renameWithRetry('a.tmp', 'a', { platform: 'linux', rename: linux.rename, waits: [1] }), /EPERM/);
  assert.equal(linux.calls.length, 1);
});

test('rename-retry: real files are replaced', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rr-'));
  const to = path.join(dir, 'layout.json');
  await fs.writeFile(to, '{"v":1}');
  await fs.writeFile(to + '.tmp', '{"v":2}');
  await renameWithRetry(to + '.tmp', to);
  assert.equal(await fs.readFile(to, 'utf8'), '{"v":2}');
  await fs.rm(dir, { recursive: true, force: true });
});
