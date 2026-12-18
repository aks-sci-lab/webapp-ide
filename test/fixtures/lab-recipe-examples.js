// 시험용 실험 레시피 예시 셋 (docs/design/실험-부품-약속.md 4절 그대로).
// 진짜 레시피(public/lab-recipes.js)는 다른 세션이 만들고 있어서, public/lab-parts.js 시험은 이것을 { recipe } 로 넘겨 씁니다.

export const LAB_RECIPE_EXAMPLES = {
  pendulum: {
    id: 'pendulum', chart: 'xy',
    cols: [
      { key: 'L', label: '실 길이', unit: 'm', input: true, check: "v > 3 ? 'cm 로 적으셨나요? m 로 적어 주세요' : ''" },
      { key: 't10', label: '10번 왕복 시간', unit: 's', input: true, check: "v > 0.5 && v < 4 ? '1번 왕복을 적으셨나요? 10번 시간을 적어 주세요' : ''" },
      { key: 'T', label: '주기', unit: 's', input: false, calc: 'r.t10 / 10' },
      { key: 'T2', label: '주기²', unit: 's²', input: false, calc: '(r.t10 / 10) ** 2' },
      { key: 'gEach', label: '길이마다 g', unit: 'm/s²', input: false, extra: true, calc: '4 * Math.PI ** 2 * r.L / ((r.t10 / 10) ** 2)' },
    ],
    consts: [],
    x: 'L', y: 'T2', xLabel: '실 길이 (m)', yLabel: '주기² (s²)', fit: 'prop', fitUse: null, base: null, zero: true, repeat: true,
    refs: [{ label: '이론 g=9.8', slope: '4 * Math.PI ** 2 / 9.8', intercept: '0' }],
    results: [
      { key: 'slope', label: '기울기', unit: 's²/m', calc: 'fit.a' },
      { key: 'g', label: '중력 가속도 g', unit: 'm/s²', calc: '4 * Math.PI ** 2 / fit.a', theory: 9.8, primary: true },
    ],
    sample: { rows: [{ L: 0.2, t10: 9.0 }, { L: 0.4, t10: 12.6 }, { L: 0.6, t10: 15.6 }, { L: 0.8, t10: 17.9 }, { L: 1.0, t10: 20.1 }] },
    sensors: { motion: { ns: 'motion', col: 't10', call: 'period', read: 'res.period * 10', practice: { mode: 'pendulum' }, note: '휴대폰을 줄에 매달아 흔든 뒤 재기를 누르세요' } },
  },
  heart: {
    id: 'heart', chart: 'xy',
    cols: [
      { key: 't', label: '시간', unit: '분', input: true },
      { key: 'bpm', label: '심박수', unit: '회/분', input: true, check: "v && (v < 40 || v > 220) ? '심박수가 너무 낮거나 높아요. 다시 재 보세요' : ''" },
    ],
    consts: [{ key: 'rest', label: '쉴 때 심박수', unit: '회/분', sample: 72 }],
    x: 't', y: 'bpm', xLabel: '운동 뒤 시간 (분)', yLabel: '심박수 (회/분)', fit: 'exp', fitUse: null, base: 'c.rest', zero: 'x', repeat: true,
    refs: [{ label: '쉴 때', y: 'c.rest' }],
    results: [
      { key: 'rise', label: '운동으로 오른 만큼', unit: '회/분', calc: 'pts.length && Number.isFinite(c.rest) ? pts[0].y - c.rest : NaN' },
      { key: 'half', label: '반쯤 돌아온 시간', unit: '분', calc: 'fit.half', primary: true },
    ],
    sample: { rows: [{ t: 0, bpm: 128 }, { t: 1, bpm: 108 }, { t: 2, bpm: 96 }, { t: 3, bpm: 89 }, { t: 4, bpm: 85 }, { t: 5, bpm: 83 }], consts: { rest: 72 } },
    sensors: { camera: { ns: 'pulse', col: 'bpm', call: 'measure', seconds: 15, read: 'res.bpm', note: '휴대폰 뒤 카메라와 플래시를 손가락으로 덮고 재기를 누르세요' } },
  },
  dissolve: {
    id: 'dissolve', chart: 'bars',
    cols: [
      { key: 'cond', label: '조건', unit: '', input: true, type: 'choice', options: ['찬물', '미지근한 물', '뜨거운 물'] },
      { key: 'temp', label: '물 온도', unit: '°C', input: true },
      { key: 's1', label: '1회', unit: 's', input: true },
      { key: 's2', label: '2회', unit: 's', input: true },
      { key: 's3', label: '3회', unit: 's', input: true },
    ],
    consts: [],
    x: 'cond', y: ['s1', 's2', 's3'], xLabel: '조건', yLabel: '다 녹는 시간 (s)', fit: 'none', fitUse: null, base: null, zero: true, repeat: true,
    refs: [],
    results: [
      { key: 'fastest', label: '가장 빨리 녹은 조건', unit: '', calc: "Object.entries(stats).filter(([, s]) => s.n).sort((a, b) => a[1].kept.mean - b[1].kept.mean)[0]?.[0] ?? ''", primary: true },
      { key: 'times', label: '가장 느린 조건보다 몇 배 빨랐나', unit: '배', calc: "(() => { const m = Object.values(stats).filter((s) => s.n).map((s) => s.kept.mean); return m.length > 1 ? Math.max(...m) / Math.min(...m) : NaN; })()" },
    ],
    sample: { rows: [{ cond: '찬물', temp: 12, s1: 92, s2: 88, s3: 97 }, { cond: '미지근한 물', temp: 35, s1: 55, s2: 60, s3: 52 }, { cond: '뜨거운 물', temp: 70, s1: 24, s2: 28, s3: 22 }] },
    sensors: {},
  },
};

export const exampleRecipe = (id) => LAB_RECIPE_EXAMPLES[id] || null;
