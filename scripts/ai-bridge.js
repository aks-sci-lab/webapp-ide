#!/usr/bin/env node
// 💻 AI 연결 다리 실행: node scripts/ai-bridge.js [--port 47815] [--new-code] [--allow-origin https://내앱.web.app] [--open]
// 만든 웹앱과 🌐 웹 버전 웹앱제작기가 이 컴퓨터에 로그인된 Gemini CLI · Claude Code · Codex 로 AI 를 부를 수 있게 한다.
// 창을 닫으면 꺼진다. 준비 페이지(브라우저)의 [AI 연결 끄기] 로도 끈다.
// 🪟 "AI 연결" 설치 파일(installer/ai-connect.nsi)과 웹 버전이 나눠 주는 파일 하나(webapp-ide-ai-connect.mjs)도 이 파일을 묶은 것이다.
import { exec } from 'node:child_process';
import { startBridge, DEFAULT_PORT } from '../lib/ai-bridge.js';

const argv = process.argv.slice(2);
const val = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const allow = argv.flatMap((a, i) => (a === '--allow-origin' ? [argv[i + 1]] : []));
const port = val('--port') ? Number(val('--port')) : undefined;
const openPage = (url) => {
  const cmd = process.platform === 'win32' ? `start "" "${url}/"` : process.platform === 'darwin' ? `open "${url}/"` : `xdg-open "${url}/"`;
  exec(cmd, { windowsHide: true }, () => {});
};

try {
  const b = await startBridge({
    port,
    newCode: argv.includes('--new-code'),
    allowOrigins: allow,
    onQuit: () => { console.log('\n준비 페이지에서 [AI 연결 끄기] 를 눌러 껐습니다.'); process.exit(0); },
    onLog: (e) => {
      const t = `[${e.ts.slice(11, 19)}]`;
      if (e.kind === 'ask') console.log(`${t} ${e.cli} 답함 · ${e.chars}자 질문 · ${(e.ms / 1000).toFixed(1)}초${e.redacted ? ' · 비밀값 ' + e.redacted + '개 가림' : ''}`);
      else if (e.kind === 'build') console.log(`${t} 웹앱제작기 · ${e.cli} 답함 · ${e.chars}자 · ${(e.ms / 1000).toFixed(1)}초`);
      else if (e.kind === 'pair') console.log(`${t} 웹앱제작기와 연결했습니다: ${e.origin}`);
      else if (e.kind === 'unpair') console.log(`${t} 웹앱제작기 연결을 끊었습니다.`);
      else if (e.kind === 'error') console.log(`${t} 오류: ${e.message}`);
      else if (e.kind === 'lock') console.log(`${t} 틀린 연결 코드가 많아 1분 동안 잠갔습니다.`);
    },
  });
  const clis = await b.clis();
  console.log('\n💻 AI 연결 다리가 켜졌습니다:', b.url);
  console.log('\n   연결 코드:  ' + b.code + '\n');
  console.log('   만든 앱의 ⚙ AI 연결 → 💻 내 컴퓨터 AI 에 이 코드를 붙여 넣으세요 (처음 한 번).');
  console.log('   웹 버전 웹앱제작기는 ⚙ 설정 → 💻 내 컴퓨터 AI → [연결하기] 를 누르면 허락 창이 열려요.');
  for (const c of clis) console.log(`   ${c.installed ? '✓' : '✗'} ${c.label}${c.installed ? '' : '  (설치되어 있지 않음)'}`);
  if (b.allowOrigins.length) console.log('   허락한 앱 주소:', b.allowOrigins.join(', '));
  if (b.pairings().length) console.log('   연결한 웹앱제작기:', b.pairings().map((p) => p.origin).join(', '));
  console.log('\n   AI 는 대화만 합니다 (파일·명령·웹 도구 꺼짐). 이 창을 닫으면 꺼집니다.\n');
  if (argv.includes('--open')) openPage(b.url);
} catch (e) {
  const p = port || DEFAULT_PORT;
  if (e.code === 'EADDRINUSE') {
    // 이미 켜져 있으면(두 번 누름) 그 다리의 준비 페이지만 연다
    console.error(`포트 ${p} 를 이미 쓰고 있습니다. 연결 다리가 벌써 켜져 있는지 확인하세요 (http://127.0.0.1:${p}/).`);
    if (argv.includes('--open')) { openPage(`http://127.0.0.1:${p}`); setTimeout(() => process.exit(0), 500); }
    else process.exit(1);
  } else {
    console.error('연결 다리를 켜지 못했습니다:', e.message);
    process.exit(1);
  }
}
