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

const STUDY = { studyCards: 'cards', mathLab: 'math', speechPractice: 'speak', textWork: 'text', socialMap: 'geo', musicBox: 'music', artStudio: 'art', codeLab: 'code' };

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
  assert.deepEqual(rec('이차함수 그래프를 움직여 보는 앱. 주사위를 많이 던져 확률 확인'), ['mathLab']);
  assert.deepEqual(rec('영어 문장을 듣고 따라 말하기, 받아쓰기도 하는 앱'), ['speechPractice']);
  assert.deepEqual(rec('국어 지문에 밑줄 긋고 메모, 글을 고쳐 쓰고 비교'), ['textWork']);
  assert.deepEqual(rec('시도별 인구를 지도에 색칠하고 조선 시대 연표도 만들기'), ['socialMap']);
  assert.deepEqual(rec('장단을 익히고 메트로놈에 맞춰 연주하기'), ['musicBox']);
  assert.deepEqual(rec('색상환으로 보색을 찾고 그림판에 그리기'), ['artStudio']);
  assert.deepEqual(rec('블록 코딩으로 반복을 배우고 이진수 카드도 해 보기'), ['codeLab']);
  assert.deepEqual(rec('로봇이 미로를 빠져나가게 명령 블록 놓기'), ['codeLab']);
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

test('🧮 수학: 식 읽기(eval 없이)·끊긴 곳·교과서 사분위수·이상 미만', { skip }, () => open(['mathLab'], '', '', async (page) => {
  const r = await page.evaluate(() => {
    const f = (t, x, p) => { try { return +app.math.parse(t).at(x, p || {}).toFixed(4); } catch (e) { return 'E:' + e.message; } };
    const sm = app.math.summary([3, 5, 7, 8, 12, 15, 4, 9]);
    return {
      v: [f('-x^2', 3), f('2x(x+1)', 2), f('||x|-2|', 1), f('2|x-1|', -1), f('x^(1/3)', -8), f('√x+1', 9), f('ab+x', 1, { a: 2, b: 3 }), f('3x²−1', 2), f('x^2^3', 2), f('sin^2 x+cos^2 x', 1.3), f('y=2/3x', 3)],
      e: [f('x+', 1), f('(x+1', 1), f('alert(1)', 1), f('constructor', 1), f('', 1), f('x@2', 1)],
      double: app.math.special((x) => (x - 1) ** 2, -10, 10).zeros, inv: app.math.special((x) => 1 / x, -10, 10).zeros, two: app.math.special((x) => x * x - 4, -10, 10).zeros,
      sm: [sm.q1, sm.median, sm.q3, sm.mode.length, +sm.sd.toFixed(2)], odd: (({ q1, q3 }) => [q1, q3])(app.math.summary([6, 6, 7, 9, 10, 11, 20])),
      bins: app.math.classes([10, 19.9, 20, 30], 10).bins.map((b) => b.count), dec: app.math.classes([0.1, 0.2, 0.3], 0.1).bins.map((b) => b.count),
    };
  });
  assert.deepEqual(r.v, [-9, 12, 1, 4, -2, 4, 7, 11, 256, 1, 2]);
  for (const k of [0, 1, 4, 5]) assert.match(r.e[k], /^E:.*(요|어요)\.$/);
  assert.ok(!Number.isFinite(r.e[3]) || r.e[3] == null, '모르는 낱말은 문자들의 곱일 뿐 코드가 아님');
  assert.deepEqual([r.double, r.inv, r.two], [[1], [], [-2, 2]]);
  assert.deepEqual(r.sm, [4.5, 7.5, 10.5, 0, 3.82]);
  assert.deepEqual(r.odd, [6, 11]);
  assert.deepEqual([r.bins, r.dec], [[2, 1, 1], [1, 1, 1]]);
}));

test('🧮 수학(진짜 브라우저): 막대를 밀면 그래프가 바뀌고, 식을 고치면 새 문자의 막대가 생기고, 끌면 옮겨진다', { skip }, () => open(['mathLab'],
  '<div id="a"></div><div id="b"></div><div id="c"></div>', "window.p = app.math.plot('#a', { functions: ['a(x-p)^2'] }); app.math.stats('#b', { groups: [{ label: '1반', values: [1, 2, 3, 4] }] }); window.c = app.math.chance('#c', { kind: 'coin' }); app.on('math:view', (e) => { window.view = e; });", async (page) => {
    const d = () => page.getAttribute('#a path[stroke="#1c7ed6"]', 'd');
    const before = await d();
    await page.locator('#a input[type=range]').first().fill('2.5');
    assert.equal(await page.evaluate(() => p.params().a), 2.5);
    assert.notEqual(await d(), before);
    await page.fill('#a input[type=text]', 'kx+'); assert.match(await page.textContent('#a .mt-err'), /끝까지/);
    await page.fill('#a input[type=text]', 'kx+m'); assert.equal(await page.locator('#a input[type=range]').count(), 2);
    const [x, y] = await mid(page.locator('#a .mt-plot'));
    await dragTo(page, [x, y], [x + 80, y]);
    assert.ok(await page.evaluate(() => view.x[0] < -11));
    await page.click('#c button:has-text("1000번")');
    const cs = await page.evaluate(() => c.counts());
    assert.equal(cs[0].count + cs[1].count, 1000); assert.ok(Math.abs(cs[0].ratio - 0.5) < 0.1);
    await page.click('text=자료 넣기'); await page.fill('dialog textarea', '3학년 1반 : 10 20 30\n40\t50'); await page.click('dialog .main');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('__ideMath:과목 모듈 시험:data')).map((g) => [g.label, g.values.length])), [['3학년 1반', 3], ['자료 2', 2]]);
  }));

// 머리 없는 크로미움에는 목소리가 없으므로 가짜 목소리를 끼운다
const VOICE = `(() => { const said = window.said = []; class U { constructor(t) { this.text = t; } } window.SpeechSynthesisUtterance = U;
  Object.defineProperty(window, 'speechSynthesis', { value: { speaking: false, getVoices: () => [{ name: 'Net', lang: 'en-US', localService: false }, { name: 'Brit', lang: 'en_GB', localService: true }, { name: '유나', lang: 'ko-KR', localService: true }], speak(u) { said.push([u.text, u.voice.name, u.rate]); setTimeout(() => { u.onstart(); setTimeout(() => u.onend(), 20); }, 5); }, cancel() {} } }); })();`;

test('🗣 듣고 말하기(진짜 브라우저): 기기 안 목소리로 읽고, 받아쓰기를 낱말마다 채점하고, 끌어서 차례를 맞추고, 녹음을 다시 듣는다', { skip }, () => open(['speechPractice'], '<div id="a"></div><script>' + VOICE + '</script>',
  "window.v = app.speak.mount('#a', { key: 'l1', sentences: [{ text: \"I don't like rainy days.\", ko: '비 오는 날은 싫어요.' }, 'See you'] }); window.ev = []; app.on('speak:answer', (e) => ev.push(e)); app.on('speak:recorded', (e) => ev.push(e));", async (page) => {
    await page.click('.sp-line >> nth=0');
    await page.waitForFunction(() => said.length === 1);
    assert.deepEqual(await page.evaluate(() => said[0]), ["I don't like rainy days.", 'Brit', 0.9], '인터넷이 필요한 목소리보다 기기 안 목소리를 먼저');
    assert.match((await page.evaluate(() => app.speak.say('こんにちは', { lang: 'ja-JP' }))).message, /목소리가 없어요/);
    const c = await page.evaluate(() => [app.speak.compare('i don’t like rainy days', "I don't like rainy days."), app.speak.compare('I like rany days', "I don't like rainy days.")]);
    assert.equal(c[0].ok, true); assert.deepEqual([c[1].right, c[1].total], [3, 5]);
    await page.click('text=받아쓰기'); await page.fill('textarea', 'I like rainy days'); await page.keyboard.press('Enter');
    assert.match(await page.textContent('.sp-res'), /5개 가운데 4개/);
    await page.click('text=차례 맞추기');
    for (const w of ['like', 'rainy', 'days.']) await page.click(`.sp-pool >> text=${w}`);
    await dragTo(page, await mid(page.locator('.sp-pool .sp-chip', { hasText: "don't" })), await (async () => { const r = await page.locator('.sp-slot .sp-chip').first().boundingBox(); return [r.x + 3, r.y + 20]; })());
    await dragTo(page, await mid(page.locator('.sp-pool .sp-chip', { hasText: /^I$/ })), await (async () => { const r = await page.locator('.sp-slot .sp-chip').first().boundingBox(); return [r.x + 3, r.y + 20]; })());
    assert.match(await page.textContent('.sp-stage'), /맞았어요/);
    assert.deepEqual(await page.evaluate(() => ev.map((e) => [e.mode, e.ok])), [['dictation', false], ['order', true]]);
    await page.click('text=따라 말하기'); await page.click('text=따라 말하고 녹음'); await page.waitForTimeout(400); await page.click('text=녹음 끝내기');
    await page.waitForSelector('text=내 소리 듣기');
    assert.equal(await page.evaluate(() => ev.length), 3);
    await page.click('text=내 소리 듣기'); assert.equal(await page.locator('.sp-msg').isVisible(), false);
  }, { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], context: { permissions: ['microphone'] } }));

test('📝 글(진짜 브라우저): 그어서·눌러서 표시하고 메모를 달고, 겹치면 나누고, 새로 고쳐도 남는다', { skip }, () => open(['textWork'], '<div id="a"></div>',
  "window.r = app.text.annotate('#a', { key: 't', text: '하나 둘 셋 넷 다섯\\n\\n여섯 <b>일곱</b> 여덟' });", async (page) => {
    const w = (i) => page.locator(`.tx-w[data-i="${i}"]`);
    await dragTo(page, await mid(w(1)), await mid(w(4)));
    assert.deepEqual(await page.evaluate(() => r.marks()), [{ pen: '중심 내용', text: '둘 셋 넷 다섯', memo: '' }]);
    await page.click('.tx-pens >> text=모르는 낱말');
    await w(5).tap(); await w(6).tap(); // 첫 낱말 → 끝 낱말
    await dragTo(page, await mid(w(2)), await mid(w(3)));
    assert.deepEqual(await page.evaluate(() => r.marks().map((m) => m.text)), ['둘', '셋 넷', '다섯', '여섯 <b>일곱</b>']);
    await w(1).tap(); await page.fill('dialog textarea', '까닭'); await page.click('dialog .main');
    await page.reload();
    assert.deepEqual(await page.evaluate(() => r.marks()[0]), { pen: '중심 내용', text: '둘', memo: '까닭' });
    await page.click('.tx-pens >> text=지우개'); await w(1).tap();
    assert.equal(await page.evaluate(() => r.marks().length), 3);
  }));

test('📝 고쳐쓰기(진짜 브라우저): 처음 글은 남고, 더한 말·뺀 말을 보여 주고, 글자 수를 센다', { skip }, () => open(['textWork'], '<div id="a"></div>',
  "window.w = app.text.writer('#a', { key: 'e', min: 10 }); window.done = []; app.on('text:done', (e) => done.push(e));", async (page) => {
    await page.fill('textarea', '나는 봄이 좋다. 왜냐하면 꽃이 핀다.');
    await page.click('text=다 썼어요'); await page.fill('textarea', '나는 봄이 좋다. 왜냐하면 꽃이 피기 때문이다.');
    await page.click('text=다 고쳤어요');
    assert.deepEqual(await page.locator('.tx-diff ins').allTextContents(), ['피기', '때문이다.']);
    assert.deepEqual(await page.locator('.tx-diff del').allTextContents(), ['핀다.']);
    assert.equal(await page.evaluate(() => done.length === 1 && done[0].first), '나는 봄이 좋다. 왜냐하면 꽃이 핀다.');
    await page.reload(); assert.match(await page.textContent('.tx-diff'), /때문이다/);
    const c = await page.evaluate(() => app.text.count('안녕! 3.5초 걸렸다.\n끝'));
    assert.deepEqual([c.chars, c.noSpace, c.sentences, c.paragraphs], [14, 12, 3, 2]);
  }));

test('🗺 지도(진짜 브라우저): 옛 이름·합계 줄을 알아듣고, 광주·전남이 따로면 17곳으로, 이름 맞히기·출처 줄', { skip }, () => open(['socialMap'], '<div id="a"></div>',
  "window.m = app.geo.map('#a', { key: 'k', unit: '명' }); window.ev = []; app.on('geo:answer', (e) => ev.push(e));", async (page) => {
    assert.equal(await page.locator('.geo-r').count(), 16);
    assert.equal(await page.evaluate(() => app.geo.regions().length), 16);
    await page.click('text=자료 넣기');
    await page.fill('dialog textarea', '행정구역(시도)별\t인구\n전국\t51,000\n서울특별시\t9,300\n강원도\t1500\n전라북도\t1700\n광주\t1400\n전남\t1,800명\n화성\t3');
    assert.match(await page.textContent('dialog'), /5곳을 읽었어요\. 못 읽은 줄: 화성/);
    await page.click('dialog .main');
    assert.equal(await page.locator('.geo-r').count(), 17);
    assert.deepEqual(await page.evaluate(() => m.data()), { 서울: 9300, 강원: 1500, 전북: 1700, 광주: 1400, 전남: 1800 });
    await page.locator('[data-id="JN"] path').last().dispatchEvent('click');
    assert.match(await page.textContent('.geo-info'), /전라남도 1,800명 · 5곳 가운데 2번째/);
    assert.match(await page.textContent('.geo-src'), /SGIS.*CC BY 4\.0/);
    await page.click('text=이름 맞히기');
    assert.equal(await page.locator('.geo-r').count(), 16, '맞히기는 지금의 16곳으로');
    for (let i = 0; i < 16; i++) { const full = await page.textContent('.geo-ask b'); const id = await page.evaluate((f) => ({ 서울특별시: '11', 부산광역시: '26', 대구광역시: '27', 인천광역시: '28', 대전광역시: '30', 울산광역시: '31', 세종특별자치시: '36', 경기도: '41', 강원특별자치도: '51', 충청북도: '43', 충청남도: '44', 전북특별자치도: '52', 경상북도: '47', 경상남도: '48', 제주특별자치도: '50', 전남광주통합특별시: '12' })[f], full); if (!i) await page.locator(`[data-id="${id === '11' ? '26' : '11'}"]`).dispatchEvent('click'); await page.locator(`[data-id="${id}"]`).dispatchEvent('click'); }
    assert.match(await page.textContent('.geo-done'), /15 \/ 16/);
    assert.equal(await page.evaluate(() => ev.length), 17);
  }));

test('🗺 연표(진짜 브라우저): 기원전·날짜를 차례로, 카드를 끌어 맞추기', { skip }, () => open(['socialMap'], '<div id="a"></div>',
  "window.t = app.geo.timeline('#a', { events: [['1945.8.15', '광복'], ['기원전 57', '신라 건국'], ['1919-03-01', '3·1 운동'], ['1919', '1919년의 일'], ['언젠가', '모름']], count: 3 }); window.ev = []; app.on('geo:order', (e) => ev.push(e));", async (page) => {
    assert.deepEqual(await page.evaluate(() => t.events().map((e) => e.title)), ['신라 건국', '1919년의 일', '3·1 운동', '광복']);
    await page.evaluate(() => t.set([['1392', '가'], ['1443', '나'], ['1592', '다']])); await page.click('text=차례 맞추기');
    for (const n of ['다', '나', '가']) { // 하나씩 맨 위로
      const c = await page.locator('.tl-card', { hasText: n }).boundingBox(), first = await page.locator('.tl-card').first().boundingBox();
      await dragTo(page, [c.x + 40, c.y + c.height / 2], [first.x + 40, first.y + 2]);
    }
    await page.click('text=맞춰 보기');
    assert.deepEqual(await page.evaluate(() => ev), [{ key: 'timeline', ok: true, right: 3, total: 3 }]);
    await page.click('text=연표 고치기'); await page.fill('dialog textarea', '1392 | 조선 건국 | 설명\n기원전 37년 고구려 건국\n1950년 6월 25일 6·25 전쟁\n글만 있는 줄');
    assert.match(await page.textContent('dialog'), /사건 3개 · 해를 못 읽은 줄: 글만/);
  }));

test('🎵 건반(진짜 브라우저): 계이름 읽기·화음·따라 치기·녹음', { skip }, () => open(['musicBox'], '<div id="a"></div>',
  "window.k = app.music.keys('#a', { song: \"도 미 솔'\" }); window.ev = []; app.on('music:note', (e) => ev.push([e.pitch, e.ok])); app.on('music:song', (e) => ev.push(e.miss));", async (page) => {
    assert.deepEqual(await page.evaluate(() => app.music.notes("도 파# 시b 도' 라, A4").map((n) => n.pitch)), ['C4', 'F#4', 'A#4', 'C5', 'A3', 'A4']);
    assert.equal(await page.evaluate(() => app.music.notes('A4')[0].hz), 440);
    const hit = async (m) => { const b = await page.locator(`[data-midi="${m}"]`).boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12); await page.mouse.down(); await page.waitForTimeout(40); await page.mouse.up(); };
    await page.click('text=🔴 녹음');
    await hit(60); await hit(62); await hit(64);
    assert.equal(await page.locator('.next').getAttribute('data-midi'), '79', '한 옥타브 위로 저절로 옮겨 간다');
    await hit(79);
    await page.click('text=녹음 끝');
    assert.deepEqual(await page.evaluate(() => ev), [['C4', true], ['D4', false], ['E4', true], ['G5', true], 1]);
    assert.deepEqual(await page.evaluate(() => k.recording().map((n) => n.note)), ['도', '레', '미', '솔']);
    assert.ok(await page.evaluate(() => k.recording().every((n, i, a) => n.length > 0.02 && (!i || n.time > a[i - 1].time))));
    await page.click('text=🎼 따라 치기'); await page.fill('dialog textarea', '도 뽀'); await page.click('dialog .main');
    assert.match(await page.textContent('dialog'), /못 읽은 글: 뽀/);
  }));

test('🎵 리듬·메트로놈(진짜 브라우저): 박이 소리 시계에 고르게 예약되고, 하나를 켜면 다른 것은 멈춘다', { skip }, () => open(['musicBox'],
  "<script>window.at = []; { const s = AudioBufferSourceNode.prototype.start, o = OscillatorNode.prototype.start; AudioBufferSourceNode.prototype.start = function (t) { at.push(['n', t]); return s.apply(this, arguments); }; OscillatorNode.prototype.start = function (t) { at.push(['o', t]); return o.apply(this, arguments); }; }</script><div id=\"b\"></div><div id=\"c\"></div>",
  "window.r = app.music.rhythm('#b', { preset: 'empty4', bpm: 200 }); window.m = app.music.metronome('#c', { bpm: 200, beats: 3 }); window.ev = []; app.on('music:beat', (e) => ev.push(e.beat));", async (page) => {
    const c = async (i) => { const b = await page.locator(`[data-row="심벌"][data-i="${i}"]`).boundingBox(); return [b.x + b.width / 2, b.y + 20]; };
    await dragTo(page, await c(0), await c(4)); // 쓸어서 다섯 칸
    assert.deepEqual(await page.evaluate(() => r.pattern().심벌), [1, 2, 3, 4, 5]);
    await page.click('text=모두 지우기'); await page.click('dialog .main');
    await page.locator('[data-row="큰북"][data-i="0"]').click(); await page.locator('[data-row="큰북"][data-i="8"]').click();
    await page.click('text=▶ 시작'); await page.waitForFunction(() => ev.length >= 5);
    assert.deepEqual(await page.evaluate(() => ev.slice(0, 5)), [1, 2, 3, 1, 2]);
    await page.evaluate(() => { at.length = 0; }); await page.waitForTimeout(700);
    const gaps = await page.evaluate(() => at.slice(1).map((x, i) => x[1] - at[i][1]));
    assert.ok(gaps.length >= 1 && gaps.every((g) => Math.abs(g - 0.3) < 1e-6), String(gaps));
    await page.click('text=들어 보기'); assert.match(await page.textContent('#c'), /▶ 시작/);
    await page.evaluate(() => { at.length = 0; }); await page.waitForTimeout(1400);
    const g2 = await page.evaluate(() => at.slice(1).map((x, i) => x[1] - at[i][1]));
    assert.ok(g2.length >= 1 && g2.every((g) => Math.abs(g - 0.6) < 1e-6), String(g2));
    await page.selectOption('[aria-label="리듬 고르기"]', 'jajinmori'); await page.click('dialog .main');
    assert.deepEqual(await page.evaluate(() => r.pattern()), { 덩: [1], 쿵: [4, 7, 10], 덕: [9], 기덕: [], 더러러러: [] });
  }));

test('🎨 그림판·작품 벽(진짜 브라우저): 채우기·대칭·되돌리기·저장, 끌어 자리 바꾸기', { skip }, () => open(['artStudio'], '<div id="a"></div><div id="c"></div>',
  "window.d = app.art.draw('#a'); window.g = app.art.gallery('#c'); window.dot = (x, y) => [...d.canvas().getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3).join();", async (page) => {
    const at = async (x, y) => { const b = await page.locator('.ar-paper canvas').last().boundingBox(); return [b.x + x * b.width / 1000, b.y + y * b.height / 750]; };
    const line = async (...p) => { await page.mouse.move(...await at(...p[0])); await page.mouse.down(); for (const q of p.slice(1)) await page.mouse.move(...await at(...q)); await page.mouse.up(); };
    await line([200, 200], [400, 200], [400, 400], [200, 400], [200, 200]);
    await page.click('text=🪣 채우기'); await page.click('[data-c="#e03131"]'); await page.mouse.click(...await at(300, 300));
    assert.equal(await page.evaluate(() => dot(300, 300)), '224,49,49'); assert.equal(await page.evaluate(() => dot(100, 100)), '255,255,255', '선 밖으로 새지 않는다');
    await page.click('[aria-label="되돌리기"]'); assert.equal(await page.evaluate(() => dot(300, 300)), '255,255,255');
    await page.click('[aria-label="다시 하기"]');
    await page.selectOption('[aria-label="대칭 그리기"]', 'lr'); await page.click('text=✏️ 펜'); await line([100, 600], [150, 600]);
    assert.equal(await page.evaluate(() => dot(870, 600)), '224,49,49', '반대쪽에도 그려진다');
    await page.click('text=🖼 작품 걸기'); await page.fill('[aria-label="작품 제목"]', '하나'); await page.click('dialog .main');
    await page.waitForSelector('.ar-card'); await page.evaluate(async () => { await g.add({ image: d.canvas(), title: '둘' }); await g.add({ image: d.canvas(), title: '셋' }); });
    const mid2 = async (i) => { const b = await page.locator('.ar-card').nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await page.locator('.ar-card').first().scrollIntoViewIfNeeded(); await dragTo(page, await mid2(0), await mid2(1));
    assert.deepEqual(await page.evaluate(() => g.items().map((x) => x.title)), ['둘', '하나', '셋']);
    await page.locator('.ar-card').first().click(); await page.keyboard.press('ArrowRight'); assert.equal(await page.textContent('dialog h3'), '하나'); await page.click('dialog .main');
    const kept = await page.evaluate(() => { dispatchEvent(new Event('pagehide')); return Object.keys(localStorage).filter((k) => /^__ideArt:/.test(k)).length; }); assert.equal(kept, 2);
  }));

test('🎨 색(진짜 브라우저): 물감·빛 색상환의 보색, 색 이름, 사진의 대표 색', { skip }, () => open(['artStudio'], '<div id="b"></div>', "window.c = app.art.color('#b');", async (page) => {
  const r = await page.evaluate(() => {
    const name = (c) => app.art.nameOf(c), h = (c, m, w) => app.art.harmony(c, m, w).map(name);
    const x = document.createElement('canvas'); x.width = 200; x.height = 100; const g = x.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 150, 100); g.fillStyle = '#0000ff'; g.fillRect(150, 0, 50, 100); c.photo(x);
    return { paint: ['#ff0000', '#ffff00', '#ff8000'].map((k) => h(k, 'comp', 'paint')[1]), light: h('#ff0000', 'comp', 'light')[1], names: ['#000', '#fff', '#808080', '#8b4513', '#ffc0cb'].map(name), pal: c.palette() };
  });
  assert.deepEqual(r.paint, ['초록', '보라', '파랑']); assert.equal(r.light, '청록');
  assert.deepEqual(r.names, ['검정', '하양', '회색', '갈색', '분홍']);
  assert.deepEqual(r.pal.map((p) => [p.name, Math.round(p.percent / 5) * 5]), [['빨강', 75], ['파랑', 25]]);
}));

test('🤖 블록 로봇(진짜 브라우저): 준비된 여섯 단계가 모두 풀리고, 끌어 넣기·끝없는 반복·내 지도', { skip }, () => open(['codeLab'], '<div id="a"></div>',
  "window.r = app.code.robot('#a'); window.ev = []; app.on('code:run', (e) => ev.push([e.level, e.ok, e.why]));", async (page) => {
    const turnR = { if: 'right', do: ['right'] };
    const solve = [['go', 'go', 'go'], ['go', 'go', 'right', 'go', 'go', 'left', 'go'], [{ until: true, do: ['go'] }], [{ repeat: 3, do: ['go', 'right', 'go', 'left'] }, 'go'], [{ until: true, do: ['go', { if: 'blocked', do: ['right'] }] }], [{ until: true, do: ['go', { if: 'left', do: ['left'] }, turnR] }]];
    const got = await page.evaluate((s) => s.map((p, i) => { r.open(i + 1); return [r.check(p).ok, r.set(p).el.textContent.match(/블록 (\d+)개/)[1]]; }), solve);
    assert.deepEqual(got, [[true, '3'], [true, '7'], [true, '2'], [true, '6'], [true, '4'], [true, '6']]);
    assert.deepEqual(await page.evaluate(() => { r.open(3); return [r.check([{ until: true, do: ['left'] }]).why, r.check([{ until: true, do: [] }]).why, r.check(['left', 'go', 'go']).why, r.check(['go']).why]; }), ['loop', 'loop', 'crash', 'short']);
    await page.evaluate(() => { r.open(1).set([{ repeat: 2, do: [] }, 'left']); });
    const c = async (s) => { const b = await page.locator(s).first().boundingBox(); return [b.x + Math.min(60, b.width / 2), b.y + b.height / 2]; };
    await dragTo(page, await c('.cl-pal.t-go'), await c('.cl-block .cl-list'));
    assert.deepEqual(await page.evaluate(() => r.program()), [{ repeat: 2, do: ['go'] }, 'left']);
    const top = await c('.cl-prog > .cl-list > .t-repeat'); await dragTo(page, await c('.cl-prog > .cl-list > .t-left'), [top[0], (await page.locator('.cl-prog > .cl-list > .t-repeat').boundingBox()).y + 1]);
    assert.deepEqual(await page.evaluate(() => r.program()), ['left', { repeat: 2, do: ['go'] }]);
    await page.click('[aria-label*="왼쪽으로 돌기 빼기"]'); await page.fill('[aria-label="반복 횟수"]', '3'); await page.keyboard.press('Tab');
    await page.click('text=▶ 실행'); await page.waitForFunction(() => ev.length);
    assert.deepEqual(await page.evaluate(() => ev), [[1, true, 'win']]);
    await page.click('text=🧱 지도 만들기'); await page.click('dialog >> text=🚩 깃발'); await page.click('[aria-label="1째 줄 1째 칸"]'); await page.click('dialog >> text=이 지도로 하기');
    assert.equal(await page.evaluate(() => r.level()), 7); assert.equal(await page.evaluate(() => r.check(['left', 'go', { if: 'front', do: ['go'] }]).why), 'win');
  }));

test('🤖 정렬·이진수(진짜 브라우저): 네 방법의 끝이 차례대로, 횟수, 이진수 답', { skip }, () => open(['codeLab'], '<div id="b"></div><div id="c"></div>',
  "window.s = app.code.sort('#b', { values: [5, 1, 4, 2, 8, 2] }); window.b = app.code.binary('#c'); window.ev = []; app.on('code:binary', (e) => ev.push(e.ok));", async (page) => {
    for (const [k, t] of [['bubble', '버블'], ['select', '선택'], ['insert', '삽입'], ['quick', '퀵']]) {
      await page.click(`text=${t} 정렬`); const next = page.locator('text=다음 단계 ▶'); while (await next.isEnabled()) await next.evaluate((n) => n.click());
      assert.deepEqual(await page.evaluate(() => s.values()), [1, 2, 2, 4, 5, 8], k);
    }
    assert.deepEqual(await page.evaluate(() => [s.counts('select').compares, app.code.sort('#b').set([1, 2, 3, 4]).counts('bubble'), s.counts('insert')]), [15, { compares: 3, moves: 0 }, { compares: 3, moves: 0 }]);
    await page.evaluate(() => b.set(13)); assert.equal(await page.evaluate(() => b.bits()), '01101'); assert.match(await page.textContent('.cl-sum'), /8 \+ 4 \+ 1 = 13/);
    await page.click('text=수 만들기'); const goal = +(await page.textContent('.cl-ask b'));
    await page.click('#c >> text=맞춰 보기'); for (let i = 0; i < 5; i++) if (goal & (16 >> i)) await page.click(`.cl-card[data-i="${i}"]`);
    await page.click('#c >> text=맞춰 보기'); assert.deepEqual(await page.evaluate(() => ev), [false, true]);
  }));
