// 프로젝트 폴더의 AGENTS.md (+ CLAUDE.md · GEMINI.md 안내): 만들기·사람이 쓴 것 남기기·서버가 바뀔 때 다시 쓰기
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { buildProjectAgentsMd, writeAgentFiles, nextPointer, POINTERS, USER_MARK } from '../lib/agents-md.js';
import { freePortPair } from './fixtures/free-port.js';

const tmpDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'agents-md-'));

test('buildProjectAgentsMd: 앱 설명·지도·켜고 끈 기능·결정 메모·대화 규칙·금지 행동이 들어간다', () => {
  const md = buildProjectAgentsMd({
    layout: { name: '출석부', mode: 'grid', appPrompt: '우리 반 출석을 누르면 저장', regions: [{ id: 'list', title: '명단' }] },
    mapText: '[화면 메인]\n- list "명단" · 이어짐: 📣 알림 list:pick→detail',
    modules: [
      { id: 'timer', icon: '⏱', title: '타이머', on: true, usedIn: ['list'], guide: '- ⏱ 타이머: app.timer.mount(...)', customized: false },
      { id: 'aiChat', icon: '💬', title: 'AI 채팅', on: true, usedIn: [], guide: 'app.ai.mount(...)', customized: true },
      { id: 'bluetooth', icon: '📶', title: '블루투스', on: false, usedIn: [] },
    ],
    decisions: '# 결정 메모\n- 버튼은 크게\n색은 초록',
    harness: { rules: '학생 이름을 답에 쓰지 않기', confirmRisky: true, answerMax: 700 },
    toneText: '쉬운 말로',
    verifyCommand: 'node "/opt/ide/lib/app-verify.js" "출석부"',
    projectName: '출석부',
  });
  assert.match(md, /^# AGENTS\.md — 출석부/);
  assert.match(md, /\[시스템 지침\]/, '제작기가 부를 때는 지침의 출력 형식만 따르라는 안내');
  assert.match(md, /통째로 맡기기.*직접 고치세요/, '통째로 맡기기 모드에서는 고쳐도 되는 파일을 직접 고친다는 안내');
  assert.match(md, /우리 반 출석을 누르면 저장/);
  assert.match(md, /list:pick→detail/);
  assert.match(md, /⏱ \*\*타이머\*\* \(`timer`\) — 쓰는 영역: list\n  - 사용법: app\.timer\.mount/);
  assert.match(md, /이 프로젝트용으로 고침/);
  assert.match(md, /꺼 둔 기능.*블루투스\(`bluetooth`\)/);
  assert.match(md, /- 버튼은 크게\n- 색은 초록/);
  assert.match(md, /- 학생 이름을 답에 쓰지 않기/);
  assert.match(md, /`layout\.json` \| ⛔/);
  assert.match(md, /if \(A\.<이름>\) return;/);
  assert.match(md, /## 8\. 파일 하나가 기본[\s\S]*사이트 프로젝트[\s\S]*사람에게 제안/);
  assert.match(md, /app-verify\.js" "출석부"/);
  assert.ok(md.length < 24000, 'Codex 기본 한도(32KiB) 안');
});

test('nextPointer: 없으면 만들고, 예전 자동 안내는 바꾸고, 사람이 쓴 것은 남긴 채 가져오기 줄만 더한다', () => {
  assert.equal(nextPointer('CLAUDE.md', null), POINTERS['CLAUDE.md']);
  assert.equal(nextPointer('CLAUDE.md', POINTERS['CLAUDE.md']), null);
  assert.equal(nextPointer('CLAUDE.md', `${POINTERS['CLAUDE.md']}\n내 메모\n`), null);
  assert.equal(nextPointer('CLAUDE.md', '# 프로젝트 구조\n\n- layout.json : 그리드 크기와 영역 목록 (id…)\n'), POINTERS['CLAUDE.md']);
  assert.equal(nextPointer('GEMINI.md', '내 규칙\n'), `${POINTERS['GEMINI.md']}\n내 규칙\n`);
  assert.equal(nextPointer('GEMINI.md', '내 규칙\n@./AGENTS.md\n'), null);
  assert.match(POINTERS['CLAUDE.md'], /^@AGENTS\.md$/m);
  assert.match(POINTERS['GEMINI.md'], /^@\.\/AGENTS\.md$/m);
});

test('writeAgentFiles: 사람이 적은 아래쪽은 남기고, 내용이 같으면 다시 쓰지 않는다', async () => {
  const dir = await tmpDir();
  try {
    await fs.writeFile(path.join(dir, 'CLAUDE.md'), '내가 쓴 규칙\n');
    let changed = await writeAgentFiles(dir, '# AGENTS.md — 가\n\n본문1\n');
    assert.deepEqual(changed.sort(), ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']);
    const claude = await fs.readFile(path.join(dir, 'CLAUDE.md'), 'utf8');
    assert.match(claude, /^<!--[^\n]*\n# [^\n]*\n\n@AGENTS\.md\n\n내가 쓴 규칙\n$/);

    const agentsPath = path.join(dir, 'AGENTS.md');
    await fs.appendFile(agentsPath, '- 우리 학교는 급식 메뉴를 보여 주지 않는다\n');
    changed = await writeAgentFiles(dir, '# AGENTS.md — 가\n\n본문2\n');
    assert.deepEqual(changed, ['AGENTS.md']);
    const agents = await fs.readFile(agentsPath, 'utf8');
    assert.match(agents, /본문2/);
    assert.doesNotMatch(agents, /본문1/);
    assert.ok(agents.includes(`${USER_MARK}\n- 우리 학교는 급식 메뉴를 보여 주지 않는다\n`));

    assert.deepEqual(await writeAgentFiles(dir, '# AGENTS.md — 가\n\n본문2\n'), [], '같으면 쓰지 않음');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('writeAgentFiles: 사람이 먼저 만든 AGENTS.md 는 "직접 적는 곳" 아래로 옮겨 남긴다', async () => {
  const dir = await tmpDir();
  try {
    await fs.writeFile(path.join(dir, 'AGENTS.md'), '# 우리 규칙\n- 색은 파랑\n');
    await writeAgentFiles(dir, '# AGENTS.md — 나\n');
    const agents = await fs.readFile(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.ok(agents.startsWith('# AGENTS.md — 나'));
    assert.ok(agents.includes(`${USER_MARK}\n# 우리 규칙\n- 색은 파랑\n`));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('서버: 프로젝트를 열면 AGENTS.md 를 쓰고, 스킬·결정 메모·영역 코드가 바뀌면 다시 쓴다', async () => {
  const tmp = await tmpDir();
  const projectsDir = path.join(tmp, 'projects');
  const port = await freePortPair();
  const base = `http://127.0.0.1:${port}`;
  // 예전 제작기가 쓴 CLAUDE.md 가 있는 프로젝트
  const old = path.join(projectsDir, 'old-app');
  await fs.mkdir(old, { recursive: true });
  await fs.writeFile(path.join(old, 'layout.json'), JSON.stringify({ name: '예전 앱', grid: { cols: 12, rows: 12 }, regions: [{ id: 'board', title: '게시판', x: 0, y: 0, w: 12, h: 12 }] }));
  await fs.writeFile(path.join(old, 'CLAUDE.md'), '# 프로젝트 구조\n\n- layout.json : 그리드 크기와 영역 목록 (id, title)\n');
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, PROJECTS_DIR: projectsDir, LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'pipe',
  });
  const api = async (method, p, body) => {
    const r = await fetch(`${base}${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    assert.ok(r.ok, `${method} ${p} → ${r.status}`);
    return r.json();
  };
  const read = (f) => fs.readFile(path.join(old, f), 'utf8').catch(() => '');
  const waitFor = async (f, re) => {
    for (let i = 0; i < 60; i++) {
      if (re.test(await read(f))) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.fail(`${f} 에 ${re} 가 시간 안에 안 나옴:\n${await read(f)}`);
  };
  try {
    for (let i = 0; i < 200; i++) {
      try { if ((await fetch(`${base}/api/settings`)).ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    await waitFor('AGENTS.md', /# AGENTS\.md — 예전 앱/);
    await waitFor('CLAUDE.md', /^@AGENTS\.md$/m);
    await waitFor('GEMINI.md', /^@\.\/AGENTS\.md$/m);
    assert.doesNotMatch(await read('CLAUDE.md'), /프로젝트 구조/, '예전 자동 안내는 바뀜');
    assert.match(await read('AGENTS.md'), /board "게시판"/);

    await api('PUT', '/api/skills', { enabled: ['print', 'timer'] });
    await waitFor('AGENTS.md', /\*\*타이머·카운트다운\*\* \(`timer`\)/);
    await api('PUT', '/api/project', { decisions: '- 글씨는 크게\n' });
    await waitFor('AGENTS.md', /- 글씨는 크게/);
    await api('PUT', '/api/regions/board', { js: "app.timer.mount(root.querySelector('#t'), { seconds: 60 }); app.emit('board:done', 1);", html: '<div id="t"></div>' });
    await waitFor('AGENTS.md', /쓰는 영역: board/);
    await api('PUT', '/api/chat/harness', { harness: { rules: '답에 학생 이름 쓰지 않기' } });
    await waitFor('AGENTS.md', /- 답에 학생 이름 쓰지 않기/);
  } finally {
    child.kill();
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
