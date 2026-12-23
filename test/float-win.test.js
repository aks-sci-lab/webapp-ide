// 🪟 가운데 뜬 창을 제목 줄로 끌어 옮기기 (public/float-win.js) — 제작기와 만든 앱이 함께 쓰는 한 벌
// 주인 말 2026-12-16 "팝업창 아래서 위로 올라오게 하지 말고 가운데 띄우고 움직일 수 있게"
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { movable, modalDialogOf, recenter, MOVABLE_RUNTIME, DIALOG_HANDLE, DIALOG_HANDLE_CSS } from '../public/float-win.js';
import { RUNTIME } from '../lib/build.js';
import { SYSTEM } from '../lib/ai.js';
import { REGION_RULES } from '../lib/agents-md.js';
import { findChromium } from './fixtures/browser.js';

const chromium = await findChromium();

test('만든 앱에 옮겨 넣는 코드: 혼자 서는 함수 · 옛 태블릿 문법 · 앱 런타임에 들어감', () => {
  // toString 으로 옮겨 넣으므로 바깥 이름을 쓰면 만든 앱에서 깨진다 → 런타임 글자만으로 돌아가는지 문법부터
  assert.doesNotThrow(() => new Function(MOVABLE_RUNTIME));
  for (const fn of [movable, modalDialogOf]) {
    const src = fn.toString();
    assert.doesNotMatch(src, /\?\.|\?\?/, `${fn.name}: 옛 태블릿이 모르는 ?. ?? 없이`);
    assert.doesNotMatch(src, /\b(HEADS|WRAPS|heads|OPEN_HEADS|DIALOG_HANDLE|DIALOG_HANDLE_CSS)\b/, `${fn.name}: 파일 바깥 이름을 쓰지 않음`);
  }
  assert.ok(RUNTIME.includes(MOVABLE_RUNTIME), '모든 만든 앱의 런타임에 들어감');
  assert.ok(RUNTIME.indexOf(MOVABLE_RUNTIME) < RUNTIME.indexOf('📮 보낼 것 대기함'), '📮 대기함보다 먼저 (대기함 창이 이것을 씀)');
  // 손잡이: 창 바로 안(또는 form·div·section 한 겹 안)의 제목·header 만 — 안쪽 깊은 소제목까지 손잡이가 되지 않게
  assert.match(DIALOG_HANDLE, /dialog > h3/);
  assert.match(DIALOG_HANDLE, /dialog > form > h3/);
  assert.match(DIALOG_HANDLE, /dialog > form > header/);
  assert.doesNotMatch(DIALOG_HANDLE, /:is\(|:modal/, '옛 브라우저가 규칙째 버리지 않게');
  assert.doesNotMatch(DIALOG_HANDLE_CSS, /:is\(|:modal/);
  // node 에서 불러도(document 없음) 아무 일 없이 지나감
  assert.equal(movable(null, '.x'), undefined);
  assert.equal(recenter(null), undefined);
  assert.equal(modalDialogOf(null), null);
});

test('규칙: 영역 AI·만든 앱 AGENTS.md 에 "팝업은 가운데, 아래에서 올라오는 시트는 만들지 않기"', () => {
  for (const text of [SYSTEM, REGION_RULES]) {
    assert.match(text, /팝업\)은 화면 가운데에/);
    assert.match(text, /showModal\(\)/);
    assert.match(text, /아래에서 올라오는 시트로 만들지 마세요/);
  }
});

test('제작기 화면: 아래에서 올라오는 시트가 남아 있지 않다 (💬 휴대폰 AI 도우미만 예외)', () => {
  const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
  const sheets = {
    'simple-bar.css': '.more-sheet', 'agent.css': '.agent-sheet', 'class-mode.css': '.class-sheet', 'update.css': '.upd-sheet',
    'guide.css': '.gd-sheet', 'skeleton.css': '.sk-sheet', 'web-edition.css': '.we-sheet',
  };
  for (const [file, sel] of Object.entries(sheets)) {
    const css = read(file);
    const rule = css.slice(css.indexOf(`${sel} {`), css.indexOf('}', css.indexOf(`${sel} {`)));
    assert.match(rule, /top: 50%/, `${file} ${sel}: 세로 가운데`);
    assert.doesNotMatch(rule, /\bbottom: 0\b/, `${file} ${sel}: 아래에 붙지 않음`);
  }
  // 손잡이를 아래로 끌면 닫히던 처리기는 모두 뺐다
  for (const f of ['simple-bar.js', 'agent-ui.js', 'class-relay-ui.js', 'update-ui.js', 'guide-ui.js', 'feature-map-ui.js', 'outbox-runtime.js']) {
    assert.doesNotMatch(read(f), /아래로 끌면 닫|clientY - y0 > (50|80|90)|ev\.clientY - drag/, `${f}: 아래로 끌어 닫기 없음`);
  }
  assert.doesNotMatch(read('drive-backup.css'), /margin: auto 0 0/, '☁️ 드라이브 창도 휴대폰에서 가운데');
  assert.doesNotMatch(read('modules/bluetooth.js'), /margin: auto 0 0/, '📶 블루투스 창도 휴대폰에서 가운데');
  assert.doesNotMatch(read('modules/class-board.js'), /margin: auto auto 0/, '📋 수업 코드 창도 가운데');
});

const page = (body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>창 옮기기</title>
<style>body{margin:0;font:16px system-ui}dialog{width:300px;padding:0;border:0;border-radius:14px}dialog h3{margin:0;padding:14px}dialog p{margin:0;padding:0 14px 14px}</style></head>
<body><div id="app"></div><script>${RUNTIME}</script>${body}</body></html>`;

test('만든 앱: showModal 로 연 창은 가운데에 뜨고, 제목을 끌면 따라오고, 두 번 누르면·닫았다 열면 가운데로', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.setContent(page(`<dialog id="d"><form method="dialog"><h3>모둠 고르기 <button type="button" id="x">✕</button></h3><p>내용</p><button id="ok">확인</button></form></dialog>
<script>
  window.__outside = 0;
  const d = document.getElementById('d');
  d.addEventListener('click', (e) => { if (e.target === d) { window.__outside++; d.close(); } }); // 바깥을 누르면 닫기
  document.getElementById('x').onclick = () => { window.__x = (window.__x || 0) + 1; };
  d.showModal();
</script>`));
    const box = () => p.locator('#d').boundingBox();
    const b0 = await box();
    assert.ok(Math.abs(b0.x + b0.width / 2 - 400) <= 2 && Math.abs(b0.y + b0.height / 2 - 300) <= 2, '가운데');
    const h = await p.locator('#d h3').boundingBox();
    const drag = async (fx, fy, tx, ty) => { await p.mouse.move(fx, fy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 8 }); await p.mouse.up(); };
    await drag(h.x + 20, h.y + 10, h.x + 20 - 150, h.y + 10 + 100);
    let b1 = await box();
    assert.equal(Math.round(b1.x - b0.x), -150);
    assert.equal(Math.round(b1.y - b0.y), 100);
    assert.equal(await p.evaluate(() => document.getElementById('d').open), true, '끌어도 닫히지 않음');
    // 위로 한참 끌어도 제목 줄이 화면 위로 사라지지 않고, 손을 창 밖(가림막)에서 놓아도 "바깥 누름"으로 닫히지 않음
    const h1 = await p.locator('#d h3').boundingBox();
    await drag(h1.x + 20, h1.y + 10, h1.x + 20, h1.y + 10 - 900);
    b1 = await box();
    assert.ok(b1.y >= -0.5 && b1.y <= 1, `위 끝에서 멈춤 (${b1.y})`);
    assert.equal(await p.evaluate(() => window.__outside), 0, '끌고 놓은 것은 바깥 누름이 아님');
    // 제목 안의 단추는 끌지 않고 그대로 눌림
    const x = await p.locator('#x').boundingBox();
    const before = await box();
    await drag(x.x + 5, x.y + 5, x.x + 5 + 60, x.y + 5 + 60);
    const after = await box();
    assert.equal(Math.round(after.x - before.x), 0, '단추 위에서는 창이 움직이지 않음');
    await p.click('#x');
    assert.equal(await p.evaluate(() => window.__x), 1);
    // 제목을 두 번 누르면 가운데로
    await p.dblclick('#d h3', { position: { x: 20, y: 10 } });
    await p.waitForTimeout(250);
    const b2 = await box();
    assert.ok(Math.abs(b2.x - b0.x) <= 1 && Math.abs(b2.y - b0.y) <= 1, '두 번 누르면 가운데');
    // 다시 옮긴 뒤 닫고 열면 가운데에서 시작
    await drag(h.x + 20, h.y + 10, h.x + 120, h.y + 60);
    await p.keyboard.press('Escape');
    await p.evaluate(() => document.getElementById('d').showModal());
    const b3 = await box();
    assert.ok(Math.abs(b3.x - b0.x) <= 1 && Math.abs(b3.y - b0.y) <= 1, `닫았다 열면 가운데 (${Math.round(b3.x - b0.x)}, ${Math.round(b3.y - b0.y)} / ${await p.evaluate(() => document.getElementById('d').style.translate + ' open=' + document.getElementById('d').open)})`);
    // 화면이 좁아지면 옮겨 둔 창을 다시 화면 안으로
    await drag(h.x + 20, h.y + 10, h.x + 20 + 380, h.y + 10);
    await p.setViewportSize({ width: 420, height: 600 });
    await p.waitForTimeout(200);
    const b4 = await box();
    assert.ok(b4.x >= -1 && b4.x + b4.width <= 420 + 1, `좁아지면 창이 통째로 화면 안으로 (${Math.round(b4.x)} ~ ${Math.round(b4.x + b4.width)})`);
    // 아래·옆으로 세게 끌어도 창이 통째로 화면 안에 남는다 (단추가 화면 밖으로 사라지지 않게 — 초보 선생님 흐름 검증 2026-12-22)
    const h4 = await p.locator('#d h3').boundingBox();
    await drag(h4.x + 20, h4.y + 10, h4.x + 20 + 900, h4.y + 10 + 900);
    const b5 = await box();
    assert.ok(b5.x + b5.width <= 420 + 1 && b5.y + b5.height <= 600 + 1, `오른쪽 아래 끝에서 멈춤 (${Math.round(b5.x + b5.width)}, ${Math.round(b5.y + b5.height)})`);
    const h5 = await p.locator('#d h3').boundingBox();
    await drag(h5.x + 20, h5.y + 10, h5.x + 20 - 900, h5.y + 10 - 900);
    const b6 = await box();
    assert.ok(b6.x >= -1 && b6.y >= -1, `왼쪽 위 끝에서 멈춤 (${Math.round(b6.x)}, ${Math.round(b6.y)})`);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('만든 앱: 손가락으로 끌어도 옮겨지고 화면이 같이 밀리지 않는다', { skip: !chromium && '띄울 수 있는 브라우저 없음' }, async () => {
  const browser = await chromium.launch(process.env.IDE_BROWSER ? { executablePath: process.env.IDE_BROWSER } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.setContent(page(`<div style="height:3000px">긴 화면</div><dialog id="d"><h3>📋 수업 코드</h3><p>코드를 넣어 주세요</p></dialog><script>document.getElementById('d').showModal();</script>`));
    const b0 = await p.locator('#d').boundingBox();
    assert.ok(Math.abs(b0.y + b0.height / 2 - 844 / 2) <= 2, '휴대폰에서도 아래가 아니라 가운데');
    const h = await p.locator('#d h3').boundingBox();
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', h.x + 30, h.y + 10);
    // 옆으로는 창이 통째로 화면 안에 남는 만큼만 움직이므로(390px 화면에 300px 창 → 45px) 그 안에서 끈다
    for (let i = 1; i <= 6; i++) await touch('touchMove', h.x + 30 - i * 5, h.y + 10 + i * 30);
    await touch('touchEnd');
    const b1 = await p.locator('#d').boundingBox();
    assert.equal(Math.round(b1.x - b0.x), -30);
    assert.equal(Math.round(b1.y - b0.y), 180);
    assert.equal(await p.evaluate(() => scrollY), 0, '뒤 화면은 굴러가지 않음');
  } finally {
    await browser.close();
  }
});
