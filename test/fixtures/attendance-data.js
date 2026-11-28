// 시뮬레이션 #5 "우리 반 출결부"용 가상 출결 자료와 정답 계산기.
// 2026학년도 1학기 2학년 3반(26명: 처음 25명 + 4월 전입 1명, 5월 전출 1명)의 학사 일정·명단·출결 기록을 만든다.
// 기록에는 실제 학교에서 흔히 생기는 지저분한 줄을 일부러 넣는다:
//   같은 줄 두 번(중복), 주말·휴업일에 잘못 들어간 기록, 전입 전·전출 뒤 기록, 명단에 없는 번호,
//   같은 날 지각+조퇴, 결과(일부 교시 빠짐), 출석인정 결석, 윈도우 줄바꿈(\r\n).
// expected() 는 프롬프트에 적은 규칙대로 학생별·월별·학기 합계를 계산한 "정답" 이다 (시간대에 흔들리지 않게 날짜를 글자로만 다룬다).

export const TERM = { start: '2026-03-03', end: '2026-07-17' };
// 공휴일·대체공휴일·재량휴업일 (주말은 따로 빠짐)
export const HOLIDAYS = [
  { date: '2026-05-04', name: '재량휴업일' },
  { date: '2026-05-05', name: '어린이날' },
  { date: '2026-05-25', name: '부처님오신날 대체공휴일' },
  { date: '2026-06-03', name: '전국동시지방선거' },
];

const NAMES = ['강민준', '김서연', '김도윤', '이하은', '박지호', '최서윤', '정예준', '윤지우', '장하준', '임수아',
  '한시우', '오지민', '서유준', '신채원', '권주원', '황다은', '안건우', '송하린', '전우진', '홍예린',
  '유지환', '고소율', '문현우', '양서아', '손민재', '배윤서'];

// 7번 정예준: 5월 29일(금)까지 다니고 전출. 26번 배윤서: 4월 13일(월) 전입.
export const ROSTER = NAMES.map((name, i) => ({ no: i + 1, name, in: i === 25 ? '2026-04-13' : '', out: i === 6 ? '2026-05-29' : '' }));

const pad = (n) => String(n).padStart(2, '0');
const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fmt = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const weekday = (s) => toDate(s).getUTCDay(); // 0 일 … 6 토

export function schoolDays(from = TERM.start, to = TERM.end) {
  const hol = new Set(HOLIDAYS.map((h) => h.date));
  const out = [];
  for (let d = toDate(from); fmt(d) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const s = fmt(d);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6 && !hol.has(s)) out.push(s);
  }
  return out;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// 기록 한 줄: { date, no, name, type: 결석|지각|조퇴|결과, reason: 질병|미인정|기타|출석인정, periods, note }
export function makeRecords(seed = 2026) {
  const r = rng(seed);
  const days = schoolDays();
  const recs = [];
  const enrolled = (st, d) => (!st.in || d >= st.in) && (!st.out || d <= st.out);
  const types = [['지각', 0.4], ['결석', 0.25], ['조퇴', 0.2], ['결과', 0.15]];
  const reasons = [['질병', 0.45], ['미인정', 0.3], ['기타', 0.1], ['출석인정', 0.15]];
  const pick = (list) => { let x = r(); for (const [v, p] of list) if ((x -= p) < 0) return v; return list[0][0]; };
  for (const st of ROSTER) {
    if (st.no === 3 || st.no === 15) continue; // 개근 학생 두 명
    const n = Math.floor(r() * 6) + (st.no % 5 === 0 ? 4 : 0);
    const used = new Set();
    for (let k = 0; k < n; k++) {
      const d = days[Math.floor(r() * days.length)];
      if (!enrolled(st, d) || used.has(d)) continue;
      used.add(d);
      const type = pick(types);
      const reason = pick(reasons);
      recs.push({ date: d, no: st.no, name: st.name, type, reason, periods: type === '결과' ? `${2 + Math.floor(r() * 3)}-${5 + Math.floor(r() * 2)}` : '', note: '' });
    }
  }
  // ── 일부러 넣는 경우들 ──
  const S = (no) => ROSTER[no - 1];
  const add = (date, no, type, reason, extra = {}) => recs.push({ date, no, name: S(no).name, type, reason, periods: '', note: '', ...extra });
  // 미인정 지각 3번 → 환산 결석 1일 (4번 이하은: 지각 2 + 조퇴 1 = 3번, 미인정만)
  add('2026-03-10', 4, '지각', '미인정'); add('2026-03-24', 4, '지각', '미인정'); add('2026-04-07', 4, '조퇴', '미인정');
  // 같은 날 지각 + 조퇴 (둘 다 센다)
  add('2026-04-21', 9, '지각', '질병'); add('2026-04-21', 9, '조퇴', '질병');
  // 질병 결석 3일 연속 (월말·월초에 걸침: 3월 30·31일, 4월 1일)
  add('2026-03-30', 12, '결석', '질병'); add('2026-03-31', 12, '결석', '질병'); add('2026-04-01', 12, '결석', '질병');
  // 결과(3·4교시만 빠짐)
  add('2026-06-10', 18, '결과', '미인정', { periods: '3-4' });
  // 출석인정 결석(대회 참가): 결석으로 세지 않음
  add('2026-05-14', 21, '결석', '출석인정', { note: '도 과학탐구대회' });
  // 학기 첫날·마지막 날
  add('2026-03-03', 2, '지각', '질병'); add('2026-07-17', 2, '조퇴', '기타');
  // 중복: 똑같은 줄이 두 번 (나이스에서 내려받은 파일 두 개를 이어 붙임)
  add('2026-04-08', 11, '결석', '미인정'); add('2026-04-08', 11, '결석', '미인정');
  add('2026-06-17', 20, '지각', '질병'); add('2026-06-17', 20, '지각', '질병');
  const bad = [];
  // 주말에 잘못 들어간 기록 (토요일)
  bad.push({ date: '2026-04-18', no: 5, name: S(5).name, type: '결석', reason: '미인정', periods: '', note: '', why: 'weekend' });
  // 휴업일(어린이날)에 잘못 들어간 기록
  bad.push({ date: '2026-05-05', no: 6, name: S(6).name, type: '결석', reason: '질병', periods: '', note: '', why: 'holiday' });
  // 전출 뒤 기록 (7번은 5월 29일까지)
  bad.push({ date: '2026-06-02', no: 7, name: S(7).name, type: '결석', reason: '미인정', periods: '', note: '', why: 'not-enrolled' });
  // 전입 전 기록 (26번은 4월 13일부터)
  bad.push({ date: '2026-04-06', no: 26, name: S(26).name, type: '지각', reason: '미인정', periods: '', note: '', why: 'not-enrolled' });
  // 학기 밖 (여름방학)
  bad.push({ date: '2026-07-20', no: 8, name: S(8).name, type: '결석', reason: '질병', periods: '', note: '', why: 'out-of-term' });
  // 명단에 없는 번호 (옆 반 학생 기록이 섞임)
  bad.push({ date: '2026-04-15', no: 27, name: '김하람', type: '지각', reason: '질병', periods: '', note: '', why: 'unknown-student' });
  recs.push(...bad);
  recs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.no - b.no));
  return recs;
}

export const RECORDS = makeRecords();

const csvCell = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
export function recordsCsv(recs = RECORDS, { crlf = true } = {}) {
  const nl = crlf ? '\r\n' : '\n';
  return ['날짜,번호,이름,구분,사유,교시,비고', ...recs.map((x) => [x.date, x.no, x.name, x.type, x.reason, x.periods, x.note].map(csvCell).join(','))].join(nl) + nl;
}
export function rosterCsv() {
  return ['번호,이름,전입일,전출일', ...ROSTER.map((s) => [s.no, s.name, s.in, s.out].join(','))].join('\r\n') + '\r\n';
}
export function holidaysText() {
  return HOLIDAYS.map((h) => `${h.date} ${h.name}`).join('\n');
}

// ── 정답 ──
// 규칙(프롬프트에 적은 것과 같다):
//  1) 수업일수 = 학기 안의 평일 − 휴업일. 학생별로는 전입일부터 / 전출일까지만.
//  2) 주말·휴업일·학기 밖·재적 기간 밖 기록, 명단에 없는 번호는 세지 않고 "확인 필요" 로 보여 줌.
//  3) 날짜·번호·구분·사유가 모두 같은 줄은 한 번만 센다.
//  4) 결석·지각·조퇴·결과를 질병·미인정·기타로 나눠 센다. 출석인정은 출석으로 친다(결석·지각 등 어디에도 넣지 않고 따로 셈).
//  5) 미인정 지각·조퇴·결과를 합쳐 3번마다 미인정 결석 1일로 환산(환산 결석, 나머지는 버림).
//  6) 출석일수 = 학생 수업일수 − (질병+미인정+기타 결석).
//  7) 개근 = 학기 내내 재적 + 결석·지각·조퇴·결과(출석인정 제외) 0.
export const KINDS = ['결석', '지각', '조퇴', '결과'];
export const REASONS = ['질병', '미인정', '기타'];

export function expected(recs = RECORDS) {
  const hol = new Set(HOLIDAYS.map((h) => h.date));
  const all = schoolDays();
  const seen = new Set();
  const flagged = [];
  const dup = [];
  const counted = [];
  for (const x of recs) {
    const st = ROSTER.find((s) => s.no === Number(x.no));
    const w = weekday(x.date);
    let why = '';
    if (!st) why = 'unknown-student';
    else if (x.date < TERM.start || x.date > TERM.end) why = 'out-of-term';
    else if (w === 0 || w === 6) why = 'weekend';
    else if (hol.has(x.date)) why = 'holiday';
    else if ((st.in && x.date < st.in) || (st.out && x.date > st.out)) why = 'not-enrolled';
    if (why) { flagged.push({ ...x, why }); continue; }
    const key = `${x.date}|${x.no}|${x.type}|${x.reason}`;
    if (seen.has(key)) { dup.push(x); continue; }
    seen.add(key);
    counted.push(x);
  }
  const blank = () => Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries(REASONS.map((r) => [r, 0]))]));
  const months = [...new Set(all.map((d) => d.slice(0, 7)))];
  const students = ROSTER.map((s) => {
    const days = all.filter((d) => (!s.in || d >= s.in) && (!s.out || d <= s.out));
    const mine = counted.filter((x) => x.no === s.no);
    const tally = (list) => {
      const t = blank();
      let recognized = 0;
      for (const x of list) {
        if (x.reason === '출석인정') recognized++;
        else t[x.type][x.reason]++;
      }
      return { t, recognized };
    };
    const { t, recognized } = tally(mine);
    const absent = REASONS.reduce((a, r) => a + t['결석'][r], 0);
    const unexcusedPartial = t['지각']['미인정'] + t['조퇴']['미인정'] + t['결과']['미인정'];
    const byMonth = Object.fromEntries(months.map((m) => {
      const md = days.filter((d) => d.startsWith(m));
      const mt = tally(mine.filter((x) => x.date.startsWith(m)));
      const mAbsent = REASONS.reduce((a, r) => a + mt.t['결석'][r], 0);
      return [m, { schoolDays: md.length, ...mt, absent: mAbsent, present: md.length - mAbsent }];
    }));
    const anyMark = KINDS.some((k) => REASONS.some((r) => t[k][r] > 0));
    return {
      no: s.no, name: s.name, in: s.in, out: s.out,
      schoolDays: days.length, present: days.length - absent, absent, t, recognized,
      converted: Math.floor(unexcusedPartial / 3),
      perfect: !s.in && !s.out && !anyMark,
      byMonth,
    };
  });
  const monthTotals = Object.fromEntries(months.map((m) => [m, {
    schoolDays: all.filter((d) => d.startsWith(m)).length,
    ...Object.fromEntries(KINDS.map((k) => [k, students.reduce((a, s) => a + REASONS.reduce((b, r) => b + s.byMonth[m].t[k][r], 0), 0)])),
  }]));
  return { schoolDays: all.length, months, monthTotals, students, flagged, dup, counted };
}
