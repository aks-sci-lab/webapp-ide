// ↩ 되돌리기 창 (쉬운 모드·전문가 모드 공용, editor.js 는 연결만)
//  - 예전: "가장 최근 백업으로 되돌릴까요?" 한 줄만 묻고 앱 전체를 그 백업으로 바꿨다.
//    칸 자리를 바꾼 것처럼 백업이 없던 일을 한 뒤에 누르면, 방금 일이 아니라 한참 전으로 돌아가 새로 만든 화면이 통째로 사라졌다.
//  - 지금: 어느 때로 돌아갈지 차례로 보여 주고(방금 한 일이 맨 위), 누르기 전에 "되돌리면 무엇이 달라지는지"를 칸 이름으로 알려 준다.
//    되돌린 뒤에는 같은 창 맨 위에 "↪ 되돌리기 취소"가 생긴다 (전문가 모드 🛠 도구에만 있던 길).
import { api, esc, toast } from './ui-core.js';
import { undoPoints, undoPointText, redoPointText, whenText, diffLines } from './undo-points.js';

let win = null;
export async function openUndo() {
  if (win?.open) return;
  let list = [];
  try {
    ({ list } = await api('GET', '/api/snapshots'));
  } catch (e) {
    return toast(e.message, true);
  }
  const points = undoPoints(list);
  if (!points.length) return toast('아직 되돌릴 것이 없어요. 앱을 만들거나 고치면 그 전 상태가 여기에 쌓여요', true);

  win?.remove();
  const d = document.createElement('dialog');
  win = d;
  d.className = 'undo-win';
  d.innerHTML = `<h3>↩ 되돌리기</h3>
    <p class="undo-lead">어느 때로 돌아갈지 골라 주세요. <b>고른 때보다 뒤에 한 일은 모두 취소</b>돼요.</p>
    <div class="undo-list" role="radiogroup" aria-label="돌아갈 때"></div>
    <div class="undo-diff" aria-live="polite"></div>
    <menu><button type="button" data-undo-close>닫기</button><button type="button" class="primary" data-undo-go disabled>이때로 되돌리기</button></menu>`;
  document.body.appendChild(d);
  const listEl = d.querySelector('.undo-list');
  const diffEl = d.querySelector('.undo-diff');
  const go = d.querySelector('[data-undo-go]');
  const diffs = new Map(); // id → diff 답 (같은 것을 두 번 묻지 않게)
  let picked = null;
  let shown = 6;

  const getDiff = async (id) => {
    if (!diffs.has(id)) diffs.set(id, await api('GET', `/api/snapshots/${encodeURIComponent(id)}/diff`).catch((e) => ({ error: e.message })));
    return diffs.get(id);
  };
  const drawList = () => {
    // 맨 위가 "되돌리기 전 자동 저장"이면 방금 한 일이 되돌리기였다는 뜻 → "되돌리기 취소"로 보여 준다
    listEl.innerHTML = points.slice(0, shown).map((p, i) => {
      const same = diffs.get(p.id)?.same;
      const cancel = p.redo && i === 0;
      const name = cancel ? '↪ 되돌리기 취소 — 방금 되돌리기 전으로 다시 돌아가기' : p.redo ? redoPointText(p.label) : undoPointText(p.label);
      return `<button type="button" role="radio" class="undo-pt ${picked === p.id ? 'on' : ''} ${cancel ? 'redo' : ''}" aria-checked="${picked === p.id}" data-undo-id="${esc(p.id)}" ${same ? 'disabled' : ''}>
        <span class="undo-when">${esc(whenText(p.createdAt))}</span>
        <span class="undo-what">${esc(name)}${same ? ' <i>(지금과 같아요)</i>' : ''}</span></button>`;
    }).join('') + (points.length > shown ? `<button type="button" class="undo-more" data-undo-more>더 예전 것 보기 (${points.length - shown}개)</button>` : '');
  };
  const pick = async (id) => {
    picked = id;
    drawList();
    listEl.querySelector('.undo-pt.on')?.scrollIntoView({ block: 'nearest' }); // 고른 것이 목록 아래에 가려 있지 않게
    go.disabled = true;
    diffEl.innerHTML = '<p class="undo-wait">되돌리면 무엇이 달라지는지 보는 중…</p>';
    const df = await getDiff(id);
    if (picked !== id) return;
    if (df.error) {
      diffEl.innerHTML = `<p class="undo-wait">달라지는 것을 미리 보지 못했어요 (${esc(df.error)}). 그래도 되돌릴 수는 있어요.</p>`;
      go.disabled = false;
      return;
    }
    if (df.same) {
      diffEl.innerHTML = '<p class="undo-wait">지금과 똑같은 상태예요. 되돌릴 것이 없어요.</p>';
      drawList();
      return;
    }
    const lines = diffLines(df);
    // 맨 위의 "되돌리기 취소"를 골랐으면 말도 그에 맞게 (되돌리는 것이 아니라 방금 되돌린 것을 무르는 일)
    const cancel = points[0]?.redo && points[0].id === id;
    diffEl.innerHTML = `<p class="undo-diff-h">${cancel ? '되돌리기를 취소하면 (방금 되돌리기 전으로 돌아가면)' : '이때로 되돌리면'}</p><ul>${lines.map((l) => `<li class="${l.warn ? 'warn' : ''}">${esc(cancel ? l.text.replace(/그때로 돌아가요/g, '되돌리기 전으로 돌아가요') : l.text)}</li>`).join('')}</ul>
      <p class="undo-note">${cancel ? '취소한 뒤에도 이 창에서 다시 되돌릴 수 있어요.' : '지금 상태도 따로 남겨 두니, 마음이 바뀌면 이 창 맨 위의 <b>↪ 되돌리기 취소</b>로 다시 돌아올 수 있어요.'}</p>`;
    go.textContent = cancel ? '되돌리기 취소하기' : '이때로 되돌리기';
    go.disabled = false;
  };

  d.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if ('undoClose' in b.dataset) return d.close();
    if ('undoMore' in b.dataset) { shown += 12; return drawList(); }
    if (b.dataset.undoId) return pick(b.dataset.undoId);
    if ('undoGo' in b.dataset && picked) {
      go.disabled = true;
      const p = points.find((x) => x.id === picked);
      try {
        await api('POST', `/api/snapshots/${encodeURIComponent(picked)}/restore`);
        // 화면을 새로 읽은 뒤에도 무엇을 했는지 알려 준다
        try { sessionStorage.setItem('ide-undo-done', p?.redo ? '되돌리기를 취소하고 그 전으로 다시 돌아왔어요' : `"${undoPointText(p?.label || '')}" 때로 되돌렸어요. 마음이 바뀌면 ↩ 되돌리기 → 되돌리기 취소`); } catch {}
        d.close();
        toast('되돌렸어요. 화면을 다시 읽는 중…');
        setTimeout(() => location.reload(), 400);
      } catch (e) {
        go.disabled = false;
        toast(e.message, true);
      }
    }
  });
  d.addEventListener('close', () => { d.remove(); if (win === d) win = null; });
  drawList();
  d.showModal();

  // 처음 고를 것: 방금 한 일(지금과 다른 가장 새 지점). 되돌리기 취소 지점은 저절로 고르지 않는다
  for (const p of points.filter((x) => !x.redo).slice(0, 6)) {
    const df = await getDiff(p.id);
    if (!d.isConnected) return;
    if (df.error || !df.same) { if (!picked) await pick(p.id); return; }
    drawList();
  }
  if (!picked) diffEl.innerHTML = '<p class="undo-wait">가까운 때는 모두 지금과 같은 상태예요. 더 예전으로 가려면 위에서 골라 주세요.</p>';
}

// 되돌린 뒤 화면을 새로 읽었을 때 한 번 알려 주기
export function initUndo() {
  let note = '';
  try {
    note = sessionStorage.getItem('ide-undo-done') || '';
    sessionStorage.removeItem('ide-undo-done');
  } catch {}
  if (note) setTimeout(() => toast(`↩ ${note}`), 600);
}
