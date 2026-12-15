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
  assert.match(bar.screens.flatMap((s) => s.items.map((i) => i.text)).join('\n'), /조건별 막대 비교 그래프/);
  assert.doesNotMatch(bar.screens.flatMap((s) => s.items.map((i) => i.text)).join('\n'), /app\.lab/, '요청서 카드에는 코드 낱말 없이');
});

test('실험 틀: 결정 메모 [실험 틀] 줄 넣기·바꾸기·빼기', () => {
  const a = upsertTemplateDecisions('- 다른 결정\n', 'pendulum');
  assert.match(a, /\[실험 틀\] 진자의 주기/);
  assert.match(a, /fit 'prop'/);
  assert.match(a, /- 다른 결정/);
  const b = upsertTemplateDecisions(a, 'dissolve');
  assert.ok(!/진자/.test(b) && /app\.lab\.bars/.test(b));
  assert.equal(upsertTemplateDecisions(b, ''), '- 다른 결정\n');
  assert.ok(templateItems('light').analysis[0].includes('거리 제곱에 반비례하는 곡선'));
  assert.match(upsertTemplateDecisions('', 'light'), /fit 'invsq'/, 'AI 가 읽는 메모에는 그래프 이름 그대로');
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

// 실험 틀 2개 더(2026-12-09): 수레 운동(속력·가속도)·LED 로 플랑크 상수 구하기 → 모두 9개
test('실험 틀 9개: 수레 운동·LED 플랑크 상수 틀을 한 줄 설명에서 찾고, 다른 틀의 말은 빼앗지 않는다', () => {
  assert.equal(LAB_TEMPLATES.length, 9);
  assert.equal(new Set(LAB_TEMPLATES.map((t) => t.id)).size, 9);
  for (const [text, id] of [
    ['초음파 거리 센서(블루투스)로 수레 가속도 실험', 'cart'], ['빗면을 내려가는 수레', 'cart'], ['속력 측정 실험', 'cart'], ['가속도 구하기 실험', 'cart'],
    ['LED 로 플랑크 상수 구하기', 'led'], ['엘이디 문턱 전압 재기', 'led'], ['플랑크 상수 실험', 'led'], ['led 색깔별 문턱전압', 'led'],
    // 먼저 있던 틀이 그대로 이긴다
    ['자유 낙하 실험', 'freefall'], ['중력 가속도 구하기', 'freefall'], ['진자 주기로 중력 가속도 구하기', 'pendulum'],
    ['빛 밝기 거리 실험', 'light'], ['LED 밝기와 거리', 'light'], ['카메라로 심장박동 재는 실험 앱', 'heart'],
  ]) assert.equal(detectTemplate(text)?.id, id, text);
  // 휴대폰 가속도 센서·소리의 속력·영어 낱말 속 led 는 틀로 잡지 않는다
  for (const text of ['휴대폰 가속도 센서 실험', '소리의 속력 재기', 'called 실험', '모둠별 실험 결과 기록']) assert.equal(detectTemplate(text), null, text);
});

test('수레 운동 틀: 예시 값이 식(d = ½·a·t²)과 맞고, 표에는 시간·이동 거리로, 센서는 distance 연습 장치', () => {
  const lab = labSandbox();
  const t = LAB_TEMPLATES.find((x) => x.id === 'cart');
  assert.equal(t.graph.shape, 'prop');
  const f = lab.fit(t.sample, GRAPH_SHAPES[t.graph.shape].fit);
  const a = 2 * f.a; // 기울기 = a/2
  assert.ok(Math.abs(f.a - 23.0) < 0.05, `기울기 ${f.a}`);
  assert.ok(Math.abs(a - 46.0) < 0.1, `가속도 ${a}`);
  assert.ok(f.r2 > 0.998, `R² ${f.r2}`);
  // 이론값 980 × 5 ÷ 100 = 49 cm/s², 마찰 때문에 조금 작게: 오차율 약 6.1%
  assert.equal(t.theory.value, 980 * 5 / 100);
  assert.ok(Math.abs(lab.errorRate(a, t.theory.value) - 6.1) < 0.1);
  assert.ok(a < t.theory.value);
  // 점마다 a = 2d/t² 도 이론값보다 조금 작은 범위
  for (const [t2, d] of t.sample) assert.ok(2 * d / t2 > 44 && 2 * d / t2 < 49, `${t2}`);
  const txt = sampleText(t);
  assert.match(txt, /시간\(s\) → 이동 거리\(cm\): 0\.4 → 3\.8, 0\.6 → 8\.2, 0\.8 → 14\.9, 1\.0 → 22\.8, 1\.2 → 33\.3, 1\.4 → 45\.0/, txt);
  assert.match(txt, /가속도 약 46\.0 cm\/s², 오차율 약 6\.1%/);
  const items = templateItems('cart');
  assert.match(items.measure[0], /시간\(s\) · 이동 거리\(cm\) · 시간²\(s²\) · 구간 속력\(cm\/s\)/);
  assert.ok(items.analysis[0].includes('원점을 지나는 곧은 선(비례)') && /기울기 = a\/2/.test(items.analysis[0]));
  assert.ok(!items.analysis[0].includes("'prop'"), '요청서 카드에는 코드 낱말 없이');
  assert.match(items.analysis.join('\n'), /980 × 한쪽 높이 ÷ 빗면 길이/);
  // 요청서(사람이 읽음)에는 쉬운 말만, 결정 메모(AI 가 읽음)에 연습 장치 종류
  const sensorLine = items.measure.find((l) => /^센서 장치로 잴 때/.test(l));
  assert.ok(sensorLine && !/app\.|practice/.test(sensorLine), sensorLine);
  const memo = upsertTemplateDecisions('- 다른 결정\n', 'cart');
  assert.match(memo, /\[실험 틀\] 수레 운동/);
  assert.match(memo, /fit 'prop'/);
  assert.match(memo, /app\.ble\.practice\('distance'\)/);
  assert.match(memo, /블루투스\(app\.ble\)가 켜져 있을 때만/);
  assert.ok(!/practice/.test(upsertTemplateDecisions(memo, 'pendulum')), '센서 줄이 없는 틀로 바꾸면 빠진다');
  const spec = buildSpec({ kind: 'lab', template: 'cart', answers: templateAnswers('cart') });
  assert.ok(spec.skills.includes('bluetooth') && spec.skills.includes('labGraph'));
});

test('LED 플랑크 상수 틀: 예시 값의 일차 추세선 기울기 × 16.02 ≈ 6.63, 절편이 있어 비례가 아니라 일차', () => {
  const lab = labSandbox();
  const t = LAB_TEMPLATES.find((x) => x.id === 'led');
  assert.equal(t.graph.shape, 'linear');
  // 진동수(×10¹⁴ Hz) = 3000 ÷ 파장(nm)
  const nm = [630, 590, 525, 470, 405];
  t.sample.forEach(([f], i) => assert.ok(Math.abs(f - 3000 / nm[i]) < 0.0006, `${nm[i]} nm`));
  const f = lab.fit(t.sample, 'linear');
  assert.ok(Math.abs(f.a - 0.414) < 0.001, `기울기 ${f.a}`);
  assert.ok(Math.abs(f.b + 0.25) < 0.01, `절편 ${f.b}`);
  assert.ok(f.r2 > 0.998);
  // h = e × 기울기 = 1.602×10⁻¹⁹ C × (기울기 V ÷ 10¹⁴ Hz) → ×10⁻³⁴ J·s 로는 기울기 × 16.02
  const h = f.a * 16.02;
  assert.ok(Math.abs(1.602e-19 * f.a / 1e14 - h * 1e-34) < 1e-40);
  assert.ok(Math.abs(h - 6.63) < 0.01, `h ${h}`);
  assert.equal(t.theory.value, 6.626);
  assert.ok(lab.errorRate(h, t.theory.value) < 0.5);
  // 원점을 지나는 선(비례)으로 맞추면 기울기가 달라진다 — 그래서 일차
  assert.ok(Math.abs(lab.fit(t.sample, 'prop').a * 16.02 - 6.626) > 0.3);
  const txt = sampleText(t);
  assert.match(txt, /파장\(nm\) → 문턱 전압\(V\): 630 → 1\.73, 590 → 1\.84, 525 → 2\.12, 470 → 2\.38, 405 → 2\.82/, txt);
  const items = templateItems('led');
  assert.ok(items.analysis[0].includes('곧은 선(일차)') && /절편/.test(items.analysis[0]));
  assert.match(items.analysis.join('\n'), /기울기 × 16\.02/);
  assert.match(items.prep.join('\n'), /저항\(220 Ω 이상\)/);
  const memo = upsertTemplateDecisions('', 'led');
  assert.match(memo, /fit 'linear'/);
  assert.match(memo, /app\.ble\.practice\('voltage'\)/);
  // 처음 고른 측정 방법은 손으로 적기 (센서는 고르면 켜짐)
  const spec = buildSpec({ kind: 'lab', template: 'led', answers: templateAnswers('led') });
  assert.ok(!spec.skills.includes('bluetooth') && spec.skills.includes('labGraph'));
  assert.match(specToWorkload(spec), /실험 틀: 🔆 LED 로 플랑크 상수 구하기/);
});

test('실험 틀의 연습 장치 종류는 📶 블루투스 모듈에 있는 것만', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../public/modules/bluetooth.js', import.meta.url), 'utf8');
  const withSensor = LAB_TEMPLATES.filter((t) => t.sensor);
  assert.deepEqual(withSensor.map((t) => t.id), ['cart', 'led']);
  for (const t of withSensor) {
    assert.match(src, new RegExp(`\\n\\s+${t.sensor.kind}: \\(t`), t.sensor.kind);
    assert.ok(t.sensor.how.includes(`app.ble.practice('${t.sensor.kind}')`));
    assert.ok(!/app\.|practice|fit/.test(t.sensor.easy), '요청서 줄은 쉬운 말로');
  }
});

// 2026-12-14 센서 수업 시뮬레이션: 틀의 처음 값이 "그대로 쓸 것"으로 결정 메모에 남아, 선생님이 고친 요청서와 계속 부딪쳤다
test('실험 틀: 선생님이 요청서에서 고친 틀 줄은 결정 메모에서도 "요청서대로"로', async () => {
  const { templateDecisionLines } = await import('../public/lab-templates.js');
  const items = Object.values(templateItems('heart')).flat();
  const same = templateDecisionLines('heart', { items });
  assert.match(same[0], /요청서·선생님 말을 따르세요/, '맨 앞에 무엇이 먼저인지');
  assert.ok(same.some((l) => /안전 점검 항목:/.test(l)));
  assert.ok(same.some((l) => /예시 자료" 버튼은 지어내지 말고 이 값 그대로/.test(l)));
  const edited = items
    .map((l) => (l.startsWith('안전 점검(') ? '안전 점검: 몸이 아픈 학생은 쉬기' : l))
    .map((l) => (l.startsWith('"예시 자료"') ? '"예시 자료" 버튼: (0, 120) (4, 85)' : l))
    .map((l) => (l.startsWith('측정값 표 열') ? '측정값 표 열: 지난 시간(분:초) · 심박수(회/분)' : l));
  const memo = templateDecisionLines('heart', { items: edited }).join('\n');
  assert.doesNotMatch(memo, /안전 점검 항목:/, '고친 안전 점검 줄은 메모에서 뺀다');
  assert.match(memo, /안전 잠금/, '안전 점검 자체는 남았으니 잠금은 그대로');
  assert.match(memo, /고친 요청서의 예시 자료 줄 값 그대로/);
  assert.match(memo, /표 열·단위는 선생님이 고친 요청서대로/);
  assert.doesNotMatch(memo, /\(5, /, '틀의 예시 값(5분)이 메모에 남지 않는다');
  // 안전 점검 줄을 아예 뺐으면 잠금 줄도 뺀다
  const noSafety = templateDecisionLines('heart', { items: items.filter((l) => !l.startsWith('안전 점검(')) }).join('\n');
  assert.doesNotMatch(noSafety, /안전 잠금/);
  // 결론 문장을 대신 넣어 주는 단추는 만들지 않는다
  assert.doesNotMatch(items.join('\n'), /결론 첫 문장을 만들어 주는 버튼/);
  assert.match(memo, /결론 칸에 문장을 대신 써 넣는 단추는 만들지 말고/);
});

// 2026-12-14 중화 반응 시뮬레이션: 틀이 없는 "✏️ 다른 실험"은 요청서에 실험 내용이 하나도 없었다
test('틀 없는 실험: 적어 준 실험이 요청서 첫 화면 맨 위 줄로, 짧으면 앱 이름으로도', () => {
  const long = buildSpec({ kind: 'lab', oneLiner: '중화 반응: 묽은 염산 20 mL 에 수산화 나트륨 수용액을 2 mL 씩 넣으며 온도 재기' });
  assert.match(long.screens[0].items[0].text, /^실험: 중화 반응: 묽은 염산 20 mL/);
  assert.match(long.screens[0].items[0].text, /측정값 표 열/);
  assert.equal(long.title, '실험 수업 도우미', '긴 글은 이름으로 쓰지 않는다');
  assert.equal(buildSpec({ kind: 'lab', oneLiner: '중화 반응' }).title, '중화 반응 실험');
  assert.equal(buildSpec({ kind: 'lab', oneLiner: '산과 염기의 중화 실험' }).title, '산과 염기의 중화 실험');
  // 틀을 고르면 틀 줄이 대신한다
  const withTpl = buildSpec({ kind: 'lab', template: 'heart', oneLiner: '심장 박동', answers: templateAnswers('heart') });
  assert.ok(!withTpl.screens.flatMap((s) => s.items).some((it) => /^실험: /.test(it.text)));
  assert.ok(!buildSpec({ kind: 'lab' }).screens.flatMap((s) => s.items).some((it) => /^실험: /.test(it.text)), '적은 말이 없으면 줄도 없음');
});
