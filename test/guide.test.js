import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  APP_KINDS, KIND_QUESTIONS, questionsFor, buildSpec, normalizeSpec, specToWorkload, suggestDesign, normalizeDesign,
  designTokens, upsertDesignCss, upsertDesignDecisions, detectVague, plainWords, checkGuideQuestions, fixPromptFor, FIX_REASONS,
  EXTRA_SCREENS, COMMON_QUESTIONS,
} from '../public/guide.js';
import { checkChatResponse, runChatHarness } from '../lib/chat-harness.js';
import { SKILLS } from '../public/skills.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('질문 모음: 종류마다 질문이 있고, 보기 id 가 겹치지 않고, 기본값은 있는 보기, 스킬 이름은 실제 스킬', () => {
  const skillIds = new Set(SKILLS.map((s) => s.id));
  for (const k of APP_KINDS) {
    assert.ok(KIND_QUESTIONS[k.id], `${k.id} 질문 없음`);
    const qs = questionsFor(k.id);
    assert.equal(new Set(qs.map((q) => q.id)).size, qs.length, `${k.id} 질문 id 겹침`);
    for (const q of qs) {
      const ids = q.options.map((o) => o.id);
      assert.equal(new Set(ids).size, ids.length, `${k.id}/${q.id} 보기 id 겹침`);
      assert.ok(q.default.every((d) => ids.includes(d)), `${k.id}/${q.id} 기본값`);
      assert.ok(q.options.every((o) => o.label.length <= 18), `${k.id}/${q.id} 보기가 너무 김`);
      for (const o of q.options) for (const s of o.skills || []) assert.ok(skillIds.has(s), `없는 스킬 ${s}`);
      // 보기가 따로 더하는 화면(screenAdd, 예: 선생님 수업 화면)에 기능을 넣어도 된다
      for (const o of q.options) if (o.screen) assert.ok(k.screens.some((s) => s.id === o.screen) || EXTRA_SCREENS[o.screenAdd]?.id === o.screen, `${k.id}/${q.id}/${o.id} 없는 화면 ${o.screen}`);
    }
  }
});

test('요청서: 답하지 않으면 추천값, 고른 보기는 화면에 기능으로 들어가고 스킬·알아 둘 점이 모인다', () => {
  const s = buildSpec({ kind: 'attendance', answers: { roster: ['paste'], views: ['month', 'print'], save: ['sheets'], device: ['phone'] } });
  const all = s.screens.flatMap((sc) => sc.items.map((i) => `${sc.id}:${i.text}`));
  assert.ok(all.some((t) => t.startsWith('today:학생마다 누르는 출결 버튼: 출석·지각·조퇴·결석')), '여러 개 고른 보기를 기능 하나로');
  assert.ok(all.includes('roster:이름 목록을 붙여넣어 한 번에 넣기'));
  assert.ok(all.includes('summary:출결 표 인쇄하기'));
  assert.deepEqual(s.skills.sort(), ['backup', 'print', 'roster', 'sheets']);
  assert.ok(s.notes.some((n) => /휴대폰/.test(n)));
  assert.equal(s.design.nav, 'bottom', '휴대폰만 고르면 아래 탭');
  const w = specToWorkload(s);
  assert.match(w, /화면 3개/);
  assert.match(w, /1\. 오늘 출결 — 쓰는 기기: 📱 휴대폰\n {3}- /, '화면마다 쓰는 기기(휴대폰만 골랐으면 휴대폰)');
  assert.match(w, /분위기 "차분한 파랑"/);
  assert.match(w, /아래쪽에 고정된 탭 막대/);
});

test('요청서: AI 가 준 화면을 쓰고, 정리(normalize)해도 내용이 그대로', () => {
  const s = buildSpec({ kind: 'custom', oneLiner: '실험 기록', screens: [{ id: 'a', title: '가', items: ['하나'] }], questions: [], purpose: '실험' });
  assert.equal(s.screens[0].title, '가');
  assert.equal(s.purpose, '실험');
  const n = normalizeSpec(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(n.screens[0].items.map((i) => i.text), s.screens[0].items.map((i) => i.text));
  assert.equal(normalizeSpec({ design: { mood: '없는 것' } }).design.mood, 'calm');
  assert.equal(normalizeSpec({ skills: ['backup', '<script>'] }).skills.join(), 'backup');
});

// 2026-12-22 진짜 AI 검증: 기능 고르기 카드의 설명이 70자에서, AI 에게 주는 기능 목록이 80자에서 낱말 가운데서 끊겼고,
// 요청서 "알아 둘 점"(사람도 읽는 글)에 "버튼 높이 44px 이상" 같은 코딩 말이 있었다
test('쉬운 글: 기능 설명은 낱말 가운데서 끊기지 않고, 요청서 "알아 둘 점"에 px 같은 코딩 말이 없다', async () => {
  const { firstSentence } = await import('../public/clip-text.js');
  assert.equal(firstSentence('짧은 글입니다. 둘째 문장.'), '짧은 글입니다.');
  assert.equal(firstSentence('실험용 0.01초 초시계와 횟수 세기가 들어 있습니다. 다음 문장.'), '실험용 0.01초 초시계와 횟수 세기가 들어 있습니다.', '소수점에서 끊지 않는다');
  assert.equal(firstSentence(''), '');
  assert.equal(firstSentence(null), '');
  for (const k of SKILLS) {
    const first = String(k.desc || '').split(/(?<=[.。])\s|(?<=니다\.)/)[0];
    const short = firstSentence(k.desc, 70);
    assert.ok(short.length <= 71, `${k.id}: ${short.length}자`);
    if (first.length <= 70) { assert.equal(short, first, k.id); continue; }
    assert.ok(short.endsWith('…'), `${k.id}: 줄였으면 말줄임표가 붙는다 — ${short}`);
    const body = short.slice(0, -1);
    assert.ok(first.startsWith(body), k.id);
    assert.match(first.slice(body.length), /^[\s·/,;]/, `${k.id}: 낱말 사이에서 끊는다 — "${short}"`);
    assert.doesNotMatch(body, /[\s·/,;]$/, `${k.id}: 말줄임표 앞에 쉼표·빈칸이 남지 않는다`);
    // AI 에게 주는 기능 목록(160자)에는 첫 문장이 온전히 들어간다
    assert.equal(firstSentence(k.desc, 160), first, `${k.id}: 첫 문장 ${first.length}자`);
  }
  // 요청서 "알아 둘 점"에 들어가는 보기 글: 사람도 읽으므로 px 같은 말을 쓰지 않는다
  for (const q of [...COMMON_QUESTIONS, ...Object.values(KIND_QUESTIONS).flat()]) {
    for (const o of q.options || []) assert.doesNotMatch(String(o.text || ''), /\d\s*px\b/i, `${q.id}/${o.id}: ${o.text}`);
  }
});

test('디자인: 칠판·학생이면 큰 글씨, 공통 CSS 블록은 한 번만 들어가고 다시 고르면 바뀐다', () => {
  assert.equal(suggestDesign({ device: ['tv'] }, 'poll').size, 'big');
  assert.equal(normalizeDesign({}).mood, 'calm');
  assert.equal(designTokens({ size: 'huge' })['--font-size'], '22px');
  const base = ':root { --primary: #000; }\nbody { margin: 0; }\n';
  const a = upsertDesignCss(base, { mood: 'warm' });
  assert.ok(a.indexOf('--primary: #000') < a.indexOf('@guide-design:start'), '테마 변수보다 뒤에 있어야 이긴다');
  const b = upsertDesignCss(a, { mood: 'night' });
  assert.equal(b.match(/@guide-design:start/g).length, 1);
  assert.match(b, /--primary: #7c9cff/);
  assert.match(b, /color-scheme: dark/);
  const d1 = upsertDesignDecisions('- 버튼은 둥글게\n', { nav: 'side' });
  const d2 = upsertDesignDecisions(d1, { nav: 'bottom' });
  assert.match(d2, /버튼은 둥글게/);
  assert.equal(d2.match(/\[디자인 길잡이\]/g).length, 4);
  assert.match(d2, /아래쪽에 고정된 탭/);
  assert.doesNotMatch(d2, /왼쪽 세로 메뉴/);
});

test('막연한 요청: 모양·고장·짧은 말은 고르기, 구체적인 말은 그대로', () => {
  assert.equal(detectVague('좀 더 예쁘게 해 줘')?.kind, 'look');
  assert.equal(detectVague('안 돼요')?.kind, 'broken');
  assert.equal(detectVague('고쳐줘')?.kind, 'general');
  assert.equal(detectVague('알아서 해줘')?.kind, 'general');
  assert.equal(detectVague('출석 버튼을 초록색으로 바꿔 줘'), null);
  assert.equal(detectVague('제목을 예쁘게 해 줘'), null, '대상이 있으면 그대로');
  assert.equal(detectVague('합계 칸에 평균도 같이 보여 줘'), null);
  const look = detectVague('예쁘게');
  assert.ok(look.options.some((o) => o.action === 'design'));
  assert.ok(look.options.every((o) => o.prompt || o.action));
});

test('쉬운 말: 처음 나온 어려운 말에 쉬운 말을 붙이고, 코드와 이미 풀린 말은 그대로', () => {
  const r = plainWords('localStorage 에 저장하고 DOM 을 다시 그립니다. localStorage 는 지워지지 않아요. `localStorage.clear()`');
  assert.match(r.text, /^이 기기\(브라우저\) 저장 공간\(localStorage\) 에/);
  assert.equal(r.text.match(/저장 공간\(/g).length, 1);
  assert.match(r.text, /`localStorage\.clear\(\)`$/);
  assert.match(r.text, /화면 요소\(DOM\)/);
  assert.equal(plainWords('이 기기(브라우저) 저장 공간(localStorage)').count, 0);
});

test('AI 질문 검사: 코딩 용어는 다시 묻기, 보기 하나뿐인 질문은 빼고, 고칠 수 있는 건 고친다', () => {
  const r = checkGuideQuestions({
    title: '앱', screens: [{ id: 'Main Screen', title: '메인', items: ['하나'] }],
    questions: [
      { id: 'q', q: '무엇을?', type: 'many', options: [{ id: 'a', label: 'JSON 내보내기' }, { id: 'b', label: '표', screen: 'main-screen' }, { id: 'b', label: '표' }], default: ['zz'] },
      { id: 'who', q: '하나뿐', options: [{ id: 'x', label: '하나' }] },
    ],
  });
  assert.equal(r.value.questions.length, 1);
  assert.equal(r.value.questions[0].default[0], 'a', '없는 기본값 → 첫 보기');
  assert.equal(r.value.questions[0].options[1].screen, 'main-screen');
  assert.ok(r.repair.some((p) => /코딩 용어/.test(p)));
  assert.equal(checkGuideQuestions('글').repair.length, 1);
  assert.ok(checkGuideQuestions({ questions: [] }).repair.some((p) => /questions/.test(p)));
});

test('고치기 지시: 이유마다 다른 지시, 덧붙인 말 포함', () => {
  assert.equal(new Set(FIX_REASONS.map((r) => fixPromptFor('합계', r.id))).size, FIX_REASONS.length);
  // 사용자가 적은 말이 먼저, 고른 이유는 참고로 뒤에 (2026-12-15 앱 5개 시뮬)
  assert.match(fixPromptFor('합계', 'dead', '맨 아래 버튼'), /합계[\s\S]*맨 아래 버튼[\s\S]*반응이 없어요[\s\S]*다른 기능은 그대로/);
});

test('채팅 하네스: 선택지 없이 되묻으면 다시 묻고, 그래도 없으면 기본 선택지 · 어려운 말은 쉬운 말로', async () => {
  const r = checkChatResponse(JSON.stringify({ replyType: 'clarify', answer: '어떻게 할까요?' }), {});
  assert.ok(r.repair.some((p) => /options/.test(p)));
  const plain = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: 'localStorage 에 저장돼요' }), {});
  assert.match(plain.reply.answer, /저장 공간\(localStorage\)/);
  assert.equal(plain.checks.find((c) => c.id === 'plain').status, 'fixed');
  const off = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: 'localStorage' }), { harness: { plainWords: false } });
  assert.equal(off.reply.answer, 'localStorage');
  let n = 0;
  const out = await runChatHarness({ question: '예쁘게', ctx: {}, call: async () => { n++; return JSON.stringify({ replyType: 'clarify', answer: '어느 쪽?' }); } });
  assert.equal(n, 2, '한 번 다시 물음');
  assert.equal(out.options.length, 2);
  assert.ok(out.checks.some((c) => c.id === 'options-fallback'));
});

async function startServer(env) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-guide-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json'), ...env },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 200) { child.kill(); throw new Error('서버가 켜지지 않았습니다'); } // 끝내 안 뜨면 끄고 실패 (안 끄면 전체 시험이 멈춤)
    await new Promise((r) => setTimeout(r, 150));
  }
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  return { api, tmp, base, stop: () => child.kill() };
}

test('서버: AI 없으면 질문 모음, AI 질문은 하네스로 검사·다시 묻기, 요청서 적용은 요구사항·디자인·스킬을 넣는다', async () => {
  const ai = await startGuideMockAi();
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  try {
    const st0 = await srv.api('GET', '/api/guide');
    assert.equal(st0.aiReady, false);
    const bank = await srv.api('POST', '/api/guide/questions', { kind: 'record', oneLiner: '실험 결과 기록' });
    assert.equal(bank.source, 'bank');
    assert.match(bank.note, /AI/);

    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    const q = await srv.api('POST', '/api/guide/questions', { kind: 'custom', oneLiner: '모둠별 실험 결과를 적고 그래프로 비교' });
    assert.equal(q.source, 'ai');
    assert.equal(q.attempts, 2, '코딩 용어가 있어 한 번 다시 물음');
    assert.equal(q.title, '실험 기록장');
    assert.deepEqual(q.questions.map((x) => x.id), ['chart', 'unit', 'who', 'device', 'save'], 'AI 질문(보기 하나뿐인 것 뺌) + 공통 질문');
    assert.equal(q.screens.length, 2);
    // 정해 둔 종류 + 덧붙인 말: 질문 모음 + AI 질문 2개까지
    const q2 = await srv.api('POST', '/api/guide/questions', { kind: 'quiz', oneLiner: '과학 퀴즈' });
    assert.deepEqual(q2.questions.map((x) => x.id).slice(0, 3), ['types', 'after', 'author']);
    assert.ok(q2.questions.length <= questionsFor('quiz').length + 2);

    const spec = buildSpec({ kind: 'custom', oneLiner: '실험', answers: { chart: ['bar', 'table'], save: ['local'] }, questions: q.questions, screens: q.screens, title: q.title, design: { mood: 'fresh', size: 'big', nav: 'bottom' } });
    const r = await srv.api('POST', '/api/guide/apply', { spec });
    assert.match(r.workload, /앱 이름: 실험 기록장/);
    assert.match(r.workload, /모둠별 평균 막대그래프/);
    assert.deepEqual(r.skillsAdded, ['backup']);
    const wf = await srv.api('GET', '/api/workflow');
    assert.equal(wf.workload, r.workload);
    const css = (await srv.api('GET', '/api/shared/css')).text;
    assert.match(css, /--primary: #0f9d6b/);
    assert.match(css, /--font-size: 18px/);
    const p = await srv.api('GET', '/api/project');
    assert.match(p.decisions, /\[디자인 길잡이\][\s\S]*아래쪽에 고정된 탭/);
    assert.equal((await srv.api('GET', '/api/layout')).name, '실험 기록장');
    assert.equal((await srv.api('GET', '/api/chat/harness')).harness.tone, 'easy', '처음 쓰는 사람: 쉬운 말 말투');
    const g = await srv.api('GET', '/api/guide');
    assert.equal(g.spec.title, '실험 기록장');

    // 디자인만 바꾸기: 요구사항은 그대로, CSS 만 바뀜
    await srv.api('POST', '/api/guide/apply', { spec: { ...spec, design: { mood: 'night' } }, designOnly: true });
    assert.equal((await srv.api('GET', '/api/workflow')).workload, r.workload);
    const css2 = (await srv.api('GET', '/api/shared/css')).text;
    assert.match(css2, /--primary: #7c9cff/);
    assert.equal(css2.match(/@guide-design:start/g).length, 1);
    assert.deepEqual(ai.calls.filter((c) => c === 'guide').length, 3);
  } finally {
    srv.stop();
    ai.server.close();
  }
});

test('넣을 기능 추천: 종류·답·적은 말, 요청서에 화면에 보이는 모듈 줄을 넣고 빼기', async () => {
  const { recommendModules, applyModulesToSpec } = await import('../public/guide.js');
  const { recommendSkills } = await import('../public/skills.js');
  // 보기로 고르는 기능(⏱ 타이머·💬 AI)은 그 보기를 골랐을 때만 (고르지 않은 QR 이 추천에 들던 것 — 2026-12-15 앱 5개 시뮬)
  assert.deepEqual(recommendModules({ kind: 'quiz' }), ['backup']);
  assert.deepEqual(recommendModules({ kind: 'quiz', answers: { after: ['timer'], author: ['ai'] } }).sort(), ['aiChat', 'backup', 'timer']);
  assert.ok(!recommendModules({ kind: 'classtools', answers: { tools: ['timer', 'groups'] } }).includes('qr'), '고르지 않은 QR');
  assert.ok(recommendModules({ kind: 'classtools', answers: { tools: ['qr'] } }).includes('qr'));
  const r = recommendModules({ kind: 'record', kw: recommendSkills('아두이노 센서 값을 블루투스로 받아 기록') });
  assert.ok(r.includes('bluetooth'), r.join());
  const s = buildSpec({ kind: 'quiz', answers: { after: ['timer'] } });
  applyModulesToSpec(s, ['timer', 'aiChat']);
  const items = () => s.screens.flatMap((sc) => sc.items.map((i) => i.text));
  assert.ok(items().includes('💬 AI 에게 물어보는 채팅 창'));
  assert.ok(!items().includes('⏱ 큰 숫자 타이머'), '타이머 기능 줄이 이미 있으면 더하지 않음');
  applyModulesToSpec(s, ['aiChat']);
  assert.ok(!items().some((t) => /시간 제한/.test(t)), '뺀 모듈의 기능 줄도 뺌');
  assert.deepEqual(normalizeSpec(s).skills, ['aiChat']);
});

test('모듈 고치기 하네스: 찾을 글이 없으면 다시 묻고, 사용법·가드·바깥 주소·문법을 지킨다', async () => {
  const { checkModuleEdit, runModuleEdit, promisedApi } = await import('../lib/module-edit.js');
  const vm = await import('node:vm');
  const syntaxCheck = (js) => { try { new vm.Script(js); return null; } catch (e) { return e.message; } };
  const js = "(() => {\n  const A = window.__ideApp;\n  if (A.timer) return;\n  const make = () => 1;\n  A.timer = { mount() { return make(); }, create() {} };\n})();";
  const guide = 'app.timer.mount(...) app.timer.create(...)';
  assert.deepEqual(promisedApi('timer', guide), ['mount', 'create']);
  const ok = checkModuleEdit(JSON.stringify({ summary: 's', edits: [{ file: 'js', find: 'const make = () => 1;', replace: 'const make = () => 2;' }, { file: 'css', find: '', replace: '.x{}' }] }), { id: 'timer', js, css: '', guide, syntaxCheck });
  assert.equal(ok.ok, true);
  assert.match(ok.js, /=> 2/);
  assert.equal(ok.css.trim(), '.x{}');
  const cases = [
    [{ find: '없는 글', replace: 'x' }, 'apply'],
    [{ find: 'if (A.timer) return;', replace: '' }, 'guard'],
    [{ find: 'create() {}', replace: 'make2() {}' }, 'api'],
    [{ find: 'const make = () => 1;', replace: "const make = () => fetch('https://evil.example.com/x');" }, 'network'],
    [{ find: 'const make = () => 1;', replace: 'const make = () => {;' }, 'syntax'],
  ];
  for (const [e, id] of cases) {
    const r = checkModuleEdit(JSON.stringify({ edits: [{ file: 'js', ...e }] }), { id: 'timer', js, css: '', guide, syntaxCheck });
    assert.equal(r.ok, false, id);
    assert.equal(r.checks.find((c) => c.id === id)?.status, 'fail', id);
  }
  let n = 0;
  const out = await runModuleEdit({ id: 'timer', title: '⏱', request: '2로', js, css: '', guide, syntaxCheck, call: async () => (++n === 1 ? '그냥 글' : JSON.stringify({ edits: [{ file: 'js', find: 'const make = () => 1;', replace: 'const make = () => 2;' }] })) });
  assert.equal(out.ok, true);
  assert.equal(out.attempts, 2);
  // 고칠 곳이 없다는 답(unchanged + 까닭)은 통과, 까닭 없이 빈 목록이면 다시 묻기 (2026-12-15)
  const same = checkModuleEdit(JSON.stringify({ summary: '숫자 크기는 이미 큰 글씨예요. 칸 쪽에서 고칠 일이에요', edits: [], unchanged: true }), { id: 'timer', js, css: '', guide, syntaxCheck });
  assert.equal(same.ok, true); assert.equal(same.unchanged, true); assert.equal(same.js, js);
  const empty = checkModuleEdit(JSON.stringify({ summary: '', edits: [] }), { id: 'timer', js, css: '', guide, syntaxCheck });
  assert.equal(empty.ok, false); assert.match(empty.repair.join(' '), /unchanged/);
});

test('채팅 하네스: 모듈 켜기는 바로, 끄기는 확인, 모르는 모듈은 빼고, 모듈 고치기 실행은 켠 모듈만', () => {
  const mods = { knownModules: ['timer', 'bluetooth', 'aiChat'], moduleUse: { bluetooth: ['sensor'] }, moduleTitles: { bluetooth: '📶 블루투스' }, modulesOn: ['bluetooth', 'aiChat'] };
  const on = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: '켰어요', modules: [{ id: 'timer', on: true }, { id: 'nope', on: true }] }), mods);
  assert.deepEqual(on.reply.modules, [{ id: 'timer', on: true }]);
  const off = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: '뺄게요', modules: [{ id: 'bluetooth', on: false }] }), mods);
  assert.deepEqual(off.reply.modules, []);
  assert.equal(off.reply.options[0].action, 'module');
  assert.deepEqual(off.reply.options[0].module, { id: 'bluetooth', on: false });
  // 끄면서 쓰던 칸도 함께 정리한다 (끄기만 하면 칸에 app.ble.mount 가 남아 오류)
  assert.deepEqual(off.reply.options[0].targets, ['sensor']);
  assert.match(off.reply.options[0].prompt, /app\.ble/);
  assert.match(off.reply.options[0].desc, /1곳/);
  // 끄면서 칸을 고치는 지시에 '모두 없애라'가 있어도 경고를 두 번 띄우지 않는다
  const off2 = checkChatResponse(JSON.stringify({ replyType: 'execute', answer: '뺄게요', executeAction: 'edit', executePrompt: '타이머와 관련된 것을 모두 없애라', targets: ['sensor'], modules: [{ id: 'bluetooth', on: false }] }), { ...mods, regionIds: ['sensor'] });
  assert.doesNotMatch(off2.reply.answer, /되돌리기 어려운 일/);
  assert.equal(off2.reply.options[0].prompt, '타이머와 관련된 것을 모두 없애라');
  assert.equal(off2.reply.options.filter((o) => o.prompt === '타이머와 관련된 것을 모두 없애라').length, 1);
  const q = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: '켜기', modules: [{ id: 'timer', on: true }] }), { ...mods, allowExecute: false });
  assert.deepEqual(q.reply.modules, []);
  assert.equal(q.reply.options[0].module.id, 'timer');
  const ex = checkChatResponse(JSON.stringify({ replyType: 'execute', answer: '고칠게요', executeAction: 'module', executePrompt: '테두리 초록', targets: ['aiChat'] }), mods);
  assert.equal(ex.reply.replyType, 'execute');
  assert.equal(ex.reply.executeAction, 'module');
  const bad = checkChatResponse(JSON.stringify({ replyType: 'execute', answer: '고칠게요', executeAction: 'module', executePrompt: 'x', targets: ['timer'] }), mods);
  assert.equal(bad.reply.replyType, 'clarify', '꺼 둔 모듈은 고치지 않음');
});

test('서버: 제작기 AI 대화가 모듈을 켜고 끄고, 모듈 자체를 이 프로젝트용으로 고치고(미리보기에 반영), 되돌린다', async () => {
  const ai = await startGuideMockAi();
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    await srv.api('PUT', '/api/skills', { enabled: ['aiChat', 'bluetooth'] });
    const mods = (await srv.api('GET', '/api/modules')).modules;
    assert.ok(mods.find((m) => m.id === 'aiChat').on);
    const t = await srv.api('POST', '/api/chat/ask', { question: '타이머 넣어 줘', allowExecute: true });
    assert.deepEqual(t.modules, [{ id: 'timer', on: true }]);
    const off = await srv.api('POST', '/api/chat/ask', { question: '블루투스 빼 줘', allowExecute: true });
    assert.deepEqual(off.modules, []);
    assert.equal(off.options[0].module.id, 'bluetooth');
    const ex = await srv.api('POST', '/api/chat/ask', { question: 'AI 채팅 창 테두리를 초록색으로 바꿔 줘', allowExecute: true });
    assert.equal(ex.executeAction, 'module');
    assert.deepEqual(ex.targets, ['aiChat']);
    // 화면이 지난 대화를 보내지 않아도(새로 고침·대화 기록 요약 뒤) 서버가 보관한 최근 대화가 AI 에게 간다
    const lastChat = ai.prompts.filter((x) => x.kind === 'chat').pop();
    assert.match(lastChat.user, /최근 대화/);
    assert.match(lastChat.user, /타이머 넣어 줘/);
    assert.match(lastChat.user, /블루투스 빼 줘/);
    // 제작기가 모듈을 고친다: 첫 답은 찾을 글이 없어 다시 묻고, 두 번째로 저장
    const ed = await srv.api('POST', '/api/modules/aiChat/edit', { request: ex.executePrompt });
    assert.equal(ed.attempts, 2);
    assert.match(ed.summary, /초록/);
    const html = await (await fetch(`${srv.base}/preview`)).text();
    assert.match(html, /border: 3px solid #0f9d6b/);
    assert.match(html, /이 프로젝트용으로 고침/);
    assert.ok((await srv.api('GET', '/api/modules')).modules.find((m) => m.id === 'aiChat').customized);
    await assert.rejects(srv.api('POST', '/api/modules/timer/edit', { request: 'x' }), /꺼져/);
    await srv.api('DELETE', '/api/modules/aiChat/override');
    const html2 = await (await fetch(`${srv.base}/preview`)).text();
    assert.doesNotMatch(html2, /이 프로젝트용으로 고침/);
    assert.match(html2, /border: 1px solid #dfe3ea/);
  } finally {
    srv.stop();
    ai.server.close();
  }
});

test('서버: 🗺 기능 지도 — 코드에서 이어짐을 읽고, 대화·영역 AI 에게 주고, 고친 곳과 이어진 곳만 다시 점검', async () => {
  const ai = await startGuideMockAi();
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    const cur = await srv.api('GET', '/api/layout');
    await srv.api('PUT', '/api/layout', {
      ...cur,
      screens: [
        { id: 'today', title: '오늘 출결', grid: cur.grid, regions: [{ id: 'check', title: '오늘 출결 체크', x: 0, y: 0, w: 12, h: 6 }, { id: 'clock', title: '수업 타이머', x: 0, y: 6, w: 12, h: 6 }] },
        { id: 'sum', title: '모아 보기', grid: cur.grid, regions: [{ id: 'table', title: '월별 출결표', x: 0, y: 0, w: 12, h: 12 }] },
      ],
      regions: [],
    });
    await srv.api('PUT', '/api/regions/check', { html: '<div><h2>오늘 출결</h2><ul id="att-list"></ul><button id="save">저장</button></div>', js: "app.store.set('attendance', []);\napp.emit('att:changed', []);" });
    await srv.api('PUT', '/api/regions/clock', { html: '<div id="timer"></div>', js: "app.timer.mount('#timer', { seconds: 60 });" });
    await srv.api('PUT', '/api/regions/table', { html: '<table id="month"></table>', js: "app.on('att:changed', () => {});\napp.store.get('attendance', []);" });
    await srv.api('PUT', '/api/skills', { enabled: ['backup', 'timer'] });

    const map = await srv.api('GET', '/api/feature-map');
    assert.deepEqual(map.screens.map((s) => s.regions), [['check', 'clock'], ['table']]);
    assert.ok(map.edges.some((e) => e.from === 'check' && e.to === 'table' && e.kind === 'event'));
    assert.ok(map.edges.some((e) => e.from === 'check' && e.to === 'table' && e.kind === 'store' && e.name === 'attendance'));
    assert.ok(map.regions.check.blocks.some((b) => b.fid), '작은 기능에 끌어 옮길 ID 가 붙음');
    assert.deepEqual(map.modules.find((m) => m.id === 'timer').usedIn, ['clock']);
    const rel = await srv.api('POST', '/api/feature-map/related', { regions: ['check'] });
    assert.deepEqual(rel.regions.sort(), ['check', 'table']);
    assert.equal(rel.total, 3);

    // 대화: 지도에서 누른 곳이 프롬프트에 가고, 실행 대상이 비면 그 곳으로
    const r = await srv.api('POST', '/api/chat/ask', { question: '버튼 크게 해 줘', allowExecute: true, focus: { regions: ['check'] } });
    assert.equal(r.replyType, 'execute');
    assert.deepEqual(r.targets, ['check']);
    const chatPrompt = ai.prompts.filter((p) => p.kind === 'chat').at(-1).user;
    assert.match(chatPrompt, /기능 지도에서 누른 곳: 영역 check/);
    assert.match(chatPrompt, /🗺 기능 지도/);

    // 고친 곳만 주면 이어진 곳까지 넓혀 그곳만 점검
    const vr = await srv.api('POST', '/api/verify', { runBrowser: false, focus: { regions: ['clock'] } });
    assert.deepEqual(vr.focus.regions, ['clock']);
    assert.equal(vr.focus.total, 3);
    const vr2 = await srv.api('POST', '/api/verify', { runBrowser: false, focus: { modules: ['backup'] } });
    assert.deepEqual(vr2.focus.regions.sort(), ['check', 'table']);
    // 영역 AI: 이 영역과 이어진 곳(약속)을 받는다
    const gen = await fetch(`${srv.base}/api/regions/table/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: '표 머리줄 색을 바꿔 줘' }) });
    await gen.text();
    const regionPrompt = ai.prompts.filter((p) => p.kind === 'region').at(-1).user;
    assert.match(regionPrompt, /기능 지도: 이 영역과 이어진 곳/);
    assert.match(regionPrompt, /이벤트 "att:changed"/);
    // 대화가 고칠 칸을 둘 정했고 모양만 고치는 일이면 계획 AI 를 다시 부르지 않고 칸마다 같은 지시 (동작을 바꾸면 계획 AI)
    const plansBefore = ai.calls.filter((k) => k === 'plan').length;
    const dp = await srv.api('POST', '/api/project/plan', { request: '버튼 글자가 흐려서 안 보여요. 진하게 해 주세요', focus: { regions: ['check', 'table'] }, direct: true });
    assert.equal(dp.direct, true);
    assert.deepEqual(dp.steps.map((st) => st.target), ['check', 'table']);
    assert.match(dp.steps[1].prompt, /이 칸\(월별 출결표\)에 해당하는 부분만/);
    assert.equal(ai.calls.filter((k) => k === 'plan').length, plansBefore, '계획 AI 를 부르지 않음');

  } finally {
    srv.stop();
    ai.server.close();
  }
});

test('서버: 영역 요청 기록 — 저장되지 않은 요청(연결 끊김)은 다음 요청에 "이미 반영됨"으로 가지 않는다', async () => {
  let dropping = true; // 처음 요청은 AI 연결이 끊겨 저장되지 않게
  const ai = await startGuideMockAi({ hook: (kind) => (kind === 'region' && dropping ? 'drop' : null) });
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    const cur = await srv.api('GET', '/api/layout');
    await srv.api('PUT', '/api/layout', { ...cur, screens: undefined, regions: [{ id: 'table', title: '월별 출결표', x: 0, y: 0, w: 12, h: 12 }] });
    await srv.api('PUT', '/api/regions/table', { html: '<section class="card"><h2>월별 출결표</h2></section>', js: '' });
    const gen = async (request) => (await fetch(`${srv.base}/api/regions/table/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request }) })).text();
    const lastRegionPrompt = () => ai.prompts.filter((p) => p.kind === 'region').at(-1).user;

    assert.match(await gen('첫 요청: 머리줄을 파랗게'), /"type":"error"/);
    dropping = false;
    assert.match(await gen('둘째 요청: 글씨를 크게'), /"type":"done"/);
    assert.doesNotMatch(lastRegionPrompt(), /첫 요청/, '저장되지 않은 요청은 반영된 요청 목록에 없음');
    await gen('셋째 요청: 줄무늬를 넣어');
    const p3 = lastRegionPrompt();
    assert.match(p3, /이 영역에 대한 최근 요청[^\n]*\n- \[[^\]]+\] 둘째 요청/);
    assert.doesNotMatch(p3, /첫 요청/);

    // 검토 대기로 만든 요청은 적용할 때에야 기록된다 (버리면 기록 안 됨)
    await gen2('넷째 요청: 버리기', true);
    await srv.api('POST', '/api/regions/table/pending/discard', {});
    await gen2('다섯째 요청: 적용하기', true);
    await srv.api('POST', '/api/regions/table/pending/apply', {});
    await gen('여섯째 요청: 마무리');
    const p6 = lastRegionPrompt();
    assert.doesNotMatch(p6, /넷째 요청/);
    assert.match(p6, /다섯째 요청/);

    async function gen2(request, review) {
      return (await fetch(`${srv.base}/api/regions/table/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request, review }) })).text();
    }
  } finally {
    srv.stop();
    ai.server.close();
  }
});

test('검증: AI 시나리오 테스트는 테스트마다 깨끗한 저장 공간에서 앱을 새로 열어 돌린다 (서로 자료를 섞지 않음)', async () => {
  const srv = await startServer();
  try {
    const cur = await srv.api('GET', '/api/layout');
    await srv.api('PUT', '/api/layout', { ...cur, regions: [{ id: 'counter', title: '세기', x: 0, y: 0, w: 12, h: 4 }] });
    await srv.api('PUT', '/api/regions/counter', {
      html: '<div><button id="add">하나 더</button> <b id="n">0</b></div>',
      js: "const el = document.getElementById('n');\nlet n = Number(localStorage.getItem('cnt') || 0);\nel.textContent = String(n);\ndocument.getElementById('add').addEventListener('click', () => { n += 1; localStorage.setItem('cnt', String(n)); el.textContent = String(n); });",
    });
    const t = (name) => ({ name, steps: [{ action: 'click', selector: '#add' }, { action: 'expectText', selector: '#n', value: '1' }] });
    await srv.api('PUT', '/api/tests', { tests: [t('처음 누르면 1'), t('다시 처음 누르면 1'), t('또 처음 누르면 1')] });
    const r = await srv.api('POST', '/api/verify', { runBrowser: true });
    if (!r.browser) { console.log('# 브라우저 없음: 건너뜀'); return; }
    const results = r.browser.testResults;
    assert.equal(results.length, 3);
    assert.deepEqual(results.map((x) => x.ok), [true, true, true], JSON.stringify(results.map((x) => x.steps.at(-1)?.msg)));
    assert.ok(results.every((x) => x.isolated));
  } finally {
    srv.stop();
  }
});
