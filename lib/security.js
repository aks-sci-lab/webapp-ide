// 🛡 보안 점검 (서버 쪽): 프로젝트 영역 코드 · 완성된 HTML · 가져온 HTML 파일을 살펴본다
// 점검 규칙은 브라우저 전용 빌드와 함께 쓰려고 public/security-check.js 에 있다
import * as acorn from 'acorn';
import { flatten, isContainer } from '../public/tree.js';
import { createSecurityChecker, formatSecurityReport } from '../public/security-check.js';

export const securityChecker = createSecurityChecker(acorn);
export { formatSecurityReport };

// 프로젝트의 영역 코드(script.js · view.html) · 공통 app.js · head.html 를 영역별로 점검한다.
// builtHtml 을 주면 완성본의 <script src>·<link> 같은 바깥 자원도 본다 (오프라인 내보내기면 이미 파일 안에 들어가 있음)
export async function projectSecuritySources(project) {
  const layout = await project.getLayout();
  const leaves = flatten(layout).filter((e) => !isContainer(e.region)).map((e) => e.region);
  const sources = [];
  for (const r of leaves) {
    const f = await project.readRegion(r.id);
    sources.push({ name: `영역 ${r.id}`, region: r.id, kind: 'js', code: f.js });
    sources.push({ name: `영역 ${r.id} 화면`, region: r.id, kind: 'html', code: f.html });
  }
  sources.push({ name: '공통 app.js', kind: 'js', code: await project.readShared('js') });
  sources.push({ name: '공통 head.html', kind: 'html', code: await project.readShared('head') });
  return sources;
}

export async function checkProjectSecurity(project, { builtHtml = '', fileName = 'index.html' } = {}) {
  return securityChecker.check({ sources: await projectSecuritySources(project), resourceHtml: builtHtml, fileName });
}

export function checkHtmlSecurity(html, fileName = 'index.html') {
  return securityChecker.check({ html, fileName });
}

// 명령줄: node lib/security.js 파일.html [--json]
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href) {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!files.length) {
    console.log('사용법: node lib/security.js 앱.html [--json]');
    process.exit(2);
  }
  let worst = 0;
  for (const f of files) {
    const r = checkHtmlSecurity(await fs.readFile(f, 'utf8'), path.basename(f));
    if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
    else console.log(`\n■ ${f}\n` + formatSecurityReport(r, { max: 100 }));
    worst = Math.max(worst, r.counts.high ? 1 : 0);
  }
  process.exit(worst);
}
