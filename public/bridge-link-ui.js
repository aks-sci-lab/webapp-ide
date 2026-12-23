// 🌐 웹 버전 ⚙ 설정 → 💻 내 컴퓨터 AI: 이 컴퓨터에 켠 "AI 연결"과 짝 맺기 (단계 화면 하나)
//   ① AI 연결 켜기 (처음이면 받아 설치 · 켰으면 다시 찾기)
//   ② 연결하기 → AI 연결의 허락 창(팝업)에서 주소를 보고 [허락]
//   ③ 쓸 AI 고르기 · 시험 (설치·로그인은 AI 연결 창에서)
// 허락 창이 넘겨 준 열쇠는 이 창을 거쳐 엔진(설정)으로만 가고 화면에 보이지 않는다 (POST /api/bridge-link 가 다리에 물어 확인한 뒤 저장).
// 이 컴퓨터 주소로 가는 요청은 엔진 대신 이 창이 보낸다 (public/web-edition.js) — 크롬이 "이 기기의 다른 앱 접근"을 물으면 [허용].
import { api, esc, toast } from './ui-core.js';

// 🪟 윈도우용 "AI 연결" 설치 파일: 릴리스 "ai-connect" 에 늘 같은 이름으로 다시 올림 (.github/workflows/ai-connect.yml)
export const AI_CONNECT_DOWNLOAD = 'https://github.com/aks-sci-lab/webapp-ide/releases/download/ai-connect/WebappIDE-ai-connect.exe';
// 맥·리눅스 등 Node 가 있는 컴퓨터: 웹 버전과 함께 올라가는 파일 하나 (lib/web-bundle.js)
export const AI_CONNECT_SCRIPT = './ai-connect/webapp-ide-ai-connect.mjs';
const PAIR_MSG = 'webapp-ide-bridge-pair';
const LABELS = { claude: 'Claude Code', codex: 'Codex (ChatGPT)', gemini: 'Gemini CLI' };
const COMPANY = { claude: 'Anthropic · Claude 구독', codex: 'OpenAI · ChatGPT 구독', gemini: 'Google 계정' };

const randomState = () => {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// 휴대폰·태블릿: AI 연결은 컴퓨터에서 켜는 프로그램이라 이 기기에서는 쓸 수 없다
// (그냥 찾으면 크롬이 "이 기기의 다른 앱 접근"을 괜히 묻는다) — 먼저 안내하고, 그래도 찾을 수는 있게
const ON_PHONE = typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

// box: 그릴 자리. getPreset/setPreset: 설정 창의 "쓸 AI 프로그램" 값 (저장은 설정 창의 [저장])
// onChange: 연결했거나 끊었을 때 (위 막대의 🟢/🟠 AI 표시를 바로 고치게)
export function mountBridgeLink(box, { getPreset = () => '', setPreset = () => {}, onChange = () => {} } = {}) {
  if (!box) return () => {};
  let phoneHold = ON_PHONE;
  let askUnpair = false; // [연결 끊기]를 눌러 "끊을까요?"를 묻는 중
  let st = null; // GET /api/bridge-link
  let busy = '';
  let pairing = null; // { state, win, origin, url }
  let note = null; // { t, err, ok }
  const test = {}; // cli → { t, err, ok }
  let poll = null;
  let pollUntil = 0;
  let alive = true;

  const step = (n, title, body, state = '') => `<div class="bl-step ${state}"><div class="bl-num">${state === 'done' ? '✓' : n}</div><div class="bl-body"><b>${title}</b>${body}</div></div>`;
  const msg = (m) => (m ? `<p class="bl-msg ${m.err ? 'err' : m.ok ? 'ok' : ''}">${esc(m.t)}</p>` : '');

  function pickBest() {
    if (!st?.clis) return;
    const cur = getPreset();
    const ready = st.clis.filter((c) => c.installed && c.loggedIn !== false);
    if (ready.some((c) => c.id === cur)) return;
    const best = ready[0] || st.clis.find((c) => c.installed);
    if (best) setPreset(best.id);
    else if (!['claude', 'codex', 'gemini'].includes(cur)) setPreset('claude');
  }

  function draw() {
    if (!alive || !box.isConnected) return stop();
    if (phoneHold) {
      box.innerHTML = `<div class="bl"><p class="bl-msg">📱 <b>💻 내 컴퓨터 AI</b>는 컴퓨터(윈도우·맥)에서 웹앱제작기를 열 때 쓰는 길이에요. 휴대폰·태블릿에서는 위 <b>AI 제공자</b>에서 Gemini·Claude 같은 AI 회사를 고르고 API 키를 넣어 주세요.</p>
        <div class="bl-row"><button type="button" class="btn small ghost" data-bl="phone-anyway">그래도 이 기기에서 찾기</button></div></div>`;
      return;
    }
    if (!st) { box.innerHTML = '<div class="bl"><p class="muted small-note"><span class="bridge-spin"></span>이 컴퓨터의 AI 연결을 찾는 중…</p></div>'; return; }
    const on = st.running && st.versionOk;
    const paired = on && st.paired;
    const pageUrl = `${st.url}/`;
    // ① 켜기
    let one;
    if (on) one = step(1, 'AI 연결이 켜져 있어요', '', 'done');
    else {
      const old = st.running && !st.versionOk;
      const blocked = st.code === 'bridge-blocked';
      one = step(1, old ? 'AI 연결을 새 판으로 바꿔 주세요' : st.saved ? 'AI 연결이 꺼져 있어요' : '이 컴퓨터에서 AI 연결을 켜 주세요', `
        <p class="muted small-note">${old ? '컴퓨터에 깔린 AI 연결이 예전 판이라 웹앱제작기와 이을 수 없어요. 새로 받아 설치하면 그대로 바뀌어요.'
          : st.saved ? '바탕화면이나 시작 메뉴의 <b>AI 연결 켜기</b>를 누른 뒤 [다시 찾기]를 눌러 주세요. 연결해 둔 것은 기억하고 있어요.'
          : '<b>AI 연결</b>은 이 컴퓨터에 로그인된 구독 AI(Claude Code · Codex · Gemini)를 웹앱제작기가 쓸 수 있게 이어 주는 작은 프로그램이에요. 처음 한 번 받아 설치하고, 바탕화면의 <b>AI 연결 켜기</b>로 켜요. (관리자 권한 필요 없음)'}</p>
        ${blocked ? `<p class="bl-msg err">${esc(st.error)}</p>` : ''}
        <div class="bl-row">
          ${st.saved && !old ? '' : `<a class="btn small primary" href="${AI_CONNECT_DOWNLOAD}" target="_blank" rel="noopener" data-bl="download">⬇ 윈도우용 받기</a>`}
          <button type="button" class="btn small ${st.saved && !old ? 'primary' : ''}" data-bl="find" ${busy ? 'disabled' : ''}>${busy === 'find' ? '<span class="bridge-spin"></span>찾는 중…' : '↻ 켰어요, 다시 찾기'}</button>
        </div>
        <details class="bl-more"><summary>맥 · 리눅스 (Node 가 깔린 컴퓨터)</summary>
          <p class="muted small-note"><a href="${AI_CONNECT_SCRIPT}" download="webapp-ide-ai-connect.mjs">파일 하나 받기</a> → 받은 폴더의 터미널에서 <span class="mono">node webapp-ide-ai-connect.mjs --open</span></p></details>
        <p class="muted small-note">크롬·엣지가 "이 기기의 다른 앱·서비스에 접근"을 물으면 <b>[허용]</b>을 눌러 주세요.</p>`);
    }
    // ② 연결하기
    let two;
    // 끊기는 [저장]·[취소]와 상관없이 바로 적용되므로 먼저 묻는다 (예전에는 누르자마자 끊겼다)
    if (paired && askUnpair) two = step(2, '이 웹앱제작기와 연결했어요', `<p class="bl-msg">연결을 끊을까요? 설정 창의 [저장]을 누르지 않아도 <b>바로</b> 끊겨요. 다시 쓰려면 [연결하기]와 허락 창을 한 번 더 거쳐야 해요.</p>
        <div class="bl-row"><button type="button" class="btn small" data-bl="unpair-yes" ${busy ? 'disabled' : ''}>네, 연결 끊기</button><button type="button" class="btn small ghost" data-bl="unpair-no" ${busy ? 'disabled' : ''}>그대로 두기</button></div>`, 'done');
    else if (paired) two = step(2, '이 웹앱제작기와 연결했어요', `<p class="muted small-note">${st.pairedAt ? `${esc(st.pairedAt.slice(0, 10))}에 연결 · ` : ''}<button type="button" class="linklike" data-bl="unpair">연결 끊기</button></p>`, 'done');
    else if (!on) two = step(2, '이 웹앱제작기와 연결하기', '<p class="muted small-note">AI 연결을 켜면 [연결하기]가 나와요.</p>', 'wait');
    else {
      two = step(2, '이 웹앱제작기와 연결하기', `
        <p class="muted small-note">[연결하기]를 누르면 AI 연결의 <b>허락 창</b>이 떠요. 창에 보이는 주소가 <span class="mono">${esc(location.origin)}</span> 인지 보고 <b>[허락]</b>을 눌러 주세요.</p>
        <div class="bl-row"><button type="button" class="btn small primary" data-bl="pair" ${busy ? 'disabled' : ''}>${pairing ? '🔗 허락 창 다시 열기' : '🔗 연결하기'}</button>
        ${pairing ? '<span class="muted small-note"><span class="bridge-spin"></span>허락 창에서 [허락]을 기다리는 중…</span>' : ''}</div>`, 'now');
    }
    // ③ 쓸 AI
    let three;
    if (!paired) three = step(3, '쓸 AI 고르기', '<p class="muted small-note">연결하면 이 컴퓨터에 있는 AI 가 여기에 보여요.</p>', 'wait');
    else {
      const pick = getPreset();
      const rows = (st.clis || []).map((c) => {
        const ready = c.installed && c.loggedIn !== false;
        const t = test[c.id];
        const state = !c.installed ? '설치 전' : c.loggedIn === false ? '로그인 전' : c.loggedIn ? '로그인 ✓' : '설치 ✓';
        return `<div class="bl-cli${pick === c.id ? ' picked' : ''}${ready ? '' : ' off'}" data-bl-pick="${esc(c.id)}" role="radio" aria-checked="${pick === c.id}" tabindex="0">
          <span class="cli-pick-dot" aria-hidden="true"></span>
          <span class="bl-cli-name"><b>${esc(LABELS[c.id] || c.label)}</b> <span class="muted small-note">${esc(COMPANY[c.id] || c.company || '')} · ${state}</span></span>
          ${ready ? `<button type="button" class="btn small" data-bl="test" data-cli="${esc(c.id)}" ${busy ? 'disabled' : ''}>${busy === `test:${c.id}` ? '시험 중…' : '시험'}</button>` : `<a class="btn small" href="${esc(pageUrl)}" target="_blank" rel="noopener">설치·로그인</a>`}
          ${t ? `<span class="bl-cli-msg ${t.err ? 'err' : t.ok ? 'ok' : ''}">${esc(t.t)}</span>` : ''}</div>`;
      }).join('');
      const none = !(st.clis || []).some((c) => c.installed && c.loggedIn !== false);
      three = step(3, '쓸 AI 고르기', `
        ${none ? `<p class="bl-msg">아직 쓸 수 있는 AI 가 없어요. <a href="${esc(pageUrl)}" target="_blank" rel="noopener">AI 연결 창</a>에서 쓸 AI 를 ① 설치 ② 로그인 해 주세요. 다 되면 [↻]를 눌러요.</p>` : '<p class="muted small-note">줄을 눌러 고르고 [시험]으로 확인한 뒤, 아래 [저장]을 눌러 주세요.</p>'}
        <div class="bl-clis" role="radiogroup" aria-label="쓸 AI">${rows}</div>
        <div class="bl-row"><button type="button" class="btn small ghost" data-bl="find" title="설치·로그인 다시 확인" ${busy ? 'disabled' : ''}>↻ 다시 확인</button><a class="muted small-note" href="${esc(pageUrl)}" target="_blank" rel="noopener">AI 연결 창 열기</a></div>`, 'now');
    }
    box.innerHTML = `<div class="bl">${one}${two}${three}${msg(note)}</div>`;
  }

  async function load({ login = false, quiet = false } = {}) {
    try {
      st = await api('GET', `/api/bridge-link${login ? '?login=1' : ''}`);
      if (st.paired) pickBest();
      if (!quiet) note = null;
    } catch (e) {
      st = st || { running: false, versionOk: false, paired: false, saved: false, url: 'http://127.0.0.1:47815' };
      note = { t: e.message, err: true };
    }
    draw();
    return st;
  }

  // AI 연결을 켜기를 기다리는 동안 몇 초마다 다시 찾기 (3분까지)
  function startPoll() {
    pollUntil = Date.now() + 180000;
    const tick = async () => {
      if (!alive || !box.isConnected) return stop();
      await load({ login: false, quiet: true });
      if (st?.running && st.versionOk) { if (st.paired) await load({ login: true, quiet: true }); return; }
      if (Date.now() < pollUntil) poll = setTimeout(tick, 4000);
    };
    clearTimeout(poll);
    poll = setTimeout(tick, 4000);
  }

  function openPair() {
    const state = randomState();
    const url = `${st.url}/pair?origin=${encodeURIComponent(location.origin)}&state=${state}`;
    // 허락 창이 열쇠를 이 창으로 돌려보내야 해서 opener 를 남긴다 (허락 창은 받는 곳을 이 주소로 못 박아 보냄)
    const win = window.open(url, 'webapp-ide-ai-pair', 'popup,width=540,height=780');
    pairing = { state, win, origin: new URL(st.url).origin, url };
    if (!win) note = { t: '팝업이 막혔어요. 주소창 오른쪽의 팝업 막힘 표시를 눌러 허용하거나, 아래 [허락 창 열기]를 눌러 주세요.', err: true };
    draw();
    if (!win) {
      const a = document.createElement('a');
      a.href = url; a.target = 'webapp-ide-ai-pair'; a.rel = 'opener'; a.className = 'btn small'; a.textContent = '허락 창 열기';
      box.querySelector('.bl')?.appendChild(a);
    }
  }

  async function onMessage(e) {
    const d = e.data;
    if (!pairing || d?.type !== PAIR_MSG || e.origin !== pairing.origin || d.state !== pairing.state) return;
    pairing = null;
    if (d.denied || !d.token) { note = { t: '허락 창에서 [거절]했어요. 연결하려면 다시 [연결하기]를 눌러 주세요.' }; draw(); return; }
    busy = 'pair';
    draw();
    try {
      st = await api('POST', '/api/bridge-link', { action: 'pair', token: d.token, url: st?.url });
      pickBest();
      note = { t: '✓ 연결했어요. 쓸 AI 를 고르고 [시험]을 눌러 본 뒤 [저장]을 눌러 주세요.', ok: true };
      toast('💻 내 컴퓨터 AI 와 연결했어요');
      onChange();
    } catch (err) {
      note = { t: err.message, err: true };
    }
    busy = '';
    draw();
  }
  window.addEventListener('message', onMessage);

  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-bl]');
    if (b) {
      const what = b.dataset.bl;
      if (what === 'phone-anyway') { phoneHold = false; draw(); load({ login: true }); return; }
      if (what === 'download') { note = { t: '받은 파일을 열어 설치해 주세요. 파란 창 "Windows의 PC 보호"가 뜨면 [추가 정보] → [실행]을 누르세요 (서명 없는 파일이라 뜨는 창이에요). 설치한 뒤 바탕화면의 "AI 연결 켜기"를 누르면 여기가 저절로 바뀌어요.' }; startPoll(); setTimeout(draw, 0); return; }
      if (what === 'find') { busy = 'find'; draw(); await load({ login: true }); busy = ''; draw(); if (!st.running) startPoll(); return; }
      if (what === 'pair') { openPair(); return; }
      if (what === 'unpair') { askUnpair = true; note = null; draw(); return; }
      if (what === 'unpair-no') { askUnpair = false; draw(); return; }
      if (what === 'unpair-yes') {
        busy = 'unpair';
        draw();
        try { st = await api('POST', '/api/bridge-link', { action: 'unpair' }); note = { t: '연결을 끊었어요. 다시 쓰려면 [연결하기]를 눌러 주세요.' }; } catch (err) { note = { t: err.message, err: true }; }
        busy = '';
        askUnpair = false;
        draw();
        onChange(); // 위 막대의 "🟢 💻 내 컴퓨터 AI"가 끊은 뒤에도 그대로 남던 것
        return;
      }
      if (what === 'test') {
        const id = b.dataset.cli;
        setPreset(id);
        busy = `test:${id}`;
        test[id] = { t: '물어보는 중… (10~60초)' };
        draw();
        try {
          const r = (await api('POST', '/api/bridge-link', { action: 'test', cli: id })).test;
          test[id] = r.ok ? { t: `✓ 앱을 만들 때와 같은 길로 답했어요 (${(r.ms / 1000).toFixed(1)}초): ${r.text}`, ok: true } : { t: r.error, err: true };
          if (!r.ok && ['bridge-off', 'unpaired', 'bridge-old'].includes(r.code)) await load({ quiet: true });
        } catch (err) {
          test[id] = { t: err.message, err: true };
        }
        busy = '';
        draw();
        return;
      }
    }
    const row = ev.target.closest('[data-bl-pick]');
    if (row && !ev.target.closest('a,button')) { setPreset(row.dataset.blPick); draw(); }
  });
  box.addEventListener('keydown', (ev) => {
    const row = ev.target.closest?.('[data-bl-pick]');
    if (row && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); setPreset(row.dataset.blPick); draw(); }
  });

  function stop() {
    alive = false;
    clearTimeout(poll);
    window.removeEventListener('message', onMessage);
  }

  draw();
  if (!phoneHold) load({ login: true }).then(() => { if (st && !st.running) startPoll(); });
  return stop;
}
