// ✨ 꼼꼼하게 만들기 (lib/quality.js · /api/quality/*): 설계서 검사·요청서에 붙이기, 다듬기 검토 검사·계획 단계로 바꾸기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBrief, withBrief, briefToText, BRIEF_HEAD, checkReview, reviewToSteps, appCodeDigest, avgScore, buildReviewPrompt, mustHaveTestGuide, verifyDigest } from '../lib/quality.js';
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
