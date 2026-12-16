// 배포용 잠그기·풀기와 내려받기 페이지 만들기 시험 (installer/page/unlock.js, installer/make-page.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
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

// 🆕 release.json 은 이미 깔린 제작기와의 약속 (lib/updater.js 가 이 모양을 읽는다)
test('make-page 의 release.json 을 설치한 제작기가 자기 종류의 새 판으로 알아본다', async () => {
  const { pickUpdate } = await import('../lib/updater.js');
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'relpage-upd-'));
  const tag = 'v0.1.0-20261216-0900';
  const tBytes = Buffer.alloc(1_200_000, 1); tBytes.write('MZ');
  const dBytes = Buffer.alloc(1_100_000, 2); dBytes.write('MZ');
  const tExe = path.join(dir, `WebappIDE-training-${tag}.exe`); const dExe = path.join(dir, '웹앱제작기-배포용.exe');
  await fs.writeFile(tExe, tBytes); await fs.writeFile(dExe, dBytes);
  const out = path.join(dir, 'site');
  const root = fileURLToPath(new URL('..', import.meta.url));
  execFileSync(process.execPath, ['installer/make-page.mjs', out], {
    env: {
      ...process.env, RELEASE_VERSION: tag,
      TRAINING_EXE: tExe, TRAINING_URL: `https://github.com/aks-sci-lab/webapp-ide/releases/download/${tag}/WebappIDE-training-${tag}.exe`, TRAINING_SRC: root,
      DIST_EXE: dExe, DIST_PASSWORD: 'correct-horse-battery', DIST_SRC: root,
    },
  });
  const info = JSON.parse(await fs.readFile(path.join(out, 'release.json'), 'utf8'));
  assert.equal(info.update, 1);
  for (const [ch, bytes] of [['training', tBytes], ['dist', dBytes]]) {
    assert.equal(info[ch].tag, tag);
    assert.equal(info[ch].sha256, sha(bytes), `${ch}: 검사값은 잠그기 전 설치 파일의 것`);
    assert.equal(info[ch].size, bytes.length);
    if (info[ch].commit) { assert.match(info[ch].commit, /^[0-9a-f]{40}$/); assert.ok(Array.isArray(info[ch].notes) && info[ch].notes.length > 0); }
  }
  const page = 'https://aks-sci-lab.github.io/webapp-ide/release.json';
  const old = { tag: 'v0.1.0-20261210-1129', commit: 'c22b499', commitDate: '2026-12-10T02:29:00Z' };
  const t = pickUpdate({ ...old, channel: 'training' }, info, page);
  assert.equal(t?.tag, tag);
  assert.equal(t.url, info.training.url);
  assert.equal(t.locked, false);
  const d = pickUpdate({ ...old, channel: 'dist' }, info, page);
  assert.equal(d?.url, 'https://aks-sci-lab.github.io/webapp-ide/dist.locked');
  assert.equal(d.locked, true);
  assert.equal(d.sha256, sha(dBytes));
  // 같은 코드로 다시 만든 판은 새 판이 아니다
  if (info.training.commit) assert.equal(pickUpdate({ tag: 'v0.1.0-20261215-0000', channel: 'training', commit: info.training.commit.slice(0, 7) }, info, page), null);
});
