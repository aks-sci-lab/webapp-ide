// 🎓 기간 한정 연수 모드 팝업 (서버 쪽: lib/training.js)
// 한 팝업 안에서: 강사로 열기 / 연수자로 참여 → 날짜·열쇠·한도 (강사) 또는 강사 주소·코드·이름 (연수자)
// 연수가 끝나면 서버가 연수 정보를 모두 지우고, 이 화면은 위쪽 🎓 알약도 숨긴다.
import { $, api, esc, toast, dialog, confirmBox } from './ui-core.js';

const money = (x) => `${Number(x || 0).toFixed(2)}달러`;
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const plusDays = (d, n) => new Date(Date.parse(d) + n * 86400e3).toISOString().slice(0, 10);
const PHASE = { before: '시작 전', active: '연수 중', ended: '끝남', none: '꺼짐' };

let v = null;

export function initTraining() {
  if (window.__WEB_STANDALONE__) return;
  const badge = $('#quotaBadge');
  if (badge && !$('#trainingPill')) {
    const b = document.createElement('button');
    b.id = 'trainingPill';
    b.type = 'button';
    b.className = 'btn ghost small training-pill';
    b.hidden = true;
    b.addEventListener('click', () => openTraining());
    badge.before(b);
  }
  refreshTrainingPill();
  setInterval(refreshTrainingPill, 5 * 60e3);
}

export async function refreshTrainingPill() {
  const el = $('#trainingPill');
  if (!el) return;
  try {
    v = await api('GET', '/api/training');
    if (v.role === 'trainee' && v.phase !== 'none') v = await api('POST', '/api/training/refresh');
  } catch { return; }
  const on = v.phase === 'active' || v.phase === 'before';
  el.hidden = !on;
  if (!on) return;
  if (v.phase === 'before') el.textContent = `🎓 연수 ${v.start.slice(5).replace('-', '/')}부터`;
  else if (v.role === 'host') el.textContent = `🎓 연수 중 · ${v.trainees?.length || 0}명 · ${money(v.spentUsd)}`;
  else el.textContent = v.ai === 'cli' ? '🎓 연수 · 내 구독' : `🎓 오늘 남은 양 ${v.left == null ? '-' : money(v.left)}`;
  el.title = '연수 모드 (눌러서 보기)';
}

export async function openTraining() {
  const pending = dialog('🎓 연수 모드', '<div id="trBox" class="tr-box"><p class="muted">불러오는 중…</p></div>', '닫기');
  const dlg = $('#dlg');
  dlg.classList.add('tr-dlg');
  pending.then(() => { dlg.classList.remove('tr-dlg'); refreshTrainingPill(); });
  try {
    v = await api('GET', '/api/training');
    if (v.role === 'trainee') v = await api('POST', '/api/training/refresh');
  } catch (e) {
    return put(`<p class="err">${esc(e.message)}</p>`);
  }
  render();
}

function put(html) {
  const box = $('#trBox');
  if (box) box.innerHTML = html;
}

function render(mode) {
  if (mode === 'host' || (v.role === 'host' && mode !== 'trainee')) return renderHost();
  if (mode === 'trainee' || v.role === 'trainee') return renderTrainee();
  put(`
    <p class="tr-why">교사 연수 며칠 동안만 쓰는 기능이에요. <b>끝날이 지나면 연수 정보(열쇠·이름·사용 기록·한도·안내 글)를 모두 저절로 지우고</b> 원래 제작기로 돌아가요.</p>
    <div class="tr-cards">
      <button type="button" class="tr-card" data-mode="host"><span class="tr-ic">🧑‍🏫</span><span><b>강사예요</b><br>내 Claude API 열쇠를 이 컴퓨터에만 두고 연수자들이 나눠 써요. 사람마다 하루 한도를 걸어요.</span></button>
      <button type="button" class="tr-card" data-mode="trainee"><span class="tr-ic">🙋</span><span><b>연수에 참여해요</b><br>강사가 알려 준 주소·연수 코드·이름만 넣어요. 열쇠는 필요 없어요.</span></button>
    </div>`);
  $('#trBox').querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => render(b.dataset.mode)));
}

function renderHost() {
  const h = v.role === 'host' ? v : { start: today(), end: plusDays(today(), 3), dailyUsd: 3, totalUsd: 150, fixLimit: 3, notice: '', trainees: [] };
  const addr = (h.addresses || []).map((a) => `<li class="mono">${esc(a)}</li>`).join('');
  put(`
    ${v.role === 'host' ? `<p class="tr-state ${v.phase}">${PHASE[v.phase] || ''} · ${esc(h.start)} ~ ${esc(h.end)} · 쓴 양 ${money(h.spentUsd)} / ${money(h.totalUsd)}</p>` : ''}
    ${v.role === 'host' ? `
      <div class="tr-code">연수 코드 <b class="mono">${esc(h.code)}</b></div>
      ${h.hostMode
        ? `<p class="small-note">연수자에게 알려 줄 주소${addr ? '' : ' (와이파이 주소를 찾지 못했어요)'}:</p><ul class="tr-list">${addr}</ul>`
        : `<p class="tr-warn">연수자 컴퓨터가 이 컴퓨터에 닿으려면 제작기를 <b>다른 기기 허용</b>으로 켜야 해요: <code>npm start -- --host 0.0.0.0</code>. 그 뒤 이 창에 연수자용 주소가 나와요.</p>`}` : ''}
    <div class="tr-grid">
      <label>시작일 <input type="date" id="trStart" value="${esc(h.start)}"></label>
      <label>끝날 <input type="date" id="trEnd" value="${esc(h.end)}"></label>
      <label>한 사람 하루 한도 (달러) <input type="number" id="trDaily" min="0.5" max="50" step="0.5" value="${esc(h.dailyUsd)}"></label>
      <label>연수 전체 한도 (달러) <input type="number" id="trTotal" min="1" max="1000" step="1" value="${esc(h.totalUsd)}"></label>
      <label>같은 칸 고치기 횟수 <input type="number" id="trFix" min="1" max="10" step="1" value="${esc(h.fixLimit)}"></label>
      <label>Claude API 열쇠 <span class="muted">(${h.hasKey ? '넣어 둠 · 바꿀 때만' : '이 컴퓨터에만 둬요'})</span><input type="password" id="trKey" autocomplete="off" placeholder="sk-ant-…"></label>
    </div>
    <label>연수 안내 글 <span class="muted">(연수자 화면에 보여요 · 끝나면 지워져요)</span><textarea id="trNotice" rows="2" maxlength="1000" placeholder="예: 학생 이름 대신 번호를 쓰세요. 막히면 손을 들어 주세요.">${esc(h.notice || '')}</textarea></label>
    <p class="small-note muted">모델은 연수 동안 모두 같게 고정해요: <b>Sonnet 5.5 · 노력 중간</b> (계획 점검만 Opus 5.5). Console 에서도 연수 전용 작업 공간에 한 달 한도를 걸어 두면 두 겹으로 지켜져요.</p>
    <div class="tr-row"><button type="button" class="btn primary" id="trSave">${v.role === 'host' ? '바꾼 것 저장' : '연수 열기'}</button>${v.role === 'host' ? '<button type="button" class="btn danger" id="trWipe">지금 끝내고 모두 지우기</button>' : '<button type="button" class="btn" id="trBack">뒤로</button>'}</div>
    ${v.role === 'host' ? usageTable(h) : ''}`);
  $('#trSave').addEventListener('click', async () => {
    try {
      v = await api('PUT', '/api/training', {
        role: 'host', start: $('#trStart').value, end: $('#trEnd').value,
        dailyUsd: $('#trDaily').value, totalUsd: $('#trTotal').value, fixLimit: $('#trFix').value,
        apiKey: $('#trKey').value, notice: $('#trNotice').value,
      });
      toast('연수 설정을 저장했어요');
      render();
    } catch (e) { toast(e.message, true); }
  });
  $('#trBack')?.addEventListener('click', () => render('none'));
  $('#trWipe')?.addEventListener('click', wipeNow);
  $('#trBox').querySelectorAll('[data-unstuck]').forEach((b) => b.addEventListener('click', async () => {
    v = await api('POST', '/api/training/reset-fixes', { name: b.dataset.unstuck });
    toast(`${b.dataset.unstuck} 님이 다시 고칠 수 있어요`);
    render();
  }));
}

function usageTable(h) {
  if (!h.trainees?.length) return '<p class="muted small-note">아직 연수자 사용 기록이 없어요.</p>';
  return `<table class="tr-table"><thead><tr><th>연수자</th><th>오늘</th><th>모두</th><th>도움 필요</th></tr></thead><tbody>${h.trainees.map((t) => `
    <tr class="${t.todayUsd >= h.dailyUsd ? 'full' : ''}"><td>${esc(t.name)}</td><td>${money(t.todayUsd)}</td><td>${money(t.totalUsd)}</td>
    <td>${t.stuck.length ? `🙋 ${t.stuck.map(esc).join(', ')} <button type="button" class="btn small" data-unstuck="${esc(t.name)}">다시 열기</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

function renderTrainee() {
  const t = v.role === 'trainee' ? v : { hostUrl: '', name: '', ai: 'relay' };
  put(`
    ${v.role === 'trainee' ? `<p class="tr-state ${v.phase}">${PHASE[v.phase] || ''} · ${esc(t.start)} ~ ${esc(t.end)}${t.ai !== 'cli' && t.left != null ? ` · 오늘 남은 양 <b>${money(t.left)}</b>` : ''}</p>` : '<p class="tr-why">강사 화면에 나온 주소와 연수 코드를 넣어 주세요. 이 컴퓨터에는 열쇠가 들어오지 않아요.</p>'}
    ${t.notice ? `<p class="tr-notice">📢 ${esc(t.notice)}</p>` : ''}
    <div class="tr-grid">
      <label>강사 주소 <input type="url" id="trHost" class="mono" placeholder="http://192.168.0.10:5180" value="${esc(t.hostUrl || '')}"></label>
      <label>연수 코드 <input type="text" id="trCode" class="mono" autocomplete="off" placeholder="${v.role === 'trainee' ? '그대로 두면 바뀌지 않아요' : '예: 3FA9C21B'}"></label>
      <label>이름 또는 번호 <input type="text" id="trName" maxlength="20" value="${esc(t.name || '')}" placeholder="예: 3번 김교사"></label>
    </div>
    <fieldset class="tr-ai"><legend>AI 는 무엇으로 쓸까요?</legend>
      <label><input type="radio" name="trAi" value="relay" ${t.ai !== 'cli' ? 'checked' : ''}> 강사 컴퓨터 AI (한도 안에서)</label>
      <label><input type="radio" name="trAi" value="cli" ${t.ai === 'cli' ? 'checked' : ''}> 내 Claude 유료 구독 (Claude Code 로그인해 둔 분)</label>
    </fieldset>
    <p class="small-note muted">어느 쪽이든 연수 동안은 같은 모델(Sonnet 5.5 · 노력 중간)로 맞춰요. 학생 이름 같은 개인정보는 넣지 말고 번호·가짜 자료를 써 주세요.</p>
    <div class="tr-row"><button type="button" class="btn primary" id="trJoin">${v.role === 'trainee' ? '저장하고 다시 연결' : '연결하기'}</button>${v.role === 'trainee' ? '<button type="button" class="btn danger" id="trWipe">연수 정보 지우기</button>' : '<button type="button" class="btn" id="trBack">뒤로</button>'}</div>`);
  $('#trJoin').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    try {
      const body = { role: 'trainee', hostUrl: $('#trHost').value, name: $('#trName').value, ai: document.querySelector('input[name="trAi"]:checked')?.value };
      if ($('#trCode').value.trim()) body.code = $('#trCode').value;
      v = await api('PUT', '/api/training', body);
      toast('강사 컴퓨터와 연결했어요');
      render();
    } catch (e) {
      toast(e.message, true);
      ev.target.disabled = false;
    }
  });
  $('#trBack')?.addEventListener('click', () => render('none'));
  $('#trWipe')?.addEventListener('click', wipeNow);
}

async function wipeNow() {
  const host = v.role === 'host';
  const msg = host
    ? '연수를 지금 끝내고 연수 정보를 모두 지울까요?\n강사 API 열쇠 · 연수자 이름과 사용 기록 · 한도 · 안내 글 · 날짜가 지워지고 되돌릴 수 없어요.'
    : '이 컴퓨터의 연수 정보(강사 주소 · 코드 · 이름)를 지울까요?';
  // 확인 창은 연수 창 위에 하나 더 뜬다 → 취소하면 연수 창이 그대로, 지우면 연수 창도 닫는다
  if (!(await confirmBox(msg, '네, 모두 지우기'))) return;
  await api('DELETE', '/api/training');
  if ($('#dlg')?.open) $('#dlg').close();
  toast('연수 정보를 모두 지웠어요');
  refreshTrainingPill();
}
