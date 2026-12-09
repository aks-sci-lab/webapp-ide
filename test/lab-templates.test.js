// 🧪 실험 틀 카드 + 짧은 실험 길잡이 + app.lab 회복 곡선·역제곱·막대 비교
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime } from '../public/skills.js';
import { LAB_TEMPLATES, GRAPH_SHAPES, detectTemplate, templateItems, upsertTemplateDecisions, shapeSvg, sampleText } from '../public/lab-templates.js';
import { buildSpec, labQuestions, templateAnswers, questionsFor, normalizeSpec, specToWorkload, KIND_QUESTIONS, suggestDesign } from '../public/guide.js';

function labSandbox() {
  const win = { document: { title: '실험', body: null, addEventListener() {} }, console, Blob, setTimeout, clearTimeout, addEventListener() {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['labGraph'] })}`, win);
  return win.__ideApp.lab;
}

test('실험 틀: 자주 하는 실험 6개 이상, 틀마다 표 열에 단위·그래프 모양·안전 점검·순서·질문 답이 맞는 보기', () => {
  assert.ok(LAB_TEMPLATES.length >= 6);
  for (const id of ['heart', 'pendulum', 'freefall', 'cooling', 'light']) assert.ok(LAB_TEMPLATES.some((t) => t.id === id), id);
  for (const t of LAB_TEMPLATES) {
    assert.ok(GRAPH_SHAPES[t.graph.shape], `${t.id} 그래프 모양`);
    assert.ok(t.table.slice(t.graph.shape === 'bar' ? 1 : 0).every((c) => /\(.+\)/.test(c)), `${t.id} 표 열에 단위`);
    assert.match(t.graph.y, /\(.+\)/, `${t.id} 세로축 단위`);
    assert.ok(t.safety.length >= 3 && t.steps.length >= 3 && t.questions.length >= 2);
    for (const [q, ids] of Object.entries(t.answers)) {
      const qq = KIND_QUESTIONS.lab.find((x) => x.id === q);
      for (const id of ids) assert.ok(qq.options.some((o) => o.id === id), `${t.id} ${q}:${id}`);
    }
    assert.match(shapeSvg(t), /^<svg/);
  }
  // 심장 박동 실험에 보안경·장갑은 나오지 않는다
  assert.ok(!LAB_TEMPLATES.find((t) => t.id === 'heart').safety.join().match(/보안경|장갑/));
  assert.ok(LAB_TEMPLATES.some((t) => t.graph.shape === 'bar') && LAB_TEMPLATES.some((t) => t.graph.shape === 'curve'));
});

test('실험 틀: 한 줄 설명에서 알맞은 틀 찾기', () => {
  assert.equal(detectTemplate('카메라로 심장박동 재는 실험 앱')?.id, 'heart');
  assert.equal(detectTemplate('진자 길이와 주기 실험')?.id, 'pendulum');
  assert.equal(detectTemplate('공이 떨어지는 시간 재기')?.id, 'freefall');
  assert.equal(detectTemplate('뜨거운 물이 식는 온도 변화')?.id, 'cooling');
  assert.equal(detectTemplate('빛의 세기와 거리')?.id, 'light');
  assert.equal(detectTemplate('모둠별 실험 결과 기록'), null);
});

test('짧은 길잡이: 틀을 고르면 3개, 아니면 4개만 묻고 나머지는 틀·추천으로 채운다', () => {
  assert.deepEqual(labQuestions('heart').map((q) => q.id), ['measure', 'result', 'use']);
  assert.deepEqual(labQuestions('').map((q) => q.id), ['measure', 'graph', 'result', 'use']);
  assert.ok(!questionsFor('lab').some((q) => q.id === 'who' || q.id === 'device'), '실험은 누가·기기를 한 질문으로');
  const spec = buildSpec({ kind: 'lab', template: 'heart', answers: { ...templateAnswers('heart'), use: ['groupPhone'] }, questions: labQuestions('heart') });
  assert.equal(spec.template, 'heart');
  assert.match(spec.title, /심장 박동/);
  const all = spec.screens.flatMap((s) => s.items.map((i) => i.text)).join('\n');
  assert.match(all, /시간\(분\) · 심박수\(회\/분\)/);
  assert.match(all, /회복 곡선 그래프/);
  assert.match(all, /뛰는 자리/);
  assert.match(all, /손가락을 덮어/, '틀이 고른 측정 방법(카메라)');
  assert.ok(!/보안경/.test(all), '일반 안전 줄(보안경 예시)은 틀 줄로 바뀐다');
  assert.ok(spec.skills.includes('labGraph') && spec.skills.includes('cameraPulse') && spec.skills.includes('backup'));
  assert.ok(spec.notes.some((n) => /휴대폰 세로/.test(n)));
  assert.equal(suggestDesign({ use: ['groupPhone'] }, 'lab').nav, 'bottom');
  // 저장했다 다시 읽어도 틀이 남고, AI 에게 가는 요구사항에 틀이 적힌다
  assert.equal(normalizeSpec(JSON.parse(JSON.stringify(spec))).template, 'heart');
  assert.match(specToWorkload(spec), /실험 틀: ❤ 운동과 심장 박동/);
  const bar = buildSpec({ kind: 'lab', template: 'dissolve', answers: templateAnswers('dissolve') });
  assert.match(bar.screens.flatMap((s) => s.items.map((i) => i.text)).join('\n'), /app\.lab\.bars/);
});

test('실험 틀: 결정 메모 [실험 틀] 줄 넣기·바꾸기·빼기', () => {
  const a = upsertTemplateDecisions('- 다른 결정\n', 'pendulum');
  assert.match(a, /\[실험 틀\] 진자의 주기/);
  assert.match(a, /fit 'prop'/);
  assert.match(a, /- 다른 결정/);
  const b = upsertTemplateDecisions(a, 'dissolve');
  assert.ok(!/진자/.test(b) && /app\.lab\.bars/.test(b));
  assert.equal(upsertTemplateDecisions(b, ''), '- 다른 결정\n');
  assert.ok(templateItems('light').analysis[0].includes("'invsq'"));
  assert.match(upsertTemplateDecisions('', 'heart'), /꼭 base: 쉴 때 심박수/);
  assert.match(upsertTemplateDecisions('', 'cooling'), /꼭 base: 방 온도/);
});

test('📈 app.lab: 회복 곡선(exp)·거리 제곱 반비례(invsq) 맞춤', () => {
  const lab = labSandbox();
  const f = (x) => 72 + 50 * Math.exp(-x / 1.5);
  const pts = [0, 1, 2, 3, 4, 5, 6].map((x) => ({ x, y: f(x) }));
  const e = lab.fit(pts, 'exp');
  assert.equal(e.type, 'exp');
  assert.ok(Math.abs(e.base - 72) < 0.5, `base ${e.base}`);
  assert.ok(Math.abs(e.tau - 1.5) < 0.05, `tau ${e.tau}`);
  assert.ok(e.r2 > 0.999);
  assert.match(e.eq, /e\^\(−x\//);
  const given = lab.fit(pts, '회복', { base: 72 });
  assert.ok(Math.abs(given.a - 50) < 0.01);
  // 데워지는 쪽(아래에서 위로 다가감)도
  const up = lab.fit([0, 1, 2, 3, 4, 5].map((x) => [x, 25 - 15 * Math.exp(-x / 2)]), 'exp');
  assert.ok(Math.abs(up.base - 25) < 0.3 && up.a < 0);
  assert.match(lab.fit([[0, 1], [1, 2]], 'exp').err, /3개/);
  const inv = lab.fit([[0.2, 2500], [0.4, 625], [0.5, 400], [1, 100]], 'invsq');
  assert.ok(Math.abs(inv.a - 100) < 1e-6 && inv.r2 > 0.999);
  assert.match(inv.eq, /\/ x²/);
  assert.equal(typeof lab.bars, 'function');
});

test('예시 자료 글: 그래프 점이 아니라 표에 넣는 열 차례로 (진자 10번 왕복 시간·낙하 시간·빛 1회 값)', () => {
  const t = (id) => LAB_TEMPLATES.find((x) => x.id === id);
  const pen = sampleText(t('pendulum'));
  assert.match(pen, /실 길이\(m\) → 10번 왕복 시간\(s\)/);
  assert.match(pen, /0\.2 → 9\.0, 0\.4 → 12\.6/, pen);
  assert.ok(!pen.includes('0.81'), '주기² 값을 표 입력처럼 주지 않는다');
  const ff = sampleText(t('freefall'));
  assert.match(ff, /높이\(m\) → 시간\(s\): 0\.2 → 0\.20, 0\.49 → 0\.32/, ff);
  const li = sampleText(t('light'));
  assert.match(li, /거리\(m\) → 빛의 세기\(lx\): 0\.2 → 2500/);
  assert.match(li, /비워 두고 평균은 있는 값으로/);
  // 표 열이 그래프 축과 같은 틀은 그대로, sample 자체는 바뀌지 않음 (카드 그림이 씀)
  assert.match(sampleText(t('cooling')), /\(0, 80\)/);
  assert.deepEqual(t('pendulum').sample[0], [0.2, 0.81]);
  // 표 열 이름은 틀의 table 에 있는 것
  for (const x of LAB_TEMPLATES.filter((y) => y.sampleTable)) for (const c of x.sampleTable.cols) assert.ok(x.table.includes(c), `${x.id} ${c}`);
});

// LED 플랑크 실험 시뮬(2026-12-09): 태블릿 + 전자칠판을 함께 고르고, AI 보고서 쓰기를 고를 수 있어야 한다
test('실험 길잡이: 누가 어디서는 여러 개, 결과에 AI 와 보고서 쓰기', async () => {
  const { questionsFor } = await import('../public/guide.js');
  const qs = questionsFor('lab');
  const use = qs.find((q) => q.id === 'use');
  assert.equal(use.type, 'many');
  assert.ok(['tablet', 'board'].every((id) => use.options.some((o) => o.id === id)));
  const ai = qs.find((q) => q.id === 'result').options.find((o) => o.id === 'aiReport');
  assert.ok(ai && ai.skills.includes('aiChat') && /붙여넣/.test(ai.feature) && /디펜스/.test(ai.feature));
});
