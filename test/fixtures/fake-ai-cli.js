// 가짜 AI CLI: AI 연결 다리 시험용. node fake-ai-cli.js <gemini|claude|codex> ...진짜 CLI 인자
// 표준입력으로 받은 질문, 받은 인자, 지침 파일, 작업 폴더를 FAKE_LOG_DIR 에 남기고, 그 CLI 의 출력 모양으로 답한다.
// 질문에 든 낱말로 동작을 바꾼다: SLOW(오래 걸림, FAKE_SLOW_MS 밀리초 — 기본 5초) · LEAK(비밀값이 든 답) · NOLOGIN(로그인 안 됨) · EMPTY(빈 답)
//   HUGE(600KB 넘는 긴 답). SLOW 가 끝나면 FAKE_LOG_DIR 에 <kind>-done-<pid> 표시를 남긴다 (중간에 끝냈는지 보려고)
import fs from 'node:fs';
import path from 'node:path';

const [kind, ...args] = process.argv.slice(2);
// node --test 가 test/ 아래 파일을 모두 실행하므로, CLI 이름 없이 불리면 바로 끝낸다 (표준입력을 기다리며 멈추지 않게)
if (!['gemini', 'claude', 'codex'].includes(kind)) process.exit(0);
// 로그인 상태 묻기: FAKE_LOGIN_DIR 이 있으면 그 폴더에 <kind> 파일이 있을 때만 로그인된 것으로
const loggedIn = !process.env.FAKE_LOGIN_DIR || fs.existsSync(path.join(process.env.FAKE_LOGIN_DIR, kind));
if (kind === 'claude' && args[0] === 'auth' && args[1] === 'status') {
  process.stdout.write(JSON.stringify({ loggedIn, authMethod: loggedIn ? 'claude.ai' : 'none' }, null, 2));
  process.exit(loggedIn ? 0 : 1);
}
if (kind === 'codex' && args[0] === 'login' && args[1] === 'status') {
  process.stderr.write(loggedIn ? 'Logged in using ChatGPT\n' : 'Not logged in\n');
  process.exit(loggedIn ? 0 : 1);
}
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', async () => {
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const systemFile = kind === 'gemini' ? process.env.GEMINI_SYSTEM_MD : kind === 'claude' ? arg('--system-prompt-file') : (args.find((a) => a.startsWith('model_instructions_file=')) || '').split('=').slice(1).join('=');
  const system = systemFile ? fs.readFileSync(systemFile, 'utf8') : '';
  const cwdFiles = fs.readdirSync(process.cwd());
  if (process.env.FAKE_LOG_DIR) {
    fs.mkdirSync(process.env.FAKE_LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(process.env.FAKE_LOG_DIR, `${kind}-${Date.now()}-${process.pid}.json`), JSON.stringify({ kind, args, input, system, cwd: process.cwd(), cwdFiles }));
  }
  if (/SLOW/.test(input)) {
    await new Promise((r) => setTimeout(r, Number(process.env.FAKE_SLOW_MS) || 5000));
    if (process.env.FAKE_LOG_DIR) fs.writeFileSync(path.join(process.env.FAKE_LOG_DIR, `${kind}-done-${process.pid}`), 'done');
  }
  let answer = /EMPTY/.test(input) ? '' : `${kind} 답: ${input.split('\n').filter(Boolean).at(-1) || ''}`;
  if (/HUGE/.test(input)) answer += '\n' + '가'.repeat(220 * 1024);
  // FAKE_RELAY_URL: 받은 지침·질문을 흉내 AI(OpenAI 호환, test/fixtures/guide-mock-ai.js)에 그대로 물어 그 답을 낸다
  // → 웹앱제작기가 CLI 로 앱을 만드는 흐름 전체를 진짜 AI 없이 볼 수 있다
  if (process.env.FAKE_RELAY_URL && !/NOLOGIN|EMPTY|LEAK|HUGE/.test(input)) {
    const r = await fetch(process.env.FAKE_RELAY_URL.replace(/\/+$/, '') + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'sim', stream: true, messages: [{ role: 'system', content: system }, { role: 'user', content: input }] }) });
    answer = (await r.text()).split('\n').filter((l) => l.startsWith('data: ') && l !== 'data: [DONE]')
      .map((l) => { try { return JSON.parse(l.slice(6)).choices?.[0]?.delta?.content || ''; } catch { return ''; } }).join('');
  }
  if (/LEAK/.test(input)) answer += '\n-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----\n키 sk-ant-api03-abcdefghijklmnop';
  if (/CODE/.test(input)) answer += ' 코드 ' + (process.env.FAKE_ECHO_CODE || '');
  const noLogin = /NOLOGIN/.test(input) || !loggedIn;
  if (kind === 'claude') {
    process.stdout.write(JSON.stringify(noLogin ? { type: 'result', is_error: true, result: 'Not logged in · Please run /login' } : { type: 'result', is_error: false, result: answer, usage: { input_tokens: input.length, output_tokens: answer.length, cache_read_input_tokens: 7, cache_creation_input_tokens: 3 } }));
  } else if (kind === 'gemini') {
    if (noLogin) { process.stderr.write(JSON.stringify({ error: { type: 'Error', message: 'Please set an Auth method', code: 41 } }, null, 2)); process.exit(41); }
    process.stdout.write(JSON.stringify({ session_id: 'x', response: answer, stats: { models: { 'gemini-fake': { tokens: { prompt: 100, candidates: 20, total: 125, cached: 30, thoughts: 5 } } } } }, null, 2));
  } else {
    if (noLogin) { process.stderr.write('Error: Not logged in. Run codex login\n'); process.exit(1); }
    process.stdout.write('OpenAI Codex v0\n--------\n(작업 기록)\n');
    fs.writeFileSync(arg('-o'), answer);
  }
});
