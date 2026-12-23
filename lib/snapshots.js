// 프로젝트 전체 스냅샷: layout.json + 모든 영역 파일 + 공통 파일 + 프로젝트 프롬프트를 통째로 저장하고 되돌린다.
// 계획 실행·분할·합치기·배치 변경처럼 여러 파일을 한꺼번에 바꾸는 작업 전에 자동으로 만든다.
//   projects/<이름>/.snapshots/<시각>/{meta.json, layout.json, regions/<id>/..., shared/...}
import fs from 'node:fs/promises';
import path from 'node:path';
import { flatten } from '../public/tree.js';

const KEEP_AUTO = 40; // 자동 스냅샷은 최근 것만 남긴다 (직접 만든 것은 지우지 않음)
// 칸을 끌어 옮기는 것처럼 배치만 바꾸기 전에 만든 것(kind: 'layout')은 따로 세어 최근 것만 남긴다
// (끌 때마다 생기므로, 함께 세면 "계획 실행 전" 같은 큰 되돌릴 지점을 밀어내 버림)
const KEEP_LAYOUT = 12;
const SKIP = new Set(['.history', '.trash', '.snapshots', '.history-layout', '.pending', 'dist', 'logs']);
const ROOT_FILES = ['layout.json', 'project-prompt.md', 'project-plan.json', 'tests.json', 'decisions.md', 'skills.json', 'field-errors.json'];
// 요청서·만드는 단계도 함께 남긴다 (앱의 주제를 바꾼 일을 되돌리면 요청서·앱 설명도 그때로 돌아가게).
// 예전에 만든 스냅샷에는 없으므로, 되돌릴 때 스냅샷에 있을 때만 덮어쓰고 없다고 지우지는 않는다.
const GUIDE_FILE = '.sessions/guide.json';
const EXTRA_FILES = ['workflow.json', GUIDE_FILE, '.sessions/quality.json'];
const ABOUT_ONLY = '앱 이름·설명 바꾸기'; // describeLayoutChange 가 "칸은 그대로, 앱 이름·설명만 달라짐"일 때 주는 글

const pad = (n, w = 2) => String(n).padStart(w, '0');
function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds(), 3)}`;
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  for (const e of await fs.readdir(from, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) await copyDir(a, b);
    else await fs.copyFile(a, b);
  }
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export class Snapshots {
  constructor(project) {
    this.project = project;
    this.dir = path.join(project.root, '.snapshots');
  }

  // kind: 'layout' = 배치만 바꾸기 전에 저절로 만든 것 (남기는 개수를 따로 셈)
  async create(label, { auto = false, kind = '' } = {}) {
    const id = stamp();
    const dest = path.join(this.dir, id);
    await fs.mkdir(dest, { recursive: true });
    for (const f of ROOT_FILES) {
      const p = path.join(this.project.root, f);
      if (await exists(p)) await fs.copyFile(p, path.join(dest, f));
    }
    for (const f of EXTRA_FILES) {
      const p = path.join(this.project.root, f);
      if (!(await exists(p))) continue;
      await fs.mkdir(path.dirname(path.join(dest, f)), { recursive: true });
      await fs.copyFile(p, path.join(dest, f));
    }
    for (const sub of ['regions', 'shared']) {
      const p = path.join(this.project.root, sub);
      if (await exists(p)) await copyDir(p, path.join(dest, sub));
    }
    const layout = await this.project.getLayout();
    const meta = { id, label: String(label || '').slice(0, 120) || '직접 저장', auto, ...(kind ? { kind: String(kind) } : {}), createdAt: new Date().toISOString(), regions: (await fs.readdir(path.join(dest, 'regions')).catch(() => [])).length, mode: layout.mode };
    await fs.writeFile(path.join(dest, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    this.project.emit({ kind: 'snapshot', id, label: meta.label, auto });
    if (auto) await this.prune();
    return meta;
  }

  async list() {
    const out = [];
    for (const id of (await fs.readdir(this.dir).catch(() => [])).sort().reverse()) {
      try {
        out.push(JSON.parse(await fs.readFile(path.join(this.dir, id, 'meta.json'), 'utf8')));
      } catch {}
    }
    return out;
  }

  // 되돌리기: 지금 상태도 먼저 스냅샷으로 남긴 뒤 통째로 바꾼다. 지금은 있고 스냅샷엔 없는 영역은 .trash 로
  async restore(id) {
    if (!/^[\d-]+$/.test(id)) throw new Error('잘못된 스냅샷');
    const src = path.join(this.dir, id);
    if (!(await exists(path.join(src, 'meta.json')))) throw new Error('없는 스냅샷입니다');
    const meta = JSON.parse(await fs.readFile(path.join(src, 'meta.json'), 'utf8'));
    const before = await this.create(`되돌리기 전 자동 저장 (→ ${meta.label})`, { auto: true });
    const root = this.project.root;

    const snapRegions = new Set(await fs.readdir(path.join(src, 'regions')).catch(() => []));
    for (const id2 of await fs.readdir(path.join(root, 'regions')).catch(() => [])) {
      if (!id2.startsWith('.') && !snapRegions.has(id2)) await this.project.trashRegion(id2);
    }
    // 영역 폴더의 파일만 교체 (.history 백업은 보존)
    for (const rid of snapRegions) {
      const to = path.join(root, 'regions', rid);
      await fs.mkdir(to, { recursive: true });
      for (const e of await fs.readdir(to, { withFileTypes: true })) {
        if (e.isFile()) await fs.rm(path.join(to, e.name));
      }
      await copyDir(path.join(src, 'regions', rid), to);
    }
    if (await exists(path.join(src, 'shared'))) {
      for (const e of await fs.readdir(path.join(src, 'shared'), { withFileTypes: true })) {
        if (e.isFile()) await fs.copyFile(path.join(src, 'shared', e.name), path.join(root, 'shared', e.name));
      }
    }
    for (const f of ROOT_FILES) {
      const p = path.join(src, f);
      if (await exists(p)) await fs.copyFile(p, path.join(root, f));
      else if (f !== 'layout.json') await fs.rm(path.join(root, f), { force: true });
    }
    for (const f of EXTRA_FILES) {
      const p = path.join(src, f);
      if (!(await exists(p))) continue;
      await fs.mkdir(path.dirname(path.join(root, f)), { recursive: true });
      await fs.copyFile(p, path.join(root, f));
    }
    this.project.emit({ kind: 'snapshot-restore', id, label: meta.label, savedBefore: before.id });
    return { restored: meta, savedBefore: before };
  }

  // 되돌리면 무엇이 달라지는지 (↩ 되돌리기 창이 누르기 전에 보여 줌 — "바로 전"인 줄 알고 눌렀다가 한참 전으로 돌아가지 않게)
  //  gone: 지금은 있는데 그때는 없던 칸(되돌리면 사라짐) · back: 그때는 있던 칸(다시 생김) · changed: 내용이 그때로 돌아가는 칸
  async diff(id) {
    if (!/^[\d-]+$/.test(id)) throw new Error('잘못된 스냅샷');
    const src = path.join(this.dir, id);
    if (!(await exists(path.join(src, 'meta.json')))) throw new Error('없는 스냅샷입니다');
    const root = this.project.root;
    const readJson = async (p) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return null; } };
    const then = await readJson(path.join(src, 'layout.json'));
    const now = await readJson(path.join(root, 'layout.json'));
    const dirs = async (p) => (await fs.readdir(p, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
    const nowIds = await dirs(path.join(root, 'regions'));
    const thenIds = new Set(await dirs(path.join(src, 'regions')));
    const gone = nowIds.filter((r) => !thenIds.has(r));
    const back = [...thenIds].filter((r) => !nowIds.includes(r));
    // 칸의 "내용"은 화면에 보이는 코드 세 파일만 본다. 요청 글 기록(prompt.md 등)만 다르면 작은 것으로 친다
    //  (점검이 코드를 못 고치고 그대로 둔 칸을 "내용이 그때로 돌아가요"라고 하던 것)
    const changed = [];
    let notesOnly = false;
    for (const rid of nowIds) {
      if (!thenIds.has(rid)) continue;
      const [a, b] = [path.join(root, 'regions', rid), path.join(src, 'regions', rid)];
      if (!(await sameCode(a, b))) changed.push(rid);
      else if (!(await sameFiles(a, b))) notesOnly = true;
    }
    const sameFile = async (f) => (await readText(path.join(root, f))) === (await readText(path.join(src, f)));
    const title = (lay, rid) => flatten(lay || { regions: [] }).find((e) => e.region.id === rid)?.region.title || rid;
    const screensOf = (lay) => (Array.isArray(lay?.screens) ? lay.screens : []).map((s) => ({ id: s.id, title: s.title || s.id }));
    const layoutWhat = describeLayoutChange(now, then);
    const out = {
      gone: gone.map((r) => title(now, r)),
      back: back.map((r) => title(then, r)),
      changed: changed.map((r) => title(now, r)),
      screensGone: screensOf(now).filter((s) => !screensOf(then).some((t) => t.id === s.id)).map((s) => s.title),
      screensBack: screensOf(then).filter((s) => !screensOf(now).some((t) => t.id === s.id)).map((s) => s.title),
      // 칸 배치·화면 구성이 달라졌는지와, 앱 이름·설명만 달라졌는지를 따로 알린다 (설명만 바뀐 것을 "칸 배치가 돌아가요"라고 하지 않게)
      layout: Boolean(layoutWhat) && layoutWhat !== ABOUT_ONLY,
      about: (now?.name || '') !== (then?.name || '') || (now?.appPrompt || '') !== (then?.appPrompt || ''),
      // 길잡이 요청서: 예전에 남긴 지점에는 요청서가 없다 → 그때는 요청서를 건드리지 않으므로 달라지는 것도 없다
      sheet: (await exists(path.join(src, GUIDE_FILE))) && !(await sameFile(GUIDE_FILE)),
      memo: !(await sameFile('decisions.md')),
      skills: !(await sameFile('skills.json')),
      shared: !(await sameFiles(path.join(root, 'shared'), path.join(src, 'shared'))),
      other: notesOnly,
    };
    for (const f of ROOT_FILES) {
      if (!['layout.json', 'decisions.md', 'skills.json'].includes(f) && !(await sameFile(f))) out.other = true;
    }
    for (const f of EXTRA_FILES) {
      if (f !== GUIDE_FILE && (await exists(path.join(src, f))) && !(await sameFile(f))) out.other = true;
    }
    out.same = !out.gone.length && !out.back.length && !out.changed.length && !out.layout && !out.about && !out.sheet && !out.memo && !out.skills && !out.shared && !out.other;
    return out;
  }

  async remove(id) {
    if (!/^[\d-]+$/.test(id)) throw new Error('잘못된 스냅샷');
    await fs.rm(path.join(this.dir, id), { recursive: true, force: true });
  }

  async prune() {
    const autos = (await this.list()).filter((m) => m.auto);
    const layoutOnly = autos.filter((m) => m.kind === 'layout');
    const rest = autos.filter((m) => m.kind !== 'layout');
    for (const m of [...rest.slice(KEEP_AUTO), ...layoutOnly.slice(KEEP_LAYOUT)]) await this.remove(m.id);
  }
}

async function readText(p) {
  try {
    return await fs.readFile(p, 'utf8');
  } catch {
    return null;
  }
}

// 칸 폴더 둘의 코드(화면에 보이는 세 파일)가 같은지
const CODE_FILES = ['view.html', 'style.css', 'script.js'];
async function sameCode(a, b) {
  for (const f of CODE_FILES) {
    if (((await readText(path.join(a, f))) || '') !== ((await readText(path.join(b, f))) || '')) return false;
  }
  return true;
}

// 두 폴더의 파일(백업 폴더는 빼고)이 이름·내용까지 같은지
async function sameFiles(a, b) {
  const listOf = async (dir, rel = '') => {
    const out = [];
    for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => [])) {
      if (SKIP.has(e.name)) continue;
      if (e.isDirectory()) out.push(...(await listOf(dir, path.join(rel, e.name))));
      else out.push(path.join(rel, e.name));
    }
    return out.sort();
  };
  const [fa, fb] = [await listOf(a), await listOf(b)];
  if (fa.join('\n') !== fb.join('\n')) return false;
  for (const f of fa) {
    const [x, y] = [await fs.readFile(path.join(a, f)).catch(() => null), await fs.readFile(path.join(b, f)).catch(() => null)];
    if (!x || !y || !x.equals(y)) return false;
  }
  return true;
}

// 배치 저장(PUT /api/layout)으로 무엇이 바뀌는지 한 줄로 (되돌릴 지점의 이름이 됨). 바뀐 것이 없으면 ''.
// 지금 보는 화면(activeScreen)·칸 요약(summary)처럼 사람이 바꾼 것이 아닌 값은 보지 않는다.
export function describeLayoutChange(before, after) {
  if (!before || !after) return '';
  const strip = (lay) => JSON.stringify(lay, (k, v) => (k === 'activeScreen' || k === 'summary' ? undefined : v));
  if (strip(before) === strip(after)) return '';
  const A = new Map(flatten(before).map(({ region }) => [region.id, region]));
  const B = new Map(flatten(after).map(({ region }) => [region.id, region]));
  const names = (ids, from) => {
    const t = ids.map((id) => from.get(id)?.title || id);
    return `${t.slice(0, 3).join(', ')}${t.length > 3 ? ` 외 ${t.length - 3}칸` : ''}`;
  };
  const both = [...B.keys()].filter((id) => A.has(id));
  const differ = (keys) => both.filter((id) => keys.some((k) => JSON.stringify(A.get(id)[k]) !== JSON.stringify(B.get(id)[k])));
  const removed = [...A.keys()].filter((id) => !B.has(id));
  const added = [...B.keys()].filter((id) => !A.has(id));
  const screens = (lay) => (Array.isArray(lay.screens) ? lay.screens : []);
  const [sa, sb] = [screens(before), screens(after)];
  const pick = (list, keys) => JSON.stringify(list.map((s) => keys.map((k) => s[k])));
  if (sb.length > sa.length) return `화면 더하기: ${sb.filter((s) => !sa.some((t) => t.id === s.id)).map((s) => s.title || s.id).join(', ')}`;
  if (sb.length < sa.length) return `화면 지우기: ${sa.filter((s) => !sb.some((t) => t.id === s.id)).map((s) => s.title || s.id).join(', ')}`;
  if (removed.length) return `칸 지우기: ${names(removed, A)}`;
  if (added.length) return `칸 더하기: ${names(added, B)}`;
  if (pick(sa, ['id']) !== pick(sb, ['id'])) return '화면 차례 바꾸기';
  const moved = differ(['x', 'y', 'w', 'h']);
  if (moved.length) return `칸 옮기기·크기 바꾸기: ${names(moved, B)}`;
  if (pick(sa, ['title']) !== pick(sb, ['title'])) return '화면 이름 바꾸기';
  if (pick([before, ...sa], ['devices', 'audience']) !== pick([after, ...sb], ['devices', 'audience'])) return '화면을 쓰는 사람·기기 바꾸기';
  if (pick([before, ...sa], ['breakpoints']) !== pick([after, ...sb], ['breakpoints'])) return '작은 화면 배치 바꾸기';
  const renamed = differ(['title']);
  if (renamed.length) return `칸 이름 바꾸기: ${names(renamed, B)}`;
  const parts = differ(['parts']);
  if (parts.length) return `칸 뼈대 바꾸기: ${names(parts, B)}`;
  if (JSON.stringify(before.components ?? null) !== JSON.stringify(after.components ?? null)) return '화면 부품 바꾸기';
  if (pick([before, ...sa], ['grid']) !== pick([after, ...sb], ['grid'])) return '칸 나누는 줄 수 바꾸기';
  if ((before.name || '') !== (after.name || '') || (before.appPrompt || '') !== (after.appPrompt || '')) return ABOUT_ONLY;
  return '화면 모양 바꾸기';
}
