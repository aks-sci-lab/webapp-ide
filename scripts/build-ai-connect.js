#!/usr/bin/env node
// 💻 "AI 연결" 파일 하나 만들기: node scripts/build-ai-connect.js [출력 파일]  (기본 dist-ai-connect/webapp-ide-ai-connect.mjs)
// scripts/ai-bridge.js 를 node 로 바로 돌릴 수 있는 한 파일로 묶습니다 (lib/web-bundle.js 의 bundleAiConnect).
// 윈도우용 "AI 연결" 설치 파일(installer/build-ai-connect.sh)이 이 명령으로 만든 파일을 넣습니다.
// 웹 버전(npm run build:web)은 같은 파일을 dist-web/ai-connect/ 에 함께 넣습니다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleAiConnect, AI_CONNECT_FILE } from '../lib/web-bundle.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist-ai-connect', AI_CONNECT_FILE));
try {
  const code = await bundleAiConnect();
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, code, 'utf8');
  console.log(out);
} catch (e) {
  console.error('AI 연결 파일을 만들지 못했어요:', e.message);
  process.exit(1);
}
