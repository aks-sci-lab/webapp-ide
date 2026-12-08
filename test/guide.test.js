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
} from '../public/guide.js';
import { checkChatResponse, runChatHarness } from '../lib/chat-harness.js';
import { SKILLS } from '../public/skills.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';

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
      for (const o of q.options) if (o.screen) assert.ok(k.screens.some((s) => s.id === o.screen), `${k.id}/${q.id}/${o.id} 없는 화면 ${o.screen}`);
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
  assert.match(w, /1\. 오늘 출결\n {3}- /);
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
  assert.match(fixPromptFor('합계', 'dead', '맨 아래 버튼'), /합계[\s\S]*반응이 없습니다[\s\S]*맨 아래 버튼[\s\S]*다른 기능은 그대로/);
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
  const port = 6100 + Math.floor(Math.random() * 400);
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json'), ...env },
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
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  return { api, tmp, stop: () => child.kill() };
}

test('서버: AI 없으면 질문 모음, AI 질문은 하네스로 검사·다시 묻기, 요청서 적용은 요구사항·디자인·스킬을 넣는다', async () => {
  const ai = await startGuideMockAi();
  const srv = await startServer();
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
