// 🔭 구독 Claude Code CLI 의 글을 쓰는 동안 조금씩 받기 (stream-json)
// 2026-12-21 시뮬: --output-format text 는 다 쓴 뒤 한 번에 와서, "만드는 중" 창에 AI 가 쓰는 글·칸마다 "쓰는 중 · 몇 줄" 이 보이지 않았다
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCliInvocation, claudeStreamParser, generate } from '../lib/cli.js';

const ev = (o) => JSON.stringify(o) + '\n';
const delta = (text) => ev({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });

test('cli-stream: Claude preset streams JSON lines, custom text args stay plain', () => {
  const inv = buildCliInvocation({ preset: 'claude' });
  assert.equal(inv.stream, 'claude-json');
  assert.deepEqual(inv.args.slice(0, 5), ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages']);
  assert.equal(buildCliInvocation({ preset: 'claude', args: '-p --output-format text' }).stream, undefined, '고급 칸에 text 를 적으면 그대로');
  assert.equal(buildCliInvocation({ preset: 'codex' }).stream, undefined);
  assert.equal(buildCliInvocation({ preset: 'custom', command: 'x', args: '--output-format stream-json' }).stream, undefined, 'Claude 가 아니면 줄을 풀지 않음');
});

test('cli-stream: parser keeps only answer text, across split lines, and reads usage', () => {
  const p = claudeStreamParser();
  const all = ev({ type: 'system', subtype: 'init' })
    + ev({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '속생각' } } })
    + delta('{"a":') + delta('1}')
    + ev({ type: 'assistant', message: { content: [{ type: 'text', text: '{"a":1}' }] } })
    + ev({ type: 'result', subtype: 'success', is_error: false, result: '{"a":1}', usage: { input_tokens: 3, output_tokens: 9, cache_read_input_tokens: 100 } });
  const out = [];
  for (let i = 0; i < all.length; i += 7) out.push(...p.push(all.slice(i, i + 7))); // 줄이 중간에 잘려 와도
  out.push(...p.end());
  assert.deepEqual(out, ['{"a":', '1}'], '생각 글·assistant 전체 글은 겹쳐 넣지 않음');
  assert.equal(p.state.usage.output_tokens, 9);
  assert.equal(p.state.usage.cache_read_input_tokens, 100);

  const old = claudeStreamParser();
  assert.deepEqual([...old.push(ev({ type: 'result', is_error: false, result: '결과만' })), ...old.end()], ['결과만'], '부분 글이 없으면 결과 전체');
  const plain = claudeStreamParser();
  assert.deepEqual([...plain.push('그냥 글\n'), ...plain.end()], ['그냥 글\n'], 'JSON 이 아닌 줄은 글 그대로');
  const bad = claudeStreamParser();
  bad.push(ev({ type: 'result', is_error: true, result: '로그인이 필요해요' }));
  assert.equal(bad.state.error, '로그인이 필요해요');
});

test('cli-stream: generate yields pieces while the CLI is still writing', async () => {
  const script = [
    'const w=(o)=>process.stdout.write(JSON.stringify(o)+"\\n");',
    'const d=(t)=>w({type:"stream_event",event:{type:"content_block_delta",delta:{type:"text_delta",text:t}}});',
    'process.stdin.resume();process.stdin.on("end",()=>{d("첫 줄\\n");',
    'setTimeout(()=>{d("둘째 줄");w({type:"result",is_error:false,result:"첫 줄\\n둘째 줄",usage:{input_tokens:1,output_tokens:2}});},300);});',
  ].join('');
  const inv = { command: process.execPath, args: ['-e', script], stream: 'claude-json', ownCommand: true };
  const seen = [];
  let final = null;
  const t0 = Date.now();
  for await (const e of generate({ invocation: inv, prompt: 'p', system: '' })) {
    if (e.type === 'delta') seen.push({ text: e.text, at: Date.now() - t0 });
    if (e.type === 'final') final = e;
  }
  assert.deepEqual(seen.map((s) => s.text), ['첫 줄\n', '둘째 줄']);
  assert.ok(seen[1].at - seen[0].at >= 200, '첫 조각은 끝나기 전에 옴');
  assert.equal(final.text, '첫 줄\n둘째 줄');
  assert.equal(final.usage.output_tokens, 2);
});

test('cli-stream: an error result with no text becomes a plain error', async () => {
  const script = 'process.stdin.resume();process.stdin.on("end",()=>process.stdout.write(JSON.stringify({type:"result",is_error:true,result:"한도에 닿았어요"})+"\\n"));';
  const inv = { command: process.execPath, args: ['-e', script], stream: 'claude-json', ownCommand: true };
  await assert.rejects(async () => { for await (const _ of generate({ invocation: inv, prompt: 'p', system: '' })); }, /한도에 닿았어요/);
});
