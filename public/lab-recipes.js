// ⚡ 실험 계산 레시피 (순수 — 브라우저·서버 공용)
// 실험 틀(lab-templates.js) 9개마다 "표 열·계산 열·그래프·결과 값·센서로 넣는 법"을 문장이 아니라 **식**으로 적어 둡니다.
// 미리 만든 실험 칸 부품(public/lab-parts.js)이 이 식을 그대로 칸 코드에 끼워 넣습니다. 식은 우리가 쓴 글이라 사람 입력이 아닙니다.
// 모양과 이름은 docs/design/실험-부품-약속.md 4절을 따릅니다.
//
// 식 규칙: 한 줄 JS 식 (문장·세미콜론·함수 선언 없음). Math.*·배열/객체 메서드만 쓰고 바깥 이름은 쓰지 않습니다.
//   열 calc·check:   r(같은 줄 r.key)·c(모둠 상수 c.key)·prev(바로 윗줄, 없으면 null) · check 는 v(이 칸 값)
//   결과 calc:       fit(app.lab.fit 결과)·c·pts([{x,y}] 같은 x 평균, x 차례)·rows·stats(bars: { 조건: app.lab.stats(…) })
//   fitUse·refs:     r·c / c
// 빈칸은 NaN·''·null 어느 쪽으로 와도 견디게 num/평균 식을 방어적으로 썼습니다.
//
// 약속 문서에 더한 것 (모두 "있으면 쓰고 없으면 무시"해도 되는 것):
//   Sensor.usesConsts: true  → read 식이 c(모둠 상수)도 씁니다 — new Function('res', 'c', …) 로 만들어 부르세요
//   Sensor.fillNext: [열key…] → 여러 번 잰 열(1·2·3회)이면 비어 있는 첫 칸에 넣기 (없으면 Sensor.col 하나)

import { LAB_TEMPLATES } from './lab-templates.js';

export const RECIPE_VERSION = 1;

// 여러 번 잰 칸에서 숫자인 것만 평균 (빈칸은 건너뜀, 하나도 없으면 NaN)
const mean = (...refs) => `(() => { const a = [${refs.join(', ')}].filter((x) => x !== '' && x != null && Number.isFinite(+x)).map(Number); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN; })()`;
// 같은 줄 값들 가운데 숫자인 것 (check 에서)
const nums = (...refs) => `[${refs.join(', ')}].filter((x) => x !== '' && x != null && Number.isFinite(+x)).map(Number)`;
// 블루투스 장치가 보낸 줄 { 장치id: { 이름: 값 } } 에서 그 이름의 첫 숫자 (app.ble.latest() 모양)
const bleVal = (name) => `Object.values(res || {}).map((x) => x && x[${JSON.stringify(name)}]).find((x) => Number.isFinite(x))`;
// 로그-로그 직선의 기울기 = 거듭제곱의 지수 (pts 로 직접 계산 — 바깥 함수 없이)
const EXPONENT = '(() => { const q = pts.filter((p) => p.x > 0 && p.y > 0); if (q.length < 2) return NaN; const lx = q.map((p) => Math.log(p.x)); const ly = q.map((p) => Math.log(p.y)); const mx = lx.reduce((s, v) => s + v, 0) / q.length; const my = ly.reduce((s, v) => s + v, 0) / q.length; let sxy = 0; let sxx = 0; lx.forEach((v, i) => { sxy += (v - mx) * (ly[i] - my); sxx += (v - mx) ** 2; }); return sxx ? sxy / sxx : NaN; })()';

export const LAB_RECIPES = {
  // 🕰 진자: 주기² 대 실 길이의 기울기 → g = 4π² ÷ 기울기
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
    sensors: {
      motion: { ns: 'motion', col: 't10', call: 'period', read: 'res.period * 10', practice: { mode: 'pendulum' }, note: '휴대폰을 줄에 매달아 흔든 뒤 재기를 누르세요' },
    },
  },

  // ❤ 운동과 심장 박동: 쉴 때 심박수를 바닥으로 한 회복 곡선, 반쯤 돌아온 시간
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
    sensors: {
      camera: { ns: 'pulse', col: 'bpm', call: 'measure', seconds: 15, read: 'res.bpm', practice: { bpm: 72 }, note: '휴대폰 뒤 카메라와 플래시를 손가락으로 덮고 재기를 누르세요' },
    },
  },

  // 🪂 떨어지는 물체: 높이 대 시간²의 기울기 → g = 2 × 기울기
  freefall: {
    id: 'freefall', chart: 'xy',
    cols: [
      { key: 'h', label: '높이', unit: 'm', input: true, check: "v > 5 ? 'cm 로 적으셨나요? m 로 적어 주세요' : ''" },
      { key: 't', label: '시간', unit: 's', input: true },
      { key: 't2', label: '시간²', unit: 's²', input: false, calc: 'r.t ** 2' },
      { key: 'gEach', label: '높이마다 g', unit: 'm/s²', input: false, extra: true, calc: '2 * r.h / (r.t ** 2)' },
    ],
    consts: [],
    x: 't2', y: 'h', xLabel: '시간² (s²)', yLabel: '높이 (m)', fit: 'prop', fitUse: null, base: null, zero: true, repeat: true,
    refs: [{ label: '이론 g=9.8', slope: '9.8 / 2', intercept: '0' }],
    results: [
      { key: 'slope', label: '기울기', unit: 'm/s²', calc: 'fit.a' },
      { key: 'g', label: '중력 가속도 g', unit: 'm/s²', calc: '2 * fit.a', theory: 9.8, primary: true },
    ],
    // 틀의 예시 (시간², 높이) 를 표 모양(높이, 시간)으로
    sample: { rows: [{ h: 0.2, t: 0.20 }, { h: 0.49, t: 0.32 }, { h: 0.98, t: 0.45 }, { h: 1.47, t: 0.55 }, { h: 2.0, t: 0.64 }] },
    sensors: {},
  },

  // 🌡 식는 물: 방 온도를 바닥으로 한 식는 곡선, 식는 빠르기 k·절반 되는 시간
  cooling: {
    id: 'cooling', chart: 'xy',
    cols: [
      { key: 't', label: '시간', unit: '분', input: true },
      { key: 'temp', label: '온도', unit: '°C', input: true, check: "v > 100 ? '온도가 100 °C 를 넘어요. 다시 재 보세요' : (Number.isFinite(c.room) && v < c.room - 0.5 ? '방 온도보다 낮아요. 방 온도나 온도를 다시 확인해 주세요' : '')" },
      { key: 'rate', label: '1분에 내려간 온도', unit: '°C/분', input: false, extra: true, digits: 2, calc: 'prev && r.t > prev.t ? (prev.temp - r.temp) / (r.t - prev.t) : NaN' },
    ],
    consts: [{ key: 'room', label: '방 온도', unit: '°C', sample: 22 }],
    x: 't', y: 'temp', xLabel: '시간 (분)', yLabel: '온도 (°C)', fit: 'exp', fitUse: null, base: 'c.room', zero: 'x', repeat: true,
    refs: [{ label: '방 온도', y: 'c.room' }],
    results: [
      { key: 'diff', label: '처음 온도와 방 온도의 차', unit: '°C', calc: 'pts.length && Number.isFinite(c.room) ? pts[0].y - c.room : NaN' },
      { key: 'k', label: '식는 빠르기 k', unit: '1/분', calc: 'fit.k', digits: 3 },
      { key: 'half', label: '온도 차가 절반이 되는 시간', unit: '분', calc: 'fit.half', primary: true },
    ],
    sample: { rows: [{ t: 0, temp: 80 }, { t: 2, temp: 66 }, { t: 4, temp: 55 }, { t: 6, temp: 47 }, { t: 8, temp: 41 }, { t: 10, temp: 37 }], consts: { room: 22 } },
    sensors: {
      sensor: { ns: 'ble', col: 'temp', call: 'latest', read: bleVal('temp'), blePractice: 'cooling', note: '센서 장치를 연결하면 온도가 들어와요. 재기를 누르면 지금 온도가 표에 들어가요' },
    },
  },

  // 💡 빛의 세기와 거리: 주변 밝기를 뺀 세기 ∝ 1/거리², k 와 지수
  light: {
    id: 'light', chart: 'xy',
    cols: [
      { key: 'd', label: '거리', unit: 'm', input: true },
      { key: 'l1', label: '빛의 세기 1회', unit: 'lx', input: true, check: "v < 0 ? '빛의 세기는 0 이상이에요. 다시 재 보세요' : ''" },
      { key: 'l2', label: '빛의 세기 2회', unit: 'lx', input: true, check: "v < 0 ? '빛의 세기는 0 이상이에요. 다시 재 보세요' : ''" },
      { key: 'l3', label: '빛의 세기 3회', unit: 'lx', input: true,
        check: `(() => { const a = ${nums('r.l1', 'r.l2', 'v')}; const m = a.reduce((s, x) => s + x, 0) / (a.length || 1); return a.length > 1 && m > 0 && (Math.max(...a) - Math.min(...a)) / m > 0.2 ? '같은 거리에서 잰 값이 서로 20% 넘게 달라요. 다시 재 보세요' : ''; })()` },
      { key: 'lx', label: '빛의 세기', unit: 'lx', input: false, calc: mean('r.l1', 'r.l2', 'r.l3') },
      { key: 'net', label: '광원 빛 (주변 밝기 뺀 값)', unit: 'lx', input: false, extra: true, calc: `${mean('r.l1', 'r.l2', 'r.l3')} - (Number.isFinite(+c.amb) ? +c.amb : 0)` },
      { key: 'k', label: '세기 × 거리²', unit: 'lx·m²', input: false, extra: true, calc: `(${mean('r.l1', 'r.l2', 'r.l3')} - (Number.isFinite(+c.amb) ? +c.amb : 0)) * r.d ** 2` },
    ],
    consts: [{ key: 'amb', label: '주변 밝기', unit: 'lx', sample: 0 }],
    x: 'd', y: 'net', xLabel: '거리 (m)', yLabel: '빛의 세기 (lx)', fit: 'invsq', fitUse: null, base: null, zero: true, repeat: true,
    refs: [],
    results: [
      { key: 'k', label: '세기 × 거리² (k)', unit: 'lx·m²', calc: 'fit.a', primary: true },
      { key: 'r2', label: '추세선이 맞는 정도 R²', unit: '', calc: 'fit.r2', digits: 3 },
      { key: 'exponent', label: '거리에 따른 세기의 지수', unit: '', calc: EXPONENT, theory: -2 },
      { key: 'ratio', label: '거리가 2배일 때 세기', unit: '배', calc: `2 ** (${EXPONENT})`, theory: 0.25 },
    ],
    // 틀의 예시: 거리마다 1회 값만, 주변 밝기 0
    sample: { rows: [{ d: 0.2, l1: 2500 }, { d: 0.4, l1: 640 }, { d: 0.6, l1: 280 }, { d: 0.8, l1: 160 }, { d: 1.0, l1: 100 }], consts: { amb: 0 } },
    sensors: {
      light: { ns: 'light', col: 'l1', fillNext: ['l1', 'l2', 'l3'], call: 'measure', seconds: 3, read: 'res.stats.value.mean', note: '휴대폰 빛 센서(없으면 앞 카메라)로 3초 재요. 카메라 값은 lx 가 아닌 상대 밝기라서 같은 휴대폰끼리만 비교하세요' },
    },
  },

  // 🌀 용수철: 늘어난 길이 ∝ 매단 무게, 용수철 상수 k = 힘 ÷ 늘어난 길이. 탄성 한계를 넘은 줄은 추세선에서 뺌
  spring: {
    id: 'spring', chart: 'xy',
    cols: [
      { key: 'm', label: '추 무게', unit: 'g', input: true },
      { key: 'up', label: '매달 때 길이', unit: 'cm', input: true, check: "Number.isFinite(c.L0) && v < c.L0 - 0.05 ? '처음 길이보다 짧아요. 처음 길이를 확인해 주세요' : ''" },
      { key: 'down', label: '뺄 때 길이', unit: 'cm', input: true, check: "Number.isFinite(+r.up) && r.up !== '' && Math.abs(v - r.up) > 0.5 ? '매달 때와 뺄 때 값이 0.5 cm 넘게 달라요. 다시 읽어 보세요' : ''" },
      { key: 'ext', label: '늘어난 길이', unit: 'cm', input: false, digits: 2, calc: `${mean('r.up', 'r.down')} - c.L0` },
    ],
    consts: [
      { key: 'L0', label: '처음 길이 (아무것도 안 매달았을 때)', unit: 'cm', sample: 10 },
      { key: 'limit', label: '탄성 한계 무게 (이 무게를 넘으면 선에서 뺌, 모르면 비워 두기)', unit: 'g', sample: null },
    ],
    x: 'm', y: 'ext', xLabel: '추 무게 (g)', yLabel: '늘어난 길이 (cm)', fit: 'prop', fitUse: '!(c.limit > 0 && r.m > c.limit)', base: null, zero: true, repeat: true,
    refs: [],
    results: [
      { key: 'slope', label: '기울기', unit: 'cm/g', calc: 'fit.a', digits: 3 },
      // 힘(N) = 무게(g) × 9.8 ÷ 1000, 길이(m) = cm ÷ 100 → k = 0.0098 ÷ (기울기 ÷ 100) = 0.98 ÷ 기울기
      { key: 'k', label: '용수철 상수 k', unit: 'N/m', calc: '0.98 / fit.a', primary: true },
      { key: 'r2', label: '추세선이 맞는 정도 R²', unit: '', calc: 'fit.r2', digits: 3 },
    ],
    // 틀의 예시 (추 무게, 늘어난 길이) 에 처음 길이 10 cm 를 더하고, 뺄 때는 ±0.1 cm 만 다르게
    sample: { rows: [{ m: 0, up: 10.0, down: 10.0 }, { m: 10, up: 11.9, down: 11.8 }, { m: 20, up: 14.1, down: 14.2 }, { m: 30, up: 16.0, down: 16.1 }, { m: 40, up: 18.1, down: 18.0 }, { m: 50, up: 19.9, down: 19.9 }], consts: { L0: 10 } },
    sensors: {},
  },

  // 🧂 녹는 시간: 조건(찬물·미지근한 물·뜨거운 물)별 막대 비교
  dissolve: {
    id: 'dissolve', chart: 'bars',
    cols: [
      { key: 'cond', label: '조건', unit: '', input: true, type: 'choice', options: ['찬물', '미지근한 물', '뜨거운 물'] },
      { key: 'temp', label: '물 온도', unit: '°C', input: true },
      { key: 's1', label: '1회', unit: 's', input: true },
      { key: 's2', label: '2회', unit: 's', input: true },
      { key: 's3', label: '3회', unit: 's', input: true,
        check: `(() => { const a = ${nums('r.s1', 'r.s2', 'v')}; const m = a.reduce((s, x) => s + x, 0) / (a.length || 1); return a.length > 1 && m > 0 && (Math.max(...a) - Math.min(...a)) / m > 0.25 ? '같은 조건에서 잰 값이 서로 25% 넘게 달라요. 다시 재 보세요' : ''; })()` },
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

  // 🚗 수레: 이동 거리 ∝ 시간², 가속도 a = 2 × 기울기, 이론값 = 980 × 높이 ÷ 길이
  cart: {
    id: 'cart', chart: 'xy',
    cols: [
      { key: 't', label: '시간', unit: 's', input: true, check: "v > 10 ? '초(s)로 적어 주세요' : ''" },
      { key: 'd', label: '이동 거리', unit: 'cm', input: true, check: "v > 0 && v < 3 && r.t >= 1 ? 'm 로 적으셨나요? cm 로 적어 주세요' : ''" },
      { key: 't2', label: '시간²', unit: 's²', input: false, calc: 'r.t ** 2' },
      { key: 'v', label: '구간 속력', unit: 'cm/s', input: false, digits: 1, calc: 'prev && r.t > prev.t ? (r.d - prev.d) / (r.t - prev.t) : NaN' },
    ],
    consts: [
      { key: 'len', label: '빗면 길이', unit: 'cm', sample: 100 },
      { key: 'hgt', label: '한쪽 높이', unit: 'cm', sample: 5, check: "Number.isFinite(+c.len) && v > c.len ? '높이와 길이를 확인해 주세요' : ''" },
      { key: 'd0', label: '출발할 때 센서와 수레 사이 거리 (센서로 잴 때만)', unit: 'cm', sample: 0 },
    ],
    x: 't2', y: 'd', xLabel: '시간² (s²)', yLabel: '이동 거리 (cm)', fit: 'prop', fitUse: null, base: null, zero: true, repeat: true,
    refs: [{ label: '이론 가속도', slope: '980 * c.hgt / c.len / 2', intercept: '0' }],
    results: [
      { key: 'slope', label: '기울기', unit: 'cm/s²', calc: 'fit.a' },
      { key: 'a', label: '가속도 a', unit: 'cm/s²', calc: '2 * fit.a', theory: '980 * c.hgt / c.len', primary: true },
    ],
    // 틀의 예시 (시간², 이동 거리) 를 표 모양(시간, 이동 거리)으로. 빗면 100 cm · 높이 5 cm
    sample: { rows: [{ t: 0.4, d: 3.8 }, { t: 0.6, d: 8.2 }, { t: 0.8, d: 14.9 }, { t: 1.0, d: 22.8 }, { t: 1.2, d: 33.3 }, { t: 1.4, d: 45.0 }], consts: { len: 100, hgt: 5, d0: 0 } },
    sensors: {
      sensor: { ns: 'ble', col: 'd', call: 'latest', usesConsts: true, read: `${bleVal('dist')} - (Number.isFinite(+c.d0) ? +c.d0 : 0)`, blePractice: 'distance', note: '센서는 수레 뒤(출발선 쪽)에 두세요. 수레가 출발하기 전 거리를 위 "출발할 때 거리"에 적고, 재기를 누르면 이동 거리가 들어가요' },
    },
  },

  // 🔆 LED 플랑크 상수: 문턱 전압 대 진동수의 기울기 × e → h
  led: {
    id: 'led', chart: 'xy',
    cols: [
      { key: 'color', label: 'LED 빛깔(색 이름)', unit: '', input: true, type: 'text' },
      { key: 'nm', label: '파장', unit: 'nm', input: true, check: "v && v < 100 ? 'nm 로 적어 주세요 (예: 빨강 630)' : ''" },
      { key: 'v1', label: '문턱 전압 1회', unit: 'V', input: true, check: "v && (v < 1 || v > 4) ? '문턱 전압이 너무 낮거나 높아요. 다시 보세요' : ''" },
      { key: 'v2', label: '문턱 전압 2회', unit: 'V', input: true, check: "v && (v < 1 || v > 4) ? '문턱 전압이 너무 낮거나 높아요. 다시 보세요' : ''" },
      { key: 'v3', label: '문턱 전압 3회', unit: 'V', input: true, check: "v && (v < 1 || v > 4) ? '문턱 전압이 너무 낮거나 높아요. 다시 보세요' : ''" },
      { key: 'vth', label: '문턱 전압', unit: 'V', input: false, digits: 2, calc: mean('r.v1', 'r.v2', 'r.v3') },
      { key: 'f', label: '진동수', unit: '×10¹⁴ Hz', input: false, digits: 3, calc: '3000 / r.nm' },
    ],
    consts: [],
    x: 'f', y: 'vth', xLabel: '진동수 (×10¹⁴ Hz)', yLabel: '문턱 전압 (V)', fit: 'linear', fitUse: null, base: null, zero: false, repeat: true,
    // 이론 기울기 h/e = 0.4136 V ÷ 10¹⁴ Hz (절편은 LED 마다 달라 원점 기준 — 기울기만 견주기)
    refs: [{ label: '이론 기울기 0.4136 (선이 평행한지 보기)', slope: '6.626 / 16.02', intercept: '0' }],
    results: [
      { key: 'slope', label: '기울기', unit: 'V/10¹⁴ Hz', calc: 'fit.a', digits: 3 },
      { key: 'intercept', label: '절편', unit: 'V', calc: 'fit.b', digits: 2 },
      { key: 'r2', label: '추세선이 맞는 정도 R²', unit: '', calc: 'fit.r2', digits: 3 },
      // e·V₀ = h·f → h(×10⁻³⁴ J·s) = 기울기(V/10¹⁴ Hz) × 16.02
      { key: 'h', label: '플랑크 상수 h', unit: '×10⁻³⁴ J·s', calc: 'fit.a * 16.02', theory: 6.626, primary: true },
    ],
    // 틀의 예시 (진동수, 문턱 전압) 를 표 모양으로: 파장 = 3000 ÷ 진동수, 1회 값만
    sample: { rows: [{ color: '빨강', nm: 630, v1: 1.73 }, { color: '노랑', nm: 590, v1: 1.84 }, { color: '초록', nm: 525, v1: 2.12 }, { color: '파랑', nm: 470, v1: 2.38 }, { color: '보라', nm: 405, v1: 2.82 }] },
    sensors: {
      sensor: { ns: 'ble', col: 'v1', fillNext: ['v1', 'v2', 'v3'], call: 'latest', read: bleVal('v'), blePractice: 'voltage', note: '전압을 올리다 LED 가 막 켜지는 순간(전류가 흐르기 시작할 때)에 재기를 누르세요. 파장은 직접 적어 주세요' },
    },
  },
};

export function labRecipe(id) { return LAB_RECIPES[id] || null; }

// 틀 목록과 같은 차례로 (시험·부품이 빠진 틀을 알아채게)
export const RECIPE_IDS = LAB_TEMPLATES.map((t) => t.id);
