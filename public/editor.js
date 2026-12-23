// 웹앱 IDE 편집기: 레이아웃 캔버스 + 영역 인스펙터 + 바이브 코딩
import { flatten, find, ancestors, containerAt, isContainer, fits, unionRect, sorted, DEFAULT_INNER_GRID, getScreens, activeScreenOf, stackBreakpoint, compactRows, resizeInStack } from './tree.js';
import { readTokens, setToken, addDarkFromLight, isColor, toHex6 } from './tokens.js';
import { pickGeminiModel, pickOpenAiModel } from './model-picker.js';
import { APP_TEMPLATES, THEME_PRESETS, FREE_STYLE_KITS, upsertStyleKitHead, detectStyleKit, applyThemeTokens, buildThemeBaseCss } from './templates.js';
import { addImageFiles, extractClipboardImages, renderImageStrip, toPayloadImages } from './image-attach.js';
import { buildElementPrompt, upsertElementStyleRule, renderInspectCard } from './inspect-edit.js';
import { renderVerifyReport, buildVerifyFixPrompt, buildVerifyFailureBriefing, countVerifyIssues, notPressedNote, verifyVerdict } from './app-verifier.js';
import { extractFailingRegions, softenRepeatedFindings, noteFixResult, codeSig, renderSessionBar, renderVerifySessionPanel, handoffLine } from './session-panel.js';
import { renderWorkflowPanel, WORKLOAD_EXAMPLES } from './workflow-panel.js';
import { renderProjectHub } from './project-hub.js';
import { backupBarHtml, handleHubBackupClick, saveAppBackup } from './backup-ui.js';
import { LAYOUT_PRESETS, applyLayoutPreset, findSwapTarget, swapRegionGeometry, findSplitters, applySplitterMove } from './layout-magic.js';
import { classifySmartRequest, modeMismatch } from './smart-router.js';
import { $, api, esc, toast, clientLog, setToastContext, dialog, confirmBox, promptBox } from './ui-core.js';
import { initHistoryPanels } from './history-panels.js';
import { initSkillsPanel } from './skills-panel.js';
import { SKILLS, SKILL_NAMESPACES, skillApiName, skillUsedInCode } from './skills.js';
import { initFeatureMap, openFeatureMap } from './feature-map-ui.js';
import { initFieldErrorsPanel, refreshFieldErrorBadge } from './field-errors-panel.js';
import { initGuide, openGuide, refineVagueRequest, updateStartCard, guideFromChat, guideResume, guideState, guideSpecChanged, popChoice } from './guide-ui.js';
import { stepGist, stripCodeTokens, josa, plainLine } from './easy-words.js';
import { qualityBrief, qualityPolish, DEFAULT_ROUNDS } from './quality-ui.js';
import { initDesignUi } from './design-ui.js';
import { initShare, openShare, shareLine } from './share-ui.js';
import { mountSheetsNote, sheetsLinkedLine } from './sheets-link-ui.js';
import { initClassMode, refreshClassChip } from './class-relay-ui.js';
import { initAgent } from './agent-ui.js';
import { answerHtml, appHasOwnTabs, planWhyLine, planAskReason, nowRunsPlan, planCardState, planUidOf, PLAN_STATE_TEXT, isCheckLine, isConnectionError, cutRunLineKind, RUN_LINE_END, BUILD_START_MARK, isLayoutOption, layoutCardState, LAYOUT_CARD_TEXT, oldOption } from './chatflow.js';
import { initChatflow, autoRunOn, setAutoRun, planDone, markPlan, scheduleAfterEditCheck, postCheckLine, setBuildMarker, updateResumeCard, noteInterruption, interruptedInfo, planRunStart, planRunStep, planRunReopen, planCutHtml, cutPlanTitles } from './chatflow-ui.js';
import { initTraining, openTraining } from './training-ui.js'; // [연수 모드]
import { initUpdate, openUpdate } from './update-ui.js';
import { mountBridgeLink } from './bridge-link-ui.js';
import { mountAiTransfer, resumeAiReceive } from './ai-transfer-ui.js';
import { screenIcon, setTeacherPin, pinButtonHtml } from './teacher-ui.js';
import { screenWhoButtonHtml, editScreenWho } from './screen-devices-ui.js'; // 📱💻 화면마다 누가·어떤 기기
import { devicesOf, devicesText, wantsBreakpoint } from './screen-devices.js';
import { normalizeComponents, dropAutoParts } from './skeleton.js';
import { initSkeletonUi, skelView, regionSkeletonHtml, markOverflow, screenShotHtml, proposalShotHtml, effectiveParts, captureLive, skelDrawerSpace, refreshSkelDrawer } from './skeleton-ui.js';
import { installProjectGuard } from './project-guard.js';
import { initPreviewSize, previewSizeActive, reapplyPreviewSize, markPreviewSizes } from './preview-size.js';
import { buildLive, initBuildLive, noteManualScreen } from './build-live-ui.js';
import { cleanSay } from './build-live.js';
import { openUndo, initUndo } from './undo-ui.js'; // ↩ 되돌리기 창
import { firstBand, cliPickNote } from './ai-settings-notes.js'; // ⚙ 설정 창의 맨 위 띠·구독 AI 줄 표시
import { openPlace } from './simple-bar.js'; // 💬 대화 AI 가 준 "📍 열기" 단추

// 🪟 창 지킴이: 다른 창에서 다른 프로젝트를 열었을 때 이 창의 저장이 그 프로젝트를 덮어쓰지 않게 (물어보고 이어 감)
installProjectGuard();

// 미리보기 주소: 미리보기는 늘 IDE 와 다른 포트(서버가 알려 주는 previewPort)에서 연다.
// 출처가 달라서 미리보기 속 앱 코드(AI 가 만든 코드·가져온 HTML)가 IDE 화면이나 /api(설정·CLI 명령 등)를 건드리지 못한다.
// 사용자가 보는 미리보기는 IDE 와 같은 호스트 이름, 실행 검사·동작 테스트용 숨은 미리보기는 반대쪽 이름(localhost ↔ 127.0.0.1)으로 열어
// 테스트 클릭이 사용자가 보는 미리보기의 저장소(IndexedDB·localStorage)를 건드리지 않게 한다
let PREVIEW_BASE = '';
let HIDDEN_PREVIEW_BASE = '';
let previewLoaded = false;
function setPreviewBase(port) {
  if (window.__WEB_STANDALONE__) {
    PREVIEW_BASE = HIDDEN_PREVIEW_BASE = '';
  } else {
    const p = Number(port) || Number(location.port || 80) + 1;
    const h = location.hostname;
    const other = h === '127.0.0.1' ? 'localhost' : h === 'localhost' ? '127.0.0.1' : h;
    PREVIEW_BASE = `${location.protocol}//${h.includes(':') && !h.startsWith('[') ? `[${h}]` : h}:${p}`;
    HIDDEN_PREVIEW_BASE = `${location.protocol}//${other.includes(':') && !other.startsWith('[') ? `[${other}]` : other}:${p}`;
  }
  const link = document.querySelector('#previewNewTab');
  if (link && !window.__WEB_STANDALONE__) link.href = `${PREVIEW_BASE}/preview`;
}
async function previewUrl(pathAndQuery, visible = false) {
  if (window.__resolvePreviewUrl) return window.__resolvePreviewUrl(pathAndQuery, { visible });
  return `${visible ? PREVIEW_BASE : HIDDEN_PREVIEW_BASE}${pathAndQuery}`;
}

// 브라우저판(서버 없음)은 미리보기를 blob 주소로 여는데 blob 은 IDE 와 같은 출처라서, sandbox 로 출처를 떼어 낸다.
// 그러지 않으면 미리보기 속 앱 코드가 IDE 의 localStorage(API 키)를 읽을 수 있다
const PREVIEW_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-downloads';
function sandboxPreview(frame) {
  if (window.__WEB_STANDALONE__ && frame) frame.setAttribute('sandbox', PREVIEW_SANDBOX);
  return frame;
}
sandboxPreview(document.querySelector('#preview'));

// 숨은 미리보기 안에서 함수를 실행하고 결과(복사 가능한 값)만 돌려받는다.
// 미리보기는 출처가 달라 contentDocument 를 직접 읽을 수 없으므로, 미리보기에 들어 있는 작은 받는 쪽(ide-run)에 함수 소스를 보낸다
function runInFrame(frame, fn, args = {}, helpers = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2);
    const done = (fnr) => { clearTimeout(timer); window.removeEventListener('message', onMsg); fnr(); };
    const onMsg = (ev) => {
      if (ev.source !== frame.contentWindow || ev.data?.type !== 'ide-run-result' || ev.data.id !== id) return;
      done(() => (ev.data.error ? reject(new Error(ev.data.error)) : resolve(ev.data.result)));
    };
    const timer = setTimeout(() => done(() => reject(new Error('미리보기가 응답하지 않습니다'))), timeoutMs);
    window.addEventListener('message', onMsg);
    const pre = Object.entries(helpers).map(([k, f]) => `const ${k} = ${f.toString()};`).join('\n');
    frame.contentWindow?.postMessage({ type: 'ide-run', id, src: `${pre}\nreturn (${fn.toString()})(document, window, args);`, args }, '*');
  });
}
const COLORS = ['#5b5bd6', '#e5484d', '#12a594', '#f76b15', '#8e4ec6', '#0090ff', '#d6409f', '#46a758'];
const FILE_TABS = [
  { key: 'features', label: '기능' },
  { key: 'prompt', label: '프롬프트' },
  { key: 'html', label: 'HTML' },
  { key: 'css', label: 'CSS' },
  { key: 'js', label: 'JS' },
  { key: 'history', label: '기록' },
];

const state = {
  layout: null,
  selected: null, // 선택된 영역 id
  multi: new Set(), // Shift/Ctrl+클릭으로 함께 고른 영역 (합치기용)
  path: [], // 지금 캔버스에 보이는 레벨: 앱 → 안쪽 레이아웃을 가진 영역 id 들
  splitDir: 'h',
  splitCount: 2,
  device: 'desktop', // 캔버스가 보여 주는 화면 크기: desktop | tablet | mobile
  bpView: null, // 태블릿·모바일 배치를 편집할 때의 가상 컨테이너
  files: {}, // id → { html, css, js, prompt } (서버에 저장된 값)
  drafts: {}, // id → { key: 편집 중인 값 }
  history: {},
  pending: {}, // id → { files, current, updated, checked } 검토 대기 중인 AI 결과
  reviewMode: (() => { try { return localStorage.getItem('ide-review') !== '0'; } catch { return true; } })(),
  features: {}, // id → { blocks, wrappers, hasJs, hasCss } (영역 마크업의 기능 목록)
  deps: {}, // `영역/기능ID` → 함께 움직이는 CSS·JS (펼친 카드만)
  lastMove: null, // { snapshot, text } 방금 한 기능 이동 (되돌리기용)
  memoSuggest: {}, // 영역 → AI 가 제안한 결정 메모 줄들
  tab: 'features',
  busy: new Set(), // 생성 중인 영역 id
  logs: {}, // id → 생성 로그 텍스트
  images: {}, // id → 첨부 참고 이미지 목록
  inspectOn: false, // 미리보기 요소 직접 선택 모드
  inspected: null, // 미리보기에서 선택한 요소 정보
  sessionMode: 'integrated', // 'integrated' | 'region' | 'verify'
  activeSessionKey: '', // 현재 보고 있는 영역 세션 키 (예: region:header 또는 region:header:s1234)
  sessionsMap: {}, // /api/sessions 결과 캐시
  parallelMode: true, // 통합 세션 계획 실행 시 영역별 세션을 병렬로 동시 실행 (몇 개씩인지는 buildConcurrency)
  aiProvider: '', aiFree: false, // ⚙ 설정의 AI 제공자·무료 절약 모드 (칸을 몇 개씩 함께 만들지 정할 때)
  verify: { report: null, running: false, healing: false, healLog: '', history: [] },
  drag: null,
};

// ───────────── 서버 통신 ─────────────

let saveTimer;
// 칸을 몇 개씩 함께 만들지: 끄면 하나씩, 무료 절약 모드도 하나씩, 구독 CLI 는 2개씩, API 는 4개까지
// (시뮬 2026-12-15: CLI 로 칸 22개를 하나씩 만들어 오래 걸렸고, API 는 칸 수만큼 한꺼번에 보내 한도에 걸릴 수 있었음)
function buildConcurrency() {
  if (!state.parallelMode || state.aiFree) return 1;
  return state.aiProvider === 'cli' ? 2 : 4;
}
// list 를 limit 개씩 함께 돌린다. stop() 이 참이면 새로 시작하지 않는다 (멈춤·연결 끊김)
async function runLimited(list, fn, limit, stop = () => false) {
  let next = 0;
  const worker = async () => { while (next < list.length && !stop()) await fn(list[next++]); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit || 1, list.length)) }, worker));
}

// 아직 서버에 닿지 않은 배치 고침이 있는지: 저장을 기다리는 중(0.4초)이거나 보내는 중
// (기다리던 저장을 다른 곳에서 clearTimeout(saveTimer) 로 거두고 바로 보내기도 해서, 깃발 대신 "언제까지 기다리는 중인지"를 적어 둔다)
let layoutHoldUntil = 0;
let layoutSaving = 0;
function saveLayout(immediate = false) {
  clearTimeout(saveTimer);
  syncBreakpoint();
  const run = () => {
    layoutHoldUntil = 0;
    layoutSaving++;
    return api('PUT', '/api/layout', state.layout).then(() => reloadPreview()).catch((e) => toast(e.message, true)).finally(() => { layoutSaving--; });
  };
  if (immediate) return run();
  layoutHoldUntil = Date.now() + 450;
  saveTimer = setTimeout(run, 400);
}
// 칸을 끌고 있거나 방금 고친 배치가 아직 저장되지 않았으면, 파일이 바뀌었다는 알림이 와도 배치를 다시 읽어 덮지 않는다.
// (앞서 저장한 것의 알림이 늦게 와서, 그 사이 0.5초쯤에 한 번 더 옮긴 것이 저장되기 전에 예전 배치로 덮여 사라지던 일)
const layoutBusy = () => Boolean(state.drag) || layoutSaving > 0 || Date.now() < layoutHoldUntil;
// 파일에 있는 배치를 다시 읽어 온다. 바쁘면 조금 뒤에 다시 (그 사이 지금 것이 저장되므로 그것을 읽게 된다)
let layoutReloadTimer = null;
async function reloadLayoutFromDisk() {
  clearTimeout(layoutReloadTimer);
  const later = () => { layoutReloadTimer = setTimeout(reloadLayoutFromDisk, 600); };
  if (layoutBusy()) return later();
  const fresh = await api('GET', '/api/layout').catch(() => null);
  if (!fresh) return;
  // 읽어 오는 사이에 사람이 칸을 옮겼으면 그쪽이 먼저다
  if (layoutBusy()) return later();
  state.layout = fresh;
  renderAll();
  fitCanvas();
}

async function loadRegion(id, force = false) {
  if (state.files[id] && !force) return;
  const { files, history } = await api('GET', `/api/regions/${id}`);
  state.files[id] = files;
  state.history[id] = history;
  state.features[id] = await api('GET', `/api/regions/${id}/features`);
  const { pending } = await api('GET', `/api/regions/${id}/pending`);
  if (pending) state.pending[id] = { ...state.pending[id], files: pending.files, current: { html: files.html, css: files.css, js: files.js } };
  else delete state.pending[id];
}

const featureName = (b) => b.note?.name || b.label;

// ───────────── 유틸 ─────────────
const region = (id) => find(state.layout, id)?.region;
const allRegions = () => flatten(state.layout).map((e) => e.region);
const currentScreen = () => {
  if (Array.isArray(state.layout?.screens) && state.layout.screens.length) {
    return activeScreenOf(state.layout, state.activeScreenId);
  }
  return state.layout;
};
const rootContainer = () => currentScreen();
// 지금 편집 중인 컨테이너 (현재 화면 또는 안쪽 레이아웃을 가진 영역)
const atRoot = () => state.path.length === 0;
// 태블릿·모바일 배치를 편집 중인지 (최상위 그리드에서만)
const bpActive = () => state.device !== 'desktop' && atRoot() && state.layout.mode !== 'flow';
const cur = () => (bpActive() ? bpContainer() : containerAt(rootContainer(), state.path));

const DEVICES = {
  desktop: { label: '🖥', title: '데스크톱 (기본 배치)' },
  tablet: { label: '태블릿', title: '태블릿 (≤ 1024px)', frame: 820 },
  mobile: { label: '모바일', title: '모바일 (≤ 600px)', frame: 390 },
};

// 화면 크기별 배치는 최상위 영역의 좌표만 따로 가진다. 편집은 복사본(가상 컨테이너)에서 하고 저장할 때 되쓴다
// 크기별 배치를 가진 곳: 여러 화면 앱은 지금 화면, 한 화면 앱은 앱 자신
const bpHost = () => currentScreen();

function bpContainer() {
  const host = bpHost();
  const v = state.bpView;
  if (v && v.device === state.device && v.layout === state.layout && v.host === host && v.count === host.regions.length) return v;
  const saved = host.breakpoints?.[state.device];
  const base = saved?.regions ? null : defaultBreakpoint(state.device);
  const grid = { ...(saved?.grid || base.grid) };
  // 저장된 배치 뒤에 새로 생긴 영역은 맨 아래 한 줄로 (겹치지 않게)
  let bottom = Math.max(0, ...Object.values(saved?.regions || {}).map((p) => p.y + p.h));
  const regions = sorted(host.regions).map((r) => {
    let p = saved?.regions?.[r.id] || base?.regions[r.id];
    if (!p) {
      p = { x: 0, y: bottom, w: grid.cols, h: Math.max(2, Math.min(r.h, 6)) };
      bottom += p.h;
      grid.rows = Math.max(grid.rows, bottom);
    }
    return { ...r, x: p.x, y: p.y, w: p.w, h: p.h };
  });
  state.bpView = { device: state.device, layout: state.layout, host, count: regions.length, grid, regions, saved: Boolean(saved) };
  return state.bpView;
}

// 처음 열 때의 기본값: 태블릿은 데스크톱 그대로, 모바일은 위에서부터 한 줄씩 세로로 쌓기
function defaultBreakpoint(device) {
  const host = bpHost();
  const g = host.grid || state.layout.grid;
  if (device === 'tablet') {
    return { grid: { cols: g.cols, rows: g.rows, gap: g.gap, fill: g.fill }, regions: Object.fromEntries(host.regions.map((r) => [r.id, { x: r.x, y: r.y, w: r.w, h: r.h }])) };
  }
  return stackBreakpoint(host.regions, { gap: g.gap, grid: g });
}

// 가상 컨테이너의 좌표를 그 화면의 breakpoints 에 되쓴다 (저장 직전)
function syncBreakpoint() {
  if (!bpActive() || !state.bpView) return;
  const v = state.bpView;
  const host = v.host || bpHost();
  // 📱 쌓는 배치(스크롤 페이지)는 빈 줄을 남기지 않는다: 칸을 줄이거나 옮기면 아래 칸이 따라 올라온다
  // (예전에는 6줄 → 3줄로 줄이면 빈 줄 3개가 남아, 아래 칸을 하나하나 끌어 올려야 했다)
  if (state.device === 'mobile' && !v.grid.fill) {
    const packed = compactRows({ grid: v.grid, regions: v.regions }, { skip: v.regions.filter((r) => isOverlay(r)).map((r) => r.id), keepTail: true });
    v.grid.rows = packed.grid.rows;
    packed.regions.forEach((p, i) => { v.regions[i].y = p.y; });
  }
  host.breakpoints ||= {};
  host.breakpoints[state.device] = { grid: { ...v.grid }, regions: Object.fromEntries(v.regions.map((c) => [c.id, { x: c.x, y: c.y, w: c.w, h: c.h }])) };
  v.saved = true;
}


function isValid(rect, ignoreId) {
  const ignore = cur().regions.filter((r) => isOverlay(r)).map((r) => r.id);
  return fits(cur(), rect, ignoreId ? [ignoreId, ...ignore] : ignore);
}
// 📱 휴대폰 쌓는 배치에서 폭을 다 쓰는 칸의 높이만 바꾸는 끌기인지 (그러면 아래 칸을 밀거나 당긴다)
function stackResizable(d) {
  if (!d || d.mode !== 'resize' || !d.rect || !bpActive() || state.device !== 'mobile') return false;
  const c = cur();
  const o = d.orig;
  return !c.grid.fill && o.x === 0 && o.w >= c.grid.cols && d.rect.w === o.w && d.rect.h !== o.h;
}
function stackResize(d) {
  return stackResizable(d) && resizeInStack(cur(), d.id, d.rect.h);
}

// 대화상자만 담은 영역은 화면 칸을 차지하지 않는다 (캔버스 아래에 따로 표시)
function isOverlay(r) {
  const blocks = state.features[r.id]?.blocks;
  return !isContainer(r) && Boolean(blocks?.length) && blocks.every((b) => b.tag === 'dialog');
}

function nextId() {
  const base = atRoot() ? 'region' : state.path.at(-1);
  let n = cur().regions.length + 1;
  while (region(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// 안쪽 레이아웃으로 들어간다 (코드가 있는 영역은 내용을 잃지 않게 "안쪽으로 나누기"를 쓰게 한다)
function enter(id) {
  const r = region(id);
  if (!r) return;
  if (!isContainer(r) && hasCode(id)) {
    return toast(document.body.classList.contains('pro-mode') ? '이미 내용이 있는 칸이에요. 오른쪽 칸 설정의 "안쪽으로 나누기"로 내용을 지키며 나눠 주세요' : '이미 내용이 있는 칸이라 여기서는 나눌 수 없어요. 아래 대화에 "이 칸을 둘로 나눠 줘"처럼 적어 주세요', true);
  }
  r.grid ||= { ...DEFAULT_INNER_GRID };
  r.regions ||= [];
  state.path = [...ancestors(state.layout, id), id];
  state.multi.clear();
  state.selected = null;
  renderAll();
  fitCanvas();
}

function goTo(depth) {
  state.path = state.path.slice(0, depth);
  state.multi.clear();
  renderAll();
  fitCanvas();
}

// ⭐ 공통 부품: 이 영역 코드가 원본의 지금 모양(rev)으로 만들어졌다고 적어 둔다 (🔄 반영 필요 표시용)
function stampComponents(id) {
  const r = region(id);
  const used = [...new Set((r?.parts || []).filter((p) => p?.t === 'use').map((p) => p.ref))];
  if (!r || !used.length) return;
  const comps = normalizeComponents(state.layout.components);
  r.cmpBuilt = Object.fromEntries(used.map((cid) => [cid, comps.find((c) => c.id === cid)?.rev || 1]));
  saveLayout();
}

function hasCode(id) {
  const f = state.files[id];
  return f && (f.html.trim() || f.js.trim());
}

// ───────────── 캔버스 ─────────────
const canvas = $('#canvas');

function cellAt(ev) {
  const rect = canvas.getBoundingClientRect();
  const { cols, rows } = cur().grid;
  const clamp = (v, max) => Math.max(0, Math.min(max - 1, v));
  return {
    col: clamp(Math.floor(((ev.clientX - rect.left) / rect.width) * cols), cols),
    row: clamp(Math.floor(((ev.clientY - rect.top) / rect.height) * rows), rows),
  };
}

function placeStyle(r, grid = cur().grid, pad = 3) {
  const { cols, rows } = grid;
  return `left:calc(${(r.x / cols) * 100}% + ${pad}px);top:calc(${(r.y / rows) * 100}% + ${pad}px);` +
    `width:calc(${(r.w / cols) * 100}% - ${pad * 2}px);height:calc(${(r.h / rows) * 100}% - ${pad * 2}px);`;
}

// 안쪽 레이아웃의 축소판 (영역 상자 안에 하위 영역 배치를 그려 보여 줌)
function miniature(r) {
  if (!isContainer(r)) return '';
  const boxes = r.regions
    .map((c) => `<div class="mini" style="--c:${c.color};${placeStyle(c, r.grid, 1)}">${isContainer(c) ? miniature(c) : `<span>${esc(c.title || c.id)}</span>`}</div>`)
    .join('');
  return `<div class="minis">${boxes}</div>`;
}

// 캔버스 상자 안에 그 영역의 기능 이름을 칩으로
function featureChips(id) {
  const blocks = state.features[id]?.blocks || [];
  if (!blocks.length) return '';
  const max = 6;
  return `<div class="chips">${blocks.slice(0, max).map((b) => `<span class="chip"${b.fid ? ` draggable="true" data-drag-fid="${b.fid}" data-drag-from="${esc(id)}" title="끌어서 다른 영역에 놓으면 기능을 옮깁니다"` : ''}>${esc(featureName(b))}</span>`).join('')}${
    blocks.length > max ? `<span class="chip more">+${blocks.length - max}</span>` : ''}</div>`;
}

function renderCrumbs() {
  const names = ['앱', ...state.path.map((id) => region(id)?.title || id)];
  $('#crumbs').innerHTML = names
    .map((n, i) => (i === names.length - 1 ? `<b>${esc(n)}</b>` : `<a href="#" data-depth="${i}">${esc(n)}</a>`))
    .join(' <span class="muted">›</span> ') +
    (atRoot() ? '' : ` <span class="muted pro-only">· 안쪽 레이아웃 ${cur().grid.cols}×${cur().grid.rows}</span><span class="muted easy-only">· 이 칸 안쪽을 보고 있어요 (앞의 이름을 누르면 돌아가요)</span>`) +
    (bpActive() ? ` <span class="badge-soft">${DEVICES[state.device].title}</span> ${cur().saved ? '<a href="#" data-bp-reset>기본값으로</a>' : '<span class="muted">(기본값 — 옮기면 저장)</span>'}` : '') +
    `<span class="spacer"></span><span class="muted pro-only">${touchFirst() ? '두 번 톡: 안쪽 레이아웃 · 꾹 누르기: 여러 칸 고르기' : '더블클릭: 안쪽 레이아웃 · Shift+클릭(또는 꾹 누르기): 여러 개 선택'}</span><span class="muted easy-only">칸을 누르면 나누기·지우기 단추가 나와요</span>`;
}
// 손가락으로 쓰는 화면인지 (휴대폰·태블릿): 안내 글을 "Shift+클릭" 대신 "꾹 누르기"로 (2026-12-15 MCP 전체 검사)
function touchFirst() {
  try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch { return false; }
}

function renderCanvas() {
  const { cols, rows } = cur().grid;
  const lines = `<div class="gridlines" style="background-image:
    linear-gradient(to right, var(--grid-line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px);
    background-size: calc(100% / ${cols}) calc(100% / ${rows});"></div>`;

  const flowRoot = atRoot() && state.layout.mode === 'flow';
  const overlays = flowRoot ? [] : cur().regions.filter(isOverlay);
  $('#overlayBar').innerHTML = overlays.length
    ? `<span class="muted">오버레이 (칸을 차지하지 않음):</span> ${overlays.map((r) => `<button class="chip overlay-chip${state.selected === r.id ? ' on' : ''}" data-overlay="${r.id}" style="--c:${r.color}">${esc(r.title || r.id)} · 기능 ${state.features[r.id].blocks.length}개</button>`).join('')}`
    : '';
  const visibleRegs = cur().regions.filter((r) => !overlays.includes(r));
  const multiScreens = getScreens(state.layout).length > 1;
  const items = visibleRegs.map((r) => {
    const d = state.drag;
    const live = d && d.id === r.id && d.rect ? { ...r, ...d.rect } : r;
    const isSwapTarget = d?.mode === 'move' && d.swapId === r.id;
    const invalid = d && d.id === r.id && d.rect && !d.swapId && !stackResizable(d) && !isValid(d.rect, r.id);
    const prompt = state.files[r.id]?.prompt || '';
    const container = isContainer(r);
    const sel = state.selected === r.id ? ' selected' : state.multi.has(r.id) ? ' multi' : '';
    // 쉬운 모드에서는 그림 옆에 이름을 함께 보여 준다 (.r-lbl — 손가락으로는 마우스를 올려 이름을 볼 수 없다).
    // 이름이 붙어 막대가 길어지므로, 칸이 화면 왼쪽에 있으면 칸의 왼쪽 끝에서 시작해 화면 밖으로 나가지 않게 한다
    const barLeft = (live.x + live.w) * 2 <= (cur().grid?.cols || 12);
    const toolbar = state.selected === r.id && !d && !bpActive() && state.layout.mode !== 'flow' ? `
      <div class="r-toolbar${barLeft ? ' from-left' : ''}" data-rbar="${r.id}">
        ${container ? '' : `<button type="button" data-rcmd="split-h" title="이 칸을 왼쪽·오른쪽 둘로 나눠요">⫴<span class="r-lbl"> 좌우로 나누기</span></button><button type="button" data-rcmd="split-v" title="이 칸을 위·아래 둘로 나눠요">☰<span class="r-lbl"> 위아래로 나누기</span></button>`}
        ${multiScreens && atRoot() ? `<button type="button" data-rcmd="move-screen" title="이 칸을 다른 화면으로 옮겨요">↗<span class="r-lbl"> 다른 화면으로</span></button>` : ''}
        <button type="button" class="del" data-rcmd="delete" title="이 칸 지우기">🗑<span class="r-lbl"> 지우기</span></button>
      </div>` : '';
    const skel = !container && skelView() === 'skel';
    // ▭ 상자 보기의 둘째 줄. 칸 ID(#measure-table)는 전문가 모드에서만 보인다 (.r-code — 쉬운 모드에서는 코드 이름을 보이지 않는다)
    const idBits = [container ? `▦ 안쪽 ${r.regions.length}개` : hasCode(r.id) ? '✓ 만들었어요' : '', isSwapTarget ? '🔄 놓으면 자리 바꿈' : ''].filter(Boolean);
    return `<div class="region${sel}${skel ? ' skel' : ''}${isSwapTarget ? ' swap-target' : ''}${container ? ' container' : ''}${invalid ? ' invalid' : ''}${state.busy.has(r.id) ? ' busy' : ''}"
        data-id="${r.id}" style="--c:${r.color};${placeStyle(live)}">
      ${toolbar}
      ${state.busy.has(r.id) ? '<span class="busy-pill r-busy-tag">⚡ 작업 중</span>' : ''}
      <div class="r-title" data-rtitle="${r.id}" title="더블클릭해 이름 변경">${esc(r.title || r.id)}</div>
      <div class="r-id"><span class="r-code">#${esc(r.id)}${idBits.length ? ' · ' : ''}</span>${idBits.join(' · ')}</div>
      ${container ? miniature(r) : skel ? regionSkeletonHtml(r, state.files[r.id]?.html || '') : featureChips(r.id) || `<div class="r-prompt">${esc(prompt)}</div>`}
      <div class="r-size">${live.w}×${live.h}</div>
      <div class="handle" data-handle="1"></div>
    </div>`;
  });

  // 맞닿은 영역 사이 경계선 드래그 핸들 (스플리터)
  state.splitters = (!flowRoot && state.drag?.mode !== 'draw') ? findSplitters(visibleRegs) : [];
  const gutters = state.splitters.map((sp, idx) => {
    const active = state.drag?.mode === 'splitter' && state.drag.splitterIndex === idx ? ' active' : '';
    const style = sp.axis === 'v'
      ? `left:${(sp.line / cols) * 100}%;top:${(sp.start / rows) * 100}%;height:${((sp.end - sp.start) / rows) * 100}%`
      : `top:${(sp.line / rows) * 100}%;left:${(sp.start / cols) * 100}%;width:${((sp.end - sp.start) / cols) * 100}%`;
    return `<div class="gutter gutter-${sp.axis}${active}" data-splitter="${idx}" style="${style}" title="끌어서 양쪽 칸의 크기를 함께 바꿔요"></div>`;
  }).join('');

  let ghost = '';
  if (state.drag?.mode === 'draw' && state.drag.rect) {
    const ok = isValid(state.drag.rect);
    ghost = `<div class="region ghost${ok ? '' : ' invalid'}" style="--c:${COLORS[cur().regions.length % COLORS.length]};${placeStyle(state.drag.rect)}">
      <div class="r-size">${state.drag.rect.w}×${state.drag.rect.h}</div></div>`;
  }
  canvas.innerHTML = lines + items.join('') + gutters + ghost;
  markOverflow(canvas);
  renderCrumbs();
  renderMultiBar();
  placeRegionBar();
}

// 칸 도구 줄이 편집 화면 밖으로 나가지 않게 옆으로 밀어 둔다
// (쉬운 모드에서는 단추에 이름이 붙어 줄이 길다 — 좁은 칸이나 휴대폰에서는 줄의 앞쪽 단추가 화면 왼쪽 밖으로 나갔다)
function placeRegionBar() {
  const bar = canvas.querySelector('.r-toolbar');
  const wrap = $('#canvasWrap');
  if (!bar || !wrap) return;
  bar.style.translate = '';
  const box = wrap.getBoundingClientRect();
  const lo = Math.max(box.left, 0) + 4;
  const hi = Math.min(box.right, window.innerWidth) - 4;
  const r = bar.getBoundingClientRect();
  if (!r.width) return;
  const dx = r.left < lo ? lo - r.left : r.right > hi ? Math.max(lo - r.left, hi - r.right) : 0;
  if (Math.abs(dx) >= 1) bar.style.translate = `${Math.round(dx)}px 0`;
}

// 칸을 2개 넘게 골랐을 때 캔버스 아래에 뜨는 막대: ⧉ 하나로 합치기 · 선택 해제.
// 합치기 단추는 오른쪽 인스펙터에만 있어서, 인스펙터를 숨기는 쉬운 모드에서는 Shift+클릭으로 골라도 할 일이 보이지 않았다 (2026-12-15 MCP 전체 검사)
function renderMultiBar() {
  const wrap = $('#canvasWrap');
  if (!wrap) return;
  let bar = $('#multiBar');
  if (state.multi.size < 2 || state.drag) {
    if (bar) bar.hidden = true;
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'multiBar';
    bar.className = 'multi-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', '고른 칸');
    bar.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-multi]');
      if (!b || b.disabled) return;
      if (b.dataset.multi === 'merge') return layoutOp('POST', '/api/regions/merge', { ids: [...state.multi] }, '하나로 합쳤어요 · ↩ 되돌리기로 돌아갈 수 있어요');
      state.multi.clear();
      renderAll();
    });
    wrap.append(bar);
  }
  const picked = sorted([...state.multi].map(region).filter(Boolean));
  const ok = unionRect(picked) && !picked.some(isContainer);
  const why = ok ? '' : picked.some(isContainer) ? '안쪽에 칸이 있는 칸은 합칠 수 없어요' : '합친 모양이 빈틈없는 네모가 되도록 맞닿은 칸만 골라 주세요';
  bar.innerHTML = `<b>칸 ${picked.length}개를 골랐어요</b><span class="muted">${picked.map((p) => esc(p.title || p.id)).join(' · ')}</span>
    <button type="button" class="btn primary small" data-multi="merge"${ok ? '' : ' disabled'}>⧉ 하나로 합치기</button>
    <button type="button" class="btn ghost small" data-multi="clear">✕ 선택 해제</button>${why ? `<span class="multi-why">${why}</span>` : ''}`;
  bar.hidden = false;
}

$('#crumbs').addEventListener('click', (ev) => {
  if (ev.target.closest('[data-bp-reset]')) {
    ev.preventDefault();
    return resetBreakpoint();
  }
  const a = ev.target.closest('a[data-depth]');
  if (!a) return;
  ev.preventDefault();
  goTo(Number(a.dataset.depth));
});

$('#overlayBar').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-overlay]');
  if (!b) return;
  state.multi.clear();
  select(b.dataset.overlay);
});

canvas.addEventListener('dblclick', async (ev) => {
  const titleEl = ev.target.closest('[data-rtitle]');
  if (titleEl) {
    ev.stopPropagation();
    const r = region(titleEl.dataset.rtitle);
    if (!r) return;
    const next = await promptBox('칸 이름 바꾸기', r.title || r.id);
    if (!next?.trim() || next.trim() === r.title) return;
    r.title = next.trim();
    saveLayout();
    return renderAll();
  }
  const el = ev.target.closest('.region');
  if (el) enter(el.dataset.id);
});

// 칸 도구 단추는 그 단추에서 시작한 누름만 받는다. 손가락으로 칸을 톡 눌러 고르면 손을 뗄 때 도구 줄이 바로 그 자리에 나타나,
// 같은 누름의 click 이 막 나타난 단추에 떨어졌다 (칸을 고르기만 했는데 "다른 화면으로" 창이 뜨거나 칸이 둘로 나뉨 — 초보 선생님 흐름 검증 3차, 태블릿 크기에서 확인)
let barPress = false;
canvas.addEventListener('pointerdown', (ev) => { barPress = Boolean(ev.target.closest('[data-rcmd]')); }, true);
canvas.addEventListener('click', async (ev) => {
  const cmdBtn = ev.target.closest('[data-rcmd]');
  if (!cmdBtn) return;
  ev.stopPropagation();
  if (ev.detail !== 0 && !barPress) return; // (detail 0 = 자판으로 누른 것 — 그대로 받는다)
  barPress = false;
  const id = cmdBtn.closest('[data-rbar]')?.dataset.rbar;
  if (!id) return;
  const cmd = cmdBtn.dataset.rcmd;
  if (cmd === 'delete') return deleteRegion(id);
  if (cmd === 'split-h' || cmd === 'split-v') {
    const dir = cmd === 'split-h' ? 'h' : 'v';
    return layoutOp('POST', `/api/regions/${id}/split`, { dir, count: 2, inner: false }, `${dir === 'h' ? '왼쪽·오른쪽' : '위·아래'} 둘로 나눴어요`);
  }
  if (cmd === 'move-screen') {
    const scrs = getScreens(state.layout);
    const curId = activeScreenOf(state.layout, state.activeScreenId).id;
    const others = scrs.filter((s) => s.id !== curId);
    if (!others.length) return;
    const srcScr = scrs.find((s) => s.id === curId);
    const mates = srcScr.regions.filter((x) => x.id !== id);
    // 한 번에 여러 칸: 같은 화면의 다른 칸도 함께 고를 수 있게 (칸마다 네 번씩 누르지 않도록)
    const dlg = await dialog('다른 화면으로 이동', `<div class="pick-list">${others.map((s, i) => `<label><input type="radio" name="pickScr" value="${esc(s.id)}" ${i ? '' : 'checked'}> 📄 ${esc(s.title || s.id)}</label>`).join('')}</div>
      ${mates.length ? `<p class="muted small-note" style="margin:10px 0 4px">함께 옮길 칸 (고르지 않아도 돼요)</p><div class="pick-list">${mates.map((m) => `<label><input type="checkbox" name="pickMate" value="${esc(m.id)}"> ${esc(m.title || m.id)}</label>`).join('')}</div>` : ''}`, '이동');
    const dstId = dlg?.querySelector('input[name=pickScr]:checked')?.value;
    if (!dstId) return;
    const dstScr = scrs.find((s) => s.id === dstId);
    const ids = [id, ...[...dlg.querySelectorAll('input[name=pickMate]:checked')].map((x) => x.value)];
    if (!dstScr || !srcScr.regions.some((x) => x.id === id)) return;
    const g = dstScr.grid || { cols: 12, rows: 12 };
    const movedAll = [];
    for (const rid of [...srcScr.regions].sort((a, b) => a.y - b.y || a.x - b.x).map((x) => x.id).filter((x) => ids.includes(x))) {
      const [moved] = srcScr.regions.splice(srcScr.regions.findIndex((x) => x.id === rid), 1);
      const maxY = dstScr.regions.reduce((m, x) => Math.max(m, x.y + x.h), 0);
      // 빈 화면으로 가는 첫 칸은 화면 가득, 그 뒤는 아래에 쌓는다
      const h = !dstScr.regions.length && ids.length === 1 ? g.rows : Math.max(2, Math.min(6, moved.h));
      if (maxY + h > g.rows) g.rows = maxY + h;
      Object.assign(moved, { x: 0, y: maxY, w: g.cols, h });
      dstScr.regions.push(moved);
      movedAll.push(moved);
    }
    // 원래 화면: 칸이 빠져 통째로 빈 줄은 당겨 올리고 줄 수를 줄인다 (안 그러면 내보낸 앱 아래가 비고 남은 칸이 눌림)
    if (srcScr.regions.length) {
      const sg = srcScr.grid || state.layout.grid;
      for (let y = (sg?.rows || 12) - 1; y >= 0; y--) {
        if (srcScr.regions.some((x) => x.y <= y && y < x.y + x.h)) continue;
        for (const x of srcScr.regions) if (x.y > y) x.y -= 1;
      }
      const used = srcScr.regions.reduce((m, x) => Math.max(m, x.y + x.h), 0);
      if (sg && used >= 1 && used < sg.rows) sg.rows = used;
    }
    state.selected = null;
    saveLayout(true);
    renderAll();
    toast(`${movedAll.length > 1 ? `칸 ${movedAll.length}개를` : `"${movedAll[0].title || movedAll[0].id}" 칸을`} "${dstScr.title}" 화면으로 옮겼어요`);
  }
});

// 휴대폰·태블릿에는 Shift 키가 없어 여러 칸을 고를 수 없었다 → 칸을 꾹 누르면(0.5초, 움직이지 않고) Shift+클릭처럼 함께 고른다
// (먼저 칸 하나를 톡 눌러 고르고, 다른 칸을 꾹 → 아래에 "⧉ 하나로 합치기" 막대. 2026-12-15 MCP 전체 검사)
const LONG_PRESS_MS = 500;
let longPress = null;
const cancelLongPress = () => { if (longPress) { clearTimeout(longPress.timer); longPress = null; } };
// 끌기가 끊기면(다른 손짓에 넘어감 등) 놓았다는 신호가 오지 않으므로 여기서 끝낸다 (끌던 표시가 남고, 배치를 다시 읽는 일도 막힌다)
canvas.addEventListener('pointercancel', () => {
  cancelLongPress();
  if (state.drag) { state.drag = null; renderCanvas(); }
});
canvas.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.region') && (longPress || state.multi.size)) ev.preventDefault(); });
canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  cancelLongPress();
  if (ev.target.closest('[data-drag-fid], [data-rcmd], .r-toolbar, [data-skfill], [data-pk]')) return;
  const gut = ev.target.closest('[data-splitter]');
  if (gut) {
    const idx = Number(gut.dataset.splitter);
    const sp = state.splitters?.[idx];
    if (!sp) return;
    canvas.setPointerCapture(ev.pointerId);
    state.drag = { mode: 'splitter', splitterIndex: idx, splitter: { ...sp }, moved: false };
    return renderCanvas();
  }
  const el = ev.target.closest('.region');
  const cell = cellAt(ev);
  canvas.setPointerCapture(ev.pointerId);
  if (!el) {
    if (bpActive()) {
      select(null);
      return toast('칸을 더하거나 나누는 것은 🖥 컴퓨터 배치에서 해요. 여기서는 자리와 크기만 바꿔요');
    }
    state.drag = { mode: 'draw', start: cell, rect: null }; // 움직여야 그려짐 (단순 클릭은 선택 해제)
  } else {
    const r = geoOf(el.dataset.id);
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
      toggleMulti(r.id);
      return;
    }
    if (ev.pointerType && ev.pointerType !== 'mouse' && !ev.target.dataset.handle) {
      const keep = { multi: [...state.multi], selected: state.selected };
      longPress = {
        id: r.id,
        timer: setTimeout(() => {
          const d = state.drag;
          longPress = null;
          if (!d || d.id !== r.id || d.cellMoved) return;
          state.drag = null;
          state.multi.clear();
          keep.multi.forEach((x) => state.multi.add(x));
          state.selected = keep.selected;
          try { navigator.vibrate?.(15); } catch {}
          toggleMulti(r.id);
        }, LONG_PRESS_MS),
      };
    }
    state.multi.clear();
    select(r.id);
    state.drag = { mode: ev.target.dataset.handle ? 'resize' : 'move', id: r.id, start: cell, orig: { ...r }, rect: null, swapId: null };
  }
  renderCanvas();
});

canvas.addEventListener('pointermove', (ev) => {
  const d = state.drag;
  if (!d) return;
  const { cols, rows } = cur().grid;
  if (d.mode === 'splitter') {
    const rect = canvas.getBoundingClientRect();
    const target = d.splitter.axis === 'v'
      ? Math.round(((ev.clientX - rect.left) / rect.width) * cols)
      : Math.round(((ev.clientY - rect.top) / rect.height) * rows);
    if (applySplitterMove(cur().regions, d.splitter, target)) {
      d.moved = true;
      renderCanvas();
    }
    return;
  }
  const c = cellAt(ev);
  if (d.start && (c.col !== d.start.col || c.row !== d.start.row)) { d.cellMoved = true; cancelLongPress(); }
  if (d.mode === 'draw') {
    d.rect = {
      x: Math.min(d.start.col, c.col),
      y: Math.min(d.start.row, c.row),
      w: Math.abs(c.col - d.start.col) + 1,
      h: Math.abs(c.row - d.start.row) + 1,
    };
  } else if (d.mode === 'move') {
    const o = d.orig;
    d.rect = {
      x: Math.max(0, Math.min(cols - o.w, o.x + c.col - d.start.col)),
      y: Math.max(0, Math.min(rows - o.h, o.y + c.row - d.start.row)),
      w: o.w,
      h: o.h,
    };
    const swapTarget = !isValid(d.rect, d.id) ? findSwapTarget(cur().regions, d.id, c) : null;
    d.swapId = swapTarget?.id || null;
  } else {
    const o = d.orig;
    d.rect = { x: o.x, y: o.y, w: Math.max(1, c.col - o.x + 1), h: Math.max(1, c.row - o.y + 1) };
  }
  renderCanvas();
});

canvas.addEventListener('pointerup', () => {
  cancelLongPress();
  const d = state.drag;
  state.drag = null;
  if (!d) return;
  if (d.mode === 'splitter') {
    if (d.moved) saveLayout();
    return renderAll();
  }
  if (d.mode === 'draw') {
    if (d.rect && isValid(d.rect)) {
      const id = nextId();
      const list = cur().regions;
      const parentTitle = atRoot() ? '칸' : `${region(state.path.at(-1)).title || state.path.at(-1)} -`;
      list.push({
        id,
        title: `${parentTitle} ${list.length + 1}`,
        color: COLORS[(allRegions().length + list.length) % COLORS.length],
        ...d.rect,
      });
      state.files[id] = { html: '', css: '', js: '', prompt: '' };
      state.history[id] = [];
      saveLayout(true);
      select(id, 'prompt');
      return;
    }
    if (!d.rect) return select(null);
    toast('다른 칸과 겹쳐요', true);
  } else if (d.mode === 'move' && d.swapId) {
    const a = geoOf(d.id);
    const b = geoOf(d.swapId);
    if (a && b) {
      const resized = a.w !== b.w || a.h !== b.h; // 자리를 바꾸면 크기도 서로 바뀐다 — 말없이 바뀌어 놀라지 않게 알린다
      swapRegionGeometry(a, b);
      saveLayout();
      toast(`"${a.title || a.id}" ↔ "${b.title || b.id}" 자리를 바꿨어요${resized ? ' (크기도 서로 바뀌었어요)' : ''}`);
    }
  } else if (stackResize(d)) {
    // 📱 휴대폰 쌓는 배치: 높이만 바꾸면 아래 칸들이 함께 밀리거나 당겨진다 (resizeInStack)
    saveLayout();
  } else if (d.rect && isValid(d.rect, d.id)) {
    const r = geoOf(d.id);
    const changed = r.x !== d.rect.x || r.y !== d.rect.y || r.w !== d.rect.w || r.h !== d.rect.h;
    Object.assign(r, d.rect);
    if (changed) saveLayout();
  } else if (d.rect) {
    toast('다른 칸과 겹치거나 화면 밖으로 나가요', true);
  }
  renderAll();
  // 📱 쌓는 배치는 줄 수가 바뀔 수 있다(빈 줄 없애기·아래 칸 밀기) → 캔버스 높이도 바로 맞춘다
  if (bpActive()) fitCanvas();
});

// 원클릭 배치 프리셋 바
const presetBar = $('#layoutPresetBar');
if (presetBar) {
  presetBar.innerHTML = `<span class="muted" title="한 번 눌러 이 화면의 칸 배치를 통째로 바꿔요 (칸 안의 내용은 그대로)">⚡ 배치 한 번에 바꾸기:</span>` +
    LAYOUT_PRESETS.map((p) => `<button type="button" class="btn ghost small" data-layout-preset="${p.id}" title="${esc(p.title)}">${esc(p.label)}</button>`).join('');
  presetBar.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-layout-preset]');
    if (!b) return;
    const container = cur();
    if (!container.regions?.length) return toast('먼저 칸을 하나 넣어 주세요', true);
    const { cols, rows } = container.grid;
    const arranged = applyLayoutPreset(container.regions, b.dataset.layoutPreset, cols, rows);
    container.regions.forEach((r, i) => Object.assign(r, { x: arranged[i].x, y: arranged[i].y, w: arranged[i].w, h: arranged[i].h }));
    saveLayout(true);
    renderAll();
    fitCanvas();
    toast(`"${b.textContent}" 배치로 정리했습니다 (원하는 대로 경계선·자리를 미세 조정하세요)`);
  });
}

// 말로 배치 고치기의 답을 화면에 반영하고 알릴 글을 돌려준다.
// 서버가 말한 칸·화면을 보고 다른 화면을 고쳤으면(r.screenId) 그 화면으로 옮겨 보여 주고,
// AI 가 배치를 그대로 뒀으면(r.changed === false) "조정 완료"라고 하지 않는다
// (2026-12-22 진짜 AI 검증: 아무것도 안 바뀌었는데 "✓ 배치 조정 완료"라고 했다)
function applyLayoutAnswer(r, screenId) {
  state.layout = r.layout;
  state.bpView = null;
  const same = r.changed === false;
  const moved = Boolean(r.screenId && r.screenId !== screenId);
  const title = moved ? getScreens(state.layout).find((x) => x.id === r.screenId)?.title || r.screenId : '';
  if (moved && !same) state.activeScreenId = r.screenId;
  if (same) return { ok: false, text: `↔ 배치는 그대로예요. AI 가 바꿀 곳을 찾지 못했어요${r.summary ? ` (${r.summary})` : ''}. 어느 칸을 어디로 옮길지 조금 더 자세히 적어 주세요.` };
  return { ok: true, text: `✓ 배치 조정 완료${moved ? ` (말한 칸이 있는 '${title}' 화면을 고쳤어요)` : ''}: ${r.summary}` };
}

// 캔버스 하단 "말로 배치 고치기"
async function runCanvasAiAdjust() {
  const inp = $('#canvasAiInput');
  const btn = $('#btnCanvasAiAdjust');
  const instruction = (inp?.value || '').trim();
  if (!instruction) return toast('어떻게 배치를 바꿀지 한 줄로 적어 주세요', true);
  btn.disabled = true;
  btn.textContent = '배치 조정 중…';
  try {
    const screenId = activeScreenOf(state.layout, state.activeScreenId).id;
    const r = await api('POST', '/api/layout/ai-adjust', { instruction, screenId });
    const done = applyLayoutAnswer(r, screenId);
    if (done.ok) inp.value = '';
    toast(done.ok ? `✨ ${r.summary}` : done.text, !done.ok);
    reloadPreview();
    renderAll();
    fitCanvas();
  } catch (e) {
    toast(e.message, true);
  }
  btn.disabled = false;
  btn.textContent = '✨ 배치 적용';
}
$('#btnCanvasAiAdjust')?.addEventListener('click', runCanvasAiAdjust);
$('#canvasAiInput')?.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') { ev.preventDefault(); runCanvasAiAdjust(); }
});

new ResizeObserver(() => fitCanvas()).observe($('#canvasWrap'));

// ───────────── 화면 크기 (데스크톱 / 태블릿 / 모바일) ─────────────
function renderDeviceSeg() {
  const seg = $('#deviceSeg');
  seg.hidden = state.layout.mode === 'flow';
  // 📱💻 이 화면이 쓰는 기기의 크기만 (휴대폰을 안 쓰는 화면에는 모바일 배치 단추를 숨김)
  const devs = devicesOf(bpHost());
  seg.innerHTML = Object.entries(DEVICES)
    .filter(([k]) => k === 'desktop' || k === state.device || wantsBreakpoint(bpHost(), k))
    .map(([k, d]) => {
      const has = k !== 'desktop' && bpHost().breakpoints?.[k];
      return `<button data-device="${k}" class="${state.device === k ? 'on' : ''}" title="${d.title}${k === 'desktop' ? (devs.length ? ` — 이 화면: ${devicesText(devs)}` : '') : has ? ' — 따로 정한 배치 있음' : ' — 아직 따로 정하지 않음'}">${d.label}${has ? ' •' : ''}</button>`;
    })
    .join('');
  // 미리보기도 그 기기 폭으로 (미리보기 줄의 📱/📺 크기를 골랐으면 그것이 먼저)
  if (previewSizeActive()) return reapplyPreviewSize();
  const frame = DEVICES[state.device].frame;
  $('#preview').style.width = frame ? `${frame}px` : '';
  $('#preview').style.margin = frame ? '0 auto' : '';
}
// 📱 미리보기 크기 단추 (휴대폰·태블릿·전자칠판) — 미리보기 줄에
initPreviewSize({ bar: document.querySelector('.preview-bar'), frame: $('#preview'), col: document.querySelector('.preview-iframe-col'), before: $('#previewError'), onChange: (id) => { if (id === 'fit' && state.layout) renderDeviceSeg(); } });

$('#deviceSeg').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-device]');
  if (!b) return;
  state.device = b.dataset.device;
  state.bpView = null;
  state.path = [];
  state.multi.clear();
  renderAll();
  fitCanvas();
  if (state.device !== 'desktop' && !bpHost().breakpoints?.[state.device]) {
    toast(`${DEVICES[state.device].title} 배치를 처음 열었어요. 칸을 옮기면 이 크기의 화면용으로 따로 저장돼요`);
  }
});

// 이 화면 크기의 배치를 지우고 기본값(태블릿=데스크톱 그대로, 모바일=세로로 쌓기)으로
function resetBreakpoint() {
  if (bpHost().breakpoints) delete bpHost().breakpoints[state.device];
  state.bpView = null;
  api('PUT', '/api/layout', state.layout).then(() => reloadPreview());
  renderAll();
  fitCanvas();
  toast('기본 배치로 되돌렸습니다');
}

// 위치·크기를 읽고 쓰는 대상: 태블릿·모바일 편집 중이면 그 화면용 좌표, 아니면 영역 자신
const geoOf = (id) => (bpActive() ? cur().regions.find((c) => c.id === id) : null) || region(id);

const atRootFill = () => state.layout.mode !== 'flow' && state.layout.grid.fill;

// 캔버스 비율을 실제 앱 화면 비율에 맞춘다
function fitCanvas() {
  if (!state.layout) return;
  const wrap = $('#canvasWrap');
  const { grid } = state.layout;
  const W = wrap.clientWidth - 32 - skelDrawerSpace();
  const H = wrap.clientHeight - 32;
  if (bpActive()) {
    // 태블릿·모바일: 기기 비율의 캔버스 (화면 채우기면 세로로 긴 화면, 아니면 행 수만큼)
    const g = cur().grid;
    const fw = Math.min(W, state.device === 'mobile' ? 300 : 520);
    canvas.style.flex = '0 0 auto';
    canvas.style.width = `${fw}px`;
    canvas.style.height = `${g.fill ? Math.min(H, fw * (state.device === 'mobile' ? 2 : 1.35)) : Math.max(g.rows * 34, 120)}px`;
  } else if (!atRoot()) {
    // 안쪽 레이아웃: 그 영역의 실제 가로세로 비율에 가깝게
    const r = region(state.path.at(-1));
    const parentGrid = find(state.layout, r.id).parent.grid;
    const ratio = (r.h / parentGrid.rows) / (r.w / parentGrid.cols) * (atRootFill() ? H / W : 0.6);
    canvas.style.flex = '0 0 auto';
    canvas.style.width = `${W}px`;
    canvas.style.height = `${Math.max(cur().grid.rows * 22, Math.min(H, W * ratio))}px`;
  } else if (state.layout.mode === 'flow') {
    // 가져온 앱: 영역을 위에서 아래로 쌓은 목록처럼 보여 준다
    canvas.style.flex = '0 0 auto';
    canvas.style.width = `${W}px`;
    canvas.style.height = `${grid.rows * 64}px`;
  } else if (grid.fill) {
    canvas.style.flex = '1';
    canvas.style.height = canvas.style.width = '';
  } else {
    const h = Math.min(H, (W / grid.cols) * grid.rows * 0.5);
    canvas.style.flex = '0 0 auto';
    canvas.style.width = `${W}px`;
    canvas.style.height = `${Math.max(h, grid.rows * 24)}px`;
  }
  placeRegionBar(); // 캔버스 크기가 바뀌면 칸 도구 줄 자리도 다시 잡는다
}

// ───────────── 화면(페이지) & 영역 목록 ─────────────
function ensureScreensArray() {
  if (!Array.isArray(state.layout.screens) || !state.layout.screens.length) {
    state.layout.screens = [{
      id: 'main',
      title: '메인 화면',
      grid: { ...(state.layout.grid || { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 }) },
      regions: state.layout.regions || [],
      ...(state.layout.devices ? { devices: state.layout.devices } : {}), // 📱💻 쓰는 기기는 첫 화면으로
    }];
    delete state.layout.devices;
    state.activeScreenId = 'main';
    state.layout.activeScreen = 'main';
  }
  return state.layout.screens;
}

// 계층(상위 → 하위 트리) 순서로 화면 목록을 정렬해 반환한다
function orderedScreens(screens) {
  const byId = new Map(screens.map((s) => [s.id, s]));
  const roots = screens.filter((s) => !s.parentScreen || !byId.has(s.parentScreen) || s.parentScreen === s.id);
  const out = [];
  const visit = (sc, depth) => {
    if (out.some((x) => x.sc.id === sc.id)) return;
    out.push({ sc, depth });
    for (const child of screens.filter((c) => c.parentScreen === sc.id && c.id !== sc.id)) {
      visit(child, Math.min(2, depth + 1));
    }
  };
  for (const r of roots) visit(r, 0);
  for (const sc of screens) visit(sc, 0);
  return out;
}

// 빈칸이 없으면 기존 레이아웃을 왼쪽(2/3)으로 모으고, 병합할 페이지 영역을 오른쪽(1/3)에 겹침 없이 배치한다
function mergeScreensSideBySide(targetSc, sourceSc) {
  const g = (targetSc.grid ||= { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 });
  const cols = Math.max(12, Number(g.cols) || 12);
  const rows = Math.max(12, Number(g.rows) || 12);
  g.cols = cols;
  g.rows = rows;
  const srcCols = Math.max(1, Number(sourceSc.grid?.cols) || 12);
  const srcRows = Math.max(1, Number(sourceSc.grid?.rows) || 12);
  const existing = targetSc.regions || [];
  const incoming = (sourceSc.regions || []).map((r) => ({ ...r }));
  if (!incoming.length) return;

  // 기존 영역이 오른쪽 1/3 공간을 이미 차지하고 있으면 겹치지 않도록 왼쪽 2/3로 자동 축소
  const leftCols = Math.max(4, Math.floor((cols * 2) / 3));
  const rightCols = cols - leftCols;
  const overlapsRight = existing.some((r) => (r.x + r.w) > leftCols);
  if (overlapsRight && existing.length) {
    for (const r of existing) {
      const nx = Math.floor((r.x / cols) * leftCols);
      const nx2 = Math.max(nx + 1, Math.min(leftCols, Math.round(((r.x + r.w) / cols) * leftCols)));
      r.x = nx;
      r.w = Math.max(1, nx2 - nx);
    }
  }
  for (const r of incoming) {
    const rx = Math.floor((r.x / srcCols) * rightCols);
    const rx2 = Math.max(rx + 1, Math.min(rightCols, Math.round(((r.x + r.w) / srcCols) * rightCols)));
    const ry = Math.floor((r.y / srcRows) * rows);
    const ry2 = Math.max(ry + 1, Math.min(rows, Math.round(((r.y + r.h) / srcRows) * rows)));
    r.x = leftCols + rx;
    r.w = Math.max(1, rx2 - rx);
    r.y = ry;
    r.h = Math.max(1, ry2 - ry);
    existing.push(r);
  }
  targetSc.regions = existing;
}

function renderCompanionPane() {
  const pane = $('#companionPane');
  const wrap = $('#canvasWrap');
  if (!pane || !wrap) return;
  const screens = getScreens(state.layout);
  const curSc = activeScreenOf(state.layout, state.activeScreenId);
  const compId = state.companionScreenId && state.companionScreenId !== curSc.id ? state.companionScreenId : '';
  const comp = compId ? screens.find((s) => s.id === compId) : null;
  if (!comp) {
    pane.hidden = true;
    wrap.classList.remove('has-companion');
    return;
  }
  pane.hidden = false;
  wrap.classList.add('has-companion');
  const cols = comp.grid?.cols || 12;
  const rows = comp.grid?.rows || 12;
  const isChild = comp.parentScreen === curSc.id;
  pane.innerHTML = `
    <div class="companion-head">
      <span>${isChild ? '📂 하위 페이지' : '📄 나란히 보기'}</span>
      <b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(comp.title || comp.id)}</b>
      <button type="button" class="btn tiny" id="btnCompFocus" title="이 페이지를 메인 캔버스에서 편집">편집</button>
      <button type="button" class="btn tiny ghost" id="btnCompClose" title="나란히 보기 닫기">✕</button>
    </div>
    <p class="muted small-note" style="margin:0">기존 페이지 옆에서 구성을 함께 보며 정리할 수 있습니다. 영역을 누르면 바로 해당 페이지 편집으로 전환됩니다.</p>
    <div class="companion-grid">
      ${(comp.regions || []).map((r) => `
        <div class="companion-reg" data-comp-reg="${esc(r.id)}" style="--c:${r.color || '#5b5bd6'};left:${(r.x / cols) * 100}%;top:${(r.y / rows) * 100}%;width:${(r.w / cols) * 100}%;height:${(r.h / rows) * 100}%" title="${esc(r.title || r.id)}">
          ${esc(r.title || r.id)}
        </div>`).join('') || '<span class="muted small-note" style="padding:10px;display:block">영역이 없습니다</span>'}
    </div>`;
  $('#btnCompClose')?.addEventListener('click', () => { state.companionScreenId = ''; renderCompanionPane(); fitCanvas(); });
  $('#btnCompFocus')?.addEventListener('click', () => {
    const prevId = curSc.id;
    state.activeScreenId = comp.id;
    state.layout.activeScreen = comp.id;
    state.companionScreenId = prevId;
    state.path = [];
    renderAll();
    fitCanvas();
  });
  pane.querySelectorAll('[data-comp-reg]').forEach((el) => {
    el.addEventListener('click', () => {
      const prevId = curSc.id;
      state.activeScreenId = comp.id;
      state.layout.activeScreen = comp.id;
      state.companionScreenId = prevId;
      state.selected = el.dataset.compReg;
      state.path = [];
      renderAll();
      fitCanvas();
    });
  });
}

function renderScreenBar() {
  const bar = $('#screenBar');
  const pBar = $('#previewScreenBar');
  if (!state.layout) return;
  const screens = getScreens(state.layout);
  const ordered = orderedScreens(screens);
  const curId = activeScreenOf(state.layout, state.activeScreenId).id;
  if (bar) {
    bar.innerHTML = ordered.map(({ sc, depth }, idx) => {
      const scBusy = flatten(sc).some((e) => state.busy.has(e.region.id));
      return `
      <div class="screen-tab ${sc.id === curId ? 'on' : ''} ${depth > 0 ? 'is-child' : ''} ${scBusy ? 'is-busy' : ''}" data-screen-id="${esc(sc.id)}" draggable="true" title="드래그해서 다른 페이지 위에 놓으면 합치기/하위 연결, 위아래 경계에 놓으면 순서를 바꿉니다">
        <span>${screenIcon(sc, depth)}</span>
        <span class="sc-name" title="${esc(sc.title || sc.id)}">${esc(sc.title || sc.id)}</span>
        ${scBusy ? '<span class="busy-pill">⚡ 작업 중</span>' : idx === 0 && screens.length > 1 ? '<span class="sc-main-badge">메인</span>' : ''}
        <span class="muted" style="font-size:10px">${(sc.regions || []).length}</span>
        ${screenWhoButtonHtml(sc, { multi: screens.length > 1 })}
        ${depth > 0 ? `<button type="button" class="sc-del" data-detach-screen="${esc(sc.id)}" title="하위 연결 해제 (독립 페이지로)">↗</button>` : ''}
        ${screens.length > 1 ? `<button type="button" class="sc-del" data-del-screen="${esc(sc.id)}" title="이 화면 삭제">✕</button>` : ''}
        ${skelView() === 'skel' && screens.length <= 12 ? screenShotHtml(sc, sc.grid || state.layout.grid) : ''}
      </div>`;
    }).join('') + pinButtonHtml(screens);
  }
  if (pBar) {
    // 만든 뒤 확인 중이고 앱에 스스로 화면을 오가는 탭이 있으면, 제작기의 "화면:" 줄은 겹치므로 숨긴다
    const gs = guideState();
    pBar.hidden = screens.length <= 1 || (gs.open && gs.step === 'check' && appHasOwnTabs(screens.map((sc) => flatten(sc).map((e) => state.files[e.region.id]?.js || ''))));
    pBar.innerHTML = screens.length > 1
      ? `<span class="muted small-note" style="flex:none">화면:</span>` +
        ordered.map(({ sc, depth }) => `<button type="button" class="ps-btn ${sc.id === curId ? 'on' : ''}" data-preview-screen="${esc(sc.id)}">${screenIcon(sc, depth)} ${esc(sc.title || sc.id)}</button>`).join('')
      : '';
  }
  markPreviewSizes(devicesOf(currentScreen())); // 지금 화면이 쓰지 않는 기기 크기 단추는 흐리게
  renderCompanionPane();
}

$('#previewScreenBar')?.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-preview-screen]');
  if (!b) return;
  noteManualScreen(); // 🔭 만드는 동안 사람이 화면을 바꾸면 한동안 따라가지 않는다
  const sid = b.dataset.previewScreen;
  state.activeScreenId = sid;
  state.layout.activeScreen = sid;
  state.path = [];
  state.multi.clear();
  renderScreenBar();
  renderList();
  renderCanvas();
  const link = $('#previewNewTab');
  if (link && !window.__WEB_STANDALONE__) link.href = `${PREVIEW_BASE}/preview?screen=${encodeURIComponent(sid)}`;
  preview.contentWindow?.postMessage({ type: 'switch-screen', screen: sid }, '*');
});

// 12×12 ↔ 24×24 격자 밀도 원클릭 전환 (기존 영역 좌표 자동 스케일링)
// ⚙ 세밀하게 (쉬운 모드): 칸 수·간격·24×24 를 위 줄에 펼치거나 접는다. 고른 것은 이 기기에 기억
{
  const fineBtn = $('#btnFineGrid');
  const setFine = (on) => {
    $('#stageBar')?.classList.toggle('fine', on);
    fineBtn?.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  let fineOn = false;
  try { fineOn = localStorage.getItem('ide-fine-grid') === '1'; } catch {}
  setFine(fineOn);
  fineBtn?.addEventListener('click', () => {
    fineOn = !fineOn;
    try { localStorage.setItem('ide-fine-grid', fineOn ? '1' : '0'); } catch {}
    setFine(fineOn);
    fitCanvas(); // 위 줄 높이가 바뀌면 캔버스 크기도 다시 맞춘다
  });
}
$('#btnDenseGrid')?.addEventListener('click', () => {
  const c = cur();
  if (!c?.grid) return;
  const isDense = c.grid.cols >= 24;
  if (!isDense) {
    const scaleX = 24 / c.grid.cols;
    const scaleY = 24 / c.grid.rows;
    c.grid.cols = 24;
    c.grid.rows = 24;
    for (const r of c.regions || []) {
      r.x = Math.round(r.x * scaleX);
      r.y = Math.round(r.y * scaleY);
      r.w = Math.max(1, Math.round(r.w * scaleX));
      r.h = Math.max(1, Math.round(r.h * scaleY));
    }
    toast('격자를 24×24로 2배 촘촘하게 전환했습니다');
  } else {
    c.grid.cols = 12;
    c.grid.rows = 12;
    for (const r of c.regions || []) {
      r.x = Math.min(11, Math.floor(r.x / 2));
      r.y = Math.min(11, Math.floor(r.y / 2));
      r.w = Math.max(1, Math.min(12 - r.x, Math.round(r.w / 2)));
      r.h = Math.max(1, Math.min(12 - r.y, Math.round(r.h / 2)));
    }
    toast('격자를 기본 12×12로 되돌렸습니다');
  }
  saveLayout(true);
  renderAll();
  fitCanvas();
});

$('#screenBar')?.addEventListener('click', async (ev) => {
  const detach = ev.target.closest('[data-detach-screen]');
  if (detach) {
    const id = detach.dataset.detachScreen;
    const sc = ensureScreensArray().find((s) => s.id === id);
    if (sc) {
      delete sc.parentScreen;
      if (state.companionScreenId === id) state.companionScreenId = '';
      saveLayout(true);
      renderAll();
      toast(`"${sc.title || id}" 페이지를 독립 페이지로 분리했습니다`);
    }
    return;
  }
  // 📱💻 화면마다 누가(🧑‍🏫 선생님 화면)·어떤 기기 — 예전 🧑‍🏫 단추를 합침 (screen-devices-ui.js)
  const who = ev.target.closest('[data-who-screen]');
  if (who) {
    await editScreenWho(who.dataset.whoScreen, {
      layout: state.layout, current: currentScreen(), files: state.files, save: () => saveLayout(true),
      refresh: () => { if (state.device !== 'desktop' && !wantsBreakpoint(currentScreen(), state.device)) { state.device = 'desktop'; state.bpView = null; } renderAll(); },
      sendEdit: (text) => runPreviewPrompt({ overrideText: text, overrideMode: 'edit' }),
    });
    return;
  }
  if (ev.target.closest('[data-teacher-pin]')) { setTeacherPin(); return; }
  const del = ev.target.closest('[data-del-screen]');
  if (del) {
    const id = del.dataset.delScreen;
    const screens = ensureScreensArray();
    if (screens.length <= 1) return;
    const target = screens.find((s) => s.id === id);
    if (!(await confirmBox(`"${target?.title || id}" 화면을 지울까요?\n잘못 지웠으면 ⋯ 더 보기의 ↩ 되돌리기로 다시 살릴 수 있어요.`, '지우기'))) return;
    for (const s of screens) if (s.parentScreen === id) delete s.parentScreen;
    state.layout.screens = screens.filter((s) => s.id !== id);
    if (state.activeScreenId === id) state.activeScreenId = state.layout.screens[0].id;
    if (state.companionScreenId === id) state.companionScreenId = '';
    state.layout.activeScreen = state.activeScreenId;
    state.layout.regions = state.layout.screens[0].regions;
    state.selected = null;
    state.path = [];
    saveLayout(true);
    return renderAll();
  }
  const tab = ev.target.closest('[data-screen-id]');
  if (!tab) return;
  state.activeScreenId = tab.dataset.screenId;
  state.layout.activeScreen = state.activeScreenId;
  state.path = [];
  state.multi.clear();
  preview.contentWindow?.postMessage({ type: 'switch-screen', screen: state.activeScreenId }, '*');
  renderAll();
  fitCanvas();
});

// 화면(페이지) 드래그 앤 드롭: 다른 페이지 위에 놓으면 합치기/하위 연결 선택 → 레이아웃 편집창으로 이동
let dragScreenId = '';
const clearScreenDropMarks = () => $('#screenBar')?.querySelectorAll('.screen-tab').forEach((el) => el.classList.remove('drop-onto', 'drop-before', 'drop-after'));

$('#screenBar')?.addEventListener('dragstart', (ev) => {
  const tab = ev.target.closest('.screen-tab[data-screen-id]');
  if (!tab) return;
  dragScreenId = tab.dataset.screenId;
  ev.dataTransfer.effectAllowed = 'move';
  ev.dataTransfer.setData('text/plain', dragScreenId);
});
$('#screenBar')?.addEventListener('dragend', () => {
  dragScreenId = '';
  clearScreenDropMarks();
});
$('#screenBar')?.addEventListener('dragover', (ev) => {
  if (!dragScreenId) return;
  const tab = ev.target.closest('.screen-tab[data-screen-id]');
  if (!tab || tab.dataset.screenId === dragScreenId) return;
  ev.preventDefault();
  clearScreenDropMarks();
  const rect = tab.getBoundingClientRect();
  const ratio = (ev.clientY - rect.top) / Math.max(1, rect.height);
  if (ratio < 0.25) tab.classList.add('drop-before');
  else if (ratio > 0.75) tab.classList.add('drop-after');
  else tab.classList.add('drop-onto');
});
$('#screenBar')?.addEventListener('drop', async (ev) => {
  const tab = ev.target.closest('.screen-tab[data-screen-id]');
  const srcId = dragScreenId || ev.dataTransfer.getData('text/plain');
  dragScreenId = '';
  const mode = tab?.classList.contains('drop-before') ? 'before' : tab?.classList.contains('drop-after') ? 'after' : 'onto';
  clearScreenDropMarks();
  if (!tab || !srcId || tab.dataset.screenId === srcId) return;
  ev.preventDefault();
  const dstId = tab.dataset.screenId;
  const screens = ensureScreensArray();
  const src = screens.find((s) => s.id === srcId);
  const dst = screens.find((s) => s.id === dstId);
  if (!src || !dst) return;

  // 위·아래 경계에 놓으면 순서 변경 (맨 위가 자동으로 메인페이지)
  if (mode === 'before' || mode === 'after') {
    const rest = screens.filter((s) => s.id !== srcId);
    let idx = rest.findIndex((s) => s.id === dstId);
    if (mode === 'after') idx++;
    rest.splice(idx, 0, src);
    state.layout.screens = rest;
    state.layout.regions = rest[0].regions;
    saveLayout(true);
    renderAll();
    toast(idx === 0 ? `"${src.title || src.id}" 페이지를 메인페이지(첫 화면)로 올렸습니다` : `페이지 순서를 변경했습니다`);
    return;
  }

  // 다른 페이지 위에 놓으면 합치기 vs 하위 페이지 연결 선택 + AI에게 전달할 이유·작업 내용 입력
  const pending = dialog('페이지 연결 · AI 작업 요청', `
    <p style="margin:0 0 8px"><b>"${esc(src.title || src.id)}"</b> 페이지를 <b>"${esc(dst.title || dst.id)}"</b> 페이지에 어떻게 연결할까요?</p>
    <label style="display:flex;gap:8px;align-items:flex-start;padding:8px;border:1px solid var(--line);border-radius:8px;cursor:pointer">
      <input type="radio" name="scDropMode" value="merge" checked>
      <span><b>🔗 이 페이지에 합치기 (병합)</b><br><span class="muted small-note">두 페이지의 영역을 한 화면으로 합칩니다. 빈칸이 없으면 기존 레이아웃 오른쪽 옆에 나란히 배치되어 겹치지 않습니다.</span></span>
    </label>
    <label style="display:flex;gap:8px;align-items:flex-start;padding:8px;border:1px solid var(--line);border-radius:8px;cursor:pointer">
      <input type="radio" name="scDropMode" value="child">
      <span><b>📂 하위(종속) 페이지로 연결</b><br><span class="muted small-note">페이지 목록에서 하위 트리로 묶고, 레이아웃 설정창에서 기존 페이지 옆에 나란히 띄워 함께 편집합니다.</span></span>
    </label>
    <label style="display:grid;gap:4px;margin-top:8px">
      <span><b>🤖 AI에게 전달할 합치는 이유 · 작업 내용</b> <span class="muted small-note">(선택 — 적으면 배치 적용 후 바로 AI와 이어서 작업합니다)</span></span>
      <textarea id="scDropPrompt" rows="3" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;font-family:inherit;font-size:13px" placeholder="예: AI 도우미를 수행평가 화면 오른쪽에 붙이고, 접기/펼치기 버튼으로 열고 닫을 수 있게 연결해 줘"></textarea>
    </label>`, '적용하고 계속');
  const ok = await pending;
  if (!ok) return;
  const choice = document.querySelector('input[name="scDropMode"]:checked')?.value || 'merge';
  const aiReason = ($('#scDropPrompt')?.value || '').trim();
  const srcTitle = src.title || src.id;
  const dstTitle = dst.title || dst.id;
  const movedNames = (src.regions || []).map((r) => `${r.title || r.id}(${r.id})`).join(', ');

  if (choice === 'merge') {
    await api('POST', '/api/snapshots', { label: `페이지 병합 전 (${srcTitle} → ${dstTitle})`, auto: true }).catch(() => {});
    mergeScreensSideBySide(dst, src);
    for (const s of screens) if (s.parentScreen === src.id) s.parentScreen = dst.id;
    state.layout.screens = screens.filter((s) => s.id !== src.id);
    state.activeScreenId = dst.id;
    state.layout.activeScreen = dst.id;
    state.layout.regions = state.layout.screens[0].regions;
    state.companionScreenId = '';
    state.path = [];
    state.selected = null;
    saveLayout(true);
    renderAll();
    fitCanvas();
    reloadPreview();
    toast(`"${srcTitle}" 영역을 "${dstTitle}" 오른쪽 옆에 합쳤습니다.`);
  } else {
    if (dst.parentScreen === src.id) delete dst.parentScreen;
    src.parentScreen = dst.id;
    state.activeScreenId = dst.id;
    state.layout.activeScreen = dst.id;
    state.companionScreenId = src.id;
    state.path = [];
    state.selected = null;
    saveLayout(true);
    renderAll();
    fitCanvas();
    toast(`${josa(`"${srcTitle}"`, '을/를')} "${dstTitle}"의 하위 페이지로 연결했습니다.`);
  }

  if (aiReason) {
    setView('preview');
    const fullAiMsg = `"${srcTitle}" 페이지(${movedNames || src.id})를 "${dstTitle}" 페이지에 ${choice === 'merge' ? '오른쪽 옆으로 병합' : '하위 페이지로 연결'}했습니다.\n이유 및 작업 요청: ${aiReason}`;
    runPreviewPrompt({ overrideText: fullAiMsg, overrideMode: 'auto' });
  } else {
    setView('design');
    fitCanvas();
  }
});

$('#btnAddScreen')?.addEventListener('click', async () => {
  const title = await promptBox('새 화면 이름 (예: 교사 화면, 결과 화면)', '새 화면');
  if (!title?.trim()) return;
  const screens = ensureScreensArray();
  const base = title.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || `screen-${screens.length + 1}`;
  let id = base;
  for (let k = 2; screens.some((s) => s.id === id); k++) id = `${base}-${k}`;
  screens.push({
    id,
    title: title.trim(),
    grid: { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 },
    regions: [],
  });
  state.activeScreenId = id;
  state.layout.activeScreen = id;
  state.path = [];
  state.selected = null;
  saveLayout(true);
  renderAll();
  fitCanvas();
  toast(`"${title.trim()}" 화면을 더했어요. 대화창에 "이 화면으로 가는 버튼을 만들어 줘"라고 하면 앱에서 갈 수 있어요`);
});

function renderList() {
  renderScreenBar();
  const sc = currentScreen();
  const all = flatten(sc);
  $('#regionCount').textContent = `(${all.length})`;
  $('#regionList').innerHTML = all
    .map(({ region: r, depth }) => {
      const busy = state.busy.has(r.id);
      return `<li data-id="${r.id}" class="${state.selected === r.id ? 'on' : state.multi.has(r.id) ? 'multi' : ''}${busy ? ' is-busy' : ''}" style="padding-left:${8 + depth * 14}px">
      <span class="dot" style="background:${r.color}"></span>
      <span class="name" title="${esc(r.id)}">${isContainer(r) ? '▦ ' : ''}${esc(r.title || r.id)}</span>
      ${busy ? '<span class="busy-pill">⚡ 작업 중</span>' : hasCode(r.id) ? '<span class="badge">✓</span>' : ''}
    </li>`;
    })
    .join('') || '<li class="muted">아직 칸이 없어요</li>';
}
$('#regionList').addEventListener('click', (ev) => {
  const li = ev.target.closest('li[data-id]');
  if (!li) return;
  const id = li.dataset.id;
  // 그 영역이 들어 있는 레벨로 캔버스를 옮긴다
  const path = ancestors(state.layout, id);
  if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
    if (path.join('/') !== state.path.join('/')) return toast('같은 화면에 나란히 있는 칸끼리만 함께 고를 수 있어요', true);
    return toggleMulti(id);
  }
  state.multi.clear();
  if (path.join('/') !== state.path.join('/')) {
    state.path = path;
    fitCanvas();
  }
  select(id);
});
$('#regionList').addEventListener('dblclick', (ev) => {
  const li = ev.target.closest('li[data-id]');
  if (li) enter(li.dataset.id);
});

// 여러 개 선택: 지금 선택된 영역도 함께 묶는다
function toggleMulti(id) {
  if (state.selected && !state.multi.size) state.multi.add(state.selected);
  if (state.multi.has(id)) state.multi.delete(id);
  else state.multi.add(id);
  state.selected = state.multi.size === 1 ? [...state.multi][0] : null;
  if (state.multi.size <= 1) state.multi.clear();
  renderAll();
}

// ───────────── 인스펙터 ─────────────
async function refreshSessions() {
  try {
    const { sessions } = await api('GET', '/api/sessions');
    state.sessionsMap = sessions || {};
  } catch {}
}

async function select(id, tab, sessionKey = '') {
  flushAllPromptSaves(false);
  state.selected = id;
  state.sessionMode = id ? 'region' : 'integrated';
  state.activeSessionKey = id ? (sessionKey || `region:${id}`) : '';
  if (tab) state.tab = tab;
  if (id) await Promise.all([loadRegion(id).catch((e) => toast(e.message, true)), refreshSessions()]);
  renderAll();
}

function sessionBarHtml() {
  const leafRegions = allRegions().filter((r) => !isContainer(r));
  const regionSessions = Object.values(state.sessionsMap || {}).filter((s) => s.key?.startsWith('region:'));
  return renderSessionBar({
    mode: state.sessionMode,
    selectedRegion: state.selected,
    activeSessionKey: state.activeSessionKey,
    regionSessions,
    regions: leafRegions,
    busySet: state.busy,
    verifyRunning: state.verify.running,
    verifyReport: state.verify.report,
    esc,
  });
}

async function switchSessionMode(mode) {
  flushAllPromptSaves(false);
  state.sessionMode = mode;
  state.multi.clear();
  if (mode === 'integrated') {
    state.selected = null;
  } else if (mode === 'region') {
    if (!state.selected || !region(state.selected)) {
      const first = allRegions().find((r) => !isContainer(r)) || allRegions()[0];
      if (first) {
        state.selected = first.id;
        await loadRegion(first.id).catch(() => {});
      }
    }
  } else if (mode === 'verify') {
    state.selected = null;
    api('GET', '/api/sessions/verify').then((s) => {
      state.verify.history = s.entries || [];
      if (state.sessionMode === 'verify') renderInspector();
    }).catch(() => {});
    if (!state.verify.report && !state.verify.running) runVerifySession();
  }
  renderAll();
}

// signal: ⏹ 그만 고치기 (서버가 떠 있는 점검 브라우저까지 끝낸다). 멈춘 것은 오류가 아니라 알림을 띄우지 않는다
async function runVerifySession({ focus = null, quick = false, signal } = {}) {
  if (state.verify.running) return state.verify.report;
  state.verify.running = true;
  renderInspector();
  try {
    state.verify.report = await api('POST', '/api/verify', { runBrowser: !quick, ...(focus ? { focus } : {}) }, signal); state.verify.at = Date.now();
    const s = await api('GET', '/api/sessions/verify').catch(() => ({ entries: [] }));
    state.verify.history = s.entries || [];
  } catch (e) {
    if (e?.name !== 'AbortError') toast(e.message, true);
  }
  state.verify.running = false;
  renderInspector();
  return state.verify.report;
}

async function runAutoHealLoop() {
  if (state.verify.healing || !state.verify.report) return;
  const leafIds = allRegions().filter((r) => !isContainer(r)).map((r) => r.id);
  const failing = extractFailingRegions(state.verify.report, leafIds, state.files);
  if (!failing.size) {
    // 특정 영역에 매핑되지 않는 문제는 통합 세션 요청으로 넘긴다
    if (!proj.loaded) await loadProject();
    state.sessionMode = 'integrated';
    state.selected = null;
    proj.tab = 'request';
    proj.request = buildVerifyFixPrompt(state.verify.report);
    saveProjectDraft();
    renderAll();
    return toast('발견된 문제를 통합 세션 요청에 채웠습니다. "🧭 계획 세우기"를 눌러 수정하세요');
  }
  state.verify.healing = true;
  state.verify.healLog = `🩺 실패 영역 ${failing.size}개(${[...failing.keys()].join(', ')})에 대해 자동 수정 루프를 시작합니다…\n`;
  renderInspector();
  try {
    await api('POST', '/api/snapshots', { label: `검증 세션 자동 수정 전 (${[...failing.keys()].join(', ')})`, auto: true });
    state.verify.healLog += '🕘 수정 전 스냅샷 저장 완료\n⚡ 실패한 영역 세션들을 병렬로 호출합니다…\n';
    renderInspector();
    const tasks = [...failing.entries()].map(async ([rid, issues]) => {
      const fixReq = `검증 세션에서 이 영역(${rid})에 다음 문제가 발견되었습니다. 기존 기능을 유지하면서 아래 문제를 정확히 수정하세요:\n${issues.map((x) => `- ${x}`).join('\n')}`;
      const res = await generateRegion(rid, fixReq, '검증 세션 자동 복구 루프', { review: false });
      // 코드가 그대로면 "수정 완료"라고 적지 않는다
      state.verify.healLog += !res.ok
        ? `<span class="err">✗ [${esc(rid)}] 수정 실패: ${esc(res.error)}</span>\n`
        : res.same
          ? `<span class="muted">ℹ [${esc(rid)}] AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못해 그대로 뒀어요 (점검이 틀렸을 수 있어요)</span>\n`
          : `<span class="ok">✓ [${esc(rid)}] 수정 완료</span>\n`;
      if (state.sessionMode === 'verify') renderInspector();
      return res;
    });
    await Promise.all(tasks);
    state.verify.healLog += '\n🔍 수정 후 재검증을 실행합니다…\n';
    renderInspector();
    const after = await runVerifySession();
    const vc = after ? countVerifyIssues(after) : null;
    state.verify.healLog += vc && vc.totalErrors === 0
      ? '<span class="ok">✅ 재검증 완료: 모든 핵심 검증을 통과했습니다!</span>\n'
      : `<span class="err">⚠ 재검증 후 남은 문제: ${vc?.totalErrors ?? '?'}건</span>\n`;
  } catch (e) {
    state.verify.healLog += `<span class="err">✗ 자동 수정 오류: ${esc(e.message)}</span>\n`;
  }
  state.verify.healing = false;
  reloadPreview();
  renderAll();
}

function draft(id, key) {
  return state.drafts[id]?.[key] ?? state.files[id]?.[key] ?? '';
}
function isDirty(id, key) {
  return state.drafts[id]?.[key] !== undefined && state.drafts[id][key] !== state.files[id]?.[key];
}

function renderInspector() {
  const box = $('#inspector');
  if (state.multi.size >= 2) {
    const picked = sorted([...state.multi].map(region).filter(Boolean));
    const ok = unionRect(picked) && !picked.some(isContainer);
    box.innerHTML = `${sessionBarHtml()}<div class="insp-empty">
      <p><b>${picked.length}개 영역 선택됨</b></p>
      <ul class="pick-list">${picked.map((p) => `<li><span class="dot" style="background:${p.color}"></span>${esc(p.title || p.id)} <span class="muted mono">#${esc(p.id)}</span></li>`).join('')}</ul>
      <div class="actions"><button class="btn primary" id="btnMerge" ${ok ? '' : 'disabled'}>⧉ 하나로 합치기</button>
        <button class="btn ghost" id="btnClearMulti">선택 해제</button></div>
      <p class="muted">${ok
        ? `합치면 <b>${esc(picked[0].title || picked[0].id)}</b> 의 ID 가 남고, 나머지 영역의 HTML·CSS·JS 는 뒤에 이어 붙습니다. 빠지는 폴더는 .trash 로 옮겨집니다.`
        : picked.some(isContainer)
          ? '안쪽 레이아웃이 있는 영역은 먼저 "안쪽 레이아웃 풀기"를 하세요.'
          : '합친 모양이 빈틈없는 직사각형이 되어야 합칠 수 있습니다.'}</p>
    </div>`;
    return;
  }
  if (state.sessionMode === 'verify') {
    box.innerHTML = `${sessionBarHtml()}${renderVerifySessionPanel({
      report: state.verify.report,
      running: state.verify.running,
      healing: state.verify.healing,
      healLog: state.verify.healLog,
      history: state.verify.history,
      esc,
      chip,
    })}`;
    const log = $('#verifyHealLog');
    if (log) log.scrollTop = log.scrollHeight;
    return;
  }
  const r = state.selected && region(state.selected);
  if (!r || state.sessionMode === 'integrated') return renderProjectPanel(box);
  const busy = state.busy.has(r.id);
  const tabs = FILE_TABS.map((t) => `<button data-tab="${t.key}" class="${state.tab === t.key ? 'on' : ''}">${t.label}${isDirty(r.id, t.key) ? '<span class="dirty"> •</span>' : ''}</button>`).join('');

  const container = isContainer(r);
  let body = '';
  if (state.tab === 'features') {
    body = container ? containerFeaturesHtml(r) : featuresHtml(r);
  } else if (container && ['prompt', 'html'].includes(state.tab)) {
    body = `<div class="insp-empty"><p><b>▦ 안쪽 레이아웃이 있는 영역입니다.</b></p>
      <p>화면에는 안쪽 영역들이 그려지고, 이 영역 자신의 HTML 은 쓰이지 않습니다.
      안쪽 각 영역을 선택해서 프롬프트로 구현하세요. (이 영역의 CSS·JS 는 그대로 적용됩니다)</p>
      <div class="actions"><button class="btn primary" id="btnEnter">▸ 안쪽 레이아웃 열기</button></div></div>`;
  } else if (state.tab === 'prompt') {
    const imgs = state.images[r.id] || [];
    body = `${state.inspected?.region === r.id ? renderInspectCard(state.inspected, busy, esc) : ''}
      <textarea class="prompt" id="promptInput" placeholder="이 영역에 구현할 내용을 적으세요. (스크린샷 붙여넣기 Ctrl+V · 드래그 첨부 가능)&#10;예) 로고와 메뉴(홈, 소개, 문의)가 있는 상단 내비게이션. 메뉴를 누르면 'nav:select' 이벤트를 보낸다.">${esc(draft(r.id, 'prompt'))}</textarea>
      ${renderImageStrip(imgs, r.id, esc)}
      <div class="actions">
        <button class="btn primary" id="btnGenerate" ${busy ? 'disabled' : ''}>${busy ? '만드는 중…' : '⚡ AI 로 이 칸 만들기'}</button>
        <button class="btn ghost" id="btnRegionImg" title="디자인 참고 스크린샷·와이어프레임 첨부 (최대 4장)">🖼 이미지${imgs.length ? ` (${imgs.length})` : ''}</button>
        <input type="file" id="regionImgInput" accept="image/*" multiple hidden>
        <button class="btn ghost" id="btnCopyPrompt" title="Claude Code 등 다른 도구에 붙여넣을 전체 프롬프트">📋 프롬프트 복사</button>
        <span class="spacer"></span>
        <label class="muted" title="켜면 AI 결과를 바로 저장하지 않고 바뀐 부분을 보여 준 뒤 적용합니다"><input type="checkbox" id="reviewMode" ${state.reviewMode ? 'checked' : ''}> 검토 후 적용</label>
        <span class="muted small-note" id="regionPromptStatus"></span>
        <span class="muted">Ctrl+Enter 실행</span>
      </div>
      <pre class="log" id="genLog">${state.logs[r.id] || '<span>기존 코드가 있으면 그 위에 이어서 수정합니다.</span>'}</pre>
      ${state.pending[r.id] ? reviewHtml(r.id) : ''}`;
  } else if (state.tab === 'history') {
    const list = state.history[r.id] || [];
    body = list.length
      ? `<ul class="history-list">${list.map((v) => `<li><span class="mono">${esc(fmtVersion(v))}</span><button class="btn small" data-restore="${esc(v)}">이 버전으로 되돌리기</button></li>`).join('')}</ul>`
      : '<p class="muted">덮어쓰기 전 버전이 여기에 자동으로 백업됩니다.</p>';
  } else {
    body = `<textarea class="code" id="codeInput" spellcheck="false">${esc(draft(r.id, state.tab))}</textarea>
      <div class="lint-status" id="lintStatus"></div>
      <div class="actions">
        <button class="btn primary" id="btnSaveFile">저장 (Ctrl+S)</button>
        <button class="btn ghost" id="btnRevert" ${isDirty(r.id, state.tab) ? '' : 'disabled'}>변경 취소</button>
        <span class="spacer"></span>
        <span class="muted mono">regions/${esc(r.id)}/${{ html: 'view.html', css: 'style.css', js: 'script.js' }[state.tab]}</span>
      </div>`;
  }

  box.innerHTML = `${sessionBarHtml()}
    <div class="insp-head">
      <label class="field"><span>이름</span><input type="text" id="fTitle" value="${esc(r.title)}"></label>
      <label class="field"><span>ID</span>
        <div class="row"><input type="text" class="mono" id="fId" value="${esc(r.id)}" title="영문 소문자/숫자/하이픈. 폴더 이름으로 쓰입니다">
        <input type="color" id="fColor" value="${r.color}" title="색상"></div></label>
      <div class="field"><span>위치</span>
        <div class="row">
          ${bpActive() ? `<span class="badge-soft">${DEVICES[state.device].label}</span>` : ''}
          열 <input type="number" min="1" data-pos="x" value="${geoOf(r.id).x + 1}">
          행 <input type="number" min="1" data-pos="y" value="${geoOf(r.id).y + 1}">
          너비 <input type="number" min="1" data-pos="w" value="${geoOf(r.id).w}">
          높이 <input type="number" min="1" data-pos="h" value="${geoOf(r.id).h}">
        </div></div>
      <div class="field"><span>레이아웃</span>
        <div class="row">
          ${container
            ? `<button class="btn small" id="btnEnter">▸ 안쪽 열기</button>
               <button class="btn small" id="btnUnwrap" title="안쪽 영역들의 파일을 이 영역 하나로 다시 합칩니다">⧉ 안쪽 레이아웃 풀기</button>`
            : `<select id="splitDir"><option value="h" ${state.splitDir === 'h' ? 'selected' : ''}>좌우 ⫴</option><option value="v" ${state.splitDir === 'v' ? 'selected' : ''}>상하 ☰</option></select>
               <input type="number" id="splitCount" min="2" max="12" value="${state.splitCount}" title="몇 개로">개
               <button class="btn small" id="btnSplit" title="이 영역 자리를 같은 레벨의 영역 여러 개로 나눕니다 (기존 내용은 첫 번째에 남음)">나누기</button>
               <button class="btn small" id="btnSplitInner" title="이 영역 안에 레이아웃을 만들고 그 안에서 나눕니다 (기존 내용은 안쪽 첫 번째로 이동)">안쪽으로 나누기</button>`}
        </div></div>
      <div class="actions"><span class="muted">Shift+클릭으로 여러 영역을 골라 합칠 수 있습니다</span><span class="spacer"></span><button class="btn small danger" id="btnDelete">영역 삭제</button></div>
    </div>
    <nav class="tabs">${tabs}</nav>
    <div class="tab-body">${body}</div>`;

  const log = $('#genLog');
  if (log) log.scrollTop = log.scrollHeight;
  const code = $('#codeInput');
  if (code) {
    const key = state.tab;
    const cm = mountCode(code, key, (value) => onDraftInput(r.id, key, value));
    lintInto($('#lintStatus'), key, draft(r.id, key));
    cm?.focus();
  }
}

// ───────────── 코드 편집기 (CodeMirror) ─────────────
const CM_MODES = { html: 'htmlmixed', css: 'css', js: 'javascript' };

// textarea 를 코드 편집기로 바꾼다. onChange(값) 은 글자가 바뀔 때마다
function mountCode(textarea, lang, onChange) {
  if (!window.CodeMirror) return null; // 편집기 파일을 못 불러오면 일반 입력칸 그대로
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const cm = window.CodeMirror.fromTextArea(textarea, {
    mode: CM_MODES[lang],
    theme: dark ? 'material-darker' : 'default',
    lineNumbers: true,
    indentUnit: 2,
    tabSize: 2,
    matchBrackets: true,
    autoCloseBrackets: true,
    autoCloseTags: lang === 'html',
    styleActiveLine: true,
    extraKeys: {
      'Ctrl-Space': 'autocomplete',
      'Ctrl-/': 'toggleComment',
      'Cmd-/': 'toggleComment',
      'Ctrl-F': 'findPersistent',
      'Ctrl-H': 'replace',
      'Alt-G': 'jumpToLine',
      Tab: (c) => (c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('  ')),
      'Shift-Tab': (c) => c.indentSelection('subtract'),
    },
  });
  cm.on('change', () => {
    textarea.value = cm.getValue();
    onChange(cm.getValue());
  });
  // HTML 태그·CSS 속성은 입력하는 대로 자동완성 후보를 띄운다 (JS 는 Ctrl+Space)
  cm.on('inputRead', (c, change) => {
    if (lang === 'js' || c.state.completionActive) return;
    if (/^[a-zA-Z<-]$/.test(change.text[0])) c.showHint({ completeSingle: false });
  });
  return cm;
}

// 실행하지 않고 문법만 검사 (서버의 저장 전 검사와 같은 기준)
function syntaxProblem(lang, src) {
  if (!src.trim()) return '';
  if (lang === 'js') {
    try {
      new Function('root', 'app', src); // 함수로 만들기만 하고 호출하지 않는다
      return '';
    } catch (e) {
      return `script.js 문법 오류: ${e.message}`;
    }
  }
  if (lang === 'css') {
    let depth = 0;
    for (const c of src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""')) {
      if (c === '{') depth++;
      else if (c === '}' && --depth < 0) return 'style.css: 닫는 } 가 더 많습니다';
    }
    return depth ? `style.css: 여는 { 가 ${depth}개 닫히지 않았습니다` : '';
  }
  return '';
}

let lintTimer;
function lintInto(el, lang, src) {
  if (!el) return;
  clearTimeout(lintTimer);
  lintTimer = setTimeout(() => {
    const p = syntaxProblem(lang, src);
    el.className = `lint-status ${p ? 'bad' : 'good'}`;
    el.textContent = p ? `⚠ ${p}` : lang === 'html' ? '' : '✓ 문법 이상 없음';
  }, 300);
}

// 프롬프트 자동 저장 상태 표시 · 오류 알림 (연속 알림 방지)
let lastSaveErrAt = 0;
function showPromptSaveError(err) {
  const now = Date.now();
  if (now - lastSaveErrAt < 4000) return;
  lastSaveErrAt = now;
  const msg = err?.message || String(err);
  toast(`프롬프트 저장 실패: ${msg} (로컬 서버를 최신 버전으로 재시작했는지 확인하세요)`, true);
}
function setSaveHint(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

const regionPromptTimers = {};
function flushRegionPromptSave(id, keepalive = false) {
  if (!id || !regionPromptTimers[id]) return;
  clearTimeout(regionPromptTimers[id]);
  delete regionPromptTimers[id];
  const value = state.drafts[id]?.prompt;
  if (typeof value !== 'string' || value === state.files[id]?.prompt) return;
  if (keepalive) {
    try { fetch(`/api/regions/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: value }), keepalive: true }); } catch {}
    return;
  }
  setSaveHint('#regionPromptStatus', '저장 중…');
  api('PUT', `/api/regions/${id}`, { prompt: value })
    .then(() => {
      if (state.files[id]) state.files[id].prompt = value;
      if (state.drafts[id]?.prompt === value) delete state.drafts[id].prompt;
      const tabBtn = inspector.querySelector('.tabs [data-tab="prompt"]');
      if (tabBtn && state.selected === id) tabBtn.innerHTML = FILE_TABS.find((x) => x.key === 'prompt').label + (isDirty(id, 'prompt') ? '<span class="dirty"> •</span>' : '');
      setSaveHint('#regionPromptStatus', '✓ 자동 저장됨');
    })
    .catch((e) => {
      setSaveHint('#regionPromptStatus', '⚠ 저장 실패');
      showPromptSaveError(e);
    });
}
function scheduleRegionPromptSave(id) {
  setSaveHint('#regionPromptStatus', '저장 중…');
  clearTimeout(regionPromptTimers[id]);
  regionPromptTimers[id] = setTimeout(() => flushRegionPromptSave(id), 450);
}

// 프롬프트·코드 입력이 바뀌었을 때: 초안 저장, 탭의 • 표시, 변경 취소 버튼, 문법 검사
function onDraftInput(id, key, value) {
  (state.drafts[id] ||= {})[key] = value;
  const tabBtn = inspector.querySelector(`.tabs [data-tab="${key}"]`);
  if (tabBtn) tabBtn.innerHTML = FILE_TABS.find((x) => x.key === key).label + (isDirty(id, key) ? '<span class="dirty"> •</span>' : '');
  const revert = $('#btnRevert');
  if (revert) revert.disabled = !isDirty(id, key);
  if (key === 'prompt') scheduleRegionPromptSave(id);
  else lintInto($('#lintStatus'), key, value);
}

const inspector = $('#inspector');

// ───────────── 프로젝트 전체 프롬프트 ─────────────
// 영역을 선택하지 않았을 때 인스펙터에 보이는 패널: 요청 → AI 계획(영역별 지시) → 단계별 실행
const proj = {
  loaded: false,
  tab: 'workflow',
  request: '',
  appPrompt: '',
  plan: null,
  log: '',
  planning: false,
  running: false,
  status: {}, // 단계 번호 → 'running' | 'done' | 'error'
  runLog: '',
  images: [], // 프로젝트 계획 참고 이미지
  wf: { step: 1, workload: '', proposed: null, distributed: [], checklist: [], deployReady: false },
  wfBusy: false,
  wfBuildLog: '',
};
const PROJ_TABS = [
  { key: 'workflow', label: '🚀 7단계 제작' },
  { key: 'request', label: '자유 요청' },
  { key: 'app', label: '앱 설명' },
  { key: 'memo', label: '결정 메모' },
  { key: 'log', label: '기록' },
];

async function loadProject() {
  const [p, { list }, wf, headRes] = await Promise.all([
    api('GET', '/api/project'),
    api('GET', '/api/layout/backups'),
    api('GET', '/api/workflow').catch(() => proj.wf),
    api('GET', '/api/shared/head').catch(() => ({ text: '' })),
  ]);
  Object.assign(proj, { loaded: true, request: p.request, appPrompt: p.appPrompt, decisions: p.decisions || '', plan: p.plan, log: p.log, status: {}, runLog: '', layoutBackups: list.length, wf: wf || proj.wf, styleKit: detectStyleKit(headRes?.text || '') });
}

// 계획의 새 배치를 축소 그림으로
function layoutPreview(lp, newRegions = []) {
  if (skelView() === 'skel') {
    return proposalShotHtml(lp, newRegions, (id) => {
      const r = region(id);
      return r ? { ...r, parts: effectiveParts(r, state.files[id]?.html || '') } : null;
    });
  }
  const boxes = lp.regions
    .map((p) => {
      const r = region(p.id);
      const n = newRegions.find((x) => x.id === p.id);
      return `<div class="mini${n ? ' new' : ''}" style="--c:${r?.color || '#888'};${placeStyle(p, { cols: lp.cols, rows: lp.rows }, 1)}"><span>${esc(r?.title || n?.title || p.id)}${n ? ' ✚' : ''}</span></div>`;
    })
    .join('');
  return `<div class="layout-preview" style="aspect-ratio:${lp.fill ? '16 / 10' : `${lp.cols} / ${Math.max(lp.rows, 4)}`}"><div class="minis">${boxes}</div></div>`;
}

// 계획의 화면 재구성 항목 (새 영역 · 기능 옮기기 · 빈 영역 지우기)
function reorgItems(plan) {
  return [
    ...(plan.newRegions || []).map((n, i) => ({ key: `new:${i}`, on: n.enabled, valid: true, html: `✚ 새 영역 <b>${esc(n.title)}</b> <span class="mono muted">#${esc(n.id)}</span>${n.newScreen ? ` <span class="tag">${n.screenAudience === 'teacher' ? '🧑‍🏫 선생님 ' : ''}새 화면 "${esc(n.screenTitle || n.screen)}"</span>` : n.screen ? ` <span class="tag">화면 ${esc(n.screen)}</span>` : ''}${n.purpose ? ` — <span class="muted">${esc(n.purpose)}</span>` : ''}` })),
    ...(plan.featureMoves || []).map((m, i) => ({
      key: `move:${i}`, on: m.enabled && m.valid, valid: m.valid, warn: m.warn,
      html: `↗ 기능 <b>${esc(m.name)}</b>: ${esc(region(m.from)?.title || m.from || '?')} → ${esc(region(m.to)?.title || plan.newRegions?.find((n) => n.id === m.to)?.title || m.to)}`,
    })),
    ...(plan.removeRegions || []).map((r, i) => ({ key: `remove:${i}`, on: r.enabled && r.valid, valid: r.valid, warn: r.warn, html: `🗑 빈 영역 지우기 <b>${esc(region(r.id)?.title || r.id)}</b>` })),
    ...(plan.deleteRegions || []).map((r, i) => ({ key: `delete:${i}`, on: r.enabled && r.valid, valid: r.valid, warn: r.warn, html: `🗑 칸 통째로 지우기 <b>${esc(region(r.id)?.title || r.title || r.id)}</b> <span class="muted">(안의 기능도 함께 · 스냅샷으로 되돌리기)</span>` })),
  ];
}

function reorgHtml(plan, icon) {
  const items = reorgItems(plan);
  if (!items.length) return '';
  return `<div class="step layout-step reorg ${proj.status.layout || ''}">
      <div class="step-head"><b>🧩 화면 재구성</b><span class="muted">AI 없이 코드를 그대로 옮깁니다</span><span class="spacer"></span>${icon[proj.status.layout] || ''}</div>
      <ul class="reorg-list">${items.map((x) => `<li class="${x.valid ? '' : 'invalid'}"><label><input type="checkbox" data-reorg="${x.key}" ${x.on ? 'checked' : ''} ${x.valid && !proj.running ? '' : 'disabled'}> <span>${x.html}</span></label>${x.warn ? `<span class="small-note err">${esc(x.warn)}</span>` : ''}</li>`).join('')}</ul>
      <span class="muted small-note">새 영역은 앱 맨 위 레벨에 만들어지고 아래 배치로 자리를 잡습니다. 남는 기능이나 스크립트가 있으면 영역을 지우지 않습니다. 실행 전 스냅샷이 자동 저장됩니다.</span>
    </div>`;
}

async function applyLayoutStep(lp) {
  const res = await api('POST', '/api/layout/restructure', { layout: lp });
  state.layout = res.layout;
  state.path = [];
  proj.layoutBackups = (proj.layoutBackups || 0) + 1;
  renderAll();
  fitCanvas();
}

async function undoLayout() {
  if (!(await confirmBox('칸 배치를 바꾸기 전으로 되돌릴까요?\n칸 안의 내용은 그대로이고 자리만 되돌아가요.', '되돌리기'))) return;
  try {
    const res = await api('POST', '/api/layout/undo');
    state.layout = res.layout;
    state.path = [];
    proj.layoutBackups = Math.max(0, (proj.layoutBackups || 1) - 1);
    toast('레이아웃을 되돌렸습니다');
    reloadPreview();
    renderAll();
    fitCanvas();
  } catch (e) {
    toast(e.message, true);
  }
}

let projSaveTimer;
let wfSaveTimer;
let metaSaveTimer;
let wfPendingPatch = null;
let projPendingSave = false;
let metaPendingSave = false;

function flushProjectDraft(keepalive = false) {
  if (!projPendingSave) return;
  clearTimeout(projSaveTimer);
  projPendingSave = false;
  const payload = { request: proj.request, plan: proj.plan };
  if (keepalive) {
    try { fetch('/api/project', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }); } catch {}
    return;
  }
  setSaveHint('#projSaveStatus', '저장 중…');
  api('PUT', '/api/project', payload)
    .then(() => setSaveHint('#projSaveStatus', '✓ 자동 저장됨'))
    .catch((e) => { setSaveHint('#projSaveStatus', '⚠ 저장 실패'); showPromptSaveError(e); });
}
function saveProjectDraft() {
  projPendingSave = true;
  setSaveHint('#projSaveStatus', '저장 중…');
  clearTimeout(projSaveTimer);
  projSaveTimer = setTimeout(() => flushProjectDraft(false), 450);
}

function flushWorkflowDraft(keepalive = false) {
  if (!wfPendingPatch) return;
  clearTimeout(wfSaveTimer);
  const patch = wfPendingPatch;
  wfPendingPatch = null;
  if (keepalive) {
    try { fetch('/api/workflow', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch), keepalive: true }); } catch {}
    return;
  }
  setSaveHint('#wfSaveStatus', '저장 중…');
  api('PUT', '/api/workflow', patch)
    .then(() => setSaveHint('#wfSaveStatus', '✓ 자동 저장됨'))
    .catch((e) => { setSaveHint('#wfSaveStatus', '⚠ 저장 실패'); showPromptSaveError(e); });
}
function saveWorkflowDraft(patch) {
  wfPendingPatch = { ...(wfPendingPatch || {}), ...patch };
  setSaveHint('#wfSaveStatus', '저장 중…');
  clearTimeout(wfSaveTimer);
  wfSaveTimer = setTimeout(() => flushWorkflowDraft(false), 450);
}

function flushMetaDraft(keepalive = false) {
  if (!metaPendingSave) return;
  clearTimeout(metaSaveTimer);
  metaPendingSave = false;
  const payload = { appPrompt: proj.appPrompt, decisions: proj.decisions };
  if (keepalive) {
    try { fetch('/api/project', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }); } catch {}
    return;
  }
  api('PUT', '/api/project', payload).catch(showPromptSaveError);
}
function saveMetaDraft() {
  metaPendingSave = true;
  clearTimeout(metaSaveTimer);
  metaSaveTimer = setTimeout(() => flushMetaDraft(false), 600);
}

function flushAllPromptSaves(keepalive = false) {
  flushProjectDraft(keepalive);
  flushWorkflowDraft(keepalive);
  flushMetaDraft(keepalive);
  for (const id of Object.keys(regionPromptTimers)) flushRegionPromptSave(id, keepalive);
}
window.addEventListener('beforeunload', () => flushAllPromptSaves(true));

function stepTarget(s) {
  if (s.target === 'shared:css') return '🎨 공통 CSS';
  if (String(s.target).startsWith('module:')) return `🧩 ${s.target.slice(7)} 모듈`;
  const r = region(s.target);
  const n = proj.plan?.newRegions?.find((x) => x.id === s.target);
  return r ? `${r.title || r.id}` : n ? `${n.title} (새 영역)` : `${s.target} (없는 영역)`;
}

function renderProjectPanel(box) {
  if (!proj.loaded) {
    box.innerHTML = '<div class="insp-empty">불러오는 중…</div>';
    loadProject().then(() => !state.selected && renderInspector()).catch((e) => toast(e.message, true));
    return;
  }
  const leafCount = allRegions().filter((r) => !isContainer(r)).length;
  const tabs = PROJ_TABS.map((t) => `<button data-proj-tab="${t.key}" class="${proj.tab === t.key ? 'on' : ''}">${t.label}</button>`).join('');
  let body = '';
  if (proj.tab === 'workflow') {
    body = renderWorkflowPanel({
      wf: proj.wf,
      regions: allRegions().filter((r) => !isContainer(r)),
      screens: getScreens(state.layout),
      styleKit: proj.styleKit || 'builtin',
      verifyDataMode: proj.verifyDataMode || 'mock',
      verifyUpload: proj.verifyUpload || null,
      busy: proj.wfBusy,
      progress: proj.wfProgress,
      buildLog: proj.wfBuildLog,
      verifyBriefing: proj.wfVerifyBriefing,
      layoutPreviewFn: layoutPreview,
      esc,
    });
  } else if (proj.tab === 'request') {
    const plan = proj.plan;
    const lp = plan?.layout;
    const enabledCount = plan ? plan.steps.filter((s) => s.enabled && s.valid).length + (lp?.enabled && lp.valid ? 1 : 0) + reorgItems(plan).filter((x) => x.on).length : 0;
    const icon = { running: '⏳', done: '✅', error: '❌' };
    body = `<textarea class="prompt" id="projRequest" placeholder="앱 전체에 대한 요청을 적으세요. (와이어프레임·스크린샷 붙여넣기 Ctrl+V 가능)&#10;예) 다크 모드를 추가하고, 상단 메뉴에서 켜고 끌 수 있게 해 줘.&#10;예) 채점 결과를 학생별로 볼 수 있는 화면을 만들어 줘.">${esc(proj.request)}</textarea>
      ${renderImageStrip(proj.images, '__proj__', esc)}
      <div class="actions">
        <button class="btn primary" id="btnPlan" ${proj.planning || proj.running ? 'disabled' : ''}>${proj.planning ? '🧭 계획 세우는 중…' : '🧭 계획 세우기'}</button>
        <button class="btn ghost" id="btnProjImg" title="앱 전체 와이어프레임·참고 화면 첨부 (최대 4장)">🖼 이미지${proj.images.length ? ` (${proj.images.length})` : ''}</button>
        <input type="file" id="projImgInput" accept="image/*" multiple hidden>
        <span class="muted">AI 가 영역 ${leafCount}개의 기능을 보고 영역별 작업으로 나눕니다</span>
        <span class="spacer"></span>
        <span class="muted small-note" id="projSaveStatus"></span>
      </div>
      ${plan ? `<div class="plan">
        <p class="plan-summary">${esc(plan.summary || '')}</p>
        ${reorgHtml(plan, icon)}
        ${lp ? `<div class="step layout-step ${proj.status.layout || ''}${lp.valid ? '' : ' invalid'}">
            <label class="step-head"><input type="checkbox" data-layout-on ${lp.enabled && lp.valid ? 'checked' : ''} ${lp.valid && !proj.running ? '' : 'disabled'}>
              <b>📐 레이아웃 재배치</b> <span class="mono muted">${lp.cols}×${lp.rows}${lp.fill ? ' · 화면 채우기' : ''}</span><span class="spacer"></span>${icon[proj.status.layout] || ''}</label>
            ${lp.valid ? layoutPreview(lp, plan.newRegions?.filter((n) => n.enabled && !n.screen) || []) : `<span class="err small-note">AI 가 준 배치를 쓸 수 없습니다: ${esc(lp.error)}</span>`}
            ${lp.autoAdded?.length ? `<span class="small-note">⚠ AI 가 빠뜨린 영역을 맨 아래에 붙였습니다: ${lp.autoAdded.map((id) => esc(region(id)?.title || id)).join(', ')} — 적용 후 캔버스에서 옮기세요</span>` : ''}
            <span class="muted small-note">영역 코드는 그대로 두고 IDE 레이아웃(영역 위치·크기)만 바꿉니다. 캔버스에도 바로 반영되고, 아래 "레이아웃 되돌리기"로 되돌릴 수 있습니다.</span>
          </div>` : ''}
        <ol class="plan-steps">${plan.steps.map((s, i) => `<li class="step ${proj.status[i] || ''}${s.valid ? '' : ' invalid'}">
            <label class="step-head"><input type="checkbox" data-step-on="${i}" ${s.enabled && s.valid ? 'checked' : ''} ${s.valid && !proj.running ? '' : 'disabled'}>
              <b>${esc(stepTarget(s))}</b> <span class="mono muted">${esc(s.target)}</span><span class="spacer"></span>${icon[proj.status[i]] || ''}</label>
            <textarea data-step-prompt="${i}" rows="3" ${proj.running ? 'disabled' : ''}>${esc(s.prompt)}</textarea>
            ${s.valid ? '' : '<span class="err small-note">이 대상은 지금 레이아웃에 없거나 안쪽 레이아웃이 있는 영역이라 실행할 수 없습니다</span>'}
            ${s.warn ? `<span class="small-note">⚠ ${esc(s.warn)}</span>` : ''}
          </li>`).join('')}</ol>
        <div class="actions">
          <button class="btn primary" id="btnRunPlan" ${enabledCount && !proj.running && !proj.planning ? '' : 'disabled'}>${proj.running ? '▶ 실행 중…' : `▶ 선택한 ${enabledCount}단계 실행`}</button>
          <label class="muted" title="켜면 칸 여러 개를 함께 만들어 빨라집니다 (구독 CLI 는 2개씩, API 는 4개씩, 무료 절약 모드는 하나씩)"><input type="checkbox" id="chkParallelRun" ${state.parallelMode ? 'checked' : ''} ${proj.running ? 'disabled' : ''}> ⚡ 영역 병렬 실행</label>
          <button class="btn ghost" id="btnClearPlan" ${proj.running ? 'disabled' : ''}>계획 지우기</button>
        </div>
      </div>` : ''}
      ${proj.layoutBackups ? `<div class="actions"><button class="btn ghost small" id="btnUndoLayout" ${proj.running ? 'disabled' : ''}>↩ 레이아웃 되돌리기 (${proj.layoutBackups})</button><span class="muted small-note">계획으로 바꾼 영역 배치를 이전으로</span></div>` : ''}
      ${proj.runLog ? `<pre class="log" id="projLog">${proj.runLog}</pre>` : ''}`;
  } else if (proj.tab === 'app') {
    body = `<p class="muted small-note">앱 전체의 목적·대상·분위기·색감·데이터 흐름. 모든 영역 구현과 프로젝트 계획에 함께 전달됩니다.</p>
      <textarea class="prompt grow" id="projAppPrompt" placeholder="예) 학생 서술형 답안을 붙여넣으면 채점 기준에 따라 점수와 피드백을 보여주는 교사용 도구. 차분한 남색 계열.">${esc(proj.appPrompt)}</textarea>
      <div class="actions"><button class="btn primary" id="btnSaveAppPrompt">저장</button></div>`;
  } else if (proj.tab === 'memo') {
    body = `<p class="muted small-note">앱 전체에서 늘 지킬 규칙을 한 줄에 하나씩 적으세요. 영역 구현·프로젝트 계획·공통 CSS 등 모든 AI 작업에 함께 전달됩니다.
      AI 가 요청에서 새 규칙을 발견하면 구현 기록 아래에 "📌 메모에 추가" 버튼으로 제안합니다.</p>
      <textarea class="prompt grow" id="projDecisions" placeholder="- 점수는 소수점 없이 정수로 표시&#10;- 삭제 버튼은 항상 확인 창을 띄울 것&#10;- 색은 남색 계열, 글꼴은 Pretendard">${esc(proj.decisions)}</textarea>
      <div class="actions"><button class="btn primary" id="btnSaveDecisions">저장</button><span class="muted small-note">짧고 구체적일수록 잘 지켜집니다. 길어지면 매번 보내는 토큰도 늘어납니다.</span></div>`;
  } else {
    body = proj.log.trim() ? `<pre class="log md">${esc(proj.log.trim())}</pre>` : '<p class="muted">아직 프로젝트 요청 기록이 없습니다.</p>';
  }
  box.innerHTML = `${sessionBarHtml()}<div class="insp-head proj-head">
      <div class="features-head"><b>🧭 통합 개발 세션</b><span class="muted">${esc(state.layout.name)}</span><span class="spacer"></span><span class="muted">영역 ${leafCount}개</span></div>
      <p class="muted small-note">전체 구조·레이아웃·이벤트 규약을 설계하고, 하위 영역 세션들에 작업을 병렬 분배합니다.</p>
    </div>
    <nav class="tabs">${tabs}</nav>
    <div class="tab-body">${body}</div>`;
  const log = $('#projLog');
  if (log) log.scrollTop = log.scrollHeight;
}

function projLog(html) {
  proj.runLog += html;
  const el = !state.selected && $('#projLog');
  if (el) {
    el.innerHTML = proj.runLog;
    el.scrollTop = el.scrollHeight;
  } else if (!state.selected) renderInspector();
}

async function makePlan() {
  const request = proj.request.trim();
  if (!request) return toast('프로젝트 요청을 적어 주세요', true);
  proj.planning = true;
  proj.status = {};
  proj.runLog = '';
  renderInspector();
  try {
    clearTimeout(saveTimer);
    await api('PUT', '/api/layout', state.layout);
    proj.plan = await api('POST', '/api/project/plan', { request, images: toPayloadImages(proj.images) });
    proj.log = (await api('GET', '/api/project')).log;
    toast(`${proj.plan.steps.length}단계 계획을 세웠습니다. 확인 후 실행하세요`);
  } catch (e) {
    toast(e.message, true);
  }
  proj.planning = false;
  renderInspector();
}

const UNCHANGED_NOTE = 'AI 가 코드를 바꾸지 않았어요 (이미 그렇게 되어 있다고 봤을 수 있어요). 미리보기에서 확인하고, 아니면 다시 하기를 눌러 주세요';
// 한 칸만 바로 고친 결과 한 줄: 고침 / 바뀐 곳 없음(↻ 다시 하기) / 못 고침(↻ 다시 하기)
function oneEditLine(res, rid, what, again) {
  const name = region(rid)?.title || rid;
  const opts = { session: `region:${rid}`, region: rid };
  if (res.ok && res.same) return pushLiveActivity('err', `＝ "${name}" 칸${what ? '의 찍은 곳이' : '이'} 그대로예요. ${UNCHANGED_NOTE}`, { ...opts, retry: async () => { const r = await again(); oneEditLine(r, rid, what, again); if (r.ok && !r.same) reloadPreview(); } });
  if (res.ok) return pushLiveActivity('ok', `✓ "${name}" 칸${what ? `의 ${what}` : '을'} 고쳤어요. (${what ? '한 곳' : '한 칸'}만 바꾸는 일이라 묻지 않고 바로 고쳤어요)`, { ...opts, undo: true });
  // ⏹ 그만 고치기로 멈춘 것은 못 고친 것이 아니다 (서버가 저장하지 않아 칸은 그대로)
  if (res.stopped) return pushLiveActivity('info', `⏹ "${name}" 칸 고치기를 멈췄어요. 이 칸은 바뀌지 않았어요.`, { ...opts, retry: async () => { const r = await again(); oneEditLine(r, rid, what, again); if (r.ok && !r.same) reloadPreview(); } });
  return pushLiveActivity('err', `✗ "${name}" 칸을 못 고쳤어요: ${res.error}`, { ...opts, retry: async () => { const r = await again(); oneEditLine(r, rid, what, again); if (r.ok && !r.same) reloadPreview(); } });
}

// afterBackup: 실행 전 백업을 남긴 바로 뒤에 할 일 (대화에서 온 "앞으로도 지킬 규칙"을 여기서 적는다 — 백업보다 먼저 적으면 되돌려도 규칙이 남음)
async function runPlan({ afterBackup } = {}) {
  const plan = proj.plan;
  const projectRequest = plan.request || proj.request;
  proj.running = true;
  // ⏹ 그만 고치기: 누르면 지금 고치던 칸의 요청을 끊고 남은 단계는 시작하지 않는다 (아래 stopped() 를 단계마다 본다)
  const stopCtrl = beginChatStop();
  const stopped = () => stopCtrl.signal.aborted;
  proj.status = {};
  proj.runLog = '';
  renderInspector();
  let ok = 0;
  // 못 한 단계: 끝난 뒤 "✓ 계획대로 고쳤어요" 대신 무엇이 빠졌는지 알려 주고 ↻ 다시 하기를 붙인다
  const failed = [];
  const failStep = (s, error, extra = {}) => failed.push({ s, title: region(s?.target)?.title || stepTarget(s), error: String(error || ''), ...extra });
  // 여러 영역을 한꺼번에 바꾸므로 실행 전 프로젝트 전체를 스냅샷으로 남긴다 (🕘 스냅샷에서 통째로 되돌리기)
  try {
    await api('POST', '/api/snapshots', { label: `계획 실행 전: ${clipLabel(projectRequest, 60)}`, auto: true });
    projLog('🕘 실행 전 스냅샷 저장 (↩ 되돌리기로 통째로 되돌릴 수 있습니다)\n');
    await afterBackup?.();
  } catch (e) {
    projLog(`<span class="err">✗ 스냅샷 저장 실패: ${esc(e.message)} — 실행을 멈춥니다</span>\n`);
    proj.running = false;
    endChatStop(stopCtrl);
    renderInspector();
    return { ok: 0, verify: null, total: 1, failed: [{ title: '고치기 전 백업', error: e.message }] };
  }
  // 화면 재구성(새 영역 → 기능 옮기기 → 빈 영역 지우기 → 배치)을 먼저: 이후 영역 작업이 새 구조·칸 크기를 알고 진행한다
  const reorg = {
    newRegions: (plan.newRegions || []).filter((n) => n.enabled),
    featureMoves: (plan.featureMoves || []).filter((m) => m.enabled && m.valid),
    removeRegions: (plan.removeRegions || []).filter((r) => r.enabled && r.valid).map((r) => r.id),
    deleteRegions: (plan.deleteRegions || []).filter((r) => r.enabled && r.valid).map((r) => r.id),
    layout: plan.layout?.enabled && plan.layout.valid ? plan.layout : null,
  };
  const reorganized = Boolean(reorg.newRegions.length || reorg.featureMoves.length || reorg.removeRegions.length || reorg.deleteRegions.length || reorg.layout);
  if (reorganized && !stopped()) {
    proj.status.layout = 'running';
    projLog('⏳ 🧩 화면 재구성 (AI 없이 코드 이동) …\n');
    try {
      clearTimeout(saveTimer);
      await api('PUT', '/api/layout', state.layout);
      const res = await api('POST', '/api/project/reorganize', reorg);
      for (const l of res.log) projLog(l.ok ? `<span class="ok">  ✓ ${esc(l.text)}</span>\n` : `<span class="err">  ✗ ${esc(l.text)}</span>\n`);
      state.layout = res.layout;
      state.path = [];
      state.files = {};
      state.drafts = {};
      state.history = {};
      state.deps = {};
      await Promise.all([...allRegions().map((r) => loadRegion(r.id)), refreshSessions()]);
      proj.layoutBackups = (proj.layoutBackups || 0) + 1;
      proj.status.layout = res.log.some((l) => !l.ok) ? 'error' : 'done';
      ok++;
      renderAll();
      fitCanvas();
    } catch (e) {
      proj.status.layout = 'error';
      failed.push({ title: '화면 짜임 바꾸기', error: e.message });
      projLog(`<span class="err">✗ 화면 재구성: ${esc(e.message)}</span>\n`);
    }
  }
  // 1) 공통 CSS 단계는 먼저 순차 적용
  const activeSteps = plan.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.enabled && s.valid);
  const cssSteps = activeSteps.filter(({ s }) => s.target === 'shared:css');
  const moduleSteps = activeSteps.filter(({ s }) => String(s.target).startsWith('module:'));
  const regionSteps = activeSteps.filter(({ s }) => s.target !== 'shared:css' && !String(s.target).startsWith('module:'));
  // 모듈 단계: 모듈 자체를 이 프로젝트용으로 고친다 (영역보다 먼저 — 영역이 새 옵션을 쓸 수 있게)
  for (const { s, i } of moduleSteps) {
    if (stopped()) break;
    proj.status[i] = 'running';
    projLog(`⏳ ${esc(stepTarget(s))} …\n`);
    const res = await editModule(s.target.slice(7), s.prompt, { quietFail: true });
    planRunStep(plan.baseUid || plan.uid, s.target, res.ok);
    proj.status[i] = res.ok ? 'done' : 'error';
    if (res.ok) ok++;
    else failStep(s, res.error);
    projLog(res.ok ? `<span class="ok">✓ ${esc(stepTarget(s))} 완료</span>\n` : `<span class="err">✗ ${esc(stepTarget(s))}: ${esc(res.error)}</span>\n`);
  }

  for (const { s, i } of cssSteps) {
    if (stopped()) break;
    proj.status[i] = 'running';
    projLog(`⏳ ${esc(stepTarget(s))} …\n`);
    let res;
    try {
      await api('POST', '/api/shared/css/generate', { request: s.prompt, projectRequest }, stopCtrl.signal);
      res = { ok: true };
    } catch (e) {
      res = { ok: false, error: e.message };
    }
    if (!res.ok && stopped()) { delete proj.status[i]; break; } // 하던 중에 멈춤: 못 한 것이 아니라 남은 것
    planRunStep(plan.baseUid || plan.uid, s.target, res.ok);
    proj.status[i] = res.ok ? 'done' : 'error';
    if (res.ok) ok++;
    else failStep(s, res.error);
    projLog(res.ok ? `<span class="ok">✓ ${esc(stepTarget(s))} 완료</span>\n` : `<span class="err">✗ ${esc(stepTarget(s))}: ${esc(res.error)}</span>\n`);
  }

  // 2) 영역별 세션 실행 (병렬 실행 모드면 모든 독립 영역 세션을 동시에 실행!)
  // 대화창에서 승인한 사람이 지금 몇 번째를 고치는지 알 수 있게 단계마다 현황에 한 줄씩 남긴다
  let stepNo = 0;
  const runOneRegionStep = async ({ s, i }) => {
    if (stopped()) return; // ⏹ 멈춘 뒤에는 남은 칸을 시작하지 않는다
    if (!region(s.target)) {
      failed.push({ title: stepTarget(s), error: '고칠 칸을 찾지 못했어요' });
      projLog(`<span class="err">✗ ${esc(stepTarget(s))}: 영역이 없어 건너뜀</span>\n`);
      return;
    }
    stepNo++;
    const where = region(s.target)?.title || s.target;
    setLiveState(`고치는 중 ${stepNo}/${regionSteps.length}`, true);
    pushLiveActivity('run', `🔧 ${stepNo}/${regionSteps.length} "${where}" 고치는 중… (한 곳에 1~3분쯤 걸려요)`, { session: 'integrated' });
    proj.status[i] = 'running';
    projLog(`⏳ [영역 세션] ${esc(stepTarget(s))} …\n`);
    // why: 🔭 진행판 카드에 "고칠 점: …" 으로만 보임 (서버로 가지 않음)
    const res = await generateRegion(s.target, s.prompt, projectRequest, { why: liveStepWhy(s) });
    // 고치던 중에 멈췄으면 못 고친 것이 아니라 남은 것이다 (서버가 저장하지 않았다 — 이어서 고치기에서 다시 한다)
    if (!res.ok && stopped()) {
      delete proj.status[i];
      pushLiveActivity('info', `⏹ "${where}" 칸은 고치던 중에 멈췄어요 (이 칸은 바뀌지 않았어요)`, { session: 'integrated', region: s.target });
      projLog(`⏹ [영역 세션] ${esc(stepTarget(s))}: 멈춤\n`);
      return;
    }
    // AI 가 코드를 그대로 돌려줬으면 고친 것으로 세지 않는다 (앱 5개 시뮬레이션: "✓ 계획대로 고쳤어요"인데 분석 칸 0줄 바뀜)
    const same = res.ok && res.same && !res.pending;
    planRunStep(plan.baseUid || plan.uid, s.target, res.ok && !same); // 어디까지 했는지 이 기기에 적어 둔다 (도중에 창이 닫히면 남은 곳을 알려 주려고)
    proj.status[i] = res.ok && !same ? 'done' : 'error';
    if (res.ok && !same) ok++;
    else if (same) failStep(s, UNCHANGED_NOTE, { same: true });
    else failStep(s, res.error);
    // 칸마다 결과 한 줄을 늘 같은 모양으로 남긴다 (예전엔 칸마다 ✓ 줄이 있다 없다 해서 무엇이 됐는지 알 수 없었다)
    pushLiveActivity(same ? 'err' : res.ok ? 'ok' : 'err', same ? `＝ "${where}" 칸은 바뀐 곳이 없어요` : res.ok ? `✓ "${where}" 칸을 고쳤어요` : `✗ "${where}" 칸을 못 고쳤어요: ${res.error || ''}`, { session: 'integrated', region: s.target });
    projLog(same ? `<span class="err">＝ [영역 세션] ${esc(stepTarget(s))}: 코드가 그대로예요</span>\n` : res.ok ? `<span class="ok">✓ [영역 세션] ${esc(stepTarget(s))} 완료</span>\n` : `<span class="err">✗ [영역 세션] ${esc(stepTarget(s))}: ${esc(res.error)}</span>\n`);
  };

  if (buildConcurrency() > 1 && regionSteps.length > 1) projLog(`\n⚡ 영역별 세션 ${regionSteps.length}개를 ${buildConcurrency()}개씩 함께 실행합니다…\n`);
  await runLimited(regionSteps, runOneRegionStep, buildConcurrency());

  proj.running = false;
  clientLog('plan-run', {
    request: projectRequest,
    parallel: state.parallelMode,
    layout: plan.layout?.enabled ? proj.status.layout : 'skipped',
    steps: plan.steps.map((s, i) => ({ target: s.target, result: proj.status[i] || 'skipped' })),
    ...(stopped() ? { stopped: true } : {}),
  });
  // ⏹ 도중에 멈췄으면 여기서 끝낸다: 몇 분 걸리는 고친 뒤 점검도 하지 않는다. 남은 단계는 돌려줘 "이어서 고치기"에 쓴다
  if (stopped()) {
    endChatStop(stopCtrl);
    const left = activeSteps.filter(({ i }) => proj.status[i] !== 'done' && proj.status[i] !== 'error').map(({ s }) => s);
    projLog(`\n⏹ 멈췄어요. ${ok}단계까지 했어요.\n`);
    setLiveState('대기 중', false);
    if (ok) reloadPreview();
    renderAll();
    // restart: 화면 짜임 바꾸기(새 칸·옮기기·배치)가 든 계획인데 그것도 시작하기 전에 멈춤 → 남은 단계만으로는 이어 갈 수 없어 계획을 다시 연다
    return { ok, verify: null, failed, total: activeSteps.length + (reorganized ? 1 : 0), stopped: true, left, restart: reorganized && !proj.status.layout };
  }
  // 🗺 화면 구조가 그대로면 고친 곳과 이어진 곳만 다시 점검한다 (기능 지도)
  const changed = { regions: [...new Set(regionSteps.map(({ s }) => s.target))], modules: moduleSteps.map(({ s }) => s.target.slice(7)) };
  const focus = !reorganized && !cssSteps.length && (changed.regions.length || changed.modules.length) ? changed : null;
  projLog(focus
    ? `\n${ok}단계 완료. 🗺 기능 지도로 고친 곳과 이어진 곳만 다시 점검합니다…\n`
    : `\n${ok}단계 완료. 🧪 검증 세션으로 바통을 넘겨 통합 검증을 실행합니다…\n`);
  setLiveState('고친 것 확인 중…', true);
  // 🌐 웹 버전은 눌러 보는 검사를 못 하므로 "눌러 보며"라고 하지 않는다
  pushLiveActivity('run', `🔎 ${ok ? `${ok}곳 고쳤어요. ` : ''}${window.__WEB_STANDALONE__ ? '고친 것을 글로 점검하는 중… (웹 버전에서는 눌러 보는 검사를 못 해요)' : '고친 것이 잘 되는지 직접 눌러 보며 확인하는 중… (앱이 크면 몇 분 걸려요)'}`, { session: 'integrated' });
  let vr = null;
  let verifyStopped = false;
  try {
    vr = await runVerifySession({ focus, signal: stopCtrl.signal });
    // ⏹ 확인하던 중에 멈췄으면 옛 점검 결과를 이번 결과처럼 쓰지 않는다 (고친 것은 그대로 남아 있다)
    if (stopped()) { vr = null; verifyStopped = true; pushLiveActivity('info', '⏹ 확인은 멈췄어요. 고친 것은 그대로 남아 있어요. (위 막대의 ✅ 점검으로 언제든 다시 볼 수 있어요)', { session: 'integrated' }); }
    if (vr?.focus) projLog(`🗺 점검한 곳 ${vr.focus.regions.length}/${vr.focus.total}개: ${vr.focus.regions.map((id) => esc(region(id)?.title || id)).join(', ')}\n`);
    const vc = vr ? countVerifyIssues(vr) : null;
    if (vc && vc.totalErrors === 0) {
      projLog(`<span class="ok">✅ 검증 세션 통과 (문법·연결·런타임 오류 0건, 테스트 ${vc.testPass}/${vc.testsTotal} 통과)</span>\n`);
    } else if (vc) {
      projLog(`<span class="err">⚠ 검증 세션에서 문제 ${vc.totalErrors}건 발견 — 상단 "🧪 검증 세션"에서 🩺 자동 수정을 실행할 수 있습니다</span>\n`);
    }
  } catch {}
  endChatStop(stopCtrl);
  setLiveState('대기 중', false);
  reloadPreview();
  renderAll();
  return { ok, verify: vr, failed, total: activeSteps.length + (reorganized ? 1 : 0), verifyStopped };
}

let wfProgTimer = null;
function startWfProgress(label, total = 0) {
  stopWfProgress();
  proj.wfAborted = false;
  proj.wfAbortCtrl = new AbortController();
  const startedAt = Date.now();
  proj.wfProgress = { label, current: 0, total, elapsedSec: 0 };
  wfProgTimer = setInterval(() => {
    if (!proj.wfProgress) return;
    proj.wfProgress.elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
    const head = inspector.querySelector('.wf-prog-head .muted');
    if (head) head.textContent = `${proj.wfProgress.total ? `${proj.wfProgress.current}/${proj.wfProgress.total}` : ''} · ${proj.wfProgress.elapsedSec}초 경과`;
  }, 1000);
}
function tickWfProgress(current, label) {
  if (!proj.wfProgress) return;
  proj.wfProgress.current = current;
  if (label) proj.wfProgress.label = label;
}
function stopWfProgress() {
  clearInterval(wfProgTimer);
  wfProgTimer = null;
  proj.wfProgress = null;
  proj.wfAbortCtrl = null;
}

// 되돌릴 지점 이름: 한 줄로 펴고, 길어서 자르면 … 를 붙인다 (잘린 줄 모르고 읽지 않게)
function clipLabel(text, n) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}
// ↩ 되돌리기가 이 일을 되돌릴 수 있게 그 전 상태를 남긴다 (한 칸만 바로 고칠 때처럼 백업 없이 지나가던 곳. 못 남겨도 일은 계속)
const undoPoint = (label) => api('POST', '/api/snapshots', { label: clipLabel(label, 110), auto: true }).catch(() => {});
// ↩ 되돌리기: 어느 때로 돌아갈지 고르고, 누르기 전에 무엇이 달라지는지 보여 주는 창 (undo-ui.js)
function quickUndoLatest() {
  return openUndo();
}
$('#btnQuickUndo')?.addEventListener('click', quickUndoLatest);

// 이 점검 뒤에 앱을 고쳤는지: 앱 파일이 바뀐 서버 시각 > 점검을 시작한 서버 시각, 또는 (파일 감시가 없을 때) AI 로 칸을 고친 때 > 점검이 끝난 때
function editedSinceCheck(report) {
  if (report?.startedAt && state.lastAppChangeAt > report.startedAt) return true;
  return (state.lastEditAt || 0) > (state.verify.at || 0);
}

// ✅ 점검 창의 "몇 시에 한 점검" (예전엔 방금 끝난 점검도 늘 "지난번 결과"라고 해서 헷갈렸다)
function verifyHhmm() {
  const d = new Date(state.verify.at || Date.now());
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function verifyDataContextNote() {
  if (proj.verifyDataMode === 'upload' && proj.verifyUpload) {
    return `\n\n[검증용 업로드 자료: ${proj.verifyUpload.name}]\n${proj.verifyUpload.preview || '(파일 첨부됨)'}`;
  }
  return '\n\n[가상 검증 자료] 테스트·검증에 필요한 샘플 데이터는 가상(목업) 데이터로 자동 생성해 정상 동작하게 구성하세요.';
}

const VERIFY_MAX_ROUNDS = 5;

// 자동 수정 때도 사용자의 원래 요청(요청서)을 "프로젝트 전체 요청" 으로 보낸다.
// (전에는 "심층 검증 1차 자가치유" 같은 이름만 가서 요구사항이 빠졌고, 차수마다 글이 달라 앞부분 캐시도 깨졌다)
function originalRequest() {
  return proj.wf?.workload || state.layout?.appPrompt || '';
}
// 한 번의 점검·수정 동안 같은 점검 결과를 같은 영역에 되풀이해 보내지 않게 한다 (public/session-panel.js softenRepeatedFindings).
// strict(기본): 고친 뒤에도 같은 문제가 그대로면 더 고치지 않고 멈춘다 — 점검이 틀렸을 수 있어서, 되풀이하지 않고 사람에게 알린다
// (2026-12-22 진짜 AI 검증: 점검이 찾은 문제 5건이 모두 점검 쪽 잘못이었는데 멀쩡한 칸을 거듭 고쳤다 · 주인 2026-12-23 "고칠건 다 고쳐").
// strict: false 는 사람이 "한 번 더 고쳐 보기"를 골랐을 때 — 멈춰 둔 문제를 "점검이 틀렸을 수도 있다"는 메모와 함께 한 번 더 보낸다
function repeatGuard({ seen = new Map(), strict = true } = {}) {
  const guard = (failing) => {
    const r = softenRepeatedFindings(failing, seen, (rid) => codeSig(state.files[rid]), { strict });
    guard.last = { asked: failing.size, kept: r.kept, again: r.again, dropped: r.dropped };
    guard.held = r.again.length;
    return r.failing;
  };
  guard.seen = seen;
  guard.last = null;
  guard.held = 0;
  return guard;
}
// 고치기 결과를 지킴이에 적는다: AI 가 코드를 그대로 뒀으면(same) 같은 문제를 다시 보내지 않는다
function noteFix(guard, rid, issues, fr) {
  if (guard?.seen) noteFixResult(guard.seen, rid, issues, fr);
}
// 지킴이가 걸러 낸 것을 쉬운 말로: 왜 더 고치지 않는지 (걸러 낸 것이 없으면 빈 글)
function guardStopNote(guard) {
  const g = guard?.last;
  if (!g) return '';
  const names = (list) => {
    const all = [...new Set(list.map((x) => `"${region(x.region)?.title || x.region}"`))];
    return all.slice(0, 3).join(', ') + (all.length > 3 ? ` 등 ${all.length}개` : '');
  };
  const parts = [];
  if (g.again.length) parts.push(`${names(g.again)} 칸은 고친 뒤에도 같은 문제가 그대로예요`);
  if (g.kept.length) parts.push(`${names(g.kept)} 칸은 AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못했어요`);
  if (g.dropped.length) parts.push(`${names(g.dropped)} 칸은 같은 결과가 세 번째예요`);
  return parts.length ? `${parts.join(' · ')}. 점검이 틀렸을 수도 있어서 더 고치지 않아요` : '';
}
// 고치기 한 번의 결과를 한 줄로 (기록용). 코드가 그대로면 "고쳤어요"라고 하지 않는다
function fixResultLine(title, fr) {
  if (!fr?.ok) return { kind: 'err', text: `"${title}" 칸을 고치지 못했어요: ${fr?.error || '알 수 없는 오류'}` };
  if (fr.same) return { kind: 'same', text: `"${title}" 칸: AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못해 그대로 뒀어요 (점검이 틀렸을 수 있어요)` };
  return { kind: 'ok', text: `"${title}" 칸을 고쳤어요` };
}

// 2단 가상 AI 검증 루프: [1단계] 빠른 검증(문법·연결·로컬호환·스모크) → [2단계] 심층 시나리오 검증(최대 5회 자동 수정)
async function runTwoRoundVerify({ forceRegenTests = false, onLog = () => {} } = {}) {
  proj.wfVerifyBriefing = null;
  const leafIds = allRegions().filter((r) => !isContainer(r)).map((r) => r.id);
  const dataNote = verifyDataContextNote();
  const guard = repeatGuard();
  let vr = null;
  let ranRounds = 0;
  // 지킴이가 남은 문제를 모두 걸러 내 고치기를 멈췄을 때의 까닭 (끝 브리핑에 적는다)
  let stopNote = '';

  // 1단계: 빠른 검증 (기본 스모크 + 문법·연결·로컬 호환성)
  if (!forceRegenTests) {
    startWfProgress('⚡ [1단계/2] 앱이 열리고 버튼이 이어지는지 빠르게 보는 중…');
    onLog('⚡ [1단계: 빠른 검증] 문법·연결·로컬 호환성·기본 렌더링 스모크를 점검합니다…\n');
    renderInspector();
    await api('POST', '/api/tests/auto', { append: false }).catch(() => {});
    for (let q = 1; q <= 2; q++) {
      if (proj.wfAborted) break;
      vr = await api('POST', '/api/workflow/verify-features', { runBrowser: true });
      proj.wf = vr.workflow;
      state.verify.report = vr.report; state.verify.at = Date.now();
      liveVerifyNews(vr.report, q > 1 ? '고친 뒤 다시 빠르게 본 결과' : '빠르게 본 결과');
      if (vr.report.ok || q >= 2 || proj.wfAborted) break;
      const failing = guard(extractFailingRegions(vr.report, leafIds, state.files));
      if (!failing.size) break;
      onLog(`🩺 [1단계 빠른 수정] ${failing.size}개 영역 기본 오류를 먼저 수정합니다…\n`);
      for (const [rid, issues] of failing.entries()) {
        if (proj.wfAborted) break;
        const fixReq = `1단계 빠른 검증에서 이 영역(${rid})에 기본 오류가 발견되었습니다. 로컬 단독 실행이 가능하도록 수정하세요:\n${issues.map((x) => `- ${x}`).join('\n')}${dataNote}`;
        const fr = await generateRegion(rid, fixReq, originalRequest(), { review: false, why: issues[0] });
        noteFix(guard, rid, issues, fr);
      }
    }
    // 1단계에서 ⏹ 멈춤을 눌렀으면 여기서 끝낸다. 아래 startWfProgress 는 멈춤 표시를 지우므로,
    // 그대로 넘어가면 멈췄는데도 2단계(AI 가 써 보는 순서 만들기·고치기)가 이어졌다.
    if (proj.wfAborted) return vr;
  }

  // 2단계: 심층 시나리오 검증 (요구사항 기반 AI 시나리오 6~10개 + 최대 5회 자동 수정)
  startWfProgress('🔬 [2단계/2] 실제로 써 보는 순서를 만들어 하나씩 눌러 보는 중…');
  onLog('🔬 [2단계: 심층 시나리오 검증] 요구사항과 전체 화면 코드를 분석해 심층 시나리오를 생성합니다…\n');
  renderInspector();
  try {
    const gen = await api('POST', '/api/tests/generate', { depth: 'deep' });
    onLog(`✓ 심층 시나리오 ${gen.tests?.length || 0}개 생성 완료\n`);
    if (gen.tests?.length) liveTestsNews(gen.tests);
  } catch {
    await api('POST', '/api/tests/auto', { append: false }).catch(() => {});
  }

  for (let round = 1; round <= VERIFY_MAX_ROUNDS; round++) {
    if (proj.wfAborted) break;
    ranRounds = round;
    startWfProgress(window.__WEB_STANDALONE__
      ? `🔬 [2단계/2] 글로 한 번 더 점검하는 중… (웹 버전에서는 눌러 보는 검사를 못 해요 · ${round}번째)`
      : `🔬 [2단계/2] 실제로 눌러 보며 점검하는 중… (${round}번째 · 많아야 ${VERIFY_MAX_ROUNDS}번)`);
    renderInspector();
    vr = await api('POST', '/api/workflow/verify-features', { runBrowser: true });
    proj.wf = vr.workflow;
    state.verify.report = vr.report; state.verify.at = Date.now();
    liveVerifyNews(vr.report, `${round}번째로 눌러 본 결과`);
    if (proj.wf.deployReady || round >= VERIFY_MAX_ROUNDS || proj.wfAborted) break;

    const failing = guard(extractFailingRegions(vr.report, leafIds, state.files));
    // 고친 뒤에도 그대로인 문제·AI 가 그대로 둔 문제는 다시 보내지 않는다. 남은 것이 그것뿐이면 여기서 멈추고 까닭을 알린다
    const skipped = guardStopNote(guard) || '';
    if (skipped) {
      onLog(`<span class="muted">⏸ ${esc(skipped)}</span>\n`);
      liveNews('⏸', skipped);
    }
    if (!failing.size) { stopNote = skipped || '어느 칸의 문제인지 알 수 없어 저절로 고치지 못했어요'; break; }
    startWfProgress(`🩺 [2단계] ${round}번째 써 보기(최대 ${VERIFY_MAX_ROUNDS}번)에서 안 되는 곳 ${failing.size}군데를 고치는 중…`);
    onLog(`🩺 [2단계 ${round}차] ${failing.size}개 영역 문제 발견 → 자동 수정 후 ${round + 1}차 검증을 실행합니다…\n`);
    renderInspector();
    for (const [rid, issues] of failing.entries()) {
      if (proj.wfAborted) break;
      const fixReq = `2단계 심층 검증(${round}/${VERIFY_MAX_ROUNDS}차)에서 이 영역(${rid})에 다음 문제가 발견되었습니다. 기존 기능을 유지하며 정확히 수정하세요:\n${issues.map((x) => `- ${x}`).join('\n')}${dataNote}`;
      const fr = await generateRegion(rid, fixReq, originalRequest(), { review: false, why: issues[0] });
      noteFix(guard, rid, issues, fr);
      // 코드가 그대로면 "수정 완료"라고 적지 않는다 (예전에는 바뀐 것이 없어도 고쳤다고 적었다)
      onLog(!fr.ok
        ? `<span class="err">✗ [${esc(rid)}] 자동 수정 실패: ${esc(fr.error)}</span>\n`
        : fr.same
          ? `<span class="muted">ℹ [${esc(region(rid)?.title || rid)}] AI 가 코드를 살펴봤지만 고칠 곳을 찾지 못해 그대로 뒀어요 (점검이 틀렸을 수 있어요)</span>\n`
          : `<span class="ok">✓ [${esc(region(rid)?.title || rid)}] 자동 수정 완료</span>\n`);
    }
  }

  proj.wf.step = 6;
  if (proj.wf.deployReady) {
    proj.wfVerifyBriefing = null;
    // 실제 브라우저로 눌러 보지 못했으면(브라우저 없는 컴퓨터·웹 버전) "통과"라고 하지 않는다
    if (vr?.report && !vr.report.browser) {
      onLog(`<span class="ok">\n🟡 글로 하는 검사는 통과했어요. 실제로 눌러 보는 검사는 하지 못했어요 — 미리보기에서 직접 눌러 확인해 주세요.</span>\n`);
      toast('🟡 글로 하는 검사만 통과했어요. 눌러 보는 검사는 못 했으니 미리보기에서 직접 눌러 보세요');
    } else {
      onLog(`<span class="ok">\n✅ ${ranRounds}차 가상 AI 검증을 통과했습니다! 바로 배포할지, 더 검증할지 선택하세요.</span>\n`);
      toast(`✅ ${ranRounds}차 검증 통과! 바로 배포할지 더 검증할지 선택하세요`);
    }
  } else if (vr) {
    proj.wfVerifyBriefing = buildVerifyFailureBriefing(vr.report, proj.wf.checklist, ranRounds, stopNote);
    onLog(`\n📋 ${esc(proj.wfVerifyBriefing.summary)}\n` +
      proj.wfVerifyBriefing.reasons.map((r) => `  - [${esc(r.kind)}] ${esc(r.text)}`).join('\n') + '\n');
    toast(stopNote ? `${ranRounds}번 눌러 보고 멈췄어요. 남은 것과 까닭을 정리해 뒀어요` : `${ranRounds}번 눌러 보고 고쳤지만 아직 남은 것이 있어요. 까닭을 정리해 뒀어요`, true);
  }
  return vr;
}

async function runWfAutopilot({ skipDistribute = false, resumeOnly = false } = {}) {
  if (proj.wfBusy) return;
  proj.wfBusy = true;
  proj.wf.step = 5;
  proj.wfBuildLog = resumeOnly
    ? '▶ 멈춘 곳부터 미완료 영역만 이어서 자동 제작합니다…\n'
    : '🚀 원클릭 자동 제작을 시작합니다 (백업 → 지시 분배 → 전체 제작 → 자동 점검 → 오류 자동 수정)…\n';
  startWfProgress('1/4 안전 백업 및 레이아웃 저장 중…');
  renderInspector();
  setBuildMarker('regions'); // 만드는 중 표시: 도중에 꺼져도 다시 열면 "이어서 만들기"를 안내한다
  let buildError = '';
  // 이어서 만들기는 작업 기록에도 시작·끝을 남긴다 (2026-12-15 앱 5개 시뮬: 이어서 한 점검이 기록에 한 줄도 없어 했는지 알 수 없었음)
  let resumeMade = 0;
  if (resumeOnly) pushLiveActivity('run', '⏩ 멈춘 곳부터 이어서 만들기를 시작했어요 (만든 칸은 그대로 두고 남은 칸 → 자동 점검)', { session: 'integrated' });
  try {
    clearTimeout(saveTimer);
    await api('PUT', '/api/layout', state.layout);
    await api('POST', '/api/snapshots', { label: resumeOnly ? '이어서 제작 전 백업' : '원클릭 자동 제작 전 백업', auto: true });

    if ((!skipDistribute && !resumeOnly) || !(proj.wf.distributed || []).length) {
      if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
      tickWfProgress(0, '2/4 화면 칸마다 할 일을 나누는 중…');
      proj.wfBuildLog += '🧭 각 영역에 구현 지시를 자동 분배하는 중…\n';
      renderInspector();
      const dr = await api('POST', '/api/workflow/distribute', { workload: proj.wf.workload }, proj.wfAbortCtrl?.signal);
      proj.wf = dr.workflow;
      state.layout = dr.layout;
      proj.wf.step = 5;
      await Promise.all(allRegions().map((x) => loadRegion(x.id, true)));
      proj.wfBuildLog += `<span class="ok">✓ ${(proj.wf.distributed || []).length}개 영역 지시 분배 완료</span>\n`;
      liveNews('🧭', `칸 ${(proj.wf.distributed || []).length}개에 할 일을 하나씩 나눴어요`);
      // 🔎 계획 점검: 빠진 자료 입력·짝 안 맞는 이벤트를 주 모델이 찾아 칸 지시에 덧붙인 결과
      const pc = dr.planCheck;
      if (pc?.review?.fixes?.length) {
        const msg = `🔎 계획 점검: 빠진 것 ${pc.review.fixes.length}곳을 칸 지시에 덧붙였어요${pc.review.problems?.length ? ` — ${pc.review.problems.slice(0, 3).join(' / ')}` : ''}`;
        proj.wfBuildLog += `<span class="ok">${esc(msg)}</span>\n`;
        pushLiveActivity('ok', msg, { session: 'integrated' });
      }
      if (pc?.modulesTurnedOn?.length) proj.wfBuildLog += `<span class="ok">🧩 칸 지시가 쓰는 기능을 켰습니다: ${esc(pc.modulesTurnedOn.join(', '))}</span>\n`;
      if (pc?.sheetsLinked) proj.wfBuildLog += `<span class="ok">${esc(sheetsLinkedLine(pc.sheetsLinked))}</span>\n`;
      for (const i of (pc?.remaining || []).filter((x) => x.level === 'error')) proj.wfBuildLog += `<span class="err">⚠ 계획에 남은 점: ${esc(i.text)}</span>\n`;
    }

    const fullList = proj.wf.distributed || [];
    const list = resumeOnly ? fullList.filter((d) => !hasCode(d.region)) : fullList;
    if (!fullList.length) throw new Error('제작할 영역이 없습니다');
    if (resumeOnly && !list.length) {
      proj.wfBuildLog += '<span class="ok">✓ 모든 영역이 이미 제작되어 있어 바로 자동 점검으로 넘어갑니다.</span>\n';
    }

    // 이어서 만들 때도 전체 칸 수로 센다 (예: 칸 11/18 부터)
    const already = fullList.length - list.length;
    let doneCount = already;
    let failRun = 0;
    let lostError = '';
    // 여기까지 오는 동안 ⏹ 멈춤을 눌렀으면 칸을 만들기 전에 끝낸다 (아래 startWfProgress 가 멈춤 표시를 지우기 전에)
    if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
    // 🔭 진행판·미리보기에 칸 지도 (이어서 만들 때는 이미 만든 칸을 ✓ 로) + 칸마다 할 일 + 한 번에 만드는 칸 수 (남은 시간 어림)
    livePlan(fullList.map((d) => d.region), { built: resumeOnly });
    liveTasks(fullList, proj.wf.checklist);
    liveParallel(buildConcurrency());
    startWfProgress(`3/4 앱 제작 중 (${already}/${fullList.length})`, fullList.length);
    tickWfProgress(already);
    const runOne = async (d) => {
      if (proj.wfAborted || lostError) return;
      const title = region(d.region)?.title || d.region;
      tickWfProgress(doneCount, `3/4 제작 중 · ${title}`);
      proj.wfBuildLog += `⏳ [${esc(title)}] 구현 중…\n`;
      if (proj.tab === 'workflow' && !state.selected) renderInspector();
      const res = await generateRegion(d.region, d.prompt, proj.wf.workload, { review: false });
      if (res.ok) { doneCount++; failRun = 0; }
      // AI 와 연결이 끊겼거나 두 칸이 이어서 실패하면 남은 칸을 헛돌리지 않고 멈춘다 → "이어서 만들기" 안내
      else if (isConnectionError(res.error) || ++failRun >= 2) lostError = res.error || '알 수 없는 오류';
      tickWfProgress(doneCount, `3/4 제작 중 (${doneCount}/${fullList.length})`);
      proj.wfBuildLog += res.ok
        ? `<span class="ok">✓ [${esc(title)}] 제작 완료</span>\n`
        : `<span class="err">✗ [${esc(title)}] 실패: ${esc(res.error)}</span>\n`;
      if (res.ok) {
        for (const f of proj.wf.checklist || []) if (f.region === d.region) f.implemented = true;
      }
      if (proj.tab === 'workflow' && !state.selected) renderInspector();
    };
    await runLimited(list, runOne, buildConcurrency(), () => proj.wfAborted || !!lostError);
    resumeMade = doneCount - already;
    if (lostError && !proj.wfAborted) throw new Error(isConnectionError(lostError) ? `AI 와 연결이 끊겨서 멈췄어요. (${lostError})` : `칸을 만들다가 문제가 생겨 멈췄어요. (${lostError})`);

    if (!proj.wfAborted) {
      if (resumeMade) liveNews('🧱', `칸 ${resumeMade}개를 다 만들었어요. 이제 잘 되는지 눌러 볼게요`);
      setBuildMarker('check');
      await runTwoRoundVerify({ forceRegenTests: false, onLog: (msg) => { proj.wfBuildLog += msg; } });
      if (!liveKeepsPreview()) setView('split');
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      buildError = e.message || '알 수 없는 오류';
      proj.wfBuildLog += `<span class="err">✗ 오류: ${esc(e.message)}</span>\n`;
      toast(e.message, true);
    }
  }
  stopWfProgress();
  proj.wfBusy = false;
  if (resumeOnly && !buildError && !proj.wfAborted) {
    pushLiveActivity('ok', `✓ 이어서 만들기 끝: ${resumeMade ? `남은 칸 ${resumeMade}개를 만들고` : '칸은 이미 다 있어서'} 자동 점검을 다시 했어요. ${(checkVerdict() || {}).text || ''}`, { session: 'integrated' });
  }
  if (buildError) noteInterruption(/AI 와 연결이 끊겨서/.test(buildError) ? buildError : isConnectionError(buildError) ? `제작기와 연결이 끊겼어요. (${buildError})` : buildError);
  else setBuildMarker(null);
  reloadPreview();
  renderAll();
  return { ok: !buildError && !proj.wfAborted, error: buildError };
}

// 만든 뒤 자동 점검이 어떻게 끝났는지 한 줄로 (만들기 끝 글에 붙인다).
// 예전에는 점검에서 남은 것이 있어도 대화칸에는 "✓ 앱을 만들었습니다"로만 끝났다 (2026-12-22 검증)
function checkVerdict() {
  const left = proj.wfVerifyBriefing?.reasons?.length || 0;
  if (proj.wf?.deployReady) {
    return proj.wf.lastVerifyPressed === false
      ? { ok: true, pressed: false, text: '글로 하는 검사는 통과했어요 (눌러 보는 검사는 못 했어요).' }
      : { ok: true, pressed: true, text: '점검을 통과했어요.' };
  }
  if (left) return { ok: false, left, text: `점검에서 아직 남은 것이 ${left}가지 있어요.` };
  return state.verify.report?.ok ? { ok: true, pressed: Boolean(state.verify.report.browser), text: '점검에서 문제를 찾지 못했어요.' } : { ok: false, left: 0, text: '점검을 마쳤어요.' };
}

// ▶ 멈춘 곳부터 이어서 만들기 (쉬운 모드 입구: 미리보기 자리의 안내 카드·길잡이 "만들다가 멈췄어요")
async function resumeBuild() {
  if (proj.wfBusy) return;
  if (!proj.loaded) await loadProject();
  return guideResume(async () => {
    const out = await runWfAutopilot({ skipDistribute: true, resumeOnly: true });
    if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
    if (out?.error) throw new Error(out.error);
    setView('preview');
    reloadPreview();
  });
}

// ＋ 새 앱에서 처음 화면 모양(템플릿)을 고른 앱: 칸 모양은 그대로 두고 칸마다 적힌 할 일(prompt)대로 채운다.
// 예전에는 빈 미리보기만 보이고, 대화칸·길잡이로 가면 칸 모양을 새로 잡아 고른 모양이 사라졌다 (2026-12-15 MCP 전체 검사)
async function fillShapeAsIs() {
  if (proj.wfBusy) return;
  if (!proj.loaded) await loadProject();
  const leaves = allRegions().filter((r) => !isContainer(r));
  if (!leaves.length) return;
  const todo = (r) => String(state.files[r.id]?.prompt || r.summary || '').trim() || '이 칸 이름에 맞는 내용';
  proj.wf.workload = [
    `앱 이름: ${state.layout?.name || ''}`,
    String(state.layout?.appPrompt || '').trim(),
    `지금 있는 칸 ${leaves.length}개의 모양·자리를 그대로 두고, 칸마다 아래 할 일을 채워 주세요.`,
    ...leaves.map((r) => `- "${r.title || r.id}" 칸: ${todo(r)}`),
  ].filter(Boolean).join('\n');
  return guideResume(async () => {
    const out = await runWfAutopilot({ skipDistribute: false });
    if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
    if (out?.error) throw new Error(out.error);
    setView('preview');
    reloadPreview();
  }, { stage: '칸 모양 그대로 채우는 중…', done: '✨ 칸을 다 채웠어요! 미리보기에서 눌러 보세요' });
}

async function runSmartEdit() {
  const inp = $('#smartEditInput');
  const text = (inp?.value || '').trim();
  if (!text) return toast('수정할 내용을 한 줄로 적어 주세요', true);
  const route = classifySmartRequest(text, { hasInspected: Boolean(state.inspected), pickedText: state.inspected?.text });
  if (route.droppedPick) state.inspected = null; // "모든 칸…"처럼 여러 곳을 말하면 찍은 곳 하나만 고치지 않는다
  if (route.kind === 'inspect' && state.inspected?.region) {
    const rid = state.inspected.region;
    const fullReq = buildElementPrompt(state.inspected, text);
    inp.value = '';
    toast(`🎯 ${route.label} 실행 중…`);
    await generateRegion(rid, fullReq, '', { review: false });
    state.inspected = null;
    reloadPreview();
    return renderAll();
  }
  if (route.kind === 'layout') {
    proj.wfBusy = true;
    startWfProgress('📐 AI가 화면 배치를 자동 조정하는 중…');
    renderInspector();
    try {
      const screenId = activeScreenOf(state.layout, state.activeScreenId).id;
      const r = await api('POST', '/api/layout/ai-adjust', { instruction: text, screenId });
      const done = applyLayoutAnswer(r, screenId);
      if (done.ok) inp.value = '';
      toast(done.ok ? `✨ ${r.summary}` : done.text, !done.ok);
      reloadPreview();
    } catch (e) { toast(e.message, true); }
    stopWfProgress();
    proj.wfBusy = false;
    return renderAll();
  }
  // 일반 기능 추가·디자인 수정: 자동 계획 → 즉시 실행 → 미리보기 갱신
  proj.wfBusy = true;
  startWfProgress('✨ 요청을 분석해 자동으로 수정하는 중…');
  renderInspector();
  try {
    proj.request = text;
    proj.plan = await api('POST', '/api/project/plan', { request: text, images: toPayloadImages(proj.images) });
    inp.value = '';
    stopWfProgress();
    proj.wfBusy = false;
    await runPlan();
    proj.wfBusy = true;
    await runTwoRoundVerify({ forceRegenTests: false });
    stopWfProgress();
    proj.wfBusy = false;
    setView('split');
    reloadPreview();
    renderAll();
    return;
  } catch (e) {
    toast(e.message, true);
  }
  stopWfProgress();
  proj.wfBusy = false;
  renderAll();
}

inspector.addEventListener('click', async (ev) => {
  const sessBtn = ev.target.closest('[data-session-mode], [data-pick-region], [data-del-session], #btnAddRegionSession');
  if (sessBtn) {
    if (sessBtn.dataset.sessionMode) return switchSessionMode(sessBtn.dataset.sessionMode);
    if (sessBtn.id === 'btnAddRegionSession' && state.selected) {
      const title = await promptBox('새 영역 세션 이름', '추가 작업');
      if (!title?.trim()) return;
      try {
        const created = await api('POST', '/api/sessions/region', { regionId: state.selected, title: title.trim() });
        await refreshSessions();
        return select(state.selected, state.tab, created.key);
      } catch (e) { return toast(e.message, true); }
    }
    if (sessBtn.dataset.delSession) {
      const key = sessBtn.dataset.delSession;
      try {
        await api('DELETE', `/api/sessions/${encodeURIComponent(key)}`);
        await refreshSessions();
        if (state.activeSessionKey === key) state.activeSessionKey = state.selected ? `region:${state.selected}` : '';
        return renderInspector();
      } catch (e) { return toast(e.message, true); }
    }
    if (sessBtn.dataset.pickRegion) return select(sessBtn.dataset.pickRegion, undefined, sessBtn.dataset.pickSession || '');
  }
  if (state.sessionMode === 'verify') {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'btnSessVerifyRun' || b.id === 'btnVerifyRerun') return runVerifySession();
    if (b.id === 'btnSessAutoHeal') return runAutoHealLoop();
    if (b.id === 'btnSessQuality') return $('#btnQuality')?.click();
    if (b.id === 'btnSessAutoTests' || b.id === 'btnVerifyAutoTests') {
      b.disabled = true;
      try {
        const r = await api('POST', '/api/tests/auto', { append: true });
        toast(`기본 테스트 ${r.added}개를 추가하고 다시 검증합니다`);
        await runVerifySession();
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (b.id === 'btnSessAiTests' || b.id === 'btnVerifyAiTests') {
      b.disabled = true;
      try {
        const r = await api('POST', '/api/tests/generate');
        toast(`AI 시나리오 테스트 ${r.tests.length}개를 생성하고 다시 검증합니다`);
        await runVerifySession();
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (b.id === 'btnVerifyFix' && state.verify.report) {
      if (!proj.loaded) await loadProject();
      state.sessionMode = 'integrated';
      state.selected = null;
      proj.tab = 'request';
      proj.request = buildVerifyFixPrompt(state.verify.report);
      saveProjectDraft();
      renderAll();
      return toast('발견된 문제 목록을 통합 세션 요청에 채웠습니다');
    }
    return;
  }
  if (state.selected || state.multi.size) return;
  const t = ev.target.closest('button');
  if (!t) return;
  if (t.dataset.projTab) {
    proj.tab = t.dataset.projTab;
    return renderInspector();
  }
  if (t.dataset.wfStep) {
    proj.wf.step = Number(t.dataset.wfStep);
    api('PUT', '/api/workflow', { step: proj.wf.step }).catch(() => {});
    if (proj.wf.step === 3) setView('design');
    else if (proj.wf.step === 1 || proj.wf.step === 2 || proj.wf.step === 4) {
      if ($('#workspace')?.dataset.mode === 'design') setView('prompt');
    }
    return renderInspector();
  }
  if (t.dataset.styleKit) {
    const kitId = t.dataset.styleKit;
    const kit = FREE_STYLE_KITS.find((k) => k.id === kitId);
    if (!kit) return;
    try {
      const { text: curHead } = await api('GET', '/api/shared/head');
      const nextHead = upsertStyleKitHead(curHead, kitId);
      await api('PUT', '/api/shared/head', { text: nextHead });
      // 결정 메모에 스타일 킷 규칙 갱신 (기존 스타일 킷 줄 교체)
      const prevDec = (proj.decisions || '').split('\n').filter((l) => !/\[스타일 킷\]/.test(l)).join('\n').trim();
      const nextDec = `${prevDec ? `${prevDec}\n` : ''}- [스타일 킷] ${kit.decision}\n`;
      await api('PUT', '/api/project', { decisions: nextDec });
      proj.decisions = nextDec;
      proj.styleKit = kitId;
      reloadPreview();
      toast(`🎨 "${kit.name}" 무료 스타일을 적용했습니다 (head.html · AI 규칙 자동 반영)`);
      return renderInspector();
    } catch (e) { return toast(e.message, true); }
  }
  if (t.dataset.wfExample) {
    const ex = WORKLOAD_EXAMPLES.find((x) => x.id === t.dataset.wfExample);
    if (!ex) return;
    proj.wf.workload = ex.text;
    saveWorkflowDraft({ workload: ex.text });
    toast(`"${ex.label}" 예시를 채웠습니다. 필요에 맞게 수정해 보세요`);
    return renderInspector();
  }
  if (t.id === 'btnWfAbort') {
    proj.wfAborted = true;
    try { proj.wfAbortCtrl?.abort(); } catch {}
    stopWfProgress();
    proj.wfBusy = false;
    toast('진행 중인 AI 작업을 중단했습니다');
    return renderInspector();
  }
  if (t.id === 'btnWfRefine') {
    const workload = ($('#wfWorkload')?.value ?? proj.wf.workload ?? '').trim();
    if (!workload) return toast('먼저 만들고 싶은 앱을 한두 줄이라도 적어 주세요', true);
    proj.wfBusy = true;
    startWfProgress('AI가 요구사항을 구체적으로 다듬는 중…');
    renderInspector();
    try {
      const r = await api('POST', '/api/workflow/refine-workload', { workload }, proj.wfAbortCtrl?.signal);
      proj.wf.workload = r.refined;
      toast('설명을 구체화했습니다. 확인 후 ② 레이아웃 추천을 눌러 주세요');
    } catch (e) {
      if (e.name !== 'AbortError') toast(e.message, true);
    }
    stopWfProgress();
    proj.wfBusy = false;
    return renderInspector();
  }
  if (t.id === 'btnWfOpenLayout') {
    setView('design');
    return toast('레이아웃 캔버스를 펼쳤습니다. 편집 후 상단 "✕ 레이아웃 접기"로 돌아올 수 있습니다');
  }
  if (t.id === 'btnWfOpenPreview') {
    setView('split');
    return;
  }
  if (t.id === 'btnWfQuickUndo') return quickUndoLatest();
  if (t.id === 'btnWfOpenFolder') {
    return api('POST', '/api/open-folder', { target: 'dist' }).then(() => toast('저장 폴더(dist)를 열었습니다')).catch((e) => toast(e.message, true));
  }
  if (t.id === 'btnWfPropose') {
    const workload = ($('#wfWorkload')?.value ?? proj.wf.workload ?? '').trim();
    if (!workload) return toast('먼저 만들고 싶은 앱 설명을 입력하세요', true);
    proj.wf.workload = workload;
    proj.wfBusy = true;
    startWfProgress('AI가 레이아웃과 기능 목록을 설계하는 중…');
    renderInspector();
    try {
      proj.wf = await api('POST', '/api/workflow/propose-layout', { workload }, proj.wfAbortCtrl?.signal);
      toast('레이아웃과 기능 목록을 추천했습니다. 직접 수정하거나 캔버스에 반영하세요');
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, true); }
    stopWfProgress();
    proj.wfBusy = false;
    return renderInspector();
  }
  if (t.id === 'btnWfApplyAndAuto') {
    proj.wfBusy = true;
    startWfProgress('추천 화면을 캔버스에 반영하는 중…');
    renderInspector();
    try {
      flushWorkflowDraft(false);
      const r = await api('POST', '/api/workflow/apply-layout', { proposed: proj.wf.proposed });
      state.layout = r.layout;
      state.activeScreenId = activeScreenOf(state.layout).id;
      proj.wf = r.workflow;
      state.path = [];
      await Promise.all([...allRegions().map((x) => loadRegion(x.id, true)), refreshSessions()]);
    } catch (e) {
      stopWfProgress();
      proj.wfBusy = false;
      toast(e.message, true);
      return renderAll();
    }
    stopWfProgress();
    proj.wfBusy = false;
    return runWfAutopilot({ skipDistribute: false });
  }
  if (t.id === 'btnWfAutopilot') return runWfAutopilot({ skipDistribute: false });
  if (t.id === 'btnWfAutopilotFrom4') return runWfAutopilot({ skipDistribute: true });
  if (t.id === 'btnWfResumeBuild') return runWfAutopilot({ skipDistribute: true, resumeOnly: true });
  if (t.id === 'btnSmartEdit') return runSmartEdit();
  if (t.id === 'btnWfApplyLayout') {
    proj.wfBusy = true;
    renderInspector();
    try {
      flushWorkflowDraft(false);
      const r = await api('POST', '/api/workflow/apply-layout', { proposed: proj.wf.proposed });
      state.layout = r.layout;
      state.activeScreenId = activeScreenOf(state.layout).id;
      proj.wf = r.workflow;
      state.path = [];
      await Promise.all([...allRegions().map((x) => loadRegion(x.id, true)), refreshSessions()]);
      setView('design');
      toast('선택한 화면별 레이아웃을 캔버스에 반영했습니다. ③ 좌측 화면 탭을 눌러 각 화면을 편집하세요');
    } catch (e) { toast(e.message, true); }
    proj.wfBusy = false;
    renderAll();
    return fitCanvas();
  }
  if (t.id === 'btnWfSkipProposal') {
    proj.wf.step = 3;
    api('PUT', '/api/workflow', { step: 3 }).catch(showPromptSaveError);
    toast('AI 제안을 적용하지 않고 현재 캔버스 레이아웃을 유지합니다');
    return renderInspector();
  }
  if (t.id === 'btnWfDiscardProposal') {
    if (!(await confirmBox('AI 추천안을 버리고 ① 워크로드 단계로 돌아갈까요?', '제안 버리기'))) return;
    proj.wf.proposed = null;
    proj.wf.step = 1;
    api('PUT', '/api/workflow', { step: 1, proposed: null }).catch(showPromptSaveError);
    toast('AI 제안을 취소했습니다');
    return renderInspector();
  }
  if (t.id === 'btnWfRevise') {
    const feedback = ($('#wfReviseFeedback')?.value || '').trim();
    if (!feedback) return toast('AI에게 요청할 수정 내용을 입력하세요', true);
    proj.wfBusy = true;
    renderInspector();
    try {
      proj.wf = await api('POST', '/api/workflow/propose-layout', {
        workload: proj.wf.workload,
        feedback,
        currentProposed: proj.wf.proposed,
      });
      toast('수정 요청을 반영해 레이아웃과 기능 목록을 다시 추천했습니다');
    } catch (e) { toast(e.message, true); }
    proj.wfBusy = false;
    return renderInspector();
  }
  if (t.id === 'btnWfAddPropScreen' && proj.wf.proposed) {
    const title = await promptBox('추가할 화면 이름 (예: 교사 화면, 결과 화면)', '새 화면');
    if (!title?.trim()) return;
    const scrs = (proj.wf.proposed.screens ||= [{ id: 'main', title: '메인 화면', enabled: true, layout: proj.wf.proposed.layout }]);
    const base = title.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || `screen-${scrs.length + 1}`;
    let sid = base;
    for (let k = 2; scrs.some((s) => s.id === sid); k++) sid = `${base}-${k}`;
    scrs.push({ id: sid, title: title.trim(), enabled: true, layout: { cols: 12, rows: 12, fill: true, regions: [] } });
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    return renderInspector();
  }
  if (t.id === 'btnWfAddReg' && proj.wf.proposed) {
    const title = await promptBox('넣을 칸 이름', '새 칸');
    if (!title?.trim()) return;
    const taken = new Set((proj.wf.proposed.regions || []).map((r) => r.id));
    let n = taken.size + 1;
    while (taken.has(`region-${n}`)) n++;
    const id = `region-${n}`;
    const firstScr = proj.wf.proposed.screens?.[0]?.id || 'main';
    (proj.wf.proposed.regions ||= []).push({ id, screen: firstScr, title: title.trim(), purpose: '', color: COLORS[(n - 1) % COLORS.length], enabled: true });
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    return renderInspector();
  }
  if (t.id === 'btnWfAddPropFeat' && proj.wf.proposed) {
    const regs = proj.wf.proposed.regions || [];
    const firstId = regs.find((r) => r.enabled !== false)?.id || regs[0]?.id || 'region-1';
    (proj.wf.proposed.features ||= []).push({ id: `feat-${Date.now().toString(36)}`, region: firstId, name: '', desc: '', enabled: true, implemented: false, verified: false, note: '' });
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    return renderInspector();
  }
  if (t.dataset.wfPropFdel !== undefined && proj.wf.proposed?.features) {
    proj.wf.proposed.features.splice(Number(t.dataset.wfPropFdel), 1);
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    return renderInspector();
  }
  if (t.id === 'btnWfDistribute') {
    proj.wfBusy = true;
    renderInspector();
    try {
      clearTimeout(saveTimer);
      await api('PUT', '/api/layout', state.layout);
      const r = await api('POST', '/api/workflow/distribute', { workload: proj.wf.workload });
      proj.wf = r.workflow;
      state.layout = r.layout;
      await Promise.all(allRegions().map((x) => loadRegion(x.id, true)));
      toast('편집된 레이아웃에 맞춰 각 영역별 프롬프트와 기능 목록을 분배했습니다');
    } catch (e) { toast(e.message, true); }
    proj.wfBusy = false;
    return renderAll();
  }
  if (t.id === 'btnWfBuildAll') {
    const list = proj.wf.distributed || [];
    if (!list.length) return;
    proj.wfBusy = true;
    proj.wf.step = 5;
    let doneCount = 0;
    startWfProgress('앱 제작 준비 중…', list.length);
    proj.wfBuildLog = `⚡ ${list.length}개 영역 제작을 시작합니다 (${buildConcurrency() > 1 ? `${buildConcurrency()}개씩 함께` : '하나씩 차례로'})…\n`;
    renderInspector();
    const runOne = async (d) => {
      if (proj.wfAborted) return;
      const title = region(d.region)?.title || d.region;
      tickWfProgress(doneCount, `제작 중 · ${title}`);
      proj.wfBuildLog += `⏳ [${esc(title)}] 구현 중…\n`;
      if (proj.tab === 'workflow' && !state.selected) renderInspector();
      const res = await generateRegion(d.region, d.prompt, proj.wf.workload, { review: false });
      doneCount++;
      tickWfProgress(doneCount, doneCount < list.length ? `제작 중 (${doneCount}/${list.length})` : '마무리 중…');
      proj.wfBuildLog += res.ok
        ? `<span class="ok">✓ [${esc(title)}] 완료</span>\n`
        : `<span class="err">✗ [${esc(title)}] 실패: ${esc(res.error)}</span>\n`;
      if (res.ok) {
        for (const f of proj.wf.checklist || []) if (f.region === d.region) f.implemented = true;
      }
      if (proj.tab === 'workflow' && !state.selected) renderInspector();
    };
    try {
      await api('POST', '/api/snapshots', { label: '앱 제작 전 자동 백업', auto: true });
      await runLimited(list, runOne, buildConcurrency(), () => proj.wfAborted);
      await api('PUT', '/api/workflow', { step: 5, checklist: proj.wf.checklist });
      if (!proj.wfAborted) {
        await runTwoRoundVerify({ forceRegenTests: false, onLog: (msg) => { proj.wfBuildLog += msg; } });
        setView('split');
      }
    } catch (e) { toast(e.message, true); }
    stopWfProgress();
    proj.wfBusy = false;
    reloadPreview();
    return renderAll();
  }
  if (t.id === 'btnWfAddFeat') {
    const name = await promptBox('추가할 기능 이름');
    if (!name?.trim()) return;
    const firstReg = allRegions().find((r) => !isContainer(r))?.id || '';
    proj.wf.checklist = [...(proj.wf.checklist || []), { id: `feat-${Date.now()}`, region: firstReg, name: name.trim(), desc: '', implemented: false, verified: false, note: '' }];
    await api('PUT', '/api/workflow', { checklist: proj.wf.checklist });
    return renderInspector();
  }
  if (t.dataset.wfFdel !== undefined) {
    proj.wf.checklist.splice(Number(t.dataset.wfFdel), 1);
    await api('PUT', '/api/workflow', { checklist: proj.wf.checklist });
    return renderInspector();
  }
  if (t.dataset.verifyData) {
    proj.verifyDataMode = t.dataset.verifyData;
    if (proj.verifyDataMode === 'upload') {
      $('#verifyDataInput')?.click();
    } else {
      toast('검증 시 필요한 자료를 가상(목업) 데이터로 자동 생성해 점검합니다');
    }
    return renderInspector();
  }
  if (t.id === 'btnWfBriefToSmart' && proj.wfVerifyBriefing?.fixText) {
    const inp = $('#smartEditInput');
    const extra = proj.verifyDataMode === 'upload' && proj.verifyUpload
      ? `\n\n[검증용 업로드 자료: ${proj.verifyUpload.name}]\n${proj.verifyUpload.preview || '(바이너리 파일 첨부됨)'}`
      : '\n\n[검증용 자료 옵션] 필요한 샘플·테스트 데이터는 가상(목업) 데이터로 자동 생성해 검증이 통과하도록 구성해 줘.';
    if (inp) {
      inp.value = proj.wfVerifyBriefing.fixText + extra;
      inp.focus();
    }
    return runSmartEdit();
  }
  if (t.id === 'btnWfVerify' || t.id === 'btnWfVerifyMore') {
    proj.wfBusy = true;
    proj.wf.step = 6;
    renderInspector();
    try {
      await runTwoRoundVerify({ forceRegenTests: t.id === 'btnWfVerifyMore' });
    } catch (e) { toast(e.message, true); }
    stopWfProgress();
    proj.wfBusy = false;
    reloadPreview();
    return renderInspector();
  }
  if (t.id === 'btnWfOpenVerifySess') return switchSessionMode('verify');
  if (t.id === 'btnWfAutoHeal') {
    await switchSessionMode('verify');
    return runAutoHealLoop();
  }
  if (t.id === 'btnWfExportHtml' || t.id === 'btnWfExportOffline') {
    const offline = t.id === 'btnWfExportOffline';
    try {
      if (offline) toast('오프라인 파일 생성 중…');
      const r = await api('POST', '/api/export', { offline });
      toast(`배포 파일 생성 완료: ${r.path}${r.security?.label ? ` · 🛡 ${r.security.label}` : ''}`, r.security?.status === 'danger');
    } catch (e) { toast(e.message, true); }
    return;
  }
  if (t.id === 'btnPlan') return makePlan();
  if (t.id === 'btnProjImg') return $('#projImgInput')?.click();
  if (t.dataset.imgDel?.startsWith('__proj__:')) {
    proj.images.splice(Number(t.dataset.imgDel.split(':')[1]), 1);
    return renderInspector();
  }
  if (t.id === 'btnRunPlan') return runPlan();
  if (t.id === 'btnUndoLayout') return undoLayout();
  if (t.id === 'btnClearPlan') {
    proj.plan = null;
    proj.status = {};
    proj.runLog = '';
    saveProjectDraft();
    return renderInspector();
  }
  if (t.id === 'btnSaveDecisions') {
    proj.decisions = $('#projDecisions').value;
    return api('PUT', '/api/project', { decisions: proj.decisions }).then(() => toast('결정 메모를 저장했습니다')).catch((e) => toast(e.message, true));
  }
  if (t.id === 'btnSaveAppPrompt') {
    proj.appPrompt = $('#projAppPrompt').value;
    state.layout.appPrompt = proj.appPrompt;
    return api('PUT', '/api/project', { appPrompt: proj.appPrompt }).then(() => toast('앱 설명을 저장했습니다')).catch((e) => toast(e.message, true));
  }
});

inspector.addEventListener('input', (ev) => {
  if (ev.target.id === 'chkParallelRun') {
    state.parallelMode = ev.target.checked;
    return;
  }
  if (state.selected || state.multi.size) return;
  const t = ev.target;
  if (t.id === 'wfWorkload') {
    proj.wf.workload = t.value;
    saveWorkflowDraft({ workload: proj.wf.workload });
  } else if (t.dataset.wfScrOn !== undefined && proj.wf.proposed) {
    const scrs = (proj.wf.proposed.screens ||= [{ id: 'main', title: '메인 화면', enabled: true, layout: proj.wf.proposed.layout }]);
    scrs[Number(t.dataset.wfScrOn)].enabled = t.checked;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    renderInspector();
  } else if (t.dataset.wfScrTitle !== undefined && proj.wf.proposed) {
    const scrs = (proj.wf.proposed.screens ||= [{ id: 'main', title: '메인 화면', enabled: true, layout: proj.wf.proposed.layout }]);
    scrs[Number(t.dataset.wfScrTitle)].title = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
  } else if (t.dataset.wfRegScr !== undefined && proj.wf.proposed?.regions) {
    proj.wf.proposed.regions[Number(t.dataset.wfRegScr)].screen = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    renderInspector();
  } else if (t.dataset.wfRegOn !== undefined && proj.wf.proposed?.regions) {
    proj.wf.proposed.regions[Number(t.dataset.wfRegOn)].enabled = t.checked;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    renderInspector();
  } else if (t.dataset.wfRegTitle !== undefined && proj.wf.proposed?.regions) {
    proj.wf.proposed.regions[Number(t.dataset.wfRegTitle)].title = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
  } else if (t.dataset.wfRegPurpose !== undefined && proj.wf.proposed?.regions) {
    proj.wf.proposed.regions[Number(t.dataset.wfRegPurpose)].purpose = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
  } else if (t.dataset.wfFeatOn !== undefined && proj.wf.proposed?.features) {
    proj.wf.proposed.features[Number(t.dataset.wfFeatOn)].enabled = t.checked;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
    renderInspector();
  } else if (t.dataset.wfFeatReg !== undefined && proj.wf.proposed?.features) {
    proj.wf.proposed.features[Number(t.dataset.wfFeatReg)].region = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
  } else if (t.dataset.wfFeatName !== undefined && proj.wf.proposed?.features) {
    proj.wf.proposed.features[Number(t.dataset.wfFeatName)].name = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
  } else if (t.dataset.wfFeatDesc !== undefined && proj.wf.proposed?.features) {
    proj.wf.proposed.features[Number(t.dataset.wfFeatDesc)].desc = t.value;
    saveWorkflowDraft({ proposed: proj.wf.proposed });
  } else if (t.dataset.wfDist !== undefined) {
    proj.wf.distributed[Number(t.dataset.wfDist)].prompt = t.value;
    saveWorkflowDraft({ distributed: proj.wf.distributed });
  } else if (t.id === 'projRequest') {
    proj.request = t.value;
    saveProjectDraft();
  } else if (t.dataset.stepPrompt) {
    proj.plan.steps[Number(t.dataset.stepPrompt)].prompt = t.value;
    saveProjectDraft();
  } else if (t.dataset.stepOn) {
    proj.plan.steps[Number(t.dataset.stepOn)].enabled = t.checked;
    saveProjectDraft();
    renderInspector();
  } else if (t.dataset.reorg) {
    const [kind, i] = t.dataset.reorg.split(':');
    const list = { new: proj.plan.newRegions, move: proj.plan.featureMoves, remove: proj.plan.removeRegions, delete: proj.plan.deleteRegions }[kind];
    list[Number(i)].enabled = t.checked;
    saveProjectDraft();
    renderInspector();
  } else if (t.dataset.layoutOn !== undefined) {
    proj.plan.layout.enabled = t.checked;
    saveProjectDraft();
    renderInspector();
  } else if (t.id === 'projAppPrompt') {
    proj.appPrompt = t.value;
    state.layout.appPrompt = t.value;
    saveMetaDraft();
  } else if (t.id === 'projDecisions') {
    proj.decisions = t.value;
    saveMetaDraft();
  }
});

inspector.addEventListener('focusout', (ev) => {
  const t = ev.target;
  if (!t) return;
  if (t.id === 'promptInput' && state.selected) flushRegionPromptSave(state.selected, false);
  else if (t.id === 'wfWorkload' || t.dataset?.wfDist !== undefined || t.dataset?.wfRegTitle !== undefined || t.dataset?.wfRegPurpose !== undefined || t.dataset?.wfFeatName !== undefined || t.dataset?.wfFeatDesc !== undefined) flushWorkflowDraft(false);
  else if (t.id === 'projRequest' || t.dataset?.stepPrompt !== undefined) flushProjectDraft(false);
  else if (t.id === 'projAppPrompt' || t.id === 'projDecisions') flushMetaDraft(false);
});

inspector.addEventListener('keydown', (ev) => {
  if (ev.target.id === 'smartEditInput' && ev.key === 'Enter') {
    ev.preventDefault();
    runSmartEdit();
  }
  if (ev.target.id === 'projRequest' && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    makePlan();
  }
});

// ───────────── 나눌 때 기능 배치 ─────────────
// 기능(블록)마다 보낼 조각을 고르는 대화상자. 확인하면 { assign, titles } 를, 취소하면 null 을 돌려준다
async function placementDialog(r, inner, blocks) {
  let count = state.splitCount;
  let dir = state.splitDir;
  const even = (n) => blocks.map((_, i) => Math.min(n - 1, Math.floor((i * n) / blocks.length)));
  let assign = even(count);
  let titles = Array.from({ length: 12 }, (_, k) => `${r.title || r.id} ${k + 1}`);
  const f = state.features[r.id];

  const pending = dialog(`기능 배치 — ${r.title || r.id} ${inner ? '안쪽으로 ' : ''}나누기`, `<div id="placeBody"></div>`, '이대로 나누기');
  $('#dlg').classList.add('wide');
  const draw = () => {
    const pieces = Array.from({ length: count }, (_, k) => {
      const mine = blocks.filter((b, i) => assign[i] === k);
      return `<div class="piece" style="--c:${COLORS[k % COLORS.length]}">
        <input class="piece-title" data-piece="${k}" value="${esc(titles[k])}">
        <div class="piece-items">${mine.map((b) => `<span class="chip">${esc(featureName(b))}</span>`).join('') || '<span class="muted">(비어 있음)</span>'}</div>
      </div>`;
    }).join('');
    $('#placeBody').innerHTML = `
      <div class="place-ctrl">
        <label>방향 <select id="pDir"><option value="h" ${dir === 'h' ? 'selected' : ''}>좌우 ⫴</option><option value="v" ${dir === 'v' ? 'selected' : ''}>상하 ☰</option></select></label>
        <label>개수 <input type="number" id="pCount" min="2" max="12" value="${count}"></label>
        <span class="spacer"></span>
        <button type="button" class="btn small" id="pEven">순서대로 고르게</button>
        <button type="button" class="btn small" id="pAllFirst">모두 1번에</button>
      </div>
      <div class="pieces ${dir === 'h' ? 'row' : 'col'}">${pieces}</div>
      <table class="place-table">
        <thead><tr><th>기능</th><th>보낼 조각</th></tr></thead>
        <tbody>${blocks.map((b, i) => `<tr>
          <td><b>${esc(featureName(b))}</b> <span class="mono muted">${esc(b.tag === '#text' ? '텍스트' : b.tag + (b.id ? '#' + b.id : ''))}</span></td>
          <td><div class="seg-pick">${Array.from({ length: count }, (_, k) =>
            `<button type="button" data-assign="${i}:${k}" class="${assign[i] === k ? 'on' : ''}" style="--c:${COLORS[k % COLORS.length]}">${k + 1}</button>`).join('')}</div></td>
        </tr>`).join('')}</tbody>
      </table>
      <p class="muted small-note">${inner
        ? '안쪽으로 나누면 이 영역의 CSS·JS 는 바깥 영역에 그대로 남아 안쪽 조각 모두에 적용됩니다.'
        : `같은 레벨로 나누면 CSS 는 내용을 받은 조각마다 복사되고${f?.hasJs ? ', JS 는 원래 영역에 남아 모든 조각의 요소를 함께 다룹니다' : ''}.`}
        ${f?.wrappers.length ? ` 감싸는 요소(${esc(f.wrappers.join(' › '))})는 조각마다 복제됩니다 (id 는 첫 조각에만).` : ''}</p>`;
  };
  draw();

  const body = $('#placeBody');
  body.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.assign) {
      const [i, k] = b.dataset.assign.split(':').map(Number);
      assign[i] = k;
    } else if (b.id === 'pEven') assign = even(count);
    else if (b.id === 'pAllFirst') assign = assign.map(() => 0);
    draw();
  });
  body.addEventListener('change', (ev) => {
    if (ev.target.id === 'pDir') dir = ev.target.value;
    if (ev.target.id === 'pCount') {
      count = Math.max(2, Math.min(12, Number(ev.target.value) || 2));
      assign = even(count);
    }
    draw();
  });
  body.addEventListener('input', (ev) => {
    if (ev.target.dataset.piece) titles[Number(ev.target.dataset.piece)] = ev.target.value;
  });

  const ok = await pending;
  $('#dlg').classList.remove('wide');
  if (!ok) return null;
  state.splitDir = dir;
  state.splitCount = count;
  return { assign, titles: titles.slice(0, count) };
}

// ───────────── 기능 목록 ─────────────
function featureCard(regionId, b, depth) {
  const counts = Object.entries(b.counts || {}).map(([k, v]) => `<span class="badge-soft">${k} ${v}</span>`).join('');
  const where = b.tag === '#text' ? '텍스트' : `${b.tag}${b.id ? '#' + b.id : ''}${b.cls ? '.' + b.cls : ''}`;
  const canShow = b.elementIndex !== undefined;
  const deps = b.fid && state.deps[`${regionId}/${b.fid}`];
  return `<li class="feature${canShow ? ' clickable' : ''}" ${canShow ? `data-hl-region="${esc(regionId)}" data-hl-depth="${depth}" data-hl-index="${b.elementIndex}"` : ''}${b.fid ? ` draggable="true" data-drag-fid="${b.fid}" data-drag-from="${esc(regionId)}"` : ''} title="${canShow ? '눌러서 미리보기에서 위치 보기 · 캔버스의 다른 영역으로 끌어 옮기기' : ''}">
    <div class="f-head"><b>${esc(featureName(b))}</b><span class="mono muted">${esc(where)}</span></div>
    ${b.note?.desc ? `<div class="f-desc">${esc(b.note.desc)}</div>` : b.text && b.text !== b.label ? `<div class="f-desc muted">${esc(b.text)}</div>` : ''}
    ${counts || b.fns?.length ? `<div class="f-meta">${counts}${b.fns?.length ? `<span class="mono muted">${esc(b.fns.join(', '))}()</span>` : ''}</div>` : ''}
    ${b.fid ? `<div class="f-actions"><button class="btn tiny" data-deps="${b.fid}" data-from="${esc(regionId)}">${deps ? '▾' : '▸'} 함께 움직이는 것</button><button class="btn tiny" data-move-feature="${b.fid}" data-from="${esc(regionId)}">↗ 다른 영역으로</button></div>` : ''}
    ${deps ? depsHtml(deps) : ''}
  </li>`;
}

function featuresHtml(r) {
  const f = state.features[r.id];
  if (!f || !f.blocks.length) {
    return `<div class="insp-empty"><p><b>아직 구현된 기능이 없습니다.</b></p><p>"프롬프트" 탭에 이 칸에 넣을 것을 적고 ⚡ AI 로 이 칸 만들기를 눌러 주세요.</p></div>`;
  }
  const notes = f.blocks.filter((b) => b.note).length;
  const links = [];
  if (r.jsRoots?.length > 1) links.push(`🔗 이 영역의 script.js 는 ${r.jsRoots.filter((x) => x !== r.id).map((x) => `<b>${esc(region(x)?.title || x)}</b>`).join(', ')} 의 요소도 함께 다룹니다.`);
  for (const o of allRegions()) {
    if (o.id !== r.id && o.jsRoots?.includes(r.id)) links.push(`🔗 이 영역의 요소는 <b>${esc(o.title || o.id)}</b> 의 script.js 가 함께 다룹니다.`);
  }
  return `<div class="features-head">
      <span><b>${f.blocks.length}개 기능</b>${f.wrappers.length ? ` <span class="muted">(${esc(f.wrappers.join(' › '))} 안)</span>` : ''}</span>
      <span class="spacer"></span>
      <button class="btn small" id="btnDescribe" title="AI 가 기능마다 이름과 설명을 붙입니다">🤖 ${notes ? 'AI 설명 다시' : 'AI로 기능 설명'}</button>
    </div>
    ${links.length ? `<p class="muted small-note">${links.join('<br>')}</p>` : ''}
    ${undoMoveHtml()}
    <ul class="feature-list">${f.blocks.map((b) => featureCard(r.id, b, f.wrappers.length)).join('')}</ul>
    <p class="muted small-note">기능 = 이 영역 HTML 의 최상위 블록입니다. 캔버스의 기능 칩이나 이 카드를 캔버스의 다른 영역으로 끌면 CSS·JS 와 함께 옮겨집니다 (AI 사용 안 함).</p>`;
}

function containerFeaturesHtml(r) {
  const groups = flatten(r)
    .filter((e) => !isContainer(e.region))
    .map(({ region: c }) => {
      const f = state.features[c.id];
      const list = f?.blocks.length ? f.blocks.map((b) => featureCard(c.id, b, f.wrappers.length)).join('') : '<li class="muted">구현된 기능 없음</li>';
      return `<li class="feature-group"><div class="f-group-head"><span class="dot" style="background:${c.color}"></span><b>${esc(c.title || c.id)}</b> <span class="mono muted">#${esc(c.id)}</span></div><ul class="feature-list">${list}</ul></li>`;
    })
    .join('');
  return `<div class="features-head"><b>안쪽 영역별 기능</b></div>${undoMoveHtml()}<ul class="feature-groups">${groups}</ul>`;
}

// ── 기능 옮기기 ──
function depsHtml(d) {
  const list = (title, items, cls = '') => (items.length ? `<div class="dep-row"><span class="muted">${title}</span> ${items.map((x) => `<code class="${cls}">${esc(x)}</code>`).join(' ')}</div>` : '');
  const body = [
    list('CSS 함께 옮김', d.css.move),
    list('CSS 복사 (다른 기능과 같이 씀)', d.css.copy),
    list('JS 함께 옮김', d.js.move),
    list('JS 남김 + 연결', d.js.bridge, 'warn'),
    list('보내는 이벤트', d.events.emits),
    list('받는 이벤트', d.events.listens),
    list('전역 app.js 가 쓰는 id', d.global || []),
  ].join('');
  return `<div class="deps">${body || '<span class="muted">이 기능만의 CSS·JS 가 없습니다. 마크업만 옮겨집니다.</span>'}${d.js.error ? `<div class="muted">JS 분석 실패: ${esc(d.js.error)}</div>` : ''}</div>`;
}

function undoMoveHtml() {
  const m = state.lastMove;
  return m ? `<div class="undo-move"><span>↗ ${esc(m.text)}</span><button class="btn tiny" data-undo-move="1">↶ 이동 취소</button></div>` : '';
}

async function featureButton(b) {
  try {
    if (b.dataset.undoMove) return await undoMove();
    const key = `${b.dataset.from}/${b.dataset.deps || b.dataset.moveFeature}`;
    if (b.dataset.deps) {
      if (state.deps[key]) delete state.deps[key];
      else state.deps[key] = await api('GET', `/api/regions/${b.dataset.from}/features/${b.dataset.deps}/deps`);
      return renderInspector();
    }
    const to = await pickTargetRegion(b.dataset.from);
    if (to) await moveFeature(b.dataset.moveFeature, b.dataset.from, to);
  } catch (e) {
    toast(e.message, true);
  }
}

// 옮겨 갈 영역 고르기 (안쪽 레이아웃 속 영역도 포함)
async function pickTargetRegion(from) {
  const leaves = allRegions().filter((r) => !isContainer(r) && r.id !== from);
  if (!leaves.length) return toast('옮겨 갈 다른 영역이 없습니다. 먼저 영역을 만드세요', true);
  const dlg = await dialog('기능을 옮길 영역', `<div class="pick-list">${leaves.map((r, i) => `<label><input type="radio" name="pickTo" value="${esc(r.id)}" ${i ? '' : 'checked'}> <span class="dot" style="background:${r.color}"></span> ${esc(r.title || r.id)} <span class="mono muted">#${esc(r.id)}</span></label>`).join('')}</div>`, '다음');
  return dlg && dlg.querySelector('input[name=pickTo]:checked')?.value;
}

async function moveFeature(fid, from, to) {
  const name = (id) => region(id)?.title || id;
  const dry = await api('POST', '/api/features/move', { fid, from, to, dryRun: true });
  const s = dry.summary;
  const lines = [
    `${josa(`"${s.feature}"`, '을/를')} ${name(from)} → ${josa(name(to), '으로/로')} 옮깁니다.`,
    s.css.move.length && `· CSS 옮김: ${s.css.move.join(', ')}`,
    s.css.copy.length && `· CSS 복사: ${s.css.copy.join(', ')}`,
    s.js.move && `· JS 문장 ${s.js.move}개 옮김`,
    dry.bridge && `· JS 문장 ${s.js.bridge}개는 ${name(from)} 에 남기고, 옮긴 요소도 다룰 수 있게 연결합니다`,
    s.events.length && `· 이벤트(${s.events.join(', ')}) 는 그대로 이어집니다`,
    s.sourceEmpty && `· 옮기고 나면 ${josa(name(from), '은/는')} 비게 됩니다`,
  ].filter(Boolean);
  lines.push('', 'AI 를 쓰지 않고 코드를 그대로 옮깁니다. 옮기기 전에 스냅샷을 자동 저장하고, 옮긴 뒤 오류·테스트를 확인합니다.');
  if (!(await confirmBox(lines.join('\n'), '옮기기'))) return;
  clearTimeout(saveTimer);
  await api('PUT', '/api/layout', state.layout);
  const res = await api('POST', '/api/features/move', { fid, from, to });
  state.lastMove = { snapshot: res.snapshot, text: `"${s.feature}" ${name(from)} → ${name(to)}` };
  state.layout = await api('GET', '/api/layout');
  await Promise.all([loadRegion(from, true), loadRegion(to, true)]);
  for (const k of Object.keys(state.deps)) if (k.startsWith(`${from}/`) || k.startsWith(`${to}/`)) delete state.deps[k];
  state.selected = to;
  state.path = ancestors(state.layout, to);
  state.tab = 'features';
  reloadPreview();
  renderAll();
  toast('옮겼습니다. 동작을 확인하는 중…');

  // 옮긴 뒤 확인: 두 영역의 실행 오류 + 저장된 동작 테스트
  const err = await runtimeCheck([from, to]);
  const tests = err ? [] : await runAllTests();
  const failed = tests.filter((t) => !t.ok);
  if (!err && !failed.length) return toast(`옮겼습니다 · ${tests.length ? testSummary(tests) : '실행 오류 없음'}`);
  const why = err ? `실행 오류 — ${err}` : testSummary(tests);
  if (await confirmBox(`옮긴 뒤 문제가 있습니다.\n${why}\n\n옮기기 전으로 되돌릴까요?`, '되돌리기')) await undoMove();
}

async function undoMove() {
  const m = state.lastMove;
  if (!m) return;
  await api('POST', `/api/snapshots/${m.snapshot}/restore`);
  state.lastMove = null;
  toast('기능 이동을 되돌렸습니다');
  setTimeout(() => location.reload(), 600);
}

// 끌어서 옮기기: 캔버스의 기능 칩이나 기능 카드를 캔버스의 다른 영역 상자에 놓는다
let featureDrag = null;
document.addEventListener('dragstart', (ev) => {
  const el = ev.target.closest?.('[data-drag-fid]');
  if (!el) return;
  featureDrag = { fid: el.dataset.dragFid, from: el.dataset.dragFrom };
  ev.dataTransfer.effectAllowed = 'move';
  ev.dataTransfer.setData('text/plain', featureDrag.fid);
  canvas.classList.add('feature-dragging');
});
document.addEventListener('dragend', () => {
  featureDrag = null;
  canvas.classList.remove('feature-dragging');
  canvas.querySelectorAll('.drop-target').forEach((x) => x.classList.remove('drop-target'));
});
const dropRegion = (ev) => {
  const el = ev.target.closest?.('.region[data-id]');
  const r = el && region(el.dataset.id);
  return r && !isContainer(r) && featureDrag && r.id !== featureDrag.from ? el : null;
};
canvas.addEventListener('dragover', (ev) => {
  const el = dropRegion(ev);
  canvas.querySelectorAll('.drop-target').forEach((x) => x !== el && x.classList.remove('drop-target'));
  if (!el) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = 'move';
  el.classList.add('drop-target');
});
canvas.addEventListener('drop', async (ev) => {
  const el = dropRegion(ev);
  if (!el) return;
  ev.preventDefault();
  const { fid, from } = featureDrag;
  el.classList.remove('drop-target');
  try {
    await moveFeature(fid, from, el.dataset.id);
  } catch (e) {
    toast(e.message, true);
  }
});

function highlightFeature(el) {
  if ($('#stage').dataset.view === 'design') setView('split');
  const msg = { type: 'highlight', region: el.dataset.hlRegion, depth: Number(el.dataset.hlDepth), index: Number(el.dataset.hlIndex) };
  // 방금 미리보기를 연 경우 로드가 끝난 뒤 보낸다
  const send = () => $('#preview').contentWindow?.postMessage(msg, '*');
  if ($('#preview').src && previewLoaded) send(); // 미리보기는 다른 출처라 문서에 직접 접근하지 않는다
  else $('#preview').addEventListener('load', () => setTimeout(send, 100), { once: true });
}

async function describeFeatures(id) {
  const btn = $('#btnDescribe');
  btn.disabled = true;
  btn.textContent = '🤖 분석 중…';
  try {
    state.features[id] = await api('POST', `/api/regions/${id}/describe`);
    toast('기능 설명을 붙였습니다');
  } catch (e) {
    toast(e.message, true);
  }
  renderAll();
}

function fmtVersion(v) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : v;
}


inspector.addEventListener('click', async (ev) => {
  const am = ev.target.closest('[data-add-memo]');
  if (am) {
    const lines = state.memoSuggest[am.dataset.addMemo] || [];
    try {
      const res = await api('POST', '/api/project/decisions/add', { lines });
      proj.decisions = res.decisions;
      delete state.memoSuggest[am.dataset.addMemo];
      am.disabled = true;
      am.textContent = res.added ? `✓ ${res.added}줄 추가됨` : '이미 메모에 있음';
      toast(res.added ? '결정 메모에 추가했습니다 (프로젝트 패널 › 결정 메모)' : '이미 메모에 있는 규칙입니다');
    } catch (e) {
      toast(e.message, true);
    }
    return;
  }
  const fb = ev.target.closest('[data-deps], [data-move-feature], [data-undo-move]');
  if (fb) return featureButton(fb);
  const card = ev.target.closest('[data-hl-region]');
  if (card) return highlightFeature(card);
  const t = ev.target.closest('button');
  if (!t) return;
  if (t.id === 'btnDescribe') return describeFeatures(state.selected);
  if (t.id === 'btnMerge') return layoutOp('POST', '/api/regions/merge', { ids: [...state.multi] }, '합쳤습니다');
  if (t.id === 'btnClearMulti') {
    state.multi.clear();
    return renderAll();
  }
  const r = region(state.selected);
  if (!r) return;
  if (t.id === 'btnEnter') return enter(r.id);
  if (t.id === 'btnUnwrap') {
    if (!(await confirmBox('안쪽 영역들의 HTML·CSS·JS 를 이 영역 하나로 합칠까요?\n안쪽 영역 폴더는 .trash 로 옮겨집니다.', '풀기'))) return;
    return layoutOp('POST', `/api/regions/${r.id}/unwrap`, {}, '안쪽 레이아웃을 풀었습니다');
  }
  if (t.id === 'btnSplit' || t.id === 'btnSplitInner') {
    state.splitDir = $('#splitDir').value;
    state.splitCount = Number($('#splitCount').value) || 2;
    const inner = t.id === 'btnSplitInner';
    const blocks = state.features[r.id]?.blocks || [];
    let extra = {};
    if (blocks.length >= 2) {
      extra = await placementDialog(r, inner, blocks);
      if (!extra) return;
    }
    return layoutOp('POST', `/api/regions/${r.id}/split`, { dir: state.splitDir, count: state.splitCount, inner, ...extra },
      inner ? '안쪽 레이아웃을 만들었습니다. 상단 경로(앱 › …)로 바깥으로 나갈 수 있습니다' : '나눴습니다');
  }
  if (t.dataset.imgDel && !t.dataset.imgDel.startsWith('__proj__:')) {
    const [rid, idx] = t.dataset.imgDel.split(':');
    state.images[rid]?.splice(Number(idx), 1);
    return renderInspector();
  }
  if (t.dataset.tab) {
    state.tab = t.dataset.tab;
    if (state.tab === 'history') await loadRegion(r.id, true);
    return renderInspector();
  }
  if (t.dataset.restore) {
    if (!(await confirmBox('이 버전으로 되돌릴까요? 현재 버전도 기록에 백업됩니다.', '되돌리기'))) return;
    const { files } = await api('POST', `/api/regions/${r.id}/restore`, { version: t.dataset.restore });
    state.files[r.id] = files;
    delete state.drafts[r.id];
    await loadRegion(r.id, true);
    toast('되돌렸습니다');
    reloadPreview();
    return renderAll();
  }
  switch (t.id) {
    case 'btnGenerate': return runGenerate(r.id);
    case 'btnRegionImg': return $('#regionImgInput')?.click();
    case 'btnClearInspect':
      state.inspected = null;
      return renderInspector();
    case 'btnInspectAi': return runInspectGenerate(r.id);
    case 'btnApplyQuickStyle': return applyInspectQuickStyle(r.id);
    case 'btnApplyPending': return applyPending(r.id);
    case 'btnDiscardPending': return discardPending(r.id);
    case 'btnPreviewPending':
      if ($('#stage').dataset.view === 'design') setView('split');
      setTimeout(async () => ($('#preview').src = await previewUrl(`/preview?candidate=${encodeURIComponent(r.id)}&t=${Date.now()}`, true)), 250);
      return toast('저장하지 않은 결과로 미리보기 중입니다 (새로고침하면 저장된 상태로)');
    case 'btnCopyPrompt': return copyPrompt(r.id);
    case 'btnSaveFile': return saveFile(r.id, state.tab);
    case 'btnRevert':
      delete state.drafts[r.id][state.tab];
      return renderInspector();
    case 'btnDelete': return deleteRegion(r.id);
  }
});

inspector.addEventListener('input', (ev) => {
  const r = region(state.selected);
  if (!r) return;
  const t = ev.target;
  if (t.id === 'promptInput' || t.id === 'codeInput') {
    onDraftInput(r.id, t.id === 'promptInput' ? 'prompt' : state.tab, t.value);
  } else if (['iqColor', 'iqBg', 'iqSize', 'iqRadius', 'iqPad'].includes(t.id) && state.inspected?.region === r.id) {
    const styles = collectQuickStyles();
    preview.contentWindow?.postMessage({ type: 'inspect-live-style', region: r.id, selector: state.inspected.selector, styles }, '*');
  } else if (t.id === 'fTitle') {
    r.title = t.value;
    renderList();
    renderCanvas();
    saveLayout();
  } else if (t.id === 'fColor') {
    r.color = t.value;
    renderList();
    renderCanvas();
    saveLayout();
  }
});

inspector.addEventListener('change', async (ev) => {
  if (ev.target.id === 'verifyDataInput') {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    let previewText = '';
    if (/^(text\/|application\/(json|xml|csv))|\.(txt|json|csv|md|html)$/i.test(file.type || file.name)) {
      previewText = (await file.text()).slice(0, 3500);
    } else {
      previewText = `(${file.type || '파일'}, ${Math.round(file.size / 1024)}KB)`;
    }
    proj.verifyDataMode = 'upload';
    proj.verifyUpload = { name: file.name, size: file.size, preview: previewText };
    toast(`📎 검증용 자료 ${josa(`"${file.name}"`, '을/를')} 불러왔습니다`);
    return renderInspector();
  }
  if (ev.target.id === 'projImgInput') {
    const ok = await addImageFiles(proj.images, ev.target.files, toast);
    ev.target.value = '';
    if (ok) renderInspector();
    return;
  }
  if (ev.target.id === 'regionImgInput' && state.selected) {
    const list = (state.images[state.selected] ||= []);
    const ok = await addImageFiles(list, ev.target.files, toast);
    ev.target.value = '';
    if (ok) renderInspector();
    return;
  }
  if (ev.target.id === 'reviewMode') {
    state.reviewMode = ev.target.checked;
    try { localStorage.setItem('ide-review', state.reviewMode ? '1' : '0'); } catch {}
    return;
  }
  const r = region(state.selected);
  if (!r) return;
  const t = ev.target;
  if (t.dataset.pos) {
    const key = t.dataset.pos;
    const val = Number(t.value) - (key === 'x' || key === 'y' ? 1 : 0);
    const g = geoOf(r.id);
    const rect = { x: g.x, y: g.y, w: g.w, h: g.h, [key]: val };
    if (!isValid(rect, r.id)) {
      toast('다른 칸과 겹치거나 화면 밖으로 나가요', true);
      return renderInspector();
    }
    Object.assign(g, rect);
    saveLayout();
    renderAll();
  } else if (t.id === 'fId') {
    const newId = t.value.trim();
    if (newId === r.id) return;
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(newId)) {
      toast('ID 는 영문 소문자로 시작하고 소문자/숫자/하이픈만 쓸 수 있습니다', true);
      return renderInspector();
    }
    try {
      clearTimeout(saveTimer);
      await api('PUT', '/api/layout', state.layout);
      state.layout = await api('POST', `/api/regions/${r.id}/rename`, { newId });
      for (const bag of [state.files, state.drafts, state.history, state.logs]) {
        if (bag[r.id] !== undefined) { bag[newId] = bag[r.id]; delete bag[r.id]; }
      }
      state.selected = newId;
      state.path = ancestors(state.layout, newId);
      await loadRegion(newId, true);
      toast(`폴더 이름도 regions/${newId} 로 바뀌었습니다`);
      reloadPreview();
    } catch (e) {
      toast(e.message, true);
    }
    renderAll();
  }
});

inspector.addEventListener('keydown', (ev) => {
  if (ev.target.tagName === 'TEXTAREA' && ev.key === 'Tab') {
    ev.preventDefault();
    ev.target.setRangeText('  ', ev.target.selectionStart, ev.target.selectionEnd, 'end');
    ev.target.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (ev.target.id === 'promptInput' && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
    ev.preventDefault();
    runGenerate(state.selected);
  }
  if (ev.target.id === 'inspectPrompt' && ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    runInspectGenerate(state.selected);
  }
});

// 참고 이미지 붙여넣기(Ctrl+V) 및 드래그&드롭 첨부 (영역 프롬프트 · 프로젝트 요청 공용)
inspector.addEventListener('paste', async (ev) => {
  const id = ev.target.id;
  if (id !== 'promptInput' && id !== 'projRequest') return;
  const files = extractClipboardImages(ev);
  if (!files.length) return;
  ev.preventDefault();
  const list = id === 'projRequest' ? proj.images : (state.images[state.selected] ||= []);
  if (await addImageFiles(list, files, toast)) {
    toast(`참고 이미지 ${files.length}장을 첨부했습니다`);
    renderInspector();
  }
});
inspector.addEventListener('dragover', (ev) => {
  if (!['promptInput', 'projRequest'].includes(ev.target.id)) return;
  if (![...(ev.dataTransfer?.types || [])].includes('Files')) return;
  ev.preventDefault();
  ev.target.classList.add('drop-active');
});
inspector.addEventListener('dragleave', (ev) => {
  if (['promptInput', 'projRequest'].includes(ev.target.id)) ev.target.classList.remove('drop-active');
});
inspector.addEventListener('drop', async (ev) => {
  const id = ev.target.id;
  if (id !== 'promptInput' && id !== 'projRequest') return;
  ev.target.classList.remove('drop-active');
  const files = [...(ev.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  ev.preventDefault();
  const list = id === 'projRequest' ? proj.images : (state.images[state.selected] ||= []);
  if (await addImageFiles(list, files, toast)) {
    toast(`참고 이미지 ${files.length}장을 첨부했습니다`);
    renderInspector();
  }
});

document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
    ev.preventDefault();
    if (state.selected && ['html', 'css', 'js'].includes(state.tab)) saveFile(state.selected, state.tab);
    else if (state.selected && state.tab === 'prompt') saveFile(state.selected, 'prompt');
  }
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (!typing && state.selected && (ev.key === 'Delete' || ev.key === 'Backspace')) {
    ev.preventDefault();
    deleteRegion(state.selected);
  }
  // Esc: 여러 개 선택 → 선택 → 한 레벨 위로 순서로 해제
  if (!typing && ev.key === 'Escape') {
    if (state.multi.size) {
      state.multi.clear();
      renderAll();
    } else if (state.selected) select(null);
    else if (state.path.length) goTo(state.path.length - 1);
  }
});

async function saveFile(id, key) {
  const value = draft(id, key);
  try {
    await api('PUT', `/api/regions/${id}`, { [key]: value });
    state.files[id][key] = value;
    if (state.drafts[id]) delete state.drafts[id][key];
    if (key !== 'prompt') await loadRegion(id, true);
    toast('저장했습니다');
    reloadPreview();
    renderAll();
  } catch (e) {
    toast(e.message, true);
  }
}

// 분할·합치기는 서버가 레이아웃과 파일을 함께 바꾸므로, 결과 레이아웃을 받아 화면을 새로 그린다
async function layoutOp(method, url, body, okMsg) {
  try {
    clearTimeout(saveTimer);
    await api('PUT', '/api/layout', state.layout);
    const res = await api(method, url, body);
    state.layout = res.layout;
    state.files = {};
    state.drafts = {};
    state.history = {};
    await Promise.all([...allRegions().map((r) => loadRegion(r.id)), refreshSessions()]);
    state.multi.clear();
    state.path = res.focus ? ancestors(state.layout, res.focus) : [];
    state.selected = res.focus || null;
    toast(okMsg);
    reloadPreview();
    renderAll();
    fitCanvas();
  } catch (e) {
    toast(e.message, true);
  }
}

async function deleteRegion(id) {
  const { region: r, parent } = find(state.layout, id);
  const inner = isContainer(r) ? `\n안쪽 칸 ${flatten(r).length}개도 함께 지워져요.` : '';
  if (!(await confirmBox(`'${r.title || id}' 칸을 지울까요?${inner}\n잘못 지웠으면 ⋯ 더 보기의 ↩ 되돌리기로 다시 살릴 수 있어요.`, '지우기'))) return;
  parent.regions = parent.regions.filter((x) => x.id !== id);
  state.selected = null;
  saveLayout(true);
  renderAll();
}

// ───────────── 바이브 코딩 ─────────────
async function runGenerate(id) {
  const request = draft(id, 'prompt').trim();
  if (!request) return toast('구현할 내용을 프롬프트에 적어 주세요', true);
  // 영역 탭에서 직접 실행할 때는 기본으로 "검토 후 적용" (설정은 체크박스로)
  await generateRegion(id, request, '', { review: state.reviewMode, images: toPayloadImages(state.images[id]) });
}

async function runInspectGenerate(id) {
  const info = state.inspected;
  if (!info || info.region !== id) return;
  const req = ($('#inspectPrompt')?.value || '').trim();
  if (!req) return toast('선택한 요소를 어떻게 수정할지 적어 주세요', true);
  const fullReq = buildElementPrompt(info, req);
  await generateRegion(id, fullReq, '', { review: state.reviewMode, images: toPayloadImages(state.images[id]) });
}

function collectQuickStyles() {
  const styles = {};
  const color = $('#iqColor')?.value;
  const bg = $('#iqBg')?.value;
  const size = $('#iqSize')?.value;
  const radius = $('#iqRadius')?.value;
  const pad = ($('#iqPad')?.value || '').trim();
  if (color) styles.color = color;
  if (bg) styles['background-color'] = bg;
  if (size !== '' && Number(size) > 0) styles['font-size'] = `${Math.round(Number(size))}px`;
  if (radius !== '' && Number(radius) >= 0) styles['border-radius'] = `${Math.round(Number(radius))}px`;
  if (pad) styles.padding = pad;
  return styles;
}

async function applyInspectQuickStyle(id) {
  const info = state.inspected;
  if (!info || info.region !== id) return;
  const styles = collectQuickStyles();
  if (!Object.keys(styles).length) return toast('적용할 스타일 값이 없습니다', true);
  const curCss = draft(id, 'css');
  const nextCss = upsertElementStyleRule(curCss, info.selector, styles);
  try {
    await api('PUT', `/api/regions/${id}`, { css: nextCss });
    state.files[id].css = nextCss;
    if (state.drafts[id]) delete state.drafts[id].css;
    await loadRegion(id, true);
    toast(`${info.selector} 스타일을 style.css 에 반영했습니다`);
    reloadPreview();
    renderInspector();
  } catch (e) {
    toast(e.message, true);
  }
}

// 영역 하나를 AI 로 구현한다 (영역 프롬프트 탭과 프로젝트 계획 실행이 함께 씀). 결과: { ok, error, pending, runtimeError }
// opts.review: 저장하지 않고 검토 대기로 / opts.runtimeError: 실행 검사 오류로 다시 고치기 / opts.fromPending: 검토 중 결과를 바탕으로
async function generateRegion(id, request, projectRequest = '', opts = {}) {
  if (state.busy.has(id)) return { ok: false, error: '이미 구현 중입니다' };
  let result = { ok: false, error: '응답이 끝나지 않았습니다' };
  const r = region(id);
  // 칸 설명(기능 지도·다른 AI 가 읽음): 고치기 지시의 머리 줄('🔍 다듬기…', '공통: …')로 덮지 않는다.
  // 설명이 이미 있으면 두고, 없을 때만 요청의 첫 '내용 줄'로
  const firstLine = request.split('\n').map((x) => x.replace(/^[-•\s]+/, '').trim()).find((x) => x && !/^(🔍|🔧|공통\s*:|다듬기|\[(꼭|되도록|여유 있으면)\])/.test(x)) || '';
  if (!String(r.summary || '').trim() || opts.setSummary) r.summary = (firstLine || request.split('\n')[0]).slice(0, 100);
  clearTimeout(saveTimer);
  await api('PUT', '/api/layout', state.layout);

  state.busy.add(id);
  if (!opts.runtimeError) state.logs[id] = '';
  state.files[id].prompt = request; // 서버가 prompt.md 에 바로 저장함
  if (state.drafts[id]) delete state.drafts[id].prompt;
  // 🔭 만드는 중간 과정 보기: 이 칸을 쓰기 시작 (이미 내용이 있으면 고치기)
  liveRegionStart(id, { fix: hasCode(id) || Boolean(opts.runtimeError), why: opts.runtimeError ? '미리보기에서 오류가 나서 고치는 중이에요' : opts.why });
  let aborted = false;
  renderAll();
  const appendLog = (html) => {
    state.logs[id] = (state.logs[id] || '') + html;
    const log = state.selected === id && $('#genLog');
    if (log) {
      log.innerHTML = state.logs[id];
      log.scrollTop = log.scrollHeight;
    }
  };

  try {
    // 이미 내용이 있는 영역이면 지금 화면 상태를 재서 글로 함께 보낸다 (칸에 안 맞는 문제를 AI 가 알 수 있게)
    let measured = { text: '' };
    if (hasCode(id) && !opts.fromPending) {
      appendLog('<span class="muted">📏 지금 화면에서 칸 크기를 재는 중…</span>\n');
      measured = await measureRegion(id);
    }
    const res = await fetch(`/api/regions/${id}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request, projectRequest, sessionKey: opts.sessionKey || (state.selected === id && state.activeSessionKey) || `region:${id}`, review: Boolean(opts.review), runtimeError: opts.runtimeError || '', fromPending: Boolean(opts.fromPending), measured: measured.text, cell: measured.cell, images: opts.images || [] }),
      signal: (proj.wfAbortCtrl || chatStopCtrl)?.signal, // ⏹ 작업 중단·그만 만들기·그만 고치기를 누르면 만들던 칸의 요청도 끊는다 (서버가 AI 호출을 멈추고 저장하지 않음)
    });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        if (ev.type === 'delta') {
          appendLog(esc(ev.text));
          liveRegionDelta(id, ev.text);
        } else if (ev.type === 'retry') liveRegionRetry(id, ev);
        else if (ev.type === 'error') {
          appendLog(`\n<span class="err">✗ ${esc(ev.message)}</span>`);
          result = { ok: false, error: ev.message };
        } else if (ev.type === 'done') {
          // same: AI 가 코드를 그대로 돌려줌(주석·빈칸만 다름) — "고쳤어요"로 세지 않는다
          result = { ok: true, pending: Boolean(ev.pending), same: Boolean(ev.same) };
          liveRegionSaved(id);
          if (ev.memo?.length) {
            state.memoSuggest[id] = ev.memo;
            appendLog(`\n<div class="memo-suggest">📌 AI 가 결정 메모에 넣을 규칙을 제안했습니다:<ul>${ev.memo.map((m) => `<li>${esc(m)}</li>`).join('')}</ul><button class="btn tiny" data-add-memo="${esc(id)}">결정 메모에 추가</button></div>`);
            // 대화칸에도: 선생님이 정한 새 규칙이 다음 작업에서 잊히지 않게 (예전에는 숨은 기록에만 있었다)
            pushLiveActivity('ai', `📌 앞으로도 지킬 규칙으로 기억해 둘까요?\n${ev.memo.map((m) => `- ${m}`).join('\n')}`, {
              session: `region:${id}`,
              options: [{ action: 'add-memo', title: '기억해 두기', desc: '다음에 고칠 때도 이 규칙을 지켜요', lines: ev.memo }, { action: 'noop', title: '이번만', done: '👍 이번에만 그렇게 했어요' }],
            });
          }
          const tokens = ev.usage ? ` · 입력 ${ev.usage.input_tokens}${ev.usage.cache_read_input_tokens ? ` (+재사용 ${ev.usage.cache_read_input_tokens})` : ''} / 출력 ${ev.usage.output_tokens} 토큰` : '';
          const tries = ev.attempt > 1 ? ` · 자동 검사 후 ${ev.attempt}번째 시도에 통과` : '';
          if (ev.pending) {
            state.pending[id] = { files: ev.files, current: ev.current, updated: ev.updated };
            appendLog(`\n<span class="ok">✓ 생성 완료 — 아래에서 변경을 확인하고 적용하세요 (${ev.updated.join(', ') || '변경 없음'})${tokens}${tries}</span>`);
          } else {
            state.files[id] = ev.files;
            if (!ev.same) state.lastEditAt = Date.now(); // ✅ 점검 창: "이 결과 뒤에 고친 것이 있어요"
            if (state.drafts[id]) state.drafts[id] = {};
            await loadRegion(id, true);
            stampComponents(id);
            appendLog(`\n<span class="ok">✓ 저장됨: ${ev.updated.join(', ') || '변경 없음'}${tokens}${tries}</span>`);
            reloadPreview();
          }
        }
      }
    }
  } catch (e) {
    const msg = e.name === 'AbortError' ? '멈췄어요. 이 칸은 저장하지 않았습니다' : e.message;
    aborted = e.name === 'AbortError';
    appendLog(`\n<span class="err">✗ ${esc(msg)}</span>`);
    result = { ok: false, error: msg, ...(aborted ? { stopped: true } : {}) };
  } finally {
    state.busy.delete(id);
    refreshQuotaBadge();
    renderAll();
  }

  // 실행 검사: 숨은 미리보기에서 이 영역 스크립트가 오류를 내는지 보고, 나면 한 번 더 고치게 한다
  if (result.ok) {
    appendLog('\n🔎 미리보기 실행 검사 중…');
    const err = await runtimeCheck(id, result.pending);
    if (!err) {
      appendLog(' <span class="ok">통과</span>');
      if (state.pending[id]) state.pending[id].checked = 'ok';
      // 저장해 둔 동작 테스트가 있으면 이어서 실행 (검토 중이면 검토 중인 결과로)
      const tr = await runAllTests(result.pending ? id : null).catch(() => []);
      if (tr.length) {
        const summary = testSummary(tr);
        appendLog(`\n🧪 ${tr.every((t) => t.ok) ? `<span class="ok">${esc(summary)}</span>` : `<span class="err">${esc(summary)}</span>`}`);
        result.tests = summary;
        if (state.pending[id]) state.pending[id].tests = { ok: tr.every((t) => t.ok), summary };
      }
    } else if (!opts.runtimeError) {
      appendLog(` <span class="err">오류: ${esc(err)}</span>\n🔁 오류 내용을 알려 주고 자동으로 한 번 더 고칩니다…\n`);
      return generateRegion(id, request, projectRequest, { ...opts, runtimeError: err, fromPending: result.pending });
    } else {
      appendLog(` <span class="err">오류가 남아 있습니다: ${esc(err)}</span>`);
      result.runtimeError = err;
      if (state.pending[id]) state.pending[id].checked = err;
    }
    renderInspector();
  }
  liveRegionEnd(id, { ok: result.ok, error: result.error, same: result.same, aborted });
  return result;
}

// ───────────── 🔭 만드는 중간 과정 보기 (build-live-ui.js · 2026-12-16 주인 "만드는 과정이 너무 숨겨져 있는거 같아") ─────────────
// 만들기 흐름(runWfAutopilot·runTwoRoundVerify·guideBuild)은 아래 작은 함수만 부른다. 흐름 함수만 떼어 돌리는 시험(test/editor-stop.test.js)에서는
// 이 이름들이 아무 일도 하지 않는 함수가 되므로, 흐름 안에서는 돌려받는 값을 쓰지 않는다.
function liveRegionMeta(id) {
  const out = { title: region(id)?.title || id, screen: '', screenTitle: '' };
  for (const sc of state.layout ? getScreens(state.layout) : []) {
    if (flatten(sc).some((e) => e.region.id === id)) return { ...out, screen: sc.id, screenTitle: sc.title || '' };
  }
  return out;
}
function liveRegionStart(id, { fix = false, why = '' } = {}) {
  const note = why ? cleanSay(stripCodeTokens(String(why))).slice(0, 110) : '';
  buildLive.regionStart(id, { ...liveRegionMeta(id), fix, why: note && !/고치는 중이에요$/.test(note) ? `고칠 점: ${note}` : note });
}
function liveRegionDelta(id, text) { buildLive.regionDelta(id, text); }
function liveRegionRetry(id, ev) { buildLive.regionRetry(id, { attempt: ev.attempt, of: ev.of, problems: (ev.problems || []).map((p) => stripCodeTokens(String(p))) }); }
function liveRegionSaved(id) { buildLive.regionSaved(id); }
function liveRegionEnd(id, o) { buildLive.regionEnd(id, o); }
function liveNews(icon, text) { buildLive.news(icon, text); }
// 써 볼 순서를 만들었다 (순서 이름 속 칸 ID 는 칸 이름으로)
function liveTestsNews(tests) {
  const names = tests.map((t) => easyLine(String(t?.name || '')).trim()).filter(Boolean);
  liveNews('📝', `실제로 써 볼 순서 ${tests.length}가지를 만들었어요${names.length ? ` (${names.slice(0, 3).join(' / ').slice(0, 90)})` : ''}`);
}
// 길잡이로 만드는 동안(진행판이 떠 있는 동안)에는 미리보기 화면을 그대로 둔다 — 칸 상세 칸이 열리면 진행판 옆 미리보기가 좁아져 사라짐
function liveKeepsPreview() { return buildLive.active; }
// 계획 한 단계에서 진행판 카드의 "고칠 점" 한 줄: "- [꼭] 문제 → 고칠 것" 목록이면 문제만 (다듬기 검토), 아니면 요점
function liveStepWhy(s) {
  const text = String(s?.why || s?.summary || s?.prompt || '');
  const items = text.split('\n').filter((l) => /^\s*[-•]\s+/.test(l)).map((l) => l.replace(/^\s*[-•]\s+(\[[^\]]*\]\s*)?/, '').split(' → ')[0].trim()).filter(Boolean);
  return easyLine(items.length ? items.slice(0, 3).join(' · ') : stepGist(text));
}
// 칸 지도: 만들 칸 (ids 가 없으면 내용이 들어갈 칸 모두). built: 이미 만든 칸은 ✓ 로 (이어서 만들기)
function livePlan(ids = null, { built = false } = {}) {
  if (!state.layout) return;
  const screens = getScreens(state.layout);
  const entries = [];
  for (const sc of screens) {
    for (const e of flatten(sc)) {
      const r = e.region;
      if (isContainer(r) || (ids && !ids.includes(r.id))) continue;
      entries.push({ id: r.id, title: r.title || r.id, screen: sc.id, screenTitle: sc.title || '', built: built && hasCode(r.id) });
    }
  }
  buildLive.plan(entries, screens.length > 1 ? screens.map((sc) => ({ id: sc.id, title: sc.title || sc.id })) : []);
}
// 칸마다 할 일 한 줄 (지시 분배 결과 — 생각하는 동안 카드에 보임). 기능 목록(checklist)의 이름이 있으면 그것으로
function liveTasks(list = [], checklist = []) {
  const names = new Map();
  for (const f of checklist || []) {
    const n = f?.region && cleanSay(String(f.name || ''));
    if (n) names.set(f.region, [...(names.get(f.region) || []), n]);
  }
  const map = {};
  for (const d of list || []) {
    if (!d?.region) continue;
    // 코드 낱말(<nav>, data-go, app.navigate …)과 앞머리 '"칸 이름" 칸:' 은 빼고 사람이 읽을 한 줄만
    map[d.region] = (names.get(d.region) || []).slice(0, 4).join(' · ')
      || cleanSay(stripCodeTokens(stepGist(String(d.prompt || '')))).replace(/^["“][^"”]{1,40}["”]\s*칸\s*[:：]\s*/, '').slice(0, 120);
  }
  buildLive.tasks(map);
}
function liveParallel(n) { buildLive.setParallel(n); }
function liveLayoutNews() {
  if (!state.layout) return;
  const screens = getScreens(state.layout);
  const leaves = allRegions().filter((r) => !isContainer(r)).length;
  liveNews('📐', `${screens.length > 1 ? `화면 ${screens.length}개 · ` : ''}칸 ${leaves}개로 나눴어요${screens.length > 1 ? `: ${screens.map((sc) => sc.title || sc.id).slice(0, 4).join(' · ')}` : ''}`);
}
function liveBriefNews(brief) {
  const must = (brief?.mustHave || []).map((m) => m.what).filter(Boolean);
  if (must.length) liveNews('📋', `전문가 설계서: 꼭 갖출 것 ${must.length}가지 (${must.slice(0, 3).join(' / ').slice(0, 90)})`);
}
// 점검 결과 한 줄: 써 볼 순서 몇 가지 중 몇 가지 됐는지 · 고칠 곳
function liveVerifyNews(report, label) {
  if (!report) return;
  const c = countVerifyIssues(report);
  const tests = c.testsTotal ? `써 볼 순서 ${c.testsTotal}가지 중 ${c.testPass}가지가 잘 돼요` : '';
  // 눌러 보는 검사를 못 했으면 "고칠 곳이 없어요"라고만 하지 않는다 (글로 하는 검사에서 못 찾은 것일 뿐)
  const pressed = Boolean(report.browser);
  const fix = c.totalErrors ? `고칠 곳 ${c.totalErrors}군데` : pressed ? '고칠 곳이 없어요' : '글로 하는 검사에서는 고칠 곳을 못 찾았어요 (눌러 보는 검사는 못 했어요)';
  liveNews(c.totalErrors ? '🔎' : pressed ? '✅' : '🟡', `${label}: ${[tests, fix].filter(Boolean).join(' · ')}`);
}
function liveReviewNews(review, round) {
  if (!review) return;
  const issues = (review.issues || []).map((i) => i.problem).filter(Boolean);
  // 무엇을 보고 살폈는지도 (화면 그림 없이 코드만 본 때가 있다 — 웹 버전·무료 한도 모드)
  const saw = review.seeShots === 'none' ? ' · 화면 그림 없이 코드만 봄' : review.shots ? ` · 화면 그림 ${review.shots}장도 봄` : '';
  liveNews('🔍', `다듬기 ${round}번째 살펴보기${review.avg != null ? `: 점수 ${review.avg}/10` : ''}${issues.length ? ` · 고칠 곳 ${issues.length}곳 (${issues.slice(0, 2).join(' / ').slice(0, 80)})` : ' · 더 고칠 곳이 없어요'}${saw}`);
}
// 미리보기에서 그 칸 보여 주기 (🗺 기능 지도·진행판 칸 알약)
function showRegionInPreview(rid, sid) {
  setView('preview');
  if (sid && sid !== state.activeScreenId) $(`#previewScreenBar [data-preview-screen="${CSS.escape(sid)}"]`)?.click();
  setTimeout(() => preview.contentWindow?.postMessage({ type: 'highlight', region: rid }, '*'), 350);
}
// 만드는 동안 미리보기가 지금 만드는 칸의 화면을 따라간다 (사람이 누른 것으로 세지 않게 단추를 거치지 않음)
function switchPreviewScreen(sid) {
  if (!state.layout || sid === state.activeScreenId || !getScreens(state.layout).some((sc) => sc.id === sid)) return;
  state.activeScreenId = sid;
  state.layout.activeScreen = sid;
  state.path = [];
  state.multi.clear();
  renderScreenBar();
  renderList();
  renderCanvas();
  const link = $('#previewNewTab');
  if (link && !window.__WEB_STANDALONE__) link.href = `${PREVIEW_BASE}/preview?screen=${encodeURIComponent(sid)}`;
  preview.contentWindow?.postMessage({ type: 'switch-screen', screen: sid }, '*');
}

// 숨은 iframe 으로 미리보기를 열어 2.5초 동안 이 영역에서 난 스크립트 오류를 모은다
function runtimeCheck(id, candidate) {
  return new Promise((resolve) => {
    const frame = sandboxPreview(document.createElement('iframe'));
    frame.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none;z-index:-1;border:0';
    let error = '';
    const onMsg = (ev) => {
      if (ev.source === frame.contentWindow && ev.data?.type === 'preview-error' && [].concat(id).includes(ev.data.region) && !error) error = Array.isArray(id) ? `${ev.data.region}: ${ev.data.message}` : ev.data.message;
    };
    window.addEventListener('message', onMsg);
    const done = () => {
      window.removeEventListener('message', onMsg);
      frame.remove();
      resolve(error);
    };
    frame.addEventListener('load', () => setTimeout(done, 2500), { once: true });
    setTimeout(done, 10000); // 로드가 안 끝나도 멈추지 않게
    previewUrl(`/preview?check=1${candidate ? `&candidate=${encodeURIComponent(id)}` : ''}&t=${Date.now()}`).then((u) => {
      frame.src = u;
      document.body.append(frame);
    });
  });
}

// ───────────── 변경 검토 (AI 결과를 적용하기 전에 비교) ─────────────
// 줄 단위 비교 (LCS). 결과: [{ op: ' ' | '+' | '-', text }]
function lineDiff(a, b) {
  const x = a.split('\n');
  const y = b.split('\n');
  if (x.length * y.length > 4_000_000) return [...x.map((t) => ({ op: '-', text: t })), ...y.map((t) => ({ op: '+', text: t }))];
  const n = x.length;
  const m = y.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) out.push({ op: ' ', text: x[i++], j: j++ });
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ op: '-', text: x[i++] });
    else out.push({ op: '+', text: y[j++] });
  }
  while (i < n) out.push({ op: '-', text: x[i++] });
  while (j < m) out.push({ op: '+', text: y[j++] });
  return out;
}

// 바뀐 줄 주변 2줄만 보여 주고 나머지 같은 줄은 접는다
function diffHtml(a, b) {
  const d = lineDiff(a, b);
  const keep = d.map((l, k) => l.op !== ' ' || d.slice(Math.max(0, k - 2), k + 3).some((z) => z.op !== ' '));
  let out = '';
  let skipped = 0;
  d.forEach((l, k) => {
    if (!keep[k]) return skipped++;
    if (skipped) out += `<div class="d-skip">… 같은 줄 ${skipped}개 …</div>`;
    skipped = 0;
    out += `<div class="d-line d-${l.op === '+' ? 'add' : l.op === '-' ? 'del' : 'ctx'}"><span class="d-op">${l.op}</span>${esc(l.text) || ' '}</div>`;
  });
  if (skipped) out += `<div class="d-skip">… 같은 줄 ${skipped}개 …</div>`;
  const added = d.filter((l) => l.op === '+').length;
  const removed = d.filter((l) => l.op === '-').length;
  return { html: out || '<div class="d-skip">변경 없음</div>', added, removed };
}

function reviewHtml(id) {
  const p = state.pending[id];
  const names = { html: 'view.html', css: 'style.css', js: 'script.js' };
  const parts = ['html', 'css', 'js']
    .filter((k) => p.files[k] !== p.current[k])
    .map((k) => {
      const d = diffHtml(p.current[k] || '', p.files[k] || '');
      return `<details class="diff" open><summary><b>${names[k]}</b> <span class="d-add-c">+${d.added}</span> <span class="d-del-c">−${d.removed}</span></summary><div class="d-body">${d.html}</div></details>`;
    })
    .join('');
  const check = p.checked === 'ok' ? '<span class="ok">실행 검사 통과</span>' : p.checked ? `<span class="err">실행 검사 오류: ${esc(p.checked)}</span>` : '<span class="muted">실행 검사 중…</span>';
  const tests = p.tests ? ` · ${p.tests.ok ? `<span class="ok">🧪 ${esc(p.tests.summary)}</span>` : `<span class="err">🧪 ${esc(p.tests.summary)}</span>`}` : '';
  return `<div class="review">
      <div class="review-head"><b>🔍 변경 검토</b> <span class="muted">아직 저장되지 않았습니다</span> · ${check}${tests}</div>
      ${parts || '<p class="muted">바뀐 파일이 없습니다.</p>'}
      <div class="actions">
        <button class="btn primary" id="btnApplyPending">✅ 적용</button>
        <button class="btn ghost" id="btnPreviewPending" title="저장하지 않고 이 결과로 미리보기">👁 결과 미리보기</button>
        <button class="btn ghost danger" id="btnDiscardPending">✖ 버리기</button>
      </div>
    </div>`;
}

async function applyPending(id) {
  try {
    const { files } = await api('POST', `/api/regions/${id}/pending/apply`);
    state.files[id] = files;
    delete state.pending[id];
    stampComponents(id);
    await loadRegion(id, true);
    toast('적용했습니다 (이전 버전은 "기록" 탭에)');
    reloadPreview();
    renderAll();
  } catch (e) {
    toast(e.message, true);
  }
}

async function discardPending(id) {
  await api('POST', `/api/regions/${id}/pending/discard`).catch(() => {});
  delete state.pending[id];
  toast('변경을 버렸습니다');
  reloadPreview();
  renderAll();
}

async function copyPrompt(id) {
  try {
    const { text } = await api('POST', `/api/regions/${id}/prompt`, { request: draft(id, 'prompt') });
    await navigator.clipboard.writeText(text);
    toast('전체 프롬프트를 복사했습니다');
  } catch (e) {
    toast(e.message, true);
  }
}

// ───────────── 미리보기 ─────────────
const preview = $('#preview');
let previewTimer;
function reloadPreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    $('#previewError').textContent = '';
    const v = $('#stage').dataset.view;
    if (v === 'split' || v === 'preview') {
      const sid = state.activeScreenId ? `&screen=${encodeURIComponent(state.activeScreenId)}` : '';
      const url = await previewUrl(`/preview?t=${Date.now()}${sid}`, true);
      preview.src = url;
      const link = $('#previewNewTab');
      if (link) link.href = window.__WEB_STANDALONE__ ? await window.__resolvePreviewUrl(`/preview?t=${Date.now()}${sid}`, { tab: true }) : `${PREVIEW_BASE}/preview${state.activeScreenId ? `?screen=${encodeURIComponent(state.activeScreenId)}` : ''}`;
    }
  }, 150);
}
function setInspectMode(on) {
  state.inspectOn = Boolean(on);
  $('#btnInspect')?.classList.toggle('active-toggle', state.inspectOn);
  $('#btnInspect')?.classList.toggle('on', state.inspectOn);
  preview.contentWindow?.postMessage({ type: 'toggle-inspect', on: state.inspectOn }, '*');
}
$('#btnInspect')?.addEventListener('click', () => {
  const v = $('#stage').dataset.view;
  if (v === 'design' || v === 'prompt') setView('split');
  setInspectMode(!state.inspectOn);
  if (state.inspectOn) toast('미리보기에서 수정할 요소를 클릭하세요 (Esc 종료)');
});
preview.addEventListener('load', () => {
  previewLoaded = true;
  // 스크립트가 그린 뒤의 실제 모양을 뼈대로 읽어 둔다 (코드만으로 모양을 알 수 없는 가져온 앱용)
  // 미리보기에 실제로 그려진 영역 모양을 읽어 뼈대 보기에 쓴다 (미리보기는 다른 출처라 ide-run 통로로 받아 온다)
  setTimeout(async () => {
    const live = await runInFrame(preview, (d) => Object.fromEntries([...d.querySelectorAll('section[data-region]')].map((el) => [el.dataset.region, el.innerHTML.length > 200000 ? '' : el.innerHTML])), {}, {}, 5000).catch(() => null);
    if (live && captureLive(live) && skelView() === 'skel') { renderCanvas(); renderScreenBar(); }
  }, 900);
  preview.contentWindow?.postMessage({ type: 'toggle-regions', on: $('#showBounds').checked }, '*');
  if (state.activeScreenId) preview.contentWindow?.postMessage({ type: 'switch-screen', screen: state.activeScreenId }, '*');
  if (state.inspectOn) preview.contentWindow?.postMessage({ type: 'toggle-inspect', on: true }, '*');
});
$('#showBounds').addEventListener('change', (ev) => {
  preview.contentWindow?.postMessage({ type: 'toggle-regions', on: ev.target.checked }, '*');
});
// 내보낼 파일 이름을 기억하는 자리: 앱(프로젝트)마다 따로
const exportNameKey = () => `ide-export-filename:${$('#projectSel')?.value || state.layout?.name || ''}`;
// 지난 시간: 60초가 넘으면 "5분 56초" 로 (예전 "356초 지났어요"는 몇 분인지 셈해야 했다)
const elapsedWords = (sec) => (sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`);
// 찍은 곳을 쉬운 말로: 글이 있으면 그 글, 없으면 종류 이름 (단추·입력칸·그림·표 …)
const TAG_WORDS = { button: '단추', input: '입력칸', textarea: '글 칸', select: '고르기 칸', img: '그림', canvas: '그래프', svg: '그림', table: '표', tr: '표 줄', td: '표 칸', th: '표 머리', a: '링크', label: '이름표', h1: '제목', h2: '제목', h3: '제목', h4: '제목', p: '글', li: '목록 줄', ul: '목록', ol: '목록' };
function pickedWords(info) {
  const t = String(info?.text || '').trim();
  if (t) return `「${t.length > 24 ? `${t.slice(0, 23)}…` : t}」`;
  return TAG_WORDS[info?.tag] || '부분';
}
window.addEventListener('message', async (ev) => {
  if (ev.data?.type === 'preview-error') {
    const where = ev.data.region ? `[${region(ev.data.region)?.title || ev.data.region}] ` : '';
    $('#previewError').textContent = `⚠ ${where}${ev.data.message}`;
    clientLog('preview-error', { region: ev.data.region, message: ev.data.message, line: ev.data.line });
  } else if (ev.data?.type === 'inspect-pick' && ev.data.info?.region) {
    state.inspected = ev.data.info;
    setInspectMode(false);
    const info = ev.data.info;
    if (!document.body.classList.contains('pro-mode')) {
      renderPreviewTarget();
      select(info.region);
      $('#previewPromptInput')?.focus();
      // 선생님에게는 코드 선택자(small:nth-of-type(2)) 대신 칸 이름과 찍은 곳의 글을, 없는 "📋 에이전트용 복사" 단추 안내는 빼고 (2026-12-15 앱 5개 시뮬)
      pushLiveActivity('info', `🎯 찍은 곳: "${region(info.region)?.title || info.region}" 칸의 ${pickedWords(info)}`);
      toast(`🎯 ${josa(pickedWords(info), '을/를')} 골랐어요 — 아래 입력칸에 어떻게 바꿀지 적어 주세요`);
    } else {
      await select(info.region, 'prompt');
      setTimeout(() => $('#inspectPrompt')?.focus(), 50);
      toast(`🎯 ${info.selector} 선택됨 — 바로 수정 요청하거나 스타일을 조정하세요`);
    }
  } else if (ev.data?.type === 'inspect-miss') {
    // 칸 밖의 것(앱 공통 단추 🔒·💾 등)을 찍음: 눌리지 않게 막았고(lib/build.js), 찍을 수 있는 곳을 알려 준다. 찍기는 계속
    const what = String(ev.data.text || '').trim();
    toast(ev.data.button
      ? `🎯 ${what ? `"${what}" 단추는` : '이 단추는'} 찍어서 고를 수 없어요. 바꾸려면 아래에 말로 적어 주세요`
      : '🎯 여기는 찍을 수 없어요. 칸 안의 글·단추를 눌러 주세요', true);
  } else if (ev.data?.type === 'inspect-cancel') {
    setInspectMode(false);
  } else if (ev.data?.type === 'screen-changed' && ev.source === preview.contentWindow && typeof ev.data.screen === 'string') {
    // 앱 안 단추로 화면을 옮겼으면 미리보기 위 "화면:" 단추와 편집 중인 화면도 따라간다 (다시 불러오지는 않음)
    const sid = ev.data.screen;
    if (!state.layout || sid === state.activeScreenId || !getScreens(state.layout).some((sc) => sc.id === sid)) return;
    noteManualScreen(); // 앱 안 탭을 눌러 옮긴 것 (만드는 동안 화면 따라가기를 잠시 멈춤)
    state.activeScreenId = sid;
    state.layout.activeScreen = sid;
    state.path = [];
    state.multi.clear();
    renderScreenBar();
    renderList();
    renderCanvas();
    const link = $('#previewNewTab');
    if (link && !window.__WEB_STANDALONE__) link.href = `${PREVIEW_BASE}/preview?screen=${encodeURIComponent(sid)}`;
  }
});
$('#btnReload').addEventListener('click', () => reloadPreview());

$('#viewSeg').addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  setView(b.dataset.view);
});
function setView(view) {
  const v = ['prompt', 'design', 'split', 'preview'].includes(view) ? view : 'prompt';
  $('#stage').dataset.view = v;
  const ws = $('#workspace');
  if (ws) ws.dataset.mode = v;
  document.querySelectorAll('#viewSeg button').forEach((x) => x.classList.toggle('on', x.dataset.view === v));
  try { localStorage.setItem('ide-view', v); } catch {}
  placeChat(v);
  reloadPreview();
  if (v === 'design') fitCanvas();
}

// AI 대화창은 하나: 📐 레이아웃에서는 캔버스 오른쪽으로, 👁 미리보기에서는 원래 자리로 옮긴다 (기록·입력이 그대로 이어짐)
function placeChat(view) {
  const panel = $('#previewLivePanel');
  const bar = $('#previewPromptBar');
  const dock = $('#designChat');
  if (!panel || !bar || !dock) return;
  const inp = $('#previewPromptInput');
  if (view === 'design') {
    if (panel.parentElement !== dock) {
      dock.replaceChildren();
      const hint = document.createElement('p');
      hint.className = 'pl-hint';
      hint.textContent = '💬 만들 앱을 한 줄로 적으면 AI 가 화면·칸 배치(컴퓨터·태블릿·휴대폰)를 잡아 줍니다. 배치를 말로 고쳐도 됩니다.';
      dock.append(hint, panel, bar);
    }
  } else if (panel.parentElement === dock) {
    $('.preview-main')?.append(panel);
    $('#previewWrap')?.append(bar);
    dock.replaceChildren();
  }
  syncChatHint();
  scrollChatEnd();
}
// 입력칸 안내 글: 보내기 방식을 "질문만"·"바로 수정"으로 눌러 두었으면 그것부터 알려 주고, 아니면 보는 화면에 맞는 예시
function syncChatHint() {
  const inp = $('#previewPromptInput');
  if (!inp) return;
  if (previewPromptMode !== 'auto') { inp.placeholder = chatHint(previewPromptMode); return; }
  if ($('#previewLivePanel')?.parentElement === $('#designChat')) inp.placeholder = chatHint(!needsAutoLayout() ? 'layoutFix' : 'layoutNew');
  else inp.placeholder = chatHint('preview');
}
// 대화 기록은 가장 아래(최근 말)부터 보이게. 대화칸을 다른 자리로 옮기면 굴린 자리가 맨 위로 돌아가서,
// 📐 배치 보기에서 새로 고치면 옛 대화부터 보였다 (2026-12-22 진짜 AI 검증). 옮긴 뒤·그린 뒤에 한 번 더 맞춘다.
function scrollChatEnd() {
  const box = $('#plLiveLog');
  if (!box) return;
  box.scrollTop = box.scrollHeight;
  requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}

// 대화 입력칸 안내 글. 좁은 화면·손가락 화면은 짧게 — 휴대폰에는 Shift 가 없고, 긴 안내는 칸을 넘쳐 잘렸다 (2026-12-15 MCP 전체 검사)
const CHAT_HINTS = {
  preview: ['💬 질문하거나 수정할 내용을 적고 Enter · 줄 바꿈은 Shift+Enter (예: 이 화면은 어떻게 동작해? / 버튼 파란색으로 바꿔줘)', '💬 질문하거나 고칠 내용을 적어 주세요'],
  layoutFix: ['💬 배치를 말로 고치기 (예: 기록 칸을 오른쪽으로, 휴대폰에서 연결 버튼을 맨 위로)', '💬 배치를 말로 고치기 (예: 기록 칸을 위로)'],
  layoutNew: ['💬 만들 앱을 적어 주세요 (예: 블루투스로 온도 센서를 읽는 실험 앱)', '💬 만들 앱을 한 줄로 적어 주세요'],
  question: ['💬 지금은 "질문만" 이에요 — 물어보면 답만 하고 앱은 바꾸지 않아요 (고치려면 보내기 방식을 "자동"으로)', '💬 질문만 해요 (앱은 안 바꿔요)'],
  edit: ['✨ 지금은 "바로 수정" 이에요 — 적은 대로 곧바로 고쳐요 (물어보려면 보내기 방식을 "자동"으로)', '✨ 적은 대로 바로 고쳐요'],
};
function chatHint(kind) {
  const small = window.matchMedia?.('(max-width: 760px), (pointer: coarse)')?.matches;
  return CHAT_HINTS[kind][small ? 1 : 0];
}

// 아직 AI 가 배치를 잡은 적 없는 빈 프로젝트인지: 코드가 없고, 칸이 없거나 AI 배치(③)를 아직 안 했을 때.
// 배치를 잡은 뒤의 말("연결 칸을 위로")은 새 앱이 아니라 그 배치를 고치는 말로 대화에 보낸다
function needsAutoLayout() {
  if (hasAnyCode()) return false;
  return !allRegions().some((r) => !isContainer(r)) || (proj.wf?.step || 1) < 3;
}

// 영역 코드가 하나라도 있는지 (없으면 아직 앱을 안 만든 빈 프로젝트)
function hasAnyCode() {
  return allRegions().some((r) => !isContainer(r) && hasCode(r.id));
}
$('#btnCollapseLayout')?.addEventListener('click', () => setView('prompt'));
$('#toolsMenu')?.addEventListener('click', (ev) => {
  if (ev.target.closest('.tools-pop button')) $('#toolsMenu').open = false;
});
document.addEventListener('click', (ev) => {
  const m = $('#toolsMenu');
  if (m?.open && !m.contains(ev.target)) m.open = false;
});

// ───────────── 상단 바 ─────────────
// 열·행·간격은 지금 보고 있는 레벨(앱 또는 안쪽 레이아웃)의 그리드에 적용된다
function renderTopbar() {
  const { grid } = cur();
  $('#appName').value = state.layout.name;
  $('#gridCols').value = grid.cols;
  $('#gridRows').value = grid.rows;
  $('#gridGap').value = grid.gap ?? 8;
  $('#gridFill').checked = bpActive() ? Boolean(cur().grid.fill) : state.layout.grid.fill;
  $('#gridFill').parentElement.hidden = !atRoot();
  const denseBtn = $('#btnDenseGrid');
  if (denseBtn) {
    const isDense = grid.cols >= 24;
    denseBtn.textContent = isDense ? '▦ 24×24 사용 중 (12×12로)' : '▦ 24×24 촘촘하게';
    denseBtn.classList.toggle('primary', isDense);
    denseBtn.classList.toggle('ghost', !isDense);
  }
  const flow = state.layout.mode === 'flow';
  $('#flowBadge').hidden = !flow;
  $('#gridCtrl').hidden = flow && atRoot();
}

$('#appName').addEventListener('input', (ev) => {
  state.layout.name = ev.target.value;
  saveLayout();
  syncProjectLabel();
});

for (const [sel, key] of [['#gridCols', 'cols'], ['#gridRows', 'rows'], ['#gridGap', 'gap']]) {
  $(sel).addEventListener('change', (ev) => {
    const v = Math.max(key === 'gap' ? 0 : 1, Number(ev.target.value) || 0);
    const c = cur();
    const next = { ...c.grid, [key]: v };
    const outside = c.regions.filter((r) => r.x + r.w > next.cols || r.y + r.h > next.rows);
    if (outside.length) {
      toast(`화면 밖으로 나가는 칸이 있어요: ${outside.map((r) => r.title || r.id).join(', ')}`, true);
      return renderTopbar();
    }
    c.grid = next;
    saveLayout();
    renderAll();
    fitCanvas();
  });
}
$('#gridFill').addEventListener('change', (ev) => {
  if (bpActive()) cur().grid.fill = ev.target.checked;
  else state.layout.grid.fill = ev.target.checked;
  saveLayout();
  fitCanvas();
});


// ───────────── 접근성·성능 점검 ─────────────
// 숨은 미리보기(같은 출처라 문서를 직접 읽을 수 있음)를 열어 규칙별로 검사한다
function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const parseColor = (c) => {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { rgb: [r, g, b], a };
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// 숨은 미리보기 안에서 실행된다 (runInFrame): 바깥 변수를 쓰지 말 것
function measureRegionInFrame(d, w, args) {
  const s = d?.querySelector(`section[data-region="${CSS.escape(args.id)}"]`);
  if (!s) return null;
  const px = (n) => `${Math.round(n)}px`;
  const sel = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.classList.length ? `.${[...el.classList].slice(0, 2).join('.')}` : '');
  let cell = null;
  const lines = [`- 미리보기 화면 너비 ${args.W}px (${args.title})`];
  if (w.getComputedStyle(s).display === 'contents') {
    lines.push('- 이 영역은 칸 없이 문서 흐름으로 표시됩니다');
  } else {
    const r = s.getBoundingClientRect();
    if (!r.width && !r.height) {
      lines.push('- 이 영역은 미리보기에서 숨어 있어(다른 화면·접힌 칸) 크기를 재지 못했습니다');
      return { lines, cell: null };
    }
    cell = { w: Math.round(r.width), h: Math.round(r.height) };
    lines.push(`- 칸 크기: ${px(r.width)} × ${px(r.height)}`);
    const overY = s.scrollHeight - s.clientHeight;
    const overX = s.scrollWidth - s.clientWidth;
    lines.push(`- 내용 크기: ${px(s.scrollWidth)} × ${px(s.scrollHeight)}${overY > 8 ? ` → 세로로 ${px(overY)} 넘쳐 칸 안에서 스크롤됨` : ''}${overX > 8 ? ` → 가로로 ${px(overX)} 넘침` : ''}${overY <= 8 && overX <= 8 ? ' (칸 안에 맞음)' : ''}`);
    const outside = [];
    const pinned = [];
    for (const el of s.querySelectorAll('*')) {
      if (el.closest('dialog')) continue;
      const cs = w.getComputedStyle(el);
      if ((cs.position === 'sticky' || cs.position === 'fixed') && pinned.length < 3) pinned.push(`${sel(el)} (position:${cs.position}${cs.position === 'sticky' ? `; top:${cs.top}` : ''})`);
      const e = el.getBoundingClientRect();
      if (e.width && outside.length < 3 && (e.right > r.right + 4 || e.left < r.left - 4)) outside.push(`${sel(el)} 너비 ${px(e.width)}`);
    }
    if (pinned.length) lines.push(`- 칸 안의 sticky/fixed 요소: ${pinned.join(', ')}`);
    if (outside.length) lines.push(`- 칸 가로 밖으로 나간 요소: ${outside.join(', ')}`);
    const first = s.firstElementChild;
    if (first) {
      // 제목의 기본 margin 같은 자기 바깥 여백은 빼고 본다
      const gap = first.getBoundingClientRect().top - (r.top + parseFloat(w.getComputedStyle(s).paddingTop)) - Math.max(0, parseFloat(w.getComputedStyle(first).marginTop) || 0);
      if (gap > 12) lines.push(`- 첫 요소(${sel(first)})가 칸 위에서 ${px(gap)} 떨어져 있음`);
    }
    const hidden = [...s.children].filter((c) => c.checkVisibility && !c.checkVisibility()).length;
    if (hidden) lines.push(`- 지금 숨겨진 최상위 요소 ${hidden}개`);
  }
  return { lines, cell };
}

// AI 에게 보낼 "지금 화면에서 잰 이 영역" (그림 대신 글: 몇십 토큰)
// 숨은 미리보기를 열어 칸 크기·내용 크기·넘침·sticky/fixed·칸 밖으로 나간 요소·실행 오류를 잰다
async function measureRegion(id) {
  const frame = sandboxPreview(document.createElement('iframe'));
  const W = DEVICES[state.device]?.frame || 1280;
  frame.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:900px;opacity:0;pointer-events:none;z-index:-1;border:0`;
  const errors = [];
  const onMsg = (ev) => {
    if (ev.source === frame.contentWindow && ev.data?.type === 'preview-error' && ev.data.region === id) errors.push(ev.data.message);
  };
  window.addEventListener('message', onMsg);
  try {
    await Promise.race([
      new Promise(async (r) => {
        frame.addEventListener('load', r, { once: true });
        frame.src = await previewUrl(`/preview?check=1&t=${Date.now()}`);
        document.body.append(frame);
      }),
      new Promise((r) => setTimeout(r, 8000)),
    ]);
    await new Promise((r) => setTimeout(r, 800));
    // 다른 화면(탭)에 있는 영역은 숨어 있어 0×0 으로 재진다 → 그 화면으로 먼저 옮긴다
    const sid = getScreens(state.layout).find((sc) => flatten(sc).some((e) => e.region.id === id))?.id;
    if (sid) {
      const moved = await runInFrame(frame, (d, w, a) => {
        const s = d.querySelector(`section[data-region="${CSS.escape(a.id)}"]`);
        if (!s) return false;
        const r = s.getBoundingClientRect();
        if (r.width || r.height) return false;
        try { if (w.__ideApp?.navigate) { w.__ideApp.navigate(a.sid, { silentHash: true }); return true; } } catch {}
        return false;
      }, { id, sid }).catch(() => false);
      if (moved) await new Promise((res) => setTimeout(res, 300));
    }
    const measured = await runInFrame(frame, measureRegionInFrame, { id, W, title: DEVICES[state.device]?.title || '데스크톱' });
    if (!measured) return { text: '' };
    const { lines, cell } = measured;
    if (errors.length) lines.push(`- 실행 오류: ${errors.slice(0, 2).join(' / ')}`);
    return { text: lines.join('\n'), cell };
  } catch {
    return { text: '' };
  } finally {
    window.removeEventListener('message', onMsg);
    frame.remove();
  }
}

async function qualityCheck() {
  const frame = sandboxPreview(document.createElement('iframe'));
  frame.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:900px;opacity:0;pointer-events:none;z-index:-1;border:0';
  const started = performance.now();
  await new Promise(async (r) => {
    frame.addEventListener('load', r, { once: true });
    frame.src = await previewUrl(`/preview?check=1&t=${Date.now()}`);
    document.body.append(frame);
  });
  const loadMs = Math.round(performance.now() - started);
  await new Promise((r) => setTimeout(r, 1200)); // 앱 스크립트가 화면을 그릴 시간
  try {
    const q = await runInFrame(frame, qualityCheckInFrame, {}, { luminance, parseColor, contrast }, 20000);
    if (!q.perf.loadMs) q.perf.loadMs = loadMs;
    q.perf.regionJs = allRegions().map((r) => ({ id: r.id, bytes: (state.files[r.id]?.js || '').length })).filter((x) => x.bytes).sort((a, b) => b.bytes - a.bytes).slice(0, 5);
    return q;
  } finally {
    frame.remove();
  }
}

// 숨은 미리보기 안에서 실행된다 (runInFrame): luminance·parseColor·contrast 외의 바깥 변수를 쓰지 말 것
function qualityCheckInFrame(d, w) {
  const issues = [];
  const where = (el) => el.closest?.('section[data-region]')?.dataset.region || '';
  const snip = (el) => el.outerHTML.replace(/\s+/g, ' ').slice(0, 140);
  const add = (level, rule, el, extra = '') => issues.push({ level, rule, region: el ? where(el) : '', snippet: el ? snip(el) : '', extra });
  const nameOf = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join(' ') || el.value || '').trim();

  if (!d.documentElement.lang) add('error', '문서 언어(lang) 없음', null, '<html lang="ko"> 를 넣으면 화면 낭독기가 한국어로 읽습니다');
  for (const img of d.querySelectorAll('img:not([alt])')) add('error', '이미지 대체 텍스트(alt) 없음', img);
  for (const el of d.querySelectorAll('input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]), select, textarea')) {
    if (el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title')) continue;
    add(el.placeholder ? 'warn' : 'error', el.placeholder ? '입력칸 이름표 없음 (placeholder 만 있음)' : '입력칸 이름표 없음', el);
  }
  for (const el of d.querySelectorAll('button, [role=button], a[href]')) {
    if (!nameOf(el)) add('error', el.tagName === 'A' ? '이름 없는 링크' : '이름 없는 버튼', el);
  }
  const ids = new Map();
  for (const el of d.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) add('error', '중복된 id', d.getElementById(id), `#${id} 가 ${n}개`);
  let prev = 0;
  for (const h of d.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const lv = Number(h.tagName[1]);
    if (prev && lv > prev + 1) add('warn', '제목 단계 건너뜀', h, `h${prev} 다음에 h${lv}`);
    prev = lv;
  }
  // 글자 대비 (보이는 글자만, 같은 색 조합은 한 번만)
  const seen = new Set();
  let checked = 0;
  for (const el of d.body.querySelectorAll('*')) {
    if (checked > 2000) break;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) continue;
    checked++;
    const cs = w.getComputedStyle(el);
    const fg = parseColor(cs.color);
    let bg = null;
    for (let p = el; p && p.nodeType === 1; p = p.parentElement) {
      const c = parseColor(w.getComputedStyle(p).backgroundColor);
      if (c && c.a > 0.5) {
        bg = c;
        break;
      }
      if (w.getComputedStyle(p).backgroundImage !== 'none') break; // 배경 그림 위 글자는 판단하지 않는다
    }
    if (!fg || !bg) continue;
    const ratio = contrast(fg.rgb, bg.rgb);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    const key = `${cs.color}|${bg.rgb}|${large}`;
    if (ratio < need && !seen.has(key)) {
      seen.add(key);
      add('warn', '글자 대비 부족', el, `${ratio.toFixed(2)} : 1 (기준 ${need} : 1) — ${cs.color} / rgb(${bg.rgb.join(', ')})`);
    }
  }

  // 칸(프레임) 맞춤: 그리드 칸에 놓인 영역의 내용이 칸보다 크거나, 칸 안에 sticky/fixed 요소가 남아 위치가 어긋나는지
  for (const s of d.querySelectorAll('#app section[data-region]')) {
    if (w.getComputedStyle(s).display === 'contents') continue;
    const id = s.dataset.region;
    const over = s.scrollHeight - s.clientHeight;
    if (over > 8) {
      issues.push({ level: 'warn', rule: '영역 내용이 칸보다 큼', region: id, snippet: '', extra: `내용 ${s.scrollHeight}px > 칸 ${s.clientHeight}px — 칸을 키우거나 내용을 줄이세요 (지금은 칸 안에서 스크롤됨)` });
    }
    if (s.scrollWidth - s.clientWidth > 8) {
      issues.push({ level: 'warn', rule: '영역 내용이 칸보다 넓음', region: id, snippet: '', extra: `내용 ${s.scrollWidth}px > 칸 ${s.clientWidth}px` });
    }
    for (const el of s.querySelectorAll('*')) {
      const pos = w.getComputedStyle(el).position;
      if (pos === 'sticky' || pos === 'fixed') {
        if (el.closest('dialog')) continue;
        add('warn', '칸 안의 sticky/fixed 위치', el, `position:${pos}${pos === 'sticky' ? ` top:${w.getComputedStyle(el).top}` : ''} — 원래 한 페이지용 규칙이면 칸 안에서 위치가 어긋납니다`);
        break;
      }
    }
    // 첫 요소가 칸 위쪽(안쪽 여백 제외)에서 떨어져 있으면 위치가 어긋난 것 (sticky top, 바깥 margin 등)
    const sr = s.getBoundingClientRect();
    const scs = w.getComputedStyle(s);
    const first = s.firstElementChild;
    if (first && w.getComputedStyle(first).position !== 'absolute') {
      const gap = first.getBoundingClientRect().top - (sr.top + parseFloat(scs.paddingTop) + parseFloat(scs.borderTopWidth));
      if (gap > 12) add('warn', '영역 내용이 칸 위쪽에서 떨어져 있음', first, `칸 위에서 ${Math.round(gap)}px 아래에 놓임 — 전역 CSS 의 top·margin 이 남아 있는지 확인`);
    }
  }

  // 성능
  const res = w.performance.getEntriesByType('resource').map((e) => ({ name: e.name, bytes: e.encodedBodySize || e.transferSize || 0, ms: Math.round(e.duration) }));
  const htmlBytes = new Blob([d.documentElement.outerHTML]).size;
  const nav = w.performance.getEntriesByType('navigation')[0];
  const perf = {
    loadMs: nav ? Math.round(nav.loadEventEnd || nav.duration) : 0,
    htmlBytes,
    resources: res.length,
    resourceBytes: res.reduce((s, r) => s + r.bytes, 0),
    heaviest: res.sort((a, b) => b.bytes - a.bytes).slice(0, 5),
    domNodes: d.getElementsByTagName('*').length,
  };
  if (perf.domNodes > 3000) issues.push({ level: 'warn', rule: '요소가 너무 많음', region: '', snippet: '', extra: `DOM 요소 ${perf.domNodes}개 (1500개 이하 권장)` });
  if (htmlBytes + perf.resourceBytes > 3 * 1024 * 1024) issues.push({ level: 'warn', rule: '페이지가 무거움', region: '', snippet: '', extra: `${((htmlBytes + perf.resourceBytes) / 1048576).toFixed(1)}MB` });
  return { issues, perf, contrastChecked: checked };
}


$('#btnQuality').addEventListener('click', async () => {
  const pending = dialog('♿ 접근성·성능 점검', `<div id="qBody"><p class="muted">미리보기를 열어 점검하는 중…</p></div>`, '닫기');
  $('#dlg').classList.add('wide');
  try {
    const q = await qualityCheck();
    clientLog('quality-check', { errors: q.issues.filter((i) => i.level === 'error').length, warns: q.issues.filter((i) => i.level === 'warn').length });
    const groups = {};
    for (const i of q.issues) (groups[i.rule] ||= []).push(i);
    const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`);
    $('#qBody').innerHTML = `
      <div class="usage-total">
        <div><b class="${q.issues.some((i) => i.level === 'error') ? 'err' : 'ok'}">${q.issues.filter((i) => i.level === 'error').length}</b><span>꼭 고칠 것</span></div>
        <div><b>${q.issues.filter((i) => i.level === 'warn').length}</b><span>권장</span></div>
        <div><b>${(q.perf.loadMs / 1000).toFixed(1)}초</b><span>로딩</span></div>
        <div><b>${kb(q.perf.htmlBytes + q.perf.resourceBytes)}</b><span>페이지 무게</span></div>
        <div><b>${q.perf.domNodes.toLocaleString()}</b><span>DOM 요소</span></div>
      </div>
      ${Object.entries(groups).map(([rule, list]) => `<details class="q-group ${list[0].level}" ${list[0].level === 'error' ? 'open' : ''}>
          <summary>${list[0].level === 'error' ? '❌' : '⚠'} <b>${esc(rule)}</b> <span class="muted">${list.length}건</span></summary>
          ${list.slice(0, 40).map((i) => `<div class="q-item">${i.region ? chip(i.region) : ''}<span class="mono">${esc(i.snippet)}</span>${i.extra ? `<span class="muted">${esc(i.extra)}</span>` : ''}</div>`).join('')}
          ${list.length > 40 ? `<div class="muted small-note">… 외 ${list.length - 40}건</div>` : ''}
        </details>`).join('') || '<p class="ok">✓ 발견된 문제가 없습니다</p>'}
      <h4>무거운 파일</h4>${q.perf.heaviest.map((r) => `<div class="q-item"><span class="mono">${esc(r.name.split('/').slice(-2).join('/'))}</span><span class="muted">${kb(r.bytes)} · ${r.ms}ms</span></div>`).join('') || '<p class="muted">외부 파일 없음</p>'}
      <p class="muted small-note">글자 대비는 보이는 글자 ${q.contrastChecked}곳을 검사했습니다 (닫힌 대화상자 안은 제외). 고칠 때는 해당 영역을 선택해 프롬프트로 "이름표를 달아 줘", "대비를 높여 줘"처럼 요청하면 됩니다.</p>`;
  } catch (e) {
    $('#qBody').innerHTML = `<p class="err">${esc(e.message)}</p>`;
  }
  await pending;
  $('#dlg').classList.remove('wide');
});

// ───────────── 동작 테스트 ─────────────
const TEST_ACTIONS = {
  navigate: '화면 이동',
  role: '학생·선생님으로 보기',
  click: '클릭',
  type: '입력',
  select: '고르기 상자에서 고르기',
  wait: '기다리기(ms)',
  expectText: '글자 포함 확인',
  expectValue: '값 확인',
  expectVisible: '보이는지 확인',
  expectCount: '개수 확인',
};

// 숨은 미리보기에서 테스트 하나 실행 (candidate: 검토 중인 AI 결과로 실행할 영역 ID)
function runTest(index, candidate) {
  return new Promise((resolve) => {
    const frame = sandboxPreview(document.createElement('iframe'));
    frame.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none;z-index:-1;border:0';
    let timer;
    const onMsg = (ev) => {
      if (ev.source !== frame.contentWindow || ev.data?.type !== 'test-result' || ev.data.index !== index) return;
      finish({ results: ev.data.results, errors: ev.data.errors });
    };
    const finish = (r) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      frame.remove();
      const ok = r.results.length > 0 && r.results.every((x) => x.ok) && !r.errors?.length;
      resolve({ ...r, ok });
    };
    window.addEventListener('message', onMsg);
    timer = setTimeout(() => finish({ results: [{ ok: false, msg: '시간 초과 (20초)' }], errors: [] }), 20000);
    previewUrl(`/preview?test=${index}${candidate ? `&candidate=${encodeURIComponent(candidate)}` : ''}&t=${Date.now()}`).then((u) => {
      frame.src = u;
      document.body.append(frame);
    });
  });
}

async function runAllTests(candidate) {
  const { tests } = await api('GET', '/api/tests');
  const out = [];
  for (const [i, t] of tests.entries()) if (t.steps.length) out.push({ name: t.name, index: i, ...(await runTest(i, candidate)) });
  return out;
}

const testSummary = (rs) => {
  const failed = rs.filter((r) => !r.ok);
  return failed.length
    ? `테스트 ${rs.length}개 중 ${failed.length}개 실패: ${failed.map((f) => `${f.name} — ${(f.results.find((x) => !x.ok)?.msg || f.errors[0] || '')}`).join(' / ')}`
    : `테스트 ${rs.length}개 모두 통과`;
};

$('#btnTests').addEventListener('click', async () => {
  let { tests } = await api('GET', '/api/tests');
  const results = {};
  let saveT;
  const save = () => {
    clearTimeout(saveT);
    saveT = setTimeout(async () => (tests = (await api('PUT', '/api/tests', { tests })).tests), 400);
  };
  const pending = dialog('🧪 동작 테스트', `<div id="testBody"></div>`, '닫기');
  $('#dlg').classList.add('wide');
  const draw = () => {
    $('#testBody').innerHTML = `
      <p class="muted small-note">시나리오를 저장해 두면 미리보기에서 자동으로 확인합니다. 선택자는 CSS 선택자(#id, .class, button 등)입니다.
        AI 가 영역 코드를 바꿀 때마다 자동으로 실행되어 결과가 영역 로그(와 변경 검토)에 표시됩니다.</p>
      <div class="actions"><button type="button" class="btn small" id="tAdd">+ 테스트 추가</button><button type="button" class="btn small" id="tAuto" title="AI 없이 현재 HTML 요소로 기본 렌더링·표시 테스트를 즉시 생성합니다">⚡ 기본 테스트 자동 추가</button><button type="button" class="btn small" id="tAiGen" title="AI 가 앱 코드를 분석해 클릭·입력 시나리오 테스트를 생성합니다">🤖 AI로 테스트 생성</button><button type="button" class="btn primary small" id="tRunAll" ${tests.length ? '' : 'disabled'}>▶ 모두 실행</button></div>
      ${tests.map((t, i) => `<div class="test-card ${results[i] ? (results[i].ok ? 'pass' : 'fail') : ''}">
          <div class="test-head"><input data-t="${i}" data-f="name" value="${esc(t.name)}"><span class="spacer"></span>
            <button type="button" class="btn small" data-run="${i}">▶ 실행</button><button type="button" class="btn small ghost danger" data-del="${i}">✕</button></div>
          ${t.steps.map((s, k) => `<div class="test-step">
              <select data-t="${i}" data-s="${k}" data-f="action">${Object.entries(TEST_ACTIONS).map(([a, l]) => `<option value="${a}" ${a === s.action ? 'selected' : ''}>${l}</option>`).join('')}</select>
              <input class="mono" data-t="${i}" data-s="${k}" data-f="selector" value="${esc(s.selector)}" placeholder="${s.action === 'wait' || s.action === 'navigate' ? '(필요 없음)' : '#id 또는 .class'}">
              <input data-t="${i}" data-s="${k}" data-f="value" value="${esc(s.value)}" placeholder="${{ navigate: '화면 ID', role: 'student 또는 teacher', type: '입력할 글자', select: '고를 보기의 글', expectText: '포함돼야 할 글자', expectValue: '값', expectCount: '개수', wait: '300' }[s.action] || ''}">
              <span class="step-res">${results[i]?.results[k] ? (results[i].results[k].ok ? `<span class="ok">✓ ${esc(results[i].results[k].msg)}</span>` : `<span class="err">✗ ${esc(results[i].results[k].msg)}</span>`) : ''}</span>
              <button type="button" class="btn small ghost" data-sdel="${i}:${k}">✕</button>
            </div>`).join('')}
          <button type="button" class="btn small ghost" data-sadd="${i}">+ 단계</button>
          ${results[i]?.errors?.length ? `<div class="err small-note">스크립트 오류: ${esc(results[i].errors.join(' / '))}</div>` : ''}
        </div>`).join('') || '<p class="muted">아직 테스트가 없습니다.</p>'}`;
  };
  $('#testBody').addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.dataset.t === undefined) return;
    const t = tests[Number(el.dataset.t)];
    if (el.dataset.s === undefined) t[el.dataset.f] = el.value;
    else t.steps[Number(el.dataset.s)][el.dataset.f] = el.value;
    save();
  });
  $('#testBody').addEventListener('change', (ev) => {
    if (ev.target.dataset.f === 'action') draw();
  });
  $('#testBody').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'tAdd') tests.push({ name: `테스트 ${tests.length + 1}`, steps: [{ action: 'click', selector: '', value: '' }, { action: 'expectText', selector: '', value: '' }] });
    else if (b.id === 'tAuto') {
      b.disabled = true;
      b.textContent = '생성 중…';
      try {
        clearTimeout(saveT);
        await api('PUT', '/api/tests', { tests });
        const r = await api('POST', '/api/tests/auto', { append: true });
        tests = r.tests;
        toast(`기본 스모크 테스트 ${r.added}개를 추가했습니다`);
      } catch (e) {
        toast(e.message, true);
      }
      return draw();
    } else if (b.id === 'tAiGen') {
      b.disabled = true;
      b.textContent = 'AI 생성 중…';
      try {
        const r = await api('POST', '/api/tests/generate');
        tests = r.tests;
        for (const k of Object.keys(results)) delete results[k];
        toast(`AI 가 시나리오 테스트 ${tests.length}개를 생성했습니다`);
      } catch (e) {
        toast(e.message, true);
      }
      return draw();
    } else if (b.dataset.del) {
      tests.splice(Number(b.dataset.del), 1);
      for (const k of Object.keys(results)) delete results[k];
    } else if (b.dataset.sadd) tests[Number(b.dataset.sadd)].steps.push({ action: 'click', selector: '', value: '' });
    else if (b.dataset.sdel) {
      const [i, k] = b.dataset.sdel.split(':').map(Number);
      tests[i].steps.splice(k, 1);
    } else if (b.dataset.run !== undefined || b.id === 'tRunAll') {
      clearTimeout(saveT);
      tests = (await api('PUT', '/api/tests', { tests })).tests;
      const which = b.id === 'tRunAll' ? tests.map((_, i) => i) : [Number(b.dataset.run)];
      b.disabled = true;
      b.textContent = '실행 중…';
      for (const i of which) results[i] = await runTest(i);
      return draw();
    } else return;
    save();
    draw();
  });
  draw();
  await pending;
  clearTimeout(saveT);
  await api('PUT', '/api/tests', { tests }).catch(() => {});
  $('#dlg').classList.remove('wide');
});

// ───────────── 앱 통합 검증 (문법 · 연결 · 실제 브라우저 런타임 · 시나리오 테스트) ─────────────
async function openVerifyDialog() {
  const pending = dialog('✅ 앱 통합 검증', `<div id="verifyBody"><p class="muted">문법·영역 연결·실제 브라우저 런타임 및 시나리오 테스트를 실행하는 중…</p></div>`, '닫기');
  $('#dlg').classList.add('wide');
  let latestReport = null;

  const runVerify = async () => {
    const box = $('#verifyBody');
    if (!box) return;
    box.innerHTML = `<p class="muted">🔍 문법·영역 연결·실제 브라우저 런타임 및 시나리오 테스트를 실행하는 중…</p>`;
    try {
      latestReport = await api('POST', '/api/verify', { runBrowser: true });
      if ($('#verifyBody')) $('#verifyBody').innerHTML = renderVerifyReport(latestReport, esc, chip);
    } catch (e) {
      if ($('#verifyBody')) $('#verifyBody').innerHTML = `<p class="err">${esc(e.message)}</p>`;
    }
  };

  $('#verifyBody').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'btnVerifyRerun') {
      await runVerify();
    } else if (b.id === 'btnVerifyAutoTests') {
      b.disabled = true;
      b.textContent = '생성 중…';
      try {
        const r = await api('POST', '/api/tests/auto', { append: true });
        toast(`기본 테스트 ${r.added}개를 추가하고 다시 검증합니다`);
        await runVerify();
      } catch (e) {
        toast(e.message, true);
        b.disabled = false;
      }
    } else if (b.id === 'btnVerifyAiTests') {
      b.disabled = true;
      b.textContent = 'AI 생성 중…';
      try {
        const r = await api('POST', '/api/tests/generate');
        toast(`AI 시나리오 테스트 ${r.tests.length}개를 생성하고 다시 검증합니다`);
        await runVerify();
      } catch (e) {
        toast(e.message, true);
        b.disabled = false;
        b.textContent = '🤖 AI 테스트 생성';
      }
    } else if (b.id === 'btnVerifyFix' && latestReport) {
      $('#dlg').close();
      state.selected = null;
      state.multi.clear();
      if (!proj.loaded) await loadProject();
      proj.tab = 'request';
      proj.request = buildVerifyFixPrompt(latestReport);
      saveProjectDraft();
      renderAll();
      toast('발견된 문제 목록을 프로젝트 요청에 채웠습니다. "🧭 계획 세우기"를 눌러 한 번에 수정하세요');
    }
  });

  runVerify();
  await pending;
  $('#dlg').classList.remove('wide');
}

$('#btnVerify')?.addEventListener('click', () => {
  switchSessionMode('verify');
  runVerifySession();
});

// ───────────── 분석: 연결 지도 / app.js 나누기 ─────────────
const regionName = (id) => (id === 'app.js' ? '전역 app.js' : region(id)?.title || id);
const chip = (id) => `<span class="chip" style="--c:${region(id)?.color || '#888'}">${esc(regionName(id))}</span>`;

$('#btnAnalysis').addEventListener('click', async () => {
  const view = { tab: 'map', filter: 'ok', pick: new Set() };
  const pending = dialog('🔗 분석', `<div class="shared-tabs"><button type="button" class="btn small" data-an="map">연결 지도</button><button type="button" class="btn small" data-an="appjs">app.js 나누기</button></div><div id="anBody"></div>`, '닫기');
  $('#dlg').classList.add('wide');

  const drawMap = async () => {
    const c = await api('GET', '/api/analysis/connections');
    const row = (x, kind) => `<div class="conn-row ${!x.from.length || !x.to.length ? 'broken' : ''}">
        <span class="conn-side">${x.from.map(chip).join('') || '<span class="err">(보내는 곳 없음)</span>'}</span>
        <span class="conn-name mono">${kind === 'state' ? '⟨상태⟩ ' : ''}${esc(x.name)} →</span>
        <span class="conn-side">${x.to.map(chip).join('') || '<span class="muted">(받는 곳 없음)</span>'}</span>
      </div>`;
    $('#anBody').innerHTML = `
      <p class="muted small-note">영역 script.js 의 <span class="mono">app.emit / app.on / app.set / app.get</span> 을 찾아 누가 보내고 누가 받는지 보여 줍니다. 이름이 어긋나면 기능이 조용히 동작하지 않습니다.</p>
      ${c.issues.length ? `<div class="issues">${c.issues.map((i) => `<div class="issue ${i.level}">${i.level === 'error' ? '❌' : '⚠'} ${esc(i.text)}${i.similar.length ? ` <span class="muted">— 혹시: ${i.similar.map((s) => `<b class="mono">${esc(s)}</b>`).join(', ')}</span>` : ''}</div>`).join('')}</div>` : '<p class="ok">✓ 어긋난 연결이 없습니다</p>'}
      <h4>이벤트</h4>${c.events.map((e) => row(e, 'event')).join('') || '<p class="muted">없음</p>'}
      <h4>공유 상태</h4>${c.states.map((s) => row(s, 'state')).join('') || '<p class="muted">없음</p>'}`;
  };

  const drawAppJs = async () => {
    const a = await api('GET', '/api/analysis/appjs');
    if (a.empty) {
      $('#anBody').innerHTML = '<p class="muted">이 프로젝트에는 전역 app.js 가 없습니다 (가져온 앱에서 쓰는 기능).</p>';
      return;
    }
    const fns = a.functions;
    const ok = fns.filter((f) => f.status.ok);
    const list = view.filter === 'ok' ? ok : fns;
    $('#anBody').innerHTML = `
      <p class="muted small-note">app.js (${Math.round(a.size / 1024)}KB) 의 최상위 함수 ${fns.length}개를 분석했습니다. 한 영역만 쓰고 앱 시작 때 실행되지 않는 함수는
        그 영역 script.js 로 옮길 수 있습니다. 전역 이름은 그대로라 onclick 과 다른 함수 호출은 계속 동작합니다. 옮기기 전에 스냅샷이 자동 저장됩니다.</p>
      <div class="place-ctrl">
        <label>보기 <select id="anFilter"><option value="ok" ${view.filter === 'ok' ? 'selected' : ''}>옮길 수 있는 것 (${ok.length})</option><option value="all" ${view.filter === 'all' ? 'selected' : ''}>전체 (${fns.length})</option></select></label>
        <span class="spacer"></span>
        <button type="button" class="btn small" id="anPickAll">옮길 수 있는 것 모두 선택</button>
        <button type="button" class="btn primary small" id="anMove" ${view.pick.size ? '' : 'disabled'}>선택한 ${view.pick.size}개 옮기기</button>
      </div>
      <div class="log-list">${list.map((f) => `<div class="log-row fn-row ${f.status.ok ? '' : 'muted-row'}">
          <input type="checkbox" data-fn="${esc(f.name)}" ${view.pick.has(f.name) ? 'checked' : ''} ${f.status.ok ? '' : 'disabled'}>
          <span class="mono"><b>${esc(f.name)}</b> <span class="muted">${f.lines}줄</span></span>
          <span>${f.regions.map(chip).join('') || '<span class="muted">-</span>'}</span>
          <span class="small-note ${f.status.ok ? 'ok' : 'muted'}">${f.status.ok ? `→ ${esc(regionName(f.target))}` : esc(f.status.why)}</span>
        </div>`).join('')}</div>`;
  };

  const draw = () => {
    document.querySelectorAll('[data-an]').forEach((b) => b.classList.toggle('on', b.dataset.an === view.tab));
    return (view.tab === 'map' ? drawMap() : drawAppJs()).catch((e) => ($('#anBody').innerHTML = `<p class="err">${esc(e.message)}</p>`));
  };
  $('#dlgContent').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (b?.dataset.an) {
      view.tab = b.dataset.an;
      return draw();
    }
    if (b?.id === 'anPickAll') {
      const a = await api('GET', '/api/analysis/appjs');
      a.functions.filter((f) => f.status.ok).forEach((f) => view.pick.add(f.name));
      return draw();
    }
    if (b?.id === 'anMove') {
      try {
        const res = await api('POST', '/api/analysis/appjs/move', { names: [...view.pick] });
        toast(`${res.moved}개 함수를 영역 ${res.regions.length}곳으로 옮겼습니다 (실행 전 스냅샷 저장됨)`);
        view.pick.clear();
        state.files = {};
        await Promise.all([...allRegions().map((r) => loadRegion(r.id)), refreshSessions()]);
        reloadPreview();
        renderAll();
        return draw();
      } catch (e) {
        return toast(e.message, true);
      }
    }
  });
  $('#dlgContent').addEventListener('change', (ev) => {
    if (ev.target.id === 'anFilter') {
      view.filter = ev.target.value;
      return draw();
    }
    if (ev.target.dataset.fn) {
      if (ev.target.checked) view.pick.add(ev.target.dataset.fn);
      else view.pick.delete(ev.target.dataset.fn);
      const mv = $('#anMove');
      mv.disabled = !view.pick.size;
      mv.textContent = `선택한 ${view.pick.size}개 옮기기`;
    }
  });
  await draw();
  await pending;
  $('#dlg').classList.remove('wide');
});

// 프로젝트 패널 열기 (선택을 풀면 인스펙터가 프로젝트 패널이 된다)
$('#btnAppPrompt').addEventListener('click', () => {
  state.multi.clear();
  state.selected = null;
  renderAll();
});

const SHARED_TABS = [
  { key: 'css', label: 'global.css', hint: '모든 영역에 스코프 없이 적용되는 스타일' },
  { key: 'js', label: 'app.js', hint: '영역 마크업 뒤에 실행되는 전역 스크립트 (가져온 앱의 기존 로직)' },
  { key: 'head', label: 'head.html', hint: '<head> 에 들어가는 CDN 라이브러리·폰트 링크' },
];

$('#btnShared').addEventListener('click', async () => {
  const texts = {};
  await Promise.all(SHARED_TABS.map(async (t) => (texts[t.key] = (await api('GET', `/api/shared/${t.key}`)).text)));
  const edited = { ...texts };
  let cur = 'css';
  const pending = dialog('공통 파일 (shared/)', `
    <div class="shared-tabs"><button type="button" class="btn small" data-shared="tokens">🎨 디자인 토큰</button>${SHARED_TABS.map((t) => `<button type="button" class="btn small" data-shared="${t.key}">${t.label}</button>`).join('')}</div>
    <p class="muted" id="sharedHint" style="margin:0"></p>
    <textarea id="sharedText" class="code" spellcheck="false"></textarea>
    <div id="tokenPane" class="token-pane" hidden></div>
    <div class="lint-status" id="sharedLint"></div>`);
  $('#dlg').classList.add('wide');
  $('#sharedText').value = edited.css;
  // 공통 파일도 코드 편집기로 (탭을 바꾸면 모드와 내용을 바꿔 끼운다)
  const langOf = { css: 'css', js: 'js', head: 'html' };
  const cm = mountCode($('#sharedText'), 'css', (v) => {
    edited[cur] = v;
    lintInto($('#sharedLint'), langOf[cur], v);
  });
  const codeEl = () => cm?.getWrapperElement() || $('#sharedText');
  const show = (key) => {
    if (cur !== 'tokens') edited[cur] = cm ? cm.getValue() : $('#sharedText').value;
    cur = key;
    const tokens = key === 'tokens';
    codeEl().hidden = tokens;
    $('#tokenPane').hidden = !tokens;
    $('#sharedLint').hidden = tokens;
    if (tokens) {
      drawTokens();
      $('#sharedHint').textContent = 'global.css 의 :root 변수(색·글꼴·간격)를 바꿉니다. 영역 CSS 에서 var(--이름) 으로 쓰면 앱 전체가 함께 바뀝니다.';
    } else {
      if (cm) {
        cm.setOption('mode', CM_MODES[langOf[key]]);
        cm.setValue(edited[key]);
        cm.clearHistory();
        setTimeout(() => cm.refresh(), 0);
      } else $('#sharedText').value = edited[key];
      lintInto($('#sharedLint'), langOf[key], edited[key]);
      $('#sharedHint').textContent = SHARED_TABS.find((t) => t.key === key).hint;
    }
    document.querySelectorAll('[data-shared]').forEach((b) => b.classList.toggle('on', b.dataset.shared === key));
  };

  // 디자인 토큰 표: 라이트 값 / (있으면) 다크 값. 색이면 색 선택기도 함께
  const valueCell = (t, kind) => {
    const v = t[kind];
    return `<span class="tok-val">${isColor(v) ? `<input type="color" data-tok="${esc(t.name)}" data-kind="${kind}" value="${esc(toHex6(v))}">` : ''}<input type="text" class="mono" data-tok="${esc(t.name)}" data-kind="${kind}" value="${esc(v)}" placeholder="${kind === 'dark' ? '(라이트와 같음)' : ''}"></span>`;
  };
  const drawTokens = () => {
    const { tokens, hasDark } = readTokens(edited.css);
    $('#tokenPane').innerHTML = `
      <div class="theme-row"><span class="muted small-note">테마 프리셋:</span>${THEME_PRESETS.map((th) => `<button type="button" class="theme-pill" data-theme="${esc(th.id)}"><span class="swatches">${th.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</span>${esc(th.name)}</button>`).join('')}</div>
      <div class="tok-row tok-head"><span>이름</span><span>값${hasDark ? ' (라이트)' : ''}</span>${hasDark ? '<span>다크 모드</span>' : ''}<span></span></div>
      ${tokens.map((t) => `<div class="tok-row"><span class="mono">${esc(t.name)}</span>${valueCell(t, 'light')}${hasDark ? valueCell(t, 'dark') : ''}<button type="button" class="btn small ghost" data-tok-del="${esc(t.name)}" title="지우기">✕</button></div>`).join('') || '<p class="muted">아직 토큰이 없습니다. 위 테마 프리셋을 누르거나 아래에서 추가하세요.</p>'}
      <div class="tok-row tok-add"><input id="tokNewName" class="mono" placeholder="--brand"><input id="tokNewVal" class="mono" placeholder="#5b5bd6"><button type="button" class="btn small" id="tokAdd">추가</button></div>
      <div class="actions">${hasDark ? '' : '<button type="button" class="btn small" id="tokDark">🌙 다크 모드 값 만들기</button>'}<span class="muted small-note">저장을 누르면 global.css 에 반영됩니다 (이전 내용은 자동 백업)</span></div>`;
  };
  $('#tokenPane').addEventListener('input', (ev) => {
    const el = ev.target;
    if (!el.dataset.tok) return;
    edited.css = setToken(edited.css, el.dataset.kind, el.dataset.tok, el.value.trim());
    // 색 선택기와 글자 입력칸을 서로 맞춘다
    const twin = [...$('#tokenPane').querySelectorAll(`[data-tok="${CSS.escape(el.dataset.tok)}"][data-kind="${el.dataset.kind}"]`)].find((x) => x !== el);
    if (twin && (twin.type !== 'color' || isColor(el.value))) twin.value = twin.type === 'color' ? toHex6(el.value) : el.value;
  });
  $('#tokenPane').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.theme) {
      const th = THEME_PRESETS.find((x) => x.id === b.dataset.theme);
      if (th) {
        edited.css = applyThemeTokens(edited.css, th);
        toast(`"${th.name}" 디자인 토큰을 적용했습니다 (저장 시 반영)`);
      }
    } else if (b.dataset.tokDel) {
      edited.css = setToken(setToken(edited.css, 'light', b.dataset.tokDel, ''), 'dark', b.dataset.tokDel, '');
    } else if (b.id === 'tokAdd') {
      let name = $('#tokNewName').value.trim();
      const val = $('#tokNewVal').value.trim();
      if (!name || !val) return toast('이름과 값을 적어 주세요', true);
      if (!name.startsWith('--')) name = `--${name}`;
      edited.css = setToken(edited.css, 'light', name, val);
    } else if (b.id === 'tokDark') {
      edited.css = addDarkFromLight(edited.css);
    }
    drawTokens();
  });
  show('tokens');
  setTimeout(() => cm?.refresh(), 50); // 대화상자가 열린 뒤 크기 다시 계산
  $('#dlgContent').addEventListener('click', (ev) => ev.target.dataset.shared && show(ev.target.dataset.shared));
  const ok = await pending;
  $('#dlg').classList.remove('wide');
  if (!ok) return;
  if (cur !== 'tokens') edited[cur] = cm ? cm.getValue() : $('#sharedText').value;
  const changed = SHARED_TABS.filter((t) => edited[t.key] !== texts[t.key]);
  await Promise.all(changed.map((t) => api('PUT', `/api/shared/${t.key}`, { text: edited[t.key] })));
  toast(changed.length ? `저장했습니다: ${changed.map((t) => t.label).join(', ')}` : '바뀐 내용이 없습니다');
  reloadPreview();
});

// ───────────── 프로젝트 / 가져오기 ─────────────
async function renderProjects() {
  const { current, list, details } = await api('GET', '/api/projects');
  const byName = new Map((details || []).map((d) => [d.name, d]));
  $('#projectSel').innerHTML = list.map((n) => {
    const d = byName.get(n);
    const label = d && d.title && d.title !== n ? `${n} · ${d.title} (${d.regionsCount})` : `${n}${d ? ` (${d.regionsCount})` : ''}`;
    return `<option value="${esc(n)}" ${n === current ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
}

$('#btnProjectHub')?.addEventListener('click', async () => {
  let data = await api('GET', '/api/projects');
  let query = '';
  let fresh = []; // 방금 파일에서 불러오거나 되살린 앱 (🆕 표시 · 목록 맨 앞)
  let trash = []; // 🗑 지운 앱 (되살릴 수 있음)
  let trashOpen = false;
  const loadTrash = async () => { trash = (await api('GET', '/api/projects/trash').catch(() => ({ list: [] }))).list || []; };
  const hubTitle = () => `🗂 모든 앱 (${data.list.length}개)`;
  const titleOf = (name) => String((data.details || []).find((d) => d.name === name)?.title || '').trim() || name;
  const pending = dialog(hubTitle(), `<div id="hubBody"></div>`, '닫기');
  $('#dlg').classList.add('wide');

  const draw = () => {
    const box = $('#hubBody');
    if (!box) return;
    const details = data.details?.length ? data.details : (data.list || []).map((name) => ({ name, title: name, regionsCount: 0, grid: { cols: 12, rows: 12 }, regions: [], workflowStep: 1 }));
    box.innerHTML = renderProjectHub({ current: data.current, details, query, esc, top: backupBarHtml(), fresh, trash, trashOpen });
  };

  $('#hubBody').addEventListener('input', (ev) => {
    if (ev.target.id === 'hubSearch') {
      query = ev.target.value;
      const pos = ev.target.selectionStart;
      draw();
      const inp = $('#hubSearch');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    }
  });

  $('#hubBody').addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    // 📦 파일로 저장·불러오기 (public/backup-ui.js)
    if (await handleHubBackupClick(b, { after: async (restored) => {
      data = await api('GET', '/api/projects');
      $('#dlgTitle').textContent = hubTitle();
      fresh = (restored || []).map((x) => x.name);
      query = ''; // 찾기 글 때문에 불러온 앱이 가려지지 않게
      draw();
      $('#hubBody .proj-card.fresh')?.scrollIntoView({ block: 'nearest' });
      renderProjects();
    } })) return;
    if (b.id === 'hubTrashToggle') {
      trashOpen = !trashOpen;
      draw();
      if (trashOpen) $('#hubBody .hub-trash')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (b.dataset.hubUntrash) {
      try {
        const back = await api('POST', '/api/projects/trash/restore', { id: b.dataset.hubUntrash });
        data = await api('GET', '/api/projects');
        await loadTrash();
        if (!trash.length) trashOpen = false;
        $('#dlgTitle').textContent = hubTitle();
        fresh = [back.name];
        query = '';
        draw();
        $('#hubBody .proj-card.fresh')?.scrollIntoView({ block: 'nearest' });
        renderProjects();
        toast(`${josa(`"${back.title || back.name}"`, '을/를')} 되살렸어요. [열기]를 누르면 그 앱으로 가요`);
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (b.id === 'hubNewProj') {
      $('#dlg').close();
      return $('#btnNewProject')?.click();
    }
    if (b.dataset.hubOpen) {
      flushAllPromptSaves(false);
      await api('POST', '/api/projects/open', { name: b.dataset.hubOpen });
      return location.reload();
    }
    if (b.dataset.hubClone) {
      // 작은 창을 위에 띄운다 (public/ui-core.js) — 취소하면 이 목록으로 돌아옴
      const src = b.dataset.hubClone;
      const next = String((await promptBox('복사본 이름', `${titleOf(src)} 복사본`)) || '').trim().slice(0, 60);
      if (!next) return;
      try {
        if (src !== data.current || src !== (window.__ideProjectGuard?.project ?? src)) await api('POST', '/api/projects/open', { name: src }); // 이 창이 다른 앱을 보고 있었으면 복사할 것을 먼저 연다
        await api('POST', '/api/projects/clone', { newName: safeFolderName(next) || `${src} 복사본`, title: next });
        location.reload();
      } catch (e) { toast(e.message, true); }
      return;
    }
    if (b.dataset.hubDel) {
      const target = b.dataset.hubDel;
      if (!(await confirmBox(`"${titleOf(target)}" 앱을 지울까요?\n${TRASH_NOTE}`, '지우기'))) return;
      try {
        const wasOpen = target === data.current;
        const name = titleOf(target);
        await api('DELETE', `/api/projects/${encodeURIComponent(target)}`);
        if (wasOpen) return location.reload(); // 보던 앱을 지웠으면 다른 앱이 열림
        // 다른 앱을 지웠으면 목록에 그대로 남아, 바로 아래 🗑 지운 앱에서 되살릴 수 있게
        data = await api('GET', '/api/projects');
        await loadTrash();
        $('#dlgTitle').textContent = hubTitle();
        draw();
        renderProjects();
        toast(`${josa(`"${name}"`, '을/를')} 지웠어요. 아래 [🗑 지운 앱]에서 되살릴 수 있어요`);
      } catch (e) { toast(e.message, true); }
    }
  });

  draw();
  loadTrash().then(() => { if (trash.length) draw(); });
  await pending;
  $('#dlg').classList.remove('wide');
});

$('#projectSel').addEventListener('change', async (ev) => {
  flushAllPromptSaves(false);
  await api('POST', '/api/projects/open', { name: ev.target.value });
  location.reload();
});

// 쉬운 말로 (2026-12-15 MCP 전체 검사: 단추 글이 복제·초기화·삭제·휴지통 폴더 이름 같은 말이었고,
// ✏️ 이름 바꾸기는 폴더 이름만 바꿔 앱 맨 위 제목은 옛 이름 그대로였다)
function safeFolderName(t) { return String(t || '').replace(/[^\p{L}\p{N} ·_-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ ·_-]+/, '').trim().slice(0, 60); }
// 지운 앱이 가는 곳 (🗂 모든 앱 보기의 '🗑 지운 앱'에서 되살림)
const TRASH_NOTE = '바로 없어지지 않아요. 🗂 모든 앱 보기의 [🗑 지운 앱]에서 다시 살릴 수 있어요.';
$('#btnManageProject')?.addEventListener('click', async () => {
  const curName = $('#projectSel').value;
  const appTitle = String(state.layout?.name || '').trim() || curName;
  const pending = dialog(`이 앱 관리 — ${appTitle}`, `
    <p class="muted small-note">지금 열린 앱(<b>${esc(appTitle)}</b>)의 이름을 바꾸고, 복사본을 만들고, 백업 파일로 남기고, 처음 상태로 되돌리거나 지울 수 있어요.</p>
    <div class="actions" style="flex-wrap:wrap">
      <button type="button" class="btn primary" id="pmSaveNow">💾 지금 모두 저장</button>
      <button type="button" class="btn" id="pmRename">✏️ 이름 바꾸기</button>
      <button type="button" class="btn" id="pmClone">📄 복사본 만들기</button>
      <button type="button" class="btn" id="pmBackup" title="다른 컴퓨터·브라우저의 제작기에서 불러와 이어서 고칠 수 있는 파일이에요">📦 백업 파일로 저장</button>
      <button type="button" class="btn" id="pmReset">🧹 처음 상태로 되돌리기</button>
      <button type="button" class="btn danger" id="pmDelete">🗑 이 앱 지우기</button>
    </div>
    <p class="muted small-note">📦 백업 파일은 제작기에서 다시 불러와 <b>이어서 고칠 때</b> 써요. 학생에게 줄 파일은 위 막대의 <b>💾 저장·내보내기</b>에서 만들어요.</p>`, '닫기');
  $('#pmSaveNow')?.addEventListener('click', async () => {
    try {
      flushAllPromptSaves(false);
      await api('PUT', '/api/layout', state.layout);
      await api('PUT', '/api/project', { request: proj.request, plan: proj.plan, appPrompt: proj.appPrompt, decisions: proj.decisions });
      await api('PUT', '/api/workflow', { step: proj.wf.step, workload: proj.wf.workload, distributed: proj.wf.distributed });
      $('#dlg').close();
      toast(`${josa(`"${appTitle}"`, '을/를')} 저장했어요`);
    } catch (e) { toast(e.message, true); }
  });
  $('#pmBackup')?.addEventListener('click', () => saveAppBackup(curName, appTitle));
  // 아래 넷은 작은 창을 위에 하나 더 띄운다 (public/ui-core.js) — 거기서 [취소]하면 이 관리 창으로 돌아옴
  $('#pmReset')?.addEventListener('click', async () => {
    if (!(await confirmBox(`"${appTitle}" 앱의 칸 배치와 요청을 지우고 빈 앱으로 되돌릴까요?\n(지금 모습은 저절로 남겨 둬요. ⋯ 더 보기의 ↩ 되돌리기에서 '앱을 비우기 전'을 고르면 돌아와요)`, '처음 상태로'))) return;
    try {
      await api('POST', '/api/projects/reset');
      location.reload();
    } catch (e) { toast(e.message, true); }
  });
  $('#pmRename')?.addEventListener('click', async () => {
    const next = String((await promptBox('새 앱 이름 (앱 맨 위 제목도 함께 바뀌어요)', appTitle)) || '').trim().slice(0, 60);
    if (!next || next === appTitle) return;
    const folder = safeFolderName(next);
    try {
      // 폴더 이름은 쓸 수 있는 글자로만 (기호만 다르면 폴더는 그대로 두고 제목만)
      await api('POST', '/api/projects/rename', { newName: folder && folder !== curName ? folder : '', title: next });
      location.reload();
    } catch (e) { toast(e.message, true); }
  });
  $('#pmClone')?.addEventListener('click', async () => {
    // 처음 이름은 폴더 이름(my-app)이 아니라 앱 제목으로 (이름 바꾸기와 같게)
    const next = String((await promptBox('복사본 이름', `${appTitle} 복사본`)) || '').trim().slice(0, 60);
    if (!next) return;
    try {
      await api('POST', '/api/projects/clone', { newName: safeFolderName(next) || `${curName} 복사본`, title: next });
      location.reload();
    } catch (e) { toast(e.message, true); }
  });
  $('#pmDelete')?.addEventListener('click', async () => {
    if (!(await confirmBox(`"${appTitle}" 앱을 지울까요?\n${TRASH_NOTE}`, '지우기'))) return;
    try {
      await api('DELETE', `/api/projects/${encodeURIComponent(curName)}`);
      location.reload();
    } catch (e) { toast(e.message, true); }
  });
  await pending;
});

$('#btnNewProject').addEventListener('click', async () => {
  let pickedTpl = APP_TEMPLATES[0].id;
  let pickedTheme = THEME_PRESETS[0].id;
  const pending = dialog('새 앱 만들기', `
    <label>앱 이름
      <input type="text" id="newProjName" placeholder="예: 우리반 퀴즈" autocomplete="off" maxlength="60">
      <small class="muted" id="newProjNameHint">글자·숫자·띄어쓰기·가운뎃점(·)·-·_ 를 쓸 수 있어요. 다른 기호는 띄어쓰기로 바꿔 만들어요.</small>
    </label>
    <div>
      <div class="muted small-note" style="margin-bottom:6px">처음 화면 모양 <span class="muted">(잘 모르면 그대로 두세요)</span></div>
      <div class="tpl-grid" id="tplGrid">${APP_TEMPLATES.map((t) => `<button type="button" class="tpl-card ${t.id === pickedTpl ? 'on' : ''}" data-tpl="${esc(t.id)}"><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('')}</div>
    </div>
    <div>
      <div class="muted small-note" style="margin-bottom:6px">기본 색 <span class="muted">(나중에 🎨 디자인에서 바꿀 수 있어요)</span></div>
      <div class="theme-row" id="newProjThemes">${THEME_PRESETS.map((th) => `<button type="button" class="theme-pill ${th.id === pickedTheme ? 'on' : ''}" data-theme="${esc(th.id)}"><span class="swatches">${th.swatches.map((c) => `<i style="background:${c}"></i>`).join('')}</span>${esc(th.name)}</button>`).join('')}</div>
    </div>`, '만들기');
  $('#dlg').classList.add('wide');
  setTimeout(() => $('#newProjName')?.focus(), 20);
  $('#tplGrid').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tpl]');
    if (!b) return;
    pickedTpl = b.dataset.tpl;
    $('#tplGrid').querySelectorAll('[data-tpl]').forEach((x) => x.classList.toggle('on', x.dataset.tpl === pickedTpl));
  });
  $('#newProjThemes').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-theme]');
    if (!b) return;
    pickedTheme = b.dataset.theme;
    $('#newProjThemes').querySelectorAll('[data-theme]').forEach((x) => x.classList.toggle('on', x.dataset.theme === pickedTheme));
  });
  const ok = await pending;
  $('#dlg').classList.remove('wide');
  if (!ok) return;
  // 쓸 수 없는 기호는 띄어쓰기로 바꿔 만든다 (예전에는 오류 알림만 뜨고 창이 닫혀 적은 이름·고른 것이 사라졌다 — 2026-12-15 앱 5개 시뮬)
  const typed = ($('#newProjName')?.value || '').trim();
  const name = typed.replace(/[^\p{L}\p{N} ·_-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ ·_-]+/, '').trim().slice(0, 60);
  if (!name) return toast('앱 이름을 적어 주세요', true);
  if (name !== typed) toast(`쓸 수 없는 기호를 띄어쓰기로 바꿔 "${name}" 로 만들어요`);
  const tpl = APP_TEMPLATES.find((t) => t.id === pickedTpl);
  const theme = THEME_PRESETS.find((th) => th.id === pickedTheme);
  const payload = tpl && tpl.id !== 'blank'
    ? { name, template: { layout: tpl.layout, files: tpl.files, sharedCss: buildThemeBaseCss(theme) } }
    : { name, template: { layout: APP_TEMPLATES[0].layout, files: {}, sharedCss: buildThemeBaseCss(theme) } };
  try {
    await api('POST', '/api/projects', payload);
    // 새 앱은 늘 미리보기(🧭 "어떤 앱을 만들까요?" 시작 카드)에서 연다.
    // 지난번에 📐 레이아웃을 보고 있었으면 빈 격자만 보여 처음 쓰는 사람이 길을 잃는다.
    try { localStorage.setItem('ide-view', 'preview'); } catch {}
    location.reload();
  } catch (e) {
    toast(e.message, true);
  }
});

// 🛡 보안 점검 (도구 메뉴 · 내보내기 · 가져오기)
import { initSecurityPanel, showSecurityDialog, securitySummaryHtml, bindSummary } from './security-panel.js';
import { securityFixPrompt } from './security-check.js';
// 🧪 점검용 예시 자료 (도구 메뉴 · 점검 결과 화면)
import { initSeedPanel } from './seed-panel.js';
initSeedPanel();
const securityHooks = {
  // 🛡 보안 문제 고치기: 창이 닫힌 뒤에도 대화칸에서 진행·결과를 보고, 끝나면 다시 점검해 남은 것을 알려 준다
  // (예전엔 칸에 보라 테두리만 생기고 끝났는지·고쳐졌는지 알 길이 없었음)
  fixRegion: async (id, request) => {
    if (!region(id)) return toast(`칸 ${josa(id, '을/를')} 찾지 못했어요`, true);
    const name = regionName(id);
    setView('preview');
    setLiveState('보안 문제 고치는 중…', true);
    pushLiveActivity('run', `🛡 "${name}" 칸의 보안 문제를 AI 가 고치는 중… (1~3분)`, { session: 'integrated' });
    let res;
    try { res = await generateRegion(id, request, '🛡 보안 점검 자동 수정', { review: state.reviewMode }); } catch (e) { res = { ok: false, error: e.message }; }
    reloadPreview();
    if (!res?.ok) {
      pushLiveActivity('err', `✗ "${name}" 칸의 보안 문제를 고치지 못했어요: ${res?.error || '까닭을 알 수 없어요'}`, { retry: () => securityHooks.fixRegion(id, request) });
      setLiveState('대기 중', false);
      return;
    }
    const after = await api('GET', '/api/security-check?built=1').catch(() => null);
    const left = (after?.findings || []).filter((f) => f.region === id && !f.builtin && f.level !== 'low');
    if (left.length) {
      pushLiveActivity('err', `⚠ "${name}" 칸을 고쳤지만 보안 점검에 ${left.length}건이 아직 남았어요: ${left[0].title}`, { retry: () => securityHooks.fixRegion(id, securityFixPrompt(left)), retryLabel: '↻ 남은 것 한 번 더 고치기' });
    } else pushLiveActivity('ok', `✓ "${name}" 칸의 보안 문제를 고쳤어요. 다시 점검해 보니 이 칸에는 남은 문제가 없어요.`, { session: 'integrated' });
    setLiveState('대기 중', false);
  },
  regionName: (id) => (region(id) ? regionName(id) : id),
};
initSecurityPanel(securityHooks);

$('#btnImport').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  const base = file.name.replace(/\.html?$/i, '').replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 50) || '가져온 앱';
  const name = await promptBox('가져올 프로젝트 이름', base);
  if (!name?.trim()) return;
  try {
    const html = await file.text();
    const { regions, security } = await api('POST', '/api/import', { name: name.trim(), fileName: file.name, html });
    try { localStorage.setItem('ide-view', 'preview'); } catch {}
    toast(`칸 ${regions}개로 가져왔어요`);
    // 가져온 앱에 보안 문제가 있으면 새로고침 전에 먼저 알려 준다
    if (security && !security.error && security.status !== 'ok') await showSecurityDialog(security, `🛡 가져온 앱 보안 점검 · ${file.name}`);
    setTimeout(() => location.reload(), 600);
  } catch (e) {
    toast(e.message, true);
  }
});

$('#btnExport').addEventListener('click', async () => {
  // 🌐 웹 버전: 이 컴퓨터의 폴더·윈도우 프로그램 만들기가 없음 → 그 칸은 감추고, 파일은 내려받기 폴더로만
  const WEB = Boolean(window.__WEB_STANDALONE__);
  let savedDir = '';
  let savedName = '';
  // 마지막에 고른 내보내기 방식을 기억한다. 처음에는 "💼 웹 파일 1개(인터넷 없이도)" — 예전에는 열 때마다 .exe 가 골라져 있어
  // 매번 다시 골라야 했고, 모르고 눌러 프로그램 폴더가 만들어지기도 했다 (2026-12-14 센서 수업 시뮬레이션)
  let savedMode = 'offline';
  try {
    savedDir = localStorage.getItem('ide-export-dir') || '';
    // 파일 이름은 앱마다 따로 기억한다 (한 곳에 두어 다른 앱 이름이 들어 있던 것 — 2026-12-15 앱 5개 시뮬)
    savedName = localStorage.getItem(exportNameKey()) || '';
    savedMode = ['offline', 'online', 'electron'].includes(localStorage.getItem('ide-export-mode')) ? localStorage.getItem('ide-export-mode') : 'offline';
  } catch {}
  if (WEB) { savedDir = ''; if (savedMode === 'electron') savedMode = 'offline'; }
  const autoRun = Boolean(state.exportAutoRun);
  state.exportAutoRun = false;
  const defaultName = savedName || state.layout?.name || $('#projectSel')?.value || 'webapp';
  // 창 차례 (초보 선생님 흐름 검증 2026-12-22): ① 만든 결과는 맨 위에 (예전에는 창 맨 아래라 굴려야 보였음)
  // ② 늘 쓰는 것(파일 이름·[지금 파일 만들기])만 펼쳐 두고, 다른 방법·저장할 곳은 "다른 방법으로 만들기"에 접어 둠
  const moreOpen = savedMode !== 'offline' || Boolean(savedDir);
  const pending = dialog('💾 앱을 파일 하나로 내보내기', `
    <div id="expDoneBox"></div>
    <button type="button" class="share-card best" id="expToShare" style="width:100%;margin-bottom:8px">
      <span class="share-card-ic">📲</span>
      <span class="share-card-tx"><b>학생 휴대폰에 나눠 주기 (https 주소 · QR)</b><br>
        <span class="muted" id="expShareWhy">카메라·센서·블루투스를 쓰는 앱은 파일로 보내면 <b>휴대폰</b>에서 안 켜져요. 여기서 주소와 QR 을 만들어요.<br>노트북·컴퓨터(크롬·엣지)는 아래 파일 하나로도 됩니다. 블루투스 장치는 아이폰·아이패드에서는 어떤 방법으로도 연결되지 않아요(안드로이드·윈도우·크롬북·맥의 크롬·엣지만).</span></span>
    </button>
    <div id="expPinNote" hidden></div>
    <div id="expSheetsNote" hidden></div>
    <div id="expLocalBox" class="wf-fold" style="margin-bottom:8px">
      <span class="muted small-note">🔍 이 앱을 파일 하나로 열 수 있는지 살펴보는 중…</span>
    </div>
    <label style="display:grid;gap:4px;margin-bottom:10px">
      <span><b>📄 파일 이름</b> <span class="muted small-note">(이 이름으로 저장돼요)</span></span>
      <input type="text" id="expFileName" value="${esc(defaultName)}" placeholder="예: 수행평가 관리">
    </label>
    <details class="exp-more"${moreOpen ? ' open' : ''}>
      <summary>다른 방법으로 만들기${WEB ? '' : ' · 저장할 곳 고르기'} <span class="muted small-note" id="expModeNow"></span></summary>
      <div class="exp-more-body">
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="expMode" value="offline" ${savedMode === 'offline' ? 'checked' : ''}>
          <span><b>💼 파일 하나 — 인터넷 없이도 열려요</b> <span class="muted small-note">(추천)</span><br><span class="muted small-note">필요한 것을 모두 파일 하나에 넣어요. 인터넷 없는 교실 컴퓨터에서도 열리고, 메신저·USB 로 파일 하나만 주면 돼요.</span></span></label>
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="expMode" value="online" ${savedMode === 'online' ? 'checked' : ''}>
          <span><b>🌐 파일 하나 — 작게</b><br><span class="muted small-note">파일이 작아 메일·메신저로 보내기 좋아요. 앱이 인터넷에서 받아 쓰는 것(그래프·글꼴 등)이 있으면 열 때 인터넷이 있어야 해요 — 위 "파일 하나로 열 수 있나요"를 보세요.</span></span></label>
        ${WEB ? '' : `<label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="expMode" value="electron" ${savedMode === 'electron' ? 'checked' : ''}>
          <span><b>🖥️ 윈도우 프로그램으로</b><br><span class="muted small-note">두 번 눌러 여는 프로그램 폴더를 만들어요. 크고 만드는 데 오래 걸려요. 보통은 위의 파일 하나면 충분해요.</span>
            <label style="display:flex;gap:6px;align-items:center;margin-top:4px;font-size:12px"><input type="checkbox" id="expElectronOffline" checked> 글꼴 등도 함께 넣기 (인터넷 없는 교실 컴퓨터용)</label>
          </span></label>
        <label style="display:grid;gap:4px">
          <span><b>📂 저장할 곳</b> <span class="muted small-note">(비워 두면 이 컴퓨터의 내려받기 폴더에 받아요)</span></span>
          <span style="display:flex;gap:6px">
            <input type="text" id="expOutputDir" class="mono" style="flex:1" value="${esc(savedDir)}" placeholder="비워 두면 내려받기 폴더">
            <button type="button" class="btn small" id="btnExpPickDir">📁 폴더 고르기</button>
            <button type="button" class="btn small ghost" id="btnExpResetDir" title="내려받기 폴더로 되돌리기">비우기</button>
          </span>
        </label>`}
      </div>
    </details>
    <div class="actions" style="margin-top:10px;flex-wrap:wrap">
      <button type="button" class="btn primary" id="btnExportNow">📦 지금 파일 만들기</button>
      <button type="button" class="btn small" id="btnExportVerify">✅ 만들기 전에 앱 점검하기</button>
      <span id="expResult" class="small-note"></span>
    </div>`, '닫기');
  // 접어 둔 "다른 방법" 옆에 지금 고른 방법을 한마디로
  const modeWord = { offline: '', online: '지금: 작게', electron: '지금: 윈도우 프로그램' };
  const showModeNow = () => {
    const el = $('#expModeNow');
    if (!el) return;
    const mode = document.querySelector('input[name="expMode"]:checked')?.value || 'offline';
    const dir = ($('#expOutputDir')?.value || '').trim();
    el.textContent = [modeWord[mode], dir ? '저장할 곳을 따로 정함' : ''].filter(Boolean).join(' · ');
  };
  document.querySelectorAll('input[name="expMode"]').forEach((r) => r.addEventListener('change', showModeNow));
  $('#expOutputDir')?.addEventListener('input', showModeNow);
  showModeNow();
  $('#dlg').classList.add('wide');
  $('#expToShare')?.addEventListener('click', () => { $('#dlg').classList.remove('wide'); openShare(); });

  const renderLocalCheck = async () => {
    const box = $('#expLocalBox');
    if (!box) return;
    try {
      const lc = await api('GET', '/api/export/check');
      const icon = lc.status === 'local-ready' ? '🟢' : lc.status === 'internet-needed' ? '🟡' : '🔴';
      const border = lc.status === 'local-ready' ? 'var(--ok)' : lc.status === 'internet-needed' ? 'var(--accent)' : 'var(--danger)';
      box.style.borderColor = `color-mix(in srgb, ${border} 55%, var(--line))`;
      box.innerHTML = `
        <div class="actions" style="justify-content:space-between;flex-wrap:wrap">
          <b>${icon} 파일 하나로 열 수 있나요? ${esc(lc.label)}</b>
          ${!lc.canRunLocally ? `<button type="button" class="btn small primary" id="btnExpFixLocal">🩺 파일 하나로 열리게 AI 에게 고치기</button>` : ''}
        </div>
        ${lc.issues?.length ? `<ul class="reorg-list" style="max-height:150px;overflow:auto;margin-top:6px">${lc.issues.map((i) => `
          <li><span class="badge-soft" style="color:${i.level === 'error' ? 'var(--danger)' : 'inherit'}">${i.level === 'error' ? '파일로는 안 열림' : '인터넷 필요'}</span>
            <b>${esc(region(i.region)?.title || i.region)}</b> — ${esc(i.detail)} <span class="muted">(${esc(i.fix)})</span></li>`).join('')}</ul>`
          : '<p class="muted small-note" style="margin:4px 0 0">내보낸 파일을 두 번 눌러 바로 열면 돼요.</p>'}`;
      $('#btnExpFixLocal')?.addEventListener('click', async (ev) => {
        const b = ev.currentTarget;
        const targets = [...new Set(lc.issues.filter((i) => i.level === 'error' && region(i.region)).map((i) => i.region))];
        if (!targets.length) return toast('AI 가 고칠 수 있는 칸이 없어요', true);
        b.disabled = true;
        b.textContent = `🩺 ${targets.length}칸을 고치는 중…`;
        for (const rid of targets) {
          const myIssues = lc.issues.filter((i) => i.level === 'error' && i.region === rid);
          const req = `이 앱은 서버 없이 로컬 HTML 파일 1개로 단독 실행되어야 합니다. 다음 서버/CORS 의존 코드를 모두 제거하고 브라우저 localStorage 또는 IndexedDB로 동작하도록 수정하세요:\n${myIssues.map((x) => `- ${x.detail}: ${x.fix}`).join('\n')}`;
          await generateRegion(rid, req, '로컬 단독 실행 호환성 자동 전환', { review: false });
        }
        toast('고쳤어요. 파일 하나로 열 수 있는지 다시 살펴볼게요');
        await renderLocalCheck();
      });
    } catch (e) {
      box.innerHTML = `<span class="err small-note">파일 하나로 열 수 있는지 살펴보지 못했어요: ${esc(e.message)}</span>`;
    }
  };
  renderLocalCheck();

  $('#btnExportVerify')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    $('#expResult').textContent = '점검 중…';
    try {
      const vr = await api('POST', '/api/verify', { runBrowser: true });
      const vc = countVerifyIssues(vr);
      $('#expResult').innerHTML = vc.totalErrors === 0
        ? (vr.browser
          ? `<span class="ok">✅ 찾은 문제 없음 · 눌러 보는 점검 ${vc.testPass}/${vc.testsTotal} 통과</span>`
          : `<span>🟡 글로 하는 검사에서는 문제를 못 찾았어요 · 눌러 보는 점검은 하지 못했어요 (미리보기에서 직접 눌러 보세요)</span>`)
        : `<span class="err">⚠ 문제 ${vc.totalErrors}건 발견 (위쪽 "✅ 점검"에서 저절로 고칠 수 있어요)</span>`;
    } catch (e) {
      $('#expResult').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    }
    b.disabled = false;
  });

  $('#expOutputDir')?.addEventListener('input', () => {
    try { localStorage.setItem('ide-export-dir', ($('#expOutputDir')?.value || '').trim()); } catch {}
  });
  $('#expFileName')?.addEventListener('input', () => {
    try { localStorage.setItem(exportNameKey(), ($('#expFileName')?.value || '').trim()); } catch {}
  });
  $('#btnExpResetDir')?.addEventListener('click', () => {
    if ($('#expOutputDir')) $('#expOutputDir').value = '';
    try { localStorage.removeItem('ide-export-dir'); } catch {}
    showModeNow();
  });
  $('#btnExpPickDir')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    b.textContent = '고르는 중…';
    try {
      const r = await api('POST', '/api/export/pick-folder', { initial: ($('#expOutputDir')?.value || '').trim() });
      if (r.path && $('#expOutputDir')) {
        $('#expOutputDir').value = r.path;
        try { localStorage.setItem('ide-export-dir', r.path); } catch {}
        showModeNow();
      }
    } catch (e) {
      toast(e.message, true);
    }
    b.disabled = false;
    b.textContent = '📁 폴더 고르기';
  });

  $('#btnExportNow')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    const mode = document.querySelector('input[name="expMode"]:checked')?.value || 'offline';
    const offline = mode === 'offline' || (mode === 'electron' && Boolean($('#expElectronOffline')?.checked));
    const outputDir = ($('#expOutputDir')?.value || '').trim();
    const fileName = ($('#expFileName')?.value || '').trim();
    try {
      localStorage.setItem('ide-export-dir', outputDir);
      localStorage.setItem(exportNameKey(), fileName);
      localStorage.setItem('ide-export-mode', mode);
    } catch {}
    b.disabled = true;
    b.textContent = mode === 'electron' ? '⏳ 윈도우 프로그램 폴더 만드는 중…' : offline ? '⏳ 파일 하나로 묶는 중…' : '⏳ 파일 만드는 중…';
    try {
      const r = await api('POST', '/api/export', { mode, offline, outputDir, fileName });
      const sizeText = r.bytes >= 1024 * 1024 ? `${(r.bytes / 1024 / 1024).toFixed(2)} MB` : `${Math.max(1, Math.round(r.bytes / 1024))} KB`;
      const failed = r.report?.failed?.length ? ` · ⚠ 인터넷에서 못 받은 것 ${r.report.failed.length}개` : '';
      const doneBox = $('#expDoneBox');
      if (doneBox) {
        if (r.mode === 'electron') {
          doneBox.innerHTML = `<div class="wf-fold exp-done" style="border-color:color-mix(in srgb, var(--ok) 55%, var(--line))">
            <b class="ok">✅ 윈도우 프로그램 폴더를 만들었어요 (앱 크기 ${sizeText}${r.report ? `, 함께 넣은 글꼴·부품 ${r.report.downloaded.length}개` : ''}${failed})</b>
            <div class="mono muted small-note" style="margin:4px 0 6px;word-break:break-all">${esc(r.path)}</div>
            <p class="muted small-note" style="margin:0 0 8px">폴더 안의 <b>실행하기.bat</b> 을 두 번 누르면 열려요. 파일 하나(.exe)로 만들려면 아래 단추를 눌러 주세요.</p>
            <div class="actions" style="flex-wrap:wrap">
              <button type="button" class="btn small primary" id="btnExpBuildExe">🔨 .exe 파일 하나로 만들기</button>
              <button type="button" class="btn small" id="btnExpOpenElectron">📂 저장 폴더 열기</button>
            </div>
            <div id="expExeResult" class="small-note" style="margin-top:8px"></div>
          </div>${securitySummaryHtml(r.security)}`;
          bindSummary(doneBox, r.security);
          $('#btnExpOpenElectron')?.addEventListener('click', () => api('POST', '/api/open-folder', { target: 'electron', dir: r.path }).catch((e) => toast(e.message, true)));
          $('#btnExpBuildExe')?.addEventListener('click', async (ev2) => {
            const eb = ev2.currentTarget;
            const resBox = $('#expExeResult');
            eb.disabled = true;
            eb.textContent = '⏳ .exe 만드는 중… (처음에는 1~3분)';
            if (resBox) resBox.innerHTML = '<span class="muted">필요한 프로그램을 받아 .exe 를 만드는 중이에요. 창을 닫지 말고 잠시만 기다려 주세요…</span>';
            try {
              const built = await api('POST', '/api/export/electron/build-exe', { outputDir: r.outputDir || outputDir });
              const exeMb = (built.bytes / 1024 / 1024).toFixed(1);
              if (resBox) {
                resBox.innerHTML = `<b class="ok">✅ .exe 파일을 만들었어요: ${esc(built.exeName)} (${exeMb} MB)</b>
                  <div class="mono muted small-note" style="margin:4px 0;word-break:break-all">${esc(built.exePath)}</div>
                  <div class="actions" style="margin-top:6px;flex-wrap:wrap">
                    <a class="btn small primary" href="${esc(built.downloadUrl)}" download>⬇ .exe 파일 바로 다운로드</a>
                    <button type="button" class="btn small" id="btnExpOpenExeDir">📂 .exe 폴더 열기</button>
                  </div>`;
                $('#btnExpOpenExeDir')?.addEventListener('click', () => api('POST', '/api/open-folder', { target: 'electron-dist', dir: built.outDir }).catch((e) => toast(e.message, true)));
              }
              toast(`.exe 파일을 만들었어요: ${built.exeName}`);
            } catch (e) {
              if (resBox) resBox.innerHTML = `<span class="err">✗ .exe 를 만들지 못했어요: ${esc(e.message)}</span>`;
              toast(e.message, true);
            }
            eb.disabled = false;
            eb.textContent = '🔨 .exe 다시 만들기';
          });
        } else {
          doneBox.innerHTML = `<div class="wf-fold exp-done" style="border-color:color-mix(in srgb, var(--ok) 55%, var(--line))">
            <b class="ok">✅ 파일을 만들었어요 (${sizeText}${r.report ? `, 함께 넣은 글꼴·부품 ${r.report.downloaded.length}개` : ''}${failed})</b>
            ${WEB ? '' : `<div class="mono muted small-note" style="margin:4px 0 8px;word-break:break-all">${esc(r.path)}</div>`}
            ${outputDir ? '' : `<p class="muted small-note" style="margin:0 0 6px">⬇ 이 기기의 <b>내려받기 폴더</b>에${WEB ? '' : '도'} 받아 두었어요.</p>`}
            <div class="actions" style="flex-wrap:wrap">
              <a class="btn small primary" id="btnExpDownload" href="${esc(r.downloadUrl || '/api/export/download?file=index.html')}" download>⬇ ${outputDir ? '' : '한 번 더 '}내려받기</a>
              ${WEB ? '' : '<button type="button" class="btn small" id="btnExpOpenFolder">📂 저장 폴더 열기</button>'}
              <a class="btn small" href="/preview" target="_blank" rel="noopener">🌐 새 탭에서 실행</a>
            </div>
          </div>${securitySummaryHtml(r.security)}`;
          bindSummary(doneBox, r.security);
          $('#btnExpOpenFolder')?.addEventListener('click', () => api('POST', '/api/open-folder', { target: 'dist', dir: r.outputDir }).catch((e) => toast(e.message, true)));
          // 저장 폴더를 정하지 않았으면 내려받기 폴더에도 바로 받는다 (예전에는 제작기 폴더에만 있어 "다운로드"를 따로 눌러야 했다)
          const dl = $('#btnExpDownload');
          if (!outputDir && dl) dl.click();
          // 누른 단추에 초점이 남으면 Enter 한 번에 또 받아진다 → 초점은 닫기 단추로
          dl?.addEventListener('click', () => setTimeout(() => $('#dlgOk')?.focus(), 0));
        }
      }
      // 결과는 창 맨 위에 있다 → 굴리지 않아도 보이게 맨 위로
      if ($('#dlgContent')) $('#dlgContent').scrollTop = 0;
      setTimeout(() => $('#dlgOk')?.focus(), 0);
      toast(`파일을 만들었어요 (${sizeText}): ${r.file}`);
    } catch (e) {
      toast(e.message, true);
    }
    b.disabled = false;
    b.textContent = '📦 지금 파일 만들기';
  });

  // 🔑 선생님 화면이 있는 앱은 처음 내보낼 때 잠금 숫자를 정한다 — 미리 알려 둔다 (예전에는 예고 없이 숫자 창이 떴다)
  api('GET', '/api/teacher-lock').then((st) => {
    const box = $('#expPinNote');
    if (!box || !st?.needed || st.set) return;
    box.hidden = false;
    box.className = 'wf-fold';
    box.style.marginBottom = '8px';
    box.innerHTML = '<span class="small-note">🔑 이 앱에는 <b>선생님 화면</b>이 있어서, 파일을 만들 때 선생님 화면을 여는 <b>숫자 4개</b>를 정해요. 학생은 이 숫자 없이 선생님 화면을 열 수 없어요.</span>';
  }).catch(() => {});
  // 🟩 구글 시트로 모으는 앱인데 시트 주소가 아직 없으면, 파일을 만들기 전에 여기서 넣게 한다 (sheets-link-ui.js)
  mountSheetsNote($('#expSheetsNote')).catch(() => {});
  // 📲 카드 글을 이 앱에 맞게: 카메라·센서·블루투스를 안 쓰는 앱에 "휴대폰에서 안 켜져요"를 늘 보여 주던 것 (웹에 올리는 판은 /api/share 가 없어 처음 글 그대로)
  if (!window.__WEB_STANDALONE__) api('GET', '/api/share').then((st) => {
    const line = shareLine(st?.uses);
    if (line && $('#expShareWhy')) $('#expShareWhy').innerHTML = line;
  }).catch(() => {});
  // 점검 창의 "📦 지금 바로 내보내기"로 열었으면 고른 방식 그대로 바로 만든다
  if (autoRun) setTimeout(() => $('#btnExportNow')?.click(), 60);

  await pending;
  $('#dlg').classList.remove('wide');
});

const keyNote = (src, env) => (src === 'env' ? `환경변수 ${env} 사용 중` : src === 'settings' ? '저장된 키 사용 중' : '키 없음');

$('#btnSettings').addEventListener('click', async () => {
  const s = await api('GET', '/api/settings');
  // 처음 켠 컴퓨터: 아무것도 연결하지 않았는데 "Google Gemini (키 없음)"이 골라져 있던 것 → "아직 고르지 않았어요"로 (2026-12-15 앱 5개 시뮬)
  const firstTime = !s.hasKey && s.provider === 'gemini' && !s.geminiKeySource;
  let settingsSaved = null; // 📱 휴대폰으로 보내기: 이 창을 저장한 뒤에 QR 을 만든다 (ai-transfer-ui.js)
  const pending = dialog('설정', `
    ${window.__WEB_STANDALONE__ ? '' : '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn small" id="btnUpdateOpen">🆕 제작기 새 판</button><button type="button" class="btn small" id="btnTrainingOpen">🎓 연수 모드 (기간 한정)</button></div>'}
    ${firstTime ? `<p class="set-first" id="setFirstBand">${firstBand({ web: Boolean(window.__WEB_STANDALONE__) }).html}</p>` : ''}
    ${window.__WEB_STANDALONE__ ? '<div id="aiMove"></div>' : ''}
    <label>AI 제공자
      <select id="setProvider">
        ${firstTime ? '<option value="" selected>— 아직 고르지 않았어요 —</option>' : ''}
        <option value="gemini" ${s.provider === 'gemini' && !firstTime ? 'selected' : ''}>Google Gemini</option>
        <option value="claude" ${s.provider === 'claude' ? 'selected' : ''}>Anthropic Claude</option>
        <option value="local" ${s.provider === 'local' ? 'selected' : ''}>OpenAI 호환 / 로컬 LLM (OpenAI · OpenRouter · Groq · LM Studio · Ollama)</option>
        <option value="cli" ${s.provider === 'cli' ? 'selected' : ''}>${window.__WEB_STANDALONE__ ? '💻 내 컴퓨터의 구독 AI (Claude Code · Codex · Gemini — AI 연결로)' : '💻 로컬 구독 CLI (Claude Code · Codex · Gemini CLI · Antigravity)'}</option>
      </select>
    </label>
    <div id="secCli" style="display:grid;gap:10px">
      <div id="cliDetectList" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span class="muted small-note">설치된 CLI 확인 중…</span></div>
      <label id="cliPresetRow" hidden>쓸 AI 프로그램
        <select id="setCliPreset">${(Object.values(s.cliPresets || {}).length ? Object.values(s.cliPresets) : [
          { id: 'codex', label: 'OpenAI Codex CLI (codex)' },
          { id: 'claude', label: 'Claude Code (claude)' },
          { id: 'gemini', label: 'Gemini CLI (gemini)' },
          { id: 'agy', label: 'Antigravity CLI (agy)' },
          { id: 'custom', label: '커스텀 CLI 명령' },
        ]).map((p) => `<option value="${esc(p.id)}" ${p.id === s.cliPreset ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>
      </label>
      <label>답을 기다리는 시간 <span class="muted">(칸이 많은 큰 앱은 한 번 묻는 데 몇 분 걸릴 수 있어요)</span>
        <select id="setCliTimeout">${[5, 10, 20, 30].map((m) => `<option value="${m}" ${Number(s.cliTimeoutMin || 10) === m ? 'selected' : ''}>${m}분${m === 10 ? ' (기본)' : ''}</option>`).join('')}</select>
      </label>
      <label>모델 이름 <span class="muted">(선택 — 비우면 해당 CLI 기본 구독 모델 사용)</span>
        <input type="text" id="setCliModel" class="mono" value="${esc(s.cliModel || '')}" placeholder="비워 두면 됩니다 (예: sonnet, gemini-2.5-pro)" autocomplete="off" spellcheck="false">
        <span id="cliModelWarn" class="err small-note" hidden>⚠ 여기는 모델 이름 칸이에요. 주소(http://…)는 넣지 않아요. 비워 두면 그 CLI 의 기본 모델을 씁니다.</span>
      </label>
      ${window.__WEB_STANDALONE__ ? '' : `<details><summary class="muted small-note" style="cursor:pointer">고급: 실행 명령 · 인자 직접 지정</summary>
        <div style="display:grid;gap:6px;margin-top:6px">
          <button type="button" class="btn small" data-cli-pick="custom" style="justify-self:start">⌨ 직접 적은 명령으로 쓰기</button>
          <label>명령어 <input type="text" id="setCliCommand" class="mono" autocomplete="off" value="${esc(s.cliCommand || '')}" placeholder="비워 두면 됩니다"></label>
          <label>인자 <input type="text" id="setCliArgs" class="mono" autocomplete="off" value="${esc(s.cliArgs || '')}" placeholder="비워 두면 됩니다"></label>
        </div>
      </details>`}
      <p class="muted small-note" style="margin:0">${window.__WEB_STANDALONE__ ? '이 컴퓨터에 켠 <b>AI 연결</b>을 거쳐, 로그인된 구독 AI 가 앱을 만듭니다. 따로 키나 요금을 넣지 않아요. AI 는 글로만 답하고 이 컴퓨터의 파일·명령은 쓰지 않아요.' : '이 컴퓨터에 설치하고 로그인한 AI 프로그램(구독 계정)으로 앱을 만듭니다. 따로 키나 요금을 넣지 않아요.'} (여러 칸을 한꺼번에 만들지 않고 차례로 만듭니다)</p>
    </div>
    <div id="secLocal" style="display:grid;gap:12px">
      <label>서버 주소 (OpenAI 호환)
        <span style="display:flex;gap:6px;flex-wrap:wrap">
          <input type="text" id="setLocalUrl" class="mono" style="flex:1;min-width:180px" value="${esc(s.localUrl)}">
          <button type="button" class="btn small" data-preset="${esc(s.localPresets.openai)}">OpenAI</button>
          <button type="button" class="btn small" data-preset="${esc(s.localPresets.openrouter)}">OpenRouter</button>
          <button type="button" class="btn small" data-preset="${esc(s.localPresets.groq)}">Groq(무료)</button>
          <button type="button" class="btn small" data-preset="${esc(s.localPresets.lmstudio)}">LM Studio</button>
          <button type="button" class="btn small" data-preset="${esc(s.localPresets.ollama)}">Ollama</button>
        </span>
      </label>
      <label>API 키 <span class="muted">(OpenAI·OpenRouter·Groq 등 클라우드용, 로컬은 비워 둠 · ${keyNote(s.localKeySource, 'OPENAI_API_KEY')})</span>
        <input type="password" id="setLocalKey" placeholder="바꾸려면 입력 (비우면 그대로)" autocomplete="off">
      </label>
      <label>모델
        <span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <select id="setLocalModel" style="flex:1;min-width:180px">${s.localModel ? `<option>${esc(s.localModel)}</option>` : '<option value="">← 먼저 모델을 불러오세요</option>'}</select>
          <label class="muted small-note" style="display:flex;gap:4px;align-items:center" title="OpenRouter 에서 :free 무료 모델만 골라 불러옵니다"><input type="checkbox" id="chkFreeModelsOnly"> :free 만</label>
          <button type="button" class="btn" id="btnLoadLocal">모델 불러오기</button>
        </span>
      </label>
      <p class="muted" style="margin:0">OpenRouter(<span class="mono">:free</span> 모델 무료) · Groq(카드 없이 무료 티어) · OpenAI · LM Studio · Ollama 모두 지원합니다.</p>
    </div>
    <div id="secGemini" style="display:grid;gap:12px">
      <label>Gemini API 키 <span class="muted">(${keyNote(s.geminiKeySource, 'GEMINI_API_KEY')})</span>
        <input type="password" id="setGeminiKey" placeholder="바꾸려면 입력 (비우면 그대로)" autocomplete="off">
      </label>
      <label>Gemini 모델
        <span style="display:flex;gap:6px">
          <select id="setGeminiModel" style="flex:1">${s.geminiModel ? `<option>${esc(s.geminiModel)}</option>` : '<option value="">← 먼저 모델을 불러오세요</option>'}</select>
          <button type="button" class="btn" id="btnLoadModels">모델 불러오기</button>
        </span>
      </label>
      <p class="muted" style="margin:0">키는 Google AI Studio(aistudio.google.com) → Get API key 에서 발급합니다.</p>
    </div>
    <div id="secClaude" style="display:grid;gap:12px">
      <label>Claude 모델
        <select id="setModel">${s.models.map((m) => `<option ${m === s.model ? 'selected' : ''}>${m}</option>`).join('')}</select>
      </label>
      <label>Anthropic API 키 <span class="muted">(${keyNote(s.keySource, 'ANTHROPIC_API_KEY')})</span>
        <input type="password" id="setKey" placeholder="바꾸려면 입력 (비우면 그대로)" autocomplete="off">
      </label>
    </div>
    <div class="free-box">
      <label style="display:flex;gap:8px;align-items:center">
        <input type="checkbox" id="setFreeEnabled" ${s.freeMode?.enabled ? 'checked' : ''}>
        <b>🍃 무료 API 한도 절약 모드</b>
        <span class="muted small-note">(무료 키의 1분·하루 한도에 걸리지 않게 천천히, 짧게, 하나씩 묻기)</span>
      </label>
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;font-size:12px">
        <label style="display:flex;gap:4px;align-items:center">호출 간격 <input type="number" id="setFreeInterval" min="0" max="60" value="${s.freeMode?.minIntervalSec ?? 4}" style="width:54px">초</label>
        <label style="display:flex;gap:4px;align-items:center">일일 상한 <input type="number" id="setFreeDaily" min="0" max="10000" value="${s.freeMode?.dailyLimit ?? 50}" style="width:68px">회 <span class="muted">(0=무제한)</span></label>
        <label style="display:flex;gap:4px;align-items:center" title="한도에 걸리거나 AI 서버가 붐비면, 키를 넣어 둔 다른 AI 로 저절로 바꿔 묻습니다"><input type="checkbox" id="setFreeFallback" ${s.freeMode?.autoFallback !== false ? 'checked' : ''}> 한도·혼잡이면 다른 AI 로 바꿔 묻기</label>
      </div>
    </div>
    <details class="light-model" ${Object.values(s.sessionModels || {}).some((m) => m?.model) ? 'open' : ''}><summary><b>🧭🧩🧪 일마다 다른 AI 모델 쓰기</b> <span class="muted">(전체 계획 · 칸 만들기 · 점검을 서로 다른 모델로)</span></summary>
      <div class="sess-model-grid">
        <span class="muted small-note">비워 두면 위 주 모델(또는 아래 가벼운 모델)을 사용합니다.</span>
        ${[['integrated', '🧭 전체 계획·대화'], ['region', '🧩 칸 만들기'], ['verify', '🧪 점검']].map(([k, label]) => {
          const sm = s.sessionModels?.[k] || {};
          return `<div class="sess-model-row">
            <b>${label}</b>
            <select id="setSess_${k}_prov"><option value="">(주 모델)</option>${['gemini', 'claude', 'local', 'cli'].map((p) => `<option value="${p}" ${sm.provider === p ? 'selected' : ''}>${{ gemini: 'Gemini', claude: 'Claude', local: 'OpenAI/로컬', cli: window.__WEB_STANDALONE__ ? '내 컴퓨터 AI' : '로컬 CLI' }[p]}</option>`).join('')}</select>
            <input id="setSess_${k}_model" class="mono" placeholder="모델 이름 (비우면 기본)" value="${esc(sm.model || '')}">
          </div>`;
        }).join('')}
      </div></details>
    <details class="light-model" ${s.light?.model ? 'open' : ''}><summary><b>가벼운 작업용 모델</b> <span class="muted">(작업마다 다른 모델 쓰기)</span></summary>
      <div style="display:grid;gap:8px;margin-top:6px">
        <span class="muted small-note">어려운 일(계획 등)은 위의 주 모델로, 가벼운 일은 아래 모델로 보냅니다. 키·서버 주소는 위에서 정한 것을 함께 씁니다.</span>
        <span style="display:flex;gap:6px"><select id="setLightProv"><option value="">(쓰지 않음)</option>${['gemini', 'claude', 'local', 'cli'].map((p) => `<option value="${p}" ${s.light?.provider === p ? 'selected' : ''}>${{ gemini: 'Gemini', claude: 'Claude', local: 'OpenAI/로컬', cli: window.__WEB_STANDALONE__ ? '내 컴퓨터 AI' : '로컬 CLI' }[p]}</option>`).join('')}</select>
          <input id="setLightModel" class="mono" style="flex:1" placeholder="모델 이름 (예: gemini-…-flash, claude-haiku-5-5, qwen3-8b)" value="${esc(s.light?.model || '')}"></span>
        <span style="display:flex;flex-wrap:wrap;gap:10px">${[['describe', '기능 설명'], ['fix', '자동 고치기(재시도)'], ['css', '공통 CSS'], ['region', '영역 구현'], ['plan', '프로젝트 계획']].map(([k, l]) => `<label><input type="checkbox" data-route="${k}" ${s.routes?.[k] ? 'checked' : ''}> ${l}</label>`).join('')}</span>
      </div></details>
    <label style="display:flex;gap:8px;align-items:center;flex-wrap:wrap" title="칸 크기·넘침 같은 측정값은 늘 글로 보냅니다(토큰 적음). 그림은 영역 하나를 찍어 보내며 한 장에 수백~천 토큰이 듭니다">📷 영역 화면 그림을 AI 에게
      <select id="setVisual">${[['off', '보내지 않음 (측정값 글만)'], ['auto', '필요할 때만 (모양·배치 요청, 칸 문제 발견 시)'], ['always', '항상']].map(([v, l]) => `<option value="${v}" ${(s.visualMode || 'off') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${s.browserFound ? '' : `<span class="err small-note">${window.__WEB_STANDALONE__ ? '웹 버전에서는 화면을 찍을 수 없어요 (설치한 제작기에서는 돼요)' : '화면을 찍을 Edge/Chrome 을 찾지 못했습니다'}</span>`}</label>
    <label style="display:flex;gap:8px;align-items:center" title="영역마다 저장된 요청 기록(prompt-log.md) 중 최근 것들을 짧게 줄여 함께 보냅니다. 0 이면 보내지 않습니다">🕑 최근 요청 기록을 AI 에게
      <input type="number" id="setHistory" min="0" max="20" value="${s.historyCount ?? 8}" style="width:60px"><span class="muted">개까지 함께 보냄 (0 = 안 보냄)</span></label>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="setLogging" ${s.logging !== false ? 'checked' : ''}>
      작업·AI 로그 남기기 <span class="muted">(📜 로그, 보관</span><input type="number" id="setLogDays" min="1" max="365" value="${s.logKeepDays || 30}" style="width:60px"><span class="muted">일)</span></label>
    <p class="muted">${window.__WEB_STANDALONE__ ? '키는 이 브라우저의 저장 공간에만 저장됩니다. 다른 기기·다른 브라우저로는 맨 위 📱 휴대폰으로 보내기로 옮길 수 있어요 (QR, 서버를 거치지 않음).' : `키는 이 컴퓨터의 설정 파일(<span class="mono">${esc(s.settingsPath || 'settings.json')}</span>)에만 저장되고 로그에는 남지 않습니다.`}<br>${window.__WEB_STANDALONE__ ? '만든 앱은 이 브라우저 저장 공간에 있어요. 브라우저 기록을 지우면 함께 지워지니 가끔 🗂 모든 앱 보기 → "💾 모두 파일로 저장"으로 백업해 두세요.' : `지금 앱이 저장된 폴더: <span class="mono">${esc(s.projectDir)}</span>`}</p>`);

  const showSection = () => {
    const p = $('#setProvider').value;
    // 구독 CLI 에는 무료 API 한도 절약이 필요 없다 (켜 둔 것만 보이게 — 2026-12-15 앱 5개 시뮬)
    const fb = document.querySelector('.free-box');
    if (fb) fb.hidden = p === 'cli' && !$('#setFreeEnabled')?.checked;
    $('#secGemini').style.display = p === 'gemini' ? 'grid' : 'none';
    $('#secClaude').style.display = p === 'claude' ? 'grid' : 'none';
    $('#secLocal').style.display = p === 'local' ? 'grid' : 'none';
    if ($('#secCli')) $('#secCli').style.display = p === 'cli' ? 'grid' : 'none';
    // 🌐 웹 버전: 💻 내 컴퓨터 AI 를 고를 때만 이 컴퓨터의 AI 연결을 찾는다 (찾을 때 크롬이 "이 기기의 앱 접근"을 물을 수 있어서)
    if (window.__WEB_STANDALONE__ && p === 'cli' && !bridgeMounted && $('#cliDetectList')) {
      bridgeMounted = true;
      mountBridgeLink($('#cliDetectList'), { getPreset: () => $('#setCliPreset')?.value || '', setPreset: (id) => { if ($('#setCliPreset')) $('#setCliPreset').value = id; }, onChange: () => refreshQuotaBadge() });
    }
    drawFirstBand();
  };
  // 처음 켠 컴퓨터의 맨 위 띠: 고른 것에 따라 다음에 할 일을 알려 준다 (준비가 끝나면 "[저장]을 눌러야 연결돼요")
  let cliPicked = null; // 설치판: 지금 고른 구독 AI 의 상태 { label, installed, loggedIn } (drawCli 가 채움)
  const drawFirstBand = () => {
    const band = $('#setFirstBand');
    if (!band) return;
    const b = firstBand({ provider: $('#setProvider').value, web: Boolean(window.__WEB_STANDALONE__), cli: cliPicked });
    band.innerHTML = b.html;
    band.classList.toggle('ok', b.ok);
  };
  let bridgeMounted = false;
  showSection();
  $('#setProvider').addEventListener('change', showSection);
  // 📱 웹 버전: AI 설정을 QR 로 다른 기기에 보내기(이 창을 먼저 저장)·받기 (ai-transfer-ui.js)
  if (window.__WEB_STANDALONE__) mountAiTransfer($('#aiMove'), { saved: () => new Promise((ok) => { settingsSaved = ok; }), onApplied: aiSettingsApplied });
  $('#btnTrainingOpen')?.addEventListener('click', () => openTraining()); // [연수 모드]
  $('#btnUpdateOpen')?.addEventListener('click', () => openUpdate());
  if (!window.__WEB_STANDALONE__ && $('#cliDetectList')) {
    // 💻 구독 CLI 준비: Gemini CLI · Claude Code · Codex 는 ① 설치 → ② 로그인 → ③ 시험 을 버튼으로 (lib/cli-setup.js, /api/ai-bridge 와 같은 동작)
    // 설치는 관리자 권한 없이 사용자 폴더(.webapp-ide)에, 로그인은 공식 로그인 창 + 브라우저. 줄을 누르면 그 CLI 를 고른다.
    const READY_IDS = ['gemini', 'claude', 'codex'];
    let cliState = null;
    let cliAutoPicked = false;
    let cliOthers = [];
    let cliBusy = '';
    let cliPoll = null;
    const cliWait = {};
    const cliMsg = {};
    const drawCli = () => {
      const box = $('#cliDetectList');
      if (!box || !cliState) return;
      const pick = $('#setCliPreset')?.value;
      const pickedCli = cliState.find((c) => c.id === pick);
      cliPicked = pickedCli ? { label: String(pickedCli.label || '').replace(/\s*\([^)]*\)\s*$/, ''), installed: Boolean(pickedCli.installed), loggedIn: Boolean(pickedCli.loggedIn) } : null;
      drawFirstBand();
      // "✓ 사용 중"은 저장된 설정이 정말 이 AI 를 쓰고 있을 때만 (예전에는 고르기만 해도, 로그인 전에도 그렇게 보였음)
      const pickNote = (c) => {
        const n = cliPickNote({ picked: pick === c.id, installed: c.installed, loggedIn: c.loggedIn, inUse: s.provider === 'cli' && s.cliPreset === c.id && !s.cliCommand && $('#setProvider').value === 'cli' });
        return ` <span class="${n.kind === 'badge' ? 'cli-pick-badge' : n.kind === 'hint' ? 'cli-pick-hint' : `cli-pick-note ${n.kind}`}">${esc(n.text)}</span>`;
      };
      box.style.display = 'grid';
      box.innerHTML = cliState.filter((c) => READY_IDS.includes(c.id)).map((c) => {
        const job = c.job && (c.job.state === 'running' || c.job.state === 'queued');
        const step = !c.installed ? 1 : !c.loggedIn ? 2 : 3;
        const btn = job ? `<button type="button" class="btn small" disabled><span class="bridge-spin"></span>${c.job.state === 'queued' ? '설치 대기 중…' : '설치 중…'}</button>`
          : !c.installed ? `<button type="button" class="btn small primary" data-cli-do="install" data-cli="${c.id}" ${cliBusy ? 'disabled' : ''}>설치</button>`
          : !c.loggedIn ? (cliWait[c.id] ? '<button type="button" class="btn small" disabled><span class="bridge-spin"></span>기다리는 중…</button>' : `<button type="button" class="btn small primary" data-cli-do="login" data-cli="${c.id}" ${cliBusy ? 'disabled' : ''}>로그인</button>`)
          : `<button type="button" class="btn small" data-cli-do="test" data-cli="${c.id}" ${cliBusy ? 'disabled' : ''}>${cliBusy === 'test:' + c.id ? '시험 중…' : '시험'}</button>`;
        const m = cliMsg[c.id] || (job ? { t: `인터넷에서 내려받는 중입니다 (${c.size}, 1~5분).` } : c.job && c.job.state === 'error' ? { t: c.job.error, err: true }
          : cliWait[c.id] ? { t: '검은 창과 브라우저가 열려요. 브라우저에서 계정으로 로그인하고 [허용] 을 누르세요 (Gemini 는 창에 [Y/n] 이 나오면 Enter). 다 되면 여기가 저절로 바뀝니다.' } : null);
        return `<div class="cli-ready${pick === c.id ? ' picked' : ''}${step === 3 ? ' ok' : ''}" data-cli-pick="${c.id}" role="radio" aria-checked="${pick === c.id}" title="${pick === c.id ? '지금 이 AI 로 앱을 만듭니다' : '눌러서 이 AI 로 바꾸기'}">
          <span class="cli-pick-dot" aria-hidden="true"></span><span class="cli-ready-name"><b>${esc(c.label)}</b> <span class="muted">${esc(c.company)}</span>${pickNote(c)}</span>${btn}
          <span class="bridge-steps"><span class="${step > 1 ? 'done' : 'now'}">① 설치${step > 1 ? ' ✓' : ''}</span><span class="${step > 2 ? 'done' : step === 2 ? 'now' : ''}">② 로그인${step > 2 ? ' ✓' : ''}</span><span class="${step === 3 ? 'now' : ''}">③ 시험${cliMsg[c.id]?.ok ? ' ✓' : ''}</span></span>
          ${m ? `<span class="cli-ready-msg ${m.err ? 'err' : m.ok ? 'ok' : ''}">${esc(m.t)}</span>` : ''}</div>`;
      }).join('') + `<div class="cli-ready-more">${cliOthers.filter((c) => !READY_IDS.includes(c.id) && c.id !== 'custom' && (c.installed || c.id === pick)).map((c) =>
        `<button type="button" class="btn small ${c.id === pick ? 'primary' : ''}" data-cli-pick="${esc(c.id)}" title="${esc(c.path || c.note)}">${c.installed ? '✅' : '○'} ${esc(String(c.label || c.bin).replace(/\s*\([^)]*\)\s*$/, ''))} ${c.installed ? '(이 컴퓨터에 있음)' : '(없음)'}</button>`).join('')}
        ${pick === 'custom' ? '<span class="cli-pick-badge">✓ 고급 칸에 직접 적은 명령을 써요</span>' : ''}
        <button type="button" class="btn small ghost" id="btnCliRedetect" title="설치·로그인 다시 확인">↻</button>
        <span class="muted small-note">줄을 누르면 그 AI 로 앱을 만듭니다.</span></div>`;
    };
    const pollCli = () => {
      clearTimeout(cliPoll);
      for (const [id, t0] of Object.entries(cliWait)) if (Date.now() - t0 > 600000) delete cliWait[id];
      const busy = cliState && cliState.some((c) => (c.job && ['running', 'queued'].includes(c.job.state)) || (cliWait[c.id] && !c.loggedIn));
      if (!busy) return;
      cliPoll = setTimeout(() => loadCliDetect().then(pollCli), 2500);
    };
    const loadCliDetect = async (force = false) => {
      const box = $('#cliDetectList');
      if (!box) return;
      if (!cliState) box.innerHTML = '<span class="muted small-note">설치된 CLI 확인 중…</span>';
      try {
        const [bridgeSt, det] = await Promise.all([api('GET', '/api/ai-bridge'), api('GET', `/api/cli/detect${force ? '?force=1' : ''}`)]);
        if (!$('#cliDetectList')) return;
        cliState = bridgeSt.clis || [];
        cliOthers = det.clis || [];
        for (const c of cliState) if (cliWait[c.id] && c.loggedIn) { delete cliWait[c.id]; cliMsg[c.id] = { t: '로그인됐어요 ✓ [시험] 을 눌러 보세요. 열린 검은 창은 닫아도 됩니다.', ok: false }; }
        // 처음 열 때: 고른 것이 설치되지 않았고 다른 것이 깔려 있으면 깔린 것을 먼저 골라 둔다
        // (예전엔 깔리지도 않은 Codex 가 "✓ 사용 중" 으로 골라져 있어, 그대로 저장하면 쓸 수 없는 AI 로 연결됨)
        if (!cliAutoPicked && $('#setCliPreset') && $('#setProvider')?.value !== 'cli') {
          cliAutoPicked = true;
          const cur = cliState.find((c) => c.id === $('#setCliPreset').value);
          const ready = cliState.filter((c) => READY_IDS.includes(c.id) && c.installed);
          const best = ready.find((c) => c.loggedIn) || ready[0];
          if ((!cur || !cur.installed) && best) $('#setCliPreset').value = best.id;
          // 아직 아무 AI 도 연결되지 않았는데 로그인까지 된 프로그램이 있으면 그것을 먼저 보여 준다 (저장해야 바뀜)
          if (!s.hasKey && best?.loggedIn) { $('#setProvider').value = 'cli'; showSection(); }
        }
        drawCli();
      } catch (e) {
        if (!$('#cliDetectList')) return;
        box.innerHTML = `<span class="err small-note">⚠ 자동 감지 실패 (${esc(e.message)}) — 웹앱제작기 서버를 재시작한 뒤 다시 열어 주세요.</span>`;
        if ($('#cliPresetRow')) $('#cliPresetRow').hidden = false; // 고르는 곳이 사라지지 않게 목록 칸을 다시 보인다
      }
    };
    $('#cliDetectList').addEventListener('click', async (ev) => {
      if (ev.target.closest('#btnCliRedetect')) { loadCliDetect(true); return; }
      const act = ev.target.closest('[data-cli-do]');
      if (act) {
        const id = act.dataset.cli;
        const what = act.dataset.cliDo;
        cliBusy = what + ':' + id;
        if (what === 'test') cliMsg[id] = { t: '물어보는 중… (10~60초)' };
        if (what === 'install') delete cliMsg[id];
        drawCli();
        try {
          // 시험은 앱을 만들 때와 같은 길로 묻는다 (how: 'build')
          const st = await api('POST', '/api/ai-bridge', { action: what, cli: id, ...(what === 'test' ? { how: 'build' } : {}) });
          cliState = st.clis || cliState;
          if (what === 'login') { cliWait[id] = Date.now(); delete cliMsg[id]; }
          if (st.test) cliMsg[id] = st.test.ok ? { t: `✓ 앱을 만들 때와 같은 방식으로 답했어요 (${(st.test.ms / 1000).toFixed(1)}초): ${st.test.text}`, ok: true } : { t: st.test.error, err: true };
          if ($('#setCliPreset')) $('#setCliPreset').value = id;
        } catch (e) {
          cliMsg[id] = { t: e.message, err: true };
        }
        cliBusy = '';
        drawCli();
        pollCli();
        return;
      }
      const b = ev.target.closest('[data-cli-pick]');
      if (b && $('#setCliPreset')) { $('#setCliPreset').value = b.dataset.cliPick; drawCli(); }
    });
    $('#setCliPreset')?.addEventListener('change', drawCli);
    $('#secCli')?.querySelector('details [data-cli-pick="custom"]')?.addEventListener('click', () => { $('#setCliPreset').value = 'custom'; drawCli(); toast('직접 적은 명령으로 써요. 아래 명령어·인자 칸을 채워 주세요'); });
    // 모델 이름 칸에 주소가 들어가면(다른 칸 값이 잘못 들어온 경우 등) 바로 알려 주고, 저장할 때 비움
    const cm = $('#setCliModel');
    const checkCliModel = () => { if (cm) $('#cliModelWarn').hidden = !/:\/\/|\s/.test(cm.value.trim()); };
    cm?.addEventListener('input', checkCliModel);
    checkCliModel();
    loadCliDetect(false);
  }

  // 모델 목록을 불러와 select 를 채우는 공용 처리
  const loadInto = (btnSel, selectSel, url, payload, pick) =>
    $(btnSel).addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = '불러오는 중…';
      try {
        const { models } = await api('POST', url, payload());
        if (!models.length) throw new Error('쓸 수 있는 모델이 없습니다');
        const current = $(selectSel).value || pick(models);
        $(selectSel).innerHTML = models
          .map((m) => `<option value="${esc(m.id)}" ${m.id === current ? 'selected' : ''}>${esc(m.label === m.id ? m.id : `${m.label} (${m.id})`)}</option>`)
          .join('');
      } catch (e) {
        toast(e.message, true);
      }
      btn.disabled = false;
      btn.textContent = '모델 불러오기';
    });
  loadInto('#btnLoadModels', '#setGeminiModel', '/api/gemini/models', () => ({ apiKey: $('#setGeminiKey').value }), pickGeminiModel);
  loadInto('#btnLoadLocal', '#setLocalModel', '/api/local/models', () => ({ baseUrl: $('#setLocalUrl').value, apiKey: $('#setLocalKey').value, freeOnly: $('#chkFreeModelsOnly')?.checked }), pickOpenAiModel);
  $('#secLocal').addEventListener('click', (ev) => {
    if (ev.target.dataset.preset) $('#setLocalUrl').value = ev.target.dataset.preset;
  });

  // 설정 창이 닫힌 것을 알린다: ⚙️ AI 연결하기로 건너온 길잡이의 멈춘 창이 다시 돌아온다 (guide-ui.js)
  const settingsClosed = (saved) => document.dispatchEvent(new CustomEvent('ide:settings-closed', { detail: { saved } }));
  if (!(await pending)) { settingsSaved?.(false); settingsClosed(false); return; }
  const body = {
    provider: $('#setProvider').value,
    model: $('#setModel').value,
    geminiModel: $('#setGeminiModel').value,
    localUrl: $('#setLocalUrl').value,
    localModel: $('#setLocalModel').value,
    cliPreset: $('#setCliPreset')?.value || '',
    cliTimeoutMin: Number($('#setCliTimeout')?.value) || 10,
    cliCommand: $('#setCliCommand')?.value || '',
    cliArgs: $('#setCliArgs')?.value || '',
    cliModel: /:\/\/|\s/.test($('#setCliModel')?.value.trim() || '') ? '' : $('#setCliModel')?.value || '',
    logging: $('#setLogging').checked,
    visualMode: $('#setVisual').value,
    historyCount: Number($('#setHistory').value),
    light: { provider: $('#setLightProv').value, model: $('#setLightModel').value },
    sessionModels: Object.fromEntries(['integrated', 'region', 'verify'].map((k) => [k, { provider: $(`#setSess_${k}_prov`)?.value || '', model: ($(`#setSess_${k}_model`)?.value || '').trim() }])),
    freeMode: {
      enabled: Boolean($('#setFreeEnabled')?.checked),
      minIntervalSec: Number($('#setFreeInterval')?.value) || 0,
      dailyLimit: Number($('#setFreeDaily')?.value) || 0,
      autoFallback: Boolean($('#setFreeFallback')?.checked),
    },
    routes: Object.fromEntries([...document.querySelectorAll('[data-route]')].map((c) => [c.dataset.route, c.checked])),
    logKeepDays: Number($('#setLogDays').value) || 30,
  };
  if ($('#setKey').value.trim()) body.apiKey = $('#setKey').value.trim();
  if ($('#setGeminiKey').value.trim()) body.geminiKey = $('#setGeminiKey').value.trim();
  if ($('#setLocalKey').value.trim()) body.localKey = $('#setLocalKey').value.trim();
  const savedAs = await api('PUT', '/api/settings', body);
  state.aiProvider = body.provider || ''; state.aiFree = !!body.freeMode?.enabled;
  if (state.aiFree) state.parallelMode = false;
  refreshQuotaBadge();
  reloadPreview();
  // 구독 CLI 를 골랐는데 로그인이 안 돼 있으면 저장한 그 자리에서 알린다 (예전에는 🟢 로 보이다가 만들 때에야 영어 오류가 났음)
  if (savedAs?.aiStatus?.need === 'login') toast(`설정은 저장했어요. 다만 ${savedAs.aiStatus.hint}`, true);
  else toast('설정을 저장했습니다');
  settingsSaved?.(true);
  settingsClosed(true);
});

// 📱 다른 기기에서 AI 설정을 받아 넣었을 때 (ai-transfer-ui.js): 저장할 때와 같이 위쪽 AI 표시·한 번에 만들 칸 수를 맞춘다
function aiSettingsApplied(r) {
  state.aiProvider = r?.provider || ''; state.aiFree = Boolean(r?.freeMode);
  if (state.aiFree) state.parallelMode = false;
  refreshQuotaBadge();
}

async function refreshQuotaBadge() {
  const el = $('#quotaBadge');
  if (!el) return;
  try {
    const q = await api('GET', '/api/quota');
    const fm = q.freeMode || {};
    const ai = q.aiStatus;
    const cap = fm.enabled && fm.dailyLimit > 0 ? `/${fm.dailyLimit}` : '';
    if (ai && !ai.ready) {
      // 프로그램은 있는데 로그인만 안 된 구독 CLI 는 "로그인 필요"라고 따로 알린다 (예전에는 🟢 로 보였음)
      el.textContent = ai.need === 'login' ? '🟠 AI 로그인 필요' : '🟠 AI 연결 필요';
      el.classList.add('ai-warn');
      el.classList.remove('ai-ready', 'free-on', 'near-cap');
    } else {
      const name = ai?.label ? `${ai.label} · ` : '';
      // "오늘" 을 붙여, 자정이 지나 횟수가 다시 0 부터 세어질 때 쓴 기록이 사라진 것으로 보이지 않게 (2026-12-23 고급 모드·웹판 검증)
      el.textContent = fm.enabled ? `🟢 ${name}무료 오늘 ${q.calls}${cap}회` : `🟢 ${name}오늘 ${q.calls}회`;
      el.classList.add('ai-ready');
      el.classList.remove('ai-warn');
      el.classList.toggle('free-on', Boolean(fm.enabled));
      el.classList.toggle('near-cap', Boolean(fm.enabled && fm.dailyLimit > 0 && q.calls >= fm.dailyLimit * 0.8));
    }
    const tk = q.tokens ? ` · 토큰 약 ${(q.tokens / 1000).toFixed(1)}K` : '';
    el.title = ai?.hint ? `${ai.hint} (눌러서 AI 설정 열기)` : `현재 AI: ${ai?.label || '-'} · 오늘(${q.day}) ${q.calls}회${tk} (클릭해서 AI 설정)`;
  } catch {}
}
$('#quotaBadge')?.addEventListener('click', () => $('#btnSettings')?.click());

// ───────────── 시작 ─────────────
function syncPreviewBusy() {
  preview.contentWindow?.postMessage({ type: 'busy-regions', regions: [...state.busy] }, '*');
}
preview?.addEventListener('load', syncPreviewBusy);

function renderAll() {
  renderTopbar();
  renderDeviceSeg();
  renderCanvas();
  renderList();
  renderInspector();
  syncPreviewBusy();
  updateStartCard();
  updateResumeCard();
  syncProjectLabel();
}

// 위 "앱 고르기"의 지금 앱 글(폴더 · 앱 이름 (칸 수))을 지금 모습에 맞춘다. 처음 열 때만 그려서,
// 앱을 다 만든 뒤에도 "my-app · 내 웹앱 (0)"으로 남아 있었다 (2026-12-15 MCP 전체 검사). 서버(/api/projects)와 같은 셈: 안쪽 칸이 없는 칸 수
function syncProjectLabel() {
  const opt = $('#projectSel')?.selectedOptions?.[0];
  if (!opt || !state.layout) return;
  const n = opt.value;
  const title = String(state.layout.name || '').trim();
  const count = flatten(state.layout).filter((e) => !e.region.regions?.length).length;
  const label = title && title !== n ? `${n} · ${title} (${count})` : `${n} (${count})`;
  if (opt.textContent !== label) opt.textContent = label;
}

// ───────────── 내장 AI 검증 봇 (실시간 진행 로그 · 빠른 검증 · 2회 자가치유 · 에이전트용 리포트 복사) ─────────────
$('#btnAiQaBot')?.addEventListener('click', async () => {
  const pending = dialog('✅ 앱 점검', `<div id="qaBotBody"></div>`, '닫기');
  $('#dlg').classList.add('wide');

  const box = () => $('#qaBotBody');
  let qaBusy = false;
  let qaAborted = false;
  let qaLogs = [];
  let qaStartAt = 0;
  let qaTimer = null;
  let qaStatus = '';
  let qaRanRounds = 0;
  // 같은 문제를 되풀이해 고치지 않게 하는 기록: "한 번 더 고쳐 보기"는 앞 점검의 기록을 이어 쓴다
  let qaSeen = new Map();
  // 고친 뒤에도 그대로라 멈춰 둔 문제 수 (있으면 "한 번 더 고쳐 보기" 단추를 보여 준다)
  let qaHeld = 0;
  // ⏹ 그만하기: 기다리던 AI·점검 요청을 바로 끊는다 (예전에는 하던 일이 끝날 때까지 1분쯤 기다렸다)
  let qaCtrl = null;

  const pushLog = (line) => {
    const sec = qaStartAt ? Math.floor((Date.now() - qaStartAt) / 1000) : 0;
    const stamp = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    qaLogs.push(`[${stamp}] ${line}`);
    const pre = $('#qaLiveLog');
    if (pre) {
      pre.textContent = qaLogs.join('\n');
      pre.scrollTop = pre.scrollHeight;
    }
  };
  const stopQaTimer = () => { clearInterval(qaTimer); qaTimer = null; };
  const startQaTimer = (label) => {
    qaStatus = label;
    if (!qaStartAt) qaStartAt = Date.now();
    stopQaTimer();
    qaTimer = setInterval(() => {
      const el = $('#qaElapsed');
      if (el) el.textContent = `${elapsedWords(Math.floor((Date.now() - qaStartAt) / 1000))} 지났어요 (이번 점검 시작부터)`;
    }, 500);
  };

  const renderBot = () => {
    const r = state.verify.report;
    const c = r ? countVerifyIssues(r) : null;
    const briefing = r && !r.ok ? buildVerifyFailureBriefing(r, proj.wf?.checklist || [], qaRanRounds || 1) : null;
    const mode = proj.verifyDataMode || 'mock';
    const pro = document.body.classList.contains('pro-mode'); // 어려운 말은 전문가 모드의 풍선 도움말에만
    // 쉬운 모드: [today-list] 같은 칸 번호 대신 칸 이름
    const easyWhere = (t) => (pro ? String(t) : String(t).replace(/\[([a-z][a-z0-9-]*)\]/g, (m, id) => (region(id) ? `"${region(id).title || id}" 칸:` : m)));
    const elapsed = qaStartAt ? Math.floor((Date.now() - qaStartAt) / 1000) : 0;
    // 아직 만들지 않은(코드가 빈) 칸은 점검이 눌러 볼 것이 없어 "모두 통과"로 끝났다 (2026-12-15 MCP 전체 검사) → 따로 알린다
    const emptyLeaves = r && !qaBusy ? allRegions().filter((x) => !isContainer(x) && !hasCode(x.id)) : [];
    box().innerHTML = `
      <div class="wf-examples" style="margin-bottom:6px">
        <span class="muted small-note">📦 점검할 때 넣어 볼 자료:</span>
        <button type="button" class="wf-ex-chip ${mode === 'mock' ? 'on' : ''}" data-qa-data="mock" ${qaBusy ? 'disabled' : ''} ${pro ? 'title="가상 자료 자동 생성"' : ''}>🧪 연습용 자료 넣어 보기</button>
        <button type="button" class="wf-ex-chip ${mode === 'upload' ? 'on' : ''}" data-qa-data="upload" ${qaBusy ? 'disabled' : ''}>📎 내 자료 올리기${proj.verifyUpload ? ` (${esc(proj.verifyUpload.name)})` : ''}</button>
        <input type="file" id="qaDataInput" accept=".txt,.json,.csv,.md,.html,.pdf,.png,.jpg,.jpeg,.webp" hidden>
      </div>
      <div class="actions" style="flex-wrap:wrap;margin-bottom:8px">
        <button type="button" class="btn primary" id="qaRun2" style="white-space:normal;text-align:left" ${qaBusy ? 'disabled' : ''} ${pro ? `title="2단 검증: 빠른 검증 → 심층 시나리오 최대 ${VERIFY_MAX_ROUNDS}회"` : `title="문제가 나오면 저절로 고치고 다시 봐요 (많아야 ${VERIFY_MAX_ROUNDS}번)"`}>${qaBusy ? '🔍 점검하고 고치는 중…' : '✅ 점검 시작 (빠르게 본 뒤, 실제로 눌러 보며 꼼꼼히)'}</button>
        ${qaBusy ? `<button type="button" class="btn danger" id="qaAbort">⏹ 그만하기</button>` : ''}
        ${!qaBusy && r?.ok ? `<button type="button" class="btn primary" id="qaExportNow">📦 지금 바로 내보내기</button><button type="button" class="btn" id="qaRunMore" ${pro ? 'title="새 심층 시나리오로 더 검증"' : ''}>🔬 다른 방법으로 한 번 더 눌러 보기</button>` : ''}
      </div>
      ${qaBusy ? `<div class="wf-progress" style="margin-bottom:8px"><div class="wf-prog-head"><b>⏳ ${esc(qaStatus)}</b><span class="muted" id="qaElapsed">${elapsedWords(elapsed)} 지났어요 (이번 점검 시작부터)</span></div></div>` : qaStatus ? `<p class="small-note" style="margin:4px 0 8px"><b>${esc(qaStatus)}</b></p>` : ''}
      ${qaLogs.length ? `<pre class="log" id="qaLiveLog" style="max-height:130px;margin:0 0 8px">${esc(qaLogs.join('\n'))}</pre>` : ''}
      ${c && !qaRanRounds && !qaBusy ? `<p class="small-note muted" style="margin:0 0 6px">⏱ 아래는 <b>${state.verify.at ? `${verifyHhmm()}에 한` : '지난번'}</b> 점검 결과예요. ${!state.verify.at ? '그 뒤에 고친 것이 있으면 위 단추로 다시 점검해 주세요.' : editedSinceCheck(r) ? '<b>그 뒤에 고친 것이 있어요.</b> 위 ✅ 점검 시작으로 다시 점검해 주세요.' : '그 뒤로 고친 것은 없어요.'}</p>` : ''}
      ${!c && !qaBusy ? '<p class="small-note muted" style="margin:0 0 6px">아직 점검 결과가 없어요. 위의 <b>✅ 점검 시작</b>을 눌러 주세요.</p>' : ''}
      ${c ? `<div class="wf-kpi-row" style="margin-bottom:8px">
        <div class="wf-kpi"><b style="color:${c.totalErrors ? 'var(--danger)' : 'var(--ok)'}">${c.totalErrors}개</b><span>찾은 문제</span></div>
        <div class="wf-kpi"><b>${r.browser ? `${c.testPass}/${c.testsTotal}` : '못 눌러 봄'}</b><span>눌러 본 것 중 잘 된 것</span></div>
        <div class="wf-kpi"><b style="color:${!r.ok ? 'var(--danger)' : r.browser ? 'var(--ok)' : 'inherit'}">${!r.ok ? '고쳐야 해요' : r.browser ? '써도 돼요' : '직접 눌러 보세요'}</b><span>${qaRanRounds || qaBusy ? '점검 결과' : state.verify.at ? `${verifyHhmm()} 결과` : '지난번 결과'}</span></div>
      </div>` : ''}
      ${emptyLeaves.length ? `<p class="small-note" id="qaEmptyNote" style="margin:0 0 8px">⚠ 아직 만들지 않은 칸이 <b>${emptyLeaves.length}개</b> 있어요: ${emptyLeaves.slice(0, 4).map((x) => `"${esc(x.title || x.id)}"`).join(', ')}${emptyLeaves.length > 4 ? ' …' : ''}. 빈 칸은 점검이 눌러 볼 것이 없어요 — 그 칸을 만들거나, 필요 없으면 지워 주세요.</p>` : ''}
      ${!qaBusy && r?.ok && r.browser ? `<div class="wf-fold" style="border-color:color-mix(in srgb, var(--ok) 55%, var(--line))"><b class="ok">${qaRanRounds ? '✅ 점검을 모두 통과했어요!' : `✅ ${state.verify.at ? `${verifyHhmm()} ` : '지난번 '}점검은 모두 통과했어요`}</b><p class="muted small-note">지금 바로 내보내거나, 다른 방법으로 한 번 더 눌러 볼 수 있어요.</p></div>` : ''}
      ${!qaBusy && r?.ok && !r.browser ? `<div class="wf-fold" id="qaCodeOnlyNote"><b>🟡 ${esc(verifyVerdict(r).text)}</b><p class="muted small-note">${esc(notPressedNote(r))}</p></div>` : ''}
      ${!qaBusy && briefing ? `<div class="wf-fold" style="border-color:color-mix(in srgb, var(--danger) 55%, var(--line))">
        <b class="err">📋 아직 안 되는 것 (${briefing.reasons.length}가지)</b>
        <p class="muted small-note" style="margin:4px 0">${pro ? esc(briefing.summary) : '<b>✅ 점검 시작</b>은 아래 것을 <b>저절로 고친 뒤</b> 다시 봐요 (고친 칸은 대화칸에 남고, 마음에 들지 않으면 위쪽 <b>↩ 되돌리기</b>로 고치기 전으로 돌아갈 수 있어요). 일부러 바꿔 달라고 한 동작을 옛 점검 순서가 잡은 것 같으면, 앱은 그대로 두고 <b>점검 순서만 새로</b> 짜 보세요.'}</p>
        ${qaHeld ? `<p class="small-note" id="qaHeldNote" style="margin:4px 0"><b>⏸ 고친 뒤에도 같은 문제가 ${qaHeld}가지 그대로라서 더 고치지 않고 멈췄어요.</b> 앱이 잘못됐을 수도 있고, 점검이 틀렸을 수도 있어요. 미리보기에서 직접 눌러 보고 골라 주세요: 잘 되면 <b>점검 순서만 새로 짜기</b>, 정말 안 되면 <b>한 번 더 고쳐 보기</b>.</p>` : ''}
        <div class="actions" style="margin:4px 0 6px;flex-wrap:wrap">${qaHeld ? '<button type="button" class="btn small" id="qaRetryHeld">🩺 한 번 더 고쳐 보기</button>' : ''}<button type="button" class="btn small" id="qaRegenOnly">🔄 점검 순서만 새로 짜기 (앱은 그대로)</button></div>
        <ul class="reorg-list" style="max-height:20vh;overflow:auto">${briefing.reasons.map((x) => `<li><span class="badge-soft">${esc(x.kind)}</span> <span>${esc(easyWhere(x.text))}</span></li>`).join('')}</ul>
      </div>` : ''}
    `;
    const pre = $('#qaLiveLog');
    if (pre) pre.scrollTop = pre.scrollHeight;
  };

  // retry: "한 번 더 고쳐 보기" — 써 보는 순서는 그대로 두고(새로 짜면 같은 문제인지 알 수 없음) 멈춰 둔 문제를 한 번 더 고쳐 달라고 한다
  const runBot = async ({ autoHeal = true, forceRegen = false, retry = false } = {}) => {
    if (qaBusy) return;
    qaBusy = true;
    qaAborted = false;
    qaLogs = [];
    qaStartAt = Date.now();
    qaRanRounds = 0;
    const leafIds = allRegions().filter((x) => !isContainer(x)).map((x) => x.id);
    const dataNote = verifyDataContextNote();
    if (!retry) qaSeen = new Map();
    qaHeld = 0;
    const qaGuard = repeatGuard({ seen: qaSeen, strict: !retry });
    qaCtrl = new AbortController();
    const myCtrl = qaCtrl;
    proj.wfAbortCtrl = myCtrl; // 칸 고치기(generateRegion)도 이 신호로 끊긴다
    const sig = myCtrl.signal;
    let vr = null;
    let ranRounds = 0;
    // 끝까지 가지 않고 일찍 멈춘 까닭
    let stopNote = '';
    // 고치기 한 번의 결과를 기록 줄로 (코드가 그대로면 "고쳤어요"라고 하지 않는다)
    const logFix = (head, title, fr) => {
      const line = fixResultLine(title, fr);
      pushLog(`${line.kind === 'ok' ? '✓' : line.kind === 'same' ? 'ℹ' : '✗'} ${head} ${line.text}`);
    };
    // 점검이 저절로 고친 칸: 끝나면 대화칸에 남긴다 (예전엔 점검 창 안에만 있어 무엇이 바뀌었는지 파일을 비교해야 알았다)
    const healed = [];
    let snapTaken = false;
    const beforeHeal = async () => {
      if (snapTaken) return;
      snapTaken = true;
      await api('POST', '/api/snapshots', { label: '✅ 점검이 고치기 전', auto: true }).catch(() => {});
    };

    try {
      // ── 1단계: 빠른 검증 (문법 · 중복 ID · 영역 연결 · 로컬 호환성 · 기본 스모크) ──
      if (!forceRegen && !retry) {
        startQaTimer('1단계/2 ⚡ 앱이 열리고 버튼이 이어지는지 빠르게 보는 중…');
        renderBot();
        pushLog('⚡ [1단계: 빠르게 보기] 앱이 열리는지, 버튼이 이어지는지 봅니다…');
        await api('POST', '/api/tests/auto', { append: false }).catch(() => {});
        for (let q = 1; q <= 2; q++) {
          if (qaAborted) throw new Error('점검을 그만했어요');
          vr = await api('POST', '/api/workflow/verify-features', { runBrowser: true }, sig);
          state.verify.report = vr.report; state.verify.at = Date.now();
          proj.wf = vr.workflow;
          const qc = countVerifyIssues(vr.report);
          pushLog(`✓ [1단계 ${q}/2번째] 빠르게 보기 끝 — 찾은 문제 ${qc.totalErrors}가지, 눌러 본 것 ${qc.testPass}/${qc.testsTotal} 잘 됨`);
          if (vr.report.ok || !autoHeal || q >= 2 || qaAborted) break;
          const qFail = qaGuard(extractFailingRegions(vr.report, leafIds, state.files));
          if (!qFail.size) break;
          let qi = 0;
          for (const [rid, issues] of qFail.entries()) {
            if (qaAborted) break;
            qi++;
            const title = region(rid)?.title || rid;
            startQaTimer(`🩺 [1단계] 찾은 문제 고치는 중 ${qi}/${qFail.size} · ${title}`);
            renderBot();
            pushLog(`🩺 [1단계 고치기 ${qi}/${qFail.size}] "${title}" 칸의 문제 ${issues.length}가지를 고치는 중…`);
            const fixReq = `1단계 빠른 검증에서 이 영역(${rid})에 문제가 발견되었습니다. 로컬 단독 실행이 가능하도록 수정하세요:\n${issues.map((x) => `- ${x}`).join('\n')}${dataNote}`;
            await beforeHeal();
            const fr = await generateRegion(rid, fixReq, originalRequest(), { review: false });
            noteFix(qaGuard, rid, issues, fr);
            healed.push({ rid, ok: fr.ok && !fr.same, issue: issues[0] || '' });
            if (!qaAborted) logFix('[1단계]', title, fr);
          }
        }
      }
      if (qaAborted) throw new Error('점검을 그만했어요');

      // ── 2단계: 심층 시나리오 검증 (요구사항 기반 AI 시나리오 6~10개 + 최대 5회 자동 수정) ──
      if (retry) {
        pushLog('🩺 [한 번 더 고쳐 보기] 써 보는 순서는 그대로 두고, 멈춰 둔 문제를 한 번 더 고쳐 달라고 할게요.');
      } else {
        startQaTimer('2단계/2 🔬 실제로 써 보는 순서를 만드는 중…');
        renderBot();
        pushLog('🔬 [2단계: 꼼꼼히 눌러 보기] AI 가 화면마다 실제로 써 보는 순서를 만들고 있어요…');
        try {
          const gen = await api('POST', '/api/tests/generate', { depth: 'deep' }, sig);
          pushLog(`✓ 써 보는 순서 ${gen.tests?.length || 0}개를 만들었어요`);
        } catch (e) {
          if (qaAborted || e.name === 'AbortError') throw e;
          pushLog(`⚠ 써 보는 순서를 만들지 못했어요(${e.message}) → 기본 점검만 합니다`);
        }
      }
      if (qaAborted) throw new Error('점검을 그만했어요');

      for (let round = 1; round <= VERIFY_MAX_ROUNDS; round++) {
        if (qaAborted) throw new Error('점검을 그만했어요');
        ranRounds = round;
        qaRanRounds = round;
        startQaTimer(`2단계/2 🔬 실제로 눌러 보는 중… (${round}번째 · 많아야 ${VERIFY_MAX_ROUNDS}번)`);
        renderBot();
        pushLog(`🔬 [2단계 ${round}/${VERIFY_MAX_ROUNDS}번째] 만든 순서대로 실제로 눌러 보는 중…`);
        vr = await api('POST', '/api/workflow/verify-features', { runBrowser: true }, sig);
        state.verify.report = vr.report; state.verify.at = Date.now();
        proj.wf = vr.workflow;
        const c = countVerifyIssues(vr.report);
        pushLog(`✓ [2단계 ${round}/${VERIFY_MAX_ROUNDS}번째] 눌러 보기 끝 — 찾은 문제 ${c.totalErrors}가지, 눌러 본 것 ${c.testPass}/${c.testsTotal} 잘 됨`);
        if (vr.report.ok || !autoHeal || qaAborted) break;
        if (round >= VERIFY_MAX_ROUNDS) { stopNote = `많아야 ${VERIFY_MAX_ROUNDS}번까지만 고쳐 봐요`; break; }

        const failing = qaGuard(extractFailingRegions(vr.report, leafIds, state.files));
        qaHeld = qaGuard.held;
        // 고친 뒤에도 그대로인 문제·AI 가 그대로 둔 문제는 다시 보내지 않는다 (점검이 틀렸을 수 있다)
        const skipped = guardStopNote(qaGuard);
        if (skipped) pushLog(`⏸ ${skipped}.`);
        if (!failing.size) {
          stopNote = skipped || '어느 칸의 문제인지 알 수 없어 저절로 고치지 못했어요';
          if (!skipped) pushLog('⚠ 어느 칸의 문제인지 알 수 없어 저절로 고치기는 여기서 멈춥니다.');
          break;
        }
        let idx = 0;
        const total = failing.size;
        for (const [rid, issues] of failing.entries()) {
          if (qaAborted) break;
          idx++;
          const title = region(rid)?.title || rid;
          startQaTimer(`🩺 [2단계] 찾은 문제 고치는 중 ${idx}/${total} · ${title}`);
          renderBot();
          pushLog(`🩺 [2단계 ${round}번째 ${idx}/${total}] "${title}" 칸의 문제 ${issues.length}가지를 고치는 중…`);
          const fixReq = `2단계 심층 검증(${round}/${VERIFY_MAX_ROUNDS}차)에서 이 영역(${rid})에 문제가 발견되었습니다. 기존 기능을 유지하며 수정하세요:\n${issues.map((x) => `- ${x}`).join('\n')}${dataNote}`;
          await beforeHeal();
          const fr = await generateRegion(rid, fixReq, originalRequest(), { review: false });
          noteFix(qaGuard, rid, issues, fr);
          healed.push({ rid, ok: fr.ok && !fr.same, issue: issues[0] || '' });
          if (!qaAborted) logFix(`[2단계 ${round}번째 ${idx}/${total}]`, title, fr);
        }
      }
      reloadPreview();
      const changed = healed.some((h) => h.ok);
      qaStatus = vr?.report?.ok
        ? (vr.report.browser
          ? '✅ 빠르게 보기와 꼼꼼히 눌러 보기를 모두 통과했어요! 바로 내보내거나 다른 방법으로 한 번 더 눌러 볼 수 있어요.'
          : '🟡 글로 하는 검사는 통과했어요. 실제로 눌러 보는 검사는 하지 못했으니 미리보기에서 직접 눌러 확인해 주세요.')
        : !autoHeal
          ? '⚠ 새로 짠 순서로 눌러 봤더니 아직 안 되는 것이 있어요. 아래 목록을 봐 주세요.'
          : qaHeld || /그대로|찾지 못했|세 번째/.test(stopNote)
            ? `⏸ ${ranRounds}번 눌러 봤어요. 고친 뒤에도 같은 문제가 남아서 더 고치지 않고 멈췄어요 (점검이 틀렸을 수도 있어요). 아래에서 골라 주세요.`
            : `⚠ ${ranRounds}번 눌러 ${changed ? '보고 고쳤지만' : '봤지만'} 아직 안 되는 것이 있어요${stopNote ? ` (${stopNote})` : ''}. 아래 목록을 보고 다시 점검하거나, 대화칸에 고쳐 달라고 적어 주세요.`;
    } catch (e) {
      // ⏹ 그만하기로 끊긴 것은 오류가 아니다
      const stopped = qaAborted || e.name === 'AbortError';
      const text = stopped ? '⏹ 점검을 그만했어요. 그때까지 고친 칸은 그대로 남아 있어요.' : `❌ ${e.message}`;
      pushLog(text);
      qaStatus = text;
    }
    stopQaTimer();
    qaBusy = false;
    if (proj.wfAbortCtrl === myCtrl) proj.wfAbortCtrl = null;
    if (qaCtrl === myCtrl) qaCtrl = null;
    const fixedHere = [...new Map(healed.filter((h) => h.ok).map((h) => [h.rid, h])).values()];
    if (fixedHere.length) {
      pushLiveActivity('ok', `🩺 ✅ 점검이 칸 ${fixedHere.length}개를 저절로 고쳤어요:\n${fixedHere.map((h) => `- "${region(h.rid)?.title || h.rid}" — ${easyLine(String(h.issue).replace(/^\[[^\]]*\]\s*/, '')).slice(0, 90)}`).join('\n')}\n마음에 들지 않으면 위쪽 ↩ 되돌리기를 눌러 "✅ 점검이 고치기 전"으로 돌아갈 수 있어요.`, { session: 'integrated' });
    }
    renderBot();
  };

  box().addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.qaData) {
      proj.verifyDataMode = b.dataset.qaData;
      if (proj.verifyDataMode === 'upload') $('#qaDataInput')?.click();
      return renderBot();
    }
    if (b.id === 'qaAbort') {
      qaAborted = true;
      pushLog('⏹ 그만하기를 눌렀어요 — 바로 멈춥니다.');
      try { qaCtrl?.abort(); } catch {}
      return;
    }
    if (b.id === 'qaRetryHeld') return runBot({ autoHeal: true, retry: true });
    if (b.id === 'qaRun2') return runBot({ autoHeal: true, forceRegen: false });
    if (b.id === 'qaRunMore') return runBot({ autoHeal: true, forceRegen: true });
    if (b.id === 'qaRegenOnly') return runBot({ autoHeal: false, forceRegen: true });
    if (b.id === 'qaExportNow') { $('#dlg').close(); state.exportAutoRun = true; setTimeout(() => $('#btnExport')?.click(), 30); return; }
  });
  box().addEventListener('change', async (ev) => {
    if (ev.target.id !== 'qaDataInput') return;
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    const previewText = /^(text\/|application\/(json|xml|csv))|\.(txt|json|csv|md|html)$/i.test(file.type || file.name)
      ? (await file.text()).slice(0, 3500)
      : `(${file.type || '파일'}, ${Math.round(file.size / 1024)}KB)`;
    proj.verifyDataMode = 'upload';
    proj.verifyUpload = { name: file.name, size: file.size, preview: previewText };
    qaStatus = `📎 점검할 때 넣어 볼 자료 ${josa(`"${file.name}"`, '을/를')} 올렸어요`;
    renderBot();
  });

  renderBot();
  await pending;
  stopQaTimer();
  qaAborted = true;
  $('#dlg').classList.remove('wide');
});

// ───────────── 미리보기 하단 수정·질문 프롬프트 & 오른쪽 실시간 진행·AI 대화 패널 (PR 영구 저장) ─────────────
let liveActivities = [];
const PAGE_OPENED_AT = Date.now(); // 이 창을 연 때: 그 전에 생긴 진행 줄은 지난번 것 (도중에 멈춘 줄을 "끝났어요"라고 하지 않으려고)
let prSummaries = [];
let chatHistory = [];
let previewPromptMode = 'auto';

function fmtTime(ts) {
  if (!ts) return '';
  if (/^\d{2}:\d{2}:\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts).slice(11, 19);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}
function applyChatMemory(mem) {
  if (!mem) return;
  prSummaries = Array.isArray(mem.prs) ? mem.prs : [];
  // at: 줄이 생긴 때(숫자). 화면의 ts 는 "09:59:45" 같은 글이라, 지난번에 남은 진행 줄인지 가릴 때는 at 을 본다 (chatflow.js cutRunLineKind)
  liveActivities = (Array.isArray(mem.items) ? mem.items : []).map((it) => ({ ...it, at: Date.parse(it.ts) || 1, ts: fmtTime(it.ts) }));
  chatHistory = liveActivities
    .filter((a) => a.kind === 'user' || a.kind === 'ai')
    .slice(-10)
    .map((a) => ({ role: a.kind === 'user' ? 'user' : 'assistant', text: a.text }));
  renderLivePanel();
}
async function loadChatMemory() {
  try {
    const mem = await api('GET', '/api/chat/memory');
    applyChatMemory(mem);
  } catch {}
}
// ───────────── ⏹ 그만 고치기 (대화에서 시작한 고치기를 멈춤) ─────────────
// 대화칸 머리의 "고치는 중 3/11" 옆에 단추 하나 (#btnChatStop). 누르면 지금 고치던 칸의 요청을 끊고(서버가 AI 를 멈추고 저장하지 않음)
// 남은 칸은 시작하지 않는다. 예전에는 대화에서 시작한 여러 칸 고치기를 멈출 길이 없어, 칸마다 1~3분씩 끝까지 기다려야 했다
// (초보 선생님 흐름·수업 현장 검증 2026-12-22~23). 만들기 흐름(길잡이·자동 제작·✅ 점검)의 멈춤은 그쪽 창에 따로 있다.
// 칸 고치기(generateRegion)가 proj.wfAbortCtrl 의 신호를 함께 쓰므로 그 자리에 건다 (대화 고치기와 만들기 흐름은 함께 돌지 않는다)
// 고치기가 겹쳐 돌면(계획이 도는 동안 다른 줄의 ↻ 다시 하기) 같은 멈춤 신호를 함께 쓴다 — 단추 하나로 모두 멈춘다
let chatStopCtrl = null;
let chatStopUsers = 0;
// 옆에 붙는 창(🧭 길잡이의 확인 목록·만드는 중, 🎨 디자인)이 열려 있는 동안 노트북 너비에서는 대화 칸을 접어 둔다 (editor.css — 앱·대화·창 세 칸이 되지 않게).
// 그 사이에 아래 입력창으로 대화를 보내거나(show) 대화에서 시작한 고치기가 돌고 있으면(⏹ 그만 고치기가 대화 칸 머리에 있다) 대화 칸을 다시 보여 준다.
// 창이 닫히면 표시를 지워, 다음에 창을 열 때는 다시 접힌 채로 시작한다
// (classList 는 같은 값을 다시 넣거나 없는 값을 빼도 "바뀜"으로 알리므로, 정말 달라질 때만 고친다 — 안 그러면 아래 지켜보기가 끝없이 돈다)
function syncDockChat(show = false) {
  const b = document.body.classList;
  const on = b.contains('dock-chat');
  if (!b.contains('gd-docked') && !b.contains('ds-docked')) { if (on) b.remove('dock-chat'); return; }
  if (!on && (show || (chatStopCtrl && !chatStopCtrl.signal.aborted))) b.add('dock-chat');
}
new MutationObserver(() => syncDockChat()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
function beginChatStop() {
  if (!chatStopCtrl || chatStopCtrl.signal.aborted) { chatStopCtrl = new AbortController(); chatStopUsers = 0; }
  chatStopUsers++;
  proj.wfAbortCtrl = chatStopCtrl;
  showChatStop();
  syncDockChat();
  return chatStopCtrl;
}
function endChatStop(ctrl) {
  if (ctrl !== chatStopCtrl) return; // 멈춘 뒤 새로 시작한 고치기가 있으면 그쪽 것을 건드리지 않는다
  if (--chatStopUsers > 0) return;
  if (proj.wfAbortCtrl === ctrl) proj.wfAbortCtrl = null;
  chatStopCtrl = null;
  showChatStop();
}
function showChatStop() {
  const b = $('#btnChatStop');
  if (b) b.hidden = !chatStopCtrl || chatStopCtrl.signal.aborted;
}
// 한 가지 일(한 칸 고치기·계획 세우기)을 멈출 수 있게 감싼다. fn 은 멈춤 신호를 받는다
async function withChatStop(fn) {
  const ctrl = beginChatStop();
  try {
    return await fn(ctrl.signal);
  } finally {
    endChatStop(ctrl);
  }
}
$('#btnChatStop')?.addEventListener('click', () => {
  if (!chatStopCtrl || chatStopCtrl.signal.aborted) return;
  try { chatStopCtrl.abort(); } catch {}
  showChatStop();
  setLiveState('멈추는 중…', true);
});
// liveBusy: 지금 무언가 하고 있는지. 끝난 뒤에는 "… 하는 중…" 줄을 끝난 줄로 보여 준다 (끝난 뒤에도 "확인하는 중 (1~3분)" 이 남아
// 아직 도는 줄 알았다, 2026-12-14 시뮬레이션)
let liveBusy = false;
function setLiveState(text, active = false, { busy = active } = {}) {
  const b = $('#plStateBadge');
  const was = liveBusy;
  liveBusy = Boolean(busy);
  // 일이 끝나면 위쪽 AI 알약의 오늘 횟수도 맞춘다 (질문을 여러 번 해도 새로 고치기 전에는 0회로 남아 있었다)
  if (was && !liveBusy) { setTimeout(renderLivePanel, 0); refreshQuotaBadge(); }
  if (!b) return;
  b.textContent = text;
  b.style.background = active ? 'var(--accent)' : '';
  b.style.color = active ? '#fff' : '';
}
// 할 일이 끝났을 때의 표시: 실행을 기다리는 계획이 있으면 "대기 중" 이 아니라 "계획 확인 기다림"
// (2026-12-15 시뮬레이션: 계획이 나온 뒤 배지가 "대기 중" 으로 바뀌어 끝난 줄 알고 8분 동안 승인하지 않음)
function planWaiting() {
  const pl = proj.plan;
  if (!pl?.uid || pl.ran) return false;
  return Boolean((pl.steps || []).length || [...(pl.newRegions || []), ...(pl.deleteRegions || []), ...(pl.removeRegions || []), ...(pl.featureMoves || [])].some((x) => x.enabled) || pl.layout?.enabled);
}
function idleLiveState() {
  const waiting = planWaiting();
  setLiveState(waiting ? '🙋 계획 확인 기다림' : '대기 중', waiting, { busy: false });
  $('#plStateBadge')?.classList.toggle('waiting', waiting);
}
// 펼쳐 둔 작업 기록 묶음 (다시 그려도 펼친 채로)
const openWorklogs = new Set();
document.addEventListener('toggle', (ev) => {
  const d = ev.target;
  if (!d?.matches?.('.pl-worklog')) return;
  if (d.open) openWorklogs.add(d.dataset.wl);
  else openWorklogs.delete(d.dataset.wl);
}, true);
function renderLivePanel() {
  const box = $('#plLiveLog');
  if (!box) return;
  const actionLabel = { edit: '✨ 수정', layout: '📐 배치', verify: '🤖 검증', export: '📦 내보내기', ask: '💬 질문', 'run-plan': '✅ 계획 실행', 'cancel-plan': '✕ 취소', 'focus-input': '💬 의견 입력', 'autorun-on': '⚡ 설정', 'add-memo': '📌 기억', noop: '👌 그대로', 'module-apply': '🔧 칸 고치기', 'module-reset': '↩ 되돌리기', open: '📍 열기' };
  const planDoneMap = planDone();
  const latestPlanUid = liveActivities.reduce((u, a) => planUidOf(a.options) || u, '');
  // ↩ 되돌리기 단추를 붙일 줄: 방금 고친 결과 줄 가운데 가장 아래 것
  const lastUndoIdx = liveActivities.reduce((last, a, i) => (a.kind === 'ok' && a.undo ? i : last), -1);
  const prHtml = prSummaries.map((pr) => `
    <details class="pl-pr-card">
      <summary><span>📌 ${esc(String(pr.title || "").replace(/^PR #(\d+)/, "지난 대화 묶음 $1"))}</span><span class="spacer"></span><span class="muted">${pr.itemCount || 0}건</span></summary>
      <ul>${(pr.changes || []).map((c) => `<li>${esc(easyLine(c))}</li>`).join('')}</ul>
      <div class="pl-pr-meta">
        ${(pr.regions || []).slice(0, 4).map((r) => `<span class="badge-soft">${esc(region(r)?.title || r)}</span>`).join('')}
        <span class="spacer"></span>
        <button type="button" class="btn tiny ghost" data-pr-archive="${esc(pr.id)}">📜 줄이기 전 대화 보기</button>
      </div>
    </details>`).join('');
  const pro = document.body.classList.contains('pro-mode');
  const cutTitles = cutPlanTitles(); // 도중에 멈춘 계획에서 남은 칸 (그 칸의 진행 줄을 "끝났어요"라고 하지 않는다)
  const parts = liveActivities.map((a, idx) => {
    if (!pro && /^↻ 파일 변경 감지/.test(String(a.text || ''))) return null;
    // 점검 결과 줄은 작업 기록에 접지 않는다. 멈춘 결과 줄(⏹)과 다시 하기 단추가 붙은 줄도 — 접힌 줄 안에서는 "이어서 고치기" 단추가 보이지 않는다
    // (칸마다 남는 "고치던 중에 멈췄어요" 줄은 작업 기록에 접는다 — 어느 칸이 남았는지는 계획 카드가 알려 준다)
    const stopLine = /^⏹/.test(String(a.text || '')) && !/칸은 고치던 중에 멈췄어요/.test(String(a.text || ''));
    const work = !['user', 'ai', 'err'].includes(a.kind) && !isCheckLine(a.text) && typeof a.retry !== 'function' && !stopLine;
    const html = (() => {
    if (a.kind === 'ai') {
      // 계획 카드: 실행했거나 취소했거나 지난 계획이면 누르는 단추 대신 상태만 보여 준다
      const pUid = planUidOf(a.options);
      const pState = pUid ? planCardState({ uid: pUid, done: planDoneMap, current: proj.plan, latestUid: latestPlanUid }) : 'open';
      if (pUid && pState !== 'open') {
        return `<div class="pl-item ai plan-closed" data-plan-state="${pState}">
        <div><time>${esc(fmtTime(a.ts))}</time><b>🧭 고칠 계획</b></div>
        <div class="pl-ai-text">${answerHtml(a.text)}</div>
        <div class="pl-plan-state ${pState}">${esc(PLAN_STATE_TEXT[pState])}</div>
        ${pState === 'cut' || pState === 'stopped' ? planCutHtml(pUid, { stopped: pState === 'stopped' }) : ''}
      </div>`;
      }
      // 배치 제안 카드: 이 배치로 만들기를 시작했거나 아래에 새 배치가 있으면 "만들기·다시 잡기" 단추를 치우고 상태만 (다 만든 뒤에도 눌려 앱을 통째로 다시 만들던 것)
      const lState = layoutCardState(liveActivities, idx);
      // 지난 선택지(그 뒤에 대화가 이어진 답의 선택지)는 흐리게 — 누르면 한 번 묻는다. 함께 있던 "그대로 두기"도 같이 흐리게
      const anyOld = (a.options || []).some((o) => oldOption(liveActivities, idx, o));
      const opts = (a.options || []).map((o, oi) => {
        if (lState && isLayoutOption(o)) return '';
        const asks = oldOption(liveActivities, idx, o);
        const old = anyOld && (asks || ['noop', 'focus-input'].includes(o.action));
        return `
        <button type="button" class="pl-opt-btn ${o.action === 'autorun-on' ? 'quiet' : ''}${old ? ' old' : ''}" data-pl-opt="${idx}:${oi}"${asks ? ' title="지난 선택지예요. 누르면 한 번 더 물어봐요"' : ''}>
          <b><span class="badge-soft">${actionLabel[o.action] || '▶ 선택'}</span> ${esc(o.title)}</b>
          ${o.desc ? `<span>${esc(o.desc)}</span>` : ''}
        </button>`;
      }).join('');
      const lStateHtml = lState ? `<div class="pl-plan-state ${lState === 'built' ? 'ran' : 'old'}">${esc(LAYOUT_CARD_TEXT[lState])}</div>` : '';
      const aiHead = a.replyType === 'clarify' ? '🤔 AI가 의견을 묻습니다' : a.replyType === 'plan' ? '🧭 고칠 계획' : a.replyType === 'execute' ? '✏️ 이렇게 고칠게요' : '🤖 AI 응답';
      return `<div class="pl-item ai ${a.replyType === 'clarify' || a.replyType === 'plan' ? 'clarify' : ''}">
        <div><time>${esc(fmtTime(a.ts))}</time><b>${aiHead}</b></div>
        <div class="pl-ai-text">${answerHtml(a.text)}</div>
        ${lStateHtml}
        ${opts.trim() ? `<div class="pl-opts"><span class="muted" style="font-size:11px">${lState ? '' : anyOld ? '지난 선택지예요 (새로 부탁하려면 아래 입력창에 적어 주세요):' : a.replyType === 'plan' ? '이 방향으로 진행할까요?' : a.replyType === 'clarify' ? '원하는 방향을 고르거나 아래에 직접 답하세요:' : '진행방향을 선택하세요:'}</span>${opts}</div>` : ''}
      </div>`;
    }
    // 쉬운 모드: "[세션 전달 완료 · rec-table] view.html: <div id=…>" 같은 코드 말 대신 어느 칸을 고쳤는지만
    // AI 가 코드를 그대로 둔 것(변경: 없음)까지 "고쳤어요"라고 하지 않는다 (✅ 점검이 멀쩡한 칸을 고치라고 했을 때 그랬다)
    const hand = !document.body.classList.contains('pro-mode') && handoffLine(a.text, (id) => region(id)?.title);
    if (hand) return `<div class="pl-item ${hand.same ? '' : 'ok'}"><time>${esc(fmtTime(a.ts))}</time>${esc(hand.text)}</div>`;
    // 고친 뒤 점검 한 줄: 자세한 것은 이미 있는 ✅ 점검 창에서
    if (isCheckLine(a.text)) return `<div class="pl-item ${esc(a.kind)}"><time>${esc(fmtTime(a.ts))}</time>${esc(a.text)} <button type="button" class="pl-check-btn" data-pl-check>결과 보기</button></div>`;
    // 실패 줄: 같은 일을 한 번 더 하는 단추 (시간 초과·끊김 뒤에 대화로 다시 부탁하지 않아도 되게)
    if ((a.kind === 'err' || a.kind === 'info') && typeof a.retry === 'function') return `<div class="pl-item ${a.kind}"><time>${esc(fmtTime(a.ts))}</time>${esc(a.text)} <button type="button" class="pl-check-btn" data-pl-retry="${idx}">${esc(a.retryLabel || '↻ 다시 하기')}</button></div>`;
    // 진행 줄(…하는 중): 일이 끝났거나 뒤에 다른 진행 줄이 왔으면 끝난 줄로 (시간 어림 "(1~3분)" 도 뺀다)
    if (a.kind === 'run' && (!liveBusy || liveActivities.slice(idx + 1).some((x) => x.kind === 'run'))) {
      const doneText = `${String(a.text || '').replace(/\s*\((?:한 곳에 )?[0-9~]+분(?:쯤 걸려요)?\)\s*$/, '').replace(/\s*…\s*$/, '')}${/중$/.test(String(a.text || '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*…\s*$/, '')) ? RUN_LINE_END[liveBusy ? '' : cutRunLineKind(liveActivities, idx, PAGE_OPENED_AT, cutTitles)] : ''}`;
      return `<div class="pl-item run done"><time>${esc(fmtTime(a.ts))}</time>${esc(doneText)}</div>`;
    }
    // 방금 고친 결과 줄에는 ↩ 되돌리기 단추를 바로 붙인다 (쉬운 모드에서는 ⋯ 더 보기 안이라 두 번 눌러야 했음). 가장 최근 것 하나에만
    if (a.kind === 'ok' && a.undo && idx === lastUndoIdx) return `<div class="pl-item ok"><time>${esc(fmtTime(a.ts))}</time>${esc(a.text)} <button type="button" class="pl-check-btn" data-pl-undo title="마음에 들지 않으면 고치기 전으로 돌아가요 (어느 때로 갈지 고를 수 있어요)">↩ 되돌리기</button></div>`;
    return `<div class="pl-item ${esc(a.kind)}"><time>${esc(fmtTime(a.ts))}</time>${esc(a.text)}</div>`;
    })();
    return { idx, work, html };
  }).filter(Boolean);
  // 작업 기록(진행·파일 변경·세션 전달) 줄이 이어지면 한 줄로 접는다: 마지막 줄만 보이고 눌러서 펼침 (대화가 묻히지 않게)
  let itemsHtml = '';
  for (let i = 0; i < parts.length; ) {
    if (!parts[i].work) { itemsHtml += parts[i].html; i++; continue; }
    let j = i;
    while (j < parts.length && parts[j].work) j++;
    const run = parts.slice(i, j);
    if (run.length < 2) itemsHtml += run[0].html;
    else {
      const key = String(run[0].idx) + ':' + (liveActivities[run[0].idx]?.ts || '');
      const lastText = run.at(-1).html.replace(/<time>.*?<\/time>/, '').replace(/<[^>]+>/g, '').trim(); // 이미 esc 된 글
      itemsHtml += `<details class="pl-worklog" data-wl="${esc(key)}"${openWorklogs.has(key) ? ' open' : ''}><summary><span>🔧 작업 기록 ${run.length}줄</span><span class="pl-wl-last">${lastText}</span></summary>${run.map((x) => x.html).join('')}</details>`;
    }
    i = j;
  }
  box.innerHTML = (prHtml + itemsHtml) || '<span class="muted">아래 입력창에 <b>수정 요청</b>이나 <b>질문</b>을 적으면 변경 진행 상황과 AI 답변·진행방향 선택지가 여기에 표시됩니다.</span>';
  scrollChatEnd();
}
// 휴대폰 너비에서 대화 현황 칸은 머리를 눌러 접고 펼친다 (AI 답이 오면 저절로 펼침)
$('#previewLivePanel .pl-head')?.addEventListener('click', (ev) => {
  if (ev.target.closest('button')) return;
  $('#previewLivePanel').classList.toggle('folded');
});
function pushLiveActivity(kind, text, extra = {}) {
  if (kind === 'ai' || kind === 'err') $('#previewLivePanel')?.classList.remove('folded');
  const now = new Date();
  const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  liveActivities.push({ kind, ts, at: now.getTime(), text, ...extra });
  if (liveActivities.length > 50) liveActivities.shift();
  renderLivePanel();
  if (!extra.skipPersist) {
    const screen = state.activeScreenId || '';
    api('POST', '/api/chat/memory', {
      kind,
      session: extra.session || 'integrated',
      screen,
      region: extra.region || '',
      text,
      options: extra.options,
    }).then((res) => {
      if (res?.compactedPr && res?.state) {
        applyChatMemory(res.state);
        toast(compactedToast(res.compactedPr));
      }
    }).catch(() => {});
  }
}
function renderPreviewTarget() {
  const chipEl = $('#ppTargetChip');
  const boxEl = $('#plTargetBox');
  const info = state.inspected;
  if (!info) {
    if (chipEl) chipEl.hidden = true;
    if (boxEl) boxEl.hidden = true;
    return;
  }
  const title = region(info.region)?.title || info.region;
  // 쉬운 모드에서는 "#s2-main-add" 같은 코드 이름 대신 고른 글·종류로 (2026-12-15 MCP 전체 검사)
  const pro = document.body.classList.contains('pro-mode');
  const what = pro ? esc(info.selector) : esc(pickedWords(info));
  if (chipEl) {
    chipEl.hidden = false;
    chipEl.innerHTML = `🎯 ${esc(title)} · ${what} <button type="button" id="ppClearTarget" aria-label="고른 곳 지우기" title="고른 곳 지우기" style="border:0;background:transparent;cursor:pointer;padding:0 2px">✕</button>`;
  }
  if (boxEl) {
    boxEl.hidden = false;
    boxEl.innerHTML = `<span><b>🎯 ${pro ? '선택 요소' : '고른 곳'}</b>: ${esc(title)} ${pro ? `<code class="mono">${what}</code>` : `· ${what}`}</span><button type="button" class="btn tiny ghost" id="plClearTarget">해제</button>`;
  }
}
// 보내기 방식(자동 · 💬 질문만 · ✨ 바로 수정) 고르기. 방식은 눌러 둔 채로 남으므로, 자동이 아닐 때는 입력칸 안내 글로도 알려 준다
function setPromptMode(mode) {
  previewPromptMode = ['question', 'edit'].includes(mode) ? mode : 'auto';
  document.querySelectorAll('[data-pp-mode]').forEach((b) => b.classList.toggle('on', b.dataset.ppMode === previewPromptMode));
  const btn = $('#btnPreviewPromptRun');
  if (btn) btn.textContent = previewPromptMode === 'question' ? '💬 질문하기' : previewPromptMode === 'edit' ? '✨ 수정 실행' : '✨ 전송';
  $('#previewPromptBar')?.setAttribute('data-mode', previewPromptMode);
  syncChatHint();
}
document.addEventListener('click', async (ev) => {
  if (ev.target.id === 'ppClearTarget' || ev.target.id === 'plClearTarget') {
    state.inspected = null;
    renderPreviewTarget();
  }
  const modeBtn = ev.target.closest?.('[data-pp-mode]');
  if (modeBtn) setPromptMode(modeBtn.dataset.ppMode);
  const optBtn = ev.target.closest?.('[data-pl-opt]');
  if (optBtn) {
    const [aiIdx, optIdx] = optBtn.dataset.plOpt.split(':').map(Number);
    const opt = liveActivities[aiIdx]?.options?.[optIdx];
    if (!opt) return;
    // 지난 배치 카드의 "만들기·다시 잡기"는 누르지 못한다 (화면이 다시 그려지기 전에 눌린 때를 위해 여기서도 막음)
    if (isLayoutOption(opt)) {
      const st = layoutCardState(liveActivities, aiIdx);
      if (st) { renderLivePanel(); return toast(LAYOUT_CARD_TEXT[st], true); }
      if (proj.wfBusy || proj.running) return toast('지금 만드는 중이에요. 끝난 뒤에 눌러 주세요', true);
    }
    // 지난 선택지(그 뒤에 대화가 이어진 것)는 한 번 묻고 실행한다
    if (oldOption(liveActivities, aiIdx, opt) && !(await confirmBox(`지난 선택지예요.\n"${String(opt.title || '').slice(0, 60)}"\n\n지금 실행할까요?`, '네, 실행'))) return;
    if (opt.action === 'module' && opt.module) {
      // 기능을 빼면서 그 기능을 쓰던 칸도 함께 정리 (끄기만 하면 칸에 버튼·호출이 남는다)
      const tg = (opt.targets || []).filter((id) => region(id));
      if (opt.module.on || !opt.prompt || !tg.length) return applyModuleChanges([opt.module]);
      return moduleOffWithCleanup(opt.module.id, opt.prompt, tg);
    }
    if (opt.action === 'noop') return pushLiveActivity('ok', opt.done || '👍 그대로 둘게요');
    if (opt.action === 'add-memo' && opt.lines?.length) {
      return api('POST', '/api/project/decisions/add', { lines: opt.lines }).then((r) => {
        if (r?.decisions != null) proj.decisions = r.decisions;
        pushLiveActivity('ok', r?.added ? '📌 기억해 두었어요. 다음에 고칠 때도 지켜요' : '📌 이미 기억하고 있는 규칙이에요');
      }).catch((e) => toast(e.message, true));
    }
    if (opt.action === 'module-apply') {
      if (proj.running || $('#btnPreviewPromptRun')?.disabled) return toast('지금 고치는 중이에요. 끝난 뒤에 눌러 주세요', true);
      const tg = (opt.targets || []).filter((rid) => region(rid));
      if (!tg.length) return toast('고칠 칸을 찾지 못했어요', true);
      state.mapFocus = { regions: tg, modules: [] }; // 고칠 칸을 정해 둔다 (아래 수정 요청이 이 칸들만 고침)
      return runPreviewPrompt({ overrideText: opt.prompt, overrideMode: 'edit' });
    }
    if (opt.action === 'module-reset' && opt.moduleId) {
      // 방금 고친 것을 실수로 되돌리지 않게 한 번 확인
      if (!(await confirmBox('방금 고친 내용을 지우고 처음 넣은 모양으로 되돌릴까요?', '↩ 되돌리기'))) return;
      return api('DELETE', `/api/modules/${encodeURIComponent(opt.moduleId)}/override`).then(() => {
        pushLiveActivity('ok', `↩ ${opt.moduleId} 모듈을 원래대로 되돌렸습니다`);
        reloadPreview();
      }).catch((e) => toast(e.message, true));
    }
    if (opt.action === 'build-app') return buildFromLayout();
    if (opt.action === 'relayout') return autoLayoutFromRequest(proj.wf?.workload || opt.prompt, { feedback: '지난 배치와 다르게, 더 단순하고 쪼개지지 않게 다시 잡아 주세요.' });
    if (opt.action === 'show-phone') {
      setView('design');
      // 지금 화면이 휴대폰에서 쓰지 않으면 휴대폰에서 쓰는 첫 화면으로
      const ph = wantsBreakpoint(currentScreen(), 'mobile') ? null : getScreens(state.layout).find((sc) => wantsBreakpoint(sc, 'mobile'));
      if (ph) { state.activeScreenId = ph.id; state.layout.activeScreen = ph.id; }
      state.device = 'mobile';
      state.bpView = null;
      state.path = [];
      renderAll();
      return fitCanvas();
    }
    // 제작기의 어느 곳을 여는 단추 (대화 AI 가 "어디서 하나요"에 답하며 줌): 화면 목록에 있는 단추만 대신 눌러 준다
    if (opt.action === 'open') { if (!openPlace(opt.open)) toast('이 제작기에서는 그곳을 바로 열 수 없어요. 위 막대의 ⋯ 더 보기에서 찾아 주세요.', true); return; }
    if (opt.action === 'verify') return $('#btnAiQaBot')?.click();
    if (opt.action === 'export') return $('#btnExport')?.click();
    if (opt.action === 'run-plan') {
      const pl = proj.plan;
      const nStruct = pl ? [...(pl.newRegions || []), ...(pl.deleteRegions || []), ...(pl.removeRegions || []), ...(pl.featureMoves || [])].filter((x) => x.enabled && x.valid !== false).length + (pl.layout?.enabled && pl.layout.valid ? 1 : 0) : 0;
      if (!pl || !(pl.steps?.length || nStruct)) return toast('실행할 대기 중인 계획이 없습니다', true);
      // 예전 답에 남은 "이 계획대로 실행"을 다시 누르면 지난 계획이 한 번 더 돌던 것을 막는다
      if (opt.planUid && opt.planUid !== pl.uid) return toast('지난 계획이에요. 가장 아래의 새 계획에서 골라 주세요', true);
      if (pl.ran) return toast('이 계획은 이미 실행했어요. 다시 하려면 요청을 새로 보내 주세요', true);
      return startPlanRun(`⚡ 계획대로 ${pl.steps.length + nStruct}가지를 고치는 중…`);
    }
    if (opt.action === 'autorun-on') {
      // 다음부터는 묻지 않고 바로 실행 (지우는 계획은 늘 묻는다) — 이번 계획도 바로 실행
      setAutoRun(true);
      pushLiveActivity('ok', '⚡ 다음부터는 계획을 묻지 않고 바로 실행할게요. (지우는 일은 늘 먼저 묻습니다 · 끄려면 대화칸 위의 "⚡ 바로 실행 켜짐"을 눌러 주세요)');
      const pl = proj.plan;
      if (pl && !pl.ran && (!opt.planUid || opt.planUid === pl.uid) && !planAskReason(pl)) return startPlanRun('⚡ 이번 계획도 바로 실행해요…');
      return;
    }
    if (opt.action === 'cancel-plan') {
      markPlan(proj.plan?.uid || planUidOf(liveActivities[aiIdx]?.options), 'cancelled');
      proj.plan = null;
      pushLiveActivity('ok', '✕ 계획을 취소했어요. 아무것도 바꾸지 않았습니다.', { session: 'integrated' });
      idleLiveState();
      return;
    }
    if (opt.action === 'focus-input') {
      const inp = $('#previewPromptInput');
      if (inp) { inp.value = ''; inp.focus(); inp.placeholder = '💬 수정 계획의 방향을 어떻게 바꿀지 적어 주세요…'; }
      return;
    }
    // 고치는 중에 다음 선택지를 누르면 두 일이 겹친다 → 끝난 뒤에 누르게
    if (proj.running || $('#btnPreviewPromptRun')?.disabled) return toast('지금 고치는 중이에요. 끝난 뒤에 눌러 주세요', true);
    // 되묻는 답에서 미뤄 둔 기능 켜기는 이 선택지를 고를 때 함께 한다
    (async () => {
      if (opt.modules?.length) await applyModuleChanges(opt.modules);
      runPreviewPrompt({ overrideText: opt.prompt || opt.title, overrideMode: opt.action === 'ask' ? 'question' : 'edit' });
    })();
  }
  // 고친 뒤 점검 줄의 "결과 보기": 이미 있는 ✅ 점검 창을 연다 (지난 점검 결과가 그대로 보임)
  if (ev.target.closest?.('[data-pl-check]')) return $('#btnAiQaBot')?.click();
  // 고친 결과 줄의 ↩ 되돌리기: 이미 있는 되돌리기 창을 연다 (어느 때로 돌아갈지 고르고, 달라지는 것을 먼저 봄)
  if (ev.target.closest?.('[data-pl-undo]')) return $('#btnQuickUndo')?.click();
  // ↻ 다시 하기: 한 번만 (두 번 눌러 같은 일이 두 번 돌지 않게)
  const retryBtn = ev.target.closest?.('[data-pl-retry]');
  if (retryBtn) {
    const a = liveActivities[Number(retryBtn.dataset.plRetry)];
    const fn = a?.retry;
    if (typeof fn !== 'function') return;
    a.retry = null;
    renderLivePanel();
    return fn();
  }
  const prArcBtn = ev.target.closest?.('[data-pr-archive]');
  if (prArcBtn) {
    const prId = prArcBtn.dataset.prArchive;
    api('GET', `/api/chat/memory/archive?pr=${encodeURIComponent(prId)}`).then(({ entries }) => {
      const body = (entries || []).map((e) => `<div class="pl-item ${esc(e.kind || 'ok')}"><time>${esc(fmtTime(e.ts))}</time><b>[${esc(e.session || 'chat')}${e.region ? '/' + esc(e.region) : ''}]</b> <span style="white-space:pre-wrap">${esc(e.text || '')}</span></div>`).join('') || '<p class="muted">저장된 원본 로그가 없습니다.</p>';
      const p = dialog(`📜 지난 대화 묶음 ${String(prId).replace(/\D+/g, '')} — 줄이기 전 대화 (${entries?.length || 0}줄)`, `<div style="display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow:auto">${body}</div>`, '닫기');
      $('#dlg').classList.add('wide');
      p.then(() => $('#dlg').classList.remove('wide'));
    }).catch((e) => toast(e.message, true));
  }
});
$('#btnCompactPr')?.addEventListener('click', async (ev) => {
  const b = ev.currentTarget;
  b.disabled = true;
  b.textContent = '요약 중…';
  try {
    const res = await api('POST', '/api/chat/memory/compact', { keepRecent: 4 });
    if (res.compactedPr) {
      applyChatMemory(res.state);
      toast(`📦 ${res.compactedPr.title} 로 요약하고 원본을 로그에 보관했습니다`);
    } else {
      toast('요약할 이전 기록이 충분하지 않습니다 (5건 이상일 때 요약 가능)');
    }
  } catch (e) {
    toast(e.message, true);
  }
  b.disabled = false;
  b.textContent = '📦 PR 요약';
});

// 대화에서 승인한(또는 묻지 않고 실행하는) 계획 실행: 카드 상태를 기억하고, 끝나면 점검 결과를 한 줄로 남긴다
function startPlanRun(startText) {
  const pl = proj.plan;
  if (!pl || pl.ran) return;
  pl.ran = true;
  // 계획 카드의 번호: 이어서·다시 고치는 계획(retryPlanSteps)은 처음 계획 카드에 적는다
  const cardUid = pl.baseUid || pl.uid;
  // 도중에 멈췄던 계획을 이어서 하는 것인지 (다 돈 계획의 "못 고친 것 다시 하기"는 끝나면 다시 "실행했어요")
  const wasCut = Boolean(pl.baseUid) && planDone()[cardUid] !== 'ran';
  const endState = wasCut ? 'resumed' : 'ran';
  markPlan(cardUid, 'running');
  if (pl.baseUid) planRunReopen(cardUid, (pl.steps || []).map((s) => s.target)); // 다시 고칠 칸을 "아직 안 한 곳"으로 (또 멈추면 남은 곳으로 보이게)
  else planRunStart(pl.uid, { request: pl.request || proj.request || '', steps: (pl.steps || []).filter((s) => s.enabled && s.valid).map((s) => ({ target: s.target, title: region(s.target)?.title || stepTarget(s), prompt: s.prompt })) });
  setLiveState('계획 실행 중…', true);
  pushLiveActivity('run', startText, { session: 'integrated' });
  // 규칙 메모는 "고치기 전 백업"을 남긴 뒤에 적는다: ↩ 되돌리기로 이 고치기를 취소하면 함께 적은 규칙도 없던 일이 되게
  // 앱의 주제가 통째로 바뀌는 계획이면 앱 설명·요청서도 이때 새 주제로 (칸 AI 가 옛 앱 설명을 읽지 않게, 되돌리면 함께 돌아가게)
  return runPlan({ afterBackup: async () => { await applyPlanMemo(pl); await applyPlanRetheme(pl); } }).then((out) => {
    // ⏹ 그만 고치기로 멈춘 계획: "실행했어요"가 아니라 멈춘 계획으로 남기고, 남은 곳을 이어서 고칠 수 있게 한다
    if (out?.stopped) {
      const left = out.left || [];
      if (out.restart) {
        // 아직 아무 칸도 바꾸기 전: 계획 카드를 다시 누를 수 있게 되돌린다
        pl.ran = false;
        markPlan(cardUid, '');
        pushLiveActivity('info', '⏹ 고치기를 시작하기 전에 멈췄어요. 아직 아무 칸도 바뀌지 않았어요. 다시 하려면 위 계획 카드의 "이 계획대로 실행"을 눌러 주세요.', { session: 'integrated' });
      } else {
        markPlan(cardUid, left.length ? 'stopped' : endState);
        // 남은 곳 이어서 고치기는 계획 카드 한 곳에서 (같은 단추를 두 군데 두지 않는다). 대화가 길어 카드가 목록에서 밀려났을 때만 이 줄에 단추를 붙인다
        const cardShown = liveActivities.some((a) => planUidOf(a.options) === cardUid);
        const counts = `${out.ok ? `${out.ok}곳은 고쳤고, ` : ''}${left.length ? `${left.length}곳이 남았어요.` : '남은 곳은 없어요.'}`;
        pushLiveActivity('info', `⏹ 고치기를 멈췄어요. ${counts}${left.length && cardShown ? ' 위 계획 카드의 "이어서 고치기"를 누르면 남은 곳을 마저 고쳐요.' : ''}${out.ok ? ' 고친 것이 마음에 들지 않으면 ⋯ 더 보기의 ↩ 되돌리기에서 "계획 실행 전"으로 돌아갈 수 있어요.' : ''}`, {
          session: 'integrated',
          retry: left.length && !cardShown ? () => { retryPlanSteps(pl, left.map((st) => ({ s: st })), `▶ 남은 ${left.length}곳을 이어서 고치는 중…`); } : null,
          retryLabel: `▶ 남은 ${left.length}곳 이어서 고치기`,
        });
      }
      if (out.ok) reloadPreview();
      renderAll();
      return;
    }
    markPlan(cardUid, endState);
    const failed = out?.failed || [];
    if (failed.length) {
      // 한 곳이라도 못 고쳤으면 "계획대로 고쳤어요" 라고 하지 않는다 (빠진 것을 모르고 지나가지 않게)
      const steps = failed.filter((f) => f.s);
      const same = failed.filter((f) => f.same);
      const broke = failed.filter((f) => !f.same);
      const why = [...new Set(broke.map((f) => f.error).filter(Boolean))][0] || '';
      const parts = [
        broke.length ? `못 고친 것: ${broke.map((f) => `"${f.title}"`).join(', ')}${why ? ` — ${why}` : ''}` : '',
        same.length ? `바뀐 곳이 없는 칸: ${same.map((f) => `"${f.title}"`).join(', ')} — ${UNCHANGED_NOTE}` : '',
      ].filter(Boolean);
      pushLiveActivity('err', `⚠ ${out.total}가지 가운데 ${Math.max(0, out.total - failed.length)}가지만 고쳤어요. ${parts.join(' / ')}`, {
        session: 'integrated',
        retry: steps.length ? () => retryPlanSteps(pl, steps) : null,
        retryLabel: steps.length ? `↻ 못 고친 ${steps.length}가지 다시 하기` : '',
      });
    } else pushLiveActivity('ok', '✓ 계획대로 고쳤어요. 미리보기에서 확인해 보세요.', { session: 'integrated', undo: true });
    if (!out?.verifyStopped) postCheckLine(out?.verify || null); // 확인을 멈췄으면 "점검을 하지 못했어요"라고 하지 않는다 (멈췄다는 줄이 이미 있음)
    reloadPreview();
    renderAll();
  }).catch((e) => {
    markPlan(cardUid, endState);
    pushLiveActivity('err', `✗ 계획 실행 오류: ${e.message}`, { retry: () => retryPlanSteps(pl, (pl.steps || []).filter((s) => s.enabled && s.valid).map((s) => ({ s }))) });
    toast(e.message, true);
  }).finally(() => { idleLiveState(); renderLivePanel(); });
}
// 계획 카드의 "1. [칸] 할 일" 줄. 여러 칸에 같은 일을 하는 계획(기기 맞춤 등)은 같은 문장을 칸마다 되풀이하지 않고
// 칸 이름을 한 줄에 모은다 — "1. [머리글 · 측정값 표 · 그래프] 휴대폰에 맞게…" (초보 선생님 흐름 검증 2026-12-22: 칸마다 같은 문장)
function planStepLines(items) {
  const groups = [];
  for (const it of items) {
    const g = groups.find((x) => x.desc === it.desc);
    if (g) g.labels.push(it.label);
    else groups.push({ desc: it.desc, labels: [it.label] });
  }
  return groups.map((g, i) => {
    const names = g.labels.length > 6 ? `${g.labels.slice(0, 5).join(' · ')} 외 ${g.labels.length - 5}칸` : g.labels.join(' · ');
    return `${i + 1}. [${names}] ${g.desc}`;
  });
}
// 대화가 길어져 앞부분을 묶었다는 알림 (예전: "대화가 상한선을 넘어 PR #2로 요약·아카이브되었습니다")
function compactedToast(pr) {
  const n = String(pr?.id || '').replace(/\D+/g, '');
  return `📦 대화가 길어져 앞부분을 "지난 대화 묶음${n ? ` ${n}` : ''}"으로 줄여 두었어요. 대화칸 위에서 펼쳐 볼 수 있어요`;
}
// 선생님이 읽는 줄에서 칸 ID·코드 낱말을 칸 이름·쉬운 말로 (계획 카드·요약·결정 메모·지난 대화 묶음).
// 낱말을 뺀 자리에 남는 조사·빈 괄호까지 정리한다 (public/easy-words.js 의 plainLine — "① 의 가로축", "표()를" 같은 빈 글이 남지 않게)
const PLAIN_APIS = Object.fromEntries(SKILLS.flatMap((sk) => (SKILL_NAMESPACES[sk.id] || [sk.id]).map((ns) => [ns, sk.title])));
const plainNames = () => flatten(state.layout || { regions: [] }).map((e) => [e.region.id, e.region.title]).filter(([id, title]) => id && title);
// ids: true 면 fit-chart 같은 이음표 낱말(이벤트·저장 이름)도 뺀다 — 칸 AI 에게 가는 지시 글에 쓴다
function easyLine(text, { ids = false } = {}) {
  return plainLine(text, { names: plainNames(), apis: PLAIN_APIS, ids });
}

// 계획 카드에 보일 결정 메모 바꾸기 (앞으로도 지킬 것 · 바뀐 요청과 맞지 않는 옛 규칙)
const easyMemo = (l) => {
  const t = easyLine(String(l || '').replace(/^\[[^\]]+\]\s*/, ''));
  return t.length > 60 ? `${t.slice(0, 58)}…` : t;
};
function planMemoLines(pl) {
  const m = pl?.memo;
  return [
    ...(m?.add?.length ? [`📌 실행하면 앞으로도 지킬 것으로 기억해요: ${m.add.map((l) => easyLine(l)).filter(Boolean).join(' / ')}`] : []),
    ...(m?.drop?.length ? [`🗑 이번 요청과 맞지 않는 옛 규칙 ${m.drop.length}가지를 빼요: ${m.drop.map(easyMemo).join(' / ')}`] : []),
    ...(pl?.appAbout ? [`📝 앱의 주제가 바뀌어요. 실행하면 앱 설명과 요청서도 새 주제로 다시 써요: ${easyMemo(pl.appAbout)}`] : []),
  ];
}
// 계획이 정한 결정 메모 바꾸기는 칸을 고치기 **전에** 넣는다 — 그래야 이번 실행의 칸 AI 도 옛 규칙(틀의 "5분" 등)을 보지 않고,
// 다음 작업에서 고친 것이 되돌아가지 않는다 (2026-12-14 센서 수업 시뮬레이션)
async function applyPlanMemo(pl) {
  const m = pl?.memo;
  if (!m || (!m.add?.length && !m.drop?.length)) return;
  try {
    const r = await api('POST', '/api/project/decisions/add', { lines: m.add || [], drop: m.drop || [] });
    if (r?.decisions != null) proj.decisions = r.decisions;
    const bits = [];
    if (r?.added) bits.push(`📌 앞으로도 지킬 것으로 기억했어요: ${(m.add || []).map((l) => easyLine(l)).filter(Boolean).join(' / ')}`);
    if (r?.dropped) bits.push(`🗑 이번 요청과 맞지 않는 옛 규칙 ${r.dropped}가지를 뺐어요`);
    if (bits.length) pushLiveActivity('ok', bits.join('\n'), { session: 'integrated' });
  } catch { /* 메모를 못 바꿔도 고치기는 계속 */ }
}
// 앱의 주제가 통째로 바뀌는 계획(용수철 실험 → 옴의 법칙 실험): 앱 설명과 요청서를 새 주제로 다시 쓴다 (서버 /api/guide/retheme).
// 예전에는 칸 내용만 바뀌고 앱 설명·요청서가 옛 주제로 남아, 그 뒤 AI 가 옛 주제를 읽고 "원하는 대로 됐나요?"도 옛 요청서와 견주었다
async function applyPlanRetheme(pl) {
  if (!pl?.appAbout) return;
  pushLiveActivity('run', '📝 앱의 주제가 바뀌어서, 앱 설명과 요청서부터 새 주제로 다시 쓰는 중…', { session: 'integrated' });
  try {
    const r = await api('POST', '/api/guide/retheme', { about: pl.appAbout, request: pl.request || proj.request || '' }, proj.wfAbortCtrl?.signal);
    // 화면이 들고 있는 값도 함께 바꾼다 (안 그러면 다음 배치 저장이 옛 앱 설명을 도로 덮어씀)
    if (state.layout) {
      state.layout.appPrompt = r.appPrompt;
      dropAutoParts(flatten(state.layout).map((e) => e.region)); // 서버와 같게: AI 가 옛 주제로 채운 🦴 뼈대는 버린다
    }
    proj.appPrompt = r.appPrompt;
    if (r.decisions != null) proj.decisions = r.decisions;
    guideSpecChanged(r.spec);
    const line = !r.sheet ? '📝 앱 설명을 새 주제로 바꿨어요.'
      : r.sheetOk ? `📝 앱 설명과 요청서를 새 주제로 바꿨어요${r.rewritten ? ` (요청서 카드 ${r.rewritten}장을 고쳐 씀)` : ''}. 🧭 길잡이에서 볼 수 있어요.`
        : '📝 앱 설명은 새 주제로 바꿨지만, 요청서 카드는 고쳐 쓰지 못했어요. 🧭 길잡이의 요청서에 옛 주제 카드가 남아 있으니 한 번 봐 주세요.';
    pushLiveActivity(r.sheet && !r.sheetOk ? 'err' : 'ok', line, { session: 'integrated' });
  } catch (e) {
    if (e?.name === 'AbortError' || proj.wfAborted) return; // 멈춤을 눌렀으면 알림 없이 (멈춘 것은 실행 쪽이 알림)
    pushLiveActivity('err', `📝 앱 설명을 새 주제로 바꾸지 못했어요 (${e.message}). 칸 고치기는 계속할게요.`, { session: 'integrated' });
  }
}
// ↻ 계획에서 못 고친 단계만 다시: 새 계획으로 세워 같은 길(실행 → 고친 뒤 점검)로 돌린다
// startText: 처음 줄 (도중에 멈춘 계획을 이어서 할 때는 "못 고친"이 아니라 "남은")
function retryPlanSteps(pl, failedSteps, startText = '') {
  if (proj.running) { toast('지금 다른 고치기가 진행 중이에요. 끝난 뒤 다시 눌러 주세요', true); return false; }
  // 지난번에 코드가 그대로였던 칸은 그 사실을 알려 주고 다시 시킨다 (같은 답이 또 오지 않게)
  const steps = failedSteps.map((f) => ({ ...f.s, enabled: true, valid: true, ...(f.same ? { prompt: `${f.s.prompt}\n\n[다시 하기] 지난번에 이 칸의 코드가 하나도 바뀌지 않았고, 사용자는 아직 화면에서 바뀐 것을 보지 못했습니다. 위 요청이 화면에 보이도록 코드를 실제로 고쳐 주세요.` } : {}) }));
  if (!steps.length) return toast('다시 할 단계가 없어요', true);
  // baseUid: 처음 계획 카드의 번호. 이어서·다시 고치는 계획은 카드가 따로 없으므로, 어디까지 했는지를 처음 카드에 적는다 (또 멈춰도 그 카드에서 이어서 고칠 수 있게)
  proj.plan = { ...pl, uid: `${pl.uid || 'plan'}-r${Date.now().toString(36)}`, baseUid: pl.baseUid || pl.uid || '', steps, newRegions: [], featureMoves: [], removeRegions: [], deleteRegions: [], layout: null, memo: null, appAbout: '', ran: false };
  return startPlanRun(startText || `↻ 못 고친 ${steps.length}가지를 다시 고치는 중…`);
}

// 🗺 고친 곳과 기능 지도로 이어진 곳만 다시 점검하고 결과를 대화 기록에 한 줄로 남긴다
async function recheckConnected(focus) {
  pushLiveActivity('run', '🗺 고친 곳과 이어진 곳만 다시 점검하는 중…', { session: 'integrated' });
  const vr = await runVerifySession({ focus });
  if (!vr) return null;
  postCheckLine(vr);
  return vr;
}

// 🗺 기능 지도에서 누른 곳: 입력창 위에 "📍 고칠 곳" 칩으로 보여 주고, 다음 대화에 함께 보낸다
function renderMapFocus() {
  const box = $('#mapFocusChip');
  const f = state.mapFocus;
  if (!f || (!f.regions?.length && !f.modules?.length)) { box?.remove(); return; }
  const host = $('#previewPromptInput')?.parentElement;
  if (!host) return;
  const el = box || Object.assign(document.createElement('div'), { id: 'mapFocusChip', className: 'map-focus-chip' });
  el.innerHTML = `<span>📍 고칠 곳: ${esc(f.label || [...(f.regions || []), ...(f.modules || [])].join(', '))}</span><button type="button" aria-label="고칠 곳 지우기">✕</button>`;
  el.querySelector('button').onclick = () => { state.mapFocus = null; renderMapFocus(); };
  if (!box) host.insertBefore(el, $('#ppModeSeg') || host.firstChild);
}

// 🧩 제작기 AI 가 모듈 자체를 이 프로젝트용으로 고친다 (원래 모듈은 그대로, ↩ 로 되돌리기)
// offerApply: 대화에서 모듈만 고쳤을 때, 새 설정을 실제로 켜야 하면 "앱 칸에도 반영하기" 선택지를 붙인다
// (앱 5개 시뮬레이션: 막대그래프 기능에 설정만 더하고 앱 칸은 그대로라 "고쳤어요"인데 화면이 같았다)
async function editModule(id, request, { quietFail = false, offerApply = false } = {}) {
  const name = SKILLS.find((k) => k.id === id);
  const label = name ? `${name.icon} ${name.title}` : id;
  pushLiveActivity('run', `🧩 넣은 기능 ${josa(`'${label}'`, '을/를')} 고치는 중… (고친 뒤 원래 쓰던 방법이 그대로인지 검사)`, { session: 'integrated' });
  try {
    const r = await api('POST', `/api/modules/${encodeURIComponent(id)}/edit`, { request });
    if (r.unchanged) {
      pushLiveActivity('ai', `✓ ${josa(`'${r.title || label}'`, '은/는')} 고칠 곳이 없었어요${r.summary ? `: ${easyLine(r.summary)}` : ''}`, { session: 'integrated' });
      return { ok: true, unchanged: true };
    }
    // 새 설정을 더했는데 칸이 아직 안 쓰면, 그 기능을 쓰는 칸을 고칠 선택지를 맨 앞에
    const usedIn = (r.usedIn || []).filter((rid) => region(rid));
    const apply = offerApply && r.use && usedIn.length ? {
      title: '🔧 앱 화면에도 반영하기',
      desc: `기능에 설정만 더했어요. ${usedIn.map((rid) => `"${region(rid)?.title || rid}"`).join(', ')} 칸이 그 설정을 켜야 화면이 달라져요.`,
      action: 'module-apply', targets: usedIn,
      prompt: `넣은 기능 '${r.title || label}'에 새 설정을 더했습니다: ${r.summary || ''}\n이 칸에서 그 기능을 부르는 곳이 새 설정을 켜도록 고쳐 주세요: ${r.use}\n사용자가 처음 한 요청: ${String(request).slice(0, 600)}`,
    } : null;
    // 아래 두 단추는 고르지 않아도 된다는 것을 함께 알린다 (고칠 때마다 단추 한 쌍이 남아 무엇을 눌러야 하는지 헷갈렸다, 2026-12-14 시뮬레이션)
    pushLiveActivity('ai', `✓ ${josa(`'${r.title || label}'`, '을/를')} 이 앱에 맞게 고쳤어요${r.summary ? `: ${easyLine(r.summary)}` : ''}${r.attempts > 1 ? ` (검사에서 문제가 있어 ${r.attempts - 1}번 다시 물었어요)` : ''}\n${apply ? '⚠ 아직 앱 화면은 그대로예요 — "🔧 앱 화면에도 반영하기"를 누르면 칸까지 고쳐요.' : '미리보기에서 눌러 보고, 마음에 들지 않을 때만 "↩ 원래대로"를 눌러 주세요. 아무것도 누르지 않으면 고친 그대로 써요.'}`, {
      session: 'integrated',
      replyType: 'answer',
      options: [
        ...(apply ? [apply] : []),
        { title: '👍 좋아요, 이대로', desc: '고친 그대로 둡니다. 미리보기에서 눌러 확인해 보세요.', action: 'noop', done: '👍 고친 그대로 둘게요', prompt: '' },
        { title: '↩ 원래대로 되돌리기', desc: '이 앱에서 고친 내용을 지우고 처음 넣은 모양으로 돌아갑니다.', action: 'module-reset', moduleId: id, prompt: '' },
      ],
    });
    reloadPreview();
    return { ok: true };
  } catch (e) {
    // 계획 안에서 부른 것이면 계획이 끝날 때 못 고친 것을 모아 알리고 다시 하기를 붙인다 (여기서 따로 알리면 두 번)
    if (!quietFail) pushLiveActivity('err', `✗ '${label}' 고치기 실패: ${e.message}`, { retry: () => editModule(id, request) });
    return { ok: false, error: e.message };
  }
}

// 🧩 대화창 AI 가 고른 모듈 켜기·끄기를 적용 (skills.json → 미리보기 다시 그림)
async function applyModuleChanges(changes = []) {
  try {
    const cur = await api('GET', '/api/skills');
    const enabled = new Set(cur.enabled || []);
    const done = [];
    for (const c of changes) {
      if (!c?.id) continue;
      if (c.on && !enabled.has(c.id)) { enabled.add(c.id); done.push(`켬: ${c.id}`); }
      if (!c.on && enabled.has(c.id)) { enabled.delete(c.id); done.push(`끔: ${c.id}`); }
    }
    if (!done.length) return;
    const next = await api('PUT', '/api/skills', { enabled: [...enabled] });
    const name = (id) => { const k = (next.catalog || next.skills || []).find?.((x) => x.id === id); return k ? `${k.icon} ${k.title}` : id; };
    pushLiveActivity('ok', `🧩 넣은 기능 ${changes.map((c) => `${c.on ? '켬' : '끔'}: ${name(c.id)}`).join(', ')}`);
    reloadPreview();
    refreshClassChip();
  } catch (e) {
    toast(e.message, true);
  }
}

// 넣은 기능(모듈)을 빼면서 그 기능을 쓰던 칸의 코드·버튼도 함께 정리한다
// (끄기만 하면 칸에 app.ble.mount 같은 호출이 남아 "Cannot read properties of undefined" 오류 글이 앱에 보인다)
// 코드에서 부르는 이름은 기능 id 가 아니라 app.lab·app.pulse 같은 이름이다 (public/skills.js SKILL_NAMESPACES)
const skillTitle = (id) => SKILLS.find((k) => k.id === id)?.title || id;
async function moduleOffWithCleanup(moduleId, prompt, targets) {
  const tg = targets.filter((id) => region(id));
  const req = prompt || `넣은 기능 "${skillTitle(moduleId)}" 를 앱에서 뺐습니다. 이 영역에서 그 기능을 부르는 코드(app.${skillApiName(moduleId)}.… 호출)와 그 기능을 보여 주던 칸·버튼·안내 글을 지우고, 나머지 기능·자료 처리는 그대로 두세요.`;
  setLiveState('기능 빼는 중…', true);
  try {
    // 되돌리기 확인 창에 보이는 이름이라 기능 id(labGraph) 대신 기능 이름으로
    await api('POST', '/api/snapshots', { label: `기능 빼기 전: ${skillTitle(moduleId)}`, auto: true }).catch(() => {});
    await applyModuleChanges([{ id: moduleId, on: false }]);
    for (const rid of tg) {
      const res = await generateRegion(rid, req, '', { review: false });
      pushLiveActivity(res.ok ? 'ok' : 'err', res.ok ? `✓ ${region(rid)?.title || rid} 칸에서도 지웠어요` : `✗ ${region(rid)?.title || rid} 칸 정리 실패: ${res.error}`, { session: `region:${rid}`, region: rid });
    }
    if (tg.length) await recheckConnected({ regions: tg }).catch(() => {});
    reloadPreview();
    renderAll();
  } catch (e) {
    toast(e.message, true);
  } finally {
    setLiveState('대기 중', false);
  }
}
// 🧩 스킬 창에서 쓰는 칸이 있는 기능을 끌 때
async function offerModuleOff(moduleId, title, used) {
  const names = used.map((id) => `"${region(id)?.title || id}"`).join(', ');
  const ok = await confirmBox(`${title} 기능을 쓰는 칸이 ${used.length}곳 있어요: ${names}\n\n끄기만 하면 그 칸에 오류 글이 보일 수 있어요. 기능을 끄면서 그 칸에서도 함께 지울까요? (AI 가 칸마다 고쳐요. ↩ 되돌리기로 돌아올 수 있어요)`, '함께 지우고 끄기');
  if (!ok) return; // 취소: 🧩 기능 창이 그대로 남음 (확인 창은 그 위에 뜸)
  if ($('#dlg')?.open) $('#dlg').close(); // 고치는 동안 기능 창이 진행 글을 가리지 않게
  await moduleOffWithCleanup(moduleId, '', used);
}

// 🧩 스킬 창에서 화면에 보이는 기능을 켰을 때: 켜기만 하면 앱에 아무것도 안 생기므로 어느 칸에 넣을지 바로 묻는다
const MODULE_NO_PLACE = new Set(['print', 'backup']); // 화면 칸이 필요 없는 기능
async function offerModuleOn(moduleId, title) {
  if (MODULE_NO_PLACE.has(moduleId)) return;
  const screens = getScreens(state.layout);
  const screenTitle = (sid) => screens.find((sc) => sc.id === sid)?.title || '';
  const leaves = flatten(state.layout).filter((e) => !isContainer(e.region));
  if (!leaves.length) return;
  const cur = activeScreenOf(state.layout, state.activeScreenId)?.id;
  // 처음 고른 칸: 지금 화면에서 가장 넓은 칸 (머리글·탭 막대처럼 좁은 칸은 피함)
  const here = leaves.filter((e) => e.screen === cur || !e.screen);
  const pick = (here.length ? here : leaves).reduce((a, e) => ((e.region.w || 1) * (e.region.h || 1) > (a.region.w || 1) * (a.region.h || 1) ? e : a)).region.id;
  const opts = leaves.map((e) => {
    const where = screens.length > 1 && screenTitle(e.screen) ? `${screenTitle(e.screen)} · ` : '';
    return `<label class="module-place-opt"><input type="radio" name="modPlace" value="${esc(e.region.id)}"${e.region.id === pick ? ' checked' : ''}> ${esc(where + (e.region.title || e.region.id))}</label>`;
  }).join('');
  const pending = dialog(`${title} 넣을 곳 고르기`, `<p class="confirm-msg">기능을 켰어요. 앱 화면에 보이려면 칸에 넣어야 해요. 어느 칸에 넣을까요?</p><div class="module-place-list">${opts}</div><p class="muted">지금 넣지 않으려면 취소를 누르세요. 나중에 아래 입력창에 "○○ 칸에 ${esc(title)} 넣어 줘"라고 적어도 돼요.</p>`, '이 칸에 넣기');
  const rid = await pending ? $('#dlgContent input[name=modPlace]:checked')?.value : null;
  if (!rid || !region(rid)) { pushLiveActivity('info', `🧩 ${title} 기능을 켰어요. 아직 어느 칸에도 넣지 않았어요.`); return; }
  setLiveState(`${title} 넣는 중…`, true);
  try {
    await api('POST', '/api/snapshots', { label: `기능 넣기 전: ${title}`, auto: true }).catch(() => {});
    const ns = skillApiName(moduleId);
    const req = `방금 켠 기능 "${title}"(app.${ns})을 이 칸에 넣어 앱 화면에 보이게 해 주세요. 기능 사용법을 따르고, 이 칸에 있던 기능·자료 처리는 그대로 두세요.`;
    const res = await generateRegion(rid, req, '', { review: false });
    const name = region(rid)?.title || rid;
    // 칸은 고쳤는데 그 기능을 부르는 코드가 없으면 "넣었어요"라고 하지 않는다 (기능 지도에는 "아직 화면에 안 쓰였어요"로 나오던 것 — 2026-12-15 MCP 전체 검사)
    const placed = res.ok && skillUsedInCode(moduleId, state.files[rid]);
    if (!res.ok) pushLiveActivity('err', `✗ ${title} 넣기 실패: ${res.error}`, { session: `region:${rid}`, region: rid });
    else if (placed) pushLiveActivity('ok', `✓ ${name} 칸에 ${title} 넣었어요 (↩ 되돌리기로 돌아올 수 있어요)`, { session: `region:${rid}`, region: rid });
    else {
      pushLiveActivity('err', `⚠ ${name} 칸을 고쳤지만, 고친 코드에서 ${title} 기능을 부르는 곳을 찾지 못했어요. 미리보기에 안 보이면 아래 🔁 다시 넣어 보기를 눌러 주세요.`, {
        session: `region:${rid}`, region: rid, retryLabel: '🔁 다시 넣어 보기',
        retry: async () => {
          const again = await generateRegion(rid, `${req}\n\n[다시 하기] 지난번 코드에는 app.${ns} 를 부르는 곳이 없었습니다. 기능 사용법대로 app.${ns} 를 실제로 불러 화면에 보이게 해 주세요.`, '', { review: false });
          const ok = again.ok && skillUsedInCode(moduleId, state.files[rid]);
          pushLiveActivity(ok ? 'ok' : 'err', ok ? `✓ ${name} 칸에 ${title} 넣었어요` : `⚠ 이번에도 ${title} 기능을 부르는 코드가 없어요. 아래 입력창에 "${name} 칸에 ${title} 넣어 줘"라고 자세히 적어 주세요.`, { session: `region:${rid}`, region: rid });
          reloadPreview();
          renderAll();
        },
      });
    }
    reloadPreview();
    renderAll();
  } catch (e) {
    toast(e.message, true);
  } finally {
    setLiveState('대기 중', false);
  }
}

// ── 🤖 AI 가 알아서 레이아웃 잡기: 아직 앱이 없는 프로젝트에 "만들어 줘" 한 줄 → 화면·칸 배치(컴퓨터·휴대폰)를 AI 가 정해 캔버스에 놓는다 ──
// 질문처럼 보이는 글(물음표·"어떻게")은 대화로 보낸다
const looksLikeQuestion = (t) => /[?？]\s*$|^(어떻게|왜|뭐|무엇|무슨|언제|어디|누가)|(뭐야|뭔가요|인가요|할까요|나요|까요)\s*$/.test(String(t).trim());

async function autoLayoutFromRequest(text, { feedback = '' } = {}) {
  if (!proj.loaded) await loadProject();
  if (proj.wfBusy) return toast('지금 다른 제작 작업이 진행 중입니다', true);
  setLiveState('배치 설계 중…', true);
  if (!feedback) pushLiveActivity('user', `💬 ${text}`, { skipPersist: true });
  pushLiveActivity('run', feedback ? '🔄 배치를 다시 잡는 중…' : '🧭 요청을 보고 화면과 칸 배치를 AI 가 정하는 중… (컴퓨터·태블릿·휴대폰)', { session: 'integrated' });
  proj.wfBusy = true;
  startWfProgress('AI 가 화면과 칸 배치를 정하는 중…');
  try {
    proj.wf = await api('POST', '/api/workflow/propose-layout', {
      workload: text,
      autoSkills: true,
      ...(feedback ? { feedback, currentProposed: proj.wf?.proposed } : {}),
    }, proj.wfAbortCtrl?.signal);
    const turnedOn = proj.wf.skillsAdded || [];
    proj.wfProgress.label = '캔버스에 놓는 중…';
    const r = await api('POST', '/api/workflow/apply-layout', { proposed: proj.wf.proposed, keepSkills: true }, proj.wfAbortCtrl?.signal);
    state.layout = r.layout;
    state.activeScreenId = activeScreenOf(state.layout).id;
    proj.wf = r.workflow;
    state.path = [];
    state.device = 'desktop';
    state.bpView = null;
    state.files = {};
    await Promise.all([...allRegions().map((x) => loadRegion(x.id, true)), refreshSessions()]);
    const screens = getScreens(state.layout);
    // 휴대폰에서 쓰는 화면이 있을 때만 휴대폰 배치 안내·단추 (기기를 정하지 않은 화면은 모든 기기)
    const phoneLayouts = screens.some((sc) => wantsBreakpoint(sc, 'mobile'));
    const lines = [
      `📐 ${proj.wf.proposed?.summary || '화면과 칸 배치를 잡았습니다.'}`,
      ...screens.map((sc) => `• ${sc.title || sc.id}${devicesOf(sc).length ? ` (${devicesText(devicesOf(sc), '·')})` : ''}: ${sorted(sc.regions || []).map((x) => x.title || x.id).join(' · ')}`),
      phoneLayouts ? '📱 휴대폰에서는 칸이 위→아래 한 줄로 쌓입니다 (위 🖥/태블릿/모바일 단추로 확인·끌어서 바꾸기).' : '',
      turnedOn.length ? `🧩 요청에 맞는 기능을 켰습니다: ${turnedOn.join(', ')} (⋯ 더 보기 → 🧩 기능 넣고 빼기에서 끌 수 있어요)` : '',
      '칸은 끌어서 옮기고, 가장자리를 끌어 크기를 바꾸고, 눌러서 이름·내용을 고칠 수 있어요.',
    ].filter(Boolean);
    pushLiveActivity('ai', lines.join('\n'), {
      session: 'integrated',
      replyType: 'plan',
      options: [
        { title: '✨ 이 배치로 앱 만들기', desc: '칸마다 화면과 기능을 만들고, 스스로 점검·고치기까지 합니다.', action: 'build-app', prompt: '' },
        { title: '🔄 배치 다시 잡기', desc: '같은 요청으로 다른 배치를 받아 봅니다.', action: 'relayout', prompt: text },
        ...(phoneLayouts ? [{ title: '📱 휴대폰 배치 보기', desc: '휴대폰에서 칸이 쌓이는 순서를 보고 끌어서 바꿉니다.', action: 'show-phone', prompt: '' }] : []),
      ],
    });
    setView('design');
    renderAll();
    fitCanvas();
  } catch (e) {
    if (e.name !== 'AbortError') {
      pushLiveActivity('err', `✗ 배치를 잡지 못했습니다: ${e.message}`, { retry: () => autoLayoutFromRequest(text, { feedback }) });
      toast(e.message, true);
    }
  } finally {
    stopWfProgress();
    proj.wfBusy = false;
    setLiveState('대기 중', false);
  }
}

async function buildFromLayout() {
  setLiveState('앱 만드는 중…', true);
  // 이 줄이 대화 기록에 남아야 위의 배치 카드가 "이미 만들기를 시작했어요"로 바뀐다 (public/chatflow.js layoutCardState)
  pushLiveActivity('run', `${BUILD_START_MARK}… (칸마다 만들기 → 점검 → 고치기)`, { session: 'integrated' });
  // 🔭 길잡이와 같은 "만드는 중" 진행판을 옆(휴대폰은 아래)에 띄운다: 칸이 채워지는 모습을 보며 기다리게. 다 만들면 진행판은 닫힘
  let ran = false;
  let error = '';
  await guideResume(async () => {
    ran = true;
    const out = await runWfAutopilot({ skipDistribute: false });
    if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
    if (out?.error) { error = out.error; throw new Error(out.error); }
    setView('preview');
    reloadPreview();
  }, { stage: '이 배치로 앱을 만드는 중…', stageAt: 2, done: '✓ 앱을 만들었어요. 미리보기에서 눌러 보세요', closeAfter: true });
  if (ran && !error && !proj.wfAborted) {
    // 점검 결과를 함께 알린다: 남은 것이 있으면 "✓ 만들었습니다"로만 끝내지 않고 무엇을 하면 되는지 단추로
    const v = checkVerdict();
    if (v.ok && v.pressed !== false) pushLiveActivity('ok', `✓ 앱을 만들었어요. ${v.text} 미리보기에서 눌러 보세요.`, { session: 'integrated' });
    else if (v.ok) pushLiveActivity('ok', `✓ 앱을 만들었어요. 🟡 ${v.text} 미리보기에서 직접 눌러 확인해 주세요.`, { session: 'integrated' });
    else {
      pushLiveActivity('ai', `✓ 앱을 만들었어요. 다만 ${v.text}${proj.wfVerifyBriefing?.summary ? `\n${proj.wfVerifyBriefing.summary}` : ''}\n앱이 잘못된 것일 수도 있고, 점검이 틀린 것일 수도 있어요. 미리보기에서 먼저 눌러 보세요.`, {
        session: 'integrated',
        options: [
          { action: 'verify', title: '✅ 남은 것 보기', desc: '점검 창에서 무엇이 남았는지 보고, 다시 점검하거나 고칠 수 있어요.' },
          { action: 'noop', title: '그대로 쓸게요', done: '👍 그대로 둘게요. 나중에 ✅ 점검에서 다시 볼 수 있어요.' },
        ],
      });
    }
  }
  // 다시 하기 = 멈춘 곳부터 이어서 만들기 (이미 만든 칸은 그대로)
  else if (error) pushLiveActivity('err', `✗ 만들기 오류: ${error}`, { retry: () => resumeBuild(), retryLabel: '▶ 멈춘 곳부터 이어서 만들기' });
  setLiveState('대기 중', false);
}

async function runPreviewPrompt({ overrideText = '', overrideMode = '' } = {}) {
  const inp = $('#previewPromptInput');
  const btn = $('#btnPreviewPromptRun');
  let text = (overrideText || inp?.value || '').trim();
  if (!text) return toast('질문하거나 수정할 내용을 아래 입력창에 적어 주세요', true);
  syncDockChat(true); // 옆에 붙은 창 때문에 접어 둔 대화 칸을 다시 보여 준다 (답이 안 보이는 칸으로 가지 않게)
  // 눌러 둔 보내기 방식과 적은 글이 어긋나면 보내기 전에 한 번 묻는다 ("질문만"인 줄 모르고 "만들어 줘"를 보내면 아무것도 바뀌지 않던 것)
  if (!overrideText && !overrideMode) {
    const miss = modeMismatch(text, previewPromptMode);
    if (miss) {
      const toEdit = miss === 'edit-in-question';
      const pick = await popChoice({
        title: toEdit ? '지금은 "💬 질문만" 으로 되어 있어요' : '지금은 "✨ 바로 수정" 으로 되어 있어요',
        sub: `“${text.length > 60 ? `${text.slice(0, 60)}…` : text}” — ${toEdit ? '고쳐 달라는 말로 보여요.' : '물어보는 말로 보여요.'} 어떻게 보낼까요?`,
        options: toEdit
          ? [{ icon: '✨', label: '고쳐 달라고 보내기 (추천)', desc: '보내기 방식을 "자동"으로 바꾸고, 적은 대로 앱을 고쳐요.' }, { icon: '💬', label: '질문으로 보내기', desc: '앱은 바꾸지 않고 AI 의 답만 들어요.' }]
          : [{ icon: '💬', label: '질문으로 보내기 (추천)', desc: '보내기 방식을 "자동"으로 바꾸고, 앱은 바꾸지 않은 채 답만 들어요.' }, { icon: '✨', label: '그대로 고치기로 보내기', desc: '적은 글을 고칠 내용으로 보고 앱을 고쳐요.' }],
      });
      if (pick < 0) return; // 취소: 적은 글은 그대로 둔다
      if (pick === 0) setPromptMode('auto');
    }
  }
  const forceMode = overrideMode || previewPromptMode;
  // 승인을 기다리는 계획이 있는데 새 말을 치면 그 계획이 조용히 사라지던 것: 먼저 실행할지 묻는다
  if (!overrideText && forceMode !== 'question' && proj.plan?.uid && !proj.plan.ran && (proj.plan.steps?.length || proj.plan.newRegions?.length)) {
    const run = await confirmBox(`아직 실행하지 않은 계획이 있어요:\n“${easyLine(String(proj.plan.summary || proj.plan.request || ''), { ids: true }).slice(0, 80)}”\n\n이 계획을 먼저 실행할까요?\n(취소를 누르면 이 계획은 버리고 새 요청만 보냅니다)`, '✅ 먼저 실행하기');
    if (run) {
      await startPlanRun('⚡ 기다리던 계획을 먼저 실행합니다…');
    } else {
      pushLiveActivity('ok', '기다리던 계획은 버리고 새 요청을 보냅니다.', { session: 'integrated' });
      markPlan(proj.plan.uid, 'cancelled');
      proj.plan = null;
    }
  }
  // 🧪 빈 앱에 실험 앱을 한 줄로 적으면 실험 수업 길잡이로 (질문 모드는 그대로 대화)
  // 자세히 적은 글이면 먼저 "적은 그대로 / 골라 가며" 를 묻는다 ('cancel' 이면 입력 글을 남겨 둔다)
  const guided = !overrideText && forceMode !== 'question' ? await guideFromChat(text) : false;
  if (guided) {
    if (inp && guided !== 'cancel') inp.value = '';
    return;
  }
  // 🧭 "예쁘게", "안 돼" 같은 막연한 요청은 보내기 전에 눌러서 고르게 한다 (선택지·질문 모드·요소 찍기는 그대로)
  if (!overrideText && forceMode !== 'question' && !state.inspected) {
    const refined = await refineVagueRequest(text);
    if (refined === null) return;
    if (refined !== text) {
      text = refined;
      if (inp) inp.value = '';
    }
  }
  // 아직 만든 앱이 없으면 "만들어 줘" 한 줄로 AI 가 화면·칸 배치부터 잡는다 (질문은 그대로 대화)
  if (!proj.loaded) await loadProject().catch(() => {});
  if (forceMode !== 'question' && !state.inspected && needsAutoLayout() && !(forceMode === 'auto' && looksLikeQuestion(text))) {
    if (inp && !overrideText) inp.value = '';
    return autoLayoutFromRequest(text);
  }
  const route = classifySmartRequest(text, { hasInspected: Boolean(state.inspected), forceMode, pickedText: state.inspected?.text });
  if (route.droppedPick) {
    pushLiveActivity('info', `🎯 찍어 둔 ${pickedWords(state.inspected)} 하나만이 아니라, 말씀하신 대로 여러 곳을 함께 볼게요`);
    state.inspected = null;
    renderPreviewTarget();
  }
  const screenId = activeScreenOf(state.layout, state.activeScreenId).id;
  btn.disabled = true;

  // opts.now: 대화 AI 가 이미 "⚡ 바로 할게요"라고 답한 일 — 계획이 이미 있는 칸 하나만 고치면 다시 묻지 않고 실행
  // (예전에는 칸이 하나뿐인데도 "바로 할게요" 10초 뒤에 계획 확인을 또 물었다 — 2026-12-15 앱 5개 시뮬. 여러 칸·지우기는 그대로 먼저 보여 준다)
  const executeEdit = async (execKind, execText, targets = [], opts = {}) => {
    setLiveState('수정 중…', true);
    // 대화 답이 영역과 모듈을 함께 고치라고 하면(targets 에 'module:모듈id') 모듈을 먼저 고치고 영역으로 이어 간다
    const modTargets = execKind === 'feature' ? targets.filter((t) => /^module:/.test(t)).map((t) => t.slice(7)) : [];
    if (modTargets.length) {
      targets = targets.filter((t) => !/^module:/.test(t));
      for (const mid of modTargets) await editModule(mid, execText);
      if (!targets.length) { await recheckConnected({ modules: modTargets }); return; }
    }
    if (execKind === 'module') {
      let any = false;
      for (const mid of targets) any = (await editModule(mid, execText, { offerApply: true })).ok || any;
      if (any) await recheckConnected({ modules: targets });
      return;
    }
    if (execKind === 'inspect' && state.inspected?.region) {
      const rid = state.inspected.region;
      const fullReq = buildElementPrompt(state.inspected, execText);
      await undoPoint(`칸 고치기 전: ${region(rid)?.title || rid} — ${execText}`);
      const res = await withChatStop(() => generateRegion(rid, fullReq, '', { review: false }));
      oneEditLine(res, rid, '찍은 곳을', () => withChatStop(() => generateRegion(rid, res.stopped ? fullReq : `${fullReq}\n\n[다시 하기] 지난번에 코드가 바뀌지 않았습니다. 요청이 화면에 보이도록 실제로 고쳐 주세요.`, '', { review: false })));
      if (res.ok && !res.same) scheduleAfterEditCheck({ focus: { regions: [rid], modules: [] }, quick: ONE_EDIT_QUICK });
      state.inspected = null;
      renderPreviewTarget();
    } else if (execKind === 'layout') {
      const inDesign = $('#stage').dataset.view === 'design';
      const device = inDesign && state.device !== 'desktop' ? state.device : '';
      // 대화 AI 가 정한 칸(targets)도 함께 보낸다: 보고 있는 화면이 아닌 화면의 칸이면 서버가 그 화면을 고친다
      const r = await api('POST', '/api/layout/ai-adjust', { instruction: execText, screenId, device, targets: targets.filter((t) => region(t)) });
      const done = applyLayoutAnswer(r, screenId);
      renderAll();
      if (inDesign) fitCanvas();
      pushLiveActivity(done.ok ? 'ok' : 'info', done.text, { session: 'layout' });
    } else if (targets.length === 1 && region(targets[0]) && !isContainer(region(targets[0])) && !/지워|지우|삭제|없애|빼\s*(?:줘|주세요)|필요\s*없/.test(execText)) {
      // (칸을 지우라는 말은 계획으로 보내 칸 통째로 지우기가 되게 한다)
      // 고칠 곳이 영역 하나로 정해졌으면 계획(AI 한 번 더 + 확인 클릭)을 건너뛰고 그 영역을 바로 고친다
      const rid = targets[0];
      pushLiveActivity('run', `✨ ${region(rid)?.title || rid} 고치는 중…`, { session: `region:${rid}`, region: rid });
      await undoPoint(`칸 고치기 전: ${region(rid)?.title || rid} — ${execText}`);
      const res = await withChatStop(() => generateRegion(rid, execText, '', { review: false }));
      oneEditLine(res, rid, '', () => withChatStop(() => generateRegion(rid, res.stopped ? execText : `${execText}\n\n[다시 하기] 지난번에 코드가 바뀌지 않았습니다. 요청이 화면에 보이도록 실제로 고쳐 주세요.`, '', { review: false })));
      if (res.ok && !res.same) scheduleAfterEditCheck({ focus: { regions: [rid], modules: [] }, quick: ONE_EDIT_QUICK });
    } else {
      proj.request = execText;
      pushLiveActivity('run', '🧭 여러 칸을 함께 고쳐야 해서 어디를 어떻게 고칠지 계획을 세우는 중…', { session: 'integrated' });
      const focus = { regions: targets.filter((t) => region(t)), modules: [] };
      if (focus.regions.length) pushLiveActivity('run', `🗺 기능 지도: ${josa(focus.regions.map((t) => region(t)?.title || t).join(', '), '과/와')} 이어진 곳만 보고 계획합니다`, { session: 'integrated' });
      // 대화가 정한 칸이 둘 이상이면 direct: 모양만 고치는 일은 서버가 계획 AI 를 다시 부르지 않고 칸마다 같은 지시로 나눈다
      // 계획 세우기도 ⏹ 그만 고치기로 멈출 수 있다 (서버가 계획 AI 를 멈춘다)
      let planStopped = false;
      const newPlan = await withChatStop((signal) => api('POST', '/api/project/plan', { request: execText, images: toPayloadImages(proj.images), ...(focus.regions.length ? { focus } : {}), ...(focus.regions.length >= 2 ? { direct: true } : {}) }, signal)
        .catch((e) => { if (e?.name !== 'AbortError') throw e; planStopped = true; return null; }));
      if (planStopped) { pushLiveActivity('info', '⏹ 계획 세우기를 멈췄어요. 아직 아무것도 바뀌지 않았어요.', { session: 'integrated' }); return; }
      proj.plan = newPlan;
      if (proj.plan) { proj.plan.uid = `p${Date.now().toString(36)}`; proj.plan.request = proj.plan.request || execText; }
      const steps = proj.plan?.steps || [];
      const pl = proj.plan || {};
      // 칸 만들기·지우기·옮기기·배치만 있는 계획도 실행할 수 있어야 한다 (예: "이 칸 지워줘" → steps 는 비고 칸 지우기만)
      const structural = [
        ...(pl.newRegions || []).filter((n) => n.enabled).map((n) => `✚ 새 칸: ${n.title || n.id}`),
        ...(pl.deleteRegions || []).filter((r) => r.enabled && r.valid).map((r) => `🗑 칸 지우기: ${region(r.id)?.title || r.title || r.id}`),
        ...(pl.removeRegions || []).filter((r) => r.enabled && r.valid).map((r) => `🗑 빈 칸 지우기: ${region(r.id)?.title || r.id}`),
        ...(pl.featureMoves || []).filter((m) => m.enabled && m.valid).map((m) => `↗ 기능 옮기기: ${m.name || m.feature}`),
        ...(pl.layout?.enabled && pl.layout.valid ? ['📐 배치 바꾸기'] : []),
      ];
      const blocked = [...(pl.deleteRegions || []), ...(pl.removeRegions || [])].filter((r) => !r.valid && r.warn).map((r) => `⚠ ${region(r.id)?.title || r.id}: ${r.warn}`);
      const nWork = steps.length + structural.length;
      const cleanDesc = (st) => {
        // 칸 ID 는 먼저 칸 이름으로 바꾼다 (지우기만 하면 "계산은 가 함"처럼 빈자리가 남았다)
        // 지시 글 첫 줄이 늘 붙는 당부("이벤트·공유 상태·저장 키 이름(…)은 그대로")라 무엇을 고치는지 안 보였다 → 요점만 (public/easy-words.js)
        // 칸 AI 에게 가는 지시에는 코드 낱말(<button data-go=…>, screenAudience, app.xxx, 칸 ID·이벤트 이름)이 섞여 있다 → 화면에는 쉬운 말로
        // (빼기만 하면 "① 의 가로축", "표()를"처럼 빈 글이 남아서, 뒤에 붙은 조사·빈 괄호까지 정리한다 — plainLine)
        const easy = easyLine(stepGist(String(st.why || st.summary || st.prompt || '')), { ids: true })
          .replace(/^(?:와|과|만|,|\s)*(?:수정하세요\.?|고치세요\.?)\s*/, '');
        // 낱말 중간에서 끊지 않고 '…' 로 (예전에는 80자에서 그냥 잘려 문장이 끊겼다)
        return (easy.length > 90 ? `${easy.slice(0, 88).replace(/\s+\S*$/, '')}…` : easy) || '화면 동작·모양 다듬기';
      };
      // 묻지 않고 바로 실행: 켜 두었고 지우는 일이 없는 계획만 (지우기·초기화는 늘 확인 — 하네스 규칙)
      const autoRun = autoRunOn();
      const runNow = Boolean(nWork && !planAskReason(pl) && (autoRun || (opts.now && nowRunsPlan(pl))));
      const lines = [
        ...(nWork ? [planWhyLine(pl, { autoRun, now: Boolean(opts.now) })] : []),
        proj.plan?.summary ? `요약: ${easyLine(proj.plan.summary)}` : '다음 순서로 고칠게요:',
        ...planStepLines(steps.map((st) => {
          const rid = st.target || st.region || st.id || st.regionId || '';
          const label = rid === 'shared:css' ? '모든 화면의 색·글씨' : String(rid).startsWith('module:') ? `🧩 ${skillTitle(rid.slice(7))} 기능` : rid ? (region(rid)?.title || rid) : '전체 화면';
          return { label, desc: cleanDesc(st) };
        })),
      ];
      if (pl.modulesTurnedOn?.length) lines.push(`🧩 계획이 쓰는 기능을 켰습니다: ${pl.modulesTurnedOn.join(', ')}`);
      if (pl.sheetsLinked) lines.push(sheetsLinkedLine(pl.sheetsLinked));
      lines.push(...structural, ...blocked, ...planMemoLines(pl));
      if (!nWork) lines.push('(변경할 세부 단계가 비어 있습니다. 요청을 조금 더 구체적으로 적어 주세요.)');
      pushLiveActivity('ai', lines.join('\n'), {
        session: 'integrated',
        replyType: 'plan',
        options: nWork ? [
          { title: `이 계획대로 실행 (${nWork}가지)`, desc: '위에 적힌 칸들을 차례로 고치고, 끝나면 저절로 점검해요.', action: 'run-plan', prompt: '', planUid: proj.plan?.uid },
          { title: '계획을 바꾸고 싶어요', desc: '실행하지 않고, 아래 입력창에 어떻게 바꿀지 적어 주세요.', action: 'focus-input', prompt: '' },
          { title: '계획 취소', desc: '아무것도 바꾸지 않고 이 계획을 버립니다.', action: 'cancel-plan', prompt: '' },
          ...(autoRun ? [] : [{ title: '다음부터는 묻지 않고 바로 실행', desc: '이번 계획부터 바로 실행해요. 지우는 일은 그래도 먼저 묻습니다. 대화칸 위에서 다시 끌 수 있어요.', action: 'autorun-on', prompt: '', planUid: proj.plan?.uid }]),
        ] : [],
      });
      if (runNow) await startPlanRun(autoRun ? `⚡ 묻지 않고 바로 실행해요 — ${nWork}가지를 고치는 중…` : '⚡ 말씀하신 대로 바로 고쳐요 — 1가지를 고치는 중…');
      else if (nWork) toast('🙋 고칠 계획이 나왔어요. 대화칸의 "이 계획대로 실행"을 눌러야 고치기 시작해요');
      return;
    }
    reloadPreview();
    renderAll();
  };

  try {
    // '자동' 모드(요소 직접 찍기 제외) 또는 '질문' 모드: 양방향 소통 (AI가 답하거나, 모호하면 먼저 의견을 묻고, 명확하면 바로 실행)
    const useTwoWay = forceMode === 'question' || (forceMode === 'auto' && !state.inspected);
    if (inp) inp.value = '';
    if (useTwoWay) {
      setLiveState('소통 중…', true);
      pushLiveActivity('user', `💬 ${text}`, { skipPersist: true });
      chatHistory.push({ role: 'user', text });
      const r = await api('POST', '/api/chat/ask', {
        question: text,
        screenId,
        inspected: state.inspected,
        focus: state.mapFocus || undefined,
        allowExecute: forceMode === 'auto',
        ...($('#stage').dataset.view === 'design' ? { view: 'layout', device: state.device } : {}),
        history: chatHistory.slice(-8),
      });
      chatHistory.push({ role: 'assistant', text: r.answer });
      if (r.memory) applyChatMemory(r.memory);
      else pushLiveActivity('ai', r.answer, { replyType: r.replyType, options: r.options || [], skipPersist: true });
      if (r.compactedPr) toast(compactedToast(r.compactedPr));
      if (r.modules?.length) await applyModuleChanges(r.modules);
      state.mapFocus = null;
      renderMapFocus();
      if (r.replyType === 'execute' && forceMode === 'auto') {
        await executeEdit(r.executeAction === 'layout' ? 'layout' : r.executeAction === 'module' ? 'module' : 'feature', r.executePrompt || text, r.targets || [], { now: true });
      }
    } else {
      // 보낸 말은 사람 말 줄로 남긴다 (진행 줄로 두면 "작업 기록"에 접혀, 찍어 고치기로 보낸 글이 대화에서 안 보였다 — 2026-12-15 앱 5개 시뮬)
      pushLiveActivity('user', `💬 ${state.inspected ? `🎯 ${pickedWords(state.inspected)} — ` : ''}${text}`);
      const mf = state.mapFocus;
      state.mapFocus = null;
      renderMapFocus();
      if (mf?.modules?.length) await executeEdit('module', text, mf.modules);
      // "○○ 칸을 지워 줘"(확인을 거쳐 온 말 포함)는 배치 조정이 아니라 계획으로: 칸 통째로 지우기가 되고, 실행 전에 한 번 더 보여 준다
      else await executeEdit(route.kind === 'layout' && /칸.{0,6}(?:지워|지우|삭제)/.test(text) ? 'feature' : route.kind, text, mf?.regions || []);
    }
  } catch (e) {
    // 시간 초과·끊김이면 같은 말을 다시 적지 않고 한 번 더 보낼 수 있게
    pushLiveActivity('err', `✗ 오류: ${e.message}`, { retry: () => runPreviewPrompt({ overrideText: text, overrideMode: forceMode }), retryLabel: '↻ 같은 말 다시 보내기' });
    toast(e.message, true);
  }
  idleLiveState();
  btn.disabled = false;
}
$('#btnPreviewPromptRun')?.addEventListener('click', runPreviewPrompt);
// 대화 입력칸은 여러 줄 (긴 요청·목록을 붙여 넣어도 줄이 붙지 않게 — 2026-12-15 앱 5개 시뮬). Enter 는 보내기, Shift+Enter 는 줄 바꿈
$('#previewPromptInput')?.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); runPreviewPrompt(); }
});
// 적은 만큼 높이가 늘어난다 (6줄까지, 그 뒤는 칸 안에서 내려 보기). 보낸 뒤 비우면 한 줄로
function fitPromptInput() {
  const el = $('#previewPromptInput');
  if (!el || el.tagName !== 'TEXTAREA') return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight + 2, 150)}px`;
}
$('#previewPromptInput')?.addEventListener('input', fitPromptInput);
if ($('#previewPromptInput')) $('#previewPromptInput').placeholder = chatHint('preview');
{
  // 코드에서 value 를 바꿀 때(보낸 뒤 비우기·예시 넣기)도 높이를 맞춘다
  const el = $('#previewPromptInput');
  const desc = el && Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  if (el && el.tagName === 'TEXTAREA' && desc?.set) {
    Object.defineProperty(el, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); requestAnimationFrame(fitPromptInput); } });
  }
}
$('#btnPreviewPromptCopy')?.addEventListener('click', async () => {
  const curProj = $('#projectSel')?.value || 'my-app';
  const sc = activeScreenOf(state.layout, state.activeScreenId);
  const info = state.inspected;
  const req = ($('#previewPromptInput')?.value || '').trim();
  const lines = [
    '[웹앱제작기 수정 요청]',
    `- 프로젝트: projects/${curProj}`,
    `- 화면: ${sc.title || sc.id} (#${sc.id})`,
  ];
  if (info) {
    lines.push(`- 영역: ${region(info.region)?.title || info.region} (projects/${curProj}/regions/${info.region}/)`);
    lines.push(`- 선택 요소: ${info.selector} (<${info.tag}>${info.text ? `, 텍스트: "${info.text.slice(0, 60)}"` : ''})`);
  }
  lines.push(`- 요청 내용: ${req || '(여기에 수정 요청을 입력하세요)'}`);
  await navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
  pushLiveActivity('ok', '📋 Claude Code / Antigravity용 수정 지시 복사 완료');
  toast('📋 클립보드에 복사했습니다! Claude Code / Antigravity에 바로 붙여넣으세요');
});

// ───────────── 파일 변경 자동 감지 (Live Reload) ─────────────
// 앱 모양·동작을 바꾸는 파일 (점검 순서 tests.json, 칸 지시 prompt.md, 결정 메모 같은 것은 앱을 바꾸지 않는다)
const isAppFile = (f) => /^(?:layout\.json|skills\.json|regions\/[^/]+\/(?:view\.html|style\.css|script\.js)|shared\/|module-overrides\/)/.test(String(f || ''));
let liveWatchSrc = null;
function startLiveWatch() {
  if (typeof EventSource === 'undefined') return;
  try { liveWatchSrc?.close(); } catch {}
  liveWatchSrc = new EventSource('/api/watch');
  liveWatchSrc.onmessage = async (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    // 🔭 계획·나누기·점검 AI 가 지금 쓰는 글 → "만드는 중" 진행판 (칸 id 는 칸 이름으로만 보임)
    if (msg.type === 'ai') return buildLive.ai(msg, { resolve: (id) => region(id)?.title || '' });
    if (msg.type !== 'change') return;
    // ✅ 점검 창의 "그 뒤로 고친 것은 없어요"가 맞게: AI 로 고친 칸만이 아니라 배치·🎨 디자인·부품·기능 켜기처럼 앱 파일이 바뀐 때를 모두 센다
    // (2026-12-15 MCP 전체 검사: 점검 뒤에 칸을 나누고 색을 모았는데도 "그 뒤로 고친 것은 없어요"라고 했다). 시각은 서버 시각(점검 보고서의 startedAt 과 같은 시계)
    if ((msg.files || [msg.file]).some(isAppFile)) state.lastAppChangeAt = Math.max(state.lastAppChangeAt || 0, Number(msg.at || msg.ts) || 0);
    const badge = $('#liveReloadBadge');
    if (badge) {
      badge.textContent = `● 갱신됨 (${msg.file.split('/').pop()})`;
      badge.classList.add('pulse');
      setTimeout(() => { badge.textContent = '● 자동 갱신'; badge.classList.remove('pulse'); }, 1800);
    }
    // 파일 이름은 코딩을 모르는 사용자에게 뜻이 없다 → 전문가 모드에서만 남긴다
    if (document.body.classList.contains('pro-mode')) pushLiveActivity('ok', `↻ 파일 변경 감지: ${msg.file}`);
    if (msg.file === 'layout.json') await reloadLayoutFromDisk();
    reloadPreview();
  };
}

function setProMode(on) {
  const flag = Boolean(on);
  document.body.classList.toggle('pro-mode', flag);
  $('#btnProMode')?.classList.toggle('on', flag);
  try { localStorage.setItem('ide-pro-mode', flag ? '1' : '0'); } catch {}
  if (!flag && !['design', 'preview'].includes($('#workspace')?.dataset.mode)) setView('preview');
  refreshSkelDrawer(); // 🧰 부품 서랍의 처음 값이 모드를 따른다 (쉬운 모드: 누를 때만 열림)
  fitCanvas();
}
$('#btnProMode')?.addEventListener('click', () => setProMode(!document.body.classList.contains('pro-mode')));

// 🧭 길잡이 요청서로 만들기: ② 레이아웃 추천 → 캔버스 반영 → 원클릭 자동 제작(분배·제작·점검·고치기)
async function guideBuild(workload, onStage, opts = {}) {
  if (!proj.loaded) await loadProject();
  // ✨ 꼼꼼하게 만들기: 만들기 전에 📋 전문가 설계서를 요청서에 붙인다 (public/quality-ui.js)
  if (opts.quality) {
    const qb = await qualityBrief(api, workload, onStage);
    workload = qb.workload;
    liveBriefNews(qb.brief);
  }
  proj.wf.workload = workload;
  proj.wfBusy = true;
  startWfProgress('화면을 설계하는 중… (AI 가 화면과 기능을 나누고 있어요)');
  onStage?.(proj.wfProgress.label);
  try {
    proj.wf = await api('POST', '/api/workflow/propose-layout', { workload }, proj.wfAbortCtrl?.signal);
    if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
    proj.wfProgress.label = '화면을 배치하는 중…';
    liveNews('🗺', `화면 설계를 받았어요${(proj.wf.proposed?.screens || []).length > 1 ? `: ${proj.wf.proposed.screens.map((x) => x.title).filter(Boolean).slice(0, 4).join(' · ')}` : ''}`);
    const r = await api('POST', '/api/workflow/apply-layout', { proposed: proj.wf.proposed, keepSkills: true }, proj.wfAbortCtrl?.signal);
    state.layout = r.layout;
    state.activeScreenId = activeScreenOf(state.layout).id;
    proj.wf = r.workflow;
    state.path = [];
    await Promise.all([...allRegions().map((x) => loadRegion(x.id, true)), refreshSessions()]);
    livePlan();
    liveLayoutNews();
  } finally {
    stopWfProgress();
    proj.wfBusy = false;
  }
  renderAll();
  refreshClassChip(); // 요청서가 💬 AI 채팅·📋 칠판에 모으기를 켰으면 위쪽 막대에 🧑‍🏫 교실 모드 입구
  // 화면을 놓는 동안 멈춤을 눌렀으면 자동 제작을 시작하지 않는다 (시작하면 멈춤 표시가 지워진다)
  if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
  const built = await runWfAutopilot({ skipDistribute: false });
  if (proj.wfAborted) throw Object.assign(new Error('중단됨'), { name: 'AbortError' });
  if (built?.error) throw new Error(built.error); // 길잡이가 "만들다가 멈췄어요 · 이어서 만들기"를 보여 준다
  if (opts.quality) await guidePolish(onStage, { rounds: DEFAULT_ROUNDS });
  setView('preview');
  reloadPreview();
}

// ✨ 🔍 통째로 보고 다듬기: 검토자가 준 고칠 곳을 기존 계획 실행기(runPlan)로 처리
async function guidePolish(onStage = () => {}, { rounds = 1, startRound = 1 } = {}) {
  return qualityPolish({
    api, rounds, startRound, onStage, aborted: () => proj.wfAborted,
    onReview: (review, round) => liveReviewNews(review, round),
    runSteps: async (steps, request, newRegions = []) => {
      // 검토자가 새 칸을 더하라고 하면: 계획의 newRegions → 화면 재구성(그 화면 맨 아래) → 그 칸 만들기
      proj.plan = { request, summary: request, newRegions: newRegions.map((n) => ({ ...n, enabled: true })), steps: steps.map((x) => ({ ...x, enabled: true, valid: true })) };
      await runPlan();
    },
  });
}

let wfReady = false; // 제작 흐름 상태(/api/workflow)를 읽었는지
// 한 칸만 고친 뒤의 점검: 눌러 보지 않고 빠르게만 (true) / 고친 칸과 이어진 곳을 실제로 눌러 보며 (false)
// 재 본 값(12칸 앱): 한 칸 눌러 보기 1.1초 · 한 칸 빠르게만 0.2초 · 앱 전체 눌러 보기 3.5초 → 느리지 않아 눌러 보는 쪽을 쓴다
const ONE_EDIT_QUICK = false;
async function boot() {
  setToastContext(() => ({ selected: state.selected }));
  // 🔭 만드는 중간 과정 보기: 미리보기 안 칸 위 표시 · 만드는 칸의 화면 따라가기 (build-live-ui.js)
  initBuildLive({ preview, activeScreen: () => state.activeScreenId, switchScreen: (sid) => switchPreviewScreen(sid) });
  initGuide({
    showRegion: (rid, sid) => showRegionInPreview(rid, sid),
    hasRegions: () => allRegions().some((r) => !isContainer(r)),
    hasAnyCode: () => hasAnyCode(),
    busy: () => Boolean(proj.wfBusy || proj.running || state.busy.size > 0),
    fillShape: () => fillShapeAsIs(),
    appName: () => state.layout?.name || '',
    build: guideBuild,
    polish: async (onStage) => {
      const q = await api('GET', '/api/quality').catch(() => ({}));
      await guidePolish(onStage, { rounds: 1, startRound: (q.reviews?.length || 0) + 1 });
      reloadPreview();
    },
    progress: () => proj.wfProgress,
    abort: () => {
      proj.wfAborted = true;
      try { proj.wfAbortCtrl?.abort(); } catch {}
    },
    reloadPreview: () => reloadPreview(),
    afterDesign: () => api('GET', '/api/project').then((p) => { proj.decisions = p.decisions || ''; }).catch(() => {}),
    startInspect: () => { if (!state.inspectOn) $('#btnInspect')?.click(); },
    sendEdit: (text) => runPreviewPrompt({ overrideText: text, overrideMode: 'edit' }),
    // 만들다가 멈춘 앱: 몇 칸 만들었는지 · 멈춘 곳부터 이어서 만들기
    interrupted: () => interruptedInfo(),
    resume: () => resumeBuild(),
    onSheet: () => { updateResumeCard(); renderScreenBar(); scrollChatEnd(); }, // (창을 접으면 띠가 대화 칸 아래에 놓인다 → 마지막 대화 줄이 띠 위로 보이게 끝까지 내린다)
    // 다 만든 뒤에도 고친 곳 확인이 이어지는지 ("다 만들었어요"와 "확인하는 중"이 함께 보여 헷갈리던 것)
    checking: () => Boolean(state.verify.running || proj.running || state.busy.size > 0),
  });
  // 💬 고친 뒤 조용한 점검 · 묻지 않고 바로 실행 · 만들다가 멈춘 앱 안내 (chatflow-ui.js)
  initChatflow({
    pushActivity: (kind, text) => pushLiveActivity(kind, text, { session: 'integrated' }),
    verify: (o) => runVerifySession(o),
    countIssues: (r) => countVerifyIssues(r),
    regionTitle: (id) => region(id)?.title || id,
    busy: () => state.busy.size > 0 || state.verify.running || proj.running || proj.wfBusy,
    // 도중에 멈춘 계획: 남은 칸만 새 계획으로 세워 같은 길(실행 → 고친 뒤 점검)로 이어서 고친다
    resumePlan: ({ uid, request, steps }) => {
      const left = steps.filter((s) => s.target === 'shared:css' || String(s.target).startsWith('module:') || region(s.target));
      if (!left.length) { toast('남은 칸을 찾지 못했어요. 아래 입력창에 다시 적어 주세요', true); return false; }
      return retryPlanSteps({ uid, request, summary: '' }, left.map((s) => ({ s })), `▶ 남은 ${left.length}곳을 이어서 고치는 중…`) !== false;
    },
    redraw: () => renderLivePanel(),
    building: () => proj.wfBusy || guideState().building,
    sheetOpen: () => guideState().open,
    buildState: () => (wfReady ? { wf: proj.wf, leafIds: allRegions().filter((r) => !isContainer(r)).map((r) => r.id), built: allRegions().filter((r) => hasCode(r.id)).map((r) => r.id) } : null),
    resume: () => resumeBuild(),
  });
  $('#btnGuide')?.addEventListener('click', () => openGuide());
  // 🗺 기능 지도: 눌러서 이어진 곳 보기 → "이거 고쳐 줘"는 그 곳만 제작기 AI 에게
  initFeatureMap({
    api,
    showRegion: (rid, sid) => showRegionInPreview(rid, sid),
    sendFix: (text, focus) => {
      setView('preview');
      state.mapFocus = focus;
      renderMapFocus();
      runPreviewPrompt({ overrideText: text, overrideMode: 'auto' });
    },
    moveFeature: async (fid, from, to) => {
      try { await moveFeature(fid, from, to); } catch (e) { toast(e.message, true); }
    },
  });
  $('#btnFeatureMap')?.addEventListener('click', () => openFeatureMap());
  initShare();
  // 🧑‍🏫 교실 모드: 앱이 💬 AI 채팅·📋 칠판에 모으기를 쓰면 위쪽 막대에 입구, 켜면 초록 표시 (class-relay-ui.js)
  initClassMode();
  // 🧠 큰 AI 에게 통째로 맡기기: 끝나면 바뀐 칸(되돌리면 모든 칸)을 다시 읽고 미리보기를 새로 그림
  initAgent({
    // 맡긴 일과 바뀐 곳을 💬 대화 기록에 한 줄 (창을 닫으면 사라지던 것 — 다음 대화의 AI 도 이 고침을 알게)
    note: (kind, text) => pushLiveActivity(kind, text, { session: 'integrated' }),
    refresh: async (ids) => {
      if (!ids) state.layout = await api('GET', '/api/layout').catch(() => state.layout);
      for (const id of ids || allRegions().map((r) => r.id)) await loadRegion(id, true).catch(() => {});
      reloadPreview();
    },
  });
  initTraining(); // [연수 모드]
  // 🆕 설치한 제작기의 새 판: 받아 두면 아래에서 올라오는 창으로 알리고 위쪽에 🆕 알약 (update-ui.js)
  initUpdate();
  initUndo();
  initHistoryPanels();
  initFieldErrorsPanel({
    // 실사용 오류 → 검증 세션에서 다시 검증(오류 목록 포함) → 실패 영역 자동 수정 루프
    heal: async () => {
      await switchSessionMode('verify');
      await runVerifySession();
      await runAutoHealLoop();
      refreshFieldErrorBadge();
    },
  });
  initSkillsPanel({
    reloadPreview: () => reloadPreview(),
    moduleUsedIn: async (id) => ((await api('GET', '/api/modules')).modules.find((m) => m.id === id)?.usedIn || []).filter((rid) => region(rid)),
    offerModuleOff: (id, title, used) => offerModuleOff(id, title, used),
    offerModuleOn: (id, title) => offerModuleOn(id, title),
    appendAppPrompt: (text) => {
      // 같은 양식을 다시 넣으면 앞에 넣은 것을 새 분석으로 바꾼다 (설명에 같은 표가 여러 번 쌓이지 않게)
      const head = text.split('\n')[0];
      const blocks = (state.layout.appPrompt || '').split(/\n{2,}(?=# )/).filter((b) => b.split('\n')[0] !== head);
      state.layout.appPrompt = `${blocks.join('\n\n').trim()}\n\n${text}`.trim();
      saveLayout(true);
      renderAll();
    },
  });
  try { setProMode(localStorage.getItem('ide-pro-mode') === '1'); } catch { setProMode(false); }
  renderProjects().catch((e) => toast(e.message, true));
  refreshQuotaBadge();
  const s = await api('GET', '/api/settings');
  state.aiProvider = s.provider || ''; state.aiFree = !!s.freeMode?.enabled;
  if (state.aiFree) state.parallelMode = false;
  setPreviewBase(s.previewPort);
  state.layout = await api('GET', '/api/layout');
  state.activeScreenId = activeScreenOf(state.layout).id;
  await Promise.all([...allRegions().map((r) => loadRegion(r.id)), refreshSessions(), loadChatMemory()]);
  // 만들다가 멈춘 앱인지 알 수 있게 제작 흐름 상태를 먼저 읽어 둔다 (안내 카드는 renderAll 이 그림)
  if (!proj.loaded) proj.wf = await api('GET', '/api/workflow').catch(() => proj.wf);
  wfReady = true;
  // 화면 뼈대: 영역 안에 실제로 보일 부품을 그리고 끌어 놓는다 (skeleton-ui.js)
  initSkeletonUi({
    api,
    toast,
    getRegion: (id) => region(id),
    selected: () => state.selected,
    select: (id) => { if (state.selected !== id) select(id); },
    // 부품을 꾹 누르면 그 칸을 여러 칸 고르기에 (Shift+클릭과 같음)
    longPressRegion: (id) => {
      if (!geoOf(id)) return;
      try { navigator.vibrate?.(15); } catch {}
      toggleMulti(id);
    },
    canEdit: () => true,
    htmlOf: (id) => state.files[id]?.html || '',
    promptOf: (id) => state.files[id]?.prompt || region(id)?.summary || '',
    currentRegions: () => flatten(currentScreen()).map((e) => e.region).filter((r) => !isContainer(r)),
    save: () => saveLayout(),
    rerender: () => { renderCanvas(); renderScreenBar(); },
    fit: () => fitCanvas(),
    // ⭐ 공통 부품
    components: () => (state.layout.components ||= []),
    layout: () => state.layout,
    hasCode: (id) => Boolean(hasCode(id)),
    regenerate: (id, request) => generateRegion(id, request, '', { review: false }),
    goScreen: (sid) => {
      if (!sid || sid === state.activeScreenId || !state.layout.screens?.length) return;
      state.activeScreenId = sid;
      state.layout.activeScreen = sid;
      state.path = [];
      state.multi.clear();
      preview.contentWindow?.postMessage({ type: 'switch-screen', screen: sid }, '*');
      renderAll();
      fitCanvas();
    },
    confirm: (msg, ok) => confirmBox(msg, ok),
  });
  initDesignUi({
    api,
    toast,
    confirm: (msg, ok) => confirmBox(msg, ok),
    isFlow: () => state.layout?.mode === 'flow',
    regionIds: () => allRegions().filter((r) => !isContainer(r)).map((r) => r.id),
    // 편집기에 아직 안 불러온 영역은 빈 자리표시라서 늘 서버에서 읽는다
    regionCss: async (id) => (await api('GET', `/api/regions/${id}`)).files?.css || '',
    saveRegionCss: async (id, css) => { await api('PUT', `/api/regions/${id}`, { css }); await loadRegion(id, true); },
    reloadPreview: () => reloadPreview(),
    onSaved: () => reloadPreview(),
    // 디자인 창의 예시 그림을 이 앱 이름·화면 이름으로
    appInfo: () => ({
      name: state.layout?.name || '',
      screens: (state.layout?.screens || []).map((sc) => sc.title || ''),
      card: allRegions().find((r) => !isContainer(r) && r.title)?.title || '',
    }),
  });
  let view = 'preview';
  try { view = localStorage.getItem('ide-view') || 'preview'; } catch {}
  if (!document.body.classList.contains('pro-mode') && !['design', 'preview'].includes(view)) view = 'preview';
  setView(view);
  renderAll();
  fitCanvas();
  startLiveWatch();
  // 📱 휴대폰 카메라로 컴퓨터의 ① QR 을 찍어 열었으면 받기 창을 바로 연다 (ai-transfer-ui.js)
  if (window.__WEB_STANDALONE__) resumeAiReceive({ onApplied: aiSettingsApplied });
}

// ───────────── 개발 단계 전체 행동·오류 자동 로깅 ─────────────
window.addEventListener('error', (ev) => {
  clientLog('window-error', { message: ev.message, file: ev.filename, line: ev.lineno });
});
window.addEventListener('unhandledrejection', (ev) => {
  clientLog('unhandled-rejection', { message: ev.reason?.message || String(ev.reason || '') });
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('button, [data-screen-id], [data-preview-screen]');
  if (!b || b.closest('#logBody')) return;
  const target = b.id || b.dataset.wfStep && `wf-step:${b.dataset.wfStep}` || b.dataset.view && `view:${b.dataset.view}` ||
    b.dataset.layoutPreset && `preset:${b.dataset.layoutPreset}` || b.dataset.styleKit && `style:${b.dataset.styleKit}` ||
    b.dataset.previewScreen && `preview-screen:${b.dataset.previewScreen}` || b.dataset.screenId && `screen:${b.dataset.screenId}` ||
    b.dataset.rcmd && `region-cmd:${b.dataset.rcmd}` || b.dataset.verifyData && `verify-data:${b.dataset.verifyData}`;
  if (!target) return;
  clientLog('ui-action', { target, label: (b.textContent || '').trim().slice(0, 40), view: $('#workspace')?.dataset.mode || '', step: proj.wf?.step || 1, screen: state.activeScreenId || '' });
}, true);

boot().catch((e) => toast(e.message, true));
