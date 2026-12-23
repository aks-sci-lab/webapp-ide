// 📮 보낼 것 대기함(app.outbox): 연결이 끊겨 못 보낸 것을 이 기기에 보관했다가 연결되면 저절로 차례대로 다시 보내는지,
// 💬 AI 채팅이 끊긴 교실 Wi-Fi 에서 질문을 보관했다가 다시 묻고 대화를 새로고침 뒤에도 남기는지 진짜 브라우저로 확인한다.
// 네트워크는 가짜 fetch 로 바꿔 끼우고, sessionStorage 'net' 이 'off' 이면 연결이 끊긴 것처럼 실패시킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsCss, skillsProvides } from '../public/skills.js';
import { SYSTEM } from '../lib/ai.js';
import { REGION_RULES } from '../lib/agents-md.js';
import { makeCode } from '../lib/class-relay.js';
import { findChromium } from './fixtures/browser.js';

const CODE = makeCode('127.0.0.1', Buffer.from([1, 2, 3, 4]));

// 브라우저를 실제로 띄울 수 있을 때만 화면 시험을 한다 (꾸러미만 있고 브라우저가 없으면 건너뜀)
const chromium = await findChromium();

const FAKE_NET = () => {
  window.__posts = [];
  window.fetch = async (url, init = {}) => {
    if (sessionStorage.getItem('net') === 'off') throw new TypeError('Failed to fetch');
    const body = init.body ? JSON.parse(init.body) : null;
    window.__posts.push({ url: String(url), body });
    if (String(url).includes('/bad')) return new Response('{}', { status: 400 });
    if (String(url).includes('/class/ask')) return new Response(JSON.stringify({ text: '선생님 컴퓨터 답: ' + body.messages.at(-1).content }));
    return new Response(JSON.stringify({ ok: true }));
  };
};

async function withBrowser(html, fn) {
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await page.addInitScript(FAKE_NET);
    await page.goto('http://app.test/');
    await fn(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

const demoPage = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>결과 내기</title></head><body><div id="app"></div>
<script>${RUNTIME}</script>
<script>
window.__done = [];
app.outbox.register('res:submit', {
  label: '📤 결과 내기',
  send: async (p) => { const r = await fetch(p.bad ? 'https://x.test/bad' : 'https://x.test/submit', { method: 'POST', body: JSON.stringify(p) }); if (!r.ok) throw Object.assign(new Error('받는 곳이 거절했어요'), { retry: false }); return { ok: true }; },
  done: (r, p, info) => window.__done.push({ group: p.group, late: info.late }),
});
__ideApp.__markReady();
</script></body></html>`;

test('규칙: 영역 AI·만든 앱 AGENTS.md 가 app.outbox 를 알고, 대기함 이벤트는 "보내는 곳 없음"으로 잡히지 않는다', () => {
  assert.match(SYSTEM, /app\.outbox\.register/);
  assert.match(SYSTEM, /app\.outbox\.send/);
  assert.match(REGION_RULES, /app\.outbox/);
  for (const e of ['outbox:queued', 'outbox:sent', 'outbox:removed']) assert.ok(skillsProvides({ enabled: [] }).events.includes(e), e);
  assert.doesNotThrow(() => new Function(RUNTIME));
});

test('끊겼을 때 보관 → 새로고침해도 남음 → 연결되면 들어온 차례대로 보내고 done 이 불림, 거절은 보관하지 않음', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  await withBrowser(demoPage, async (page) => {
    // 연결될 때는 바로 보내짐
    let r = await page.evaluate(() => app.outbox.send('res:submit', { group: '1모둠', v: 3.1 }));
    assert.equal(r.sent, true);
    assert.equal(await page.evaluate(() => app.outbox.count()), 0);

    // 끊김: 두 모둠 결과가 보관되고 위쪽 알림이 보임
    await page.evaluate(() => sessionStorage.setItem('net', 'off'));
    r = await page.evaluate(() => app.outbox.send('res:submit', { group: '2모둠', v: 2.9 }, { label: '2모둠 결과' }));
    assert.equal(r.queued, true);
    r = await page.evaluate(() => app.outbox.send('res:submit', { group: '3모둠', v: 3.3 }, { label: '3모둠 결과' }));
    assert.equal(r.queued, true);
    const chip = page.locator('#__ideOutbox');
    await chip.waitFor({ state: 'visible' });
    assert.match(await chip.textContent(), /못 보낸 것 2개/);

    // 받는 곳이 거절한 것(다시 보내도 안 될 것)은 보관하지 않고 오류로
    await page.evaluate(() => sessionStorage.setItem('net', 'on'));
    const bad = await page.evaluate(() => app.outbox.send('other', {}).catch((e) => e.message));
    assert.match(bad, /register/);

    // 새로고침(창을 닫았다 연 것)해도 보관한 것이 남음
    await page.evaluate(() => sessionStorage.setItem('net', 'off'));
    await page.reload();
    assert.deepEqual(await page.evaluate(() => app.outbox.list().map((x) => x.label)), ['2모둠 결과', '3모둠 결과']);
    await page.locator('#__ideOutbox').waitFor({ state: 'visible' });

    // 창: 알림을 누르면 화면 가운데 뜨는 목록 (아래에 붙지 않음, 제목 줄을 끌어 옮김 — 주인 말 2026-12-16)
    await page.locator('#__ideOutbox').click();
    const sheet = page.locator('#__ideOutboxSheet');
    await sheet.waitFor({ state: 'visible' });
    assert.equal(await sheet.locator('li').count(), 2);
    assert.match(await sheet.textContent(), /이 기기에 그대로 저장/);
    await page.waitForTimeout(250); // 열리는 움직임
    const card = sheet.locator('.ob-card');
    const c0 = await card.boundingBox();
    const vp = page.viewportSize();
    assert.ok(Math.abs(c0.y + c0.height / 2 - vp.height / 2) <= 2, `세로 가운데 (${Math.round(c0.y)}+${Math.round(c0.height)} / ${vp.height})`);
    const h = await sheet.locator('h3').boundingBox();
    await page.mouse.move(h.x + 10, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x - 30, h.y + h.height / 2 + 60, { steps: 5 });
    await page.mouse.up();
    const c1 = await card.boundingBox();
    // 화면보다 작은 창은 끌어도 통째로 화면 안에 남는다 (public/float-win.js fit — 2026-12-23: 아래로 끌면 단추가 화면 밖으로 나가던 것)
    // 이 휴대폰 화면에서는 창이 화면 너비를 거의 다 써서 옆으로는 화면 끝까지만, 아래로는 그대로 따라온다
    const wantX = Math.max(0, c0.x - 40);
    const wantY = Math.min(c0.y + 60, vp.height - c0.height);
    assert.ok(Math.abs(c1.x - wantX) <= 2 && Math.abs(c1.y - wantY) <= 2, `제목을 끌면 창이 따라온다 (${Math.round(c1.x - c0.x)}, ${Math.round(c1.y - c0.y)})`);
    assert.ok(c1.y > c0.y + 20, '아래로는 실제로 움직였다');
    assert.ok(c1.x >= -1 && c1.x + c1.width <= vp.width + 1 && c1.y + c1.height <= vp.height + 1, '끌어도 창이 화면 밖으로 나가지 않는다');
    assert.ok(await sheet.isVisible(), '끌어도 닫히지 않는다');
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });

    // 연결이 돌아오면(online) 저절로 차례대로 보냄
    await page.evaluate(() => { sessionStorage.setItem('net', 'on'); dispatchEvent(new Event('online')); });
    await page.waitForFunction(() => app.outbox.count() === 0);
    const groups = await page.evaluate(() => window.__posts.filter((p) => p.url.endsWith('/submit')).map((p) => p.body.group));
    assert.deepEqual(groups, ['2모둠', '3모둠'], '들어온 차례대로, 한 번씩');
    assert.deepEqual(await page.evaluate(() => window.__done), [{ group: '2모둠', late: true }, { group: '3모둠', late: true }]);
    await page.waitForFunction(() => /보냈어요/.test(document.getElementById('__ideOutbox').textContent));

    // 거절(400)은 보관하지 않고 바로 오류
    const msg = await page.evaluate(() => app.outbox.send('res:submit', { group: '4모둠', bad: true }).then(() => 'sent', (e) => e.message));
    assert.match(msg, /거절/);
    assert.equal(await page.evaluate(() => app.outbox.count()), 0);
  });
});

test('시트에서 빼기는 한 번 더 확인하고, 앞의 것이 못 가면 뒤의 것도 기다림(순서 지킴)', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  await withBrowser(demoPage, async (page) => {
    await page.evaluate(() => sessionStorage.setItem('net', 'off'));
    await page.evaluate(() => app.outbox.send('res:submit', { group: 'A' }, { label: '가 결과' }));
    await page.evaluate(() => app.outbox.send('res:submit', { group: 'B' }, { label: '나 결과' }));
    // 끊긴 채 '지금 모두 다시 보내기' → 아무것도 안 가고 둘 다 남음
    await page.evaluate(() => app.outbox.retry());
    assert.equal(await page.evaluate(() => app.outbox.count()), 2);
    await page.evaluate(() => app.outbox.open());
    const sheet = page.locator('#__ideOutboxSheet');
    await sheet.locator('li').first().getByRole('button', { name: '빼기' }).click();
    assert.match(await sheet.locator('li').first().textContent(), /정말 뺄까요/);
    assert.equal(await page.evaluate(() => app.outbox.count()), 2, '확인 전에는 그대로');
    await sheet.locator('li').first().getByRole('button', { name: '그대로 두기' }).click();
    await sheet.locator('li').first().getByRole('button', { name: '빼기' }).click();
    await sheet.locator('li').first().getByRole('button', { name: '빼기' }).click();
    assert.deepEqual(await page.evaluate(() => app.outbox.list().map((x) => x.label)), ['나 결과']);
    await page.evaluate(() => sessionStorage.setItem('net', 'on'));
    await sheet.getByRole('button', { name: /지금 모두 다시 보내기/ }).click();
    await page.waitForFunction(() => app.outbox.count() === 0);
    await sheet.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.__posts.map((p) => p.body.group)), ['B']);
  });
});

const chatSkills = { enabled: ['aiChat', 'sheets'], options: { sheetsScript: 'https://script.google.com/macros/s/XYZ-1/exec' } };
const chatPage = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>보고서 도우미</title><style>${skillsCss(chatSkills)} #chat{height:520px}</style></head>
<body><div id="app"><section data-region="report-ai"><div id="chat"></div></section></div><script>${RUNTIME}</script><script>${skillsRuntime(chatSkills)}</script>
<script>
// 수업 코드: 127.0.0.1 + 비밀 → 시험용 주소 (교실 모드와 같은 계산)
localStorage.setItem('__ideAi:보고서 도우미', JSON.stringify({ provider: 'teacher', key: ${JSON.stringify(CODE)}, url: 'http://127.0.0.1:47816' }));
app.ai.mount('#chat', { title: '💬 도우미', greeting: '무엇이든 물어보세요' });
__ideApp.__markReady();
</script></body></html>`;

test('💬 AI 채팅: 교실 Wi-Fi 가 끊기면 질문을 보관 → 새로고침해도 대화가 남음 → 연결되면 다시 물어 답이 그 질문 아래에', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  await withBrowser(chatPage, async (page) => {
    assert.equal(await page.evaluate(() => app.ai.configured), true);
    // 연결될 때 한 번 묻기
    await page.locator('.ide-ai-input textarea').fill('가설을 어떻게 써요?');
    await page.locator('.ide-ai-send').click();
    await page.locator('.ide-ai-msg.ai', { hasText: '선생님 컴퓨터 답: 가설을' }).waitFor();

    // 끊김: 질문이 보관되고 말풍선 아래에 안내, 위쪽에 📮 알림
    await page.evaluate(() => sessionStorage.setItem('net', 'off'));
    await page.locator('.ide-ai-input textarea').fill('변인 통제가 뭐예요?');
    await page.locator('.ide-ai-send').click();
    await page.locator('.ide-ai-pending', { hasText: '연결되면 저절로 다시 물어요' }).waitFor();
    assert.equal(await page.evaluate(() => app.outbox.count()), 1);
    await page.locator('#__ideOutbox').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.ide-ai-msg.err').count(), 0, '오류 말풍선 대신 보관 안내');

    // 새로고침해도 앞 대화와 보관한 질문이 그대로
    await page.reload();
    await page.locator('.ide-ai-msg.user', { hasText: '가설을 어떻게 써요?' }).waitFor();
    await page.locator('.ide-ai-msg.ai', { hasText: '선생님 컴퓨터 답: 가설을' }).waitFor();
    await page.locator('.ide-ai-msg.user.pending', { hasText: '변인 통제가 뭐예요?' }).waitFor();

    // 연결이 돌아오면 저절로 다시 묻고, 답은 그 질문 바로 아래에
    await page.evaluate(() => { sessionStorage.setItem('net', 'on'); dispatchEvent(new Event('online')); });
    await page.locator('.ide-ai-msg.ai', { hasText: '선생님 컴퓨터 답: 변인 통제가' }).waitFor();
    assert.equal(await page.evaluate(() => app.outbox.count()), 0);
    assert.equal(await page.locator('.ide-ai-pending').count(), 0);
    const order = await page.locator('.ide-ai-msg').allTextContents();
    const qi = order.findIndex((t) => t.includes('변인 통제가 뭐예요?'));
    assert.match(order[qi + 1], /선생님 컴퓨터 답: 변인 통제가/);
    // 다시 물을 때 앞 대화(첫 질문·답)도 함께 감
    const last = await page.evaluate(() => window.__posts.filter((p) => p.url.includes('/class/ask')).at(-1).body.messages.map((m) => m.role));
    assert.deepEqual(last, ['user', 'assistant', 'user']);

    // 새로고침 뒤에도 답까지 남음, 🗑 새 대화는 저장도 지움
    await page.reload();
    await page.locator('.ide-ai-msg.ai', { hasText: '선생님 컴퓨터 답: 변인 통제가' }).waitFor();
    await page.locator('.ide-ai-head button[title="새 대화"]').click();
    await page.reload();
    assert.equal(await page.locator('.ide-ai-msg.user').count(), 0);
  });
});

test('🟩 시트 저장이 끊기면 대기함에 보관했다가 다음 저장 때 앞의 것부터 보냄 (예전 판이 모아 둔 줄도 옮김)', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  await withBrowser(chatPage, async (page) => {
    await page.evaluate(() => sessionStorage.setItem('net', 'off'));
    const e = await page.evaluate(() => app.sheets.append([{ 이름: '가', 값: 1 }]).then(() => null, (err) => ({ m: err.message, q: err.queued })));
    assert.equal(e.q, true);
    assert.match(e.m, /보관했어요/);
    assert.equal(await page.evaluate(() => app.sheets.pending()), 1);
    assert.match(await page.locator('#__ideOutbox').textContent(), /못 보낸 것 1개/);
    // 예전 판 대기 줄 → 다시 열면 대기함으로
    await page.evaluate(() => localStorage.setItem('__ideSheets:보고서 도우미', JSON.stringify({ queue: [{ sheet: '', mode: 'append', header: ['이름'], rows: [['옛']] }] })));
    await page.reload();
    assert.equal(await page.evaluate(() => app.sheets.pending()), 2);
    await page.evaluate(() => sessionStorage.setItem('net', 'on'));
    await page.evaluate(() => app.sheets.append([{ 이름: '나', 값: 2 }]));
    assert.equal(await page.evaluate(() => app.sheets.pending()), 0);
    const rows = await page.evaluate(() => window.__posts.filter((p) => p.url.includes('script.google')).map((p) => p.body.rows[0][0]));
    assert.deepEqual(rows, ['가', '옛', '나']);
  });
});
