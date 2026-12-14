// 🎓 기간 한정 연수 모드 (2027-01 교사 연수 한 번만 쓰는 기능)
//
// 하는 일
// - 강사 컴퓨터(host): 강사의 Claude API 열쇠를 이 파일의 저장소(training.json)에만 두고, 연수자 제작기가 보낸 AI 요청을 대신 보낸다.
//   연수자마다 하루 한도(달러)·전체 한도·같은 칸 고치기 횟수를 지키고, 모델·노력을 고정한다 (Sonnet 5.5 중간, 계획 점검만 Opus 5.5).
// - 연수자 컴퓨터(trainee): 강사 주소·연수 코드·이름만 가진다 (열쇠 없음). 자기 Claude 구독 CLI 를 쓰면 같은 모델·노력으로 맞춘다.
// - 끝나는 날이 지나면(한국 시간 기준 다음 날 0시) training.json 을 통째로 지운다: 열쇠·연수자 이름·사용 기록·한도·안내 글·날짜 모두.
//   settings.json 은 건드리지 않으므로 원래 제작기(내 CLI·내 열쇠)는 그대로 남는다.
//
// 다 쓰고 코드까지 빼려면 AGENTS.md 의 "연수 모드 지우기" 를 따른다 (server.js 의 [연수 모드] 표시 줄 + 이 파일 + public/training-ui.js·training.css).
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import os from 'node:os';

export const TRAINING_MODELS = { main: 'claude-sonnet-5-5', strong: 'claude-opus-5-5', effort: 'medium' };
// 계획 점검(과 따로 생기면 마지막 다듬기)만 Opus
const STRONG_PURPOSES = new Set(['plan-review', 'polish']);
// 1백만 토큰당 달러 (2026-11 기준, 캐시 쓰기는 입력의 1.25배)
export const PRICES = {
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
};
export const DEFAULTS = { dailyUsd: 3, totalUsd: 150, fixLimit: 3 };
const MAX_DAYS = 31;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// 한국 시간 날짜 (서머타임 없음)
export const kstDay = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);

// none(설정 없음) | before(시작 전) | active(연수 중) | ended(끝남 → 지울 때)
export function phaseOf(cfg, now = new Date()) {
  if (!cfg?.start || !cfg?.end) return 'none';
  const d = kstDay(now);
  if (d > cfg.end) return 'ended';
  if (d < cfg.start) return 'before';
  return 'active';
}

export function checkDates(start, end, now = new Date()) {
  if (!DATE_RE.test(start || '') || !DATE_RE.test(end || '')) throw new Error('시작일과 끝날을 골라 주세요');
  if (end < start) throw new Error('끝날이 시작일보다 앞이에요');
  if (dayDiff(start, end) + 1 > MAX_DAYS) throw new Error(`연수 기간은 ${MAX_DAYS}일까지만 정할 수 있어요`);
  if (end < kstDay(now)) throw new Error('끝날이 이미 지났어요');
}

export function costUsd(model, usage = {}) {
  const p = PRICES[model] || PRICES[TRAINING_MODELS.strong];
  const n = (k) => Number(usage?.[k]) || 0;
  return (n('input_tokens') * p.in + n('output_tokens') * p.out + n('cache_read_input_tokens') * p.cacheRead + n('cache_creation_input_tokens') * p.cacheWrite) / 1e6;
}

export const modelFor = (purpose) => (STRONG_PURPOSES.has(purpose) ? TRAINING_MODELS.strong : TRAINING_MODELS.main);

// 학생 개인정보가 섞여 나가지 않게: 주민등록번호·휴대폰 번호 모양을 가린다 (이름은 앱 쪽 규칙·안내로 막는다)
export function maskPersonal(text) {
  return String(text ?? '')
    .replace(/\b(\d{6})[-\s]?[1-4]\d{6}\b/g, '$1-*******')
    .replace(/\b(01[016789])[-\s.]?\d{3,4}[-\s.]?\d{4}\b/g, '$1-****-****');
}

const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f<>"'`&]/g, '').trim().slice(0, 20);
const round2 = (x) => Math.round(x * 100) / 100;
const sameSecret = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function lanAddresses(port) {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${port}`);
  }
  return out;
}

export function createTraining({ file, port = 5180, hostMode = false, now = () => new Date(), fetchImpl = (...a) => fetch(...a), generate }) {
  let cfg = null;
  let loaded = false;
  let saving = Promise.resolve();

  async function load() {
    if (loaded) return cfg;
    try { cfg = JSON.parse(await fs.readFile(file, 'utf8')); } catch { cfg = null; }
    loaded = true;
    await expireIfEnded();
    return cfg;
  }
  function save() {
    const snapshot = cfg ? JSON.stringify(cfg, null, 2) : null;
    saving = saving.then(() => (snapshot ? fs.writeFile(file, snapshot, { encoding: 'utf8', mode: 0o600 }) : fs.rm(file, { force: true })));
    return saving;
  }
  // 연수 정보 전부 지우기 (열쇠·이름·기록·한도·안내·날짜)
  async function wipe() {
    cfg = null;
    loaded = true;
    await save();
  }
  async function expireIfEnded() {
    if (cfg && phaseOf(cfg, now()) === 'ended') {
      await wipe();
      return true;
    }
    return false;
  }
  const phase = () => phaseOf(cfg, now());
  const active = () => phase() === 'active';

  // ── 사용량 (강사 쪽) ──
  function usageOf(name) {
    const u = (cfg.usage ||= {});
    return (u[name] ||= { days: {}, total: 0 });
  }
  const spentTotal = () => Object.values(cfg?.usage || {}).reduce((s, u) => s + (u.total || 0), 0);
  const fixKey = (name, project, region) => `${kstDay(now())}|${name}|${project}|${region}`;

  // ── 화면에 보낼 모습 (열쇠·코드 원문은 강사 화면에만, 열쇠는 어디에도 보내지 않음) ──
  function view() {
    const p = phase();
    if (!cfg) return { phase: 'none', role: '', hostMode, models: TRAINING_MODELS };
    const base = { phase: p, role: cfg.role, start: cfg.start, end: cfg.end, notice: cfg.notice || '', models: TRAINING_MODELS, hostMode };
    if (cfg.role === 'host') {
      const today = kstDay(now());
      return {
        ...base,
        hasKey: Boolean(cfg.apiKey),
        code: cfg.code,
        dailyUsd: cfg.dailyUsd, totalUsd: cfg.totalUsd, fixLimit: cfg.fixLimit,
        spentUsd: round2(spentTotal()),
        addresses: hostMode ? lanAddresses(port) : [],
        trainees: Object.entries(cfg.usage || {}).map(([name, u]) => ({
          name, todayUsd: round2(u.days?.[today] || 0), totalUsd: round2(u.total || 0), lastAt: u.lastAt || '',
          stuck: Object.entries(cfg.fixes || {}).filter(([k, n]) => k.startsWith(`${today}|${name}|`) && n > cfg.fixLimit).map(([k]) => k.split('|').slice(2).join(' · ')),
        })).sort((a, b) => b.todayUsd - a.todayUsd),
      };
    }
    return { ...base, hostUrl: cfg.hostUrl, name: cfg.name, ai: cfg.ai || 'relay', left: cfg.left ?? null };
  }

  // ── 설정 저장 ──
  async function setup(body = {}) {
    await load();
    const role = body.role === 'trainee' ? 'trainee' : body.role === 'host' ? 'host' : cfg?.role;
    if (!role) throw new Error('강사인지 연수자인지 골라 주세요');
    if (role === 'host') {
      const start = body.start ?? cfg?.start;
      const end = body.end ?? cfg?.end;
      checkDates(start, end, now());
      const keep = cfg?.role === 'host' ? cfg : {};
      const num = (v, d, min, max) => (v === undefined || v === '' ? d : Math.min(max, Math.max(min, Number(v) || 0)));
      cfg = {
        role: 'host', start, end,
        apiKey: typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : keep.apiKey || '',
        code: keep.code || crypto.randomBytes(4).toString('hex').toUpperCase(),
        dailyUsd: num(body.dailyUsd, keep.dailyUsd ?? DEFAULTS.dailyUsd, 0.5, 50),
        totalUsd: num(body.totalUsd, keep.totalUsd ?? DEFAULTS.totalUsd, 1, 1000),
        fixLimit: Math.round(num(body.fixLimit, keep.fixLimit ?? DEFAULTS.fixLimit, 1, 10)),
        notice: typeof body.notice === 'string' ? body.notice.slice(0, 1000) : keep.notice || '',
        usage: keep.usage || {}, fixes: keep.fixes || {},
      };
    } else {
      const hostUrl = String(body.hostUrl ?? cfg?.hostUrl ?? '').trim().replace(/\/+$/, '');
      if (!/^https?:\/\/[^\s/]+$/.test(hostUrl)) throw new Error('강사 주소는 http://192.168.0.10:5180 처럼 넣어 주세요');
      const name = cleanName(body.name ?? cfg?.name);
      if (!name) throw new Error('이름(또는 번호)을 넣어 주세요');
      const code = String(body.code ?? cfg?.code ?? '').trim().toUpperCase();
      if (!code) throw new Error('강사가 알려 준 연수 코드를 넣어 주세요');
      const info = await askHost({ hostUrl, code, name });
      checkDates(info.start, info.end, now());
      cfg = { role: 'trainee', hostUrl, code, name, ai: body.ai === 'cli' ? 'cli' : body.ai === 'relay' ? 'relay' : cfg?.ai || 'relay', start: info.start, end: info.end, notice: info.notice || '', left: info.left ?? null };
    }
    await save();
    return view();
  }

  async function resetFixes(name) {
    await load();
    if (cfg?.role !== 'host') return view();
    for (const k of Object.keys(cfg.fixes || {})) if (k.split('|')[1] === name) delete cfg.fixes[k];
    await save();
    return view();
  }

  // ── 연수자 → 강사 ──
  async function askHost({ hostUrl, code, name }) {
    let r;
    try {
      r = await fetchImpl(`${hostUrl}/api/training/relay/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name }), signal: AbortSignal.timeout(8000) });
    } catch {
      throw new Error('강사 컴퓨터에 닿지 않아요. 주소와 같은 와이파이인지 확인해 주세요');
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `강사 컴퓨터가 거절했어요 (${r.status})`);
    return j;
  }
  async function refresh() {
    await load();
    if (cfg?.role !== 'trainee') return view();
    try {
      const info = await askHost(cfg);
      Object.assign(cfg, { start: info.start, end: info.end, notice: info.notice || '', left: info.left ?? null });
      await save();
      await expireIfEnded();
    } catch {}
    return view();
  }

  // 연수자 쪽 AI 길: 강사 컴퓨터로 보내고 NDJSON 으로 받는다
  // signal: 연수자가 화면에서 멈추면 꺼지는 신호. 이 컴퓨터는 더 기다리지 않는다 (강사 컴퓨터는 쓴 양을 세려고 끝까지 받는다 — handleRelay)
  async function* relay({ prompt, system, images, purpose, region, project, signal = null }) {
    const r = await fetchImpl(`${cfg.hostUrl}/api/training/relay`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: cfg.code, name: cfg.name, prompt, system, images, purpose, region, project }),
      ...(signal ? { signal } : {}),
    }).catch((e) => { if (signal?.aborted) throw e; throw new Error('🎓 강사 컴퓨터에 닿지 않아요. 같은 와이파이인지, 강사 제작기가 켜져 있는지 확인해 주세요'); });
    if (!r.ok || !r.body) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || `🎓 강사 컴퓨터가 거절했어요 (${r.status})`);
    }
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        const ev = JSON.parse(line);
        if (ev.type === 'error') throw new Error(ev.error);
        if (ev.type === 'final' && ev.left !== undefined && cfg) { cfg.left = ev.left; save(); }
        yield ev;
      }
    }
  }

  // runProvider 앞에서: 연수 중이면 모델·노력·길을 고정한 설정을 돌려준다 (settings.json 은 바꾸지 않음)
  function applySettings(settings, purpose) {
    if (!cfg || !active()) return settings;
    const model = modelFor(purpose);
    if (cfg.role === 'trainee') {
      if (cfg.ai === 'cli') {
        return { ...settings, provider: 'cli', cliPreset: 'claude', cliCommand: '', cliArgs: `-p --output-format text --effort ${TRAINING_MODELS.effort}`, cliModel: model, freeMode: { enabled: false }, routes: {}, sessionModels: {}, training: true };
      }
      return { ...settings, provider: 'training', model, freeMode: { enabled: false }, routes: {}, sessionModels: {}, training: true };
    }
    // 강사 자신이 Claude API 로 쓸 때도 같은 모델
    if (settings.provider === 'claude') return { ...settings, model, routes: {}, sessionModels: {} };
    // 강사가 구독 Claude Code CLI 로 쓸 때도 연수 기간에만 같은 모델·노력 (연수 밖에서는 CLI 자체 기본 모델 그대로)
    // Codex·Gemini CLI 는 Claude 모델 이름을 못 쓰므로 그대로 둔다
    if (settings.provider === 'cli' && settings.cliPreset === 'claude' && !settings.cliCommand) return { ...settings, cliModel: model, routes: {}, sessionModels: {} };
    return settings;
  }

  // ── 강사 쪽 받는 곳 ──
  async function relayStatus(body = {}) {
    await load();
    if (cfg?.role !== 'host') throw Object.assign(new Error('이 컴퓨터는 연수를 열지 않았어요'), { status: 404 });
    if (!sameSecret(String(body.code || '').toUpperCase(), cfg.code)) throw Object.assign(new Error('연수 코드가 맞지 않아요'), { status: 403 });
    const name = cleanName(body.name);
    const today = kstDay(now());
    const spent = cfg.usage?.[name]?.days?.[today] || 0;
    return { start: cfg.start, end: cfg.end, notice: cfg.notice || '', phase: phase(), left: round2(Math.max(0, cfg.dailyUsd - spent)), dailyUsd: cfg.dailyUsd, models: TRAINING_MODELS };
  }

  // 한 번 부르기 전에 검사 → { name, model, key } 또는 오류
  async function admit(body = {}) {
    await load();
    if (cfg?.role !== 'host') throw Object.assign(new Error('이 컴퓨터는 연수를 열지 않았어요'), { status: 404 });
    if (!sameSecret(String(body.code || '').toUpperCase(), cfg.code)) throw Object.assign(new Error('연수 코드가 맞지 않아요'), { status: 403 });
    const p = phase();
    if (p === 'before') throw Object.assign(new Error(`🎓 연수는 ${cfg.start} 부터 열려요`), { status: 403 });
    if (p !== 'active') throw Object.assign(new Error('🎓 연수 기간이 끝났어요'), { status: 403 });
    if (!cfg.apiKey) throw Object.assign(new Error('🎓 강사 컴퓨터에 API 열쇠가 아직 없어요. 강사에게 알려 주세요'), { status: 503 });
    const name = cleanName(body.name);
    if (!name) throw Object.assign(new Error('이름이 비어 있어요'), { status: 400 });
    const today = kstDay(now());
    const u = usageOf(name);
    if ((u.days[today] || 0) >= cfg.dailyUsd) throw Object.assign(new Error(`🎓 오늘 쓸 수 있는 AI 양(${cfg.dailyUsd}달러)을 다 썼어요. 강사에게 알려 주세요`), { status: 429 });
    if (spentTotal() >= cfg.totalUsd) throw Object.assign(new Error('🎓 연수 전체 AI 양을 다 썼어요. 강사에게 알려 주세요'), { status: 429 });
    // 같은 칸: 처음 만들기 1번 + 고치기 fixLimit 번까지. 그 뒤로는 강사에게
    if (body.purpose === 'region' && body.region) {
      const k = fixKey(name, cleanName(body.project) || '-', String(body.region).slice(0, 40));
      const n = (cfg.fixes[k] || 0) + 1;
      if (n > cfg.fixLimit + 1) {
        cfg.fixes[k] = n;
        await save();
        throw Object.assign(new Error(`🙋 이 칸은 ${cfg.fixLimit}번 고쳐도 마음에 들지 않았어요. AI 를 더 부르지 않을게요. 손을 들어 강사에게 도움을 요청해 주세요`), { status: 429 });
      }
      cfg.fixes[k] = n;
    }
    return { name, model: modelFor(body.purpose), key: cfg.apiKey };
  }

  async function record(name, model, usage) {
    const today = kstDay(now());
    const u = usageOf(name);
    const c = costUsd(model, usage);
    u.days[today] = (u.days[today] || 0) + c;
    u.total = (u.total || 0) + c;
    u.lastAt = now().toISOString();
    await save();
    return round2(Math.max(0, cfg.dailyUsd - u.days[today]));
  }

  // express 처리기: NDJSON 으로 흘려보낸다. 강사 로그(logs/)에는 남기지 않는다 (연수자 글이 연수 뒤에 남지 않게)
  async function handleRelay(req, res) {
    let a;
    try {
      a = await admit(req.body || {});
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
    const b = req.body;
    res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    const send = (ev) => res.write(`${JSON.stringify(ev)}\n`);
    // 연수자 쪽이 멈추거나 연결이 끊겨도 여기서는 끝까지 받는다: 쓴 양은 답이 끝나야 알 수 있어서,
    // 중간에 끊으면 그 호출이 한도(하루·전체)에 잡히지 않는다
    try {
      const images = Array.isArray(b.images) ? b.images.slice(0, 4) : [];
      for await (const ev of generate({ apiKey: a.key, model: a.model, prompt: maskPersonal(b.prompt), system: b.system === undefined ? undefined : maskPersonal(b.system), images })) {
        if (ev.type === 'delta') send(ev);
        if (ev.type === 'final') {
          const left = await record(a.name, a.model, ev.usage);
          send({ type: 'final', text: ev.text, usage: ev.usage, left });
        }
      }
    } catch (e) {
      send({ type: 'error', error: `🎓 ${String(e?.message || e).replace(/sk-ant-[\w-]+/g, '***').slice(0, 300)}` });
    }
    res.end();
  }

  let timer = null;
  function startTimer() {
    clearInterval(timer);
    timer = setInterval(() => { expireIfEnded().catch(() => {}); }, 30 * 60e3);
    timer.unref?.();
  }

  return { load, view, setup, wipe, refresh, resetFixes, relay, applySettings, relayStatus, handleRelay, expireIfEnded, startTimer, active, get config() { return cfg; } };
}
