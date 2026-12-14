// 시험에서 쓸 브라우저(playwright 의 chromium)를 찾아 준다. 쓸 수 없으면 null → 시험은 건너뛴다.
//
// playwright 꾸러미만 깔려 있고 브라우저 파일이 없는 컴퓨터가 있다 (설치가 막힌 곳·내려받기를 건너뛴 곳).
// 예전에는 꾸러미가 있는지만 보고 시험을 시작해서, 브라우저를 띄우다 실패하면 먼저 켜 둔 시험용 서버가 남아
// `npm test` 전체가 끝나지 않고 멈췄다. 그래서 실제로 한 번 띄워 보고, 안 되면 건너뛰게 한다.
// (test/ 아래 .js 는 모두 시험으로 실행되므로 이 파일은 불러오기만 해서는 아무것도 띄우지 않는다)
import { createRequire } from 'node:module';

export async function findChromium({ timeoutMs = 20000 } = {}) {
  let chromium = null;
  try {
    ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright'));
  } catch {
    return null; // 꾸러미가 없음
  }
  let timer;
  try {
    const launching = chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const browser = await Promise.race([
      launching,
      new Promise((_, no) => { timer = setTimeout(() => no(new Error('브라우저가 제때 뜨지 않음')), timeoutMs); }),
    ]).catch((e) => { launching.then((b) => b.close()).catch(() => {}); throw e; });
    await browser.close();
    return chromium;
  } catch {
    return null; // 브라우저 파일이 없거나 이 컴퓨터에서 뜨지 않음
  } finally {
    clearTimeout(timer);
  }
}
