// AI 중계기: 도구가 보내는 프롬프트를 파일로 내놓고, 다른 곳(사람·다른 AI 세션)이 쓴 답을 받아 돌려주는 OpenAI 호환 서버.
// API 키 없이 진짜 모델(예: 소넷 세션)이 도구의 실제 프롬프트를 받아 코드를 쓰게 할 때 쓴다.
//   서버: relayAi(dir) → { url, server, calls }   (설정에서 provider 'local', localUrl = url)
//   답하는 쪽:
//     node scripts/ai-relay.js next <dir> [초]   다음 질문을 기다렸다가 파일 경로를 알려 준다 (끝나면 "DONE")
//     질문 q-001.md 를 읽고 → 답을 a-001.md 로 저장 (영역 코드는 ```html / ```css / ```js 블록 셋)
//   route(system, user) → '하위 폴더 이름' 을 주면 질문 종류별로 다른 폴더에 내놓는다 (예: 계획은 plan/, 실행은 exec/ → 다른 모델이 답함)
// 계획(설계) 단계 프롬프트인지: 길잡이 질문·워크로드 다듬기·배치 설계·지시 분배·수정 계획·뼈대·배치 고치기·대화 판단
export const PLAN_SYSTEM_RE = /기획 도우미|웹앱 아키텍트|웹앱 리드 개발자|총괄하는 리드 개발자|와이어프레임 디자이너|UI 레이아웃 디자이너|AI 개발 파트너/;
export const routePlanExec = (system) => (PLAN_SYSTEM_RE.test(String(system).slice(0, 300)) ? 'plan' : 'exec');
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function relayAi(dir, { model = 'relay-model', waitMs = 30 * 60 * 1000, route = null } = {}) {
  await fs.mkdir(dir, { recursive: true });
  const calls = [];
  // 같은 폴더로 다시 띄우면 번호를 이어서 센다 (001 부터 다시 세면 지난 답 a-001.md 가 새 질문의 답으로 쓰임)
  let n = 0;
  try { for (const f of fsSync.readdirSync(dir, { recursive: true })) { const m = /(?:^|[\\/])[qa]-(\d+)\.md$/.exec(String(f)); if (m) n = Math.max(n, Number(m[1])); } } catch {}
  const server = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url.endsWith('/models')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: model }] }));
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const text = (m) => (Array.isArray(m?.content) ? m.content.map((p) => p.text || '[그림]').join('\n') : String(m?.content || ''));
    const system = text(body.messages?.find((m) => m.role === 'system'));
    const user = text(body.messages?.find((m) => m.role === 'user'));
    const id = String(++n).padStart(3, '0');
    const region = user.match(/^ID: (\S+)$/m)?.[1] || (/시나리오 테스트/.test(user) ? 'tests' : '?');
    const lane = route ? route(system, user) : '';
    const qdir = lane ? path.join(dir, lane) : dir;
    await fs.mkdir(qdir, { recursive: true });
    calls.push({ id, region, ...(lane ? { lane, system: system.split('\n')[0].slice(0, 60) } : {}) });
    await fs.writeFile(path.join(qdir, `q-${id}.md`), `<!-- region: ${region} -->\n# SYSTEM\n${system}\n\n# USER\n${user}\n`, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    const ping = setInterval(() => res.write(': waiting\n\n'), 15000);
    const ans = path.join(qdir, `a-${id}.md`);
    let reply = '';
    for (const t0 = Date.now(); Date.now() - t0 < waitMs; await sleep(500)) {
      try {
        reply = await fs.readFile(ans, 'utf8');
        if (reply.trim()) { await sleep(300); reply = await fs.readFile(ans, 'utf8'); break; }
      } catch {}
    }
    clearInterval(ping);
    if (!reply.trim()) reply = '시간 안에 답을 받지 못했습니다.';
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply }, finish_reason: 'stop' }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: Math.round((system.length + user.length) / 3), completion_tokens: Math.round(reply.length / 3) } })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/v1`, calls, model })));
}

// 답이 아직 없는 가장 앞 질문 (없으면 null)
export function pendingQuestion(dir) {
  const files = fsSync.existsSync(dir) ? fsSync.readdirSync(dir) : [];
  for (const f of files.filter((x) => /^q-\d+\.md$/.test(x)).sort()) {
    const id = f.slice(2, -3);
    if (!files.includes(`a-${id}.md`)) return { id, q: path.join(dir, f), a: path.join(dir, `a-${id}.md`) };
  }
  return null;
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === 'next') {
  const dir = path.resolve(process.argv[3] || '.');
  const until = Date.now() + Number(process.argv[4] || 600) * 1000;
  for (;;) {
    const p = pendingQuestion(dir);
    if (p) {
      const head = fsSync.readFileSync(p.q, 'utf8').split('\n')[0];
      console.log(`QUESTION ${p.id} ${head}\n읽을 파일: ${p.q}\n답 저장할 파일: ${p.a}`);
      break;
    }
    if (fsSync.existsSync(path.join(dir, 'DONE')) || fsSync.existsSync(path.join(dir, '..', 'DONE'))) { console.log('DONE'); break; }
    if (Date.now() > until) { console.log('TIMEOUT (아직 질문 없음, 다시 실행하세요)'); break; }
    await sleep(1000);
  }
}
