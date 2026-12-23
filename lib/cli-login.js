// 💻 구독 CLI 가 "로그인 됐는지"를 기억해 두는 작은 저장소.
// 프로그램만 깔고 로그인하지 않았는데 위 막대가 🟢 로 보이고, 만들기를 누른 뒤에야 영어 오류가 나오던 것을 막는다
// (초보 선생님 흐름 검증 2026-12-22).
//
// 아는 것은 셋 가운데 하나:
//   true  — 로그인 됨 (상태 명령이 그렇게 답했거나, 진짜 AI 호출이 성공함)
//   false — 로그인 안 된 것이 **분명함** (상태 명령이 분명히 그렇게 답했거나, 진짜 AI 호출이 로그인 오류로 실패함)
//   null  — 모름 → 연결된 것으로 본다. 확인하지 못했다고 만들기를 막지는 않는다
//           (API 키를 자기 설정 파일에 둔 CLI 처럼 상태 명령으로는 알 수 없는 로그인도 있다).
//
// check(id) 는 lib/cli-setup.js 의 loginStatus 와 같은 모양({ loggedIn, sure })을 돌려준다.

// 상태 명령의 답에서 분명한 것만: 로그인 됨 → true, 안 된 것이 분명(sure) → false, 그 밖 → null
export function definiteLogin(st) {
  if (!st) return null;
  if (st.loggedIn) return true;
  return st.sure ? false : null;
}

export function createCliLogin({ check, now = Date.now, staleMs = 4000, unknownMs = 60000 } = {}) {
  const notes = new Map(); // id → { loggedIn: true|false|null, at }
  const running = new Map(); // id → 돌고 있는 확인 (같은 CLI 를 동시에 두 번 묻지 않게)

  const known = (id) => notes.get(id)?.loggedIn ?? null;
  const set = (id, loggedIn) => {
    if (id) notes.set(id, { loggedIn: loggedIn == null ? null : Boolean(loggedIn), at: now() });
  };

  // 상태 명령으로 다시 확인한다. 확인하는 사이에 진짜 호출이 결과를 알려 줬으면(set) 그쪽을 믿는다
  const refresh = (id) => {
    if (!id || !check) return Promise.resolve(known(id));
    if (running.has(id)) return running.get(id);
    const startedAt = now();
    const p = Promise.resolve()
      .then(() => check(id))
      .then((st) => {
        const had = notes.get(id);
        if (!had || had.at <= startedAt) set(id, definiteLogin(st));
        return known(id);
      })
      .catch(() => known(id))
      .finally(() => running.delete(id));
    running.set(id, p);
    return p;
  };

  // 상태를 보여 주기 직전에 부른다: 한 번도 안 봤거나, "안 됨"·"모름"이 오래됐으면 다시 확인하고 waitMs 까지만 기다린다.
  // (방금 로그인한 것을 바로 알아보게 "안 됨"은 금방 낡고, 로그인 된 것은 호출이 실패할 때까지 믿는다)
  const settle = async (id, waitMs = 1500) => {
    if (!id) return null;
    const n = notes.get(id);
    const old = n ? now() - n.at : Infinity;
    const need = !n || (n.loggedIn === false && old > staleMs) || (n.loggedIn === null && old > unknownMs);
    if (!need) return known(id);
    let timer;
    await Promise.race([refresh(id), new Promise((r) => { timer = setTimeout(r, waitMs); })]);
    clearTimeout(timer);
    return known(id);
  };

  return { known, set, refresh, settle };
}
