// 💬 대화칸의 "칸을 고쳤어요" 한 줄 (2026-12-22 진짜 AI 검증):
// ✅ 점검의 헛경보로 멀쩡한 칸을 고치라고 하면 AI 는 코드를 그대로 돌려줬는데, 쉬운 모드 대화칸에는 '✓ "큰 타이머" 칸을 고쳤어요'가 남았다.
// → 서버가 대화 기록에 "변경: 없음"으로 적고(주석·빈칸만 달라진 것도), 화면은 "바뀐 곳이 없어요"라고 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handoffLine } from '../public/session-panel.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE = {
  html: '<section><h2>큰 타이머</h2><p id="tm-left">60</p><button id="tm-go" type="button">시작</button></section>\n',
  css: 'h2 { color: var(--primary); }\n',
  js: "root.querySelector('#tm-go').addEventListener('click', () => { root.querySelector('#tm-left').textContent = '59'; });\n",
};

test('대화칸 한 줄: 변경이 없으면 "바뀐 곳이 없어요", 있으면 "고쳤어요", 다른 줄은 건드리지 않는다', () => {
  const title = (id) => ({ 'big-timer': '큰 타이머' })[id];
  assert.deepEqual(handoffLine('[세션 전달 완료 · big-timer] 숫자가 안 보여요 (변경: 없음)', title), { region: 'big-timer', same: true, text: '＝ "큰 타이머" 칸은 바뀐 곳이 없어요' });
  assert.equal(handoffLine('[세션 전달 완료 · big-timer] 숫자가 안 보여요 (변경: 없음 · 주석·빈칸만 달라 화면은 그대로)', title).same, true);
  assert.deepEqual(handoffLine('[세션 전달 완료 · big-timer] 글씨를 크게 (변경: html, css)', title), { region: 'big-timer', same: false, text: '✓ "큰 타이머" 칸을 고쳤어요' });
  // 요청 글 가운데의 "(변경: 없음)"은 결과가 아니다 — 줄 끝의 것만 본다
  assert.equal(handoffLine('[세션 전달 완료 · big-timer] (변경: 없음)이라고 뜨는 것을 고쳐 줘 (변경: js)', title).same, false);
  assert.equal(handoffLine('[세션 전달 완료 · other] 고침 (변경: js)', title).text, '✓ "other" 칸을 고쳤어요', '이름을 모르면 칸 id');
  assert.equal(handoffLine('✓ 배치 조정 완료', title), null);
  assert.equal(handoffLine('', title), null);
});

// 모의 AI (OpenAI 호환): mode 'comment' = 지금 코드에 주석만 더해 돌려줌, 'same' = 글자 하나 안 바꿈, 'change' = 글을 바꿈
function startMockAi() {
  const m = { mode: 'comment', calls: 0 };
  const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;
  const fence = (c) => `\`\`\`html\n${c.html}\`\`\`\n\n\`\`\`css\n${c.css}\`\`\`\n\n\`\`\`js\n${c.js}\`\`\`\n`;
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'sim' }] })); }
    for await (const c of req) void c;
    m.calls++;
    const out = m.mode === 'change' ? { ...CODE, html: CODE.html.replace('시작', '시작하기') }
      : m.mode === 'comment' ? { html: `<!-- 살펴봤지만 고칠 곳이 없어요 -->\n${CODE.html}`, css: `/* 그대로 */\n${CODE.css}`, js: `// 그대로 둡니다\n${CODE.js}` }
        : CODE;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(sse({ choices: [{ delta: { content: fence(out) }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.end('data: [DONE]\n\n');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(Object.assign(m, { server, url: `http://127.0.0.1:${server.address().port}/v1` }))));
}

test('칸 고치기: AI 가 코드를 그대로 두면 대화 기록에 "변경: 없음"으로 남는다 (주석·빈칸만 달라진 것도)', { timeout: 120000 }, async () => {
  const ai = await startMockAi();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-unchanged-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return t.trim().startsWith('{') && !t.includes('\n{') ? JSON.parse(t) : t;
  };
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
      if (i > 80) throw new Error('서버가 켜지지 않았습니다');
      await new Promise((r) => setTimeout(r, 150));
    }
    await api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim' });
    const layout = await api('GET', '/api/layout');
    await api('PUT', '/api/layout', { ...layout, name: '타이머', regions: [{ id: 'big-timer', title: '큰 타이머', x: 0, y: 0, w: 12, h: 6 }] });
    await api('PUT', '/api/regions/big-timer', CODE);

    const fix = async (request) => {
      const lines = String(await api('POST', '/api/regions/big-timer/generate', { request })).trim().split('\n').map((l) => JSON.parse(l));
      const done = lines.find((l) => l.type === 'done');
      assert.ok(done, JSON.stringify(lines.filter((l) => l.type === 'error')));
      const mem = await api('GET', '/api/chat/memory');
      const hand = (mem.items || mem.entries || mem).filter((x) => x.kind === 'handoff').at(-1);
      return { done, hand, line: handoffLine(hand.text, () => '큰 타이머') };
    };

    // ① 주석만 더해 돌려줌 → 화면은 그대로
    let r = await fix('남은 시간 숫자가 화면에 보이지 않아요');
    assert.equal(r.done.same, true);
    assert.match(r.hand.text, /^\[세션 전달 완료 · big-timer\] 남은 시간 숫자가 화면에 보이지 않아요 \(변경: 없음 · 주석·빈칸만 달라 화면은 그대로\)$/);
    assert.equal(r.line.text, '＝ "큰 타이머" 칸은 바뀐 곳이 없어요');

    // ② 글자 하나 안 바꿈 (①에서 주석이 붙은 채 저장됐으니, 주석 없는 코드를 한 번 받아 둔 다음 같은 코드를 또 받는다)
    ai.mode = 'same';
    await fix('한 번 더 봐 주세요');
    r = await fix('한 번 더 봐 주세요');
    assert.deepEqual(r.done.updated, []);
    assert.match(r.hand.text, /\(변경: 없음\)$/);
    assert.equal(r.line.same, true);

    // ③ 정말 고침
    ai.mode = 'change';
    r = await fix('단추 글을 "시작하기"로');
    assert.equal(r.done.same, false);
    assert.match(r.hand.text, /\(변경: html\)$/);
    assert.equal(r.line.text, '✓ "큰 타이머" 칸을 고쳤어요');
    assert.match((await api('GET', '/api/regions/big-timer')).files.html, /시작하기/);
  } finally {
    child.kill();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
