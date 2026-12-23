// 📱💻 화면마다 "누가 · 어떤 기기" 고르기 (화면 쪽). 규칙·추천은 screen-devices.js (순수 함수)
//  - 🧭 길잡이 요청서의 화면 카드: 한 줄 칩("🧒 학생 · 📱 휴대폰") → 누르면 가운데 팝업에서 바꾸기
//  - 편집기 화면 줄: 화면마다 단추 하나("🧑‍🏫 💻📺") → 같은 팝업. 예전의 🧑‍🏫 선생님 화면 단추를 이것으로 합쳤다 (입구를 늘리지 않게)
import { DEVICES, deviceOf, devicesOf, normalizeDevices, devicesIcons, devicesText, audienceLabels, isSchoolSpec, fitRequest } from './screen-devices.js';
import { esc, dialog, confirmBox, toast } from './ui-core.js';
import { toggleAudience, setTeacherPin } from './teacher-ui.js';
import { flatten } from './tree.js';

// 칩에 보이는 짧은 글
export function screenWhoText(sc, { school = true, showAudience = true } = {}) {
  const L = audienceLabels(school);
  const who = sc?.audience === 'teacher' ? L.teacher : L.student;
  const devs = devicesOf(sc);
  const where = devs.length ? devs.map((id) => `${deviceOf(id).icon} ${deviceOf(id).label}`).join(' ') : '기기 정하기';
  return `${showAudience ? `${who.icon} ${who.label} · ` : ''}${where}`;
}

// 길잡이 요청서 화면 카드의 칩 (attrs: data-gd 등 누름 표시)
export function screenChipHtml(sc, { school = true, showAudience = true, attrs = '' } = {}) {
  const none = !devicesOf(sc).length;
  return `<button type="button" class="sd-chip ${sc?.audience === 'teacher' && showAudience ? 'teacher' : ''} ${none ? 'none' : ''}" ${attrs} title="누가 쓰는지·어떤 기기에서 쓰는지 바꾸기">${esc(screenWhoText(sc, { school, showAudience }))}<i>✏️</i></button>`;
}

// 편집기 화면 줄의 단추 (작게: 아이콘만)
export function screenWhoButtonHtml(sc, { multi = false } = {}) {
  const teacher = multi && sc?.audience === 'teacher';
  const devs = devicesOf(sc);
  const label = `${teacher ? '🧑‍🏫' : ''}${devs.length ? devicesIcons(devs) : teacher ? '' : '📱💻'}`;
  const title = `${teacher ? '선생님 화면(학생에게는 숨김)' : multi ? '학생도 보는 화면' : '이 화면'}${devs.length ? ` · ${devs.map((id) => deviceOf(id).label).join('·')}에서 씀` : ' · 기기를 아직 정하지 않음(모든 크기로 점검)'} — 누르면 누가·어떤 기기에서 쓰는지 바꿔요`;
  return `<button type="button" class="sc-aud sd-who ${teacher ? 'on' : ''} ${devs.length ? '' : 'none'}" data-who-screen="${esc(sc?.id || '')}" title="${esc(title)}">${label}</button>`;
}

// 팝업 안 고르기 칸 (길잡이 팝업·편집기 대화상자 공용). 고른 값은 readPicker 로 읽는다
export function pickerHtml({ audience = 'student', devices = [], showAudience = true, school = true } = {}) {
  const L = audienceLabels(school);
  const on = new Set(normalizeDevices(devices));
  return `<div class="sd-picker">
    ${showAudience ? `<p class="sd-q">누가 쓰나요?</p>
    <div class="sd-seg" role="radiogroup">${['student', 'teacher'].map((a) => `<label class="sd-opt"><input type="radio" name="sd-aud" value="${a}" ${audience === a ? 'checked' : ''}><span>${L[a].icon} ${esc(L[a].label)}</span></label>`).join('')}</div>
    <p class="sd-help">${school ? '선생님 화면은 학생에게 숨겨지고 선생님 숫자로 열어요.' : '관리하는 사람 화면은 쓰는 사람에게 숨겨지고 숫자로 열어요.'}</p>` : ''}
    <p class="sd-q">어떤 기기에서 쓰나요? <small>여러 개 골라도 돼요</small></p>
    <div class="sd-devs">${DEVICES.map((d) => `<label class="sd-opt dev"><input type="checkbox" name="sd-dev" value="${d.id}" ${on.has(d.id) ? 'checked' : ''}><span><b>${d.icon}</b>${esc(d.label)}<small>${esc(d.hint || d.size)}</small></span></label>`).join('')}</div>
    <p class="sd-help">고른 기기 크기에 맞춰 만들고, 그 크기에서만 점검해요. 하나도 안 고르면 모든 크기로 점검해요.</p>
  </div>`;
}

export function readPicker(root) {
  if (!root) return null;
  const aud = root.querySelector('input[name="sd-aud"]:checked')?.value;
  const devices = normalizeDevices([...root.querySelectorAll('input[name="sd-dev"]:checked')].map((x) => x.value));
  return { ...(aud ? { audience: aud } : {}), devices };
}

// 편집기: 가운데 대화상자로 고르기 → { audience?, devices } 또는 null(취소)
export async function pickScreenWho(sc, { multi = false, school = true } = {}) {
  const dlg = await dialog(`${sc?.title || '이 화면'} — 누가·어떤 기기`, pickerHtml({ audience: sc?.audience === 'teacher' ? 'teacher' : 'student', devices: devicesOf(sc), showAudience: multi, school }), '바꾸기');
  return dlg ? readPicker(dlg) : null;
}

// 편집기 화면 줄 단추를 눌렀을 때 (editor.js 는 연결만): 고르기 → 저장 → 알림 → 이미 만든 화면이면 그 기기에 맞게 AI 로 고칠지 묻기
//  layout: 지금 레이아웃 · current: 한 화면 앱일 때 화면(= layout) · save/refresh: 저장·다시 그리기 · files: 영역 파일 · sendEdit: 고치기 요청 보내기
export async function editScreenWho(id, { layout, current, save, refresh, files = {}, sendEdit = null }) {
  const multi = Array.isArray(layout?.screens) && layout.screens.length > 1;
  const sc = multi ? layout.screens.find((s) => s.id === id) : current;
  if (!sc) return;
  const name = (multi ? sc.title || sc.id : layout.name) || '이 화면';
  const v = await pickScreenWho(sc, { multi, school: isSchoolSpec({ title: layout.name, oneLiner: layout.appPrompt }) });
  if (!v) return;
  const msgs = [];
  const wasTeacher = sc.audience === 'teacher';
  const before = devicesOf(sc).join();
  if (v.devices.length) sc.devices = v.devices; else delete sc.devices;
  const changed = devicesOf(sc).join() !== before;
  // 선생님 화면 표시는 예전 🧑‍🏫 단추와 같은 규칙으로 (학생이 볼 화면이 하나는 있어야 함). 기기를 먼저 바꿔 알림 글이 맞게
  if (multi && v.audience && (v.audience === 'teacher') !== wasTeacher) msgs.push(toggleAudience(layout.screens, sc.id));
  await save();
  refresh?.();
  if (changed) msgs.push(v.devices.length ? `“${name}” 화면은 이제 ${devicesText(v.devices)}에서 써요. 점검도 그 크기에서만 해요` : `“${name}” 화면은 기기를 정하지 않았어요. 모든 크기로 점검해요`);
  if (msgs.length) toast(msgs.filter(Boolean).join(' · '));
  if (!wasTeacher && sc.audience === 'teacher') setTeacherPin({ onlyIfMissing: true });
  const built = flatten(sc).some((e) => String(files[e.region.id]?.html || '').trim());
  if (changed && v.devices.length && built && sendEdit && await confirmBox(`“${name}” 화면을 ${devicesText(v.devices)}에 맞게 AI 가 고칠까요?\n다른 화면과 기능은 그대로 둬요.`, '맞게 고치기')) {
    sendEdit(fitRequest(name, v.devices));
  }
}
