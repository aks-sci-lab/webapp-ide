// 🧪 실험 수업 가이드라인: 길잡이 종류·질문, 결정 메모 규칙, 📈 실험 그래프 모듈(app.lab) 계산
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsPromptSection, recommendSkills, SKILLS } from '../public/skills.js';
import { freePortPair } from './fixtures/free-port.js';
import {
  APP_KINDS, KIND_QUESTIONS, buildSpec, recommendModules, applyModulesToSpec,
  LAB_RULES, labAnswersFor, upsertLabDecisions, upsertDesignDecisions, detectLab, isLabSpec, suggestDesign,
} from '../public/guide.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('길잡이: 🧪 과학 실험 수업 종류 — 화면 4개(준비·측정·분석·정리), 질문 4개, 그래프 모듈 추천', () => {
  const k = APP_KINDS.find((x) => x.id === 'lab');
  assert.ok(k, 'lab 종류가 있다');
  assert.deepEqual(k.screens.map((s) => s.id), ['prep', 'measure', 'analysis', 'report']);
  assert.deepEqual(KIND_QUESTIONS.lab.map((q) => q.id), ['measure', 'graph', 'flow', 'result']);
  for (const q of KIND_QUESTIONS.lab) {
    for (const d of q.default) assert.ok(q.options.some((o) => o.id === d), `${q.id} 기본값 ${d}`);
    for (const o of q.options) for (const s of o.skills || []) assert.ok(SKILLS.some((x) => x.id === s), `없는 기능 ${s}`);
  }
  const spec = buildSpec({ kind: 'lab' });
  assert.equal(spec.title, '실험 수업 도우미');
  // 학생 화면 4개 + 선생님 수업 화면(칠판) 하나를 따로 (주인 기준 2026-12-16 "학생용 화면과 교사용 화면을 따로")
  assert.deepEqual(spec.screens.map((s) => s.id), ['board', 'prep', 'measure', 'analysis', 'report']);
  assert.ok(spec.skills.includes('labGraph'));
  const all = spec.screens.flatMap((s) => s.items.map((i) => i.text));
  assert.equal(new Set(all).size, all.length, '같은 기능 줄이 두 번 들어가지 않는다');
  assert.ok(spec.screens.find((s) => s.id === 'analysis').items.some((i) => /추세선/.test(i.text)));
  assert.equal(suggestDesign({}, 'lab').mood, 'fresh');

  // 센서를 고르면 블루투스도 추천, 고른 기능을 빼면 그 모듈 줄도 빠진다
  const answers = { measure: ['type', 'sensor'], graph: ['fit', 'live'] };
  const mods = recommendModules({ kind: 'lab', answers });
  assert.ok(mods.includes('bluetooth') && mods.includes('labGraph'));
  const s2 = applyModulesToSpec(buildSpec({ kind: 'lab', answers }), mods.filter((m) => m !== 'bluetooth'));
  assert.ok(!s2.screens.flatMap((s) => s.items).some((i) => i.module === 'bluetooth'));
});

test('실험 수업 알아보기: 한 줄 설명으로', () => {
  for (const t of ['블루투스 모듈을 이용한 실험용 웹앱 제작', '실험 결과를 모둠별로 적고 그래프로 비교하기', '과학 실험 수업 도우미', '마이크로비트로 온도 측정값 모으기', '추세선과 오차율 계산']) assert.ok(detectLab(t), t);
  for (const t of ['카페 주문·재고', '우리 반 출석부', 'A/B 실험 대시보드', '실험적인 디자인의 포트폴리오', '']) assert.ok(!detectLab(t), t);
  assert.ok(isLabSpec({ kind: 'lab' }));
  assert.ok(isLabSpec({ kind: 'custom', oneLiner: '아두이노 센서 값 그래프' }));
  assert.ok(!isLabSpec({ kind: 'record', oneLiner: '상담 기록' }));
  // 센서 말이 있으면 처음 고른 값에 센서·실시간 그래프
  const a = labAnswersFor('블루투스 모듈을 이용한 실험용 웹앱 제작');
  assert.ok(a.measure.includes('sensor') && a.graph.includes('live'));
  for (const [q, ids] of Object.entries(a)) for (const id of ids) assert.ok(KIND_QUESTIONS.lab.find((x) => x.id === q).options.some((o) => o.id === id));
  assert.deepEqual(labAnswersFor('모둠별 실험 결과 기록'), {});
});

test('결정 메모: [실험 수업] 줄 넣기·다시 넣어도 한 벌·끄면 그 줄만 빠짐·사람이 읽는 판과 수가 같음', async () => {
  const base = '- 사람이 정한 규칙: 저장 버튼은 오른쪽\n';
  const on = upsertLabDecisions(upsertDesignDecisions(base, {}), true);
  assert.equal((on.match(/\[실험 수업\]/g) || []).length, LAB_RULES.length);
  assert.match(on, /사람이 정한 규칙/);
  assert.match(on, /\[디자인 길잡이\]/);
  assert.equal(upsertLabDecisions(on, true), on, '두 번 넣어도 같다');
  const off = upsertLabDecisions(on, false);
  assert.doesNotMatch(off, /\[실험 수업\]/);
  assert.match(off, /사람이 정한 규칙/);
  assert.match(off, /\[디자인 길잡이\]/);
  for (const r of LAB_RULES) assert.ok(r.length < 300, '한 줄은 짧게');

  const doc = await fs.readFile(path.join(ROOT, 'docs/guidelines/실험수업.md'), 'utf8');
  assert.match(doc, new RegExp(`규칙 ${LAB_RULES.length}줄`), 'docs/guidelines/실험수업.md 의 "규칙 N줄" 을 LAB_RULES 수와 맞출 것');
  for (const w of ['단위', '유효숫자', 'CDN', '44px', '가짜 장치', '학생01', '오차 원인']) {
    assert.ok(LAB_RULES.some((r) => r.includes(w)), `짧은 판에 ${w}`);
    assert.ok(doc.includes(w), `긴 판에 ${w}`);
  }
});

function labSandbox() {
  const win = { document: { title: '실험', body: null, addEventListener() {} }, console, Blob, setTimeout, clearTimeout, addEventListener() {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(`${RUNTIME}\n${skillsRuntime({ enabled: ['labGraph'] })}`, win);
  return win.__ideApp.lab;
}

test('📈 app.lab: 추세선·R²·평균·튀는 값·오차율·유효숫자·CSV', () => {
  const lab = labSandbox();
  const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

  const lin = lab.fit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }], 'linear');
  near(lin.a, 2); near(lin.b, 1); near(lin.r2, 1);
  assert.equal(lin.eq, 'y = 2.00x + 1.00');
  const prop = lab.fit([[1, 2.1], [2, 3.9], [3, 6.0]], '비례');
  assert.equal(prop.type, 'prop');
  near(prop.a, (2.1 + 7.8 + 18) / 14);
  const quad = lab.fit([[0, 0], [1, 1], [2, 4], [3, 9], ['', 5], ['글', 1]], 'quad');
  near(quad.a, 1, 1e-9); near(quad.c, 0, 1e-9); assert.equal(quad.n, 4, '빈칸·글자는 뺀다');
  assert.equal(lab.fit([[1, 1], [2, 4], [3, 9], [4, 16]], 'auto').type, 'quad');
  assert.equal(lab.fit([[1, 2], [2, 4], [3, 6]], 'auto').type, 'linear');
  assert.match(lab.fit([[1, 2]], 'linear').err, /2개 이상/);
  assert.match(lab.fit([], 'prop').err, /필요해요/);

  const st = lab.stats([10, 10.2, 9.9, 10.1, 25, '', 'x']);
  assert.equal(st.n, 5);
  assert.deepEqual([...st.outliers], [4], '25 는 튀는 값 (원래 목록의 4번째 자리)');
  near(lab.stats([1, 2, 3]).sd, 1);
  assert.equal(lab.stats([]).mean, null);

  near(lab.errorRate(9.6, 9.8), 2.0408163265306145);
  assert.equal(lab.errorRate(1, 0), null);
  assert.equal(lab.sig(0.012345, 3), '0.0123');
  assert.equal(lab.sig(1234.5, 3), '1235');
  assert.equal(lab.sig(2, 3), '2.00');
  assert.equal(lab.sig(1.5e-7, 2), '1.5×10⁻⁷');
  assert.equal(lab.sig('abc'), '—');
  const csv = lab.csv([{ a: '1모둠', b: 3.5 }, { a: '쉼표,있음', b: '' }], ['a', 'b']);
  assert.ok(csv.startsWith('﻿a,b\r\n1모둠,3.5\r\n"쉼표,있음",'));
});

test('📈 모듈: 기능 목록·키워드·AI 사용법', () => {
  const m = SKILLS.find((s) => s.id === 'labGraph');
  assert.ok(m);
  assert.ok(recommendSkills('실험 측정값으로 추세선 그리기').includes('labGraph'));
  assert.ok(!recommendSkills('수행평가 점수 그래프').includes('labGraph'), '성적 그래프에는 추천하지 않는다');
  const p = skillsPromptSection({ enabled: ['labGraph'] });
  assert.match(p, /app\.lab\.chart/);
  assert.match(p, /CDN/);
});

test('서버: 실험 수업 요청서를 적용하면 결정 메모에 [실험 수업] 규칙, 다른 종류로 다시 적용하면 빠짐', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-lab-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  const api = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const t = await res.text();
    if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${t.slice(0, 200)}`);
    return JSON.parse(t);
  };
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
      if (i > 80) throw new Error('서버가 켜지지 않았습니다');
      await new Promise((r) => setTimeout(r, 150));
    }
    const r = await api('POST', '/api/guide/apply', { spec: buildSpec({ kind: 'lab', answers: { measure: ['type', 'sensor'] } }) });
    assert.match(r.workload, /앱 이름: 실험 수업 도우미/);
    assert.match(r.workload, /그래프 분석/);
    assert.ok(r.skillsAdded.includes('labGraph') && r.skillsAdded.includes('bluetooth'));
    let p = await api('GET', '/api/project');
    assert.equal((p.decisions.match(/\[실험 수업\]/g) || []).length, LAB_RULES.length);

    // 직접 적은 한 줄이 실험 수업이어도 규칙이 들어간다
    await api('POST', '/api/guide/apply', { spec: buildSpec({ kind: 'custom', oneLiner: '블루투스 모듈을 이용한 실험용 웹앱 제작' }) });
    p = await api('GET', '/api/project');
    assert.equal((p.decisions.match(/\[실험 수업\]/g) || []).length, LAB_RULES.length, '다시 적용해도 한 벌');

    await api('POST', '/api/guide/apply', { spec: buildSpec({ kind: 'attendance' }) });
    p = await api('GET', '/api/project');
    assert.doesNotMatch(p.decisions, /\[실험 수업\]/);
    assert.match(p.decisions, /\[디자인 길잡이\]/);
  } finally {
    child.kill();
  }
});

test('lab guide: AI question prompt lists the questions already asked so the AI does not ask them again', async () => {
  const { buildGuideQuestionPrompt } = await import('../public/guide.js');
  const p = buildGuideQuestionPrompt({ oneLiner: '카메라로 심장박동 재는 실험 앱', kind: 'lab' });
  assert.match(p, /# 이미 묻는 질문/);
  assert.match(p, /여러 번 재서 평균/);
  assert.match(p, /휴대폰 카메라로 맥박/);
  // 직접 적기는 질문 모음이 없으므로 이 덩어리가 없다
  assert.doesNotMatch(buildGuideQuestionPrompt({ oneLiner: '가계부', kind: 'custom' }), /이미 묻는 질문/);
});

test('lab guide: safety check example is not only goggles and gloves (heart-rate and exercise labs too)', async () => {
  const { questionsFor } = await import('../public/guide.js');
  const safety = questionsFor('lab').flatMap((q) => q.options).find((o) => o.id === 'safety');
  assert.match(safety.feature, /운동/);
});
