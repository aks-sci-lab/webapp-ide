// 내려받기 페이지(GitHub Pages) 만들기: node installer/make-page.mjs <나갈폴더>
// 환경 변수
//   RELEASE_VERSION  판 이름 (예: v0.1.0-20261209)
//   TRAINING_EXE     연수용 설치 파일 경로 (있으면)   TRAINING_URL  그 파일을 받는 릴리스 주소
//   DIST_EXE         배포용 설치 파일 경로 (있으면)   DIST_PASSWORD 배포용을 잠글 암호 (12글자 이상)
//   DIST_NOTE        배포용 칸 안내 글 (없으면 기본 글)
// 암호는 환경 변수로만 받고 어디에도 쓰지 않습니다. 배포용은 잠근 파일만 페이지에 올라갑니다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lock, unlock } from './page/unlock.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out) { console.error('사용: node installer/make-page.mjs <나갈폴더>'); process.exit(2); }
const env = process.env;
await fs.mkdir(out, { recursive: true });
for (const f of ['index.html', 'unlock.js']) await fs.copyFile(path.join(here, 'page', f), path.join(out, f));
await fs.writeFile(path.join(out, '.nojekyll'), '');

const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const info = { version: env.RELEASE_VERSION || 'v?', date: kst, training: null, dist: null };

if (env.TRAINING_EXE) {
  const st = await fs.stat(env.TRAINING_EXE);
  info.training = { name: path.basename(env.TRAINING_EXE), url: env.TRAINING_URL || path.basename(env.TRAINING_EXE), size: st.size };
}
if (env.DIST_EXE) {
  const pw = env.DIST_PASSWORD || '';
  if (pw.length < 12) { console.error('DIST_PASSWORD 가 없거나 12글자보다 짧아서 배포용을 잠글 수 없어요'); process.exit(2); }
  const bytes = new Uint8Array(await fs.readFile(env.DIST_EXE));
  const locked = await lock(bytes, pw);
  const back = await unlock(locked, pw); // 잠근 것이 다시 풀리는지 바로 확인
  if (Buffer.compare(Buffer.from(back), Buffer.from(bytes)) !== 0) { console.error('잠근 파일을 다시 풀어 보니 달라요'); process.exit(1); }
  await fs.writeFile(path.join(out, 'dist.locked'), locked);
  info.dist = { name: path.basename(env.DIST_EXE), file: 'dist.locked', size: bytes.length, lockedSize: locked.length, note: env.DIST_NOTE || undefined };
}
await fs.writeFile(path.join(out, 'release.json'), JSON.stringify(info, null, 2));
console.log(`내려받기 페이지: ${out} (연수용 ${info.training ? '있음' : '없음'}, 배포용 ${info.dist ? '잠금' : '없음'})`);
