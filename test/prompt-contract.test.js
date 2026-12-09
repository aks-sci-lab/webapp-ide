// 계획·영역 프롬프트 조립: 문장 가운데서 자르지 않기, 런타임 약속 공유, 화면마다 실제 그리드, 아래 탭 영역, 디자인 상태·계열 색
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, clipText, clipCode, RUNTIME_CONTRACT, SYSTEM } from '../lib/ai.js';
import {
  regionContract, buildDistributePrompt, DISTRIBUTE_PROMPTS_SYSTEM, PLAN_REVIEW_SYSTEM, PROPOSE_LAYOUT_SYSTEM, tabRegions, gridSummary,
} from '../lib/workflow.js';
import { PLAN_SYSTEM } from '../lib/planner.js';
import { listLead, skeletonSpec, normalizeParts, guessPartsFromText } from '../public/skeleton.js';
import { ensureSemanticTokens, readTokens } from '../public/tokens.js';
import { designPromptSection, writeDesign, readDesign } from '../public/design-tokens.js';
import { upsertDesignCss } from '../public/guide.js';

test('clipText: 줄·문장 경계에서 자르고 … 를 붙인다', () => {
  const s = '첫 줄은 짧아요. 그래도 몇 마디 더 적어 둡니다.\n둘째 줄에서 모둠을 골라 측정값 표에 적기\n셋째 줄도 길게 이어서 적어 봅니다';
  const c = clipText(s, 50);
  assert.ok(c.length <= 52, c);
  assert.ok(c.endsWith('…'));
  assert.ok(!/측$/.test(c.replace(/\s*…$/, '')), c);
  assert.equal(clipText('짧은 글', 100), '짧은 글');
});

test('clipCode: 코드는 줄 단위로만 자른다', () => {
  const js = Array.from({ length: 50 }, (_, i) => `const v${i} = root.querySelector('#el-${i}');`).join('\n');
  const c = clipCode(js, 400);
  const lines = c.split('\n');
  assert.match(lines.at(-1), /^\/\/ … 아래 \d+줄 생략$/);
  for (const l of lines.slice(0, -1)) assert.match(l, /^const v\d+ = root\.querySelector\('#el-\d+'\);$/);
  assert.match(clipCode('<div>\n'.repeat(100), 50, 'html'), /<!-- … 아래 \d+줄 생략 -->$/);
});

test('regionContract: 공유 상태 기본값·보내는 자료·자료 모양을 남긴다', () => {
  const p = "측정값 표 영역. 시작 때 app.persist('mea-table:rows', {}) 후 모둠 자료 객체 { 모둠: [ { L, t10 } ] } 를 고칠 때마다 app.set('mea-table:rows', 전체) 하고 app.emit('mea-table:data', { group, rows }). app.on('prep-header:group') 받으면 다시 그림. ".repeat(3);
  const c = regionContract(p);
  assert.ok(c.length <= 520, String(c.length));
  assert.match(c, /mea-table:rows=\{\}/);
  assert.match(c, /mea-table:data\(\{ group, rows \}\)/);
  assert.match(c, /\{ 모둠: \[ \{ L, t10 \} \] \}/);
  assert.match(c, /받음 prep-header:group/);
});

const screenLayout = () => ({
  name: '실험', mode: 'grid', appPrompt: '앱 이름: 실험\n목적: 진자', grid: { cols: 12, rows: 8, gap: 8, fill: true },
  screens: [
    { id: 'prep', title: '준비', grid: { cols: 12, rows: 8, gap: 8, fill: true }, regions: [
      { id: 'prep-main', title: '본문', x: 0, y: 0, w: 12, h: 7 },
      { id: 'prep-tabs', title: '아래 탭', x: 0, y: 7, w: 12, h: 1, parts: [{ t: 'tabbar', items: ['준비', '측정'] }] },
    ] },
    { id: 'mea', title: '측정', grid: { cols: 12, rows: 10, gap: 8, fill: true }, regions: [
      { id: 'mea-table', title: '표', x: 0, y: 0, w: 12, h: 9 },
      { id: 'mea-tabs', title: '아래 탭', x: 0, y: 9, w: 12, h: 1 },
    ] },
  ],
});

test('buildPrompt: 화면마다 실제 그리드, 같은 워크로드 설명은 한 번만', () => {
  const layout = screenLayout();
  const region = layout.screens[1].regions[0];
  const p = buildPrompt({ layout, region, files: { html: '', css: '', js: '' }, request: '표', projectRequest: '앱 이름: 실험\n목적: 진자\n화면 2개' });
  assert.match(p, /prep 12열 × 8행 · mea 12열 × 10행/);
  assert.match(p, /화면: mea \(측정\) — 이 화면 그리드 12열 × 10행/);
  assert.doesNotMatch(p, /그리드: 12열 × 8행/);
  assert.match(p, /설명: 아래 "프로젝트 전체 요청" 참고/);
  assert.match(SYSTEM, /screen:change/);
  assert.ok(SYSTEM.includes(RUNTIME_CONTRACT));
});

test('지시 분배·계획 점검·작업 계획이 같은 런타임 약속을 본다', () => {
  for (const sys of [DISTRIBUTE_PROMPTS_SYSTEM, PLAN_REVIEW_SYSTEM]) assert.ok(sys.includes(RUNTIME_CONTRACT));
  assert.match(PLAN_SYSTEM, /app\.persist/);
  assert.match(RUNTIME_CONTRACT, /영역ID:동작/);
  assert.match(RUNTIME_CONTRACT, /position:fixed/);
  assert.match(RUNTIME_CONTRACT, /왼쪽/);
});

test('지시 분배: 화면마다 그리드와 아래 탭 영역을 같은 지시로', () => {
  const layout = screenLayout();
  assert.deepEqual(tabRegions(layout).map((t) => t.id), ['prep-tabs', 'mea-tabs']);
  assert.match(gridSummary(layout), /prep 12열 × 8행, mea 12열 × 10행/);
  const p = buildDistributePrompt({ workload: '진자 실험', layout });
  assert.match(p, /# 아래 탭 영역/);
  assert.match(p, /- mea-tabs \[화면:mea\]/);
  assert.doesNotMatch(p, /\(12열 × 8행, 화면 채우기\)/);
  assert.match(PROPOSE_LAYOUT_SYSTEM, /<화면ID>-tabs/);
});

test('뼈대: 목록 앞 글자에 번호를 겹쳐 붙이지 않고, 할 일 없는 "메뉴" 버튼을 만들지 않는다', () => {
  assert.equal(listLead('1)', 0), '1)');
  assert.equal(listLead('1)', 1), '2)');
  assert.equal(listLead('①', 2), '③');
  assert.equal(listLead(')', 1), '2)');
  assert.equal(listLead('❓', 3), '❓');
  assert.equal(listLead('🎒', 0), '🎒');
  assert.doesNotMatch(skeletonSpec(normalizeParts([{ t: 'list', rows: 3, lead: '1)' }])), /11\)/);
  const bar = normalizeParts([{ t: 'appbar', text: '실험' }])[0];
  assert.ok(!bar.items?.length);
  assert.doesNotMatch(skeletonSpec([bar]), /메뉴/);
  assert.doesNotMatch(JSON.stringify(guessPartsFromText('', '상단 헤더')), /메뉴/);
});

test('디자인: 상태 색·계열 색을 채우고 영역 AI 에게 알려 준다', () => {
  const css = ensureSemanticTokens(upsertDesignCss('', { mood: 'fresh' }));
  const names = readTokens(css).tokens.map((t) => t.name);
  for (const n of ['--ok', '--warn', '--danger', '--c1', '--c6', '--primary']) assert.ok(names.includes(n), n);
  const sec = designPromptSection(css);
  assert.match(sec, /var\(--c1\)/);
  assert.match(sec, /var\(--warn\)/);
  assert.match(sec, /계열 색/);
  // 아직 없는 앱에는 기본값을 함께 쓰는 꼴로
  assert.match(designPromptSection(upsertDesignCss('', { mood: 'calm' })), /var\(--ok, #2f9e44\)/);
  // 어두운 바탕이면 상태 색도 밝게
  const night = readDesign(writeDesign('', { '--bg': '#14161c' }));
  assert.equal(night.values['--ok'], '#51cf66');
  // 사람이 정한 값은 그대로
  assert.match(ensureSemanticTokens(':root { --danger: #c92a2a; }'), /--danger: #c92a2a/);
});
