// 화면 뼈대(스켈레톤): 영역 안에 "실제로 보일 모양"을 부품 목록으로 적어 둔다.
// 영역마다 region.parts = [{ t: 부품 종류, text, sub, items, rows, n, cols, ... , src, k }]
// - 레이아웃 캔버스에 회색 뼈대로 그리고 (editor.js)
// - 영역을 만들 때 AI 에게 설계도로 넘긴다 (lib/ai.js buildPrompt)
// 서버(Node)와 브라우저가 함께 쓰는 순수 모듈이라 DOM 을 쓰지 않는다.
import { josa } from './easy-words.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 부품 종류. fields: 팝업에서 고칠 수 있는 값
export const PART_KINDS = {
  title: { name: '제목줄', fields: ['text', 'sub', 'actions'], d: () => ({ text: '제목', sub: '설명 한 줄' }) },
  sec: { name: '소제목', fields: ['text', 'link'], d: () => ({ text: '소제목' }) },
  text: { name: '글', fields: ['n'], d: () => ({ n: 3 }) },
  buttons: { name: '버튼', fields: ['items'], d: () => ({ items: ['확인', '취소'] }) },
  input: { name: '입력칸', fields: ['text'], d: () => ({ text: '입력하세요' }) },
  chips: { name: '칩 묶음', fields: ['items'], d: () => ({ items: ['하나', '둘', '셋'] }) },
  seg: { name: '토글 탭', fields: ['items'], d: () => ({ items: ['보기1', '보기2'] }) },
  stats: { name: '숫자 요약', fields: ['items'], d: () => ({ items: ['합계', '평균', '최고'] }) },
  list: { name: '목록', fields: ['rows', 'lead'], d: () => ({ rows: 4 }) },
  table: { name: '표', fields: ['cols', 'rows'], d: () => ({ cols: ['이름', '항목1', '항목2', '합계'], rows: 5 }) },
  cards: { name: '카드 격자', fields: ['n', 'per'], d: () => ({ n: 8, per: 4 }) },
  grid: { name: '칸 표(시간표)', fields: ['cols', 'rows'], d: () => ({ cols: ['월', '화', '수', '목', '금'], rows: 5 }) },
  kanban: { name: '단계 보드', fields: ['items'], d: () => ({ items: ['할 일', '하는 중', '끝'] }) },
  form: { name: '입력 양식', fields: ['items'], d: () => ({ items: ['항목1', '항목2'] }) },
  toggles: { name: '켜고 끄기', fields: ['items'], d: () => ({ items: ['설정1', '설정2'] }) },
  chart: { name: '그래프', fields: ['text'], d: () => ({ text: '그래프' }) },
  image: { name: '그림', fields: ['text'], d: () => ({ text: '그림' }) },
  banner: { name: '알림 띠', fields: ['text', 'btn'], d: () => ({ text: '알림 문구', btn: '확인' }) },
  hero: { name: '강조 카드', fields: ['text', 'sub', 'items'], d: () => ({ text: '큰 글씨', sub: '작은 설명', items: ['바로가기'] }) },
  // 제목 옆 버튼은 할 일이 정해진 것만 (자리표시 "메뉴" 버튼은 눌러도 할 일이 없어 점검에서 걸림)
  appbar: { name: '상단 바', fields: ['text', 'items'], d: () => ({ text: '앱 이름' }) },
  tabbar: { name: '아래 탭 바', fields: ['items'], d: () => ({ items: ['홈', '목록', '설정'] }) },
};
export const DRAWER_KINDS = ['title', 'sec', 'text', 'buttons', 'input', 'chips', 'seg', 'stats', 'list', 'table', 'cards', 'grid', 'kanban', 'form', 'toggles', 'chart', 'image', 'banner', 'hero', 'appbar', 'tabbar'];
export const PART_SOURCES = { ai: '✨ AI 제안', code: '🔍 코드에서 읽음', me: '✋ 직접 넣음' };
const FIELD_LABEL = { text: '글자', sub: '작은 설명', items: '항목', actions: '제목 옆 버튼', link: '소제목 옆 링크', btn: '버튼 글자', cols: '열 이름', rows: '줄 수', n: '개수', per: '한 줄에', lead: '줄 앞 글자' };
export { FIELD_LABEL };

export const newPartKey = () => Math.random().toString(36).slice(2, 9);
export const partName = (p) => (p?.t === 'use' ? '⭐ 공통 부품' : PART_KINDS[p?.t]?.name || '부품');

// 저장·AI 응답에서 온 값을 안전한 모양으로 (모르는 종류는 버림)
const str = (v, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const strList = (v, maxItems = 12, max = 30) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,，、/]/) : [])
  .map((x) => str(x, max)).filter(Boolean).slice(0, maxItems);
const num = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};

export function normalizePart(raw, src = 'me') {
  if (!raw || typeof raw !== 'object') return null;
  const t = String(raw.t || raw.type || raw.kind || '').trim();
  if (t === 'use') return normalizeInstance(raw, src);
  if (!PART_KINDS[t]) return null;
  const p = { t, k: typeof raw.k === 'string' && /^[a-z0-9]{3,12}$/.test(raw.k) ? raw.k : newPartKey(), src: PART_SOURCES[raw.src] ? raw.src : src };
  const d = PART_KINDS[t].d();
  for (const f of PART_KINDS[t].fields) {
    const v = raw[f] ?? (f === 'items' ? raw.labels : undefined);
    if (f === 'rows') p.rows = num(v, 1, 30, d.rows ?? 4);
    else if (f === 'n') p.n = num(v, 1, 60, d.n ?? 3);
    else if (f === 'per') p.per = num(v, 1, 12, d.per ?? 4);
    else if (f === 'items' || f === 'actions' || f === 'cols') {
      const list = strList(v);
      if (list.length) p[f] = list;
      // 강조 카드의 단추는 AI 가 고른 뼈대에는 채우지 않고(할 일 없는 '바로가기' 단추가 생겼음 — 시뮬 2026-12-15), 사람이 일부러 비운 것도 그대로 둔다
      else if (d[f] && !(t === 'hero' && f === 'items' && (p.src === 'ai' || Array.isArray(v)))) p[f] = d[f];
    } else {
      const s = str(v, f === 'text' ? 60 : 40);
      if (s) p[f] = s;
      else if (d[f] && f === 'text') p[f] = d[f];
    }
  }
  const note = str(raw.note, 200);
  if (note) p.note = note;
  return p;
}

export function normalizeParts(list, src = 'me', { noUse = false } = {}) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list.slice(0, 20)) {
    const p = normalizePart(raw, src);
    if (!p || (noUse && p.t === 'use')) continue;
    while (seen.has(p.k)) p.k = newPartKey();
    seen.add(p.k);
    out.push(p);
  }
  return out;
}

// 목록 줄 앞 글자: lead 가 이미 번호·기호를 품고 있으면 번호를 또 붙이지 않는다
// ("1)" → 1) 2) 3), "①" → ① ② ③, ")" → 1) 2), "❓"·"🎒"·"문제" → 그대로)
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
export function listLead(lead, i = 0) {
  const s = String(lead ?? '').trim();
  if (!s) return '';
  if (/^\d+/.test(s)) return s.replace(/^\d+/, String(i + 1));
  if (CIRCLED.includes([...s][0])) return (CIRCLED[i] || `${i + 1}.`) + [...s].slice(1).join('');
  if (/^[.)\]:·-]+$/.test(s)) return `${i + 1}${s}`;
  return s;
}

// ── 그리기 ──
const skl = (w, h = 7) => `<i class="skl" style="width:${w}%;height:${h}px"></i>`;
const lines = (n, ws = [92, 74, 84, 58]) => Array.from({ length: n }, (_, i) => skl(ws[i % ws.length])).join('');
const pill = (s) => `<span class="sk-pill">${esc(s)}</span>`;
const sbtn = (s, primary) => `<span class="sk-btn${primary ? ' p' : ''}">${esc(s)}</span>`;
const GROW = new Set(['table', 'cards', 'grid', 'kanban', 'chart', 'image']);

export function partHtml(p) {
  const it = p.items || [];
  switch (p.t) {
    case 'appbar': return `<div class="sk-appbar"><i class="sk-logo"></i><b>${esc(p.text)}</b><span class="sk-sp"></span>${it.map((x) => `<span class="sk-muted">${esc(x)}</span>`).join('')}</div>`;
    case 'tabbar': return `<div class="sk-tabbar">${it.map((x, i) => `<span class="${i ? '' : 'on'}"><i></i>${esc(x)}</span>`).join('')}</div>`;
    case 'title': return `<div class="sk-title"><div><b>${esc(p.text)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</div><span class="sk-sp"></span>${(p.actions || []).map((x, i, a) => sbtn(x, i === a.length - 1)).join('')}</div>`;
    case 'sec': return `<div class="sk-sec"><b>${esc(p.text)}</b>${p.link ? `<span class="sk-link">${esc(p.link)}</span>` : ''}</div>`;
    case 'text': return `<div class="sk-col">${lines(p.n || 2)}</div>`;
    case 'buttons': return `<div class="sk-row">${it.map((x, i) => sbtn(x, i === 0)).join('')}</div>`;
    case 'input': return `<div class="sk-input">${esc(p.text || '')}</div>`;
    case 'chips': return `<div class="sk-row wrap">${it.map(pill).join('')}</div>`;
    case 'seg': return `<div><span class="sk-seg">${it.map((x, i) => `<span class="${i ? '' : 'on'}">${esc(x)}</span>`).join('')}</span></div>`;
    case 'stats': return `<div class="sk-stats" style="grid-template-columns:repeat(${Math.max(1, it.length)},1fr)">${it.map((x, i) => `<div><b>${[24, 3, 1, 0, 12, 7][i % 6]}</b><small>${esc(x)}</small></div>`).join('')}</div>`;
    case 'list': return `<div class="sk-list">${Array.from({ length: p.rows || 3 }, (_, i) => `<div class="sk-li">${p.lead ? `<span class="sk-lead">${esc(listLead(p.lead, i))}</span>` : '<i class="sk-dot"></i>'}<div class="sk-col">${skl(62)}${skl(38, 5)}</div></div>`).join('')}</div>`;
    case 'table': {
      const cols = p.cols?.length ? p.cols : ['열1', '열2'];
      const tpl = `grid-template-columns:1.5fr repeat(${Math.max(1, cols.length - 1)},1fr)`;
      const row = (i) => `<div class="sk-tr" style="${tpl}"><span>${i + 1} ${skl(50, 6)}</span>${cols.slice(1).map(() => `<span>${skl(70, 10)}</span>`).join('')}</div>`;
      return `<div class="sk-table"><div class="sk-tr th" style="${tpl}">${cols.map((c) => `<span>${esc(c)}</span>`).join('')}</div>${Array.from({ length: p.rows || 3 }, (_, i) => row(i)).join('')}</div>`;
    }
    case 'cards': return `<div class="sk-cards" style="grid-template-columns:repeat(${p.per || 4},1fr)">${Array.from({ length: p.n || 4 }, (_, i) => `<div class="sk-card"><small>${i + 1}</small>${skl(70, 7)}${skl(100, 8)}</div>`).join('')}</div>`;
    case 'grid': {
      const cols = p.cols?.length ? p.cols : ['월', '화', '수'];
      let body = '';
      for (let i = 0; i < (p.rows || 4); i++) body += `<span class="sk-gl">${i + 1}</span>${cols.map((_, j) => `<span class="sk-gc" style="--k:${(i * 3 + j * 5) % 6}"></span>`).join('')}`;
      return `<div class="sk-grid" style="grid-template-columns:24px repeat(${cols.length},1fr)"><span></span>${cols.map((c) => `<span class="sk-gh">${esc(c)}</span>`).join('')}${body}</div>`;
    }
    case 'kanban': return `<div class="sk-kanban" style="grid-template-columns:repeat(${Math.max(1, it.length)},1fr)">${it.map((x, i) => `<div class="sk-kcol"><b>${esc(x)}</b>${Array.from({ length: [3, 2, 1, 2][i % 4] }, () => `<div class="sk-kc">${skl(80)}${skl(45, 5)}</div>`).join('')}</div>`).join('')}</div>`;
    case 'form': return `<div class="sk-form">${it.map((x) => `<label><small>${esc(x)}</small><span class="sk-input"></span></label>`).join('')}</div>`;
    case 'toggles': return `<div class="sk-toggles">${it.map((x, i) => `<div>${esc(x)}<i class="sk-sw${i % 2 ? ' off' : ''}"></i></div>`).join('')}</div>`;
    case 'chart': return `<div class="sk-chart"><small>${esc(p.text || '')}</small><div>${[55, 80, 40, 92, 66, 50, 74].map((h) => `<i style="height:${h}%"></i>`).join('')}</div></div>`;
    case 'image': return `<div class="sk-image">🖼 ${esc(p.text || '')}</div>`;
    case 'banner': return `<div class="sk-banner">${esc(p.text)}<span class="sk-sp"></span>${p.btn ? sbtn(p.btn) : ''}</div>`;
    case 'hero': return `<div class="sk-hero"><b>${esc(p.text)}</b><small>${esc(p.sub || '')}</small><div class="sk-row">${it.map((x) => sbtn(x)).join('')}</div></div>`;
    default: return `<div class="sk-col">${lines(2)}</div>`;
  }
}

// 영역 하나의 뼈대. interactive 면 부품마다 끌기·누르기용 data- 속성을 붙인다
export function partsHtml(parts, { regionId = '', interactive = false, selectedKey = '', components = [], stale = null } = {}) {
  return parts.map((p) => {
    if (p.t === 'use') {
      const c = components.find((x) => x.id === p.ref);
      const inner = c ? instanceParts(c, p.over) : [];
      const attrs = interactive ? ` data-pk="${esc(p.k)}" data-prid="${esc(regionId)}" title="⭐ 공통 부품 ${esc(c?.name || '')} · 누르면 고치기, 끌면 옮기기"` : '';
      const grow = inner.some((x) => GROW.has(x.t));
      const over = p.over && Object.keys(p.over).length ? '<span class="sk-inst-over" title="이 곳만 글자를 바꿨어요">✎</span>' : '';
      const old = c && stale?.(c) ? '<span class="sk-inst-stale" title="원본을 고친 뒤 아직 이 영역 코드에 반영하지 않았어요">🔄</span>' : '';
      return `<div class="sk-part sk-inst${grow ? ' grow' : ''}${p.k === selectedKey ? ' on' : ''}${c ? '' : ' missing'}"${attrs}><span class="sk-inst-tag">⭐ ${esc(c?.name || '지운 공통 부품')}${over}${old}</span><div class="sk-inst-body">${inner.map((x) => `<div class="sk-part${GROW.has(x.t) ? ' grow' : ''}">${partHtml(x)}</div>`).join('')}</div></div>`;
    }
    const attrs = interactive ? ` data-pk="${esc(p.k)}" data-prid="${esc(regionId)}" title="${esc(partName(p))} · 누르면 고치기, 끌면 옮기기"` : '';
    return `<div class="sk-part${GROW.has(p.t) ? ' grow' : ''}${p.k === selectedKey ? ' on' : ''}${p.src === 'code' ? ' from-code' : ''}"${attrs}>${partHtml(p)}</div>`;
  }).join('');
}

// ── AI 에게 넘길 설계도 ──
function describe(p) {
  const it = (p.items || []).join(' / ');
  const q = (s) => `"${s}"`;
  switch (p.t) {
    case 'title': return `제목줄 ${q(p.text)}${p.sub ? ` + 설명 ${q(p.sub)}` : ''}${p.actions?.length ? ` + 제목 옆 버튼 [${p.actions.join(', ')}]` : ''}`;
    case 'sec': return `소제목 ${q(p.text)}${p.link ? ` + 옆 링크 ${q(p.link)}` : ''}`;
    case 'text': return `설명 글 ${p.n || 2}줄`;
    case 'buttons': return `버튼 [${it}] (첫 버튼이 주 버튼)`;
    case 'input': return `입력칸 (안내 글: ${q(p.text || '')})`;
    case 'chips': return `칩(작은 둥근 꼬리표) [${it}]`;
    case 'seg': return `하나만 고르는 토글 탭 [${it}]`;
    case 'stats': return `큰 숫자 요약 [${it}]`;
    case 'list': {
      const a = listLead(p.lead, 0);
      const b = listLead(p.lead, 1);
      return `목록 ${p.rows || 3}줄${p.lead ? (a === b ? ` (줄 앞에 "${a}")` : ` (줄 앞에 "${a}", "${b}" 처럼 차례로)`) : ''}`;
    }
    case 'table': return `표: 열 [${(p.cols || []).join(', ')}], 약 ${p.rows || 3}줄`;
    case 'cards': return `카드 격자: 카드 ${p.n || 4}개, 한 줄에 ${p.per || 4}개`;
    case 'grid': return `칸 표(시간표처럼): 열 [${(p.cols || []).join(', ')}] × ${p.rows || 4}줄`;
    case 'kanban': return `단계별 칸 보드 [${it}] (카드를 끌어 단계 옮기기)`;
    case 'form': return `입력 양식: [${it}]`;
    case 'toggles': return `켜고 끄는 스위치 [${it}]`;
    case 'chart': return `그래프${p.text ? ` (${p.text})` : ''}`;
    case 'image': return `그림 자리${p.text ? ` (${p.text})` : ''}`;
    case 'banner': return `알림 띠 ${q(p.text)}${p.btn ? ` + 버튼 ${q(p.btn)}` : ''}`;
    case 'hero': return `강조 카드: 큰 글씨 ${q(p.text)}, 작은 글씨 ${q(p.sub || '')}${it ? `, 버튼 [${it}]` : ''}`;
    case 'appbar': return `상단 바: 앱 이름 ${q(p.text)}${it ? ` + 앱 이름 옆 [${it}]` : ''}`;
    case 'tabbar': return `아래 탭 바 [${it}] — <nav> 안에 버튼으로 (화면이 여러 개면 누르면 app.navigate('화면ID'), 지금 화면 표시는 app.getScreen()·app.on('screen:change')). position:fixed 는 쓰지 마세요 (휴대폰에서는 제작기가 화면 아래에 붙여 줍니다)`;
    default: return partName(p);
  }
}

export function skeletonSpec(parts, components = []) {
  return (parts || []).map((p, i) => {
    if (p.t === 'use') {
      const c = components.find((x) => x.id === p.ref);
      if (!c) return `${i + 1}. (지운 공통 부품 — 무시)`;
      const inner = instanceParts(c, p.over).map((x) => describe(x)).join(' / ');
      return `${i + 1}. ⭐ 공통 부품 "${c.name}" — 바깥 요소에 class="${cmpClass(c.id)}" · 안에: ${inner}${c.note ? `  ※ ${c.note}` : ''}${p.note ? `  ※ ${p.note}` : ''}`;
    }
    return `${i + 1}. ${describe(p)}${p.note ? `  ※ ${p.note}` : ''}`;
  }).join('\n');
}

// 한 줄로 줄인 뼈대 (지시를 나누는 AI 에게: 칸마다 무엇이 그려져 있는지만). 부품이 없으면 빈 문자열
export function skeletonBrief(parts, components = [], max = 260) {
  const list = normalizeParts(parts);
  if (!list.length) return '';
  const comps = normalizeComponents(components);
  const short = (p) => {
    if (p.t === 'use') {
      const c = comps.find((x) => x.id === p.ref);
      return c ? `⭐ 공통 부품 "${c.name}"` : '';
    }
    if (p.t === 'tabbar') return `탭 바 [${(p.items || []).join(' / ')}]`;
    return describe(p).replace(/ \(첫 버튼이 주 버튼\)$/, '');
  };
  const items = list.map(short).filter(Boolean);
  let out = '';
  for (let i = 0; i < items.length; i++) {
    const next = `${out ? `${out} ` : ''}${i + 1}) ${items[i]}`;
    if (out && next.length > max) return `${out} … (부품 ${items.length}개)`;
    out = next;
  }
  return out;
}

// 앱의 주제가 통째로 바뀌었을 때(용수철 실험 → 옴의 법칙 실험): AI 가 옛 주제로 채운 뼈대는 버린다.
// 그대로 두면 📐 배치에 옛 주제 예시 글자("추 무게(g)")가 남고, 칸 AI 에게도 옛 뼈대가 "화면 뼈대"로 간다.
// 사람이 직접 넣거나 고친 부품(src 'me')·⭐ 공통 부품이 든 칸은 그대로 둔다. 버린 칸은 새로 만든 코드에서 모양을 읽어 보여 준다.
// regions: 칸 객체들 (그 자리에서 고침). 버린 칸 수를 돌려준다
export function dropAutoParts(regions = []) {
  let dropped = 0;
  for (const r of regions) {
    if (!r || !Array.isArray(r.parts) || !r.parts.length) continue;
    if (r.parts.some((p) => p?.src === 'me' || p?.t === 'use')) continue;
    delete r.parts;
    dropped++;
  }
  return dropped;
}

// AI 프롬프트에 붙일 절 (부품이 없으면 빈 문자열). components: layout.components (공통 부품 원본)
export function skeletonPromptSection(region, components = []) {
  const parts = normalizeParts(region?.parts);
  if (!parts.length) return '';
  const comps = normalizeComponents(components);
  const used = parts.some((p) => p.t === 'use' && comps.some((c) => c.id === p.ref));
  const rule = used
    ? `\n⭐ 공통 부품은 여러 영역(화면)이 함께 쓰는 같은 부품입니다. 어느 영역에서 보든 똑같은 모양·같은 마크업 구조가 되도록,
- 부품 바깥 요소에 적힌 class(cmp-…)를 꼭 붙이고, 안쪽 모양은 디자인 토큰(var(--…))과 공통 모양 클래스(.ui-…)로만 만드세요.
- 아래 "같은 공통 부품의 기존 코드"가 있으면 그 마크업·class 를 그대로 따라 하고, 글자만 이 영역에 맞게 바꾸세요.\n`
    : '';
  return `\n## 화면 뼈대 (사용자가 레이아웃에서 그린 모양)\n위에서 아래 순서대로 이 부품들이 화면에 보이게 만드세요. 글자는 예시이므로 요구사항에 맞게 다듬어도 되지만, 부품의 종류·순서·개수는 지켜 주세요. 요구사항이 뼈대와 다르게 분명히 정한 것(버튼 이름·개수, 표의 열, 더 넣을 부품)이 있으면 그것은 요구사항을 따르고 나머지는 뼈대대로 둡니다. 다만 켜 둔 모듈이 이미 그려 주는 것은 뼈대에 있어도 따로 만들지 말고 그 자리에 모듈 mount 를 두세요 (모듈이 그리는 부품에는 개수 규칙이 적용되지 않습니다): 시작·멈춤 버튼·큰 숫자(app.timer·app.light·app.pulse·app.motion·app.sound 등), 장치 찾기·연결 버튼(app.ble.mount 의 ＋ 장치 추가), 수업 코드 넣는 칸·연결 버튼(app.board·app.ai 가 스스로 묻고 연결 — 뼈대에 '수업 코드' 입력칸이 있으면 그 자리에 연결 상태와 app.board.setup()·app.ai.setup() 을 부르는 단추만), 채팅 입력칸·보내기 버튼(app.ai.mount). 뼈대의 단추 가운데 요청·기능 목록에 할 일이 없는 것(예: '바로가기')은 이 앱에 맞는 할 일(다른 화면·칸으로 가기 등)을 붙이고, 붙일 일이 없으면 빼세요 — 눌러도 아무 일이 없는 단추는 만들지 마세요.\n${skeletonSpec(parts, comps)}\n${rule}`;
}

// ───────────── ⭐ 공통 부품 (피그마의 컴포넌트처럼) ─────────────
// layout.components = [{ id, name, parts: [...], rev, note }] — 원본은 한곳에, 영역에는 { t: 'use', ref, over } 로 "가져다 씀".
// 원본을 고치면 쓰는 곳이 모두 바뀐다. over: { 원본 부품 k: { text, sub, items } } — 이 곳만 글자 바꾸기.
export const MAX_COMPONENTS = 20;
export const cmpClass = (id) => `cmp-${id}`;
export const newComponentId = () => `c${Math.random().toString(36).slice(2, 8)}`;
const OVER_FIELDS = ['text', 'sub', 'items', 'actions', 'btn', 'link'];

function normalizeInstance(raw, src) {
  const ref = String(raw.ref || '');
  if (!/^c[a-z0-9]{3,12}$/.test(ref)) return null;
  const p = { t: 'use', ref, k: typeof raw.k === 'string' && /^[a-z0-9]{3,12}$/.test(raw.k) ? raw.k : newPartKey(), src: PART_SOURCES[raw.src] ? raw.src : src };
  const over = {};
  if (raw.over && typeof raw.over === 'object') {
    for (const [k, o] of Object.entries(raw.over).slice(0, 20)) {
      if (!/^[a-z0-9]{3,12}$/.test(k) || !o || typeof o !== 'object') continue;
      const one = {};
      for (const f of OVER_FIELDS) {
        if (Array.isArray(o[f])) { const l = strList(o[f]); if (l.length) one[f] = l; }
        else if (o[f] != null) { const v = str(o[f], 60); if (v) one[f] = v; }
      }
      if (Object.keys(one).length) over[k] = one;
    }
  }
  if (Object.keys(over).length) p.over = over;
  const note = str(raw.note, 200);
  if (note) p.note = note;
  return p;
}

export function normalizeComponents(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const c of list.slice(0, MAX_COMPONENTS)) {
    if (!c || typeof c !== 'object' || !/^c[a-z0-9]{3,12}$/.test(String(c.id || '')) || seen.has(c.id)) continue;
    seen.add(c.id);
    const parts = normalizeParts(c.parts, 'me', { noUse: true });
    if (!parts.length) continue;
    const comp = { id: c.id, name: str(c.name, 30) || '공통 부품', parts, rev: Math.max(1, Math.round(Number(c.rev)) || 1) };
    const note = str(c.note, 200);
    if (note) comp.note = note;
    out.push(comp);
  }
  return out;
}

// 원본 부품 + 이 곳만 바꾼 글자 → 그릴 부품 목록 (복사본)
export function instanceParts(comp, over = {}) {
  return (comp?.parts || []).map((x) => {
    const o = over?.[x.k] || {};
    const p = { ...x, items: x.items && [...x.items], cols: x.cols && [...x.cols], actions: x.actions && [...x.actions] };
    for (const f of OVER_FIELDS) if (o[f] != null && PART_KINDS[x.t]?.fields.includes(f)) p[f] = Array.isArray(o[f]) ? [...o[f]] : o[f];
    return p;
  });
}

// 이 공통 부품을 쓰는 곳 [{ region, screen }] — layout 은 tree.js flatten 결과를 넘긴다 (순환 import 를 피하려고)
export function componentUsages(flatList, cid) {
  return flatList.filter(({ region: r }) => (r.parts || []).some((p) => p?.t === 'use' && p.ref === cid));
}

// 영역 코드가 원본의 지금 모양(rev)으로 만들어졌는지. region.cmpBuilt = { 공통부품id: rev }
export const isStale = (region, comp, hasCode = true) => Boolean(hasCode) && (region?.cmpBuilt?.[comp.id] || 0) !== comp.rev;

// 연결 끊기: 공통 부품 자리를 그 안의 부품들(이 곳 글자 그대로)로 바꾼다
export function detachParts(comp, inst) {
  return instanceParts(comp, inst?.over).map((x) => ({ ...x, k: newPartKey(), src: 'me' }));
}

// ── 요구사항 글에서 뼈대 짐작하기 (AI 가 없거나 실패했을 때) ──
const RULES = [
  [/시간표|요일별|교시별|주간/, () => ({ t: 'grid', cols: ['월', '화', '수', '목', '금'], rows: 6 })],
  [/칸반|단계|보드|진행 상황/, () => ({ t: 'kanban', items: ['할 일', '하는 중', '끝'] })],
  [/(?<!시간)표|성적|점수|명렬|엑셀/, () => ({ t: 'table', cols: ['번호 이름', '항목1', '항목2', '합계'], rows: 6 })],
  [/카드|자리|좌석|학생별|모둠/, () => ({ t: 'cards', n: 12, per: 6 })],
  [/목록|리스트|명단|기록|내역|순위/, () => ({ t: 'list', rows: 5 })],
  [/그래프|차트|통계|추이/, () => ({ t: 'chart', text: '그래프' })],
  [/요약|합계|평균|현황|숫자/, () => ({ t: 'stats', items: ['합계', '평균', '최고'] })],
  [/검색|찾기/, () => ({ t: 'input', text: '🔍 찾기' })],
  [/입력|등록|작성|양식|폼/, () => ({ t: 'form', items: ['이름', '내용'] })],
  [/탭|전환|보기 방식|일별|월별/, () => ({ t: 'seg', items: ['보기1', '보기2'] })],
  [/필터|분류|태그|칩/, () => ({ t: 'chips', items: ['전체', '분류1', '분류2'] })],
  [/설정|켜고|끄기|스위치/, () => ({ t: 'toggles', items: ['설정1', '설정2'] })],
  [/알림|경고|안내 띠|배너/, () => ({ t: 'banner', text: '알림 문구', btn: '확인' })],
  [/사진|그림|이미지|미리보기/, () => ({ t: 'image', text: '그림' })],
];
export function guessPartsFromText(text = '', title = '') {
  const s = `${title} ${text}`;
  const parts = [];
  if (/헤더|상단|머리/.test(title) && !/탭/.test(s)) {
    const btns = [...s.matchAll(/([가-힣A-Za-z0-9]{1,8})\s*버튼/g)].map((m) => m[1]).slice(0, 3);
    return normalizeParts([{ t: 'appbar', text: title.replace(/헤더|상단|바/g, '').trim() || '앱 이름', ...(btns.length ? { items: btns } : {}) }], 'ai');
  }
  if (/탭 ?바|하단 ?메뉴|내비/.test(s)) return normalizeParts([{ t: 'tabbar', items: ['홈', '목록', '설정'] }], 'ai');
  // 영역 이름표가 이미 보이므로 제목은 넣지 않고, 글에 나온 말로 부품을 고른다 (최대 2개 + 버튼)
  for (const [re, make] of RULES) if (re.test(text || title) && parts.length < 2) parts.push(make());
  const btns = [...s.matchAll(/([가-힣A-Za-z0-9]{1,8})\s*버튼/g)].map((m) => m[1]).slice(0, 3);
  if (btns.length) parts.push({ t: 'buttons', items: btns });
  if (!parts.length) parts.push({ t: 'text', n: 2 });
  return normalizeParts(parts, 'ai');
}

// AI 에게 뼈대를 물을 때 쓰는 안내
export const SKELETON_KINDS_HELP = Object.entries(PART_KINDS)
  .map(([t, k]) => `- ${t} (${k.name}): ${k.fields.join(', ')}`).join('\n');
export const SKELETON_SYSTEM = `당신은 UI 와이어프레임 디자이너입니다. 웹앱 영역 하나에 들어갈 화면 부품을 위에서 아래 순서로 고릅니다.
쓸 수 있는 부품 종류(t)와 값:
${SKELETON_KINDS_HELP}
items·actions·cols 는 짧은 한국어 글자 배열, rows·n·per 는 숫자입니다. 3~7개 부품을 고르고, 글자는 실제 앱에 보일 말로 쓰세요. 단추 글은 누르면 실제로 할 일로 쓰고(예: '측정 시작', '칠판으로 보내기'), '바로가기'처럼 할 일을 모르는 말은 쓰지 마세요.
반드시 JSON 배열만 출력하세요. 예: [{"t":"sec","text":"오늘 출결"},{"t":"stats","items":["출석","결석","지각"]}]`;

export function parsePartsResponse(text) {
  const s = String(text || '');
  const i = s.indexOf('[');
  const j = s.lastIndexOf(']');
  if (i < 0 || j <= i) throw new Error('AI 응답에서 뼈대 목록을 찾지 못했습니다');
  return normalizeParts(JSON.parse(s.slice(i, j + 1)), 'ai');
}

// ── 꼭 필요한 부품 빼기 경고 ──
// 영역에 하나뿐인 "길(탭)·입력·버튼·자료 보기" 부품을 빼면 화면 이동이나 핵심 기능이 통째로 사라진다
// (가장 약한 AI 시뮬레이션 2026-12-09: 표를 빼니 핵심 기능 사라짐, 탭 막대를 빼니 화면 이동 불가, 버튼 빼니 입력 불가인데 점검 통과).
const PART_ROLES = [
  { kinds: ['tabbar', 'seg'], loss: '다른 화면(보기)으로 옮겨 갈 수 없게 돼요' },
  { kinds: ['input', 'form', 'toggles'], loss: '값을 넣을 곳이 없어져요' },
  { kinds: ['buttons'], loss: '누를 버튼이 없어져요' },
  { kinds: ['table', 'list', 'cards', 'grid', 'kanban'], loss: '자료를 보여 줄 곳이 없어져요' },
  { kinds: ['chart'], loss: '그래프가 사라져요' },
];
// parts: 영역의 부품 목록(공통 부품은 펼친 모양), p: 뺄 부품. 경고 글 또는 ''.
export function partLossWarning(parts, p) {
  const kindOf = (x) => x?.t;
  const role = PART_ROLES.find((r) => r.kinds.includes(kindOf(p)));
  if (!role) return '';
  const left = (parts || []).filter((x) => x !== p && role.kinds.includes(kindOf(x)));
  if (left.length) return '';
  const name = PART_KINDS[p.t]?.name || '부품';
  return `이 영역에 하나뿐인 ${josa(`"${name}"`, '을/를')} 빼면 ${role.loss}.\n코드에 반영하면 그 기능도 함께 빠질 수 있어요. 그래도 뺄까요?`;
}
