// ⚡ 빠르게 (미리 만든 실험 부품): 길잡이 요청서 → POST /api/lab-parts/apply → AI 없이 레이아웃·칸 파일·기능 켜기.
// AI 설정이 없는 서버로 돌려서 "AI 가 연결되지 않아도 된다"를 함께 본다. 범위 밖 요청서는 쉬운 말로 거절하고 아무것도 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { freePortPair } from './fixtures/free-port.js';
import { buildSpec, templateAnswers } from '../public/guide.js';
import { labPartsPlan, labPartsBuild, LAB_REGIONS, LAB_TABS, LAB_SCREENS } from '../public/lab-parts.js';
import { checkRegionOutput, offSkillsUsed } from '../lib/validate.js';
import { Project } from '../lib/project.js';
import { buildApp } from '../lib/build.js';

// 학생 태블릿·노트북만 (선생님 칠판 화면 없이) 고른 진자 실험 — 부품이 맡는 요청서
const okSpec = () => buildSpec({ kind: 'lab', template: 'pendulum', answers: { ...templateAnswers('pendulum'), use: ['tablet'] } });

// 길잡이 처음 값(선생님 칠판 화면 포함) 요청서에서 칠판 화면의 줄 하나를 선생님이 고쳐 쓴 것 — 부품 범위 밖
function boardEdited() {
  const spec = buildSpec({ kind: 'lab', template: 'pendulum', answers: templateAnswers('pendulum') });
  spec.screens.find((x) => x.id === 'board').items[0].text += ' (고침)';
  return spec;
}

test('부품 임시본: 맡는 요청서는 ok, 칸 코드는 저장 전 검사를 통과', () => {
  const spec = okSpec();
  const plan = labPartsPlan(spec);
  assert.ok(plan.ok, plan.reasons.join(' '));
  const b = labPartsBuild(spec);
  assert.deepEqual(b.proposed.screens.map((s) => s.id), LAB_SCREENS);
  for (const [id, r] of Object.entries(b.regions)) {
    assert.deepEqual(checkRegionOutput({ before: {}, parsed: { html: r.html, css: r.css, js: r.js } }), [], id);
    assert.deepEqual(offSkillsUsed(r.js, b.skills), [], id);
  }
  // 칠판 화면(길잡이 처음 값)은 부품이 맡는다 (D: 약속 10절). 칠판 화면 줄을 고쳐 쓰면 범위 밖
  const board = buildSpec({ kind: 'lab', template: 'pendulum', answers: templateAnswers('pendulum') });
  assert.equal(labPartsPlan(board).ok, true);
  assert.equal(labPartsPlan(boardEdited()).ok, false);
  // 범위 밖: 고쳐 쓴 줄·틀 없는 실험
  const edited = okSpec();
  edited.screens[1].items.push({ id: 'x1', text: '측정값을 소리로 읽어 주기' });
  const p2 = labPartsPlan(edited);
  assert.equal(p2.ok, false);
  assert.ok(p2.uncovered.some((u) => u.text === '측정값을 소리로 읽어 주기'));
  assert.equal(labPartsPlan(buildSpec({ kind: 'lab', answers: { use: ['tablet'] } })).ok, false);
});

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lab-parts-apply-'));
  const projectsDir = path.join(tmp, 'projects');
  const app = path.join(projectsDir, 'lab-app');
  await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'layout.json'), JSON.stringify({ name: '내 웹앱', grid: { cols: 12, rows: 12 }, regions: [{ id: 'old', title: '예전', x: 0, y: 0, w: 12, h: 12 }] }));
  const port = await freePortPair();
  const base = `http://127.0.0.1:${port}`;
  // AI 설정 없음: 빈 settings.json 자리, 환경 변수의 키도 지운다
  const env = { ...process.env, PROJECTS_DIR: projectsDir, LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') };
  for (const k of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENAI_API_KEY']) delete env[k];
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], { cwd: process.cwd(), env, stdio: 'ignore' });
  const call = async (method, p, body) => {
    const r = await fetch(`${base}${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const api = async (method, p, body) => {
    const r = await call(method, p, body);
    assert.ok(r.status < 300, `${method} ${p} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  let up = false;
  for (let i = 0; i < 200 && !up; i++) {
    try { up = (await fetch(`${base}/api/settings`)).ok; } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(up, '서버가 뜸');
  return { tmp, app, call, api, stop: async () => { child.kill(); await fs.rm(tmp, { recursive: true, force: true }).catch(() => {}); } };
}

test('서버: 실험 요청서 → /api/lab-parts/apply → 레이아웃·칸 파일·켜진 기능·결정 메모 (AI 없이)', async () => {
  const s = await startServer();
  try {
    const g = await s.api('GET', '/api/guide');
    assert.equal(g.aiReady, false, 'AI 가 연결되지 않은 서버');

    // 요청서가 없으면 쉬운 말로 거절
    const none = await s.call('POST', '/api/lab-parts/apply', {});
    assert.equal(none.status, 400);
    assert.match(none.body.error, /길잡이/);

    const spec = okSpec();
    await s.api('POST', '/api/guide/apply', { spec });
    const r = await s.api('POST', '/api/lab-parts/apply', {});
    const ids = [...Object.values(LAB_TABS), ...Object.values(LAB_REGIONS)].sort();
    assert.deepEqual([...r.regions].sort(), ids);

    const L = await s.api('GET', '/api/layout');
    assert.deepEqual(L.screens.map((x) => x.id), LAB_SCREENS);
    for (const sid of LAB_SCREENS) {
      const sc = L.screens.find((x) => x.id === sid);
      assert.deepEqual(sc.regions.map((x) => x.id).sort(), [LAB_REGIONS[sid], LAB_TABS[sid]].sort(), sid);
    }
    assert.equal(L.name, spec.title, '앱 이름은 요청서 제목');

    const built = labPartsBuild(spec);
    for (const id of ids) {
      const dir = path.join(s.app, 'regions', id);
      assert.equal(await fs.readFile(path.join(dir, 'view.html'), 'utf8'), built.regions[id].html, id);
      assert.equal(await fs.readFile(path.join(dir, 'script.js'), 'utf8'), built.regions[id].js, id);
      assert.match(await fs.readFile(path.join(dir, 'prompt.md'), 'utf8'), /미리 만든 실험 부품/);
    }
    const skills = JSON.parse(await fs.readFile(path.join(s.app, 'skills.json'), 'utf8'));
    for (const k of built.skills) assert.ok(skills.enabled.includes(k), `기능 ${k} 켜짐`);

    const dec = await fs.readFile(path.join(s.app, 'decisions.md'), 'utf8');
    assert.match(dec, /\[미리 만든 부품\]/);
    assert.match(dec, /lab:result/);

    const wf = JSON.parse(await fs.readFile(path.join(s.app, 'workflow.json'), 'utf8'));
    assert.deepEqual(wf.distributed.map((d) => d.region).sort(), ids, '칸을 다 만든 것으로 적어 둠 (이어서 만들기가 다시 만들지 않게)');
    assert.equal(wf.labParts.template, 'pendulum');

    // 다시 해도 결정 메모 줄은 한 벌
    await s.api('POST', '/api/lab-parts/apply', {});
    const dec2 = await fs.readFile(path.join(s.app, 'decisions.md'), 'utf8');
    assert.equal((dec2.match(/\[미리 만든 부품\]/g) || []).length, (dec.match(/\[미리 만든 부품\]/g) || []).length);

    // 파일 하나 앱으로 묶이는지 (칸 코드·기능 런타임이 함께 들어감)
    const html = await buildApp(new Project(s.app), { preview: false });
    assert.match(html, /data-go="measure"/);
    assert.match(html, /app\.lab\.chart/);
  } finally {
    await s.stop();
  }
});

test('서버: 범위 밖 요청서는 거절하고 레이아웃을 바꾸지 않는다', async () => {
  const s = await startServer();
  try {
    const spec = boardEdited(); // 선생님 칠판 화면 포함, 그 화면 줄을 선생님이 고쳐 씀
    await s.api('POST', '/api/guide/apply', { spec });
    const before = await s.api('GET', '/api/layout');
    const r = await s.call('POST', '/api/lab-parts/apply', {});
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'lab-parts-out');
    assert.ok(r.body.reasons.length);
    assert.doesNotMatch(r.body.error, /proposed|layout|undefined|spec/i, '코딩 용어 없이');
    const after = await s.api('GET', '/api/layout');
    assert.deepEqual(after.regions, before.regions, '레이아웃 그대로');
    await assert.rejects(fs.access(path.join(s.app, 'regions', 'mea-main', 'script.js')));
  } finally {
    await s.stop();
  }
});

// 화면 쪽 흐름 (public/lab-parts-ui.js): 처음에는 꺼짐 · AI 없으면 빠른 점검만 하고 알림 · 멈추면 점검하지 않음
test('⚡ 빠르게 흐름: 처음엔 꺼짐, AI 없으면 AI 점검을 건너뛰고 알림, 멈추면 점검하지 않음', async () => {
  const { labFastOn, labFastActive, labFastHtml, runLabPartsBuild, LAB_FAST_DEFAULT } = await import('../public/lab-parts-ui.js');
  assert.equal(LAB_FAST_DEFAULT, false);
  assert.equal(labFastOn(), false, '저장 공간이 없어도 꺼짐');
  assert.equal(labFastActive(okSpec()), false);
  assert.equal(labFastHtml(buildSpec({ kind: 'quiz' }), String), '', '실험 수업이 아니면 카드 없음');
  assert.match(labFastHtml(okSpec(), String), /data-gd="toggleLabFast"/);
  assert.match(labFastHtml(boardEdited(), String), /쓸 수 없어요/);

  const world = (onApply) => {
    const calls = [];
    const proj = { wfBusy: false, wfAborted: false, wfAbortCtrl: null, wfProgress: null };
    const d = {
      proj, calls,
      api: async (m, url) => { calls.push(url); if (url === '/api/lab-parts/apply') { onApply?.(proj); return { regions: ['a', 'b'], layout: {}, workflow: {} }; } return { workflow: {}, report: { ok: true } }; },
      startWfProgress: (label) => { proj.wfProgress = { label }; proj.wfAborted = false; },
      stopWfProgress: () => {}, liveNews: () => {}, afterLayout: () => calls.push('afterLayout'), loadAll: async () => {},
      renderAll: () => {}, verifyWithAi: async () => calls.push('verifyWithAi'), afterVerify: () => calls.push('afterVerify'),
      notify: (t) => calls.push(`notify:${t}`),
    };
    return d;
  };
  const noAi = world();
  await runLabPartsBuild(noAi, null, { aiReady: false });
  assert.deepEqual(noAi.calls.slice(0, 5), ['/api/lab-parts/apply', 'afterLayout', '/api/tests/auto', '/api/workflow/verify-features', 'afterVerify']);
  assert.ok(noAi.calls.some((c) => /^notify:.*AI 가 연결되지 않아/.test(c)));
  assert.ok(!noAi.calls.includes('verifyWithAi'));
  assert.equal(noAi.proj.wfBusy, false);

  const ai = world();
  await runLabPartsBuild(ai, null, { aiReady: true });
  assert.ok(ai.calls.includes('verifyWithAi'));
  assert.ok(!ai.calls.includes('/api/workflow/verify-features'));

  const stopped = world((proj) => { proj.wfAborted = true; });
  await assert.rejects(runLabPartsBuild(stopped, null, { aiReady: true }), { name: 'AbortError' });
  assert.ok(!stopped.calls.includes('verifyWithAi') && !stopped.calls.includes('/api/tests/auto'), '멈추면 점검하지 않음');
});
