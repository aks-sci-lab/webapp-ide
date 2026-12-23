// 🗺 기능 지도: 기능마다 어느 화면·영역·작은 기능(블록)·넣은 기능(모듈)에 있고,
// 무엇으로 이어지는지(이벤트·공유 상태·저장 키·모듈)를 코드에서 그대로 읽어 모은다. AI 를 쓰지 않는다.
//  - AI 에게: 고칠 곳과 이어진 곳만 짧게 알려 줘서 앱 전체를 다시 읽지 않고 그 부분만 고치게 한다
//  - 사람에게: 같은 지도를 그림으로 보여 주고, 눌러서 "이거 고쳐 줘"
//  - 점검에: 고친 곳과 이어진 곳만 다시 점검한다
import { flatten, isContainer, getScreens } from '../public/tree.js';
import { devicesOf, devicesText } from '../public/screen-devices.js';
import { skillApiName } from '../public/skills.js';
import { scanConnections } from './analysis.js';
import { analyze } from './features.js';

const STORE_RE = /\b(?:(?:app|__ideApp|window\.app)\s*\.\s*store\s*\.\s*(set|get|remove)|localStorage\s*\.\s*(setItem|getItem|removeItem)|(?:app|__ideApp|window\.app)\s*\.\s*(persist))\s*\(\s*(['"`])([^'"`$]+)\4/g;
const ID_RE = /\sid\s*=\s*["']([A-Za-z][\w-]{0,40})["']/g;

// 저장 키: 쓰는 곳·읽는 곳
export function scanStorage(js) {
  const writes = new Set();
  const reads = new Set();
  for (const m of String(js || '').matchAll(STORE_RE)) {
    const fn = m[1] || m[2] || m[3];
    const key = m[5];
    if (/^(set|setItem|remove|removeItem)$/.test(fn)) writes.add(key);
    else if (fn === 'persist') { writes.add(key); reads.add(key); }
    else reads.add(key);
  }
  return { writes: [...writes].sort(), reads: [...reads].sort() };
}

// 한국어 낱말 (조사·어미를 조금 떼고 두 글자 이상)
const STOP = new Set(['보기', '화면', '기능', '버튼', '하기', '있는', '하는', '모두', '그리고', '에서', '으로', '대로', '보여', '주기', '목록']);
export function words(text) {
  return [...new Set(String(text || '').toLowerCase()
    .replace(/<[^>]+>/g, ' ')
    .split(/[^0-9a-z가-힣]+/)
    // 조사를 떼면 한 글자만 남는 낱말은 떼지 않는다 ("결과"·"온도"·"평가"·"속도"가 "결"·"온"으로 줄어 통째로 버려지던 것)
    .map((w) => { const stem = w.replace(/(으로|에서|에게|까지|부터|처럼|하고|이랑|랑|을|를|이|가|은|는|의|에|와|과|도|로|만)$/, ''); return stem.length >= 2 ? stem : w; })
    .filter((w) => w.length >= 2 && !STOP.has(w)))];
}

/**
 * @param layout     프로젝트 layout.json
 * @param files      { 영역id: { html, css, js, prompt } } (잎 영역만)
 * @param notes      { 영역id: 기능 메모 } (블록 이름)
 * @param modules    [{ id, icon, title, on, usedIn }]
 * @param provided   런타임·모듈이 보내는 이벤트·상태 { events, states }
 * @param spec       길잡이 요청서 (있으면 항목을 영역에 붙인다)
 */
export function buildFeatureMap({ layout, files = {}, notes = {}, modules = [], provided = {}, spec = null, noteOf = null }) {
  const screens = [];
  const regions = {};
  const list = getScreens(layout || {});
  for (const sc of list) {
    const leaves = flatten(sc).filter((e) => !isContainer(e.region)).map((e) => e.region);
    screens.push({ id: sc.id || 'main', title: sc.title || '화면', regions: leaves.map((r) => r.id), ...(list.length > 1 && sc.audience === 'teacher' ? { audience: 'teacher' } : {}), ...(devicesOf(sc).length ? { devices: devicesOf(sc) } : {}) });
    for (const r of leaves) {
      const f = files[r.id] || {};
      let blocks = [];
      try {
        blocks = analyze(f.html || '').blocks.filter((b) => b.tag && !['#text', 'script', 'style', 'template'].includes(b.tag)).map((b) => ({
          fid: b.fid || '',
          name: String((noteOf ? noteOf(notes[r.id] || {}, b)?.name : '') || b.label || '').replace(/\s+/g, ' ').trim().slice(0, 40),
        })).filter((b) => b.name).slice(0, 12);
      } catch {}
      regions[r.id] = {
        id: r.id,
        title: r.title || r.id,
        summary: r.summary || '',
        screen: sc.id || 'main',
        screenTitle: sc.title || '',
        empty: !String(f.html || '').trim() && !String(f.js || '').trim(),
        blocks,
        ids: [...new Set([...String(f.html || '').matchAll(ID_RE)].map((m) => m[1]))].slice(0, 30),
        storage: scanStorage(f.js),
        modules: modules.filter((m) => m.on && (m.usedIn || []).includes(r.id)).map((m) => m.id),
        items: [],
        prompt: String(f.prompt || '').replace(/\s+/g, ' ').slice(0, 200),
      };
    }
  }

  // 이벤트·공유 상태
  const conn = scanConnections(Object.fromEntries(Object.keys(regions).map((id) => [id, files[id]?.js || ''])), provided);
  for (const [id, c] of Object.entries(conn.regions)) Object.assign(regions[id], { emits: c.emits, listens: c.listens, sets: c.sets, gets: c.gets });

  // 이어짐: 보내는 쪽 → 받는 쪽
  const edges = [];
  const add = (from, to, kind, name) => {
    if (!from || !to || from === to || !regions[from] || !regions[to]) return;
    if (!edges.some((e) => e.from === from && e.to === to && e.kind === kind && e.name === name)) edges.push({ from, to, kind, name });
  };
  for (const e of conn.events) for (const a of e.from) for (const b of e.to) add(a, b, 'event', e.name);
  for (const s of conn.states) for (const a of s.from) for (const b of s.to) add(a, b, 'state', s.name);
  const keys = new Map();
  for (const r of Object.values(regions)) {
    for (const k of r.storage.writes) keys.set(k, { w: [...(keys.get(k)?.w || []), r.id], r: keys.get(k)?.r || [] });
    for (const k of r.storage.reads) keys.set(k, { w: keys.get(k)?.w || [], r: [...(keys.get(k)?.r || []), r.id] });
  }
  for (const [k, { w, r }] of keys) {
    for (const a of w) for (const b of [...new Set([...r, ...w])]) add(a, b, 'store', k);
  }
  // 같은 모듈을 쓰는 것만으로는 이어진 게 아니다 (💾 백업처럼 거의 모든 칸이 쓰는 모듈이 있음) → 모듈은 칸의 modules 로만 보여 준다

  // 길잡이 요청서 항목을 칸에 붙인다. 모듈 항목은 그 모듈을 쓰는 칸에, 나머지는 낱말 겹침으로.
  // 요청서는 화면마다 항목을 적으므로 **그 화면의 칸 가운데서** 고른다. 예전에는 앱 전체에서 낱말이 가장 많이 겹치는 칸에 붙여,
  // "그래프를 그림으로 저장"이 칠판 화면의 "모둠 진행판"(지시가 길어 낱말이 많은 칸) 아래에 보이고 👀 화면에서 보기가 엉뚱한 화면으로 갔다 (2026-12-22 검증).
  const unmatched = [];
  if (spec?.screens?.length) {
    // 낱말 무게: 칸 이름 3 > 칸 요약·기능 이름 2 > 칸 지시 1 (지시가 긴 칠판 칸이 모든 항목을 끌어가던 것 — 시뮬 2026-12-15)
    const bag = Object.fromEntries(Object.values(regions).map((r) => [r.id, [
      [3, words(r.title)],
      [2, words(`${r.summary} ${r.blocks.map((b) => b.name).join(' ')}`)],
      [1, words(r.prompt)],
    ]]));
    const hit = (list, w) => list.some((x) => x.includes(w) || w.includes(x));
    const scoreOf = (r, ws) => ws.reduce((n, w) => n + (bag[r.id].find(([, list]) => hit(list, w))?.[0] || 0), 0);
    const bestOf = (pool, ws) => {
      let top = 0;
      let best = null;
      for (const r of pool) { const sc0 = scoreOf(r, ws); if (sc0 > top) { top = sc0; best = r.id; } }
      return { best, top };
    };
    const thin = (r) => /(^|-)(tabs?|nav|tabbar|menu|header|head|topbar|titlebar|banner)$/i.test(r.id) || /탭|메뉴 줄|머리글|머리말|제목 줄/.test(r.title);
    // 항목이 그 칸을 이름으로 부르는가: 칸 이름의 낱말(둘 이상)이 모두 항목에 들어 있음 ("월별 출결표 보기" → "월별 출결표" 칸)
    const namesRegion = (r, ws) => { const tw = bag[r.id][0][1]; return tw.length >= 2 && tw.every((x) => ws.some((w) => x.includes(w) || w.includes(x))); };
    const everyRegion = Object.values(regions);
    for (const sc of spec.screens) {
      const scw = words(sc.title);
      // 요청서의 화면과 같은 화면: 짝으로 적어 둔 앱 화면(layoutId — public/guide.js syncSpecScreens)이나 같은 id 가 있으면 그것만, 없으면 화면 이름 낱말이 겹치는 화면
      const byLink = sc.layoutId ? everyRegion.filter((r) => r.screen === sc.layoutId) : [];
      const byId = byLink.length ? byLink : sc.id ? everyRegion.filter((r) => r.screen === sc.id) : [];
      const here = byId.length ? byId : scw.length ? everyRegion.filter((r) => scw.some((w) => hit(words(r.screenTitle), w))) : [];
      for (const it of sc.items || []) {
        let best = null;
        if (it.module) {
          const m = modules.find((x) => x.id === it.module);
          const used = (m?.usedIn || []).filter((id) => regions[id]);
          // 그 모듈을 쓰는 칸 가운데 요청서와 같은 화면의 칸을 먼저
          best = used.find((id) => here.some((r) => r.id === id)) || used[0] || null;
          if (!best && m?.on) continue; // 화면에 안 쓰인 켠 모듈은 모듈 카드에서 보여 준다
        }
        if (!best) {
          const ws = words(it.text);
          if (here.length) {
            // 머리글·탭 줄은 기능이 사는 곳이 아니라서, 다른 칸이 하나도 안 맞고 그 칸에 뚜렷이 맞을 때만(낱말 둘 이상) 본다
            // (머리글에 적힌 앱 이름 "용수철 실험실"이 "실험"이 든 항목을 모두 끌어가지 않게)
            const body = bestOf(here.filter((r) => !thin(r)), ws);
            const slim = body.best ? null : bestOf(here.filter(thin), ws);
            const near = body.best ? body.best : slim.top >= 4 ? slim.best : null;
            // 다른 화면으로 보내는 것은 항목이 그 칸을 이름으로 부를 때만. 그 밖에 같은 화면에서 못 찾은 것은 "아직 못 찾은 기능"으로 둔다
            // (낱말 한둘이 겹친다고 다른 화면의 칸에 붙이면, 거기서 "✏️ 이거 고쳐 줘"가 엉뚱한 칸을 고치게 된다)
            const far = near && namesRegion(regions[near], ws) ? null : everyRegion.find((r) => !here.includes(r) && !thin(r) && namesRegion(r, ws));
            best = far && (!near || scoreOf(far, ws) > scoreOf(regions[near], ws)) ? far.id : near;
          } else best = bestOf(everyRegion, ws).best; // 요청서의 화면이 지금 앱에 없으면(이름을 바꿨거나 지움) 예전처럼 앱 전체에서
        }
        if (best) regions[best].items.push({ id: it.id, text: it.text, ...(it.vote ? { vote: it.vote } : {}) });
        else unmatched.push({ id: it.id, text: it.text, screen: sc.title });
      }
    }
  }

  return {
    screens,
    regions,
    edges,
    modules: modules.filter((m) => m.on).map((m) => ({ id: m.id, icon: m.icon, title: m.title, usedIn: (m.usedIn || []).filter((id) => regions[id]), customized: Boolean(m.customized) })),
    issues: conn.issues,
    unmatched,
  };
}

// 이어진 영역 (한 단계): 고친 곳 + 그 곳과 이벤트·상태·저장 키·모듈로 이어진 곳
//  direction 'both': 주고받는 곳 모두 (AI 에게 알려 줄 때)
//  direction 'out' : 고친 곳이 보내는 알림·값·저장을 받는 곳만 (고친 뒤 다시 점검할 곳 — 고친 곳에 값을 주는 쪽은 바뀌지 않음)
export function relatedRegions(map, ids = [], { modules = [], direction = 'both' } = {}) {
  const out = new Set(ids.filter((id) => map.regions[id]));
  for (const mid of modules) for (const id of map.modules.find((m) => m.id === mid)?.usedIn || []) out.add(id);
  const seed = new Set(ids);
  for (const e of map.edges) {
    if (direction === 'out' && e.kind === 'module') continue;
    if (seed.has(e.from)) out.add(e.to);
    if (direction !== 'out' && seed.has(e.to)) out.add(e.from);
  }
  return [...out];
}

const KIND_WORD = { event: '이벤트', state: '공유 상태', store: '저장 키', module: '모듈' };
const linkLine = (map, e, self) => {
  const other = e.from === self ? e.to : e.from;
  const t = map.regions[other]?.title || other;
  return e.from === self ? `→ ${other}(${t}) 가 이 영역의 ${KIND_WORD[e.kind]} "${e.name}" 을(를) 받음/읽음` : `← ${other}(${t}) 의 ${KIND_WORD[e.kind]} "${e.name}" 을(를) 이 영역이 받음/읽음`;
};

// 영역 하나의 약속 (영역 AI 에게: 이름을 바꾸거나 지우면 이어진 곳이 깨진다)
export function regionLinksText(map, id) {
  const r = map?.regions?.[id];
  if (!r) return '';
  const lines = map.edges.filter((e) => (e.from === id || e.to === id) && e.kind !== 'module').map((e) => `- ${linkLine(map, e, id)}`);
  const mods = r.modules.map((m) => map.modules.find((x) => x.id === m)).filter(Boolean).map((m) => `${m.icon || '🧩'} ${m.title}(app.${skillApiName(m.id)})`);
  if (!lines.length && !mods.length) return '';
  return `## 🗺 기능 지도: 이 영역과 이어진 곳 (이 약속의 이름·모양을 바꾸거나 지우지 마세요. 바꿔야 하면 요약에 적으세요)
${lines.join('\n')}${mods.length ? `\n- 쓰는 넣은 기능: ${mods.join(', ')}` : ''}
`;
}

// 이어진 곳이 주는 자료의 **모양**: 이름만 알면 읽는 칸이 모양을 짐작해 어긋난다(점수 열이 늘 "–", 긴 소수가 그대로 등).
// 이 영역이 받는/읽는 약속마다, 보내는 영역 코드에서 그 값을 내보내는 줄(앞뒤 조금)을 그대로 보여 준다.
// sources: { 영역ID: script.js 글 }
export function linkShapesText(map, id, sources = {}, { max = 1800, perSnippet = 420 } = {}) {
  if (!map?.regions?.[id]) return '';
  const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const seen = new Set();
  const out = [];
  let used = 0;
  for (const e of map.edges) {
    if (e.kind === 'module' || (e.from !== id && e.to !== id)) continue;
    // 값을 만드는 쪽: 이벤트·상태는 from 이 내보냄. 이 영역이 보내는 쪽이어도 상대가 같은 이름을 쓰면(둘 다 씀) 상대 코드를 본다
    const other = e.from === id ? e.to : e.from;
    const key = `${e.kind}:${e.name}:${other}`;
    if (seen.has(key) || !sources[other]) continue;
    seen.add(key);
    const writer = e.kind === 'event' ? 'emit' : 'set';
    const re = new RegExp(`\\b(?:app\\.)?(?:store\\.)?${writer}\\(\\s*['"\`]${esc(e.name)}['"\`]`);
    const lines = String(sources[other]).split('\n');
    const at = lines.findIndex((l) => re.test(l));
    if (at < 0) continue;
    let snip = lines.slice(Math.max(0, at - 3), at + 4).join('\n').trim();
    if (snip.length > perSnippet) snip = lines.slice(Math.max(0, at - 1), at + 2).join('\n').trim().slice(0, perSnippet);
    if (used + snip.length > max) break;
    used += snip.length;
    out.push(`### ${KIND_WORD[e.kind]} "${e.name}" — ${other} 가 내보내는 곳\n\`\`\`js\n${snip}\n\`\`\``);
  }
  if (!out.length) return '';
  return `## 🗺 이어진 곳이 주고받는 자료의 모양 (다른 영역 코드 발췌 — 고칠 대상 아님. 받는 값의 키 이름·단위·자릿수를 이 모양 그대로 읽으세요)\n${out.join('\n')}\n`;
}

// 앱 전체 지도를 짧게 (대화 AI·계획 AI 에게). focus 가 있으면 그 곳과 이어진 곳만 자세히
export function mapText(map, { focus = [], max = 2200 } = {}) {
  if (!map) return '';
  const near = focus.length ? new Set(relatedRegions(map, focus)) : null;
  const out = [];
  for (const sc of map.screens) {
    const ids = sc.regions.filter((id) => !near || near.has(id));
    if (!ids.length) continue;
    out.push(`[화면 ${sc.title}]${sc.audience === 'teacher' ? ' 🧑‍🏫 선생님 화면' : ''}${sc.devices?.length ? ` ${devicesText(sc.devices, '·')}에서 씀` : ''}`);
    for (const id of ids) {
      const r = map.regions[id];
      const parts = [];
      const feats = r.items.length ? r.items.map((i) => i.text) : r.blocks.map((b) => b.name);
      if (feats.length) parts.push(`기능: ${feats.slice(0, near ? 8 : 4).join(' / ')}`);
      const outE = map.edges.filter((e) => e.from === id && e.kind !== 'module');
      if (outE.length) parts.push(`이어짐: ${outE.slice(0, 6).map((e) => `${KIND_WORD[e.kind]} ${e.name}→${e.to}`).join(', ')}`);
      if (r.modules.length) parts.push(`모듈: ${r.modules.join(', ')}`);
      if (r.empty) parts.push('(아직 비어 있음)');
      out.push(`- ${id} "${r.title}"${focus.includes(id) ? ' ★' : ''}${parts.length ? ` · ${parts.join(' · ')}` : ''}`);
    }
  }
  if (map.modules.length) out.push(`[넣은 기능] ${map.modules.map((m) => `${m.icon || ''}${m.title}(${m.id}${m.usedIn.length ? ` → ${m.usedIn.join(',')}` : ''})`).join(' / ')}`);
  let text = out.join('\n');
  if (text.length > max) {
    // 줄 가운데서 끊지 않는다: 들어가는 줄까지만 넣고 몇 줄을 뺐는지 적는다
    const lines = text.split('\n');
    let n = 0, k = 0;
    while (k < lines.length && n + lines[k].length + 1 <= max - 30) { n += lines[k].length + 1; k++; }
    text = `${lines.slice(0, Math.max(1, k)).join('\n')}\n… (지도가 길어 뒤 ${lines.length - Math.max(1, k)}줄 줄임)`;
  }
  return text;
}
