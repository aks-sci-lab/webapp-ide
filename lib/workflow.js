// 7단계 가이드 웹앱 제작 워크플로우 엔진 (로컬 CLI · 모든 AI 제공자 공용)
// ① 워크로드 작성 → ② 레이아웃 추천 → ③ 시각적 편집 → ④ 편집된 레이아웃 기반 영역별 프롬프트 분배
// → ⑤ 앱 제작 & 기능 목록 → ⑥ 기능 목록 기반 전수 검증 → ⑦ 이상 없으면 배포
import { TEACHER_SCREEN_RE } from './teacher-runtime.js';
import { normalizeDevices, devicesText } from '../public/screen-devices.js';
import { looseJson } from './loose-json.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { flatten, isContainer } from '../public/tree.js';
import { layoutFromRows } from './planner.js';
import { memoSection, clipText, RUNTIME_CONTRACT } from './ai.js';
import { SKELETON_KINDS_HELP, normalizeParts } from '../public/skeleton.js';

const COLORS = ['#5b5bd6', '#12a594', '#8e4ec6', '#f76b15', '#0090ff', '#e5484d', '#46a758', '#d6409f'];

export const DEFAULT_WORKFLOW = {
  step: 1, // 1..7
  workload: '',
  proposed: null, // { summary, regions: [{id, title, purpose, color}], layout, features: [{id, region, name, desc}] }
  distributed: [], // [{ region, prompt }]
  checklist: [], // [{ id, region, name, desc, implemented, verified, note }]
  lastVerifiedAt: null,
  lastVerifyOk: false,
  // 마지막 점검에서 실제 브라우저로 눌러 봤는지 (false 면 글로 하는 검사만 한 것 — 화면에 "통과"라고만 쓰지 않는다). 예전 프로젝트는 null
  lastVerifyPressed: null,
  deployReady: false,
};

export class WorkflowStore {
  constructor(project) {
    this.project = project;
    this.filePath = path.join(project.root, 'workflow.json');
  }

  async read() {
    try {
      const raw = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
      return { ...DEFAULT_WORKFLOW, ...raw };
    } catch {
      return { ...DEFAULT_WORKFLOW };
    }
  }

  async write(patch) {
    const cur = await this.read();
    const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
    await fs.writeFile(this.filePath, JSON.stringify(next, null, 2) + '\n', 'utf8');
    return next;
  }
}

export const REFINE_WORKLOAD_SYSTEM = `당신은 친절한 웹앱 기획 도우미입니다.
사용자가 짧게 적은 아이디어를 바탕으로, 바로 웹앱을 제작할 수 있을 만큼 구체적이고 쉬운 한국어 요구사항 목록으로 정리해 주세요.
포함할 내용:
- 앱 목적과 주요 사용자(역할이 여러 개면 화면 분리 제안: 예) 학생 화면 / 교사 화면, 손님 주문 / 가게 관리)
- 필요한 화면 구성과 핵심 기능(번호/글머리표로 깔끔하게)
- 예외 처리·편의 기능(저장, 모바일 최적화, 되돌리기 등)
마크다운 코드블록 없이 바로 복사해 쓸 수 있는 일반 텍스트로만 답하세요.`;

export function buildRefineWorkloadPrompt(rough) {
  return `다음 간단한 아이디어를 웹앱 제작용 요구사항으로 구체화해 주세요:\n\n${rough}`;
}

// ── ② 워크로드 → 멀티 화면 레이아웃 & 초기 기능 목록 추천 프롬프트 ──
export const PROPOSE_LAYOUT_SYSTEM = `당신은 웹앱 아키텍트입니다. 사용자의 워크로드(요구사항)를 분석해 12열 그리드 기반의 화면별 레이아웃 구조와 초기 기능 목록을 설계합니다.
규칙:
- 역할이나 단계가 다른 화면 전환이 필요한 앱(예: 학생 화면 / 교사 화면, 주문 / 매출 / 재고, 입력 / 요약 등)은 반드시 screens 배열에 독립 화면으로 나누어 각 화면마다 별도의 regions 와 layout 을 설계하세요! 보통 2~4개지만, 워크로드·결정 메모·요청서가 화면 수와 이름(차례)을 정해 두었으면 그 수·이름·차례를 그대로 따르세요 (그때는 4개를 넘어도 됩니다). (단일 화면 앱이면 screens 에 1개만 작성)
- 화면 ID 와 영역 ID 는 영문 소문자·숫자·하이픈만 사용하며, 영역 ID 는 모든 화면 통틀어 중복되지 않게 접두사를 붙이세요 (예: stu-header, stu-main, tea-header, tea-grading).
- 각 화면의 영역은 2~5개 사이로 역할을 명확히 나누세요.
- 각 화면의 layout 은 행(rows) 형식으로 작성: 각 행은 height(행 수)와 cells([{ id, width }] 또는 [{ width, stack: [{ id, height }] }]).
- 해당 화면의 모든 영역을 그 화면의 layout 에 정확히 한 번씩 포함하세요.
- features 에 이 앱이 갖춰야 할 핵심 기능 목록(6~14개)을 각 담당 영역(region)과 함께 작성하세요.
- appName 에 이 앱의 이름을 적으세요: 맨 위 "앱 이름"이 '내 웹앱'이 아니면 그 이름 그대로, '내 웹앱'이면 요청에 적힌 이름을, 없으면 하는 일이 드러나는 짧은 한국어 이름(2~14자, 예: '발표 순서 뽑기')을 지어 적습니다.
- 각 영역에는 parts(화면 뼈대)를 넣으세요: 그 영역에 위에서 아래로 실제로 보일 부품 2~6개. 부품 종류(t)와 값:
${SKELETON_KINDS_HELP}
  items·actions·cols 는 짧은 한국어 글자 배열, rows·n·per 는 숫자. 글자는 실제 화면에 보일 말로 쓰세요.
- "이미 넣어 둔 기능(모듈)"이 스스로 그리는 것은 parts 에 또 넣지 마세요: 💾 저장·백업 모듈은 화면 오른쪽 아래 💾 버튼을 이미 띄우므로 머리글에 💾 버튼을 넣지 않습니다. 💬 AI 채팅 창은 입력칸·보내기 버튼을 스스로 그리므로 { "t": "text", "n": 3 } 하나로 자리만 잡으세요. 📋 칠판에 모으기·💬 AI 채팅은 수업 코드를 스스로 묻고 연결하므로 '수업 코드' 입력칸을 parts 에 넣지 않습니다(필요하면 연결 상태 글 하나). 📶 블루투스 장치 목록(＋ 장치 추가·연결 버튼 포함)과 ⏱ 타이머·센서 모듈의 큰 숫자·시작/멈춤 버튼도 모듈이 그리므로 { "t": "text", "n": 2 } 하나로 자리만 잡고 같은 버튼을 또 넣지 마세요.
- 버튼·강조 카드의 단추 글(actions·items)은 누르면 실제로 할 일로 쓰세요(예: '측정 시작', '칠판으로 보내기', '보고서 쓰러 가기'). '바로가기'처럼 할 일을 모르는 단추는 넣지 마세요 — 할 일이 없으면 단추를 빼세요.
- 배치는 쪼개지지 않게: 한 화면에 꼭 필요한 영역만(보통 머리글 1행 + 넓은 본문 1~2개 + 필요하면 옆 패널), 한 영역의 폭은 3칸 이상, 높이는 1행 이상. 같은 일을 하는 것은 한 영역에 모으세요. 가장 많이 쓰는 영역을 가장 크게.
- 각 화면에 phone(휴대폰 세로 화면에서 위→아래 순서, 그 화면의 영역 ID 전부)을 넣으세요. 휴대폰에서는 영역이 한 줄로 쌓이므로, 손가락으로 먼저 누를 것(연결·시작 버튼, 입력)을 위에, 기록·설정은 아래에 두세요.
- 화면이 2개 이상이고 화면 이동을 아래 탭 막대로 하면(결정 메모·워크로드에 "아래 탭"·"탭 막대"가 있거나 휴대폰 앱처럼 쓰는 앱): 각 화면 layout 의 맨 아래 행에 폭 12·높이 1 인 탭 영역을 화면마다 하나씩 두세요 (영역 개수 2~5개에 세지 않음).
  id 는 "<화면ID>-tabs", title 은 "아래 탭", parts 는 [{ "t": "tabbar", "items": [모든 화면의 아이콘+짧은 이름] }], phone 에서도 맨 마지막. 다른 영역(머리글·본문)에는 화면 이동 탭을 또 넣지 마세요.
  이 영역은 <nav> 로 만들고 position:fixed 를 쓰지 않습니다 — 휴대폰에서는 제작기가 화면 맨 아래 줄 전체 칸의 <nav> 를 화면 아래에 붙여 줍니다. 위쪽 탭으로 하면 같은 방식으로 맨 위 행(머리글 영역이 있으면 그 바로 아래 행)에 탭만 있는 영역("<화면ID>-tabs", <nav>)을 두고 앱 이름·머리글과 한 영역에 섞지 않습니다 — 휴대폰에서는 제작기가 이 영역도 화면 아래로 옮겨 붙입니다.
- 선생님만 쓰는 화면(전자칠판에 띄우는 수업 화면, 모둠 결과 모아 보기, 채점·설정)에는 "audience": "teacher" 를 넣으세요. 제작기가 그 화면을 학생에게 숨기고(선생님 숫자로 잠금) 전자칠판 크기로 점검합니다. 학생도 쓰는 화면에는 넣지 않습니다. 선생님 화면에는 phone 을 넣지 않아도 됩니다.
- 워크로드의 화면 줄에 "쓰는 기기"가 적혀 있으면 그 화면에 "devices" 를 그대로 넣으세요 (📱 휴대폰 → "phone", 📟 태블릿 → "tablet", 💻 노트북 → "laptop", 📺 전자칠판 → "board"). 그 화면은 그 기기에서만 쓰입니다: 휴대폰("phone")만 쓰는 화면은 모든 영역을 폭 12 로 위→아래 한 줄로 쌓고(휴대폰 세로 화면 그대로), 휴대폰을 쓰지 않는 화면은 phone 을 넣지 않아도 됩니다. 학생 화면과 선생님 화면을 한 화면에 섞지 마세요.
- 사용자가 말한 분야의 말을 쓰세요 (학교 앱이 아니면 학생·교사 같은 말을 쓰지 않음). 아래 예시는 모양만 보여 주는 것입니다.
반드시 JSON 만 출력하세요.`;

export function buildProposeLayoutPrompt({ workload, appName = '내 웹앱', decisions = '', feedback = '', currentProposed = null, skills = [] }) {
  const prevScreens = currentProposed?.screens?.length
    ? currentProposed.screens.map((sc) => `  [화면 ${sc.id}: ${sc.title}]\n` + (sc.regions || []).map((r) => `    - ${r.id} (${r.title}): ${r.purpose}`).join('\n')).join('\n')
    : (currentProposed?.regions || []).map((r) => `  - ${r.id} (${r.title}): ${r.purpose}`).join('\n');
  const reviseBlock = feedback && currentProposed
    ? `\n# 이전 AI 추천안\n- 요약: ${currentProposed.summary || ''}\n- 화면 및 영역:\n${prevScreens}\n- 기능:\n${(currentProposed.features || []).map((f) => `  - [${f.region}] ${f.name}: ${f.desc}`).join('\n')}\n\n# 사용자 수정 요청 (반드시 이 피드백을 반영해 수정된 화면·레이아웃·기능 목록을 제시하세요)\n${feedback}\n`
    : feedback
      ? `\n# 사용자 추가 수정 요청\n${feedback}\n`
      : '';
  return `# 앱 이름: ${appName}
${memoSection(decisions)}
# 사용자 워크로드 (요구사항)
${workload}
${skills.length ? `\n# 이미 넣어 둔 기능(모듈) — 새로 만들 기능이 아니라 그 기능을 보여 줄 영역만 정하세요\n${skills.map((k) => `- ${k.icon || '🧩'} ${k.title}${k.desc ? `: ${String(k.desc).slice(0, 80)}` : ''}`).join('\n')}\n` : ''}${reviseBlock}
# 출력 형식 (다른 말 없이 JSON 만)
{
  "appName": "앱 이름",
  "summary": "전체 화면 구성과 화면 전환 흐름 설명 한두 문장",
  "screens": [
    {
      "id": "main",
      "title": "메인(학생) 화면",
      "regions": [
        { "id": "main-header", "title": "상단 헤더", "purpose": "앱 제목과 화면 전환·제어 버튼", "parts": [{ "t": "appbar", "text": "퀴즈 교실", "items": ["교사 화면"] }] },
        { "id": "main-body", "title": "메인 작업공간", "purpose": "핵심 인터랙션 및 결과 표시", "parts": [{ "t": "title", "text": "3번 문제", "sub": "10문제 중" }, { "t": "text", "n": 2 }, { "t": "buttons", "items": ["① 보기", "② 보기", "③ 보기"] }, { "t": "buttons", "items": ["제출"] }] }
      ],
      "layout": {
        "fill": true,
        "rows": [
          { "height": 1, "cells": [{ "id": "main-header", "width": 12 }] },
          { "height": 11, "cells": [{ "id": "main-body", "width": 12 }] }
        ]
      },
      "phone": ["main-header", "main-body"]
    },
    {
      "id": "admin",
      "title": "관리자(교사) 화면",
      "regions": [
        { "id": "admin-header", "title": "관리 헤더", "purpose": "설정 및 학생 화면 전환" },
        { "id": "admin-panel", "title": "관리 패널", "purpose": "관리·채점·내보내기 기능" }
      ],
      "layout": {
        "fill": true,
        "rows": [
          { "height": 1, "cells": [{ "id": "admin-header", "width": 12 }] },
          { "height": 11, "cells": [{ "id": "admin-panel", "width": 12 }] }
        ]
      }
    }
  ],
  "features": [
    { "region": "main-header", "name": "기능 이름", "desc": "사용자가 무엇을 누르면 어떻게 동작하는지 한 줄" }
  ]
}`;
}

function slugId(raw, taken) {
  let id = String(raw || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 32) || 'region';
  if (taken.has(id)) {
    let k = 2;
    while (taken.has(`${id}-${k}`)) k++;
    id = `${id}-${k}`;
  }
  taken.add(id);
  return id;
}

export function parseProposeResponse(text) {
  const raw = looseJson(text, 'object');
  if (!raw) throw new Error('AI 응답에서 레이아웃 추천 JSON 을 찾지 못했습니다');

  const takenRegs = new Set();
  const takenScrs = new Set();
  const rename = new Map();
  let colorIdx = 0;

  const rawScreens = Array.isArray(raw.screens) && raw.screens.length
    ? raw.screens.slice(0, 6)
    : [{ id: 'main', title: '메인 화면', regions: raw.regions, layout: raw.layout }];

  const screens = [];
  const allRegions = [];
  for (let si = 0; si < rawScreens.length; si++) {
    const sc = rawScreens[si] || {};
    const sid = slugId(sc.id || `screen-${si + 1}`, takenScrs);
    const stitle = String(sc.title || sid).slice(0, 40);
    const scRegs = (Array.isArray(sc.regions) ? sc.regions : []).slice(0, 10).map((r, idx) => {
      const id = slugId(r?.id || `${sid}-region-${idx + 1}`, takenRegs);
      if (r?.id && r.id !== id) rename.set(String(r.id), id);
      const reg = {
        id,
        screen: sid,
        title: String(r?.title || id).slice(0, 40),
        purpose: String(r?.purpose || '').slice(0, 300),
        color: COLORS[colorIdx++ % COLORS.length],
        enabled: true,
      };
      const parts = normalizeParts(r?.parts, 'ai');
      if (parts.length) reg.parts = parts;
      allRegions.push(reg);
      return reg;
    });
    if (!scRegs.length) continue;

    const fixId = (id) => rename.get(String(id || '')) || String(id || '');
    const fixCell = (c) => (c && typeof c === 'object' ? { ...c, ...(c.id ? { id: fixId(c.id) } : {}), ...(Array.isArray(c.stack) ? { stack: c.stack.map(fixCell) } : {}) } : c);
    const rawLayout = sc.layout && typeof sc.layout === 'object'
      ? { ...sc.layout, rows: Array.isArray(sc.layout.rows) ? sc.layout.rows.map((row) => ({ ...row, cells: (row?.cells || []).map(fixCell) })) : [] }
      : { fill: true, rows: scRegs.map((r) => ({ height: Math.max(1, Math.floor(12 / scRegs.length)), cells: [{ id: r.id, width: 12 }] })) };

    const layout = layoutFromRows(rawLayout, scRegs.map((r) => r.id));
    const own = new Set(scRegs.map((r) => r.id));
    const phone = [...new Set((Array.isArray(sc.phone) ? sc.phone : []).map(fixId))].filter((id) => own.has(id));
    const devices = normalizeDevices(sc.devices);
    screens.push({ id: sid, title: stitle, enabled: true, layout, ...(phone.length ? { phone } : {}), ...(sc.audience === 'teacher' ? { audience: 'teacher' } : {}), ...(sc.audience ? { audienceSaid: true } : {}), ...(devices.length ? { devices } : {}) });
  }
  // 🧑‍🏫 AI 가 audience 를 적지 않았으면 화면 이름(칠판·선생님·교사)으로 선생님 화면을 알아본다. 모든 화면이 걸리면(교사 업무 앱) 표시하지 않는다
  if (screens.length > 1 && !screens.some((sc) => sc.audience) && !screens.every((sc) => TEACHER_SCREEN_RE.test(sc.title))) {
    for (const sc of screens) if (!sc.audienceSaid && TEACHER_SCREEN_RE.test(sc.title)) sc.audience = 'teacher';
  }
  for (const sc of screens) delete sc.audienceSaid;
  if (screens.length < 2 || screens.every((sc) => sc.audience === 'teacher')) for (const sc of screens) delete sc.audience;
  if (!allRegions.length) throw new Error('추천된 영역이 없습니다');

  const fixId = (id) => rename.get(String(id || '')) || String(id || '');
  const validIds = new Set(allRegions.map((r) => r.id));
  const features = (Array.isArray(raw.features) ? raw.features : [])
    .map((f, idx) => ({
      id: `feat-${idx + 1}`,
      region: validIds.has(fixId(f?.region)) ? fixId(f?.region) : allRegions[0].id,
      name: String(f?.name || `기능 ${idx + 1}`).slice(0, 60),
      desc: String(f?.desc || '').slice(0, 240),
      enabled: true,
      implemented: false,
      verified: false,
      note: '',
    }))
    .filter((f) => f.name);

  const appName = cleanAppName(raw.appName);
  return {
    ...(appName ? { appName } : {}),
    summary: String(raw.summary || '').slice(0, 400),
    screens,
    regions: allRegions,
    layout: screens[0].layout,
    features,
  };
}

// AI 가 지어 준 앱 이름 다듬기: 한 줄·따옴표 없이·30자까지. 기본 이름이나 본보기 글자("앱 이름")면 없는 것으로 본다
// (아래 입력창으로 시작한 앱은 이름을 정하는 곳이 없어 끝까지 "내 웹앱"이었고, 내보낸 파일 제목·저장 자리 이름이 됐음 — 앱 5개 시뮬 2026-12-18 단점 11)
export const DEFAULT_APP_NAME = '내 웹앱';
export function cleanAppName(raw) {
  const name = String(raw ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30).trim();
  if (!name || name === DEFAULT_APP_NAME || name === '앱 이름' || name === '내 앱') return '';
  return name;
}

// ── ④ 사용자가 편집한 레이아웃 기준 → 영역별 프롬프트 + 기능 목록 분배 ──
export const DISTRIBUTE_PROMPTS_SYSTEM = `당신은 웹앱 리드 개발자입니다.
사용자가 캔버스에서 최종 확정·편집한 레이아웃(각 영역의 ID, 이름, 위치, 크기)과 원래 워크로드를 보고:
1) 각 영역 개발자가 독립적으로 구현할 수 있도록 구체적인 구현 프롬프트(view.html/style.css/script.js 내용, 요소 id, 영역 간 app.emit/on 및 app.set/get 이벤트 이름 통일)를 작성합니다.
2) 검증 단계에서 전수 점검할 최종 기능 체크리스트(checklist)를 영역별로 정리합니다.
요소 id 는 화면이 달라도 앱 전체에서 한 번만 쓰이므로, 화면마다 비슷한 영역(머리글·아래 탭 등)에도 영역 ID 를 앞에 붙인 서로 다른 id 를 정해 주세요 (예: inp-tab-home, sum-tab-home). 저장 키(app.store)도 영역 ID 를 앞에 붙이게 하세요.
아래는 영역 개발자가 받는 런타임 약속입니다. 지시에 쓰는 이벤트·공유 상태·화면 이동은 이 안에서만 고르고, 없는 이름(예: 'screen' 이벤트, group:change 같은 주인 없는 이름)을 지어내지 마세요.
여러 영역이 함께 쓰는 자료(고른 모둠, 측정값 목록 등)는 공유 상태 하나로 정하고, 그 키·기본값의 모양(예: app.persist('mea-table:rows', {}) → { "1모둠": [{ "L": "0.2", "t10": "8.98" }] })을 넣는 영역과 읽는 영역 지시에 똑같이 적으세요.
영역에 position:fixed 를 시키지 말고, 화면 글에 "왼쪽/오른쪽" 위치 말을 쓰게 하지 마세요 (휴대폰에서는 위아래로 쌓임).

${RUNTIME_CONTRACT}

반드시 JSON 만 출력하세요.`;

// 레이아웃 그리드 한 줄: 화면이 여러 개면 화면마다 행 수가 다르므로 모두 적는다 (layout.grid 는 첫 화면 값일 뿐)
export function gridSummary(layout) {
  const g = layout.grid || {};
  const scs = Array.isArray(layout.screens) ? layout.screens : [];
  const fill = (x) => (x.fill === false ? '스크롤 페이지' : '화면 채우기');
  if (scs.length > 1) return `화면마다: ${scs.map((sc) => { const sg = sc.grid || g; return `${sc.id} ${sg.cols}열 × ${sg.rows}행`; }).join(', ')} · ${fill(scs[0].grid || g)} · 위치 x·y 는 그 화면 안 좌표`;
  return `${g.cols}열 × ${g.rows}행, ${fill(g)}`;
}

// 화면마다 둔 탭 영역 [{ id, screen }]: 맨 아래(또는 위쪽 탭이면 맨 위) 줄 전체를 차지하고, id 가 -tabs/-nav 로 끝나거나 뼈대에 탭 바가 있는 칸
export function tabRegions(layout) {
  const out = [];
  for (const { region: r, parent, screen } of flatten(layout)) {
    if (isContainer(r) || !parent?.grid) continue;
    const bottom = (r.y + r.h >= parent.grid.rows || r.y <= 1) && r.w >= parent.grid.cols;
    const named = /-(tabs?|nav|tabbar)$/.test(r.id) || (r.parts || []).some((p) => p?.t === 'tabbar');
    if (bottom && named) out.push({ id: r.id, screen: screen || '' });
  }
  return out;
}

// 칸이 많으면 한 번에 모든 칸의 지시를 쓰게 하지 않고 화면 차례대로 묶어 나눠 묻는다.
// (칸 19~25개 지시 + 점검표를 JSON 하나로 쓰면 답이 2~3만 자라 구독 CLI 가 제한 시간 안에 못 끝냄 —
//  2026-12-15 센서 수업 시뮬레이션 5개가 모두 여기서 멈췄다.) 10칸까지는 지금처럼 한 번에.
export const DISTRIBUTE_BATCH = 8;
export function distributeBatches(layout, max = DISTRIBUTE_BATCH) {
  const leaves = flatten(layout).filter((e) => !isContainer(e.region));
  if (leaves.length <= max + 2) return [leaves.map((e) => e.region.id)];
  const byScreen = new Map();
  for (const e of leaves) {
    const k = e.screen || '';
    if (!byScreen.has(k)) byScreen.set(k, []);
    byScreen.get(k).push(e.region.id);
  }
  const batches = [];
  let cur = [];
  for (const ids of byScreen.values()) {
    // 한 화면의 칸은 되도록 같은 묶음에 (화면이 max 보다 크면 그 화면만 나눔)
    for (let i = 0; i < ids.length; i += max) {
      const part = ids.slice(i, i + max);
      if (cur.length && cur.length + part.length > max) { batches.push(cur); cur = []; }
      cur.push(...part);
    }
  }
  if (cur.length) batches.push(cur);
  return batches;
}

// 앞 묶음에서 정한 약속(요약 + 칸마다 공유 상태·이벤트·자료 모양)을 다음 묶음에 넘길 글
export function agreedSoFar(done = []) {
  const lines = [];
  for (const d of done) {
    if (!d) continue;
    if (d.summary) lines.push(`- 요약: ${clipText(d.summary, 600)}`);
    for (const p of d.prompts || []) lines.push(`- ${p.region}: ${regionContract(p.prompt, 360)}`);
  }
  return lines.join('\n');
}

export function buildDistributePrompt({ workload, layout, existingChecklist = [], decisions = '', skillsSection = '', batch = null }) {
  const leaves = flatten(layout).filter((e) => !isContainer(e.region));
  const screensNote = Array.isArray(layout.screens) && layout.screens.length > 1
    ? `\n# 멀티 화면 구성 (화면 전환은 반드시 app.navigate('화면ID') 사용)\n${layout.screens.map((s) => `- ${s.id}: ${s.title || s.id}${s.grid ? ` (${s.grid.cols}열 × ${s.grid.rows}행)` : ''}${s.audience === 'teacher' ? (normalizeDevices(s.devices).length ? ' — 🧑‍🏫 선생님 화면(학생에게 잠김)' : ' — 🧑‍🏫 선생님 화면(학생에게 잠김, 전자칠판에 띄움 → 글씨 크게)') : ''}${normalizeDevices(s.devices).length ? ` · 쓰는 기기: ${devicesText(s.devices)} (이 기기에서만 씀)` : ''}`).join('\n')}\n`
    : '';
  const regionList = leaves
    .map(({ region: r, screen }) => `- ${r.id}${screen ? ` [화면:${screen}]` : ''} ("${r.title || r.id}", 위치 x=${r.x}, y=${r.y}, 크기 ${r.w}×${r.h}칸)${r.summary ? ` — 메모: ${r.summary}` : ''}`)
    .join('\n');
  const tabs = tabRegions(layout);
  const tabsNote = tabs.length > 1
    ? `\n# 아래 탭 영역 (화면마다 하나 — 모두 같은 탭 막대입니다)\n${tabs.map((t) => `- ${t.id} [화면:${t.screen}]`).join('\n')}\n이 영역들에는 같은 짧은 지시를 주세요: <nav> 안에 화면마다 버튼 하나(아이콘+짧은 이름, 버튼 id 는 "<영역ID>-<화면ID>", data-go="화면ID")만 두고 앱 이름·다른 내용은 넣지 않기, 누르면 app.navigate('화면ID'), 지금 화면 버튼 색칠은 app.getScreen() 과 app.on('screen:change'). position:fixed 는 쓰지 않습니다(휴대폰에서는 제작기가 화면 아래에 붙임). 다른 영역 지시에는 화면 이동 탭을 넣지 마세요.\n`
    : '';
  const prevFeats = existingChecklist.length
    ? `\n# 참고: 이전 초안 기능 목록\n${existingChecklist.map((f) => `- [${f.region}] ${f.name}: ${f.desc}`).join('\n')}\n`
    : '';
  // 묶음으로 나눠 물을 때: 앞부분(앱 전체 그림)은 묶음마다 똑같이 두고(프롬프트 캐시), 이번 묶음 안내만 뒤에 붙인다
  const batchNote = batch && batch.total > 1
    ? `\n# 이번 차례에 쓸 칸 (${batch.index + 1}/${batch.total}번째 묶음)
칸이 많아 몇 번에 나눠 씁니다. 이번 답의 prompts 와 checklist 에는 아래 칸만 넣으세요 (위 목록은 앱 전체를 알도록 보여 준 것이고, 나머지 칸은 다른 차례에 씁니다):
${batch.ids.map((id) => `- ${id}`).join('\n')}
${batch.agreed ? `\n# 앞 차례에서 이미 정한 약속 (이벤트·공유 상태 이름과 자료 모양을 그대로 따르고, 새로 바꾸지 마세요)\n${batch.agreed}\n` : '\n이번이 첫 차례입니다. 여러 칸이 함께 쓸 이벤트·공유 상태 이름과 자료 모양을 summary 에 분명히 적어 두세요 (다음 차례가 그대로 따릅니다).\n'}`
    : '';
  return `# 앱 이름: ${layout.name}
${memoSection(decisions)}
# 원래 워크로드
${workload}
${screensNote}
# 사용자가 최종 편집·확정한 레이아웃 (${gridSummary(layout)})
${regionList}
${tabsNote}${prevFeats}${skillsSection ? `${skillsSection}(영역 프롬프트에서 위 기능을 직접 다시 만들라고 하지 말고, 어느 영역이 어떤 app.* 함수를 부를지 적으세요. 저장은 app.store/app.persist, 백업 버튼은 이미 있음)\n` : ''}${batchNote}
# 출력 형식 (다른 말 없이 JSON 만)
{
  "summary": "영역 간 이벤트 규약 및 분배 요약",
  "prompts": [
    { "region": "실제영역ID", "prompt": "이 영역에 구현할 구체적 요구사항, 주요 요소 id, 주고받을 app.emit/app.on/app.set/app.get 이름" }
  ],
  "checklist": [
    { "region": "실제영역ID", "name": "기능 이름", "desc": "검증할 핵심 동작 한 줄" }
  ]
}`;
}

export function parseDistributeResponse(text, validRegionIds) {
  const raw = looseJson(text, 'object');
  if (!raw) throw new Error('AI 응답에서 프롬프트 분배 JSON 을 찾지 못했습니다');
  const valid = new Set(validRegionIds);
  const prompts = (Array.isArray(raw.prompts) ? raw.prompts : [])
    .map((p) => ({ region: String(p?.region || '').trim(), prompt: String(p?.prompt || '').trim() }))
    .filter((p) => valid.has(p.region) && p.prompt);
  const checklist = (Array.isArray(raw.checklist) ? raw.checklist : [])
    .map((f, idx) => ({
      id: `feat-${idx + 1}`,
      region: valid.has(String(f?.region || '').trim()) ? String(f.region).trim() : validRegionIds[0] || '',
      name: String(f?.name || `기능 ${idx + 1}`).slice(0, 60),
      desc: String(f?.desc || '').slice(0, 240),
      implemented: false,
      verified: false,
      note: '',
    }))
    .filter((f) => f.region && f.name);
  return { summary: String(raw.summary || ''), prompts, checklist };
}

// ── ⑥ 기능 목록 점검: 실제 영역 코드 + 통합 검증 리포트 + 직접 조작(탐색 점검) 결과와 대조 ──
// 판정은 그 기능이 속한 영역의 문제만 본다 (다른 영역의 실패로 이 기능을 떨어뜨리지 않는다)
export function reconcileChecklist(checklist = [], verifyReport = null, regionFiles = {}) {
  const syntaxByRegion = new Set((verifyReport?.syntaxErrors || []).map((e) => e.region));
  const runtimeByRegion = new Set((verifyReport?.browser?.runtimeErrors || []).map((e) => e.region).filter(Boolean));
  const connErrors = (verifyReport?.connectionIssues || []).filter((c) => c.level === 'error');
  const connRegions = (c) => (Array.isArray(c.regions) ? c.regions : []);
  const tests = (verifyReport?.browser?.testResults || []).filter((t) => t.ok || !t.suspect);
  const testRegions = (t) => new Set((t.steps || []).map((st) => st.region).filter(Boolean));
  const explore = verifyReport?.explore && !verifyReport.explore.error ? verifyReport.explore : null;
  const exploreOf = (id) => explore?.regions?.find((r) => r.id === id) || null;
  // 실제 브라우저로 눌러 봤는지: 못 했으면 기능은 '코드만 확인'이다 (verified 는 "찾은 문제 없음"이라는 뜻으로 그대로 둔다 —
  // 브라우저가 없는 컴퓨터·웹 버전에서도 내보낼 수 있어야 하므로 막지는 않고, pressed 로 따로 알린다)
  const pressed = Boolean(verifyReport?.browser);

  const next = checklist.map((f) => {
    const files = regionFiles[f.region] || {};
    const implemented = Boolean((files.html || '').trim());
    const hasSyntaxErr = syntaxByRegion.has(f.region);
    const hasRuntimeErr = runtimeByRegion.has(f.region);
    const hasConnErr = connErrors.some((c) => connRegions(c).includes(f.region));
    const myTests = tests.filter((t) => testRegions(t).has(f.region));
    const failedTests = myTests.filter((t) => !t.ok);
    const ex = exploreOf(f.region);
    const exErrors = ex ? ex.errors.length : 0;
    const exReverted = ex ? ex.reloadReverted.length : 0;
    const exLogic = ex ? (ex.logic || []).filter((x) => x.level === 'error').length : 0;
    const notes = [];
    if (!implemented) notes.push('마크업 미구현');
    if (hasSyntaxErr) notes.push('문법 오류');
    if (hasRuntimeErr) notes.push('런타임 오류');
    if (hasConnErr) notes.push('이벤트/상태 연결 오류');
    if (failedTests.length) notes.push(`이 영역 시나리오 테스트 실패 ${failedTests.length}건`);
    if (exErrors) notes.push(`직접 조작 중 오류 ${exErrors}건`);
    if (exReverted) notes.push('새로고침하면 저장한 내용이 화면에 돌아오지 않음');
    if (exLogic) notes.push(`계산 오류 ${exLogic}건`);
    if (ex?.deadButtons?.length) notes.push(`눌러도 반응 없는 버튼: ${ex.deadButtons.slice(0, 3).join(', ')}`);
    const verified = Boolean(verifyReport) && implemented && !hasSyntaxErr && !hasRuntimeErr && !hasConnErr && !failedTests.length && !exErrors && !exReverted && !exLogic;
    if (verified && !pressed) notes.push('코드만 확인 · 눌러 보지는 못함');
    return { ...f, implemented, verified, pressed: verified && pressed, note: notes.join(' · ') };
  });

  const deployReady = Boolean(verifyReport?.ok) && (next.length === 0 || next.every((f) => f.implemented && f.verified));
  return { checklist: next, deployReady, pressed };
}

// ── ④-1 계획 점검: 지시 분배(계획)가 약하면 강한 모델이 코드를 잘 써도 앱이 틀린다 ──
// (예: 회비 앱에 회원 명단을 넣는 곳이 없음, 받는 쪽만 있고 보내는 쪽이 없는 이벤트)
// 1) 코드 없이 지시 글만 보고 찾는 것  2) 계획을 쓴 모델과 별개로 '주 모델'이 한 번 검토 → 영역 지시에 덧붙임
const EMIT_RE = /(?:app\.)?emit\(\s*['"`]([\w:.-]+)['"`]/g;
// app.on( 또는 맨 on( 만 — t.on('tick') · sw.on('end') 같은 초시계·센서 '객체'의 이벤트는 그 객체가 스스로 보내므로 칸끼리의 약속이 아님
const ON_RE = /(?:\bapp\.|(?<![\w$.\])]))on\(\s*['"`]([\w:.-]+)['"`]/g;
const SET_RE = /app\.set\(\s*['"`]([\w:.-]+)['"`]/g;
const GET_RE = /app\.get\(\s*['"`]([\w:.-]+)['"`]/g;
const names = (re, s) => [...String(s).matchAll(re)].map((m) => m[1]);
// 계획 글은 코드가 아니라 말이라 app.emit( 처럼 정확히 쓰지 않는 경우가 많다: "emit 'x'", "'x' 를 보내", "app.persist('k')", "state:k".
// 그런 말도 보내는/넣는 쪽으로 친다 (안 그러면 "보내는 칸이 없습니다" 헛오류가 계획 점검 AI 에게 감, 2026-12-09)
const Q = `['"\`‘’“”]`;
const EMIT_SAY_RE = new RegExp(`(?:emit|보내[^\\s'"\`]*|알리[^\\s'"\`]*|send)\\s*\\(?\\s*${Q}([\\w:.-]+)${Q}|${Q}([\\w:.-]+)${Q}\\s*(?:을|를|이벤트(?:를)?)?\\s*(?:emit|보내|보냄|알림|알려)`, 'g');
const SET_SAY_RE = new RegExp(`(?:app\\.persist|persist|app\\.set|set|저장)\\s*\\(\\s*${Q}([\\w:.-]+)${Q}`, 'g');
const STATE_RE = /\bstate:([\w.-][\w:.-]*)/g;
const both = (re, s) => [...String(s).matchAll(re)].map((m) => m[1] || m[2]).filter(Boolean);
// 런타임이 스스로 보내는 이벤트 (화면 바뀜·앱 준비·공유 상태 바뀜·타이머)
const BUILTIN_EVENT = /^(state:|screen:|app:|timer:)/;
// 콜론 없는 초시계·센서 객체 이벤트 이름 (계획 글에 "on('tick')" 처럼 객체 없이 적혀도 칸끼리의 약속으로 보지 않음)
const OBJECT_EVENT = /^(tick|end|stop|start|lap|pause|reset|data|done)$/;
// 모듈 함수 부르기(app.board.send('results') · app.outbox.send('x:eval') · app.store.set('k'))는 칸끼리 주고받는 이벤트·공유 값이 아니다.
// 'send(' 낱말 때문에 "보내지만 받는 칸이 없습니다" 헛경보가 다섯 수업 모두 났다 (센서 실험 수업 시뮬레이션 2026-12-15) → 검사 전에 지운다
const MODULE_CALL_RE = /\bapp\.(?!(?:emit|on|off|once|set|get|persist)\b)[A-Za-z]\w*\.[\w.]+\s*\(/g;
export const scrubModuleCalls = (s) => String(s || '').replace(MODULE_CALL_RE, 'app.module(');

// 다른 영역 AI 에게 보일 이 칸의 '약속' 요약: 앞 문장 몇 개 + 공유 상태(기본값 모양)·이벤트·저장 키
// (앞 100자만 자르면 공유 자료의 모양·기본값이 빠져 영역마다 다른 모양을 지어냄)
export function regionContract(prompt, max = 480) {
  const text = String(prompt || '');
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  // 함수 인자(기본값·보내는 자료)를 괄호 짝을 맞춰 읽는다. 너무 길면 이름만
  const argAfter = (at) => {
    let depth = 0;
    let i = at;
    for (; i < text.length && i - at < 160; i++) {
      const c = text[i];
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) break; depth--; }
    }
    return i - at < 160 ? text.slice(at, i).replace(/\s+/g, ' ').trim() : '';
  };
  const persisted = [];
  for (const m of text.matchAll(/app\.persist\(\s*['"`]([\w:.-]+)['"`]\s*,\s*/g)) {
    const def = argAfter(m.index + m[0].length);
    persisted.push(def ? `${m[1]}=${def}` : m[1]);
  }
  // 보내는 이벤트의 자료 모양: app.emit('x:y', { group, rows }) → x:y({ group, rows })
  const payload = new Map();
  for (const m of text.matchAll(/app\.emit\(\s*['"`]([\w:.-]+)['"`]\s*,\s*/g)) {
    const a = argAfter(m.index + m[0].length);
    if (a && /^[{[]/.test(a) && !payload.has(m[1])) payload.set(m[1], a);
  }
  // 글로 적은 자료 모양: "구조 { 모둠: [ { L, t10 } ] }" 같은 것
  const bracket = (at) => {
    const inner = argAfter(at + 1);
    const close = { '{': '}', '[': ']' }[text[at]];
    return inner ? `${text[at]} ${inner} ${close}` : '';
  };
  const shapes = [...new Set([...text.matchAll(/(?:구조|모양|객체|형식|형태)\s*:?\s*(?=[{[])/g)].map((m) => bracket(m.index + m[0].length)).filter(Boolean))].slice(0, 2);
  const uniq = (re) => [...new Set(names(re, text))];
  const pKeys = new Set(persisted.map((x) => x.split('=')[0]));
  const states = [...persisted, ...uniq(SET_RE).filter((k) => !pKeys.has(k))];
  const reads = uniq(GET_RE).filter((k) => !pKeys.has(k) && !states.includes(k));
  const sends = uniq(EMIT_RE);
  const hears = uniq(ON_RE).filter((n) => !sends.includes(n));
  const stores = [...new Set([...text.matchAll(/app\.store\.(?:set|get)\(\s*['"`]([\w:.-]+)['"`]/g)].map((m) => m[1]))];
  const deal = [
    states.length ? `넣는 공유 상태 ${states.join(', ')}` : '',
    reads.length ? `읽는 공유 상태 ${reads.join(', ')}` : '',
    sends.length ? `보냄 ${sends.map((n) => (payload.has(n) ? `${n}(${payload.get(n)})` : n)).join(', ')}` : '',
    hears.length ? `받음 ${hears.join(', ')}` : '',
    stores.length ? `저장 키 ${stores.join(', ')}` : '',
    shapes.length ? `자료 모양 ${shapes.join(' / ')}` : '',
  ].filter(Boolean).join(' · ');
  const dealText = deal ? clipText(`[약속] ${deal}`, Math.round(max * 0.6)) : '';
  const gist = clipText(flat.replace(/\[계획 점검에서 덧붙임\].*$/, '').trim(), Math.max(120, max - dealText.length - 3));
  return dealText ? `${gist} ${dealText}` : gist;
}

// prompts: [{ region, prompt }], leaves: [영역ID], provides: { events, states } (켠 모듈이 보내는 것)
export function checkDistributePlan({ prompts = [], leaves = [], provides = { events: [], states: [] } } = {}) {
  const issues = [];
  const by = new Map(prompts.map((p) => [p.region, p.prompt]));
  const missing = leaves.filter((id) => !String(by.get(id) || '').trim());
  if (missing.length) issues.push({ kind: 'no-prompt', level: 'error', regions: missing, text: `구현 지시가 없는 칸: ${missing.join(', ')}` });
  for (const p of prompts) if (String(p.prompt).length < 40) issues.push({ kind: 'thin', level: 'warn', regions: [p.region], text: `${p.region} 지시가 너무 짧습니다 (${String(p.prompt).length}자)` });
  const emits = new Map(); const ons = new Map(); const sets = new Map(); const gets = new Map();
  const add = (m, k, r) => m.set(k, [...new Set([...(m.get(k) || []), r])]);
  for (const p of prompts) {
    const t = scrubModuleCalls(p.prompt);
    for (const n of names(EMIT_RE, t)) add(emits, n, p.region);
    for (const n of both(EMIT_SAY_RE, t)) add(emits, n, p.region);
    for (const n of names(ON_RE, t)) add(ons, n, p.region);
    for (const n of names(SET_RE, t)) add(sets, n, p.region);
    for (const n of names(SET_SAY_RE, t)) add(sets, n, p.region);
    for (const n of names(GET_RE, t)) add(gets, n, p.region);
  }
  const modEvents = new Set(provides.events || []);
  const modStates = new Set(provides.states || []);
  const builtin = (n) => BUILTIN_EVENT.test(n) || OBJECT_EVENT.test(n) || modEvents.has(n);
  // 이름이 지시 어딘가에 따옴표로 나오면(다른 칸이 말로 적어 둠) 짝이 있을 수 있다 → 오류가 아니라 확인 필요
  const mentionedElsewhere = (n, rs) => prompts.some((p) => !rs.includes(p.region) && new RegExp(`${Q}${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${Q}`).test(p.prompt));
  // 공유 상태 키 이름으로 기다림: app.set('k') 는 'state:k' 로 알린다 ("change:k" · "k:changed" 도 같은 뜻으로 쓴 것)
  const stateKeyOf = (n) => { const k = n.replace(/^change:|^changed:|:changed?$|:change$/, ''); return sets.has(k) || modStates.has(k) ? k : ''; };
  for (const [n, rs] of ons) {
    if (emits.has(n) || builtin(n)) continue;
    const k = stateKeyOf(n);
    if (k) { issues.push({ kind: 'listen-state-name', level: 'warn', regions: rs, name: n, text: `${rs.join(', ')} 이(가) "${n}" 을(를) 기다립니다. 공유 값 "${k}" 는 app.set 할 때 "state:${k}" 로 알리므로 app.on('state:${k}') 로 받으세요` }); continue; }
    if (n === 'screen') { issues.push({ kind: 'listen-builtin-name', level: 'warn', regions: rs, name: n, text: `${rs.join(', ')} 이(가) "screen" 을 기다립니다. 화면이 바뀔 때는 "screen:change" 로 알립니다 (app.on('screen:change'))` }); continue; }
    const soft = mentionedElsewhere(n, rs);
    issues.push({ kind: 'listen-no-sender', level: soft ? 'warn' : 'error', regions: rs, name: n, text: `"${n}" 을(를) ${rs.join(', ')} 이(가) 기다리지만 보내는 칸이 없습니다${soft ? ' (다른 칸 지시에 이름은 나오니 보내는 쪽에 app.emit(\'' + n + '\') 이 있는지만 확인)' : ''}` });
  }
  for (const [n, rs] of emits) {
    if (ons.has(n) || builtin(n)) continue;
    issues.push({ kind: 'send-no-listener', level: 'warn', regions: rs, name: n, text: `"${n}" 을(를) ${rs.join(', ')} 이(가) 보내지만 받는 칸이 없습니다` });
  }
  for (const [n, rs] of gets) {
    if (sets.has(n) || modStates.has(n)) continue;
    if (mentionedElsewhere(n, rs)) { issues.push({ kind: 'get-no-set', level: 'warn', regions: rs, name: n, text: `공유 값 "${n}" 을(를) ${rs.join(', ')} 이(가) 읽는데, 넣는 칸 지시에 app.set('${n}', …) 이 분명히 적혀 있지 않습니다 (이름은 다른 칸 지시에 나옴)` }); continue; }
    issues.push({ kind: 'get-no-set', level: 'error', regions: rs, name: n, text: `공유 값 "${n}" 을(를) ${rs.join(', ')} 이(가) 읽지만 넣는 칸이 없습니다` });
  }
  return issues;
}

export const PLAN_REVIEW_SYSTEM = `당신은 웹앱 계획 검토자입니다. 다른 AI 가 쓴 '칸(영역)별 구현 지시'를, 코드를 쓰기 전에 사용자의 원래 요청과 맞대어 검토합니다.
코드를 쓰지 말고, 지시에 빠졌거나 서로 어긋난 것만 찾아 그 칸 지시에 덧붙일 문장을 주세요. 반드시 JSON 만 출력합니다.
지시가 아래 런타임 약속을 어기면(없는 화면 이벤트 이름, 화면 이동을 app.navigate 대신 다른 방법으로, 영역·탭 막대에 position:fixed, 화면 글에 왼쪽/오른쪽 위치 말) 그것도 고칠 문장을 주세요.

${RUNTIME_CONTRACT}`;

export function buildPlanReviewPrompt({ workload, layout, prompts = [], issues = [], skillsSection = '' }) {
  const leaves = flatten(layout).filter((e) => !isContainer(e.region));
  const by = new Map(prompts.map((p) => [p.region, p.prompt]));
  return `# 사용자의 원래 요청
${workload}

# 화면과 칸
${leaves.map(({ region: r, screen }) => `## ${r.id}${screen ? ` [화면:${screen}]` : ''} "${r.title || r.id}"\n${by.get(r.id) || '(지시 없음)'}`).join('\n\n')}
${skillsSection ? `\n${skillsSection}` : ''}
# 제작기가 글만 보고 찾은 점
${issues.length ? issues.map((i) => `- [${i.level}] ${i.text}`).join('\n') : '- (없음)'}

# 검토할 것 (하나씩 따져 보세요)
1. 요청의 핵심 일(예: 미납자 찾기, 센서 값 기록)이 실제로 되려면 필요한 자료가 어느 칸에서 '입력'되는가? 보여 주기만 하고 넣는 곳이 없는 자료(예: 회원 명단, 학생 명단, 항목 목록, 설정값)가 있으면 알맞은 칸에 입력·고치기·지우기를 덧붙이세요.
2. 위 '찾은 점'의 받는 쪽만 있는 이벤트·공유 값은 보내는/넣는 칸 지시를 덧붙여 짝을 맞추세요.
3. 같은 자료를 두 칸이 다른 저장 키·모양으로 다루면 하나로 맞추세요 (공유 상태 키 하나와 기본값 모양을 양쪽 지시에 똑같이).
4. 요청에 있는데 어느 칸에도 없는 기능이 있으면 가장 알맞은 칸에 덧붙이세요.
문제가 없으면 fixes 는 빈 배열입니다. 칸 ID 는 위 목록에 있는 것만 씁니다.

# 출력 형식 (JSON 만)
{
  "ok": true,
  "problems": ["사용자도 알아들을 쉬운 말로 찾은 문제 한 줄"],
  "fixes": [ { "region": "칸ID", "add": "그 칸 지시에 덧붙일 구체적 문장 (요소 id, 저장 키, 이벤트 이름 포함)" } ]
}`;
}

export function parsePlanReview(text, validRegionIds) {
  const s = String(text || '');
  const i = s.indexOf('{');
  const j = s.lastIndexOf('}');
  if (i < 0 || j <= i) return { ok: true, problems: [], fixes: [], unreadable: true };
  let raw;
  try { raw = JSON.parse(s.slice(i, j + 1)); } catch { return { ok: true, problems: [], fixes: [], unreadable: true }; }
  const valid = new Set(validRegionIds);
  const fixes = (Array.isArray(raw.fixes) ? raw.fixes : [])
    .map((f) => ({ region: String(f?.region || '').trim(), add: String(f?.add || '').trim().slice(0, 1500) }))
    .filter((f) => valid.has(f.region) && f.add)
    // 보통 12개면 넉넉하지만, 칸이 많은 앱에서 지시 없는 칸마다 하나씩 써 준 것은 자르지 않는다 (칸 수만큼)
    .slice(0, Math.max(12, valid.size));
  const problems = (Array.isArray(raw.problems) ? raw.problems : []).map((p) => String(p).slice(0, 200)).filter(Boolean).slice(0, 8);
  return { ok: !fixes.length, problems, fixes };
}

// 검토에서 받은 덧붙일 지시를 칸 지시 끝에 붙인다 (원래 지시는 그대로).
// 지시가 아예 없던 칸에 온 덧붙임은 그 칸의 지시로 삼는다. 예전에는 지시가 있는 칸에만 붙이고 나머지는 버려서,
// 계획 점검이 "지시 없는 칸"을 찾아 칸마다 지시를 써 줘도 그 칸이 빈 채로 "만들기 끝"이 됐다
// (앱 5개 시뮬 2026-12-18 단점 1: 25칸 중 5칸에만 지시, 화면에는 "빠진 것 12곳 덧붙임"인데 실제로 붙은 칸은 1개)
export function applyPlanReview(prompts, fixes) {
  const adds = new Map();
  for (const f of fixes) adds.set(f.region, [...(adds.get(f.region) || []), f.add]);
  const lines = (id) => adds.get(id).map((a) => `- ${a}`).join('\n');
  const have = new Set(prompts.filter((p) => String(p.prompt || '').trim()).map((p) => p.region));
  const out = [];
  for (const p of prompts) {
    if (!adds.has(p.region)) out.push(p);
    else if (have.has(p.region)) out.push({ ...p, prompt: `${p.prompt}\n\n[계획 점검에서 덧붙임]\n${lines(p.region)}` });
    // 지시가 빈 칸에 온 덧붙임은 아래에서 그 칸의 지시로 새로 넣는다
  }
  for (const id of adds.keys()) if (!have.has(id)) out.push({ region: id, prompt: `이 칸은 처음 나눈 지시에 빠져 있어, 계획 점검이 쓴 지시입니다.\n${lines(id)}` });
  return out;
}

// 지시가 없는 칸 ID (잎 칸 차례대로)
export function missingPromptIds(prompts, leafIds) {
  const have = new Set((prompts || []).filter((p) => String(p?.prompt || '').trim()).map((p) => p.region));
  return (leafIds || []).filter((id) => !have.has(id));
}

// 다시 묻고 계획 점검까지 해도 지시가 없는 칸을 빈 채로 두지 않는다: 칸 이름·메모로 바탕 지시를 넣고 어느 칸인지 돌려준다.
// (칸 AI 는 앱 전체 요청과 다른 칸 요약을 함께 받으므로 이름만으로도 그 칸의 일을 찾아 만든다. 빈 칸으로 남기는 것보다 낫고, 화면에 따로 알린다)
// leaves: [{ id, title, summary }] (레이아웃 차례). 돌려주는 prompts 는 레이아웃 차례로 맞춘다
export function fillMissingPrompts(prompts, leaves) {
  const by = new Map((prompts || []).filter((p) => String(p?.prompt || '').trim()).map((p) => [p.region, p]));
  const ids = new Set((leaves || []).map((r) => r.id));
  const filled = [];
  const out = [];
  for (const r of leaves || []) {
    if (by.has(r.id)) { out.push(by.get(r.id)); continue; }
    filled.push(r.id);
    const memo = String(r.summary || '').replace(/\s+/g, ' ').trim();
    out.push({
      region: r.id,
      prompt: `"${r.title || r.id}" 칸입니다${memo ? ` — ${memo}` : ''}.\n이 칸은 계획에서 따로 지시를 받지 못했습니다. 앱 전체 요청에서 이 칸 이름에 해당하는 기능을 찾아 빠짐없이 만드세요. 다른 칸과 주고받는 이벤트·공유 상태·저장 키는 "다른 영역" 요약에 적힌 이름과 모양을 그대로 따르고, 새 이름을 지어내지 마세요.`,
    });
  }
  for (const p of prompts || []) if (!ids.has(p.region) && String(p?.prompt || '').trim()) out.push(p);
  return { prompts: out, filled };
}
