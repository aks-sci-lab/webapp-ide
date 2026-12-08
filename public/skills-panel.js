// 🧩 스킬 창: 앱에 끼워 넣을 재사용 기능을 켜고 끄며, 학교 양식 파일을 미리 분석해 앱 설명에 넣는다.
import { $, api, esc, toast, dialog } from './ui-core.js';
import { SHEETS_SCRIPT, validSheetsOption } from './skills.js';

let deps = { reloadPreview: () => {}, appendAppPrompt: () => {} };

// 앱에 들어가는 것과 같은 스킬 코드를 편집기 안의 작은 가짜 app 에 실행해 양식 분석기를 얻는다
let formTool = null;
async function loadFormTool() {
  if (formTool) return formTool;
  const code = await (await fetch('/api/skills/runtime.js?ids=formScan')).text();
  const state = {};
  const fakeApp = { set: (k, v) => (state[k] = v), get: (k) => state[k], emit: () => {}, on: () => () => {} };
  // eslint-disable-next-line no-new-func
  new Function('window', code)({ __ideApp: fakeApp });
  formTool = fakeApp;
  return formTool;
}

function formAnalysisText(a, fileName) {
  const lines = [`# 참고 양식: ${fileName}`, '이 앱은 아래 학교 양식과 같은 열 구성으로 데이터를 다루고, 양식 순서대로 내보낼 수 있어야 합니다.'];
  for (const s of a.sheets) {
    if (!s.columns.length) continue;
    lines.push(`- 시트 "${s.name}"${s.title ? ` (제목: ${s.title})` : ''}: ${s.headerRow}행이 머리글, 채울 빈 줄 ${s.emptyRows}개`);
    lines.push(`  열: ${s.columns.map((c) => `${c.letter} ${c.name}(${c.type})`).join(', ')}`);
  }
  return lines.join('\n');
}

const TYPE_LABEL = { number: '숫자', date: '날짜', name: '이름', text: '글', empty: '빈 칸' };

async function openSkills() {
  let st = await api('GET', '/api/skills');
  const pending = dialog('🧩 스킬 — 앱에 끼워 넣는 기능', '<div id="skillsBody"></div>', '닫기');
  $('#dlg').classList.add('wide');
  const draw = () => {
    $('#skillsBody').innerHTML = `
      <p class="muted small-note">켜 둔 스킬은 만든 앱(미리보기·내보내기)에 들어가고, 영역을 만드는 AI 에게 사용법이 함께 전달됩니다. 요구사항에 맞는 스킬에는 <b>추천</b> 표시가 붙습니다.</p>
      <div class="skill-list">${st.catalog.map((k) => `
        <label class="skill-card${st.enabled.includes(k.id) ? ' on' : ''}">
          <input type="checkbox" data-skill="${k.id}" ${st.enabled.includes(k.id) ? 'checked' : ''}>
          <span class="skill-icon">${k.icon}</span>
          <span class="skill-text"><b>${esc(k.title)}</b>${st.recommended.includes(k.id) && !st.enabled.includes(k.id) ? ' <span class="badge-soft">추천</span>' : ''}<br><span class="muted">${esc(k.desc)}</span>
          ${k.id === 'backup' ? `<br><span class="skill-opt"><input type="checkbox" data-opt="backupButton" ${st.options.backupButton ? 'checked' : ''}> 화면 오른쪽 아래에 💾 백업 버튼 보이기</span>` : ''}
          ${k.id === 'formScan' ? '<br><button type="button" class="btn small" data-form-analyze>📋 양식 파일 미리 분석하기</button>' : ''}
          ${k.id === 'aiChat' ? '<br><button type="button" class="btn small" data-bridge-open>💻 내 컴퓨터 AI (CLI) 연결 다리</button>' : ''}
          ${k.id === 'sheets' ? `<span class="skill-opt skill-opt-col">
            <span>불러올 시트 주소 (공유: 링크가 있는 모든 사용자 → 뷰어)</span>
            <input type="url" data-opt-text="sheetsUrl" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(st.options.sheetsUrl || '')}">
            <span>저장할 Apps Script 웹 앱 주소 (선택)</span>
            <input type="url" data-opt-text="sheetsScript" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(st.options.sheetsScript || '')}">
            <span class="muted">비워 두면 앱을 쓰는 사람이 앱 화면의 ⚙ 시트 연결에서 넣습니다.</span>
            <button type="button" class="btn small" data-copy-script>📋 Apps Script 코드 복사</button></span>` : ''}
          </span>
        </label>`).join('')}</div>
      <div id="bridgePanel"></div>
      <div id="formResult"></div>`;
    if (bridgeOpen) drawBridge();
  };
  // 💻 AI 연결 다리: 만든 앱이 이 컴퓨터에 로그인된 Gemini CLI · Claude Code · Codex 로 답하게 하는 작은 서버
  let bridgeOpen = false;
  let bridge = null;
  let bridgeBusy = '';
  const bridgeTests = {};
  const drawBridge = () => {
    const box = $('#bridgePanel');
    if (!box) return;
    if (!bridge) { box.innerHTML = '<div class="bridge-panel"><p class="muted">연결 다리 상태를 읽는 중…</p></div>'; return; }
    if (bridge.unavailable) {
      box.innerHTML = `<div class="bridge-panel"><b>💻 내 컴퓨터 AI 연결 다리</b><p class="muted">이 웹 버전 제작기에서는 켤 수 없습니다. 제작기 폴더의 <b>AI 연결 다리 실행</b>을 두 번 눌러 켜고, 거기 보이는 코드를 만든 앱의 ⚙ AI 연결에 넣으세요. 웹 주소에서 연 앱이라면 그 주소를 허락할 주소에 더해야 합니다 (<code>--allow-origin https://…</code>).</p></div>`;
      return;
    }
    const b = bridge;
    box.innerHTML = `<div class="bridge-panel">
      <div class="bridge-head"><b>💻 내 컴퓨터 AI 연결 다리</b>
        <span class="bridge-state ${b.running ? 'on' : ''}">${b.running ? '● 켜짐' : '○ 꺼짐'}</span>
        <button type="button" class="btn small ${b.running ? '' : 'primary'}" data-bridge="${b.running ? 'stop' : 'start'}" ${bridgeBusy ? 'disabled' : ''}>${b.running ? '끄기' : '켜기'}</button></div>
      <p class="muted small-note">만든 앱의 <b>⚙ AI 연결 → 💻 내 컴퓨터 AI (CLI)</b> 에서 아래 코드를 한 번 넣으면, API 키 없이 이 컴퓨터에 로그인된 CLI 로 답합니다. AI 는 대화만 하고 파일·명령·웹은 쓰지 않습니다. 이 컴퓨터에서 연 앱에서만 됩니다.</p>
      <div class="bridge-code"><code>${esc(b.code)}</code>
        <button type="button" class="btn small" data-bridge-copy>복사</button>
        <button type="button" class="btn small" data-bridge="new-code" title="코드가 새어 나갔을 때. 이미 연결한 앱은 새 코드를 다시 넣어야 합니다">새 코드</button></div>
      <ul class="bridge-clis">${b.clis.map((c) => {
        const t = bridgeTests[c.id];
        return `<li class="${c.installed ? 'ok' : 'no'}"><span>${c.installed ? '✓' : '✗'} <b>${esc(c.label)}</b> <span class="muted">${esc(c.company)}</span></span>
          ${c.installed ? `<button type="button" class="btn small" data-bridge-test="${c.id}" ${bridgeBusy ? 'disabled' : ''}>${bridgeBusy === 'test:' + c.id ? '시험 중…' : '시험'}</button>` : '<span class="muted">설치되어 있지 않음</span>'}
          ${t ? `<div class="bridge-test ${t.ok ? 'ok' : 'no'}">${t.ok ? `✓ 답함 (${(t.ms / 1000).toFixed(1)}초): ${esc(t.text)}` : `✗ ${esc(t.error)}`}</div>` : ''}</li>`;
      }).join('')}</ul>
      <label class="skill-opt"><input type="checkbox" data-bridge-auto ${b.autoStart ? 'checked' : ''}> 제작기를 켤 때 연결 다리도 같이 켜기</label>
      <details class="bridge-more"><summary>웹 주소에서 연 앱도 허락하기 (고급)</summary>
        <p class="muted">파일로 연 앱과 이 컴퓨터 주소(localhost)는 이미 됩니다. 앱을 https 주소(예: Firebase)에 올렸다면 그 주소를 적으세요. 쉼표로 여러 개.</p>
        <input type="text" data-bridge-origins placeholder="https://우리반앱.web.app" value="${esc((b.allowOrigins || []).join(', '))}">
        <button type="button" class="btn small" data-bridge-origins-save>저장</button></details>
      ${b.log && b.log.length ? `<p class="muted small-note">최근: ${b.log.slice(-3).reverse().map((e) => esc(e.kind === 'ask' ? `${e.cli} 답함 ${(e.ms / 1000).toFixed(1)}초` : e.kind === 'error' ? `오류 ${e.message}` : e.kind)).join(' · ')}</p>` : ''}
    </div>`;
  };
  const bridgeCall = async (body, busy) => {
    bridgeBusy = busy || body.action;
    drawBridge();
    try {
      bridge = await api('POST', '/api/ai-bridge', body);
      if (bridge.test) { bridgeTests[bridge.test.cli] = bridge.test; }
    } catch (e) {
      toast(e.message, true);
    } finally {
      bridgeBusy = '';
      drawBridge();
    }
  };
  const openBridge = async () => {
    bridgeOpen = !bridgeOpen;
    if (!bridgeOpen) { $('#bridgePanel').innerHTML = ''; return; }
    drawBridge();
    try { bridge = await api('GET', '/api/ai-bridge'); } catch { bridge = { unavailable: true }; }
    drawBridge();
    $('#bridgePanel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const save = async (patch) => {
    try {
      st = await api('PUT', '/api/skills', patch);
      draw();
      deps.reloadPreview();
      toast('스킬 설정을 저장했습니다');
    } catch (e) {
      toast(e.message, true);
    }
  };
  $('#skillsBody').addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.bridgeAuto != null) {
      bridgeCall({ action: 'auto-start', on: t.checked });
      return;
    }
    if (t.dataset.skill) {
      const enabled = new Set(st.enabled);
      if (t.checked) enabled.add(t.dataset.skill);
      else enabled.delete(t.dataset.skill);
      save({ enabled: [...enabled] });
    } else if (t.dataset.opt) {
      save({ options: { [t.dataset.opt]: t.checked } });
    } else if (t.dataset.optText) {
      const v = t.value.trim();
      if (!validSheetsOption(t.dataset.optText, v)) {
        toast(t.dataset.optText === 'sheetsUrl' ? '구글 시트 주소(https://docs.google.com/spreadsheets/…)를 넣어 주세요' : 'Apps Script 웹 앱 주소(https://script.google.com/macros/s/…/exec)를 넣어 주세요', true);
        return;
      }
      save({ options: { [t.dataset.optText]: v } });
    }
  });
  $('#skillsBody').addEventListener('click', async (ev) => {
    const t = ev.target;
    if (t.closest('[data-bridge-open]')) { ev.preventDefault(); openBridge(); return; }
    if (t.closest('[data-bridge]')) { ev.preventDefault(); bridgeCall({ action: t.closest('[data-bridge]').dataset.bridge }); return; }
    if (t.closest('[data-bridge-test]')) { ev.preventDefault(); const id = t.closest('[data-bridge-test]').dataset.bridgeTest; bridgeCall({ action: 'test', cli: id }, 'test:' + id); return; }
    if (t.closest('[data-bridge-copy]')) {
      ev.preventDefault();
      try { await navigator.clipboard.writeText(bridge.code); toast('연결 코드를 복사했습니다. 만든 앱의 ⚙ AI 연결 → 💻 내 컴퓨터 AI 에 붙여 넣으세요'); } catch { toast('복사하지 못했습니다. 코드를 직접 적어 주세요', true); }
      return;
    }
    if (t.closest('[data-bridge-origins-save]')) {
      ev.preventDefault();
      const list = $('#bridgePanel [data-bridge-origins]').value.split(/[,\s]+/).filter(Boolean);
      bridgeCall({ action: 'allow-origins', origins: list });
      return;
    }
    if (ev.target.closest('[data-copy-script]')) {
      ev.preventDefault();
      try {
        await navigator.clipboard.writeText(SHEETS_SCRIPT);
        toast('Apps Script 코드를 복사했습니다. 시트 > 확장 프로그램 > Apps Script 에 붙여 넣고 웹 앱으로 배포하세요');
      } catch {
        toast('복사하지 못했습니다. 앱 화면의 ⚙ 시트 연결 창에서 코드를 볼 수 있습니다', true);
      }
      return;
    }
    if (ev.target.closest('[data-form-analyze]')) {
      ev.preventDefault();
      try {
        const tool = await loadFormTool();
        const file = await tool.files.pick('.xlsx,.csv,.tsv,.txt');
        if (!file) return;
        const a = await tool.form.analyze(file);
        const text = formAnalysisText(a, file.name);
        $('#formResult').innerHTML = `<div class="form-analysis">
          <b>📋 ${esc(file.name)} 분석 결과</b>
          ${a.sheets.filter((s) => s.columns.length).map((s) => `<p class="muted">시트 "${esc(s.name)}"${s.title ? ` · 제목 "${esc(s.title)}"` : ''} · ${s.headerRow}행 머리글 · 내용 ${s.dataRows}줄 · 빈 줄 ${s.emptyRows}개</p>
            <table class="mini-table"><tr><th>열</th><th>이름</th><th>종류</th><th>예시</th></tr>${s.columns.map((c) => `<tr><td>${c.letter}</td><td>${esc(c.name)}</td><td>${TYPE_LABEL[c.type] || c.type}</td><td class="muted">${esc(c.samples.join(', '))}</td></tr>`).join('')}</table>`).join('') || '<p class="muted">머리글 행을 찾지 못했습니다.</p>'}
          <button type="button" class="btn primary small" data-form-append>앱 설명에 이 양식 넣기</button>
        </div>`;
        $('#formResult').querySelector('[data-form-append]').addEventListener('click', () => {
          deps.appendAppPrompt(text);
          if (!st.enabled.includes('formScan')) save({ enabled: [...st.enabled, 'formScan'] });
          toast('앱 설명에 양식 구조를 넣었습니다. 이제 AI 가 이 열 구성에 맞춰 만듭니다');
        });
      } catch (e) {
        toast(e.message, true);
      }
    }
  });
  draw();
  await pending;
  $('#dlg').classList.remove('wide');
}

export function initSkillsPanel(options = {}) {
  deps = { ...deps, ...options };
  $('#btnSkills')?.addEventListener('click', () => openSkills().catch((e) => toast(e.message, true)));
}
