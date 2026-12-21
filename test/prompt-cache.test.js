// 프롬프트 캐시: 바뀌지 않는 앞부분을 먼저, 바뀌는 뒷부분을 뒤에 — 그리고 사용량·비용에 캐시 읽기/쓰기 반영
import test from 'node:test';
import assert from 'node:assert/strict';
import { anthropicParams, buildPromptParts, buildPrompt, normalizeUsage, SYSTEM, AI_EFFORT } from '../lib/ai.js';
import { geminiParts } from '../lib/gemini.js';
import { openAiUserContent } from '../lib/local.js';
import { buildCliInvocation } from '../lib/cli.js';
import { usageCost, cacheRates } from '../lib/logger.js';

const regionA = { id: 'head', title: '머리글', x: 0, y: 0, w: 12, h: 2 };
const regionB = { id: 'main', title: '본문', x: 0, y: 2, w: 12, h: 10 };
const layout = { name: '실험 앱', appPrompt: '진자의 주기를 재는 앱', grid: { cols: 12, rows: 12, gap: 8, fill: true }, regions: [regionA, regionB] };
const common = {
  layout,
  projectRequest: '화면 두 개로 실험 앱을 만들어 주세요',
  decisions: '- 버튼은 44px 이상',
  appNotes: '\n# 이 앱에 켜진 스킬 (가짜)\n- 💾 저장\n',
};

test('prompt-cache: buildPromptParts keeps app-wide parts in the same stable prefix for every region', () => {
  const a = buildPromptParts({ ...common, region: regionA, files: { html: '<h1>x</h1>', css: '', js: '' }, request: '제목 만들기', regionNotes: '\n# 같은 공통 부품 (가짜)\n' });
  const b = buildPromptParts({ ...common, region: regionB, files: { html: '', css: '', js: '' }, request: '표 만들기', measured: '높이 300px' });
  assert.equal(a.stable, b.stable, '영역이 달라도 앞부분은 글자 하나까지 같아야 캐시가 맞는다');
  for (const part of ['# 앱', '진자의 주기', '# 결정 메모', '버튼은 44px', '# 프로젝트 전체 요청', '# 이 앱에 켜진 스킬', '그리드: 12열']) {
    assert.ok(a.stable.includes(part), part);
  }
  for (const part of ['ID: head', '제목 만들기', '<h1>x</h1>', '# 같은 공통 부품', '# 다른 영역']) {
    assert.ok(!a.stable.includes(part), `앞부분에 영역별 내용이 들어가면 안 됨: ${part}`);
    assert.ok(a.volatile.includes(part), part);
  }
  assert.ok(a.volatile.trimEnd().endsWith('# 요청\n제목 만들기'), '요청은 맨 끝');
  assert.equal(buildPrompt({ ...common, region: regionA, files: { html: '', css: '', js: '' }, request: 'r' }),
    (({ stable, volatile }) => stable + volatile)(buildPromptParts({ ...common, region: regionA, files: { html: '', css: '', js: '' }, request: 'r' })));
});

test('prompt-cache: Anthropic request puts cache_control on the system and the stable prefix, volatile text after it', () => {
  const { stable, volatile } = buildPromptParts({ ...common, region: regionB, files: { html: '', css: '', js: '' }, request: '표 만들기' });
  const images = [{ mime: 'image/png', data: 'AAAA' }];
  const body = anthropicParams({ model: 'claude-opus-5-5', prompt: stable + volatile, stable, images });
  assert.equal(body.output_config.effort, AI_EFFORT);
  assert.ok(Array.isArray(body.system));
  assert.equal(body.system.at(-1).text, SYSTEM);
  assert.deepEqual(body.system.at(-1).cache_control, { type: 'ephemeral' });
  const content = body.messages[0].content;
  assert.equal(content[0].text, stable);
  assert.deepEqual(content[0].cache_control, { type: 'ephemeral' });
  assert.equal(content[1].type, 'image', '그림은 캐시되는 앞부분 뒤에');
  assert.equal(content.at(-1).text, volatile);
  assert.equal(content.at(-1).cache_control, undefined, '바뀌는 뒷부분에는 캐시 표시 없음');
  const marks = JSON.stringify(body).match(/cache_control/g).length;
  assert.ok(marks <= 4, '중단점은 최대 4개');

  // 앞부분을 모르면(다른 용도의 호출) system 만 캐시하고 사용자 글은 그대로
  const plain = anthropicParams({ model: 'claude-opus-5-5', prompt: '그냥 질문', system: '짧은 지침' });
  assert.equal(plain.messages[0].content, '그냥 질문');
  assert.deepEqual(plain.system[0].cache_control, { type: 'ephemeral' });
  // stable 이 prompt 의 앞부분이 아니면 무시 (잘못 자르지 않게)
  const wrong = anthropicParams({ model: 'm', prompt: 'abc', stable: 'xyz' });
  assert.equal(wrong.messages[0].content, 'abc');
});

test('prompt-cache: Gemini and OpenAI-compatible keep the stable text before pictures', () => {
  const images = [{ mime: 'image/png', data: 'AAAA' }];
  const g = geminiParts({ prompt: 'STABLE-rest', stable: 'STABLE-', images });
  assert.deepEqual(g.map((p) => p.text ?? 'img'), ['STABLE-', 'img', 'rest']);
  assert.deepEqual(geminiParts({ prompt: 'p', images: [] }), [{ text: 'p' }]);
  const o = openAiUserContent({ prompt: 'STABLE-rest', stable: 'STABLE-', images });
  assert.deepEqual(o.map((p) => p.text ?? p.type), ['STABLE-', 'image_url', 'rest']);
  assert.equal(openAiUserContent({ prompt: 'p', stable: 'p' }), 'p', '그림이 없으면 글 하나 그대로');
});

test('prompt-cache: Claude Code CLI gets the same effort as the API path', () => {
  assert.deepEqual(buildCliInvocation({ preset: 'claude', model: 'claude-opus-5-5', effort: AI_EFFORT }).args,
    ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--model', 'claude-opus-5-5', '--effort', AI_EFFORT]);
  assert.ok(!buildCliInvocation({ preset: 'claude', args: '-p --effort high', effort: 'medium' }).args.includes('medium'), '사용자가 적은 값을 덮지 않음');
  assert.ok(!buildCliInvocation({ preset: 'codex', effort: 'medium' }).args.includes('--effort'), '플래그를 모르는 CLI 에는 넣지 않음');
  assert.ok(!buildCliInvocation({ preset: 'claude', effort: 'x; rm' }).args.includes('--effort'), '이상한 값은 버림');
});

test('prompt-cache: usage cost counts cache reads cheaply and cache writes at 1.25×', () => {
  const price = { in: 4, out: 20 };
  const u = normalizeUsage({ input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 10000, cache_creation_input_tokens: 2000, server_tool_use: null });
  assert.deepEqual(Object.keys(u).sort(), ['cache_creation_input_tokens', 'cache_read_input_tokens', 'input_tokens', 'output_tokens']);
  const r = cacheRates('claude', 'claude-haiku-5-5');
  assert.deepEqual(r, { read: 0.1, write: 1.25 });
  const { cost, noCache } = usageCost(u, price, 'claude', 'claude-haiku-5-5');
  assert.ok(Math.abs(cost - (1000 * 4 + 10000 * 4 * 0.1 + 2000 * 4 * 1.25 + 100 * 20) / 1e6) < 1e-12);
  assert.ok(Math.abs(noCache - (13000 * 4 + 100 * 20) / 1e6) < 1e-12);
  assert.ok(cost < noCache);
  assert.deepEqual(usageCost(u, undefined, 'claude', 'x'), { cost: 0, noCache: 0 });
});
