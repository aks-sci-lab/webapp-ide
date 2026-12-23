// 📲 나눠 주기: 만든 앱을 https 주소에 올리고 큰 QR 로 보여 준다 (서버 쪽: lib/share.js)
// (창 제목은 "나눠 주기" — 혼자 쓰는 앱·동료 선생님에게 주는 앱도 여기로 오므로 "학생에게"를 뺐다)
// 한 팝업 안에서 차례로: 방법 고르기 → (처음 한 번) 열쇠 넣기 → 무엇이 어디로 가는지 확인 → 올리기 → 큰 QR
import { $, api, esc, toast, dialog } from './ui-core.js';
import { QR_RUNTIME } from './skills-more.js';
import { mountSheetsNote } from './sheets-link-ui.js';

const STANDALONE = () => Boolean(window.__WEB_STANDALONE__);

// 앱용 QR 그리개(skills-more.js)를 제작기 안에서도 그대로 쓴다
let qrLib = null;
export function qr() {
  if (qrLib) return qrLib;
  const holder = {};
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', QR_RUNTIME)({ __ideApp: holder }, document);
  qrLib = holder.qr;
  return qrLib;
}

const PROVIDERS = {
  netlify: {
    icon: '🌐', name: 'Netlify', badge: '추천',
    line: '무료 · 구글 계정으로 가입 · 열쇠는 처음 한 번만',
    tokenUrl: 'https://app.netlify.com/user/applications#personal-access-tokens',
    steps: [
      '아래 <b>열쇠 만들러 가기</b>를 누르면 Netlify 가 열려요. 처음이면 <b>Sign up → Google</b> 로 가입해요 (무료).',
      '<b>New access token</b> 을 누르고 이름에 <code>웹앱제작기</code>, 기간은 가장 길게 골라요.',
      '<b>Generate token</b> 뒤에 나온 긴 글자를 복사해 아래 칸에 붙여 넣어요.',
    ],
    where: (slug) => `https://${slug}-?????.netlify.app`,
  },
  github: {
    icon: '🐙', name: 'GitHub Pages', badge: '',
    line: 'GitHub 계정이 있으면 · 공개 저장소 class-apps 에 모아 둬요',
    tokenUrl: 'https://github.com/settings/tokens/new?scopes=public_repo&description=%EC%9B%B9%EC%95%B1%EC%A0%9C%EC%9E%91%EA%B8%B0',
    steps: [
      '아래 <b>열쇠 만들러 가기</b>를 누르면 GitHub 열쇠 만들기 화면이 열려요 (권한 <code>public_repo</code> 가 미리 골라져 있어요).',
      '<b>Expiration</b> 을 길게 고르고 맨 아래 <b>Generate token</b> 을 눌러요.',
      '<code>ghp_</code> 로 시작하는 글자를 복사해 아래 칸에 붙여 넣어요.',
    ],
    where: (slug) => `https://(내 계정).github.io/class-apps/${slug}/`,
  },
};

const sizeText = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

let st = null; // { info, share }

export function initShare() {
  $('#btnShare')?.addEventListener('click', () => openShare());
}

export async function openShare(view) {
  const pending = dialog('📲 나눠 주기 (주소 · QR)', '<div id="shareBox" class="share-box"><p class="muted">불러오는 중…</p></div>', '닫기');
  const dlg = $('#dlg');
  dlg.classList.add('share-dlg');
  pending.then(() => dlg.classList.remove('share-dlg'));
  try {
    st = STANDALONE() ? { info: { tokens: {}, accounts: {}, share: readLocalShare(), slug: 'app' } } : { info: await api('GET', '/api/share') };
  } catch (e) {
    return render(`<p class="err">${esc(e.message)}</p>`);
  }
  if (view) return view();
  return st.info.share?.url ? showResult(st.info.share) : showChoose();
}

function render(html) {
  const box = $('#shareBox');
  if (box) box.innerHTML = html;
  return box;
}

const WHY = `<p class="share-why">📷 카메라·센서·블루투스는 <b>https 주소</b>에서만 켜져요. 파일을 보내 휴대폰에서 열면 이 기능이 막혀요.
  그래서 앱을 인터넷 주소에 올리고, 학생은 QR 을 찍어 바로 열게 해요.</p>`;

// 앱이 쓰는 것에 맞춘 첫 설명 (서버 /api/share 의 uses). 교실 모드 시트·내보내기 창과 같은 말을 한다:
// 카메라·센서·블루투스 → 주소(https), 선생님 컴퓨터(교실 모드)와 주고받기 → 파일 그대로가 가장 쉽고 주소로 열면 "주변 기기 연결" 허락이 필요, USB 선 → 컴퓨터에서만
// (교실 모드 창·만든 앱의 코드 창과 같은 말: 예전에는 창마다 "안 돼요 / 막힐 수 있어요 / 허용하면 돼요"로 달랐다 — 2026-12-23 수업 현장 검증)
export const LAN_ALLOW = '브라우저가 <b>"주변 기기(로컬 네트워크)에 연결"</b>을 물을 때 <b>허용</b>을 눌러야 이어져요. 묻지 않는 기기(아이폰·아이패드 등)에서는 막혀요';
// 받침에 따라 은/는 ("AI 질문는"처럼 틀리지 않게. 한글로 끝나지 않으면 '는')
const topic = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '은' : '는'; };

export function shareWhy(u) {
  if (!u) return WHY;
  const out = [];
  const sense = [u.camera && '카메라', u.sensor && '휴대폰 센서', u.bluetooth && '블루투스'].filter(Boolean).join('·');
  if (u.https) out.push(`📷 이 앱이 쓰는 <b>${sense}</b>${topic(sense)} 휴대폰·태블릿에서 <b>https 주소</b>로 열어야 켜져요. 파일을 보내 휴대폰에서 열면 막혀요. 그래서 인터넷 주소에 올리고, 학생은 QR 을 찍어 바로 열게 해요.`);
  else out.push('이 앱은 카메라·센서를 쓰지 않아서 <b>📦 내보낸 파일 하나</b>를 메신저·USB 로 보내도 휴대폰·노트북에서 그대로 열려요. 주소와 QR 로 주는 것이 편하면 여기서 올리세요.');
  if (u.ai || u.board) {
    const what = [u.board && '칠판에 결과 모으기', u.ai && 'AI 질문'].filter(Boolean).join('·');
    out.push(`🧑‍🏫 <b>선생님 컴퓨터(교실 모드)</b>와 주고받는 ${what}${topic(what)} https 주소로 올린 앱에서는 ${LAN_ALLOW}. 같은 교실 Wi-Fi 에서 쓰면 <b>📦 내보낸 파일을 그대로</b> 나눠 주는 것이 가장 쉬워요.`);
    if (u.https) out.push('이 앱은 두 가지를 함께 써요. 휴대폰의 카메라·센서가 꼭 필요하면 <b>주소로 올리고</b>, 학생이 처음 열 때 "주변 기기 연결"을 허용하게 하세요(안드로이드·크롬북·윈도우의 크롬·엣지). 아이폰·아이패드는 주소로 열면 측정은 되지만 선생님 컴퓨터와는 이어지지 않아요. 노트북·크롬북만 쓰면 📦 파일로 주면 둘 다 돼요.');
  }
  if (u.serial) out.push('🔌 <b>USB 선(시리얼)</b> 연결은 컴퓨터(윈도우·크롬북·맥)의 크롬·엣지에서만 돼요. 휴대폰·태블릿은 주소로 올려도 안 돼요 — 노트북이면 📦 내보낸 파일을 그대로 줘도 돼요.');
  return `<div class="share-why">${out.map((t) => `<p>${t}</p>`).join('')}</div>`;
}

// 💾 내보내기 창 맨 위 "학생 휴대폰에 나눠 주기" 카드의 한두 줄 (shareWhy 의 짧은 판).
// 예전에는 앱과 상관없이 늘 "카메라·센서·블루투스…아이폰에서는 연결되지 않아요"를 보여 줘, 그런 것을 안 쓰는 앱에서도 겁을 줬다 (2026-12-15 MCP 전체 검사)
export function shareLine(u) {
  if (!u) return '';
  const sense = [u.camera && '카메라', u.sensor && '휴대폰 센서', u.bluetooth && '블루투스'].filter(Boolean).join('·');
  const out = [];
  if (u.https) {
    out.push(`이 앱이 쓰는 <b>${sense}</b>${topic(sense)} 휴대폰에서 <b>https 주소</b>로 열어야 켜져요. 여기서 주소와 QR 을 만들어요. 노트북·컴퓨터(크롬·엣지)는 아래 파일 하나로도 됩니다.`);
    if (u.bluetooth) out.push('블루투스 장치는 아이폰·아이패드에서는 어떤 방법으로도 연결되지 않아요(안드로이드·윈도우·크롬북·맥의 크롬·엣지만).');
  } else {
    out.push('이 앱은 카메라·센서를 쓰지 않아 아래 <b>파일 하나</b>를 메신저·USB 로 보내도 휴대폰·노트북에서 열려요. 주소와 QR 로 주는 것이 편하면 여기서 올려요.');
  }
  if (u.ai || u.board) out.push('🧑‍🏫 교실 모드로 선생님 컴퓨터와 주고받는 앱을 주소로 올리면, 학생 기기에서 "주변 기기(로컬 네트워크)에 연결"을 허용해야 이어져요(아이폰·아이패드는 막혀요). 같은 교실 Wi-Fi 에서는 파일을 그대로 나눠 주는 것이 가장 쉬워요.');
  if (u.serial) out.push('🔌 USB 선(시리얼) 연결은 컴퓨터의 크롬·엣지에서만 돼요.');
  return out.join('<br>');
}

function showChoose() {
  const { tokens = {}, accounts = {}, slug = 'app' } = st.info;
  const card = (id) => {
    const p = PROVIDERS[id];
    const ready = tokens[id];
    return `<button type="button" class="share-card${p.badge ? ' best' : ''}" data-share-pick="${id}">
      <span class="share-card-ic">${p.icon}</span>
      <span class="share-card-tx"><b>${p.name}</b>${p.badge ? ` <span class="share-badge">${p.badge}</span>` : ''}<br>
        <span class="muted">${p.line}</span><br>
        <span class="share-state ${ready ? 'ok' : ''}">${ready ? `✓ 연결됨${accounts[id] ? ` (${esc(accounts[id])})` : ''} · 누르면 바로 올려요` : '열쇠 넣기가 처음 한 번 필요해요'}</span></span>
    </button>`;
  };
  render(`${shareWhy(st.info.uses)}
    <div class="share-cards">
      ${STANDALONE() ? '' : card('netlify')}
      ${STANDALONE() ? '' : card('github')}
      <button type="button" class="share-card" data-share-pick="drop">
        <span class="share-card-ic">🤚</span>
        <span class="share-card-tx"><b>계정 없이 끌어 놓기</b><br><span class="muted">파일을 받아 Netlify Drop 에 끌어 놓아요 · 가입 안 하면 1시간 뒤 사라져요</span></span>
      </button>
      <button type="button" class="share-card" data-share-pick="manual">
        <span class="share-card-ic">🔗</span>
        <span class="share-card-tx"><b>이미 주소가 있어요</b><br><span class="muted">https 주소를 붙여 넣으면 QR 만 만들어요</span></span>
      </button>
    </div>
    <details class="share-more"><summary>이 컴퓨터에서 바로 열면 안 되나요?</summary>
      <p class="muted">같은 와이파이로 이 컴퓨터 주소를 열면 https 가 아니라서 카메라가 안 켜져요. 스스로 만든 https 인증서를 쓰면 학생 휴대폰마다
      "안전하지 않음" 경고가 뜨고, 학교 와이파이는 기기끼리 연결을 막는 경우가 많아 넣지 않았어요.</p></details>
    <p class="muted small-note">주소: <span class="mono">${esc((PROVIDERS.netlify.where)(slug))}</span> 처럼 앱 이름으로 만들어져요.</p>`);
  $('#shareBox').querySelectorAll('[data-share-pick]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.sharePick;
    if (id === 'drop') return showDrop();
    if (id === 'manual') return showManual();
    return tokens[id] ? showConfirm(id) : showToken(id);
  }));
}

function showToken(id) {
  const p = PROVIDERS[id];
  render(`<p><b>${p.icon} ${p.name} 열쇠 넣기</b> <span class="muted">· 처음 한 번만 하면 돼요</span></p>
    <ol class="share-steps">${p.steps.map((s) => `<li>${s}</li>`).join('')}</ol>
    <div class="share-row"><a class="btn primary" href="${p.tokenUrl}" target="_blank" rel="noopener">🔑 열쇠 만들러 가기</a></div>
    <label>복사한 열쇠 붙여 넣기
      <input type="password" id="shareToken" autocomplete="off" spellcheck="false" placeholder="${id === 'github' ? 'ghp_…' : 'nfp_…'}">
    </label>
    <p class="muted small-note">열쇠는 이 컴퓨터 설정 파일에만 저장되고, 만든 앱에는 들어가지 않아요. 이 창에서 언제든 바꾸거나 지울 수 있어요.</p>
    <div class="share-row">
      <button type="button" class="btn ghost" data-share-back>← 다른 방법</button>
      ${st.info.tokens?.[id] ? '<button type="button" class="btn ghost" id="shareTokenDrop">넣어 둔 열쇠 지우기</button>' : ''}
      <button type="button" class="btn primary" id="shareTokenOk">확인하고 다음</button>
    </div>
    <p id="shareMsg" class="small-note"></p>`);
  bindBack();
  // 넣어 둔 열쇠 지우기: 이 컴퓨터 설정에서만 지운다 (이미 올린 앱 주소는 그대로 열림)
  $('#shareTokenDrop')?.addEventListener('click', async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      await api('POST', '/api/share/token', { provider: id, token: '' });
      st.info.tokens[id] = false;
      st.info.accounts[id] = '';
      toast(`${p.name} 열쇠를 이 컴퓨터에서 지웠어요`);
      showChoose();
    } catch (e) {
      $('#shareMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`;
      ev.currentTarget.disabled = false;
    }
  });
  const go = async () => {
    const token = $('#shareToken').value.trim();
    if (!token) return $('#shareToken').focus();
    const b = $('#shareTokenOk');
    b.disabled = true;
    b.textContent = '확인하는 중…';
    try {
      const r = await api('POST', '/api/share/token', { provider: id, token });
      st.info.tokens[id] = true;
      st.info.accounts[id] = r.account;
      toast(`${p.name} 연결됨: ${r.account}`);
      showConfirm(id);
    } catch (e) {
      $('#shareMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`;
      b.disabled = false;
      b.textContent = '확인하고 다음';
    }
  };
  $('#shareTokenOk').addEventListener('click', go);
  $('#shareToken').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
  $('#shareToken').focus();
}

async function showConfirm(id) {
  const p = PROVIDERS[id];
  const prev = st.info.share?.provider === id ? st.info.share : null;
  render(`<p class="muted">올릴 파일을 만들고 비밀 열쇠가 들어 있는지 살펴보는 중…</p>`);
  let prep;
  try {
    prep = await api('POST', '/api/share/prepare');
  } catch (e) {
    return render(`<p class="err">${esc(e.message)}</p><div class="share-row"><button type="button" class="btn ghost" data-share-back>← 돌아가기</button></div>`), bindBack();
  }
  const blocked = prep.blockers?.length > 0;
  render(`<p><b>바깥 서비스에 올려도 될까요?</b></p>
    <ul class="share-facts">
      <li>📄 <b>올라가는 것</b>: 앱 파일 1개 (${sizeText(prep.bytes)}${prep.offline ? ', 그림·글꼴 포함' : ''})</li>
      <li>🌐 <b>올라가는 곳</b>: ${p.name}${st.info.accounts?.[id] ? ` (${esc(st.info.accounts[id])})` : ''} — ${prev ? `지금 주소 그대로 <span class="mono">${esc(prev.url)}</span>` : `새 주소 <span class="mono">${esc(p.where(st.info.slug))}</span>`}</li>
      <li>🔒 <b>올라가지 않는 것</b>: 학생 이름·측정 기록. 기록은 학생 휴대폰 안에만 남아요.</li>
      <li>👀 <b>볼 수 있는 사람</b>: 주소를 아는 누구나 앱을 열 수 있어요 (기록은 못 봐요).</li>
    </ul>
    ${(prep.warnings || []).map((w) => `<p class="share-warn">⚠ ${esc(w)}</p>`).join('')}
    <div id="shareSheetsNote" hidden></div>
    ${blocked ? `<div class="share-block">⛔ <b>올릴 수 없어요</b>: ${prep.blockers.map((b) => esc(b.title) + (b.where ? ` <span class="muted">(${esc(b.where)})</span>` : '')).join('<br>')}
      <br><span class="muted">주소에 올리면 주소를 아는 누구나 앱 속 글을 볼 수 있어서, 열쇠·비밀번호가 적힌 앱은 올리지 않아요. 아래 단추로 어디에 적혀 있는지 보고, 지운 뒤 다시 해 주세요.</span>
      <br><button type="button" class="btn small" data-share-security>🛡 어디에 있는지 보기</button></div>` : ''}
    <div class="share-row">
      <button type="button" class="btn ghost" data-share-back>← 다른 방법</button>
      <button type="button" class="btn ghost" id="shareRekey" title="열쇠가 바뀌었거나 기간이 끝났을 때 새 열쇠를 넣어요">🔑 열쇠 바꾸기</button>
      <button type="button" class="btn primary" id="shareGo" ${blocked ? 'disabled' : ''}>📤 ${prev ? '같은 주소에 다시 올리기' : '올리고 QR 만들기'}</button>
    </div>
    <p id="shareMsg" class="small-note"></p>`);
  bindBack();
  $('#shareRekey')?.addEventListener('click', () => showToken(id));
  // 🟩 구글 시트로 모으는 앱인데 주소가 없으면 올리기 전에 여기서 넣는다. 넣으면 다시 살펴본다(올라갈 파일·알림이 바뀌므로)
  if (!STANDALONE()) mountSheetsNote($('#shareSheetsNote'), { onSaved: () => showConfirm(id) }).catch(() => {});
  // 🛡 보안 점검은 이미 있는 입구(#btnSecurity)를 그대로 누른다 — 쉬운 모드에서는 그 단추가 보이지 않아 "🛠 도구 →" 안내가 통하지 않았다
  $('[data-share-security]')?.addEventListener('click', () => { $('#dlg').classList.remove('share-dlg'); $('#btnSecurity')?.click(); });
  $('#shareGo')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    b.textContent = id === 'github' ? '⏳ 올리는 중… (처음엔 1~2분)' : '⏳ 올리는 중…';
    $('#shareMsg').textContent = '';
    try {
      const r = await api('POST', '/api/share/publish', { provider: id, confirm: true });
      st.info.share = r;
      toast(`올렸어요: ${r.url}`);
      showResult(r);
    } catch (e) {
      $('#shareMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`;
      b.disabled = false;
      b.textContent = '📤 다시 해 보기';
    }
  });
}

function showDrop() {
  render(`<p><b>🤚 계정 없이 끌어 놓기</b></p>
    <ol class="share-steps">
      <li>${STANDALONE() ? '위쪽 <b>📦 내보내기</b>로 HTML 파일을 받아요 (이름을 <code>index.html</code> 로 바꿔 폴더에 넣어요).' : '<a class="btn small primary" href="/api/share/zip" download>⬇ 올릴 파일 받기 (zip)</a>'}</li>
      <li><a class="btn small" href="https://app.netlify.com/drop" target="_blank" rel="noopener">🌐 Netlify Drop 열기</a> 화면에 받은 파일을 끌어 놓아요.</li>
      <li>나온 <code>https://…netlify.app</code> 주소를 복사해 아래에 붙여 넣으면 QR 이 나와요.</li>
    </ol>
    <p class="share-warn">⚠ 가입하지 않으면 <b>1시간 뒤 사라져요</b>. 수업에 계속 쓰려면 Netlify 화면의 <b>Claim</b> 으로 가입해 두거나, 앞 화면의 Netlify 열쇠 방법을 쓰세요.</p>
    ${manualField()}`);
  bindBack();
  bindManual();
}

function manualField() {
  return `<label>https 주소 붙여 넣기<input type="url" id="shareUrl" placeholder="https://…" spellcheck="false"></label>
    <div class="share-row">
      <button type="button" class="btn ghost" data-share-back>← 다른 방법</button>
      <button type="button" class="btn primary" id="shareUrlOk">🔳 QR 만들기</button>
    </div>
    <p id="shareMsg" class="small-note"></p>`;
}

function showManual() {
  render(`<p><b>🔗 이미 주소가 있어요</b></p>
    <p class="muted">학교 홈페이지, Netlify, GitHub Pages 처럼 이 앱을 올려 둔 https 주소를 넣어 주세요.</p>${manualField()}`);
  bindBack();
  bindManual();
}

function bindManual() {
  const go = async () => {
    const url = $('#shareUrl').value.trim();
    try {
      let info;
      if (STANDALONE()) {
        if (!/^https:\/\//i.test(url)) throw new Error('https:// 로 시작하는 주소여야 카메라·센서가 켜져요');
        info = { provider: 'manual', url: new URL(url).href, publishedAt: new Date().toISOString() };
        try { localStorage.setItem('ide-share', JSON.stringify(info)); } catch {}
      } else {
        info = await api('POST', '/api/share/manual', { url });
      }
      st.info.share = info;
      showResult(info);
    } catch (e) {
      $('#shareMsg').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    }
  };
  $('#shareUrlOk').addEventListener('click', go);
  $('#shareUrl').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
}

function readLocalShare() {
  try { return JSON.parse(localStorage.getItem('ide-share') || 'null'); } catch { return null; }
}

function bindBack() {
  $('#shareBox').querySelectorAll('[data-share-back]').forEach((b) => b.addEventListener('click', () => showChoose()));
}

function qrSvg(url, size) {
  try {
    return qr().svg(url, { size, ecc: 'M', margin: 4 });
  } catch (e) {
    return `<p class="err">${esc(e.message)}</p>`;
  }
}

function showResult(info) {
  const p = PROVIDERS[info.provider];
  const when = info.publishedAt ? new Date(info.publishedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  render(`<div class="share-result">
      <div class="share-qr" id="shareQr" title="누르면 크게 띄워요">${qrSvg(info.url, 320)}</div>
      <div class="share-side">
        <p class="share-url mono" id="shareUrlText">${esc(info.url)}</p>
        <p class="muted small-note">${p ? `${p.icon} ${p.name}` : '🔗 직접 넣은 주소'}${when ? ` · ${when}` : ''}${info.count > 1 ? ` · ${info.count}번째로 올림` : ''}</p>
        ${info.ready === false ? '<p class="share-warn">⏳ 주소를 처음 여는 중이에요. 1~2분 뒤에 열려요.</p>' : ''}
        <div class="share-btns">
          <button type="button" class="btn primary" id="shareBig">🖥 크게 띄우기</button>
          <button type="button" class="btn" id="shareCopy">📋 주소 복사</button>
          <button type="button" class="btn" id="shareSavePng">⬇ QR 그림 저장</button>
          <a class="btn" href="${esc(info.url)}" target="_blank" rel="noopener">🌐 열어 보기</a>
          ${p ? `<button type="button" class="btn" id="shareAgain" title="고친 내용을 같은 주소에 다시 올려요">🔄 고친 내용 다시 올리기</button>` : ''}
          <button type="button" class="btn ghost" data-share-back>다른 방법으로</button>
        </div>
        <p class="muted small-note">학생 기록은 각자 휴대폰에만 저장돼요. <b>같은 주소</b>에 다시 올리면 학생 기록이 그대로 이어지고, 주소가 바뀌면 처음부터예요.</p>
      </div>
    </div>`);
  bindBack();
  $('#shareBig').addEventListener('click', () => showBig(info));
  $('#shareQr').addEventListener('click', () => showBig(info));
  $('#shareCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(info.url); toast('주소를 복사했어요'); } catch {
      const r = document.createRange(); r.selectNodeContents($('#shareUrlText')); getSelection().removeAllRanges(); getSelection().addRange(r);
      toast('주소를 골라 두었어요. Ctrl+C 로 복사하세요');
    }
  });
  $('#shareSavePng').addEventListener('click', () => qr().download(info.url, `${info.slug || 'app'}-QR.png`, { size: 900, ecc: 'M' }));
  $('#shareAgain')?.addEventListener('click', () => showConfirm(info.provider));
}

// 수업 화면(프로젝터)용: 화면 가득 QR + 주소. 아무 곳이나 누르거나 Esc 로 닫는다
function showBig(info) {
  const d = document.createElement('dialog');
  d.className = 'share-big';
  d.innerHTML = `<div class="share-big-in">
    <p class="share-big-title">${esc(info.appName || document.querySelector('#appName')?.value || '')}</p>
    <div class="share-big-qr">${qrSvg(info.url, 900)}</div>
    <p class="share-big-url mono">${esc(info.url.replace(/^https:\/\//, ''))}</p>
    <p class="share-big-hint">휴대폰 카메라로 찍어서 열어요 · 아무 곳이나 누르면 닫혀요</p></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
