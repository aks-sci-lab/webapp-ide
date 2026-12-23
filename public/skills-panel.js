// 🧩 기능 넣고 빼기 창(예전 이름 '스킬'): 앱에 끼워 넣을 재사용 기능을 켜고 끄며, 학교 양식 파일을 미리 분석해 앱 설명에 넣는다.
import { $, api, esc, toast, dialog } from './ui-core.js';
import { SHEETS_SCRIPT, validSheetsOption } from './skills.js';
import { handleClassClick, refreshClassChip } from './class-relay-ui.js';

let deps = { reloadPreview: () => {}, appendAppPrompt: () => {}, moduleUsedIn: null, offerModuleOff: () => {}, offerModuleOn: () => {} };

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

// opts.bridge: 열면서 💻 AI 연결 다리 칸을 바로 펼친다 (위쪽 🧑‍🏫 교실 모드 시트의 "연결 다리 열기")
async function openSkills(opts = {}) {
  let st = await api('GET', '/api/skills');
  const pending = dialog('🧩 기능 넣고 빼기 — 앱에 끼워 넣는 기능', '<div id="skillsBody"></div>', '닫기');
  $('#dlg').classList.add('wide');
  const draw = () => {
    $('#skillsBody').innerHTML = `
      <p class="muted small-note">켜 둔 기능은 만든 앱에 들어가요. 화면에 보이는 기능은 켜면 어느 칸에 넣을지 물어봐요. 이 앱에 어울리는 기능에는 <b>추천</b> 표시가 붙어요.</p>
      <div class="skill-list">${st.catalog.map((k) => /* 켜고 끄기는 체크 칸·그림·이름만 (설명 글 속 "플래시 켜기" 같은 낱말을 눌러도 켜지던 것 — 2026-12-15 앱 5개 시뮬) */ `
        <div class="skill-card${st.enabled.includes(k.id) ? ' on' : ''}">
          <input type="checkbox" id="skill-on-${k.id}" data-skill="${k.id}" ${st.enabled.includes(k.id) ? 'checked' : ''}>
          <label class="skill-icon" for="skill-on-${k.id}">${k.icon}</label>
          <span class="skill-text"><label class="skill-name" for="skill-on-${k.id}"><b>${esc(k.title)}</b></label>${st.recommended.includes(k.id) && !st.enabled.includes(k.id) ? ' <span class="badge-soft">추천</span>' : ''}<br><span class="muted">${esc(k.easy || k.desc)}</span>${k.easy ? `<details class="skill-more"><summary>자세히</summary><span class="muted">${esc(k.desc)}</span></details>` : ''}
          ${k.id === 'backup' ? `<br><span class="skill-opt"><input type="checkbox" data-opt="backupButton" ${st.options.backupButton ? 'checked' : ''}> 화면 오른쪽 아래에 💾 백업 버튼 보이기</span>` : ''}
          ${k.id === 'formScan' ? '<br><button type="button" class="btn small" data-form-analyze>📋 양식 파일 미리 분석하기</button>' : ''}
          ${k.id === 'aiChat' ? '<br><button type="button" class="btn small primary" data-class-open>🧑‍🏫 교실 모드 켜기 (학생 AI 는 이 컴퓨터가 대신)</button> <button type="button" class="btn small" data-bridge-open>💻 내 컴퓨터 AI (CLI) 연결 다리</button>' : ''}
          ${k.id === 'classBoard' ? '<br><button type="button" class="btn small primary" data-class-open>🧑‍🏫 교실 모드 켜기 (수업 코드 보기)</button> <span class="muted">켠 뒤에는 위쪽 막대의 🟢 교실 모드에서 보고 끌 수 있어요. 제작기가 없는 선생님은 🟩 구글 시트 연동을 함께 켜 주세요.</span>' : ''}
          ${k.id === 'sheets' ? `<span class="skill-opt skill-opt-col">
            <span>불러올 시트 주소 (공유: 링크가 있는 모든 사용자 → 뷰어)</span>
            <input type="url" data-opt-text="sheetsUrl" placeholder="https://docs.google.com/spreadsheets/d/…" value="${esc(st.options.sheetsUrl || '')}">
            <span>저장할 Apps Script 웹 앱 주소 (선택)</span>
            <input type="url" data-opt-text="sheetsScript" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(st.options.sheetsScript || '')}">
            <span class="muted">여기에 넣은 주소는 만든 앱 안에 들어가, 학생 기기에서 따로 넣지 않아도 됩니다. 비워 두면 앱 화면의 ⚙ 시트 연결에서 넣어야 하는데, 그 주소는 넣은 그 기기에만 저장돼요.</span>
            <button type="button" class="btn small" data-copy-script>📋 Apps Script 코드 복사</button></span>` : ''}
          </span>
        </div>`).join('')}</div>
      <div id="bridgePanel"></div>
      <div id="formResult"></div>`;
    if (bridgeOpen) drawBridge();
  };
  // 💻 AI 연결 다리: 만든 앱이 이 컴퓨터에 로그인된 Gemini CLI · Claude Code · Codex 로 답하게 하는 작은 서버
  let bridgeOpen = false;
  let bridge = null;
  let bridgeBusy = '';
  const bridgeTests = {};
  const bridgeLoginWait = {};
  const bridgeLoginDone = {};
  let bridgePoll = null;
  // 설치 중이거나 로그인을 기다리는 동안 몇 초마다 상태를 다시 읽는다 (로그인은 10분까지)
  const pollBridge = () => {
    clearTimeout(bridgePoll);
    const now = Date.now();
    for (const [id, t0] of Object.entries(bridgeLoginWait)) if (now - t0 > 600000) delete bridgeLoginWait[id];
    const busy = bridge && bridge.clis && bridge.clis.some((c) => (c.job && (c.job.state === 'running' || c.job.state === 'queued')) || (bridgeLoginWait[c.id] && !c.loggedIn));
    if (!busy || !bridgeOpen || !$('#bridgePanel')) return;
    bridgePoll = setTimeout(async () => {
      try {
        bridge = await api('GET', '/api/ai-bridge');
        for (const c of bridge.clis) if (bridgeLoginWait[c.id] && c.loggedIn) { delete bridgeLoginWait[c.id]; bridgeLoginDone[c.id] = true; }
        drawBridge();
      } catch {}
      pollBridge();
    }, 2500);
  };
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
      <p class="muted small-note">쓸 AI 를 골라 <b>① 설치 → ② 로그인 → ③ 시험</b> 순서로 눌러 주세요. 하나만 준비해도 됩니다. 관리자 권한 없이 사용자 폴더(.webapp-ide)에 설치합니다.</p>
      <ul class="bridge-clis">${b.clis.map((c) => {
        const t = bridgeTests[c.id];
        const job = c.job && (c.job.state === 'running' || c.job.state === 'queued');
        const queued = c.job && c.job.state === 'queued';
        const waiting = bridgeLoginWait[c.id] && !c.loggedIn;
        const step = !c.installed ? 1 : !c.loggedIn ? 2 : 3;
        const btn = job ? `<button type="button" class="btn small" disabled><span class="bridge-spin"></span>${queued ? '설치 대기 중…' : '설치 중…'}</button>`
          : !c.installed ? `<button type="button" class="btn small primary" data-bridge-step="install" data-cli="${c.id}" ${bridgeBusy ? 'disabled' : ''}>설치</button>`
          : !c.loggedIn ? (waiting ? '<button type="button" class="btn small" disabled><span class="bridge-spin"></span>기다리는 중…</button>' : `<button type="button" class="btn small primary" data-bridge-step="login" data-cli="${c.id}" ${bridgeBusy ? 'disabled' : ''}>로그인</button>`)
          : `<button type="button" class="btn small" data-bridge-test="${c.id}" ${bridgeBusy ? 'disabled' : ''}>${bridgeBusy === 'test:' + c.id ? '시험 중…' : '시험'}</button>`;
        const note = queued ? '앞의 설치가 끝나면 이어서 설치합니다.' : job ? `인터넷에서 내려받는 중입니다 (${esc(c.size)}, 1~5분). 창을 닫아도 설치는 계속됩니다.`
          : c.job && c.job.state === 'error' ? `✗ ${esc(c.job.error)}`
          : waiting ? '검은 창과 브라우저가 열려요. 브라우저에서 계정으로 로그인하고 [허용] 을 누르세요. 다 되면 여기가 저절로 바뀝니다.'
          : bridgeLoginDone[c.id] && c.loggedIn && !t ? '로그인됐어요 ✓ 이제 [시험] 을 눌러 보세요. 열린 검은 창은 닫아도 됩니다.'
          : c.installed && c.loggedIn === false && !t ? (c.source === 'system' ? '이 컴퓨터에 이미 설치되어 있어요. 로그인만 하면 됩니다.' : '설치됐어요 ✓ 이제 [로그인] 을 눌러 주세요.') : '';
        return `<li class="${c.installed && c.loggedIn ? 'ok' : ''}">
          <span class="bridge-cli-name"><b>${esc(c.label)}</b> <span class="muted">${esc(c.company)}</span></span>
          ${btn}
          <span class="bridge-steps"><span class="${step > 1 ? 'done' : 'now'}">① 설치${step > 1 ? ' ✓' : ''}</span><span class="${step > 2 ? 'done' : step === 2 ? 'now' : ''}">② 로그인${step > 2 ? ' ✓' : ''}</span><span class="${step === 3 ? 'now' : ''}">③ 시험${t && t.ok ? ' ✓' : ''}</span></span>
          ${note ? `<div class="bridge-test ${c.job && c.job.state === 'error' ? 'no' : bridgeLoginDone[c.id] && c.loggedIn ? 'ok' : ''}">${note}</div>` : ''}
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
      if (body.action === 'login') bridgeLoginWait[body.cli] = Date.now();
      if (body.action === 'install') delete bridgeTests[body.cli];
    } catch (e) {
      toast(e.message, true);
    } finally {
      bridgeBusy = '';
      drawBridge();
      pollBridge();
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
      toast('기능 설정을 저장했습니다');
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
      // 쓰는 칸이 있는 기능을 끄면: 끄기만 하면 칸이 고장 나므로 함께 지울지 묻는다
      if (!t.checked && deps.moduleUsedIn) {
        const id = t.dataset.skill;
        t.disabled = true;
        deps.moduleUsedIn(id).then((used) => {
          t.disabled = false;
          if (!used.length) return save({ enabled: [...st.enabled].filter((x) => x !== id) });
          t.checked = true;
          const title = t.closest('.skill-card')?.querySelector('.skill-text b')?.textContent || id;
          deps.offerModuleOff(id, title, used);
        }).catch(() => { t.disabled = false; save({ enabled: [...st.enabled].filter((x) => x !== id) }); });
        return;
      }
      const enabled = new Set(st.enabled);
      const turnedOn = t.checked && !enabled.has(t.dataset.skill);
      if (t.checked) enabled.add(t.dataset.skill);
      else enabled.delete(t.dataset.skill);
      const id = t.dataset.skill;
      const title = t.closest('.skill-card')?.querySelector('.skill-text b')?.textContent || id;
      save({ enabled: [...enabled] }).then(() => {
        // 켜기만 하면 앱 화면엔 아무것도 안 생기므로 어느 칸에 넣을지 묻는다 (그 창이 스킬 창을 대신한다)
        if (turnedOn && st.enabled?.includes(id)) deps.offerModuleOn(id, title);
      });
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
    if (handleClassClick(ev)) return;
    if (t.closest('[data-bridge-open]')) { ev.preventDefault(); openBridge(); return; }
    if (t.closest('[data-bridge]')) { ev.preventDefault(); bridgeCall({ action: t.closest('[data-bridge]').dataset.bridge }); return; }
    if (t.closest('[data-bridge-step]')) { ev.preventDefault(); const el = t.closest('[data-bridge-step]'); bridgeCall({ action: el.dataset.bridgeStep, cli: el.dataset.cli }, el.dataset.bridgeStep + ':' + el.dataset.cli); return; }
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
  if (opts.bridge) openBridge();
  await pending;
  $('#dlg').classList.remove('wide');
  // 💬 AI 채팅·📋 칠판에 모으기를 켜거나 끄면 위쪽 막대의 🧑‍🏫 교실 모드 단추도 따라 보이거나 숨는다
  refreshClassChip();
}

export function initSkillsPanel(options = {}) {
  deps = { ...deps, ...options };
  $('#btnSkills')?.addEventListener('click', () => openSkills().catch((e) => toast(e.message, true)));
  document.addEventListener('ide:open-bridge', () => openSkills({ bridge: true }).catch((e) => toast(e.message, true)));
}
