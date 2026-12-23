// 📐 말로 배치 고치기: 보고 있는 화면이 아닌 화면의 칸을 말해도 그 화면을 고치고, AI 가 그대로 둔 배치를 "조정 완료"라고 하지 않는다.
//
// 2026-12-22 진짜 AI 검증: 준비 화면을 보면서 "분석 화면에서 결과 칸을 그래프 아래로"라고 하니, 대화 AI 는 고칠 칸을 맞게 골랐는데
// 배치 AI 에게는 준비 화면의 칸 목록이 갔다 (화면마다 똑같이 있는 "위 탭" 한마디가 지금 화면에 걸림).
// 아무것도 바뀌지 않았는데 대화에는 "✓ 배치 조정 완료"라고 적혔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pickLayoutScreen } from '../public/tree.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
const tabs = (s) => ({ id: `${s}-tabs`, title: '위 탭', x: 0, y: 0, w: 12, h: 1 });
const screens = () => [
  { id: 'prep', title: '준비', grid, regions: [tabs('prep'), { id: 'prep-goal', title: '실험 목표', x: 0, y: 1, w: 12, h: 5 }, { id: 'prep-safety', title: '안전 점검', x: 0, y: 6, w: 12, h: 6 }] },
  { id: 'analysis', title: '분석', grid, regions: [tabs('analysis'), { id: 'analysis-force', title: '힘 그래프', x: 0, y: 1, w: 6, h: 11 }, { id: 'analysis-result', title: '결과', x: 6, y: 1, w: 6, h: 11 }] },
];
const SAID = '분석 화면에서 결과 칸을 그래프 아래로 옮겨 주세요. 위 탭은 그대로 둡니다';

test('어느 화면을 고칠지: 대화 AI 가 정한 칸 → 말에 든 화면 이름 → 그 화면에만 있는 칸 이름 → 지금 화면', () => {
  const list = screens();
  const pick = (text, targets = [], cur = list[0]) => pickLayoutScreen(list, cur, text, targets)?.id;
  // ① 대화 AI 가 정한 칸이 있는 화면
  assert.equal(pick('결과를 아래로', ['analysis-force', 'analysis-result']), 'analysis');
  // ② 화면 이름: "분석 화면에서" — "위 탭은 그대로" 가 지금 화면에 걸리지 않는다
  assert.equal(pick(SAID), 'analysis');
  // ③ 그 화면에만 있는 칸 이름
  assert.equal(pick('결과 칸을 힘 그래프 아래로. 위 탭은 그대로'), 'analysis');
  // 화면마다 있는 이름만 말하면 지금 화면
  assert.equal(pick('위 탭을 아래로'), 'prep');
  // 지금 화면의 칸을 말하면 지금 화면 (다른 화면 이름이 함께 나와도)
  assert.equal(pick('준비 화면의 안전 점검을 위로, 분석 화면은 그대로'), 'prep');
  assert.equal(pick('안전 점검을 맨 위로'), 'prep');
  // 없는 칸 id 만 오면 지금 화면
  assert.equal(pick('칸을 좀 더 크게', ['nope']), 'prep');
  // 분석 화면을 보면서 준비 화면 칸을 말하면 준비 화면
  assert.equal(pick('실험 목표를 안전 점검 아래로', [], list[1]), 'prep');
  // 한 화면 앱은 그대로
  assert.equal(pickLayoutScreen([list[0]], list[0], SAID, []).id, 'prep');
});

// ── 실제 서버 + 모의 배치 AI ──
async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-layoutchat-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 80) throw new Error('서버가 켜지지 않았습니다');
    await new Promise((r) => setTimeout(r, 150));
  }
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  return { api, tmp, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

// 모의 AI (OpenAI 호환): 받은 칸 목록으로 배치를 답한다. mode 'move' = 결과를 그래프 아래로, 'same' = 지금 그대로
function startMockAi() {
  const m = { mode: 'move', prompts: [] };
  const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'sim' }] })); }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const user = (body.messages || []).filter((x) => x.role === 'user').map((x) => (Array.isArray(x.content) ? x.content.map((p) => p.text || '').join('\n') : String(x.content))).join('\n');
    m.prompts.push(user);
    const ids = [...user.matchAll(/^- ([a-z][a-z0-9-]*) \("/gm)].map((x) => x[1]);
    const s = ids[0]?.split('-')[0];
    let rows;
    if (s === 'analysis' && m.mode === 'move') rows = [{ height: 1, cells: [{ id: 'analysis-tabs', width: 12 }] }, { height: 6, cells: [{ id: 'analysis-force', width: 12 }] }, { height: 5, cells: [{ id: 'analysis-result', width: 12 }] }];
    else if (s === 'analysis') rows = [{ height: 1, cells: [{ id: 'analysis-tabs', width: 12 }] }, { height: 11, cells: [{ id: 'analysis-force', width: 6 }, { id: 'analysis-result', width: 6 }] }];
    else rows = [{ height: 1, cells: [{ id: 'prep-tabs', width: 12 }] }, { height: 5, cells: [{ id: 'prep-goal', width: 12 }] }, { height: 6, cells: [{ id: 'prep-safety', width: 12 }] }];
    const reply = JSON.stringify({ summary: m.mode === 'move' && s === 'analysis' ? '결과 칸을 그래프 아래로 옮겼습니다' : '이 화면 배치는 그대로 두었습니다', layout: { fill: true, rows } });
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(sse({ choices: [{ delta: { content: reply }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.end('data: [DONE]\n\n');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(Object.assign(m, { server, url: `http://127.0.0.1:${server.address().port}/v1` }))));
}

test('말로 배치 고치기: 다른 화면의 칸을 말하면 그 화면의 칸 목록을 AI 에게 보내 그 화면을 고치고, 그대로면 그대로라고 답한다', { timeout: 120000 }, async () => {
  const ai = await startMockAi();
  const srv = await startServer();
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim' });
    const list = screens();
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), name: '용수철', mode: 'grid', grid, regions: list[0].regions, activeScreen: 'prep', screens: list });
    const place = (layout, id) => { const r = layout.screens.flatMap((s) => s.regions).find((x) => x.id === id); return [r.x, r.y, r.w, r.h]; };

    // ① 준비 화면을 보면서 분석 화면 칸을 말한다 (대화 AI 가 고칠 칸을 정해 줌)
    let r = await srv.api('POST', '/api/layout/ai-adjust', { instruction: SAID, screenId: 'prep', targets: ['analysis-force', 'analysis-result'] });
    assert.match(ai.prompts.at(-1), /- analysis-result \("결과"/, '배치 AI 에게 분석 화면의 칸 목록이 간다');
    assert.doesNotMatch(ai.prompts.at(-1), /prep-goal/);
    assert.equal(r.screenId, 'analysis');
    assert.equal(r.changed, true);
    assert.deepEqual(place(r.layout, 'analysis-result'), [0, 7, 12, 5], '결과가 그래프 아래로');
    assert.deepEqual(place(r.layout, 'prep-safety'), [0, 6, 12, 6], '준비 화면은 그대로');
    assert.deepEqual(place(await srv.api('GET', '/api/layout'), 'analysis-result'), [0, 7, 12, 5], '저장됨');

    // ② 대화 AI 의 칸 목록이 없어도(📐 레이아웃 아래 입력칸) 말만으로 화면을 고른다
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), screens: screens(), regions: screens()[0].regions });
    r = await srv.api('POST', '/api/layout/ai-adjust', { instruction: SAID, screenId: 'prep' });
    assert.equal(r.screenId, 'analysis');
    assert.deepEqual(place(r.layout, 'analysis-result'), [0, 7, 12, 5]);

    // ③ AI 가 배치를 그대로 두면: 바뀌지 않았다고 답하고 저장·백업을 하지 않는다
    await srv.api('PUT', '/api/layout', { ...(await srv.api('GET', '/api/layout')), screens: screens(), regions: screens()[0].regions });
    ai.mode = 'same';
    const backups = async () => (await srv.api('GET', '/api/layout/backups')).list.length;
    const backupsBefore = await backups();
    assert.ok(backupsBefore >= 2, '앞의 두 번은 고치기 전 배치를 남겼다');
    r = await srv.api('POST', '/api/layout/ai-adjust', { instruction: SAID, screenId: 'prep', targets: ['analysis-result'] });
    assert.equal(r.changed, false);
    assert.equal(r.screenId, 'analysis');
    assert.match(r.summary, /그대로/);
    assert.deepEqual(place(r.layout, 'analysis-result'), [6, 1, 6, 11]);
    assert.equal(await backups(), backupsBefore, '바뀐 것이 없으면 배치 백업을 만들지 않는다');
  } finally {
    ai.server.close();
    await srv.stop();
  }
});
