// 🆕 제작기 새 판(업데이트) — 윈도우에 설치한 제작기에서만 (서버 쪽: lib/updater.js)
// - 서버가 새 판을 몰래 받아 두면 아래에서 올라오는 창으로 한 번 알린다: [🔄 지금 바꾸기] [다음에 켤 때 바꾸기]
// - 창을 닫으면 위쪽 막대의 🆕 알약으로 다시 연다. ⚙ 설정의 "🆕 제작기 새 판" 단추도 같은 창을 연다 (입구는 이 둘뿐).
// - "지금 바꾸기"를 누르면 화면을 덮는 "바꾸는 중" 판을 띄우고, 새 판이 켜지면 이 화면을 저절로 다시 읽는다.
// - 웹에 올리는 판과 다른 기기에서 접속한 화면에서는 알리지 않는다 (그곳에서는 바꿀 수 없음).
import { $, api, esc, toast } from './ui-core.js';

const SEEN_KEY = 'ide-update-shown'; // 저절로 한 번 띄운 "새 판 이름:상태" (받아 둠·바꾸지 못함을 판마다 한 번씩만 저절로 띄움)
let st = null;
let root = null;
let pollTimer = null;
let typedPw = '';

const mb = (n) => `${Math.max(0, Number(n || 0) / 1048576).toFixed(0)}MB`;
const pct = (p) => (p?.total ? Math.min(100, Math.floor((p.got / p.total) * 100)) : 0);
const waiting = (s) => ['ready', 'failed'].includes(s?.phase);
const ago = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(m)) return '';
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.round(m / 60)}시간 전`;
  return new Date(iso).toLocaleDateString('ko-KR');
};
// 다른 창·시트가 떠 있으면 저절로 띄우지 않는다 (알약만 보임)
const screenBusy = () => Boolean(document.querySelector('dialog[open], .gd-root.on, .class-root.on, .more-root.on, .agent-root.on, .ds-root.on, .sk-sheet.on, .upd-cover'));

export function initUpdate() {
  if (window.__WEB_STANDALONE__) return;
  const badge = $('#quotaBadge');
  if (badge && !$('#updatePill')) {
    const b = document.createElement('button');
    b.id = 'updatePill';
    b.type = 'button';
    b.className = 'btn ghost small update-pill';
    b.hidden = true;
    b.addEventListener('click', () => openUpdate());
    badge.before(b);
  }
  refreshUpdate();
  setTimeout(refreshUpdate, 25e3); // 서버는 켜고 조금 뒤에 새 판을 찾는다
  setInterval(refreshUpdate, 10 * 60e3);
}

export async function refreshUpdate() {
  try {
    st = await api('GET', '/api/update');
  } catch {
    return;
  }
  paintPill();
  if (isOpen()) draw();
  schedulePoll();
  // 새 판을 다 받아 두었으면 한 번은 저절로 알린다
  const seen = st.next ? `${st.next.tag}:${st.phase}` : '';
  if (st.enabled && st.local && waiting(st) && st.next && localStorage.getItem(SEEN_KEY) !== seen && !isOpen() && !screenBusy()) {
    localStorage.setItem(SEEN_KEY, seen);
    openUpdate();
  }
}

function paintPill() {
  const el = $('#updatePill');
  if (!el) return;
  const show = Boolean(st?.enabled && st.local && (st.next || st.phase === 'downloading'));
  el.hidden = !show;
  if (!show) return;
  el.classList.toggle('ready', waiting(st));
  el.textContent = st.phase === 'downloading' ? `🆕 새 판 받는 중 ${pct(st.progress)}%` : waiting(st) ? '🆕 새 판으로 바꾸기' : '🆕 새 판 있음';
  el.title = '제작기 새 판 (눌러서 보기)';
}

function schedulePoll() {
  clearTimeout(pollTimer);
  // 받는 중·확인하는 중에만 자주 다시 본다
  if (st?.phase === 'downloading' || st?.checking) pollTimer = setTimeout(refreshUpdate, 1500);
}

const isOpen = () => Boolean(root?.classList.contains('on'));

function ensureSheet() {
  if (root) return root;
  root = document.createElement('div');
  root.className = 'upd-root';
  root.innerHTML = `<div class="upd-scrim"></div><div class="upd-sheet" role="dialog" aria-label="제작기 새 판">
    <div class="upd-grab"></div>
    <div class="upd-head"><b>🆕 제작기 새 판</b><button type="button" class="btn tiny ghost" data-upd="close">닫기</button></div>
    <div class="upd-body" id="updBody"></div></div>`;
  document.body.append(root);
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('input', (ev) => { if (ev.target.name === 'updPw') typedPw = ev.target.value; });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && isOpen() && !document.querySelector('dialog[open]')) closeSheet(); });
  // 손잡이를 아래로 끌면 닫힘 (휴대폰 시트처럼)
  let y0 = null;
  root.querySelector('.upd-grab').addEventListener('pointerdown', (ev) => { y0 = ev.clientY; });
  window.addEventListener('pointerup', (ev) => { if (y0 !== null && ev.clientY - y0 > 50) closeSheet(); y0 = null; });
  return root;
}

function closeSheet() {
  root?.classList.remove('on');
}

export async function openUpdate() {
  if (window.__WEB_STANDALONE__) return;
  if ($('#dlg')?.open) $('#dlg').close(); // ⚙ 설정 창에서 눌렀을 때: 창 위에 창을 겹치지 않게
  ensureSheet();
  root.classList.add('on');
  draw();
  try {
    st = await api('GET', '/api/update');
  } catch (e) {
    st = { failed: e.message };
  }
  draw();
  paintPill();
  schedulePoll();
}

function draw() {
  const box = root?.querySelector('#updBody');
  if (!box) return;
  if (!st) {
    box.innerHTML = '<p class="muted">불러오는 중…</p>';
    return;
  }
  if (st.failed) {
    box.innerHTML = `<p class="upd-err">${esc(st.failed)}</p>`;
    return;
  }
  if (!st.enabled) {
    box.innerHTML = `<p class="upd-lead">이 제작기는 새 판을 <b>저절로 받지 않는 판</b>이에요. (저장소에서 바로 켰거나, 직접 만든 설치 파일로 깔았어요.)</p>
      <p>새 판은 내려받기 페이지에서 설치 파일을 받아 다시 깔면 돼요. 만든 앱·설정은 그대로 남아요.</p>
      <div class="upd-actions"><a class="btn upd-big" href="${esc(st.page || '')}" target="_blank" rel="noopener">🌐 내려받기 페이지 열기</a></div>`;
    return;
  }
  const n = st.next;
  const out = [`<p class="upd-now">지금 쓰는 판: <b>${esc(st.currentLabel)}</b> <span class="upd-chip">${esc(st.channelName)}</span></p>`];
  if (n) {
    out.push(`<div class="upd-card"><div class="upd-new">새 판: <b>${esc(n.label)}</b></div>${n.notes?.length
      ? `<div class="upd-notes-h">바뀐 것</div><ul class="upd-notes">${n.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`);
  }
  if (st.phase === 'applying') {
    out.push('<p class="upd-lead">새 판으로 바꾸는 중이에요…</p>');
  } else if (waiting(st)) {
    if (st.phase === 'failed') out.push('<p class="upd-warn">지난번에 새 판으로 바꾸지 못했어요 (설치 창을 닫았거나 중간에 멈췄어요). 다시 해 볼까요?</p>');
    if (st.canApply) {
      out.push(`<div class="upd-actions"><button type="button" class="btn primary upd-big" data-upd="apply">🔄 지금 바꾸기 <small>(1분쯤)</small></button>
        <button type="button" class="btn upd-big" data-upd="later">${st.phase === 'failed' ? '다음에 켤 때 다시 해 보기' : '다음에 켤 때 바꾸기'}</button></div>`);
    } else {
      if (st.why) out.push(`<p class="upd-warn">${esc(st.why)}</p>`);
      out.push(`<div class="upd-actions"><button type="button" class="btn primary upd-big" data-upd="later">${st.phase === 'failed' ? '다음에 켤 때 다시 해 보기' : '다음에 켤 때 바꾸기'}</button></div>`);
    }
    out.push('<p class="upd-note">만든 앱·설정·기록은 그대로예요. 바꾸는 동안 작은 설치 창이 떴다가 저절로 닫히고, 이 화면은 저절로 다시 열려요.</p>');
  } else if (st.phase === 'downloading') {
    const p = pct(st.progress);
    out.push(`<p>새 판을 받는 중이에요… <b>${p}%</b> <span class="muted">(${mb(st.progress?.got)} / ${mb(st.progress?.total)})</span></p>
      <div class="upd-bar"><i style="width:${p}%"></i></div>
      <p class="upd-note">다 받으면 알려 드릴게요. 그동안 하던 일을 계속하세요.</p>`);
  } else if (n && n.locked && st.needPassword) {
    out.push(`<form class="upd-pw" autocomplete="off">
      <p>배포용 새 판은 <b>내려받기 페이지에서 넣었던 암호</b>가 한 번 필요해요. 이 컴퓨터에만 기억해 두고, 다음부터는 묻지 않아요.</p>
      <input type="password" name="updPw" placeholder="암호" aria-label="암호" autocapitalize="off" spellcheck="false" value="${esc(typedPw)}">
      <button type="submit" class="btn primary upd-big">⬇ 암호 넣고 새 판 받기</button>
      <p class="upd-note">암호를 모르면 <a href="${esc(st.page)}" target="_blank" rel="noopener">내려받기 페이지</a>에서 새 설치 파일을 받아 다시 깔아도 돼요. 만든 앱은 그대로 남아요.</p></form>`);
  } else if (n) {
    out.push(`<div class="upd-actions"><button type="button" class="btn primary upd-big" data-upd="download">⬇ 새 판 받기 <small>(${mb(n.size)})</small></button></div>`);
  } else if (!st.error) {
    out.push(`<p class="upd-ok">✅ ${st.checkedAt ? '지금 쓰는 판이 가장 새 판이에요.' : '아직 새 판을 확인하지 않았어요.'}</p>`);
  }
  if (st.error) out.push(`<p class="upd-err">${esc(st.error)}</p>`);
  out.push(`<div class="upd-foot">
      <button type="button" class="btn small" data-upd="check" ${st.checking ? 'disabled' : ''}>${st.checking ? '확인하는 중…' : '🔍 새 판 확인'}</button>
      <span class="muted small-note">${st.checkedAt ? `마지막 확인: ${esc(ago(st.checkedAt))}` : ''}</span>
    </div>
    <label class="upd-auto"><input type="checkbox" data-upd-auto ${st.autoUpdate ? 'checked' : ''} ${st.local ? '' : 'disabled'}> 새 판이 나오면 저절로 받아 두고, 다음에 켤 때 바꾸기</label>`);
  box.innerHTML = out.join('');
}

async function act(body) {
  try {
    st = await api('POST', '/api/update', body);
    return true;
  } catch (e) {
    toast(e.message, true);
    st = await api('GET', '/api/update').catch(() => st);
    return false;
  } finally {
    draw();
    paintPill();
    schedulePoll();
  }
}

async function onClick(ev) {
  const t = ev.target;
  if (t.closest('.upd-scrim') || t.closest('[data-upd="close"]')) return closeSheet();
  const b = t.closest('button[data-upd]');
  if (!b) return;
  const what = b.dataset.upd;
  b.disabled = true;
  if (what === 'apply') return applyNow();
  if (what === 'check') {
    st = { ...st, checking: true };
    draw();
    await act({ action: 'check' });
  } else if (what === 'download') {
    await act({ action: 'download' });
  } else if (what === 'later') {
    if (await act({ action: 'later' })) {
      closeSheet();
      toast('다음에 제작기를 켤 때 새 판으로 바뀌어요.');
    }
  }
}

async function onChange(ev) {
  if (!ev.target.matches('[data-upd-auto]')) return;
  const on = ev.target.checked;
  if (await act({ action: 'auto', on })) toast(on ? '새 판이 나오면 저절로 받아 둘게요.' : '새 판을 저절로 받지 않아요. 이 창에서 직접 확인할 수 있어요.');
}

async function onSubmit(ev) {
  ev.preventDefault();
  const pw = String(ev.target.querySelector('[name="updPw"]')?.value || '').trim();
  if (!pw) return toast('암호를 넣어 주세요.', true);
  if (await act({ action: 'download', password: pw })) typedPw = '';
}

async function applyNow() {
  const from = st?.current;
  const label = st?.next?.label || '';
  if (!(await act({ action: 'apply' }))) return;
  closeSheet();
  showCover(from, label);
}

// 바꾸는 동안 화면을 덮는 판: 서버가 꺼졌다가 새 판으로 다시 켜지면 다시 읽는다
function showCover(from, label) {
  document.querySelector('.upd-cover')?.remove();
  const c = document.createElement('div');
  c.className = 'upd-cover';
  c.innerHTML = `<div class="upd-cover-box" role="status" aria-live="polite"><div class="upd-spin"></div>
    <b>새 판${label ? `(${esc(label)})` : ''}으로 바꾸는 중이에요</b>
    <p>작은 설치 창이 떴다가 저절로 닫혀요. 다 바뀌면 이 화면이 저절로 다시 열려요. 1분쯤 걸려요.</p>
    <p class="upd-cover-msg"></p></div>`;
  document.body.append(c);
  const msg = c.querySelector('.upd-cover-msg');
  const t0 = Date.now();
  let wentDown = false;
  const tick = async () => {
    let s = null;
    try {
      const r = await fetch('/api/update', { cache: 'no-store' });
      if (r.ok) s = await r.json();
    } catch {}
    if (!s) wentDown = true;
    else if (s.current && s.current !== from) return location.reload();
    else if (wentDown) {
      c.querySelector('.upd-spin')?.remove();
      msg.innerHTML = '새 판으로 바꾸지 못하고 예전 판으로 다시 켜졌어요. <button type="button" class="btn small" data-upd-cover-close>닫기</button>';
      c.querySelector('[data-upd-cover-close]').addEventListener('click', () => { c.remove(); refreshUpdate(); });
      return;
    }
    const sec = (Date.now() - t0) / 1000;
    if (sec > 300) msg.textContent = '오래 걸리고 있어요. 바탕화면의 웹앱제작기 아이콘을 눌러 다시 켜 보세요.';
    else if (sec > 60 && !wentDown) msg.textContent = '아직 바꾸기 시작하지 않았어요. 조금만 더 기다려 주세요.';
    setTimeout(tick, 2000);
  };
  setTimeout(tick, 2500);
}
