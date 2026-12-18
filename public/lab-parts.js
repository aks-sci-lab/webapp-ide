// 임시본 — claude/lab-parts 의 것으로 바뀜
// ⚡ 미리 만든 실험 부품 (docs/design/실험-부품-약속.md 5절 모양 그대로).
// C 세션(서버·길잡이 연결)이 쓰려고 만든 작은 임시본입니다. 칸 코드는 단순하지만 저장 전 검사(lib/validate.js)는 통과합니다.
// 합칠 때 B 세션(claude/lab-parts)의 진짜 부품으로 바뀝니다 — 이 파일에 기능을 더하지 마세요.
import { labTemplate, templateItems } from './lab-templates.js';
import { KIND_QUESTIONS, APP_KINDS, normalizeDesign } from './guide.js';

export const LAB_PARTS_VERSION = 1;
export const LAB_SCREENS = ['prep', 'measure', 'analysis', 'report'];
export const LAB_REGIONS = { prep: 'prep-main', measure: 'mea-main', analysis: 'ana-main', report: 'rep-main' };
export const LAB_TABS = { prep: 'prep-tabs', measure: 'mea-tabs', analysis: 'ana-tabs', report: 'rep-tabs' };

// 레시피 없이 임시로: 이 틀들만 부품으로 만든다고 칩니다 (진짜 부품은 A 의 레시피가 있는 틀)
const SENSOR_OF = { camera: 'heart', motion: 'pendulum' }; // 방법 → 그 방법을 쓰는 틀 (임시)
const OK_OPTIONS = {
  measure: ['type', 'sensor', 'camera', 'motion', 'sound', 'light', 'repeat', 'timer'],
  graph: ['fit', 'compare', 'error', 'live'],
  flow: ['safety', 'steps'],
  result: ['report', 'csv', 'png'],
};
const SENSOR_OPTS = new Set(['sensor', 'camera', 'motion', 'sound', 'light']);
const SCREEN_ICON = { prep: '🧪', measure: '📏', analysis: '📈', report: '📝' };
const SCREEN_SHORT = { prep: '준비', measure: '측정', analysis: '분석', report: '정리' };

function optionByFeature(text) {
  for (const [qid, ids] of Object.entries(OK_OPTIONS)) {
    const q = (KIND_QUESTIONS.lab || []).find((x) => x.id === qid);
    for (const o of q?.options || []) if (ids.includes(o.id) && o.feature === text) return { qid, id: o.id };
  }
  return null;
}

// 요청서가 부품만으로 되는지 → { ok, reasons, uncovered }
export function labPartsPlan(spec, { recipe } = {}) {
  const s = spec && typeof spec === 'object' ? spec : {};
  const reasons = [];
  const uncovered = [];
  const tpl = s.kind === 'lab' ? labTemplate(s.template) : null;
  if (s.kind !== 'lab') reasons.push('과학 실험 수업 앱에서만 쓸 수 있어요.');
  else if (!tpl) reasons.push('실험 틀을 고른 경우에만 쓸 수 있어요.');
  const has = recipe || (tpl && ['pendulum', 'heart', 'dissolve'].includes(tpl.id) ? { id: tpl.id } : null);
  if (tpl && !has) reasons.push(`"${tpl.title}" 실험은 아직 미리 만든 부품이 없어요.`);
  const screens = Array.isArray(s.screens) ? s.screens : [];
  const ids = screens.map((sc) => sc.id);
  if (ids.join() !== LAB_SCREENS.join()) {
    if (ids.includes('board')) reasons.push('선생님 큰 화면(칠판)은 미리 만든 부품에 없어요.');
    else reasons.push('화면이 준비·측정·분석·정리 넷일 때만 쓸 수 있어요.');
  }
  if (normalizeDesign(s.design).nav === 'one') reasons.push('"한 화면에 모두"로는 만들 수 없어요. 화면 이동을 바꿔 주세요.');
  if (tpl) {
    const sensor = (s.skills || []).includes('bluetooth');
    const tplLines = templateItems(tpl, { sensor });
    const kindLines = Object.fromEntries((APP_KINDS.find((k) => k.id === 'lab')?.screens || []).map((sc) => [sc.id, sc.items]));
    for (const sc of screens.filter((x) => LAB_SCREENS.includes(x.id))) { // 다른 화면은 위에서 이미 알렸어요
      for (const it of sc.items || []) {
        const text = String(it?.text || '');
        if (it?.fix || it?.vote === 'down') { uncovered.push({ screen: sc.id, text }); continue; }
        if ((tplLines[sc.id] || []).includes(text) || (kindLines[sc.id] || []).includes(text)) continue;
        const opt = optionByFeature(text);
        if (opt && SENSOR_OPTS.has(opt.id) && SENSOR_OF[opt.id] !== tpl.id) { uncovered.push({ screen: sc.id, text }); continue; }
        if (opt) continue;
        uncovered.push({ screen: sc.id, text });
      }
    }
  }
  if (uncovered.length) {
    const first = uncovered[0].text.length > 40 ? `${uncovered[0].text.slice(0, 40)}…` : uncovered[0].text;
    reasons.push(`미리 만든 부품에 없는 기능이 ${uncovered.length}개 있어요 (예: "${first}").`);
  }
  return { ok: !reasons.length, reasons, uncovered };
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function tabsPart(screens) {
  const html = `<nav class="lab-tabs">${screens.map((sc) => `<button type="button" data-go="${sc.id}">${SCREEN_ICON[sc.id]} ${esc(SCREEN_SHORT[sc.id])}</button>`).join('')}</nav>`;
  const css = ':scope .lab-tabs { display: flex; gap: 0.4em; flex-wrap: wrap; }\n:scope .lab-tabs button { flex: 1 1 5em; min-height: 44px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); color: var(--text); font-size: 1em; }';
  const js = "root.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { app.navigate(b.dataset.go); }); });";
  return { html, css, js };
}

function prepPart(tpl) {
  const html = `<section class="lab-prep"><h2>🧪 ${esc(tpl.title)}</h2><p>${esc(tpl.goal)}</p>
<h3>준비물</h3><p>${esc(tpl.materials.join(', '))}</p>
<h3>안전 점검</h3><ul class="safety">${tpl.safety.map((t) => `<li><label><input type="checkbox"> ${esc(t)}</label></li>`).join('')}</ul>
<button type="button" class="next">측정하러 가기 →</button></section>`;
  const css = ':scope .lab-prep { padding: 1em; }\n:scope .safety { list-style: none; padding: 0; }\n:scope .next { min-height: 44px; background: var(--primary); color: var(--bg); border: 0; border-radius: var(--radius); padding: 0 1em; }';
  const js = `var boxes = root.querySelectorAll('.safety input');
function check() { var all = true; boxes.forEach(function (b) { if (!b.checked) all = false; }); app.set('lab:safetyOk', all); }
boxes.forEach(function (b) { b.addEventListener('change', check); });
check();
root.querySelector('.next').addEventListener('click', function () { app.navigate('measure'); });`;
  return { html, css, js };
}

function measurePart(tpl) {
  const cols = tpl.table.slice(0, 2);
  const html = `<section class="lab-mea"><h2>📏 측정 기록</h2><p class="lock" hidden>안전 점검을 먼저 해 주세요.</p>
<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody></tbody></table>
<button type="button" class="add">＋ 줄 더하기</button></section>`;
  const css = ':scope .lab-mea { padding: 1em; overflow-x: auto; }\n:scope table { border-collapse: collapse; width: 100%; }\n:scope td, :scope th { border: 1px solid var(--border); padding: 0.2em; }\n:scope input { width: 100%; min-width: 4em; box-sizing: border-box; }\n:scope .lock { color: var(--warn); }';
  const js = `var data = app.persist('mea-main:data', { v: 1, groupCount: 6, groups: { '1모둠': { rows: [], consts: {} } } });
var body = root.querySelector('tbody');
function rows() { var d = app.get('mea-main:data') || data; return (d.groups['1모둠'] || { rows: [] }).rows; }
function save(list) { var d = app.get('mea-main:data') || data; d.groups['1모둠'] = { rows: list, consts: {} }; app.set('mea-main:data', d); }
function draw() {
  body.textContent = '';
  rows().forEach(function (r, i) {
    var tr = document.createElement('tr');
    ['x', 'y'].forEach(function (k) {
      var td = document.createElement('td'); var inp = document.createElement('input');
      inp.inputMode = 'decimal'; inp.value = r[k] == null ? '' : r[k];
      inp.addEventListener('change', function () { var list = rows(); list[i][k] = inp.value === '' ? null : Number(inp.value); save(list); });
      td.appendChild(inp); tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}
root.querySelector('.add').addEventListener('click', function () { var list = rows(); list.push({ id: Date.now(), x: null, y: null }); save(list); draw(); });
function lock() { var ok = app.get('lab:safetyOk') !== false; root.querySelector('.lock').hidden = ok; }
app.on('state:lab:safetyOk', lock);
lock();
draw();`;
  return { html, css, js };
}

function analysisPart(tpl) {
  const html = '<section class="lab-ana"><h2>📈 그래프 분석</h2><div class="chart"></div><p class="res"></p></section>';
  const css = ':scope .lab-ana { padding: 1em; }\n:scope .res { font-size: 1.2em; }';
  const fit = tpl.graph.shape === 'prop' ? 'prop' : tpl.graph.shape === 'bar' ? 'none' : 'linear';
  const js = `var g = app.lab.chart(root.querySelector('.chart'), { x: ${JSON.stringify(tpl.graph.x)}, y: ${JSON.stringify(tpl.graph.y)}, fit: ${JSON.stringify(fit)}, series: [] });
function update() {
  var d = app.get('mea-main:data');
  var list = d && d.groups['1모둠'] ? d.groups['1모둠'].rows : [];
  var pts = list.filter(function (r) { return Number.isFinite(r.x) && Number.isFinite(r.y); }).map(function (r) { return { x: r.x, y: r.y }; });
  g.update({ series: [{ label: '1모둠', points: pts }] });
  var f = app.lab.fit(pts, ${JSON.stringify(fit)});
  root.querySelector('.res').textContent = f.err ? f.err : f.eq;
  app.set('lab:result', { template: ${JSON.stringify(tpl.id)}, groups: { '1모둠': { n: pts.length, fit: { type: f.type, eq: f.eq || '', r2: f.r2 }, values: {}, errorRate: {} } }, primary: null, at: Date.now() });
}
app.on('state:mea-main:data', update);
update();`;
  return { html, css, js };
}

function reportPart() {
  const html = '<section class="lab-rep"><h2>📝 결과 정리</h2><p class="mine"></p><label>결론<textarea class="concl" rows="4"></textarea></label><button type="button" class="print no-print">🖨 인쇄</button></section>';
  const css = ':scope .lab-rep { padding: 1em; }\n:scope textarea { width: 100%; box-sizing: border-box; }';
  const js = `var t = root.querySelector('.concl');
t.value = app.store.get('rep-main:concl', '');
t.addEventListener('input', function () { app.store.set('rep-main:concl', t.value); });
function show() { var r = app.get('lab:result'); var g = r && r.groups['1모둠']; root.querySelector('.mine').textContent = g && g.fit.eq ? '내 결과: ' + g.fit.eq : '분석 화면에서 그래프를 먼저 그려 주세요.'; }
app.on('state:lab:result', show);
show();
root.querySelector('.print').addEventListener('click', function () { app.print(); });`;
  return { html, css, js };
}

// 레이아웃(apply-layout 이 받는 proposed 모양)과 칸 파일
export function labPartsBuild(spec, { recipe } = {}) {
  const plan = labPartsPlan(spec, { recipe });
  if (!plan.ok) throw new Error(plan.reasons.join(' '));
  const tpl = labTemplate(spec.template);
  const screens = spec.screens;
  const tabs = tabsPart(screens);
  const parts = { prep: prepPart(tpl), measure: measurePart(tpl), analysis: analysisPart(tpl), report: reportPart(tpl) };
  const proposed = { screens: [], regions: [], features: [] };
  const regions = {};
  for (const sc of screens) {
    const main = LAB_REGIONS[sc.id];
    const tab = LAB_TABS[sc.id];
    proposed.screens.push({
      id: sc.id, title: sc.title,
      ...(sc.devices ? { devices: sc.devices } : {}), ...(sc.audience ? { audience: sc.audience } : {}),
      phone: [tab, main],
      layout: { cols: 12, rows: 12, fill: true, regions: [{ id: tab, x: 0, y: 0, w: 12, h: 1 }, { id: main, x: 0, y: 1, w: 12, h: 11 }] },
    });
    proposed.regions.push({ id: tab, title: '화면 이동', color: '#868e96', purpose: '화면 이동 탭', screen: sc.id });
    proposed.regions.push({ id: main, title: `${SCREEN_ICON[sc.id]} ${sc.title}`, color: '#5b5bd6', purpose: sc.items.map((it) => it.text).join('\n'), screen: sc.id });
    for (const it of sc.items) proposed.features.push({ name: it.text.slice(0, 80), region: main });
    const line = `⚡ 미리 만든 실험 부품 v${LAB_PARTS_VERSION} 로 만든 칸`;
    regions[tab] = { ...tabs, prompt: `화면 이동 탭\n${line}` };
    regions[main] = { ...parts[sc.id], prompt: `${sc.items.map((it) => `- ${it.text}`).join('\n')}\n${line}` };
  }
  return { proposed, regions, skills: ['backup', 'labGraph', 'print'] };
}
