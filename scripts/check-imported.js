// 바깥에서 만든 한 파일 HTML 앱을 가져와(importHtml) 전체 점검을 돌리고 결과를 한 줄씩 보여 준다.
// node scripts/check-imported.js 앱.html [--json] [--no-viewport]
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Project } from '../lib/project.js';
import { importHtml } from '../lib/importer.js';
import { verifyProject } from '../lib/app-verify.js';

export async function importToProject(html, name = '가져온 앱') {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-import-'));
  const p = new Project(tmp);
  const result = importHtml(html);
  await p.init({ ...result.layout, regions: [] });
  await p.saveLayout({ ...(await p.getLayout()), ...result.layout, name, regions: result.regions.map(({ html: _h, ...r }) => r) });
  for (const r of result.regions) await p.writeRegion(r.id, { html: r.html }, { backup: false });
  for (const key of ['css', 'js', 'head']) await p.writeShared(key, result.shared[key]);
  return { p, tmp };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const file = process.argv[2];
  if (!file) { console.error('사용법: node scripts/check-imported.js 앱.html [--json]'); process.exit(2); }
  const { p, tmp } = await importToProject(await fs.readFile(file, 'utf8'), path.basename(file, '.html'));
  const t0 = Date.now();
  const r = await verifyProject(p, { viewports: !process.argv.includes('--no-viewport'), viewportShots: false });
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    const ex = r.explore || {};
    console.log(`ok=${r.ok}  ${((Date.now() - t0) / 1000).toFixed(1)}s  탐색: 오류 ${ex.errorCount} · 확인 ${ex.warnCount} · 클릭 ${ex.clicks}`);
    for (const n of ex.notes || []) console.log('  메모:', n);
    if (ex.screens) console.log('  화면:', ex.screens.map((s) => s.title).join(', '));
    for (const x of ex.regions || []) {
      for (const e of x.errors) console.log(`  ❌ ${x.id} ${e.when}: ${e.message}`);
      for (const e of x.reloadReverted) console.log(`  ❌ ${x.id} ${e.when}: ${e.message}`);
      for (const e of x.security) console.log(`  ❌보안 ${x.id} ${e.when}: ${e.message}`);
      for (const l of x.logic || []) console.log(`  ${l.level === 'error' ? '❌' : '⚠'}계산 ${x.id}: ${l.message}`);
      if (x.deadButtons.length) console.log(`  ⚠ ${x.id} 반응 없음: ${x.deadButtons.join(', ')}`);
      for (const e of x.warnings) console.log(`  ⚠ ${x.id} ${e.when}: ${e.message}`);
      for (const e of x.reloadWarnings) console.log(`  ⚠ ${x.id} ${e.when}: ${e.message}`);
      console.log(`     · ${x.id}: 입력 ${x.filled} · 클릭 ${x.clicked}`);
    }
    for (const e of ex.pageErrors || []) console.log(`  ❌ 페이지 ${e.when}: ${e.message}`);
    if (r.viewport) {
      console.log(`화면 크기: 오류 ${r.viewport.errorCount} · 확인 ${r.viewport.warnCount} · 화면 ${[...new Set((r.viewport.issues || []).map((i) => i.screen))].join(', ')}`, r.viewport.error || '');
      for (const i of (r.viewport.issues || []).slice(0, 30)) console.log(`  ${i.level === 'error' ? '❌' : '⚠'} [${i.size}] ${i.screen} ${i.region}: ${i.message}`);
    }
    const s = r.security || {};
    console.log(`🛡 보안: ${JSON.stringify(s.counts || s.summary || '')}`);
    for (const f of s.findings || s.issues || []) console.log(`  ${f.level} ${f.region || ''}:${f.line || ''} ${f.title || f.message || ''}`);
  }
  await fs.rm(tmp, { recursive: true, force: true });
}
