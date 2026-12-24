// 과목 모듈 여덟 개(🃏🧮🗣📝🗺🎵🎨🤖)를 한 번에 눌러 보는 예시 앱을 만든다. 진짜 휴대폰·태블릿에서 소리·녹음·펜을 확인하는 데도 쓴다.
//   node scripts/build-study-example.js [나갈 파일]   (기본: docs/examples/subject-modules.html)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsCss } from '../public/skills.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = process.argv[2] || path.join(root, 'docs/examples/subject-modules.html');
const sk = { enabled: ['studyCards', 'mathLab', 'speechPractice', 'textWork', 'socialMap', 'musicBox', 'artStudio', 'codeLab'] };
const TABS = [['kor', '📝', '국어'], ['eng', '🗣', '영어'], ['math', '🧮', '수학'], ['soc', '🗺', '사회'], ['music', '🎵', '음악'], ['art', '🎨', '미술'], ['info', '🤖', '정보'], ['cards', '🃏', '카드']];

const CSS = `
:root { --bg: #f4f6fa; --surface: #fff; --text: #1f2933; --muted: #66707a; --border: #dde2e8; --radius: 14px; --accent: #1c7ed6; --primary: #1c7ed6; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; background: var(--bg); color: var(--text); padding-bottom: calc(76px + env(safe-area-inset-bottom)); }
main { max-width: 860px; margin: 0 auto; padding: 12px; }
main > section { display: grid; gap: 12px; min-width: 0; } main > section[hidden] { display: none; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px; min-width: 0; }
nav.tabs { position: fixed; left: 0; right: 0; bottom: 0; display: grid; grid-template-columns: repeat(${TABS.length}, 1fr); background: var(--surface); border-top: 1px solid var(--border); padding-bottom: env(safe-area-inset-bottom); z-index: 5; }
nav.tabs button { min-width: 0; min-height: 60px; padding: 0; border: 0; background: none; font: inherit; font-size: .84em; color: var(--muted); cursor: pointer; }
nav.tabs button[aria-selected=true] { color: var(--accent); font-weight: 700; } nav.tabs b { display: block; font-size: 1.4em; }
`;
const BODY = `<main>${TABS.map(([id], i) => `<section data-tab="${id}"${i ? ' hidden' : ''}></section>`).join('')}</main>
<nav class="tabs" role="tablist">${TABS.map(([id, icon, name], i) => `<button role="tab" data-go="${id}" aria-selected="${!i}"><b>${icon}</b>${name}</button>`).join('')}</nav>`;

const APP = `
(() => {
  const app = window.__ideApp;
  const words = [['apple', '사과'], ['river', '강'], ['brave', '용감한'], ['borrow', '빌리다'], ['library', '도서관'], ['quiet', '조용한'], ['bridge', '다리'], ['promise', '약속']].map(([q, a]) => ({ q, a }));
  const make = {
    kor: [(c) => app.text.annotate(c, { key: 'text', title: '지문에 표시하기', text: '학교 숲을 가꾸는 일은 생각보다 많은 것을 바꾼다. 나무 그늘이 생기면 여름철 운동장이 한결 시원해진다.\\\\n또 새와 곤충이 찾아와 교실 밖에서도 배울 거리가 생긴다. 그래서 우리는 학교 숲을 함께 돌보아야 한다.' }), (c) => app.text.writer(c, { key: 'essay', title: '주장하는 글 쓰기', prompt: '학교에 꼭 있었으면 하는 공간과 그 까닭', min: 150, max: 500 })],
    eng: [(c) => app.speak.mount(c, { key: 'talk', title: '듣고 말하기', lang: 'en-US', edit: true, sentences: [['How are you today?', '오늘 기분 어때요?'], ['I went to the library yesterday.', '어제 도서관에 갔어요.'], ['Can I borrow your pencil?', '연필 좀 빌려도 될까요?'], ['It is raining outside.', '밖에 비가 와요.']].map(([text, ko]) => ({ text, ko })) })],
    math: [(c) => app.math.plot(c, { key: 'plot', functions: ['a(x-p)^2+q', '2x+1'], sliders: { a: { min: -3, max: 3, step: 0.1, value: 1 }, p: { min: -5, max: 5, step: 0.5, value: 1 }, q: { min: -5, max: 5, step: 0.5, value: -2 } } }), (c) => app.math.stats(c, { key: 'stats', title: '제기차기 기록 (예시 자료)', unit: '회', groups: [{ label: '1반', values: [3, 5, 6, 7, 7, 8, 9, 11, 12, 18] }, { label: '2반', values: [2, 4, 4, 5, 6, 8, 8, 9, 10, 11] }] }), (c) => app.math.chance(c, { key: 'dice', kind: 'dice2' })],
    soc: [(c) => app.geo.map(c, { key: 'map', title: '예시 자료 (꾸며 낸 점수)', unit: '점', data: { 서울: 90, 부산: 70, 대구: 60, 인천: 65, 대전: 50, 울산: 40, 세종: 20, 경기: 95, 강원: 30, 충북: 35, 충남: 45, 전북: 42, 전남광주: 48, 경북: 55, 경남: 68, 제주: 25 } }), (c) => app.geo.timeline(c, { key: 'line', title: '우리 역사 연표', events: [['1392', '조선 건국', '이성계가 새 나라를 세웠어요'], ['1443', '훈민정음 창제', '세종이 새 글자를 만들었어요'], ['1592', '임진왜란 시작'], ['1919.3.1', '3·1 운동'], ['1945.8.15', '광복']] })],
    music: [(c) => app.music.keys(c, { key: 'keys', title: '건반' }), (c) => app.music.rhythm(c, { key: 'rhythm', title: '리듬 만들기', preset: 'gutgeori' }), (c) => app.music.metronome(c, { key: 'metro', title: '메트로놈' })],
    art: [(c) => app.art.draw(c, { key: 'draw', title: '그림판' }), (c) => app.art.color(c, { key: 'color', title: '색 찾기' }), (c) => app.art.gallery(c, { key: 'wall' })],
    info: [(c) => app.code.robot(c, { key: 'robot', title: '로봇 길 찾기' }), (c) => app.code.sort(c, { key: 'sort' }), (c) => app.code.binary(c, { key: 'binary' })],
    cards: [(c) => app.cards.mount(c, { key: 'words', title: '영어 낱말', front: '영어', back: '뜻', edit: true, cards: words })],
  };
  function open(id) {
    document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.go === id)));
    document.querySelectorAll('[data-tab]').forEach((s) => { s.hidden = s.dataset.tab !== id; if (!s.hidden && !s.children.length) make[id].forEach((f) => { const c = document.createElement('div'); c.className = 'card'; s.append(c); f(c); }); });
    window.scrollTo(0, 0);
  }
  document.querySelector('nav.tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-go]'); if (b) open(b.dataset.go); });
  open('kor');
})();
`.replace(/\\\\n/g, '\\n');

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1c7ed6"><title>과목 모듈 써 보기</title>
<!-- 웹앱제작기 과목 모듈 여덟 개. scripts/build-study-example.js 로 만듦 -->
<style>${skillsCss(sk)}</style><style>${CSS}</style></head>
<body>${BODY}
<script>${RUNTIME}</script>
<script>${skillsRuntime(sk)}</script>
<script>${APP}</script>
<script>__ideApp.__markReady();</script>
</body></html>`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('만듦:', out, `${Math.round(html.length / 1024)}KB`);
