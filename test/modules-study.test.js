// 과목 모듈(🃏 카드 · …): 목록·사용법 연결, 계산·채점, 진짜 브라우저에서 눌러 보기
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { SKILLS, SKILL_EASY, SKILL_NAMESPACES, recommendSkills, skillsPromptSection } from '../public/skills.js';
import { MODULES } from '../public/modules/index.js';
import { SKILL_API, MODULE_FEATURES } from '../public/guide.js';
import { offSkillsUsed } from '../lib/validate.js';
import { promisedApi } from '../lib/module-edit.js';
import { findChromium } from './fixtures/browser.js';
import { studyPage, mid, dragTo } from './fixtures/study-page.js';

const chromium = await findChromium();
const skip = !chromium && '띄울 수 있는 브라우저 없음';

// 앱 하나를 띄우고 fn 을 돌린다. 화면 오류가 하나라도 나면 실패
async function open(ids, body, js, fn, opts = {}) {
  const html = studyPage(ids, body, js, opts);
  const web = http.createServer((q, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch({ ...(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {}), args: opts.args || [] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, ...(opts.context || {}) });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${web.address().port}/`);
    await fn(page);
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '휴대폰 너비에서 옆으로 넘치지 않음');
  } finally { await browser.close(); web.close(); }
}

const STUDY = { studyCards: 'cards' };

test('과목 모듈: 목록·쉬운 한 줄·사용법·길잡이 기능 줄·고치기 하네스에 모두 이어져 있다', () => {
  for (const [id, ns] of Object.entries(STUDY)) {
    const m = MODULES.find((x) => x.id === id);
    assert.ok(m && SKILLS.some((s) => s.id === id), id);
    assert.ok(SKILL_EASY[id] && MODULE_FEATURES[id], id);
    assert.deepEqual(SKILL_NAMESPACES[id], [ns]);
    assert.ok(m.runtime.includes(`if (A.${ns}) return;`), `${id} 가드`);
    assert.ok(SKILL_API[id].test(`app.${ns}.x()`));
    assert.deepEqual(offSkillsUsed(`app.${ns}.mount('#a')`, []), [id]);
    assert.ok(skillsPromptSection({ enabled: [id] }).includes(`app.${ns}.`));
    assert.ok(promisedApi(id, m.guide).length >= 2, `${id} 사용법의 함수 이름`);
  }
});

test('과목 모듈 추천: 그 활동을 말할 때만 켜진다', () => {
  const rec = (t) => recommendSkills(t).filter((id) => id in STUDY);
  assert.deepEqual(rec('영어 단어장 앱. 단어를 외우고 짝 맞추기도'), ['studyCards']);
  for (const t of ['모둠마다 키를 재서 적고 그래프로 비교', '우리 반 출석 체크', '수행평가 점수 합계와 등급', '실험 보고서 쓰기', '학급 회의 투표']) assert.deepEqual(rec(t), [], t);
});

test('🃏 카드: 붙여 넣은 표 읽기 · 봐주는 채점 · 보기에 정답이 둘 나오지 않게', { skip }, () => open(['studyCards'], '', '', async (page) => {
  const r = await page.evaluate(() => {
    const p = app.cards.parse('단어\t뜻\napple\t사과\nbook : 책\nriver - 강\ndog, 개\n이상한줄\napple\t사과');
    const list = [['pear', '배'], ['ship', '배'], ['apple', '사과'], ['book', '책'], ['배', '과일'], ['배', '탈것']];
    let twice = 0;
    for (let i = 0; i < 40; i++) for (const q of app.cards.quiz(list)) { if (new Set(q.choices).size !== q.choices.length) twice++; if (q.question === '배' && q.choices.includes('과일') && q.choices.includes('탈것')) twice++; if (!q.choices.includes(q.answer)) twice++; }
    const c = app.cards.check;
    return { p, twice, ok: [c(' Apple.', 'apple'), c('능금', '사과/능금'), c('유엔', '유엔(UN)'), c('1000', '1,000')], no: [c('', 'a'), c('-3', '3'), c('1', '1/2'), c('1.5', '15')] };
  });
  assert.deepEqual(r.p.cards.map((c) => c.q), ['apple', 'book', 'river', 'dog'], '머리글·겹친 줄은 빼고');
  assert.deepEqual(r.p.skipped, [{ line: 6, text: '이상한줄' }]);
  assert.equal(r.twice, 0);
  assert.deepEqual(r.ok, [true, true, true, true]);
  assert.deepEqual(r.no, [false, false, false, false]);
}));

test('🃏 카드(진짜 브라우저): 끌어서 짝 맞추기, 적기는 엔터로 이어서, 고친 카드는 새로 고쳐도 남는다', { skip }, () => open(['studyCards'], '<div id="a"></div>',
  "window.c = app.cards.mount('#a', { key: 'u1', cards: [['a1','b1'],['a2','b2'],['a3','b3']] }); window.done = []; app.on('cards:done', (e) => done.push(e));", async (page) => {
    await page.click('text=짝 맞추기');
    for (const n of [1, 2, 3]) await dragTo(page, await mid(page.locator('.cd-piece', { hasText: 'a' + n })), await mid(page.locator('.cd-piece', { hasText: 'b' + n })));
    assert.deepEqual(await page.evaluate(() => done), [{ key: 'u1', mode: 'match', total: 3, right: 3, wrong: [] }]);
    await page.click('text=적기');
    await page.fill('.cd-stage input', '틀린 답'); await page.keyboard.press('Enter');
    await page.waitForSelector('.cd-verdict'); await page.keyboard.press('Enter');
    assert.match(await page.textContent('.cd-bar'), /2 \/ 3/);
    assert.equal(await page.evaluate(() => c.wrong().length), 1);
    await page.click('text=카드 고치기'); await page.fill('dialog textarea', 'x : <img src=x onerror=window.bad=1>\ny : 2'); await page.click('dialog .main');
    await page.reload();
    assert.equal(await page.evaluate(() => c.cards().length), 2);
    await page.click('.cd-card');
    assert.equal(await page.evaluate(() => window.bad), undefined, '붙여 넣은 글은 글로만');
  }));
