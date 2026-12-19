// 아래 입력창으로 시작한 앱이 끝까지 "내 웹앱"으로 남지 않는지
// (앱 5개 시뮬 2026-12-18 단점 11: 이름을 정하는 곳이 없어 내보낸 파일 제목·저장 자리 이름이 "내 웹앱"이 됐음)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { cleanAppName, parseProposeResponse, buildProposeLayoutPrompt, PROPOSE_LAYOUT_SYSTEM } from '../lib/workflow.js';
import { freePortPair } from './fixtures/free-port.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proposal = (extra = {}) => JSON.stringify({
  ...extra,
  summary: '한 화면',
  screens: [{ id: 'main', title: '메인', regions: [{ id: 'main-pick', title: '뽑기', purpose: '이름을 뽑는다' }], layout: { fill: true, rows: [{ height: 12, cells: [{ id: 'main-pick', width: 12 }] }] } }],
  features: [{ region: 'main-pick', name: '뽑기', desc: '단추를 누르면 한 명을 뽑는다' }],
});

test('배치 답의 앱 이름: 한 줄로 다듬고, 기본 이름·본보기 글자는 없는 것으로 본다', () => {
  assert.equal(cleanAppName('  발표 순서\n뽑기  '), '발표 순서 뽑기');
  assert.equal(cleanAppName('"<b>모둠</b> 뽑기"'), 'b모둠/b 뽑기');
  assert.equal(cleanAppName('내 웹앱'), '');
  assert.equal(cleanAppName('앱 이름'), '');
  assert.equal(cleanAppName(null), '');
  assert.equal(cleanAppName('가'.repeat(80)).length, 30);
  assert.equal(parseProposeResponse(proposal({ appName: '발표 순서 뽑기' })).appName, '발표 순서 뽑기');
  assert.equal('appName' in parseProposeResponse(proposal()), false, 'AI 가 이름을 주지 않으면 예전과 같은 모양');
  assert.match(PROPOSE_LAYOUT_SYSTEM, /appName/);
  assert.match(buildProposeLayoutPrompt({ workload: '발표 순서를 뽑는 앱' }), /"appName"/);
});

// ── 서버 길 ──
const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
function startMockAi(answer) {
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
    let body = '';
    for await (const c of req) body += c;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: answer(body) }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.write('data: [DONE]\n\n');
    res.end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/v1` })));
}

test('서버: 기본 이름("내 웹앱")이고 만든 코드가 없을 때만 배치 AI 가 지은 이름을 붙이고, 사용자가 지은 이름·이미 쓰는 앱은 그대로 둔다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-name-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const ai = await startMockAi(() => proposal({ appName: '발표 순서 뽑기' }));
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    assert.equal(res.ok, true, `${method} ${p} (${res.status}): ${JSON.stringify(data)}`);
    return data;
  };
  const proposeAndApply = async () => {
    await call('POST', '/api/workflow/propose-layout', { workload: '발표 순서를 뽑는 앱을 만들어 줘' });
    return call('POST', '/api/workflow/apply-layout', {});
  };
  try {
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {} await sleep(150); }
    await call('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'k', localModel: 'm' });

    // ① 처음 열리는 기본 프로젝트: 이름이 "내 웹앱" → AI 가 지은 이름으로
    assert.equal((await call('GET', '/api/layout')).name, '내 웹앱');
    const first = await proposeAndApply();
    assert.equal(first.layout.name, '발표 순서 뽑기');
    assert.equal(first.appName, '발표 순서 뽑기');
    assert.equal((await call('GET', '/api/layout')).name, '발표 순서 뽑기');

    // ② 사용자가 이름을 지어 만든 프로젝트: 그대로
    await call('POST', '/api/projects', { name: '우리 반 뽑기' });
    const named = await proposeAndApply();
    assert.equal(named.layout.name, '우리 반 뽑기');
    assert.equal('appName' in named, false);

    // ③ 이름은 기본이지만 이미 만든 코드가 있는 앱: 저장 자리가 이름에 묶여 있으므로 바꾸지 않는다
    await call('POST', '/api/projects', { name: 'used' });
    const cur = await call('GET', '/api/layout');
    await call('PUT', '/api/layout', { ...cur, name: '내 웹앱', regions: [{ id: 'old', title: '옛 칸', x: 0, y: 0, w: 12, h: 4 }] });
    await call('PUT', '/api/regions/old', { html: '<p>쓰던 화면</p>', css: '', js: '' });
    const used = await proposeAndApply();
    assert.equal(used.layout.name, '내 웹앱');
  } finally {
    child.kill();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
