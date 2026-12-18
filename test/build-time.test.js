// scripts/build-time.js: 작업 로그의 AI 호출 기록으로 빌드 시간을 나눠 보는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'build-time.js');

function logsWith(events) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-time-'));
  fs.mkdirSync(path.join(dir, '2026-12-15'));
  fs.writeFileSync(path.join(dir, '2026-12-15', 'events.jsonl'), events.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n') + '\n');
  return dir;
}
// at: 끝난 시각(분), ms: 걸린 시간
const ai = (project, purpose, atMin, sec, extra = {}) => ({ ts: new Date(Date.UTC(2026, 11, 15, 5, 0) + atMin * 60_000).toISOString(), type: 'ai', project, purpose, ms: sec * 1000, responseChars: 1000, ...extra });

test('동시에 돈 호출은 한 번만 세고, 10분 넘게 비면 다른 빌드로 나눈다', () => {
  const dir = logsWith([
    ai('lab', 'plan', 1, 60), //            0:00 ~ 1:00
    ai('lab', 'region', 4, 120, { region: 'a' }), // 2:00 ~ 4:00
    ai('lab', 'region', 5, 150, { region: 'b' }), // 2:30 ~ 5:00  (a 와 겹침)
    { ts: '2026-12-15T05:06:00.000Z', type: 'file', project: 'lab' }, // AI 가 아닌 기록은 건너뜀
    'not json',
    ai('lab', 'tests-gen', 8, 60), //       7:00 ~ 8:00
    ai('lab', 'region-fix', 40, 30), //     다음 빌드 (32분 비었음)
    ai('other', 'plan', 2, 30), //          다른 프로젝트
  ]);
  const out = JSON.parse(execFileSync(process.execPath, [SCRIPT, dir, '--json'], { encoding: 'utf8' }));
  assert.equal(out.calls, 6);
  const lab = out.builds.filter((b) => b.project === 'lab');
  assert.equal(lab.length, 2);
  const [b1] = lab;
  assert.equal(b1.calls, 4);
  assert.equal(b1.wallMs, 8 * 60_000);
  // 기다린 시간: 1분 + (2:00~5:00) 3분 + 1분 = 5분, 그 밖 3분
  assert.equal(b1.busyMs, 5 * 60_000);
  assert.equal(b1.otherMs, 3 * 60_000);
  assert.equal(b1.sumMs, (60 + 120 + 150 + 60) * 1000);
  assert.equal(b1.purposes[0].purpose, 'region');
  assert.equal(b1.purposes[0].count, 2);
});

test('글로 보여 주기와 거르기 (--project, 기록 없음)', () => {
  const dir = logsWith([ai('lab', 'plan', 1, 60), ai('other', 'plan', 2, 30)]);
  const text = execFileSync(process.execPath, [SCRIPT, dir, '--project', 'lab'], { encoding: 'utf8' });
  assert.match(text, /빌드 1번/);
  assert.match(text, /AI 를 기다린 시간 1분 00초/);
  assert.doesNotMatch(text, /other/);
  const none = execFileSync(process.execPath, [SCRIPT, dir, '--project', 'nope'], { encoding: 'utf8' });
  assert.match(none, /기록이 없습니다/);
});
