// 🎨 디자인 토큰(한곳에서 색·글씨·모양 관리)과 ⭐ 공통 부품(원본 한 곳 → 여러 영역·화면)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readTokens, setToken } from '../public/tokens.js';
import {
  TOKEN_DEFS, readDesign, writeDesign, applyPreset, designWarnings, tokenizeCss, countLooseColors, designPromptSection,
  hasDesignBlock, onColor, cleanValue,
} from '../public/design-tokens.js';
import {
  normalizeParts, normalizeComponents, partsHtml, skeletonPromptSection, instanceParts, componentUsages, isStale, detachParts,
} from '../public/skeleton.js';
import { DESIGN_MOODS, upsertDesignCss } from '../public/guide.js';
import { flatten } from '../public/tree.js';
import { buildPrompt } from '../lib/ai.js';
import { Project } from '../lib/project.js';
import { componentRefSection, componentSnippet } from '../lib/component-ref.js';

test('tokens: 여러 :root 가 있으면 뒤의 값이 이기고, 고칠 때도 이기는 쪽을 고친다', () => {
  let css = ':root { --primary: #111111; --bg: #ffffff; }\n.x { color: red; }\n:root { --primary: #222222; }';
  assert.equal(readTokens(css).tokens.find((t) => t.name === '--primary').light, '#222222');
  css = setToken(css, 'light', '--primary', '#333333');
  assert.match(css, /--primary: #111111/); // 앞 블록은 그대로
  assert.match(css, /:root \{ --primary: #333333; \}/); // 이기는 블록을 고침
  css = setToken(css, 'light', '--primary', '');
  assert.ok(!/--primary/.test(css), '지울 때는 모든 블록에서');
});

test('design: 처음 저장하면 🎨 블록을 맨 앞(@import 뒤)에 만들고 모든 토큰과 공통 모양을 채운다', () => {
  const before = '@import url(x.css);\n.app { padding: 4px; }\n';
  const css = writeDesign(before, { '--primary': '#E8590C', '--radius': 40, '--shadow': 'lift' });
  assert.ok(hasDesignBlock(css));
  assert.ok(css.startsWith('@import url(x.css);\n/* @design-tokens:start'), css.slice(0, 80));
  assert.ok(css.indexOf('.app { padding') > css.indexOf('@design-tokens:end'), '사용자 CSS 가 뒤에 남아 이긴다');
  const d = readDesign(css);
  assert.equal(d.values['--primary'], '#e8590c');
  assert.equal(d.values['--radius'], '28px', '범위를 넘으면 최대값');
  assert.match(d.values['--shadow'], /18px/);
  for (const t of TOKEN_DEFS) assert.ok(d.set[t.name], `${t.name} 채움`);
  assert.match(css, /--on-primary: #ffffff/);
  assert.match(css, /\.ui-btn\.primary \{[^}]*var\(--on-primary\)/);
  assert.match(css, /body \{ background: var\(--bg\)/);
  // 두 번 써도 블록은 하나
  const again = writeDesign(css, { '--primary': '#ffd43b' });
  assert.equal(again.match(/@design-tokens:start/g).length, 1);
  assert.match(again, /--on-primary: #111111/, '밝은 강조 색 위 글자는 검게');
});

test('design: 가져온 앱(flow)은 body 모양을 건드리지 않는다', () => {
  const css = writeDesign('body { background: black; }', { '--primary': '#3b5bdb' }, { flow: true });
  assert.ok(!/body \{ background: var\(--bg\)/.test(css));
  assert.match(css, /\.ui-card/);
});

test('design: 🧭 길잡이 블록이 있으면 그 값을 고친다 (길잡이를 다시 고르면 길잡이 값이 다시 이김)', () => {
  let css = upsertDesignCss('', { mood: 'calm', size: 'normal', corner: 'soft', nav: 'top' });
  css = writeDesign(css, { '--primary': '#0f9d6b', '--danger': '#c92a2a' });
  const guideBlock = css.match(/@guide-design:start[\s\S]*?@guide-design:end/)[0];
  assert.match(guideBlock, /--primary: #0f9d6b/);
  assert.match(css.match(/@design-tokens:start[\s\S]*?@design-tokens:end/)[0], /--danger: #c92a2a/);
  css = upsertDesignCss(css, { mood: 'warm', size: 'big', corner: 'round', nav: 'top' });
  assert.equal(readDesign(css).values['--primary'], DESIGN_MOODS.find((m) => m.id === 'warm').tokens['--primary']);
  assert.equal(readDesign(css).values['--danger'], '#c92a2a');
});

test('design: 분위기 묶음 · 어두울 때 값 · 이상한 값 거르기 · 대비 경고', () => {
  const night = DESIGN_MOODS.find((m) => m.id === 'night');
  let css = applyPreset('', night);
  assert.equal(readDesign(css).values['--bg'], night.tokens['--bg']);
  css = setToken(css, 'dark', '--bg', '#000000');
  const dark = readDesign(css, 'dark');
  assert.ok(dark.hasDark);
  assert.equal(dark.values['--bg'], '#000000');
  assert.equal(dark.values['--text'], night.tokens['--text'], '어두울 때 값이 없으면 밝을 때 값');
  css = writeDesign(css, { '--bg': '#111111' }, { kind: 'dark' });
  assert.equal(readDesign(css, 'dark').values['--bg'], '#111111');
  assert.equal(readDesign(css).values['--bg'], night.tokens['--bg']);
  assert.equal(cleanValue('--primary', 'red; } body { x'), null);
  assert.equal(cleanValue('--font-size', '9px'), '12px');
  assert.equal(cleanValue('--accent', '#abc'), '#abc');
  assert.equal(cleanValue('--accent', 'x;}'), null);
  assert.ok(designWarnings({ '--text': '#cccccc', '--bg': '#ffffff', '--surface': '#ffffff', '--muted': '#eeeeee', '--font-size': '12px' }).length >= 3);
  assert.deepEqual(designWarnings(readDesign(writeDesign('', {})).values), []);
  assert.equal(onColor('#3b5bdb'), '#ffffff');
});

test('design: 🧲 색 모으기 — 같은·아주 비슷한 색만, 속성에 맞는 토큰으로', () => {
  const values = readDesign(writeDesign('', { '--primary': '#3b5bdb', '--surface': '#ffffff', '--text': '#1c2333' })).values;
  const src = `.btn { background: #3B5BDB; color: #fff; border: 1px solid #3a5ada; border-radius: 10px; }
.title { color: #1c2333; }
.odd { color: #ff00ff; background: #ffffff; }
:root { --x: #3b5bdb; }`;
  const r = tokenizeCss(src, values);
  assert.match(r.css, /\.btn \{ background: var\(--primary\); color: #fff;/, '글자색 흰색은 카드 색으로 바꾸지 않는다');
  assert.match(r.css, /border: 1px solid var\(--primary\)/, '아주 비슷한 색');
  assert.match(r.css, /border-radius: var\(--radius\)/);
  assert.match(r.css, /\.title \{ color: var\(--text\)/);
  assert.match(r.css, /color: #ff00ff; background: var\(--surface\)/);
  assert.match(r.css, /--x: #3b5bdb/, ':root 안은 그대로');
  assert.equal(r.count, 5);
  assert.equal(countLooseColors(src), 6);
  // 이미 다른 분위기로 바꾼 뒤에 모아도, 창을 열 때의 색으로 만든 코드를 찾는다
  const warm = readDesign(writeDesign('', { '--primary': '#e8590c' })).values;
  assert.match(tokenizeCss('.b { background: #3b5bdb; }', warm).css, /#3b5bdb/);
  assert.match(tokenizeCss('.b { background: #3b5bdb; }', warm, { also: [values] }).css, /var\(--primary\)/);
});

test('design: 영역 AI 프롬프트에 토큰 목록·규칙이 들어간다 (정한 게 없으면 빈 절)', () => {
  assert.equal(designPromptSection('.a{color:red}'), '');
  const sec = designPromptSection(writeDesign('', { '--primary': '#e8590c' }));
  assert.match(sec, /var\(--primary\) 강조 색 = #e8590c/);
  assert.match(sec, /직접 쓰지 말고 반드시 위 var\(--이름\)/);
  assert.match(sec, /\.ui-card/);
});

test('components: 정리 — 원본 안에 공통 부품은 못 넣고, 잘못된 id·빈 원본은 버린다', () => {
  const comps = normalizeComponents([
    { id: 'cab12', name: '머리글', rev: 3, parts: [{ t: 'appbar', text: '우리 반', k: 'aaa111' }, { t: 'use', ref: 'cab12' }] },
    { id: 'bad id', parts: [{ t: 'text' }] },
    { id: 'cempty', parts: [] },
    { id: 'cab12', parts: [{ t: 'text' }] },
  ]);
  assert.equal(comps.length, 1);
  assert.deepEqual(comps[0].parts.map((p) => p.t), ['appbar']);
  assert.equal(comps[0].rev, 3);
  const parts = normalizeParts([{ t: 'use', ref: 'cab12', over: { aaa111: { text: '출결', bad: 1 }, 'x y': { text: 'z' } } }, { t: 'use', ref: '../x' }]);
  assert.equal(parts.length, 1);
  assert.deepEqual(parts[0].over, { aaa111: { text: '출결' } });
});

test('components: 원본을 고치면 모든 곳의 그림이 바뀌고, 이 곳만 바꾼 글자는 남는다', () => {
  const comps = normalizeComponents([{ id: 'chead', name: '머리글', parts: [{ t: 'appbar', text: '우리 반', items: ['메뉴'], k: 'bar001' }] }]);
  const a = normalizeParts([{ t: 'use', ref: 'chead' }]);
  const b = normalizeParts([{ t: 'use', ref: 'chead', over: { bar001: { text: '성적' } } }]);
  assert.match(partsHtml(a, { components: comps }), /우리 반/);
  assert.match(partsHtml(b, { components: comps }), /성적/);
  comps[0].parts[0].items = ['메뉴', '설정'];
  assert.match(partsHtml(a, { components: comps }), /설정/);
  assert.match(partsHtml(b, { components: comps }), /설정/);
  assert.match(partsHtml(b, { components: comps }), /성적/);
  assert.match(partsHtml(a, { components: [] }), /지운 공통 부품/);
  assert.equal(instanceParts(comps[0], { bar001: { text: '출결' } })[0].text, '출결');
  assert.equal(comps[0].parts[0].text, '우리 반', '원본은 그대로');
  const d = detachParts(comps[0], b[0]);
  assert.equal(d[0].text, '성적');
  assert.notEqual(d[0].k, 'bar001');
});

test('components: 쓰는 곳 · 반영 필요(rev) · 영역 AI 설계도', () => {
  const layout = {
    screens: [
      { id: 'today', title: '오늘', grid: { cols: 12, rows: 12 }, regions: [{ id: 'top', title: '머리', x: 0, y: 0, w: 12, h: 1, parts: [{ t: 'use', ref: 'chead', k: 'i1abc' }], cmpBuilt: { chead: 2 } }] },
      { id: 'grade', title: '성적', grid: { cols: 12, rows: 12 }, regions: [{ id: 'top2', title: '머리', x: 0, y: 0, w: 12, h: 1, parts: [{ t: 'use', ref: 'chead', k: 'i2abc' }, { t: 'list' }] }] },
    ],
    components: [{ id: 'chead', name: '머리글', rev: 2, parts: [{ t: 'appbar', text: '우리 반', items: ['메뉴'], k: 'bar001' }], note: '왼쪽에 반 이름' }],
  };
  const uses = componentUsages(flatten(layout), 'chead');
  assert.deepEqual(uses.map((u) => [u.region.id, u.screen]), [['top', 'today'], ['top2', 'grade']]);
  const c = normalizeComponents(layout.components)[0];
  assert.equal(isStale(uses[0].region, c), false);
  assert.equal(isStale(uses[1].region, c), true);
  assert.equal(isStale(uses[1].region, c, false), false, '코드가 없으면 반영할 것도 없음');
  const sec = skeletonPromptSection(layout.screens[1].regions[0], layout.components);
  assert.match(sec, /⭐ 공통 부품 "머리글" — 바깥 요소에 class="cmp-chead"/);
  assert.match(sec, /왼쪽에 반 이름/);
  assert.match(sec, /여러 영역\(화면\)이 함께 쓰는 같은 부품/);
  const prompt = buildPrompt({ layout: { ...layout, name: '앱', grid: { cols: 12, rows: 12 } }, region: layout.screens[1].regions[0], files: { html: '', css: '', js: '' }, request: '목록' });
  assert.match(prompt, /cmp-chead/);
});

test('components: 다른 영역에 이미 만든 같은 부품 코드를 참고로 붙인다 (새 모양으로 만든 곳 먼저)', async () => {
  assert.match(componentSnippet('<div><header class="cmp-chead bar"><b>우리 반</b></header><p>x</p></div>', 'chead'), /^<header class="cmp-chead bar"><b>우리 반<\/b><\/header>$/);
  assert.equal(componentSnippet('<p>x</p>', 'chead'), '');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cmp-'));
  try {
    const project = new Project(dir);
    await project.init();
    const layout = {
      name: '앱', grid: { cols: 12, rows: 12 },
      regions: [
        { id: 'old', title: '옛 머리', x: 0, y: 0, w: 6, h: 1, parts: [{ t: 'use', ref: 'chead' }], cmpBuilt: { chead: 1 } },
        { id: 'fresh', title: '새 머리', x: 6, y: 0, w: 6, h: 1, parts: [{ t: 'use', ref: 'chead' }], cmpBuilt: { chead: 2 } },
        { id: 'me', title: '나', x: 0, y: 1, w: 12, h: 5, parts: [{ t: 'use', ref: 'chead' }] },
      ],
      components: [{ id: 'chead', name: '머리글', rev: 2, parts: [{ t: 'appbar', text: '우리 반' }] }],
    };
    await project.saveLayout(layout);
    await project.writeRegion('old', { html: '<header class="cmp-chead">옛날</header>', css: '.cmp-chead { color: red; }' });
    await project.writeRegion('fresh', { html: '<div><header class="cmp-chead ui-card">새것</header></div>', css: '.cmp-chead { display: flex; }\n.other { x: y; }' });
    const sec = await componentRefSection(project, layout, 'me');
    assert.match(sec, /새 머리 영역에 만든 코드/);
    assert.match(sec, /새것/);
    assert.match(sec, /display: flex/);
    assert.ok(!/옛날/.test(sec));
    assert.ok(!/\.other/.test(sec));
    layout.regions[1].cmpBuilt = { chead: 1 };
    assert.match(await componentRefSection(project, layout, 'me'), /원본을 고치기 전 모양/);
    assert.equal(await componentRefSection(project, { ...layout, components: [] }, 'me'), '');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
