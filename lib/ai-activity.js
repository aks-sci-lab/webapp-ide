// 🔭 만드는 중간 과정 보기 (서버 쪽): 제작기 AI 가 지금 쓰고 있는 글을 편집기 화면에 알려 준다
// 2026-12-16 주인: "만드는 과정이 너무 숨겨져 있는거 같아. 중간 과정이 뒤에 백그라운드에서 표시되게 하면 기다리는동안 덜 지루할거 같아"
//
// - runProvider 가 부르는 AI 가운데 화면에 따로 보이지 않던 것(계획·칸마다 할 일 나누기·써 볼 순서 만들기·설계서·앱 전체 살펴보기 …)만
//   글이 오는 동안 꼬리(마지막 몇백 자)를 듣는 곳(/api/watch)에 흘려보낸다. 화면은 그 꼬리에서 칸 이름·점검할 것 같은 한글 이름만 뽑아 보여 준다
//   (public/build-live.js partialItems).
// - 칸 만들기(region·region-fix)는 화면이 이미 자기 요청으로 글을 받으므로 뺀다.
//   💬 대화·🧭 길잡이 질문은 대화칸·길잡이에 따로 보이고, 🧑‍🏫 교실 모드(학생 기기의 질문)는 선생님 편집기에 보내지 않는다.
// - 듣는 곳이 없으면 아무 일도 하지 않는다. 글은 메모리에만 잠깐 두고 저장하지 않는다.
// - AI 호출 자체(멈춤·끊김·저장)는 건드리지 않는다: 여기서 난 오류는 삼켜서 AI 작업이 멈추지 않게 한다.

const LIVE = new Set([
  'plan', 'plan-review', 'plan-layout-fix', 'tests-gen', 'quality-brief', 'quality-review',
  'shared-css', 'module-edit', 'feature-names', 'describe-workload', 'skeleton-read',
]);
export const livePurpose = (p) => LIVE.has(String(p || '').replace(/-repair$/, ''));

export function createAiActivity({ now = () => Date.now(), throttleMs = 400, tailChars = 1500 } = {}) {
  const subs = new Set();
  let seq = 0;
  const emit = (ev) => {
    for (const fn of subs) {
      try { fn(ev); } catch {}
    }
  };
  return {
    // fn({ type: 'ai', id, purpose, region, part?, chars, tail, secs, done?, ok? }) · 돌려주는 함수로 그만 듣기
    // part = [몇 번째, 모두 몇 번]: 같은 일을 여러 번에 나눠 물을 때 (칸이 많은 앱의 "칸마다 할 일 나누기"가 35분 동안 같은 글이었다 — 수업 현장 검증 2026-12-23)
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    get listeners() { return subs.size; },
    // AI 호출 한 번. 보이지 않는 용도이거나 듣는 곳이 없으면 null (부르는 쪽은 ?. 로)
    begin(meta = {}) {
      if (!subs.size || !livePurpose(meta.purpose)) return null;
      const id = `ai${++seq}`;
      const startedAt = now();
      const part = Array.isArray(meta.part) && meta.part.length === 2 && meta.part.every((n) => Number.isInteger(n) && n > 0 && n < 1000) && meta.part[0] <= meta.part[1] && meta.part[1] > 1 ? [meta.part[0], meta.part[1]] : null;
      const base = { type: 'ai', id, purpose: String(meta.purpose), region: meta.region ? String(meta.region).slice(0, 60) : '', ...(part ? { part } : {}) };
      const secs = () => Math.round((now() - startedAt) / 1000);
      let tail = '';
      let chars = 0;
      let last = 0;
      let timer = null;
      let closed = false;
      const flush = () => {
        timer = null;
        if (closed) return;
        last = now();
        emit({ ...base, chars, tail, secs: secs() });
      };
      emit({ ...base, chars: 0, tail: '', secs: 0 });
      return {
        push(text) {
          if (closed || !text) return;
          const s = String(text);
          chars += s.length;
          tail = (tail + s).slice(-tailChars);
          const wait = throttleMs - (now() - last);
          if (wait <= 0) flush();
          else if (!timer) timer = setTimeout(flush, wait);
        },
        end(ok = true) {
          if (closed) return;
          closed = true;
          clearTimeout(timer);
          emit({ ...base, chars, tail: '', secs: secs(), done: true, ok: Boolean(ok) });
        },
      };
    },
  };
}
