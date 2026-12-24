// 스킬: 만든 웹앱에 끼워 넣는 재사용 기능 묶음.
// 켜 둔 스킬은 빌드할 때 앱 런타임(window.app)에 붙고, 영역을 만드는 AI 에게 사용법이 함께 전달된다.
// 저장 위치: projects/<이름>/skills.json  { enabled: ['print', ...], options: { backupButton: true, sheetsUrl, sheetsScript } }
import { GRADES_RUNTIME, GROUPS_RUNTIME, GROUPS_CSS, TIMER_RUNTIME, TIMER_CSS, SHEETS_RUNTIME, SHEETS_CSS, SHEETS_SCRIPT, QR_RUNTIME, QR_CSS } from './skills-more.js';
import { MODULES } from './modules/index.js';

export { SHEETS_SCRIPT };

export const SKILLS = [
  {
    id: 'print',
    icon: '🖨',
    title: '인쇄 스타일 자동',
    desc: '인쇄(Ctrl+P)할 때 버튼·입력 도구를 숨기고, 화면 높이 고정을 풀어 내용이 잘리지 않게 A4 에 맞춰 찍습니다. 원하는 칸만 골라 인쇄하는 단추도 만들 수 있어요.',
    keywords: ['인쇄', '출력', '프린트', 'print', 'a4', '종이'],
    default: true,
  },
  {
    id: 'backup',
    icon: '💾',
    title: '데이터 저장·백업',
    desc: '적은 내용을 이 기기에 자동으로 저장하고, 💾 버튼으로 백업 파일을 내려받거나 다시 불러옵니다. 다른 PC 로 옮길 때 씁니다.',
    keywords: ['저장', '백업', '기록', '누적', '불러오기', '새로고침', '유지', 'localstorage'],
    default: false,
  },
  {
    id: 'roster',
    icon: '👥',
    title: '명단 업로드',
    desc: '엑셀(.xlsx)·CSV·붙여넣은 표에서 이름·번호·학번·반 열을 찾아 학생 명단으로 바꿉니다. 한글 CSV(EUC-KR)도 읽습니다.',
    // '학생'·'이름'·'번호' 한 낱말은 거의 모든 요청에 나오므로 혼자서는 켜지 않는다 ('반' 한 글자는 반영·반복에도 걸린다)
    // '엑셀'·'csv' 도 "엑셀로 내려받기"에 나오므로 올리기·불러오기와 한 문장에 있을 때만
    keywords: ['명단', '명렬', '출석', '학번', '학급', '우리 반', '반별', '학생별', '학생 목록', '이름 목록', '이름순', '번호순',
      { all: [['학생', '아이들', '친구들'], ['이름', '번호']], near: 5 }, { all: ['이름', '번호'], near: 6 },
      { all: [['엑셀', 'csv', 'xlsx'], ['올리', '올려', '올린', '올릴', '업로드', '불러', '가져오', '가져와', '붙여넣', '붙여 넣', '읽어']] }],
    default: false,
  },
  {
    id: 'formScan',
    icon: '📋',
    title: '양식 분석하기',
    desc: '학교 양식 엑셀·CSV 를 읽어 제목, 머리글 행, 열 이름과 종류(숫자·날짜·이름·글), 채울 빈 줄 수를 알아내고, 앱 데이터를 같은 열 순서로 채워 CSV 로 내보냅니다.',
    keywords: ['양식', '서식', '템플릿', '나이스', '공문', '제출용', '제출 양식', '보고서 양식', '표 양식'], // '표'·'보고' 는 발표·보고서에도 걸린다
    default: false,
  },
  {
    id: 'grades',
    icon: '📊',
    title: '성적 합계·순위',
    desc: '과목·영역 점수로 합계·평균·반영비율 환산 점수를 내고, 동점을 같은 등수로 매긴 석차·백분위·등급(9등급 또는 A~E)을 붙입니다. 과목별 평균·최고·최저·표준편차도 줍니다.',
    // '평균'·'합계'·'점수' 한 낱말은 실험 측정값·퀴즈에도 나오므로, '점수'가 평균·합계·순위와 한 문장에 있을 때만
    keywords: ['성적', '채점', '석차', '등수', '등급', '수행평가', '반영비율', '환산', '총점', '과목별', { all: ['점수', ['평균', '합계', '합산', '순위']] }],
    default: false,
  },
  {
    id: 'groups',
    icon: '🎲',
    title: '모둠·자리 배치',
    desc: '명단을 무작위 모둠(모둠 수 또는 인원수)으로 나누고, 성별 고르게·함께·떨어뜨리기 조건을 지킵니다. 교실 자리표(앞자리 우선, 고정석, 빈 칸)도 만들어 표로 그립니다.',
    // '모둠'·'자리' 한 낱말은 "모둠마다 적고"·"소수 둘째 자리"에도 나오므로, 나누기·배치와 한 문장에 있을 때만
    keywords: ['조 편성', '조편성', '좌석', '자리표', '짝꿍', '짝 바꾸', '팀 나누', '팀 편성', '랜덤', '무작위', '뽑기',
      // near: "모둠을 나눠"·"모둠으로 나누기"처럼 붙어 있을 때만 ("모둠별로 역할을 나누어 실험"·"모둠을 정하고 … 재는지 알고"는 아님)
      { all: ['모둠', ['나누', '나눠', '나눌', '나눈', '편성', '짜기', '짜 ', '짜서', '짜는', '짜고', '뽑', '섞', '배치', '배정']], near: 6 },
      { all: ['자리', ['배치', '배정', '바꾸', '바꿔', '바꿀', '뽑', '섞']], near: 6 }],
    default: false,
  },
  {
    id: 'timer',
    icon: '⏱',
    title: '타이머·카운트다운',
    desc: '수업·발표·시험용 카운트다운과 초시계입니다. 큰 숫자 화면, 시작·멈춤·처음으로, 1·3·5·10분 버튼, 끝날 때 소리·깜빡임, 실험용 0.01초 초시계와 횟수 세기(진자 10번 왕복 등)가 들어 있습니다. 탭을 오래 비워도 시간이 밀리지 않습니다.',
    keywords: ['타이머', '카운트다운', '초시계', '스톱워치', '제한 시간', '제한시간', '남은 시간', '발표 시간', '시간 재'],
    default: false,
  },
  {
    id: 'sheets',
    icon: '🟩',
    title: '구글 시트 연동',
    desc: '공유한 구글 시트를 표로 불러오고, 시트에 붙인 Apps Script 웹 앱으로 결과를 한 줄씩 저장합니다. 인터넷이 끊기면 모아 두었다가 다시 연결될 때 보냅니다.',
    keywords: ['구글 시트', '구글시트', '스프레드시트', 'google sheet', '공유 시트', '시트에 저장', '시트에서 불러', '설문 결과', '구글 폼'],
    default: false,
  },
  {
    id: 'qr',
    icon: '🔳',
    title: 'QR 코드 만들기',
    desc: '주소나 글을 QR 코드(SVG·PNG)로 바로 그립니다. 인터넷 없이 앱 안에서 만들고, 한글 주소도 됩니다. 수업 자료 링크, 설문 주소, 자리 안내에 씁니다.',
    keywords: ['qr', '큐알', 'qr코드', '링크 공유', '접속 주소', '바코드'],
    default: false,
  },
  // public/modules/ 의 모듈 (파일 하나 = 기능 하나)
  ...MODULES.map(({ id, icon, title, desc, keywords, default: on }) => ({ id, icon: icon || '🧩', title, desc: desc || '', keywords: keywords || [], default: !!on })),
];
const moduleOf = (id) => MODULES.find((m) => m.id === id);

// 🧩 기능 넣고 빼기 창에 보이는 쉬운 한 줄. 긴 설명(desc)은 [자세히]를 눌러야 보입니다.
// (초보 선생님 흐름 검증 2026-12-22: 창이 긴 글 17덩이였고 Ctrl+P · CSV(EUC-KR) · Apps Script · HM-10 · dB·Hz·lx 같은 말이 그대로 보였음)
// 새 기능을 더하면 여기에도 한 줄 (없으면 긴 설명이 그대로 보임 — test/novice-flow-fixes-3.test.js 가 빠진 것을 잡음)
export const SKILL_EASY = {
  print: '종이에 찍을 때 단추는 빼고, 내용이 잘리지 않게 찍어요',
  backup: '적은 내용을 이 기기에 저절로 남기고, 파일로 받아 두거나 다시 불러와요',
  roster: '엑셀 파일이나 붙여 넣은 표에서 학생 명단을 가져와요',
  formScan: '학교 양식(엑셀)을 읽어, 같은 칸 차례로 채워 내보내요',
  grades: '점수로 합계·평균·석차·등급을 내요',
  groups: '명단으로 모둠을 나누고 자리표를 만들어요',
  timer: '수업·발표·실험에 쓰는 큰 타이머와 초시계예요',
  sheets: '구글 시트의 표를 불러오고, 결과를 시트에 한 줄씩 모아요',
  qr: '주소나 글을 QR 코드 그림으로 만들어요',
  bluetooth: '블루투스 센서 장치(마이크로비트·아두이노 등)의 값을 받아요',
  aiChat: '앱 안에 AI 와 묻고 답하는 창을 넣어요',
  labGraph: '측정값으로 그래프와 추세선을 그리고, 평균·오차를 계산해요',
  cameraPulse: '휴대폰 카메라에 손가락을 대면 맥박을 재요',
  phoneMotion: '휴대폰 센서로 기울기·흔들림·움직임을 재요',
  micSound: '마이크로 소리의 크기와 높낮이를 재요',
  lightMeter: '휴대폰으로 빛의 밝기를 재요',
  classBoard: '모둠이 낸 결과를 전자칠판 화면에 모아요',
  studyCards: '표를 붙여 넣으면 낱말 카드·퀴즈·짝 맞추기가 돼요',
  mathLab: '식을 적으면 그래프가 되고, 자료 정리와 확률 실험도 해요',
  speechPractice: '영어 문장을 읽어 주고, 따라 녹음하고, 받아쓰기를 채점해요',
  textWork: '지문에 형광펜과 메모를 남기고, 고친 글을 처음 글과 견줘 봐요',
  socialMap: '우리나라 지도에 통계를 색칠하고, 연표를 만들어 차례를 맞춰요',
  musicBox: '건반을 치고 리듬을 만들고 메트로놈으로 박을 맞춰요',
  artStudio: '그림판에 그리고, 어울리는 색을 찾고, 작품을 걸어요',
  codeLab: '블록을 끌어 로봇을 움직이고, 정렬 과정과 이진수를 눈으로 봐요',
};
export const SKILL_IDS = SKILLS.map((s) => s.id);
export const DEFAULT_SKILLS = { enabled: SKILLS.filter((s) => s.default).map((s) => s.id), options: { backupButton: true } };

// 기능 id → 앱 코드에서 부르는 이름 (app.<이름>). 첫 이름이 대표입니다 (labGraph → app.lab).
// 기능 id 를 그대로 붙이면 "app.labGraph" 처럼 없는 이름을 AI 에게 알려 주게 됩니다
// (2026-12-15 MCP 전체 검사: 📈 실험 그래프를 칸에 넣는 요청·기능 지도 요약·기능 빼기 요청이 모두 그랬다).
// lib/validate.js(꺼 둔 기능을 쓰는지)·public/guide.js 의 SKILL_API(어느 칸이 쓰는지)와 맞아야 합니다 — test/fullcheck-fixes.test.js 가 봅니다.
export const SKILL_NAMESPACES = {
  print: ['print'], backup: ['store', 'persist', 'backup'], roster: ['roster'], formScan: ['form'], grades: ['grades'],
  groups: ['groups'], timer: ['timer'], sheets: ['sheets'], qr: ['qr'], bluetooth: ['ble'], aiChat: ['ai'],
  labGraph: ['lab'], cameraPulse: ['pulse'], phoneMotion: ['motion'], micSound: ['sound'], lightMeter: ['light'], classBoard: ['board'],
  studyCards: ['cards'], mathLab: ['math'], speechPractice: ['speak'], textWork: ['text'], socialMap: ['geo'], musicBox: ['music'], artStudio: ['art'], codeLab: ['code'],
};
export const skillApiName = (id) => (SKILL_NAMESPACES[id] || [id])[0];
// 칸 코드(html·js)가 그 기능을 부르는지 (주석은 빼고 본다). 칸에 기능을 넣었다고 알리기 전에 확인한다
export function skillUsedInCode(id, files) {
  const src = `${files?.html || ''}\n${files?.js || ''}`.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  return (SKILL_NAMESPACES[id] || [id]).some((n) => new RegExp(`\\b(?:window\\.)?app\\.${n}\\b`).test(src));
}

// 구글 시트 주소는 구글 주소만 받는다 (다른 곳으로 데이터를 보내는 앱이 되지 않게)
const SHEET_URL_RE = /^https:\/\/docs\.google\.com\/spreadsheets\/[\w\-./?=&#%]*$/;
const SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
export function normalizeSkills(raw) {
  const enabled = Array.isArray(raw?.enabled) ? raw.enabled.filter((id) => SKILL_IDS.includes(id)) : DEFAULT_SKILLS.enabled;
  const options = { ...DEFAULT_SKILLS.options, ...(raw?.options && typeof raw.options === 'object' ? raw.options : {}) };
  const out = { backupButton: options.backupButton !== false };
  const url = (v, re) => (typeof v === 'string' && re.test(v.trim()) ? v.trim() : '');
  if (url(options.sheetsUrl, SHEET_URL_RE)) out.sheetsUrl = url(options.sheetsUrl, SHEET_URL_RE);
  if (url(options.sheetsScript, SCRIPT_URL_RE)) out.sheetsScript = url(options.sheetsScript, SCRIPT_URL_RE);
  for (const m of MODULES) if (typeof m.options === 'function') Object.assign(out, m.options(options) || {});
  return { enabled: [...new Set(enabled)], options: out };
}
export function validSheetsOption(key, value) {
  if (!value) return true;
  return (key === 'sheetsUrl' ? SHEET_URL_RE : SCRIPT_URL_RE).test(String(value).trim());
}

// 요구사항 글에 나온 낱말로 켜면 좋을 스킬을 고른다
// 낱말 모양은 둘입니다:
//   '명단'                                         글에 이 말이 있으면
//   { all: ['점수', ['평균', '합계']], none: [...] }  all 의 묶음마다 하나씩이 **한 문장(한 줄)** 안에 있고(배열은 "이 가운데 하나"),
//                                                  none 의 말은 글 어디에도 없으면. near: 12 를 주면 묶음들이 그 글자 수 안에 붙어 있어야 함
// 흔한 낱말 하나('모둠'·'이름'·'평균')로 기능을 켜지 않으려는 모양입니다. 2026-12-22 초보 선생님 흐름 검증에서
// "모둠마다 키를 적고" 한 줄에 🎲 모둠·자리 배치가 켜져 요청하지 않은 '모둠 나누기' 화면이 생겼고,
// "그래프로 보는" 한 줄에는 📈 실험 그래프가 켜지지 않아 AI 가 손으로 그린 그래프가 나왔습니다.
const alts = (x) => (Array.isArray(x) ? x : [x]);
function sentenceHit(sentence, all, near) {
  if (!all.every((g) => alts(g).some((t) => sentence.includes(t)))) return false;
  if (!near) return true;
  // 묶음마다 나온 자리를 모아, 모든 묶음이 near 글자 안에 드는 자리가 있는지
  const spots = all.map((g) => alts(g).flatMap((t) => { const at = []; for (let i = sentence.indexOf(t); i >= 0; i = sentence.indexOf(t, i + 1)) at.push(i); return at; }));
  return spots[0].some((a) => spots.every((list) => list.some((b) => Math.abs(a - b) <= near)));
}
export function keywordHit(text, w) {
  const s = String(text || '').toLowerCase();
  if (typeof w === 'string') return s.includes(w);
  if (!w || !Array.isArray(w.all) || !w.all.length) return false;
  if ((w.none || []).some((t) => s.includes(t))) return false;
  return s.split(/[\n.!?。]+/).some((line) => sentenceHit(line, w.all, w.near));
}
export function recommendSkills(text) {
  const s = String(text || '').toLowerCase();
  if (!s.trim()) return [];
  return SKILLS.filter((k) => k.keywords.some((w) => keywordHit(s, w))).map((k) => k.id);
}

// ── 앱 런타임에 붙는 코드 (브라우저에서 실행, 외부 라이브러리 없음) ──

// 파일 읽기 공용: 파일 고르기, CSV/TSV(UTF-8·EUC-KR), 엑셀 xlsx(압축 해제 + XML), 내려받기
const FILES_RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  if (A.files) return;
  const pick = (accept = '') => new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.style.display = 'none';
    i.addEventListener('change', () => { resolve(i.files[0] || null); i.remove(); });
    document.body.appendChild(i);
    i.click();
  });
  const decode = (buf) => {
    const u = new Uint8Array(buf);
    const start = u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf ? 3 : 0;
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u.subarray(start)); }
    catch { return new TextDecoder('euc-kr').decode(u); }
  };
  const parseDelimited = (text) => {
    text = String(text || '').replace(/^﻿/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map((r) => r.map((v) => v.trim()));
  };
  const unzip = (buf) => {
    const v = new DataView(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('엑셀(xlsx) 파일을 읽지 못했습니다. 엑셀에서 "다른 이름으로 저장 → CSV" 로 저장해 다시 올려 보세요.');
    const n = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    const td = new TextDecoder();
    const entries = {};
    for (let k = 0; k < n; k++) {
      const method = v.getUint16(p + 10, true);
      const size = v.getUint32(p + 20, true);
      const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
      const off = v.getUint32(p + 42, true);
      const name = td.decode(new Uint8Array(buf, p + 46, nl));
      const lnl = v.getUint16(off + 26, true), lel = v.getUint16(off + 28, true);
      entries[name] = { method, data: new Uint8Array(buf, off + 30 + lnl + lel, size) };
      p += 46 + nl + el + cl;
    }
    return async (name) => {
      const e = entries[name];
      if (!e) return null;
      if (e.method === 0) return td.decode(e.data);
      const stream = new Blob([e.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    };
  };
  const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const byTag = (node, tag) => [...node.getElementsByTagName(tag)];
  const readXlsx = async (buf) => {
    const read = unzip(buf);
    const wb = xml(await read('xl/workbook.xml') || '<x/>');
    const rels = xml(await read('xl/_rels/workbook.xml.rels') || '<x/>');
    const relMap = {};
    byTag(rels, 'Relationship').forEach((r) => { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const ssXml = await read('xl/sharedStrings.xml');
    const shared = ssXml ? byTag(xml(ssXml), 'si').map((si) => byTag(si, 't').map((t) => t.textContent).join('')) : [];
    const sheets = [];
    for (const s of byTag(wb, 'sheet')) {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let target = relMap[rid] || '';
      target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      const sx = await read(target);
      if (!sx) continue;
      const doc = xml(sx);
      const rows = [];
      for (const r of byTag(doc, 'row')) {
        const ri = Number(r.getAttribute('r') || rows.length + 1) - 1;
        const row = rows[ri] = rows[ri] || [];
        for (const c of byTag(r, 'c')) {
          const ci = colIndex(c.getAttribute('r') || 'A');
          const t = c.getAttribute('t');
          const vEl = byTag(c, 'v')[0];
          let val = vEl ? vEl.textContent : '';
          if (t === 's') val = shared[Number(val)] ?? '';
          else if (t === 'inlineStr') val = byTag(c, 't').map((x) => x.textContent).join('');
          else if (t === 'b') val = val === '1' ? 'TRUE' : 'FALSE';
          row[ci] = String(val).trim();
        }
      }
      const width = Math.max(0, ...rows.filter(Boolean).map((r) => r.length));
      const dense = Array.from({ length: rows.length }, (_, i) => Array.from({ length: width }, (_, j) => (rows[i] && rows[i][j]) || ''));
      const merges = byTag(doc, 'mergeCell').map((m) => m.getAttribute('ref'));
      sheets.push({ name: s.getAttribute('name') || 'Sheet' + (sheets.length + 1), rows: dense, merges });
    }
    return { sheets };
  };
  A.files = {
    pick,
    parseText(text) { return { sheets: [{ name: 'Sheet1', rows: parseDelimited(text), merges: [] }] }; },
    async readTable(file) {
      if (!file) throw new Error('파일이 없습니다');
      const buf = await file.arrayBuffer();
      const u = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      if (u[0] === 0x50 && u[1] === 0x4b) return readXlsx(buf); // PK.. = 압축(xlsx)
      if (/\.xls$/i.test(file.name || '')) throw new Error('옛 엑셀(.xls)은 읽지 못합니다. 엑셀에서 .xlsx 또는 CSV 로 저장해 주세요.');
      return this.parseText(decode(buf));
    },
    download(name, content, mime = 'text/plain;charset=utf-8') {
      const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    },
    toCsv(rows) {
      const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'); // BOM: 엑셀에서 한글이 깨지지 않게
    },
  };
})();`;

const ROSTER_RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  const HEAD = {
    name: /^(이름|성명|학생\s*이름|학생명|성\s*명|name)$/i,
    number: /^(번호|번|출석\s*번호|no\.?|num(ber)?)$/i,
    studentId: /^(학번|학생\s*번호|id)$/i,
    grade: /^(학년|grade)$/i,
    class: /^(반|학급|class)$/i,
    gender: /^(성별|gender)$/i,
  };
  const isNum = (s) => /^\d+$/.test(String(s || '').trim());
  const fromRows = (rows) => {
    rows = (rows || []).filter((r) => r && r.some((c) => String(c || '').trim()));
    if (!rows.length) return [];
    let hi = -1, map = {};
    for (let i = 0; i < Math.min(rows.length, 8) && hi < 0; i++) {
      const m = {};
      rows[i].forEach((c, j) => { for (const [k, re] of Object.entries(HEAD)) if (m[k] == null && re.test(String(c || '').trim())) m[k] = j; });
      if (m.name != null) { hi = i; map = m; }
    }
    const header = hi >= 0 ? rows[hi] : null;
    const body = hi >= 0 ? rows.slice(hi + 1) : rows;
    if (hi < 0) {
      // 머리글이 없으면: 글자가 든 첫 열을 이름, 그 앞의 숫자 열을 번호로 본다
      const sample = body[0];
      const nameCol = sample.findIndex((c) => String(c || '').trim() && !isNum(c));
      map.name = nameCol < 0 ? 0 : nameCol;
      if (nameCol > 0 && isNum(sample[nameCol - 1])) map.number = nameCol - 1;
    }
    const list = [];
    for (const r of body) {
      const name = String(r[map.name] || '').trim();
      if (!name || HEAD.name.test(name)) continue;
      const item = { name };
      for (const k of ['number', 'studentId', 'grade', 'class', 'gender']) if (map[k] != null && String(r[map[k]] || '').trim()) item[k] = String(r[map[k]]).trim();
      if (header) header.forEach((h, j) => { const key = String(h || '').trim(); if (key && !Object.values(map).includes(j) && String(r[j] || '').trim()) (item.extra ||= {})[key] = String(r[j]).trim(); });
      if (item.number == null && !header) item.number = String(list.length + 1);
      list.push(item);
    }
    return list;
  };
  const save = (list) => {
    A.set('roster', list);
    if (A.store) A.store.set('roster', list);
    A.emit('roster:loaded', list);
    return list;
  };
  A.roster = {
    fromRows,
    fromText(text) { return save(fromRows(A.files.parseText(text).sheets[0].rows)); },
    async fromFile(file) {
      const t = await A.files.readTable(file);
      const sheet = t.sheets.find((s) => fromRows(s.rows).length) || t.sheets[0];
      return save(fromRows(sheet ? sheet.rows : []));
    },
    async upload() {
      const f = await A.files.pick('.xlsx,.csv,.tsv,.txt');
      return f ? this.fromFile(f) : null;
    },
    get() { return A.get('roster') || []; },
    set(list) { return save(Array.isArray(list) ? list : []); },
    names() { return this.get().map((s) => s.name); },
  };
  if (A.store) { const saved = A.store.get('roster'); if (Array.isArray(saved) && saved.length) A.set('roster', saved); }
})();`;

const FORM_RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  const typeOf = (vals, head = '') => {
    if (/이름|성명|학생명|name/i.test(head)) return 'name';
    const v = vals.filter((x) => String(x || '').trim());
    if (!v.length) return /일자|날짜|일시|date/i.test(head) ? 'date' : 'empty';
    const all = (re) => v.every((x) => re.test(String(x).trim()));
    if (all(/^-?\d+(\.\d+)?%?$/)) return 'number';
    if (all(/^\d{4}[-./]\s?\d{1,2}[-./]\s?\d{1,2}\.?$/) || all(/^\d{5}$/)) return 'date';
    return 'text';
  };
  const letter = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const analyzeSheet = (sheet) => {
    const rows = sheet.rows || [];
    const filled = (r) => (r || []).filter((c) => String(c || '').trim()).length;
    // 머리글 행: 앞쪽 15줄 중 글자 칸이 가장 많고(2칸 이상) 숫자만 있는 칸이 적은 줄
    let headerRow = -1, best = 1;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const r = rows[i] || [];
      const texts = r.filter((c) => String(c || '').trim() && !/^-?\d+(\.\d+)?$/.test(String(c).trim())).length;
      if (texts > best) { best = texts; headerRow = i; }
    }
    const title = rows.slice(0, Math.max(0, headerRow)).map((r) => r.filter((c) => String(c || '').trim()).join(' ')).filter(Boolean).join(' / ');
    const header = headerRow >= 0 ? rows[headerRow] : [];
    const body = rows.slice(headerRow + 1);
    let lastData = -1;
    body.forEach((r, i) => { if (filled(r)) lastData = i; });
    const columns = header.map((h, j) => ({ index: j, letter: letter(j), name: String(h || '').trim(), type: typeOf(body.map((r) => r && r[j]), String(h || '')), samples: body.map((r) => r && r[j]).filter((x) => String(x || '').trim()).slice(0, 3) }))
      .filter((c) => c.name);
    const emptyRows = body.filter((r) => !filled(r)).length;
    return { name: sheet.name, title, headerRow: headerRow + 1, columns, dataRows: body.filter(filled).length, emptyRows, lastDataRow: headerRow + 2 + lastData, merges: sheet.merges || [], rows };
  };
  const summary = (a) => a.sheets.map((s) => '[' + s.name + '] ' + (s.title ? '제목 "' + s.title + '", ' : '') + s.headerRow + '행 머리글, 열 ' + s.columns.length + '개 (' + s.columns.map((c) => c.letter + ':' + c.name + '(' + c.type + ')').join(', ') + '), 내용 ' + s.dataRows + '줄, 빈 줄 ' + s.emptyRows + '개').join('\n');
  const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
  A.form = {
    analyzeTable(table) { const res = { sheets: (table.sheets || []).map(analyzeSheet) }; res.summary = summary(res); A.set('form', res); A.emit('form:analyzed', res); return res; },
    async analyze(file) { return this.analyzeTable(await A.files.readTable(file)); },
    async upload() { const f = await A.files.pick('.xlsx,.csv,.tsv,.txt'); return f ? this.analyze(f) : null; },
    // records: [{열이름: 값}] → 양식의 열 순서대로 채운 표 (머리글 위 제목 줄 포함)
    fill(analysis, records, sheetIndex = 0) {
      const s = analysis.sheets[sheetIndex];
      if (!s) throw new Error('양식 시트가 없습니다');
      const top = s.rows.slice(0, s.headerRow);
      const width = Math.max(...top.map((r) => r.length), 1);
      const body = (records || []).map((rec) => {
        const keys = Object.keys(rec || {});
        const row = Array(width).fill('');
        for (const c of s.columns) { const k = keys.find((x) => norm(x) === norm(c.name)); if (k != null) row[c.index] = rec[k]; }
        return row;
      });
      return [...top, ...body];
    },
    download(analysis, records, fileName = '작성한_양식.csv', sheetIndex = 0) { A.files.download(fileName, A.files.toCsv(this.fill(analysis, records, sheetIndex)), 'text/csv;charset=utf-8'); },
  };
})();`;

const BACKUP_RUNTIME = (showButton) => String.raw`(() => {
  const A = window.__ideApp;
  // 저장 이름: 처음 나눠 줄 때 붙박은 이름표(window.__ideAppKey)가 있으면 그것 — 나눠 준 뒤 제목을 바꿔도 학생 기록이 이어지게.
  // 없으면 예전처럼 제목 (이미 내보낸 앱·백업 파일과 같은 이름). TITLE 은 사람이 보는 이름(내려받는 파일 이름)
  const APP = String(window.__ideAppKey || document.title || 'app').trim();
  const TITLE = String(document.title || APP).trim();
  const NS = '__ideStore:' + APP + ':';
  const ls = (() => { try { const k = '__ide_probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return null; } })();
  const mem = {};
  A.store = {
    get(key, fallback) {
      try { const raw = ls ? ls.getItem(NS + key) : mem[key]; return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
    },
    set(key, value) {
      const raw = JSON.stringify(value === undefined ? null : value);
      try { if (ls) ls.setItem(NS + key, raw); else mem[key] = raw; } catch (e) { console.warn('저장 공간이 부족합니다', e); A.emit('store:error', e); }
      A.emit('store:saved', key);
    },
    remove(key) { try { if (ls) ls.removeItem(NS + key); else delete mem[key]; } catch {} },
    keys() { return ls ? Object.keys(ls).filter((k) => k.startsWith(NS)).map((k) => k.slice(NS.length)) : Object.keys(mem); },
  };
  // 공유 상태 키를 브라우저에 자동 저장하고, 다음에 열 때 되살린다
  A.persist = (key, fallback) => {
    const saved = A.store.get(key);
    if (saved !== undefined) A.set(key, saved);
    else if (fallback !== undefined) A.set(key, fallback);
    A.on('state:' + key, (v) => A.store.set(key, v));
    return A.get(key);
  };
  const otherApp = (k) => k.startsWith('__ideStore:') && !k.startsWith(NS);
  A.backup = {
    snapshot() {
      const data = {};
      if (ls) {
        for (const k of Object.keys(ls)) if (!otherApp(k) && k !== '__ide_probe') data[k] = ls.getItem(k);
      } else {
        Object.assign(data, Object.fromEntries(Object.entries(mem).map(([k, v]) => [NS + k, v])));
      }
      return { kind: 'webapp-backup', version: 1, app: APP, savedAt: new Date().toISOString(), localStorage: data };
    },
    download() {
      const d = new Date();
      const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
      const name = TITLE.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '-백업-' + stamp + '.json';
      const blob = new Blob([JSON.stringify(this.snapshot(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      A.store.set('__lastBackup', d.toISOString());
      A.emit('backup:saved', name);
      return name;
    },
    async restore(file, { reload = true } = {}) {
      if (!file) file = await new Promise((resolve) => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.style.display = 'none'; i.onchange = () => { resolve(i.files[0] || null); i.remove(); }; document.body.appendChild(i); i.click(); });
      if (!file) return false;
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('백업 파일(.json)을 읽지 못했습니다'); }
      if (data?.kind !== 'webapp-backup' || !data.localStorage || typeof data.localStorage !== 'object') throw new Error('이 앱의 백업 파일이 아닙니다');
      if (data.app !== APP) throw new Error('다른 앱(' + String(data.app || '이름 없음').slice(0, 40) + ')의 백업 파일입니다');
      // 이 앱이 쓰는 칸만 되살린다: 다른 앱의 저장 칸이나 글자가 아닌 값은 건너뛴다
      if (ls) for (const [k, v] of Object.entries(data.localStorage)) { if (otherApp(k) || k === '__ide_probe' || typeof v !== 'string') continue; try { ls.setItem(k, v); } catch {} }
      A.emit('backup:restored', data);
      if (reload) location.reload();
      return true;
    },
    lastBackupAt() { return A.store.get('__lastBackup') || null; },
    // 🧹 새로 시작: 이 기기에 남은 이 앱의 기록만 지운다 (같은 태블릿을 다음 반·다음 모둠이 쓸 때 — 예전에는 브라우저 기록을 통째로 지워야 했다).
    // 지우는 것: 앱이 저장한 기록(app.store)·AI 대화·아직 못 보낸 것·오류 기록. 남기는 것: 연결 설정(수업 코드·AI 연결·시트 주소·블루투스 장치)·선생님 잠금·AI 사용 횟수
    ownKeys() {
      if (!ls) return Object.keys(mem).map((k) => NS + k);
      const exact = ['__ideAiLog:' + APP, '__ideOutbox:' + APP, '__ideErrors:' + APP];
      return Object.keys(ls).filter((k) => k.startsWith(NS) || k.startsWith('__ideAiChat:' + APP + ':') || exact.includes(k));
    },
    clearDevice(opts) {
      const keys = this.ownKeys();
      for (const k of keys) { try { if (ls) ls.removeItem(k); else delete mem[k.slice(NS.length)]; } catch {} }
      A.emit('backup:cleared', { count: keys.length });
      if (!opts || opts.reload !== false) location.reload();
      return keys.length;
    },
    // 묻고 지우기 (화면 가운데 작은 창). 돌려주는 값: 지웠으면 true
    askClear() {
      return new Promise((resolve) => {
        const pending = A.outbox ? A.outbox.count() : 0;
        if (!document.getElementById('__ideFreshCss')) {
          const st = document.createElement('style');
          st.id = '__ideFreshCss';
          st.textContent = '.ide-fresh-dlg{max-width:440px;width:calc(100% - 32px);border:1px solid #ccd;border-radius:12px;padding:16px;font:14px/1.55 system-ui,"Malgun Gothic",sans-serif;color:#1f2330;background:#fff}.ide-fresh-dlg h3{margin:0 0 8px;font-size:16px;cursor:move}.ide-fresh-dlg p{margin:6px 0}.ide-fresh-keep{color:#555}.ide-fresh-warn{color:#b42318;font-weight:600}.ide-fresh-dlg menu{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:0;margin:14px 0 0}.ide-fresh-dlg button{border:1px solid #ccd;background:#f3f4f8;color:#1f2330;border-radius:8px;padding:8px 12px;cursor:pointer;font:inherit}.ide-fresh-dlg .ide-fresh-main{background:#1f6feb;border-color:#1f6feb;color:#fff}';
          document.head.appendChild(st);
        }
        const d = document.createElement('dialog');
        d.className = 'ide-fresh-dlg';
        d.innerHTML = '<form method="dialog"><h3>🧹 이 기기에서 새로 시작하기</h3>' +
          '<p><b>이 기기에 저장된 이 앱의 기록을 모두 지워요.</b> 적은 값·측정 기록·보고서 글·AI 대화가 지워지고, 지운 뒤에는 되돌릴 수 없어요.</p>' +
          '<p class="ide-fresh-keep">수업 코드·AI 연결 같은 <b>연결 설정은 그대로</b> 남아요. 다른 기기의 기록과 이미 선생님께 낸 결과는 지워지지 않아요.</p>' +
          (pending ? '<p class="ide-fresh-warn">⚠ 아직 보내지 못한 것 ' + pending + '개도 함께 지워져요.</p>' : '') +
          '<menu><button value="cancel">취소</button><button value="plain">받지 않고 지우기</button><button value="backup" class="ide-fresh-main">백업 파일 받고 지우기</button></menu></form>';
        document.body.appendChild(d);
        d.addEventListener('close', () => {
          const how = d.returnValue;
          d.remove();
          if (how !== 'backup' && how !== 'plain') return resolve(false);
          if (how === 'backup') { try { A.backup.download(); } catch {} }
          // 내려받기가 시작될 틈을 준 뒤 지우고 다시 연다
          setTimeout(() => { A.backup.clearDevice(); resolve(true); }, how === 'backup' ? 600 : 0);
        });
        d.showModal();
      });
    },
  };
  if (${showButton ? 'true' : 'false'}) {
    const mount = () => {
      if (document.getElementById('__ideBackupFab')) return;
      const wrap = document.createElement('div');
      wrap.id = '__ideBackupFab';
      wrap.className = 'no-print';
      wrap.innerHTML = '<button type="button" data-b="toggle" title="데이터 백업">💾</button><div data-b="menu" hidden><button type="button" data-b="save">백업 파일 저장</button><button type="button" data-b="load">백업 불러오기</button><button type="button" data-b="errors" hidden>오류 기록 저장</button><button type="button" data-b="outbox" hidden>📮 못 보낸 것</button><button type="button" data-b="fresh">🧹 새로 시작 (이 기기 기록 지우기)</button><small data-b="last"></small><small>백업 파일에는 학생 정보가 그대로 들어 있어요. 학교 PC·개인 USB 등 안전한 곳에만 두세요.</small></div>';
      const css = document.createElement('style');
      css.textContent = '#__ideBackupFab{position:fixed;right:max(14px, env(safe-area-inset-right, 0px));bottom:calc(14px + env(safe-area-inset-bottom, 0px));z-index:2147483000;font:13px system-ui,"Malgun Gothic",sans-serif}#__ideBackupFab>button{width:40px;height:40px;border-radius:50%;border:1px solid #ccd;background:#fff;color:#1f2330;box-shadow:0 2px 8px rgba(0,0,0,.18);cursor:pointer;font-size:18px}#__ideBackupFab [data-b=menu]{position:absolute;right:0;bottom:48px;background:#fff;border:1px solid #ccd;border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:150px;max-width:230px;box-shadow:0 4px 16px rgba(0,0,0,.16);color:#222}#__ideBackupFab [data-b=menu][hidden]{display:none}#__ideBackupFab [data-b=menu] button{border:0;background:#f3f4f8;color:#1f2330;border-radius:6px;padding:7px 10px;text-align:left;cursor:pointer}#__ideBackupFab small{color:#777;padding:2px 4px}#__ideBackupFab.over>button{opacity:.38}#__ideBackupFab.over:hover>button,#__ideBackupFab.over:focus-within>button,#__ideBackupFab.over>button[aria-expanded=true]{opacity:1}@media (max-width:600px){body{padding-bottom:60px}body:has(section[data-ide-bar=bottom]){padding-bottom:0}section:has(+section[data-ide-bar=bottom]){margin-bottom:52px}}';
      document.head.appendChild(css);
      document.body.appendChild(wrap);
      // 아래 탭·버튼 위에 💾 가 겹쳐 누를 곳을 가리지 않게: 밑에 누를 것이 있으면 그 줄 위로 올린다
      const SAFE = ' + env(safe-area-inset-bottom, 0px))';
      // 글·그림 위에 떠 있으면 흐리게 (아래 글이 비쳐 읽히게, 가리키거나 누르면 또렷하게) — 2026-12-15 앱 5개 시뮬: 모둠 카드·"✔ 냈어요"·금지어 목록을 가림
      const overText = () => {
        const r = wrap.getBoundingClientRect();
        if (!r.width) return false;
        return [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 6, r.top + 6], [r.right - 6, r.bottom - 6]].some(([x, y]) => {
          const hit = (document.elementsFromPoint(x, y) || []).find((n) => !wrap.contains(n));
          if (!hit || hit === document.body || hit === document.documentElement) return false;
          if (/^(img|canvas|svg|video|input|textarea|select|button|path|rect|circle|line|text)$/i.test(hit.tagName)) return true;
          return [...hit.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
        });
      };
      const shade = () => { wrap.classList.toggle('over', overText()); };
      const lift = () => { place(); shade(); };
      const place = () => {
        // 휴대폰에서 화면 아래에 붙은 탭 칸(data-ide-bar)이 보이면 늘 그 위에 둔다 (화면을 바꾸거나 내려도 그대로)
        const bars = [...document.querySelectorAll('section[data-ide-bar="bottom"]')].filter((el) => {
          if (el.closest('[hidden]')) return false;
          const r = el.getBoundingClientRect();
          return r.height > 0 && r.bottom >= innerHeight - 2 && r.top < innerHeight;
        });
        if (bars.length) { wrap.style.bottom = Math.round(innerHeight - Math.min(...bars.map((b) => b.getBoundingClientRect().top)) + 10) + 'px'; return; }
        wrap.style.bottom = 'calc(14px' + SAFE;
        const r = wrap.getBoundingClientRect();
        wrap.style.visibility = 'hidden';
        const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        wrap.style.visibility = '';
        const hit = under && under !== document.body && under !== document.documentElement && under.closest('button, a, input, select, textarea, nav, [role=tab], [role=tablist], footer');
        if (!hit) return;
        const bar = hit.closest('nav, [role=tablist], footer') || hit;
        const top = bar.getBoundingClientRect().top;
        if (top > innerHeight * 0.5) wrap.style.bottom = Math.round(innerHeight - top + 10) + 'px';
      };
      [0, 600, 2000].forEach((t) => setTimeout(lift, t));
      addEventListener('resize', lift);
      document.addEventListener('app:ready', lift);
      A.on('screen:change', () => setTimeout(lift, 50));
      let lifting = 0;
      addEventListener('scroll', () => { if (!lifting) lifting = requestAnimationFrame(() => { lifting = 0; lift(); }); }, { passive: true, capture: true });
      const menu = wrap.querySelector('[data-b=menu]');
      wrap.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-b]')?.dataset.b;
        if (b === 'toggle') {
          menu.hidden = !menu.hidden;
          const last = A.backup.lastBackupAt();
          wrap.querySelector('[data-b=last]').textContent = last ? '마지막 백업: ' + new Date(last).toLocaleString('ko-KR') : '아직 백업한 적 없음';
          const fe = window.__ideFieldErrors;
          const n = fe ? fe.count() : 0;
          const eb = wrap.querySelector('[data-b=errors]');
          eb.hidden = !n;
          eb.textContent = '오류 기록 저장 (' + n + '건)';
          const ob = wrap.querySelector('[data-b=outbox]');
          const on = A.outbox ? A.outbox.count() : 0;
          ob.hidden = !on;
          ob.textContent = '📮 못 보낸 것 ' + on + '개 보기';
        } else if (b === 'save') { A.backup.download(); menu.hidden = true; }
        else if (b === 'outbox') { menu.hidden = true; if (A.outbox) A.outbox.open(); }
        else if (b === 'errors') { if (window.__ideFieldErrors) window.__ideFieldErrors.download(); menu.hidden = true; }
        else if (b === 'load') { try { await A.backup.restore(); } catch (err) { alert(err.message); } menu.hidden = true; }
        else if (b === 'fresh') { menu.hidden = true; A.backup.askClear(); }
      });
    };
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  }
})();`;

const PRINT_RUNTIME = String.raw`(() => {
  const A = window.__ideApp;
  // app.print() 는 전체, app.print(['영역ID', ...]) 는 고른 영역만 인쇄
  let pending = null; // 앞 인쇄의 뒷정리 (afterprint 가 안 오는 브라우저에서 처리기가 쌓이지 않게 새로 인쇄하기 전에 먼저 정리)
  A.print = (regionIds) => {
    if (pending) pending();
    const ids = Array.isArray(regionIds) ? regionIds : regionIds ? [regionIds] : null;
    const hidden = [];
    if (ids) document.querySelectorAll('section[data-region]').forEach((el) => {
      if (!ids.includes(el.dataset.region) && !ids.some((id) => el.querySelector('section[data-region="' + id + '"]'))) { el.classList.add('ide-print-hide'); hidden.push(el); }
    });
    const done = () => { hidden.forEach((el) => el.classList.remove('ide-print-hide')); window.removeEventListener('afterprint', done); if (pending === done) pending = null; };
    pending = done;
    window.addEventListener('afterprint', done);
    A.emit('print:start', ids);
    window.print();
    setTimeout(done, 1500);
  };
})();`;

// 인쇄할 때: 화면 높이 고정·스크롤을 풀어 내용이 다 나오게, 조작용 요소는 숨기고, 표·그림이 쪽 사이에서 끊기지 않게
export const PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  html, body { height: auto !important; background: #fff !important; }
  #app, #app .ide-grid, .ide-screen:not([hidden]) { display: block !important; height: auto !important; min-height: 0 !important; padding: 0 !important; overflow: visible !important; }
  #app section[data-region] { overflow: visible !important; height: auto !important; max-height: none !important; margin: 0 0 6mm !important; break-inside: auto; }
  #app section[data-region].ide-print-hide, .ide-screen[hidden] { display: none !important; }
  button, input[type="button"], input[type="submit"], input[type="reset"], input[type="file"], select:not([data-print]), .no-print, [data-no-print], #__ideBackupFab, dialog:not([open]) { display: none !important; }
  input, textarea { border: 1px solid #999 !important; background: #fff !important; }
  textarea { height: auto !important; min-height: 2em; overflow: visible !important; resize: none; }
  table { border-collapse: collapse; width: 100%; }
  thead { display: table-header-group; }
  tr, img, svg, canvas, figure, li { break-inside: avoid; }
  h1, h2, h3, h4 { break-after: avoid; }
  * { box-shadow: none !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-only { display: block !important; }
}
.print-only { display: none; }`;

// 빌드할 때 런타임 뒤에 붙일 코드 (켜 둔 스킬만)
// 켜진 스킬·모듈의 런타임 조각 [{ id, js }] (순서대로). '_files' 는 공용 파일 읽기 도우미
export function skillParts(skills) {
  const s = normalizeSkills(skills);
  const on = new Set(s.enabled);
  const parts = [];
  const add = (id, js) => parts.push({ id, js });
  if (on.has('backup')) add('backup', BACKUP_RUNTIME(s.options.backupButton));
  if (on.has('roster') || on.has('formScan') || on.has('grades') || on.has('sheets') || MODULES.some((m) => m.needsFiles && on.has(m.id))) add('_files', FILES_RUNTIME);
  if (on.has('roster')) add('roster', ROSTER_RUNTIME);
  if (on.has('formScan')) add('formScan', FORM_RUNTIME);
  if (on.has('grades')) add('grades', GRADES_RUNTIME);
  if (on.has('groups')) add('groups', GROUPS_RUNTIME);
  if (on.has('timer')) add('timer', TIMER_RUNTIME);
  if (on.has('sheets')) add('sheets', SHEETS_RUNTIME(s.options));
  if (on.has('qr')) add('qr', QR_RUNTIME);
  for (const m of MODULES) if (on.has(m.id) && m.runtime) add(m.id, typeof m.runtime === 'function' ? m.runtime(s.options) : m.runtime);
  if (on.has('print')) add('print', PRINT_RUNTIME);
  return parts;
}

// moduleOverrides: { id: { js, css } } — 이 프로젝트에서 제작기 AI 가 고친 모듈 (projects/<이름>/module-overrides/)
export function skillsRuntime(skills, moduleOverrides = {}) {
  return skillParts(skills).map((p) => moduleOverrides?.[p.id]?.js || p.js).join('\n');
}

// 스킬·모듈 하나의 원래 코드 (고치기 전 바탕). 없는 것은 null
export function skillSource(id, skills = null) {
  const s = normalizeSkills({ ...(skills || {}), enabled: [id] });
  const js = skillParts(s).find((p) => p.id === id)?.js || '';
  const css = skillCssParts(s).find((p) => p.id === id)?.css || '';
  return js ? { js, css } : null;
}

// 앱 런타임과 켜 둔 스킬이 스스로 보내는 이벤트·공유 상태 (연결 분석에서 "보내는 곳 없음" 오류로 보지 않게)
// moduleOverrides: 이 프로젝트에서 고친 모듈 코드 { id: { js, css } } — 고친 모듈이 새로 보내는 이벤트·상태도 '런타임이 보냄'으로 센다
// (안 세면 모듈을 고친 뒤 연결 점검이 "보내는 곳 없음"으로 헛경보)
export function skillsProvides(skills, moduleOverrides = {}) {
  const on = new Set(normalizeSkills(skills).enabled);
  const events = ['app:ready', 'screen:change', 'role:changed', 'outbox:queued', 'outbox:sent', 'outbox:removed', 'outbox:change', 'outbox:error']; // role:changed 는 🧑‍🏫 선생님 모드, outbox:* 는 📮 보낼 것 대기함 런타임이 보냄
  const states = ['screen'];
  if (on.has('roster')) { events.push('roster:loaded'); states.push('roster'); }
  if (on.has('formScan')) { events.push('form:analyzed'); states.push('form'); }
  if (on.has('backup')) events.push('store:saved', 'store:error', 'backup:saved', 'backup:restored');
  if (on.has('grades')) { events.push('grades:computed'); states.push('grades'); }
  if (on.has('groups')) { events.push('groups:made', 'seats:made'); states.push('groups', 'seats'); }
  if (on.has('timer')) events.push('timer:start', 'timer:pause', 'timer:stop', 'timer:lap', 'timer:tick', 'timer:end', 'timer:reset');
  if (on.has('sheets')) { events.push('sheets:loaded', 'sheets:saved', 'sheets:error', 'sheets:queued'); states.push('sheet'); }
  for (const m of MODULES) if (on.has(m.id) && m.provides) { events.push(...(m.provides.events || [])); states.push(...(m.provides.states || [])); }
  if (on.has('print')) events.push('print:start');
  for (const [id, o] of Object.entries(moduleOverrides || {})) {
    if (!on.has(id) || !o?.js) continue;
    for (const m of String(o.js).matchAll(/\bemit\(\s*(['"`])([\w:.-]{1,60})\1/g)) events.push(m[2]);
    for (const m of String(o.js).matchAll(/\b(?:A|app|__ideApp)\.set\(\s*(['"`])([\w:.-]{1,60})\1/g)) states.push(m[2]);
  }
  return { events: [...new Set(events)], states: [...new Set(states)] };
}

export function skillCssParts(skills) {
  const on = new Set(normalizeSkills(skills).enabled);
  return [
    ['groups', GROUPS_CSS], ['timer', TIMER_CSS], ['sheets', SHEETS_CSS], ['qr', QR_CSS],
    ...MODULES.map((m) => [m.id, m.css]),
    ['print', PRINT_CSS],
  ].filter(([id, css]) => on.has(id) && css).map(([id, css]) => ({ id, css }));
}

export function skillsCss(skills, moduleOverrides = {}) {
  const parts = skillCssParts(skills);
  const ids = new Set(parts.map((p) => p.id));
  const extra = Object.entries(moduleOverrides || {}).filter(([id, o]) => o?.css && !ids.has(id) && normalizeSkills(skills).enabled.includes(id)).map(([, o]) => o.css);
  return [...parts.map((p) => (moduleOverrides?.[p.id]?.css ?? p.css)), ...extra].filter(Boolean).join('\n');
}

// 영역을 만드는 AI 에게 줄 사용법 (켜 둔 스킬만)
const GUIDE = {
  print: `- 🖨 인쇄: 인쇄용 CSS 가 자동으로 들어갑니다(버튼·파일 입력 숨김, 높이 고정 해제). 인쇄 버튼이 필요하면 app.print() (전체) 또는 app.print(['영역ID']) (그 영역만). 인쇄에서 빼고 싶은 요소는 class="no-print", 인쇄에만 보일 요소는 class="print-only".`,
  backup: `- 💾 저장·백업: 데이터를 localStorage 에 직접 쓰지 말고 app.store.get(키, 기본값) / app.store.set(키, 값) 을 쓰세요(자동 저장, JSON 변환 포함). 공유 상태를 저장하려면 앱 시작 때 app.persist('키', 기본값) 한 번 → 이후 app.set('키', 값) 할 때마다 저장되고 새로고침해도 되살아납니다. 화면 오른쪽 아래 💾 버튼이 백업 파일 저장·불러오기를 이미 제공하므로 같은 버튼을 또 만들지 마세요. 필요하면 app.backup.download() / app.backup.restore() 를 호출하세요.`,
  roster: `- 👥 명단 업로드: 파일을 직접 파싱하지 말고 await app.roster.upload() (파일 고르기 창 → 엑셀 xlsx·CSV·TSV 읽기) 또는 app.roster.fromText(붙여넣은 글) 을 쓰세요. 결과는 [{ name, number?, studentId?, grade?, class?, gender?, extra? }] 이고 app.set('roster', 목록) + app.emit('roster:loaded', 목록) 이 자동으로 됩니다. 다른 영역은 app.on('state:roster', fn) 으로 받으세요. 현재 명단: app.roster.get(), 이름만: app.roster.names().`,
  formScan: `- 📋 양식 분석: 사용자가 올린 학교 양식 파일을 const a = await app.form.upload() 로 분석하세요. a.sheets[0] = { title, headerRow, columns: [{ letter, name, type('number'|'date'|'name'|'text'|'empty'), samples }], dataRows, emptyRows }, a.summary = 한 줄 요약. 결과는 app.set('form', a) + app.emit('form:analyzed', a). 앱 데이터를 양식 열 순서대로 내보낼 때는 app.form.download(a, [{ 열이름: 값, ... }], '파일이름.csv'). 표 파일 읽기만 필요하면 await app.files.readTable(file) → { sheets: [{ name, rows: [[...]] }] }.`,
  grades: `- 📊 성적 합계·순위: 계산을 직접 짜지 말고 const r = app.grades.compute(행들, { items: ['국어','수학'] 또는 [{ key: '중간', weight: 30, max: 100 }, ...], grade: 'nine'(9등급) | 'five'(A~E) | [{ grade: 'A', min: 90 }, ...], by: 'total'|'average'|'weighted', blank: 'skip'|'zero' }) 를 쓰세요. 행들은 [{ name, 국어: 90, ... }] 또는 첫 줄이 머리글인 [[...]] (명단·표 파일에서 읽은 그대로). items 를 빼면 숫자 열을 스스로 찾습니다. r.rows 의 각 줄에 total, average, weighted(반영비율 환산), rank(동점 같은 등수), percentile, grade 가 붙고 석차순으로 정렬됩니다. r.summary[과목] = { count, mean, median, min, max, sd }. 결과는 app.set('grades', r) + app.emit('grades:computed', r) 가 자동. 파일에서 바로: await app.grades.upload(옵션). 내보내기용 표: app.grades.toCsv(r) → app.files.download('성적.csv', app.files.toCsv(표)).`,
  groups: `- 🎲 모둠·자리 배치: 섞기를 직접 짜지 말고 app.groups.make(명단, { count: 모둠수 } 또는 { size: 모둠당인원 }, + 선택 balance: 'gender', together: [['가','나']], apart: [['가','다']], seed) 를 쓰세요. 명단을 빼면 app.roster 명단을 씁니다(absent: true 인 학생 제외). 결과 { groups: [[학생...]], names: [['이름'...]], conflicts } 는 app.set('groups') + app.emit('groups:made') 가 자동. 자리표: const s = app.groups.seats(명단, { rows, cols, front: ['앞자리 이름'], fixed: { 이름: [행, 열] }, empty: [[행, 열]] }) → s.names (2차원, 빈 칸 null), app.groups.renderSeats('#자리표', s) 로 교탁이 있는 표를 그립니다. 한 명 뽑기: app.groups.pick(명단, 1).`,
  timer: `- ⏱ 타이머: setInterval·requestAnimationFrame·performance.now() 로 직접 세지 말고 app.timer 를 쓰세요. app.timer.mount('#칸', { seconds: 300 }) 한 줄이면 큰 숫자·시작/멈춤·처음으로·1/3/5/10분 버튼·끝 소리가 다 그려집니다. 초시계는 { mode: 'stopwatch' }, 0.01초까지는 { mode: 'stopwatch', precision: 2 } → '00:01.23'(1 이면 0.1초). 횟수 세기(진자 10번 왕복 등)는 { mode: 'stopwatch', precision: 2, laps: 10 } → '한 번 세기' 버튼과 '3 / 10번'이 생기고 10번째에 저절로 멈춥니다. mount·create 는 둘 다 시계 t 를 돌려주고, 부를 때마다 따로 도는 새 시계입니다(비커마다 하나씩 id 를 달리). 같은 칸에 mount 를 다시 부르면 그 칸의 앞 시계는 조용히 치워지고(알림 없음), id 가 같으면 돌던 시계를 그대로 이어서 다시 그립니다 — 화면·단계를 다시 그릴 때 시간을 잃지 않으려면 같은 id 를 주세요. 직접 그릴 때는 const t = app.timer.create({ seconds: 60, id: '발표' }); t.start(), t.pause()(= t.stop()), t.reset(초), t.add(초), t.lap() → { n, ms, split, seconds, text }, t.laps, t.count, t.text() → '04:59'. 잰 값: t.ms() → 밀리초, t.elapsed → 초(괄호 없이). 알림: t.on('stop', i => …) 처럼 종류 하나만, 또는 t.on((종류, i) => …). 종류는 start·pause·stop(멈춤 누름, pause 바로 뒤)·lap(i.lap)·tick·end·reset. tick 은 도는 동안 0.25초마다(precision 1 이면 0.05초, 2 이면 0.03초) 오니 화면 글만 바꾸고 저장·그래프 다시 그리기 같은 무거운 일은 stop·lap 에서 하세요. end 는 카운트다운이 0 이 됐을 때만 옵니다 — { laps: 10 } 초시계는 10번째 세기에서 lap 다음에 pause·stop 이 오고 end 는 오지 않습니다. 듣기 그만 t.off(fn). i 는 { id, mode, running, ms, seconds(소수 2자리 초), elapsed(초), remaining, text, count, laps }. 다른 영역은 app.on('timer:stop', i => …) 처럼 받고 i.id 로 어느 시계인지 가립니다. 잰 값을 표에 넣을 때는 첫 번째 빈 칸에 넣고, 이미 값이 있는 칸은 "바꿀까요?"로 물은 뒤에만 덮어쓰며, 멈춤을 누르지 않았거나 0초인 값은 넣지 마세요. 시간 글자만: app.timer.format(초) → '01:05', app.timer.format(초, 2) → '01:05.00'.`,

  sheets: `- 🟩 구글 시트: 시트 주소를 코드에 적지 말고 app.sheets 를 쓰세요. 불러오기: const d = await app.sheets.read() → { rows: [[...]], objects: [{열: 값}] } (app.set('sheet', d) + 'sheets:loaded' 자동). 저장: await app.sheets.append([{ 이름, 점수 }, ...]) (실패하면 오류를 던지고 자동으로 모아 두었다가 다시 보냄, app.sheets.pending() 건수). 시트 주소는 선생님이 제작기(💾 저장·내보내기 창이나 🧩 기능)에서 넣으면 앱 안에 들어 있어 학생 기기에서 넣지 않습니다. 주소가 아직 없으면(app.sheets.configured.read/.write 가 false) 학생 화면에는 '선생님이 앱에 시트 주소를 넣어 다시 나눠 주어야 해요'라고만 알리고, 교사용 '⚙ 시트 연결' 버튼(app.sheets.setup() — 주소 입력·만드는 차례·Apps Script 코드 복사 창)은 선생님 화면에만 두세요: 그 창에서 넣은 주소는 그 기기에만 저장되므로 '한 번 넣으면 모든 학생 기기에 된다'고 쓰지 마세요. 오류는 try/catch 로 받아 화면에 알려 주세요(인터넷이 없을 수 있음).`,
  qr: `- 🔳 QR 코드: 외부 QR 라이브러리·API 를 쓰지 말고 app.qr.render('#칸', 주소, { size: 200, caption: true }) 로 그리세요. SVG 글자: app.qr.svg(글, { size }), 캔버스: app.qr.canvas(글, { size }), PNG 저장 버튼: app.qr.download(글, '파일이름.png'). 오류 정정 { ecc: 'L'|'M'|'Q'|'H' } (기본 M). 인터넷 없이 됩니다.`,
};

// 스킬·모듈 하나의 사용법 (채팅 AI 가 모듈로 넣은 기능을 고칠 때 씀)
export const skillGuide = (id) => GUIDE[id] || moduleOf(id)?.guide || '';

export function skillsPromptSection(skills) {
  const s = normalizeSkills(skills);
  if (!s.enabled.length) return '';
  return `\n# 이 앱에 켜진 스킬 (window.app 에 이미 들어 있는 기능 — 직접 다시 만들지 말고 이것을 쓰세요)\n${s.enabled.map((id) => GUIDE[id] || moduleOf(id)?.guide).filter(Boolean).join('\n')}\n`;
}
