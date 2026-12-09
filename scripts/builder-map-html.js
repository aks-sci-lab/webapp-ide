// 🗺 제작기 지도 → 사람이 보는 한 파일 HTML: node scripts/builder-map-html.js [출력.html]
// 휴대폰처럼: 위에서 묶음 고르기 → 카드 누르면 아래에서 시트가 올라와 입구·파일·주소·AI·저장 파일·이어진 기능을 보여 준다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanFacts, checkMap, loadMap } from '../lib/builder-map.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || path.join(root, 'dist', 'builder-map.html');
const map = loadMap(root);
const facts = scanFacts(root);
const check = checkMap(map, facts);
const data = { ...map, check: { routes: facts.routes.length, files: facts.files.length, purposes: facts.purposes, uncalled: check.uncalledRoutes, unroutedAi: check.unroutedAi }, builtAt: new Date().toISOString().slice(0, 10) };

const html = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>웹앱제작기 기능 지도</title>
<meta name="claude:search" content="웹앱제작기(AI 웹앱 만들기 도구) 자체의 기능 지도. 기능 카드를 누르면 아래 시트로 화면 입구, 파일, 서버 주소, AI 호출, 저장 파일, 이어진 기능이 나온다. 흐름 그림과 겹치거나 쪼개진 곳, 안 쓰는 길 같은 고칠 것 목록이 있다. 시스템 구조도, 아키텍처 맵.">
<style>
:root{--bg:#f6f7fb;--card:#fff;--text:#1d2433;--muted:#667085;--line:#e4e7ec;--pri:#3b5bdb;--dup:#e8590c;--frag:#7048e8;--cost:#0c8599;--dead:#868e96;--weak:#c2255c}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Malgun Gothic",sans-serif;background:var(--bg);color:var(--text)}
header{position:sticky;top:0;z-index:5;background:var(--bg);padding:12px 14px 6px;border-bottom:1px solid var(--line)}
h1{font-size:18px;margin:0 0 2px}.sub{color:var(--muted);font-size:13px}
.tabs{display:flex;gap:6px;margin-top:8px}.tabs button{flex:1;border:1px solid var(--line);background:#fff;border-radius:999px;padding:8px;font:inherit;font-weight:600;cursor:pointer}
.tabs button.on{background:var(--pri);color:#fff;border-color:var(--pri)}
.chips{display:flex;gap:6px;overflow-x:auto;padding:8px 0 4px;scrollbar-width:none}.chips button{flex:none;border:1px solid var(--line);background:#fff;border-radius:999px;padding:5px 12px;font:inherit;font-size:13px;cursor:pointer}
.chips button.on{border-color:var(--pri);color:var(--pri);font-weight:700}
main{padding:12px 14px 80px;max-width:1100px;margin:0 auto}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;cursor:pointer;transition:transform .1s;position:relative}
.card:active{transform:scale(.98)}.card h3{margin:0 0 4px;font-size:15px}.card p{margin:0;color:var(--muted);font-size:13px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.card .meta{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.pill{font-size:11px;border-radius:999px;padding:1px 8px;background:#eef2ff;color:var(--pri)}
.pill.ai{background:#fff4e6;color:#d9480f}.pill.warn{background:#fff0f6;color:var(--weak)}
.card.hl{outline:3px solid var(--dup)}
.gtitle{margin:18px 0 8px;font-size:14px;color:var(--muted);font-weight:700}
.flow{background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px;overflow-x:auto}
.flow svg{display:block;min-width:760px}
.fnode{cursor:pointer}.fnode rect{fill:#fff;stroke:var(--line);stroke-width:1.5}.fnode:hover rect{stroke:var(--pri)}
.fnode text{font-size:13px;fill:var(--text)}
.finding{background:#fff;border:1px solid var(--line);border-left:6px solid var(--muted);border-radius:12px;padding:12px;margin-bottom:10px;cursor:pointer}
.finding h3{margin:0 0 4px;font-size:15px}.finding .ev{color:var(--muted);font-size:13px;margin:4px 0}.finding .fx{font-size:13px}
.k-dup{border-left-color:var(--dup)}.k-fragment{border-left-color:var(--frag)}.k-cost{border-left-color:var(--cost)}.k-dead{border-left-color:var(--dead)}.k-weak{border-left-color:var(--weak)}
.kind{font-size:11px;font-weight:700;border-radius:6px;padding:1px 6px;color:#fff;margin-right:6px}
.st{float:right;font-size:12px;color:var(--muted)}
.sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.35);opacity:0;pointer-events:none;transition:opacity .2s;z-index:9}
.sheet{position:fixed;left:0;right:0;bottom:0;max-height:85vh;overflow:auto;background:#fff;border-radius:18px 18px 0 0;padding:6px 16px 24px;transform:translateY(100%);transition:transform .25s;z-index:10;max-width:760px;margin:0 auto}
.open .sheet-bg{opacity:1;pointer-events:auto}.open .sheet{transform:none}
.grab{width:44px;height:5px;border-radius:3px;background:#d0d5dd;margin:6px auto 10px}
.sheet h2{margin:0 0 4px;font-size:18px}.sheet dl{margin:10px 0}.sheet dt{font-weight:700;font-size:13px;margin-top:10px;color:var(--muted)}
.sheet dd{margin:4px 0 0}.sheet code{font-size:12px;background:#f2f4f7;border-radius:6px;padding:1px 6px;display:inline-block;margin:2px 2px 0 0;word-break:break-all}
.link{border:1px solid var(--line);background:#fff;border-radius:999px;padding:3px 10px;margin:2px;font:inherit;font-size:13px;cursor:pointer}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}.stat{background:#fff;border:1px solid var(--line);border-radius:12px;padding:8px;text-align:center}.stat b{display:block;font-size:20px}
.stat span{font-size:12px;color:var(--muted)}
@media(max-width:560px){.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body>
<header><h1>🗺 웹앱제작기 기능 지도</h1><div class="sub" id="sub"></div>
<div class="tabs"><button data-tab="map" class="on">기능</button><button data-tab="flow">흐름</button><button data-tab="find">문제·고칠 것</button></div>
<div class="chips" id="chips"></div></header>
<main id="main"></main>
<div id="sheetWrap"><div class="sheet-bg" id="sheetBg"></div><div class="sheet" id="sheet"></div></div>
<script>
const D = ${JSON.stringify(data).replace(/</g, '\\u003c')};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const F = Object.fromEntries(D.features.map((f) => [f.id, f]));
const G = Object.fromEntries(D.groups.map((g) => [g.id, g]));
const KIND = { dup: ['겹침', 'var(--dup)'], fragment: ['쪼개짐', 'var(--frag)'], cost: ['AI 낭비', 'var(--cost)'], dead: ['안 쓰는 길', 'var(--dead)'], weak: ['약한 곳', 'var(--weak)'] };
let tab = 'map', group = 'all', hl = new Set();
const findingsOf = (id) => (D.findings || []).filter((x) => x.features.includes(id));
document.getElementById('sub').textContent = '기능 ' + D.features.length + '개 · 서버 주소 ' + D.check.routes + '개 · 파일 ' + D.check.files + '개 · AI 호출 목적 ' + D.check.purposes.length + '개 · ' + D.builtAt;
function chips() {
  const el = document.getElementById('chips');
  el.hidden = tab !== 'map';
  el.innerHTML = '<button data-g="all" class="' + (group === 'all' ? 'on' : '') + '">전체</button>' + D.groups.map((g) => '<button data-g="' + g.id + '" class="' + (group === g.id ? 'on' : '') + '">' + g.icon + ' ' + esc(g.title) + '</button>').join('');
}
function card(f) {
  const n = findingsOf(f.id).filter((x) => x.status === 'open').length;
  return '<div class="card' + (hl.has(f.id) ? ' hl' : '') + '" data-f="' + f.id + '"><h3>' + f.icon + ' ' + esc(f.title) + '</h3><p>' + esc(f.what) + '</p><div class="meta">' +
    '<span class="pill">입구 ' + (f.ui || []).length + '</span><span class="pill">주소 ' + (f.routes || []).length + '</span>' +
    ((f.ai || []).length ? '<span class="pill ai">AI ' + f.ai.length + '</span>' : '') + (n ? '<span class="pill warn">문제 ' + n + '</span>' : '') + '</div></div>';
}
function flowSvg() {
  const N = [['guide', 20, 30], ['import', 20, 110], ['workflow', 200, 30], ['layout-canvas', 380, 30], ['skeleton', 380, 110], ['region-build', 560, 70], ['verify', 740, 30], ['export', 740, 110], ['chat', 200, 190], ['project-plan', 380, 190], ['layout-ai', 380, 270], ['app-map', 20, 270], ['design', 560, 190], ['skills', 560, 270], ['module-edit', 740, 270]];
  const pos = Object.fromEntries(N.map(([id, x, y]) => [id, [x, y]]));
  const W = 150, H = 44;
  let lines = '';
  for (const [id] of N) for (const to of F[id].next || []) if (pos[to]) {
    const [x1, y1] = pos[id], [x2, y2] = pos[to];
    const a = [x1 + W, y1 + H / 2], b = [x2, y2 + H / 2];
    if (x2 < x1) continue; // 되돌아가는 화살표는 그리지 않음 (자세히 시트의 '여기로 오는 기능'에)
    if (x2 === x1) { a[0] = b[0] = x1 + W / 2; a[1] = y1 + (y2 > y1 ? H : 0); b[1] = y2 + (y2 > y1 ? 0 : H); lines += '<path d="M' + a + ' L' + b + '" fill="none" stroke="#98a2b3" stroke-width="1.5" marker-end="url(#ar)"/>'; continue; }
    lines += '<path d="M' + a + ' C' + (a[0] + 40) + ',' + a[1] + ' ' + (b[0] - 40) + ',' + b[1] + ' ' + b + '" fill="none" stroke="#98a2b3" stroke-width="1.5" marker-end="url(#ar)"/>';
  }
  const nodes = N.map(([id, x, y]) => { const f = F[id]; const bad = findingsOf(id).length; return '<g class="fnode" data-f="' + id + '"><rect x="' + x + '" y="' + y + '" width="' + W + '" height="' + H + '" rx="10"' + (bad ? ' style="stroke:var(--dup)"' : '') + '/><text x="' + (x + 10) + '" y="' + (y + 27) + '">' + f.icon + ' ' + esc(f.title.length > 11 ? f.title.slice(0, 11) + '…' : f.title) + '</text></g>'; }).join('');
  return '<svg viewBox="0 0 910 330" width="100%"><defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#98a2b3"/></marker></defs>' + lines + nodes + '</svg>';
}
function render() {
  chips();
  const m = document.getElementById('main');
  if (tab === 'map') {
    const list = D.features.filter((f) => group === 'all' || f.group === group);
    const byG = D.groups.filter((g) => list.some((f) => f.group === g.id));
    m.innerHTML = byG.map((g) => '<div class="gtitle">' + g.icon + ' ' + esc(g.title) + '</div><div class="grid">' + list.filter((f) => f.group === g.id).map(card).join('') + '</div>').join('');
  } else if (tab === 'flow') {
    m.innerHTML = '<p class="sub">화살표 = 다음에 이어지는 기능. 주황 테두리 = 고칠 것이 있는 기능. 상자를 누르면 자세히.</p><div class="flow">' + flowSvg() + '</div>' +
      '<div class="gtitle">AI 를 부르는 곳 (목적 → 기능)</div><div class="grid">' + D.features.filter((f) => (f.ai || []).length).map((f) => '<div class="card" data-f="' + f.id + '"><h3>' + f.icon + ' ' + esc(f.title) + '</h3><div class="meta">' + f.ai.map((a) => '<span class="pill ai">' + esc(a) + '</span>').join('') + '</div></div>').join('') + '</div>';
  } else {
    const fs = D.findings || [];
    const counts = Object.keys(KIND).map((k) => [k, fs.filter((x) => x.kind === k).length]);
    m.innerHTML = '<div class="stats">' + [['전체', fs.length], ['PR 로 고침', fs.filter((x) => x.status === 'done' || /^pr/.test(x.status)).length], ['남음', fs.filter((x) => x.status === 'open').length], ['시뮬레이션에서', fs.filter((x) => x.source !== 'code').length]].map(([a, b]) => '<div class="stat"><b>' + b + '</b><span>' + a + '</span></div>').join('') + '</div>' +
      '<p class="sub">' + counts.filter(([, n]) => n).map(([k, n]) => '<span class="kind" style="background:' + KIND[k][1] + '">' + KIND[k][0] + ' ' + n + '</span>').join('') + '</p>' +
      fs.map((x) => '<div class="finding k-' + x.kind + '" data-find="' + x.id + '"><span class="st">' + (x.status === 'done' ? '✅ 고침' : x.status === 'pr' ? '🔧 이 PR(#20)' : /^pr\d+$/.test(x.status) ? '🔧 PR #' + x.status.slice(2) : '⏳ 남음') + '</span><h3><span class="kind" style="background:' + KIND[x.kind][1] + '">' + KIND[x.kind][0] + '</span>' + esc(x.id + ' ' + x.title) + '</h3><div class="ev">' + esc(x.evidence) + '</div><div class="fx">👉 ' + esc(x.fix) + '</div><div class="meta">' + x.features.map((id) => '<button class="link" data-f="' + id + '">' + F[id].icon + ' ' + esc(F[id].title) + '</button>').join('') + (x.source !== 'code' ? '<span class="pill">' + esc(x.source) + '</span>' : '') + '</div></div>').join('');
  }
}
const list = (arr) => (arr || []).map((x) => '<code>' + esc(x) + '</code>').join(' ') || '<span class="sub">없음</span>';
function openSheet(id) {
  const f = F[id];
  const back = D.features.filter((x) => (x.next || []).includes(id) || (x.uses || []).includes(id));
  const fl = findingsOf(id);
  document.getElementById('sheet').innerHTML = '<div class="grab"></div><h2>' + f.icon + ' ' + esc(f.title) + '</h2><div class="sub">' + G[f.group].icon + ' ' + esc(G[f.group].title) + ' · id <code>' + f.id + '</code></div><p>' + esc(f.what) + '</p><dl>' +
    '<dt>🚪 화면 입구</dt><dd>' + (f.ui || []).map((u) => '• ' + esc(u)).join('<br>') + '</dd>' +
    '<dt>🖥 브라우저 파일</dt><dd>' + list(f.client) + '</dd><dt>🔌 서버 주소</dt><dd>' + list(f.routes) + '</dd><dt>⚙ 서버 파일</dt><dd>' + list(f.lib) + '</dd>' +
    '<dt>🤖 AI 호출 목적</dt><dd>' + list(f.ai) + '</dd><dt>💾 저장 파일</dt><dd>' + list(f.data) + '</dd>' +
    '<dt>➡ 다음 / 쓰는 기능</dt><dd>' + [...(f.next || []), ...(f.uses || [])].map((x) => '<button class="link" data-f="' + x + '">' + F[x].icon + ' ' + esc(F[x].title) + '</button>').join('') + '</dd>' +
    '<dt>⬅ 여기로 오는 기능</dt><dd>' + back.map((x) => '<button class="link" data-f="' + x.id + '">' + x.icon + ' ' + esc(x.title) + '</button>').join('') + '</dd>' +
    (fl.length ? '<dt>⚠ 고칠 것</dt><dd>' + fl.map((x) => '<div class="finding k-' + x.kind + '"><b>' + esc(x.id + ' ' + x.title) + '</b><div class="fx">👉 ' + esc(x.fix) + '</div></div>').join('') + '</dd>' : '') + '</dl>';
  document.getElementById('sheetWrap').classList.add('open');
}
const closeSheet = () => document.getElementById('sheetWrap').classList.remove('open');
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab],[data-g],[data-f],[data-find],#sheetBg');
  if (!t) return;
  if (t.id === 'sheetBg') return closeSheet();
  if (t.dataset.tab) { tab = t.dataset.tab; document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b === t)); hl = new Set(); return render(); }
  if (t.dataset.g) { group = t.dataset.g; return render(); }
  if (t.dataset.f) return openSheet(t.dataset.f);
  if (t.dataset.find) { const x = D.findings.find((y) => y.id === t.dataset.find); hl = new Set(x.features); tab = 'map'; group = 'all'; document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'map')); render(); window.scrollTo(0, 0); }
});
let y0 = null;
document.getElementById('sheet').addEventListener('pointerdown', (e) => { if (e.target.classList.contains('grab')) y0 = e.clientY; });
addEventListener('pointerup', (e) => { if (y0 !== null && e.clientY - y0 > 60) closeSheet(); y0 = null; });
addEventListener('keydown', (e) => e.key === 'Escape' && closeSheet());
render();
</script></body></html>`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(out);
