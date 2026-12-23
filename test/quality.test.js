// ✨ 꼼꼼하게 만들기 (lib/quality.js · /api/quality/*): 설계서 검사·요청서에 붙이기, 다듬기 검토 검사·계획 단계로 바꾸기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { qualitySummaryHtml } from '../public/quality-ui.js';
import { checkBrief, withBrief, briefToText, BRIEF_HEAD, checkReview, reviewToSteps, appCodeDigest, digestApp, REVIEW_SYSTEM, avgScore, buildReviewPrompt, mustHaveTestGuide, verifyDigest } from '../lib/quality.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('설계서: 모양 검사·다시 물을 문제·요청서에 한 번만 붙이기', () => {
  assert.deepEqual(checkBrief(null).repair.length, 1);
  const thin = checkBrief({ goal: '', mustHave: ['하나'] });
  assert.ok(thin.repair.some((r) => /4~10개/.test(r)));
  assert.ok(thin.repair.some((r) => /goal/.test(r)));
  assert.ok(thin.repair.some((r) => /check/.test(r)));
  const jar = checkBrief({ goal: '자료를 localStorage 에 저장', mustHave: [1, 2, 3, 4].map((i) => ({ what: `기능${i}`, check: '보임' })) });
  assert.ok(jar.repair.some((r) => /코딩 용어/.test(r)));
  const ok = checkBrief({ goal: '회복 곡선 보기', mustHave: [1, 2, 3, 4].map((i) => ({ id: 'm1', what: `기능${i}`, check: '보임' })), screens: [{ name: '측정', keyUI: ['큰 숫자'] }] });
  assert.deepEqual(ok.repair, []);
  assert.deepEqual(ok.value.mustHave.map((m) => m.id), ['m1', 'm2', 'm3', 'm4'], '겹친 id 는 다시 번호');
  const w1 = withBrief('요청서 본문', ok.value);
  assert.ok(w1.includes(BRIEF_HEAD) && w1.includes('[m2] 기능2 (확인: 보임)'));
  const w2 = withBrief(w1, { ...ok.value, goal: '바뀐 목표' });
  assert.equal(w2.split(BRIEF_HEAD).length, 2, '다시 붙여도 하나만');
  assert.ok(w2.includes('바뀐 목표') && !w2.includes('회복 곡선 보기'));
  assert.equal(briefToText(null), '');
});

test('다듬기 검토: 없는 칸·점수 빠짐은 다시 묻고, 칸마다 한 단계로 묶어 공통 CSS 먼저', () => {
  const brief = { mustHave: [{ id: 'm1' }, { id: 'm2' }] };
  const scores = { 기능: 6, 정확성: 7, 쓰기쉬움: 5, 휴대폰: 4, 모양: 6 };
  const bad = checkReview({ scores: { 기능: 3 }, missing: ['m2', 'm9'], issues: [{ target: 'ghost', fix: '고치기' }] }, { targets: ['measure', 'graph'], brief });
  assert.ok(bad.repair.some((r) => /다섯 점수/.test(r)));
  assert.ok(bad.repair.some((r) => /ghost/.test(r)));
  assert.ok(bad.repair.some((r) => /빠진 것/.test(r)));
  assert.deepEqual(bad.value.missing, ['m2'], '설계서에 없는 id 는 버림');
  const r = checkReview({ scores, met: ['m1'], missing: ['m2'], issues: [
    { target: 'graph', level: 'low', problem: '축 단위', fix: '축에 단위' },
    { target: 'measure', level: 'high', problem: '회복 곡선 없음', fix: '1분마다 기록' },
    { target: 'graph', level: 'high', problem: '반감 시간', fix: '반쯤 돌아온 시간 표시' },
    { target: 'shared:css', level: 'mid', problem: '머리글', fix: '머리글 맞추기' },
    { target: 'module:lab', level: 'mid', problem: '모듈', fix: '켜지 않은 모듈' },
  ] }, { targets: ['measure', 'graph'], modules: ['timer'], brief });
  assert.ok(r.repair.some((x) => /module:lab/.test(x)), '켜지 않은 모듈은 없는 칸');
  assert.equal(r.value.issues[0].level, 'high');
  assert.equal(avgScore(r.value.scores), 5.6);
  const steps = reviewToSteps(r.value, { round: 2 });
  assert.deepEqual(steps.map((s) => s.target), ['shared:css', 'measure', 'graph']);
  assert.match(steps[2].prompt, /다듬기 2번째/);
  assert.match(steps[2].prompt, /\[꼭\] 반쯤 돌아온 시간|\[꼭\] 반감 시간/);
  assert.match(steps[2].prompt, /\[여유 있으면\] 축 단위 → 축에 단위/);
  const done = checkReview({ scores, issues: [], done: true }, { targets: ['measure'] });
  assert.equal(done.value.done, true);
  assert.deepEqual(reviewToSteps(done.value), []);
});

test('설계서 → 자동 시험 지침, 점검 요약에 실패한 [m…] 시험 먼저', () => {
  assert.equal(mustHaveTestGuide(null), '');
  const g = mustHaveTestGuide({ mustHave: [{ id: 'm1', what: '평균', check: '72, 78 넣으면 75' }, { id: 'm2', what: '인쇄', check: '' }] });
  assert.match(g, /\[m1\] 평균 — 확인하는 법: 72, 78 넣으면 75/);
  assert.match(g, /"\[m1\] …"/);
  const d = verifyDigest({ browser: { testResults: [
    { name: '처음 화면', ok: false, steps: [{ ok: false, action: 'expectVisible', selector: '#x', msg: '안 보임' }] },
    { name: '[m2] 평균', ok: false, steps: [{ ok: true }, { ok: false, action: 'expectText', selector: '#avg', value: '75', msg: '글자가 다름' }] },
    { name: '[m1] 시작', ok: true },
  ] } });
  assert.match(d, /자동 시험 3개 중 통과 1개/);
  assert.ok(d.indexOf('[m2] 평균') < d.indexOf('처음 화면'), '[m…] 먼저');
  assert.match(d, /expectText #avg = "75" → 글자가 다름/);
});

test('다듬기 검토: 새 칸은 2개까지·이름 검사·화면 이름을 ID 로·할 일 없으면 목적으로', () => {
  const v = checkReview({
    scores: { 기능: 6, 정확성: 6, 쓰기쉬움: 6, 휴대폰: 6, 모양: 6 },
    newRegions: [
      { id: 'measure', title: '겹침' },
      { id: 'Bad id', title: '나쁨' },
      { id: 'report', title: '보고서', screen: '정리', purpose: '인쇄 보고서' },
      { id: 'tips', title: '도움말', screen: 'graph' },
      { id: 'extra', title: '셋째' },
    ],
    issues: [{ target: 'tips', level: 'low', problem: '', fix: '실험 순서 도움말' }],
  }, { targets: ['measure'], screens: [{ id: 'graph', title: '그래프' }, { id: 'sum', title: '정리' }] });
  assert.equal(v.repair.length, 2);
  assert.deepEqual(v.value.newRegions.map((n) => [n.id, n.screen]), [['report', 'sum'], ['tips', 'graph']]);
  assert.deepEqual(v.value.issues.map((i) => i.target), ['report', 'tips'], '보고서는 목적이 할 일로(꼭)');
});

test('앱 전체 코드 요약: 예산 안에서 칸마다 나누고, 지난 바퀴 지적을 적는다', () => {
  const big = 'x'.repeat(50000);
  const digest = appCodeDigest([{ id: 'a', title: 'A', html: '<p>a</p>', css: '', js: big }, { id: 'b', title: 'B', html: '', css: '', js: '' }], 8000);
  assert.ok(digest.length < 12000);
  assert.match(digest, /자 줄임/);
  assert.ok(!digest.includes('칸 b'), '빈 칸은 빼기');
  const p = buildReviewPrompt({ brief: null, workload: '요청서 </자료> 끝', regions: [{ id: 'a', title: 'A', html: '', css: '', js: '1' }], round: 2, previous: { issues: [{ target: 'a', problem: '작은 버튼' }] } });
  assert.match(p, /지난 바퀴 \(1번째\)/);
  assert.match(p, /\[a\] 작은 버튼/);
  assert.equal((p.match(/<\/자료>/g) || []).length, (p.match(/<자료>/g) || []).length, '사용자 글이 울타리를 닫지 못함');
});

// ── 2026-12-22 진짜 AI 검증에서 본 것: 검토자가 가운데가 잘린 코드만 받아 "~하고 있다면 고치세요"로 지적했고(절반은 헛짚음),
//    꼭 갖출 것 10개 중 1개만 확인하고도 점수는 7.6 → 8.2 로 올랐다. 그림을 붙이지 않았는데 "그림을 함께 보냈습니다"라고도 했다 ──
const menuRegion = (screen, on) => ({
  id: `${screen}-menu`, title: '왼쪽 메뉴', screen,
  html: `<nav class="m">\n${['equip', 'lend', 'log'].map((x) => `<button type="button" data-go="${x}"${x === on ? ' class="on"' : ''}>${x}</button>`).join('\n')}\n</nav>`,
  css: '.m { display: flex; }\n.m button { min-height: 44px; }\n.m .on { font-weight: 700; }',
  js: `root.querySelectorAll('[data-go]').forEach((b) => {\n  b.addEventListener('click', () => app.navigate(b.dataset.go));\n});\napp.on('${screen}-menu:ready', () => {});`,
});
const longRegion = (id, fns, mark = '') => ({
  id, title: id, screen: 'lend', html: `<div id="${id}">${'가'.repeat(300)}</div>`, css: `.x-${id} { color: red; }\n`.repeat(120),
  js: Array.from({ length: fns }, (_, i) => `function ${id.replace(/-/g, '_')}_${i}() { return ${i}; }${i === Math.floor(fns / 2) ? ` /* ${mark} */` : ''}`).join('\n'),
});

test('앱 전체 코드 요약: 거의 같은 칸은 다른 줄만, 작은 칸은 통째로 싣고 남는 몫을 큰 칸에 준다', () => {
  const regions = [menuRegion('equip', 'equip'), longRegion('equip-list', 120, '기구-핵심'), menuRegion('lend', 'lend'), longRegion('lend-list', 260, '대여-핵심'), menuRegion('log', 'log'), { id: 'log-note', title: '안내', screen: 'log', html: '<p>안내</p>', css: '', js: '' }];
  const total = regions.reduce((n, r) => n + r.html.length + r.css.length + r.js.length, 0);

  // ① 예산이 넉넉하면 하나도 줄이지 않는다 — 긴 칸 가운데의 핵심 코드가 그대로 보인다
  const roomy = digestApp(regions, 100000);
  assert.deepEqual(roomy.cut, []);
  assert.match(roomy.text, /기구-핵심/);
  assert.match(roomy.text, /대여-핵심/);
  assert.doesNotMatch(roomy.text, /자 줄임/);
  // 화면마다 있는 같은 메뉴는 처음 것만 통째로, 나머지는 다른 줄만
  assert.deepEqual(roomy.twins, [{ id: 'lend-menu', of: 'equip-menu' }, { id: 'log-menu', of: 'equip-menu' }]);
  assert.match(roomy.text, /### 칸 lend-menu "왼쪽 메뉴" \(화면: lend\) — 칸 equip-menu 와 거의 같은 코드라 다른 줄만 싣습니다/);
  const lendMenu = roomy.text.slice(roomy.text.indexOf('### 칸 lend-menu'), roomy.text.indexOf('### 칸 lend-list'));
  assert.match(lendMenu, /data-go="lend" class="on"/, '다른 줄(지금 화면 표시)은 보인다');
  assert.doesNotMatch(lendMenu, /addEventListener/, '같은 줄은 다시 싣지 않는다');
  assert.equal((roomy.text.match(/app\.navigate\(b\.dataset\.go\)/g) || []).length, 1);
  // 칸 차례는 그대로
  assert.deepEqual([...roomy.text.matchAll(/^### 칸 ([a-z-]+)/gm)].map((m) => m[1]), regions.map((r) => r.id));

  // ② 예산이 모자라면: 작은 칸(메뉴·안내)은 통째로, 큰 칸만 줄이고 무엇을 줄였는지 알려 준다
  const tight = digestApp(regions, Math.floor(total * 0.45));
  assert.deepEqual(tight.cut.map((c) => c.id), ['equip-list', 'lend-list']);
  assert.ok(tight.cut.every((c) => c.shown < c.total));
  assert.match(tight.text, /<p>안내<\/p>/);
  assert.match(tight.text, /\/\* … \d+자 줄임 \(이 사이는 검토자에게 보이지 않음\) … \*\//);
  assert.ok(tight.text.length < total * 0.6, `${tight.text.length} / ${total}`);
  // 더 큰 칸이 몫을 더 받지는 않는다 (남는 몫을 고르게): 둘 다 줄였으면 보이는 양이 비슷
  assert.ok(Math.abs(tight.cut[0].shown - tight.cut[1].shown) < 400, JSON.stringify(tight.cut));
  // 예전 방식(칸 수로 똑같이 나누기)이면 줄였을 크기에서도, 작은 칸이 안 쓴 몫이 큰 칸으로 간다
  const even = digestApp([longRegion('a-big', 200, '핵심'), { id: 'b', title: 'B', html: '<p>b</p>', css: '', js: '' }, { id: 'c', title: 'C', html: '<p>c</p>', css: '', js: '' }], 16000);
  assert.deepEqual(even.cut, []);
  assert.match(even.text, /핵심/);
  // 예전 이름으로도 같은 글
  assert.equal(appCodeDigest(regions, 100000), roomy.text);
});

test('검토 프롬프트: 그림을 어떻게 보는지 사실대로, 줄인 칸은 "없다고 단정하지 말 것", 조건문 지시 금지', () => {
  const regions = [longRegion('lend-list', 300, '핵심'), longRegion('equip-list', 300, '핵심')];
  const shots = [{ size: 'phone', screen: '대여', path: 'verify-shots/phone-lend.png' }];
  const attached = buildReviewPrompt({ regions, shots, images: 'attached' });
  assert.match(attached, /verify-shots\/phone-lend\.png\n\(그림을 함께 보냈습니다/);
  const files = buildReviewPrompt({ regions, shots, images: 'files' });
  assert.match(files, /그림은 이 질문에 붙이지 못했습니다\. 작업 폴더의 위 파일을 열어서 보세요/);
  assert.doesNotMatch(files, /함께 보냈습니다/);
  for (const none of [buildReviewPrompt({ regions, shots, images: 'none' }), buildReviewPrompt({ regions, shots: [] })]) {
    assert.match(none, /그림 없음 — 코드와 점검 결과로 판단하세요/);
    assert.doesNotMatch(none, /verify-shots/);
  }
  // 다 실었으면 "다 싣지 못한 칸" 절이 없고, 줄였으면 어느 칸인지 적는다
  assert.doesNotMatch(attached, /코드를 다 싣지 못한 칸/);
  const tight = buildReviewPrompt({ regions, shots: [], budget: 9000 });
  assert.match(tight, /# 코드를 다 싣지 못한 칸[\s\S]*- lend-list "lend-list": [\d,]+자 가운데 [\d,]+자만[\s\S]*unsure 로 두세요/);
  assert.equal((tight.match(/<\/자료>/g) || []).length, (tight.match(/<자료>/g) || []).length);
  assert.match(REVIEW_SYSTEM, /직접 확인한 문제만/);
  assert.match(REVIEW_SYSTEM, /조건문 지시는 쓰지 마세요/);
  assert.match(REVIEW_SYSTEM, /그 칸 코드가 다 실려 있으면 끝까지 따라가 met 이나 missing 으로/);
});

test('검토 답: 코드를 다 받고도 꼭 갖출 것 절반 넘게 "모르겠다"면 한 번 더 따라가 보게 한다', () => {
  const brief = { mustHave: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((id) => ({ id, what: id })) };
  const raw = (unsure) => ({ scores: { 기능: 8, 정확성: 8, 쓰기쉬움: 8, 휴대폰: 8, 모양: 8 }, met: ['m1'], missing: [], unsure, issues: [], done: true });
  const lazy = checkReview(raw(['m2', 'm3', 'm4', 'm5']), { targets: ['a'], brief, fullCode: true });
  assert.equal(lazy.repair.length, 1);
  assert.match(lazy.repair[0], /꼭 갖출 것 6개 가운데 4개가 unsure[\s\S]*met 이나 missing 으로/);
  assert.equal(lazy.value.unsure.length, 4, '다시 물어도 그대로면 그 답을 쓴다');
  // 절반 이하이거나, 코드를 줄여 보냈으면(볼 수 없었으니) 그대로 받는다
  assert.deepEqual(checkReview(raw(['m2', 'm3', 'm4']), { targets: ['a'], brief, fullCode: true }).repair, []);
  assert.deepEqual(checkReview(raw(['m2', 'm3', 'm4', 'm5']), { targets: ['a'], brief, fullCode: false }).repair, []);
});

test('꼼꼼하게 카드: 확인하지 못한 것이 많으면 점수를 "좋아졌다"고 보여 주지 않고, 그림 없이 살폈으면 그렇게 적는다', () => {
  const brief = { mustHave: Array.from({ length: 10 }, (_, i) => ({ id: `m${i + 1}`, what: `기능 ${i + 1}` })) };
  const review = (avg, met, unsure, more = {}) => ({ round: 1, avg, met, missing: [], unsure, issues: [], images: 0, ...more });
  const ids = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `m${a + i}`);
  const rough = qualitySummaryHtml({ brief, reviews: [review(7.6, ['m9'], ids(1, 8)), review(8.2, ['m9'], [...ids(1, 8), 'm10'], { seeShots: 'none' })] }, { done: true });
  assert.match(rough, /꼭 갖출 것 10가지 가운데 <b>1가지<\/b>를 AI 가 앱에서 확인했어요/);
  assert.match(rough, /검토 점수 <b>8\.2<\/b>\/10 \(확인하지 못한 것이 많아 어림값이에요\)/);
  assert.doesNotMatch(rough, /7\.6 → 8\.2/);
  assert.match(rough, /화면 그림 없이 코드만 보고 살폈어요/);
  const sure = qualitySummaryHtml({ brief, reviews: [review(7.6, ids(1, 6), ['m7'], { seeShots: 'attached', images: 4 }), review(8.2, ids(1, 9), ['m10'], { seeShots: 'attached', images: 4 })] }, { done: true });
  assert.match(sure, /검토 점수 <b>7\.6 → 8\.2<\/b>\/10 · 다듬기 2번/);
  assert.doesNotMatch(sure, /어림값|그림 없이/);
  // 예전에 남긴 검토 기록(seeShots 없음): 그림 장수로 본다
  assert.doesNotMatch(qualitySummaryHtml({ brief, reviews: [review(8, ids(1, 9), [], { images: 3 })] }), /그림 없이/);
  assert.match(qualitySummaryHtml({ brief, reviews: [review(8, ids(1, 9), [], { images: 0 })] }), /그림 없이/);
});

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-quality-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 80) throw new Error('서버가 켜지지 않았습니다');
    await new Promise((r) => setTimeout(r, 150));
  }
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 300)}`);
    return JSON.parse(t);
  };
  return { api, tmp, stop: () => child.kill() };
}

test('서버: 설계서를 요청서에 붙이고, 검토는 하네스로 다시 묻고 계획 단계를 돌려준다', { timeout: 180000 }, async () => {
  const ai = await startGuideMockAi({ jargonFirst: false });
  const srv = await startServer();
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim' });
    await srv.api('PUT', '/api/workflow', { step: 1, workload: '운동 뒤 심박수 회복 실험 앱' });
    // 🧭 처음 적은 긴 말에 있는데 요청서에 빠진 것: 코딩 용어 답은 한 번 다시 묻는다
    const gm = await srv.api('POST', '/api/guide/missing', { oneLiner: '전자칠판에 띄울 수업 화면과 보고서 붙여넣기 감점이 있는 심박수 실험 앱', spec: { title: '실험', screens: [{ id: 's1', title: '결과 정리', items: [{ id: 'f1', text: '보고서 인쇄' }] }] } });
    assert.deepEqual(gm.missing.map((m) => [m.screen, m.newScreen]), [['결과 정리', false], ['수업 화면', true]]);
    assert.match(gm.missing[0].text, /감점/);
    assert.equal(ai.calls.filter((c) => c === 'guide-missing').length, 2);
    assert.deepEqual((await srv.api('POST', '/api/guide/missing', { oneLiner: '짧은 말', spec: { screens: [] } })).missing, []);
    const b = await srv.api('POST', '/api/quality/brief', {});
    assert.equal(b.brief.mustHave.length, 4);
    assert.ok(b.workload.startsWith('운동 뒤 심박수 회복 실험 앱'));
    assert.match(b.workload, /\[m2\] 운동 뒤 0~5분 회복 곡선/);
    assert.match((await srv.api('GET', '/api/workflow')).workload, /전문가 설계서/, '워크플로 요청서에도 붙음');

    const layout = await srv.api('GET', '/api/layout');
    await srv.api('PUT', '/api/layout', { ...layout, regions: [{ id: 'measure', title: '측정', x: 0, y: 0, w: 12, h: 12 }] });
    await srv.api('PUT', '/api/regions/measure', { html: '<h2>심박수</h2><p class="big">0</p>', css: '.big { font-size: 3em; }', js: '' });
    // 설계서의 "확인하는 법" → 자동 시험: 요청서가 길어 잘려도 꼭 갖출 것은 모두 시험 프롬프트에
    await srv.api('PUT', '/api/workflow', { workload: `${'긴 요청서 '.repeat(400)}\n\n${BRIEF_HEAD}${b.workload.split(BRIEF_HEAD)[1]}` });
    const tg = await srv.api('POST', '/api/tests/generate', { depth: 'quick' });
    assert.equal(tg.tests[0].name, '[m1] 기준선 숫자');
    const testsPrompt = ai.prompts.filter((p) => p.kind === 'tests-gen').at(-1).user;
    for (const id of ['m1', 'm2', 'm3', 'm4']) assert.match(testsPrompt, new RegExp(`\\[${id}\\]`), `시험 프롬프트에 ${id}`);
    assert.match(testsPrompt, /손으로 계산/);
    assert.doesNotMatch(testsPrompt, /# 📋 전문가 설계서/, '설계서는 잘린 요청서가 아니라 따로');

    const r1 = await srv.api('POST', '/api/quality/review', { round: 1 });
    assert.equal(ai.calls.filter((c) => c === 'quality-review').length, 2, '없는 칸을 적어 한 번 다시 물음');
    assert.equal(r1.review.avg, 5);
    assert.deepEqual(r1.review.missing, ['m2', 'm3', 'm4']);
    assert.deepEqual(r1.steps.map((s) => s.target), ['shared:css', 'report', 'measure'], '새 칸은 잘리지 않게 앞쪽');
    assert.deepEqual(r1.newRegions.map((n) => n.id), ['report']);
    assert.match(r1.steps[1].prompt, /새로 만들었습니다/);
    assert.match(r1.steps[2].prompt, /회복 곡선/);
    const rp1 = ai.prompts.filter((p) => p.kind === 'quality-review').at(-1).user;
    if (/자동 시험 \d+개/.test(rp1)) assert.match(rp1, /시험 실패 "\[m1\] 기준선 숫자"/, '틀린 시험이 검토자에게 보임');

    // 새 칸은 화면 재구성으로 맨 아래에
    const re = await srv.api('POST', '/api/project/reorganize', { newRegions: r1.newRegions, featureMoves: [], removeRegions: [], deleteRegions: [] });
    assert.ok(re.log.every((l) => l.ok), JSON.stringify(re.log));
    const rep = re.layout.regions.find((r) => r.id === 'report');
    assert.equal(rep?.title, '보고서');
    // 화면이 여러 개면 그 화면 맨 아래에 (첫 화면 목록에만 넣으면 사라짐)
    const lay2 = re.layout;
    await srv.api('PUT', '/api/layout', { ...lay2, screens: [
      { id: 'main', title: '측정', regions: lay2.regions },
      { id: 'sum', title: '정리', grid: { cols: 12, rows: 6 }, regions: [{ id: 'sum-table', title: '표', x: 0, y: 0, w: 12, h: 6 }] },
    ] });
    const re2 = await srv.api('POST', '/api/project/reorganize', { newRegions: [{ id: 'tips', title: '도움말', screen: 'sum' }], featureMoves: [], removeRegions: [], deleteRegions: [] });
    const sum = re2.layout.screens.find((x) => x.id === 'sum');
    const tips = sum.regions.find((r) => r.id === 'tips');
    assert.deepEqual([tips?.y, tips?.w], [6, 12], JSON.stringify(sum));
    assert.ok(!re2.layout.screens[0].regions.some((r) => r.id === 'tips'));
    // 없는 화면 ID + 이름 → 새 화면을 만들고 그 칸을 화면 가득 (대화로 "선생님 칠판 화면 따로")
    const re3 = await srv.api('POST', '/api/project/reorganize', { newRegions: [
      { id: 'board-main', title: '수업 안내', screen: 'board', screenTitle: '수업 화면(칠판)', newScreen: true },
      { id: 'board-timer', title: '타이머', screen: 'board', screenTitle: '수업 화면(칠판)', newScreen: true },
    ], featureMoves: [], removeRegions: [], deleteRegions: [] });
    const board = re3.layout.screens.find((x) => x.id === 'board');
    assert.equal(board.title, '수업 화면(칠판)');
    // 본문 칸이 둘이면 첫 칸이 둘째 칸의 두 배쯤 (예전에는 10줄·2줄 — 둘째 칸이 표·목록을 담기에는 너무 낮았다. lib/planner.js freshScreenRows)
    assert.deepEqual(board.regions.map((r) => [r.id, r.y, r.h, r.w]), [['board-main', 0, 8, 12], ['board-timer', 8, 4, 12]]);
    assert.equal(re3.layout.screens.length, 3);
    const reviewPrompt = ai.prompts.filter((p) => p.kind === 'quality-review').at(-1).user;
    assert.match(reviewPrompt, /\[m2\] 운동 뒤 0~5분 회복 곡선/, '검토자는 설계서를 봄');
    assert.match(reviewPrompt, /칸 measure "측정"/, '앱 전체 코드를 봄');
    // 그림을 붙였으면 붙였다고, 못 찍었으면(브라우저 없는 컴퓨터) 없다고 사실대로
    assert.ok(['attached', 'none'].includes(r1.review.seeShots), r1.review.seeShots);
    assert.match(rp1, r1.review.seeShots === 'attached' ? /그림을 함께 보냈습니다/ : /그림 없음 — 코드와 점검 결과로 판단하세요/);
    assert.equal(r1.review.shots > 0, r1.review.seeShots === 'attached');
    assert.deepEqual(r1.review.cut, [], '작은 앱은 코드를 줄이지 않는다');
    const r2 = await srv.api('POST', '/api/quality/review', { round: 2 });
    assert.equal(r2.review.done, true);
    assert.deepEqual(r2.steps, []);
    const q = await srv.api('GET', '/api/quality');
    assert.deepEqual(q.reviews.map((x) => x.avg), [5, 8]);
    assert.match(ai.prompts.filter((p) => p.kind === 'quality-review').at(-1).user, /지난 바퀴 \(1번째\)/);
  } finally {
    srv.stop();
    ai.server.close();
  }
});
