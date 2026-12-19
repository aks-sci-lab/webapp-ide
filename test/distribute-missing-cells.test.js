// 첫 제작에서 지시를 받지 못한 칸이 빈 채로 "만들기 끝"이 되지 않는지
// (앱 5개 시뮬 2026-12-18 단점 1: 22칸 중 4칸·25칸 중 5칸에만 지시가 갔고, 계획 점검이 써 준 나머지 칸 지시는 버려졌음)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { applyPlanReview, missingPromptIds, fillMissingPrompts, parsePlanReview, regionContract } from '../lib/workflow.js';
import { freePortPair } from './fixtures/free-port.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('계획 점검: 지시가 없던 칸에 온 덧붙임은 버리지 않고 그 칸의 지시가 된다', () => {
  const fixes = [
    { region: 'a', add: '저장 버튼(a-save)을 넣으세요' },
    { region: 'c', add: '저장된 실험 목록(c-list)을 app.persist(\'c:runs\', []) 로 보여 주세요' },
    { region: 'c', add: '줄을 누르면 app.emit(\'c:open\', { id }) 를 보내세요' },
  ];
  const out = applyPlanReview([{ region: 'a', prompt: '입력 폼' }, { region: 'b', prompt: '그래프' }], fixes);
  const by = Object.fromEntries(out.map((p) => [p.region, p.prompt]));
  assert.match(by.a, /^입력 폼\n\n\[계획 점검에서 덧붙임\]\n- 저장 버튼/);
  assert.equal(by.b, '그래프');
  assert.match(by.c, /c-list/, '예전에는 이 칸이 통째로 버려졌다');
  assert.match(by.c, /c:open/);
  assert.equal(out.length, 3);
  // 다른 칸 AI 에게 보이는 이 칸의 약속 요약에도 공유 상태·이벤트가 들어간다
  assert.match(regionContract(by.c), /c:runs/);
  assert.match(regionContract(by.c), /c:open/);
  // 빈 지시로 들어 있던 칸도 같은 취급
  const fromEmpty = applyPlanReview([{ region: 'c', prompt: '  ' }], [{ region: 'c', add: '목록' }]);
  assert.equal(fromEmpty.length, 1);
  assert.match(fromEmpty[0].prompt, /- 목록/);
});

test('계획 점검 답: 칸이 많은 앱에서는 덧붙임을 12개에서 자르지 않는다', () => {
  const ids = Array.from({ length: 25 }, (_, i) => `r${i + 1}`);
  const text = JSON.stringify({ ok: false, problems: [], fixes: ids.map((id) => ({ region: id, add: `${id} 할 일` })) });
  assert.equal(parsePlanReview(text, ids).fixes.length, 25);
  assert.equal(parsePlanReview(text, ids.slice(0, 5)).fixes.length, 5, '모르는 칸은 예전처럼 버림');
});

test('지시 없는 칸 찾기 · 끝내 없는 칸은 칸 이름과 메모로 바탕 지시를 넣고 알려 준다', () => {
  const leaves = [
    { id: 'head', title: '머리글', summary: '앱 이름' },
    { id: 'list', title: '저장된 실험 목록', summary: '실험을 골라 다시 열기' },
    { id: 'graph', title: '측정 그래프', summary: '' },
  ];
  const prompts = [{ region: 'graph', prompt: '그래프를 그리세요' }, { region: 'head', prompt: '' }];
  assert.deepEqual(missingPromptIds(prompts, leaves.map((r) => r.id)), ['head', 'list']);
  const { prompts: out, filled } = fillMissingPrompts(prompts, leaves);
  assert.deepEqual(filled, ['head', 'list']);
  assert.deepEqual(out.map((p) => p.region), ['head', 'list', 'graph'], '레이아웃 차례로');
  assert.match(out[1].prompt, /"저장된 실험 목록" 칸입니다 — 실험을 골라 다시 열기/);
  assert.match(out[1].prompt, /새 이름을 지어내지 마세요/);
  assert.equal(out[2].prompt, '그래프를 그리세요', '지시가 있던 칸은 그대로');
  assert.deepEqual(missingPromptIds(out, leaves.map((r) => r.id)), []);
  // 모두 있으면 아무것도 바꾸지 않는다
  const full = [{ region: 'head', prompt: 'a' }, { region: 'list', prompt: 'b' }, { region: 'graph', prompt: 'c' }];
  assert.deepEqual(fillMissingPrompts(full, leaves), { prompts: full, filled: [] });
});

// ── 서버 길: 처음 답에 칸이 빠지면 빠진 칸만 한 번 더 묻고, 그래도 없으면 계획 점검·바탕 지시로 메운다 ──
const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
function startMockAi(answer) {
  const bodies = [];
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
    let body = '';
    for await (const c of req) body += c;
    bodies.push(body);
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: answer(body, bodies.length) }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.write('data: [DONE]\n\n');
    res.end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, bodies, url: `http://127.0.0.1:${server.address().port}/v1` })));
}

test('서버 나눠 주기: 답에서 빠진 칸은 다시 묻고 · 계획 점검의 덧붙임을 살리고 · 끝내 없는 칸은 바탕 지시로 채워 모든 칸이 만들어지게 한다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-dist-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  // 칸 4개 중: aa 는 처음 답에, ab 는 다시 물었을 때, ac 는 계획 점검이, ad 는 아무도 안 써 줌
  const ai = await startMockAi((body) => {
    if (body.includes('계획 검토자')) return JSON.stringify({ ok: false, problems: ['목록 칸의 지시가 없어요'], fixes: [{ region: 'ac', add: '점검이 쓴 AC 지시' }] });
    if (body.includes('앞 차례 답에 위 칸의 지시가 빠져')) return JSON.stringify({ summary: '', prompts: [{ region: 'ab', prompt: '다시 물어 받은 AB 지시' }], checklist: [{ region: 'ab', name: 'AB 기능', desc: '' }] });
    if (body.includes('리드 개발자')) return JSON.stringify({ summary: '나눔', prompts: [{ region: 'aa', prompt: '처음 받은 AA 지시' }], checklist: [{ region: 'aa', name: 'AA 기능', desc: '' }] });
    return '{}';
  });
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
  const region = (id, title, y) => ({ id, title, x: 0, y, w: 12, h: 3, summary: `${title} 메모` });
  const promptOf = (id) => fs.readFile(path.join(tmp, 'projects', 'alpha', 'regions', id, 'prompt.md'), 'utf8').catch(() => '');
  try {
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {} await sleep(150); }
    await call('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'k', localModel: 'm' });
    await call('POST', '/api/projects', { name: 'alpha' });
    await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')), regions: [region('aa', '입력', 0), region('ab', '표', 3), region('ac', '목록', 6), region('ad', '내보내기', 9)] });

    const r = await call('POST', '/api/workflow/distribute', { workload: '실험 기록 앱을 만들어 줘' });
    assert.deepEqual(r.planCheck.reasked, ['ab', 'ac', 'ad'], '처음 답에 빠진 칸');
    assert.deepEqual(r.planCheck.filledBlank, ['ad'], '끝내 지시를 못 받은 칸만 바탕 지시');
    assert.deepEqual(r.workflow.distributed.map((d) => d.region), ['aa', 'ab', 'ac', 'ad'], '모든 칸이 만들 목록에 들어감 (레이아웃 차례)');
    assert.match(await promptOf('aa'), /처음 받은 AA 지시/);
    assert.match(await promptOf('ab'), /다시 물어 받은 AB 지시/);
    assert.match(await promptOf('ac'), /점검이 쓴 AC 지시/);
    assert.match(await promptOf('ad'), /"내보내기" 칸입니다 — 내보내기 메모/);
    assert.equal(ai.bodies.length, 3, 'AI 는 세 번: 지시 쓰기 → 빠진 칸만 다시 → 계획 점검');
    assert.match(ai.bodies[1], /- ab/);
    assert.doesNotMatch(ai.bodies[1].split('이번 차례에 쓸 칸')[1].split('출력 형식')[0], /- aa\\n/, '다시 물을 때는 빠진 칸만');
    assert.ok(!r.planCheck.remaining.some((i) => i.kind === 'no-prompt'), '남은 점에 "지시 없는 칸"이 없음');
    assert.deepEqual(r.workflow.checklist.map((f) => f.region), ['aa', 'ab'], '다시 받은 칸의 점검 목록도 합쳐짐');
    // 바탕 지시로 채운 칸의 메모는 그대로 (바탕 지시의 안내 글이 칸 메모가 되어 다시 나눌 때 겹쳐 들어가지 않게)
    const after = await call('GET', '/api/layout');
    assert.equal(after.regions.find((x) => x.id === 'ad').summary, '내보내기 메모');
    assert.match(after.regions.find((x) => x.id === 'ab').summary, /다시 물어 받은 AB 지시/, '지시를 받은 칸의 메모는 예전처럼 지시 요약으로');
  } finally {
    child.kill();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});

test('서버 나눠 주기: 처음 답이 모든 칸을 주면 예전처럼 AI 를 두 번만 부른다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-dist-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const ai = await startMockAi((body) => (body.includes('계획 검토자')
    ? '{"ok":true,"problems":[],"fixes":[]}'
    : JSON.stringify({ summary: '나눔', prompts: [{ region: 'aa', prompt: '입력 칸 지시입니다. 이름과 점수를 받아 저장합니다.' }, { region: 'ab', prompt: '표 칸 지시입니다. 저장된 점수를 표로 보여 줍니다.' }], checklist: [] })));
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
  try {
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {} await sleep(150); }
    await call('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'k', localModel: 'm' });
    await call('POST', '/api/projects', { name: 'alpha' });
    await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')), regions: [{ id: 'aa', title: '입력', x: 0, y: 0, w: 12, h: 6 }, { id: 'ab', title: '표', x: 0, y: 6, w: 12, h: 6 }] });
    const r = await call('POST', '/api/workflow/distribute', { workload: '점수 앱' });
    assert.equal(ai.bodies.length, 2);
    assert.deepEqual(r.planCheck.reasked, []);
    assert.deepEqual(r.planCheck.filledBlank, []);
    assert.deepEqual(r.workflow.distributed.map((d) => d.region), ['aa', 'ab']);
  } finally {
    child.kill();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});

test('서버 나눠 주기: 빠진 칸이 많으면 처음과 같은 크기(8칸)로 나눠 다시 묻는다 (한꺼번에 물으면 그 답이 또 잘림)', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-dist-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const ids = Array.from({ length: 12 }, (_, i) => `c${String(i + 1).padStart(2, '0')}`);
  const all = (tag) => JSON.stringify({ summary: '', prompts: ids.map((id) => ({ region: id, prompt: `${tag} ${id} 칸 지시입니다. 값을 받아 보여 줍니다.` })), checklist: [] });
  // 처음 두 묶음의 답은 칸 하나씩만 준다(c01, c09). 다시 물으면 모든 칸을 준다 (서버가 그 차례의 칸만 받아 감)
  const ai = await startMockAi((body) => {
    if (body.includes('계획 검토자')) return '{"ok":true,"problems":[],"fixes":[]}';
    if (body.includes('앞 차례 답에 위 칸의 지시가 빠져')) return all('다시');
    return JSON.stringify({ summary: '나눔', prompts: ['c01', 'c09'].map((id) => ({ region: id, prompt: `처음 ${id} 칸 지시입니다. 값을 받아 보여 줍니다.` })), checklist: [] });
  });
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
  try {
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {} await sleep(150); }
    await call('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'k', localModel: 'm' });
    await call('POST', '/api/projects', { name: 'many' });
    await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')), grid: { cols: 12, rows: 24, gap: 8 }, regions: ids.map((id, i) => ({ id, title: `칸 ${i + 1}`, x: 0, y: i * 2, w: 12, h: 2 })) });
    const r = await call('POST', '/api/workflow/distribute', { workload: '칸이 많은 앱' });
    assert.equal(r.planCheck.reasked.length, 10, '처음 답에서 빠진 칸');
    assert.deepEqual(r.planCheck.filledBlank, [], '다시 물어 모두 받음');
    assert.deepEqual(r.workflow.distributed.map((d) => d.region), ids);
    const reasks = ai.bodies.filter((b) => b.includes('앞 차례 답에 위 칸의 지시가 빠져'));
    assert.equal(reasks.length, 2, '10칸 → 8칸 + 2칸');
    // 이번 차례에 쓸 칸 목록("- 칸ID" 줄)만 센다 (그 아래 "앞 차례에서 이미 정한 약속"에는 다른 칸 이름도 나옴)
    const asked = (b) => ((JSON.parse(b).messages.at(-1).content.split('이번 차례에 쓸 칸')[1] || '').split('# 앞 차례에서')[0].match(/^- c\d\d$/gm) || []).map((l) => l.slice(2));
    assert.deepEqual(reasks.map(asked), [['c02', 'c03', 'c04', 'c05', 'c06', 'c07', 'c08', 'c10'], ['c11', 'c12']]);
  } finally {
    child.kill();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
