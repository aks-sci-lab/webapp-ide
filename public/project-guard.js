// 🪟 창 지킴이: 창(탭)이 여러 개일 때 다른 프로젝트에 덮어쓰지 않게 막는다 (서버·브라우저가 함께 씀)
//
// 제작기 서버는 "지금 열린 프로젝트" 를 하나만 안다. 창 두 개로 서로 다른 프로젝트를 보고 있으면
// 먼저 열어 둔 창의 저장이 나중에 연 프로젝트로 들어가서 화면 배치가 통째로 바뀌고 칸이 휴지통으로 갔다.
// 그래서 창은 자기가 보고 있는 프로젝트 이름을 요청마다 함께 보내고(X-IDE-Project),
// 서버는 그 이름이 지금 열린 프로젝트와 다르면 아무것도 하지 않고 돌려보낸다(409 project-changed).
// 창은 그때 팝업 하나로 어느 프로젝트로 계속할지 묻는다.

export const PROJECT_HEADER = 'x-ide-project';
// 서버가 "바로 이 요청이 프로젝트를 바꿨다" 고 알려 주는 표시 (만들기·열기·이름 바꾸기·복제·가져오기·열린 프로젝트 지우기)
export const PROJECT_SWITCHED = 'x-ide-project-switched';
export const PROJECT_CHANGED = 'project-changed';
// ⏹ 멈춤 이름표: 멈춤 단추가 닿는 요청에 화면이 붙여 보내고, 멈춤을 누르면 그 이름표를 /api/stop 으로 알린다.
// 서버는 연결이 끊긴 것만으로는 AI 작업을 그만두지 않는다 (와이파이가 잠깐 끊기거나 휴대폰이 화면을 재워도 만든 것을 잃지 않게).
// 사람이 멈춤을 눌렀을 때만 그만둔다.
export const STOP_HEADER = 'x-ide-stop';
export const STOP_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
// 이름표 만들기: 다른 기기에서 http 로 연 화면에는 crypto.randomUUID 가 없어서 getRandomValues 로 만든다
export const newStopId = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

// 프로젝트 이름에는 한글·빈칸이 들어갈 수 있어서 머리글에는 % 로 바꿔 싣는다
export const encodeProjectName = (name) => encodeURIComponent(String(name || ''));
export function decodeProjectName(raw) {
  try {
    return decodeURIComponent(String(raw || ''));
  } catch {
    return '';
  }
}

// 창이 어느 프로젝트를 보고 있든 받아야 하는 요청: 지금 열린 프로젝트를 읽지도 고치지도 않는 일
//   목록 보기 · 프로젝트 열기(고르는 일 자체) · 새 프로젝트 만들기 · HTML 가져오기(새 프로젝트) · 화면 오류 기록 · 멈춤 알리기
const FREE_ROUTES = [
  ['GET', /^\/api\/projects\/?$/],
  ['POST', /^\/api\/projects\/?$/],
  ['POST', /^\/api\/projects\/open\/?$/],
  ['POST', /^\/api\/import\/?$/],
  // 📦 앱을 파일로 저장·불러오기: 이름을 콕 집어 읽거나 새 앱을 만든다 (lib/backup.js)
  ['GET', /^\/api\/projects\/[^/]+\/backup\/?$/],
  ['GET', /^\/api\/backup\/?$/],
  ['POST', /^\/api\/projects\/restore\/?$/],
  // 🗑 지운 앱 보기·되살리기: 열린 앱은 그대로 두고 지운 앱 폴더만 제자리로 옮긴다
  ['GET', /^\/api\/projects\/trash\/?$/],
  ['POST', /^\/api\/projects\/trash\/restore\/?$/],
  ['POST', /^\/api\/log\/?$/],
  ['POST', /^\/api\/stop\/?$/],
  // 🆕 제작기 새 판은 열린 프로젝트와 상관없다 (lib/updater.js)
  ['GET', /^\/api\/update\/?$/],
  ['POST', /^\/api\/update\/?$/],
  // 🌐 웹 버전의 💻 내 컴퓨터 AI 짝 맺기도 (lib/bridge-client.js)
  ['GET', /^\/api\/bridge-link\/?$/],
  ['POST', /^\/api\/bridge-link\/?$/],
  // 📱 AI 설정을 QR 로 다른 기기에 보내기·받기 (public/ai-transfer.js)
  ['POST', /^\/api\/settings\/transfer\/?$/],
  ['POST', /^\/api\/settings\/receive\/?$/],
];

// 서버용: 이 요청을 돌려보내야 하면 { yours, current }, 받아도 되면 null.
// 이름을 보내지 않은 요청(예전 화면·명령줄 도구·시험)은 예전처럼 그대로 받는다.
export function projectMismatch({ header, current, method, path }) {
  const yours = decodeProjectName(header);
  if (!yours || !current || yours === current) return null;
  const m = String(method || 'GET').toUpperCase();
  if (FREE_ROUTES.some(([fm, re]) => fm === m && re.test(String(path || '')))) return null;
  return { yours, current };
}

// 브라우저용: fetch 를 감싸서 ① 이 창이 보는 프로젝트를 첫 응답에서 배우고 ② /api 요청마다 그 이름을 싣고
// ③ 서버가 "다른 프로젝트가 열려 있다" 고 돌려보내면 한 번 묻고, 고른 대로 다시 보내거나 새로 고친다.
// ④ 멈춤 신호(signal)가 붙은 요청에는 멈춤 이름표를 싣고, 그 신호가 꺼지면(멈춤 단추) 서버에 한 번 알린다.
//   ask({ mine, current }) → 'reopen'(이 창의 프로젝트를 다시 열고 계속) | 그 밖(지금 열린 프로젝트 보기)
export function createProjectGuard({ fetch: rawFetch, ask, reload, origin = '', newId = newStopId }) {
  let mine = null; // 이 창이 보고 있는 프로젝트 이름 (아직 모르면 null)
  let asking = null; // 팝업은 한 번에 하나만
  const stopIds = new WeakMap(); // 멈춤 신호 → 이름표 (신호 하나에 이름표 하나: 한 번 멈추면 그 신호로 보낸 요청이 모두 멈춘다)

  // 이 신호의 이름표. 처음 볼 때 "꺼지면 서버에 알리기" 를 한 번 걸어 둔다.
  // 창을 닫거나 연결이 끊기는 것은 신호가 꺼지는 일이 아니라서 알리지 않는다 → 서버는 하던 일을 끝내고 저장한다
  const stopIdOf = (signal) => {
    if (!signal || typeof signal.addEventListener !== 'function' || signal.aborted) return '';
    let id = stopIds.get(signal);
    if (!id) {
      id = newId();
      stopIds.set(signal, id);
      signal.addEventListener('abort', () => {
        Promise.resolve()
          .then(() => rawFetch('/api/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }), keepalive: true }))
          .catch(() => {}); // 알리지 못해도 화면은 이미 멈췄다 (서버는 하던 일을 끝낸다)
      }, { once: true });
    }
    return id;
  };

  const pathOf = (input) => {
    const s = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
    const rel = s.startsWith('/') ? s : origin && s.startsWith(`${origin}/`) ? s.slice(origin.length) : '';
    return rel.split(/[?#]/)[0];
  };

  async function guarded(input, init) {
    const p = pathOf(input);
    if (!p.startsWith('/api/')) return rawFetch(input, init);
    const send = () => {
      const stopId = stopIdOf(init?.signal);
      if (!mine && !stopId) return rawFetch(input, init);
      const headers = new Headers(init?.headers || {});
      if (mine) headers.set(PROJECT_HEADER, encodeProjectName(mine));
      if (stopId) headers.set(STOP_HEADER, stopId);
      return rawFetch(input, { ...init, headers });
    };
    const res = await send();
    if (res.status === 409 && mine) {
      const info = await res.clone().json().catch(() => null);
      if (info?.code === PROJECT_CHANGED) {
        // 창을 닫거나 프로젝트를 바꾸면서 보낸 마지막 저장: 물어볼 사람이 없다. 다른 프로젝트에 들어가지 않은 것으로 충분
        if (init?.keepalive) return res;
        // 이 창이 방금 직접 그 프로젝트로 옮겼다: 옮기기 전에 떠난 요청이 늦게 닿은 것이라 물을 것이 없다
        if (info.current === mine) return res;
        asking ||= Promise.resolve(ask({ mine, current: info.current, mineTitle: String(info.yoursTitle || ''), currentTitle: String(info.currentTitle || '') })).finally(() => { asking = null; });
        if ((await asking) === 'reopen') {
          const back = await rawFetch('/api/projects/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: mine }) }).catch(() => null);
          if (back?.ok) return send(); // 이 창의 프로젝트를 다시 열었으니 하던 일을 한 번 더 보낸다
        }
        reload();
        return new Promise(() => {}); // 새로 고쳐질 때까지 기다린다 (화면에 오류를 띄우지 않게)
      }
    }
    const now = decodeProjectName(res.headers.get(PROJECT_HEADER));
    // 처음 한 번 배우고, 그 뒤에는 서버가 "이 요청이 프로젝트를 바꿨다" 고 알려 줄 때만 바꾼다.
    // (바꾼 뒤의 다음 단계에서 오류가 나도 프로젝트는 이미 바뀌었으므로 성공·실패와 상관없이 따라간다)
    if (now && ((mine === null && res.ok) || res.headers.get(PROJECT_SWITCHED))) mine = now;
    return res;
  }

  return { fetch: guarded, get project() { return mine; } };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 팝업에 보일 두 이름: 앱 제목이 있으면 제목을 쓴다 (폴더 이름 "my-app" 은 선생님이 지은 이름이 아니라서 무슨 앱인지 알 수 없었다).
// 두 앱의 제목이 같으면(복사본) 폴더 이름을 붙여 가른다
export function guardNames({ mine, current, mineTitle, currentTitle }) {
  const a = String(mineTitle || '').trim() || String(mine || '');
  const b = String(currentTitle || '').trim() || String(current || '');
  return a === b && mine !== current ? { mine: `${a} (${mine})`, current: `${b} (${current})` } : { mine: a, current: b };
}

// 어느 프로젝트로 계속할지 고르는 팝업. 다른 대화상자가 열려 있어도 그 내용을 지우지 않게 따로 작은 창을 띄운다
function askWhichProject(names) {
  const { mine, current } = guardNames(names);
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'tch-pin';
    d.innerHTML = `<form method="dialog">
      <h3>🪟 다른 창이나 다른 기기에서 다른 프로젝트를 열었어요</h3>
      <p>지금 열려 있는 프로젝트는 <b>${esc(current)}</b> 예요. 이 창에 보이는 <b>${esc(mine)}</b> 의 일은 두 프로젝트가 섞이지 않게 잠시 멈춰 두었어요.</p>
      <p class="tch-pin-note">제작기는 한 번에 프로젝트 하나만 열 수 있어요. 어느 쪽으로 계속할지 골라 주세요.</p>
      <menu style="flex-wrap:wrap"><button value="reload">${esc(current)} 보러 가기</button><button value="reopen" class="primary">${esc(mine)} 다시 열고 계속하기</button></menu></form>`;
    document.body.appendChild(d);
    d.addEventListener('cancel', (ev) => ev.preventDefault()); // Esc 로 닫히면 고르지 않은 채 남으므로 막는다
    d.addEventListener('close', () => { const v = d.returnValue; d.remove(); resolve(v === 'reopen' ? 'reopen' : 'reload'); });
    d.showModal();
  });
}

// 편집기 화면에서 한 번 부른다. 웹판(public/web-edition.js)은 한 번에 한 탭에서만 열리지만,
// ⏹ 멈춤 이름표를 엔진(server.js)까지 보내야 하므로 똑같이 감싼다
export function installProjectGuard() {
  if (typeof window === 'undefined') return null;
  if (window.__ideProjectGuard) return window.__ideProjectGuard;
  const guard = createProjectGuard({ fetch: window.fetch.bind(window), ask: askWhichProject, reload: () => location.reload(), origin: location.origin });
  window.fetch = guard.fetch;
  window.__ideProjectGuard = guard;
  return guard;
}
