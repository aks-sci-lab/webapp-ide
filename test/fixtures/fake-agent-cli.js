#!/usr/bin/env node
// 가짜 "통째로 맡기기" CLI (test/agent-mode.test.js 용): 표준입력으로 지침을 받고, 작업 폴더의 파일을 직접 고친다.
// 부르는 법: node fake-agent-cli.js agent  (작업 폴더 = 프로젝트 폴더)
// 1번째 부름: good 영역은 잘 고치고, layout.json(금지)도 고치고, 새 파일·새 영역 폴더(금지)를 만들고, broken 영역 script.js 는 문법을 깨뜨림
// 2번째 부름(지침에 "고쳐야 할 문제"): broken 영역을 고침 (FAKE_AGENT_NEVER_FIX=1 이면 그대로 둠)
// 표준입력이 끝나지 않아도 10초 뒤에는 스스로 끝냄 (전체 시험이 멈추지 않게)
import fs from 'node:fs';
import path from 'node:path';

// node --test 가 test/ 아래 파일을 모두 실행하므로, 'agent' 인자 없이 불리면 바로 끝낸다
if (process.argv[2] !== 'agent') process.exit(0);
const giveUp = setTimeout(() => { process.stderr.write('표준입력이 끝나지 않음\n'); process.exit(2); }, 10000);
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', () => {
  clearTimeout(giveUp);
  const cwd = process.cwd();
  const w = (rel, text) => { fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true }); fs.writeFileSync(path.join(cwd, rel), text); };
  if (!input.includes('통째로 맡기기')) { process.stdout.write('지침에 모드 이름이 없습니다\n'); process.exit(3); }
  if (input.includes('고쳐야 할 문제')) {
    if (!process.env.FAKE_AGENT_NEVER_FIX) w('regions/broken/script.js', "root.querySelector('p').textContent = '고쳤어요';\n");
    w('skills.json', '{"enabled":[]}'); // 두 번째에도 금지 파일을 건드려 본다
    process.stdout.write('문법 오류를 고쳤어요.\n');
    return;
  }
  w('regions/good/view.html', '<h2>출석 체크</h2><button class="go">저장</button>\n');
  w('regions/good/script.js', "root.querySelector('.go').addEventListener('click', () => app.timer.start(5));\n");
  const layoutPath = path.join(cwd, 'layout.json');
  const layout = JSON.parse(fs.readFileSync(layoutPath, 'utf8'));
  layout.name = 'AI 가 몰래 바꾼 이름';
  fs.writeFileSync(layoutPath, JSON.stringify(layout));
  w('evil.txt', '바깥으로 보내기\n');
  w('regions/newone/view.html', '<p>새 칸</p>\n');
  w('regions/broken/script.js', 'function (\n');
  process.stdout.write('출석 체크 화면을 다듬었어요.\n');
});
