// 💾 백업 파일에 AI 키가 들어가지 않는지 (앱 5개 시뮬 2026-12-18 단점 2:
// "키는 백업에 넣지 마"라고 고쳐도 백업이 저장 공간을 거의 전부 담아 키가 그대로 들어갔고, 앱 안내는 "안 들어간다"고 했음)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsPromptSection } from '../public/skills.js';

// 진짜 브라우저처럼 Object.keys(localStorage) 가 저장한 이름만 주는 가짜 저장 공간
function fakeStorage(init = {}) {
  const ls = { ...init };
  const hide = (name, fn) => Object.defineProperty(ls, name, { value: fn, enumerable: false });
  hide('getItem', (k) => (Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null));
  hide('setItem', (k, v) => { ls[k] = String(v); });
  hide('removeItem', (k) => { delete ls[k]; });
  return ls;
}

function sandbox(localStorage, title = '테스트앱') {
  const win = { document: { title, body: null, addEventListener() {} }, localStorage, console, TextDecoder, Blob, location: { reload() {} } };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['backup'], options: { backupButton: false } })}`, win);
  return win.__ideApp;
}

const FAKE_KEY = 'fake-key-for-test-0000'; // 진짜 키가 아님
const CLASS_CODE = 'ABCDEFGHJKMNP';

test('백업 파일: AI 채팅 키·수업 코드·기기 이름표·app.store.local 값은 들어가지 않고, 나머지 자료와 설정은 그대로 들어간다', () => {
  const ls = fakeStorage({
    '__ideAi:테스트앱': JSON.stringify({ provider: 'gemini', key: FAKE_KEY, model: 'gemini-flash-latest', dailyLimit: 50 }),
    '__ideAi:다른앱': JSON.stringify({ provider: 'claude', key: `other-${FAKE_KEY}` }),
    '__ideBoard:테스트앱': JSON.stringify({ code: CLASS_CODE, url: '' }),
    '__ideAiDevice': 'abcd1234efgh',
    '__ideAiLog:테스트앱': '[{"q":"질문"}]',
    '__ideStore:다른앱:x': '1',
  });
  const app = sandbox(ls);
  app.store.set('scores', [90, 80]);
  app.store.local.set('ai-key', FAKE_KEY);
  assert.equal(app.store.local.get('ai-key'), FAKE_KEY, '이 기기에서는 그대로 읽힘');
  assert.equal(app.store.local.get('없는것', '기본'), '기본');
  assert.deepEqual([...app.store.keys()], ['scores'], 'app.store.keys() 에는 섞이지 않음');

  const snap = app.backup.snapshot();
  const text = JSON.stringify(snap);
  assert.ok(!text.includes(FAKE_KEY), 'AI 키가 어떤 모양으로도 없어야 함 (다른 앱의 키 포함)');
  assert.ok(!text.includes(CLASS_CODE), '수업 코드도 없어야 함');
  assert.ok(!text.includes('abcd1234efgh'), '기기 이름표는 기기마다 달라야 함');
  assert.ok(!Object.keys(snap.localStorage).some((k) => k.startsWith('__ideLocal:')), 'app.store.local 값은 통째로 빠짐');
  assert.deepEqual(JSON.parse(snap.localStorage['__ideAi:테스트앱']), { provider: 'gemini', model: 'gemini-flash-latest', dailyLimit: 50 }, '키만 빠지고 나머지 설정은 남음');
  assert.equal(snap.localStorage['__ideStore:테스트앱:scores'], '[90,80]');
  assert.equal(snap.localStorage['__ideAiLog:테스트앱'], '[{"q":"질문"}]', '기록은 예전처럼 들어감');
  assert.ok(!('__ideStore:다른앱:x' in snap.localStorage), '다른 앱 자료는 예전처럼 빠짐');
});

test('백업 불러오기: 파일에 든 키는 받지 않고, 이 기기에 연결해 둔 AI 는 그대로 둔다', async () => {
  // 키가 들어 있던 예전 백업 파일 (다른 선생님이 준 파일일 수도 있다)
  const oldBackup = {
    kind: 'webapp-backup', version: 1, app: '테스트앱',
    localStorage: {
      '__ideAi:테스트앱': JSON.stringify({ provider: 'gemini', key: 'SOMEONE-ELSE-KEY', model: 'm' }),
      '__ideBoard:테스트앱': JSON.stringify({ code: CLASS_CODE }),
      '__ideLocal:테스트앱:ai-key': '"theirs"',
      '__ideAiDevice': 'zzzzzzzzzzzz',
      '__ideStore:테스트앱:scores': '[9]',
    },
  };
  const file = { text: async () => JSON.stringify(oldBackup) };

  // ① 이미 AI 를 연결해 둔 기기: 연결(제공자·키)이 통째로 그대로
  const mine = fakeStorage({
    '__ideAi:테스트앱': JSON.stringify({ provider: 'claude', key: 'MY-DEVICE-KEY', model: 'x' }),
    '__ideLocal:테스트앱:ai-key': '"mine"',
  });
  assert.equal(await sandbox(mine).backup.restore(file, { reload: false }), true);
  assert.deepEqual(JSON.parse(mine['__ideAi:테스트앱']), { provider: 'claude', key: 'MY-DEVICE-KEY', model: 'x' });
  assert.equal(mine['__ideLocal:테스트앱:ai-key'], '"mine"', '이 기기에만 두는 값은 백업으로 바뀌지 않음');
  assert.equal(mine['__ideAiDevice'], undefined, '남의 기기 이름표를 받지 않음');
  assert.equal(mine['__ideStore:테스트앱:scores'], '[9]', '자료는 되살아남');
  assert.equal(JSON.parse(mine['__ideBoard:테스트앱']).code, undefined, '수업 코드는 받지 않음');

  // ② 처음 쓰는 기기: 설정은 오지만 키는 오지 않음 (다시 넣어야 함)
  const fresh = fakeStorage();
  await sandbox(fresh).backup.restore(file, { reload: false });
  assert.deepEqual(JSON.parse(fresh['__ideAi:테스트앱']), { provider: 'gemini', model: 'm' });
  assert.ok(!JSON.stringify(fresh).includes('SOMEONE-ELSE-KEY'));
});

test('영역 AI 사용법: 백업에 무엇이 들어가는지와 이 기기에만 두는 자리(app.store.local)를 알려 준다', () => {
  const guide = skillsPromptSection({ enabled: ['backup'] });
  assert.match(guide, /app\.store\.local\.set/);
  assert.match(guide, /백업 파일에 들어가지 않고/);
  assert.match(guide, /지어내도 빠지지 않습니다/, '없는 규칙("local-only 자리는 빠진다")을 지어내지 않게');
});
