// 빌드 시간 재기: 작업 로그(logs/<날짜>/events.jsonl)의 AI 호출 기록으로 "어디서 시간이 드는지" 본다.
//   node scripts/build-time.js <logs폴더> [--project 이름] [--gap 분] [--day 2026-12-15] [--json]
//   설치판 로그 폴더: 문서\웹앱제작기\logs  ·  개발판: 저장소의 logs/
// AI 호출은 끝날 때 한 줄씩 남는다 (lib/logger.js startAi → event('ai', { purpose, ms, responseChars, … })).
// 같은 프로젝트에서 gap 분(기본 10) 넘게 AI 호출이 없으면 다른 빌드로 나눈다.
// - 걸린 시간: 첫 AI 호출 시작 ~ 마지막 AI 호출 끝
// - AI 를 기다린 시간: AI 가 하나라도 돌고 있던 시간 (동시에 돈 것은 한 번만 셈)
// - 그 밖: 걸린 시간 − AI 를 기다린 시간 (브라우저 점검·저장·사람이 고르는 시간 등)
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d = '') => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const dir = argv.find((a, i) => !a.startsWith('--') && !['--project', '--gap', '--day'].includes(argv[i - 1]));
if (!dir) {
  console.error('쓰는 법: node scripts/build-time.js <logs폴더> [--project 이름] [--gap 분] [--day 2026-12-15] [--json]');
  process.exit(2);
}
const GAP = Number(opt('--gap', '10')) * 60_000;
const onlyProject = opt('--project');
const onlyDay = opt('--day');

// ── 읽기 ──
const calls = [];
for (const d of fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort()) {
  if (onlyDay && d !== onlyDay) continue;
  const f = path.join(dir, d, 'events.jsonl');
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== 'ai' || !Number.isFinite(e.ms) || !e.ts) continue;
    if (onlyProject && e.project !== onlyProject) continue;
    const end = Date.parse(e.ts);
    if (!Number.isFinite(end)) continue;
    calls.push({ start: end - e.ms, end, ms: e.ms, purpose: e.purpose || '?', region: e.region || '', project: e.project || '-', chars: e.responseChars || 0, out: e.usage?.output_tokens || 0, error: Boolean(e.error), provider: e.provider || '' });
  }
}
calls.sort((a, b) => a.start - b.start);

// ── 빌드로 나누기: 프로젝트마다, 사이가 GAP 넘게 비면 새 빌드 ──
const builds = [];
const open = new Map();
for (const c of calls) {
  const b = open.get(c.project);
  if (b && c.start - b.end <= GAP) { b.calls.push(c); b.end = Math.max(b.end, c.end); continue; }
  const nb = { project: c.project, start: c.start, end: c.end, calls: [c] };
  builds.push(nb);
  open.set(c.project, nb);
}

function busyMs(list) {
  const iv = list.map((c) => [c.start, c.end]).sort((a, b) => a[0] - b[0]);
  let total = 0, s = -Infinity, e = -Infinity;
  for (const [a, b] of iv) {
    if (a > e) { if (e > s) total += e - s; s = a; e = b; } else e = Math.max(e, b);
  }
  if (e > s) total += e - s;
  return total;
}
function byPurpose(list) {
  const m = new Map();
  for (const c of list) {
    const p = m.get(c.purpose) || { purpose: c.purpose, count: 0, ms: 0, chars: 0, errors: 0, max: 0 };
    p.count++; p.ms += c.ms; p.chars += c.chars; p.max = Math.max(p.max, c.ms); if (c.error) p.errors++;
    m.set(c.purpose, p);
  }
  return [...m.values()].sort((a, b) => b.ms - a.ms);
}
const summary = builds.map((b) => {
  const busy = busyMs(b.calls);
  const sum = b.calls.reduce((n, c) => n + c.ms, 0);
  return { project: b.project, start: new Date(b.start).toISOString(), wallMs: b.end - b.start, busyMs: busy, otherMs: b.end - b.start - busy, sumMs: sum, calls: b.calls.length, providers: [...new Set(b.calls.map((c) => c.provider).filter(Boolean))], purposes: byPurpose(b.calls) };
});
const all = byPurpose(calls);

if (argv.includes('--json')) {
  console.log(JSON.stringify({ calls: calls.length, builds: summary, purposes: all }, null, 2));
  process.exit(0);
}

// ── 보여 주기 ──
const t = (ms) => { const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초` : `${s}초`; };
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');
const num = (n) => n.toLocaleString('ko-KR');
const local = (iso) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function table(rows, sumAll) {
  const head = ['용도', '횟수', '시간 합', '몫', '평균', '가장 김', '응답 평균 글자', '오류'];
  const body = rows.map((p) => [p.purpose, String(p.count), t(p.ms), pct(p.ms, sumAll), t(p.ms / p.count), t(p.max), num(Math.round(p.chars / p.count)), p.errors ? String(p.errors) : '']);
  const w = head.map((h, i) => Math.max(h.length, ...body.map((r) => r[i].length)));
  const line = (r) => '  ' + r.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ');
  return [line(head), ...body.map(line)].join('\n');
}

if (!calls.length) {
  console.log(`AI 호출 기록이 없습니다: ${dir}${onlyProject ? ` (프로젝트 ${onlyProject})` : ''}${onlyDay ? ` (${onlyDay})` : ''}`);
  process.exit(0);
}
console.log(`📊 빌드 시간 — AI 호출 ${num(calls.length)}번을 빌드 ${builds.length}번으로 나눴습니다 (${GAP / 60000}분 넘게 비면 다른 빌드)\n`);
summary.forEach((b, i) => {
  console.log(`[${i + 1}] ${local(b.start)} · ${b.project} · 걸린 시간 ${t(b.wallMs)}${b.providers.length ? ` · ${b.providers.join(', ')}` : ''}`);
  console.log(`    AI 를 기다린 시간 ${t(b.busyMs)} (${pct(b.busyMs, b.wallMs)}) · 그 밖(점검·저장·고르기 등) ${t(b.otherMs)} · AI 호출 ${b.calls}번 (호출 시간 합 ${t(b.sumMs)})`);
  console.log(table(b.purposes, b.sumMs));
  console.log('');
});
if (builds.length > 1) {
  const sum = calls.reduce((n, c) => n + c.ms, 0);
  console.log('[모두 합친 용도별]');
  console.log(table(all, sum));
}
