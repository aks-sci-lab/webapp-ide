// 통합 웹앱 검증 모달 & 발견된 문제 AI 수정 연결 모듈
import { devicesText } from './screen-devices.js';

export function buildVerifyFixPrompt(report) {
  const lines = ['앱 통합 검증에서 다음 문제가 발견되었습니다. 각 영역을 수정해 해결해 주세요:'];
  for (const s of report.syntaxErrors || []) {
    lines.push(`- [${s.region} / ${s.file}] 문법 오류: ${s.error}`);
  }
  for (const d of report.duplicateIds || []) {
    lines.push(`- [중복 id] #${d.id} 가 여러 곳(${d.regions.join(', ')})에 중복 사용됨`);
  }
  for (const c of report.connectionIssues || []) {
    lines.push(`- [영역 연결 ${c.level === 'error' ? '오류' : '경고'}] ${c.text}${c.similar?.length ? ` (후보: ${c.similar.join(', ')})` : ''}`);
  }
  for (const i of report.securityIssues || []) lines.push(`- [${i.region} / 보안] ${i.detail} — ${i.fix}`);
  for (const f of securityToFix(report)) lines.push(`- [${f.region || f.source} / 보안 점검] ${f.title}${f.snippet ? ` (코드: ${f.snippet.slice(0, 100)})` : ''} — ${f.fix}`);
  for (const i of report.storeKeyIssues || []) lines.push(`- [저장 키 겹침 경고] ${i.text}`);
  for (const l of (report.localCompatibility?.issues || []).filter((i) => i.level === 'error')) {
    lines.push(`- [${l.region} / 로컬 실행 불가] ${l.detail} — ${l.fix}`);
  }
  for (const e of report.browser?.runtimeErrors || []) {
    lines.push(`- [${e.region || '런타임'} 스크립트 오류] ${e.message}`);
  }
  for (const b of report.browser?.blankScreens || []) {
    lines.push(`- [빈 화면 렌더링 오류: ${b.title || b.screen}] ${b.reason} (영역: ${(b.regions || []).join(', ')})`);
  }
  for (const t of (report.browser?.testResults || []).filter((x) => !x.ok && !x.suspect)) {
    const failedStep = (t.steps || []).find((s) => !s.ok);
    lines.push(`- [동작 테스트 실패: "${t.name}"] ${failedStep ? `${failedStep.action}(${failedStep.selector}) — ${failedStep.msg}` : '실패'}`);
  }
  const ex = report.explore && !report.explore.error ? report.explore : null;
  for (const r of ex?.regions || []) {
    for (const e of r.errors || []) lines.push(`- [${r.id} 직접 조작 오류] ${e.when}: ${e.message}`);
    for (const v of r.reloadReverted || []) lines.push(`- [${r.id} 새로고침] ${v.message}`);
    for (const v of r.security || []) lines.push(`- [${r.id} 보안] ${v.message}`);
    for (const v of r.warnings || []) lines.push(`- [${r.id} 확인 필요] ${v.message}`);
    for (const v of r.logic || []) lines.push(`- [${r.id} 계산${v.level === 'error' ? ' 오류' : ' 확인 필요'}] ${v.when}: ${v.message}`);
  }
  for (const i of report.logicIssues || []) lines.push(`- [${i.region} / 계산 확인 필요] ${i.detail} — ${i.fix}`);
  for (const v of (report.viewport && !report.viewport.error ? report.viewport.issues : [])) {
    lines.push(`- [${v.region || '앱'} 화면 크기${v.size ? ' ' + v.size : ''}${v.screen ? ' · ' + v.screen + ' 탭' : ''} ${v.level === 'error' ? '오류' : '확인 필요'}] ${v.message}`);
  }
  for (const e of report.fieldErrors || []) {
    lines.push(`- [${e.region || '앱'} 실제 사용 오류 ${e.count || 1}회] ${e.message}`);
  }
  return lines.join('\n');
}

// 실제 브라우저로 눌러 보는 검사를 했는지.
// 브라우저가 없는 컴퓨터·웹 버전에서는 글로 하는 검사(문법·연결·보안)만 돌고 눌러 보는 시험은 0개인데,
// 예전에는 그때도 "✅ 검증 통과"·기능 모두 "확인됨"으로 보였다 (앱 5개 시뮬 2026-12-18 단점 3).
// 화면·기록의 판정 글은 모두 이 함수를 거친다: 'fail' 고칠 곳 있음 · 'pass' 눌러 보고 통과 · 'code-only' 글로 하는 검사만 통과
export function verifyVerdict(report) {
  if (!report) return { kind: 'fail', pressed: false, text: '아직 점검하지 않았어요' };
  const pressed = Boolean(report.browser);
  if (report.ok === false) return { kind: 'fail', pressed, text: '고칠 곳이 있어요' };
  if (pressed) return { kind: 'pass', pressed, text: '점검 통과' };
  // 빠른 점검은 눌러 보는 검사를 일부러 건너뛴다: 브라우저가 없어 못 한 것과 말을 달리한다
  return { kind: 'code-only', pressed, quick: report.browserAsked === false, text: report.browserAsked === false ? '글로 하는 검사만 통과 · 빠른 점검이라 눌러 보는 검사는 하지 않았어요' : '글로 하는 검사만 통과 · 실제로 눌러 보는 검사는 못 했어요' };
}
// 눌러 보지 못했을 때 덧붙이는 한 줄 (왜 못 했는지 + 무엇을 하면 되는지)
export function notPressedNote(report) {
  if (!report || report.browser) return '';
  if (report.browserAsked === false) return '빠른 점검은 코드만 읽어요. 전체 점검을 하면 단추를 실제로 눌러 봅니다.';
  const why = String(report.browserError || '').trim();
  return `${why ? `${why}. ` : ''}단추를 눌렀을 때 실제로 되는지는 미리보기에서 직접 눌러 확인해 주세요.`;
}

export function countVerifyIssues(report) {
  const syntax = (report.syntaxErrors || []).length + (report.duplicateIds || []).length;
  const connErr = (report.connectionIssues || []).filter((i) => i.level === 'error').length;
  const connWarn = (report.connectionIssues || []).filter((i) => i.level === 'warn').length;
  const localErr = (report.localCompatibility?.issues || []).filter((i) => i.level === 'error').length;
  const localWarn = (report.localCompatibility?.issues || []).filter((i) => i.level === 'warn').length;
  const runtime = (report.browser?.runtimeErrors || []).length;
  const blankScreens = (report.browser?.blankScreens || []).length;
  const tests = report.browser?.testResults || [];
  const testFail = tests.filter((t) => !t.ok && !t.suspect).length;
  const testSuspect = tests.filter((t) => !t.ok && t.suspect).length;
  const testPass = tests.filter((t) => t.ok).length;
  const ex = report.explore && !report.explore.error ? report.explore : null;
  const exploreErr = ex ? ex.errorCount : 0;
  const exploreWarn = ex ? ex.warnCount : 0;
  const fieldErr = (report.fieldErrors || []).length;
  const security = (report.securityIssues || []).length;
  const vp = report.viewport && !report.viewport.error ? report.viewport : null;
  const viewportErr = vp ? vp.errorCount : 0;
  const viewportWarn = vp ? vp.warnCount : 0;
  const storeWarn = (report.storeKeyIssues || []).length;
  const staleTests = report.staleTests ? 1 : 0;
  const totalErrors = syntax + connErr + localErr + runtime + blankScreens + testFail + exploreErr + fieldErr + security + viewportErr + staleTests;
  return { viewportErr, viewportWarn, viewportRan: Boolean(vp), syntax, connErr, connWarn, localErr, localWarn, runtime, blankScreens, testsTotal: tests.length, testPass, testFail, testSuspect, exploreErr, exploreWarn, exploreRan: Boolean(ex), fieldErr, security, storeWarn, totalErrors };
}

// 🛡 보안 점검 중 선생님 코드(영역)의 🔴 항목. 코드에 적힌 키는 securityIssues 에 이미 있으므로 뺀다
function securityToFix(report) {
  return (report.security?.findings || []).filter((f) => f.level === 'high' && !f.builtin && f.category !== 'secret');
}

export function renderVerifyReport(report, esc, chip) {
  const c = countVerifyIssues(report);
  const pressed = Boolean(report.browser);
  const badge = c.totalErrors > 0
    ? `<span class="verify-badge err">❌ 해결할 문제 ${c.totalErrors}건 발견</span>`
    : pressed
      ? `<span class="verify-badge ok">✅ 모든 핵심 검증 통과</span>`
      : `<span class="verify-badge warn">🟡 ${esc(verifyVerdict({ ...report, ok: true }).text)}</span>`;

  const mounted = report.browser?.regionsMounted || [];
  return `
    <div class="verify-top">
      ${badge}
      <span class="muted">대상: <b>${esc(report.project || '')}</b> (${report.regions}개 영역)</span>
      <span class="spacer"></span>
      <button type="button" class="btn small" id="btnVerifyRerun">↻ 다시 검증</button>
      <button type="button" class="btn small" id="btnVerifyAutoTests" title="AI 없이 현재 HTML 요소를 분석해 영역별 기본 스모크 테스트를 생성합니다">⚡ 기본 테스트 자동 생성</button>
      <button type="button" class="btn small" id="btnVerifyAiTests" title="AI 가 앱 코드를 분석해 클릭·입력·모달 시나리오 테스트를 생성합니다">🤖 AI 테스트 생성</button>
      ${c.totalErrors > 0 || c.connWarn > 0 ? `<button type="button" class="btn small primary" id="btnVerifyFix">🔧 발견된 문제 AI 수정으로 보내기</button>` : ''}
    </div>

    <div class="usage-total">
      <div><b class="${c.syntax ? 'err' : 'ok'}">${c.syntax}</b><span>문법 · 중복 ID</span></div>
      <div><b class="${c.connErr ? 'err' : c.connWarn ? '' : 'ok'}">${c.connErr}${c.connWarn ? ` (+경고 ${c.connWarn})` : ''}</b><span>영역 연결 오류</span></div>
      <div><b class="${c.runtime ? 'err' : 'ok'}">${c.runtime}</b><span>런타임 JS 오류</span></div>
      <div><b class="${c.testFail ? 'err' : c.testsTotal ? 'ok' : ''}">${!pressed && report.testsUnchecked ? `못 돌림 ${report.testsUnchecked}개` : `${c.testPass} / ${c.testsTotal}`}${c.testSuspect ? ` (+테스트 확인 ${c.testSuspect})` : ''}</b><span>시나리오 테스트</span></div>
      <div><b class="${c.exploreErr ? 'err' : c.exploreRan ? 'ok' : ''}">${c.exploreRan ? c.exploreErr : '-'}${c.exploreWarn ? ` (+확인 ${c.exploreWarn})` : ''}</b><span>직접 조작 점검</span></div>
      ${c.fieldErr ? `<div><b class="err">${c.fieldErr}</b><span>실제 사용 오류</span></div>` : ''}
      ${c.security ? `<div><b class="err">${c.security}</b><span>보안</span></div>` : ''}
      ${c.viewportRan ? `<div><b class="${c.viewportErr ? 'err' : 'ok'}">${c.viewportErr}${c.viewportWarn ? ` (+확인 ${c.viewportWarn})` : ''}</b><span>화면 크기별</span></div>` : ''}
      <div><b class="ok">${mounted.filter((m) => m.width > 0 && m.height > 0).length} / ${mounted.length || report.regions}</b><span>렌더링된 영역</span></div>
    </div>

    ${report.staleTests ? `<div class="q-group error"><b>⚠ ${esc(report.staleTests)}</b></div>` : ''}
    ${report.browserError ? `<div class="q-group"><b>⚠ ${esc(report.browserError)}</b><div class="q-item"><span class="muted">문법·연결·로컬 실행 검사 결과는 아래에 그대로 있습니다. 단추를 눌렀을 때 실제로 되는지는 이번에 확인하지 못했으니 미리보기에서 직접 눌러 보세요.</span></div></div>` : ''}

    ${report.explore ? (report.explore.error ? `<div class="q-group"><b>🖱 직접 조작 점검을 끝내지 못했습니다</b><div class="q-item"><span class="muted">${esc(report.explore.error)}</span></div></div>` : `
      <div class="q-group ${report.explore.errorCount ? 'error' : ''}">
        <b>🖱 직접 조작 점검 — AI 테스트와 별개로 영역마다 입력·클릭·새로고침 (${report.explore.clicks}번 눌러 봄)</b>
        ${(report.explore.notes || []).map((n) => `<div class="q-item"><span class="muted">ℹ ${esc(n)}</span></div>`).join('')}
        <div class="q-item"><span class="muted">🧪 ${report.explore.seed ? (report.explore.seed.how === 'file' ? '정해 둔 점검용 예시 자료로 점검했습니다.' : `앱의 "${esc(report.explore.seed.label)}" 버튼으로 자료를 넣고 점검했습니다.`) : '빈 자료로만 점검했습니다. 자료가 있어야 보이는 화면도 보려면 예시 자료를 정해 두세요.'}</span><button type="button" class="btn small" data-open-seed>🧪 예시 자료 ${report.explore.seed?.how === 'file' ? '바꾸기' : '정하기'}</button></div>
        ${report.explore.pageErrors.map((e) => `<div class="q-item"><span class="err">❌ ${esc(e.when)}: ${esc(e.message)}</span></div>`).join('')}
        ${report.explore.regions.map((r) => {
          const bad = [
            ...r.errors.map((e) => `<span class="err">❌ ${esc(e.when)}: ${esc(e.message)}</span>`),
            ...r.reloadReverted.map((v) => `<span class="err">❌ ${esc(v.message)} (${esc(v.when)} 뒤)</span>`),
            ...(r.security || []).map((v) => `<span class="err">🔒 보안: ${esc(v.message)}</span>`),
            ...(r.warnings || []).map((v) => `<span>⚠ ${esc(v.message)}</span>`),
            ...(r.logic || []).map((v) => `<span class="${v.level === 'error' ? 'err' : ''}">🧮 ${v.level === 'error' ? '계산 오류' : '계산 확인'}: ${esc(v.when)} — ${esc(v.message)}</span>`),
            ...(r.deadButtons.length ? [`<span>⚠ 눌러도 반응 없음: ${r.deadButtons.map(esc).join(', ')}</span>`] : []),
            ...(r.reloadWarnings || []).map(() => '<span>⚠ 버튼으로 바꾼 화면이 새로고침하면 사라집니다 (일부러 저장하지 않는 거라면 괜찮음)</span>'),
          ];
          return `<div class="q-item" style="flex-wrap:wrap">${chip(r.id)}<span class="muted">입력 ${r.filled}칸 · 클릭 ${r.clicked}번</span>${bad.join('') || '<span class="ok">✓ 문제 없음</span>'}</div>`;
        }).join('')}
      </div>`) : ''}

    ${report.viewport ? (report.viewport.error ? `<div class="q-group"><b>🖥 화면 크기별 점검을 끝내지 못했습니다</b><div class="q-item"><span class="muted">${esc(report.viewport.error)}</span></div></div>` : `
      <div class="q-group ${report.viewport.errorCount ? 'error' : ''}">
        <b>🖥 화면 크기별 점검 — ${report.viewport.sizes.map((v) => `${esc(v.label)} ${v.width}×${v.height}`).join(' · ')}, ${report.viewport.plan?.length ? '탭마다 쓰는 기기 크기만' : '모든 탭'}</b>
        ${report.viewport.plan?.length ? `<div class="q-item" style="flex-wrap:wrap"><span class="muted">📱💻 ${report.viewport.plan.map((p) => `${esc(p.screen)}: ${esc(devicesText(p.devices, '·'))}`).join(' / ')}</span></div>` : ''}
        ${report.viewport.issues.map((v) => `<div class="q-item" style="flex-wrap:wrap">${v.region ? chip(v.region) : ''}<span class="muted">${esc([v.size, v.screen && (/탭$/.test(v.screen) ? v.screen : v.screen + ' 탭')].filter(Boolean).join(' · ') || '모든 크기')}</span><span class="${v.level === 'error' ? 'err' : ''}">${v.level === 'error' ? '❌' : '⚠'} ${esc(v.message)}</span></div>`).join('') || '<div class="q-item"><span class="ok">✓ 가로 스크롤·넘침·잘림·안 그려지는 그림·작은 버튼·빈 칸·경계·탭 표시 모두 문제 없음</span></div>'}
        ${report.viewport.shots?.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${report.viewport.shots.map((s) => `<a href="/api/verify-shot?file=${encodeURIComponent(s.file)}" target="_blank" title="${esc(s.size)} · ${esc(s.screen)}" style="text-align:center;font-size:11px"><img src="/api/verify-shot?file=${encodeURIComponent(s.file)}" alt="${esc(s.size)} ${esc(s.screen)} 화면" loading="lazy" style="width:160px;height:110px;object-fit:cover;object-position:top;border:1px solid #ccc;border-radius:6px;display:block"><span class="muted">${esc(s.size.split(' ').slice(0, -1).join(' '))} · ${esc(s.screen || '')}</span></a>`).join('')}</div>` : ''}
      </div>`) : ''}

    ${report.fieldErrors?.length ? `
      <div class="q-group error">
        <b>🐞 내보낸 앱을 실제로 쓰다가 난 오류 (${report.fieldErrors.length}종)</b>
        ${report.fieldErrors.map((e) => `<div class="q-item" style="flex-wrap:wrap">${e.region ? chip(e.region) : ''}<span class="err mono">${esc(e.message)}</span><span class="muted">${e.count || 1}회 · 마지막 ${esc(String(e.last || '').slice(0, 16).replace('T', ' '))}${e.recent?.length ? ` · 직전 동작: ${e.recent.map(esc).join(' → ')}` : ''}</span></div>`).join('')}
      </div>` : ''}

    ${(report.syntaxErrors?.length || report.duplicateIds?.length) ? `
      <div class="q-group error">
        <b>❌ 문법 및 중복 ID (${c.syntax}건)</b>
        ${(report.syntaxErrors || []).map((s) => `<div class="q-item">${chip(s.region)}<span class="mono">${esc(s.file)}</span><span class="err">${esc(s.error)}</span></div>`).join('')}
        ${(report.duplicateIds || []).map((d) => `<div class="q-item"><span class="mono">#${esc(d.id)}</span><span class="err">중복 영역: ${d.regions.map(esc).join(', ')}</span></div>`).join('')}
      </div>` : ''}

    ${(report.securityIssues?.length || report.storeKeyIssues?.length) ? `
      <div class="q-group ${report.securityIssues?.length ? 'error' : ''}">
        <b>🔒 보안 · 저장 키 (${(report.securityIssues || []).length + (report.storeKeyIssues || []).length}건)</b>
        ${(report.securityIssues || []).map((i) => `<div class="q-item" style="flex-wrap:wrap">${chip(i.region)}<span class="err">❌ ${esc(i.detail)}</span><span class="muted">${esc(i.fix)}</span></div>`).join('')}
        ${(report.storeKeyIssues || []).map((i) => `<div class="q-item" style="flex-wrap:wrap">${i.regions.map(chip).join('')}<span>⚠ ${esc(i.text)}</span></div>`).join('')}
      </div>` : ''}

    ${report.security?.findings?.some((f) => f.level !== 'low' && f.category !== 'secret') ? `
      <div class="q-group ${report.security.counts.high ? 'error' : ''}">
        <b>🛡 보안 점검: ${esc(report.security.label)}</b>
        ${report.security.findings.filter((f) => f.level !== 'low' && f.category !== 'secret').map((f) => `<div class="q-item" style="flex-wrap:wrap">${f.region ? chip(f.region) : `<span class="mono">${esc(f.source || '')}</span>`}<span class="${f.level === 'high' ? 'err' : ''}">${f.level === 'high' ? '🔴' : '🟠'} ${esc(f.title)}</span><span class="muted">${esc(f.fix)}</span></div>`).join('')}
        <div class="muted small-note">자세한 설명과 AI 고치기는 🛠 도구 → 🛡 보안 점검에서 볼 수 있습니다.</div>
      </div>` : ''}

    ${report.logicIssues?.length ? `
      <div class="q-group">
        <b>🧮 계산 코드 확인 (${report.logicIssues.length}건)</b>
        ${report.logicIssues.map((i) => `<div class="q-item" style="flex-wrap:wrap">${chip(i.region)}<span>⚠ ${esc(i.detail)}</span><span class="muted">${esc(i.fix)}</span></div>`).join('')}
      </div>` : ''}

    ${report.connectionIssues?.length ? `
      <div class="q-group ${c.connErr ? 'error' : ''}">
        <b>🔗 영역 간 이벤트 · 공유 상태 연결 (${report.connectionIssues.length}건)</b>
        ${report.connectionIssues.map((i) => `<div class="q-item"><span class="${i.level === 'error' ? 'err' : ''}">${i.level === 'error' ? '❌' : '⚠'} ${esc(i.text)}</span>${i.similar?.length ? `<span class="muted">후보: ${i.similar.map(esc).join(', ')}</span>` : ''}</div>`).join('')}
      </div>` : ''}

    ${report.localCompatibility ? `
      <div class="q-group ${report.localCompatibility.canRunLocally ? '' : 'error'}">
        <b>💻 파일 하나로 열 수 있나요: ${report.localCompatibility.status === 'local-ready' ? '🟢' : report.localCompatibility.status === 'internet-needed' ? '🟡' : '🔴'} ${esc(report.localCompatibility.label)}</b>
        ${(report.localCompatibility.issues || []).map((i) => `<div class="q-item">${chip(i.region)}<span class="${i.level === 'error' ? 'err' : ''}">${i.level === 'error' ? '❌' : '⚠'} ${esc(i.detail)}</span><span class="muted">${esc(i.fix)}</span></div>`).join('') || '<div class="q-item"><span class="ok">✓ 서버 없이 파일 하나로 바로 열려요.</span></div>'}
      </div>` : ''}

    ${report.browser?.runtimeErrors?.length ? `
      <div class="q-group error">
        <b>💥 브라우저 실행 중 스크립트 오류 (${report.browser.runtimeErrors.length}건)</b>
        ${report.browser.runtimeErrors.map((e) => `<div class="q-item">${e.region ? chip(e.region) : ''}<span class="err mono">${esc(e.message)}</span></div>`).join('')}
      </div>` : ''}

    ${report.browser?.gatedScreens?.length ? `
      <div class="q-group">
        <b>🔒 조건을 채워야 들어갈 수 있는 화면 (${report.browser.gatedScreens.length}개)</b>
        ${report.browser.gatedScreens.map((g) => `<div class="q-item"><span>"${esc(g.title || g.screen)}" 화면은 바로 들어가려 하면 앱이 "${esc(g.toTitle || g.to)}" 화면으로 돌려보내요.</span><span class="muted">${g.blank ? '화면만 열어 봤을 때는 아직 보이는 것이 없었어요. 조건을 채운 뒤에 그려지는 화면이면 괜찮아요.' : '문제가 아니에요. 화면만 열어서 칸이 그려졌는지 확인했어요.'} 조건을 채운 뒤의 동작은 아래 써 보는 순서가 확인해요.</span></div>`).join('')}
      </div>` : ''}

    <div class="q-group">
      <b>🧪 시나리오 동작 테스트 (${c.testPass}/${c.testsTotal} 통과)</b>
      ${(report.browser?.testResults || []).map((t) => `
        <div class="q-item" style="flex-wrap:wrap">
          <b class="${t.ok ? 'ok' : t.suspect ? '' : 'err'}">${t.ok ? '✓' : t.suspect ? '⚠' : '✗'} ${esc(t.name)}</b>
          <span class="muted">${(t.steps || []).map((s) => `${s.ok ? '✓' : '✗'} ${esc(s.msg)}`).join(' · ')}</span>
          ${t.suspect ? `<span>⚠ ${esc(t.suspect)}</span>` : ''}
        </div>`).join('') || (!pressed && report.testsUnchecked
          ? `<p class="muted small-note" style="margin:4px 0">동작 테스트 ${report.testsUnchecked}개가 있지만 이번에는 하나도 돌리지 못했습니다 (실제 브라우저 검사를 하지 못함).</p>`
          : '<p class="muted small-note" style="margin:4px 0">등록된 동작 테스트가 없습니다. 상단 "⚡ 기본 테스트 자동 생성" 또는 "🤖 AI 테스트 생성"을 눌러 추가하세요.</p>')}
    </div>

    ${mounted.length ? `
      <div class="q-group">
        <b>📐 실제 브라우저 영역 렌더링 (${mounted.length}개 영역)</b>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">
          ${mounted.map((m) => `<span class="chip">${esc(m.id)}: ${m.width}×${m.height}px</span>`).join('')}
        </div>
      </div>` : ''}
  `;
}

// 동작 테스트 실패를 선생님이 읽는 말로 (예전엔 expectValue(#measure-table-grid tbody tr:nth-child(6) input) 같은 코드가 그대로 보였음).
// 앞의 [칸ID] 는 화면에서 칸 이름으로 바뀐다 (editor.js easyWhere)
export function easyTestFail(t) {
  const fail = (t?.steps || []).find((st) => !st.ok);
  const name = String(t?.name || '써 보는 순서');
  if (!fail) return `"${name}" 순서가 기대한 대로 되지 않았어요`;
  const where = fail.region ? `[${fail.region}] ` : '';
  const m = String(fail.msg || '');
  let mm;
  let what;
  if ((mm = /^값이 "([\s\S]*)" 이 아님 \(실제: "([\s\S]*)"\)$/.exec(m))) what = `입력값이 "${mm[1]}" 이어야 하는데 "${mm[2]}" 이에요`;
  else if ((mm = /^"([\s\S]*)" 가 없음 \(실제: "([\s\S]*)"\)$/.exec(m))) what = `"${mm[1]}" 글이 보여야 하는데 없어요${mm[2] ? ` (지금 보이는 글: "${mm[2].slice(0, 40)}")` : ''}`;
  else if ((mm = /^(\d+)개가 아니라 (\d+)개$/.exec(m))) what = `${mm[1]}개가 있어야 하는데 ${mm[2]}개예요`;
  else if ((mm = /^"([\s\S]*)" 화면에 들어가지 못함 — 앱이 "([\s\S]*)" 화면으로 돌려보냄/.exec(m))) what = `"${mm[1]}" 화면에 들어가지 못했어요 (앱이 "${mm[2]}" 화면으로 돌려보냈어요)`;
  else if ((mm = /^고르기 상자에 "([\s\S]*)" 보기가 없음 \(지금 있는 보기: ([\s\S]*)\)$/.exec(m))) what = `고르기 상자에 "${mm[1]}" 보기가 없어요 (지금 있는 보기: ${mm[2].slice(0, 60)})`;
  else if ((mm = /^입력칸이 "([\s\S]*)" 값을 받지 않음/.exec(m))) what = `입력칸이 "${mm[1]}" 값을 받지 않아요`;
  else if (/^요소를 찾지 못함/.test(m)) what = '눌러 보거나 확인할 단추·칸을 찾지 못했어요';
  else if (/^요소가 보이지 않음/.test(m)) what = '보여야 할 것이 화면에 안 보여요';
  else what = m.replace(/(?:^|\s)[#.][\w-]+(?:\[[^\]]*\])?/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '기대한 대로 되지 않았어요';
  return `${where}"${name}" 순서에서 ${what}`;
}

// 최대 N회 자동 검증 후에도 통과하지 못했을 때 사용자에게 쉬운 한국어로 원인을 브리핑
// why: 끝까지 가지 않고 일찍 멈춘 까닭 (고친 뒤에도 같은 문제가 그대로라 더 고치지 않음 등). 있으면 요약에 적는다
export function buildVerifyFailureBriefing(report, checklist = [], rounds = 5, why = '') {
  const reasons = [];
  if (report) {
    for (const s of report.syntaxErrors || []) {
      reasons.push({ kind: '문법 오류', text: `[${s.region}] ${s.file}: ${s.error}` });
    }
    for (const d of report.duplicateIds || []) {
      reasons.push({ kind: '중복 ID', text: `#${d.id} 요소 ID가 여러 영역(${d.regions.join(', ')})에 겹쳐 동작이 충돌합니다.` });
    }
    for (const c of (report.connectionIssues || []).filter((i) => i.level === 'error')) {
      reasons.push({ kind: '영역 연결 불일치', text: c.text });
    }
    for (const i of report.securityIssues || []) reasons.push({ kind: '보안', text: `[${i.region}] ${i.detail}` });
    for (const v of (report.viewport && !report.viewport.error ? report.viewport.issues : []).filter((x) => x.level === 'error')) reasons.push({ kind: '화면 크기', text: `${v.region ? `[${v.region}] ` : ''}${v.size} ${v.screen || ''}: ${v.message}` });
    for (const l of (report.localCompatibility?.issues || []).filter((i) => i.level === 'error')) {
      reasons.push({ kind: '로컬 실행 불가', text: `[${l.region}] ${l.detail} — ${l.fix}` });
    }
    for (const e of report.browser?.runtimeErrors || []) {
      reasons.push({ kind: '실행 오류', text: `${e.region ? `[${e.region}] ` : ''}${e.message}` });
    }
    for (const b of report.browser?.blankScreens || []) {
      reasons.push({ kind: '빈 화면 오류', text: `"${b.title || b.screen}" 화면이 비어 있습니다 — ${b.reason}` });
    }
    for (const r of (report.explore && !report.explore.error ? report.explore.regions : [])) {
      for (const e of r.errors || []) reasons.push({ kind: '직접 조작 오류', text: `[${r.id}] ${e.when}: ${e.message}` });
      for (const v of r.reloadReverted || []) reasons.push({ kind: '새로고침 문제', text: `[${r.id}] ${v.message}` });
      for (const v of r.security || []) reasons.push({ kind: '보안', text: `[${r.id}] ${v.message}` });
      for (const v of (r.logic || []).filter((x) => x.level === 'error')) reasons.push({ kind: '계산 오류', text: `[${r.id}] ${v.when}: ${v.message}` });
    }
    for (const e of report.fieldErrors || []) reasons.push({ kind: '실제 사용 오류', text: `${e.region ? `[${e.region}] ` : ''}${e.message} (${e.count || 1}회)` });
    for (const t of (report.browser?.testResults || []).filter((x) => !x.ok && !x.suspect)) {
      const fail = (t.steps || []).find((st) => !st.ok);
      // 화면에는 쉬운 말, AI 에게 고쳐 달라고 보낼 때는 선택자까지 (fix)
      reasons.push({ kind: '동작 테스트 실패', text: easyTestFail(t), fix: `"${t.name}" — ${fail ? `${fail.action}(${fail.selector}): ${fail.msg}` : '기대 동작과 다름'}` });
    }
  }
  const unverified = (checklist || []).filter((f) => !f.verified);
  if (!reasons.length && unverified.length) {
    for (const f of unverified.slice(0, 6)) {
      reasons.push({ kind: '미확인 기능', text: `[${f.region}] ${f.name}${f.note ? ` — ${f.note}` : ' (해당 영역 코드 미구현 또는 점검 미통과)'}` });
    }
  }
  if (!reasons.length) {
    reasons.push({ kind: '점검 보류', text: '자동 점검 결과 상세 원인을 특정하지 못했습니다. 미리보기에서 직접 동작을 확인해 주세요.' });
  }
  const summary = why
    ? `${rounds}번 눌러 본 뒤 멈췄어요 — ${String(why).replace(/[.\s]+$/, '')}. 아직 남은 것은 ${reasons.length}가지예요. 미리보기에서 직접 눌러 보고, 잘 되면 그대로 쓰셔도 돼요.`
    : `자동 검증·수정을 ${rounds}회 진행했으나 ${reasons.length}건의 원인으로 최종 통과하지 못했습니다.`;
  const fixText = `다음 검증 미통과 원인을 모두 해결해 줘:\n${reasons.slice(0, 8).map((r) => `- [${r.kind}] ${r.fix || r.text}`).join('\n')}`;
  return { summary, reasons, fixText };
}
