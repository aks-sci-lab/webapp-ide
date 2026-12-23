// ✨ 꼼꼼하게 만들기 — 화면 쪽 (서버: lib/quality.js, /api/quality/*)
// ① 만들기 전에 📋 전문가 설계서를 받아 요청서에 붙이고, ② 다 만든 뒤 🔍 통째로 보고 다듬기를 몇 바퀴 돌린다.
// 다듬기 한 바퀴 = 검토자 AI 가 앱 전체 코드·화면 그림을 보고 고칠 곳을 주면 → 기존 계획 실행기(runSteps)가 칸마다 고치고 점검.
// 새 창을 만들지 않고 🧭 길잡이의 "만드는 중" 단계 글과 "원하는 대로 됐나요?" 화면에 붙는다.

const KEY = 'gd-quality';
export const qualityOn = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
export const setQualityOn = (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {} };
export const DEFAULT_ROUNDS = 2;

// 요청서 → 설계서를 붙인 요청서 (실패하면 그대로)
export async function qualityBrief(api, workload, onStage = () => {}) {
  onStage('📋 전문가 설계서를 쓰는 중… (잘 만든 앱이 꼭 갖출 것을 먼저 정해요)');
  try {
    const r = await api('POST', '/api/quality/brief', { workload });
    return { workload: r.workload || workload, brief: r.brief || null, note: r.note || '' };
  } catch (e) {
    return { workload, brief: null, note: `설계서를 받지 못해 요청서 그대로 만들어요 (${String(e.message || e).slice(0, 80)})` };
  }
}

// 다듬기 바퀴: 검토 → 고칠 곳이 있으면 runSteps(steps, request) → 다음 바퀴. 점수가 더 오르지 않거나 다 되면 멈춘다.
// onReview(review, round): 살펴본 결과가 올 때마다 (🔭 만드는 중 진행판의 "방금 한 일")
export async function qualityPolish({ api, rounds = DEFAULT_ROUNDS, runSteps, onStage = () => {}, aborted = () => false, startRound = 1, onReview = () => {} }) {
  const reviews = [];
  // rounds 번 고치고, 마지막에 한 번 더 살펴 점수만 남긴다 (고친 결과를 재려고)
  for (let round = startRound; round <= startRound + rounds; round++) {
    if (aborted()) break;
    // 🌐 웹 버전은 화면을 찍을 수 없어 그림 없이 코드만 본다 → "화면을 살펴본다"고 하지 않는다
    const web = typeof window !== 'undefined' && window.__WEB_STANDALONE__;
    onStage(round === startRound + rounds ? '🔍 다듬은 결과를 마지막으로 살펴보는 중…' : web ? `🔍 다듬기 ${round}번째: 앱 전체 코드를 살펴보는 중… (웹 버전에서는 화면 그림은 못 봐요)` : `🔍 다듬기 ${round}번째: 앱 전체와 휴대폰·컴퓨터 화면을 살펴보는 중…`);
    let r;
    try {
      r = await api('POST', '/api/quality/review', { round });
    } catch (e) {
      reviews.push({ round, error: String(e.message || e) });
      break;
    }
    reviews.push(r.review);
    try { onReview(r.review, round); } catch {}
    const prev = reviews.at(-2);
    if (r.review.done || !r.steps.length || round === startRound + rounds) break;
    // 앞 바퀴보다 점수가 떨어졌으면 더 돌리지 않는다 (고칠수록 나빠지는 것을 막음 — 되돌리기는 🕘 백업에 있음)
    if (prev?.avg != null && r.review.avg != null && r.review.avg < prev.avg - 0.5) break;
    if (aborted()) break;
    onStage(`🔧 다듬기 ${round}번째: ${r.steps.length}곳 고치는 중… (${r.review.issues.slice(0, 2).map((i) => i.problem).filter(Boolean).join(' / ').slice(0, 80)})`);
    await runSteps(r.steps, r.request, r.newRegions || []);
  }
  return reviews;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 길잡이 "원하는 대로 됐나요?" 위에 붙는 작은 카드: 설계서 몇 개 중 몇 개 됐는지 + 점수 변화
// opts.done: 다 만든 뒤(확인 단계)에 부름 — 검토가 한 번도 없으면 "다 만든 뒤 확인해요" 대신 아직 확인 안 했다고 (이어서 만들기는 검토를 건너뜀)
export function qualitySummaryHtml(q, opts = {}) {
  const reviews = (q?.reviews || []).filter((r) => r && !r.error);
  if (!q?.brief && !reviews.length) return '';
  const total = q?.brief?.mustHave?.length || 0;
  const last = reviews.at(-1);
  const first = reviews[0];
  const met = last ? last.met.length : 0;
  // 꼭 갖출 것의 절반 넘게 확인하지 못했으면 점수는 어림값이다 → "7.6 → 8.2"처럼 좋아진 것으로 보여 주지 않는다 (10개 중 1개만 확인하고도 점수가 올랐다 — 2026-12-22)
  const rough = Boolean(last && total && (last.unsure || []).length * 2 > total);
  const trend = rough ? (last?.avg ?? '') : reviews.length > 1 && first.avg != null && last.avg != null ? `${first.avg} → ${last.avg}` : last?.avg ?? '';
  // 검토자가 화면 그림을 봤는지 (못 봤으면 휴대폰·모양 점수는 코드로 짐작한 것)
  const sawShots = last ? (last.seeShots ? last.seeShots !== 'none' : last.images > 0) : true;
  const what = (id) => q.brief?.mustHave?.find((m) => m.id === id)?.what;
  const missing = (last?.missing || []).map(what).filter(Boolean);
  // 코드에는 있는데 자동 점검으로 확인하지 못한 것 ("아직"이라고 하면 믿을 수 없어서 따로)
  const unsure = (last?.unsure || []).map(what).filter(Boolean);
  return `<div class="gd-quality-card">
    <b>✨ 꼼꼼하게 만들기</b>
    <span>${total ? (reviews.length ? `꼭 갖출 것 ${total}가지 가운데 <b>${met}가지</b>를 AI 가 앱에서 확인했어요` : (opts.done ? `설계서에 꼭 갖출 것 ${total}가지를 적었어요 · 아직 AI 가 앱에서 하나씩 확인하지는 않았어요 (✨ 한 번 더 다듬기를 누르면 확인해요)` : `설계서에 꼭 갖출 것 ${total}가지를 적었어요 · 다 만든 뒤 AI 가 하나씩 확인해요`)) : ''}${trend !== '' ? ` · 검토 점수 <b>${esc(trend)}</b>/10${rough ? ' (확인하지 못한 것이 많아 어림값이에요)' : ''}` : ''}${reviews.length ? ` · 다듬기 ${reviews.length}번` : ''}</span>
    ${reviews.length && !sawShots ? '<small>이번에는 화면 그림 없이 코드만 보고 살폈어요 — 잘림·겹침은 미리보기에서 직접 봐 주세요.</small>' : ''}
    ${missing.length ? `<small>아직 안 된 것: ${missing.slice(0, 3).map(esc).join(' / ')}</small>` : ''}
    ${unsure.length ? `<small>만들어 두었지만 자동 점검으로는 확인하지 못했어요 — 미리보기에서 한 번 눌러 보세요: ${unsure.slice(0, 3).map(esc).join(' / ')}</small>` : ''}
  </div>`;
}
