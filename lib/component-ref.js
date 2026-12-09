// ⭐ 공통 부품: 다른 영역에 이미 만든 같은 부품의 코드(마크업 + 관련 CSS)를 찾아
// 영역 AI 에게 "이것과 똑같이" 참고로 보낸다. 피그마의 원본 컴포넌트처럼 모든 곳의 모양을 맞추려는 것.
import { parseFragment, serializeOuter } from 'parse5';
import { flatten } from '../public/tree.js';
import { normalizeComponents, cmpClass, isStale, normalizeParts } from '../public/skeleton.js';
import { relatedCss } from './ai.js';

function findByClass(node, cls) {
  for (const c of node.childNodes || []) {
    const klass = (c.attrs || []).find((a) => a.name === 'class')?.value || '';
    if (klass.split(/\s+/).includes(cls)) return c;
    const hit = findByClass(c, cls);
    if (hit) return hit;
  }
  return null;
}

export function componentSnippet(html, cid) {
  try {
    const el = findByClass(parseFragment(String(html || '')), cmpClass(cid));
    return el ? serializeOuter(el) : '';
  } catch {
    return '';
  }
}

// → 프롬프트 절 (쓸 참고가 없으면 '')
export async function componentRefSection(project, layout, regionId, { maxHtml = 2500, maxCss = 1500 } = {}) {
  const comps = normalizeComponents(layout.components);
  if (!comps.length) return '';
  const all = flatten(layout);
  const me = all.find((e) => e.region.id === regionId)?.region;
  const used = new Set(normalizeParts(me?.parts).filter((p) => p.t === 'use').map((p) => p.ref));
  const out = [];
  for (const c of comps.filter((x) => used.has(x.id))) {
    // 원본의 지금 모양(rev)으로 만든 영역을 먼저, 없으면 예전 모양이라도 class 가 있는 영역
    const others = all
      .filter(({ region: r }) => r.id !== regionId && (r.parts || []).some((p) => p?.t === 'use' && p.ref === c.id))
      .sort((a, b) => Number(isStale(a.region, c)) - Number(isStale(b.region, c)));
    for (const { region: r } of others) {
      const files = await project.readRegion(r.id).catch(() => null);
      const snip = files && componentSnippet(files.html, c.id);
      if (!snip) continue;
      const css = relatedCss(snip, files.css || '', maxCss);
      const fresh = !isStale(r, c);
      out.push(`### ⭐ "${c.name}" — ${r.title || r.id} 영역에 만든 코드${fresh ? '' : ' (원본을 고치기 전 모양: class 와 큰 구조만 참고하고, 안쪽은 위 설계도를 따르세요)'}
\`\`\`html
${snip.slice(0, maxHtml)}
\`\`\`
${css.trim() ? `\`\`\`css\n${css.trim()}\n\`\`\`\n` : ''}`);
      break;
    }
  }
  return out.length ? `\n# 같은 공통 부품의 기존 코드 (다른 영역에서 이미 만든 것 — 마크업·class·모양을 똑같이 맞추세요)\n${out.join('\n')}` : '';
}
