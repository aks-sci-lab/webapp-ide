// 🧪 점검용 예시 자료: 전체 자동 점검이 빈 앱 대신 이 자료를 넣고 화면을 눌러 보고 재게 한다.
// 정하는 법은 하나: 미리보기에서 앱을 직접 써서 자료를 넣은 뒤 "지금 미리보기 자료로 정하기" 를 누른다.
// 정해 둔 자료가 없으면 점검이 앱의 "예시 자료" 버튼을 찾아 눌러 본다 (lib/explore.js)
import { $, api, esc, toast, dialog } from './ui-core.js';

const fmtBytes = (n) => (n > 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + 'MB' : n > 1024 ? Math.round(n / 1024) + 'KB' : n + '바이트');
const fmtDate = (s) => { try { return new Date(s).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

function statusHtml(seed) {
  return seed
    ? `<div class="seed-now ok">✅ 정해 둔 예시 자료가 있습니다 · 저장 칸 ${seed.keys.length}개 (${esc(seed.keys.slice(0, 3).join(', '))}${seed.keys.length > 3 ? ' …' : ''}) · ${fmtBytes(seed.bytes)}${seed.savedAt ? ` · ${esc(fmtDate(seed.savedAt))}` : ''}</div>`
    : '<div class="seed-now muted">정해 둔 예시 자료가 없습니다. 점검할 때 앱 안의 "예시 자료" 버튼을 찾아 눌러 보고, 없으면 빈 앱으로 점검합니다.</div>';
}

// 미리보기 안 앱의 브라우저 저장소를 묻는다 (미리보기가 다른 주소여도 되게 메시지로)
function askPreviewStorage(timeoutMs = 3000) {
  const frame = $('#preview');
  if (!frame?.contentWindow) return Promise.reject(new Error('미리보기가 열려 있지 않습니다'));
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); window.removeEventListener('message', on); fn(v); };
    const on = (e) => {
      if (e.source !== frame.contentWindow || e.data?.type !== 'ide-storage' || e.data.id !== id) return;
      done(resolve, Array.isArray(e.data.items) ? e.data.items : []);
    };
    const timer = setTimeout(() => done(reject, new Error('미리보기가 대답하지 않습니다. 미리보기를 새로 고친 뒤 다시 눌러 보세요')), timeoutMs);
    window.addEventListener('message', on);
    frame.contentWindow.postMessage({ type: 'ide-get-storage', id }, '*');
  });
}

export async function showSeedDialog() {
  let seed = null;
  try {
    const r = await api('GET', '/api/seed');
    if (r.unsupported) {
      dialog('🧪 점검용 예시 자료', '<p>이 웹 버전에는 실제 브라우저로 눌러 보는 <b>직접 조작 점검</b>이 없어 예시 자료를 쓰지 않습니다. 컴퓨터에 설치한 웹앱제작기에서 써 주세요.</p>', '닫기');
      return;
    }
    seed = r.seed;
  } catch {}
  dialog('🧪 점검용 예시 자료', `
    <p>✅ 전체 자동 점검의 <b>직접 조작 점검</b>과 <b>화면 크기 점검</b>은 이 자료를 넣은 채로 모든 화면을 눌러 보고 잽니다.
    학생 명단·과제·점수처럼 <b>자료가 있어야 보이는 표·목록·그래프</b>까지 점검하려면 정해 두세요. (빈 앱 점검은 따로 먼저 합니다)</p>
    <div data-seed-status>${statusHtml(seed)}</div>
    <ol class="seed-steps">
      <li>이 창을 닫고 미리보기에서 앱을 직접 써서 자료를 넣으세요 (학생 몇 명, 과제 몇 개면 충분해요. 앱에 "예시 자료" 버튼이 있으면 그걸 눌러도 돼요)</li>
      <li>이 창을 다시 열어 <b>📋 지금 미리보기 자료로 정하기</b> 를 누르세요</li>
    </ol>
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" class="btn primary" data-seed-take>📋 지금 미리보기 자료로 정하기</button>
      <button type="button" class="btn" data-seed-clear ${seed ? '' : 'disabled'}>🗑 지우기</button>
    </div>
    <p class="muted small-note">자료는 이 프로젝트 폴더의 seed.json 에만 저장되고, 내보낸 앱에는 들어가지 않습니다. 실제 학생 이름 대신 "학생01" 같은 가짜 이름을 쓰세요.</p>`, '닫기');
  const box = $('#dlgContent');
  const refresh = (s) => {
    box.querySelector('[data-seed-status]').innerHTML = statusHtml(s);
    box.querySelector('[data-seed-clear]').disabled = !s;
  };
  box.querySelector('[data-seed-take]').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const items = await askPreviewStorage();
      if (!items.length) { toast('미리보기 앱에 저장된 자료가 없습니다. 먼저 앱에서 자료를 넣어 주세요', true); return; }
      const r = await api('PUT', '/api/seed', { localStorage: Object.fromEntries(items) });
      refresh(r.seed);
      toast(`🧪 예시 자료를 정했습니다 (저장 칸 ${r.seed?.keys.length || 0}개). 다음 전체 자동 점검부터 씁니다`);
    } catch (e) {
      toast('예시 자료를 정하지 못했습니다: ' + e.message, true);
    } finally {
      btn.disabled = false;
    }
  });
  box.querySelector('[data-seed-clear]').addEventListener('click', async () => {
    try { await api('DELETE', '/api/seed'); refresh(null); toast('예시 자료를 지웠습니다'); } catch (e) { toast('지우지 못했습니다: ' + e.message, true); }
  });
}

export function initSeedPanel() {
  $('#btnSeed')?.addEventListener('click', () => { $('#toolsMenu')?.removeAttribute('open'); showSeedDialog(); });
  // 점검 결과 화면 안의 "예시 자료 정하기" 버튼
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-open-seed]')) showSeedDialog(); });
}
