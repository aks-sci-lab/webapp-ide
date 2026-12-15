// 🧑‍🏫 교실 모드 기록 글 만들기 (화면 없이 도는 순수 함수 — public/class-relay-ui.js 가 쓰고, 시험이 node 에서 부른다)
const hhmm = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

// 자료(모둠이 낸 값)를 "이름: 값" 줄로. 글이 길면 줄바꿈 그대로
export function dataLines(data, indent = '') {
  if (data === null || data === undefined) return [];
  if (typeof data !== 'object') return [indent + String(data)];
  const out = [];
  const entries = Array.isArray(data) ? data.map((v, i) => [String(i + 1), v]) : Object.entries(data);
  for (const [k, v] of entries) {
    if (v && typeof v === 'object') {
      const flat = JSON.stringify(v);
      if (flat.length <= 120) out.push(`${indent}${k}: ${flat}`);
      else { out.push(`${indent}${k}:`); out.push(...dataLines(v, indent + '  ')); }
    } else {
      const s = String(v ?? '');
      if (s.includes('\n')) { out.push(`${indent}${k}:`); out.push(...s.split('\n').map((x) => indent + '  ' + x)); }
      else out.push(`${indent}${k}: ${s}`);
    }
  }
  return out;
}

// 끄기 전에 받는 기록 파일 (학생 질문·AI 답·앱 평가 요청·칠판에 낸 결과). 채점 근거로 남기도록 사람이 읽는 글로
export function classRecordText(full, now = new Date()) {
  const L = [];
  const log = (full.log || []).slice().sort((a, b) => a.at - b.at);
  const chat = log.filter((l) => l.kind !== 'app');
  const appAsk = log.filter((l) => l.kind === 'app');
  L.push(`🧑‍🏫 교실 모드 기록 — ${now.toLocaleDateString('ko-KR')} ${now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 에 받음`);
  if (full.code) L.push(`수업 코드 ${full.code}`);
  const one = (l) => {
    L.push(`[${hhmm(l.at)}] ${l.who || '기기 ' + l.device}`);
    L.push(...String(l.ask || '').split('\n').map((x, i) => (i ? '      ' : '질문: ') + x));
    if (l.ok === false) L.push(`→ 답 못 함${l.error ? ': ' + l.error : ''}`);
    else if (l.ok === null) L.push('→ (답하는 중이었음)');
    else L.push(...String(l.answer || '').split('\n').map((x, i) => (i ? '      ' : 'AI 답: ') + x));
    L.push('');
  };
  L.push('', `■ 학생이 물어본 것 (${chat.length}개)`, '');
  chat.forEach(one);
  L.push('', `■ 앱이 보낸 평가·디펜스 요청 (${appAsk.length}개)`, '');
  appAsk.forEach(one);
  for (const b of full.results || []) {
    L.push('', `■ 칠판에 낸 결과: ${b.name} (${b.items.length}개)`, '');
    for (const it of b.items) {
      L.push(`[${hhmm(it.at)}] ${it.who || '이름 없음'}`);
      L.push(...dataLines(it.data, '  '));
      L.push('');
    }
  }
  return L.join('\n');
}
