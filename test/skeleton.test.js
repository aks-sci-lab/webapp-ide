// 화면 뼈대(스켈레톤): 부품 정리 · AI 설계도 · 레이아웃 추천에 뼈대 싣기
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeParts, partsHtml, skeletonSpec, skeletonPromptSection, guessPartsFromText, parsePartsResponse, PART_KINDS, DRAWER_KINDS,
} from '../public/skeleton.js';
import { buildPrompt } from '../lib/ai.js';
import { parseProposeResponse } from '../lib/workflow.js';

test('skeleton: normalizeParts drops unknown kinds, clamps numbers, splits strings and gives every part a key', () => {
  const parts = normalizeParts([
    { t: 'title', text: '오늘', sub: '12월 8일', actions: '백업, 되돌리기' },
    { t: 'table', cols: ['번호', '점수'], rows: 500 },
    { t: 'nope', text: 'x' },
    { type: 'cards', n: -3, per: 'abc' },
    null,
    { t: 'list', k: 'undefined' },
    { t: 'list', k: 'undefined' },
  ], 'ai');
  assert.deepEqual(parts.map((p) => p.t), ['title', 'table', 'cards', 'list', 'list']);
  assert.deepEqual(parts[0].actions, ['백업', '되돌리기']);
  assert.equal(parts[1].rows, 30);
  assert.equal(parts[2].n, 1);
  assert.equal(parts[2].per, 4);
  assert.ok(parts.every((p) => p.src === 'ai' && /^[a-z0-9]{3,12}$/.test(p.k)));
  assert.equal(new Set(parts.map((p) => p.k)).size, parts.length, '같은 키가 두 번 나오면 새 키를 붙인다');
  assert.equal(normalizeParts('not a list').length, 0);
});

test('skeleton: 강조 카드 단추 — AI 가 고른 뼈대에는 할 일 없는 기본 단추를 채우지 않고, 사람이 비운 단추도 그대로', () => {
  const [ai] = normalizeParts([{ t: 'hero', text: '진자의 주기', sub: '실 길이와 주기' }], 'ai');
  assert.equal(ai.items, undefined, 'AI 뼈대: 바로가기 단추 없음');
  const [me] = normalizeParts([{ t: 'hero', text: '큰 글씨' }], 'me');
  assert.deepEqual(me.items, ['바로가기'], '사람이 새로 넣은 부품은 기본 모양 그대로');
  const [cleared] = normalizeParts([{ t: 'hero', text: '큰 글씨', items: [] }], 'me');
  assert.equal(cleared.items, undefined, '사람이 일부러 비운 단추는 다시 생기지 않음');
  const [kept] = normalizeParts([{ t: 'hero', text: '오늘 실험', items: ['측정하러 가기'] }], 'ai');
  assert.deepEqual(kept.items, ['측정하러 가기']);
});

test('skeleton: every drawer kind renders and escapes user text', () => {
  for (const t of DRAWER_KINDS) {
    assert.ok(PART_KINDS[t], t);
    const html = partsHtml(normalizeParts([{ t, ...PART_KINDS[t].d() }]));
    assert.match(html, /class="sk-part/, t);
  }
  const html = partsHtml(normalizeParts([{ t: 'sec', text: '<img src=x onerror=alert(1)>' }]), { interactive: true, regionId: 'a"b' });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /data-prid="a&quot;b"/);
});

test('skeleton: buildPrompt passes the drawn skeleton to the AI in order', () => {
  const region = { id: 'today-attend', title: '오늘 출결', x: 8, y: 3, w: 4, h: 3, parts: [
    { t: 'sec', text: '✅ 오늘 출결', link: '체크 ›' },
    { t: 'stats', items: ['출석', '결석', '지각'] },
    { t: 'chips', items: ['3 권하윤 지각'], note: '누르면 그 학생 출결 팝업' },
  ] };
  const layout = { name: '수업 수첩', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [region] };
  const prompt = buildPrompt({ layout, region, files: { html: '', css: '', js: '' }, request: '만들어 줘' });
  assert.match(prompt, /## 화면 뼈대/);
  const i1 = prompt.indexOf('소제목 "✅ 오늘 출결"');
  const i2 = prompt.indexOf('큰 숫자 요약 [출석 / 결석 / 지각]');
  const i3 = prompt.indexOf('※ 누르면 그 학생 출결 팝업');
  assert.ok(i1 > 0 && i2 > i1 && i3 > i2, prompt);
  const plain = buildPrompt({ layout: { ...layout, regions: [{ ...region, parts: undefined }] }, region: { ...region, parts: undefined }, files: { html: '', css: '', js: '' }, request: 'x' });
  assert.doesNotMatch(plain, /화면 뼈대/);
  assert.equal(skeletonPromptSection({}), '');
  assert.match(skeletonSpec(normalizeParts([{ t: 'table', cols: ['이름', '점수'], rows: 9 }])), /표: 열 \[이름, 점수\], 약 9줄/);
});

test('skeleton: layout proposal keeps parts per region, cleaned', () => {
  const proposed = parseProposeResponse(JSON.stringify({
    summary: 's',
    screens: [{ id: 'main', title: '메인', regions: [
      { id: 'main-head', title: '머리', purpose: 'p', parts: [{ t: 'appbar', text: '우리 반' }, { t: 'zzz' }] },
      { id: 'main-body', title: '본문', purpose: 'p' },
    ], layout: { fill: true, rows: [{ height: 1, cells: [{ id: 'main-head', width: 12 }] }, { height: 11, cells: [{ id: 'main-body', width: 12 }] }] } }],
    features: [],
  }));
  const head = proposed.regions.find((r) => r.id === 'main-head');
  assert.deepEqual(head.parts.map((p) => p.t), ['appbar']);
  assert.equal(head.parts[0].src, 'ai');
  assert.equal(proposed.regions.find((r) => r.id === 'main-body').parts, undefined);
});

test('skeleton: AI answer parsing and the no-AI guess', () => {
  const parts = parsePartsResponse('여기요\n[{"t":"sec","text":"오늘 출결"},{"t":"stats","items":["출석","결석"]}]\n끝');
  assert.deepEqual(parts.map((p) => p.t), ['sec', 'stats']);
  assert.throws(() => parsePartsResponse('없음'));
  assert.deepEqual(guessPartsFromText('백업한 적 없으면 노란 알림 + 지금 백업 버튼', '백업 알림').map((p) => p.t), ['banner', 'buttons']);
  assert.deepEqual(guessPartsFromText('학생 × 평가 점수 입력표, 환산 점수·석차', '점수 표').map((p) => p.t)[0], 'table');
  assert.equal(guessPartsFromText('반 이름, 되돌리기 버튼', '상단 헤더')[0].t, 'appbar');
  assert.ok(guessPartsFromText('', '').length >= 1);
});
