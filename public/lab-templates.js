// 🧪 실험 틀 모음 (순수 — 브라우저·서버 공용)
// 자주 하는 과학 실험을 카드로 골라 시작한다. 틀 하나에 실험 목표·준비물·변인·측정값 표 열·그래프 모양(추세선 종류)·
// 이론값·안전 점검·실험 순서·생각해 볼 질문이 들어 있어, 길잡이는 3~4개만 묻고 나머지는 틀에서 채운다.
// sensor(있으면): 센서 장치(📶 블루투스)로 잴 때 연습용 가짜 장치 종류(app.ble.practice) — easy 는 요청서에(쉬운 말), how 는 결정 메모에(AI 가 읽음).
// bySensor(틀마다): 센서 장치(📶 블루투스)로 잴 때의 준비물·안전 점검(·실험 순서). 유리 온도계·초시계 기준 글이 센서 수업에 그대로 나오지 않게 — templateFor(틀, { sensor: true })
// graph.caption(있으면): 그 실험에 맞는 그래프 이름 (식는 물은 '회복 곡선'이 아니라 '식는 곡선')
// 그래프 모양은 📈 app.lab 이 그대로 그릴 수 있는 것으로만: fit 'exp'(회복 곡선·식는 곡선) 'prop' 'linear' 'invsq', 막대 비교는 app.lab.bars.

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
    bySensor: {
      materials: ['심박 센서 장치(블루투스)', '줄넘기 또는 제자리 뛰기 공간'],
      safety: ['몸이 아프거나 심장·호흡이 불편한 사람은 운동 없이 재는 역할만', '뛰는 자리 둘레에 부딪칠 물건·사람이 없는지', '숨이 너무 차거나 어지러우면 바로 멈추고 앉기', '센서 집게·띠는 너무 꽉 조이지 않게, 손가락이 저리면 바로 빼기'],
    },
    safety: ['몸이 아프거나 심장·호흡이 불편한 사람은 운동 없이 재는 역할만', '뛰는 자리 둘레에 부딪칠 물건·사람이 없는지', '숨이 너무 차거나 어지러우면 바로 멈추고 앉기', '플래시가 뜨거우면 손가락을 잠깐 떼기'],
    steps: ['앉아서 1분 쉰 뒤 운동 전 심박수 재기', '제자리 뛰기 1분', '바로 0분 심박수 재기', '1분마다 5분까지 심박수 재기', '같은 방법으로 한 번 더(평균)'],
    questions: ['운동 직후와 5분 뒤 심박수 차이는 얼마인가요?', '운동을 자주 하는 사람과 회복 곡선이 어떻게 다를까요?'],
    answers: { measure: ['camera', 'timer'], graph: ['fit', 'compare', 'live'], flow: ['safety', 'steps'] },
    sample: [[0, 128], [1, 108], [2, 96], [3, 89], [4, 85], [5, 83]],
    rest: 72,
    derive: ['운동 전(쉴 때) 심박수를 따로 한 번 재서 기준선(점선)으로', '0분 값 − 쉴 때 값 = 운동으로 오른 만큼', '처음으로 반쯤 돌아온 시간: 쉴 때 심박수를 바닥으로 한 회복 곡선 추세선에서 읽은 값과, 측정값 사이를 이어 읽은 값을 함께 보여 주기', '두 번 잰 것은 같은 시간끼리 평균'],
    checks: ['심박수가 40 미만이나 220 초과면 다시 재기 안내', '같은 시간 두 번 값이 15 이상 차이 나면 표시'],
    hints: ['0분 값에서 5분 값을 빼 보세요', '회복 곡선이 더 빨리 내려가면 심장이 운동에 익숙한 거예요'],
    tips: ['0분 값이 가장 높아요 — 곡선의 첫 값은 튀는 값이 아니에요'],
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
    bySensor: {
      materials: ['실', '추(같은 무게)', '스탠드', '자', '센서 장치(블루투스)'],
      safety: ['추가 날아가지 않게 실을 단단히 묶었는지', '진자가 흔들리는 쪽에 사람이 없는지', '스탠드가 넘어지지 않게 책상 안쪽에', '센서 장치와 줄이 추가 지나는 길에 닿지 않게'],
    },
    safety: ['추가 날아가지 않게 실을 단단히 묶었는지', '진자가 흔들리는 쪽에 사람이 없는지', '스탠드가 넘어지지 않게 책상 안쪽에'],
    steps: ['실 길이를 자로 재기(매단 곳~추 가운데)', '15° 이하로 당겼다 놓기', '10번 왕복 시간 재기', '길이를 바꿔 5번 이상', '같은 길이에서 3번 재서 평균'],
    questions: ['실 길이가 4배면 주기는 몇 배인가요?', '구한 g 가 9.8 과 다른 까닭은 무엇일까요?'],
    answers: { measure: ['type', 'motion', 'repeat', 'timer'], graph: ['fit', 'compare', 'error'], flow: ['safety', 'steps'] },
    sample: [[0.2, 0.81], [0.4, 1.6], [0.6, 2.42], [0.8, 3.2], [1.0, 4.03]],
    // 예시 자료를 표에 넣는 모양 (sample 은 그래프 점 (L, T²) — 표에는 10번 왕복 시간 = 10·√T²)
    sampleTable: { cols: ['실 길이(m)', '10번 왕복 시간(s)'], row: ([l, t2]) => [l.toFixed(1), (10 * Math.sqrt(t2)).toFixed(1)], note: '주기·주기²는 앱이 계산, 같은 길이를 다시 잰 칸이 있으면 비워 두고 평균은 있는 값으로' },
    derive: ['10번 왕복 시간 ÷ 10 = 주기 T(s), T² 도 표에 계산해 보이기', '기울기(s²/m) → g = 4π² ÷ 기울기 (m/s²), 9.8 과의 오차율(%)', '길이마다 g = 4π²L/T² 도 따로 보여 주기', '그래프에 g = 9.8 일 때의 이론선(점선)도 함께'],
    checks: ['실 길이가 3 보다 크면 "cm 로 적으셨나요? m 로 적어 주세요"', '10번 왕복 시간이 0.5~4 초처럼 너무 짧으면 "1번 왕복을 적으셨나요? 10번 시간을 적어 주세요"', '같은 길이에서 잰 값이 서로 5% 넘게 다르면 표시'],
    hints: ['길이 0.2 m 와 0.8 m 의 주기를 비교해 보세요', '각도·손 놓는 순간·초시계 누르는 늦음을 떠올려 보세요'],
    tips: ['10번 왕복을 재는 까닭: 초시계를 누르는 사람의 늦음(약 0.2 s)이 10으로 나눠져 작아져요', '초시계로 셀 때는 "한 번 세기"를 10번 누르면 10번째에 저절로 멈추게'],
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
    bySensor: {
      materials: ['깨지지 않는 공', '줄자', '센서 장치(블루투스)'],
      safety: ['높은 곳은 의자 대신 안정된 받침 위에서, 친구가 잡아 주기', '떨어지는 자리 아래에 사람이 없는지', '깨지는 물체는 쓰지 않기', '센서 장치는 공이 떨어지는 자리 바로 아래에 두지 않기(맞으면 망가져요)'],
    },
    safety: ['높은 곳은 의자 대신 안정된 받침 위에서, 친구가 잡아 주기', '떨어지는 자리 아래에 사람이 없는지', '깨지는 물체는 쓰지 않기'],
    steps: ['높이를 줄자로 재기', '손을 펴서 그냥 놓기(던지지 않기)', '바닥에 닿을 때까지 시간 재기', '높이를 바꿔 5번 이상', '같은 높이에서 3번 재서 평균'],
    questions: ['높이가 4배면 시간은 몇 배인가요?', '종이처럼 가벼운 것은 왜 다르게 떨어질까요?'],
    answers: { measure: ['type', 'repeat', 'timer'], graph: ['fit', 'compare', 'error'], flow: ['safety', 'steps'] },
    sample: [[0.04, 0.2], [0.1, 0.49], [0.2, 0.98], [0.3, 1.47], [0.41, 2.0]],
    // sample 은 그래프 점 (t², h) — 표에는 높이와 시간 = √t²
    sampleTable: { cols: ['높이(m)', '시간(s)'], row: ([t2, h]) => [h, Math.sqrt(t2).toFixed(2)], note: '시간²는 앱이 계산, 같은 높이를 다시 잰 칸이 있으면 비워 두고 평균은 있는 값으로' },
    derive: ['시간 평균과 시간²(s²) 을 표에 계산해 보이기', '기울기(m/s²) → g = 2 × 기울기, 9.8 과의 오차율(%)', '높이마다 g = 2h/t² 도 따로', '높이-시간(곡선) 그래프로 바꿔 볼 수도 있게 (왜 시간²을 쓰는지)'],
    checks: ['높이가 5 보다 크면 "cm 로 적으셨나요? m 로 적어 주세요"', '같은 높이에서 잰 시간이 서로 15% 넘게 다르면 표시'],
    hints: ['높이 0.2 m 와 0.8 m 의 시간을 비교해 보세요', '사람이 초시계를 누르는 늦음(약 0.2 s)을 떠올려 보세요'],
    tips: ['1 m 에서 떨어지는 데 약 0.45 s 뿐이라 사람 반응 시간(약 0.2 s)이 커요: 높이를 높게, 휴대폰 슬로 영상으로 재면 더 정확해요', '초시계는 0.01 초까지 보이게'],
    words: /낙하|떨어지|떨어뜨|자유\s*낙하|중력\s*가속도/,
  },
  {
    id: 'cooling', icon: '🌡', title: '식는 물의 온도', short: '시간에 따라 온도가 내려가는 곡선', subject: '화학·물리',
    goal: '뜨거운 물이 시간에 따라 어떻게 식는지, 덮개·그릇에 따라 어떻게 다른지 알아보기',
    materials: ['비커', '뜨거운 물', '온도계 또는 온도 센서', '초시계', '집게·면장갑'],
    vars: { change: '지난 시간(분)', measure: '물 온도(°C)', same: '물의 양, 처음 온도, 놓는 자리' },
    table: ['시간(분)', '온도(°C)'],
    graph: { shape: 'curve', caption: '식는 곡선', desc: '처음엔 빨리, 나중엔 천천히 방 온도로', x: '시간 (분)', y: '온도 (°C)', note: '방 온도를 점선으로 함께 보여 주고, 모둠(덮개 있음·없음)끼리 겹쳐 비교' },
    bySensor: {
      materials: ['비커', '뜨거운 물', '온도 센서 장치(블루투스)', '집게·면장갑'],
      safety: ['뜨거운 물은 집게·면장갑으로 옮기기', '비커가 넘어지지 않게 책상 안쪽에', '센서는 재는 끝만 물에 담그고, 본체(전지가 든 쪽)는 물에 닿지 않게', '센서 줄에 걸려 비커가 넘어지지 않게 줄을 책상 안쪽으로 정리'],
      steps: ['방 온도 재기', '비커에 뜨거운 물 담기', '센서 끝을 물에 담그고 기록 시작(0분)', '10분 동안 센서가 저절로 재는 값 지켜보기', '덮개를 바꿔 한 번 더'],
    },
    safety: ['뜨거운 물은 집게·면장갑으로 옮기기', '비커가 넘어지지 않게 책상 안쪽에', '온도계가 깨지면 손대지 말고 선생님께'],
    steps: ['방 온도 재기', '비커에 뜨거운 물 담기', '0분 온도 재기', '1분마다 10분까지 온도 재기', '덮개를 바꿔 한 번 더'],
    questions: ['처음 몇 분 동안 온도가 가장 빨리 내려갔나요?', '덮개가 있으면 곡선이 어떻게 달라지나요?'],
    answers: { measure: ['type', 'timer'], graph: ['fit', 'compare', 'live'], flow: ['safety', 'steps'] },
    sample: [[0, 80], [2, 66], [4, 55], [6, 47], [8, 41], [10, 37]],
    room: 22,
    sampleNote: '1모둠은 덮개 없음(위 값), 2모둠은 덮개 있음: (0, 80) (2, 70) (4, 62) (6, 55) (8, 50) (10, 46) — 두 모둠을 함께 넣어 비교가 바로 보이게',
    derive: ['방 온도를 따로 적고 점선으로', '방 온도를 바닥으로 한 식는 곡선 추세선의 식, 식는 빠르기 k(1/분), 온도 차가 절반이 되는 시간(분)', '구간마다 1분에 몇 °C 내려갔는지 표 (처음이 가장 빠름을 보이게)', '덮개 있음·없음(또는 모둠)끼리 k 를 비교해 "몇 배 빨리 식었어요"'],
    checks: ['온도가 100 °C 를 넘거나 방 온도보다 낮으면 다시 보기 안내', '시간이 지났는데 온도가 오르면 표시'],
    hints: ['구간마다 내려간 온도 표를 보세요', '덮개가 있을 때 k 와 없을 때 k 를 비교해 보세요'],
    tips: ['처음 온도(0분)는 가장 높아요 — 곡선의 첫 값은 튀는 값이 아니에요', '추세선과 결과 표는 같은 계산 결과 하나를 함께 쓰기(숫자가 서로 다르지 않게)'],
    words: /식는|냉각|온도\s*(변화|가|를)|가열|끓는/,
  },
  {
    id: 'light', icon: '💡', title: '빛의 세기와 거리', short: '거리가 멀어지면 빛이 얼마나 약해지나', subject: '물리',
    goal: '광원에서 멀어질수록 빛의 세기가 어떻게 줄어드는지 알아보기',
    materials: ['손전등 또는 전구', '줄자', '조도계(휴대폰 조도 앱·센서)', '어두운 방'],
    vars: { change: '광원과의 거리(m)', measure: '빛의 세기(lx)', same: '같은 광원, 같은 방향, 주변 밝기' },
    table: ['거리(m)', '빛의 세기(lx)'],
    graph: { shape: 'invsq', x: '거리 (m)', y: '빛의 세기 (lx)', note: '거리가 2배면 세기가 1/4 이 되는지 보기(거리 제곱에 반비례 추세선)' },
    bySensor: {
      materials: ['손전등 또는 전구', '줄자', '빛 센서 장치(블루투스)', '어두운 방'],
      safety: ['광원을 눈으로 바로 보지 않기', '전구가 뜨거우니 만지지 않기(센서도 전구에 닿지 않게)', '어두운 방에서 전선·센서 줄에 걸려 넘어지지 않게 정리'],
    },
    safety: ['광원을 눈으로 바로 보지 않기', '전구가 뜨거우니 만지지 않기', '어두운 방에서 전선에 걸려 넘어지지 않게 정리'],
    steps: ['방을 어둡게 하고 주변 밝기 재기', '광원에서 0.2 m 떨어져 재기', '0.2 m 씩 멀어지며 1 m 까지', '같은 거리에서 3번 재서 평균'],
    questions: ['거리가 2배일 때 세기는 몇 분의 1 이 되었나요?', '주변 밝기를 빼야 하는 까닭은 무엇일까요?'],
    answers: { measure: ['type', 'light', 'repeat'], graph: ['fit', 'compare'], flow: ['safety', 'steps'] },
    sample: [[0.2, 2500], [0.4, 640], [0.6, 280], [0.8, 160], [1.0, 100]],
    sampleTable: { cols: ['거리(m)', '빛의 세기(lx)'], row: ([d, v]) => [d.toFixed(1), v], note: '거리마다 1회 값만 — 2·3회 칸이 있으면 비워 두고 평균은 있는 값으로, 주변 밝기는 0 lx 로' },
    derive: ['거리마다 3번 평균에서 주변 밝기를 뺀 값(광원 빛)', '세기 × 거리² (lx·m²) 열: 거의 일정하면 역제곱', '거리 제곱에 반비례하는 추세선의 k (lx·m²) 와 R²', '로그 눈금 그래프로 기울기(지수)가 −2 에 가까운지', '거리가 2배일 때 세기가 몇 분의 1 인지'],
    checks: ['같은 거리 3번 값이 서로 20% 넘게 다르면 표시', '거리가 멀어졌는데 세기가 커지면 표시', '카메라로 잰 값은 lx 가 아닌 상대 밝기 — lx 값과 섞지 말 것'],
    hints: ['0.2 m 와 0.4 m 의 세기를 나눠 보세요', '주변 밝기를 빼지 않으면 먼 거리에서 어떻게 될까요?'],
    tips: ['광원은 작을수록(점광원) 역제곱에 잘 맞아요'],
    words: /빛\s*의?\s*세기|조도|밝기|광원/,
  },
  {
    id: 'spring', icon: '🌀', title: '용수철 늘어남', short: '매단 무게와 늘어난 길이', subject: '물리',
    goal: '용수철에 매단 무게와 늘어난 길이의 관계(훅의 법칙) 알아보기',
    materials: ['용수철', '추(10 g 여러 개)', '스탠드', '자'],
    vars: { change: '매단 추의 무게(g)', measure: '늘어난 길이(cm)', same: '같은 용수철, 자 읽는 눈높이' },
    table: ['추 무게(g)', '매달 때 길이(cm)', '뺄 때 길이(cm)', '늘어난 길이(cm)'],
    graph: { shape: 'prop', x: '추 무게 (g)', y: '늘어난 길이 (cm)', note: '원점을 지나는 곧은 선인지, 너무 많이 매달면 선에서 벗어나는지 보기' },
    bySensor: {
      materials: ['용수철', '추(10 g 여러 개)', '스탠드', '자', '힘 센서 장치(블루투스)'],
      safety: ['추가 떨어져 발을 다치지 않게 아래를 비우기', '용수철을 너무 많이 늘이지 않기(원래대로 안 돌아와요)', '스탠드가 넘어지지 않게', '센서 고리에 용수철을 단단히 걸었는지(빠지면 튀어요)'],
    },
    safety: ['추가 떨어져 발을 다치지 않게 아래를 비우기', '용수철을 너무 많이 늘이지 않기(원래대로 안 돌아와요)', '스탠드가 넘어지지 않게'],
    steps: ['아무것도 안 매단 길이 재기', '추를 하나씩 더 매달며 길이 재기', '늘어난 길이 = 잰 길이 − 처음 길이', '추를 빼며 다시 재서 평균'],
    questions: ['무게가 2배면 늘어난 길이도 2배인가요?', '어디서부터 곧은 선에서 벗어났나요?'],
    answers: { measure: ['type', 'repeat'], graph: ['fit', 'compare'], flow: ['safety', 'steps'] },
    sample: [[0, 0], [10, 1.9], [20, 4.1], [30, 6.0], [40, 8.1], [50, 9.9]],
    derive: ['늘어난 길이 = 잰 길이 − 처음 길이 (앱이 계산)', '추를 매달 때·뺄 때 값을 평균', '기울기(cm/g) 와 용수철 상수 k = 힘 ÷ 늘어난 길이 (N/m): 무게(g) × 9.8 ÷ 1000 = 힘(N), 늘어난 길이(cm) ÷ 100 = m', '앞 점들로 그은 선에서 크게 벗어난 점은 "탄성 한계를 넘었을 수 있어요" 로 표시하고 추세선 계산에서 빼기'],
    checks: ['늘어난 길이가 음수면 "처음 길이를 확인해 주세요"', '매달 때와 뺄 때 값이 0.5 cm 넘게 다르면 표시'],
    hints: ['10 g 일 때와 20 g 일 때 늘어난 길이를 비교해 보세요', '그래프에서 선과 멀어지는 점을 찾아보세요'],
    tips: ['자 눈금은 눈높이를 맞춰 읽기'],
    sampleNote: '처음 길이 10 cm (잰 길이 = 10 + 늘어난 길이, 뺄 때는 ±0.1 cm 정도만 다르게)',
    words: /용수철|스프링|훅의?\s*법칙|탄성/,
  },
  {
    id: 'dissolve', icon: '🧂', title: '조건에 따른 녹는 시간', short: '물 온도·젓기 조건별로 막대 비교', subject: '화학',
    goal: '물 온도(또는 젓기)에 따라 각설탕·소금이 다 녹는 시간이 어떻게 다른지 비교하기',
    materials: ['비커 3개', '찬물·미지근한 물·뜨거운 물', '각설탕', '초시계', '온도계'],
    vars: { change: '물 온도(조건)', measure: '다 녹는 시간(s)', same: '물의 양, 각설탕 크기, 젓는 방법' },
    table: ['조건', '물 온도(°C)', '1회(s)', '2회(s)', '3회(s)'],
    graph: { shape: 'bar', x: '조건', y: '다 녹는 시간 (s)', note: '조건마다 평균 막대와 흩어진 정도(±표준편차), 각 회 값은 점으로' },
    conditions: ['찬물', '미지근한 물', '뜨거운 물'],
    condTemps: [12, 35, 70],
    bySensor: {
      materials: ['비커 3개', '찬물·미지근한 물·뜨거운 물', '각설탕', '초시계', '온도 센서 장치(블루투스)'],
      safety: ['뜨거운 물은 집게·면장갑으로', '실험한 것은 먹지 않기', '유리 젓개가 깨지지 않게 살살', '센서는 재는 끝만 물에 담그고, 본체(전지가 든 쪽)는 물에 닿지 않게'],
    },
    safety: ['뜨거운 물은 집게·면장갑으로', '실험한 것은 먹지 않기', '유리 젓개가 깨지지 않게 살살'],
    steps: ['비커마다 같은 양의 물 담고 온도 재기', '각설탕을 넣는 순간 시간 재기 시작', '다 녹으면 멈추고 적기', '조건마다 3번씩'],
    questions: ['어느 조건이 가장 빨리 녹았나요?', '세 번 잰 값이 많이 다른 조건은 왜 그럴까요?'],
    answers: { measure: ['type', 'repeat', 'timer'], graph: ['compare'], flow: ['safety', 'steps'] },
    sample: [['찬물', [92, 88, 97]], ['미지근한 물', [55, 60, 52]], ['뜨거운 물', [24, 28, 22]]],
    derive: ['조건마다 평균·표준편차(n−1)·가장 짧은/긴 값', '가장 빠른 조건이 가장 느린 조건보다 몇 배 빨랐는지', '물 온도(°C)를 조건마다 적어 온도-녹는 시간 그래프도'],
    checks: ['같은 조건 3번 값이 서로 25% 넘게 다르면 표시', '초시계 값은 비어 있는 다음 칸에 넣고, 찬 칸을 덮어쓸 때는 꼭 물어보기'],
    hints: ['평균 막대의 높이를 비교해 보세요', '젓는 방법·각설탕 크기가 같았는지 떠올려 보세요'],
    tips: ['비커마다 초시계를 따로 두면 동시에 잴 수 있어요'],
    words: /녹는|용해|녹이|조건\s*(별|에\s*따른)/,
  },
  {
    id: 'cart', icon: '🚗', title: '수레 운동 (속력·가속도)', short: '빗면을 내려가는 수레의 시간–거리, 가속도 구하기', subject: '물리',
    goal: '빗면을 내려가는 수레의 이동 거리가 시간에 따라 어떻게 늘어나는지 알아보고 속력과 가속도 구하기',
    materials: ['수레(역학 수레)', '빗면(1 m 넘는 판)과 받침 책', '줄자', '초음파 거리 센서 장치(블루투스) 또는 초시계·휴대폰 슬로 영상', '수레를 받아 줄 푹신한 받침'],
    vars: { change: '출발한 뒤 지난 시간(s)', measure: '이동 거리(cm)', same: '빗면 기울기(한쪽 높이), 같은 수레, 손을 놓는 방법(밀지 않기)' },
    table: ['시간(s)', '이동 거리(cm)', '시간²(s²)', '구간 속력(cm/s)'],
    graph: { shape: 'prop', x: '시간² (s²)', y: '이동 거리 (cm)', note: '시간을 제곱해 그리면 곧은 선이 돼요(가속도가 일정). 기울기 = a/2' },
    theory: { label: '빗면 길이 100 cm · 한쪽 높이 5 cm 일 때 이론 가속도', value: 49, unit: 'cm/s²', how: 'a = 2 × 기울기(cm/s²), 이론값 = 980 × 한쪽 높이 ÷ 빗면 길이(cm/s²) 와 비교해 오차율' },
    bySensor: {
      materials: ['수레(역학 수레)', '빗면(1 m 넘는 판)과 받침 책', '줄자', '초음파 거리 센서 장치(블루투스)', '수레를 받아 줄 푹신한 받침'],
      safety: ['수레가 빗면 끝에서 바닥으로 떨어지지 않게 끝에 푹신한 받침 두기', '빗면이 미끄러지거나 무너지지 않게 받침 책을 단단히 고정했는지', '수레가 지나가는 길에 손·얼굴을 두지 않기(바퀴에 손가락 끼임)', '빗면 끝 쪽에 사람이 없는지', '센서는 출발선 뒤에 고정하고, 수레가 센서에 부딪히지 않게'],
    },
    safety: ['수레가 빗면 끝에서 바닥으로 떨어지지 않게 끝에 푹신한 받침 두기', '빗면이 미끄러지거나 무너지지 않게 받침 책을 단단히 고정했는지', '수레가 지나가는 길에 손·얼굴을 두지 않기(바퀴에 손가락 끼임)', '빗면 끝 쪽에 사람이 없는지'],
    steps: ['빗면 길이와 한쪽 높이를 줄자로 재서 적기', '수레를 출발선에 두고 센서(또는 줄자 0 눈금)를 맞추기', '밀지 말고 손을 떼어 출발시키기', '0.2초마다 이동 거리 적기(센서는 저절로)', '같은 기울기에서 3번 재서 평균', '높이를 바꿔 한 번 더(가속도가 달라지는지)'],
    questions: ['시간이 2배가 되면 이동 거리는 몇 배인가요?', '구한 가속도가 이론값보다 작은 까닭은 무엇일까요?'],
    answers: { measure: ['sensor', 'type', 'repeat'], graph: ['fit', 'compare', 'error', 'live'], flow: ['safety', 'steps'] },
    // sample 은 그래프 점 (t², d) — 표에는 시간 = √t² 과 이동 거리. d ≈ 23·t² (a ≈ 46 cm/s²)
    sample: [[0.16, 3.8], [0.36, 8.2], [0.64, 14.9], [1, 22.8], [1.44, 33.3], [1.96, 45.0]],
    sampleTable: { cols: ['시간(s)', '이동 거리(cm)'], row: ([t2, d]) => [Math.sqrt(t2).toFixed(1), d.toFixed(1)], note: '시간²·구간 속력은 앱이 계산, 다시 잰 칸이 있으면 비워 두고 평균은 있는 값으로' },
    sampleNote: '빗면 길이 100 cm, 한쪽 높이 5 cm (이론 가속도 980 × 5 ÷ 100 = 49 cm/s²) — 예시 자료의 기울기는 약 23.0 cm/s², 가속도 약 46.0 cm/s², 오차율 약 6.1%',
    derive: ['이동 거리 = 잰 거리 − 출발할 때 거리 (센서는 수레까지 거리를 재므로 앱이 빼기)', '시간²(s²) 을 표에 계산해 보이기', '기울기(cm/s²) → 가속도 a = 2 × 기울기 (cm/s²)', '구간 속력 = 이웃한 두 줄의 거리 차 ÷ 시간 차 (cm/s) — 속력이 일정하게 커지는지', '속력–시간 그래프(구간 가운데 시간에 찍기, 곧은 선의 기울기 = a)로 바꿔 볼 수도 있게', '빗면 길이·한쪽 높이를 적으면 이론값 980 × 높이 ÷ 길이 (cm/s²) 와 오차율(%)'],
    checks: ['시간이 지났는데 이동 거리가 줄면 표시', '시간이 10 보다 크면 "초(s)로 적어 주세요"', '이동 거리가 3 보다 작은 값만 있으면 "m 로 적으셨나요? cm 로 적어 주세요"', '한쪽 높이가 빗면 길이보다 크면 "높이와 길이를 확인해 주세요"'],
    hints: ['0.4초와 0.8초의 이동 거리를 비교해 보세요', '바퀴와 빗면 사이의 마찰, 공기 저항을 떠올려 보세요'],
    tips: ['빗면은 낮게(1 m 에 5 cm 쯤): 수레가 천천히 빨라져서 재기 쉬워요', '손으로 잴 때는 휴대폰 슬로 영상에 줄자를 함께 찍어 0.2초마다 읽기', '센서는 수레 뒤(출발선 쪽)에 두고 수레가 멀어지게'],
    sensor: { kind: 'distance', easy: '센서 장치(블루투스)로 재면 수레까지 거리(cm)가 저절로 들어오고, 장치가 없을 때 쓰는 연습용 가짜 장치도 수레가 빨라지며 멀어지는 거리 값을 보내게', how: "앱 시작 때 app.ble.practice('distance') — 값은 dist(센서에서 수레까지 거리, cm). 수레가 움직이기 시작한 순간을 0초, 그때 dist 를 출발 거리로 삼아 이동 거리 = dist − 출발 거리. 수레가 끝에 닿아 멈춘 뒤 값은 표·추세선에서 빼기" },
    words: /수레|빗면|(?<!중력\s*)가속도(?!\s*센서)|(?<!(소리|빛|음파|파동)의?\s*)속력|초음파\s*거리/,
  },
  {
    id: 'led', icon: '🔆', title: 'LED 로 플랑크 상수 구하기', short: '빛깔마다 켜지기 시작하는 전압과 진동수', subject: '물리',
    goal: '빛깔이 다른 LED 가 켜지기 시작하는 전압(문턱 전압)과 빛의 진동수의 관계를 알아보고 플랑크 상수 구하기',
    materials: ['빛깔이 다른 LED 4~5개(파장을 아는 것)', '저항(220 Ω 이상)', '전압을 조금씩 바꿀 수 있는 전원(또는 건전지와 가변 저항)', '전압계(멀티미터) 또는 전압 센서 장치(블루투스)', '전선·브레드보드', '어두운 통(빛 가리개)'],
    vars: { change: 'LED 빛깔(파장 nm → 진동수)', measure: '문턱 전압(V)', same: '같은 저항, 같은 어둡기, 켜졌다고 보는 기준' },
    table: ['LED 빛깔(색 이름)', '파장(nm)', '문턱 전압(V)', '진동수(×10¹⁴ Hz)'],
    graph: { shape: 'linear', x: '진동수 (×10¹⁴ Hz)', y: '문턱 전압 (V)', note: '곧은 선의 기울기 = h/e. 선이 원점을 지나지 않아도 돼요(절편이 있어요) — 비례가 아니라 일차 추세선으로' },
    theory: { label: '플랑크 상수 h', value: 6.626, unit: '×10⁻³⁴ J·s', how: 'h = 기울기(V ÷ 10¹⁴ Hz) × 16.02 (×10⁻³⁴ J·s), 6.626×10⁻³⁴ J·s 과 비교해 오차율' },
    bySensor: {
      materials: ['빛깔이 다른 LED 4~5개(파장을 아는 것)', '저항(220 Ω 이상)', '전압을 조금씩 바꿀 수 있는 전원(또는 건전지와 가변 저항)', '전압 센서 장치(블루투스)', '전선·브레드보드', '어두운 통(빛 가리개)'],
      safety: ['LED 에는 꼭 저항(220 Ω 이상)을 이어서 — 저항 없이 전원에 바로 대지 않기', '전압은 5 V 를 넘기지 않기', '켜진 LED 를 눈 가까이에서 똑바로 보지 않기(특히 파랑·보라)', 'LED 긴 다리(+)와 짧은 다리(−) 방향을 확인하고, 전선을 바꿀 때는 전원을 끄기', '센서 집게(+·−)끼리 서로 닿지 않게'],
    },
    safety: ['LED 에는 꼭 저항(220 Ω 이상)을 이어서 — 저항 없이 전원에 바로 대지 않기', '전압은 5 V 를 넘기지 않기', '켜진 LED 를 눈 가까이에서 똑바로 보지 않기(특히 파랑·보라)', 'LED 긴 다리(+)와 짧은 다리(−) 방향을 확인하고, 전선을 바꿀 때는 전원을 끄기'],
    steps: ['LED 빛깔과 파장(nm)을 표에 적기', 'LED·저항·전원을 한 줄로 잇기(긴 다리가 + 쪽)', '어두운 통으로 가리고 전압을 0 V 에서 조금씩 올리기', 'LED 가 막 켜지기 시작하는 전압 적기', '빛깔을 바꿔 4개 이상', '같은 LED 에서 3번 재서 평균'],
    questions: ['파장이 짧은(파란 쪽) LED 일수록 문턱 전압은 어떻게 되나요?', '구한 플랑크 상수가 6.626×10⁻³⁴ J·s 과 다른 까닭은 무엇일까요?'],
    answers: { measure: ['type', 'repeat'], graph: ['fit', 'compare', 'error'], flow: ['safety', 'steps'] },
    // sample 은 그래프 점 (진동수 ×10¹⁴ Hz = 3000 ÷ 파장 nm, 문턱 전압 V) — 표에는 파장 = 3000 ÷ 진동수 와 문턱 전압. V₀ ≈ 0.414·f − 0.25
    sample: [[4.762, 1.73], [5.085, 1.84], [5.714, 2.12], [6.383, 2.38], [7.407, 2.82]],
    sampleTable: { cols: ['파장(nm)', '문턱 전압(V)'], row: ([f, v]) => [Math.round(3000 / f), v.toFixed(2)], note: '빛깔은 차례로 빨강·노랑·초록·파랑·보라, 진동수는 앱이 계산, 다시 잰 칸이 있으면 비워 두고 평균은 있는 값으로' },
    sampleNote: '예시 자료의 기울기는 약 0.414 V/10¹⁴ Hz, 절편 약 −0.25 V, 플랑크 상수 약 6.63×10⁻³⁴ J·s, 오차율 약 0.1%',
    derive: ['진동수 f = 빛의 속력 ÷ 파장: f(×10¹⁴ Hz) = 3000 ÷ 파장(nm) 을 표에 계산해 보이기', '같은 LED 를 여러 번 잰 문턱 전압은 평균', '일차 추세선의 기울기(V ÷ 10¹⁴ Hz)와 절편(V), R²', 'e·V₀ = h·f 에서 h = e × 기울기: h(×10⁻³⁴ J·s) = 기울기 × 16.02 (e = 1.602×10⁻¹⁹ C), 6.626 과의 오차율(%)', '아주 작은 수는 6.63×10⁻³⁴ J·s 처럼 보이게(0.000… 으로 쓰지 않기)', '그래프에 이론 기울기(0.4136 V ÷ 10¹⁴ Hz)의 선(점선, 같은 절편)도 함께'],
    checks: ['파장이 100 보다 작으면 "nm 로 적어 주세요 (예: 빨강 630)"', '문턱 전압이 1 V 보다 작거나 4 V 보다 크면 다시 보기 안내', '파장이 더 짧은데 문턱 전압이 더 낮으면 표시', 'LED 가 3개보다 적으면 "빛깔을 3개 이상 재야 선을 그을 수 있어요"'],
    hints: ['빨강과 파랑 LED 의 문턱 전압을 비교해 보세요', '켜졌다고 본 기준(눈으로 보기)·LED 가 내는 빛깔의 폭·LED 속 저항을 떠올려 보세요'],
    tips: ['켜졌다고 보는 기준을 모둠 안에서 하나로: 어두운 통 속에서 "막 보이기 시작할 때" 또는 전류가 아주 조금(0.1 mA) 흐르기 시작할 때', '선이 원점을 지나지 않는 것이 보통이에요 — 기울기만 써서 플랑크 상수를 구해요', '흰색 LED 는 여러 빛깔이 섞여 있어 쓰지 않아요'],
    sensor: { kind: 'voltage', easy: '센서 장치(블루투스)로 재면 전압·전류가 저절로 들어와 전류가 흐르기 시작하는 전압을 앱이 찾아 주고, 장치가 없을 때 쓰는 연습용 가짜 장치도 전압을 올리며 LED 가 켜지는 값을 보내게', how: "앱 시작 때 app.ble.practice('voltage') — 값은 v(전압 V)·i(전류 mA)·nm(LED 빛깔 파장). nm 가 같은 동안 전압이 올라가며 i 가 처음 0.1 mA 를 넘는 순간의 v 를 그 빛깔의 문턱 전압으로 표에 넣기(사람이 고칠 수 있게), nm 는 파장 열에" },
    words: /(?<![A-Za-z])LED(?![A-Za-z])|엘이디|플랑크|문턱\s*전압/i,
  },
];

export const labTemplate = (id) => LAB_TEMPLATES.find((t) => t.id === id) || null;

// 한 줄 설명에 맞는 실험 틀 (없으면 null) — "카메라로 심장박동 재는 실험 앱" → heart
export function detectTemplate(text) {
  const t = String(text || '');
  if (!t.trim()) return null;
  return LAB_TEMPLATES.find((x) => x.words.test(t)) || null;
}

// 그 실험에 맞는 그래프 이름·한 줄 풀이 (식는 물은 '식는 곡선')
export function graphCaption(tpl) {
  const t = typeof tpl === 'string' ? labTemplate(tpl) : tpl;
  if (!t) return { label: '', desc: '' };
  const g = GRAPH_SHAPES[t.graph.shape];
  return { label: t.graph.caption || g.label, desc: t.graph.desc || g.desc };
}

// 재는 방법에 맞춘 틀: 센서 장치(📶 블루투스)로 재면 준비물·안전 점검(·순서)을 센서에 맞는 글로 바꾼 복사본
export function templateFor(tpl, { sensor = false } = {}) {
  const t = typeof tpl === 'string' ? labTemplate(tpl) : tpl;
  if (!t || !sensor || !t.bySensor) return t || null;
  return { ...t, ...t.bySensor, method: 'sensor' };
}

// 요청서 카드에서 쉬운 말로 바꾼 계산 방법의 코드 쪽 풀이 (AI 만 읽는 결정 메모에)
const TECH_HINTS = {
  heart: "반쯤 돌아온 시간 = app.lab.fit(points, 'exp', { base: 쉴 때 심박수 }).half — 그래프도 같은 fit·base",
  cooling: "식는 곡선 = app.lab.fit(points, 'exp', { base: 방 온도 }) 의 eq·k·half, 그래프 범례와 결과 표는 같은 fit 결과(g.fits()) 하나를 함께 쓰기",
  light: "k = app.lab.fit(points, 'invsq').a 와 r2, 지수는 { fit: 'power', log: 'xy' } 그래프나 app.lab.fit(points, 'power').b 로",
};

// 추세선 모양을 쉬운 말로 (요청서 카드용)
const FIT_WORDS = { prop: '원점을 지나는 곧은 선(비례)', linear: '곧은 선(일차)', invsq: '거리 제곱에 반비례하는 곡선' };
function fitWords(t) {
  if (t.graph.shape === 'curve') return `${graphCaption(t).desc} 가는 곡선`;
  return FIT_WORDS[t.graph.shape] || GRAPH_SHAPES[t.graph.shape]?.label || '';
}

// 요청서에 들어갈 줄 (화면 id 별) — prep·measure·analysis·report. opts.sensor: 센서 장치로 잴 때의 글로
export function templateItems(tpl, opts = {}) {
  const t = templateFor(tpl, opts);
  if (!t) return {};
  // 요청서 카드는 선생님이 읽고 고치는 글이라 코드 낱말(app.lab, 'invsq', toImage)을 넣지 않는다 — 그런 것은 결정 메모(AI 용)에만
  // (2026-12-14 센서 수업 시뮬레이션: 카드에 "추세선 'invsq'(app.lab)", "toImage" 가 그대로 보였다)
  const graphLine = t.graph.shape === 'bar'
    ? `조건별 막대 비교 그래프: 가로 ${t.graph.x}${t.conditions ? `(${t.conditions.join('·')})` : ''}, 세로 ${t.graph.y}. ${t.graph.note}`
    : `${graphCaption(t).label} 그래프: 가로 ${t.graph.x}, 세로 ${t.graph.y}, 추세선은 ${fitWords(t)}. ${t.graph.note}`;
  return {
    prep: [
      `실험 "${t.title}" — 목표: ${t.goal}`,
      `준비물: ${t.materials.join(', ')}`,
      `안전 점검(모두 체크해야 측정 시작): ${t.safety.join(' / ')}`,
      `실험 순서: ${t.steps.map((s, i) => `${i + 1}) ${s}`).join(' ')}`,
    ],
    measure: [`측정값 표 열: ${t.table.join(' · ')}${t.conditions ? ` (조건: ${t.conditions.join('·')})` : ''}`,
      ...(t.checks?.length ? [`입력 확인: ${t.checks.join(' / ')}`] : []),
      ...(t.tips?.length ? [`도움말: ${t.tips.join(' / ')}`] : []),
      ...(t.sensor ? [`센서 장치로 잴 때: ${t.sensor.easy}`] : []),
      ...(t.sample?.length ? [`"예시 자료" 버튼(교사가 바로 둘러보기): ${sampleText(t)}`] : [])],
    analysis: [graphLine, ...(t.theory ? [`이론값 비교: ${t.theory.how} (${t.theory.label} = ${t.theory.value} ${t.theory.unit})`] : []),
      ...(t.derive?.length ? [`계산해 보일 것: ${t.derive.join(' / ')}`] : [])],
    report: [`변인 정리: 바꾼 것 ${t.vars.change} · 잰 것 ${t.vars.measure} · 같게 한 것 ${t.vars.same}`,
      `생각해 볼 질문: ${t.questions.map((q, i) => `${q}${t.hints?.[i] ? ` (도움말: ${t.hints[i]})` : ''}`).join(' / ')}`,
      // 결론 문장을 대신 넣어 주는 단추는 "결론은 스스로" 라는 채점 기준과 부딪쳤다 (2026-12-14 시뮬레이션) → 생각을 돕는 길잡이로
      '결론 쓰기 길잡이: 결론 칸 옆에 내 결과(기울기·계산값)와 "무엇을 바꾸니 무엇이 어떻게 되었나?" 같은 질문을 보여 주기 — 학생 글 칸에 문장을 대신 넣지 않기. 인쇄 보고서에는 목표·변인·표·그래프 그림·계산값·결론·질문 답'],
  };
}

// "예시 자료" 버튼이 넣을 값 (틀의 예시 그대로 — 선생님이 눌러 보면 이론값에 가까운 결과가 나오게)
export function sampleText(tpl) {
  const t = typeof tpl === 'string' ? labTemplate(tpl) : tpl;
  if (!t?.sample?.length) return '';
  const [xc, yc] = [t.graph.x, t.graph.y];
  const st = t.sampleTable;
  const body = t.graph.shape === 'bar'
    ? t.sample.map(([c, v], i) => `${c}${t.condTemps ? `(${t.condTemps[i]}°C)` : ''}: ${v.join(', ')}`).join(' / ')
    : st ? t.sample.map((p) => st.row(p).join(' → ')).join(', ')
      : t.sample.map(([x, y]) => `(${x}, ${y})`).join(' ');
  const extra = [t.rest ? `쉴 때 ${t.rest}` : '', t.room ? `방 온도 ${t.room} °C` : '', st?.note || '', t.sampleNote || ''].filter(Boolean).join(', ');
  if (t.graph.shape === 'bar') return `${body}${extra ? ` · ${extra}` : ''}`;
  // 표에 넣는 열 차례로 (그래프 점이 아니라) — 표 입력 열이 그래프 축과 다른 틀은 sampleTable 로
  const head = st ? `표 ${st.cols.join(' → ')}` : `${xc} → ${yc}`;
  return `${head}: ${body}${extra ? ` · ${extra}` : ''}`;
}

// 틀 카드 가운데 요청서에 글자 그대로 남은 몫 (0~1). items 를 모르면 1.
// 선생님이 틀 카드를 대부분 뺐으면(TEMPLATE_KEEP 미만) 틀을 버린 것으로 보고, 틀 목표·틀 이름·틀 메모를 AI 에게 주지 않는다
// (2026-12-15 앱 5개 시뮬: 마이크로비트 충격 실험이 '떨어지는 물체' 틀로 잡혀 카드 17개를 뺐는데, 중력 가속도 분석·안전 잠금·예시 자료가 앱에 다시 들어갔다)
export const TEMPLATE_KEEP = 0.4;
export function templateShare(tpl, items, opts = {}) {
  const all = Object.values(templateItems(tpl, opts)).flat();
  if (!all.length || !Array.isArray(items)) return 1;
  const have = new Set(items.map((x) => String(x ?? '').trim()));
  return all.filter((l) => have.has(l)).length / all.length;
}

// AI 가 늘 읽는 결정 메모 줄 (요청서에 있는 것을 짧게)
// opts.items: 요청서의 기능 줄 글 전부. 주면, 선생님이 요청서에서 고치거나 뺀 틀 줄은 메모에서도 "요청서대로"로 바꾸거나 뺀다.
// 예전에는 틀의 처음 값(표 열·안전 점검·횟수·예시 값)이 "그대로 쓸 것"으로 메모에 남아, 선생님이 고친 요청서와 계속 부딪치고
// 고친 것이 나중에 되돌아왔다 (2026-12-14 센서 수업 시뮬레이션, 5수업 모두)
export function templateDecisionLines(tpl, opts = {}) {
  const t = templateFor(tpl, opts);
  if (!t) return [];
  const g = GRAPH_SHAPES[t.graph.shape];
  const ti = templateItems(tpl, opts);
  const items = Array.isArray(opts.items) ? opts.items.map((x) => String(x ?? '').trim()) : null;
  if (items && templateShare(tpl, items, opts) < TEMPLATE_KEEP) return [];
  // 그 틀 줄이 요청서에 글자 그대로 남아 있는지 (요청서를 모르면 남은 것으로 본다)
  const kept = (screen, test) => {
    const line = (ti[screen] || []).find((l) => (typeof test === 'number' ? false : l.startsWith(test))) ?? (typeof test === 'number' ? ti[screen]?.[test] : undefined);
    return !items || !line || items.includes(line);
  };
  const mentions = (re) => !items || items.some((l) => re.test(l));
  const tableKept = kept('measure', '측정값 표 열');
  const graphKept = kept('analysis', 0);
  const base = g.fit === 'exp' ? `. fit 'exp' 에는 꼭 base: ${t.rest ? '쉴 때 심박수' : t.room ? '방 온도' : '다가가는 값'}(사람이 적은 값)을 넘기고, app.lab.fit 도 같은 base 로 — 안 넘기면 바닥값이 엉뚱하게 잡혀 반쯤 돌아온 시간이 틀려요` : '';
  return [
    '- [실험 틀] 이 [실험 틀] 줄들은 고른 실험 틀의 처음 값입니다. 요청서(화면 기능 줄)나 선생님이 대화에서 새로 정한 것(열 이름·단위·횟수·시간·안전 점검 항목·예시 값)과 다르면 요청서·선생님 말을 따르세요',
    tableKept
      ? `- [실험 틀] ${t.title}: 표 열 ${t.table.join(' · ')} — 요청서가 바꾸지 않았으면 열 이름·단위를 그대로 쓸 것`
      : `- [실험 틀] ${t.title}: 표 열·단위는 선생님이 고친 요청서대로`,
    t.graph.shape === 'bar'
      ? `- [실험 틀] 그래프는 app.lab.bars 로 조건별 평균 막대(±표준편차)와 각 회 점. ${graphKept ? `가로 ${t.graph.x}, 세로 ${t.graph.y}` : '가로·세로는 요청서대로'}`
      : `- [실험 틀] 그래프는 app.lab.chart 에 fit '${g.fit}' (${graphCaption(t).label}). ${graphKept ? `가로 ${t.graph.x}, 세로 ${t.graph.y}` : '가로·세로·모양은 선생님이 고친 요청서대로'}${base}`,
    ...(kept('prep', '안전 점검(') ? [`- [실험 틀] 안전 점검 항목: ${t.safety.join(' / ')} (교사가 고칠 수 있게)`] : []),
    ...(t.theory && kept('analysis', '이론값 비교:') ? [`- [실험 틀] 이론값: ${t.theory.how}`] : []),
    ...(t.derive?.length ? [kept('analysis', '계산해 보일 것:')
      ? `- [실험 틀] 계산해 보일 것(분석 화면 한 영역이 한 번 계산해 app.set('lab:result', …) 로 나누고, 다른 화면은 그 값을 읽기 — 숫자가 서로 다르지 않게): ${t.derive.join(' / ')}`
      : "- [실험 틀] 계산한 값은 분석 화면 한 영역이 한 번 계산해 app.set('lab:result', …) 로 나누고, 다른 화면은 그 값을 읽기 — 무엇을 계산할지는 요청서대로"] : []),
    ...(t.checks?.length && kept('measure', '입력 확인:') ? [`- [실험 틀] 입력할 때 쉬운 말로 알려 줄 것(지우지 말고 표시): ${t.checks.join(' / ')}`] : []),
    ...(TECH_HINTS[t.id] && graphKept ? [`- [실험 틀] 그래프·계산 방법: ${TECH_HINTS[t.id]}`] : []),
    ...(t.sensor ? [`- [실험 틀] 📶 블루투스(app.ble)가 켜져 있을 때만 — 연습용 가짜 장치가 이 실험의 값을 보내게: ${t.sensor.how}`] : []),
    ...(t.sample?.length ? (kept('measure', '"예시 자료"')
      ? [`- [실험 틀] "예시 자료" 버튼은 지어내지 말고 이 값 그대로: ${sampleText(t)}`]
      : mentions(/예시 자료/) ? ['- [실험 틀] "예시 자료" 버튼은 지어내지 말고 선생님이 고친 요청서의 예시 자료 줄 값 그대로'] : []) : []),
    ...(mentions(/안전 점검/) ? [`- [실험 틀] 안전 잠금: 준비 화면에서 안전 점검을 모두 체크하면 app.set('lab:safetyOk', true). 측정 화면은 app.on('state:lab:safetyOk') 로 받아, 아니면 입력·초시계·센서 버튼을 잠그고 "안전 점검을 먼저 해 주세요 → 준비로" 안내 (예시 자료로 둘러보기는 열어 두기)`] : []),
    '- [실험 틀] 인쇄 보고서의 그래프 그림은 그래프의 toImage() 로 넣기. 결론 칸에 문장을 대신 써 넣는 단추는 만들지 말고, 결과 숫자와 생각할 질문만 옆에 보여 주기',
  ];
}

export function upsertTemplateDecisions(decisions, tpl, opts = {}) {
  const kept = String(decisions || '').split('\n').filter((l) => !/\[실험 틀\]/.test(l)).join('\n').trim();
  const lines = templateDecisionLines(tpl, opts);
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
