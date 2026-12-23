// 📲 학생에게 나눠 주기: 만든 앱(HTML 1개)을 https 주소에 올리고 QR 로 나눠 준다.
// 카메라·센서·블루투스는 https 주소에서만 켜지므로, 파일로 나눠 주면 휴대폰에서 안 된다.
// 올리는 곳 (선생님 계정, 무료):
//  - netlify : Netlify 개인 열쇠(토큰) 하나로 https://이름.netlify.app 을 만들고 같은 주소에 다시 올린다.
//  - github  : GitHub 열쇠로 공개 저장소(class-apps) 의 폴더에 올리고 GitHub Pages 로 연다.
// 학생 기록은 올라가지 않는다: 앱 파일만 올리고, 기록은 학생 기기(localStorage)에만 남는다.
// 같은 주소에 다시 올려야 학생 휴대폰에 쌓인 기록이 이어진다 (주소가 바뀌면 브라우저 저장소도 바뀜).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { SECRET_PATTERNS, maskSecret } from '../public/security-check.js';

export const SHARE_FILE = 'share.json';
const NETLIFY_API = () => (process.env.SHARE_NETLIFY_API || 'https://api.netlify.com/api/v1').replace(/\/$/, '');
const GITHUB_API = () => (process.env.SHARE_GITHUB_API || 'https://api.github.com').replace(/\/$/, '');
export const GITHUB_REPO = 'class-apps';

// 한글 이름도 주소에 쓸 수 있는 글자(영소문자·숫자·-)로. 남는 게 없으면 이름의 짧은 지문을 쓴다.
export function shareSlug(name = '') {
  const raw = String(name || '').trim();
  const ascii = raw.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
  const hash = crypto.createHash('sha1').update(raw || 'app').digest('hex').slice(0, 6);
  if (ascii.length >= 3) return ascii === raw.toLowerCase() ? ascii : `${ascii}-${hash}`;
  return `app-${hash}`;
}

export async function readShare(root) {
  try {
    return JSON.parse(await fs.readFile(path.join(root, SHARE_FILE), 'utf8'));
  } catch {
    return null;
  }
}

export async function writeShare(root, info) {
  await fs.writeFile(path.join(root, SHARE_FILE), JSON.stringify(info, null, 2), 'utf8');
  return info;
}

// 올리기 전에 막을 것·알려 줄 것. security = checkProjectSecurity 결과
// opts.usesSerial: 칸 코드가 USB 선(웹 시리얼)으로 장치를 잇는지 — 휴대폰·태블릿에서는 https 로 올려도 안 되니 미리 알린다
export function shareSafety(html, security, opts = {}) {
  const blockers = [];
  const warnings = [];
  if (opts.usesSerial) warnings.push('이 앱은 USB 선(시리얼)으로 장치를 이어요. USB 연결은 컴퓨터(윈도우·크롬북·맥)의 크롬·엣지에서만 되고, 휴대폰·태블릿에서는 주소로 올려도 안 돼요. 학생이 노트북으로 쓴다면 주소로 올리지 않고 📦 내보낸 파일을 그대로 줘도 돼요.');
  for (const f of security?.findings || []) {
    if (f.level === 'high' && f.category === 'secret') {
      blockers.push({ title: f.title || 'API 키·비밀번호가 앱 안에 그대로 들어 있어요', where: f.region || f.source || '', snippet: f.snippet || '' });
    }
  }
  if (SHEETS_WRITE_RE.test(String(html || ''))) {
    warnings.push('구글 시트에 쓰는 주소가 앱 안에 들어 있어요. 앱 주소를 아는 사람은 그 시트에 기록을 보낼 수 있어요.');
  }
  // 🛡 보안 점검이 못 본 곳(모듈 고침·기능 설정 등)에 열쇠가 있을 때의 안전망. 보안 점검과 같은 잣대(SECRET_PATTERNS)로 본다
  if (!blockers.length) {
    const hit = secretIn(html);
    if (hit) blockers.push({ title: `${hit.label}처럼 보이는 글이 앱 안에 있어요 (${hit.snippet})`, where: '', snippet: hit.snippet });
  }
  return { blockers, warnings };
}

// 구글 시트에 쓰는 "진짜" 주소만 (…/macros/s/<긴 배포 이름>/exec). 기능 안에 든 본보기 글 "…/macros/s/…/exec" 는 세지 않는다
// (예전에는 앞머리 글자만 봐서, 시트 기능을 켜기만 해도 "주소가 들어 있어요"라고 알렸다)
const SHEETS_WRITE_RE = /https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/(?:exec|dev)\b/;

// 앱 글 안의 열쇠처럼 보이는 글 하나. 머리글자(sk-ant-)만으로는 세지 않는다 — AI 채팅 기능의 입력 칸 본보기("sk-ant-…")가 걸려
// AI 도우미를 넣은 앱은 아예 올릴 수 없었다. 진짜 열쇠는 길고 숫자가 섞여 있다.
export function secretIn(html) {
  const text = String(html || '');
  for (const [re, label] of SECRET_PATTERNS) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    for (const m of text.matchAll(g)) {
      if (!/PRIVATE KEY/.test(m[0]) && !/\d/.test(m[0])) continue; // 숫자가 하나도 없으면 열쇠가 아니라 긴 이름(sk-rotating-plane-…)
      return { label, snippet: maskSecret(m[0]) };
    }
  }
  return null;
}

const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(api, method, url, token, body, { raw = false, fetchImpl = fetch, okStatus = [] } = {}) {
  const headers = { Authorization: `Bearer ${token}`, 'User-Agent': 'webapp-ide-share' };
  let payload;
  if (body !== undefined) {
    if (raw) {
      headers['Content-Type'] = 'application/octet-stream';
      payload = body;
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  if (api === 'github') headers.Accept = 'application/vnd.github+json';
  let res;
  try {
    res = await fetchImpl(url, { method, headers, body: payload });
  } catch (e) {
    throw new Error(`${api === 'github' ? 'GitHub' : 'Netlify'} 에 연결하지 못했어요. 인터넷 연결을 확인해 주세요 (${e.cause?.code || e.message})`);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok && !okStatus.includes(res.status)) {
    const err = new Error(friendlyError(api, res.status, data));
    err.status = res.status;
    throw err;
  }
  return { status: res.status, data };
}

function friendlyError(api, status, data) {
  const name = api === 'github' ? 'GitHub' : 'Netlify';
  const msg = typeof data === 'object' && data ? (data.message || data.error || '') : String(data || '').slice(0, 200);
  // 열쇠를 넣는 곳은 ⚙ 설정이 아니라 📲 나눠 주기 창이다 (예전 글 "설정에서"는 없는 곳을 가리켰다)
  if (status === 401) return `${name} 열쇠(토큰)가 맞지 않거나 기간이 끝났어요. 📲 나눠 주기 창의 [🔑 열쇠 바꾸기]로 새 열쇠를 넣어 주세요.`;
  if (status === 403) return `${name} 열쇠에 필요한 권한이 없어요 (${msg || '권한 없음'}). 안내대로 새 열쇠를 만들어 주세요.`;
  return `${name} 가 거절했어요 (${status}${msg ? `: ${msg}` : ''})`;
}

// 열쇠가 맞는지 확인 (설정에 넣을 때)
export async function checkToken(provider, token, { fetchImpl = fetch } = {}) {
  if (!token) throw new Error('열쇠(토큰)를 넣어 주세요');
  if (provider === 'netlify') {
    const { data } = await call('netlify', 'GET', `${NETLIFY_API()}/user`, token, undefined, { fetchImpl });
    return { account: data?.email || data?.full_name || data?.slug || 'Netlify' };
  }
  if (provider === 'github') {
    const { data } = await call('github', 'GET', `${GITHUB_API()}/user`, token, undefined, { fetchImpl });
    return { account: data?.login || 'GitHub' };
  }
  throw new Error('알 수 없는 올리는 곳');
}

// Netlify: 사이트가 없으면 만들고(이름-무작위 5글자), 파일 지문 방식으로 index.html 하나를 올린다.
export async function publishNetlify({ token, html, slug, siteId = '', fetchImpl = fetch, waitMs = 60000 }) {
  const api = NETLIFY_API();
  let site = null;
  if (siteId) {
    try {
      site = (await call('netlify', 'GET', `${api}/sites/${encodeURIComponent(siteId)}`, token, undefined, { fetchImpl })).data;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
  }
  for (let i = 0; !site && i < 4; i++) {
    const name = `${slug}-${crypto.randomBytes(3).toString('hex').slice(0, 5)}`.slice(0, 60);
    try {
      site = (await call('netlify', 'POST', `${api}/sites`, token, { name }, { fetchImpl })).data;
    } catch (e) {
      if (e.status !== 422) throw e; // 이름이 이미 있으면 다른 꼬리로 다시
    }
  }
  if (!site?.id) throw new Error('Netlify 에 새 주소를 만들지 못했어요');
  const digest = sha1(html);
  const deploy = (await call('netlify', 'POST', `${api}/sites/${site.id}/deploys`, token, { files: { '/index.html': digest } }, { fetchImpl })).data;
  if ((deploy.required || []).includes(digest)) {
    await call('netlify', 'PUT', `${api}/deploys/${deploy.id}/files/index.html`, token, Buffer.from(html, 'utf8'), { raw: true, fetchImpl });
  }
  let state = deploy.state;
  const until = Date.now() + waitMs;
  while (state !== 'ready' && Date.now() < until) {
    if (state === 'error') throw new Error('Netlify 가 올린 파일을 처리하다 멈췄어요. 잠시 뒤 다시 올려 주세요.');
    await sleep(1500);
    state = (await call('netlify', 'GET', `${api}/deploys/${deploy.id}`, token, undefined, { fetchImpl })).data?.state;
  }
  const url = toHttps(site.ssl_url || site.url || `https://${site.name}.netlify.app`);
  return { provider: 'netlify', url: url.endsWith('/') ? url : `${url}/`, siteId: site.id, siteName: site.name, ready: state === 'ready', adminUrl: site.admin_url || '' };
}

// GitHub Pages: <계정>/class-apps 공개 저장소의 <slug>/index.html 로 올리고 Pages 를 켠다.
export async function publishGithub({ token, html, slug, repo = GITHUB_REPO, fetchImpl = fetch, waitMs = 120000 }) {
  const api = GITHUB_API();
  const login = (await call('github', 'GET', `${api}/user`, token, undefined, { fetchImpl })).data?.login;
  if (!login) throw new Error('GitHub 계정 이름을 알 수 없어요');
  const r = await call('github', 'GET', `${api}/repos/${login}/${repo}`, token, undefined, { fetchImpl, okStatus: [404] });
  let branch = r.data?.default_branch || 'main';
  if (r.status === 404) {
    const made = await call('github', 'POST', `${api}/user/repos`, token, { name: repo, description: '웹앱제작기로 만든 수업용 앱 (학생 기록은 올라가지 않아요)', private: false, auto_init: true, has_issues: false, has_wiki: false }, { fetchImpl });
    branch = made.data?.default_branch || 'main';
  } else if (r.data?.private) {
    throw new Error(`GitHub 저장소 ${login}/${repo} 가 비공개라 무료 GitHub Pages 를 쓸 수 없어요. 공개로 바꾸거나 저장소 이름을 바꿔 주세요.`);
  }
  const filePath = `${slug}/index.html`;
  const old = await call('github', 'GET', `${api}/repos/${login}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`, token, undefined, { fetchImpl, okStatus: [404] });
  await call('github', 'PUT', `${api}/repos/${login}/${repo}/contents/${filePath}`, token, {
    message: `${slug} 앱 올리기 (웹앱제작기)`,
    content: Buffer.from(html, 'utf8').toString('base64'),
    branch,
    ...(old.status === 200 && old.data?.sha ? { sha: old.data.sha } : {}),
  }, { fetchImpl });
  let pages = await call('github', 'GET', `${api}/repos/${login}/${repo}/pages`, token, undefined, { fetchImpl, okStatus: [404] });
  if (pages.status === 404) {
    pages = await call('github', 'POST', `${api}/repos/${login}/${repo}/pages`, token, { build_type: 'legacy', source: { branch, path: '/' } }, { fetchImpl, okStatus: [409] });
    if (pages.status === 409) pages = await call('github', 'GET', `${api}/repos/${login}/${repo}/pages`, token, undefined, { fetchImpl });
  }
  const base = toHttps(pages.data?.html_url || `https://${login.toLowerCase()}.github.io/${repo}/`);
  const url = `${base.endsWith('/') ? base : `${base}/`}${slug}/`;
  // 처음 켤 때는 1~2분 걸린다: 만들기가 끝날 때까지 조금 기다려 본다
  let ready = false;
  const until = Date.now() + waitMs;
  while (!ready && Date.now() < until) {
    const b = await call('github', 'GET', `${api}/repos/${login}/${repo}/pages/builds/latest`, token, undefined, { fetchImpl, okStatus: [404] }).catch(() => null);
    if (b?.data?.status === 'built') ready = true;
    else if (b?.data?.status === 'errored') throw new Error('GitHub Pages 가 만들기에 실패했어요. 잠시 뒤 다시 올려 주세요.');
    else await sleep(3000);
  }
  return { provider: 'github', url, repo: `${login}/${repo}`, path: filePath, ready };
}

function toHttps(u) {
  return String(u || '').replace(/^http:\/\//i, 'https://');
}

// 이미 있는 주소를 손으로 넣을 때 (Netlify Drop · Cloudflare Drop · 학교 홈페이지 등)
export function normalizeManualUrl(u) {
  let s = String(u || '').trim();
  if (!s) throw new Error('주소를 넣어 주세요');
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  let url;
  try { url = new URL(s); } catch { throw new Error('주소 모양이 아니에요'); }
  if (url.protocol !== 'https:') throw new Error('https:// 로 시작하는 주소여야 카메라·센서가 켜져요');
  return url.href;
}

// 계정 없이 끌어 놓기(Netlify Drop·Cloudflare Drop)용: index.html 하나만 든 zip (압축 없이 담기)
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function zipOne(name, content) {
  const data = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
  const fname = Buffer.from(name, 'utf8');
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
  local.writeUInt32LE(33 << 16, 10); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(fname.length, 26); local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(0, 10);
  central.writeUInt32LE(33 << 16, 12); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(fname.length, 28); central.writeUInt32LE(0, 30); central.writeUInt32LE(0, 34); central.writeUInt32LE(0, 38); central.writeUInt32LE(0, 42);
  const localSize = local.length + fname.length + data.length;
  const centralSize = central.length + fname.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(localSize, 16);
  return Buffer.concat([local, fname, data, central, fname, end]);
}
