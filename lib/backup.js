// 📦 앱을 파일 하나로 저장(백업)하고 다시 불러오기 — 설치판·웹판이 같은 코드(server.js)로 씁니다.
// 웹판은 앱이 그 브라우저 저장 공간에만 있어서 브라우저 기록을 지우면 사라질 수 있습니다. 그래서 파일로 남겨 두고,
// 다른 컴퓨터·다른 브라우저·설치판↔웹판으로 옮길 때도 이 파일을 씁니다.
// 파일 모양 (글자 JSON 하나):
//   { format: 'webapp-ide-backup', version: 1, createdAt, apps: [{ name, title, files: { '<앱 폴더 안 자리>': '<글>' | { base64 } } }] }
// 넣지 않는 것: 저장할 때마다 쌓이는 고치기 전 사본(.history·.history-layout), 아직 적용하지 않은 AI 제안(.pending),
//   휴지통(.trash), 내보낸 파일(dist), 점검 화면 그림(verify-shots). 저절로 만든 되돌릴 지점은 최근 것 몇 개만.
//   AI 키·설정은 앱 폴더 밖(settings.json)이라 들어가지 않습니다.
import fs from 'node:fs/promises';
import path from 'node:path';

export const BACKUP_FORMAT = 'webapp-ide-backup';
export const BACKUP_VERSION = 1;
const SKIP_DIRS = new Set(['.history', '.history-layout', '.pending', '.trash', 'dist', 'verify-shots', 'node_modules']);
const KEEP_AUTO_SNAPSHOTS = 5;
const MAX_FILES = 8000;
const MAX_BYTES = 24 * 1024 * 1024; // 불러올 때 요청 한도(30MB) 안에 들어가게
const MAX_APPS = 200;
const SEGMENT_RE = /^[\p{L}\p{N}._ ·()+,=@-]{1,120}$/u;
const TEXT_RE = /\.(json|jsonl|md|html?|css|js|mjs|txt|csv|svg|tsv|xml)$/i;
const APP_NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ·_-]{0,59}$/u; // lib/project.js 의 PROJECT_RE 와 같은 규칙

const utf8 = new TextDecoder('utf-8', { fatal: true });
function asText(buf) {
  try { return utf8.decode(buf); } catch { return null; }
}

// 앱 이름으로 쓸 수 있는 글자만 남긴다 (화면의 새 앱 만들기와 같은 규칙)
export function safeAppName(t) {
  const s = String(t || '').replace(/[^\p{L}\p{N} ·_-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ ·_-]+/, '').trim().slice(0, 60).trim();
  return APP_NAME_RE.test(s) ? s : '';
}
// 같은 이름이 있으면 뒤에 " 2", " 3" … 을 붙인다 (윈도우 폴더는 큰·작은 글자를 가리지 않으므로 가리지 않고 견줌)
export function uniqueAppName(base, taken) {
  const used = new Set([...taken].map((n) => String(n).toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; i < 1000; i++) {
    const tail = ` ${i}`;
    const name = `${base.slice(0, 60 - tail.length).trim()}${tail}`;
    if (!used.has(name.toLowerCase())) return name;
  }
  throw new Error('같은 이름의 앱이 너무 많아요');
}

// 같은 제목의 앱이 이미 있으면 제목 뒤에도 " 2", " 3" … 을 붙인다.
// 폴더 이름만 달라지고 제목이 같으면 앱 목록에 똑같은 카드가 둘 생겨 작은 폴더 이름 줄로만 가려야 했다 (2026-12-22 진짜 AI 검증)
export function uniqueTitle(title, taken) {
  const base = String(title || '').trim();
  const used = new Set([...taken].map((n) => String(n).trim().toLowerCase()));
  if (!base || !used.has(base.toLowerCase())) return base;
  for (let i = 2; i < 1000; i++) {
    const tail = ` ${i}`;
    const next = `${base.slice(0, 60 - tail.length).trim()}${tail}`;
    if (!used.has(next.toLowerCase())) return next;
  }
  return base;
}

// 아직 아무것도 만들지 않은 빈 앱인지 (제작기를 처음 켜면 저절로 생기는 기본 앱 같은 것).
// 칸도 칸 코드도 없고, 만들 앱을 적은 글·길잡이 요청서·대화·결정 메모도 없을 때만 빈 앱으로 본다.
// "모두 파일로 저장"에 빈 기본 앱이 함께 실려, 불러오는 쪽에 "my-app 2" 같은 빈 앱이 하나씩 늘었다 (2026-12-22 진짜 AI 검증)
export function isEmptyApp(files) {
  if (!files || typeof files !== 'object') return true;
  const text = (k) => (typeof files[k] === 'string' ? files[k] : '');
  const json = (k) => { try { return JSON.parse(text(k)) || {}; } catch { return {}; } };
  let layout;
  try { layout = JSON.parse(text('layout.json')); } catch { return false; } // 배치를 읽지 못하면 빈 앱이라고 단정하지 않는다
  if (!layout || typeof layout !== 'object') return false;
  const count = (l) => (Array.isArray(l?.regions) ? l.regions.length : 0);
  if (count(layout) + (Array.isArray(layout.screens) ? layout.screens.reduce((n, sc) => n + count(sc), 0) : 0)) return false;
  if (String(layout.appPrompt || '').trim()) return false;
  for (const [k, v] of Object.entries(files)) {
    if (k.startsWith('regions/') && (typeof v !== 'string' || v.trim())) return false;
    if (k.startsWith('.snapshots/') || k.startsWith('module-overrides/')) return false;
  }
  if (String(json('workflow.json').workload || '').trim()) return false;
  if (json('guide.json').spec) return false;
  const mem = json('.chat-memory.json');
  if ((Array.isArray(mem.items) && mem.items.length) || (Array.isArray(mem.prs) && mem.prs.length)) return false;
  if (text('decisions.md').trim()) return false;
  return true;
}

// 손대지 않은 기본 앱인지: 비어 있고(isEmptyApp), 제목도 처음 그대로("내 웹앱" — 불러오며 붙은 "내 웹앱 2" 도)일 때만.
// "모두 파일로 저장"·불러오기는 이것만 뺀다. 사람이 이름을 지어 준 앱은 아직 비어 있어도 그대로 싣는다 (이름도 사람이 넣은 것이므로)
const DEFAULT_TITLE_RE = /^(?:내 웹앱|내 앱|my-app)(?:[ -]\d+)?$/;
export function isUntouchedDefaultApp(files, name = '') {
  if (!isEmptyApp(files)) return false;
  let title = '';
  try { title = String(JSON.parse(files['layout.json']).name || ''); } catch {}
  return DEFAULT_TITLE_RE.test((title || String(name || '')).trim());
}

// 되돌릴 지점: 직접 만든 것은 모두, 저절로 만든 것은 최근 몇 개만
async function snapshotDirsToKeep(dir) {
  const ids = (await fs.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const autos = [];
  const keep = new Set();
  for (const id of ids) {
    let auto = false;
    try { auto = Boolean(JSON.parse(await fs.readFile(path.join(dir, id, 'meta.json'), 'utf8')).auto); } catch {}
    if (auto) autos.push(id); else keep.add(id);
  }
  for (const id of autos.slice(-KEEP_AUTO_SNAPSHOTS)) keep.add(id);
  return keep;
}

// 앱 폴더 하나 → { '<자리>': 글 | { base64 } }
export async function readAppFiles(appDir) {
  const files = {};
  let count = 0;
  let bytes = 0;
  async function walk(abs, rel, only = null) {
    const entries = (await fs.readdir(abs, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (only && !only.has(e.name)) continue;
      const key = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        const next = path.join(abs, e.name);
        await walk(next, key, e.name === '.snapshots' && !rel ? await snapshotDirsToKeep(next) : null);
        continue;
      }
      if (!e.isFile()) continue;
      const buf = await fs.readFile(path.join(abs, e.name));
      count += 1;
      bytes += buf.length;
      if (count > MAX_FILES || bytes > MAX_BYTES) throw new Error('앱이 너무 커서 파일 하나로 저장하지 못했어요. 쓰지 않는 되돌릴 지점(🕘)을 지우고 다시 해 보세요.');
      const text = TEXT_RE.test(e.name) ? asText(buf) : null;
      files[key] = text !== null ? text : { base64: Buffer.from(buf).toString('base64') };
    }
  }
  await walk(appDir, '');
  return files;
}

// skipEmpty: 손대지 않은 빈 기본 앱은 넣지 않는다 ("모두 파일로 저장"). 뺀 앱 이름은 skipped 로 돌려준다 (파일에는 넣지 않음)
export async function makeBackup({ projectsDir, names, skipEmpty = false }) {
  const apps = [];
  const skipped = [];
  for (const name of names) {
    const files = await readAppFiles(path.join(projectsDir, name));
    if (skipEmpty && isUntouchedDefaultApp(files, name)) { skipped.push(name); continue; }
    let title = name;
    try { title = String(JSON.parse(files['layout.json']).name || name); } catch {}
    apps.push({ name, title, files });
  }
  const data = { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date().toISOString(), apps };
  Object.defineProperty(data, 'skipped', { value: skipped, enumerable: false }); // JSON 으로 내보낼 때는 빠진다
  return data;
}

// 앱 폴더 안 자리로 쓸 수 있는지: 위로 올라가거나(..) 절대 자리이거나 빼는 폴더면 안 됨
function cleanKey(key) {
  const k = String(key);
  if (!k || k.length > 400 || k.includes('\\') || k.startsWith('/') || k.includes('\0')) return null;
  const parts = k.split('/');
  if (parts.length > 12) return null;
  for (const p of parts) {
    if (p === '.' || p === '..' || !SEGMENT_RE.test(p)) return null;
    if (SKIP_DIRS.has(p)) return null;
  }
  return parts.join('/');
}

// 불러온 파일이 백업 파일 모양인지 보고, 쓸 수 있는 것만 골라 돌려준다 (틀리면 쉬운 말로 알림)
export function checkBackup(data) {
  if (!data || typeof data !== 'object' || data.format !== BACKUP_FORMAT) throw new Error('웹앱제작기 백업 파일이 아니에요. 📦 파일로 저장한 .json 파일을 골라 주세요.');
  if (!(Number(data.version) >= 1)) throw new Error('백업 파일의 판을 알 수 없어요');
  if (Number(data.version) > BACKUP_VERSION) throw new Error('더 새 판 제작기에서 만든 백업이에요. 제작기를 새 판으로 바꾼 뒤 불러와 주세요.');
  const apps = Array.isArray(data.apps) ? data.apps : [];
  if (!apps.length) throw new Error('백업 파일 안에 앱이 없어요');
  if (apps.length > MAX_APPS) throw new Error(`한 번에 불러올 수 있는 앱은 ${MAX_APPS}개까지예요`);
  let bytes = 0;
  let count = 0;
  return apps.map((app, i) => {
    if (!app || typeof app !== 'object' || !app.files || typeof app.files !== 'object') throw new Error(`${i + 1}번째 앱이 비어 있어요`);
    const files = {};
    for (const [key, v] of Object.entries(app.files)) {
      const k = cleanKey(key);
      if (!k) continue; // 앱 폴더 밖을 가리키는 것·빼는 폴더는 조용히 건너뜀
      let data;
      if (typeof v === 'string') data = v;
      else if (v && typeof v === 'object' && typeof v.base64 === 'string' && /^[A-Za-z0-9+/=\s]*$/.test(v.base64)) data = Buffer.from(v.base64, 'base64');
      else continue;
      bytes += typeof data === 'string' ? data.length : data.length;
      count += 1;
      if (count > MAX_FILES || bytes > MAX_BYTES) throw new Error('백업 파일이 너무 커요');
      files[k] = data;
    }
    let layout = null;
    try { layout = typeof files['layout.json'] === 'string' ? JSON.parse(files['layout.json']) : null; } catch {}
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) throw new Error(`${i + 1}번째 앱에 화면 배치(layout.json)가 없거나 깨져 있어요`);
    const title = String(app.title || layout.name || app.name || '').slice(0, 60);
    return { name: String(app.name || ''), title, files };
  });
}

// 백업 파일의 앱들을 새 앱으로 만든다 (있는 앱은 덮어쓰지 않고 이름 뒤에 숫자를 붙임)
// existingTitles: 지금 있는 앱들의 제목 — 같은 제목이 있으면 불러온 앱의 제목에도 숫자를 붙인다 (목록에서 가려 볼 수 있게)
// 여러 앱이 든 파일에 섞여 있는 손대지 않은 빈 기본 앱(예전 판이 함께 저장한 것)은 건너뛴다. 그런 앱만 든 파일은 그대로 불러온다.
export async function restoreApps({ projectsDir, data, existing = [], existingTitles = [] }) {
  const all = checkBackup(data);
  const filled = all.filter((app) => !isUntouchedDefaultApp(app.files, app.name));
  const apps = filled.length ? filled : all;
  const taken = [...existing];
  const takenTitles = [...existingTitles];
  const out = [];
  Object.defineProperty(out, 'skippedEmpty', { value: all.length - apps.length, enumerable: false });
  await fs.mkdir(projectsDir, { recursive: true });
  for (const app of apps) {
    const base = safeAppName(app.name) || safeAppName(app.title) || '불러온 앱';
    // 같은 제목의 앱이 이미 있으면 제목 뒤에 숫자 (앱 맨 위 제목 = layout.json 의 name)
    const title = uniqueTitle(app.title, takenTitles);
    if (title && title !== app.title) {
      try {
        const layout = JSON.parse(app.files['layout.json']);
        layout.name = title;
        app.files['layout.json'] = JSON.stringify(layout, null, 2);
        app.title = title;
      } catch {}
    }
    if (app.title) takenTitles.push(app.title);
    let name = uniqueAppName(base, taken);
    // 목록에는 없지만 폴더가 이미 있는 이름(이름 규칙에 안 맞아 목록에서 빠진 것 등)도 피한다
    while (await fs.stat(path.join(projectsDir, name)).then(() => true, () => false)) { taken.push(name); name = uniqueAppName(base, taken); }
    taken.push(name);
    // 다 쓴 뒤에 한 번에 옮긴다: 중간에 실패해도 반쯤 된 앱이 목록에 생기지 않게
    const tmp = path.join(projectsDir, `.restoring-${Date.now().toString(36)}-${out.length}`);
    await fs.rm(tmp, { recursive: true, force: true });
    try {
      for (const [key, content] of Object.entries(app.files)) {
        const file = path.join(tmp, ...key.split('/'));
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, content);
      }
      await fs.rename(tmp, path.join(projectsDir, name));
    } catch (e) {
      await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
      throw e;
    }
    out.push({ name, title: app.title || name, from: app.name || '' });
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
export function backupFileName(title, d = new Date()) {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const base = String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || '웹앱제작기';
  return `${base}-백업-${day}.json`;
}
