// 🧭 길잡이 시험용 모의 AI (OpenAI 호환 스트리밍). 시스템 프롬프트를 보고 알맞은 답을 돌려준다.
//  - 길잡이 질문: 첫 답에는 코딩 용어를 일부러 넣어 하네스가 다시 묻는지 본다 (jargonFirst)
//  - ② 레이아웃 추천 · ④ 지시 분배 · 영역 만들기("ID: 영역") · 채팅(JSON) · 그 밖은 빈 JSON
import http from 'node:http';

const sse = (o) => `data: ${JSON.stringify(o)}\n\n`;

function regionCode(id) {
  const title = { 'today-list': '오늘 출결', 'summary-table': '모아 보기', 'roster-edit': '명단 관리' }[id] || id;
  return {
    html: `<section class="card"><h2>${title}</h2><p class="hint">예시 자료를 넣거나 직접 입력해 보세요.</p><ul id="${id}-list"></ul><button type="button" id="${id}-add">＋ 새로 넣기</button></section>`,
    css: `.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 1em; }\n.card h2 { margin: 0 0 .4em; color: var(--primary); }\n.hint { color: var(--muted); }\nbutton { background: var(--primary); color: #fff; border: 0; padding: 0 1em; }`,
    js: `const list = root.querySelector('#${id}-list');\nlet n = 0;\nroot.querySelector('#${id}-add').addEventListener('click', () => { n += 1; const li = document.createElement('li'); li.textContent = '항목 ' + n; list.appendChild(li); });`,
  };
}

// hook(kind): 시험이 답을 늦추거나('drop' 을 돌려주면) 연결을 끊게 할 때 씀 — 만들다가 멈춘 상황 흉내
// cors: 웹 버전(브라우저 안 엔진)이 다른 출처에서 부를 수 있게 CORS 머리글을 붙임
export function startGuideMockAi({ jargonFirst = true, hook = null, cors = false } = {}) {
  const calls = [];
  const prompts = [];
  let guideAsked = 0;
  let moduleAsked = 0;
  let missingAsked = 0;
  let reviewAsked = 0;
  const server = http.createServer(async (req, res) => {
    if (cors) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    }
    if (req.method === 'GET' && req.url.endsWith('/models')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'sim-guide' }] }));
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const sys = (body.messages || []).filter((m) => m.role === 'system').map((m) => String(m.content)).join('\n');
    const user = (body.messages || []).filter((m) => m.role === 'user').map((m) => (Array.isArray(m.content) ? m.content.map((p) => p.text || '').join('\n') : String(m.content))).join('\n');
    let kind = 'other';
    let reply = '{}';
    if (/웹앱제작기의 모듈 개발자/.test(sys)) {
      // 모듈 고치기: 첫 답은 없는 글을 찾게 해서 하네스가 다시 묻는지 본다
      kind = 'module';
      moduleAsked++;
      reply = JSON.stringify(moduleAsked % 2 === 1
        ? { summary: '틀린 답', edits: [{ file: 'js', find: '이런 글은 코드에 없음', replace: 'x' }] }
        : { summary: '채팅 창 테두리를 초록색으로, 제목 줄에 표시를 붙였어요', edits: [
          { file: 'css', find: 'border: 1px solid #dfe3ea; border-radius: 14px;', replace: 'border: 3px solid #0f9d6b; border-radius: 14px;' },
          { file: 'js', find: "const APP = String(window.__ideAppKey || document.title || 'app').trim();", replace: "const APP = String(window.__ideAppKey || document.title || 'app').trim(); // 이 프로젝트용으로 고침" },
        ] });
    } else if (/기획 도우미/.test(sys) && /눌러서 고르는/.test(sys)) {
      kind = 'guide';
      guideAsked++;
      const bad = jargonFirst && guideAsked === 1;
      reply = JSON.stringify({
        title: '실험 기록장',
        purpose: '모둠별 실험 결과를 적고 비교하는 앱',
        screens: [{ id: 'write', title: '기록하기', items: ['모둠·날짜·측정값 적기'] }, { id: 'compare', title: '비교', items: ['모둠별 값 비교'] }],
        questions: [
          { id: 'chart', q: '결과를 어떻게 볼까요?', type: 'many', options: [
            { id: 'bar', label: '막대그래프', icon: '📊', feature: '모둠별 평균 막대그래프', screen: 'compare' },
            { id: 'line', label: '꺾은선그래프', icon: '📈', feature: '시간에 따른 꺾은선그래프', screen: 'compare' },
            { id: 'table', label: bad ? 'JSON 표 내보내기' : '표로 보기', icon: '📋', feature: '모둠×회차 표', screen: 'compare' },
          ], default: ['bar'] },
          { id: 'unit', q: '측정값 단위가 있나요?', type: 'one', options: [
            { id: 'cm', label: 'cm', icon: '📏', feature: '길이(cm) 입력' },
            { id: 'sec', label: '초', icon: '⏱', feature: '시간(초) 입력' },
          ], default: ['cm'] },
          { id: 'broken', q: '보기가 하나뿐', type: 'one', options: [{ id: 'x', label: '하나' }] },
        ],
      });
    } else if (/선배 교사이면서/.test(sys)) {
      // ✨ 📋 전문가 설계서
      kind = 'quality-brief';
      reply = JSON.stringify({
        goal: '운동 뒤 심박수가 돌아오는 모습을 재고 그래프로 보기',
        flow: ['안전 점검', '쉴 때 심박수', '운동', '1분마다 재기', '그래프 보기'],
        mustHave: [
          { id: 'm1', what: '쉴 때 심박수를 먼저 재서 기준선으로', check: '그래프에 점선 기준선이 보임' },
          { id: 'm2', what: '운동 뒤 0~5분 회복 곡선과 반쯤 돌아온 시간', check: '그래프에 곡선과 "반쯤 돌아온 시간 ○분" 글이 보임' },
          { id: 'm3', what: '튀는 값 지우고 다시 재기', check: '표의 줄을 눌러 지우기' },
          { id: 'm4', what: '보고서 인쇄(모둠·번호만)', check: '인쇄 버튼' },
        ],
        screens: [{ name: '측정', goal: '심박수 재기', keyUI: ['큰 숫자', '시작 버튼'] }],
        polish: ['숫자는 크게 단위와 함께'],
        avoid: ['학생 이름 저장'],
      });
    } else if (/출시 전에 검토하는/.test(sys)) {
      // ✨ 🔍 다듬기 검토: 첫 답은 없는 칸을 적어 하네스가 다시 묻는지 본다
      kind = 'quality-review';
      reviewAsked = (reviewAsked || 0) + 1;
      const first = user.match(/# 칸 목록[^\n]*\n- (\S+)/)?.[1] || 'x';
      const round = Number(user.match(/(\d+)번째 검토입니다/)?.[1] || 1);
      const scores = (n) => ({ 기능: n, 정확성: n, 쓰기쉬움: n, 휴대폰: n, 모양: n });
      reply = JSON.stringify(round >= 2
        ? { scores: scores(8), met: ['m1', 'm2', 'm3', 'm4'], missing: [], issues: [], done: true }
        : { scores: scores(5), met: ['m1'], missing: ['m2', 'm3', 'm4'], done: false, newRegions: [{ id: 'report', title: '보고서', screen: '', purpose: '모둠·번호와 그래프를 담은 인쇄 보고서' }], issues: [
          { target: reviewAsked === 1 ? 'no-such-region' : first, level: 'high', problem: '회복 곡선이 없어요', fix: '그래프에 회복 곡선과 반쯤 돌아온 시간을 그리세요' },
          { target: first, level: 'mid', problem: '튀는 값을 지울 수 없어요', fix: '표 줄마다 지우기 버튼' },
          { target: 'shared:css', level: 'low', problem: '머리글 모양이 제각각', fix: '칸 머리글 글꼴 크기를 맞추세요' },
        ] });
    } else if (/요청서에 빠진 기능/.test(sys)) {
      // 🧭 처음 적은 말에 있는데 요청서에 빠진 것: 첫 답은 코딩 용어를 섞어 다시 묻는지 본다
      kind = 'guide-missing';
      missingAsked = (missingAsked || 0) + 1;
      reply = JSON.stringify({ missing: [
        { text: missingAsked === 1 ? '붙여넣기를 JSON 으로 기록' : '보고서에 붙여넣은 글자를 찾아 감점', screen: '결과 정리' },
        { text: '선생님이 전자칠판에 띄울 수업 안내', screen: '수업 화면' },
      ] });
    } else if (/웹앱 QA 엔지니어/.test(sys)) {
      // 🤖 시험 만들기: 설계서 [m…] 이 있으면 그 번호를 붙인 시험 (일부러 틀린 기대 값 하나)
      kind = 'tests-gen';
      reply = JSON.stringify([
        { name: '[m1] 기준선 숫자', steps: [{ action: 'expectText', selector: '.big', value: '72' }] },
        { name: '처음 화면', steps: [{ action: 'expectVisible', selector: '.big', value: '' }] },
      ]);
    } else if (/총괄하는 리드 개발자/.test(sys)) {
      // 💬 대화로 고치기 계획: "지워" 가 들어 있으면 칸 지우기, 아니면 두 칸 고치기
      kind = 'plan';
      const q = user.split('# 프로젝트 전체 요청').pop();
      reply = JSON.stringify(/지워|삭제/.test(q)
        ? { summary: '명단 관리 칸을 지웁니다', steps: [], deleteRegions: ['roster-edit'] }
        : { summary: '두 칸의 버튼을 크게 합니다', steps: [{ target: 'today-list', prompt: '버튼을 크게 하세요' }, { target: 'summary-table', prompt: '버튼을 크게 하세요' }] });
    } else if (/웹앱 아키텍트/.test(sys)) {
      kind = 'propose';
      reply = JSON.stringify({
        summary: '오늘 출결·모아 보기·명단 관리 3개 화면',
        screens: [
          { id: 'today', title: '오늘 출결', regions: [{ id: 'today-list', title: '오늘 출결', purpose: '출결 버튼' }], layout: { fill: true, rows: [{ height: 12, cells: [{ id: 'today-list', width: 12 }] }] } },
          { id: 'summary', title: '모아 보기', regions: [{ id: 'summary-table', title: '모아 보기', purpose: '월별 표' }], layout: { fill: true, rows: [{ height: 12, cells: [{ id: 'summary-table', width: 12 }] }] } },
          { id: 'roster', title: '명단 관리', regions: [{ id: 'roster-edit', title: '명단 관리', purpose: '명단 넣기' }], layout: { fill: true, rows: [{ height: 12, cells: [{ id: 'roster-edit', width: 12 }] }] } },
        ],
        features: [
          { region: 'today-list', name: '출결 버튼', desc: '학생마다 출결 버튼' },
          { region: 'summary-table', name: '월별 표', desc: '한 달 표' },
          { region: 'roster-edit', name: '명단 넣기', desc: '파일로 명단' },
        ],
      });
    } else if (/리드 개발자/.test(sys)) {
      kind = 'distribute';
      reply = JSON.stringify({
        summary: '세 영역에 지시를 나눴습니다',
        prompts: ['today-list', 'summary-table', 'roster-edit'].map((r) => ({ region: r, prompt: `${r} 영역을 만드세요` })),
        checklist: [
          { region: 'today-list', name: '출결 버튼', desc: '학생마다 출결 버튼' },
          { region: 'summary-table', name: '월별 표', desc: '한 달 표' },
          { region: 'roster-edit', name: '명단 넣기', desc: '명단 추가' },
        ],
      });
    } else if (/^ID: (\S+)$/m.test(user)) {
      kind = 'region';
      const id = user.match(/^ID: (\S+)$/m)[1];
      const f = regionCode(id);
      reply = `${id} 영역을 만들었습니다.\n\`\`\`html\n${f.html}\n\`\`\`\n\`\`\`css\n${f.css}\n\`\`\`\n\`\`\`js\n${f.js}\n\`\`\``;
    } else if (/replyType/.test(sys)) {
      kind = 'chat';
      const q = user.split('# 사용자 입력').pop();
      if (/채팅 창.*(테두리|초록)/.test(q)) reply = JSON.stringify({ replyType: 'execute', answer: 'AI 채팅 창 모양을 바꿀게요.', executeAction: 'module', executePrompt: '채팅 창 테두리를 초록색으로', targets: ['aiChat'] });
      else if (/제목.*(바꿔|고쳐)/.test(q)) reply = JSON.stringify({ replyType: 'execute', answer: '제목을 바꿀게요.', executeAction: 'edit', executePrompt: '제목을 바꿔 주세요', targets: ['today-list'] });
      else if (/칸.*지워/.test(q)) reply = JSON.stringify({ replyType: 'execute', answer: '칸을 지울 계획을 세울게요.', executeAction: 'edit', executePrompt: '명단 관리 칸을 지워 주세요', targets: [] });
      else if (/버튼.*크게/.test(q)) reply = JSON.stringify({ replyType: 'execute', answer: '버튼을 크게 할게요.', executeAction: 'edit', executePrompt: '버튼을 크게', targets: [] });
      else if (/블루투스.*(빼|꺼)/.test(q)) reply = JSON.stringify({ replyType: 'answer', answer: '블루투스를 뺄게요.', modules: [{ id: 'bluetooth', on: false }] });
      else if (/타이머.*(넣|켜)/.test(q)) reply = JSON.stringify({ replyType: 'answer', answer: '타이머를 켰어요.', modules: [{ id: 'timer', on: true }, { id: 'nope', on: true }] });
      else reply = JSON.stringify({ replyType: 'answer', answer: '출결은 localStorage 에 저장됩니다. DOM 을 다시 그립니다.', options: [] });
    }
    calls.push(kind);
    prompts.push({ kind, system: sys, user });
    if (hook && (await hook(kind)) === 'drop') return req.socket.destroy();
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(sse({ choices: [{ delta: { content: reply }, finish_reason: 'stop' }] }));
    res.write(sse({ choices: [], usage: { prompt_tokens: Math.round(user.length / 3), completion_tokens: Math.round(reply.length / 3) } }));
    res.end('data: [DONE]\n\n');
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/v1`, calls, prompts })));
}
