// 임시 파일을 제 이름으로 바꾸기 (Windows 에서 잠깐 막혀도 다시 해 보기)
// Windows 는 그 파일을 누가 읽고 있으면(미리보기·백신·같은 때 오는 다른 요청) 바꾸기가 EPERM·EACCES·EBUSY 로 잠깐 막힌다.
// 2026-12-21 심박 실험 앱 시뮬: 다듬기 2/6 에서 layout.json 바꾸기가 EPERM 으로 막혀 만들기 전체가 "만들다가 멈췄어요" 로 끝났다.
// 막힘은 보통 몇십 ms 안에 풀리므로 조금씩 더 기다리며 몇 번 다시 한다 (graceful-fs 와 같은 방법). 다른 오류는 바로 알린다.
import fs from 'node:fs/promises';

const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function renameWithRetry(from, to, { platform = process.platform, rename = fs.rename, waits = [20, 50, 100, 200, 400, 800] } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await rename(from, to);
    } catch (err) {
      if (platform !== 'win32' || !BUSY.has(err?.code) || i >= waits.length) throw err;
      await sleep(waits[i]);
    }
  }
}
