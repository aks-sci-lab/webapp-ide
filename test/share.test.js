// 📲 학생에게 나눠 주기: 가짜 Netlify·GitHub 서버로 올리기·다시 올리기·비밀 열쇠 막기·확인 없이 올리기 막기
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { shareSlug, shareSafety, normalizeManualUrl, zipOne, crc32 } from '../lib/share.js';
import { freePortPair } from './fixtures/free-port.js';

test('shareSlug: 한글 이름도 주소에 쓸 수 있는 글자로, 같은 이름은 같은 주소', () => {
  assert.equal(shareSlug('my-app'), 'my-app');
  assert.match(shareSlug('심장박동 탐구'), /^app-[0-9a-f]{6}$/);
  assert.equal(shareSlug('심장박동 탐구'), shareSlug('심장박동 탐구'));
  assert.match(shareSlug('Heart Lab 2'), /^heart-lab-2-[0-9a-f]{6}$/);
});

test('shareSafety: 앱 안 AI 열쇠는 막고, 구글 시트 쓰기 주소는 알려 준다', () => {
  const key = shareSafety('<script>const k="sk-ant-api03-AbCd1234EfGh5678IjKl9012"</script>', null).blockers;
  assert.equal(key.length, 1);
  assert.match(key[0].title, /Anthropic API 키처럼 보이는 글/);
  assert.doesNotMatch(key[0].title, /AbCd1234EfGh5678IjKl/, '열쇠를 그대로 보여 주지 않는다');
  // 머리글자만 있는 본보기 글(AI 채팅 기능의 입력 칸 "sk-ant-…")과 긴 이름은 열쇠가 아니다
  assert.equal(shareSafety('<input placeholder="sk-ant-…"><input placeholder="AIza…">', null).blockers.length, 0);
  assert.equal(shareSafety('<style>.sk-rotating-plane-animation-wrapper{}</style>', null).blockers.length, 0);
  assert.equal(shareSafety('<script>const k="sk-proj-abcDEF123456ghiJKL7890mn"</script>', null).blockers.length, 1);
  assert.equal(shareSafety('<p>hi</p>', { findings: [{ level: 'high', category: 'secret', title: '열쇠' }] }).blockers.length, 1);
  assert.equal(shareSafety('<p>hi</p>', { findings: [{ level: 'high', category: 'xss', title: 'x' }] }).blockers.length, 0);
  assert.equal(shareSafety('fetch("https://script.google.com/macros/s/AKfycbx0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ/exec")', null).warnings.length, 1);
  // 시트 기능을 켜기만 한 앱(주소 본보기 글만 들어 있음)에는 알리지 않는다
  assert.equal(shareSafety('<input placeholder="https://script.google.com/macros/s/…/exec">', null).warnings.length, 0);
});

test('normalizeManualUrl: https 만 받는다', () => {
  assert.equal(normalizeManualUrl('my.netlify.app'), 'https://my.netlify.app/');
  assert.throws(() => normalizeManualUrl('http://192.168.0.5:5180'), /https/);
  assert.throws(() => normalizeManualUrl(''), /주소/);
});

test('zipOne: 표준 crc32 와 한 파일 zip 모양', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  const z = zipOne('index.html', '<h1>안녕</h1>');
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50);
  assert.ok(z.includes(Buffer.from('<h1>안녕</h1>')));
});

function startMockHosts() {
  const st = { netlify: { sites: {}, files: {}, deploys: {} }, github: { repos: {}, files: {}, pages: false }, calls: [] };
  const server = http.createServer(async (req, res) => {
    let body = Buffer.alloc(0);
    for await (const c of req) body = Buffer.concat([body, c]);
    const u = new URL(req.url, 'http://x');
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const auth = req.headers.authorization || '';
    st.calls.push(`${req.method} ${u.pathname}`);
    if (u.pathname.startsWith('/netlify')) {
      if (auth !== 'Bearer good-netlify') return send(401, { message: 'Access Denied' });
      const p = u.pathname.slice('/netlify'.length);
      if (req.method === 'GET' && p === '/user') return send(200, { email: 'teacher@example.com' });
      if (req.method === 'POST' && p === '/sites') {
        const { name } = JSON.parse(body);
        const id = `site-${Object.keys(st.netlify.sites).length + 1}`;
        st.netlify.sites[id] = { id, name, ssl_url: `https://${name}.netlify.app`, admin_url: `https://app.netlify.com/sites/${name}` };
        return send(201, st.netlify.sites[id]);
      }
      let m = p.match(/^\/sites\/([^/]+)$/);
      if (req.method === 'GET' && m) return st.netlify.sites[m[1]] ? send(200, st.netlify.sites[m[1]]) : send(404, { message: 'Not Found' });
      m = p.match(/^\/sites\/([^/]+)\/deploys$/);
      if (req.method === 'POST' && m) {
        const { files } = JSON.parse(body);
        const id = `dep-${Object.keys(st.netlify.deploys).length + 1}`;
        const sha = files['/index.html'];
        st.netlify.deploys[id] = { id, site: m[1], sha, state: 'uploading' };
        return send(200, { id, state: 'uploading', required: [sha] });
      }
      m = p.match(/^\/deploys\/([^/]+)\/files\/index\.html$/);
      if (req.method === 'PUT' && m) {
        const d = st.netlify.deploys[m[1]];
        assert.equal(crypto.createHash('sha1').update(body).digest('hex'), d.sha, '지문과 올린 내용이 같아야 함');
        st.netlify.files[d.site] = body.toString('utf8');
        d.state = 'ready';
        return send(200, {});
      }
      m = p.match(/^\/deploys\/([^/]+)$/);
      if (req.method === 'GET' && m) return send(200, st.netlify.deploys[m[1]]);
      return send(404, { message: 'no route' });
    }
    if (u.pathname.startsWith('/github')) {
      if (auth !== 'Bearer good-github') return send(401, { message: 'Bad credentials' });
      const p = u.pathname.slice('/github'.length);
      if (req.method === 'GET' && p === '/user') return send(200, { login: 'Teacher1' });
      if (req.method === 'GET' && p === '/repos/Teacher1/class-apps') return st.github.repos['class-apps'] ? send(200, st.github.repos['class-apps']) : send(404, { message: 'Not Found' });
      if (req.method === 'POST' && p === '/user/repos') {
        const b = JSON.parse(body);
        assert.equal(b.private, false);
        st.github.repos[b.name] = { name: b.name, private: false, default_branch: 'main' };
        return send(201, st.github.repos[b.name]);
      }
      let m = p.match(/^\/repos\/Teacher1\/class-apps\/contents\/(.+)$/);
      if (m && req.method === 'GET') return st.github.files[m[1]] ? send(200, { sha: st.github.files[m[1]].sha }) : send(404, {});
      if (m && req.method === 'PUT') {
        const b = JSON.parse(body);
        if (st.github.files[m[1]] && b.sha !== st.github.files[m[1]].sha) return send(409, { message: 'sha mismatch' });
        st.github.files[m[1]] = { sha: crypto.randomBytes(4).toString('hex'), html: Buffer.from(b.content, 'base64').toString('utf8') };
        return send(200, {});
      }
      if (p === '/repos/Teacher1/class-apps/pages' && req.method === 'GET') return st.github.pages ? send(200, { html_url: 'https://teacher1.github.io/class-apps/' }) : send(404, {});
      if (p === '/repos/Teacher1/class-apps/pages' && req.method === 'POST') { st.github.pages = true; return send(201, { html_url: 'https://teacher1.github.io/class-apps/' }); }
      if (p === '/repos/Teacher1/class-apps/pages/builds/latest') return send(200, { status: 'built' });
      return send(404, { message: 'no route' });
    }
    send(404, {});
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ st, server, url: `http://127.0.0.1:${server.address().port}` })));
}

async function waitForServer(baseUrl) {
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(`${baseUrl}/api/settings`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('서버가 시작되지 않았습니다');
}

async function call(baseUrl, method, p, body) {
  const res = await fetch(`${baseUrl}${p}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, data: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}

test('나눠 주기: 확인 → Netlify 올리기 → 같은 주소에 다시 → GitHub Pages → 비밀 열쇠 막기', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-share-'));
  const hosts = await startMockHosts();
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json'), SHARE_NETLIFY_API: `${hosts.url}/netlify`, SHARE_GITHUB_API: `${hosts.url}/github` },
    stdio: 'pipe',
  });
  try {
    await waitForServer(baseUrl);
    let r = await call(baseUrl, 'GET', '/api/share');
    assert.equal(r.data.share, null);
    assert.deepEqual(r.data.tokens, { netlify: false, github: false });

    // 틀린 열쇠는 저장하지 않는다
    r = await call(baseUrl, 'POST', '/api/share/token', { provider: 'netlify', token: 'bad' });
    assert.equal(r.status >= 400, true);
    assert.match(r.data.error || '', /열쇠/);
    r = await call(baseUrl, 'POST', '/api/share/token', { provider: 'netlify', token: 'good-netlify' });
    assert.equal(r.data.account, 'teacher@example.com');
    const settings = JSON.parse(await fs.readFile(path.join(tmp, 'settings.json'), 'utf8'));
    assert.equal(settings.shareNetlifyToken, 'good-netlify');
    r = await call(baseUrl, 'GET', '/api/settings');
    assert.ok(!JSON.stringify(r.data).includes('good-netlify'), '설정 화면 응답에 열쇠가 나오면 안 됨');

    r = await call(baseUrl, 'POST', '/api/share/prepare');
    assert.ok(r.data.bytes > 500);
    assert.deepEqual(r.data.blockers, []);

    // 화면에서 확인하지 않으면 올리지 않는다
    const before = hosts.st.calls.length;
    r = await call(baseUrl, 'POST', '/api/share/publish', { provider: 'netlify' });
    assert.equal(r.status >= 400, true);
    assert.equal(hosts.st.calls.length, before, '확인 없이 바깥으로 아무것도 보내지 않음');

    r = await call(baseUrl, 'POST', '/api/share/publish', { provider: 'netlify', confirm: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const first = r.data;
    assert.match(first.url, /^https:\/\/[a-z0-9-]+-[0-9a-f]{5}\.netlify\.app\/$/);
    assert.equal(first.ready, true);
    assert.match(hosts.st.netlify.files[first.siteId], /<html/i);

    // 다시 올리면 같은 사이트·같은 주소 (학생 휴대폰 기록이 이어지게)
    r = await call(baseUrl, 'POST', '/api/share/publish', { provider: 'netlify', confirm: true });
    assert.equal(r.data.url, first.url);
    assert.equal(r.data.siteId, first.siteId);
    assert.equal(r.data.count, 2);
    assert.equal(Object.keys(hosts.st.netlify.sites).length, 1);
    r = await call(baseUrl, 'GET', '/api/share');
    assert.equal(r.data.share.url, first.url);

    // GitHub Pages: 공개 저장소 만들고 폴더에 올리고 Pages 켜기, 두 번째는 sha 를 주고 덮어쓰기
    r = await call(baseUrl, 'POST', '/api/share/token', { provider: 'github', token: 'good-github' });
    assert.equal(r.data.account, 'Teacher1');
    r = await call(baseUrl, 'POST', '/api/share/publish', { provider: 'github', confirm: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.match(r.data.url, /^https:\/\/teacher1\.github\.io\/class-apps\/[a-z0-9-]+\/$/);
    assert.equal(hosts.st.github.pages, true);
    r = await call(baseUrl, 'POST', '/api/share/publish', { provider: 'github', confirm: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(Object.keys(hosts.st.github.files).length, 1);

    // 직접 넣은 주소
    r = await call(baseUrl, 'POST', '/api/share/manual', { url: 'http://192.168.0.2/app' });
    assert.equal(r.status >= 400, true);
    r = await call(baseUrl, 'POST', '/api/share/manual', { url: 'https://example.netlify.app' });
    assert.equal(r.data.url, 'https://example.netlify.app/');

    // 끌어 놓기용 zip
    r = await call(baseUrl, 'GET', '/api/share/zip');
    assert.equal(r.data.readUInt32LE(0), 0x04034b50);

    // 앱 영역에 AI 열쇠를 넣으면 올리지 않는다
    const proj = path.join(tmp, 'projects', (await fs.readdir(path.join(tmp, 'projects')))[0]);
    await fs.mkdir(path.join(proj, 'shared'), { recursive: true });
    await fs.writeFile(path.join(proj, 'shared', 'app.js'), 'const KEY = "sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";\n', 'utf8');
    r = await call(baseUrl, 'POST', '/api/share/prepare');
    assert.ok(r.data.blockers.length >= 1, JSON.stringify(r.data));
    const n = hosts.st.calls.length;
    r = await call(baseUrl, 'POST', '/api/share/publish', { provider: 'netlify', confirm: true });
    assert.equal(r.status >= 400, true);
    assert.match(r.data.error, /비밀 열쇠/);
    assert.equal(hosts.st.calls.length, n);
    r = await call(baseUrl, 'GET', '/api/share/zip');
    assert.equal(r.status >= 400, true);
  } finally {
    child.kill();
    hosts.server.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
