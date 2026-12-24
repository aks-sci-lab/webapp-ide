// 과목 모듈 시험용: 모듈만 붙인 작은 앱 페이지 (빌드한 앱과 같은 런타임·CSS)
import { RUNTIME } from '../../lib/build.js';
import { skillsRuntime, skillsCss } from '../../public/skills.js';
import { designCssBlock } from '../../public/guide.js';

export function studyPage(ids, body, js, { mood = 'fresh', title = '과목 모듈 시험' } = {}) {
  const sk = { enabled: ids };
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>${skillsCss(sk)}</style><style>${designCssBlock({ mood })} body { margin: 0; padding: 12px; }</style></head><body>${body}
<script>${RUNTIME}</script><script>${skillsRuntime(sk)}</script><script>${js}</script><script>__ideApp.__markReady();</script></body></html>`;
}
// 가운데 자리
export const mid = async (loc) => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
export async function dragTo(page, from, to) {
  await page.mouse.move(...from); await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
  await page.mouse.move(...to, { steps: 3 }); await page.mouse.up();
}
