// 배포용 잠그기·풀기와 내려받기 페이지 만들기 시험 (installer/page/unlock.js, installer/make-page.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { lock, unlock } from '../installer/page/unlock.js';

test('맞는 암호로만 풀리고, 잠근 파일 안에 원래 내용·암호가 보이지 않는다', async () => {
  const plain = new TextEncoder().encode('MZ 설치 파일 흉내 '.repeat(500));
  const pw = '연수끝-2027-abcdEFGH';
  const locked = await lock(plain, pw, { iterations: 1000 });
  assert.deepEqual(await unlock(locked, pw), plain);
  await assert.rejects(unlock(locked, pw + 'x'), /암호가 맞지 않아요/);
  await assert.rejects(unlock(new Uint8Array(100), pw), /모양이 아니에요/);
  // 원래 내용의 앞 12바이트('MZ 설치 …')가 그대로 보이면 안 된다.
  // (두 글자 'MZ' 만 찾으면 무작위로 잠긴 12,000바이트 안에 우연히 나올 수 있어서 6번에 1번쯤 시험이 실패했다)
  assert.ok(!Buffer.from(locked).includes(Buffer.from(plain.subarray(0, 12))) && !Buffer.from(locked).includes(Buffer.from(pw)));
  // 같은 내용도 잠글 때마다 다르게 (salt·iv 무작위)
  assert.notDeepEqual(await lock(plain, pw, { iterations: 1000 }), locked);
});

test('make-page: 연수용은 주소만, 배포용은 잠근 파일만 페이지에 올라간다', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'relpage-'));
  const tExe = path.join(dir, '웹앱제작기-연수용.exe'); const dExe = path.join(dir, '웹앱제작기-배포용.exe');
  await fs.writeFile(tExe, 'training'); await fs.writeFile(dExe, 'distribution-build-bytes');
  const out = path.join(dir, 'site');
  const env = { ...process.env, RELEASE_VERSION: 'v0.0.0-test', TRAINING_EXE: tExe, TRAINING_URL: 'https://example.invalid/t.exe', DIST_EXE: dExe, DIST_PASSWORD: 'correct-horse-battery' };
  execFileSync(process.execPath, ['installer/make-page.mjs', out], { env });
  const files = (await fs.readdir(out)).sort();
  assert.deepEqual(files, ['.nojekyll', 'dist.locked', 'index.html', 'release.json', 'unlock.js']);
  const info = JSON.parse(await fs.readFile(path.join(out, 'release.json'), 'utf8'));
  assert.equal(info.training.url, 'https://example.invalid/t.exe');
  assert.equal(info.dist.name, '웹앱제작기-배포용.exe');
  const all = (await Promise.all(files.map((f) => fs.readFile(path.join(out, f))))).map((b) => b.toString('latin1')).join('');
  assert.ok(!all.includes('correct-horse-battery') && !all.includes('distribution-build-bytes'));
  assert.equal(Buffer.from(await unlock(await fs.readFile(path.join(out, 'dist.locked')), 'correct-horse-battery')).toString(), 'distribution-build-bytes');
  // 짧은 암호는 거절
  assert.throws(() => execFileSync(process.execPath, ['installer/make-page.mjs', out + '2'], { env: { ...env, DIST_PASSWORD: 'short' }, stdio: 'pipe' }));
});
