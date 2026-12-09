// 쉬운 모드 위 막대: ⋯ 더 보기 시트가 숨긴 버튼을 모두 담는지 (버튼이 시트에도 위 막대에도 없으면 기능을 잃는다)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MORE_GROUPS, moreSheetHtml } from '../public/simple-bar.js';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/simple-bar.css', import.meta.url), 'utf8');

test('쉬운 모드에서 숨긴 위 막대 버튼은 모두 ⋯ 더 보기 카드로 갈 수 있다', () => {
  const hidden = [...css.match(/body:not\(\.pro-mode\) :is\(([^)]*)\)/)[1].matchAll(/#(\w+)/g)].map((m) => '#' + m[1]);
  const inSheet = new Set(MORE_GROUPS.flatMap((g) => g.items.map((i) => i.target)));
  for (const id of hidden) {
    assert.ok(inSheet.has(id), `${id} 는 숨겼는데 더 보기에 없음`);
    assert.ok(html.includes(`id="${id.slice(1)}"`), `${id} 버튼이 index.html 에 있어야 함`);
  }
  assert.ok(html.includes('id="btnMore"'));
});

test('더 보기 시트: 없는 버튼의 카드는 빼고, 빈 묶음은 그리지 않는다', () => {
  const out = moreSheetHtml(MORE_GROUPS, (sel) => sel === '#btnSettings');
  assert.match(out, /AI 연결/);
  assert.doesNotMatch(out, /길잡이|만들기 · 고치기/);
});
