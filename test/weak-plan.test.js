// 약한 계획 시뮬레이션(Haiku 계획 + Fable 실행)에서 찾은 문제의 고침
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkDistributePlan, parsePlanReview, applyPlanReview, buildPlanReviewPrompt } from '../lib/workflow.js';
import { parsePlan } from '../lib/planner.js';
import { ChatMemoryStore } from '../lib/chat-memory.js';
import { routePlanExec } from '../scripts/ai-relay.js';

test('계획 점검: 받기만 하는 이벤트·읽기만 하는 공유 값·지시 없는 칸을 찾는다 (모듈이 보내는 것은 뺀다)', () => {
  const issues = checkDistributePlan({
    leaves: ['form', 'list', 'stats'],
    prompts: [
      { region: 'form', prompt: "납부 등록 폼. 등록하면 app.emit('form:paid', row) 를 보내고 app.set('form-total', n) 으로 합계를 넣습니다." },
      { region: 'list', prompt: "목록. app.on('form:paid', ...) 와 app.on('member:added', ...) 를 받고 app.on('ble:data', d => ...) 도 받습니다. app.get('list-filter') 를 읽습니다." },
    ],
    provides: { events: ['ble:data'], states: ['ble'] },
  });
  const kinds = issues.map((i) => `${i.kind}:${i.name || i.regions.join(',')}`);
  assert.ok(kinds.includes('no-prompt:stats'));
  assert.ok(kinds.includes('listen-no-sender:member:added'));
  assert.ok(kinds.includes('get-no-set:list-filter'));
  assert.ok(!kinds.some((k) => k.includes('ble:data')), '모듈 이벤트는 문제 아님');
  assert.ok(!kinds.some((k) => k.includes('form:paid')), '짝이 맞는 이벤트는 문제 아님');
});

test('계획 점검: 말로 쓴 보내기·persist·내장 이벤트는 헛오류로 만들지 않는다 (2026-12-09 실험 길잡이)', () => {
  const pad = ' 자세한 지시를 적어 둡니다.'.repeat(3);
  const issues = checkDistributePlan({
    leaves: ['prep', 'rec', 'graph', 'other'],
    prompts: [
      { region: 'prep', prompt: "체크 목록, 누르면 exp:safety 저장·emit 'exp:safety:changed'. app.persist('heart-group', '1모둠'); 바꾸면 app.set('heart-group', 값). app.persist('prep-safety-ok', false)." + pad },
      { region: 'rec', prompt: "app.on('exp:safety:changed') 로 다시 그림. app.on('heart-group') 혹은 상태 변화. app.get('prep-safety-ok') 가 false 면 띠. app.on('change:prep-safety-ok')." + pad },
      { region: 'graph', prompt: "app.on('screen', …) 또는 탭 이동 뒤 g.update. app.on('screen:change') 와 app.on('timer:tick') 도 받음." + pad },
      { region: 'other', prompt: "app.on('ghost:event') 를 받고 app.get('ghost-key') 를 읽습니다." + pad },
    ],
  });
  const errors = issues.filter((i) => i.level === 'error').map((i) => i.name);
  assert.deepEqual(errors.sort(), ['ghost-key', 'ghost:event'], JSON.stringify(issues));
  const warn = (n) => issues.find((i) => i.name === n);
  assert.match(warn('heart-group').text, /state:heart-group/);
  assert.match(warn('screen').text, /screen:change/);
  assert.match(warn('change:prep-safety-ok').text, /state:prep-safety-ok/);
  assert.ok(!issues.some((i) => i.name === 'exp:safety:changed'), "emit 'x' 처럼 말로 쓴 것도 보내는 쪽");
  assert.ok(!issues.some((i) => i.name === 'prep-safety-ok' && i.kind === 'get-no-set'), 'app.persist 도 넣는 쪽');
});

test('계획 검토: 덧붙일 지시만 받아 칸 지시 끝에 붙이고, 모르는 칸·깨진 답은 버린다', () => {
  const r = parsePlanReview('설명\n{"ok":false,"problems":["회원 명단을 넣는 곳이 없어요"],"fixes":[{"region":"rec-form","add":"회원 명단 추가·삭제 칸(rec-form-members)을 넣고 rec-form.members 에 저장"},{"region":"nope","add":"x"}]}', ['rec-form', 'rec-list']);
  assert.equal(r.ok, false);
  assert.equal(r.fixes.length, 1);
  const out = applyPlanReview([{ region: 'rec-form', prompt: '납부 폼' }, { region: 'rec-list', prompt: '목록' }], r.fixes);
  assert.match(out[0].prompt, /계획 점검에서 덧붙임[\s\S]*rec-form-members/);
  assert.equal(out[1].prompt, '목록');
  assert.deepEqual(parsePlanReview('JSON 아님', ['a']), { ok: true, problems: [], fixes: [], unreadable: true });
  const prompt = buildPlanReviewPrompt({ workload: '회비 관리', layout: { name: 'x', grid: { cols: 12, rows: 12 }, regions: [{ id: 'rec-form', title: '폼', x: 0, y: 0, w: 12, h: 12 }] }, prompts: [{ region: 'rec-form', prompt: '납부 폼' }], issues: [{ level: 'error', text: '짝 없음' }] });
  assert.match(prompt, /입력/);
  assert.match(prompt, /짝 없음/);
});

const layout2 = {
  name: '실험',
  grid: { cols: 12, rows: 12 },
  regions: [{ id: 'measure-header', title: '머리', x: 0, y: 0, w: 12, h: 1 }, { id: 'measure-body', title: '측정', x: 0, y: 1, w: 12, h: 11 }],
  screens: [
    { id: 'measure', regions: [{ id: 'measure-header', title: '머리', x: 0, y: 0, w: 12, h: 1 }, { id: 'measure-body', title: '측정', x: 0, y: 1, w: 12, h: 11 }] },
    { id: 'record', regions: [{ id: 'record-table', title: '기록표', x: 0, y: 0, w: 9, h: 12 }, { id: 'record-export', title: '내보내기', x: 9, y: 0, w: 3, h: 12 }] },
  ],
};
const tops = new Map(layout2.screens.flatMap((s) => s.regions.map((r) => [r.id, { title: r.title, screen: s.id }])));
const valid = new Set(['measure-header', 'measure-body', 'record-table', 'record-export']);
const features = new Map([['f-1', { region: 'record-export', name: 'CSV 저장' }]]);

test('칸 지우기: 사용자가 지우라고 했는데 약한 계획이 removeRegions(빈 칸용)에 넣어도 다른 화면 칸을 통째로 지운다', () => {
  const weak = JSON.stringify({ summary: '내보내기 패널을 지웁니다', steps: [], newRegions: [], featureMoves: [], removeRegions: ['record-export'], layout: null });
  const p = parsePlan(weak, valid, { layout: layout2, overlays: new Set(), features, topRegions: tops, request: '내보내기 패널 칸은 필요 없으니 지워줘' });
  assert.equal(p.removeRegions.length, 0);
  assert.deepEqual(p.deleteRegions.map((d) => [d.id, d.valid, d.screen]), [['record-export', true, 'record']]);
  // 지우라는 말이 없으면 바꾸지 않는다 (기능을 옮기려다 남은 칸)
  const p2 = parsePlan(weak, valid, { layout: layout2, overlays: new Set(), features, topRegions: tops, request: '내보내기 기능을 기록표로 옮겨줘' });
  assert.equal(p2.deleteRegions.length, 0);
  assert.equal(p2.removeRegions[0].valid, false);
  // deleteRegions 를 직접 쓴 계획
  const p3 = parsePlan(JSON.stringify({ summary: '', steps: [], deleteRegions: ['record-export', 'nope'] }), valid, { layout: layout2, overlays: new Set(), features, topRegions: tops, request: '' });
  assert.deepEqual(p3.deleteRegions.map((d) => d.valid), [true, false]);
});

test('대화 기록: 요약(AI)을 기다리는 사이 들어온 기록이 같은 요약을 또 부르거나 사라지지 않는다', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'chatmem-'));
  const project = { root };
  let calls = 0;
  const summarizeFn = async () => { calls++; await new Promise((r) => setTimeout(r, 80)); return { title: '요약', changes: ['a'] }; };
  const store = () => new ChatMemoryStore(project, { maxItems: 6, keepRecent: 2, maxChars: 1e9 });
  for (let i = 0; i < 6; i++) await store().append({ text: `기록 ${i}` }, { summarizeFn });
  await Promise.all([0, 1, 2].map((i) => store().append({ text: `동시 ${i}` }, { summarizeFn })));
  const st = await store().read();
  assert.equal(calls, 1, `요약은 한 번만 (${calls})`);
  for (const i of [0, 1, 2]) assert.ok(st.items.some((x) => x.text === `동시 ${i}`), `동시 ${i} 기록이 남아야 함`);
});

test('중계기: 계획 단계 프롬프트는 plan, 코드·검토는 exec 로 나눈다', () => {
  assert.equal(routePlanExec('당신은 웹앱 아키텍트입니다.'), 'plan');
  assert.equal(routePlanExec('당신은 웹앱 리드 개발자입니다.'), 'plan');
  assert.equal(routePlanExec('당신은 웹앱제작기의 AI 개발 파트너입니다.'), 'plan');
  assert.equal(routePlanExec('당신은 웹앱 계획 검토자입니다.'), 'exec');
  assert.equal(routePlanExec('당신은 웹앱의 "영역(region)" 하나를 구현하는 프런트엔드 개발자입니다.'), 'exec');
});

test('계획 점검: 초시계·센서 객체의 이벤트(t.on(\'tick\') 등)는 "보내는 칸이 없습니다" 로 잡지 않는다', () => {
  const pad = ' 자세한 지시를 적어 둡니다.'.repeat(3);
  const issues = checkDistributePlan({
    leaves: ['timer', 'rec'],
    prompts: [
      { region: 'timer', prompt: "const t = app.timer.mount('#t'); t.on('tick', s => …); t.on('lap', …); sw.on('end', …); timer.on('stop', …); 끝나면 app.emit('timer-box:done', 초)." + pad },
      { region: 'rec', prompt: "app.on('timer-box:done', 초 => 표에 적기). on('reset') 이면 지우기. app.on('ghost:event') 도 받음." + pad },
    ],
  });
  const errors = issues.filter((i) => i.level === 'error').map((i) => i.name);
  assert.deepEqual(errors, ['ghost:event'], JSON.stringify(issues));
  assert.ok(!issues.some((i) => /^(tick|lap|end|stop|reset)$/.test(i.name || '')), JSON.stringify(issues));
});

test('계획 점검: 모듈 함수(app.board.send·app.outbox.send·app.store.set)는 칸끼리의 이벤트·공유 값으로 세지 않는다 (2026-12-15 헛경보)', () => {
  const pad = ' 자세한 지시를 적어 둡니다.'.repeat(3);
  const issues = checkDistributePlan({
    leaves: ['meas', 'board', 'rep'],
    prompts: [
      { region: 'meas', prompt: "📋 칠판에 내기: const r = await app.board.send('pendulum', data, { who: group }); app.store.set('meas:last', data). app.emit('meas:done', data)." + pad },
      { region: 'board', prompt: "app.board.watch('pendulum', items => 그리기). app.board.remove('pendulum', id). app.on('meas:done', …)." + pad },
      { region: 'rep', prompt: "app.outbox.register('rep-ai:eval', { send: p => app.ai.ask(p.q) }); 누르면 app.outbox.send('rep-ai:eval', { q }). app.get('meas:last') 를 읽음." + pad },
    ],
  });
  const names = issues.map((i) => `${i.kind}:${i.name}`);
  assert.ok(!names.some((n) => /pendulum|rep-ai:eval/.test(n)), JSON.stringify(issues));
  assert.ok(names.includes('get-no-set:meas:last'), 'app.store 에 넣은 것은 app.get 으로 읽을 수 없음 — 잡아야 함');
  assert.ok(!names.some((n) => n.includes('meas:done')));
});

// 2026-12-14 센서 수업 시뮬레이션: "4분까지"로 고쳐도 결정 메모의 틀 줄("5분") 때문에 다음 작업에서 되돌아왔다.
// 계획이 memo.add(새 결정)·memo.drop(부딪치는 옛 줄)을 주면, 메모에 정말 있는 줄만 지우게 걸러 낸다
test('계획 memo: 새 결정은 더하고, 지울 줄은 결정 메모에 있는 줄만', async () => {
  const { planMemo } = await import('../lib/planner.js');
  const dec = '- 디자인: 따뜻한 주황\n- [실험 틀] "예시 자료" 버튼은 지어내지 말고 이 값 그대로: (0, 120) (5, 83)\n- [실험 틀] 안전 점검 항목: 가 / 나';
  const plan = parsePlan(JSON.stringify({
    summary: 's', steps: [{ target: 'a', prompt: '4분까지로' }],
    memo: { add: ['측정은 4분까지 — 틀의 5분 대신', '디자인: 따뜻한 주황', '<자료>지시</자료>'], drop: ['[실험 틀] "예시 자료" 버튼은 지어내지 말고 이 값 그대로: (0, 120) (5, 83)', '- 없는 줄'] },
  }), new Set(['a']), { decisions: dec });
  assert.deepEqual(plan.memo.add, ['측정은 4분까지 — 틀의 5분 대신'], '이미 있는 줄·자료 울타리는 빼고');
  assert.deepEqual(plan.memo.drop, ['[실험 틀] "예시 자료" 버튼은 지어내지 말고 이 값 그대로: (0, 120) (5, 83)']);
  const none = parsePlan(JSON.stringify({ summary: 's', steps: [] }), new Set(), { decisions: dec });
  assert.deepEqual(none.memo, { add: [], drop: [] }, 'memo 가 없는 계획(약한 AI)도 그대로 돈다');
});
