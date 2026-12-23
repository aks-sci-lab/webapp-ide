// 초보 선생님 흐름 검증(2026-12-22)에서 찾은 "틀린 안내" 고장을 고친 것 (2차):
//  - 💻 구독 CLI 를 깔기만 하고 로그인하지 않았는데 🟢 로 보이던 것, 영어 오류가 그대로 나오던 것
//  - ⚙ 설정 창: 저장하기 전인데 "✓ 사용 중"·"연결돼 있어요"라고 하던 것
//  - 🛡 보안 점검 헛경보: 도우미 함수로 한 검사를 못 알아보던 것, 제작기 타이머 코드에 🔴
//  - 🗺 기능 지도: 요청서 기능이 다른 화면의 칸에 붙던 것
//  - 한 줄 요청의 기능 추천: '모둠'·'이름'·'평균' 한 낱말로 켜지던 것, '그래프'에 실험 그래프가 안 켜지던 것
//  - 💬 대화 AI 가 제작기 화면의 단추 이름을 몰라 없는 단추를 짐작하던 것 → 화면 목록으로 안내 + "📍 열기" 단추
//  - 요청서가 대화로 더한 화면·바꾼 기기를 따라가지 않던 것, 길잡이가 새로 고친 뒤 처음부터였던 것
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCliLogin, definiteLogin } from '../lib/cli-login.js';
import { looksLikeLoginError, cliLoginMessage } from '../lib/cli.js';
import { freePortPair } from './fixtures/free-port.js';
import { firstBand, cliPickNote } from '../public/ai-settings-notes.js';
import { securityChecker } from '../lib/security.js';
import { buildFeatureMap, words } from '../lib/feature-map.js';
import { recommendSkills, keywordHit, skillsRuntime } from '../public/skills.js';
import { buildSystem, builderGuide, builderPlaces, findBuilderPlace, checkChatResponse, BUILDER_GUIDE_NAMES } from '../lib/chat-harness.js';
import { MORE_GROUPS, BAR_ITEMS, PLACE_TARGETS } from '../public/simple-bar.js';
import { syncSpecScreens, specToWorkload, normalizeSpec, normalizeGuideDraft, draftQuestions, withAiQuestions, questionsFor, labQuestions } from '../public/guide.js';
import { answerHtml } from '../public/chatflow.js';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';
import { findChromium } from './fixtures/browser.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// ───────────── 💻 구독 CLI 로그인 상태 ─────────────
test('로그인 상태 기억: 분명할 때만 "안 됨", 모르면 막지 않는다', async () => {
  assert.equal(definiteLogin({ loggedIn: true }), true);
  assert.equal(definiteLogin({ loggedIn: false, sure: true }), false, '상태 명령이 분명히 "안 됨"이라고 답함');
  assert.equal(definiteLogin({ loggedIn: false, detail: '로그인 안 됨' }), null, '명령이 실패했거나 알 수 없는 로그인 방식 → 모름');
  assert.equal(definiteLogin(null), null);

  let t = 1000;
  let answer = { loggedIn: false, sure: true };
  let asked = 0;
  const note = createCliLogin({ check: async () => { asked++; return answer; }, now: () => t, staleMs: 4000, unknownMs: 60000 });
  assert.equal(note.known('claude'), null, '한 번도 안 봤으면 모름');
  assert.equal(await note.settle('claude'), false, '처음 물으면 확인한다');
  assert.equal(asked, 1);
  t += 1000;
  assert.equal(await note.settle('claude'), false);
  assert.equal(asked, 1, '방금 확인한 "안 됨"은 다시 묻지 않는다');
  answer = { loggedIn: true };
  t += 5000;
  assert.equal(await note.settle('claude'), true, '"안 됨"이 낡으면 다시 확인해, 방금 로그인한 것을 알아본다');
  assert.equal(asked, 2);
  t += 3600000;
  answer = { loggedIn: false, sure: true };
  assert.equal(await note.settle('claude'), true, '로그인 된 것은 호출이 실패할 때까지 믿는다 (상태 명령을 자꾸 띄우지 않음)');
  assert.equal(asked, 2);
  note.set('claude', false); // 진짜 AI 호출이 로그인 오류로 실패
  assert.equal(note.known('claude'), false);

  // 확인하지 못한 것(모름)은 한동안 다시 묻지 않고, 막지도 않는다
  answer = { loggedIn: false, detail: '로그인 안 됨' };
  assert.equal(await note.settle('gemini'), null);
  const before = asked;
  t += 10000;
  assert.equal(await note.settle('gemini'), null);
  assert.equal(asked, before, '"모름"은 1분 안에 다시 묻지 않는다');

  // 확인하는 사이에 진짜 호출이 성공했으면 그쪽을 믿는다
  let release;
  const slow = createCliLogin({ check: () => new Promise((r) => { release = () => r({ loggedIn: false, sure: true }); }), now: () => t });
  const p = slow.refresh('codex');
  await new Promise((r) => setImmediate(r)); // 상태 명령이 돌기 시작할 때까지
  t += 10;
  slow.set('codex', true);
  release();
  assert.equal(await p, true, '늦게 온 상태 답이 더 새로운 호출 결과를 덮지 않는다');

  // 상태 명령이 오래 걸려도 기다리는 시간은 정해져 있다
  const hang = createCliLogin({ check: () => new Promise(() => {}) });
  const t0 = Date.now();
  assert.equal(await hang.settle('claude', 60), null);
  assert.ok(Date.now() - t0 < 1000);
});

test('CLI 의 로그인 오류 글을 알아보고 쉬운 말로 바꾼다', () => {
  for (const t of ['Not logged in · Please run /login', 'Invalid API key · Please run /login', 'Authentication error · …', 'OAuth token has expired', 'Error: Not logged in. Run codex login', 'Please set an Auth method in your settings.json', 'API Error: 401 Unauthorized']) {
    assert.equal(looksLikeLoginError(t), true, t);
  }
  for (const t of ['Rate limit exceeded', 'Credit balance is too low', 'overloaded_error', 'spawn claude ENOENT', 'error 4010 occurred', '']) {
    assert.equal(looksLikeLoginError(t), false, t);
  }
  const msg = cliLoginMessage('claude');
  assert.match(msg, /^Claude Code에 로그인이 되어 있지 않아요/);
  assert.match(msg, /⚙️ 설정\(AI 연결\).*\[로그인\]/);
  assert.doesNotMatch(msg, /\(claude\)|login|auth/i, '화면 글에 명령 이름·영어가 없다');
  assert.match(cliLoginMessage('x', 'my-ai'), /my-ai/);
});

// ───────────── 서버로 이어서 ─────────────
async function waitForServer(baseUrl) {
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(`${baseUrl}/api/settings`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('시험용 서버가 켜지지 않았습니다');
}

test('서버: 구독 CLI 를 깔기만 하고 로그인하지 않았으면 "연결됨"이 아니고, 무엇을 누를지 알려 준다', { skip: process.platform === 'win32' && '가짜 CLI 를 sh 로 띄움' }, async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-novice2-'));
  const bin = path.join(tmp, 'bin');
  const loginDir = path.join(tmp, 'login');
  await fs.mkdir(bin, { recursive: true });
  await fs.mkdir(loginDir, { recursive: true });
  // 이 컴퓨터에 깔린 Claude Code 흉내 (test/fixtures/fake-ai-cli.js): 로그인은 loginDir 에 claude 파일이 있을 때만
  await fs.writeFile(path.join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(here, 'fixtures', 'fake-ai-cli.js')}" claude "$@"\n`, { mode: 0o755 });
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: tmp, USERPROFILE: tmp, FAKE_LOGIN_DIR: loginDir, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const raw = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
  };
  const call = async (method, p, body) => {
    const r = await raw(method, p, body);
    assert.equal(r.ok, true, `${method} ${p} (${r.status}): ${JSON.stringify(r.data).slice(0, 300)}`);
    return r.data;
  };
  try {
    await waitForServer(baseUrl);
    // ① 로그인하지 않고 저장: 저장은 되지만 "로그인 필요"라고 알려 준다 (예전에는 🟢 로컬 CLI (claude))
    const saved = await call('PUT', '/api/settings', { provider: 'cli', cliPreset: 'claude' });
    assert.equal(saved.aiStatus.ready, false);
    assert.equal(saved.aiStatus.need, 'login');
    assert.match(saved.aiStatus.hint, /Claude Code에 로그인이 되어 있지 않아요/);
    let q = await call('GET', '/api/quota');
    assert.deepEqual([q.aiStatus.ready, q.aiStatus.need], [false, 'login'], '위 막대도 연결됨이 아니다');
    const g = await call('GET', '/api/guide');
    assert.equal(g.aiReady, false, '길잡이도 만들기 전에 알려 준다');
    assert.match(g.aiHint, /\[로그인\]/);

    // ② 그래도 AI 를 부르면: 영어 원문 대신 쉬운 안내 + code
    await call('POST', '/api/projects', { name: '로그인 시험' });
    const r = await raw('POST', '/api/workflow/refine-workload', { workload: '우리 반 출석부를 만들어 줘' });
    assert.equal(r.ok, false);
    assert.equal(r.data.code, 'cli-login');
    assert.match(r.data.error, /Claude Code에 로그인이 되어 있지 않아요.*⚙️ 설정\(AI 연결\)/);
    assert.doesNotMatch(r.data.error, /Not logged in|Please run/);

    // ③ ⚙ 설정 창에서 로그인하면(창이 ② 로그인을 다시 확인) 바로 연결됨으로
    await fs.writeFile(path.join(loginDir, 'claude'), '');
    const st = await call('GET', '/api/ai-bridge');
    assert.equal(st.clis.find((c) => c.id === 'claude').loggedIn, true);
    q = await call('GET', '/api/quota');
    assert.equal(q.aiStatus.ready, true);
    assert.equal(q.aiStatus.need, undefined);
    assert.equal((await call('GET', '/api/guide')).aiReady, true);

    // ④ 쓰다가 로그인이 풀리면: 실패한 그 호출로 알아채고 다시 "로그인 필요"로
    await fs.rm(path.join(loginDir, 'claude'));
    const r2 = await raw('POST', '/api/workflow/refine-workload', { workload: '우리 반 출석부를 만들어 줘' });
    assert.equal(r2.data.code, 'cli-login');
    q = await call('GET', '/api/quota');
    assert.deepEqual([q.aiStatus.ready, q.aiStatus.need], [false, 'login']);
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});

// ───────────── ⚙ 설정 창: 저장 전에는 "사용 중"이라고 하지 않는다 ─────────────
test('설정 창 맨 위 띠와 구독 AI 줄: 저장한 설정이 정말 쓰는 것만 "사용 중"', () => {
  // 처음(연결된 AI 없음)
  assert.equal(firstBand({ provider: '' }).ok, false);
  assert.match(firstBand({ provider: '' }).html, /아직 연결된 AI 가 없어요/);
  // 구독 AI 를 골랐지만 로그인 전: "② 로그인을 마친 뒤 … [저장]"
  const notReady = firstBand({ provider: 'cli', cli: { label: 'Claude Code', installed: true, loggedIn: false } });
  assert.equal(notReady.ok, false);
  assert.match(notReady.html, /② 로그인/);
  assert.match(notReady.html, /\[저장\]/);
  // 준비가 끝났어도 저장해야 연결된다고 알려 준다
  const ready = firstBand({ provider: 'cli', cli: { label: 'Claude Code', installed: true, loggedIn: true } });
  assert.equal(ready.ok, true);
  assert.match(ready.html, /저장해야 연결돼요/);
  // 줄 표시: 고르기만 한 것은 "사용 중"이 아니다
  assert.deepEqual(cliPickNote({ picked: false, installed: true, loggedIn: true, inUse: false }), { kind: 'hint', text: '눌러서 쓰기' });
  assert.match(cliPickNote({ picked: true, installed: false, loggedIn: false, inUse: false }).text, /① 설치/);
  assert.match(cliPickNote({ picked: true, installed: true, loggedIn: false, inUse: false }).text, /② 로그인/);
  const pickedOnly = cliPickNote({ picked: true, installed: true, loggedIn: true, inUse: false });
  assert.match(pickedOnly.text, /\[저장\]/);
  assert.doesNotMatch(pickedOnly.text, /사용 중/);
  const inUse = cliPickNote({ picked: true, installed: true, loggedIn: true, inUse: true });
  assert.equal(inUse.kind, 'badge');
  assert.match(inUse.text, /사용 중/);
});

// ───────────── 🛡 보안 점검 헛경보 ─────────────
const secJs = (code) => securityChecker.check({ sources: [{ name: 't', kind: 'js', code }] }).findings;
test('보안 점검: 도우미 함수·허용 목록으로 한 불러오기 검사를 알아본다 (검사 없는 것은 그대로 잡음)', () => {
  // 2026-12-22 검증의 모둠 결과 파일 불러오기: isObject · includes 로 걸렀는데 🟠 가 떴다
  const helper = `const GROUPS = ['1모둠', '2모둠'];
function isObject(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function isNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
async function load(file) {
  let data = null;
  try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
  if (!isObject(data) || data.app !== 'spring-lab' || !['result', 'report'].includes(data.kind) || !GROUPS.includes(data.group) || !isNumber(data.slope)) return;
  app.store.set('result:' + data.group, { slope: data.slope });
}`;
  assert.ok(!secJs(helper).some((f) => f.category === 'import'), JSON.stringify(secJs(helper).map((f) => `${f.level}:${f.category}:${f.title}`)));
  // 종류만 보고 통째로 저장하면 여전히 🟠, 아무것도 안 보면 🔴
  const shallow = `reader.onload = () => { const d = JSON.parse(reader.result); if (d.kind !== 'x') return; state = d; app.store.set('all', d); };`;
  assert.equal(secJs(shallow).find((f) => f.category === 'import')?.level, 'medium');
  const none = `reader.onload = () => { const d = JSON.parse(reader.result); state = d; app.store.set('all', d); };`;
  assert.equal(secJs(none).find((f) => f.category === 'import')?.level, 'high');
});

test('보안 점검: 숫자로 바꾼 목록으로 만든 단추는 통과, 글자 그대로인 목록은 그대로 잡는다 · 제작기 타이머에 🔴 없음', () => {
  // 예전 판 타이머가 만들던 모양 (숫자로 바꾼 뒤 걸러 낸 목록): 가져온 앱에서 🔴 "제작기를 최신으로 바꾸세요"가 떴다
  const oldTimer = `var presets = (opts && opts.presets) || [60, 180, 300]; el.innerHTML = '<div>' + presets.map((x) => Math.round(Number(x))).filter((n) => n > 0).map((n) => '<button data-s="' + n + '">' + (n % 60 ? n + '초' : n / 60 + '분') + '</button>').join('') + '</div>';`;
  assert.deepEqual(secJs(oldTimer).filter((f) => f.level === 'high'), []);
  // 글자 그대로인 목록(다듬기만 함)·섞인 목록은 지금도 🔴
  const tainted = `var names = JSON.parse(localStorage.getItem('names') || '[]'); el.innerHTML = names.map((x) => x.trim()).filter((n) => n).map((n) => '<li>' + n + '</li>').join('');`;
  assert.ok(secJs(tainted).some((f) => f.level === 'high' && f.category === 'xss'));
  const mixed = `var rows = JSON.parse(localStorage.getItem('r') || '[]'); el.innerHTML = rows.map((x) => x.ok ? Number(x.v) : x.label).map((n) => '<li>' + n + '</li>').join('');`;
  assert.ok(secJs(mixed).some((f) => f.level === 'high' && f.category === 'xss'));
  // 지금 제작기가 앱에 넣는 타이머 코드
  const runtime = skillsRuntime({ enabled: ['timer'], options: {} });
  const r = securityChecker.check({ sources: [{ name: '공통 기능', kind: 'js', code: runtime, builtin: true }] });
  assert.deepEqual(r.findings.filter((f) => f.level === 'high').map((f) => f.title), []);
});

// ───────────── 🗺 기능 지도: 요청서 기능을 제 화면의 칸에 ─────────────
test('기능 지도: 요청서 기능은 그 화면의 칸에서 먼저 찾고, 이름으로 부를 때만 다른 화면으로, 못 찾으면 따로', () => {
  assert.deepEqual(words('결과 온도를 평가'), ['결과', '온도', '평가'], '조사를 떼면 한 글자가 되는 낱말은 그대로 둔다');
  const layout = {
    name: '용수철 실험실',
    screens: [
      { id: 'class', title: '수업 화면(칠판)', grid: { cols: 12, rows: 12 }, regions: [
        { id: 'class-header', title: '용수철 실험실 머리글', x: 0, y: 0, w: 12, h: 1 },
        { id: 'class-board', title: '모둠 진행판', x: 0, y: 1, w: 12, h: 11 },
      ] },
      { id: 'graph', title: '그래프 분석', grid: { cols: 12, rows: 12 }, regions: [
        { id: 'graph-tabs', title: '탭', x: 0, y: 0, w: 12, h: 1 },
        { id: 'graph-chart', title: '비례 그래프', x: 0, y: 1, w: 8, h: 11 },
        { id: 'graph-save', title: '그림으로 저장', x: 8, y: 1, w: 4, h: 11 },
      ] },
    ],
  };
  const files = {
    'class-header': { html: '<h1>🌀 용수철 실험실</h1>', js: '', css: '', prompt: '앱 이름 용수철 실험실 과 지금 모둠을 보여 주는 머리글' },
    // 지시가 긴 칠판 칸: 예전에는 낱말이 많이 겹쳐 그래프 화면의 기능까지 끌어갔다
    'class-board': { html: '<table id="b"></table>', js: '', css: '', prompt: '모둠별 진행판. 모둠이 측정값과 그래프 결과, 보고서를 내면 측정 ✔ 보고서 ✔ 로 켜진다. 그래프를 그림으로 저장한 모둠도 표시하고 추세선 기울기를 비교한다' },
    'graph-tabs': { html: '<nav></nav>', js: '', css: '', prompt: '화면 이동 탭' },
    'graph-chart': { html: '<div id="c"></div>', js: '', css: '', prompt: '가로 추 무게, 세로 늘어난 길이 그래프와 원점을 지나는 추세선' },
    'graph-save': { html: '<button>저장</button>', js: '', css: '', prompt: '그래프를 그림 파일로 내려받기' },
  };
  const spec = { screens: [
    { id: 'board', title: '수업 화면(칠판)', items: [{ id: 'i1', text: '모둠별 진행판: 모둠이 결과와 보고서를 내면 켜지기' }] },
    { id: 'analysis', title: '그래프 분석', items: [
      { id: 'i2', text: '그래프를 그림(PNG)으로 저장' },
      { id: 'i3', text: '비례 그래프: 가로 추 무게(g), 세로 늘어난 길이(cm)와 추세선' },
      { id: 'i4', text: '외계인에게 편지 쓰기' },
      { id: 'i5', text: '모둠 진행판 한눈에 보기' },
    ] },
  ] };
  const map = buildFeatureMap({ layout, files, spec });
  const at = (id) => Object.values(map.regions).find((r) => r.items.some((i) => i.id === id))?.id || null;
  assert.equal(at('i1'), 'class-board');
  assert.equal(at('i2'), 'graph-save', '예전에는 낱말이 많이 겹치는 칠판 화면의 진행판에 붙었다');
  assert.equal(at('i3'), 'graph-chart');
  assert.equal(at('i4'), null);
  assert.deepEqual(map.unmatched.map((u) => [u.id, u.screen]), [['i4', '그래프 분석']], '못 찾은 것은 가장 큰 칸에 억지로 붙이지 않는다');
  assert.equal(at('i5'), 'class-board', '칸 이름("모둠 진행판")을 그대로 부르면 다른 화면의 그 칸으로');
  assert.deepEqual(map.regions['class-header'].items, [], '머리글의 앱 이름이 "실험"이 든 기능을 끌어가지 않는다');
  // 요청서 화면이 앱 화면과 짝으로 이어져 있으면(layoutId) 화면 이름이 달라도 그 화면에서 찾는다
  const renamed = { screens: [{ id: 'analysis', layoutId: 'graph', title: '분석', items: [{ id: 'j1', text: '그림으로 저장' }] }] };
  assert.equal(buildFeatureMap({ layout, files, spec: renamed }).regions['graph-save'].items[0]?.id, 'j1');
});

// ───────────── 한 줄 요청의 기능 추천 ─────────────
test('기능 추천: 흔한 낱말 하나로는 켜지 않고, "그래프"는 성적·돈 이야기가 아닐 때 실험 그래프를 켠다', () => {
  const rec = (t) => recommendSkills(t);
  // 2026-12-22 검증의 한 줄: 모둠·자리 배치가 켜져 요청하지 않은 '모둠 나누기' 화면이 생겼고, 실험 그래프는 안 켜졌다
  const bean = rec('강낭콩 싹이 하루에 몇 cm 자라는지 모둠마다 날마다 키를 적고, 자라는 모습을 그래프로 보는 앱을 만들어 주세요.');
  assert.ok(!bean.includes('groups'), bean.join());
  assert.ok(bean.includes('labGraph'), bean.join());
  // 모둠·자리: 나누기·배치와 붙어 있을 때만
  assert.ok(rec('학생을 4명씩 모둠으로 나눠 주는 앱').includes('groups'));
  assert.ok(rec('우리 반 자리 바꾸기 앱').includes('groups'));
  assert.ok(rec('무작위로 발표자 뽑기').includes('groups'));
  assert.ok(!rec('소수 둘째 자리까지 반올림해서 보여 주는 앱').includes('groups'));
  assert.ok(!rec('모둠별로 역할을 나누어 실험하고 결과를 칠판에 모으는 앱').includes('groups'));
  assert.ok(!rec('실험 준비: 모둠을 정하고 무엇을 어떻게 재는지 알고 안전 점검을 끝낸다').includes('groups'));
  // 명단: '학생'·'이름'·'번호'·'엑셀' 한 낱말로는 아님
  assert.ok(!rec('학생들이 모둠 이름을 적고 실험 결과를 내는 앱').includes('roster'));
  assert.ok(!rec('측정값을 엑셀에서 여는 CSV 로 내려받기').includes('roster'));
  assert.ok(rec('학생 이름을 올리면 발표 순서를 정해 주는 앱').includes('roster'));
  assert.ok(rec('엑셀 파일을 올려서 번호와 이름을 불러오기').includes('roster'));
  assert.ok(rec('우리 반 출석 체크').includes('roster'));
  // 성적: '평균'·'점수' 한 낱말로는 아님
  assert.ok(!rec('같은 조건을 세 번 재서 평균을 내는 용수철 실험 앱').includes('grades'));
  assert.ok(!rec('퀴즈를 풀면 점수가 나오는 앱').includes('grades'));
  assert.ok(rec('과목별 점수를 넣으면 합계와 순위를 내 주는 앱').includes('grades'));
  assert.ok(rec('수행평가 채점 앱').includes('grades'));
  // 그래프: 성적·돈·설문 이야기면 실험 그래프가 아님
  assert.ok(rec('물의 온도가 시간에 따라 어떻게 변하는지 적고 그래프로 보는 앱').includes('labGraph'));
  assert.ok(!rec('수행평가 점수를 넣으면 평균과 그래프를 보여 주는 앱').includes('labGraph'));
  assert.ok(!rec('용돈 기입장: 쓴 돈을 적고 그래프로 보기').includes('labGraph'));
  assert.ok(!rec('설문 결과를 막대그래프로 보여 주는 앱').includes('labGraph'));
  // 낱말 모양: 한 문장 안 · 붙어 있기(near) · 없어야 하는 말(none 은 글 전체)
  assert.equal(keywordHit('점수를 적는다. 평균 기온도 적는다', { all: ['점수', ['평균', '합계']] }), false, '다른 문장의 낱말끼리는 묶지 않는다');
  assert.equal(keywordHit('점수의 평균', { all: ['점수', ['평균', '합계']] }), true);
  assert.equal(keywordHit('모둠별로 역할을 나누어', { all: ['모둠', ['나누']], near: 6 }), false);
  assert.equal(keywordHit('모둠을 나누어', { all: ['모둠', ['나누']], near: 6 }), true);
  assert.equal(keywordHit('그래프를 본다. 점수는 없다', { all: ['그래프'], none: ['점수'] }), false);
  assert.equal(keywordHit('아무 말', {}), false);
});

// ───────────── 💬 대화 AI: 제작기 화면 안내 + "📍 열기" ─────────────
test('대화 AI 에게 주는 제작기 화면 안내는 화면을 그리는 목록 그대로이고, 손으로 적은 이름도 화면 글에 정말 있다', async () => {
  const guide = builderGuide();
  // ⋯ 더 보기 카드와 위 막대 단추는 화면을 그리는 목록(public/simple-bar.js)에서 나온다 — 목록이 바뀌면 안내도 저절로 바뀐다
  for (const g of MORE_GROUPS) for (const it of g.items) assert.ok(guide.includes(`${it.icon} ${it.title}(`), it.title);
  for (const it of BAR_ITEMS.filter((x) => x.target !== '#quotaBadge')) assert.ok(guide.includes(`${it.icon} ${it.title}(`), it.title);
  // 손으로 적은 이름: 화면 글(index.html)에 그대로 있어야 한다 (단추 이름을 바꾸면 이 시험이 알려 준다)
  const html = await fs.readFile(path.join(here, '..', 'public', 'index.html'), 'utf8');
  for (const name of BUILDER_GUIDE_NAMES) {
    assert.ok(guide.includes(name), `안내에 "${name}"`);
    assert.ok(html.includes(name), `화면 글에 "${name}" 이(가) 없음 — 단추 이름이 바뀌었으면 lib/chat-harness.js 의 안내도 고치세요`);
  }
  assert.match(guide, /되살릴 때는 ↩ 되돌리기/);
  assert.match(guide, /HTML 파일 하나짜리 앱/);
  assert.match(guide, /없는 단추·메뉴 이름은 지어내지 마세요/);
  // 대화 지침에 들어간다 (질문만 모드에도)
  assert.ok(buildSystem({}, true).includes(guide));
  assert.ok(buildSystem({}, false).includes('# 제작기 화면 안내'));
  // 🌐 웹 버전에는 없는 곳은 뺀다
  const web = builderGuide({ web: true });
  assert.doesNotMatch(web, /🧠 큰 AI 에게 통째로 맡기기\(/);
  assert.doesNotMatch(web, /🧑‍🏫 교실 모드 \(수업 중\)\(/);
  assert.match(web, /웹 버전 제작기입니다/);
  assert.ok(!builderPlaces({ web: true }).some((p) => p.target === '#btnAgent'));
});

test('대화 AI 의 "📍 열기" 선택지: 화면 목록에 있는 곳만 열고, 모르는 곳은 질문으로 바꾼다', () => {
  assert.equal(findBuilderPlace('되돌리기').target, '#btnQuickUndo');
  assert.equal(findBuilderPlace('↩ 되돌리기 열기').target, '#btnQuickUndo');
  assert.equal(findBuilderPlace('기능 넣고 빼기 열기').target, '#btnSkills', '"기능 지도"가 아니라 이름이 다 든 쪽');
  assert.equal(findBuilderPlace('기능'), null, '둘에 걸리는 이름은 고르지 않는다');
  assert.equal(findBuilderPlace('다시 실행'), null);
  assert.equal(findBuilderPlace('교실 모드', { web: true }), null);
  const raw = JSON.stringify({
    replyType: 'answer',
    answer: '지운 화면은 되돌리기에서 되살릴 수 있어요. 돌아갈 때를 고르면 무엇이 달라지는지 먼저 보여 줘요.',
    options: [
      { title: '↩ 되돌리기 열기', desc: '돌아갈 때를 고를 수 있어요', action: 'open', open: '되돌리기' },
      { title: '다시 실행 열기', desc: '없는 곳', action: 'open', open: '다시 실행 ↷' },
      { title: '어떻게 되살려요?', desc: '차례를 알려 줘요', action: 'ask', prompt: '되살리는 차례를 알려 줘' },
    ],
  });
  const out = checkChatResponse(raw, { allowExecute: true, regionIds: ['a'] });
  assert.deepEqual(out.repair, []);
  const [undo, unknown, ask] = out.reply.options;
  assert.deepEqual([undo.action, undo.open], ['open', '#btnQuickUndo']);
  assert.ok(PLACE_TARGETS.includes(undo.open), '화면이 눌러 줄 수 있는 단추');
  assert.deepEqual([unknown.action, unknown.open], ['ask', undefined], '모르는 곳은 열지 않고 질문으로');
  assert.equal(ask.action, 'ask');
  assert.match(out.checks.find((c) => c.id === 'options').note, /모르는 곳 열기/);
  // 웹 버전: 없는 곳(교실 모드)은 열기 단추가 되지 않는다
  const web = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: '교실 모드는 설치한 제작기에 있어요.', options: [{ title: '교실 모드 열기', action: 'open', open: '교실 모드' }] }), { web: true });
  assert.equal(web.reply.options[0].action, 'ask');
  // 목록 밖 선택자는 화면이 누르지 않는다
  assert.ok(!PLACE_TARGETS.includes('#pmReset'));
});

test('대화 AI 답의 굵게 표시(**글**)는 별표 없이 굵은 글로, 그 밖의 글자는 그대로 보인다', () => {
  assert.equal(answerHtml('**↩ 되돌리기**로 되살릴 수 있어요.\n1. 위 막대의 **⋯ 더 보기**를 눌러요.'), '<b>↩ 되돌리기</b>로 되살릴 수 있어요.\n1. 위 막대의 <b>⋯ 더 보기</b>를 눌러요.');
  assert.equal(answerHtml('<img src=x onerror=alert(1)> **<b>굵게</b>**'), '&lt;img src=x onerror=alert(1)&gt; <b>&lt;b&gt;굵게&lt;/b&gt;</b>', '화면에 코드로 들어가지 않는다');
  assert.equal(answerHtml('2 ** 3 은 8, 별표 하나 * 는 그대로'), '2 ** 3 은 8, 별표 하나 * 는 그대로');
  assert.equal(answerHtml(null), '');
});

// ───────────── 요청서가 지금 앱을 따라간다 ─────────────
const sheet = () => normalizeSpec({
  kind: 'lab', title: '용수철 실험실',
  screens: [
    { id: 'board', title: '수업 화면(칠판)', audience: 'teacher', devices: ['laptop', 'board'], items: [{ id: 'a1', text: '모둠별 진행판' }] },
    { id: 'measure', title: '측정 기록', audience: 'student', devices: ['tablet', 'laptop'], items: [{ id: 'b1', text: '측정값 표' }, { id: 'b2', text: '튀는 값 표시' }] },
    { id: 'report', title: '결과 정리', audience: 'student', devices: ['tablet', 'laptop'], items: [{ id: 'c1', text: '보고서 쓰기' }] },
  ],
});
const liveScreens = () => [
  { id: 'class', title: '수업 화면(칠판)', audience: 'teacher', devices: ['laptop', 'board'], regions: [{ title: '수업 머리글' }, { title: '모둠 진행판' }] },
  { id: 'measure', title: '측정 기록', devices: ['tablet', 'laptop'], regions: [{ title: '측정 표' }] },
  { id: 'result', title: '결과 정리', devices: ['tablet', 'laptop'], regions: [{ title: '보고서' }] },
];
test('요청서 화면 맞추기: 대화로 더한 화면·바꾼 기기·바꾼 이름·지운 화면을 따라간다', () => {
  // 처음: 제목이 같은 것끼리 짝만 적는다 (글은 그대로)
  const linked = syncSpecScreens(sheet(), liveScreens());
  assert.deepEqual([linked.added, linked.removed, linked.changed], [[], [], []]);
  assert.deepEqual(linked.spec.screens.map((s) => s.layoutId), ['class', 'measure', 'result']);
  assert.equal(specToWorkload(linked.spec), specToWorkload(sheet()), '짝만 적었을 때는 요청서 글이 그대로');
  assert.equal(syncSpecScreens(linked.spec, liveScreens()), null, '바뀐 것이 없으면 아무것도 하지 않는다');

  // 대화로 화면을 더하고, 측정 화면에 휴대폰을 더하고, 결과 화면 이름을 바꿈
  const live = liveScreens();
  live[1].devices = ['phone', 'tablet', 'laptop'];
  live[2].title = '보고서 쓰기';
  live.push({ id: 'quiz', title: '미리 알아보기', devices: ['tablet', 'laptop'], regions: [
    { title: '미리 알아보기 머리글', summary: "h1 '🌀' 과 <span id=\"quiz-chip\">" },
    { title: '탭', summary: 'nav 안에 data-go 단추' },
    { title: '○× 문제', summary: '학생이 실험 전에 푸는 ○× 문제 3개 칸입니다(태블릿·노트북). 정답과 풀이를 보여 줍니다.' },
  ] });
  const r = syncSpecScreens(linked.spec, live);
  assert.deepEqual(r.added, ['미리 알아보기']);
  assert.deepEqual(r.changed.sort(), ['보고서 쓰기', '측정 기록']);
  assert.deepEqual(r.removed, []);
  const text = specToWorkload(r.spec);
  assert.match(text, /화면 4개 \(이 순서·이 이름 그대로\)/);
  assert.match(text, /2\. 측정 기록 — .*📱 휴대폰, 📟 태블릿, 💻 노트북/);
  assert.match(text, /3\. 보고서 쓰기 — /);
  assert.match(text, /4\. 미리 알아보기 — 🧒 학생 화면 · 쓰는 기기: 📟 태블릿, 💻 노트북\n {3}- ○× 문제: 학생이 실험 전에 푸는 ○× 문제 3개/);
  const report = r.spec.screens.find((s) => s.layoutId === 'result');
  assert.deepEqual(report.items.map((i) => i.id), ['c1'], '이름을 바꿔도 그 화면의 기능 줄과 👍👎 표는 그대로');
  const quiz = r.spec.screens.find((s) => s.layoutId === 'quiz');
  assert.equal(quiz.items.length, 1, '머리글·탭 칸은 기능 줄로 넣지 않는다 (코드 말이 든 설명도 빼고)');
  assert.equal(syncSpecScreens(r.spec, live), null, '다시 맞춰도 그대로');

  // 화면을 지우면 요청서에서도 빠진다
  const gone = syncSpecScreens(r.spec, live.filter((s) => s.id !== 'measure'));
  assert.deepEqual(gone.removed, ['측정 기록']);
  assert.match(specToWorkload(gone.spec), /화면 3개/);
});

test('요청서 화면 맞추기: 이 요청서로 만든 앱이 아니면 건드리지 않고, 배치를 새로 잡아도 기능 줄을 잃지 않는다', () => {
  // 아직 만들기 전(빈 앱·칸 모양만 고른 앱): 제목이 하나도 안 맞으면 손대지 않는다 (화면 수가 같아도)
  assert.equal(syncSpecScreens(sheet(), [{ id: 'main', title: '메인 화면', regions: [] }]), null);
  assert.equal(syncSpecScreens(sheet(), [{ id: 's1', title: '화면 1' }, { id: 's2', title: '화면 2' }, { id: 's3', title: '화면 3' }]), null);
  assert.equal(syncSpecScreens(null, liveScreens()), null);
  // 만들 때 AI 가 화면 이름 하나를 조금 바꿨으면(나머지는 같음) 자리가 같은 것끼리 짝
  const live = liveScreens();
  live[2].title = '결과와 보고서';
  const r = syncSpecScreens(sheet(), live);
  assert.deepEqual(r.spec.screens.map((s) => [s.layoutId, s.title, s.items.length]), [['class', '수업 화면(칠판)', 1], ['measure', '측정 기록', 2], ['result', '결과와 보고서', 1]]);
  // 짝을 못 찾은 요청서 화면이 남아 있으면(어느 것이 새 화면인지 모름) 더하지도 빼지도 않는다
  const odd = syncSpecScreens(sheet(), [liveScreens()[0], liveScreens()[1], { id: 'x', title: '퀴즈' }, { id: 'y', title: '놀이' }]);
  assert.deepEqual(odd.added, []);
  assert.deepEqual(odd.spec.screens.map((s) => s.title), ['수업 화면(칠판)', '측정 기록', '결과 정리']);
  // 배치를 새로 잡아 화면 id 가 모두 바뀌어도(옛 짝이 하나도 안 남음) 제목으로 다시 짝을 찾는다 → 기능 줄 그대로
  const linked = syncSpecScreens(sheet(), liveScreens()).spec;
  const rebuilt = liveScreens().map((s, i) => ({ ...s, id: `n${i}` }));
  const again = syncSpecScreens(linked, rebuilt);
  assert.deepEqual([again.added, again.removed], [[], []]);
  assert.deepEqual(again.spec.screens.map((s) => [s.layoutId, s.items.length]), [['n0', 1], ['n1', 2], ['n2', 1]]);
});

// ───────────── 🧭 길잡이: 고르던 것 저장 ─────────────
test('길잡이에서 고르던 것: 아는 칸만 남기고, 질문은 다시 만들어 쓴다', () => {
  const d = normalizeGuideDraft({
    step: 'spec', kind: 'lab', template: 'spring', tplPicked: true, oneLiner: '용수철', qi: 2,
    answers: { measure: ['hand', 'repeat'], use: ['tablet', 'board'], 'bad key!': ['x'], result: ['<script>'] },
    source: 'bank', modules: ['backup', 'labGraph', 'x', 'drop table'], modulesTouched: true, specFresh: true, design: { mood: 'calm', evil: '<b>' }, junk: 1,
  });
  assert.deepEqual(Object.keys(d.answers), ['measure', 'use', 'result']);
  assert.deepEqual(d.answers.result, [], '이상한 답은 버린다');
  assert.deepEqual(d.modules, ['backup', 'labGraph']);
  assert.equal(d.junk, undefined);
  assert.equal(d.design.evil, undefined);
  assert.deepEqual(draftQuestions(d).map((q) => q.id), labQuestions('spring').map((q) => q.id), '실험 틀의 질문은 저장하지 않고 다시 만든다');
  // 만드는 중·확인 단계나 모르는 종류는 저장하지 않는다
  assert.equal(normalizeGuideDraft({ step: 'build', kind: 'lab' }), null);
  assert.equal(normalizeGuideDraft({ step: 'q', kind: 'nope' }), null);
  assert.equal(normalizeGuideDraft(null), null);
  // AI 가 더 만든 질문은 처음 받을 때와 같은 검사를 거쳐 남고, 정해 둔 질문과 같은 차례로 다시 이어 붙는다
  const ai = normalizeGuideDraft({
    step: 'q', kind: 'custom', oneLiner: '가계부', answers: { cat: ['food'] }, source: 'ai',
    ai: { title: '가계부', purpose: 'p', screens: [{ id: 'main', title: '기록', items: ['쓰기'] }], questions: [{ id: 'cat', q: '어떤 항목을 적나요?', type: 'many', options: [{ id: 'food', label: '식비' }, { id: 'etc', label: '기타', screen: 'main', evil: 1 }], default: ['food'] }] },
  });
  assert.equal(ai.source, 'ai');
  assert.equal(ai.ai.questions[0].options[1].evil, undefined);
  assert.deepEqual(draftQuestions(ai).map((q) => q.id), ['cat', 'who', 'device', 'save']);
  assert.deepEqual(withAiQuestions('custom', ai.ai.questions).map((q) => q.id), ['cat', 'who', 'device', 'save']);
  // AI 질문 없이는 그 종류의 질문 모음 그대로
  assert.deepEqual(withAiQuestions('quiz', []).map((q) => q.id), questionsFor('quiz').map((q) => q.id));
});

// ───────────── 서버: 요청서가 앱을 따라가고, 고르던 것이 남는다 ─────────────
test('서버: 화면을 더하거나 이름·기기를 바꾸면 요청서와 요구사항 글이 따라가고, 길잡이에서 고르던 것은 요청서와 따로 저장된다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-novice2-sheet-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, HOME: tmp, USERPROFILE: tmp, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    assert.equal(res.ok, true, `${method} ${p} (${res.status}): ${JSON.stringify(data).slice(0, 300)}`);
    return data;
  };
  // 서버는 화면이 바뀌면 잠시 모았다가 맞춘다 → 바랄 때까지 기다린다
  const until = async (what, fn) => {
    let last;
    for (let i = 0; i < 80; i++) {
      last = await fn();
      if (last) return last;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail(`기다려도 안 됨: ${what}`);
  };
  const grid = { cols: 12, rows: 12, gap: 8, fill: true };
  const screen = (id, title, extra = {}, regions = [[`${id}-main`, title]]) => ({ id, title, grid, ...extra, regions: regions.map(([rid, rt, summary], i) => ({ id: rid, title: rt, ...(summary ? { summary } : {}), x: 0, y: i * 2, w: 12, h: 2 })) });
  try {
    await waitForServer(baseUrl);
    await call('POST', '/api/projects', { name: '요청서 맞추기' });

    // ① 길잡이에서 고르는 중: 고르던 것만 저장해도 (아직 없는) 요청서를 만들지 않는다
    const d1 = await call('PUT', '/api/guide', { draft: { step: 'q', kind: 'lab', template: 'spring', tplPicked: true, qi: 1, answers: { measure: ['hand'], 'x y': ['z'] }, junk: 1 } });
    assert.equal(d1.spec, null);
    assert.deepEqual([d1.draft.step, d1.draft.qi, Object.keys(d1.draft.answers)], ['q', 1, ['measure']]);
    assert.equal((await call('GET', '/api/guide')).draft.template, 'spring', '새로 고친 화면이 다시 읽어 이어서 한다');
    // 요청서 단계: 요청서를 저장해도 고르던 것은 남는다
    await call('PUT', '/api/guide', { draft: { step: 'spec', kind: 'lab', template: 'spring', tplPicked: true, specFresh: true } });
    const p1 = await call('PUT', '/api/guide', { spec: sheet() });
    assert.equal(p1.draft.step, 'spec');
    assert.equal(p1.spec.screens.length, 3);

    // ② 요청서를 손보는 중에는 앱 화면에 맞추지 않는다 (요청서가 앱보다 앞서 있다 — 맞추면 방금 고친 이름이 앱 것으로 되돌아감)
    const base = await call('GET', '/api/layout');
    const layout = { ...base, mode: 'grid', grid, regions: [], screens: [
      screen('class', '수업 화면(칠판)', { audience: 'teacher', devices: ['laptop', 'board'] }),
      screen('measure', '측정 기록', { devices: ['tablet', 'laptop'] }),
      screen('result', '결과 정리', { devices: ['tablet', 'laptop'] }),
    ] };
    await call('PUT', '/api/layout', layout);
    await new Promise((r) => setTimeout(r, 1700));
    assert.ok((await call('GET', '/api/guide')).spec.screens.every((sc) => !sc.layoutId), '손보는 중에는 그대로');

    // ③ 만들기: 요청서를 적용할 때는 고르던 것이 아직 남고(화면 설계에서 멈추면 새로 고쳐도 요청서로 돌아오게),
    //    새 배치를 반영하면 그때 지운다. 그다음부터 앱 화면과 제목이 같은 것끼리 짝을 적어 둔다 (글은 그대로)
    const applied = await call('POST', '/api/guide/apply', { spec: sheet() });
    assert.match(applied.workload, /화면 3개 \(이 순서·이 이름 그대로\)/);
    assert.equal((await call('GET', '/api/guide')).draft.step, 'spec');
    const proposed = {
      screens: layout.screens.map((sc) => ({ id: sc.id, title: sc.title, audience: sc.audience, devices: sc.devices, layout: { cols: 12, rows: 12, regions: [{ id: `${sc.id}-main`, x: 0, y: 0, w: 12, h: 12 }] } })),
      regions: layout.screens.map((sc) => ({ id: `${sc.id}-main`, title: sc.title, screen: sc.id, purpose: `${sc.title} 본문` })),
    };
    await call('POST', '/api/workflow/apply-layout', { proposed, keepSkills: true });
    assert.equal((await call('GET', '/api/guide')).draft, undefined, '새 배치를 반영하면 고르던 것은 지운다');
    await until('앱 화면과 짝 맺기', async () => (await call('GET', '/api/guide')).spec.screens.every((sc) => sc.layoutId));
    Object.assign(layout, await call('GET', '/api/layout'));
    assert.deepEqual(layout.screens.map((sc) => sc.id), ['class', 'measure', 'result']);
    assert.equal((await call('GET', '/api/workflow')).workload, applied.workload);
    // ✨ 꼼꼼하게가 요구사항 글 뒤에 붙인 설계서는 그대로 남아야 한다
    const tail = '\n\n📋 전문가 설계서\n- 꼭 갖출 것: 원점을 지나는 추세선';
    await call('PUT', '/api/workflow', { workload: applied.workload + tail });

    // ④ 칸은 그대로 두고 화면 이름과 쓰는 기기만 바꿔도 따라간다 (예전에는 이 저장을 아무도 몰랐다)
    layout.screens[1].devices = ['phone', 'tablet', 'laptop'];
    layout.screens[2].title = '보고서 쓰기';
    await call('PUT', '/api/layout', layout);
    let wl = await until('이름·기기 따라가기', async () => { const w = (await call('GET', '/api/workflow')).workload; return /3\. 보고서 쓰기 — /.test(w) && w; });
    assert.match(wl, /2\. 측정 기록 — .*📱 휴대폰, 📟 태블릿, 💻 노트북/);
    assert.ok(wl.endsWith(tail), '뒤에 붙은 설계서는 그대로');

    // ⑤ 화면을 더하면(💬 대화·📐 배치) 요청서의 화면 목록에도 들어간다
    layout.screens.push(screen('quiz', '미리 알아보기', { devices: ['tablet', 'laptop'] }, [['quiz-head', '미리 알아보기 머리글'], ['quiz-ox', '○× 문제', '학생이 실험 전에 푸는 ○× 문제 3개 칸입니다(태블릿·노트북).']]));
    await call('PUT', '/api/layout', layout);
    wl = await until('새 화면 따라가기', async () => { const w = (await call('GET', '/api/workflow')).workload; return /화면 4개/.test(w) && w; });
    assert.match(wl, /4\. 미리 알아보기 — 🧒 학생 화면 · 쓰는 기기: 📟 태블릿, 💻 노트북\n {3}- ○× 문제: 학생이 실험 전에 푸는 ○× 문제 3개/);
    assert.ok(wl.endsWith(tail));
    const g = await call('GET', '/api/guide');
    assert.deepEqual(g.spec.screens.map((sc) => [sc.layoutId, sc.title]), [['class', '수업 화면(칠판)'], ['measure', '측정 기록'], ['result', '보고서 쓰기'], ['quiz', '미리 알아보기']]);
    assert.deepEqual(g.spec.screens[1].items.map((i) => i.text), ['측정값 표', '튀는 값 표시'], '있던 화면의 기능 줄은 그대로');

    // ⑥ 화면 쪽이 들고 있던 옛 요청서(화면 3개·옛 이름·짝 없음)로 덮어써도, 같은 화면의 짝을 이어 곧 지금 앱에 다시 맞춘다
    //    (확인 목록을 열어 둔 채 대화로 화면을 더한 뒤 👍 를 누른 경우)
    const stale = sheet();
    stale.screens[1].items[0].vote = 'up';
    const over = await call('PUT', '/api/guide', { spec: stale });
    assert.deepEqual(over.spec.screens.map((sc) => sc.layoutId), ['class', 'measure', 'result']);
    const back = await until('덮어쓴 요청서 다시 맞추기', async () => { const sp = (await call('GET', '/api/guide')).spec; return sp.screens.length === 4 && sp; });
    assert.deepEqual(back.screens.map((sc) => sc.title), ['수업 화면(칠판)', '측정 기록', '보고서 쓰기', '미리 알아보기']);
    assert.equal(back.screens[1].items[0].vote, 'up', '방금 누른 👍 는 남는다');

    // ⑦ 사람이 고쳐 쓴 요구사항 글은 건드리지 않는다 (요청서 카드만 따라감)
    await call('PUT', '/api/workflow', { workload: '내가 직접 고쳐 쓴 요구사항 글' });
    layout.screens = layout.screens.filter((sc) => sc.id !== 'quiz');
    await call('PUT', '/api/layout', layout);
    await until('지운 화면 빼기', async () => (await call('GET', '/api/guide')).spec.screens.length === 3);
    assert.equal((await call('GET', '/api/workflow')).workload, '내가 직접 고쳐 쓴 요구사항 글');

    // ⑧ 고르던 것만 지우기: 요청서는 그대로
    await call('PUT', '/api/guide', { draft: { step: 'design', kind: 'lab' } });
    const cleared = await call('PUT', '/api/guide', { draft: null });
    assert.equal(cleared.draft, null);
    assert.equal(cleared.spec.screens.length, 3);
    assert.equal((await call('GET', '/api/guide')).draft, undefined);

    // ⑨ 멈춘 뒤 요청서로 돌아가 화면 이름을 고치는 중(요청서와 "손보는 중"을 한 번에 저장): 앱 것으로 되돌리지 않는다
    const editing = (await call('GET', '/api/guide')).spec;
    editing.screens[1].title = '측정하기';
    await call('PUT', '/api/guide', { spec: editing, draft: { step: 'spec', kind: 'lab', template: 'spring' } });
    await new Promise((r) => setTimeout(r, 900));
    assert.equal((await call('GET', '/api/guide')).spec.screens[1].title, '측정하기');
    //    디자인 고르기로 한 걸음 돌아가 있어도(그 요청서를 그대로 다시 본다) 마찬가지 — 그 사이 앱 화면이 바뀌어도 손본 요청서는 그대로
    await call('PUT', '/api/guide', { draft: { step: 'design', kind: 'lab', template: 'spring', specFresh: true } });
    layout.screens[0].title = '수업 화면';
    await call('PUT', '/api/layout', layout);
    await new Promise((r) => setTimeout(r, 1700));
    assert.deepEqual((await call('GET', '/api/guide')).spec.screens.slice(0, 2).map((sc) => sc.title), ['수업 화면(칠판)', '측정하기']);
    //    그러다 다시 만들지 않고 이어 만들기·대화로 칸 코드가 바뀌면(앱이 먼저 나아감) "손보는 중"을 지우고 요청서가 다시 앱을 따라간다
    await call('PUT', '/api/regions/measure-main', { html: '<p>측정값 표</p>' });
    const follow = await until('칸이 바뀐 뒤 다시 따라가기', async () => { const gg = await call('GET', '/api/guide'); return !gg.draft && gg.spec.screens[1].title === '측정 기록' && gg.spec.screens[0].title === '수업 화면' && gg; });
    assert.deepEqual(follow.spec.screens.map((sc) => sc.layoutId), ['class', 'measure', 'result']);
    //    칸의 할 일 글(prompt)만 바꾼 것은 앱이 나아간 것이 아니다
    await call('PUT', '/api/guide', { draft: { step: 'spec', kind: 'lab' } });
    await call('PUT', '/api/regions/measure-main', { prompt: '측정값을 적는 표' });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal((await call('GET', '/api/guide')).draft.step, 'spec');

    // ⑩ 요청서와 고르던 것을 같은 때에 따로 저장해도 한쪽이 다른 쪽을 덮지 않는다 (읽고 → 고치고 → 쓰기를 앱마다 한 줄로 세움)
    await call('PUT', '/api/guide', { draft: null });
    const both = (await call('GET', '/api/guide')).spec;
    both.screens[0].items[0].vote = 'down';
    await Promise.all([
      call('PUT', '/api/guide', { spec: both }),
      call('PUT', '/api/guide', { draft: { step: 'q', kind: 'lab', template: 'spring', qi: 2 } }),
      call('PUT', '/api/guide', { spec: both }),
    ]);
    const after = await call('GET', '/api/guide');
    assert.equal(after.spec.screens[0].items[0].vote, 'down');
    assert.equal(after.draft?.qi, 2, '같은 때에 저장한 고르던 것이 남는다');
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});

// ───────────── 🎯 요소 찍어 수정: 칸 밖을 찍으면 ─────────────
const chromium = await findChromium();
test('찍어 수정: 칸 밖의 단추는 찍는 동안 눌리지 않고 "찍을 수 없다"고 알린다 (칸 안은 그대로 찍힘)', { skip: !chromium && '브라우저(playwright)가 없음' }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-novice2-pick-'));
  let browser;
  try {
    const p = new Project(dir);
    await p.init({ name: '찍기 시험', mode: 'grid', grid: { cols: 12, rows: 6, gap: 8, fill: true }, regions: [{ id: 'main', title: '측정 표', x: 0, y: 0, w: 12, h: 3 }] });
    await p.writeRegion('main', { html: '<button id="in">기록 더하기</button>' }, { backup: false });
    const html = await buildApp(p, { preview: true });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    await page.setContent('<iframe id="f" style="width:860px;height:640px;border:0"></iframe><script>window.msgs = []; addEventListener("message", (e) => { if (e.data && /^inspect-/.test(e.data.type)) msgs.push(e.data); });</script>');
    await page.evaluate((doc) => { document.getElementById('f').srcdoc = doc; }, html);
    const frame = await (await page.waitForSelector('#f')).contentFrame();
    await frame.waitForSelector('section[data-region="main"] #in');
    // 제작기가 앱에 띄우는 공통 단추(🔒 선생님 잠금·💾 백업)처럼 칸 밖에 뜬 단추
    await frame.evaluate(() => {
      const b = document.createElement('button');
      b.id = 'out';
      b.textContent = '🔒 선생님 잠금';
      b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9999';
      b.addEventListener('click', () => { window.__pressed = (window.__pressed || 0) + 1; });
      document.body.appendChild(b);
    });
    await frame.click('#out');
    assert.equal(await frame.evaluate(() => window.__pressed), 1, '찍기를 켜지 않았을 때는 그냥 눌린다');
    await page.evaluate(() => document.getElementById('f').contentWindow.postMessage({ type: 'toggle-inspect', on: true }, '*'));
    await frame.waitForSelector('body.ide-inspect-on');
    await frame.click('#out');
    await page.waitForFunction(() => window.msgs.length === 1);
    assert.equal(await frame.evaluate(() => window.__pressed), 1, '찍는 동안에는 눌리지 않는다 (예전에는 🔒 이 눌려 화면이 잠겼다)');
    assert.deepEqual(await page.evaluate(() => window.msgs[0]), { type: 'inspect-miss', text: '🔒 선생님 잠금', button: true });
    assert.equal(await frame.evaluate(() => document.body.classList.contains('ide-inspect-on')), true, '찍기는 계속 켜져 있다');
    // 칸도 단추도 아닌 빈 곳
    await frame.click('body', { position: { x: 400, y: 600 } });
    await page.waitForFunction(() => window.msgs.length === 2);
    assert.deepEqual(await page.evaluate(() => [window.msgs[1].type, window.msgs[1].button]), ['inspect-miss', false]);
    // 칸 안은 예전처럼 찍힌다
    await frame.click('#in');
    await page.waitForFunction(() => window.msgs.length === 3);
    assert.deepEqual(await page.evaluate(() => [window.msgs[2].type, window.msgs[2].info.region]), ['inspect-pick', 'main']);
  } finally {
    await browser?.close().catch(() => {});
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
