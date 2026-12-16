// 🧭 길잡이: 처음 적은 말에서 "알아들은 것" 찾기(AI 없이) → 보기 미리 고르기 → 요청서까지, 실험 틀 미리보기는 시트 안의 한 단계.
// 전자칠판 수업 화면 + 블루투스 측정 + AI 와 보고서 쓰기 앱 세 개를 만들며 적었던 한 줄 요청 그대로 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSpec, labQuestions, labAnswersFor, labStartAnswers, labUsesSensor, recommendModules, applyModulesToSpec, specToWorkload, detectLab, EXTRA_SCREENS } from '../public/guide.js';
import { understood, understoodInSpec, UNDERSTOOD } from '../public/guide-understood.js';
import { LAB_TEMPLATES, detectTemplate, templateFor, templateItems, templateDecisionLines, graphCaption } from '../public/lab-templates.js';
import { SKILLS, recommendSkills } from '../public/skills.js';
import { startGuideMockAi } from './fixtures/guide-mock-ai.js';
import { findChromium } from './fixtures/browser.js';
import { freePortPair } from './fixtures/free-port.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// 브라우저를 실제로 띄울 수 있을 때만 화면 시험을 한다 (꾸러미만 있고 브라우저가 없으면 건너뜀)
const chromium = await findChromium();

export const ONE_LINERS = [
  { tpl: 'cooling', use: ['tablet', 'board'], text: '뜨거운 물이 식는 온도를 블루투스 온도 센서로 재서 보온병·종이컵·뚜껑 컵 3가지를 비교하는 실험 수업 앱. 전자칠판에 띄울 수업 화면, 학생은 태블릿으로 측정하고 결과 보고서를 쓰는데 AI 채팅 도움을 받고, 붙여넣기 한 부분은 찾아서 감점, 질문(프롬프트) 평가, 마지막에 결론에 대한 논문 디펜스식 평가' },
  { tpl: 'cart', use: ['tablet', 'board'], text: '초음파 거리 센서(블루투스)로 빗면을 내려가는 수레의 운동을 재는 실험 앱. 전자칠판 수업 화면 + 학생 노트북 측정 + AI 와 보고서 쓰기(붙여넣기 감점·프롬프트 평가·디펜스 평가)' },
  // 기기를 적지 않고 센서 장치(블루투스)로 재면: 학생은 노트북·태블릿 (주인 기준 2026-12-16)
  { tpl: 'led', use: ['tablet', 'board'], text: 'LED 를 이용한 플랑크 상수 측정 실험 앱. 전자칠판 수업 화면, 학생은 블루투스 전압 센서로 재고 보고서를 AI 채팅으로 도움받아 쓰고 붙여넣기 감점, 프롬프트 평가, 결론 디펜스 평가' },
];

// 길잡이 화면이 하는 것과 같은 차례: 틀 고르기 → 질문은 추천 그대로 → 기능 추천 그대로 → 요청서
function specFor(text) {
  const tpl = detectTemplate(text);
  const answers = labStartAnswers(tpl.id, text, labAnswersFor(text));
  const questions = labQuestions(tpl.id);
  for (const q of questions) if (!answers[q.id]) answers[q.id] = [...q.default];
  const spec = buildSpec({ kind: 'lab', template: tpl.id, oneLiner: text, answers, questions });
  const mods = recommendModules({ kind: 'lab', answers, questions, kw: recommendSkills(text), known: SKILLS.map((k) => k.id) });
  return { spec: applyModulesToSpec(spec, mods), answers, mods };
}

test('알아들은 것: 세 요청 모두 전자칠판·블루투스·AI 보고서·붙여넣기·질문 평가·디펜스를 찾는다 (AI 없이)', () => {
  for (const o of ONE_LINERS) {
    const ids = understood(o.text).map((u) => u.id);
    for (const id of ['board', 'sensor', 'aiReport', 'paste', 'prompt', 'defence']) assert.ok(ids.includes(id), `${o.tpl}: ${id} — ${ids}`);
    assert.equal(ids.includes('tablet'), /노트북|태블릿/.test(o.text), `${o.tpl}: 태블릿·노트북`);
    assert.ok(detectLab(o.text));
    assert.equal(detectTemplate(o.text)?.id, o.tpl, '적어 준 말에 맞는 실험 틀');
  }
  // 차례는 늘 같고, 말하지 않은 것은 찾지 않는다
  assert.deepEqual(understood(ONE_LINERS[1].text).map((u) => u.id), UNDERSTOOD.map((u) => u.id).filter((id) => id !== 'phone'));
  assert.deepEqual(understood('진자의 주기를 재는 실험 앱'), []);
  assert.deepEqual(understood(''), []);
  assert.deepEqual(understood('휴대폰으로 심장 박동을 재고 칠판에 띄우기').map((u) => u.id), ['board', 'phone']);
  assert.deepEqual(understood('보고서를 인쇄하는 실험 앱').map((u) => u.id), [], 'AI 이야기가 없으면 AI 보고서가 아님');
  assert.deepEqual(understood('친구 보고서를 복붙하면 감점').map((u) => u.id), ['aiReport', 'paste']);
});

test('알아들은 것 → 보기 미리 고르기: 센서 장치·AI 와 보고서 쓰기·태블릿+전자칠판', () => {
  for (const o of ONE_LINERS) {
    const a = labStartAnswers(o.tpl, o.text);
    assert.ok(a.measure.includes('sensor'), `${o.tpl}: 센서 장치(블루투스)`);
    assert.deepEqual(a.result, ['report', 'csv', 'aiReport'], `${o.tpl}: AI 와 보고서 쓰기`);
    assert.deepEqual(a.use, o.use, `${o.tpl}: 누가 어디서`);
    assert.equal(labUsesSensor({ template: o.tpl, oneLiner: o.text }), true);
  }
  // 학생 이야기가 없는 큰 화면은 '선생님 혼자', 이미 고른 '누가 어디서'는 남긴다
  assert.deepEqual(labAnswersFor('전자칠판에 띄워 시연하는 진자 실험').use, ['teacher']);
  assert.deepEqual(labStartAnswers('cooling', ONE_LINERS[0].text, { use: ['teacher'] }).use, ['teacher']);
  assert.equal(labUsesSensor({ template: 'cooling', oneLiner: '식는 물 실험' }), false);
  assert.equal(labUsesSensor({ template: 'cooling', oneLiner: ONE_LINERS[0].text, answers: { measure: ['type'] } }), false, '고른 답이 먼저');
});

test('요청서까지: 수업 화면(칠판)·보고서 쓰기 화면·AI 도우미 자리·센서에 맞는 안전 점검', () => {
  for (const o of ONE_LINERS) {
    const { spec, mods } = specFor(o.text);
    assert.equal(spec.screens[0].id, 'board', `${o.tpl}: 전자칠판 수업 화면이 따로`);
    assert.ok(EXTRA_SCREENS[spec.screens[0].id].teacher);
    const report = spec.screens.find((s) => s.id === 'report');
    assert.equal(report.title, '보고서 쓰기', '결과 정리 → 보고서 쓰기');
    const ai = spec.screens.flatMap((s) => s.items.map((it) => ({ ...it, screen: s.id }))).filter((it) => it.module === 'aiChat');
    assert.equal(ai.length, 1, 'AI 도우미 줄은 하나');
    assert.equal(ai[0].screen, 'report', 'AI 도우미는 보고서 쓰는 화면에 (실험 준비 화면이 아님)');
    assert.match(ai[0].text, /붙여넣은 글자는 표시·감점/);
    assert.match(ai[0].text, /디펜스/);
    for (const id of ['bluetooth', 'aiChat', 'labGraph', 'timer']) assert.ok(mods.includes(id), `${o.tpl}: ${id}`);
    assert.ok(spec.screens.find((s) => s.id === 'measure').items.some((it) => it.module === 'bluetooth'));
    // 알아들은 것이 모두 요청서에 들어 있다
    assert.deepEqual(understoodInSpec(o.text, spec).filter((u) => !u.ok).map((u) => u.id), [], o.tpl);
    const prep = spec.screens.find((s) => s.id === 'prep').items.map((it) => it.text).join('\n');
    assert.doesNotMatch(prep, /온도계가 깨지면|초시계·휴대폰 슬로 영상|전압계\(멀티미터\)/, '센서 수업에 손으로 재는 도구 글이 나오지 않음');
    assert.match(prep, /센서/);
    const w = specToWorkload(spec);
    assert.match(w, /1\. 수업 화면\(칠판\) — 🧑‍🏫 선생님 화면/);
    assert.match(w, /\d\. 보고서 쓰기( — [^\n]*)?\n/);
  }
  // 🎲 모둠·자리 나누기를 고르면: 선생님 수업 화면이 있으면 거기에, 없으면 예전처럼 첫 화면
  const { spec } = specFor(ONE_LINERS[0].text);
  applyModulesToSpec(spec, [...spec.skills, 'groups']);
  assert.equal(spec.screens.find((s) => s.items.some((it) => it.module === 'groups')).id, 'board');
  // 실험 수업은 처음부터 선생님 수업 화면(전자칠판)을 따로 만들므로(주인 기준 2026-12-16), 없는 경우는 '모둠 태블릿·노트북'만 고른 것으로
  const plain = buildSpec({ kind: 'lab', template: 'pendulum', answers: { use: ['tablet'] } });
  applyModulesToSpec(plain, [...plain.skills, 'groups']);
  assert.equal(plain.screens.find((s) => s.items.some((it) => it.module === 'groups')).id, 'prep');
  assert.equal(plain.screens.find((s) => s.id === 'report').title, '결과 정리', 'AI 와 보고서 쓰기를 고르지 않으면 이름 그대로');
  // 보기를 끄면 ✕ 로 보인다
  const off = buildSpec({ kind: 'lab', template: 'cooling', oneLiner: ONE_LINERS[0].text, answers: { measure: ['type'], result: ['report'], use: ['tablet'] } });
  assert.deepEqual(understoodInSpec(ONE_LINERS[0].text, off).filter((u) => !u.ok).map((u) => u.id), ['board', 'sensor', 'aiReport', 'paste', 'prompt', 'defence']);
});

test('실험 틀 9개: 센서 장치로 잴 때의 준비물·안전 점검, 그래프 이름', () => {
  assert.equal(LAB_TEMPLATES.length, 9);
  for (const t of LAB_TEMPLATES) {
    const s = templateFor(t, { sensor: true });
    assert.equal(s.method, 'sensor', t.id);
    assert.ok(s.materials.some((m) => /센서 장치\(블루투스\)/.test(m)), `${t.id}: 준비물에 센서 장치`);
    assert.ok(s.safety.length >= 3 && s.safety.some((x) => /센서/.test(x)), `${t.id}: 센서에 맞는 안전 점검`);
    assert.doesNotMatch(s.materials.join(' '), /온도계|조도계|전압계|초시계 또는|또는 초시계/, `${t.id}: 손으로 재는 도구가 남지 않음`);
    assert.equal(templateFor(t), t, '센서가 아니면 원래 틀 그대로');
    assert.equal(templateFor(t, { sensor: false }).safety, t.safety);
    assert.ok(graphCaption(t).label && graphCaption(t).desc);
    assert.match(templateItems(t, { sensor: true }).prep[2], /센서/);
    assert.ok(templateDecisionLines(t, { sensor: true }).some((l) => /안전 점검 항목:.*센서/.test(l)));
  }
  // 식는 물: 유리 온도계 글은 손으로 잴 때만, 그래프 이름은 '회복 곡선'이 아니라 '식는 곡선'
  assert.match(templateItems('cooling').prep.join('\n'), /온도계가 깨지면/);
  assert.doesNotMatch(templateItems('cooling', { sensor: true }).prep.join('\n'), /온도계/);
  assert.match(templateItems('cooling', { sensor: true }).prep[3], /센서가 저절로 재는 값/);
  assert.equal(graphCaption('cooling').label, '식는 곡선');
  assert.equal(graphCaption('heart').label, '회복 곡선');
  assert.match(templateItems('cooling').analysis[0], /^식는 곡선 그래프:.*추세선은 .*방 온도로 가는 곡선/);
  assert.doesNotMatch(templateItems('cooling').analysis.join('\n'), /'exp'|app\.lab|fit /, '요청서 카드에는 코드 낱말 없이');
  assert.match(templateDecisionLines('cooling').join('\n'), /fit 'exp' \(식는 곡선\)/);
  assert.doesNotMatch(templateDecisionLines('cooling').join('\n') + templateItems('cooling').analysis.join('\n'), /회복 곡선/);
});

async function startServer() {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-understood-'));
  const port = await freePortPair();
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: ROOT,
    env: { ...process.env, PROJECTS_DIR: path.join(tmp, 'projects'), LOGS_DIR: path.join(tmp, 'logs'), SETTINGS_PATH: path.join(tmp, 'settings.json') },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  // 전체 시험(여러 파일이 함께 돎)에서는 서버가 12초 안에 안 뜰 때가 있었다 → 30초까지 기다리고,
  // 끝내 안 뜨면 띄운 서버를 끄고 실패한다 (안 끄면 이 파일이 끝나지 않아 `npm test` 전체가 멈췄음)
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/settings')).ok) break; } catch {}
    if (i > 200) { child.kill(); throw new Error('서버가 켜지지 않았습니다'); }
    await new Promise((r) => setTimeout(r, 150));
  }
  return { base, tmp, stop: () => child.kill() };
}

// GUIDE_SHOTS=폴더 를 주면 단계마다 화면 그림을 남긴다 (사람이 눈으로 볼 때)
test('브라우저: 긴 요청을 입력창에 적으면 미리보기가 시트 안 단계로(팝업 위 팝업 없음), 알아들은 것 칩 → 질문 미리 고름 → 요청서', { timeout: 180000 }, async (t) => {
  if (!chromium) return t.skip('띄울 수 있는 브라우저 없음');
  const ai = await startGuideMockAi({ jargonFirst: false });
  const srv = await startServer().catch((e) => { ai.server.close(); throw e; });
  const shots = process.env.GUIDE_SHOTS || '';
  let browser;
  try {
    await fetch(`${srv.base}/api/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'local', localUrl: ai.url, localKey: 'sim', localModel: 'sim-guide' }) });
    browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
    const runs = [{ o: ONE_LINERS[0], vp: { width: 1366, height: 768 }, tag: 'pc' }, { o: ONE_LINERS[0], vp: { width: 390, height: 844 }, tag: 'phone' }, { o: ONE_LINERS[1], vp: { width: 1366, height: 768 }, tag: 'pc' }, { o: ONE_LINERS[2], vp: { width: 1366, height: 768 }, tag: 'pc' }];
    for (const { o, vp, tag } of runs) {
      const ctx = await browser.newContext({ viewport: vp, ...(tag === 'phone' ? { isMobile: true, hasTouch: true } : {}) });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      const shot = async (name) => { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(shots, `a-${o.tpl}-${tag}-${name}.png`) }); } };
      await page.goto(srv.base, { waitUntil: 'networkidle' });
      await page.fill('#previewPromptInput', o.text);
      await page.click('#btnPreviewPromptRun');
      // 자세히 적은 요청은 먼저 "적은 그대로 / 골라 가며" 를 묻는다 (2026-12-15 앱 5개 시뮬) → 길잡이로
      if (o.text.length >= 160) {
        await page.waitForSelector('.gd-pop:not([hidden]) .gd-pop-opt');
        assert.match(await page.locator('.gd-pop-title').innerText(), /어떻게 만들까요/);
        await page.locator('.gd-pop-opt', { hasText: '실험 길잡이로 골라 가며' }).click();
      }
      // 미리보기 단계: 같은 시트 안, 팝업 없음
      await page.waitForSelector('.gd-sheet .gd-body .gd-tplv');
      assert.equal(await page.locator('.gd-pop:not([hidden])').count(), 0, '팝업 위 팝업이 없음');
      const view = await page.locator('.gd-body').innerText();
      assert.match(view, /말씀하신 것 가운데 알아들은 것/);
      for (const w of ['전자칠판에 띄울 수업 화면', '센서 장치(블루투스·USB)로 재기', 'AI 도우미와 보고서 쓰기', '붙여넣은 글 찾아 감점', '질문(프롬프트) 평가', '결론 디펜스']) assert.ok(view.includes(w), `${o.tpl}: 칩 "${w}"`);
      assert.doesNotMatch(view, /온도계가 깨지면/);
      assert.match(view, /센서/);
      if (o.tpl === 'cooling') { assert.match(view, /식는 곡선/); assert.doesNotMatch(view, /회복 곡선/); }
      assert.match(await page.locator('.gd-title').innerText(), /이 실험으로 시작할까요/);
      await shot('1-preview');
      // ‹ 뒤로 = 실험 카드, 다시 누르면 미리보기
      await page.click('[data-gd="back"]');
      await page.waitForSelector('.gd-tpls');
      if (o.tpl === 'cooling') assert.match(await page.locator('[data-tpl="cooling"]').innerText(), /식는 곡선/);
      await page.click(`[data-tpl="${o.tpl}"]`);
      await page.waitForSelector('[data-gd="tplStart"]');
      await page.click('[data-gd="tplStart"]');
      // 질문 3개: 알아들은 것이 미리 골라져 있다
      const picked = {};
      for (let i = 0; i < 6; i++) {
        await page.waitForSelector('.gd-q, .gd-mods');
        if (await page.locator('.gd-mods').count()) break;
        const q = await page.locator('.gd-q').innerText();
        picked[q] = await page.locator('.gd-chip.on').evaluateAll((els) => els.map((e) => e.dataset.opt));
        await shot(`2-q${i + 1}`);
        await page.click('[data-gd="next"]');
        await page.waitForTimeout(150);
      }
      const of = (re) => Object.entries(picked).find(([q]) => re.test(q))?.[1] || [];
      assert.ok(of(/측정값/).includes('sensor'), `센서 장치 미리 고름 ${JSON.stringify(picked)}`);
      assert.ok(of(/결과는 어떻게 남길/).includes('aiReport'), 'AI 와 보고서 쓰기 미리 고름');
      assert.deepEqual(of(/누가 어디서/).sort(), [...o.use].sort(), '학생 기기 + 선생님 큰 화면(전자칠판) 함께');
      const mods = await page.locator('.gd-mod.on').evaluateAll((els) => els.map((e) => e.dataset.mod));
      for (const id of ['bluetooth', 'aiChat']) assert.ok(mods.includes(id), `${id} 추천`);
      await page.click('[data-gd="toDesign"]');
      // 디자인: 미리보기 탭에 수업 화면·보고서 쓰기 화면이 보이고, 고르는 글씨는 휴대폰·태블릿·노트북 화면에 쓰인다는 안내
      await page.waitForSelector('.gd-mock');
      const tabs = await page.locator('.gd-mock-wrap .gd-mock-tabs span, .gd-mock-wrap .gd-mock-side span').allInnerTexts();
      assert.equal(tabs.length, 5, `디자인 미리보기 탭에 화면 5개 모두 ${tabs}`);
      const names = await page.locator('.gd-mock-screens span').allInnerTexts();
      assert.ok(names.some((x) => /🧑‍🏫 수업 화면\(칠판\)/.test(x)) && names.some((x) => /보고서 쓰기/.test(x)), `화면 이름 ${names}`);
      assert.match(await page.locator('.gd-dnote').innerText(), /저절로 아주 크게[\s\S]*노트북 화면/);
      await shot('3-design');
      await page.click('[data-gd="toSpec"]');
      await page.waitForSelector('.gd-screens');
      assert.match(await page.locator('.gd-got summary').innerText(), new RegExp(`말씀하신 ${understood(o.text).length}가지를 알아듣고 요청서에 넣었어요`));
      assert.equal(await page.locator('.gd-got-chip').count(), understood(o.text).length);
      assert.equal(await page.locator('.gd-got-chip.off').count(), 0, '알아들은 것이 모두 요청서에 있음');
      const titles = await page.locator('.gd-screen .gd-link').allInnerTexts();
      assert.match(titles[0], /수업 화면\(칠판\)/);
      assert.ok(titles.some((x) => /보고서 쓰기/.test(x)));
      await shot('4-spec');
      assert.deepEqual(errs, []);
      await ctx.close();
    }
  } finally {
    await browser?.close();
    srv.stop();
    ai.server.closeAllConnections?.();
    ai.server.close();
    await fs.rm(srv.tmp, { recursive: true, force: true }).catch(() => {});
  }
});
