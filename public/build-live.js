// 🔭 만드는 중간 과정 보기 — 화면을 건드리지 않는 부분 (브라우저·시험 공용)
//  - 칸마다 AI 가 흘려보내는 글을 받아, 지금 무엇을 쓰는지(설명·화면 모양·꾸미기·누르면 하는 일)와 줄 수를 센다 (createStreamReader)
//  - 계획·나누기·점검 AI 가 쓰는 JSON 조각에서 사람이 읽을 이름(칸 이름·점검할 것·고칠 곳)을 뽑는다 (partialItems)
//  - 만들기 한 번의 상태: 칸 목록·칸마다 상태·소식·지난 시간·남은 시간 어림 (createBuildLive)
// 그리는 쪽은 public/build-live-ui.js (🧭 길잡이 "만드는 중" 창 + 미리보기 안 칸 표시)
// 2026-12-16 주인: "만드는 과정이 너무 숨겨져 있는거 같아. 중간 과정이 뒤에 백그라운드에서 표시되게 하면 기다리는동안 덜 지루할거 같아"

// ───────────── 칸 AI 가 쓰는 글 읽기 ─────────────
const FENCE_PART = { html: 'html', htm: 'html', xml: 'html', css: 'css', js: 'js', javascript: 'js', mjs: 'js', memo: 'memo' };
// 코딩 용어 대신 쓰는 말 (화면 글에 HTML·CSS·JS 를 쓰지 않는다)
export const PART_WORDS = { say: '하려는 일 설명', html: '화면 모양', css: '색·크기 꾸미기', js: '누르면 하는 일', memo: '기억할 규칙', other: '정리' };
export const TAIL_LINES = 14;
const SAY_MAX = 400;

// 글을 조금씩 넣으면(push) 지금 상태를 돌려준다(snapshot). 글 전체를 쌓아 두지 않는다 (긴 칸도 가볍게)
export function createStreamReader() {
  let buf = ''; // 아직 줄이 끝나지 않은 글
  let fence = ''; // 지금 열린 코드 묶음 ('' 이면 바깥: AI 의 설명)
  let chars = 0;
  let codeLines = 0;
  const lines = { html: 0, css: 0, js: 0 };
  const said = [];
  const tail = [];
  const onLine = (line) => {
    const m = /^\s*```\s*([A-Za-z]*)/.exec(line);
    if (m) {
      fence = fence ? '' : FENCE_PART[m[1].toLowerCase()] || 'other';
      return;
    }
    if (fence) {
      if (fence === 'memo') return;
      if (lines[fence] !== undefined) lines[fence]++;
      codeLines++;
      tail.push(line);
      if (tail.length > TAIL_LINES) tail.shift();
      return;
    }
    const t = line.trim();
    // 제작기가 끼워 넣는 알림 줄(그림 보냄·다시 요청·제공자 바꿈 …)은 AI 의 설명이 아니다
    if (!t || /^(?:📷|🖼|🍃|🔄|🔁|📏|🔎)/u.test(t)) return;
    if (said.join(' ').length < SAY_MAX) said.push(t);
  };
  return {
    push(text) {
      const s = String(text || '');
      chars += s.length;
      buf += s;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        onLine(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
      // 줄 바꿈 없이 아주 길게 오는 글(약한 AI)이 쌓이지 않게
      if (buf.length > 4000) { onLine(buf); buf = ''; }
    },
    snapshot() {
      // 끝나지 않은 마지막 줄도 함께 보여 준다 (글자가 하나씩 써지는 모습)
      const opening = !fence && /^\s*```\s*([A-Za-z]*)/.exec(buf);
      const before = fence || (codeLines ? 'other' : 'say');
      // 여는 줄이 아직 덜 왔으면("```ht") 무엇이 될지 모르니 앞 상태 그대로
      const lang = opening ? opening[1].toLowerCase() : '';
      const part = !opening ? before : FENCE_PART[lang] || (Object.keys(FENCE_PART).some((k) => k.startsWith(lang)) ? before : 'other');
      const t = fence && fence !== 'memo' && buf ? [...tail.slice(-(TAIL_LINES - 1)), buf] : [...tail];
      return { chars, part, lines: { ...lines }, codeLines, say: cleanSay(said.join(' ')), tail: t };
    },
  };
}

// AI 의 설명 줄 → 사람이 읽을 한두 문장 (마크다운 표시·코드 낱말을 뺀다)
export function cleanSay(text) {
  return String(text || '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/\*\*|__|^#+\s*/gm, '')
    .replace(/<[^>\n]{1,80}>/g, '')
    .replace(/\b(?:app|root|document|window)\.[\w.]+(?:\([^)]*\))?/g, '')
    .replace(/\b[a-z]+(?:-[a-z0-9]+)+\b/g, '')
    .replace(/\(\s*[,·]?\s*\)/g, '')
    .replace(/\s+([,.·)])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 220);
}

// ───────────── 계획·점검 AI 가 쓰는 JSON 조각에서 이름 뽑기 ─────────────
// 끝까지 닫힌 글("…")만 본다. 영어·코드 이름은 빼고 한글이 든 것만 (칸 id 는 resolve 로 칸 이름이 될 때만)
export function partialItems(text, { resolve = null, max = 12 } = {}) {
  const out = [];
  const seen = new Set();
  const re = /"(title|name|what|problem|why|region|screenTitle)"\s*:\s*"((?:[^"\\\n]|\\.){1,200})"/g;
  let m;
  while ((m = re.exec(String(text || ''))) && out.length < max) {
    let v = m[2];
    try { v = JSON.parse(`"${v}"`); } catch { continue; }
    v = String(v).replace(/\s+/g, ' ').trim();
    if (m[1] === 'region') v = resolve ? String(resolve(v) || '') : '';
    // 칸 id 같은 코드 이름(s1-main)은 빼고 사람이 읽을 말만
    else {
      const plain = v.replace(/\b[a-z][a-z0-9]*(?:-[a-z0-9]+)+\b/g, '').replace(/^[\s:·,/-]+|[\s:·,/-]+$/g, '').replace(/\s{2,}/g, ' ');
      // 코드 이름을 빼고 나니 "넣기"처럼 짧게 남으면 뜻이 없다
      if (plain !== v && plain.replace(/\s/g, '').length < 4) continue;
      v = plain;
    }
    if (!v || (v.match(/[가-힣]/g) || []).length < 2) continue;
    v = v.length > 48 ? `${v.slice(0, 46).replace(/\s+\S*$/, '')}…` : v;
    if (seen.has(v)) continue;
    seen.add(v);
    out.push({ key: m[1], text: v });
  }
  return out;
}

// AI 용도(purpose) → 화면에 보일 이름 (코딩 용어 없이)
const PURPOSE_WORDS = {
  plan: '화면과 할 일 계획', 'plan-review': '계획 다시 보기', 'plan-layout-fix': '칸 배치 고치기', 'tests-gen': '써 볼 순서 만들기',
  'quality-brief': '전문가 설계서', 'quality-review': '앱 전체 살펴보기', 'shared-css': '앱 전체 꾸미기', 'module-edit': '넣은 기능 고치기',
  'feature-names': '기능 이름 붙이기', 'describe-workload': '요청 정리', 'skeleton-read': '칸 모양 읽기',
};
export const purposeWord = (p) => PURPOSE_WORDS[String(p || '').replace(/-repair$/, '')] || 'AI 작업';
// 여러 번에 나눠 묻는 일이면 몇 번째인지 (칸이 많은 앱은 "칸마다 할 일 나누기"를 화면 묶음마다 따로 물어 수십 분이 걸린다)
export const partWord = (part) => (Array.isArray(part) && part.length === 2 && part[1] > 1 ? ` · ${part[1]}묶음 가운데 ${part[0]}번째` : '');

// ───────────── 시간 ─────────────
export function fmtSecs(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 ${s % 60}초`;
  return `${Math.floor(m / 60)}시간 ${m % 60}분`;
}

// 남은 칸을 다 만들 때까지 어림 (끝난 칸들의 평균 시간 × 남은 차례). 끝난 칸이 없으면 '' (어림할 수 없음)
// regions: [{ state, dur, secs }], parallel: 한 번에 만드는 칸 수
export function etaSec(regions, parallel = 1) {
  const list = regions || [];
  const durs = list.filter((r) => r.state === 'done' && r.dur > 0 && !r.fixed).map((r) => r.dur);
  if (!durs.length) return null;
  const avg = durs.reduce((a, b) => a + b, 0) / durs.length;
  const running = list.filter((r) => r.state === 'run' || r.state === 'check');
  const waiting = list.filter((r) => r.state === 'wait').length;
  const left = waiting + running.length;
  if (!left) return 0;
  const p = Math.max(1, Math.min(Number(parallel) || 1, left));
  const ranAvg = running.length ? running.reduce((a, r) => a + (r.secs || 0), 0) / running.length : 0;
  return Math.max(5, Math.round(Math.ceil(left / p) * avg - Math.min(ranAvg, avg * 0.9)));
}
export function etaText(sec) {
  if (sec == null) return '';
  if (sec <= 0) return '';
  if (sec < 60) return '1분 안쪽';
  return `어림잡아 ${Math.round(sec / 60)}분쯤`;
}

// ───────────── 만들기 한 번의 상태 ─────────────
// 칸 상태: wait(차례 기다림) · run(AI 가 쓰는 중) · check(잘 열리는지 보는 중) · done(끝) · fail(못 만듦)
const NEWS_MAX = 40;
export function createBuildLive({ now = () => Date.now() } = {}) {
  const subs = new Set();
  let st = blank();
  function blank() {
    return { active: false, startedAt: 0, endedAt: 0, parallel: 1, stage: '', regions: new Map(), screens: [], news: [], ai: null, title: '' };
  }
  let queued = false;
  const changed = () => {
    if (queued) return;
    queued = true;
    // 글이 아주 잘게 와도 그리는 일은 한 번에 모아서 (화면이 바쁘지 않게)
    Promise.resolve().then(() => { queued = false; for (const fn of subs) { try { fn(); } catch {} } });
  };
  const regionOf = (id, extra = {}) => {
    let r = st.regions.get(id);
    if (!r) {
      r = { id, title: extra.title || id, screen: extra.screen || '', screenTitle: extra.screenTitle || '', task: '', state: 'wait', fixed: 0, attempt: 1, startedAt: 0, hasText: false, doneAt: 0, dur: 0, reader: null, error: '', note: '', say: '', planned: false };
      st.regions.set(id, r);
    }
    for (const k of ['title', 'screen', 'screenTitle']) if (extra[k]) r[k] = extra[k];
    return r;
  };
  const news = (icon, text, extra = {}) => {
    const t = String(text || '').trim();
    if (!t) return;
    // 같은 소식이 바로 이어지면 하나로
    if (st.news[0]?.text === t) return;
    st.news.unshift({ at: now(), icon: icon || '•', text: t, ...extra });
    if (st.news.length > NEWS_MAX) st.news.length = NEWS_MAX;
  };

  const api = {
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    get active() { return st.active; },
    // 만들기 시작: 칸 목록은 plan() 으로 따로 (아직 화면을 나누기 전일 수 있다)
    begin({ parallel = 1, title = '' } = {}) {
      st = blank();
      st.active = true;
      st.startedAt = now();
      st.parallel = Math.max(1, Number(parallel) || 1);
      st.title = title;
      changed();
    },
    end({ ok = true, aborted = false, error = '' } = {}) {
      if (!st.active) return;
      st.active = false;
      st.endedAt = now();
      st.ai = null;
      if (aborted) news('⏹', '그만 만들기를 눌러 멈췄어요');
      else if (!ok && error) news('😥', `멈췄어요: ${String(error).slice(0, 120)}`, { kind: 'err' });
      changed();
    },
    setParallel(n) { st.parallel = Math.max(1, Number(n) || 1); },
    stage(label) {
      const l = String(label || '');
      if (l === st.stage) return;
      st.stage = l;
      changed();
    },
    // 화면을 나눈 뒤의 칸 목록: [{ id, title, screen, screenTitle, built }] (built: 이미 만든 칸 — 이어서 만들기)
    plan(entries = [], screens = []) {
      const keep = new Set();
      for (const e of entries) {
        if (!e?.id) continue;
        keep.add(e.id);
        const r = regionOf(e.id, e);
        r.planned = true;
        if (e.built && r.state === 'wait') r.state = 'done';
      }
      // 계획에서 빠진 칸(지난 배치)은 지운다. 지금 만드는 칸은 그대로
      for (const [id, r] of st.regions) if (!keep.has(id) && r.state === 'wait') st.regions.delete(id);
      st.screens = (screens || []).map((s) => ({ id: s.id, title: s.title || s.id }));
      changed();
    },
    // 칸마다 할 일 (지시 분배 결과): { id: '할 일 한 줄' }
    tasks(map = {}) {
      for (const [id, t] of Object.entries(map)) if (st.regions.has(id)) st.regions.get(id).task = String(t || '').slice(0, 160);
      changed();
    },
    // extra.fix: 이미 있는 칸을 고치는 일 (점검 뒤 고치기·다듬기·대화로 고치기). 처음 만드는 칸은 false
    regionStart(id, extra = {}) {
      const r = regionOf(id, extra);
      r.state = 'run';
      r.fix = Boolean(extra.fix);
      r.attempt = 1;
      r.startedAt = now();
      r.hasText = false;
      r.doneAt = 0;
      r.error = '';
      r.note = String(extra.why || '').slice(0, 140);
      r.reader = createStreamReader();
      r.say = '';
      changed();
    },
    regionDelta(id, text) {
      const r = st.regions.get(id);
      if (!r || r.state !== 'run' || !r.reader) return;
      r.hasText = true;
      r.reader.push(text);
      changed();
    },
    // 자동 검사에서 문제를 찾아 다시 쓰게 함 (서버의 { type: 'retry' })
    regionRetry(id, { attempt = 2, of = 3, problems = [] } = {}) {
      const r = st.regions.get(id);
      if (!r) return;
      r.attempt = attempt;
      r.reader = createStreamReader();
      r.hasText = false;
      r.note = `검사에서 고칠 점을 찾아 다시 쓰는 중이에요 (${attempt}/${of}번째)${problems.length ? ` — ${cleanSay(problems[0]).slice(0, 80)}` : ''}`;
      changed();
    },
    // 저장했고, 숨은 미리보기에서 잘 열리는지 보는 중
    regionSaved(id) {
      const r = st.regions.get(id);
      if (!r) return;
      if (r.reader) r.say = r.reader.snapshot().say;
      r.state = 'check';
      changed();
    },
    // aborted: ⏹ 그만 만들기로 끊김 — 못 만든 칸으로 세지 않고 처음 상태로 둔다
    regionEnd(id, { ok = true, error = '', same = false, aborted = false } = {}) {
      const r = st.regions.get(id);
      if (!r) return;
      if (r.reader) r.say = r.reader.snapshot().say || r.say;
      r.doneAt = now();
      const secs = Math.round((r.doneAt - (r.startedAt || r.doneAt)) / 1000);
      r.reader = null;
      if (aborted) {
        r.state = r.fix ? 'done' : 'wait';
        r.doneAt = 0;
      } else if (ok) {
        if (r.fix) r.fixed = (r.fixed || 0) + 1;
        else r.dur = secs;
        r.state = 'done';
        if (st.active) news(r.fix ? '🩺' : '✓', `${r.fix ? `'${r.title}' 칸을 고쳤어요` : `'${r.title}' 칸을 다 만들었어요`}${same ? ' (바뀐 곳은 없어요)' : ''} · ${fmtSecs(secs)}`, { region: id, say: r.say });
      } else {
        r.state = 'fail';
        r.error = String(error || '').slice(0, 160);
        if (st.active) news('✗', `'${r.title}' 칸을 ${r.fix ? '고치지' : '만들지'} 못했어요${r.error ? `: ${r.error}` : ''}`, { region: id, kind: 'err' });
      }
      changed();
    },
    news(icon, text, extra) { news(icon, text, extra); changed(); },
    // 보이는 모양만 바뀜 (💻 코드 글자 보기 켜고 끄기 등): 상태는 그대로 두고 다시 그리게
    touch() { changed(); },
    // 계획·나누기·점검 AI 가 쓰는 글 ({ id, purpose, chars, tail, secs, done } — 서버 /api/watch)
    ai(ev = {}, { resolve = null } = {}) {
      if (!st.active && !st.ai) return;
      if (ev.done) {
        if (st.ai && st.ai.id === ev.id) st.ai = null;
      } else {
        const items = partialItems(ev.tail || '', { resolve });
        const prev = st.ai && st.ai.id === ev.id ? st.ai : null;
        st.ai = { id: ev.id, purpose: ev.purpose, word: `${purposeWord(ev.purpose)}${partWord(ev.part)}`, chars: Number(ev.chars) || 0, startedAt: prev?.startedAt || now(), items: mergeItems(prev?.items, items) };
      }
      changed();
    },
    snapshot() {
      const t = now();
      const regions = [...st.regions.values()].map((r) => {
        const s = r.reader ? r.reader.snapshot() : null;
        const secs = r.startedAt && (r.state === 'run' || r.state === 'check') ? Math.round((t - r.startedAt) / 1000) : r.doneAt && r.startedAt ? Math.round((r.doneAt - r.startedAt) / 1000) : 0;
        return {
          id: r.id, title: r.title, screen: r.screen, screenTitle: r.screenTitle, task: r.task, state: r.state, fix: Boolean(r.fix), fixed: r.fixed, attempt: r.attempt, error: r.error, note: r.note,
          planned: r.planned, startedAt: r.startedAt, doneAt: r.doneAt, dur: r.dur, secs, thinking: r.state === 'run' && !r.hasText,
          part: s?.part || '', partWord: s ? PART_WORDS[s.part] || '' : '', codeLines: s?.codeLines || 0, lines: s?.lines || null, chars: s?.chars || 0,
          say: s?.say || r.say || '', tail: s?.tail || [],
        };
      });
      // 셀 칸: 이번 계획에 든 칸 + 계획 밖에서 지금 만드는 칸 (다듬기가 새로 더한 칸 등)
      const counts = { total: 0, done: 0, run: 0, wait: 0, fail: 0 };
      for (const r of regions) {
        const busy = r.state === 'run' || r.state === 'check';
        if (!st.regions.get(r.id)?.planned && !busy) continue;
        counts.total++;
        counts[busy ? 'run' : r.state]++;
      }
      const eta = etaSec(regions.filter((r) => st.regions.get(r.id)?.planned), st.parallel);
      return {
        active: st.active, title: st.title, stage: st.stage, startedAt: st.startedAt,
        elapsedSec: st.startedAt ? Math.round(((st.active ? t : st.endedAt || t) - st.startedAt) / 1000) : 0,
        regions, screens: st.screens, counts, news: st.news.slice(0, 12),
        running: regions.filter((r) => r.state === 'run' || r.state === 'check'),
        ai: st.ai ? { ...st.ai, secs: Math.round((t - st.ai.startedAt) / 1000) } : null,
        eta: counts.wait || counts.run ? etaText(eta) : '',
      };
    },
  };
  return api;
}

// 같은 AI 글에서 뽑은 이름은 앞에서 본 것에 이어 붙인다 (꼬리만 받아서 앞 이름이 사라지지 않게)
function mergeItems(prev = [], next = []) {
  const out = [...(prev || [])];
  const seen = new Set(out.map((x) => x.text));
  for (const x of next) if (!seen.has(x.text)) { seen.add(x.text); out.push(x); }
  return out.slice(-16);
}
