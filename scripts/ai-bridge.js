#!/usr/bin/env node
// 💻 AI 연결 다리 실행: node scripts/ai-bridge.js [--port 47815] [--new-code] [--allow-origin https://내앱.web.app] [--open]
// 만든 웹앱이 이 컴퓨터에 로그인된 Gemini CLI · Claude Code · Codex 로 AI 를 부를 수 있게 한다. 창을 닫으면 꺼진다.
import { exec } from 'node:child_process';
import { startBridge, DEFAULT_PORT } from '../lib/ai-bridge.js';

const argv = process.argv.slice(2);
const val = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const allow = argv.flatMap((a, i) => (a === '--allow-origin' ? [argv[i + 1]] : []));

try {
  const b = await startBridge({
    port: val('--port') ? Number(val('--port')) : undefined,
    newCode: argv.includes('--new-code'),
    allowOrigins: allow,
    onLog: (e) => {
      if (e.kind === 'ask') console.log(`[${e.ts.slice(11, 19)}] ${e.cli} 답함 · ${e.chars}자 질문 · ${(e.ms / 1000).toFixed(1)}초${e.redacted ? ' · 비밀값 ' + e.redacted + '개 가림' : ''}`);
      else if (e.kind === 'error') console.log(`[${e.ts.slice(11, 19)}] 오류: ${e.message}`);
      else if (e.kind === 'lock') console.log(`[${e.ts.slice(11, 19)}] 틀린 연결 코드가 많아 1분 동안 잠갔습니다.`);
    },
  });
  const clis = await b.clis();
  console.log('\n💻 AI 연결 다리가 켜졌습니다:', b.url);
  console.log('\n   연결 코드:  ' + b.code + '\n');
  console.log('   만든 앱의 ⚙ AI 연결 → 💻 내 컴퓨터 AI 에 이 코드를 붙여 넣으세요 (처음 한 번).');
  for (const c of clis) console.log(`   ${c.installed ? '✓' : '✗'} ${c.label}${c.installed ? '' : '  (설치되어 있지 않음)'}`);
  if (b.allowOrigins.length) console.log('   허락한 앱 주소:', b.allowOrigins.join(', '));
  console.log('\n   AI 는 대화만 합니다 (파일·명령·웹 도구 꺼짐). 이 창을 닫으면 꺼집니다.\n');
  if (argv.includes('--open')) {
    const cmd = process.platform === 'win32' ? `start "" "${b.url}/"` : process.platform === 'darwin' ? `open "${b.url}/"` : `xdg-open "${b.url}/"`;
    exec(cmd, () => {});
  }
} catch (e) {
  if (e.code === 'EADDRINUSE') console.error(`포트 ${val('--port') || DEFAULT_PORT} 를 이미 쓰고 있습니다. 연결 다리가 벌써 켜져 있는지 확인하세요 (http://127.0.0.1:${val('--port') || DEFAULT_PORT}/).`);
  else console.error('연결 다리를 켜지 못했습니다:', e.message);
  process.exit(1);
}
