// ⚡ 빠르게 (미리 만든 실험 부품): 길잡이 요청서 화면의 켜고 끄기 카드 + 만들기 흐름.
// 🧪 실험 틀 요청서가 부품만으로 되면(public/lab-parts.js 의 labPartsPlan) 화면 설계·칸 나누기·칸 코드를 AI 없이 바로 씁니다
// (서버 POST /api/lab-parts/apply). 그 뒤에는 자동 점검만 하고, AI 가 필요한 점검(써 보는 순서 만들기·고치기)은 AI 가 있을 때만.
// 처음에는 꺼져 있습니다 (🎓 연수 2027-01-19 전에 주인이 기본값을 정함 → LAB_FAST_DEFAULT). 고른 것은 이 기기에 기억합니다.
import { labPartsPlan } from './lab-parts.js';

export const LAB_FAST_DEFAULT = false;
const KEY = 'ide-lab-fast';

export const labFastOn = () => {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? LAB_FAST_DEFAULT : v === '1';
  } catch { return LAB_FAST_DEFAULT; }
};
export const setLabFastOn = (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {} };

// 실험 수업 요청서가 아니면 null (카드를 보이지 않음)
export function labFastPlan(spec) {
  if (!spec || spec.kind !== 'lab') return null;
  try { return labPartsPlan(spec); } catch { return { ok: false, reasons: ['미리 만든 부품을 확인하지 못했어요.'], uncovered: [] }; }
}
// 이번 만들기를 빠른 길로 할지: 켜져 있고 요청서가 부품만으로 될 때만
export const labFastActive = (spec) => labFastOn() && Boolean(labFastPlan(spec)?.ok);

// 카드 모양 (길잡이 창과 같은 밝은 바탕). css 파일을 따로 두지 않고 처음 그릴 때 한 번 넣는다
const CSS = `.lf-card { display: flex; gap: 10px; align-items: center; margin: 12px 0; padding: 10px 12px; border: 1px solid #d8dce5; border-radius: 12px; background: #fff; }
.lf-card.on { border-color: #f08c00; background: #fff8e6; }
.lf-card.off { display: block; color: #666; font-size: 13px; background: #f6f7f9; }
.lf-toggle { flex: none; position: relative; width: 48px; height: 28px; border: 0; border-radius: 14px; background: #c9ced6; cursor: pointer; padding: 0; }
.lf-card.on .lf-toggle { background: #f08c00; }
.lf-knob { position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: left .15s; }
.lf-card.on .lf-knob { left: 23px; }
.lf-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 13px; color: #444; }
.lf-text b { font-size: 14px; color: #222; }
.lf-text small { font-weight: 400; color: #777; }`;
function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById('lab-fast-css')) return;
  const st = document.createElement('style');
  st.id = 'lab-fast-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

// 요청서 화면에 붙는 카드. esc 는 화면의 글 바꾸기 함수
export function labFastHtml(spec, esc) {
  const plan = labFastPlan(spec);
  if (!plan) return '';
  ensureStyle();
  if (!plan.ok) {
    return `<p class="lf-card off" role="note">⚡ 빠르게 만들기(미리 만든 실험 부품)는 이 요청서로는 쓸 수 없어요. ${esc(plan.reasons[0] || '')}</p>`;
  }
  const on = labFastOn();
  return `<div class="lf-card ${on ? 'on' : ''}">
    <button type="button" class="lf-toggle" data-gd="toggleLabFast" role="switch" aria-checked="${on}"><span class="lf-knob"></span></button>
    <div class="lf-text"><b>⚡ 빠르게 <small>(미리 만든 실험 부품)</small></b>
      <span>${on
        ? '켜짐: 화면 4개를 AI 없이 바로 만들고 점검만 해요. AI 가 연결되지 않아도 돼요. (꼼꼼하게 다듬기는 하지 않아요)'
        : '켜면 화면 설계·칸 만들기를 AI 없이 바로 해서 훨씬 빨리 만들어요.'}</span></div>
  </div>`;
}

// 만들기 흐름 (editor.js 의 guideBuild 가 부름). d 는 편집기가 넘기는 작은 함수들
export async function runLabPartsBuild(d, onStage, { aiReady = false } = {}) {
  const { proj } = d;
  const stopped = () => Object.assign(new Error('중단됨'), { name: 'AbortError' });
  proj.wfBusy = true;
  d.startWfProgress('⚡ 미리 만든 부품으로 칸을 만드는 중…');
  onStage?.(proj.wfProgress?.label);
  try {
    const r = await d.api('POST', '/api/lab-parts/apply', {}, proj.wfAbortCtrl?.signal);
    if (proj.wfAborted) throw stopped();
    d.afterLayout(r);
    await d.loadAll();
    d.liveNews('⚡', `미리 만든 부품으로 칸 ${r.regions.length}개를 AI 없이 바로 만들었어요`);
  } finally {
    d.stopWfProgress();
    proj.wfBusy = false;
  }
  d.renderAll();
  if (proj.wfAborted) throw stopped();
  // 점검: AI 가 있으면 평소와 같은 두 단계 점검(고치기 포함), 없으면 AI 가 필요 없는 빠른 점검만
  proj.wfBusy = true;
  try {
    if (aiReady) {
      await d.verifyWithAi();
    } else {
      d.startWfProgress('⚡ 앱이 열리고 단추가 이어지는지 빠르게 보는 중…');
      onStage?.(proj.wfProgress?.label);
      await d.api('POST', '/api/tests/auto', { append: false }).catch(() => {});
      if (proj.wfAborted) throw stopped();
      const vr = await d.api('POST', '/api/workflow/verify-features', { runBrowser: true });
      d.afterVerify(vr);
      d.notify('AI 가 연결되지 않아 안 되는 곳 고치기와 실제로 써 보는 점검은 건너뛰었어요. ⚙️ 설정에서 AI 를 연결하면 "한 번 더 다듬기"로 할 수 있어요.');
    }
  } finally {
    d.stopWfProgress();
    proj.wfBusy = false;
  }
  if (proj.wfAborted) throw stopped();
}
