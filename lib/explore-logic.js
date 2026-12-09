// 계산·자료 처리 점검 (직접 조작 점검의 한 부분). 정답을 몰라도 알 수 있는 것만 본다:
//  - 같은 자료를 줄 순서만 바꾸거나, 끝에 빈 줄을 붙이거나, 엑셀 CSV 처럼 따옴표·BOM·\r\n 을 넣어도 결과는 같아야 한다
//  - 입력한 이름은 결과에서 빠지지 않아야 한다 (나머지를 버리는 Math.floor, i < n - 1)
//  - 버튼을 빠르게 두 번 누른 결과 = 천천히 두 번 누른 결과 (기다리는 동안 두 번 쌓이는 경쟁 상태)
//  - 되돌리기 → 바로 앞 화면, 다시 실행 → 되돌리기 전 화면
//  - 석차 표: 같은 점수는 같은 등수, 점수가 높은데 등수가 뒤면 안 됨, 백분위는 0~100
//  - 숫자 배열을 .sort() 로만 정렬(글자 순서), 참/거짓을 돌려주는 비교 함수, 89.19999999999999 같은 소수 오차 표시
//  - 새 창(칠판·발표 화면)을 열면 지금 상태가 바로 보여야 한다 (바뀔 때 오는 메시지만 듣는 실수)
//  - 시트 저장이 한 번 실패한 뒤 다시 보낼 때 이미 저장된 줄을 또 보내지 않아야 한다
// 아래 함수들은 문자열로 바뀌어 브라우저 안에서 실행되므로 이 파일의 다른 이름을 쓰면 안 된다.

// 앱 안(iframe)에서 실행: 정렬 감시, 새 창 열기, 점검용 "한 번 실패하는" 외부 전송
export function logicHook() {
  const sink = (() => { try { if (parent !== window && parent.__ideLogicNotes) return parent.__ideLogicNotes; } catch {} return (window.__exploreLogic = []); })();
  const where = () => window.__ideActiveRegion || window.__ideCurrentRegion || null;
  const note = (kind, message) => { if (sink.length < 300) sink.push({ kind, region: where(), message }); };
  const numLike = (x) => typeof x === 'number' || (typeof x === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(x));
  const show = (a) => '[' + a.slice(0, 6).map((v) => (typeof v === 'number' ? String(+v.toPrecision(6)) : JSON.stringify(v))).join(', ') + (a.length > 6 ? ', …' : '') + ']';
  const wrapCmp = (cmp) => {
    let told = false;
    return function (a, b) {
      const v = cmp(a, b);
      if (!told && (typeof v === 'boolean' || v === undefined || (typeof v === 'number' && Number.isNaN(v)))) {
        told = true;
        note('sort-cmp', '정렬 비교 함수가 ' + (typeof v === 'boolean' ? '참/거짓(' + v + ')' : String(v)) + ' 을(를) 돌려줍니다 → 순서가 제대로 안 바뀝니다. 음수·0·양수를 돌려주세요 (예: (a, b) => b.점수 - a.점수)' + (typeof v === 'number' ? '. NaN 이면 비교하는 값이 숫자가 아님(빈 칸·undefined)' : ''));
      }
      return v;
    };
  };
  const checkDefault = (arr, sorted) => {
    if (arr.length < 2 || arr.length > 100000) return;
    for (let i = 0; i < arr.length; i++) if (!numLike(arr[i])) return;
    for (let i = 1; i < sorted.length; i++) {
      if (Number(sorted[i - 1]) > Number(sorted[i])) {
        note('sort-default', '숫자 배열을 .sort() 로만 정렬해서 글자 순서가 됩니다: ' + show(sorted) + ' (100 이 9 보다 앞에 옴) → .sort((a, b) => a - b)');
        return;
      }
    }
  };
  const oSort = Array.prototype.sort;
  Array.prototype.sort = function (cmp) {
    if (typeof cmp === 'function') return oSort.call(this, wrapCmp(cmp));
    if (cmp === undefined) { const copy = this.slice(); const r = oSort.call(this); checkDefault(copy, r); return r; }
    return oSort.apply(this, arguments);
  };
  if (Array.prototype.toSorted) {
    const oTo = Array.prototype.toSorted;
    Array.prototype.toSorted = function (cmp) {
      if (typeof cmp === 'function') return oTo.call(this, wrapCmp(cmp));
      const r = oTo.call(this);
      if (cmp === undefined) checkDefault(this, r);
      return r;
    };
  }
  // 새 창: 탐색기가 허락한 때만 두 번째 iframe 으로 연다 (같은 출처라 BroadcastChannel·localStorage 가 이어짐)
  window.__ideLogicOpen = (u) => { try { const h = parent !== window && parent.__ideOpenWindow; return h ? h(String(u == null ? '' : u), location.href) : null; } catch { return null; } };
  // 점검용 외부 전송: flaky 일 때 POST·PUT 는 failAt 번째 한 번만 실패하고 나머지는 가짜로 성공, 보낸 내용을 기록
  window.__ideLogicNet = (input, init) => {
    const net = window.__exploreNet;
    if (!net || !net.flaky) return null;
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (!/^(POST|PUT|PATCH)$/.test(method)) return null;
    net.n++;
    if (net.n === net.failAt) return Promise.reject(new TypeError('Failed to fetch (점검: 한 번 실패)'));
    const b = init && init.body;
    let text = '';
    try {
      if (typeof b === 'string') text = b;
      else if (b instanceof URLSearchParams) text = b.toString();
      else if (b instanceof FormData) text = [...b.entries()].map(([k, v]) => k + '=' + (typeof v === 'string' ? v : '[파일]')).join('&');
    } catch {}
    if (text) net.sent.push(text);
    return Promise.resolve(new Response('{"result":"success","ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
}

// 탐색기 페이지에서 실행: 석차 표·소수 오차 검사 (다른 점검 단계에서도 화면을 볼 때마다 부름)
export function logicScanners(c) {
  const add = (id, item) => {
    const l = (c.R(id).logic ||= []);
    if (!l.some((x) => x.kind === item.kind)) l.push(item);
  };
  const num = (s) => { const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : NaN; };
  const cellText = (td) => { const i = td && td.querySelector('input,select'); return i ? i.value : td ? td.textContent.trim() : ''; };
  const FLOAT = /\d\.\d{9,}/;
  const scan = (when) => {
    for (const sec of c.leafSections()) {
      const t = c.fullText(sec);
      const m = t.match(FLOAT);
      if (m) {
        const near = t.slice(Math.max(0, m.index - 12), m.index + m[0].length + 8).trim();
        add(sec.dataset.region, { kind: 'float', level: 'error', when, message: '계산 결과가 "' + near + '" 처럼 소수 오차까지 그대로 보입니다 (0.1+0.2 = 0.30000000000000004) → 보여 줄 때·비교할 때 반올림 (Math.round(x * 10) / 10, toFixed)' });
      }
    }
    for (const tb of c.D().querySelectorAll('#app table')) {
      const id = c.regionOf(tb);
      if (!id) continue;
      const headRow = (tb.tHead && tb.tHead.rows[0]) || tb.rows[0];
      if (!headRow) continue;
      const heads = [...headRow.cells].map((x) => x.textContent.trim());
      const ri = heads.findIndex((h) => /석차|등수|순위|등위/.test(h));
      if (ri < 0) continue;
      let si = -1;
      for (const re of [/환산|합계|총점|최종|종합/, /점수|평균|기록|득점/]) { si = heads.findIndex((h, i) => i !== ri && re.test(h)); if (si >= 0) break; }
      const pi = heads.findIndex((h, i) => i !== ri && /백분위|상위|퍼센트|%/.test(h));
      const ni = heads.findIndex((h, i) => i !== ri && i !== si && i !== pi);
      const body = [...tb.rows].filter((r) => r !== headRow && r.cells.length >= heads.length);
      const data = body.map((r) => ({ rank: num(cellText(r.cells[ri])), score: si >= 0 ? num(cellText(r.cells[si])) : NaN, pct: pi >= 0 ? num(cellText(r.cells[pi])) : NaN, name: ni >= 0 ? cellText(r.cells[ni]).slice(0, 12) : '' }))
        .filter((d) => Number.isFinite(d.rank));
      if (data.length < 3) continue;
      if (si >= 0 && data.every((d) => Number.isFinite(d.score))) {
        for (let i = 0; i < data.length; i++) for (let j = i + 1; j < data.length; j++) {
          const a = data[i], b = data[j];
          if (Math.abs(a.score - b.score) < 1e-9 && a.rank !== b.rank) {
            add(id, { kind: 'rank-tie', level: 'error', when, message: '"' + heads[si] + '" 가 똑같이 ' + a.score + ' 인 ' + (a.name || i + 1 + '번째 줄') + '·' + (b.name || j + 1 + '번째 줄') + ' 의 ' + heads[ri] + '가 ' + a.rank + '·' + b.rank + ' 로 다릅니다 → 동점은 같은 등수 (1 + 나보다 점수가 높은 사람 수)' });
          }
        }
        const bad = (dir) => { const out = []; for (const a of data) for (const b of data) if (dir * (a.score - b.score) > 1e-9 && a.rank > b.rank) out.push([a, b]); return out; };
        const down = bad(1), up = bad(-1);
        const v = down.length <= up.length ? down : up;
        if (v.length) {
          const [a, b] = v[0];
          add(id, { kind: 'rank-order', level: 'error', when, message: '"' + heads[si] + '" 가 ' + (down.length <= up.length ? '더 높은 ' : '더 낮은 ') + (a.name || '') + '(' + a.score + ') 의 ' + heads[ri] + '(' + a.rank + ')가 ' + (b.name || '') + '(' + b.score + ', ' + b.rank + ')보다 뒤입니다 → 정렬 비교 함수·등수 매기는 순서 확인' });
        }
      }
      if (pi >= 0) {
        const out = data.find((d) => Number.isFinite(d.pct) && (d.pct < 0 || d.pct > 100));
        if (out) add(id, { kind: 'percent-range', level: 'error', when, message: '"' + heads[pi] + '" 가 ' + out.pct + ' 입니다 (0~100 을 벗어남) → 등수 / 인원 × 100 처럼 나누는 수가 하나 모자라거나 남는지 확인' });
      }
    }
  };
  return { scan };
}

// 탐색기 페이지에서 실행: 다른 점검이 끝난 뒤 돌리는 계산 점검 단계들
export async function logicPhases(c) {
  const { D, W, R, sleep, f } = c;
  const add = (id, item) => {
    const l = (R(id).logic ||= []);
    if (!l.some((x) => x.kind === item.kind)) l.push(item);
  };
  const budget = { trials: 0 };
  const MAX_TRIALS = 70;
  const fresh = async () => {
    c.restoreStorage(c.items0);
    await c.reloadFrame();
    c.takeErrors(); c.takeEffects();
  };
  const skipText = (n) => { const p = n.parentElement; return !p || p.closest('textarea,script,style,[id^="__ide"],.no-print[id^="__ide"]'); };
  const textOfDoc = (doc) => {
    const app = doc && doc.querySelector('#app');
    if (!app) return '';
    const w = doc.createTreeWalker(app, 4);
    const parts = [];
    while (w.nextNode()) { if (skipText(w.currentNode)) continue; const t = w.currentNode.nodeValue.trim(); if (t) parts.push(t); }
    return parts.join(' ');
  };
  const normTok = (t) => (/^-?\d+(?:\.\d+)?$/.test(t) ? String(Number(Number(t).toPrecision(10))) : t);
  const tokens = (t) => t.split(/[\s,·:;()[\]{}|/→=]+/).filter(Boolean).map(normTok);
  const diff = (a, b) => {
    const m = new Map();
    for (const t of a) m.set(t, (m.get(t) || 0) + 1);
    for (const t of b) m.set(t, (m.get(t) || 0) - 1);
    return { plus: [...m].filter(([, v]) => v < 0).map(([k]) => k), minus: [...m].filter(([, v]) => v > 0).map(([k]) => k) };
  };
  const changed = (a, b, noise) => { const d = diff(a, b); d.plus = d.plus.filter((t) => !noise.has(t)); d.minus = d.minus.filter((t) => !noise.has(t)); return d.plus.length || d.minus.length ? d : null; };
  const noiseOf = (a, b) => { const d = diff(a, b); return new Set([...d.plus, ...d.minus]); };
  const showDiff = (d) => [...d.plus.slice(0, 3).map((t) => '+' + t), ...d.minus.slice(0, 3).map((t) => '−' + t)].join(' ');
  const findBtn = (id, label) => { const sec = c.sectionOf(id); return sec ? c.clickables(sec).find((x) => c.labelOf(x) === label) : null; };
  const plainButtons = (sec) => c.clickables(sec).filter((x) => !/^(checkbox|radio)$/i.test(x.type || ''));
  const effectsOf = (id) => {
    const m = new Map();
    for (const k of (R(id).clicks || [])) m.set(k.label, k.effects || []);
    return m;
  };
  const risky = (fx) => fx.some((e) => /새 창|외부 전송|내려받기|인쇄|파일 고르기/.test(e));
  const go = async (id) => { const sec = c.sectionOf(id); if (sec) await c.onScreen(sec); return c.sectionOf(id); };

  // ── 1) 자료 입력 변형: 정답 대신 "같아야 하는 결과" 끼리 비교 ──
  const parseTemplate = (text) => {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3) return null;
    const d = lines.every((l) => l.includes('\t')) ? '\t' : lines.every((l) => l.includes(',')) ? ',' : null;
    if (!d) return null;
    const rows = lines.map((l) => l.split(d).map((v) => v.trim()));
    const n = rows[0].length;
    if (n < 2 || rows.some((r) => r.length !== n) || rows.some((r) => r.some((v) => v.includes('"')))) return null;
    const isNum = (v) => /^-?\d+(\.\d+)?$/.test(v);
    const nums = (r) => r.filter(isNum).length;
    // 머리글 줄: 숫자가 다음 줄보다 적거나, 열 이름처럼 보이는 낱말이 있을 때
    const header = nums(rows[0]) < nums(rows[1]) || rows[0].some((v) => /^(번호|이름|성명|학번|학년|반|성별|점수|과목|날짜|시간|거리|값|기록|name|no|id|x|y)(?=$|[\s(_[])|\(.+\)$/i.test(v));
    const data = header ? rows.slice(1) : rows;
    const textCols = [...Array(n).keys()].filter((i) => data.every((r) => !isNum(r[i]) && r[i]));
    const numCols = [...Array(n).keys()].filter((i) => data.every((r) => isNum(r[i])));
    return { d, head: header ? rows[0] : null, data, textCols, numCols };
  };
  const join = (t, data, { eol = '\n', bom = false, quote = false, tail = '' } = {}) => {
    const q = (r) => r.map((v, i) => (quote && t.textCols.includes(i) ? '"' + v + '"' : v)).join(t.d);
    return (bom ? '﻿' : '') + [...(t.head ? [t.head.join(t.d)] : []), ...data.map(q)].join(eol) + tail;
  };
  const setText = (el, v) => { el.value = v; c.fire(el, 'input'); c.fire(el, 'change'); };
  const setFile = async (el, text) => {
    try {
      const dt = new (W().DataTransfer)();
      dt.items.add(new (W().File)([text], 'data.csv', { type: 'text/csv' }));
      el.files = dt.files;
      c.fire(el, 'change');
      await sleep(300);
      await c.realWait(150);
      return true;
    } catch { return false; }
  };
  // 한 번 해 보기: 처음 상태로 열고 → 자료 넣고 → (버튼 누르고) → 결과 글자
  const trial = async (id, put, label, when) => {
    budget.trials++;
    await fresh();
    let sec = await go(id);
    if (!sec) return null;
    await put(sec);
    await sleep(60);
    if (label) {
      const b = findBtn(id, label);
      if (b) { try { b.click(); } catch {} }
      await sleep(600);
      await c.realWait(150);
    }
    for (const e of c.takeErrors()) c.R(e.region || id).errors.push({ when, message: e.message });
    const fx = c.takeEffects();
    c.closeDialogs();
    c.scanBadText(when);
    W().__exploreStopIntervals && W().__exploreStopIntervals();
    return { tok: tokens(textOfDoc(D())), text: textOfDoc(D()), fx };
  };
  const primary = {};
  const sendersOf = {};
  for (const sec0 of c.leafSections()) {
    const id = sec0.dataset.region;
    const ta = [...sec0.querySelectorAll('textarea')].find((t) => parseTemplate(t.defaultValue || t.value || t.placeholder));
    if (!ta || budget.trials > MAX_TRIALS) continue;
    const t = parseTemplate(ta.defaultValue || ta.value || ta.placeholder);
    const taIdx = [...sec0.querySelectorAll('textarea')].indexOf(ta);
    const TA = (sec) => sec.querySelectorAll('textarea')[taIdx];
    const putText = (v) => async (sec) => { const el = TA(sec); if (el) setText(el, v); };
    const tpl = join(t, t.data);
    // 결과를 만드는 버튼 찾기: 누르면 화면이 바뀌고, 새 창·외부 전송·내려받기가 아닌 것
    const none = await trial(id, putText(tpl), '', '자료 넣기');
    if (!none) continue;
    let label = '';
    const fxMap = effectsOf(id);
    for (const b of plainButtons(c.sectionOf(id)).slice(0, 4)) {
      const l = c.labelOf(b);
      if (risky(fxMap.get(l) || [])) continue;
      const r = await trial(id, putText(tpl), l, '자료 넣고 ' + l + ' 클릭');
      if (r && r.fx.some((e) => /외부 전송/.test(e))) (sendersOf[id] ||= new Set()).add(l);
      // 결과 버튼을 찾은 뒤에도 나머지 버튼은 눌러 본다 (자료가 있어야 외부로 보내는 "시트에 저장" 같은 버튼 찾기)
      if (r && !label && !risky(r.fx) && changed(none.tok, r.tok, new Set())) label = l;
    }
    primary[id] = label;
    const when = (v) => v + (label ? ' 넣고 ' + label + ' 클릭' : ' 넣기');
    const base = await trial(id, putText(tpl), label, when('예시 자료'));
    const base2 = await trial(id, putText(tpl), label, when('예시 자료'));
    if (!base || !base2) continue;
    const noise = noiseOf(base.tok, base2.tok);
    if (noise.size > base.tok.length * 0.3) continue; // 할 때마다 크게 바뀌는 결과(무작위 등)는 비교하지 않음
    const variants = [];
    if (t.data.length >= 3) variants.push(['variant-order', '줄 순서를 거꾸로 한 자료', putText(join(t, t.head ? t.data.slice().reverse() : [t.data[0], ...t.data.slice(1).reverse()])), '자료 줄 순서만 바꿨는데 결과가 달라집니다', '순서가 상관없는 자료라면 첫 줄이나 마지막 줄을 빠뜨리는 반복문(i = 1 부터, i < n - 1)·정렬 없이 앞에서부터 자르는 곳을 확인하세요']);
    variants.push(['variant-blank', '끝에 빈 줄이 있는 자료', putText(tpl + '\n\n'), '자료 끝에 빈 줄이 있으면(엑셀에서 복사하면 생김) 결과가 달라집니다', '빈 줄·공백만 있는 줄은 건너뛰세요 (lines.filter(l => l.trim()))']);
    if (t.d === ',' && t.textCols.length) variants.push(['variant-quote', '글자 칸을 "따옴표"로 감싼 CSV', putText(join(t, t.data, { quote: true })), '글자 칸을 "…" 로 감싼 CSV(엑셀은 쉼표·따옴표·공백이 든 칸을 이렇게 저장)를 넣으면 결과가 달라집니다', '따옴표를 처리하는 CSV 읽기를 쓰세요 (app.roster.fromText 또는 따옴표 안의 쉼표를 나누지 않는 파서)']);
    const file = [...sec0.querySelectorAll('input[type=file]')].find((x) => !x.accept || /csv|text|txt|tsv/i.test(x.accept));
    const fileIdx = file ? [...sec0.querySelectorAll('input[type=file]')].indexOf(file) : -1;
    const putFile = (v) => async (sec) => { const el = sec.querySelectorAll('input[type=file]')[fileIdx]; if (el) await setFile(el, v); };
    let fbase = null, fnoise = null;
    if (file) {
      fbase = await trial(id, putFile(tpl), label, when('CSV 파일'));
      const f2 = await trial(id, putFile(tpl), label, when('CSV 파일'));
      if (fbase && f2) fnoise = noiseOf(fbase.tok, f2.tok);
    }
    if (fbase && fnoise && fnoise.size <= fbase.tok.length * 0.3) {
      variants.push(['variant-crlf', '윈도우 줄바꿈(\\r\\n) CSV 파일', putFile(join(t, t.data, { eol: '\r\n', tail: '\r\n' })), '윈도우·엑셀에서 만든 CSV 파일(줄바꿈 \\r\\n)을 고르면 결과가 달라집니다', 'split(/\\r?\\n/) 로 줄을 나누고 칸마다 trim() 하세요', fbase, fnoise]);
    }
    for (const [kind, what, put, msg, fix, b = base, nz = noise] of variants) {
      if (budget.trials > MAX_TRIALS) break;
      const r = await trial(id, put, label, when(what));
      const d = r && changed(b.tok, r.tok, nz);
      if (d) add(id, { kind, level: 'warn', when: when(what), message: msg + ' (' + showDiff(d) + '). ' + fix });
    }
    // 이름처럼 글자인 칸은 결과에 하나도 빠짐없이 나와야 한다 (결과에 절반 이상 나오는 경우만 봄)
    if (t.textCols.length) {
      const names = [...new Set(t.data.map((r) => r[t.textCols[0]]).filter((v) => v.length >= 2))];
      const present = names.filter((nm) => base.text.includes(nm));
      const missing = names.filter((nm) => !base.text.includes(nm));
      const noneHad = names.filter((nm) => none.text.includes(nm)).length;
      if (names.length >= 3 && missing.length && present.length >= Math.ceil(names.length / 2) && noneHad < present.length) {
        add(id, { kind: 'conserve', level: 'warn', when: when('예시 자료'), message: '넣은 ' + names.length + '줄 가운데 ' + missing.length + '줄(' + missing.slice(0, 3).join(', ') + ')이 결과 어디에도 없습니다 → 나머지를 버리는 Math.floor(인원 / 정원), i < n - 1 같은 반복 범위, 마지막 묶음을 빠뜨리는지 확인 (일부러 빼는 거라면 괜찮음)' });
      }
    }
    // 숫자 자료가 한 줄뿐이거나 마지막 숫자 열이 모두 같을 때 (0으로 나누기 → NaN·Infinity)
    if (t.numCols.length && budget.trials <= MAX_TRIALS) {
      await trial(id, putText(join(t, t.data.slice(0, 1))), label, when('자료 한 줄만'));
      const last = t.numCols[t.numCols.length - 1];
      await trial(id, putText(join(t, t.data.map((r) => r.map((v, i) => (i === last ? t.data[0][last] : v))))), label, when('"' + (t.head ? t.head[last] : last + 1 + '번째 열') + '" 이 모두 같은 자료'));
    }
  }

  // ── 2) 빠른 두 번 클릭 (기다리는 동안 또 눌림) ──
  const leaves = c.leafSections().map((s) => s.dataset.region);
  const asyncBtns = [];
  for (const id of leaves) {
    if (budget.trials > MAX_TRIALS) break;
    const fxMap = effectsOf(id);
    const cands = [...fxMap.keys()].filter((l) => !risky(fxMap.get(l)) && !/^(.*\[(checkbox|radio)\])$/.test(l));
    if (!cands.length) continue;
    await fresh();
    budget.trials++;
    for (const l of cands.slice(0, 5)) {
      if (!(await go(id))) break;
      const b = findBtn(id, l);
      if (!b || /checkbox|radio/i.test(b.type || '')) continue;
      const iv0 = W().__exploreIntervals ? W().__exploreIntervals.size : 0;
      try { b.click(); } catch {}
      const s0 = textOfDoc(D());
      await sleep(450);
      const s1 = textOfDoc(D());
      const iv1 = W().__exploreIntervals ? W().__exploreIntervals.size : 0;
      const fx = c.takeEffects();
      c.takeErrors();
      c.closeDialogs();
      // 누른 뒤 한참 있다 바뀌고, 반복 타이머가 아니고, 버튼 글자가 그대로(시작/멈춤 같은 토글이 아님)인 것만
      if (s0 !== s1 && iv1 === iv0 && !risky(fx) && findBtn(id, l)) asyncBtns.push([id, l]);
      W().__exploreStopIntervals && W().__exploreStopIntervals();
    }
  }
  const twice = async (id, l, gap) => {
    budget.trials++;
    await fresh();
    if (!(await go(id))) return null;
    const b = findBtn(id, l);
    if (!b) return null;
    try { b.click(); } catch {}
    if (gap) await sleep(gap);
    const b2 = findBtn(id, l) || b;
    try { b2.click(); } catch {}
    await sleep(1200);
    await c.realWait(150);
    c.takeErrors(); c.takeEffects(); c.closeDialogs();
    return tokens(textOfDoc(D()));
  };
  for (const [id, l] of asyncBtns.slice(0, 6)) {
    const slow = await twice(id, l, 900);
    const slow2 = await twice(id, l, 900);
    const fast = await twice(id, l, 0);
    if (!slow || !slow2 || !fast) continue;
    const d = changed(slow, fast, noiseOf(slow, slow2));
    if (d) add(id, { kind: 'race', level: 'warn', when: l + ' 빠르게 두 번 클릭', message: l + ' 을(를) 빠르게 두 번 누르면 천천히 두 번 누를 때와 결과가 다릅니다 (' + showDiff(d) + '). 기다리는(await·setTimeout) 동안 또 눌려 결과가 두 번 쌓이거나 섞입니다 → 처리하는 동안 버튼을 끄거나(disabled) 이미 처리 중이면 무시하세요' });
  }

  // ── 3) 되돌리기 · 다시 실행 ──
  const UNDO = /되돌리기|실행\s*취소|undo|↶|⟲|↩/i, REDO = /다시\s*실행|redo|↷|⟳|↪/i;
  const dataSig = () => { let st = '', ls = ''; try { st = JSON.stringify(W().__ideApp && W().__ideApp.state); } catch {} try { const L = W().localStorage; for (let i = 0; i < L.length; i++) { const k = L.key(i); if (!/^__ide/.test(k)) ls += k + '=' + L.getItem(k) + ';'; } } catch {} return st + '|' + ls; };
  // 되돌리기 비교는 "보이는 자료" 만 본다: 숨은 글, 잠깐 떴다 사라지는 알림(토스트·"지웠어요 ↶ 되돌리기" 띠·aria-live) 은
  // 되돌리기와 상관없이 바뀌므로 빼야 한다 (자유 낙하 측정표에서 "+바꿨어요 −지웠어요" 로 헛경보, 2026-12-09)
  const TRANSIENT = '[hidden],[aria-live],[role=status],[role=alert],[class*="toast"],[class*="snack"],[class*="undo"],[id*="undo"],[class*="notice"],[class*="flash"]';
  let undoBar = null;
  const shownText = () => {
    const app = D().querySelector('#app');
    if (!app) return '';
    const w = D().createTreeWalker(app, 4);
    const parts = [];
    while (w.nextNode()) {
      const n = w.currentNode, p = n.parentElement;
      if (skipText(n) || !p || p.closest(TRANSIENT) || (undoBar && undoBar.contains(p)) || !c.visible(p)) continue;
      const t = n.nodeValue.trim(); if (t) parts.push(t);
    }
    return parts.join(' ');
  };
  const snap = () => { const vals = [...D().querySelectorAll('#app input,#app select')].filter((i) => !/^(file|button|submit)$/i.test(i.type || '') && c.visible(i) && !i.closest(TRANSIENT)).map((i) => i.value + (i.checked ? '1' : '')); return tokens(shownText()).concat(vals.map((v) => '@' + v)); };
  // 고르기 버튼(모둠·탭·보기 방식: aria-pressed·aria-selected·role=tab 등)은 "고친 것" 이 아니라 고른 것이라 되돌리기 대상이 아니다
  const isPick = (b) => !!b && (b.hasAttribute('aria-pressed') || b.hasAttribute('aria-selected') || /^(tab|radio|option|menuitemradio|switch)$/i.test(b.getAttribute('role') || '') ||
    (b.parentElement && [...b.parentElement.children].filter((x) => x.tagName === b.tagName && (x.hasAttribute('aria-pressed') || /(^|\s)(on|active|selected|current|is-on|is-active|is-selected)(\s|$)/.test(typeof x.className === 'string' ? x.className : ''))).length >= 1 && [...b.parentElement.children].filter((x) => x.tagName === b.tagName).length >= 2));
  for (const id of leaves) {
    const sec0 = await go(id);
    if (!sec0) continue;
    const ub = plainButtons(sec0).find((b) => UNDO.test(c.labelOf(b)));
    if (!ub) continue;
    const undoL = c.labelOf(ub);
    // 되돌리기 버튼이 들어 있는 작은 띠("지웠어요 ↶ 되돌리기")의 글도 잠깐 뜨는 알림이다
    undoBar = ub.parentElement && ub.parentElement !== sec0 && ub.parentElement.querySelectorAll('*').length <= 6 ? ub.parentElement : null;
    const rb = plainButtons(sec0).find((b) => REDO.test(c.labelOf(b)) && b !== ub);
    const redoL = rb ? c.labelOf(rb) : '';
    const fxMap = effectsOf(id);
    // 앞뒤로 넘기기·오늘 같은 "보기만 바꾸는" 버튼은 되돌릴 대상이 아니다 (날짜를 넘긴 뒤 "되돌리기" 는 고친 것을 버리는 버튼일 수 있음)
    const NAV_BTN = /^[<>‹›«»◀▶◁▷←→⟨⟩]+$|^(이전|다음|전날|다음\s*날|오늘|이번\s*달|지난\s*달|다음\s*달|처음|끝|맨\s*앞|맨\s*뒤)$/;
    const actions = plainButtons(sec0).filter((b) => !isPick(b)).map((b) => c.labelOf(b)).filter((l) => l !== undoL && l !== redoL && !NAV_BTN.test(l) && !risky(fxMap.get(l) || [])).slice(0, 4).map((l) => ({ l, button: true, run: () => { const b = findBtn(id, l); if (b) b.click(); } }));
    const inp = [...sec0.querySelectorAll('input[type=number],input[type=text],input:not([type])')].findIndex((x) => c.visible(x) && !x.readOnly && !x.disabled);
    if (inp >= 0) actions.push({ l: '입력칸 값 바꾸기', run: () => { const el = [...c.sectionOf(id).querySelectorAll('input[type=number],input[type=text],input:not([type])')].filter((x) => c.visible(x) && !x.readOnly && !x.disabled)[0]; if (!el) return; el.value = el.type === 'number' ? String((Number(el.value) || 0) + 7) : el.value + '변경'; c.fire(el, 'input'); c.fire(el, 'change'); } });
    for (const a of actions) {
      budget.trials++;
      await fresh();
      if (!(await go(id))) break;
      await sleep(100);
      const s0 = snap();
      await sleep(300);
      const quiet = noiseOf(s0, snap());
      const data0 = dataSig();
      try { a.run(); } catch {}
      await sleep(300);
      const s1 = snap();
      if (!changed(s0, s1, quiet)) { c.takeErrors(); c.takeEffects(); continue; }
      // 버튼이 자료(공유 상태·저장소)는 안 바꾸고 보기만 바꿨다면 (쪽 넘기기·정렬·펼치기) 되돌리기 점검 대상이 아님
      const data1 = dataSig();
      if (a.button && data1 === data0) { c.takeErrors(); c.takeEffects(); continue; }
      const u = findBtn(id, undoL);
      if (!u) break;
      try { u.click(); } catch {}
      await sleep(300);
      const s2 = snap();
      const du = changed(s0, s2, quiet);
      if (du) {
        // 무엇이 틀렸는지에 맞춰 알려 준다: 자료가 그대로면 되돌리기가 이 동작을 기록하지 않은 것,
        // 자료가 처음과 다르게 바뀌었으면 기록이 함께 바뀌었거나(같은 배열) 일부만 되돌린 것
        const dataNow = dataSig();
        const notRecorded = dataNow === data1;
        const how = notRecorded
          ? '되돌리기를 눌러도 저장 자료가 그대로입니다 → "' + a.l + '" 이(가) 되돌리기 기록을 남기지 않는 것 같습니다. 이 동작도 되돌릴 수 있어야 하면 바꾸기 전에 기록을 남기고, 되돌릴 대상이 아니면(보기만 바꾸는 동작) 이 동작 뒤에는 되돌리기 버튼을 보이지 않게 하세요'
          : '되돌린 뒤 자료가 "' + a.l + '" 하기 전과 다릅니다 → 되돌리기 기록에 지금 배열·객체를 그대로 넣고 그 뒤에 고치면 기록도 같이 바뀝니다(그럴 때는 기록할 때 복사본을 넣기). 일부만 되돌린다면 바꾼 것(값·모둠·목록) 모두를 기록에 넣으세요';
        add(id, { kind: 'undo', level: 'error', when: a.l + ' 뒤 ' + undoL + ' 클릭', message: a.l + ' 뒤에 ' + undoL + ' 을(를) 눌러도 바로 앞 화면으로 돌아가지 않습니다 (보이는 글 차이: ' + showDiff(du) + '). ' + how });
      }
      else if (redoL) {
        const r = findBtn(id, redoL);
        if (r) { try { r.click(); } catch {} await sleep(300); }
        const dr = changed(s1, snap(), quiet);
        if (dr) add(id, { kind: 'redo', level: 'error', when: a.l + ' → ' + undoL + ' → ' + redoL, message: undoL + ' 한 뒤 ' + redoL + ' 을(를) 누르면 되돌리기 전 화면이 돌아와야 하는데 다릅니다 (' + showDiff(dr) + '). 다시 실행 기록에도 복사본을 넣고, 새로 고칠 때만 다시 실행 기록을 비우세요' });
      }
      for (const e of c.takeErrors()) c.R(e.region || id).errors.push({ when: a.l + ' 뒤 ' + undoL, message: e.message });
      c.takeEffects();
      break;
    }
  }

  // ── 4) 새 창 (칠판·발표 화면): 열자마자 지금 상태가 보이는지 ──
  const words = (t) => new Set(String(t).match(/[A-Za-z가-힣][A-Za-z가-힣0-9]+/g) || []);
  let f2 = null;
  const openWin = (u, from) => {
    if (f2) f2.remove();
    f2 = document.createElement('iframe');
    f2.style.cssText = 'width:1200px;height:800px;border:0';
    let src = 'about:blank';
    try { if (u && u !== 'about:blank') src = new URL(u, from).href; } catch {}
    if (src !== 'about:blank') f2.src = src;
    document.body.appendChild(f2);
    return f2.contentWindow;
  };
  const f2Text = () => { try { const d = f2 && f2.contentDocument; return d ? (d.querySelector('#app') || d.body || { innerText: '' }).innerText || '' : ''; } catch { return ''; } };
  const f2Region = (before) => {
    try {
      const d = f2.contentDocument;
      let best = null, bestN = 0;
      for (const s of d.querySelectorAll('section[data-region]')) {
        if (s.querySelector('section[data-region]') || !s.offsetWidth) continue;
        const n = [...words(s.innerText)].filter((w) => !before.has(w)).length;
        if (n > bestN) { best = s.dataset.region; bestN = n; }
      }
      return best;
    } catch { return null; }
  };
  for (const id of leaves) {
    const fxMap = effectsOf(id);
    const openers = [...fxMap.keys()].filter((l) => fxMap.get(l).includes('새 창'));
    if (!openers.length) continue;
    for (const ol of openers.slice(0, 2)) {
      await fresh();
      if (!(await go(id))) continue;
      const others = plainButtons(c.sectionOf(id)).map((b) => c.labelOf(b)).filter((l) => l !== ol && !risky(fxMap.get(l) || []) && !UNDO.test(l) && !REDO.test(l)).slice(0, 4);
      const produce = async () => { for (const l of others) { const b = findBtn(id, l); if (b) { try { b.click(); } catch {} await sleep(400); } } c.takeEffects(); c.closeDialogs(); };
      await produce();
      window.__ideOpenWindow = openWin;
      const ob = findBtn(id, ol);
      if (ob) { try { ob.click(); } catch {} }
      window.__ideOpenWindow = null;
      if (!f2) continue;
      await new Promise((r) => { const t = setTimeout(r, 3000); f2.addEventListener('load', () => { clearTimeout(t); r(); }, { once: true }); });
      await sleep(800);
      await c.realWait(500);
      const t1 = words(f2Text());
      await produce();
      await sleep(800);
      await c.realWait(500);
      const t2 = words(f2Text());
      const main = words(textOfDoc(D()));
      const gained = [...t2].filter((w) => !t1.has(w) && main.has(w));
      const winErrs = (() => { try { const e = f2.contentWindow.__exploreErrors || []; return e.splice(0, e.length); } catch { return []; } })();
      const target = f2Region(t1) || id;
      for (const e of winErrs) c.R(e.region || target).errors.push({ when: ol + ' 로 연 새 창', message: e.message });
      if (gained.length >= 3) {
        const item = { kind: 'window-stale', level: 'error', when: ol + ' 로 새 창 열기', message: ol + ' 로 새 창을 열면 지금 상태(' + gained.slice(0, 3).join(', ') + ' …)가 보이지 않고, 원래 창에서 다시 바뀌어야 나타납니다 → 새 창이 열릴 때 지금 상태를 받아 오세요 (새 창이 BroadcastChannel 로 "hello" 를 보내면 원래 창이 지금 값을 답하기, 또는 localStorage 에 저장된 값을 먼저 읽기)' };
        add(target, item);
      }
      c.takeErrors(); c.takeEffects();
    }
  }
  if (f2) { f2.remove(); f2 = null; }

  // ── 5) 외부 저장이 한 번 실패한 뒤 다시 보낼 때 이미 저장된 것을 또 보내는지 ──
  for (const id of leaves) {
    const fxMap = effectsOf(id);
    const senders = [...new Set([...fxMap.keys()].filter((l) => fxMap.get(l).includes('외부 전송 막음')).concat([...(sendersOf[id] || [])]))];
    if (!senders.length) continue;
    for (const sl of senders.slice(0, 2)) {
      await fresh();
      if (!(await go(id))) continue;
      const pre = primary[id];
      if (pre && pre !== sl) { const b = findBtn(id, pre); if (b) { try { b.click(); } catch {} await sleep(500); } }
      W().__exploreNet = { flaky: true, n: 0, failAt: 2, sent: [] };
      const sb = findBtn(id, sl);
      if (!sb) continue;
      try { sb.click(); } catch {}
      await sleep(6000);
      const net = W().__exploreNet;
      W().__exploreNet = null;
      const count = new Map();
      for (const s of (net && net.sent) || []) if (s.length >= 5) count.set(s, (count.get(s) || 0) + 1);
      const dup = [...count].filter(([, n]) => n > 1);
      if (dup.length && net.n >= 2) {
        add(id, { kind: 'retry-dup', level: 'warn', when: sl + ' (두 번째 전송이 한 번 실패)', message: sl + ' 에서 두 번째 전송이 한 번 실패하자 이미 저장된 내용을 또 보냅니다 (' + dup.length + '건이 두 번: ' + dup[0][0].slice(0, 40) + ') → 시트에 같은 줄이 두 번 들어갑니다. 실패한 것부터 다시 보내세요 (보낸 줄 번호를 기억하거나 app.sheets.append 사용)' });
      }
      c.takeErrors(); c.takeEffects();
      W().__exploreStopIntervals && W().__exploreStopIntervals();
    }
  }
  await fresh();
}

// 정렬 감시 기록(앱 안에서 모은 것)을 영역별 계산 점검 결과로 옮긴다
export function mergeLogicNotes(regions, notes, fallback) {
  for (const n of notes || []) {
    const id = n.region || fallback;
    if (!id) continue;
    const r = (regions[id] ||= { id, filled: 0, clicks: [], errors: [], reload: [], warnings: [], security: [] });
    const l = (r.logic ||= []);
    if (!l.some((x) => x.kind === n.kind)) l.push({ kind: n.kind, level: 'error', when: '계산 중', message: n.message });
  }
}

// 코드만 보고 알 수 있는 것: 한국 시간에서 날짜가 하루 틀리는 toISOString().slice(0, 10)
const UTC_DATE_RE = /\.toISOString\(\)\s*\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*10\s*\)|\.toISOString\(\)\s*\.\s*split\(\s*['"]T['"]\s*\)\s*\[\s*0\s*\]|\.toJSON\(\)\s*\.\s*slice\(\s*0\s*,\s*10\s*\)/;
export function scanLogic(sources) {
  const issues = [];
  for (const [region, src] of Object.entries(sources)) {
    const m = String(src || '').match(UTC_DATE_RE);
    if (m) issues.push({
      level: 'warn', region, kind: 'utc-date',
      detail: `${m[0].trim()} 는 세계 표준시(UTC) 날짜라서 한국 시간 아침 9시 전에는 어제 날짜가 나옵니다`,
      fix: "날짜는 getFullYear()·getMonth() + 1·getDate() 로 만들거나 new Date().toLocaleDateString('sv-SE') (YYYY-MM-DD, 내 컴퓨터 시간) 를 쓰세요",
    });
  }
  return issues;
}
