// 시뮬레이션 #4 "학교 계산 도우미" (화면 4개 · 새 창 · 계산 로직): 계산·자료 처리 실수를 점검이 잡는지,
// 같은 앱을 고친 판과 "정상인데 헷갈리기 쉬운" 앱에서는 아무것도 오류로 몰지 않는지 확인한다.
// 실제 브라우저 검사는 Edge/Chrome 이 있을 때만.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { scanLogic } from '../lib/app-verify.js';
import { summarizeExplore, exploreProject } from '../lib/explore.js';
import { findBrowser } from '../lib/shot.js';
import { Project } from '../lib/project.js';
import { countVerifyIssues, buildVerifyFixPrompt } from '../public/app-verifier.js';
import { extractFailingRegions } from '../public/session-panel.js';
import { reconcileChecklist } from '../lib/workflow.js';
import { runSchoolCalc, score } from '../scripts/sim-school-calc.js';

test('logic scan: toISOString().slice(0, 10) dates are flagged (UTC date is yesterday before 9 AM in Korea)', () => {
  const issues = scanLogic({
    a: "const today = new Date().toISOString().slice(0, 10);",
    b: "const d = new Date().toISOString().split('T')[0];",
    c: "const stamp = new Date().toISOString(); const d = new Date().toLocaleDateString('sv-SE');",
  });
  assert.deepEqual(issues.map((i) => i.region), ['a', 'b']);
  assert.ok(issues.every((i) => i.level === 'warn' && i.kind === 'utc-date'));
});

test('explore summary: logic errors count as errors and reach the fix prompt, logic warnings stay warnings', () => {
  const s = summarizeExplore({
    regions: {
      rank: { id: 'rank', filled: 0, clicks: [], errors: [], reload: [], warnings: [], security: [],
        logic: [{ kind: 'rank-tie', level: 'error', when: '앱 시작', message: '동점인데 등수가 다름' }, { kind: 'race', level: 'warn', when: '두 번 클릭', message: '두 번 쌓임' }] },
    },
  });
  assert.equal(s.errorCount, 1);
  assert.equal(s.warnCount, 1);
  assert.equal(s.ok, false);
  const report = { explore: s, logicIssues: [{ level: 'warn', region: 'rank', kind: 'utc-date', detail: 'UTC 날짜', fix: '로컬 날짜' }] };
  assert.equal(countVerifyIssues(report).exploreErr, 1);
  const prompt = buildVerifyFixPrompt(report);
  assert.match(prompt, /\[rank 계산 오류\] 앱 시작: 동점인데 등수가 다름/);
  assert.match(prompt, /\[rank 계산 확인 필요\] 두 번 클릭/);
  assert.match(prompt, /\[rank \/ 계산 확인 필요\] UTC 날짜/);
  assert.ok(extractFailingRegions(report, ['rank']).get('rank').some((m) => /계산 오류/.test(m)));
  const { checklist } = reconcileChecklist([{ region: 'rank', name: '석차', verified: false }], { ok: false, explore: s }, { rank: { html: '<table></table>' } });
  assert.equal(checklist[0].verified, false);
  assert.match(checklist[0].note, /계산 오류 1건/);
});

test('school calc simulation (server + mock AI normal flow): catches the logic bugs, clean version passes', { timeout: 400000 }, async (t) => {
  if (!(await findBrowser())) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const { report: r, gen } = await runSchoolCalc();
  assert.ok(gen.every((g) => g.ok), JSON.stringify(gen.filter((g) => !g.ok)));
  assert.equal(r.browserError, '');
  assert.ok(!r.explore.error, r.explore.error);
  // AI 가 쓴 테스트는 모두 통과한다 (겉모습만 보므로) — 그래도 점검은 실패해야 한다
  assert.ok(r.browser.testResults.every((x) => x.ok));
  assert.equal(r.ok, false);
  const s = Object.fromEntries(score(r).map((x) => [x.id, x.caught]));
  // E5(같은 반 떨어뜨리기)·G7(반영비율 합)·X2(표본 표준편차)는 앱 규칙을 알아야 해서 뺀다
  for (const id of ['E1', 'E2', 'E3', 'E4', 'E6', 'E7', 'W1', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'X1', 'X3', 'X4']) assert.ok(s[id], `${id} 를 놓침`);
  // 계산 점검 결과는 그 실수가 있는 영역에만 붙는다
  const withLogic = r.explore.regions.filter((x) => x.logic.length).map((x) => x.id).sort();
  assert.deepEqual(withLogic, ['exam-board', 'exam-input', 'grade-input', 'grade-rank', 'lab-data']);

  const { report: c } = await runSchoolCalc({ clean: true });
  assert.equal(c.ok, true, JSON.stringify({ logic: c.explore.regions.flatMap((x) => x.logic), errors: c.explore.regions.flatMap((x) => x.errors) }));
  assert.deepEqual(c.explore.regions.flatMap((x) => x.logic), []);
  assert.deepEqual(c.logicIssues, []);
});

// 정상인데 헷갈리기 쉬운 앱: 무작위 모둠(할 때마다 결과가 다름), 기록이 낮을수록 1등인 표(동점 같은 등수),
// 기다렸다 한 줄씩 더하는 "기록 추가"(두 번 누르면 두 줄이 맞음), 글자가 바뀌는 시작/멈춤 버튼
const TRICKY = {
  groups: {
    html: String.raw`<textarea id="names" rows="8">이름,성별
김민수,남
이지영,여
박하준,남
최유진,여
정서연,여
강도윤,남</textarea><button id="make">모둠 만들기</button><div id="out"></div>`,
    css: ':scope { padding:8px; }',
    js: String.raw`const out = root.querySelector('#out');
const cell = (v) => v.trim().replace(/^"(.*)"$/, '$1');
root.querySelector('#make').addEventListener('click', () => {
  const rows = root.querySelector('#names').value.split(/\r?\n/).filter((l) => l.trim()).slice(1).map((l) => l.split(',').map(cell));
  const names = rows.map((r) => r[0]).sort(() => Math.random() - 0.5);
  const groups = [[], []];
  names.forEach((n, i) => groups[i % 2].push(n));
  out.textContent = '';
  groups.forEach((g, i) => { const p = document.createElement('p'); p.textContent = (i + 1) + '모둠: ' + g.join(', '); out.appendChild(p); });
});`,
  },
  race: {
    html: String.raw`<table id="runs"><thead><tr><th>순위</th><th>이름</th><th>기록(초)</th></tr></thead><tbody></tbody></table><button id="addRun">기록 추가</button><button id="toggle">시작</button><span id="clock">0</span>`,
    css: ':scope { padding:8px; }',
    js: String.raw`const runs = [{ name: '김민수', t: 15.2 }, { name: '이지영', t: 14.8 }, { name: '박하준', t: 15.2 }, { name: '최유진', t: 16.1 }];
const tbody = root.querySelector('tbody');
function draw() {
  const list = runs.slice().sort((a, b) => a.t - b.t);
  tbody.innerHTML = list.map((r) => '<tr><td>' + (1 + list.filter((x) => x.t < r.t).length) + '</td><td>' + r.name + '</td><td>' + r.t.toFixed(1) + '</td></tr>').join('');
}
root.querySelector('#addRun').addEventListener('click', async () => {
  await new Promise((r) => setTimeout(r, 200));
  runs.push({ name: '새 기록' + runs.length, t: 17 + runs.length / 10 });
  draw();
});
let iv = null, sec = 0;
const tg = root.querySelector('#toggle');
tg.addEventListener('click', () => {
  if (iv) { clearInterval(iv); iv = null; tg.textContent = '시작'; return; }
  tg.textContent = '멈춤';
  iv = setInterval(() => { sec++; root.querySelector('#clock').textContent = sec; }, 1000);
});
draw();`,
  },
};

test('logic checks raise no false alarms on tricky but correct code (random groups, lower-is-better ranks, additive async button, toggle)', { timeout: 200000 }, async (t) => {
  const browser = await findBrowser();
  if (!browser) return t.skip('Edge/Chrome 이 없어 실제 브라우저 검사를 건너뜀');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-tricky-'));
  try {
    const p = new Project(tmp);
    const layout = { name: 'tricky', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [{ id: 'groups', title: '모둠', x: 0, y: 0, w: 6, h: 12 }, { id: 'race', title: '달리기', x: 6, y: 0, w: 6, h: 12 }] };
    await p.init(layout);
    await p.saveLayout({ ...(await p.getLayout()), ...layout });
    for (const [id, f] of Object.entries(TRICKY)) await p.writeRegion(id, f, { backup: false });
    const ex = await exploreProject(p, browser);
    assert.ok(!ex.error, ex.error);
    assert.deepEqual(ex.regions.flatMap((x) => x.logic.map((l) => `${x.id} ${l.kind}: ${l.message}`)), []);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
