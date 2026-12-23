// 🛡 보안 점검 화면: 결과를 선생님이 읽기 쉬운 말로 보여 주고, 영역 문제는 AI 에게 고치게 넘긴다
import { $, api, esc, toast, clientLog, dialog } from './ui-core.js';
import { LEVELS, CATEGORIES, securityFixPrompt } from './security-check.js';

let hooks = { fixRegion: null, regionName: (id) => id };

const STATUS_TEXT = {
  danger: '다른 사람에게 나눠 주거나 학생 정보를 넣기 전에 🔴 항목을 먼저 고치세요.',
  caution: '바로 위험하진 않지만 🟠 항목은 한 번 확인해 보세요.',
  ok: '코드에서 눈에 띄는 보안 문제는 없었습니다. (점검은 코드를 읽어서 하는 것이라 모든 문제를 찾지는 못합니다)',
};

// 짧은 한 줄 요약 (내보내기 완료 상자·가져오기 알림용)
export function securitySummaryHtml(report, { button = true } = {}) {
  if (!report || report.error) return report?.error ? `<div class="sec-line muted">🛡 보안 점검을 하지 못했습니다: ${esc(report.error)}</div>` : '';
  const c = report.counts;
  return `<div class="sec-line sec-${report.status}">
    <b>🛡 보안 점검: ${esc(report.label)}</b>
    <span class="muted">🔴 ${c.high} · 🟠 ${c.medium} · 🔵 ${c.low}</span>
    ${button ? '<button type="button" class="btn small" data-sec-open>자세히 보기</button>' : ''}
  </div>`;
}

export function renderSecurityReport(report) {
  if (!report) return '<p class="muted">점검 결과가 없습니다.</p>';
  if (report.error) return `<p class="err">점검하지 못했습니다: ${esc(report.error)}</p>`;
  const c = report.counts;
  const mine = report.findings.filter((f) => !f.builtin);
  const builtin = report.findings.filter((f) => f.builtin);
  const byRegion = new Map();
  for (const f of mine) if (f.region && f.level !== 'low') byRegion.set(f.region, [...(byRegion.get(f.region) || []), f]);
  const card = (f, i) => `
    <details class="sec-card sec-${f.level}" ${f.level === 'high' ? 'open' : ''}>
      <summary><span class="sec-badge">${LEVELS[f.level].icon} ${LEVELS[f.level].label}</span> ${esc(f.title)}</summary>
      <div class="sec-body">
        <div class="muted small-note">${esc(CATEGORIES[f.category] || f.category)} · 위치: ${esc(f.region ? hooks.regionName(f.region) : f.source || '-')}${f.line ? ` ${f.line}번째 줄` : ''}</div>
        ${f.snippet ? `<code class="sec-code">${esc(f.snippet)}</code>` : ''}
        ${f.detail ? `<p><b>왜 문제인가요?</b> ${esc(f.detail)}</p>` : ''}
        ${f.fix ? `<p><b>어떻게 고치나요?</b> ${esc(f.fix)}</p>` : ''}
        ${f.region && !f.builtin && f.level !== 'low' && hooks.fixRegion ? `<button type="button" class="btn small" data-sec-fix="${esc(f.region)}" data-sec-idx="${i}">🤖 이 문제를 AI 에게 고치게 하기</button>` : ''}
      </div>
    </details>`;
  const all = report.findings;
  return `
    <div class="usage-total sec-total">
      <div><b class="${c.high ? 'err' : 'ok'}">${c.high}</b><span>🔴 꼭 고치기</span></div>
      <div><b>${c.medium}</b><span>🟠 확인하기</span></div>
      <div><b>${c.low}</b><span>🔵 알아 두기</span></div>
    </div>
    <p class="sec-status sec-${report.status}"><b>${esc(report.label)}</b><br><span class="muted">${esc(STATUS_TEXT[report.status])}</span></p>
    ${byRegion.size && hooks.fixRegion ? `<div class="actions" style="flex-wrap:wrap;margin:6px 0">${[...byRegion].map(([id, list]) => `<button type="button" class="btn small primary" data-sec-fix-region="${esc(id)}">🤖 ${esc(hooks.regionName(id))} 영역 ${list.length}건 한꺼번에 고치기</button>`).join('')}</div>` : ''}
    ${mine.map((f) => card(f, all.indexOf(f))).join('') || (builtin.length ? '' : '<p class="ok">🟢 찾은 문제가 없습니다.</p>')}
    ${builtin.length ? `<h4 class="sec-sub">웹앱제작기 기본 코드에서 찾은 것 (${builtin.length}건)</h4>
      <p class="muted small-note">선생님이 만든 부분이 아니라 웹앱제작기가 넣은 공통 코드(백업·명단·타이머 같은 기능)에서 찾은 것이라, 선생님이 고칠 것은 없어요. 예전 판 제작기로 내보낸 파일이면 지금 제작기에서 다시 내보내면 사라져요. 방금 내보낸 파일인데도 나오면 제작기의 🆕 새 판이 있는지 확인해 주세요.</p>
      ${builtin.map((f) => card(f, all.indexOf(f))).join('')}` : ''}
    <p class="muted small-note" style="margin-top:10px">점검 항목: ① 입력·불러온 내용을 화면에 HTML 로 넣는 곳 ② 백업·자료 파일을 확인 없이 불러오는 곳 ③ 인터넷에서 코드를 받거나 바깥으로 정보를 보내는 곳 ④ API 키·개인정보(이름·전화번호)가 파일·브라우저에 그대로 남는 곳</p>`;
}

export async function showSecurityDialog(report, title = '🛡 보안 점검') {
  const pending = dialog(title, `<div id="secBody">${renderSecurityReport(report)}</div>
    <div class="actions" style="margin-top:8px;flex-wrap:wrap">
      <button type="button" class="btn small" data-sec-recheck>🔄 다시 점검</button>
      <button type="button" class="btn small" data-sec-file>📂 다른 HTML 파일 점검하기</button>
    </div>`, '닫기');
  $('#dlg').classList.add('wide');
  current = report;
  await pending;
}

let current = null;
// 대화상자 안 버튼은 한 번만 묶는다 (#secBody 가 있을 때만 반응)
function bindDialog() {
  const box = $('#dlgContent');
  if (!box) return;
  box.addEventListener('click', async (ev) => {
    const t = ev.target.closest('button');
    if (!t || !$('#secBody')) return;
    if (t.matches('[data-sec-recheck]')) {
      t.disabled = true;
      try {
        const r = await runProjectCheck();
        current = r;
        $('#secBody').innerHTML = renderSecurityReport(r);
      } catch (e) { toast(e.message, true); }
      t.disabled = false;
    }
    if (t.matches('[data-sec-file]')) pickFile();
    const rid = t.dataset.secFixRegion || t.dataset.secFix;
    if (rid && hooks.fixRegion) {
      const report = current;
      const list = t.dataset.secFix ? [report.findings[Number(t.dataset.secIdx)]] : report.findings.filter((f) => f.region === rid && !f.builtin && f.level !== 'low');
      $('#dlg').close();
      toast(`${hooks.regionName(rid)} 영역의 보안 문제 ${list.length}건을 AI 에게 고치게 합니다`);
      clientLog('security-fix', { region: rid, count: list.length });
      await hooks.fixRegion(rid, securityFixPrompt(list));
    }
  });
}

async function runProjectCheck() {
  const r = await api('GET', '/api/security-check?built=1');
  clientLog('security-check', { high: r.counts?.high, medium: r.counts?.medium });
  return r;
}

function pickFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.html,.htm';
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const r = await api('POST', '/api/security-check/html', { fileName: file.name, html: await file.text() });
      await showSecurityDialog(r, `🛡 보안 점검 · ${file.name}`);
    } catch (e) { toast(e.message, true); }
  });
  input.click();
}

// 다른 화면(내보내기·가져오기)에 붙은 "자세히 보기" 버튼
export function bindSummary(container, report) {
  container?.querySelector('[data-sec-open]')?.addEventListener('click', () => showSecurityDialog(report));
}

export function initSecurityPanel(opts = {}) {
  hooks = { ...hooks, ...opts };
  bindDialog();
  $('#btnSecurity')?.addEventListener('click', async () => {
    dialog('🛡 보안 점검', '<p class="muted">앱 코드를 읽어 보는 중…</p>', '닫기');
    $('#dlg').classList.add('wide');
    try {
      await showSecurityDialog(await runProjectCheck());
    } catch (e) {
      $('#dlgContent').innerHTML = `<p class="err">점검하지 못했습니다: ${esc(e.message)}</p>`;
    }
  });
}
