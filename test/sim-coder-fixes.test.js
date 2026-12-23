// 코딩에 익숙한 교사가 앱 5개를 만든 시뮬레이션(2026-12-14~15)에서 찾은 단점을 고친 것들의 시험.
// 순수 함수는 바로 부르고, 교실 모드 "다시 켜서 꺼졌어요" 알림만 서버를 띄워 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  ONE_LINER_MAX, clipNote, detailedRequest, normalizeSpec, specTemplateView, oneScreenLine, commonAnswersFor,
  deviceNotices, applyModulesToSpec, buildSpec, specToWorkload, fixPromptFor,
} from '../public/guide.js';
import { templateItems, templateShare, templateDecisionLines, TEMPLATE_KEEP, labTemplate } from '../public/lab-templates.js';
import { understood, SERIAL_SAID } from '../public/guide-understood.js';
import { skillsProvides } from '../public/skills.js';
import { stepGist, stripCodeTokens } from '../public/easy-words.js';
import { isCheckLine, planWhyLine, nowRunsPlan } from '../public/chatflow.js';
import { qualitySummaryHtml } from '../public/quality-ui.js';
import { checkReview } from '../lib/quality.js';
import { sameRegionCode, browserPromptCalls, checkRegionOutput } from '../lib/validate.js';
import { danglingButtons } from '../lib/chat-harness.js';
import { quietScript } from '../lib/build.js';
import { shareSafety } from '../lib/share.js';
import { buildDeterministicPr } from '../lib/chat-memory.js';
import { PROJECT_RE } from '../lib/project.js';
import { checkModuleEdit } from '../lib/module-edit.js';
import { SYSTEM } from '../lib/ai.js';
import { REGION_RULES } from '../lib/agents-md.js';
import { freePortPair } from './fixtures/free-port.js';

const items = (spec) => normalizeSpec(spec).screens.flatMap((sc) => sc.items.map((it) => it.text));

test('긴 요청: 4000자까지 그대로 두고, 길거나 번호 목록이면 "자세한 요청"으로 본다', () => {
  assert.equal(ONE_LINER_MAX, 4000);
  const long = '가'.repeat(3000);
  assert.equal(normalizeSpec({ oneLiner: long }).oneLiner.length, 3000, '예전처럼 500자에서 자르지 않음');
  const cut = clipNote('나'.repeat(5000));
  assert.ok(cut.startsWith('나'.repeat(ONE_LINER_MAX)) && cut.length < ONE_LINER_MAX + 20 && /뒤 생략/.test(cut));
  assert.equal(clipNote(cut), cut, '두 번 잘라도 같음');
  assert.equal(detailedRequest('수업 타이머 만들어 줘'), false);
  assert.equal(detailedRequest('x'.repeat(170)), true);
  assert.equal(detailedRequest('타이머\n1. 모둠 뽑기\n2. 발표 순서'), true);
});

test('길잡이: 적은 말에서 기기를 미리 고르고, "한 화면에 모두"는 화면을 나누지 말라고 전한다', () => {
  assert.deepEqual(commonAnswersFor('전자칠판(1920×1080)에 띄울 수업 타이머'), { device: ['tv'] });
  assert.deepEqual(commonAnswersFor('학생 노트북과 태블릿에서').device.sort(), ['pc', 'tablet']);
  assert.deepEqual(commonAnswersFor('그냥 만들어 줘'), {});
  const one = { screens: [{ id: 'a', title: 'A', items: [{ text: '1' }] }, { id: 'b', title: 'B', items: [{ text: '2' }] }], design: { nav: 'one' } };
  assert.match(oneScreenLine(normalizeSpec(one)), /^화면 1개 — 아래 2묶음을 한 페이지에/);
  const withBoard = { ...one, screens: [...one.screens, { id: 'board', title: '칠판', items: [{ text: '3' }] }] };
  assert.match(oneScreenLine(normalizeSpec(withBoard)), /^화면 2개: 🧑‍🏫 선생님 화면은 따로/);
  assert.match(oneScreenLine(normalizeSpec({ ...one, design: { nav: 'bottom' } })), /^화면 2개 \(이 순서/);
  assert.match(specToWorkload({ ...one, title: 'T' }), /화면 1개 — 아래 2묶음/);
});

test('실험 틀: 선생님이 틀 카드를 대부분 뺐으면 틀 목표·틀 메모를 AI 에게 주지 않는다', () => {
  const tpl = labTemplate('freefall');
  const spec = buildSpec({ kind: 'lab', template: 'freefall', oneLiner: '마이크로비트 충격 실험' });
  const full = items(spec);
  assert.ok(templateShare('freefall', full) >= TEMPLATE_KEEP);
  assert.ok(templateDecisionLines('freefall', { items: full }).length > 3);
  const kept = specTemplateView(spec);
  assert.equal(kept.tpl?.id, 'freefall');
  assert.ok(kept.purpose.startsWith(tpl.goal));

  // 틀 카드를 거의 다 빼고 내 카드만 남김 (2026-12-15 앱 5: 떨어지는 물체 카드 17개를 뺐는데 중력 가속도 분석·안전 잠금이 다시 들어감)
  const all = Object.values(templateItems('freefall')).flat();
  const mine = { ...spec, screens: spec.screens.map((sc, i) => ({ ...sc, items: [...(i === 0 ? [{ text: '실험 목표: 바닥 재질에 따른 충격 비교' }] : []), ...sc.items.filter((it) => !all.includes(it.text)).slice(0, 1)] })) };
  assert.ok(templateShare('freefall', items(mine)) < TEMPLATE_KEEP);
  assert.deepEqual(templateDecisionLines('freefall', { items: items(mine) }), []);
  const dropped = specTemplateView(mine);
  assert.equal(dropped.tpl, null);
  assert.equal(dropped.purpose, '', '틀이 정한 목적(중력 가속도…)도 빠짐');
  assert.doesNotMatch(specToWorkload(mine), /실험 틀:|중력 가속도/);

  // 안전 점검 카드만 뺐으면: 틀은 남고 목적 글에서 "안전 점검"도 빠짐
  const noSafety = { ...spec, screens: spec.screens.map((sc) => ({ ...sc, items: sc.items.filter((it) => !/안전\s*점검/.test(it.text)) })) };
  const ns = specTemplateView(noSafety);
  assert.equal(ns.safety, false);
  if (ns.tpl) assert.doesNotMatch(ns.purpose, /안전 점검/);
});

test('micro:bit 를 USB 선으로 잇는다고 하면 블루투스만으로 세지 않는다', () => {
  const said = 'micro:bit 를 USB 선으로 노트북에 연결해서 충격을 재요';
  assert.ok(SERIAL_SAID.test(said));
  assert.ok(SERIAL_SAID.test('웹 시리얼로 받아요'));
  assert.ok(!SERIAL_SAID.test('블루투스로 연결'));
  const got = understood(said).map((u) => u.label || u.text || u.id).join(' ');
  assert.match(got, /센서 장치\(블루투스·USB\)/);
  const notes = deviceNotices({ measure: ['sensor'] }, said).map((n) => n.id);
  assert.ok(notes.includes('usb'));
  assert.ok(!deviceNotices({ measure: ['sensor'] }, '블루투스로').some((n) => n.id === 'usb'));
});

test('붙여넣기·AI 낱말: 감점 이야기가 없으면 "붙여넣은 글 감점"으로 세지 않는다', () => {
  const app4 = '세특 초안을 만들고 바이트를 세는 앱. 엑셀에서 명단을 붙여넣기 하면 학생이 생기고, 메모를 붙여 넣으면 초안이 나와요';
  assert.ok(!understood(app4).some((u) => /붙여/.test(u.label || '')), JSON.stringify(understood(app4)));
  const lab = '보고서에 다른 데서 복사해 붙여넣기 하면 감점하고 표시해 줘';
  assert.ok(understood(lab).some((u) => /붙여/.test(u.label || '')));
});

test('요청서에서 기능을 빼면 그 기능에 딸린 알아 둘 점도 빠진다', () => {
  const spec = buildSpec({ kind: 'custom', oneLiner: '투표', answers: { save: ['board'] } });
  assert.ok(spec.skills.includes('classBoard'));
  const before = spec.notes.length;
  assert.ok(spec.notes.some((n) => /선생님 컴퓨터\(교실 모드\)/.test(n)), spec.notes.join('\n'));
  applyModulesToSpec(spec, spec.skills.filter((s) => s !== 'classBoard'));
  assert.ok(spec.notes.length < before);
  assert.ok(!spec.notes.some((n) => /선생님 컴퓨터\(교실 모드\)/.test(n)));
});

test('👎 고치기 지시: 사람이 적은 말을 먼저, 고른 이유는 참고로', () => {
  const p = fixPromptFor('합계 버튼', 'dead', '맨 아래 버튼만 반응이 없어요');
  assert.ok(p.indexOf('맨 아래 버튼') < p.indexOf('반응이 없'));
  assert.match(p, /적은 말과 다르면 적은 말을 따르세요/);
});

test('고친 모듈이 보내는 신호도 연결 점검이 안다 (헛경보 "아무도 보내지 않습니다")', () => {
  const plain = skillsProvides({ enabled: ['classBoard'] });
  const withOv = skillsProvides({ enabled: ['classBoard'] }, { classBoard: { js: "A.emit('board:ok', 1); app.emit(\"board:new\", x); A.set('boardCount', 2);" } });
  for (const e of ['board:ok', 'board:new']) assert.ok(withOv.events.includes(e));
  assert.ok(withOv.states.includes('boardCount'));
  assert.ok(withOv.events.length >= plain.events.length);
  const off = skillsProvides({ enabled: [] }, { classBoard: { js: "A.emit('zzz:off', 1)" } });
  assert.ok(!off.events.includes('zzz:off'), '꺼 둔 모듈의 고침은 세지 않음');
});

test('자기 평가: 코드는 있는데 시험만 실패한 것은 "아직 안 됨"이 아니라 "확인 못 함"', () => {
  const brief = { mustHave: [{ id: 'm1', what: '가' }, { id: 'm2', what: '나' }, { id: 'm3', what: '다' }] };
  const raw = { scores: { 기능: 7, 정확성: 7, 쓰기쉬움: 7, 휴대폰: 7, 모양: 7 }, met: ['m1'], missing: ['m2', 'm1'], unsure: ['m3', 'm2'], issues: [{ target: 'main', level: 'mid', problem: '나 없음', fix: '나를 만드세요' }] };
  const r = checkReview(raw, { brief, targets: ['main'] });
  assert.ok(r.value, JSON.stringify(r));
  assert.deepEqual(r.value.met, ['m1']);
  assert.deepEqual(r.value.missing, ['m2'], 'met 에 있는 것은 missing 에서 뺌');
  assert.deepEqual(r.value.unsure, ['m3'], 'missing 에 있는 것은 unsure 에서 뺌');
  const html = qualitySummaryHtml({ brief, reviews: [{ ...r.value, avg: 7 }] });
  assert.match(html, /확인하지 못했어요[^<]*다/);
  assert.match(qualitySummaryHtml({ brief, reviews: [] }, { done: true }), /아직 AI 가 앱에서 하나씩 확인하지는 않았어요/);
});

test('계획 실행: 주석·빈칸만 다르면 "바뀌지 않음"으로 본다', () => {
  assert.ok(sameRegionCode({ html: '<p>a</p>', css: 'a{}', js: 'f(1);' }, { html: '<p>a</p>\n', css: '/* x */ a{}', js: '// 주석\nf(1);' }));
  assert.ok(!sameRegionCode({ js: 'f(1);' }, { js: 'f(2);' }));
});

test('AI 답이 선택지에 없는 단추를 가리키면 그 문장을 뺀다', () => {
  const r = danglingButtons('고쳤어요.\n아래 [💻 연결 다리 켜기] 를 누르면 됩니다. 확인해 보세요.', [{ title: '이대로 두기' }]);
  assert.deepEqual(r.labels, ['💻 연결 다리 켜기']);
  assert.doesNotMatch(r.text, /연결 다리/);
  assert.match(r.text, /고쳤어요\.\n/);
  assert.equal(danglingButtons('아래 [이대로 두기] 를 누르세요', [{ title: '이대로 두기' }]).labels.length, 0);
});

test('숨은 점검 창: 확인·입력·알림·인쇄·내려받기를 진짜로 하지 않는다', () => {
  const q = quietScript();
  assert.match(q, /window\.confirm = \(\) => true/);
  assert.match(q, /window\.alert = /);
  assert.match(q, /window\.prompt = /);
  assert.match(q, /print/);
});

test('나눠 주기: USB 앱에는 USB 이야기를, 첫 설명은 앱이 쓰는 것에 맞춰', async () => {
  const s = shareSafety('<html></html>', null, { usesSerial: true });
  assert.ok(s.warnings.some((w) => /USB 선\(시리얼\)/.test(w)));
  assert.ok(!shareSafety('<html></html>', null, {}).warnings.some((w) => /USB/.test(w)));
  // share-ui.js 는 화면 도구(ui-core)를 함께 불러오므로 창이 있는 것처럼 해 둔다
  globalThis.window ||= { addEventListener() {} };
  const { shareWhy } = await import('../public/share-ui.js');
  const plain = shareWhy({ https: false, camera: false, sensor: false, bluetooth: false, serial: false, ai: false, board: false });
  assert.match(plain, /내보낸 파일 하나/);
  assert.doesNotMatch(plain, /https 주소<\/b>로 열어야/);
  const cam = shareWhy({ https: true, camera: true, sensor: false, bluetooth: false, serial: false, ai: false, board: false });
  assert.match(cam, /카메라<\/b>는 휴대폰·태블릿에서 <b>https 주소/);
  const cls = shareWhy({ https: true, camera: true, bluetooth: false, sensor: false, serial: false, ai: false, board: true });
  assert.match(cls, /교실 모드/);
  assert.match(cls, /두 가지를 함께/);
  // 교실 모드 창·만든 앱과 같은 말: "안 돼요"가 아니라 "주변 기기 연결을 허용해야 이어져요, 묻지 않는 기기는 막혀요"
  assert.match(cls, /주변 기기\(로컬 네트워크\)에 연결.*허용/);
  assert.match(cls, /아이폰·아이패드/);
  assert.doesNotMatch(cls, /안 되거나 막힐 수 있어요|어느 쪽으로 줘도 하나가 막힐/);
  assert.match(shareWhy({ https: false, serial: true }), /USB 선\(시리얼\)/);
  // 받침에 맞는 은/는 ("AI 질문는" 이 아니라 "AI 질문은")
  assert.match(shareWhy({ ai: true }), /AI 질문은 https/);
  assert.match(shareWhy({ board: true }), /칠판에 결과 모으기는 https/);
  assert.match(shareWhy({ https: true, sensor: true }), /휴대폰 센서<\/b>는/);
});

test('쉬운 말: 계획 줄의 앞머리·코드 낱말을 걷어 낸다', () => {
  const g = stepGist('이벤트·공유 상태·저장 키 이름(app:ready 등)은 그대로 두고 다음만 고치세요: 1) 막대 그래프 튀는 값 빼지 않기 2) 표 머리글 고정');
  assert.doesNotMatch(g, /이벤트·공유 상태/);
  assert.match(g, /막대 그래프 튀는 값 빼지 않기/);
  const t = stripCodeTokens('keepOutliers: true 로 부르면 (outliers: false, tol: 1e9) 모든 값을 써요');
  assert.doesNotMatch(t, /keepOutliers|outliers:|tol:/);
  assert.match(t, /모든 값을 써요/);
});

test('대화 요약 제목은 사람이 한 말에서 (진행 줄이 아니라)', () => {
  const pr = buildDeterministicPr(2, [
    { kind: 'run', text: '🔧 칸 고치는 중…' },
    { kind: 'user', text: '💬 [🎯 표 — ] 머리글을 고정해 줘' },
    { kind: 'ai', text: '고쳤어요' },
  ]);
  assert.match(pr.title, /머리글을 고정해 줘/);
  assert.doesNotMatch(pr.title, /고치는 중/);
});

test('앱 이름에 가운뎃점(·)을 쓸 수 있고, 경로 글자는 여전히 막는다', () => {
  assert.ok(PROJECT_RE.test('세특 초안·바이트 점검기'));
  for (const bad of ['../x', 'a/b', 'a\\b', '.hidden', '']) assert.ok(!PROJECT_RE.test(bad), bad);
});

test('모듈 고치기: 선생님용 요약과 칸이 쓸 방법(use)을 따로 받는다', () => {
  const js = "(function(){ const A = window.__ideApp; if (A.lab) return; A.lab = { bars(el, o) { return o; } }; })();";
  const raw = JSON.stringify({ summary: '튀는 값을 빼지 않고 모든 값으로 평균을 낼 수 있게 했어요', use: 'app.lab.bars(el, { keepOutliers: true })', edits: [{ file: 'js', find: 'return o;', replace: 'return o.keepOutliers ? o : o;' }], unchanged: false });
  const r = checkModuleEdit(raw, { id: 'labGraph', js, css: '', guide: '' });
  assert.equal(r.use, 'app.lab.bars(el, { keepOutliers: true })');
  assert.doesNotMatch(r.summary, /keepOutliers/);
});

test('브라우저 입력 창 prompt(): 새로 쓰면 가볍게 다시 묻고, 규칙 글 세 곳에 같은 말', () => {
  assert.equal(browserPromptCalls('const n = prompt("모둠 이름");'), 1);
  assert.equal(browserPromptCalls('window.prompt("x")'), 1);
  assert.equal(browserPromptCalls('app.ai.prompt("x"); buildPrompt(1); // prompt("x")'), 0);
  assert.equal(browserPromptCalls('function prompt(m) { return m; } prompt(1);'), 0);
  const p = checkRegionOutput({ before: { js: '' }, parsed: { js: 'const n = prompt("x");' }, appJs: '' });
  assert.equal(p.length, 1);
  assert.equal(p[0].soft, true);
  assert.ok(p[0].kind.endsWith('syntax'), '방금 코드를 바탕으로 다시');
  assert.equal(checkRegionOutput({ before: { js: 'prompt(1)' }, parsed: { js: 'prompt(2)' }, appJs: '' }).length, 0, '예전부터 있던 것은 그대로');
  assert.match(SYSTEM, /prompt\(\)/);
  assert.match(REGION_RULES, /prompt\(\)/);
  assert.match(SYSTEM, /예시 자료/);
});

test('작업 기록: 이어서 만들기 끝 줄에도 [결과 보기], "바로 할게요" 뒤 칸 하나면 다시 묻지 않음', () => {
  assert.ok(isCheckLine('✓ 이어서 만들기 끝: 칸은 이미 다 있어서 자동 점검을 다시 했어요.'));
  assert.ok(isCheckLine('✅ 고친 뒤 점검: 문제 없음'));
  assert.ok(!isCheckLine('✓ "표" 칸을 고쳤어요'));
  const one = { steps: [{ region: 'a' }] };
  assert.equal(nowRunsPlan(one), true, '이미 있는 칸 하나만 고치는 계획');
  assert.match(String(planWhyLine(one, { autoRun: false, now: true })), /바로 고쳐요/);
  // 여러 칸·새 칸·지우기는 "바로 할게요" 뒤에도 계획을 먼저 보여 준다
  const two = { steps: [{ region: 'a' }, { region: 'b' }] };
  assert.equal(nowRunsPlan(two), false);
  assert.match(String(planWhyLine(two, { now: true })), /여러 칸을 함께 고쳐야 해서 먼저 계획을 보여 드려요/);
  assert.equal(nowRunsPlan({ steps: [{ region: 'a' }], newRegions: [{ id: 'n', enabled: true }] }), false);
  assert.equal(nowRunsPlan({ steps: [{ region: 'a' }], request: '표를 지워 줘' }), false);
  assert.match(String(planWhyLine({ steps: [{ region: 'a' }], request: '표를 지워 줘' }, { now: true })), /여쭤봐요/);
});

test('교실 모드: 켜 둔 채로 제작기가 꺼졌으면 다시 켤 때 알리고, 끌 시각이 지난 표시는 지운다', async () => {
  const { spawn } = await import('node:child_process');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-classcut-'));
  const mark = path.join(tmp, 'class-relay.json');
  const startedAt = Date.now() - 600000;
  await fs.writeFile(mark, JSON.stringify({ startedAt, until: Date.now() + 3600000 }), 'utf8');
  const run = async (fn) => {
    const port = await freePortPair();
    const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: process.cwd(), stdio: 'pipe', env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') } });
    try {
      const base = `http://127.0.0.1:${port}`;
      for (let i = 0; i < 150; i++) { try { if ((await fetch(`${base}/api/class-relay`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
      const api = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', origin: base }, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
      await fn(api);
    } finally { child.kill(); }
  };
  try {
    await run(async (api) => {
      const st = await api('GET', '/api/class-relay');
      assert.equal(st.running, false);
      assert.equal(st.interrupted?.startedAt, startedAt);
      assert.ok(!('code' in (st.interrupted || {})), '수업 코드는 남기지 않음');
      const after = await api('POST', '/api/class-relay', { action: 'dismiss' });
      assert.equal(after.interrupted, undefined);
      await assert.rejects(fs.access(mark), '알림을 본 뒤 표시 파일을 지움');
    });
    // 끌 시각이 이미 지난 표시: 알리지 않고 지운다 (3시간이 다 돼 저절로 꺼진 것과 같음)
    await fs.writeFile(mark, JSON.stringify({ startedAt, until: Date.now() - 1000 }), 'utf8');
    await run(async (api) => {
      assert.equal((await api('GET', '/api/class-relay')).interrupted, undefined);
      for (let i = 0; i < 20; i++) { try { await fs.access(mark); await new Promise((r) => setTimeout(r, 100)); } catch { break; } }
      await assert.rejects(fs.access(mark));
    });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
