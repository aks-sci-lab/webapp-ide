// 💬 대화창 AI 가 칸 코드를 보고 "보여 줘"에 코드를 보여 줄 수 있는지
// (앱 5개 시뮬 2026-12-18 단점 4: "정답률 계산 부분을 보여 줘"에 코드는 나오지 않고 바로 고치기 계획으로 넘어갔고,
//  이미 맞는 곳을 고치겠다고 했음. 살펴보니 고른 칸의 코드를 읽어 놓고도 대화 자료에 싣지 않고 있었음)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { chatTerms, excerptAround, pickChatCode, asksForCode } from '../lib/chat-code.js';
import { buildChatPrompt, buildSystem, clipAnswer, checkChatResponse } from '../lib/chat-harness.js';
import { aiTextHtml } from '../public/chatflow.js';
import { freePortPair } from './fixtures/free-port.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const filler = (n, tag) => Array.from({ length: n }, (_, i) => `const ${tag}${i} = ${i}; // 채움 줄`).join('\n');
const RATE = `// 정답률 계산: 그 라운드에 답한 사람 수로 나눈다\nfunction rate(round) {\n  const answered = round.answers.length;\n  return answered ? round.correct / answered : 0;\n}`;
const statsJs = `${filler(200, 'a')}\n${RATE}\n${filler(200, 'b')}`; // 계산은 5,000자 뒤에 있다
const regions = [
  { id: 'quiz-board', title: '문제판', summary: '문제를 보여 줌', screen: 'main', html: '<div id="q"></div>', css: '.q { color: red; }', js: filler(40, 'q') },
  { id: 'quiz-stats', title: '결과 통계', summary: '정답률 그래프', screen: 'teacher', html: '<canvas id="chart"></canvas>', css: '', js: statsJs },
  { id: 'not-built', title: '빈 칸', summary: '', screen: 'main', html: '', css: '', js: '' },
];

test('질문 낱말: 조사는 떼고, 어느 칸인지 알려 주지 않는 말(보여·코드·함수)은 뺀다', () => {
  assert.deepEqual(chatTerms('정답률 계산 부분을 보여 줘'), ['정답률', '계산']);
  assert.deepEqual(chatTerms('calcRate 함수는 어디 있어?'), ['calcrate']);
  assert.deepEqual(chatTerms('지도 속도 결과'), ['지도', '속도', '결과'], '조사처럼 끝나는 낱말을 한 글자로 만들지 않음');
  assert.equal(asksForCode('함수를 보여 줘'), true);
  assert.equal(asksForCode('색을 바꿔 줘'), false);
});

test('긴 코드는 질문 낱말이 든 줄 둘레만 싣는다 (앞에서부터 자르면 뒤쪽 함수가 안 보임)', () => {
  assert.ok(statsJs.indexOf('function rate') > 5000);
  const ex = excerptAround(statsJs, ['정답률', '계산'], 3000);
  assert.equal(ex.partial, true);
  assert.ok(ex.text.length <= 3000);
  assert.match(ex.text, /round\.correct \/ answered/);
  assert.match(ex.text, /^… \(1~\d+줄 생략\)/);
  assert.match(ex.text, /… \(\d+줄부터 생략\)$/);
  // 짧은 코드는 그대로, 맞는 줄이 없으면 앞에서부터 줄 단위로
  assert.deepEqual(excerptAround('const a = 1;', ['없는말'], 3000), { text: 'const a = 1;', partial: false });
  const head = excerptAround(statsJs, ['없는말'], 1000);
  assert.match(head.text, /^const a0 = 0;/);
  assert.match(head.text, /… \(뒤 \d+줄 생략\)$/);
  assert.ok(head.text.length <= 1000);
});

test('칸 고르기: 고른 칸 → 🗺 지도에서 누른 칸 → 질문 낱말이 든 칸, 없으면 싣지 않는다', () => {
  // 고른 칸이 없어도 질문 낱말로 찾는다 (다른 화면의 칸이어도)
  const byWord = pickChatCode({ question: '정답률 계산 부분을 보여 줘', regions, screenId: 'main' });
  assert.deepEqual(byWord.map((c) => [c.id, c.why]), [['quiz-stats', 'match']]);
  assert.match(byWord[0].js, /round\.correct \/ answered/);
  assert.equal(byWord[0].partial, true);
  // 미리보기에서 고른 칸이 먼저, 모양(css)은 고른 칸만
  const picked = pickChatCode({ question: '정답률 글씨 색을 바꿔 줘', regions, inspected: 'quiz-board', screenId: 'main' });
  assert.deepEqual(picked.map((c) => [c.id, c.why]), [['quiz-board', 'picked'], ['quiz-stats', 'match']]);
  assert.match(picked[0].css, /color: red/);
  assert.equal(picked[1].css, '');
  assert.deepEqual(pickChatCode({ question: '안녕', regions, focus: ['quiz-stats'] }).map((c) => c.why), ['focus']);
  // 코드를 보여 달라는데 어느 칸인지 모르면 지금 화면의 칸, 아무 상관 없는 말이면 싣지 않음 (아직 안 만든 칸은 늘 뺌)
  assert.deepEqual(pickChatCode({ question: '함수를 보여 줘', regions, screenId: 'main' }).map((c) => [c.id, c.why]), [['quiz-board', 'screen']]);
  assert.deepEqual(pickChatCode({ question: '안녕', regions, screenId: 'main' }), []);
});

test('큰 앱(메모·요구사항·지난 대화가 긴 앱)에서도 질문과 이어진 계산 코드는 맥락 예산에서 빠지지 않는다', () => {
  // 낱말 하나가 화면 글에 여러 번 나오는 칸보다, 질문 낱말을 여럿 가진(계산 코드가 있는) 칸이 먼저
  const noisy = { id: 'quiz-result', title: '결과판', summary: '정답률 표시', screen: 'main', html: '<div>정답률</div>\n'.repeat(100), css: '', js: `${filler(300, 'r')}\n// 정답률 표시` };
  const picked = pickChatCode({ question: '정답률 계산 부분을 보여 줘', regions: [noisy, ...regions], screenId: 'main' });
  assert.equal(picked[0].id, 'quiz-stats');
  const memo = Array.from({ length: 150 }, (_, i) => `- 규칙 ${i + 1}: 측정은 4분까지 하고 그래프 축 이름에 단위를 적는다`).join('\n');
  const modules = ['aiChat', 'bluetooth', 'labGraph', 'timer', 'classBoard'].map((id) => ({ id, title: id, on: true, usedIn: ['a'], guide: `${id} 사용법: ${'이 모듈은 이렇게 씁니다. '.repeat(60)}` }));
  const history = Array.from({ length: 8 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `지난 대화 ${i} ${'이야기 '.repeat(120)}` }));
  const ctx = { projectName: '퀴즈', screenId: 'main', screens: [{ id: 'main', title: '메인', regions: [{ id: 'quiz-stats', title: '결과 통계' }] }], decisions: memo, workload: '요구 '.repeat(1500), modules, featureMap: '지도 '.repeat(500), prContext: 'p'.repeat(3000), regionCodes: picked };
  const b = buildChatPrompt({ question: '정답률 계산 부분을 보여 줘', ctx, history });
  assert.match(b.prompt, /round\.correct \/ answered/, '첫 칸의 스크립트는 남는다');
  assert.ok(b.prompt.indexOf('script.js:') < b.prompt.indexOf('view.html:'), '스크립트가 화면 글보다 앞 (뒤쪽이 잘려도 계산 코드가 남게)');
  for (const m of modules) assert.ok(b.prompt.includes(`(id: ${m.id})`), `모듈 ${m.id} 의 이름·id 는 사용법을 줄여도 남는다`);
  assert.match(b.prompt, /지난 대화 7/, '바로 앞 대화도 남는다');
});

test('대화 프롬프트: 고른 칸 코드가 자료에 실리고, 코드를 보여 달라는 요청·이미 맞는 곳에 대한 규칙이 있다', () => {
  const ctx = { projectName: '퀴즈', screenId: 'main', screens: [{ id: 'main', title: '메인', regions: [{ id: 'quiz-stats', title: '결과 통계' }] }], regionCodes: pickChatCode({ question: '정답률 계산 부분을 보여 줘', regions }) };
  const b = buildChatPrompt({ question: '정답률 계산 부분을 보여 줘', ctx });
  assert.match(b.prompt, /## 질문과 이어진 영역 코드 \(quiz-stats · 결과 통계\) — 일부만 실었음/);
  assert.match(b.prompt, /<자료 이름="영역 quiz-stats 코드">[\s\S]*round\.correct \/ answered[\s\S]*<\/자료>/);
  assert.ok(b.parts.find((p) => p.key === 'region' && p.chars > 0));
  // 예전 모양(regionCode 하나)도 그대로 받는다
  assert.match(buildChatPrompt({ question: 'q', ctx: { ...ctx, regionCodes: undefined, regionCode: { id: 'quiz-board', html: '<div id="q"></div>', css: '', js: '' } } }).prompt, /## 선택한 영역 코드 \(quiz-board\)/);
  // 영역 코드 맥락을 끄면 싣지 않는다
  assert.doesNotMatch(buildChatPrompt({ question: 'q', harness: { context: { region: false } }, ctx }).prompt, /영역 quiz-stats 코드/);
  const sys = buildSystem({}, true);
  assert.match(sys, /코드를 보여 달라고 하면/);
  assert.match(sys, /보여 달라는 말만으로 고치기\(execute\)로 넘어가지 마세요/);
  assert.match(sys, /이미 그렇게 되어 있으면 고치겠다고 하지 말고/);
});

test('답 길이: 보여 달라고 한 코드 블록은 자르지 않고 글만 줄인다 · 닫히지 않은 블록은 닫는다', () => {
  const code = '```js\n' + RATE + '\n```';
  const long = `${'설명 '.repeat(400)}\n${code}\n끝`;
  const cut = clipAnswer(long, 300);
  assert.equal(cut.clipped, true);
  assert.ok(cut.text.includes(code), '코드 블록은 그대로');
  assert.match(cut.text, /…\(길어서 줄임\)/);
  assert.deepEqual(clipAnswer('짧은 답', 300), { text: '짧은 답', clipped: false, code: 0 });
  assert.equal(clipAnswer('가'.repeat(500), 300).text.endsWith('…(길어서 줄임)'), true, '코드가 없으면 예전처럼');
  assert.equal((clipAnswer('보세요:\n```js\nconst a = 1;', 300).text.match(/```/g) || []).length, 2);
  const huge = clipAnswer('```js\n' + filler(400, 'z') + '\n```', 300);
  assert.ok(huge.text.length < 2700);
  assert.match(huge.text, /\/\/ …\(길어서 줄임\)\n```$/);
  // 하네스 검사를 거쳐도 코드 블록이 남는다
  const r = checkChatResponse(JSON.stringify({ replyType: 'answer', answer: `정답률은 이렇게 계산해요.\n${code}`, options: [{ title: '그래프 색 바꾸기', desc: '막대 색을 바꿔요', action: 'edit', prompt: '막대 색을 파랗게' }] }), { harness: {}, regionIds: ['quiz-stats'] });
  assert.ok(r.reply.answer.includes(code));
});

test('말풍선: ``` 코드는 상자(<pre>)로, AI 가 쓴 글·코드는 모두 글자 그대로(HTML 로 넣지 않음)', () => {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  assert.equal(aiTextHtml('그냥 <b>글</b>', esc), '그냥 &lt;b&gt;글&lt;/b&gt;');
  const html = aiTextHtml('이렇게 계산해요:\n```js\nif (a < b) el.innerHTML = "<i>x</i>";\n```\n그래서 맞아요.', esc);
  assert.equal(html, '이렇게 계산해요:<pre class="pl-code"><code>if (a &lt; b) el.innerHTML = &quot;&lt;i&gt;x&lt;/i&gt;&quot;;</code></pre>그래서 맞아요.');
  // 한 줄짜리 ``` 코드: 코드를 언어 이름으로 삼켜 지우지 않는다
  assert.equal(aiTextHtml('한 줄: ```app.timer.mount("#t")``` 입니다', esc), '한 줄: <pre class="pl-code"><code>app.timer.mount(&quot;#t&quot;)</code></pre> 입니다');
  // 닫히지 않은 ``` (저장된 대화가 길이에서 잘린 때): 끝까지를 코드 상자로
  assert.equal(aiTextHtml('잘린 답 ```js\nconst a = 1;', esc), '잘린 답 <pre class="pl-code"><code>const a = 1;</code></pre>');
  assert.equal(aiTextHtml(null, esc), '');
});

// ── 서버 길: 고른 칸이 없어도 질문과 이어진 칸의 코드가 AI 에게 가고, 코드가 든 답이 그대로 돌아온다 ──
const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
test('서버 대화: "정답률 계산 부분을 보여 줘" → AI 가 그 칸 코드를 받고, 답의 코드 블록이 잘리지 않는다', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ide-chatcode-'));
  const port = await freePortPair();
  const baseUrl = `http://127.0.0.1:${port}`;
  const bodies = [];
  const answer = { replyType: 'answer', answer: `그 라운드에 답한 사람 수로 나눠요.\n\`\`\`js\n${RATE}\n\`\`\``, options: [{ title: '그래프 색 바꾸기', desc: '막대 색을 바꿔요', action: 'edit', prompt: '막대 색을 파랗게' }, { title: '소수 한 자리로', desc: '정답률을 소수 한 자리로 보여요', action: 'edit', prompt: '정답률을 소수 한 자리로' }] };
  const ai = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    bodies.push(body);
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: JSON.stringify(answer) }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    res.write('data: [DONE]\n\n');
    res.end();
  });
  await new Promise((r) => ai.listen(0, '127.0.0.1', r));
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const call = async (method, p, body) => {
    const res = await fetch(baseUrl + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    assert.equal(res.ok, true, `${method} ${p} (${res.status}): ${JSON.stringify(data)}`);
    return data;
  };
  try {
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`${baseUrl}/api/settings`)).ok) break; } catch {} await sleep(150); }
    await call('PUT', '/api/settings', { provider: 'local', localUrl: `http://127.0.0.1:${ai.address().port}/v1`, localKey: 'k', localModel: 'm' });
    await call('POST', '/api/projects', { name: 'quiz' });
    await call('PUT', '/api/layout', { ...(await call('GET', '/api/layout')), regions: [{ id: 'quiz-board', title: '문제판', x: 0, y: 0, w: 12, h: 4 }, { id: 'quiz-stats', title: '결과 통계', x: 0, y: 4, w: 12, h: 4, summary: '정답률 그래프' }] });
    await call('PUT', '/api/regions/quiz-board', { html: '<div id="q"></div>', css: '', js: filler(40, 'q') });
    await call('PUT', '/api/regions/quiz-stats', { html: '<canvas id="chart"></canvas>', css: '', js: statsJs });

    const r = await call('POST', '/api/chat/ask', { question: '정답률 계산 부분을 보여 줘', allowExecute: true });
    assert.equal(r.replyType, 'answer');
    assert.ok(r.answer.includes(RATE), '답의 코드가 그대로');
    const sent = JSON.parse(bodies.at(-1)).messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    assert.match(sent, /질문과 이어진 영역 코드 \(quiz-stats/);
    assert.match(sent, /round\.correct \/ answered/, '5,000자 뒤에 있는 계산도 AI 에게 감');
    assert.match(sent, /코드를 보여 달라고 하면/);
  } finally {
    child.kill();
    ai.close();
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
