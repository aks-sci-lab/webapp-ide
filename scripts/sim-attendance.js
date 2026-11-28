// 시뮬레이션 #5 "우리 반 출결부": 심은 버그 없이 진짜 AI 가 도구의 보통 흐름으로 출결 앱을 만든다.
// 서버를 켜고 → AI 설정 → 새 프로젝트 → 화면 4개 레이아웃 → 스킬 켜기 → 영역마다 ⚡ 바이브 코딩(자동 검사·재시도 그대로)
// → 🧪 AI 테스트 만들기(/api/tests/generate) → ✅ 전체 점검(/api/verify). 만든 프로젝트 폴더와 점검 결과를 out 폴더에 남긴다.
// AI 고르기:
//   ANTHROPIC_API_KEY 가 있으면 도구의 Claude 연결로 claude-sonnet-5-5 를 바로 쓴다.
//   --relay <폴더> 를 주면 프롬프트를 그 폴더에 파일로 내놓고 답을 기다린다 (scripts/ai-relay.js, 키 없이 소넷 세션이 답함).
// node scripts/sim-attendance.js --out <폴더> [--relay <폴더>] [--model claude-sonnet-5-5]
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LAYOUT, PROMPTS, PROJECT_REQUEST, SKILLS } from '../test/fixtures/attendance-app.js';
import { relayAi } from './ai-relay.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// fetch 는 5분 동안 답이 없으면 끊으므로(진짜 AI 는 오래 걸린다) 시간 제한 없는 http 로 부른다
function call(base, method, p, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + p);
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request(u, { method, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const t = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode >= 400) reject(new Error(`${method} ${p} → ${res.statusCode}: ${t.slice(0, 300)}`));
        else resolve(t);
      });
    });
    req.setTimeout(0);
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const api = async (...a) => JSON.parse(await call(...a));

export async function runAttendance({ out, relayDir = '', model = 'claude-sonnet-5-5', log = () => {} } = {}) {
  await fs.mkdir(out, { recursive: true });
  const relay = relayDir ? await relayAi(relayDir, { model }) : null;
  const key = process.env.ANTHROPIC_API_KEY || '';
  if (!relay && !key) throw new Error('ANTHROPIC_API_KEY 가 없습니다. --relay <폴더> 로 다른 세션이 답하게 하세요.');
  const port = 5900 + Math.floor(Math.random() * 300);
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(out, 'projects'), LOGS_DIR: path.join(out, 'logs'), SETTINGS_PATH: path.join(out, 'settings.json') },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
      if (i > 80) throw new Error('서버가 켜지지 않았습니다');
      await new Promise((r) => setTimeout(r, 150));
    }
    await api(base, 'PUT', '/api/settings', relay
      ? { provider: 'local', localUrl: relay.url, localKey: 'relay', localModel: model }
      : { provider: 'claude', model, apiKey: key });
    await api(base, 'POST', '/api/projects', { name: 'attendance' });
    await api(base, 'PUT', '/api/layout', { ...(await api(base, 'GET', '/api/layout')), ...LAYOUT, appPrompt: PROJECT_REQUEST });
    await api(base, 'PUT', '/api/skills', { enabled: SKILLS });
    // 화면 사이 자료를 먼저 만드는 영역부터 (명단·일정 → 입력·가져오기 → 통계 → 탭)
    const order = ['att-roster', 'att-calendar', 'att-entry', 'att-import', 'att-month', 'att-term', 'nav-daily', 'nav-month', 'nav-term', 'nav-setup'];
    const gen = [];
    for (const id of order) {
      const t0 = Date.now();
      const lines = (await call(base, 'POST', `/api/regions/${id}/generate`, { request: PROMPTS[id], projectRequest: PROJECT_REQUEST })).trim().split('\n').map((l) => JSON.parse(l));
      const done = lines.find((e) => e.type === 'done');
      const err = lines.find((e) => e.type === 'error');
      const retries = lines.filter((e) => e.type === 'delta' && /🔁/.test(e.text)).map((e) => e.text.trim());
      gen.push({ id, ok: Boolean(done), attempt: done?.attempt, error: err?.message, retries, sec: Math.round((Date.now() - t0) / 1000) });
      log(`⚡ ${id}: ${done ? `저장 (시도 ${done.attempt})` : `실패 ${err?.message}`} ${Math.round((Date.now() - t0) / 1000)}초`);
    }
    let tests = { tests: [] };
    try {
      tests = await api(base, 'POST', '/api/tests/generate', { depth: 'deep' });
      log(`🧪 AI 테스트 ${tests.tests.length}개`);
    } catch (e) {
      log(`🧪 AI 테스트 만들기 실패: ${e.message}`);
    }
    if (relay) await fs.writeFile(path.join(relayDir, 'DONE'), '');
    const t0 = Date.now();
    const report = await api(base, 'POST', '/api/verify', {});
    log(`✅ 전체 점검 ${((Date.now() - t0) / 1000).toFixed(1)}초 ok=${report.ok}`);
    await fs.writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
    await fs.writeFile(path.join(out, 'gen.json'), JSON.stringify({ gen, tests: tests.tests, aiCalls: relay?.calls }, null, 2));
    return { report, gen, tests: tests.tests, projectDir: path.join(out, 'projects', 'attendance') };
  } finally {
    child.kill();
    relay?.server.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
  const out = path.resolve(arg('--out') || 'sim-attendance-out');
  const relayDir = arg('--relay') ? path.resolve(arg('--relay')) : '';
  const { report: r, gen } = await runAttendance({ out, relayDir, model: arg('--model') || 'claude-sonnet-5-5', log: (m) => console.log(m) });
  if (gen.some((g) => !g.ok)) console.log('생성 실패:', gen.filter((g) => !g.ok));
  const { findings } = await import('./sim-class-hub.js');
  const { logicFindings } = await import('./sim-school-calc.js');
  for (const f of [...findings(r), ...logicFindings(r)]) console.log(f.join(' | '));
  console.log(`\nok=${r.ok} 결과: ${path.join(out, 'report.json')}`);
}
