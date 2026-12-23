// 멀티 프로젝트 선택 & 시각 대시보드 (Project Hub)
import { WF_STEPS } from './workflow-panel.js';

function miniGridHtml(p, esc) {
  const cols = Math.max(1, Number(p.grid?.cols) || 12);
  const rows = Math.max(1, Number(p.grid?.rows) || 12);
  const boxes = (p.regions || []).map((r) => {
    const left = (r.x / cols) * 100;
    const top = (r.y / rows) * 100;
    const width = (r.w / cols) * 100;
    const height = (r.h / rows) * 100;
    return `<div class="mini" style="--c:${r.color || '#5b5bd6'};left:${left}%;top:${top}%;width:${width}%;height:${height}%"><span>${esc(r.title || r.id)}</span></div>`;
  }).join('');
  return `<div class="proj-thumb"><div class="minis">${boxes || '<span class="muted small-note" style="padding:8px;display:block">빈 캔버스</span>'}</div></div>`;
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// top: 목록 맨 위에 붙일 줄 (📦 파일로 저장·불러오기 — public/backup-ui.js 의 backupBarHtml)
// fresh: 방금 파일에서 불러온 앱 이름들 — 🆕 표시를 붙이고 목록 맨 앞에 둔다 (불러온 앱이 어디 있는지 찾지 않아도 되게)
export function renderProjectHub({ current, details = [], query = '', esc, top = '', fresh = [] }) {
  const q = String(query || '').trim().toLowerCase();
  const isFresh = (p) => fresh.includes(p.name);
  const list = details.filter((p) => !q || p.name.toLowerCase().includes(q) || (p.title || '').toLowerCase().includes(q))
    .map((p, i) => ({ p, i })).sort((a, b) => (isFresh(b.p) - isFresh(a.p)) || (a.i - b.i)).map((x) => x.p);
  const stepLabel = (n) => WF_STEPS.find((s) => s.n === n)?.short || '① 워크로드';

  return `${top}
    <div class="actions" style="margin-bottom:8px">
      <input type="text" id="hubSearch" value="${esc(query)}" placeholder="프로젝트 이름·제목 검색…" style="flex:1;min-width:180px" autocomplete="off">
      <button type="button" class="btn primary small" id="hubNewProj">＋ 새 프로젝트</button>
    </div>
    <div class="proj-grid">
      ${list.map((p) => {
        const isCur = p.name === current;
        return `<div class="proj-card ${isCur ? 'current' : ''}${isFresh(p) ? ' fresh' : ''}">
          ${miniGridHtml(p, esc)}
          <div class="proj-meta">
            <div class="proj-title-row">
              <b>${esc(p.title || p.name)}</b>
              ${isFresh(p) ? '<span class="badge-soft fresh">🆕 방금 불러옴</span>' : ''}
              ${isCur ? '<span class="badge-soft">현재 열림</span>' : ''}
              ${p.deployReady ? (p.verifyPressed === false ? '<span class="badge-soft" title="글로 하는 검사만 통과했어요. 실제로 눌러 보는 검사는 하지 못했어요">🟡 코드만 점검</span>' : '<span class="badge-soft" style="color:var(--ok)">✅ 검증 통과</span>') : ''}
            </div>
            <div class="muted small-note mono">#${esc(p.name)} · 영역 ${p.regionsCount}개 · ${esc(stepLabel(p.workflowStep))}${p.checklistTotal ? ` (${p.checklistVerified}/${p.checklistTotal})` : ''}</div>
            ${p.updatedAt ? `<div class="muted" style="font-size:11px">수정: ${esc(fmtDate(p.updatedAt))}</div>` : ''}
          </div>
          <div class="actions">
            <button type="button" class="btn small ${isCur ? 'ghost' : 'primary'}" data-hub-open="${esc(p.name)}" ${isCur ? 'disabled' : ''}>${isCur ? '열려 있음' : '열기'}</button>
            <a href="/preview?project=${encodeURIComponent(p.name)}" target="_blank" class="btn small ghost" title="현재 작업을 바꾸지 않고 새 창에서 이 프로젝트 미리보기">👁 미리보기 ↗</a>
            <span class="spacer"></span>
            <button type="button" class="btn small ghost" data-hub-backup="${esc(p.name)}" data-hub-title="${esc(p.title || p.name)}" title="이 앱을 파일 하나로 저장 (다른 컴퓨터·브라우저로 옮기거나 남겨 두기)">💾 파일로</button>
            <button type="button" class="btn small ghost" data-hub-clone="${esc(p.name)}" title="이 프로젝트 복제">복제</button>
            <button type="button" class="btn small ghost danger" data-hub-del="${esc(p.name)}" title="이 프로젝트 삭제 (.trash 이동)">삭제</button>
          </div>
        </div>`;
      }).join('') || '<p class="muted">조건에 맞는 프로젝트가 없습니다.</p>'}
    </div>`;
}
