// 시뮬레이션 #5 "우리 반 출결부" (소넷이 처음부터 만든 출결 앱)에서 나온 점검 도구 고침을 확인한다.
// 실제 소넷 실행은 키나 중계가 필요해서 테스트에 넣지 않는다: node scripts/sim-attendance.js --relay <폴더> (README 참고)
import test from 'node:test';
import assert from 'node:assert/strict';

import { scanConnections } from '../lib/analysis.js';
import { SYSTEM } from '../lib/ai.js';
import { skillsRuntime } from '../public/skills.js';
import { explorerPage } from '../lib/explore.js';
import { expected, RECORDS, recordsCsv, schoolDays, ROSTER } from './fixtures/attendance-data.js';

test('connections: app.on("state:" + k) inside ["a","b"].forEach is read as state a and b, never as an empty name', () => {
  const r = scanConnections({
    stats: "['roster', 'attRecords'].forEach(function (k) { app.on('state:' + k, render); });\napp.on('state:' + other, f);",
    roster: "app.set('roster', [])",
    entry: "app.set('attRecords', [])",
  });
  assert.deepEqual(r.regions.stats.gets, ['attRecords', 'roster']);
  assert.ok(!r.issues.some((i) => /""/.test(i.text)), r.issues.map((i) => i.text).join('\n'));
  assert.equal(r.issues.filter((i) => i.level === 'error').length, 0);
});

test('connections: const KEY = "calendar"; app.set(KEY, …) counts as setting "calendar" (no false "nobody sets it" error)', () => {
  const r = scanConnections({
    cal: "var KEY = 'calendar';\nfunction save() { app.set(KEY, cal); }",
    stats: "app.get('calendar'); app.on('state:calendar', render);",
  });
  assert.deepEqual(r.regions.cal.sets, ['calendar']);
  assert.equal(r.issues.length, 0);
});

test('region prompt tells the AI how to move between screens (no more guessing app.screen.go / screen:go)', () => {
  assert.match(SYSTEM, /app\.navigate\('화면ID'\)/);
  assert.match(SYSTEM, /screen:change/);
  assert.match(SYSTEM, /지각\+조퇴/);
});

test('print skill: printing again cleans up the previous afterprint handler first (no handlers piling up)', () => {
  const js = skillsRuntime({ enabled: ['print'] });
  let added = 0, removed = 0;
  const fake = {
    addEventListener: (t) => { if (t === 'afterprint') added++; },
    removeEventListener: (t) => { if (t === 'afterprint') removed++; },
    print() {},
  };
  const app = { emit() {} };
  const doc = { querySelectorAll: () => [], head: { appendChild() {} }, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), addEventListener() {} };
  new Function('window', 'document', 'setTimeout', js)(Object.assign(fake, { __ideApp: app }), doc, () => 0);
  for (let i = 0; i < 4; i++) app.print(['x']);
  assert.equal(added - removed, 1);
});

test('explorer page script still parses after the reload / idle-click changes', () => {
  const html = explorerPage();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length);
  for (const s of scripts) assert.doesNotThrow(() => new Function(s));
});

test('virtual attendance data: school days, transfers, duplicates and rule-breaking rows', () => {
  const e = expected();
  assert.equal(schoolDays().length, 95);
  assert.equal(e.schoolDays, 95);
  assert.deepEqual(e.flagged.map((x) => x.why).sort(), ['holiday', 'not-enrolled', 'not-enrolled', 'out-of-term', 'unknown-student', 'weekend']);
  assert.equal(e.dup.length, 2);
  const s = (no) => e.students.find((x) => x.no === no);
  assert.equal(s(7).schoolDays, 61); // 5/29 전출
  assert.equal(s(26).schoolDays, 66); // 4/13 전입
  assert.equal(s(4).converted, 1); // 미인정 지각 2 + 조퇴 1
  assert.equal(s(21).recognized >= 1, true); // 출석인정 결석은 결석이 아님
  assert.equal(s(3).perfect && s(15).perfect, true);
  assert.equal(s(26).perfect, false); // 전입생은 개근 대상 아님
  assert.equal(e.counted.length + e.dup.length + e.flagged.length, RECORDS.length);
  assert.match(recordsCsv(), /\r\n/);
  assert.equal(ROSTER.length, 26);
});
