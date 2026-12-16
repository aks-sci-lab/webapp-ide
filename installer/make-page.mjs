// 내려받기 페이지(GitHub Pages) 만들기: node installer/make-page.mjs <나갈폴더>
// 환경 변수
//   RELEASE_VERSION  판 이름 (예: v0.1.0-20261209)
//   TRAINING_EXE     연수용 설치 파일 경로 (있으면)   TRAINING_URL  그 파일을 받는 릴리스 주소
//   DIST_EXE         배포용 설치 파일 경로 (있으면)   DIST_PASSWORD 배포용을 잠글 암호 (12글자 이상)
//   DIST_NOTE        배포용 칸 안내 글 (없으면 기본 글)
//   TRAINING_SRC · DIST_SRC  그 판을 만든 소스 폴더(git). 있으면 커밋과 최근 바뀐 것(커밋 제목)을 적는다
// 암호는 환경 변수로만 받고 어디에도 쓰지 않습니다. 배포용은 잠근 파일만 페이지에 올라갑니다.
// 🆕 설치한 제작기는 이 release.json 으로 새 판을 찾습니다 (lib/updater.js): 갈래(training·dist)마다 판 이름(tag)·
//    검사값(sha256, 잠그기 전 설치 파일)·크기·커밋·바뀐 것을 적어 두면, 제작기가 자기 갈래 칸만 보고 받습니다.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lock, unlock } from './page/unlock.js';

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
// 소스 폴더의 커밋과 최근 커밋 제목 15개 (얕게 받은 저장소면 있는 만큼)
function sourceInfo(dir) {
  if (!dir) return {};
  try {
    const out = execFileSync('git', ['-C', dir, 'log', '-n', '15', '--format=%H%x09%cI%x09%s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const rows = out.split('\n').filter(Boolean).map((line) => {
      const [sha, date, ...title] = line.split('\t');
      return { sha, date, title: title.join('\t') };
    });
    return rows.length ? { commit: rows[0].sha, notes: rows.map(({ date, title }) => ({ date, title })) } : {};
  } catch {
    return {};
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2];
if (!out) { console.error('사용: node installer/make-page.mjs <나갈폴더>'); process.exit(2); }
const env = process.env;
await fs.mkdir(out, { recursive: true });
for (const f of ['index.html', 'unlock.js']) await fs.copyFile(path.join(here, 'page', f), path.join(out, f));
await fs.writeFile(path.join(out, '.nojekyll'), '');

const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const version = env.RELEASE_VERSION || 'v?';
const info = { version, date: kst, update: 1, training: null, dist: null };

if (env.TRAINING_EXE) {
  const bytes = await fs.readFile(env.TRAINING_EXE);
  info.training = { name: path.basename(env.TRAINING_EXE), url: env.TRAINING_URL || path.basename(env.TRAINING_EXE), size: bytes.length, tag: version, sha256: sha256(bytes), ...sourceInfo(env.TRAINING_SRC) };
}
if (env.DIST_EXE) {
  const pw = env.DIST_PASSWORD || '';
  if (pw.length < 12) { console.error('DIST_PASSWORD 가 없거나 12글자보다 짧아서 배포용을 잠글 수 없어요'); process.exit(2); }
  const bytes = new Uint8Array(await fs.readFile(env.DIST_EXE));
  const locked = await lock(bytes, pw);
  const back = await unlock(locked, pw); // 잠근 것이 다시 풀리는지 바로 확인
  if (Buffer.compare(Buffer.from(back), Buffer.from(bytes)) !== 0) { console.error('잠근 파일을 다시 풀어 보니 달라요'); process.exit(1); }
  await fs.writeFile(path.join(out, 'dist.locked'), locked);
  info.dist = { name: path.basename(env.DIST_EXE), file: 'dist.locked', size: bytes.length, lockedSize: locked.length, note: env.DIST_NOTE || undefined, tag: version, sha256: sha256(bytes), ...sourceInfo(env.DIST_SRC) };
}
await fs.writeFile(path.join(out, 'release.json'), JSON.stringify(info, null, 2));
console.log(`내려받기 페이지: ${out} (연수용 ${info.training ? '있음' : '없음'}, 배포용 ${info.dist ? '잠금' : '없음'})`);
