// 📱 AI 설정을 QR 로 다른 기기에 옮기기 (웹 버전) — ⚙ 설정 맨 위 [📱 휴대폰으로 보내기] [📷 컴퓨터에서 받기]
// 보내기(컴퓨터): 설정 창을 먼저 저장하고 → 엔진이 잠근 묶음과 열쇠를 줌(/api/settings/transfer) → ① 열쇠 QR(웹 주소) → [다음] → ② 설정 QR.
//   QR 은 5분 뒤 지우고, 창을 닫으면 열쇠도 잊습니다.
// 받기(휴대폰): ① 을 카메라 앱으로 찍어 제작기가 열리거나(주소 #ai-receive= → public/web-edition.js 가 떼어 둠),
//   ⚙ 설정 → 📷 에서 제작기 안 카메라로 ①·② 를 비춥니다 (어느 쪽을 먼저 찍어도 됨)
//   → 엔진이 풀어서 무엇이 들어오는지 보여 줌(/api/settings/receive) → [네, 넣기] 뒤에만 저장.
// 화면은 가운데 창 하나 안에서 차례로 바뀝니다 (컴퓨터·휴대폰 모두). 제목 줄은 <header> 라서 팝업 공통 도구가 끌어 옮기게 해 줍니다.
// 잠그고 푸는 규칙은 public/ai-transfer.js
import { api, esc, toast } from './ui-core.js';
import { qr } from './share-ui.js';
import { RECEIVE_STASH, parseScanned, receiveUrl, validTransferKey } from './ai-transfer.js';

const SEND_TITLE = '📱 휴대폰으로 AI 설정 보내기';
const RECV_TITLE = '📷 컴퓨터에서 AI 설정 받기';
const STASH_MS = 10 * 60 * 1000; // ① 로 연 탭이 열쇠를 들고 있는 시간
const SCAN_MS = 150; // 카메라 화면을 읽는 간격
const JSQR_URL = new URL('./vendor/jsqr/jsqr.js', import.meta.url).href; // 사파리처럼 QR 읽개가 없는 브라우저용 (lib/web-bundle.js 가 넣음)

const fmtLeft = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const frame = (inner, bottom) => `<div class="ait-body">${inner}<div class="ait-bottom">${bottom}</div></div>`;
const btn = (what, label, cls = '') => `<button type="button" class="btn ${cls}" data-ait="${what}">${label}</button>`;
const itemLine = (i) => `<li><b>${esc(i.label)}</b>${i.main ? ' <span class="ait-main">주로 쓸 AI</span>' : ''}<br><span class="muted">${[i.key && `열쇠 ${esc(i.key)}`, i.model && `모델 ${esc(i.model)}`, i.url && `AI 주소 ${esc(i.url)}`].filter(Boolean).join(' · ')}</span></li>`;
const extrasLine = (sum) => (sum?.extras?.length ? `<p class="muted small-note">함께 옮기는 것: ${sum.extras.map(esc).join(', ')}</p>` : '');

// 창 = 제목 줄(<header>: 끌어 옮기는 손잡이 · ✕) + 안쪽. 단계가 바뀌면 안쪽만 다시 그려서 옮긴 자리가 그대로입니다.
function sheet(id, onClick, onClose) {
  const d = document.createElement('dialog');
  d.className = 'ait-sheet';
  d.id = id;
  d.setAttribute('aria-labelledby', `${id}Title`);
  d.innerHTML = `<header class="ait-head"><b class="ait-title" id="${id}Title"></b><button type="button" class="ait-x" data-ait="close" aria-label="닫기" title="닫기">✕</button></header><div class="ait-in"></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', (ev) => {
    if (ev.target === d) { onClick('close'); return; } // 바깥(어두운 곳)을 누르면 닫기 (열쇠도 바로 잊음)
    const b = ev.target.closest('button[data-ait]');
    if (b && !b.disabled) onClick(b.dataset.ait, b);
  });
  d.addEventListener('close', onClose);
  return d;
}
function paint(d, title, inner, bottom) {
  d.querySelector('.ait-title').textContent = title;
  d.querySelector('.ait-in').innerHTML = frame(inner, bottom);
}
function wipe(d) {
  d.querySelector('.ait-title').textContent = '';
  d.querySelector('.ait-in').innerHTML = '';
}

// ───────────── ⚙ 설정 안의 한 줄 ─────────────
// saved(): 설정 창을 저장하면 true 로 풀리는 약속 (editor.js 가 줌). onApplied(r): 받은 설정을 넣은 뒤 (위쪽 AI 표시 고치기)
export function mountAiTransfer(box, { saved = null, onApplied = null } = {}) {
  if (!box) return;
  box.className = 'ait-row';
  box.innerHTML = `<div class="ait-row-text">📲 <b>다른 기기와 AI 설정 주고받기</b> <span class="muted">API 키를 다시 넣지 않고 QR 로 옮겨요 (서버를 거치지 않아요)</span></div>
    <div class="ait-row-btns">
      <button type="button" class="btn small" data-ait-row="send">📱 휴대폰으로 보내기</button>
      <button type="button" class="btn small" data-ait-row="receive">📷 컴퓨터에서 받기</button>
    </div>`;
  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button[data-ait-row]');
    if (!b || b.disabled) return;
    const form = box.closest('form');
    if (b.dataset.aitRow === 'receive') {
      box.closest('dialog')?.close(); // 설정 창은 저장하지 않고 닫습니다 (이 창의 예전 값이 받은 설정을 덮지 않게)
      openAiReceive({ onApplied });
      return;
    }
    // 보내기: 이 창에서 바꾼 것을 먼저 저장하고(저장한 설정을 보냄) 엽니다
    if (form && !form.checkValidity()) { form.reportValidity(); return; }
    b.disabled = true;
    b.textContent = '저장하는 중…';
    const done = saved ? saved() : Promise.resolve(true);
    const ok = form?.querySelector('#dlgOk');
    if (form && ok) form.requestSubmit(ok);
    if (await done) openAiSend();
  });
}

// ───────────── 보내기 (컴퓨터) ─────────────
let sendDlg = null;
let send = null; // { key, packToken, expiresAt, summary, step, tick }

export async function openAiSend() {
  if (!sendDlg) sendDlg = sheet('aiSendSheet', onSendClick, endSend);
  clearInterval(send?.tick);
  send = null;
  paint(sendDlg, SEND_TITLE, '<p class="ait-status">AI 설정을 잠그는 중…</p>', btn('close', '닫기'));
  if (!sendDlg.open) sendDlg.showModal();
  try {
    const r = await api('POST', '/api/settings/transfer', {});
    if (!sendDlg.open) return; // 그사이 닫음
    send = { ...r, step: 1, tick: setInterval(onSendTick, 1000) };
    renderSend();
  } catch (e) {
    if (!sendDlg.open) return;
    paint(sendDlg, SEND_TITLE, `<p class="ait-status err">${esc(e.message)}</p>`,
      `${btn('close', '닫기')}${e.code === 'nothing' ? btn('settings', '⚙ 설정 열기', 'primary') : btn('restart', '다시 해 보기', 'primary')}`);
  }
}

function renderSend() {
  if (!send) return;
  const left = `<p class="ait-timer">⏱ <span data-left>${fmtLeft(send.expiresAt - Date.now())}</span> 뒤에 QR 을 지워요${send.step === 2 ? ' · 휴대폰에 "넣을까요?"가 뜨면 [네, 넣기]를 누르세요' : ''}</p>`;
  const warn = '<p class="ait-warn">⚠ 이 QR 에는 <b>AI 열쇠</b>가 들어 있어요. 사진을 찍거나 다른 사람에게 보여 주지 마세요. 화면이 <b>전자칠판·TV</b>에 함께 비치고 있으면 먼저 꺼 주세요.</p>';
  if (send.step === 1) {
    const url = receiveUrl(new URL('./', location.href).href, send.key);
    paint(sendDlg, SEND_TITLE, `${warn}
      <ol class="ait-steps"><li class="on">① 열쇠 QR</li><li>② 설정 QR</li></ol>
      <figure class="ait-qr" data-qr="1">${qr().svg(url, { ecc: 'M', margin: 4 })}</figure>
      <p class="ait-say"><b>① 휴대폰 카메라로 이 QR 을 찍어</b> 웹앱제작기를 열어 주세요. 휴대폰에 "② QR 을 비춰 주세요"가 뜨면 아래 <b>[다음 ▶]</b>을 눌러요.</p>
      <p class="muted small-note">휴대폰에서 웹앱제작기를 이미 열어 두었거나 홈 화면에 추가해 쓰고 있으면, 그 화면의 ⚙ 설정 → 📷 컴퓨터에서 받기로 이 QR 을 비춰도 돼요.</p>
      <div class="ait-what"><b>보낼 것</b><ul class="ait-sum">${send.summary.items.map(itemLine).join('')}</ul>${extrasLine(send.summary)}</div>
      ${left}`, `${btn('close', '닫기')}${btn('next', '다음 ▶', 'primary')}`);
  } else {
    paint(sendDlg, SEND_TITLE, `${warn}
      <ol class="ait-steps"><li class="done">① 열쇠 QR ✓</li><li class="on">② 설정 QR</li></ol>
      <figure class="ait-qr big" data-qr="2">${qr().svg(send.packToken, { ecc: send.packToken.length > 420 ? 'L' : 'M', margin: 4 })}</figure>
      <p class="ait-say"><b>② 휴대폰의 웹앱제작기 화면에 뜬 카메라로</b> 이 QR 을 비춰 주세요. (휴대폰 카메라 앱으로 찍으면 열리지 않아요)</p>
      ${left}`, `${btn('back', '◀ ① 다시 보기')}${btn('close', '다 넣었어요 · 닫기', 'primary')}`);
  }
}

function onSendTick() {
  if (!send) return;
  const ms = send.expiresAt - Date.now();
  if (ms > 0) {
    const el = sendDlg.querySelector('[data-left]');
    if (el) el.textContent = fmtLeft(ms);
    return;
  }
  // 시간이 지나면 QR 과 열쇠를 지운다
  clearInterval(send.tick);
  send = null;
  paint(sendDlg, SEND_TITLE, '<p class="ait-status">⏱ 시간이 지나서 QR 을 지웠어요. 휴대폰이 아직 받지 못했다면 처음부터 다시 해 주세요.</p>',
    `${btn('close', '닫기')}${btn('restart', '처음부터 다시', 'primary')}`);
}

function onSendClick(what) {
  if (what === 'close') { sendDlg.close(); endSend(); } // 닫자마자 QR 을 지운다 (close 알림은 조금 늦게 옴)
  else if (what === 'next' && send) { send.step = 2; renderSend(); }
  else if (what === 'back' && send) { send.step = 1; renderSend(); }
  else if (what === 'restart') openAiSend();
  else if (what === 'settings') { sendDlg.close(); document.querySelector('#btnSettings')?.click(); }
}

function endSend() {
  clearInterval(send?.tick);
  send = null; // 열쇠·잠긴 글을 잊는다
  if (sendDlg) wipe(sendDlg);
}

// ───────────── 받기 (휴대폰) ─────────────
let recvDlg = null;
let recv = null; // { key, token, phase: scan|confirm|done, stream, detect, timer, busy, tried, summary, result, onApplied, camErr }

// public/web-edition.js 가 주소에서 떼어 둔 ① 의 열쇠 (10분 안의 것만)
function stashedKey() {
  let it = window.__aiReceiveKey || null;
  if (!it) {
    try { it = JSON.parse(sessionStorage.getItem(RECEIVE_STASH) || 'null'); } catch { it = null; }
  }
  if (it && validTransferKey(it.key) && Date.now() - Number(it.at) < STASH_MS) return it.key;
  dropStash();
  return '';
}
function dropStash() {
  window.__aiReceiveKey = null;
  try { sessionStorage.removeItem(RECEIVE_STASH); } catch { /* 저장 공간을 못 씀 */ }
}

// 편집기가 켜진 뒤 한 번: ① 로 열었으면 받기 창을 바로 엽니다
export function resumeAiReceive(opts = {}) {
  if (stashedKey()) openAiReceive(opts);
}

export function openAiReceive({ onApplied = null } = {}) {
  if (!recvDlg) recvDlg = sheet('aiRecvSheet', onRecvClick, endRecv);
  stopCamera();
  recv = { key: stashedKey(), token: '', phase: 'scan', stream: null, detect: null, timer: 0, busy: false, tried: '', summary: null, result: null, onApplied, camErr: '' };
  renderRecv();
  if (!recvDlg.open) recvDlg.showModal();
  startCamera();
}

function setNote(text, kind = '') {
  const el = recvDlg?.querySelector('[data-note]');
  if (!el) return;
  el.className = `ait-status ${kind}`;
  el.textContent = text;
}

function renderRecv() {
  if (!recv) return;
  if (recv.phase === 'scan') {
    paint(recvDlg, RECV_TITLE, `<p class="ait-lead" data-lead></p>
      <div class="ait-chips" data-chips></div>
      <div class="ait-cam"><video playsinline muted autoplay></video><span class="ait-aim" aria-hidden="true"></span></div>
      <p class="ait-status" data-note aria-live="polite"></p>`, `${btn('cam', '📷 카메라 다시 켜기')}${btn('close', '닫기')}`);
    updateScan();
  } else if (recv.phase === 'confirm') {
    paint(recvDlg, RECV_TITLE, `<p class="ait-lead">이 휴대폰에 넣을 AI 설정이에요. 맞는지 보고 <b>[네, 넣기]</b>를 눌러 주세요.</p>
      <ul class="ait-sum">${recv.summary.items.map(itemLine).join('')}</ul>
      ${extrasLine(recv.summary)}
      <p class="muted small-note">이 휴대폰에 이미 넣어 둔 같은 회사의 열쇠는 새것으로 바뀌어요. 내가 만든 QR 이 아니면 넣지 마세요.</p>
      <p class="ait-status" data-note aria-live="polite"></p>`, `${btn('no', '하지 않기')}${btn('apply', '네, 넣기', 'primary')}`);
  } else {
    const r = recv.result || {};
    const main = recv.summary?.items.find((i) => i.provider === r.provider) || recv.summary?.items[0];
    paint(recvDlg, '✅ 넣었어요', `<p class="ait-lead">${r.ready ? `이제 이 휴대폰에서도 AI(${esc(main?.label || '')})를 쓸 수 있어요.` : `열쇠는 넣었지만 아직 쓸 모델을 고르지 않았어요. ⚙ 설정에서 ${esc(main?.label || 'AI')} 의 [모델 불러오기]를 눌러 골라 주세요.`}</p>
      <p class="muted small-note">컴퓨터 화면의 QR 창은 [다 넣었어요 · 닫기]로 닫아 주세요. 열쇠는 이 휴대폰 브라우저의 저장 공간에만 있어요.</p>`, btn('close', '닫기', 'primary'));
  }
}

function updateScan() {
  if (!recv || recv.phase !== 'scan' || !recvDlg) return;
  const lead = recvDlg.querySelector('[data-lead]');
  if (lead) {
    lead.innerHTML = recv.key && !recv.token
      ? '① 열쇠 QR 을 받았어요. 이제 컴퓨터 화면에서 <b>[다음 ▶]</b>을 누르고, 나오는 <b>② QR</b> 을 아래 카메라로 비춰 주세요.'
      : '컴퓨터의 웹앱제작기에서 <b>⚙ 설정 → 📱 휴대폰으로 보내기</b>를 누르면 QR 이 떠요. 그 QR 을 아래 카메라로 비춰 주세요.';
  }
  const chips = recvDlg.querySelector('[data-chips]');
  if (chips) chips.innerHTML = `<span class="${recv.key ? 'ok' : ''}">${recv.key ? '✓' : '○'} ① 열쇠 QR</span><span class="${recv.token ? 'ok' : ''}">${recv.token ? '✓' : '○'} ② 설정 QR</span>`;
  const again = recvDlg.querySelector('[data-ait="cam"]');
  if (again) again.hidden = !recv.camErr;
}

function camErrorText(e) {
  const n = e?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError') return '카메라를 쓰도록 허락해 주세요. 주소창의 자물쇠(사파리는 aA)를 눌러 카메라를 [허용]으로 바꾼 뒤 [📷 카메라 다시 켜기]를 눌러 주세요.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return '이 기기에서 카메라를 찾지 못했어요.';
  if (n === 'NotReadableError') return '다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 [📷 카메라 다시 켜기]를 눌러 주세요.';
  return `카메라를 켜지 못했어요${n ? ` (${n})` : ''}. [📷 카메라 다시 켜기]를 눌러 주세요.`;
}

// QR 읽개: 크롬(안드로이드)은 브라우저에 든 것, 사파리 등은 jsQR (처음 한 번 불러옴)
let jsqr = null;
async function makeDetector() {
  if (typeof window.BarcodeDetector === 'function') {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) {
        const d = new window.BarcodeDetector({ formats: ['qr_code'] });
        return async (video) => (await d.detect(video)).map((c) => c.rawValue);
      }
    } catch { /* 아래 jsQR 로 */ }
  }
  jsqr ||= (await import(JSQR_URL)).default;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w0 = video.videoWidth;
    const h0 = video.videoHeight;
    if (!w0 || !h0) return [];
    const scale = Math.min(1, 800 / Math.max(w0, h0));
    const w = Math.round(w0 * scale);
    const h = Math.round(h0 * scale);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const code = jsqr(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
    return code?.data ? [code.data] : [];
  };
}

async function startCamera() {
  if (!recv || recv.phase !== 'scan' || recv.stream) return;
  const me = recv;
  me.camErr = '';
  updateScan();
  setNote('카메라를 켜는 중…');
  if (!navigator.mediaDevices?.getUserMedia) {
    me.camErr = 'none';
    setNote('이 브라우저에서는 카메라를 쓸 수 없어요. 휴대폰의 크롬·사파리에서 열어 주세요 (카카오톡 안에서 열렸다면 ⋯ → 다른 브라우저로 열기).', 'err');
    updateScan();
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    if (recv !== me) return;
    me.camErr = e?.name || 'error';
    setNote(camErrorText(e), 'err');
    updateScan();
    return;
  }
  if (recv !== me || me.phase !== 'scan') { stream.getTracks().forEach((t) => t.stop()); return; } // 그사이 닫음
  me.stream = stream;
  const video = recvDlg.querySelector('video');
  video.srcObject = stream;
  try { await video.play(); } catch { /* 자동 재생이 막혀도 화면 읽기는 됨 */ }
  try {
    me.detect = await makeDetector();
  } catch {
    stopCamera();
    me.camErr = 'reader';
    setNote('QR 을 읽는 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 [📷 카메라 다시 켜기]를 눌러 주세요.', 'err');
    updateScan();
    return;
  }
  if (recv !== me) return;
  setNote(me.key ? '② QR 을 비춰 주세요…' : 'QR 을 비춰 주세요…');
  scanLoop(me);
}

function scanLoop(me) {
  if (recv !== me || me.phase !== 'scan' || !me.stream) return;
  me.timer = setTimeout(async () => {
    try {
      const video = recvDlg.querySelector('video');
      if (video && video.readyState >= 2) onTexts(await me.detect(video));
    } catch { /* 한 장 못 읽어도 다음 장 */ }
    scanLoop(me);
  }, SCAN_MS);
}

function onTexts(texts) {
  if (!recv || recv.phase !== 'scan') return;
  let changed = false;
  for (const text of texts || []) {
    const it = parseScanned(text);
    if (!it) {
      if (!recv.busy) setNote('웹앱제작기의 AI 설정 QR 이 아니에요. 컴퓨터 화면에 뜬 QR 을 비춰 주세요.', 'err');
      continue;
    }
    if (it.kind === 'key' && it.key !== recv.key) { recv.key = it.key; changed = true; }
    if (it.kind === 'sealed' && it.token !== recv.token) { recv.token = it.token; changed = true; }
  }
  if (changed) {
    try { navigator.vibrate?.(30); } catch { /* 진동 없음 */ }
    updateScan();
    if (recv.key && !recv.token) setNote('② QR 을 비춰 주세요…');
    else if (recv.token && !recv.key) setNote('② 설정 QR 을 읽었어요. 이제 컴퓨터 화면의 [◀ ① 다시 보기]를 눌러 ① QR 도 비춰 주세요.');
  }
  if (recv.key && recv.token && !recv.busy && recv.tried !== `${recv.key}|${recv.token}`) tryOpen();
}

// 두 QR 이 모이면 엔진에 풀어 보게 합니다 (아직 넣지 않고 무엇이 들어오는지만)
async function tryOpen() {
  const me = recv;
  me.busy = true;
  me.tried = `${me.key}|${me.token}`;
  setNote('받은 QR 을 푸는 중…');
  try {
    const r = await api('POST', '/api/settings/receive', { key: me.key, packToken: me.token });
    if (recv !== me) return;
    me.summary = r.summary;
    me.phase = 'confirm';
    stopCamera();
    renderRecv();
  } catch (e) {
    if (recv !== me) return;
    // 짝이 안 맞거나 오래된 것: 둘 다 버리고 다시 (카메라는 계속 읽음)
    if (['mismatch', 'expired', 'version'].includes(e.code)) { me.key = ''; me.token = ''; dropStash(); }
    else if (e.code === 'format') me.token = '';
    setNote(e.message, 'err');
    updateScan();
  } finally {
    me.busy = false;
  }
}

async function applyNow(b) {
  const me = recv;
  b.disabled = true;
  setNote('넣는 중…');
  try {
    const r = await api('POST', '/api/settings/receive', { key: me.key, packToken: me.token, apply: true });
    if (recv !== me) return;
    me.key = '';
    me.token = '';
    dropStash();
    me.result = r;
    me.phase = 'done';
    renderRecv();
    toast('📱 AI 설정을 이 기기에 넣었어요');
    me.onApplied?.(r);
  } catch (e) {
    if (recv !== me) return;
    b.disabled = false;
    setNote(e.message, 'err');
  }
}

function onRecvClick(what, b) {
  if (what === 'close' || what === 'no') { recvDlg.close(); endRecv(); }
  else if (what === 'apply') applyNow(b);
  else if (what === 'cam') startCamera();
}

function stopCamera() {
  if (!recv) return;
  clearTimeout(recv.timer);
  recv.stream?.getTracks().forEach((t) => t.stop());
  recv.stream = null;
}

function endRecv() {
  stopCamera();
  recv = null; // 열쇠·잠긴 글을 잊는다
  dropStash();
  if (recvDlg) wipe(recvDlg);
}
