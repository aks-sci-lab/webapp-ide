// 🗂 모든 앱 보기: 만든 앱을 한눈에 보고 열기·복사·지우기·되살리기 (Project Hub)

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
  return `<div class="proj-thumb"><div class="minis">${boxes || '<span class="muted small-note" style="padding:8px;display:block">빈 앱</span>'}</div></div>`;
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// 카드 둘째 줄: 쉬운 말로 (예전에는 "#my-app · 영역 24개 · ⑥ 자동 점검 (38/38)")
// 저장 이름(폴더 이름)은 앱 제목과 다를 때만 — 제목이 같은 앱 두 개를 가려 볼 때 씁니다
export function hubMetaLine(p) {
  const parts = [p.regionsCount ? `칸 ${p.regionsCount}개` : '아직 비어 있어요'];
  if (p.checklistTotal) parts.push(`점검 ${p.checklistVerified}/${p.checklistTotal}`);
  else if (p.regionsCount && (p.workflowStep || 1) < 6) parts.push('아직 점검 전');
  if (p.name && p.name !== (p.title || p.name)) parts.push(`저장 이름 ${p.name}`);
  return parts.join(' · ');
}

// top: 목록 맨 위에 붙일 줄 (📦 파일로 저장·불러오기 — public/backup-ui.js 의 backupBarHtml)
// fresh: 방금 파일에서 불러오거나 되살린 앱 이름들 — 🆕 표시를 붙이고 목록 맨 앞에 둔다 (어디 있는지 찾지 않아도 되게)
// trash: 지운 앱 목록 (서버 GET /api/projects/trash), trashOpen: 그 목록을 펼쳤는지
export function renderProjectHub({ current, details = [], query = '', esc, top = '', fresh = [], trash = [], trashOpen = false }) {
  const q = String(query || '').trim().toLowerCase();
  const isFresh = (p) => fresh.includes(p.name);
  const list = details.filter((p) => !q || p.name.toLowerCase().includes(q) || (p.title || '').toLowerCase().includes(q))
    .map((p, i) => ({ p, i })).sort((a, b) => (isFresh(b.p) - isFresh(a.p)) || (a.i - b.i)).map((x) => x.p);

  return `${top}
    <div class="actions" style="margin-bottom:8px">
      <input type="text" id="hubSearch" value="${esc(query)}" placeholder="앱 이름으로 찾기…" style="flex:1;min-width:180px" autocomplete="off">
      <button type="button" class="btn primary small" id="hubNewProj">＋ 새 앱</button>
    </div>
    <div class="proj-grid">
      ${list.map((p) => {
        const isCur = p.name === current;
        const title = p.title || p.name;
        return `<div class="proj-card ${isCur ? 'current' : ''}${isFresh(p) ? ' fresh' : ''}">
          ${miniGridHtml(p, esc)}
          <div class="proj-meta">
            <div class="proj-title-row">
              <b>${esc(title)}</b>
              ${isFresh(p) ? '<span class="badge-soft fresh">🆕 방금 들어옴</span>' : ''}
              ${isCur ? '<span class="badge-soft">지금 열린 앱</span>' : ''}
              ${p.deployReady ? (p.verifyPressed === false ? '<span class="badge-soft" title="글로 하는 검사만 통과했어요. 실제로 눌러 보는 검사는 하지 못했어요">🟡 글로만 점검</span>' : '<span class="badge-soft" style="color:var(--ok)">✅ 점검 통과</span>') : ''}
            </div>
            <div class="muted small-note">${esc(hubMetaLine(p))}</div>
            ${p.updatedAt ? `<div class="muted" style="font-size:11px">마지막으로 고친 때 ${esc(fmtDate(p.updatedAt))}</div>` : ''}
          </div>
          <div class="actions">
            <button type="button" class="btn small ${isCur ? 'ghost' : 'primary'}" data-hub-open="${esc(p.name)}" ${isCur ? 'disabled' : ''}>${isCur ? '열려 있음' : '열기'}</button>
            <a href="/preview?project=${encodeURIComponent(p.name)}" target="_blank" class="btn small ghost" title="지금 하던 일은 그대로 두고 새 창에서 이 앱을 봐요">👁 미리보기 ↗</a>
            <span class="spacer"></span>
            <button type="button" class="btn small ghost" data-hub-backup="${esc(p.name)}" data-hub-title="${esc(title)}" title="이 앱을 파일 하나로 저장 (다른 컴퓨터·브라우저로 옮기거나 남겨 두기)">💾 파일로</button>
            <button type="button" class="btn small ghost" data-hub-clone="${esc(p.name)}" title="이 앱과 똑같은 앱을 하나 더 만들어요">복사</button>
            <button type="button" class="btn small ghost danger" data-hub-del="${esc(p.name)}" title="이 앱 지우기 (바로 없어지지 않고 아래 🗑 지운 앱에 남아요)">지우기</button>
          </div>
        </div>`;
      }).join('') || '<p class="muted">그 이름의 앱이 없어요.</p>'}
    </div>
    ${trash.length ? `<div class="hub-trash${trashOpen ? ' open' : ''}">
      <button type="button" class="btn small ghost" id="hubTrashToggle" aria-expanded="${trashOpen ? 'true' : 'false'}">🗑 지운 앱 ${trash.length}개 ${trashOpen ? '접기 ▴' : '보기 ▾'}</button>
      ${trashOpen ? `<ul class="hub-trash-list">${trash.map((t) => `<li>
        <span class="hub-trash-name"><b>${esc(t.title || t.name)}</b> <span class="muted">${esc([t.regionsCount ? `칸 ${t.regionsCount}개` : '빈 앱', t.deletedAt ? `지운 때 ${fmtDate(t.deletedAt)}` : ''].filter(Boolean).join(' · '))}</span></span>
        <button type="button" class="btn small" data-hub-untrash="${esc(t.id)}">↩ 되살리기</button>
      </li>`).join('')}</ul>` : ''}
    </div>` : ''}`;
}
