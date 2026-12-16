// 🆕 설치한 제작기의 새 판(업데이트) 받기 — 윈도우 설치판 전용 (installer/)
//
// 어떻게 도나
// - 설치 파일을 만들 때 installer/build.sh 가 build-info.json 에 판 이름(tag)·갈래(training 연수용 / dist 배포용)·커밋을 적는다.
//   이 파일이 없거나 갈래가 비어 있으면(저장소에서 바로 켠 제작기, 갈래 없이 직접 만든 설치 파일) 새 판을 찾지 않는다.
// - 새 판 안내는 내려받기 페이지(GitHub Pages)의 release.json 하나에서 읽는다 (installer/make-page.mjs 가 만듦).
//   갈래마다 자기 칸만 본다 → 연수용은 연수용 새 판으로만, 배포용은 배포용 새 판으로만 바뀐다 (서로 넘나들지 않음).
// - 받은 설치 파일은 release.json 의 sha256(검사값)과 같아야만 쓴다. 배포용은 잠근 파일(dist.locked)을 받아
//   내려받기 페이지에서 쓰는 암호로 푼다 (잠근 모양은 installer/page/unlock.js 와 같음). 암호는 settings.json 에만 둔다.
// - 다 받으면 update/ready.txt 에 설치 파일 이름을 적는다. "웹앱제작기 실행.vbs" 는 켤 때 이것을 보면
//   그 설치 파일을 /update 로 돌려(작은 진행 창이 떴다가 저절로 닫힘) 새 판으로 바꾼 뒤 제작기를 켠다.
//   "지금 바꾸기"는 실행 스크립트를 /update /noopen 으로 띄우고 제작기를 끈다 — 설치 파일이 node.exe 를
//   바꿔야 해서 제작기가 켜져 있는 동안에는 바꿀 수 없다. 열려 있던 화면은 새 판이 켜지면 저절로 다시 읽는다.
// - 만든 앱·설정·기록은 문서\웹앱제작기 에 있어서 새 판으로 바꿔도 그대로다.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const pbkdf2 = promisify(crypto.pbkdf2);

export const UPDATE_PAGE = 'https://aks-sci-lab.github.io/webapp-ide/';
export const MANIFEST_URL = `${UPDATE_PAGE}release.json`;
// 연수용 설치 파일을 받을 수 있는 곳 (내려받기 페이지와 같은 곳이거나 이 저장소의 GitHub 릴리스)
export const RELEASE_DOWNLOAD = 'https://github.com/aks-sci-lab/webapp-ide/releases/download/';
export const CHANNELS = { training: '연수용', dist: '배포용' };
export const TAG_RE = /^v(\d+)\.(\d+)\.(\d+)-(\d{8})-(\d{4})$/;
// 받아 둔 설치 파일 이름 (실행 스크립트가 ready.txt 에서 읽는 이름이라 영어·숫자만)
export const EXE_RE = /^WebappIDE-(training|dist)-v\d+\.\d+\.\d+-\d{8}-\d{4}\.exe$/;
export const READY_FILE = 'ready.txt';
export const STATE_FILE = 'state.json';
export const FIRST_CHECK_MS = 5 * 1000; // 켜고 조금 뒤 (켜는 동안 느려지지 않게)
export const CHECK_EVERY_MS = 6 * 3600 * 1000; // 켜 둔 동안 6시간마다
const MIN_SIZE = 1024 * 1024;
const MAX_SIZE = 400 * 1024 * 1024;
const MANIFEST_TIMEOUT_MS = 15 * 1000;
const STALL_MS = 60 * 1000; // 1분 동안 한 조각도 안 오면 끊긴 것으로 본다
const UA = 'webapp-ide-updater';

// 사람에게 그대로 보여 줄 수 있는 글로 된 오류
const plainErr = (message, extra = {}) => Object.assign(new Error(message), { plain: true }, extra);

export function parseTag(tag) {
  const m = TAG_RE.exec(String(tag || ''));
  return m ? m.slice(1).map(Number) : null;
}

// a 가 b 보다 새 판이면 1, 같으면 0, 옛 판이면 -1 (모양이 틀린 판 이름은 가장 옛 판으로 본다)
export function compareTags(a, b) {
  const x = parseTag(a);
  const y = parseTag(b);
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

// 'v0.1.0-20261216-0930' → '12월 16일 판' (withTime 이면 '12월 16일 9:30 판')
export function tagLabel(tag, { withTime = false } = {}) {
  const m = TAG_RE.exec(String(tag || ''));
  if (!m) return tag ? String(tag) : '알 수 없는 판';
  const d = m[4];
  const t = m[5];
  return `${Number(d.slice(4, 6))}월 ${Number(d.slice(6, 8))}일${withTime ? ` ${Number(t.slice(0, 2))}:${t.slice(2)}` : ''} 판`;
}

// 같은 날 두 판이면 시각까지 붙여 구별한다
export function tagLabels(current, next) {
  const sameDay = parseTag(current)?.[3] === parseTag(next)?.[3];
  return { current: tagLabel(current, { withTime: sameDay }), next: tagLabel(next, { withTime: sameDay }) };
}

const HEX = (n) => new RegExp(`^[0-9a-f]{${n}}$`);
const cleanCommit = (c) => (/^[0-9a-f]{7,40}$/i.test(String(c || '')) ? String(c).toLowerCase() : '');

// installer/build.sh 가 설치 폴더에 적은 이 판의 정보. 없거나 망가졌으면 null
export async function readBuildInfo(file) {
  let j;
  try {
    j = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object') return null;
  return {
    tag: TAG_RE.test(String(j.tag || '')) ? j.tag : '',
    channel: Object.hasOwn(CHANNELS, j.channel) ? j.channel : '',
    commit: cleanCommit(j.commit),
    commitDate: Number.isFinite(Date.parse(j.commitDate)) ? String(j.commitDate) : '',
  };
}

const sameOrigin = (a, b) => {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
};
// 커밋 제목 → 화면에 보일 "바뀐 것" 한 줄 (끝의 PR 번호는 뺀다)
const noteTitle = (s) => String(s || '').replace(/\s*\(#\d+\)\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 160);

// release.json 에서 이 판의 갈래 칸만 보고, 더 새 판이면 받을 정보를 준다. 아니면 null.
// 검사값(sha256)·크기·받을 곳이 맞지 않는 안내는 쓰지 않는다.
export function pickUpdate(build, manifest, manifestUrl = MANIFEST_URL) {
  if (!build?.channel || !build.tag || !manifest || typeof manifest !== 'object') return null;
  const e = manifest[build.channel];
  if (!e || typeof e !== 'object') return null;
  const tag = String(e.tag || manifest.version || '');
  if (!TAG_RE.test(tag) || compareTags(tag, build.tag) <= 0) return null;
  const commit = cleanCommit(e.commit);
  // 같은 코드를 다시 만든 판은 새 판이 아니다
  if (commit && build.commit && (commit.startsWith(build.commit) || build.commit.startsWith(commit))) return null;
  const sha256 = String(e.sha256 || '').toLowerCase();
  const size = Number(e.size);
  if (!HEX(64).test(sha256) || !(size >= MIN_SIZE && size <= MAX_SIZE)) return null;
  let url = '';
  try {
    url = build.channel === 'dist' ? new URL(String(e.file || ''), manifestUrl).href : new URL(String(e.url || '')).href;
  } catch {
    return null;
  }
  const fromPage = sameOrigin(url, manifestUrl);
  if (build.channel === 'dist' ? !fromPage : !(fromPage || url.startsWith(RELEASE_DOWNLOAD))) return null;
  const since = Date.parse(build.commitDate) || 0;
  const notes = (Array.isArray(e.notes) ? e.notes : [])
    .filter((n) => n && typeof n.title === 'string' && (!since || (Date.parse(n.date) || 0) > since))
    .map((n) => noteTitle(n.title))
    .filter(Boolean)
    .slice(0, 8);
  return {
    channel: build.channel,
    tag,
    url,
    size,
    sha256,
    commit,
    locked: build.channel === 'dist',
    lockedSize: Number(e.lockedSize) || 0,
    notes,
    file: `WebappIDE-${build.channel}-${tag}.exe`,
  };
}

// 배포용 잠근 파일 풀기 (installer/page/unlock.js 의 lock() 과 같은 모양 — 브라우저 없이 node:crypto 로)
// 모양: "WIDE1"(5) + 반복 횟수(4, big-endian) + salt(16) + iv(12) + 암호문(AES-256-GCM, 끝 16바이트가 검사값)
const MAGIC = Buffer.from('WIDE1');
const HEAD = MAGIC.length + 4 + 16 + 12;
export async function unlockDist(bytes, password) {
  const u8 = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength ?? bytes.length);
  if (u8.length < HEAD + 16 || !u8.subarray(0, MAGIC.length).equals(MAGIC)) throw plainErr('잠긴 설치 파일 모양이 아니에요.');
  const iterations = u8.readUInt32BE(MAGIC.length);
  if (iterations < 1 || iterations > 5_000_000) throw plainErr('잠긴 설치 파일 모양이 아니에요.');
  const salt = u8.subarray(MAGIC.length + 4, MAGIC.length + 20);
  const iv = u8.subarray(MAGIC.length + 20, HEAD);
  const key = await pbkdf2(Buffer.from(String(password).normalize('NFC')), salt, iterations, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(u8.subarray(u8.length - 16));
  try {
    return Buffer.concat([decipher.update(u8.subarray(HEAD, u8.length - 16)), decipher.final()]);
  } catch {
    throw plainErr('암호가 맞지 않아요.', { code: 'wrong-password' });
  }
}

// 오류를 화면에 보일 쉬운 글로
export function plainUpdateError(err) {
  if (err?.plain) return err.message;
  const what = `${err?.name || ''} ${err?.message || ''} ${err?.code || ''} ${err?.cause?.code || ''} ${err?.cause?.message || ''}`;
  if (/ENOSPC/i.test(what)) return '컴퓨터 저장 공간이 모자라 새 판을 받지 못했어요. 필요 없는 파일을 지운 뒤 다시 해 보세요.';
  if (/EACCES|EPERM|EBUSY/i.test(what)) return '새 판을 저장할 수 없었어요. 제작기를 끄고 다시 켠 뒤 해 보세요.';
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|UND_ERR|fetch failed|network|socket|timeout|abort|끊/i.test(what)) {
    return '인터넷에 닿지 않아 새 판을 확인하지 못했어요. 인터넷이 되는지 본 뒤 다시 해 보세요.';
  }
  return `새 판을 받지 못했어요 (${String(err?.message || err).slice(0, 120)})`;
}

// 받기: 조각이 올 때마다 onData. 1분 동안 아무것도 안 오면 끊는다 (도중에 그만두면 연결도 닫는다)
async function fetchStream(fetchFn, url, onData) {
  const ctrl = new AbortController();
  const stalled = plainErr('새 판을 받다가 인터넷이 끊겼어요. 잠시 뒤 다시 해 보세요.');
  let timer = null;
  const kick = () => {
    clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(stalled), STALL_MS);
  };
  kick();
  try {
    const res = await fetchFn(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA } });
    if (!res.ok || !res.body) throw plainErr(`새 판 파일을 받지 못했어요 (${res.status}). 잠시 뒤 다시 해 보세요.`);
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      kick();
      await onData(value, total);
    }
  } catch (e) {
    const stalledNow = ctrl.signal.aborted && ctrl.signal.reason === stalled;
    ctrl.abort();
    throw stalledNow ? stalled : e;
  } finally {
    clearTimeout(timer);
  }
}

export class Updater {
  // infoFile: build-info.json · dir: 받은 설치 파일을 두는 폴더(설치 폴더\update) · launcher: "웹앱제작기 실행.vbs"
  // runLauncher(args): 실행 스크립트를 띄움 · quit(): 제작기를 끔 · busyReason(): 지금 바꾸면 안 되는 까닭(없으면 '')
  constructor({
    infoFile, dir, manifestUrl = MANIFEST_URL, fetch: fetchFn = globalThis.fetch, platform = process.platform,
    launcher = '', runLauncher = () => {}, quit = () => {}, busyReason = () => '',
    getSettings = async () => ({}), saveSettings = async () => {}, log = () => {},
    firstCheckMs = FIRST_CHECK_MS, everyMs = CHECK_EVERY_MS, quitDelayMs = 600,
  } = {}) {
    Object.assign(this, { infoFile, dir, manifestUrl, fetchFn, platform, launcher, runLauncher, quit, busyReason, getSettings, saveSettings, log, firstCheckMs, everyMs, quitDelayMs });
    this.build = null;
    this.phase = 'off'; // off | idle | downloading | ready(다음에 켤 때 바뀜) | failed(바꾸려 했는데 그대로) | applying
    this.checking = null; // 새 판 안내를 읽는 중이면 그 약속
    this.downloading = null; // 받는 중이면 그 약속
    this.latest = null; // pickUpdate 결과 (더 새 판이 없으면 null)
    this.pending = null; // 받아 둔 설치 파일 { tag, file, sha256, size, notes }
    this.progress = null;
    this.error = '';
    this.needPassword = false;
    this.checkedAt = '';
    this.lockedCache = null; // 배포용: 암호가 틀렸을 때 다시 받지 않게 잠근 파일을 잠시 들고 있음
    this.timers = [];
  }

  get enabled() {
    return Boolean(this.build?.channel && this.build?.tag);
  }

  file(name) {
    return path.join(this.dir, name);
  }

  async readState() {
    try {
      const s = JSON.parse(await fs.readFile(this.file(STATE_FILE), 'utf8'));
      if (!TAG_RE.test(s?.tag || '') || !EXE_RE.test(s?.file || '') || !HEX(64).test(s?.sha256 || '')) return null;
      return { tag: s.tag, file: s.file, sha256: s.sha256, size: Number(s.size) || 0, notes: Array.isArray(s.notes) ? s.notes.map(noteTitle).filter(Boolean).slice(0, 8) : [] };
    } catch {
      return null;
    }
  }

  async readyName() {
    try {
      return (await fs.readFile(this.file(READY_FILE), 'utf8')).split(/\r?\n/)[0].trim();
    } catch {
      return '';
    }
  }

  async markReady(file) {
    // 실행 스크립트(VBScript)가 읽기 쉽게 영어 이름 한 줄 + 줄바꿈
    await fs.writeFile(this.file(READY_FILE), `${file}\r\n`, 'utf8');
  }

  // 받아 둔 설치 파일·받다 만 조각을 지운다. keep 을 주면 그 파일과 상태·ready.txt 는 남긴다
  async clearDownloads({ keep = '' } = {}) {
    const names = await fs.readdir(this.dir).catch(() => []);
    for (const n of names) {
      if (n === keep) continue;
      if (EXE_RE.test(n) || n.endsWith('.part') || (!keep && (n === READY_FILE || n === STATE_FILE))) await fs.rm(this.file(n), { force: true }).catch(() => {});
    }
  }

  // 켤 때 한 번: 이 판의 정보를 읽고, 받아 둔 것이 이미 깔렸으면 치우고, 바꾸려다 그대로인 것은 알린다
  async init() {
    this.build = await readBuildInfo(this.infoFile);
    if (!this.enabled) {
      this.phase = 'off';
      return this;
    }
    this.phase = 'idle';
    await fs.mkdir(this.dir, { recursive: true }).catch(() => {});
    for (const n of await fs.readdir(this.dir).catch(() => [])) {
      if (n.endsWith('.part')) await fs.rm(this.file(n), { force: true }).catch(() => {}); // 받다 만 조각
    }
    const st = await this.readState();
    const size = st ? await fs.stat(this.file(st.file)).then((x) => x.size, () => -1) : -1;
    if (st && compareTags(st.tag, this.build.tag) > 0 && size === st.size) {
      this.pending = st;
      // ready.txt 가 남아 있으면 다음에 켤 때 바뀔 차례, 없으면 실행 스크립트가 바꾸려 했는데 그대로인 것 (설치 창을 닫았거나 실패)
      const ready = await this.readyName();
      this.phase = ready === st.file ? 'ready' : 'failed';
      if (ready && ready !== st.file) await fs.rm(this.file(READY_FILE), { force: true }).catch(() => {});
      await this.clearDownloads({ keep: st.file });
      if (this.phase === 'failed') this.log('update-not-applied', { tag: st.tag, current: this.build.tag });
    } else {
      if (st && compareTags(st.tag, this.build.tag) <= 0) this.log('update-applied', { tag: this.build.tag });
      await this.clearDownloads(); // 이미 새 판으로 바뀌었거나 받아 둔 파일이 망가졌다
    }
    return this;
  }

  async writeState(st) {
    await fs.writeFile(this.file(STATE_FILE), JSON.stringify({ ...st, at: new Date().toISOString() }, null, 2), 'utf8');
  }

  async autoOn() {
    const s = await this.getSettings().catch(() => ({}));
    return s.autoUpdate !== false;
  }

  // 지금 바꿀 수 없으면 그 까닭 (쉬운 글), 바꿀 수 있으면 ''
  async applyBlock({ local = true } = {}) {
    if (!this.enabled) return '이 제작기는 새 판을 저절로 받지 않는 판이에요.';
    if (!this.pending || !['ready', 'failed'].includes(this.phase)) return '받아 둔 새 판이 없어요.';
    if (this.platform !== 'win32' || !this.launcher || !existsSync(this.launcher)) return '윈도우에 설치한 제작기에서만 바꿀 수 있어요.';
    if (!local) return '제작기를 켠 컴퓨터에서 눌러 주세요.';
    return String((await this.busyReason()) || '');
  }

  async status({ local = true } = {}) {
    const base = {
      enabled: this.enabled,
      page: UPDATE_PAGE,
      channel: this.build?.channel || '',
      channelName: CHANNELS[this.build?.channel] || '',
      current: this.build?.tag || '',
      currentLabel: this.build?.tag ? tagLabel(this.build.tag) : '',
    };
    if (!this.enabled) return { ...base, phase: 'off' };
    // 받아 둔 판이 있으면 그것(바꿀 판), 아니면 찾은 새 판
    const next = ['ready', 'failed', 'applying'].includes(this.phase) ? this.pending : (this.latest || null);
    const labels = next ? tagLabels(this.build.tag, next.tag) : null;
    const why = await this.applyBlock({ local });
    return {
      ...base,
      currentLabel: labels?.current || base.currentLabel,
      phase: this.phase,
      checking: Boolean(this.checking),
      checkedAt: this.checkedAt,
      next: next ? { tag: next.tag, label: labels.next, notes: next.notes || [], size: next.size, locked: this.build.channel === 'dist', ready: next === this.pending } : null,
      progress: this.phase === 'downloading' ? this.progress : null,
      error: this.error,
      needPassword: this.needPassword,
      autoUpdate: await this.autoOn(),
      canApply: !why,
      why: ['ready', 'failed'].includes(this.phase) ? why : '',
      local,
    };
  }

  // 내려받기 페이지의 release.json 을 읽어 이 갈래의 더 새 판을 찾는다 (한 번에 하나만)
  check() {
    if (!this.enabled) return Promise.resolve(null);
    if (this.checking) return this.checking;
    this.checking = (async () => {
      try {
        const res = await this.fetchFn(this.manifestUrl, { signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS), headers: { 'User-Agent': UA, 'Cache-Control': 'no-cache' } });
        if (!res.ok) throw plainErr(res.status === 404 ? '내려받기 페이지에 아직 새 판 안내가 없어요.' : `내려받기 페이지가 답하지 않아요 (${res.status}). 잠시 뒤 다시 해 보세요.`);
        const manifest = await res.json().catch(() => {
          throw plainErr('새 판 안내를 읽지 못했어요. 잠시 뒤 다시 해 보세요.');
        });
        this.latest = pickUpdate(this.build, manifest, this.manifestUrl);
        this.checkedAt = new Date().toISOString();
        if (this.phase !== 'downloading') this.error = '';
        return this.latest;
      } catch (e) {
        this.error = plainUpdateError(e);
        this.log('update-check-error', { error: String(e?.message || e).slice(0, 200) });
        return null;
      } finally {
        this.checking = null;
      }
    })();
    return this.checking;
  }

  // 새 판 받기. 다 받으면 검사값을 확인하고 ready.txt 를 적는다 (다음에 켤 때 바뀜).
  // 배포용은 password(이번에 넣은 암호) 또는 settings.json 의 updatePassword 로 푼다.
  download({ password } = {}) {
    if (this.downloading) return this.downloading;
    this.downloading = this.runDownload({ password }).finally(() => { this.downloading = null; });
    return this.downloading;
  }

  async runDownload({ password } = {}) {
    if (!this.enabled || this.phase === 'applying') return;
    if (this.checking) await this.checking;
    if (!this.latest) await this.check();
    const up = this.latest;
    if (!up) {
      if (!this.error) this.error = '지금 쓰는 판이 가장 새 판이에요.';
      return;
    }
    if (this.pending && compareTags(this.pending.tag, up.tag) >= 0) return; // 이미 받아 둠
    let pw = '';
    const typed = String(password ?? '').trim();
    if (up.locked) {
      const s = await this.getSettings().catch(() => ({}));
      pw = typed || String(s.updatePassword || '');
      if (!pw) {
        this.needPassword = true;
        this.error = '';
        return;
      }
    }
    const before = this.phase;
    this.phase = 'downloading';
    this.error = '';
    this.progress = { got: 0, total: up.locked ? (up.lockedSize || up.size) : up.size };
    const part = this.file(`${up.file}.part`);
    try {
      await fs.mkdir(this.dir, { recursive: true });
      if (up.locked) {
        let locked = this.lockedCache?.tag === up.tag ? this.lockedCache.bytes : null;
        if (!locked) {
          const chunks = [];
          let got = 0;
          await fetchStream(this.fetchFn, up.url, (chunk, total) => {
            got += chunk.length;
            if (got > MAX_SIZE * 1.1) throw plainErr('새 판 파일이 너무 커요. 받지 않았어요.');
            chunks.push(chunk);
            this.progress = { got, total: total || this.progress.total };
          });
          locked = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
          this.lockedCache = { tag: up.tag, bytes: locked };
        }
        let exe;
        try {
          exe = await unlockDist(locked, pw);
        } catch (e) {
          if (e.code === 'wrong-password') {
            this.needPassword = true;
            if (!typed) await this.saveSettings({ updatePassword: '' }).catch(() => {}); // 기억해 둔 암호가 바뀐 것
            throw plainErr(typed ? '암호가 맞지 않아요. 내려받기 페이지에서 넣었던 암호를 다시 넣어 주세요.' : '기억해 둔 암호가 맞지 않아요 (암호가 바뀌었을 수 있어요). 새 암호를 넣어 주세요.');
          }
          throw e;
        }
        if (exe.length !== up.size || crypto.createHash('sha256').update(exe).digest('hex') !== up.sha256) throw plainErr('받은 새 판의 검사값이 맞지 않아 쓰지 않았어요. 잠시 뒤 다시 해 보세요.');
        await fs.writeFile(part, exe);
      } else {
        const hash = crypto.createHash('sha256');
        const fh = await fs.open(part, 'w');
        let got = 0;
        try {
          await fetchStream(this.fetchFn, up.url, async (chunk, total) => {
            got += chunk.length;
            if (got > up.size) throw plainErr('새 판 파일 크기가 안내와 달라요. 받지 않았어요.');
            hash.update(chunk);
            await fh.write(chunk);
            this.progress = { got, total: total || up.size };
          });
        } finally {
          await fh.close();
        }
        if (got !== up.size || hash.digest('hex') !== up.sha256) throw plainErr('받은 새 판의 검사값이 맞지 않아 쓰지 않았어요. 잠시 뒤 다시 해 보세요.');
      }
      // 윈도우 실행 파일인지 (MZ 로 시작)
      const head = Buffer.alloc(2);
      const rh = await fs.open(part, 'r');
      try { await rh.read(head, 0, 2, 0); } finally { await rh.close(); }
      if (head.toString('latin1') !== 'MZ') throw plainErr('받은 파일이 설치 파일이 아니에요. 쓰지 않았어요.');
      await fs.rename(part, this.file(up.file));
      const st = { tag: up.tag, file: up.file, sha256: up.sha256, size: up.size, notes: up.notes };
      await this.writeState(st);
      await this.markReady(up.file);
      await this.clearDownloads({ keep: up.file }); // 예전에 받아 둔 판은 지운다
      this.pending = st;
      this.phase = 'ready';
      this.needPassword = false;
      this.lockedCache = null;
      this.progress = null;
      if (up.locked && typed) await this.saveSettings({ updatePassword: typed }).catch(() => {});
      this.log('update-downloaded', { tag: up.tag, channel: up.channel, bytes: up.size });
    } catch (e) {
      await fs.rm(part, { force: true }).catch(() => {});
      this.phase = this.pending ? before : 'idle';
      this.progress = null;
      this.error = plainUpdateError(e);
      this.log('update-download-error', { tag: up.tag, error: String(e?.message || e).slice(0, 200) });
    }
  }

  // "다음에 켤 때 바꾸기": 받아 둔 판을 다음에 켤 때 바꾸게 표시한다 (바꾸려다 그대로였던 것을 다시 해 볼 때도)
  async later() {
    if (!this.pending || !['ready', 'failed'].includes(this.phase)) throw plainErr('받아 둔 새 판이 없어요.');
    await this.markReady(this.pending.file);
    this.phase = 'ready';
  }

  // "지금 바꾸기": 실행 스크립트를 /update /noopen 으로 띄우고 제작기를 끈다 (스크립트가 끝나기를 기다렸다가 설치 파일을 돌림)
  async apply({ local = true } = {}) {
    const why = await this.applyBlock({ local });
    if (why) throw plainErr(why, { code: 'update-blocked' });
    await this.markReady(this.pending.file);
    const before = this.phase;
    this.phase = 'applying';
    try {
      await this.runLauncher(['/update', '/noopen']);
    } catch (e) {
      this.phase = before === 'failed' ? 'ready' : before;
      this.log('update-apply-error', { error: String(e?.message || e).slice(0, 200) });
      throw plainErr('새 판으로 바꾸는 창을 띄우지 못했어요. 제작기를 끄고 다시 켜면 그때 바뀌어요.');
    }
    this.log('update-apply', { from: this.build.tag, to: this.pending.tag });
    const t = setTimeout(() => this.quit(), this.quitDelayMs); // 화면에 "됐어요" 답이 간 뒤에 끈다
    this.timers.push(t);
  }

  async setAuto(on) {
    await this.saveSettings({ autoUpdate: Boolean(on) });
    if (on) this.tick().catch(() => {});
  }

  // 저절로: 켜 둔 동안 6시간마다 확인하고, 새 판이 있으면 몰래 받아 둔다 (배포용은 기억해 둔 암호가 있을 때만)
  async tick() {
    if (!this.enabled || !(await this.autoOn()) || this.phase === 'applying' || this.downloading) return;
    const up = await this.check();
    if (!up || (this.pending && compareTags(this.pending.tag, up.tag) >= 0)) return;
    if (up.locked) {
      const s = await this.getSettings().catch(() => ({}));
      if (!s.updatePassword) {
        this.needPassword = true;
        return;
      }
    }
    await this.download();
  }

  start() {
    if (!this.enabled || this.timers.length) return;
    const first = setTimeout(() => this.tick().catch(() => {}), this.firstCheckMs);
    const every = setInterval(() => this.tick().catch(() => {}), this.everyMs);
    first.unref?.();
    every.unref?.();
    this.timers.push(first, every);
  }

  stop() {
    for (const t of this.timers) {
      clearTimeout(t);
      clearInterval(t);
    }
    this.timers = [];
  }
}
