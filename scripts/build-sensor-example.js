// 휴대폰 내장 센서 모듈 셋(📱 app.motion · 🎤 app.sound · 💡 app.light)과 📈 app.lab 을 함께 쓰는 예시 앱을 만든다.
// 진짜 휴대폰에서 https 로 열어 센서가 되는지 확인하는 데도 쓴다.
//   node scripts/build-sensor-example.js [나갈 파일]   (기본: docs/examples/phone-sensors.html)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME } from '../lib/build.js';
import { skillsRuntime, skillsCss } from '../public/skills.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = process.argv[2] || path.join(root, 'docs/examples/phone-sensors.html');
const sk = { enabled: ['phoneMotion', 'micSound', 'lightMeter', 'labGraph'] };

const CSS = `
:root { --bg: #f4f6fa; --surface: #fff; --text: #1f2933; --muted: #66707a; --border: #dde2e8; --radius: 14px; --accent: #1c7ed6; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; background: var(--bg); color: var(--text); padding-bottom: calc(72px + env(safe-area-inset-bottom)); }
header { padding: 16px 16px 4px; } header h1 { margin: 0; font-size: 1.3em; } header p { margin: 2px 0 0; color: var(--muted); font-size: .92em; }
main { max-width: 760px; margin: 0 auto; padding: 8px 12px; display: grid; gap: 12px; }
main > section { min-width: 0; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px; min-width: 0; }
.card h2 { margin: 0 0 8px; font-size: 1.08em; }
.row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
button.b { min-height: 44px; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); font: inherit; font-weight: 600; color: inherit; cursor: pointer; }
button.b.main { background: var(--accent); border-color: var(--accent); color: #fff; }
.out { margin: 8px 0 0; padding: 8px 10px; border-radius: 10px; background: var(--bg); min-height: 2.4em; }
.safe { margin: 8px 0 0; font-size: .9em; color: #c2410c; }
table { width: 100%; border-collapse: collapse; margin-top: 8px; font-variant-numeric: tabular-nums; }
th, td { border-bottom: 1px solid var(--border); padding: 6px 4px; text-align: left; }
input[type=number] { width: 6em; min-height: 40px; font: inherit; padding: 4px 8px; border: 1px solid var(--border); border-radius: 8px; }
nav.tabs { position: fixed; left: 0; right: 0; bottom: 0; display: grid; grid-template-columns: repeat(3, 1fr); background: var(--surface); border-top: 1px solid var(--border); padding-bottom: env(safe-area-inset-bottom); z-index: 5; }
nav.tabs button { min-height: 60px; border: 0; background: none; font: inherit; font-size: .9em; color: var(--muted); cursor: pointer; }
nav.tabs button[aria-selected=true] { color: var(--accent); font-weight: 700; }
nav.tabs b { display: block; font-size: 1.4em; }
[data-tab][hidden] { display: none; }
`;

const BODY = `
<header><h1>휴대폰 센서 실험실</h1><p>따로 장비 없이 휴대폰 안의 센서로 재요. 센서가 안 되는 기기는 "연습용"으로 흐름을 해 볼 수 있어요.</p></header>
<main>
  <section data-tab="motion">
    <div class="card"><h2>📱 기울기·가속도</h2><div id="motionBox"></div></div>
    <div class="card"><h2>진자 주기 재기</h2>
      <p>휴대폰을 줄(또는 휴대폰 줄 고리)에 매달아 좌우로 흔든 뒤 10초쯤 지나 눌러요.</p>
      <div class="row"><button class="b main" id="btnPeriod">⏱ 주기 구하기</button></div>
      <p class="out" id="periodOut">아직 안 쟀어요.</p></div>
    <div class="card"><h2>자유 낙하</h2>
      <p>켜 둔 채로 휴대폰을 살짝 떨어뜨리면 떨어진 시간과 높이를 알려 줘요.</p>
      <p class="safe">⚠ 꼭 푹신한 이불·쿠션 위에서, 50cm 이하로만 떨어뜨려요.</p>
      <p class="out" id="fallOut">떨어뜨리기를 기다리는 중…</p></div>
    <div class="card"><h2>가속도 그래프</h2><div id="motionChart"></div></div>
  </section>
  <section data-tab="sound" hidden>
    <div class="card"><h2>🎤 소리 크기·높이</h2><div id="soundBox"></div></div>
    <div class="card"><h2>박수 두 번 사이 시간</h2>
      <p>켜 둔 채 박수를 두 번 쳐요. 큰 소리가 난 순간을 잡아 사이 시간을 알려 줘요.</p>
      <p class="out" id="clapOut">박수를 기다리는 중…</p></div>
    <div class="card"><h2>5초 평균 소리 크기</h2>
      <div class="row"><button class="b main" id="btnNoise">🎚 5초 재기</button></div>
      <p class="out" id="noiseOut">아직 안 쟀어요.</p></div>
  </section>
  <section data-tab="light" hidden>
    <div class="card"><h2>💡 빛 세기</h2><div id="lightBox"></div></div>
    <div class="card"><h2>거리에 따른 빛의 세기</h2>
      <p>손전등에서 휴대폰까지 거리를 적고 3초 재기를 눌러요. 3번 이상 재면 그래프에 추세선이 나와요.</p>
      <div class="row"><label>거리(cm) <input type="number" id="dist" inputmode="decimal" value="20" min="1"></label><button class="b main" id="btnLight">💡 3초 재기</button></div>
      <table><thead><tr><th>거리(cm)</th><th>빛 세기</th><th>1/거리²</th></tr></thead><tbody id="lightRows"></tbody></table>
      <div id="lightChart" style="margin-top:10px"></div></div>
  </section>
</main>
<nav class="tabs" role="tablist">
  <button role="tab" data-go="motion" aria-selected="true"><b>📱</b>기울기</button>
  <button role="tab" data-go="sound" aria-selected="false"><b>🎤</b>소리</button>
  <button role="tab" data-go="light" aria-selected="false"><b>💡</b>빛</button>
</nav>`;

const APP = `
(() => {
  const app = window.__ideApp;
  const $ = (s) => document.querySelector(s);
  const sig = app.lab.sig;
  // 아래 탭: 다른 탭으로 가면 그 센서는 끈다 (배터리·권한 아끼기)
  const sensors = { motion: app.motion, sound: app.sound, light: app.light };
  document.querySelector('nav.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-go]'); if (!b) return;
    document.querySelectorAll('nav.tabs button').forEach((x) => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
    document.querySelectorAll('[data-tab]').forEach((s) => { const on = s.dataset.tab === b.dataset.go; s.hidden = !on; if (!on && sensors[s.dataset.tab].state().running) sensors[s.dataset.tab].stop(); });
    window.scrollTo(0, 0);
  });

  // 📱
  app.motion.mount('#motionBox', { startOptions: { mode: 'pendulum' } });
  const mChart = app.lab.chart('#motionChart', { x: '시간 (s)', y: '가속도 (m/s²)', height: 220, zero: false });
  let mOff = null;
  app.on('motion:status', (d) => { if (d.running && !mOff) { mChart.clear(); mOff = app.motion.pipe(mChart, { key: 'a', label: '전체 가속도' }); } if (!d.running && mOff) { mOff(); mOff = null; } });
  $('#btnPeriod').addEventListener('click', () => {
    const r = app.motion.period();
    $('#periodOut').textContent = r.ok ? '주기 ' + sig(r.period, 3) + '초 · 1초에 ' + sig(r.freq, 3) + '번 · ' + r.swings + '번 왕복을 보고 구했어요' : r.message;
  });
  app.on('motion:fall', (f) => { $('#fallOut').textContent = '떨어진 시간 ' + sig(f.duration, 3) + '초 → 높이 약 ' + sig(f.heightCm, 3) + 'cm (½ × 9.8 × 시간²)'; });

  // 🎤
  app.sound.mount('#soundBox');
  let lastClap = null;
  app.on('sound:loud', (e) => {
    if (lastClap != null && e.t - lastClap < 5) { $('#clapOut').textContent = '두 박수 사이 ' + sig(e.t - lastClap, 3) + '초'; lastClap = null; }
    else { lastClap = e.t; $('#clapOut').textContent = '첫 박수! 한 번 더 쳐 보세요…'; }
  });
  $('#btnNoise').addEventListener('click', async () => {
    if (!app.sound.state().running) { $('#noiseOut').textContent = '먼저 위에서 ▶ 켜기를 눌러 주세요.'; return; }
    const r = await app.sound.measure(5, (p) => { $('#noiseOut').textContent = '재는 중… ' + Math.ceil(p.left) + '초'; });
    $('#noiseOut').textContent = r.ok ? '평균 ' + Math.round(r.stats.db.mean) + ' dB (가장 클 때 ' + Math.round(r.stats.db.max) + ' dB) · 대략의 값이에요' : r.message;
  });

  // 💡
  app.light.mount('#lightBox');
  const rows = [];
  const lChart = app.lab.chart('#lightChart', { x: '1/거리² (1/m²)', y: '빛 세기', fit: 'linear', height: 220 });
  $('#btnLight').addEventListener('click', async () => {
    const d = parseFloat($('#dist').value);
    if (!(d > 0)) { $('#dist').focus(); return; }
    if (!app.light.state().running) { await app.light.start(); if (!app.light.state().running) return; }
    const btn = $('#btnLight'); btn.disabled = true;
    const r = await app.light.measure(3, (p) => { btn.textContent = '재는 중… ' + Math.ceil(p.left) + '초'; });
    btn.disabled = false; btn.textContent = '💡 3초 재기';
    if (!r.ok) return;
    const unit = app.light.unit() === 'lx' ? 'lx' : '상대값';
    rows.push({ d, v: r.stats.value.mean, unit });
    $('#lightRows').innerHTML = rows.map((x) => '<tr><td>' + x.d + '</td><td>' + sig(x.v, 3) + ' ' + x.unit + '</td><td>' + sig(1 / Math.pow(x.d / 100, 2), 3) + '</td></tr>').join('');
    lChart.update({ y: '빛 세기 (' + unit + ')', series: [{ label: '측정값', points: rows.map((x) => ({ x: 1 / Math.pow(x.d / 100, 2), y: x.v })) }] });
    $('#dist').value = Math.round(d + 10);
  });
})();`;

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1c7ed6"><title>휴대폰 센서 실험실</title>
<!-- 웹앱제작기 모듈: 📱 움직임(app.motion) · 🎤 소리(app.sound) · 💡 빛(app.light) · 📈 실험 그래프(app.lab). scripts/build-sensor-example.js 로 만듦 -->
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
