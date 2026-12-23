// 🔭 만드는 중간 과정 보기 (2026-12-16 주인: "만드는 과정이 너무 숨겨져 있는거 같아. 중간 과정이 뒤에 백그라운드에서 표시되게 하면 기다리는동안 덜 지루할거 같아")
//  - public/build-live.js: 칸 AI 글 읽기 · JSON 조각에서 이름 뽑기 · 만들기 한 번의 상태
//  - public/build-live-ui.js: 미리보기 칸 위 표시에 보낼 것
//  - lib/ai-activity.js + server.js: 계획·점검 AI 가 쓰는 글을 /api/watch 로 (칸 만들기·대화·교실 모드는 빼고)
//  - 브라우저: 이어서 만들기 동안 "만드는 중" 창이 미리보기를 덮지 않고 옆에 붙어 칸 지도·지금 하는 일을 보여 주고, 미리보기 칸 위에 표시
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStreamReader, cleanSay, partialItems, purposeWord, partWord, fmtSecs, etaSec, etaText, createBuildLive } from '../public/build-live.js';
import { previewItems } from '../public/build-live-ui.js';
import { createAiActivity, livePurpose } from '../lib/ai-activity.js';
import { buildSpec } from '../public/guide.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromium = await findChromium();

test('칸 AI 글 읽기: 설명 → 화면 모양 → 꾸미기 → 누르면 하는 일, 줄 수, 끝나지 않은 줄, 기억할 규칙은 보이지 않음', () => {
  const r = createStreamReader();
  assert.equal(r.snapshot().part, 'say');
  r.push('📷 영역 화면을 그림으로 함께 보냅니다 (320×200px, 약 85 토큰)\n\n');
  r.push('**출석** 칸을 만들었어요. `app.set("att:list")` 로 저장해요.\n```ht');
  assert.equal(r.snapshot().part, 'say', '여는 줄이 다 오기 전에는 아직 설명');
  r.push('ml\n<section class="att">\n  <h2>오늘 출석</h2>');
  let s = r.snapshot();
  assert.equal(s.part, 'html');
  assert.equal(s.lines.html, 1);
  assert.deepEqual(s.tail, ['<section class="att">', '  <h2>오늘 출석</h2>'], '끝나지 않은 마지막 줄도 보인다 (글자가 써지는 모습)');
  assert.equal(s.say, '출석 칸을 만들었어요. 저장해요.', '제작기 알림 줄·코드 낱말·굵게 표시는 뺀다');
  r.push('\n</section>\n```\n```css\n.att { color: red; }\n```\n```js\nconst a = 1;\nconst b = 2;\n');
  s = r.snapshot();
  assert.equal(s.part, 'js');
  assert.deepEqual(s.lines, { html: 3, css: 1, js: 2 });
  assert.equal(s.codeLines, 6);
  r.push('```\n```memo\n- 비밀 규칙\n```\n');
  s = r.snapshot();
  assert.ok(!s.tail.some((l) => /비밀 규칙/.test(l)), '기억할 규칙(memo)은 코드 줄로 보이지 않는다');
  assert.ok(s.tail.length <= 14);
  assert.ok(s.chars > 100);
  // 줄 바꿈 없이 아주 길게 오는 글도 쌓아 두지 않는다
  const long = createStreamReader();
  long.push('가'.repeat(9000));
  assert.ok(long.snapshot().say.length <= 220);
});

test('쉬운 말 정리 · JSON 조각에서 이름 뽑기 · 시간 글', () => {
  // 코드 낱말은 뒤에 붙은 조사와 함께 뺀다 (예전에는 "표를 로 바꾸고 를 에 붙였어요"처럼 조사만 남았다). 짧은 기호(x)는 그대로
  assert.equal(cleanSay('<b>표</b>를 `x` 로 바꾸고 document.querySelector(".a") 를 attendance-list 에 붙였어요'), '표를 x 로 바꾸고 붙였어요');
  const items = partialItems('{"screens":[{"title":"오늘 출결","regions":[{"id":"today-list","title":"오늘 출결"},{"title":"Summary"}]}],"checklist":[{"region":"today-list","name":"s1-main 넣기"},{"name":"출결 \\"버튼\\" 누르기"},{"region":"nope"}],"tests":[{"name":"출석 입력 후 목록에 추가되는', {
    resolve: (id) => (id === 'today-list' ? '오늘 출결 칸' : ''),
  });
  assert.deepEqual(items.map((x) => x.text), ['오늘 출결', '오늘 출결 칸', '출결 "버튼" 누르기'], '끝나지 않은 글·영어·칸 id·한 글자짜리는 빼고, 같은 이름은 한 번만');
  assert.equal(purposeWord('plan-review'), '계획 다시 보기');
  assert.equal(purposeWord('quality-review-repair'), '앱 전체 살펴보기');
  assert.equal(purposeWord('who-knows'), 'AI 작업');
  assert.equal(fmtSecs(7), '7초');
  assert.equal(fmtSecs(133), '2분 13초');
  assert.equal(fmtSecs(3725), '1시간 2분');
  // 남은 시간: 끝난 칸 평균 × 남은 차례 (한 번에 2칸)
  const regions = [
    { state: 'done', dur: 40 }, { state: 'done', dur: 60 }, { state: 'done', dur: 500, fixed: 1 },
    { state: 'run', secs: 20 }, { state: 'run', secs: 10 }, { state: 'wait' }, { state: 'wait' },
  ];
  assert.equal(etaSec(regions, 2), 2 * 50 - 15);
  assert.equal(etaSec([{ state: 'wait' }], 2), null, '끝난 칸이 없으면 어림하지 않는다');
  assert.equal(etaText(85), '어림잡아 1분쯤');
  assert.equal(etaText(30), '1분 안쪽');
  assert.equal(etaText(null), '');
});

test('만들기 한 번의 상태: 칸 지도 · 쓰는 중 · 다시 쓰기 · 저장 뒤 확인 · 끝 · 멈춤 · 소식 · 계획 AI', async () => {
  let t = 1000;
  const live = createBuildLive({ now: () => t });
  let calls = 0;
  live.subscribe(() => { calls++; });
  live.begin({ parallel: 2, title: '앱 만들기' });
  live.plan([
    { id: 'a', title: '오늘 출결', screen: 's1', screenTitle: '오늘' },
    { id: 'b', title: '모아 보기', screen: 's2', screenTitle: '모아 보기' },
    { id: 'c', title: '명단', screen: 's2', screenTitle: '모아 보기', built: true },
  ], [{ id: 's1', title: '오늘' }, { id: 's2', title: '모아 보기' }]);
  live.tasks({ a: '출결 버튼 · 목록', zz: '없는 칸' });
  let s = live.snapshot();
  assert.deepEqual(s.counts, { total: 3, done: 1, run: 0, wait: 2, fail: 0 });
  assert.equal(s.regions.find((r) => r.id === 'a').task, '출결 버튼 · 목록');
  await Promise.resolve();
  assert.ok(calls >= 1, '바뀌면 알린다 (잘게 와도 한 번에 모아서)');

  live.regionStart('a', { title: '오늘 출결' });
  t += 3000;
  s = live.snapshot();
  assert.equal(s.running[0].thinking, true, '글이 오기 전에는 생각하는 중');
  assert.equal(s.running[0].secs, 3);
  live.regionDelta('a', '오늘 출결 칸이에요.\n```html\n<div>\n');
  live.regionRetry('a', { attempt: 2, of: 3, problems: ['`#att-list` 를 찾지 못했어요'] });
  s = live.snapshot();
  assert.equal(s.running[0].thinking, true, '다시 쓰면 처음부터');
  assert.match(s.running[0].note, /다시 쓰는 중이에요 \(2\/3번째\)/);
  live.regionDelta('a', '```css\n.x{}\n');
  assert.equal(live.snapshot().running[0].part, 'css');
  live.regionSaved('a');
  assert.equal(live.snapshot().regions.find((r) => r.id === 'a').state, 'check');
  t += 37000;
  live.regionEnd('a', { ok: true });
  s = live.snapshot();
  assert.equal(s.counts.done, 2);
  assert.match(s.news[0].text, /'오늘 출결' 칸을 다 만들었어요 · 40초/);
  assert.equal(s.eta, '1분 안쪽', '남은 한 칸 × 끝난 칸 평균(40초)');

  // 이미 있는 칸 고치기(🩺)는 고친 횟수만 세고, 실패는 ✗ 소식
  live.regionStart('c', { fix: true, why: '고칠 점: 단추가 안 눌려요' });
  live.regionEnd('c', { ok: true, same: true });
  assert.match(live.snapshot().news[0].text, /'명단' 칸을 고쳤어요 \(바뀐 곳은 없어요\)/);
  live.regionStart('b');
  live.regionEnd('b', { ok: false, error: '시간 초과' });
  s = live.snapshot();
  assert.equal(s.regions.find((r) => r.id === 'b').state, 'fail');
  assert.equal(s.news[0].kind, 'err');
  // ⏹ 멈춤으로 끊긴 칸은 못 만든 칸이 아니라 처음 상태로
  live.regionStart('b');
  live.regionEnd('b', { ok: false, error: '멈췄어요', aborted: true });
  assert.equal(live.snapshot().regions.find((r) => r.id === 'b').state, 'wait');

  // 계획·점검 AI 의 글: 꼬리만 와도 앞에서 본 이름을 잇는다
  live.ai({ id: 'ai1', purpose: 'tests-gen', chars: 120, tail: '[{"name":"출석 넣기"' });
  live.ai({ id: 'ai1', purpose: 'tests-gen', chars: 300, tail: '},{"name":"모아 보기 표"' });
  s = live.snapshot();
  assert.equal(s.ai.word, '써 볼 순서 만들기');
  assert.deepEqual(s.ai.items.map((x) => x.text), ['출석 넣기', '모아 보기 표']);
  live.ai({ id: 'ai1', done: true });
  assert.equal(live.snapshot().ai, null);

  live.end({ aborted: true });
  s = live.snapshot();
  assert.equal(s.active, false);
  assert.match(s.news[0].text, /그만 만들기를 눌러 멈췄어요/);
  live.ai({ id: 'ai2', purpose: 'plan', tail: '{"title":"다른 창의 계획"' });
  assert.equal(live.snapshot().ai, null, '만들고 있지 않을 때 온 AI 글(다른 창·다른 일)은 보이지 않는다');
});

test('미리보기 칸 위 표시: 만드는 동안 계획한 칸 모두, 그 밖에는 지금 고치는 칸만 · 코드 줄은 쓰는 칸만', () => {
  let t = 1000;
  const live = createBuildLive({ now: () => t });
  live.begin({});
  live.plan([{ id: 'a', title: '가' }, { id: 'b', title: '나' }, { id: 'c', title: '다' }]);
  live.regionStart('a');
  live.regionDelta('a', 'ok\n```js\nconst x = 1;\n');
  live.regionStart('b');
  let items = previewItems(live.snapshot(), 0);
  assert.deepEqual(items.map((x) => [x.id, x.state]), [['a', 'write'], ['b', 'think'], ['c', 'wait']]);
  assert.equal(items[0].label, '✍️ 누르면 하는 일을 쓰는 중 · 1줄');
  assert.deepEqual(items[0].tail, ['const x = 1;']);
  assert.deepEqual(items[1].tail, []);
  assert.match(items[2].label, /차례를 기다려요/);
  t = 5000;
  live.regionEnd('a', { ok: true });
  items = previewItems(live.snapshot(), 6000);
  assert.equal(items.find((x) => x.id === 'a').state, 'done', '다 만든 칸은 잠깐 ✓');
  items = previewItems(live.snapshot(), 9000);
  assert.equal(items.find((x) => x.id === 'a'), undefined, '조금 뒤에는 표시를 걷는다');
  live.end({});
  items = previewItems(live.snapshot(), 9000);
  assert.deepEqual(items.map((x) => x.id), ['b'], '다 끝나면 기다리는 칸 표시는 걷고, 아직 쓰는 칸만');
  // 💬 대화로 한 칸 고치기(만들기 흐름 밖): 그 칸만 🩺
  live.regionStart('c', { fix: true });
  live.regionDelta('c', '```css\n.a{}\n');
  assert.deepEqual(previewItems(live.snapshot(), 9000).map((x) => [x.id, x.state]), [['b', 'think'], ['c', 'fix']]);
});

test('서버 쪽 AI 소식: 보이는 용도만 · 듣는 곳이 없으면 아무것도 · 0.4초에 한 번 · 꼬리만 · 끝 표시', async () => {
  assert.ok(livePurpose('plan') && livePurpose('tests-gen') && livePurpose('quality-review-repair'));
  for (const p of ['region', 'region-fix', 'chat-ask', 'guide-questions', 'class-relay', 'agent', '']) assert.equal(livePurpose(p), false, p);
  let t = 0;
  const act = createAiActivity({ now: () => t, throttleMs: 400, tailChars: 20 });
  assert.equal(act.begin({ purpose: 'plan' }), null, '듣는 곳이 없으면 null');
  const got = [];
  const off = act.subscribe((ev) => got.push(ev));
  assert.equal(act.begin({ purpose: 'class-relay' }), null, '교실 모드(학생 질문)는 선생님 화면에 보내지 않는다');
  const h = act.begin({ purpose: 'plan-review', region: 'att' });
  assert.equal(got.length, 1);
  assert.deepEqual({ ...got[0], id: '' }, { type: 'ai', id: '', purpose: 'plan-review', region: 'att', chars: 0, tail: '', secs: 0 });
  t = 1000;
  h.push('가나다라마바사아자차카타파하');
  assert.equal(got.length, 2, '처음 글은 바로');
  h.push('1234567890');
  assert.equal(got.length, 2, '0.4초 안의 글은 모아서');
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(got.length, 3);
  assert.equal(got[2].tail.length, 20, '꼬리만');
  assert.equal(got[2].chars, 24);
  h.end(true);
  h.push('더');
  h.end(false);
  assert.equal(got.length, 4);
  assert.equal(got[3].done, true);
  assert.equal(got[3].ok, true);
  off();
  assert.equal(act.listeners, 0);
});

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-build-live-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  const stop = async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); };
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 200) { await stop(); throw new Error('서버가 켜지지 않았습니다'); }
    await new Promise((r) => setTimeout(r, 150));
  }
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${text.slice(0, 200)}`);
    return /^application\/json/.test(res.headers.get('content-type') || '') ? JSON.parse(text) : text;
  };
  return { api, base, stop };
}

// /api/watch 를 듣고 받은 소식을 모은다
async function listen(base) {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/api/watch`, { signal: ctrl.signal });
  const events = [];
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let at;
        while ((at = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, at);
          buf = buf.slice(at + 2);
          const line = block.split('\n').find((l) => l.startsWith('data: '));
          if (line) events.push(JSON.parse(line.slice(6)));
        }
      }
    } catch {}
  })();
  await new Promise((r) => setTimeout(r, 200));
  return { events, close: () => ctrl.abort() };
}

const grid = { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 };
const card = (id, title) => ({
  html: `<section><h2>${title}</h2><button type="button" id="${id}-add">＋ 넣기</button><ul id="${id}-list"></ul></section>`,
  css: 'section { padding: 8px; }',
  js: `const l = root.querySelector('#${id}-list'); root.querySelector('#${id}-add').addEventListener('click', () => { const li = document.createElement('li'); li.textContent = '항목'; l.appendChild(li); });`,
});
// 두 화면(오늘·모아 보기)에 세 칸. built: 코드를 넣어 둘 칸 (나머지는 "이어서 만들기"로)
async function seedApp(srv, built) {
  const layout = await srv.api('GET', '/api/layout');
  await srv.api('PUT', '/api/layout', {
    ...layout, name: '우리 반 출결', grid,
    screens: [
      { id: 'today', title: '오늘', grid, regions: [{ id: 'today-list', title: '오늘 출결', x: 0, y: 0, w: 12, h: 12, color: '#4f46e5' }] },
      { id: 'summary', title: '모아 보기', grid, regions: [
        { id: 'summary-table', title: '모아 보기', x: 0, y: 0, w: 12, h: 6, color: '#0f9d6b' },
        { id: 'roster-edit', title: '명단 관리', x: 0, y: 6, w: 12, h: 6, color: '#d97706' },
      ] },
    ],
  });
  const titles = { 'today-list': '오늘 출결', 'summary-table': '모아 보기', 'roster-edit': '명단 관리' };
  for (const id of built) await srv.api('PUT', `/api/regions/${id}`, card(id, titles[id]));
  await srv.api('PUT', '/api/workflow', { workload: '우리 반 출결 앱', step: 5, distributed: Object.keys(titles).map((region) => ({ region, prompt: `${region} 을 만드세요` })), checklist: [{ region: 'summary-table', name: '월별 표', desc: '한 달 표' }] });
}

test('서버: 계획 AI 가 쓰는 글은 /api/watch 로 오고(칸 이름이 보임), 칸 만들기 글은 오지 않는다', async () => {
  const ai = await startGuideMockAi({ jargonFirst: false });
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  let w;
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    await seedApp(srv, []);
    w = await listen(srv.base);
    await srv.api('POST', '/api/workflow/propose-layout', { workload: '우리 반 출결 앱' });
    await new Promise((r) => setTimeout(r, 300));
    const plan = w.events.filter((e) => e.type === 'ai' && e.purpose === 'plan');
    assert.ok(plan.length >= 2, `계획 AI 소식이 왔어요 (${plan.length})`);
    assert.ok(plan.some((e) => /오늘 출결/.test(e.tail || '')), '쓰는 글의 꼬리에 화면 이름');
    const end = plan.find((e) => e.done);
    assert.ok(end && end.ok === true && end.chars > 100, '끝 표시');
    assert.ok(plan.every((e) => e.id === plan[0].id), '한 번의 호출은 같은 이름표');

    const before = w.events.length;
    const gen = await srv.api('POST', '/api/regions/today-list/generate', { request: '오늘 출결 칸을 만드세요' });
    assert.match(String(gen), /"type":"done"/);
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(!w.events.slice(before).some((e) => e.type === 'ai' && /^region/.test(e.purpose)), '칸 만들기 글은 화면이 직접 받으므로 보내지 않는다');
  } finally {
    w?.close();
    await srv.stop();
    ai.server.close();
  }
});

test('브라우저: 이어서 만드는 동안 "만드는 중" 창은 미리보기를 덮지 않고 칸 지도·지금 하는 일을 보여 주며, 미리보기 칸 위에 표시가 뜬다', async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  // 칸 만들기 답을 조금 늦춰, 만드는 중인 모습을 볼 수 있게
  const ai = await startGuideMockAi({ jargonFirst: false, hook: async (kind) => { if (kind === 'region') await new Promise((r) => setTimeout(r, 1500)); } });
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  let browser;
  try {
    await srv.api('PUT', '/api/settings', { provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' });
    await seedApp(srv, ['today-list']);
    await srv.api('PUT', '/api/guide', { spec: buildSpec({ kind: 'attendance', oneLiner: '우리 반 출결', answers: {}, questions: [], title: '우리 반 출결' }) });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(srv.base, { waitUntil: 'networkidle' });
    await page.click('.cf-resume [data-cf="resume"]');

    await page.waitForSelector('.gd-root.dock.on.building .bl-live');
    assert.ok(!(await page.locator('.gd-scrim').isVisible()), '가림막이 없다 (뒤의 미리보기를 보며 기다림)');
    await page.waitForFunction(() => document.querySelectorAll('.bl-live .bl-pill').length === 3);
    assert.ok(await page.locator('.bl-pill.done[data-live-region="today-list"]').count(), '이미 만든 칸은 ✓');
    await page.waitForSelector('.bl-now .bl-card');
    // 만드는 동안 편집 화면은 보기만: 대화 입력·위 막대는 잠깐 막고(만들기와 엇갈리지 않게), 화면 단추는 그대로
    assert.deepEqual(await page.evaluate(() => [document.querySelector('#previewPromptBar').inert, document.querySelector('.topbar').inert, document.querySelector('#previewScreenBar').inert, document.body.classList.contains('ide-watch-only')]), [true, true, false, true]);
    assert.match(await page.locator('.bl-now').innerText(), /모아 보기|명단 관리/);
    assert.match(await page.locator('.bl-live [data-bl="time"]').innerText(), /지났어요|몇 분/);
    const frame = await page.locator('#preview').boundingBox();
    const sheet = await page.locator('.gd-sheet').boundingBox();
    assert.ok(frame.x + frame.width <= sheet.x + 1, '넓은 화면에서 진행판은 미리보기 옆에');

    // 미리보기 안: 만드는 칸 위에 표시 (만드는 칸의 화면을 따라감)
    const pv = page.frameLocator('#preview');
    await pv.locator('#__ideLive .lv').first().waitFor({ timeout: 20000 });
    assert.match(await pv.locator('#__ideLive').innerText(), /생각하는 중|쓰는 중|잘 열리는지|차례를 기다려요|다 만들었어요/);

    // 칸 알약을 누르면 미리보기에서 그 칸
    await page.click('.bl-pill[data-live-region="today-list"]');
    await page.waitForFunction(() => document.querySelector('#previewScreenBar .ps-btn.on')?.textContent.includes('오늘'));
    // 화면을 바꾸면 숨은 화면 칸의 표시가 새 화면 칸 위에 남지 않는다 (곧바로 다시 잼)
    await page.waitForTimeout(350);
    const pf = await (await page.locator('#preview').elementHandle()).contentFrame();
    const stray = await pf.evaluate(() => [...document.querySelectorAll('#__ideLive .lv')].filter((el) => el.style.display !== 'none').filter((el) => {
      const r = document.querySelector(`section[data-region="${el.dataset.lv}"]`)?.getBoundingClientRect();
      return !r || r.width < 8 || Math.abs(r.top - parseFloat(el.style.top)) > 2 || Math.abs(r.left - parseFloat(el.style.left)) > 2;
    }).map((el) => el.dataset.lv));
    assert.deepEqual(stray, [], '보이는 표시는 모두 보이는 칸 위에');

    // 끝나면 "원하는 대로 됐나요?" 로, 미리보기 위 표시는 걷힌다
    await page.waitForFunction(() => /원하는 대로/.test(document.querySelector('.gd-title')?.textContent || ''), null, { timeout: 120000 });
    await page.waitForFunction(() => !document.querySelector('.gd-root.building'));
    assert.deepEqual(await page.evaluate(() => [document.querySelector('#previewPromptBar').inert, document.querySelector('.topbar').inert, document.body.classList.contains('ide-watch-only'), document.querySelector('#previewPromptInput').placeholder.includes('만드는 중')]), [false, false, false, false], '다 만들면 바로 풀린다');
    await page.waitForTimeout(3500);
    assert.equal(await pv.locator('#__ideLive .lv').count(), 0, '다 만든 뒤에는 칸 위 표시가 없다');

    // 칸 위 표시에 오는 글은 글자로만 그린다 (AI 가 쓴 코드가 미리보기 안에서 실행되지 않게)
    await page.evaluate(() => document.querySelector('#preview').contentWindow.postMessage({ type: 'ide-build-live', on: true, code: true, regions: [{ id: 'today-list', state: 'write', label: '<b>굵게</b>', tail: ['<img src=x onerror="window.__live=1">'] }] }, '*'));
    await pv.locator('#__ideLive .lv.write').waitFor();
    assert.equal(await pv.locator('#__ideLive .lv-chip').innerText(), '<b>굵게</b>');
    assert.equal(await pv.locator('#__ideLive .lv-code span').innerText(), '<img src=x onerror="window.__live=1">');
    assert.equal(await pv.locator('#__ideLive img, #__ideLive b').count(), 0);
    // 제작기가 미리보기 화면을 바꾸면(따라가기) 곧바로 다시 재어, 숨은 화면 칸의 표시가 새 화면 위에 남지 않는다
    const other = await pf.evaluate(() => [...document.querySelectorAll('.ide-screen[data-screen]')].find((sc) => !sc.querySelector('section[data-region="today-list"]'))?.dataset.screen);
    assert.ok(other, '오늘 출결 칸이 없는 화면');
    await page.evaluate((sid) => document.querySelector('#preview').contentWindow.postMessage({ type: 'switch-screen', screen: sid }, '*'), other);
    await page.waitForTimeout(120);
    assert.equal(await pf.evaluate(() => document.querySelector('#__ideLive .lv[data-lv="today-list"]')?.style.display), 'none', '숨은 칸의 표시는 바로 숨김');
    await page.evaluate(() => document.querySelector('#preview').contentWindow.postMessage({ type: 'ide-build-live', on: false }, '*'));
    await pv.locator('#__ideLive').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.stop();
    ai.server.close();
  }
});

// 칸이 많은 앱: "칸마다 할 일 나누기"를 화면 묶음마다 따로 묻는다 → 몇 번째 묶음인지 보여 준다 (35분 동안 같은 글이던 것)
test('여러 번에 나눠 묻는 계획: 서버가 몇 번째인지 싣고, 진행판이 "N묶음 가운데 M번째"로 보여 준다', () => {
  const act = createAiActivity({ now: () => 0 });
  const got = [];
  act.subscribe((ev) => got.push(ev));
  act.begin({ purpose: 'plan', part: [2, 5] }).end(true);
  assert.deepEqual(got[0].part, [2, 5]);
  assert.deepEqual(got[1].part, [2, 5]);
  // 한 번에 묻는 작은 앱·이상한 값은 싣지 않는다
  for (const part of [[1, 1], [3, 2], ['2', '5'], [0, 4], [1, 2, 3], '2/5']) {
    got.length = 0;
    act.begin({ purpose: 'plan', part }).end(true);
    assert.equal('part' in got[0], false, JSON.stringify(part));
  }
  assert.equal(partWord([2, 5]), ' · 5묶음 가운데 2번째');
  assert.equal(partWord(undefined), '');
  assert.equal(partWord([1, 1]), '');
  const live = createBuildLive({ now: () => 0 });
  live.begin({ title: '교실 앱' });
  live.ai({ id: 'ai1', purpose: 'plan', part: [2, 5], chars: 10, tail: '' });
  assert.equal(live.snapshot().ai.word, '화면과 할 일 계획 · 5묶음 가운데 2번째');
  live.ai({ id: 'ai2', purpose: 'plan-review', chars: 0, tail: '' });
  assert.equal(live.snapshot().ai.word, '계획 다시 보기');
});
