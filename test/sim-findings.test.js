import test from 'node:test';
import assert from 'node:assert/strict';
import { pruneStaleTests } from '../lib/stale-tests.js';

const tests = [
  { name: '찾기 버튼', steps: [{ action: 'click', selector: '#scan-btn' }] },
  { name: '추가 버튼', steps: [{ action: 'click', selector: '#add-btn' }, { action: 'expectCount', selector: '.device', value: '1' }] },
  { name: '다른 칸', steps: [{ action: 'click', selector: '#save' }] },
];

test('고친 영역에서 사라진 #id 를 찾는 옛 테스트만 뺀다', () => {
  const r = pruneStaleTests(tests, {
    oldHtml: '<button id="scan-btn">찾기</button><button id="add-btn">추가</button>',
    newHtml: '<button id="add-btn">추가</button>',
    otherHtml: '<button id="save">저장</button>',
  });
  assert.deepEqual(r.removed, [{ name: '찾기 버튼', id: 'scan-btn' }]);
  assert.equal(r.keep.length, 2);
});

test('다른 영역이나 JS 에 이름이 남아 있으면 지우지 않는다', () => {
  const moved = pruneStaleTests(tests, { oldHtml: '<b id="scan-btn"></b>', newHtml: '', otherHtml: '<i id="scan-btn"></i>' });
  assert.equal(moved.removed.length, 0);
  const byJs = pruneStaleTests(tests, { oldHtml: '<b id="scan-btn"></b>', newHtml: "el.id = 'scan-btn'", otherHtml: '' });
  assert.equal(byJs.removed.length, 0);
});

import { partLossWarning } from '../public/skeleton.js';

test('뼈대: 영역에 하나뿐인 탭·입력·버튼·자료 부품을 빼면 경고, 같은 역할이 남아 있으면 조용히', () => {
  const tab = { t: 'tabbar', k: 'a' };
  assert.match(partLossWarning([{ t: 'title', k: 'b' }, tab], tab), /옮겨 갈 수 없/);
  const table = { t: 'table', k: 'c' };
  assert.match(partLossWarning([table], table), /자료를 보여 줄 곳/);
  assert.equal(partLossWarning([table, { t: 'list', k: 'd' }], table), '');
  const input = { t: 'input', k: 'e' };
  assert.equal(partLossWarning([input, { t: 'form', k: 'f' }], input), '');
  assert.equal(partLossWarning([{ t: 'text', k: 'g' }], { t: 'text', k: 'g' }), '');
});

import { offSkillsUsed } from '../lib/validate.js';

test('꺼 둔 기능을 코드가 쓰면 찾는다 (켜 둔 것·주석·비슷한 이름은 아님)', () => {
  assert.deepEqual(offSkillsUsed("app.timer.mount('#t', { seconds: 60 }); app.qr.render('#q', url)", ['print']), ['timer', 'qr']);
  assert.deepEqual(offSkillsUsed("app.timer.mount('#t')", ['timer']), []);
  assert.deepEqual(offSkillsUsed('// app.qr.render 는 안 씀\nconst apps = 1; myapp.ble.x()', []), []);
  assert.deepEqual(offSkillsUsed("window.app.ble.mount('#d'); app.store.set('k', 1)", []), ['backup', 'bluetooth']);
});
