// 🧠 큰 AI 에게 통째로 맡기기 — 결과를 글로 바꾸는 곳과 답 읽기 (화면 없이도 도는 순수 함수라 시험이 바로 부름).
// 창은 agent-ui.js, 서버 쪽은 lib/agent-mode.js
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 바뀐 칸 이름: 화면이 여러 개면 "화면 이름 · 칸 이름" (화면마다 있는 "위 탭"이 이름만 네 번 나와 어느 화면인지 알 수 없었다)
export const placeName = (g) => `${g.screen ? `${g.screen} · ` : ''}${g.title || g.id}`;

export function resultHtml(r) {
  const parts = [];
  if (r.regions?.length) {
    parts.push(`<h4>바뀐 곳</h4><ul class="agent-changed">${r.regions.map((g) => `<li><b>${esc(placeName(g))}</b></li>`).join('')}</ul>`);
  } else {
    parts.push('<p>바뀐 곳이 없어요.</p>');
  }
  if (r.restoredRegions?.length) parts.push(`<p class="agent-warn">자동 검사를 통과하지 못해 원래대로 둔 곳: ${(r.restoredTitles?.length ? r.restoredTitles : r.restoredRegions).map(esc).join(', ')}</p>`);
  // 무엇을 원래대로 돌렸는지도 알려 준다 (개수만 보여 줘서 큰 AI 가 한 일 가운데 무엇이 빠졌는지 알 수 없었다)
  if (r.reverted?.length) {
    const notes = r.revertedNotes?.length ? r.revertedNotes : [];
    parts.push(`<div class="agent-reverted muted">큰 AI 가 고치면 안 되는 곳 ${r.reverted.length}군데를 건드려서 원래대로 돌렸어요.${notes.length ? `<ul>${notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>`);
  }
  if (r.error) parts.push(`<p class="agent-warn">중간에 멈춘 일: ${esc(r.error)}</p>`);
  if (r.summary) parts.push(`<details class="agent-summary" open><summary>큰 AI 의 설명</summary><div>${esc(r.summary).replace(/\n/g, '<br>')}</div></details>`);
  if (r.snapshotId) parts.push(`<div class="agent-actions"><button type="button" class="btn" data-agent-undo="${esc(r.snapshotId)}">↩ 되돌리기 (맡기기 전으로)</button><button type="button" class="btn ghost" data-agent-close>확인</button></div>`);
  return parts.join('');
}

// 답을 한 줄씩 읽는다. 시작도 못 하고 거절된 답(다른 창이 다른 앱을 열어 둠·웹 버전에서는 안 됨)은 줄바꿈 없는 한 덩어리로 오므로
// 그 글을 그대로 오류로 알린다 (예전에는 한 줄도 읽지 못해 빈 줄만 남고 아무 말이 없었다)
export async function readRunStream(res, onLine) {
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || data.message || `맡기지 못했어요 (${res.status})`);
  }
  if (!res.body) throw new Error('서버와 연결하지 못했어요');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const take = (line) => { if (line.trim()) { try { onLine(JSON.parse(line)); } catch {} } };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      take(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
    }
  }
  take(buf + dec.decode());
}

// 대화 기록에 남길 한 줄
export function noteText(request, r) {
  const said = String(request || '').replace(/\s+/g, ' ').trim();
  const head = `🧠 큰 AI 에게 통째로 맡겼어요 ("${said.length > 80 ? `${said.slice(0, 80)}…` : said}")`;
  if (!r.changed?.length) return `${head}: 바뀐 곳이 없어요.${r.error ? ` ${r.error}` : ''}`;
  const names = (r.regions || []).map(placeName);
  const tail = [
    r.restoredRegions?.length ? `검사를 통과하지 못해 원래대로 둔 곳 ${r.restoredRegions.length}군데` : '',
    r.reverted?.length ? `고치면 안 되는 곳 ${r.reverted.length}군데는 원래대로 돌림` : '',
  ].filter(Boolean).join(', ');
  return `${head}: ${names.length}곳을 고쳤어요 — ${names.slice(0, 8).join(', ')}${names.length > 8 ? ` 밖에 ${names.length - 8}곳` : ''}.${tail ? ` (${tail})` : ''} 되돌리려면 ↩ 되돌리기에서 맡기기 전으로 돌아가요.`;
}
