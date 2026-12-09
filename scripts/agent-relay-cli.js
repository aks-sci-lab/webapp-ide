#!/usr/bin/env node
// 🧠 통째로 맡기기 중계 "CLI": 진짜 Claude Code 대신, 파일 도구가 있는 다른 AI 세션(또는 사람)이 프로젝트 폴더를 직접 고치게 한다.
// 제작기가 이 스크립트를 구독 CLI 처럼 부르면:
//   1) 표준입력으로 받은 지침을 $AGENT_RELAY_DIR/agent-q-NNN.md 로 내놓는다 (첫 줄: <!-- cwd: 프로젝트 폴더 -->)
//   2) 같은 폴더에 agent-a-NNN.md 가 (비어 있지 않게) 생길 때까지 기다린다 (최대 40분)
//   3) 그 답(선생님이 읽을 요약)을 출력하고 끝난다 → 제작기가 바뀐 파일을 비교·검사·되돌리기
// 쓰는 법 (settings.json — 시험용, 화면에는 없음):
//   "provider": "cli", "agentCommand": "node", "agentArgs": "\"<제작기 폴더>/scripts/agent-relay-cli.js\""
//   그리고 제작기를 AGENT_RELAY_DIR=/tmp/agent-relay 로 실행.
// 답하는 쪽: agent-q-NNN.md 를 읽고, cwd 의 파일을 지침대로 직접 고친 뒤, 요약을 agent-a-NNN.md 에 쓴다.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.env.AGENT_RELAY_DIR;
if (!dir) {
  process.stderr.write('AGENT_RELAY_DIR 환경 변수가 필요합니다 (질문·답 파일을 둘 폴더)\n');
  process.exit(2);
}
const WAIT_MS = Number(process.env.AGENT_RELAY_WAIT_MS) || 40 * 60 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 표준입력이 끝나지 않으면 1분 뒤 포기 (터미널에서 그냥 실행했을 때 멈추지 않게)
function readStdin() {
  return new Promise((resolve, reject) => {
    let input = '';
    const t = setTimeout(() => reject(new Error('표준입력이 1분 안에 끝나지 않았습니다')), 60000);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { input += c; });
    process.stdin.on('end', () => { clearTimeout(t); resolve(input); });
  });
}

async function main() {
  const prompt = await readStdin();
  fs.mkdirSync(dir, { recursive: true });
  // 다음 번호: 이미 있는 질문 파일 중 가장 큰 번호 + 1 (같은 번호를 두 곳이 잡지 않게 wx 로 만든다)
  let n = Math.max(0, ...fs.readdirSync(dir).map((f) => Number(/^agent-q-(\d+)\.md$/.exec(f)?.[1] || 0))) + 1;
  let qPath;
  for (;; n++) {
    qPath = path.join(dir, `agent-q-${String(n).padStart(3, '0')}.md`);
    try { fs.writeFileSync(qPath, `<!-- cwd: ${process.cwd()} -->\n${prompt}`, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  const aPath = path.join(dir, `agent-a-${String(n).padStart(3, '0')}.md`);
  process.stderr.write(`질문: ${qPath}\n답을 기다리는 곳: ${aPath}\n`);
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    try {
      const a = fs.readFileSync(aPath, 'utf8');
      if (a.trim()) {
        await sleep(300); // 쓰는 중일 수 있어 잠깐 기다렸다 다시 읽음
        process.stdout.write(fs.readFileSync(aPath, 'utf8'));
        return;
      }
    } catch {}
    await sleep(1000);
  }
  process.stderr.write(`${Math.round(WAIT_MS / 60000)}분 안에 답(${aPath})이 오지 않았습니다\n`);
  process.exit(1);
}

main().catch((e) => { process.stderr.write(`${e.message}\n`); process.exit(1); });
