// 앱이 스스로 만든 화면(탭) 찾기: 웹앱제작기 화면(.ide-screen · __ideApp.screens)이 아니라
// 가져온 앱이 직접 만든 아래 탭 막대 · 옆 메뉴 · #주소 링크 · data-tab 버튼으로 바꾸는 화면을 찾아,
// 점검(직접 조작 점검 · 화면 크기별 점검)이 첫 화면만 보고 끝내지 않고 모든 화면을 돌게 한다.
//
// 브라우저 안에서 도는 코드라 바깥 변수를 쓰지 않는다 (toString 으로 넣음).
// W, D 는 지금 창·문서를 돌려주는 함수 (새로고침 뒤에도 새 문서를 보도록)
export function appScreenKit(W, D, sleep) {
  const vis = (el) => !!el && el.isConnected && el.ownerDocument === D() && (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : !!(el.offsetWidth || el.offsetHeight));
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // 탭 이름: 아이콘(이모지)·개수 배지를 뺀 글자
  const labelOf = (el) => {
    let t = clean(el.getAttribute('aria-label') || '');
    if (!t) {
      const lbl = el.querySelector('.lbl, .label, .title, .name, [class*="label"]');
      t = clean(lbl ? lbl.textContent : el.innerText || el.textContent);
    }
    return t.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*\(?\d+\)?$/, '').trim().slice(0, 24);
  };
  const KEY_ATTRS = ['data-screen', 'data-tab', 'data-view', 'data-page', 'data-route', 'data-nav', 'data-go', 'data-target', 'aria-controls', 'href', 'data-id', 'id'];
  const keyOf = (el, i) => {
    for (const a of KEY_ATTRS) {
      const v = el.getAttribute(a);
      if (v && v !== '#' && !(a === 'href' && !v.startsWith('#'))) return a + '=' + v;
    }
    return '#' + i;
  };
  const ITEM = 'button, a[href^="#"], [role=tab], [role=button], [role=menuitem], [data-tab], [data-screen], [data-view], [data-page], [data-route], [data-go]';
  const root = () => D().querySelector('#app') || D().body;
  const itemsIn = (c) => {
    const all = [...c.querySelectorAll(ITEM)].filter((el) => vis(el) && !el.disabled && !el.closest('dialog'));
    // 버튼 안의 버튼 등 겹친 것은 바깥 것만
    return all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
  };
  const cssPath = (el) => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== D().documentElement; e = e.parentElement) {
      if (e.id && D().querySelectorAll('#' + CSS.escape(e.id)).length === 1) { parts.unshift('#' + CSS.escape(e.id)); break; }
      let i = 1; for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === e.tagName) i++;
      parts.unshift(e.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
    }
    return parts.join(' > ');
  };
  // 화면 내용 서명: 탭 묶음 밖에서 보이는 글자
  const contentSig = (group) => {
    const w = D().createTreeWalker(root(), 4);
    const parts = [];
    while (w.nextNode()) {
      const n = w.currentNode;
      const p = n.parentElement;
      if (!p || (group && group.contains(p)) || p.closest('dialog, script, style, template')) continue;
      const t = n.nodeValue.trim();
      if (t && vis(p)) parts.push(t);
    }
    return parts.join(' ');
  };
  const words = (s) => new Set(String(s).match(/[\p{L}\p{N}]{2,}/gu) || []);
  const diff = (a, b) => {
    const A = words(a), B = words(b);
    if (!A.size && !B.size) return 0;
    let same = 0; for (const x of A) if (B.has(x)) same++;
    return 1 - same / Math.max(A.size, B.size);
  };
  const ACTIVE = /(^|\s)(on|active|selected|current|is-active|is-selected|now)(\s|$)/;
  const isActive = (el) => ['aria-current', 'aria-selected', 'aria-pressed'].some((a) => { const v = el.getAttribute(a); return v && v !== 'false'; }) || ACTIVE.test(typeof el.className === 'string' ? el.className : '');

  // 탭 묶음 후보: 내비게이션 · 탭 목록 · #주소 링크 · data-tab 버튼의 부모
  const candidates = () => {
    const r = root();
    const seen = new Set();
    const out = [];
    const add = (c, rank) => {
      if (!c || seen.has(c) || c.closest('dialog')) return;
      seen.add(c);
      const items = itemsIn(c);
      if (items.length < 2 || items.length > 12) return;
      const labels = items.map(labelOf);
      if (labels.some((l) => !l) || new Set(labels).size < items.length) return;
      // 같은 버튼 묶음을 가진 더 바깥 상자는 건너뜀
      if (out.some((g) => g.items.length === items.length && g.items.every((x, i) => x === items[i]))) return;
      out.push({ c, items, rank });
    };
    for (const c of r.querySelectorAll('nav, [role=navigation]')) add(c, 0);
    for (const c of r.querySelectorAll('[role=tablist]')) add(c, c.closest('nav, [role=navigation], header, aside') ? 0 : 2);
    for (const c of r.querySelectorAll('.tabbar, .tabs, .nav, .sidebar, .menu, .bottom-nav, .side-nav, aside')) add(c, 1);
    const parents = new Map();
    for (const el of r.querySelectorAll('a[href^="#"], [data-tab], [data-screen], [data-view], [data-page], [data-route]')) {
      if (el.getAttribute('href') === '#') continue;
      const p = el.parentElement;
      if (p) parents.set(p, (parents.get(p) || 0) + 1);
    }
    for (const [p, n] of parents) if (n >= 2) add(p, 1);
    return out.sort((a, b) => a.rank - b.rank);
  };

  let group = null; // { path, el, keys: [{ key, title }] }
  const groupEl = () => {
    // 새로고침하면 옛 문서의 요소는 그 문서 안에서는 여전히 isConnected 라서 문서가 같은지 본다
    if (group.el && group.el.isConnected && group.el.ownerDocument === D()) return group.el;
    group.el = D().querySelector(group.path);
    return group.el;
  };
  const findItem = (key) => {
    const c = groupEl();
    if (!c) return null;
    const items = itemsIn(c);
    if (key.startsWith('#')) return items[Number(key.slice(1))] || null;
    return items.find((el, i) => keyOf(el, i) === key) || null;
  };
  const click = async (el) => { try { el.click(); } catch {} await sleep(140); };

  // 탭 묶음을 찾아 실제로 눌러 보고, 누를 때 화면 내용이 크게 바뀌는 묶음만 화면 목록으로 쓴다
  async function detect() {
    if (W().__ideApp && W().__ideApp.screens && W().__ideApp.screens.length > 1) return [];
    const hash0 = W().location.hash;
    for (const g of candidates()) {
      const path = cssPath(g.c);
      const keys = g.items.map((el, i) => ({ key: keyOf(el, i), title: labelOf(el), active: isActive(el) }));
      group = { path, el: g.c, keys };
      const start = keys.findIndex((k) => k.active);
      const sig0 = contentSig(g.c);
      const sigs = [];
      let moved = 0;
      // 처음 두세 개만 눌러 보고 판단 (다 누르면 앞 화면의 버튼을 누른 효과가 섞인다)
      for (const k of keys.slice(0, Math.min(keys.length, 3))) {
        const el = findItem(k.key);
        if (!el) break;
        const h = W().location.hash;
        await click(el);
        const s = contentSig(groupEl());
        if (W().location.hash !== h || sigs.every((x) => diff(x, s) > 0.3)) moved++;
        sigs.push(s);
      }
      const distinct = sigs.filter((s, i) => sigs.findIndex((x) => diff(x, s) <= 0.3) === i).length;
      // 처음 화면으로 돌려 놓기
      const back = findItem(keys[start >= 0 ? start : 0].key);
      if (back) await click(back);
      if (distinct >= 2 && moved >= 2) {
        group.keys = keys.map(({ key, title }) => ({ key, title }));
        return group.keys.map((k, i) => ({ id: 'app:' + i, title: k.title, key: k.key }));
      }
      if (diff(sig0, contentSig(groupEl())) > 0.3 && W().location.hash !== hash0) { try { W().location.hash = hash0; } catch {} await sleep(80); }
    }
    group = null;
    return [];
  }
  async function go(id) {
    if (!group) return false;
    const k = group.keys[Number(String(id).replace(/^app:/, ''))];
    const el = k && findItem(k.key);
    if (!el) return false;
    await click(el);
    return true;
  }
  // 지금 보고 있는 화면: 표시(aria-current·on 등)가 붙은 탭
  function current() {
    if (!group) return '';
    const c = groupEl();
    if (!c) return '';
    const items = itemsIn(c);
    const i = items.findIndex(isActive);
    if (i < 0) return '';
    const key = keyOf(items[i], i);
    const j = group.keys.findIndex((k) => k.key === key);
    return j < 0 ? '' : 'app:' + j;
  }
  return { detect, go, current, info: () => group && { path: group.path, keys: group.keys } };
}
