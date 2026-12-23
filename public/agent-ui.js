// 🧠 큰 AI 에게 통째로 맡기기: 가운데 뜨는 창 하나 (제목 줄을 끌어 옮김 · 서버 쪽: lib/agent-mode.js · /api/agent/*)
// 입구: 위 막대 #btnAgent (쉬운 모드에서는 ⋯ 더 보기 카드). 무엇을 더 좋게 할지 적거나 보기를 누르고 [맡기기] →
// 진행 줄이 흐르고 → 바뀐 곳 목록 + ↩ 되돌리기 (시작 전 자동 저장으로)
import { $, esc, toast } from './ui-core.js';
import { movable, recenter } from './float-win.js';
import { readRunStream, resultHtml, noteText } from './agent-result.js';

export const AGENT_EXAMPLES = [
  '요청서에 있는 기능을 모두 갖추고 휴대폰에서 보기 좋게 다듬어 줘',
  '버튼과 글씨를 크게, 색은 차분하게 맞춰서 처음 보는 사람도 쓰기 쉽게 해 줘',
  '칸끼리 서로 잘 이어지게 고치고, 빈 칸·잘못된 숫자를 넣어도 멈추지 않게 해 줘',
];

let hooks = {};
let root = null;
let busy = false;

function sheetHtml() {
  return `<div class="agent-scrim"></div>
  <div class="agent-sheet" role="dialog" aria-label="큰 AI 에게 통째로 맡기기">
    <div class="agent-grab" title="끌어서 옮기기 · 두 번 누르면 가운데로"></div>
    <div class="agent-head"><b>🧠 큰 AI 에게 통째로 맡기기</b><button type="button" class="btn tiny ghost" data-agent-close>닫기</button></div>
    <div class="agent-body"></div>
  </div>`;
}

function formHtml(ready) {
  if (!ready?.ok) {
    return `<p class="agent-lead">${esc(ready?.message || '지금은 쓸 수 없어요.')}</p>
      <p class="muted">PC 에 로그인한 Claude Code · Codex · Gemini CLI 같은 구독 AI 가 앱 전체를 한꺼번에 보고 직접 고쳐요. 칸마다 따로 고치는 것보다 앞뒤가 잘 맞는 앱이 나와요.</p>
      <div class="agent-actions"><button type="button" class="btn primary" data-agent-settings>⚙️ AI 연결 설정 열기</button></div>`;
  }
  return `<p class="agent-lead">앱 전체를 한꺼번에 보는 큰 AI(${esc(ready.label)})에게 맡겨요. 시작 전 모습은 자동으로 저장되고, 고치면 안 되는 곳을 건드리면 제작기가 원래대로 돌려요.</p>
    <label class="agent-label" for="agentRequest">무엇을 더 좋게 할까요?</label>
    <textarea id="agentRequest" rows="3" placeholder="예: 요청서 기능을 모두 갖추고 휴대폰에서 보기 좋게"></textarea>
    <div class="agent-chips">${AGENT_EXAMPLES.map((t, i) => `<button type="button" class="agent-chip" data-agent-ex="${i}">${esc(t)}</button>`).join('')}</div>
    <div class="agent-actions"><button type="button" class="btn primary" data-agent-start>🧠 맡기기</button><span class="muted">몇 분 걸릴 수 있어요</span></div>
    <ol class="agent-log" hidden></ol>
    <div class="agent-result" hidden></div>`;
}

async function streamRun(request, onLine) {
  const res = await fetch('/api/agent/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request }) });
  return readRunStream(res, onLine);
}

async function start() {
  if (busy) return;
  const ta = root.querySelector('#agentRequest');
  const request = ta.value.trim() || AGENT_EXAMPLES[0];
  const log = root.querySelector('.agent-log');
  const out = root.querySelector('.agent-result');
  const btn = root.querySelector('[data-agent-start]');
  busy = true;
  btn.disabled = true;
  btn.textContent = '⏳ 큰 AI 가 일하는 중…';
  log.hidden = false;
  log.innerHTML = '';
  out.hidden = true;
  let lastDelta = null;
  let result = null;
  let failed = '';
  const add = (text, cls = '') => { const li = document.createElement('li'); li.className = cls; li.textContent = text; log.append(li); log.scrollTop = log.scrollHeight; return li; };
  try {
    await streamRun(request, (ev) => {
      if (ev.type === 'stage') { add(ev.text); lastDelta = null; }
      else if (ev.type === 'delta') {
        // 큰 AI 가 하는 말은 한 줄에 이어 붙여 짧게 보여 준다
        if (!lastDelta) lastDelta = add('', 'agent-say');
        lastDelta.textContent = (lastDelta.textContent + ev.text).slice(-300);
      } else if (ev.type === 'error') { failed = ev.message; add(`✗ ${ev.message}`, 'agent-err'); }
      else if (ev.type === 'done') result = ev;
    });
  } catch (e) {
    failed = e.message;
    add(`✗ ${e.message}`, 'agent-err');
  }
  busy = false;
  btn.disabled = false;
  btn.textContent = '🧠 맡기기';
  if (result) {
    // 큰 AI 의 설명은 아래 결과에 통째로 나오므로, 진행 줄에 흘러가던 같은 말은 지운다 (같은 글이 두 번 보였다)
    if (result.summary) log.querySelectorAll('.agent-say').forEach((li) => li.remove());
    out.hidden = false;
    out.innerHTML = resultHtml(result);
    toast(result.changed?.length ? `🧠 ${result.regions.length}곳을 고쳤어요` : '바뀐 곳이 없어요');
    // 💬 대화 기록에도 한 줄 남긴다: 창을 닫아도 무엇을 맡겼고 어디가 바뀌었는지 남고, 다음 대화의 AI 도 안다
    hooks.note?.(result.changed?.length ? 'ok' : 'info', noteText(request, result));
    await hooks.refresh?.(result.regions?.map((g) => g.id).filter((id) => id !== 'shared') || []);
  } else if (failed) {
    hooks.note?.('err', `🧠 큰 AI 에게 통째로 맡기기를 하지 못했어요: ${failed}`);
  }
}


async function undo(id) {
  try {
    const r = await fetch(`/api/snapshots/${encodeURIComponent(id)}/restore`, { method: 'POST' });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '되돌리지 못했어요');
    toast('↩ 맡기기 전으로 되돌렸어요');
    close();
    await hooks.refresh?.(null);
  } catch (e) {
    toast(e.message, true);
  }
}

function close() {
  root?.classList.remove('on');
}

export async function openAgent() {
  if (!root) return;
  if (!root.classList.contains('on')) recenter(root.querySelector('.agent-sheet'));
  root.classList.add('on');
  if (busy) return; // 일하는 중이면 진행 화면을 그대로 보여 줌
  const body = root.querySelector('.agent-body');
  body.innerHTML = '<p class="muted">AI 연결을 확인하는 중…</p>';
  const ready = await askReady();
  body.innerHTML = ready.web ? `<p class="agent-lead">${esc(ready.message)}</p><div class="agent-actions"><button type="button" class="btn primary" data-agent-close>확인</button></div>` : formHtml(ready);
}

async function askReady() {
  try {
    const r = await fetch('/api/agent/ready');
    return r.ok ? await r.json() : { ok: false, message: '이 화면에서는 아직 쓸 수 없어요.' };
  } catch {
    return { ok: false, message: '제작기 서버와 연결하지 못했어요.' };
  }
}

// 🌐 웹 버전에서는 쓸 수 없는 기능이라 입구를 숨긴다: 위 막대 단추와 ⋯ 더 보기 카드(data-unavailable 을 보고 뺌 — simple-bar.js)
async function hideWhereUnavailable() {
  const btn = $('#btnAgent');
  if (!btn) return;
  const ready = await askReady();
  if (!ready.web) return;
  btn.hidden = true;
  btn.dataset.unavailable = '1';
}

export function initAgent(h = {}) {
  hooks = h;
  if (root || typeof document === 'undefined') return;
  root = document.createElement('div');
  root.id = 'agentSheet';
  root.className = 'agent-root';
  root.innerHTML = sheetHtml();
  document.body.append(root);
  movable(root.querySelector('.agent-sheet'), '.agent-grab, .agent-head'); // 제목 줄을 끌어 옮기기
  $('#btnAgent')?.addEventListener('click', () => openAgent());
  hideWhereUnavailable();
  root.addEventListener('click', (ev) => {
    if (ev.target.closest('.agent-scrim, [data-agent-close]')) return close();
    const ex = ev.target.closest('[data-agent-ex]');
    if (ex) { const ta = root.querySelector('#agentRequest'); ta.value = AGENT_EXAMPLES[Number(ex.dataset.agentEx)]; ta.focus(); return; }
    if (ev.target.closest('[data-agent-start]')) return start();
    if (ev.target.closest('[data-agent-settings]')) { close(); return hooks.openSettings ? hooks.openSettings() : $('#btnSettings')?.click(); }
    const u = ev.target.closest('[data-agent-undo]');
    if (u) return undo(u.dataset.agentUndo);
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && root.classList.contains('on')) close(); });
}
