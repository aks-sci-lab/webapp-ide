// 중계(ai-relay) 폴더의 질문 파일로 프롬프트 캐시가 얼마나 아껴 줄지 어림한다 (API 키 없이).
//   node scripts/relay-cache-cost.js <relay폴더> [...]
// 각 호출마다:
//   - 이전 호출과 겹치는 가장 긴 앞부분 (이론상 최대로 재사용할 수 있는 양) — 예전 순서 / 새 순서
//   - 실제 캐시 모델: 캐시 표시(중단점)가 있는 자리에서만 저장·재사용. 중단점은 ① system 끝 ② 영역 호출의 바뀌지 않는 앞부분 끝.
//     512 토큰보다 짧은 앞부분은 캐시되지 않음. 5분 안에 이어서 부른다고 가정 (중계는 사람이 답해 느리므로 실제보다 유리한 가정).
// 영역 호출(사용자 글이 "# 앱" 으로 시작)은 lib/ai.js buildPromptParts 의 새 순서로 절을 옮겨 흉내 낸다 (내용은 그대로).
// 비용: 입력 가격 × (캐시 안 됨 1, 캐시 쓰기 1.25, 캐시 읽기 0.1) + 출력 가격 × 출력.
import fs from 'node:fs';
import path from 'node:path';
import { estTokens, PRICES } from './relay-cost.js';

const READ = 0.1;
const WRITE = 1.25;
const MIN_CACHE = 512;
// 새 순서에서 앞부분으로 가는 절 (lib/ai.js buildPromptParts 의 stable 과 같은 차례)
const STABLE_HEADS = ['# 앱', '# 결정 메모', '# 가져온 앱 안내', '# 프로젝트 전체 요청', '# 이 앱에 켜진 스킬', '# 디자인 토큰'];

export function parseQuestion(text) {
  const body = text.replace(/^<!--[^\n]*-->\n/, '');
  const s = body.indexOf('# SYSTEM\n');
  const u = body.indexOf('\n\n# USER\n');
  if (s < 0 || u < 0) return { system: '', user: body };
  return { system: body.slice(s + 9, u), user: body.slice(u + 9).replace(/\n$/, '') };
}

// 영역 호출이면 { stable, volatile } 로 나눈다 (아니면 null)
export function reorderRegion(user) {
  if (!user.startsWith('# 앱\n')) return null;
  const req = user.indexOf('\n# 요청\n', user.indexOf('\n# 구현할 영역\n'));
  if (req < 0) return null;
  const head = user.slice(0, req);
  const tail = user.slice(req); // "# 요청" 과 그 뒤 (요청 글 안의 "# 고쳐야 할 문제" 도 여기)
  const parts = head.split(/\n(?=# )/);
  const stable = [];
  const volatile = [];
  for (const p of parts) (STABLE_HEADS.some((h) => p.startsWith(h)) ? stable : volatile).push(p);
  return { stable: `${stable.join('\n')}\n`, volatile: `${volatile.join('\n')}${tail}` };
}

const lcp = (a, b) => {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
};

export function relayCacheCost(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^q-\d+\.md$/.test(f)).sort();
  const before = [];
  const after = [];
  const seen = new Set(); // 캐시에 쓴 앞부분 (중단점 자리)
  const seenSys = new Set(); // 예전 순서 + system 만 캐시했을 때
  const tot = { calls: files.length, input: 0, output: 0, idealBefore: 0, idealAfter: 0, sysOnly: { read: 0, write: 0 }, cached: { read: 0, write: 0 } };
  for (const f of files) {
    const q = parseQuestion(fs.readFileSync(path.join(dir, f), 'utf8'));
    const a = path.join(dir, f.replace(/^q-/, 'a-'));
    const out = fs.existsSync(a) ? estTokens(fs.readFileSync(a, 'utf8')) : 0;
    const textBefore = `${q.system}\n${q.user}`;
    const split = reorderRegion(q.user);
    const textAfter = split ? `${q.system}\n${split.stable}${split.volatile}` : textBefore;
    const total = estTokens(textBefore);
    tot.input += total;
    tot.output += out;
    // 이론상 최대: 이전 어느 호출과든 겹치는 가장 긴 앞부분
    const best = (list, t) => list.reduce((m, x) => Math.max(m, lcp(x, t)), 0);
    tot.idealBefore += estTokens(textBefore.slice(0, best(before, textBefore)));
    tot.idealAfter += estTokens(textAfter.slice(0, best(after, textAfter)));
    before.push(textBefore);
    after.push(textAfter);
    // 실제 캐시 모델 (중단점 자리에서만)
    const simulate = (points, store, acc) => {
      const ok = points.filter((p) => estTokens(p) >= MIN_CACHE);
      let read = 0;
      for (const p of ok) if (store.has(p)) read = Math.max(read, estTokens(p));
      const last = ok.at(-1);
      const write = last && !store.has(last) ? estTokens(last) - read : 0;
      ok.forEach((p) => store.add(p));
      acc.read += read;
      acc.write += write;
    };
    simulate([`${q.system}\n`], seenSys, tot.sysOnly);
    simulate(split ? [`${q.system}\n`, `${q.system}\n${split.stable}`] : [`${q.system}\n`], seen, tot.cached);
  }
  const cost = (acc) => Object.fromEntries(Object.entries(PRICES).map(([m, [i, o]]) => {
    const inUnits = acc ? (tot.input - acc.read - acc.write) + acc.read * READ + acc.write * WRITE : tot.input;
    return [m, Math.round((inUnits * i + tot.output * o) / 1e4) / 100];
  }));
  return { ...tot, cost: { none: cost(null), sysOnly: cost(tot.sysOnly), cached: cost(tot.cached) } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = process.argv.slice(2).map((d) => ({ name: path.basename(d), ...relayCacheCost(d) }));
  const pct = (a, b) => `${Math.round((1 - a / b) * 100)}%`;
  const k = (n) => `${(n / 1000).toFixed(0)}k`;
  console.log('| 틀 | 호출 | 입력 | 출력 | 겹침 최대(예전 순서) | 겹침 최대(새 순서) | 실제 읽기 / 쓰기 | Opus 캐시 없음 → system 만 → 새 순서 | Sonnet 캐시 없음 → 새 순서 | 줄어듦(Opus) |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---|---|---:|');
  const sum = { calls: 0, input: 0, output: 0, idealBefore: 0, idealAfter: 0, read: 0, write: 0, o0: 0, o1: 0, o2: 0, s0: 0, s2: 0 };
  for (const r of rows) {
    const o = [r.cost.none['Opus 5.5'], r.cost.sysOnly['Opus 5.5'], r.cost.cached['Opus 5.5']];
    const s = [r.cost.none['Sonnet 5.5'], r.cost.cached['Sonnet 5.5']];
    console.log(`| ${r.name} | ${r.calls} | ${k(r.input)} | ${k(r.output)} | ${k(r.idealBefore)} | ${k(r.idealAfter)} | ${k(r.cached.read)} / ${k(r.cached.write)} | $${o[0]} → $${o[1]} → $${o[2]} | $${s[0]} → $${s[1]} | ${pct(o[2], o[0])} |`);
    Object.assign(sum, { calls: sum.calls + r.calls, input: sum.input + r.input, output: sum.output + r.output, idealBefore: sum.idealBefore + r.idealBefore, idealAfter: sum.idealAfter + r.idealAfter, read: sum.read + r.cached.read, write: sum.write + r.cached.write, o0: sum.o0 + o[0], o1: sum.o1 + o[1], o2: sum.o2 + o[2], s0: sum.s0 + s[0], s2: sum.s2 + s[1] });
  }
  if (rows.length > 1) {
    const r2 = (n) => Math.round(n * 100) / 100;
    console.log(`| **합계** | ${sum.calls} | ${k(sum.input)} | ${k(sum.output)} | ${k(sum.idealBefore)} | ${k(sum.idealAfter)} | ${k(sum.read)} / ${k(sum.write)} | $${r2(sum.o0)} → $${r2(sum.o1)} → $${r2(sum.o2)} | $${r2(sum.s0)} → $${r2(sum.s2)} | ${pct(sum.o2, sum.o0)} |`);
  }
}
