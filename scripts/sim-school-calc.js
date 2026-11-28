// 시뮬레이션 #4 "학교 계산 도우미": 도구를 실제로 쓰는 순서 그대로 만든다.
// 서버를 켜고 → 모의 AI(OpenAI 호환)를 설정 → 새 프로젝트 → 화면 4개 레이아웃 저장 → 영역마다 프롬프트로 ⚡ 바이브 코딩
// (서버의 자동 검사·재시도 흐름을 그대로 탐) → AI 테스트 저장 → ✅ 전체 자동 점검(/api/verify). 그리고 심은 버그를 몇 개 잡았는지 센다.
// node scripts/sim-school-calc.js [--clean] [--json]
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REGION_CODE, CLEAN_CODE, LAYOUT, PROMPTS, SKILLS, AI_TESTS, BUGS } from '../test/fixtures/school-calc-app.js';
import { findings } from './sim-class-hub.js';
import { Project } from '../lib/project.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// 프롬프트 속 "ID: <영역>" 을 보고 그 영역 코드를 돌려주는 모의 AI
function mockAi(code) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'sim-coder' }] }));
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const user = body.messages?.find((m) => m.role === 'user');
    const text = Array.isArray(user?.content) ? user.content.map((p) => p.text || '').join('\n') : String(user?.content || '');
    const id = text.match(/^ID: (\S+)$/m)?.[1];
    calls.push(id || '?');
    const f = code[id];
    const reply = f
      ? `${id} 영역을 만들었습니다.\n\`\`\`html\n${f.html}\n\`\`\`\n\`\`\`css\n${f.css}\n\`\`\`\n\`\`\`js\n${f.js}\n\`\`\``
      : '요청을 이해하지 못했습니다.';
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } , finish_reason: 'stop' }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: Math.round(text.length / 3), completion_tokens: Math.round(reply.length / 3) } })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/v1`, calls })));
}

async function api(base, method, p, body) {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const t = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 300)}`);
  return JSON.parse(t);
}

export async function runSchoolCalc({ clean = false, log = () => {} } = {}) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-calc-'));
  const ai = await mockAi(clean ? CLEAN_CODE : REGION_CODE);
  const port = 5600 + Math.floor(Math.random() * 300);
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
      if (i > 60) throw new Error('서버가 켜지지 않았습니다');
      await new Promise((r) => setTimeout(r, 150));
    }
    await api(base, 'PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-coder' });
    await api(base, 'POST', '/api/projects', { name: 'school-calc' });
    await api(base, 'PUT', '/api/layout', { ...(await api(base, 'GET', '/api/layout')), ...LAYOUT });
    await api(base, 'PUT', '/api/skills', { enabled: SKILLS });
    const gen = [];
    for (const [id, request] of Object.entries(PROMPTS)) {
      const res = await fetch(`${base}/api/regions/${id}/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request, projectRequest: '선생님이 시험·성적·실험 수업에 쓰는 계산 도우미' }) });
      const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
      const done = events.find((e) => e.type === 'done');
      const err = events.find((e) => e.type === 'error');
      gen.push({ id, ok: Boolean(done), attempt: done?.attempt, error: err?.message });
      log(`⚡ ${id}: ${done ? `저장 (시도 ${done.attempt})` : `실패 ${err?.message}`}`);
    }
    await api(base, 'PUT', '/api/tests', { tests: AI_TESTS });
    const t0 = Date.now();
    const report = await api(base, 'POST', '/api/verify', {});
    log(`✅ 전체 점검 ${((Date.now() - t0) / 1000).toFixed(1)}초`);
    return { report, gen, aiCalls: ai.calls.length, tmp };
  } finally {
    child.kill();
    ai.server.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

// 서버·모의 AI 없이 같은 앱을 바로 만든다 (단위 테스트·디버깅용)
export async function makeSchoolCalc({ clean = false } = {}) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-calc-'));
  const p = new Project(tmp);
  await p.init(LAYOUT);
  await p.saveLayout({ ...(await p.getLayout()), ...LAYOUT });
  for (const [id, f] of Object.entries(clean ? CLEAN_CODE : REGION_CODE)) await p.writeRegion(id, f, { backup: false });
  await p.writeSkills({ enabled: SKILLS });
  await p.writeTests(AI_TESTS);
  return { p, tmp };
}

export function score(report) {
  return BUGS.map((b) => ({ id: b.id, kind: b.kind, region: b.region, caught: Boolean(b.caught(report)) }));
}

export function logicFindings(r) {
  const out = [];
  for (const i of r.logicIssues || []) out.push(['계산(코드)', i.region, `${i.level}: ${i.detail}`]);
  for (const x of r.explore?.regions || []) for (const e of x.logic || []) out.push([e.level === 'error' ? '계산❌' : '계산⚠', x.id, `${e.when}: ${e.message}`]);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const clean = process.argv.includes('--clean');
  const { report: r, gen } = await runSchoolCalc({ clean, log: (m) => console.log(m) });
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  if (gen.some((g) => !g.ok)) console.log('생성 실패:', gen.filter((g) => !g.ok));
  console.log(`browserError=${r.browserError || '-'}`);
  for (const f of [...findings(r), ...logicFindings(r)]) console.log(f.join(' | '));
  if (clean) console.log(`\n버그를 고친 판: ok=${r.ok}`);
  else {
    const s = score(r);
    console.log('\n' + s.map((x) => `${x.caught ? '✅' : '❌'} ${x.id} ${x.kind} (${x.region})`).join('\n'));
    console.log(`\n잡음 ${s.filter((x) => x.caught).length}/${s.length}, ok=${r.ok}`);
  }
}
