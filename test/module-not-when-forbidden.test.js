// 계획·칸 지시가 "쓰지 마세요"라고 적은 모듈을 켜지 않는지
// (앱 5개 시뮬 2026-12-18 단점 14: "금지: fetch·XMLHttpRequest·app.ai·app.outbox 등 … 쓰지 마세요" 의 app.ai 낱말 때문에
//  AI 채팅 모듈이 켜져, 어느 칸도 쓰지 않는 바깥 AI 연결 코드가 내보낸 파일에 실렸음)
import test from 'node:test';
import assert from 'node:assert/strict';

import { moduleAskedFor, SKILL_API } from '../public/guide.js';

test('쓰지 말라고 적은 곳은 "쓴다"로 세지 않는다', () => {
  const no = [
    ['aiChat', '7) 금지: fetch·XMLHttpRequest·app.ai·app.outbox 등 바깥으로 보내는 호출을 쓰지 마세요'], // 시뮬 4번 앱의 실제 지시
    ['aiChat', 'app.ai 는 쓰지 마세요.'],
    ['aiChat', 'fetch, XMLHttpRequest, app.ai, app.outbox 는 쓰지 마세요'],
    ['aiChat', 'app.ai 없이 브라우저 안에서만 비교합니다'],
    ['aiChat', 'app.ai 를 쓰지 않고 직접 비교합니다.'],
    ['aiChat', '바깥으로 보내는 app.ai 사용은 금지입니다'],
    ['aiChat', 'app.ai 사용 금지'],
    ['aiChat', 'app.ai.ask 는 절대 쓰지 마세요'],
    ['backup', 'app.store 대신 IndexedDB 에 직접 저장합니다'],
    ['sheets', '구글 시트는 쓰지 않습니다 (app.sheets 를 부르지 마세요)'],
    ['aiChat', '금지: app.ai 사용'],
    ['aiChat', '- 사용 금지: fetch, app.ai'],
  ];
  for (const [id, text] of no) assert.equal(moduleAskedFor(id, text), false, text);
});

test('헷갈리면 쓰는 것으로 본다 — 모듈이 꼭 필요한데 켜지지 않으면 앱이 안 돌아가므로', () => {
  const yes = [
    ['aiChat', '요약은 app.ai.ask(글) 로 받아 보여 주세요'],
    ['aiChat', 'app.ai 는 쓰지 마세요.\n다만 요약 칸은 app.ai.ask(글) 로 요약을 받습니다'], // 한 곳이라도 쓰면 켠다
    ['timer', 'setInterval 로 직접 세지 말고 app.timer 를 쓰세요'], // 금지는 앞의 것
    ['timer', 'app.timer.mount("#t") 를 쓰고 setInterval 은 쓰지 마세요'], // 금지는 뒤의 것
    ['timer', '직접 세지 마세요. app.timer.create({ seconds: 60 }) 로 만듭니다'],
    ['timer', 'app.timer 로 남은 시간을 보여 주는 칸은 setInterval 을 쓰지 마세요'],
    ['timer', 'app.timer, app.store 를 쓰고 직접 저장은 쓰지 마세요'],
    ['timer', 'app.timer 등 모듈을 쓰고 직접 만든 타이머는 쓰지 마세요'],
    ['backup', 'app.store.get 으로 읽고, 없으면 기본값을 쓰지 말고 빈 목록으로 시작'],
    ['backup', 'app.store 를 쓰지 않으면 새로 고칠 때 자료가 사라지니 꼭 저장하세요'],
    ['backup', 'localStorage 대신 app.store 를 쓰세요'],
    ['backup', '금지: 서버 호출, 저장은 app.store 로 하세요'],
    ['backup', 'app.persist("a:list", []) 로 목록을 두세요. 금지: 서버 호출'],
    ['qr', 'app.qr.render("#qr", 주소) 로 그리세요 — 외부 QR API 는 쓰지 마세요'],
    ['labGraph', '그래프는 app.lab.graph 로 그립니다'],
    // "○○ 금지: 대신 쓸 것" 모양 — 금지는 앞의 것이고 모듈은 대신 쓰라는 것
    ['timer', 'setInterval 금지: app.timer.create({ seconds: 60 }) 사용'],
    ['aiChat', '직접 fetch 금지: AI 호출은 app.ai.ask(프롬프트) 로 합니다'],
    ['labGraph', '그래프는 직접 그리기 금지: app.lab.plot(...) 사용'],
    ['aiChat', '- 금지: fetch / 허용: app.ai.ask'],
  ];
  for (const [id, text] of yes) assert.equal(moduleAskedFor(id, text), true, text);
});

test('금지 글이 없는 지시에서는 예전 낱말 찾기(SKILL_API)와 결과가 같다', () => {
  const samples = { print: 'app.print()', backup: 'app.store.set("a", 1)', roster: 'app.roster.list()', formScan: 'app.form.upload()', grades: 'app.grades.compute(rows)', groups: 'app.groups.make()', timer: 'app.timer.mount("#t")', sheets: 'app.sheets.read()', qr: 'app.qr.render("#q", url)', bluetooth: 'app.ble.connect()', aiChat: 'app.ai.ask("안녕")', labGraph: 'app.lab.graph("#g")', cameraPulse: 'app.pulse.start()', phoneMotion: 'app.motion.start()', micSound: 'app.sound.start()', lightMeter: 'app.light.start()', classBoard: 'app.board.send(x)' };
  for (const id of Object.keys(SKILL_API)) {
    assert.ok(samples[id], `${id}: 이 시험에 본보기 글을 더해 주세요`);
    assert.equal(moduleAskedFor(id, `이 칸은 ${samples[id]} 를 부릅니다`), true, id);
    assert.equal(moduleAskedFor(id, '아무 모듈도 말하지 않는 지시'), false, id);
  }
  assert.equal(moduleAskedFor('aiChat', ''), false);
  assert.equal(moduleAskedFor('없는모듈', 'app.ai'), false);
});
