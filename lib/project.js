// 프로젝트 저장소: layout.json + 영역별 폴더(regions/<id>/...)
import fs from 'node:fs/promises';
import path from 'node:path';
import { flatten, find } from '../public/tree.js';
import { lineDelta } from './logger.js';
import { renameWithRetry } from './rename-retry.js';
import { normalizeSkills } from '../public/skills.js';
import { normalizeDevices } from '../public/screen-devices.js';
import { AGENTS_FILE, buildProjectAgentsMd, writeAgentFiles } from './agents-md.js';

export const FILES = {
  html: 'view.html',
  css: 'style.css',
  js: 'script.js',
  prompt: 'prompt.md',
};

// 이 폴더를 Claude Code · Codex · Gemini CLI 로 직접 고칠 때 읽는 규칙은 AGENTS.md (lib/agents-md.js 가 씀)

// 모든 영역이 함께 쓰는 파일 (가져온 앱은 전역 CSS/JS/CDN 을 여기에 둔다)
export const SHARED = {
  css: 'global.css',
  js: 'app.js',
  head: 'head.html',
};

export const ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
// 가운뎃점(·)도 받는다 — "세특 초안·바이트 점검기" 처럼 선생님이 흔히 쓰는 이름 (경로를 나누는 글자가 아님)
export const PROJECT_RE = /^[\p{L}\p{N}][\p{L}\p{N} ·_-]{0,59}$/u;

// mode: 'grid' = 그리드 칸에 배치하는 새 앱, 'flow' = 원래 문서 흐름을 유지하는 가져온 앱
const DEFAULT_LAYOUT = {
  name: '내 웹앱',
  appPrompt: '',
  mode: 'grid',
  lang: 'ko',
  grid: { cols: 12, rows: 12, gap: 8, fill: true, rowHeight: 60 },
  regions: [],
};

// 스킬 켜기를 프로젝트마다 차례로 하기 위한 줄 (enableSkills)
const SKILL_CHAINS = new Map();

export class Project {
  constructor(root) {
    this.root = root;
    this.regionsDir = path.join(root, 'regions');
    this.layoutPath = path.join(root, 'layout.json');
    this.onChange = null; // (event) => void — 변경 로그용 (서버가 연결)
  }

  emit(event) {
    try {
      this.onChange?.(event);
    } catch {}
  }

  async init(layout = {}) {
    await fs.mkdir(this.regionsDir, { recursive: true });
    await fs.mkdir(path.join(this.root, 'shared'), { recursive: true });
    if (!(await exists(this.layoutPath))) {
      await this.writeJson(this.layoutPath, { ...DEFAULT_LAYOUT, ...layout });
    }
    const globalCss = path.join(this.root, 'shared', SHARED.css);
    if (!(await exists(globalCss))) {
      await fs.writeFile(globalCss, '/* 모든 영역에 공통으로 적용되는 스타일 */\n', 'utf8');
    }
    for (const file of [SHARED.js, SHARED.head]) {
      const p = path.join(this.root, 'shared', file);
      if (!(await exists(p))) await fs.writeFile(p, '', 'utf8');
    }
    // 에이전트 규칙: 처음엔 기본만 쓰고, 서버가 열면 기능 지도·켜 둔 기능·결정 메모까지 넣어 다시 쓴다
    if (!(await exists(path.join(this.root, AGENTS_FILE)))) {
      await writeAgentFiles(this.root, buildProjectAgentsMd({ layout: await this.getLayout() })).catch(() => {});
    }
  }

  async getLayout() {
    const layout = JSON.parse(await fs.readFile(this.layoutPath, 'utf8'));
    return { ...DEFAULT_LAYOUT, ...layout, grid: { ...DEFAULT_LAYOUT.grid, ...layout.grid } };
  }

  // 레이아웃 저장. 새 영역은 폴더를 만들고, 빠진 영역은 .trash 로 옮긴다(삭제하지 않음).
  async saveLayout(layout) {
    const ids = new Set();
    for (const { region: r } of flatten(layout)) {
      if (!ID_RE.test(r.id)) throw new Error(`잘못된 영역 ID: ${r.id}`);
      if (ids.has(r.id)) throw new Error(`중복된 영역 ID: ${r.id}`);
      ids.add(r.id);
    }
    // 🧑‍🏫 선생님 화면 표시는 'teacher' 만 남긴다 (다른 값·빈 값은 지움 = 모두가 보는 화면)
    // 📱💻 쓰는 기기(devices)는 아는 기기만 정한 차례로, 비면 지운다 (= 정하지 않음, 모든 크기)
    for (const sc of [...(Array.isArray(layout?.screens) ? layout.screens : []), layout]) {
      if (sc && 'audience' in sc && sc.audience !== 'teacher' && sc !== layout) delete sc.audience;
      if (sc && 'devices' in sc) {
        const d = normalizeDevices(sc.devices);
        if (d.length) sc.devices = d; else delete sc.devices;
      }
    }
    let before = null;
    try {
      before = JSON.parse(await fs.readFile(this.layoutPath, 'utf8'));
    } catch {}
    for (const id of ids) await this.ensureRegion(id);
    for (const dir of await fs.readdir(this.regionsDir)) {
      if (!dir.startsWith('.') && !ids.has(dir)) await this.trashRegion(dir);
    }
    await this.writeJson(this.layoutPath, layout);
    const change = layoutChange(before, layout);
    if (change) this.emit({ kind: 'layout', ...change });
    return layout;
  }

  regionDir(id) {
    if (!ID_RE.test(id)) throw new Error(`잘못된 영역 ID: ${id}`);
    return path.join(this.regionsDir, id);
  }

  async ensureRegion(id) {
    const dir = this.regionDir(id);
    await fs.mkdir(dir, { recursive: true });
    for (const file of Object.values(FILES)) {
      const p = path.join(dir, file);
      if (!(await exists(p))) await fs.writeFile(p, '', 'utf8');
    }
  }

  async trashRegion(id) {
    const trash = path.join(this.root, '.trash');
    await fs.mkdir(trash, { recursive: true });
    const to = `${id}-${stamp()}`;
    await fs.rename(path.join(this.regionsDir, id), path.join(trash, to));
    this.emit({ kind: 'region-trash', region: id, to: `.trash/${to}` });
  }

  async renameRegion(oldId, newId) {
    if (!ID_RE.test(newId)) throw new Error(`잘못된 영역 ID: ${newId}`);
    const layout = await this.getLayout();
    if (find(layout, newId)) throw new Error(`이미 있는 ID: ${newId}`);
    const region = find(layout, oldId)?.region;
    if (!region) throw new Error(`없는 영역: ${oldId}`);
    await fs.rename(this.regionDir(oldId), this.regionDir(newId));
    // 스크립트/스타일 안의 data-region 참조도 같이 바꾼다
    for (const key of ['html', 'css', 'js']) {
      const p = path.join(this.regionDir(newId), FILES[key]);
      const src = await fs.readFile(p, 'utf8');
      await fs.writeFile(p, retarget(src, oldId, newId), 'utf8');
    }
    region.id = newId;
    for (const { region: r } of flatten(layout)) {
      if (r.jsRoots) r.jsRoots = r.jsRoots.map((x) => (x === oldId ? newId : x));
    }
    await this.writeJson(this.layoutPath, layout);
    this.emit({ kind: 'region-rename', from: oldId, to: newId });
    return layout;
  }

  async readRegion(id) {
    await this.ensureRegion(id);
    const out = {};
    for (const [key, file] of Object.entries(FILES)) {
      out[key] = await fs.readFile(path.join(this.regionDir(id), file), 'utf8');
    }
    return out;
  }

  // 덮어쓰기 전 이전 버전을 .history/<시각>/ 에 백업
  async writeRegion(id, files, { backup = true } = {}) {
    await this.ensureRegion(id);
    const dir = this.regionDir(id);
    const keys = Object.keys(files).filter((k) => FILES[k]);
    let histRel = null;
    if (backup && keys.some((k) => k !== 'prompt')) {
      const version = stamp();
      const histDir = path.join(dir, '.history', version);
      await fs.mkdir(histDir, { recursive: true });
      for (const k of keys) {
        await fs.copyFile(path.join(dir, FILES[k]), path.join(histDir, FILES[k]));
      }
      histRel = `regions/${id}/.history/${version}`;
    }
    for (const k of keys) {
      const p = path.join(dir, FILES[k]);
      const before = await fs.readFile(p, 'utf8').catch(() => '');
      await fs.writeFile(p, files[k], 'utf8');
      if (before !== files[k]) {
        this.emit({ kind: 'region-file', region: id, file: FILES[k], bytes: [before.length, files[k].length], lines: lineDelta(before, files[k]), backup: histRel });
      }
    }
  }

  // ── 동작 테스트 (tests.json): [{ name, steps: [{ action, selector, value }] }] ──
  async readTests() {
    try {
      const list = JSON.parse(await fs.readFile(path.join(this.root, 'tests.json'), 'utf8'));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  async writeTests(list) {
    await this.writeJson(path.join(this.root, 'tests.json'), list);
    this.emit({ kind: 'tests', count: list.length });
  }

  // ── 검토 대기 중인 AI 결과 (regions/<id>/.pending/) — 적용하기 전까지 실제 파일은 그대로 ──
  pendingDir(id) {
    return path.join(this.regionDir(id), '.pending');
  }

  async readPending(id) {
    try {
      const meta = JSON.parse(await fs.readFile(path.join(this.pendingDir(id), 'meta.json'), 'utf8'));
      const files = {};
      for (const key of ['html', 'css', 'js']) files[key] = await fs.readFile(path.join(this.pendingDir(id), FILES[key]), 'utf8');
      return { files, meta };
    } catch {
      return null;
    }
  }

  async writePending(id, files, meta) {
    const dir = this.pendingDir(id);
    await fs.mkdir(dir, { recursive: true });
    for (const key of ['html', 'css', 'js']) await fs.writeFile(path.join(dir, FILES[key]), files[key] ?? '', 'utf8');
    await this.writeJson(path.join(dir, 'meta.json'), { ...meta, createdAt: new Date().toISOString() });
  }

  async clearPending(id) {
    await fs.rm(this.pendingDir(id), { recursive: true, force: true });
  }

  // ── 프로젝트 전체 프롬프트: 마지막 요청, 마지막 계획, 요청 기록 ──
  async readProjectPrompt() {
    const read = async (f, fallback) => {
      try {
        return await fs.readFile(path.join(this.root, f), 'utf8');
      } catch {
        return fallback;
      }
    };
    let plan = null;
    try {
      plan = JSON.parse(await read('project-plan.json', 'null'));
    } catch {}
    return { request: await read('project-prompt.md', ''), plan, log: await read('project-prompt-log.md', '') };
  }

  async writeProjectPrompt({ request, plan }) {
    if (typeof request === 'string') await fs.writeFile(path.join(this.root, 'project-prompt.md'), request, 'utf8');
    if (plan !== undefined) await this.writeJson(path.join(this.root, 'project-plan.json'), plan);
  }

  async appendProjectLog(text) {
    await fs.appendFile(path.join(this.root, 'project-prompt-log.md'), `\n## ${new Date().toLocaleString('ko-KR')}\n\n${text.trim()}\n`, 'utf8');
  }

  // ── 레이아웃 백업 (프로젝트 계획으로 배치를 바꾸기 전) ──
  get layoutHistoryDir() {
    return path.join(this.root, '.history-layout');
  }

  async backupLayout() {
    await fs.mkdir(this.layoutHistoryDir, { recursive: true });
    await fs.copyFile(this.layoutPath, path.join(this.layoutHistoryDir, `layout-${stamp()}.json`));
  }

  async listLayoutBackups() {
    try {
      return (await fs.readdir(this.layoutHistoryDir)).filter((f) => f.endsWith('.json')).sort();
    } catch {
      return [];
    }
  }

  // 가장 최근 백업으로 되돌리고 그 백업은 지운다 (여러 번 누르면 더 이전으로)
  async restoreLayoutBackup() {
    const list = await this.listLayoutBackups();
    if (!list.length) throw new Error('되돌릴 레이아웃 백업이 없습니다');
    const file = path.join(this.layoutHistoryDir, list.at(-1));
    const layout = JSON.parse(await fs.readFile(file, 'utf8'));
    this.emit({ kind: 'layout-undo', backup: `.history-layout/${list.at(-1)}` });
    await this.saveLayout(layout);
    await fs.rm(file);
    return layout;
  }

  // 공통 파일을 덮어쓰기 전 shared/.history/<시각>/ 에 백업
  async backupShared(key) {
    const version = stamp();
    const dir = path.join(this.root, 'shared', '.history', version);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, SHARED[key]), await this.readShared(key), 'utf8');
    return `shared/.history/${version}`;
  }

  // 기능 설명 메모: { 블록해시: { name, desc } }
  async readFeatureNotes(id) {
    try {
      return JSON.parse(await fs.readFile(path.join(this.regionDir(id), 'features.json'), 'utf8'));
    } catch {
      return {};
    }
  }

  async writeFeatureNotes(id, notes) {
    await this.ensureRegion(id);
    await this.writeJson(path.join(this.regionDir(id), 'features.json'), notes);
  }

  async listHistory(id) {
    const histDir = path.join(this.regionDir(id), '.history');
    if (!(await exists(histDir))) return [];
    return (await fs.readdir(histDir)).sort().reverse();
  }

  async restoreHistory(id, version) {
    if (!/^[\d-]+$/.test(version)) throw new Error('잘못된 버전');
    const histDir = path.join(this.regionDir(id), '.history', version);
    const files = {};
    for (const [key, file] of Object.entries(FILES)) {
      const p = path.join(histDir, file);
      if (await exists(p)) files[key] = await fs.readFile(p, 'utf8');
    }
    this.emit({ kind: 'region-restore', region: id, version });
    await this.writeRegion(id, files);
  }

  async readShared(key = 'css') {
    if (!SHARED[key]) throw new Error(`없는 공통 파일: ${key}`);
    try {
      return await fs.readFile(path.join(this.root, 'shared', SHARED[key]), 'utf8');
    } catch {
      return '';
    }
  }

  // 공통 파일 저장. 내용이 바뀌면 이전 내용을 백업하고 변경을 기록한다
  async writeShared(key, text) {
    if (!SHARED[key]) throw new Error(`없는 공통 파일: ${key}`);
    const before = await this.readShared(key);
    if (before === text) return;
    const backup = before ? await this.backupShared(key) : null;
    await fs.writeFile(path.join(this.root, 'shared', SHARED[key]), text, 'utf8');
    this.emit({ kind: 'shared-file', file: `shared/${SHARED[key]}`, bytes: [before.length, text.length], lines: lineDelta(before, text), backup });
  }

  // 영역의 최근 요청들 (prompt-log.md 의 "## 시각" 단위): [{ when, text }] 오래된 것 → 최근
  async recentRequests(id, n) {
    let log = '';
    try {
      log = await fs.readFile(path.join(this.regionDir(id), 'prompt-log.md'), 'utf8');
    } catch {}
    return log
      .split(/^## /m)
      .slice(1)
      .map((chunk) => {
        const nl = chunk.indexOf('\n');
        return { when: chunk.slice(0, nl).trim(), text: chunk.slice(nl + 1).trim() };
      })
      .filter((e) => e.text)
      .slice(-n);
  }

  // 결정 메모: 사용자가 정한, 앱 전체에서 늘 지킬 규칙 (모든 AI 작업에 함께 보낸다)
  // 이 앱에 켠 스킬 (public/skills.js). 파일이 없으면 기본값(인쇄 스타일만 켬)
  async readSkills() {
    try {
      return normalizeSkills(JSON.parse(await fs.readFile(path.join(this.root, 'skills.json'), 'utf8')));
    } catch {
      return normalizeSkills(null);
    }
  }

  async writeSkills(skills) {
    const next = normalizeSkills(skills);
    await this.writeJson(path.join(this.root, 'skills.json'), next);
    this.emit({ kind: 'skills', enabled: next.enabled });
    return next;
  }

  // 스킬을 켜기만 한다 (이미 켜져 있으면 그대로).
  // 여러 칸을 한꺼번에 만들 때 "읽고 → 더해서 → 쓰기" 가 겹치면 먼저 켠 스킬이 사라지므로 프로젝트마다 한 줄로 세운다
  enableSkills(ids) {
    const key = path.join(this.root, 'skills.json');
    const run = (SKILL_CHAINS.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
      const now = await this.readSkills();
      const add = [...new Set(ids || [])].filter((id) => !now.enabled.includes(id));
      return add.length ? this.writeSkills({ ...now, enabled: [...now.enabled, ...add] }) : now;
    });
    SKILL_CHAINS.set(key, run);
    run.catch(() => {}).finally(() => { if (SKILL_CHAINS.get(key) === run) SKILL_CHAINS.delete(key); });
    return run;
  }

  // 이 프로젝트에서 제작기 AI 가 고친 모듈 코드: module-overrides/<id>.js · <id>.css (없으면 원래 모듈을 씀)
  moduleOverrideDir() {
    return path.join(this.root, 'module-overrides');
  }

  async readModuleOverrides() {
    const out = {};
    let names = [];
    try { names = await fs.readdir(this.moduleOverrideDir()); } catch { return out; }
    for (const n of names) {
      const m = n.match(/^([a-zA-Z]{2,20})\.(js|css)$/);
      if (!m) continue;
      const text = await fs.readFile(path.join(this.moduleOverrideDir(), n), 'utf8').catch(() => '');
      if (text.trim()) (out[m[1]] ||= {})[m[2]] = text;
    }
    return out;
  }

  async writeModuleOverride(id, { js, css }, note = '') {
    if (!/^[a-zA-Z]{2,20}$/.test(id)) throw new Error('모듈 이름이 올바르지 않습니다');
    const dir = this.moduleOverrideDir();
    await fs.mkdir(path.join(dir, '.history'), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const before = (await this.readModuleOverrides())[id] || {};
    if (before.js || before.css) await this.writeJson(path.join(dir, '.history', `${stamp}-${id}.json`), before);
    if (typeof js === 'string') await fs.writeFile(path.join(dir, `${id}.js`), js, 'utf8');
    if (typeof css === 'string') await fs.writeFile(path.join(dir, `${id}.css`), css, 'utf8');
    this.emit({ kind: 'module-override', module: id, note: String(note).slice(0, 200), bytes: [String(before.js || '').length, String(js || '').length] });
  }

  async clearModuleOverride(id) {
    if (!/^[a-zA-Z]{2,20}$/.test(id)) throw new Error('모듈 이름이 올바르지 않습니다');
    const cur = (await this.readModuleOverrides())[id];
    if (cur) await this.writeModuleOverride(id, {}, '원래대로 되돌리기 전 백업').catch(() => {});
    for (const ext of ['js', 'css']) await fs.rm(path.join(this.moduleOverrideDir(), `${id}.${ext}`), { force: true });
    this.emit({ kind: 'module-override-cleared', module: id });
    return Boolean(cur);
  }

  // 점검용 예시 자료 (seed.json): 직접 조작 점검이 빈 앱 대신 이 자료를 브라우저 저장소에 넣고 시작한다.
  // { "localStorage": { "저장 키": 값 }, "savedAt": "..." } — 없으면 null (그때는 앱의 "예시 자료" 버튼을 찾아 누른다)
  async readSeed() {
    try {
      const j = JSON.parse(await fs.readFile(path.join(this.root, 'seed.json'), 'utf8'));
      return j && typeof j === 'object' && j.localStorage && typeof j.localStorage === 'object' ? j : null;
    } catch {
      return null;
    }
  }

  async writeSeed(seed) {
    const file = path.join(this.root, 'seed.json');
    const map = seed && typeof seed === 'object' ? (seed.localStorage && typeof seed.localStorage === 'object' ? seed.localStorage : seed) : null;
    const clean = {};
    if (map && !Array.isArray(map)) {
      for (const [k, v] of Object.entries(map)) {
        if (!k || /^(__ide|ide-)/.test(k) || k.length > 200) continue; // 웹앱제작기 자신의 설정·기록은 빼기
        clean[k] = typeof v === 'string' ? v : JSON.stringify(v);
      }
    }
    if (!Object.keys(clean).length) {
      await fs.rm(file, { force: true });
      return null;
    }
    const size = Object.entries(clean).reduce((n, [k, v]) => n + k.length + v.length, 0);
    if (size > 5 * 1024 * 1024) throw new Error('예시 자료가 너무 큽니다 (5MB 넘음)');
    const next = { localStorage: clean, savedAt: new Date().toISOString() };
    await this.writeJson(file, next);
    return next;
  }

  // 내보낸 앱을 실제로 쓰다가 난 오류 (선생님이 오류 기록 파일을 가져온 것). fixedAt 뒤에 다시 난 것만 "열린" 오류
  async readFieldErrors() {
    try {
      const list = JSON.parse(await fs.readFile(path.join(this.root, 'field-errors.json'), 'utf8'));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  async writeFieldErrors(list) {
    await this.writeJson(path.join(this.root, 'field-errors.json'), list.slice(0, 200));
    return list;
  }

  async activeFieldErrors() {
    return (await this.readFieldErrors()).filter((e) => !e.fixedAt || (e.last && e.last > e.fixedAt));
  }

  // 오류 기록 파일 (webapp-error-report) 또는 백업 파일 (webapp-backup) 을 합친다
  async importFieldErrors(data) {
    let incoming = [];
    if (Array.isArray(data)) incoming = data;
    else if (data?.kind === 'webapp-error-report' && Array.isArray(data.errors)) incoming = data.errors;
    else if (data?.kind === 'webapp-backup' && data.localStorage) {
      for (const [k, v] of Object.entries(data.localStorage)) {
        if (!k.startsWith('__ideErrors:')) continue;
        try { incoming.push(...JSON.parse(v)); } catch {}
      }
    } else throw new Error('오류 기록 파일이 아닙니다 (앱에서 Ctrl+Shift+E 로 받은 파일이나 💾 백업 파일을 고르세요)');
    const list = await this.readFieldErrors();
    let added = 0;
    for (const raw of incoming) {
      if (!raw || typeof raw.message !== 'string') continue;
      const e = {
        region: typeof raw.region === 'string' && ID_RE.test(raw.region) ? raw.region : null,
        message: raw.message.slice(0, 300),
        stack: String(raw.stack || '').slice(0, 800),
        count: Math.max(1, Number(raw.count) || 1),
        first: String(raw.first || raw.last || new Date().toISOString()),
        last: String(raw.last || raw.first || new Date().toISOString()),
        screen: String(raw.screen || '').slice(0, 40),
        recent: Array.isArray(raw.recent) ? raw.recent.map((x) => String(x).slice(0, 80)).slice(-5) : [],
      };
      const hit = list.find((x) => x.region === e.region && x.message === e.message);
      if (!hit) { list.push(e); added++; continue; }
      if (e.last > hit.last) Object.assign(hit, { last: e.last, recent: e.recent, screen: e.screen || hit.screen });
      if (e.first < hit.first) hit.first = e.first;
      hit.count = Math.max(hit.count || 1, e.count); // 같은 브라우저의 기록을 다시 가져와도 두 번 세지 않는다
    }
    list.sort((a, b) => (a.last < b.last ? 1 : -1));
    await this.writeFieldErrors(list);
    this.emit({ kind: 'field-errors', added, total: list.length });
    return { added, total: list.length };
  }

  // 영역을 고친 뒤: 그 영역의 열린 오류를 "고침"으로 표시 (다시 나면 다시 열린다)
  async markFieldErrorsFixed(regionId) {
    const list = await this.readFieldErrors();
    const now = new Date().toISOString();
    let n = 0;
    for (const e of list) if (e.region === regionId && (!e.fixedAt || e.last > e.fixedAt)) { e.fixedAt = now; n++; }
    if (n) await this.writeFieldErrors(list);
    return n;
  }

  async readDecisions() {
    try {
      return await fs.readFile(path.join(this.root, 'decisions.md'), 'utf8');
    } catch {
      return '';
    }
  }

  async writeDecisions(text) {
    const before = await this.readDecisions();
    await fs.writeFile(path.join(this.root, 'decisions.md'), text, 'utf8');
    this.emit({ kind: 'decisions', lines: lineDelta(before, text) });
  }

  async appendLog(id, prompt) {
    const line = `\n## ${new Date().toLocaleString('ko-KR')}\n\n${prompt.trim()}\n`;
    await fs.appendFile(path.join(this.regionDir(id), 'prompt-log.md'), line, 'utf8');
  }

  async writeJson(p, data) {
    const tmp = `${p}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    // Windows 에서 누가 그 파일을 읽는 중이면 잠깐 막히므로 몇 번 다시 (lib/rename-retry.js) · 끝내 안 되면 임시 파일은 치운다
    try { await renameWithRetry(tmp, p); } catch (err) { await fs.rm(tmp, { force: true }).catch(() => {}); throw err; }
  }
}

// 레이아웃 변경 요약: 추가·삭제·이동한 영역, 그리드·모드 변경 (변경 없으면 null)
function layoutChange(before, after) {
  const pos = (l) => new Map(flatten(l || { regions: [] }).map(({ region: r }) => [r.id, `${r.x},${r.y},${r.w},${r.h}`]));
  const a = pos(before);
  const b = pos(after);
  const added = [...b.keys()].filter((id) => !a.has(id));
  const removed = [...a.keys()].filter((id) => !b.has(id));
  const moved = [...b.keys()].filter((id) => a.has(id) && a.get(id) !== b.get(id)).map((id) => `${id}: ${a.get(id)} → ${b.get(id)}`);
  const grid = JSON.stringify(before?.grid) !== JSON.stringify(after.grid) ? { from: before?.grid, to: after.grid } : undefined;
  const mode = before?.mode !== after.mode ? `${before?.mode ?? '-'} → ${after.mode}` : undefined;
  const other = ['name', 'appPrompt'].filter((k) => before && before[k] !== after[k]);
  // 화면 쪽: 더한·뺀 화면, 바뀐 화면 이름·보는 사람·쓰는 기기. 칸은 그대로여도 알려야
  // 요청서의 화면 목록과 앱 폴더의 AGENTS.md 가 따라간다 (예전에는 화면 이름·기기만 바꾸면 아무도 몰랐다)
  const scr = (l) => {
    const m = new Map((Array.isArray(l?.screens) ? l.screens : []).map((s) => [String(s?.id || ''), `${s?.title || ''}|${s?.audience || ''}|${(Array.isArray(s?.devices) ? s.devices : []).join(',')}`]));
    m.set('', `|${l?.audience || ''}|${(Array.isArray(l?.devices) ? l.devices : []).join(',')}`); // 한 화면 앱은 앱에 적어 둔 것
    return m;
  };
  const sa = scr(before);
  const sb = scr(after);
  const screens = before ? {
    added: [...sb.keys()].filter((id) => !sa.has(id)),
    removed: [...sa.keys()].filter((id) => !sb.has(id)),
    changed: [...sb.keys()].filter((id) => sa.has(id) && sa.get(id) !== sb.get(id)).map((id) => id || '(앱)'),
  } : null;
  const screensChanged = Boolean(screens && (screens.added.length || screens.removed.length || screens.changed.length));
  if (!added.length && !removed.length && !moved.length && !grid && !mode && !other.length && !screensChanged) return null;
  return { added, removed, moved, grid, mode, changed: other.length ? other : undefined, screens: screensChanged ? screens : undefined };
}

// 코드 안의 영역 참조(data-region="<id>", app.regions['<id>'])만 새 ID 로.
// id="<id>" 같은 일반 요소 id 는 영역 이름과 같아도 건드리지 않는다
export function retarget(src, oldId, newId) {
  const q = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return src
    .replace(new RegExp(`(data-region\\s*=\\s*\\\\?["'])${q}(\\\\?["'])`, 'g'), `$1${newId}$2`)
    .replace(new RegExp(`(regions\\s*\\[\\s*["'])${q}(["']\\s*\\])`, 'g'), `$1${newId}$2`);
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function stamp() {
  const d = new Date();
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds(), 3)}`;
}
