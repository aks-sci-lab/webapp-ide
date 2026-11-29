// 시뮬레이션 #5 정답 맞추기: AI 가 만든 출결 앱을 선생님처럼 써 보고(설정 → 명단 → 휴업일 → 나이스 CSV 가져오기 → 통계),
// 화면에 나온 숫자를 attendance-data.js 의 정답과 비교한다. 도구 점검과 따로, "진짜 틀린 곳" 을 찾는 용도.
// 앱마다 버튼 이름이 달라서 화면 글자(라벨)로 찾는다. 못 찾은 단계는 "못 함" 으로 남긴다.
// node scripts/check-attendance.js <프로젝트 폴더> [--json]
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { expected, recordsCsv, rosterCsv, holidaysText, TERM, ROSTER, KINDS, REASONS } from '../test/fixtures/attendance-data.js';

// playwright 는 이 저장소 의존성이 아니라서 전역 설치본을 쓴다 (npm i -g playwright 또는 NODE_PATH)
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');

export async function checkAttendance(projectDir, { now = '2026-04-21T08:30:00+09:00' } = {}) {
  const p = new Project(projectDir);
  const html = await buildApp(p, { preview: false, noFieldErrors: true });
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const steps = [];
  const problems = [];
  const errors = [];
  const step = (name, ok, detail = '') => steps.push({ name, ok, detail });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1400, height: 900 } });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date(now));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${srv.address().port}/`);
    await page.waitForTimeout(400);
    const go = (id) => page.evaluate((s) => window.app.navigate(s), id).then(() => page.waitForTimeout(200));
    const sec = (id) => page.locator(`section[data-region="${id}"]`);
    const clickText = async (id, re) => {
      const b = sec(id).locator('button').filter({ hasText: re }).first();
      if (!(await b.count())) return false;
      await b.click();
      await page.waitForTimeout(250);
      return true;
    };
    // 글 상자에 넣고, 그 상자 "뒤에 오는" 버튼 가운데 이름이 맞는 첫 버튼을 누른다 (같은 영역에 "추가" 버튼이 여럿일 때)
    const fill = async (id, n, text, re = null) => {
      const t = sec(id).locator('textarea').nth(n);
      if (!(await t.count())) return false;
      await t.evaluate((el) => { const d = el.closest('details'); if (d) d.open = true; });
      await t.fill(text);
      if (!re) return true;
      const ok = await t.evaluate((el, src) => {
        const re = new RegExp(src);
        const btns = [...el.closest('section').querySelectorAll('button')].filter((b) => re.test(b.textContent.trim()));
        const after = btns.find((b) => el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) || btns[0];
        if (!after) return false;
        after.click();
        return true;
      }, re.source);
      await page.waitForTimeout(250);
      return ok;
    };
    const table = (id) => sec(id).locator('table').first().evaluate((tb) => ({
      head: [...tb.querySelectorAll('thead tr')].map((tr) => [...tr.cells].map((c) => ({ t: c.textContent.trim(), span: c.colSpan || 1, rows: c.rowSpan || 1 }))),
      rows: [...tb.querySelectorAll('tbody tr')].map((tr) => [...tr.cells].map((c) => { const i = c.querySelector('input,select'); return i ? i.value : c.textContent.trim(); })),
    })).catch(() => null);

    // 1) 설정: 학기·휴업일(AI 가 미리 넣어 둔 휴업일은 지우고 우리 학교 것만)·명단
    await go('setup');
    for (let i = 0; i < 30; i++) {
      const del = sec('att-calendar').locator('button').filter({ hasText: /^삭제$|^×$|^✕$/ }).first();
      if (!(await del.count())) break;
      await del.click();
      await page.waitForTimeout(80);
    }
    const dates = sec('att-calendar').locator('input[type=date]');
    if ((await dates.count()) >= 2) { await dates.nth(0).fill(TERM.start); await dates.nth(0).dispatchEvent('change'); await dates.nth(1).fill(TERM.end); await dates.nth(1).dispatchEvent('change'); }
    const hOk = await fill('att-calendar', 0, holidaysText(), /추가|넣기|적용|등록/);
    step('휴업일 넣기', hOk);
    const daysText = await sec('att-calendar').innerText();
    const exp = expected();
    if (!daysText.includes(String(exp.schoolDays))) problems.push({ where: 'att-calendar', what: `학기 수업일수가 ${exp.schoolDays}일로 보이지 않음`, got: daysText.slice(0, 300) });
    const rOk = await fill('att-roster', 0, rosterCsv(), /적용|넣기|가져오기|불러오기|반영|추가|갱신/);
    step('명단 넣기', rOk, (await sec('att-roster').innerText()).match(/\d+\s*명/)?.[0] || '');

    // 2) 나이스 CSV 가져오기
    await go('daily');
    const iOk = await fill('att-import', 0, recordsCsv(), /가져오기|넣기|추가|적용/);
    const impText = await sec('att-import').innerText();
    step('출결 CSV 가져오기', iOk, impText.replace(/\s+/g, ' ').slice(0, 200));
    const nums = impText.match(/\d+/g)?.map(Number) || [];
    if (!nums.includes(exp.counted.length)) problems.push({ where: 'att-import', what: `가져온 줄 수 ${exp.counted.length} 이(가) 안 보임`, got: impText.slice(0, 200) });
    if (!nums.includes(exp.dup.length)) problems.push({ where: 'att-import', what: `중복 ${exp.dup.length}건이 안 보임`, got: impText.slice(0, 200) });
    if (!nums.includes(exp.flagged.length)) problems.push({ where: 'att-import', what: `확인 필요 ${exp.flagged.length}건이 안 보임`, got: impText.slice(0, 200) });

    // 3) 같은 CSV 를 한 번 더 가져와도 늘어나면 안 됨 (이미 있는 기록과 중복)
    await fill('att-import', 0, recordsCsv(), /가져오기|넣기|추가|적용/);
    // 앱마다 공유 상태 이름이 달라서 모양으로 찾는다: 출결 기록 = date·type 이 있는 배열, 명단 = name 이 있는 배열, 휴업일 = date·name 배열(객체 안에 있어도 됨)
    const findState = (kind) => page.evaluate((kind) => {
      const st = window.app.state || {};
      const arrays = [];
      const walk = (v, depth) => { if (Array.isArray(v)) arrays.push(v); else if (v && typeof v === 'object' && depth < 2) Object.values(v).forEach((x) => walk(x, depth + 1)); };
      Object.values(st).forEach((v) => walk(v, 0));
      const has = (a, f) => a.length && a.every((x) => x && typeof x === 'object' && f(x));
      const pick = { records: (a) => has(a, (x) => 'date' in x && 'type' in x), roster: (a) => has(a, (x) => 'name' in x && !('date' in x)), holidays: (a) => has(a, (x) => 'date' in x && !('type' in x)) }[kind];
      return JSON.stringify(arrays.find(pick) || null);
    }, kind);
    const dump = () => findState('records');
    const recs1 = JSON.parse(await dump());
    if (Array.isArray(recs1) && recs1.length !== exp.counted.length) problems.push({ where: 'att-import', what: `같은 파일을 두 번 가져왔더니 기록이 ${recs1.length}건 (정답 ${exp.counted.length}건)` });

    // 4) 학기 통계 비교
    await go('term');
    const tt = await table('att-term');
    step('학기 통계 표 읽기', Boolean(tt && tt.rows.length), tt ? `${tt.rows.length}줄` : '');
    const termCmp = tt ? compareTerm(tt, exp) : [];
    problems.push(...termCmp);

    // 5) 월별 통계 비교 (3~7월)
    await go('month');
    for (const m of exp.months) {
      const mm = Number(m.slice(5));
      const tab = sec('att-month').locator('button').filter({ hasText: new RegExp(`^\\s*${mm}\\s*월`) }).first();
      if (await tab.count()) { await tab.click(); await page.waitForTimeout(200); }
      else {
        const sel = sec('att-month').locator('select, input[type=month]').first();
        if (await sel.count()) { try { await sel.selectOption({ value: m }); } catch { try { await sel.selectOption({ label: `${mm}월` }); } catch { await sel.fill(m).catch(() => {}); } } await page.waitForTimeout(200); }
      }
      const t = await table('att-month');
      problems.push(...compareMonth(t, exp, m));
    }

    // 6) 날짜별 입력: 같은 날 지각+조퇴가 있는 9번 학생의 날(4/21)에 다른 학생만 고쳐 저장해도 9번 기록이 남는지,
    //    9번 줄에 기록 두 개가 보이는지
    await go('daily');
    const before = (JSON.parse(await dump()) || []).filter((r) => r.date === '2026-04-21' && Number(r.number ?? r.no) === 9).length;
    const row10 = sec('att-entry').locator('tbody tr').filter({ hasText: ROSTER[9].name }).first();
    if (await row10.count()) {
      const s = row10.locator('select').first();
      await s.selectOption({ label: '지각' }).catch(() => {});
      await page.waitForTimeout(100);
      await clickText('att-entry', /^저장/);
      const after = (JSON.parse(await dump()) || []).filter((r) => r.date === '2026-04-21' && Number(r.number ?? r.no) === 9).length;
      step('날짜별 입력에서 다른 학생 저장', true, `9번 기록 ${before}→${after}건`);
      if (after < before) problems.push({ where: 'att-entry', what: `다른 학생을 고쳐 저장했더니 9번의 같은 날 기록이 ${before}건 → ${after}건으로 줄어듦` });
      // 9번 줄에서 고른 값(선택 상자 값·체크한 것)만 본다 (선택지 글자에는 지각·조퇴가 늘 들어 있음)
      const sel9 = await sec('att-entry').locator('tbody tr').filter({ hasText: ROSTER[8].name }).evaluateAll((rows) => rows.flatMap((tr) => [...tr.querySelectorAll('select')].map((s) => s.value).concat([...tr.querySelectorAll('input:checked')].map((i) => i.value)))).catch(() => []);
      if (!(sel9.includes('지각') && sel9.includes('조퇴'))) problems.push({ where: 'att-entry', what: '4월 21일 9번은 지각·조퇴 두 기록인데 입력 화면에는 하나만 보임 (그 줄을 고쳐 저장하면 하나가 사라짐)', got: sel9.join(',') });
    } else step('날짜별 입력에서 다른 학생 저장', false, '줄을 못 찾음');

    // 7) 새로고침 뒤에도 남는지
    await page.reload();
    await page.waitForTimeout(500);
    const recs2 = JSON.parse(await dump());
    const roster2 = (JSON.parse(await findState('roster')) || []).length;
    if (!Array.isArray(recs2) || recs2.length < exp.counted.length - 1) problems.push({ where: 'app', what: `새로고침하니 기록이 ${recs2?.length ?? 0}건` });
    if (roster2 !== ROSTER.length) problems.push({ where: 'att-roster', what: `새로고침하니 명단이 ${roster2}명` });
    const hol2 = (await findState('holidays')) || '';
    if (!hol2.includes('2026-05-04')) problems.push({ where: 'att-calendar', what: '새로고침하니 넣은 휴업일이 사라짐' });
  } finally {
    await browser.close();
    srv.close();
  }
  return { steps, problems, errors };
}

// 표 머리글(두 줄일 수 있음)을 열 이름 목록으로 펼친다: "결석" 아래 "질병/미인정/기타" → "결석 질병" …
function columns(t) {
  if (!t.head.length) return [];
  if (t.head.length === 1) return t.head[0].flatMap((c) => Array(c.span).fill(c.t));
  const top = [];
  for (const c of t.head[0]) for (let i = 0; i < c.span; i++) top.push({ t: c.t, rows: c.rows, span: c.span });
  const sub = [...t.head[1]];
  return top.map((c) => (c.rows > 1 || c.span === 1 && !sub.length ? c.t : `${c.t} ${sub.shift()?.t || ''}`.trim()));
}
const n = (v) => { const m = String(v).match(/-?\d+/); return m ? Number(m[0]) : 0; };
function findCol(cols, ...res) { return cols.findIndex((c) => res.every((re) => re.test(c))); }
function studentRows(t) { return t.rows.filter((r) => r.length > 3 && /^\d+$/.test(String(r[0]).trim())); }

function compareTerm(t, exp) {
  const out = [];
  const cols = columns(t);
  const idx = {
    school: findCol(cols, /수업\s*일수/), present: findCol(cols, /출석\s*일수/), recog: findCol(cols, /출석\s*인정/), conv: findCol(cols, /환산/), perfect: findCol(cols, /개근/),
  };
  for (const k of KINDS) for (const r of REASONS) idx[`${k}${r}`] = findCol(cols, new RegExp(k), new RegExp(r));
  const rows = studentRows(t);
  if (rows.length !== exp.students.length) out.push({ where: 'att-term', what: `학생 줄이 ${rows.length}개 (정답 ${exp.students.length}명)` });
  for (const s of exp.students) {
    const r = rows.find((x) => Number(x[0]) === s.no);
    if (!r) continue;
    const want = { school: s.schoolDays, present: s.present, recog: s.recognized, conv: s.converted };
    for (const k of KINDS) for (const rr of REASONS) want[`${k}${rr}`] = s.t[k][rr];
    for (const [k, v] of Object.entries(want)) {
      if (idx[k] < 0) continue;
      if (n(r[idx[k]]) !== v) out.push({ where: 'att-term', what: `${s.no}번 ${s.name} ${cols[idx[k]]}: 화면 ${r[idx[k]]} / 정답 ${v}` });
    }
    if (idx.perfect >= 0 && /개근|○|O|✓|예/.test(r[idx.perfect]) !== s.perfect) out.push({ where: 'att-term', what: `${s.no}번 ${s.name} 개근: 화면 "${r[idx.perfect]}" / 정답 ${s.perfect ? '개근' : '아님'}` });
  }
  const missing = Object.entries(idx).filter(([, v]) => v < 0).map(([k]) => k);
  if (missing.length) out.push({ where: 'att-term', what: `표에서 못 찾은 칸: ${missing.join(', ')}`, level: 'info', cols });
  return out;
}

function compareMonth(t, exp, m) {
  const out = [];
  if (!t) return [{ where: 'att-month', what: `${m} 표를 못 읽음` }];
  const cols = columns(t);
  const idx = { school: findCol(cols, /수업\s*일수/), present: findCol(cols, /출석\s*일수/), recog: findCol(cols, /출석\s*인정/) };
  for (const k of KINDS) {
    const all = findCol(cols, new RegExp(`^${k}$`));
    if (all >= 0) idx[k] = all;
    for (const r of REASONS) { const i = findCol(cols, new RegExp(k), new RegExp(r)); if (i >= 0) idx[`${k}${r}`] = i; }
  }
  const rows = studentRows(t);
  for (const s of exp.students) {
    const r = rows.find((x) => Number(x[0]) === s.no);
    const bm = s.byMonth[m];
    if (!r) { if (bm.schoolDays) out.push({ where: 'att-month', what: `${m} ${s.no}번 줄이 없음` }); continue; }
    const want = { school: bm.schoolDays, present: bm.present, recog: bm.recognized };
    for (const k of KINDS) { want[k] = REASONS.reduce((a, rr) => a + bm.t[k][rr], 0); for (const rr of REASONS) want[`${k}${rr}`] = bm.t[k][rr]; }
    for (const [k, v] of Object.entries(want)) {
      if (idx[k] === undefined || idx[k] < 0) continue;
      if (n(r[idx[k]]) !== v) out.push({ where: 'att-month', what: `${m} ${s.no}번 ${s.name} ${cols[idx[k]]}: 화면 ${r[idx[k]]} / 정답 ${v}` });
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await checkAttendance(path.resolve(process.argv[2]));
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    for (const s of r.steps) console.log(`${s.ok ? '✓' : '✗'} ${s.name} ${s.detail}`);
    for (const e of r.errors) console.log('JS 오류:', e);
    for (const x of r.problems) console.log(`❌ [${x.where}] ${x.what}${x.got ? ` (${String(x.got).replace(/\s+/g, ' ').slice(0, 120)})` : ''}${x.cols ? ` 칸: ${x.cols.join('|')}` : ''}`);
    console.log(`\n틀린 곳 ${r.problems.filter((x) => x.level !== 'info').length}개`);
  }
}
