// 🧪 실험 틀 모음 (순수 — 브라우저·서버 공용)
// 자주 하는 과학 실험을 카드로 골라 시작한다. 틀 하나에 실험 목표·준비물·변인·측정값 표 열·그래프 모양(추세선 종류)·
// 이론값·안전 점검·실험 순서·생각해 볼 질문이 들어 있어, 길잡이는 3~4개만 묻고 나머지는 틀에서 채운다.
// 그래프 모양은 📈 app.lab 이 그대로 그릴 수 있는 것으로만: fit 'exp'(회복·식는 곡선) 'prop' 'linear' 'invsq', 막대 비교는 app.lab.bars.

export const GRAPH_SHAPES = {
  curve: { label: '회복 곡선', desc: '처음엔 빨리, 나중엔 천천히 제자리로', fit: 'exp' },
  prop: { label: '비례 (원점 지나는 곧은 선)', desc: '하나가 2배면 다른 것도 2배', fit: 'prop' },
  linear: { label: '곧은 선 (일차)', desc: '일정하게 늘거나 줄어요', fit: 'linear' },
  invsq: { label: '거리 제곱에 반비례', desc: '거리가 2배면 1/4 로', fit: 'invsq' },
  bar: { label: '조건별 막대 비교', desc: '조건마다 평균 막대와 흩어진 정도', fit: 'none' },
};

// answers: 길잡이 질문(measure·graph·flow·result)의 처음 고른 값
export const LAB_TEMPLATES = [
  {
    id: 'heart', icon: '❤', title: '운동과 심장 박동', short: '운동 전·후 심박수와 회복 곡선', subject: '생명',
    goal: '운동한 뒤 심박수가 시간에 따라 어떻게 처음으로 돌아오는지 알아보기',
    materials: ['휴대폰(카메라·플래시)', '초시계', '줄넘기 또는 제자리 뛰기 공간'],
    vars: { change: '운동 뒤 지난 시간', measure: '심박수(회/분)', same: '운동 종류와 시간, 재는 자세(앉아서)' },
    table: ['시간(분)', '심박수(회/분)'],
    graph: { shape: 'curve', x: '운동 뒤 시간 (분)', y: '심박수 (회/분)', note: '운동 전(쉴 때) 심박수를 점선으로 함께 보여 주고, 처음 심박수로 얼마나 빨리 돌아오는지(반쯤 돌아오는 데 걸린 시간) 보기' },
    safety: ['몸이 아프거나 심장·호흡이 불편한 사람은 운동 없이 재는 역할만', '뛰는 자리 둘레에 부딪칠 물건·사람이 없는지', '숨이 너무 차거나 어지러우면 바로 멈추고 앉기', '플래시가 뜨거우면 손가락을 잠깐 떼기'],
    steps: ['앉아서 1분 쉰 뒤 운동 전 심박수 재기', '제자리 뛰기 1분', '바로 0분 심박수 재기', '1분마다 5분까지 심박수 재기', '같은 방법으로 한 번 더(평균)'],
    questions: ['운동 직후와 5분 뒤 심박수 차이는 얼마인가요?', '운동을 자주 하는 사람과 회복 곡선이 어떻게 다를까요?'],
    answers: { measure: ['camera', 'timer'], graph: ['fit', 'compare', 'live'], flow: ['safety', 'steps'] },
    sample: [[0, 128], [1, 108], [2, 96], [3, 89], [4, 85], [5, 83]],
    words: /심박|심장|맥박|운동\s*(전|후|뒤)/,
  },
  {
    id: 'pendulum', icon: '🕰', title: '진자의 주기', short: '실 길이를 바꾸며 한 번 왕복 시간 재기', subject: '물리',
    goal: '진자의 실 길이와 한 번 왕복하는 시간(주기)의 관계를 알아보고 중력 가속도 구하기',
    materials: ['실', '추(같은 무게)', '스탠드', '자', '초시계'],
    vars: { change: '실 길이(m)', measure: '10번 왕복 시간 → 주기(s)', same: '추 무게, 처음 당기는 각도(15° 이하)' },
    table: ['실 길이(m)', '10번 왕복 시간(s)', '주기(s)', '주기²(s²)'],
    graph: { shape: 'prop', x: '실 길이 (m)', y: '주기² (s²)', note: '주기를 제곱해 그리면 곧은 선이 돼요. 기울기 = 4π²/g' },
    theory: { label: '중력 가속도 g', value: 9.8, unit: 'm/s²', how: 'g = 4π² ÷ 기울기, 9.8 과 비교해 오차율' },
    safety: ['추가 날아가지 않게 실을 단단히 묶었는지', '진자가 흔들리는 쪽에 사람이 없는지', '스탠드가 넘어지지 않게 책상 안쪽에'],
    steps: ['실 길이를 자로 재기(매단 곳~추 가운데)', '15° 이하로 당겼다 놓기', '10번 왕복 시간 재기', '길이를 바꿔 5번 이상', '같은 길이에서 3번 재서 평균'],
    questions: ['실 길이가 4배면 주기는 몇 배인가요?', '구한 g 가 9.8 과 다른 까닭은 무엇일까요?'],
    answers: { measure: ['type', 'motion', 'repeat', 'timer'], graph: ['fit', 'compare', 'error'], flow: ['safety', 'steps'] },
    sample: [[0.2, 0.81], [0.4, 1.6], [0.6, 2.42], [0.8, 3.2], [1.0, 4.03]],
    words: /진자|흔들이|주기/,
  },
  {
    id: 'freefall', icon: '🪂', title: '떨어지는 물체', short: '높이와 떨어지는 시간', subject: '물리',
    goal: '물체가 떨어지는 높이와 시간의 관계를 알아보고 중력 가속도 구하기',
    materials: ['깨지지 않는 공', '줄자', '초시계 또는 휴대폰 슬로 영상'],
    vars: { change: '떨어뜨리는 높이(m)', measure: '떨어지는 시간(s)', same: '같은 공, 손을 놓는 방법' },
    table: ['높이(m)', '시간(s)', '시간²(s²)'],
    graph: { shape: 'prop', x: '시간² (s²)', y: '높이 (m)', note: '시간을 제곱해 그리면 곧은 선이 돼요. 기울기 = g/2' },
    theory: { label: '중력 가속도 g', value: 9.8, unit: 'm/s²', how: 'g = 2 × 기울기, 9.8 과 비교해 오차율' },
    safety: ['높은 곳은 의자 대신 안정된 받침 위에서, 친구가 잡아 주기', '떨어지는 자리 아래에 사람이 없는지', '깨지는 물체는 쓰지 않기'],
    steps: ['높이를 줄자로 재기', '손을 펴서 그냥 놓기(던지지 않기)', '바닥에 닿을 때까지 시간 재기', '높이를 바꿔 5번 이상', '같은 높이에서 3번 재서 평균'],
    questions: ['높이가 4배면 시간은 몇 배인가요?', '종이처럼 가벼운 것은 왜 다르게 떨어질까요?'],
    answers: { measure: ['type', 'repeat', 'timer'], graph: ['fit', 'compare', 'error'], flow: ['safety', 'steps'] },
    sample: [[0.04, 0.2], [0.1, 0.49], [0.2, 0.98], [0.3, 1.47], [0.41, 2.0]],
    words: /낙하|떨어지|떨어뜨|자유\s*낙하|중력\s*가속도/,
  },
  {
    id: 'cooling', icon: '🌡', title: '식는 물의 온도', short: '시간에 따라 온도가 내려가는 곡선', subject: '화학·물리',
    goal: '뜨거운 물이 시간에 따라 어떻게 식는지, 덮개·그릇에 따라 어떻게 다른지 알아보기',
    materials: ['비커', '뜨거운 물', '온도계 또는 온도 센서', '초시계', '집게·면장갑'],
    vars: { change: '지난 시간(분)', measure: '물 온도(°C)', same: '물의 양, 처음 온도, 놓는 자리' },
    table: ['시간(분)', '온도(°C)'],
    graph: { shape: 'curve', x: '시간 (분)', y: '온도 (°C)', note: '방 온도를 점선으로 함께 보여 주고, 모둠(덮개 있음·없음)끼리 겹쳐 비교' },
    safety: ['뜨거운 물은 집게·면장갑으로 옮기기', '비커가 넘어지지 않게 책상 안쪽에', '온도계가 깨지면 손대지 말고 선생님께'],
    steps: ['방 온도 재기', '비커에 뜨거운 물 담기', '0분 온도 재기', '1분마다 10분까지 온도 재기', '덮개를 바꿔 한 번 더'],
    questions: ['처음 몇 분 동안 온도가 가장 빨리 내려갔나요?', '덮개가 있으면 곡선이 어떻게 달라지나요?'],
    answers: { measure: ['type', 'timer'], graph: ['fit', 'compare', 'live'], flow: ['safety', 'steps'] },
    sample: [[0, 80], [2, 66], [4, 55], [6, 47], [8, 41], [10, 37]],
    words: /식는|냉각|온도\s*(변화|가|를)|가열|끓는/,
  },
  {
    id: 'light', icon: '💡', title: '빛의 세기와 거리', short: '거리가 멀어지면 빛이 얼마나 약해지나', subject: '물리',
    goal: '광원에서 멀어질수록 빛의 세기가 어떻게 줄어드는지 알아보기',
    materials: ['손전등 또는 전구', '줄자', '조도계(휴대폰 조도 앱·센서)', '어두운 방'],
    vars: { change: '광원과의 거리(m)', measure: '빛의 세기(lx)', same: '같은 광원, 같은 방향, 주변 밝기' },
    table: ['거리(m)', '빛의 세기(lx)'],
    graph: { shape: 'invsq', x: '거리 (m)', y: '빛의 세기 (lx)', note: '거리가 2배면 세기가 1/4 이 되는지 보기(거리 제곱에 반비례 추세선)' },
    safety: ['광원을 눈으로 바로 보지 않기', '전구가 뜨거우니 만지지 않기', '어두운 방에서 전선에 걸려 넘어지지 않게 정리'],
    steps: ['방을 어둡게 하고 주변 밝기 재기', '광원에서 0.2 m 떨어져 재기', '0.2 m 씩 멀어지며 1 m 까지', '같은 거리에서 3번 재서 평균'],
    questions: ['거리가 2배일 때 세기는 몇 분의 1 이 되었나요?', '주변 밝기를 빼야 하는 까닭은 무엇일까요?'],
    answers: { measure: ['type', 'light', 'repeat'], graph: ['fit', 'compare'], flow: ['safety', 'steps'] },
    sample: [[0.2, 2500], [0.4, 640], [0.6, 280], [0.8, 160], [1.0, 100]],
    words: /빛\s*의?\s*세기|조도|밝기|광원/,
  },
  {
    id: 'spring', icon: '🌀', title: '용수철 늘어남', short: '매단 무게와 늘어난 길이', subject: '물리',
    goal: '용수철에 매단 무게와 늘어난 길이의 관계(훅의 법칙) 알아보기',
    materials: ['용수철', '추(10 g 여러 개)', '스탠드', '자'],
    vars: { change: '매단 추의 무게(g)', measure: '늘어난 길이(cm)', same: '같은 용수철, 자 읽는 눈높이' },
    table: ['추 무게(g)', '늘어난 길이(cm)'],
    graph: { shape: 'prop', x: '추 무게 (g)', y: '늘어난 길이 (cm)', note: '원점을 지나는 곧은 선인지, 너무 많이 매달면 선에서 벗어나는지 보기' },
    safety: ['추가 떨어져 발을 다치지 않게 아래를 비우기', '용수철을 너무 많이 늘이지 않기(원래대로 안 돌아와요)', '스탠드가 넘어지지 않게'],
    steps: ['아무것도 안 매단 길이 재기', '추를 하나씩 더 매달며 길이 재기', '늘어난 길이 = 잰 길이 − 처음 길이', '추를 빼며 다시 재서 평균'],
    questions: ['무게가 2배면 늘어난 길이도 2배인가요?', '어디서부터 곧은 선에서 벗어났나요?'],
    answers: { measure: ['type', 'repeat'], graph: ['fit', 'compare'], flow: ['safety', 'steps'] },
    sample: [[0, 0], [10, 1.9], [20, 4.1], [30, 6.0], [40, 8.1], [50, 9.9]],
    words: /용수철|스프링|훅의?\s*법칙|탄성/,
  },
  {
    id: 'dissolve', icon: '🧂', title: '조건에 따른 녹는 시간', short: '물 온도·젓기 조건별로 막대 비교', subject: '화학',
    goal: '물 온도(또는 젓기)에 따라 각설탕·소금이 다 녹는 시간이 어떻게 다른지 비교하기',
    materials: ['비커 3개', '찬물·미지근한 물·뜨거운 물', '각설탕', '초시계', '온도계'],
    vars: { change: '물 온도(조건)', measure: '다 녹는 시간(s)', same: '물의 양, 각설탕 크기, 젓는 방법' },
    table: ['조건', '1회(s)', '2회(s)', '3회(s)'],
    graph: { shape: 'bar', x: '조건', y: '다 녹는 시간 (s)', note: '조건마다 평균 막대와 흩어진 정도(±표준편차), 각 회 값은 점으로' },
    conditions: ['찬물', '미지근한 물', '뜨거운 물'],
    safety: ['뜨거운 물은 집게·면장갑으로', '실험한 것은 먹지 않기', '유리 젓개가 깨지지 않게 살살'],
    steps: ['비커마다 같은 양의 물 담고 온도 재기', '각설탕을 넣는 순간 시간 재기 시작', '다 녹으면 멈추고 적기', '조건마다 3번씩'],
    questions: ['어느 조건이 가장 빨리 녹았나요?', '세 번 잰 값이 많이 다른 조건은 왜 그럴까요?'],
    answers: { measure: ['type', 'repeat', 'timer'], graph: ['compare'], flow: ['safety', 'steps'] },
    sample: [['찬물', [92, 88, 97]], ['미지근한 물', [55, 60, 52]], ['뜨거운 물', [24, 28, 22]]],
    words: /녹는|용해|녹이|조건\s*(별|에\s*따른)/,
  },
];

export const labTemplate = (id) => LAB_TEMPLATES.find((t) => t.id === id) || null;

// 한 줄 설명에 맞는 실험 틀 (없으면 null) — "카메라로 심장박동 재는 실험 앱" → heart
export function detectTemplate(text) {
  const t = String(text || '');
  if (!t.trim()) return null;
  return LAB_TEMPLATES.find((x) => x.words.test(t)) || null;
}

// 요청서에 들어갈 줄 (화면 id 별) — prep·measure·analysis·report
export function templateItems(tpl) {
  const t = typeof tpl === 'string' ? labTemplate(tpl) : tpl;
  if (!t) return {};
  const g = GRAPH_SHAPES[t.graph.shape];
  const graphLine = t.graph.shape === 'bar'
    ? `조건별 막대 비교 그래프(app.lab.bars): 가로 ${t.graph.x}${t.conditions ? `(${t.conditions.join('·')})` : ''}, 세로 ${t.graph.y}. ${t.graph.note}`
    : `${g.label} 그래프: 가로 ${t.graph.x}, 세로 ${t.graph.y}, 추세선 '${g.fit}'(app.lab). ${t.graph.note}`;
  return {
    prep: [
      `실험 "${t.title}" — 목표: ${t.goal}`,
      `준비물: ${t.materials.join(', ')}`,
      `안전 점검(모두 체크해야 측정 시작): ${t.safety.join(' / ')}`,
      `실험 순서: ${t.steps.map((s, i) => `${i + 1}) ${s}`).join(' ')}`,
    ],
    measure: [`측정값 표 열: ${t.table.join(' · ')}${t.conditions ? ` (조건: ${t.conditions.join('·')})` : ''}`],
    analysis: [graphLine, ...(t.theory ? [`이론값 비교: ${t.theory.how} (${t.theory.label} = ${t.theory.value} ${t.theory.unit})`] : [])],
    report: [`변인 정리: 바꾼 것 ${t.vars.change} · 잰 것 ${t.vars.measure} · 같게 한 것 ${t.vars.same}`, `생각해 볼 질문: ${t.questions.join(' / ')}`],
  };
}

// AI 가 늘 읽는 결정 메모 줄 (요청서에 있는 것을 짧게)
export function templateDecisionLines(tpl) {
  const t = typeof tpl === 'string' ? labTemplate(tpl) : tpl;
  if (!t) return [];
  const g = GRAPH_SHAPES[t.graph.shape];
  return [
    `- [실험 틀] ${t.title}: 표 열 ${t.table.join(' · ')} — 열 이름·단위를 그대로 쓸 것`,
    t.graph.shape === 'bar'
      ? `- [실험 틀] 그래프는 app.lab.bars 로 조건별 평균 막대(±표준편차)와 각 회 점. 가로 ${t.graph.x}, 세로 ${t.graph.y}`
      : `- [실험 틀] 그래프는 app.lab.chart 에 fit '${g.fit}' (${g.label}). 가로 ${t.graph.x}, 세로 ${t.graph.y}`,
    `- [실험 틀] 안전 점검 항목: ${t.safety.join(' / ')} (교사가 고칠 수 있게)`,
    ...(t.theory ? [`- [실험 틀] 이론값: ${t.theory.how}`] : []),
  ];
}

export function upsertTemplateDecisions(decisions, tpl) {
  const kept = String(decisions || '').split('\n').filter((l) => !/\[실험 틀\]/.test(l)).join('\n').trim();
  const lines = templateDecisionLines(tpl);
  if (!lines.length) return kept ? `${kept}\n` : '';
  return `${kept ? `${kept}\n` : ''}${lines.join('\n')}\n`;
}

// 카드에 보이는 작은 그래프 모양 그림 (SVG 글자) — 예시 값으로
export function shapeSvg(tpl, w = 120, h = 64) {
  const t = typeof tpl === 'string' ? labTemplate(tpl) : tpl;
  if (!t) return '';
  const pad = 6;
  if (t.graph.shape === 'bar') {
    const means = t.sample.map(([, v]) => v.reduce((a, b) => a + b, 0) / v.length);
    const max = Math.max(...means) * 1.15;
    const bw = (w - pad * 2) / means.length;
    const bars = means.map((m, i) => {
      const bh = (m / max) * (h - pad * 2);
      return `<rect x="${(pad + i * bw + bw * 0.18).toFixed(1)}" y="${(h - pad - bh).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${bh.toFixed(1)}" rx="2"/>`;
    }).join('');
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path class="ax" d="M${pad} ${pad}V${h - pad}H${w - pad}"/>${bars}</svg>`;
  }
  const xs = t.sample.map((p) => p[0]);
  const ys = t.sample.map((p) => p[1]);
  // 곡선은 0 부터 그리면 납작해 보여서 가장 작은 값 조금 아래부터
  const x0 = Math.min(0, ...xs), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const y0 = t.graph.shape === 'curve' ? Math.min(...ys) - (y1 - Math.min(...ys)) * 0.25 : Math.min(0, ...ys);
  const px = (x) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - pad * 2);
  const py = (y) => h - pad - ((y - y0) / (y1 - y0 || 1)) * (h - pad * 2);
  const line = t.sample.map(([x, y], i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)} ${py(y).toFixed(1)}`).join('');
  const dots = t.sample.map(([x, y]) => `<circle cx="${px(x).toFixed(1)}" cy="${py(y).toFixed(1)}" r="2.6"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path class="ax" d="M${pad} ${pad}V${h - pad}H${w - pad}"/><path class="fit" d="${line}"/>${dots}</svg>`;
}
