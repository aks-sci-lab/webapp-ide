import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { apiRequestAllowed } from '../lib/access.js';
import { isOwnElectronPackage } from '../lib/electron-export.js';
import { scriptJson } from '../lib/build.js';
import { freePortPair } from './fixtures/free-port.js';

test('access: /api 는 같은 출처 요청과 브라우저가 아닌 프로그램만 받는다', () => {
  const own = 'http://localhost:5180';
  assert.equal(apiRequestAllowed({ origin: own, fetchSite: 'same-origin', own }), true);
  assert.equal(apiRequestAllowed({ own }), true); // 테스트 스크립트·curl
  assert.equal(apiRequestAllowed({ fetchSite: 'none', own }), true); // 주소창에 직접 입력
  assert.equal(apiRequestAllowed({ origin: 'https://evil.example', fetchSite: 'cross-site', own }), false);
  assert.equal(apiRequestAllowed({ origin: 'http://localhost:5181', fetchSite: 'same-site', own }), false); // 미리보기 포트
  assert.equal(apiRequestAllowed({ origin: 'null', own }), false); // sandbox·file://
  assert.equal(apiRequestAllowed({ fetchSite: 'cross-site', own }), false);
});

test('electron: 웹앱제작기가 만든 package.json 이 아니면 EXE 빌드(npm install)를 하지 않는다', () => {
  const ours = { author: '웹앱제작기', main: 'main.cjs', scripts: { start: 'electron .', 'build:win': 'x' }, devDependencies: { electron: '^33', 'electron-builder': '^25' } };
  assert.equal(isOwnElectronPackage(ours), true);
  assert.equal(isOwnElectronPackage({ ...ours, scripts: { ...ours.scripts, postinstall: 'calc' } }), false);
  assert.equal(isOwnElectronPackage({ ...ours, dependencies: { evil: '1' } }), false);
  assert.equal(isOwnElectronPackage({ name: 'other' }), false);
  assert.equal(isOwnElectronPackage(null), false);
});

test('build: script 안에 넣는 JSON 은 </script> 로 태그를 닫지 못한다', () => {
  const out = scriptJson([{ title: '</script><script>alert(1)</script>' }]);
  assert.ok(!out.includes('</'));
  assert.deepEqual(JSON.parse(out), [{ title: '</script><script>alert(1)</script>' }]);
});

function request(port, p, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      let data = '';
      res.on('data', (d) => (data += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function startServer(extraArgs = [], extraEnv = {}) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-sec-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port), ...extraArgs], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json'), ...extraEnv },
    stdio: 'pipe',
  });
  for (let i = 0; i < 200; i++) {
    try {
      const r = await request(port, '/api/settings');
      if (r.status === 200) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  return { port, child, tmp };
}

test('server: 다른 사이트·미리보기에서 온 요청은 막고, 미리보기는 다른 포트에서만 연다', async () => {
  const { port, child, tmp } = await startServer();
  try {
    const evil = await request(port, '/api/projects/reset', { method: 'POST', headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'text/plain' }, body: 'x' });
    assert.equal(evil.status, 403);
    const fromPreview = await request(port, '/api/snapshots', { method: 'POST', headers: { Origin: `http://localhost:${port + 1}`, 'Sec-Fetch-Site': 'same-site' } });
    assert.equal(fromPreview.status, 403);
    const own = await request(port, '/api/snapshots', { method: 'POST', headers: { Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(own.status, 200);

    const settings = JSON.parse((await request(port, '/api/settings')).body);
    assert.equal(settings.previewPort, port + 1);

    const redirect = await request(port, '/preview?screen=a');
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.location, `http://127.0.0.1:${port + 1}/preview?screen=a`);

    const preview = await request(port + 1, '/preview');
    assert.equal(preview.status, 200);
    assert.match(preview.body, /ide-run-result/);
    const noApi = await request(port + 1, '/api/settings');
    assert.equal(noApi.status, 404);
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});

test('server: --host 모드는 접속 코드가 있어야 한다', async () => {
  const { port, child, tmp } = await startServer(['--host', '127.0.0.1'], { IDE_ACCESS_CODE: 'test-code-123' });
  try {
    // 다른 기기(또는 DNS 리바인딩)처럼 Host 가 이 컴퓨터 이름이 아닌 요청
    const denied = await request(port, '/api/settings', { headers: { Host: `192.168.0.10:${port}` } });
    assert.equal(denied.status, 401);
    const wrong = await request(port, '/?access=nope', { headers: { Host: `192.168.0.10:${port}` } });
    assert.equal(wrong.status, 401);
    const login = await request(port, '/?access=test-code-123', { headers: { Host: `192.168.0.10:${port}` } });
    assert.equal(login.status, 302);
    const cookie = String(login.headers['set-cookie']).split(';')[0];
    const ok = await request(port, '/api/settings', { headers: { Host: `192.168.0.10:${port}`, Cookie: cookie } });
    assert.equal(ok.status, 200);
    const previewDenied = await request(port + 1, '/preview', { headers: { Host: `192.168.0.10:${port + 1}` } });
    assert.equal(previewDenied.status, 401);
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
