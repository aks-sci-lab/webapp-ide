// 잠금이 있는 두 화면 앱 (시험용): "준비" 화면에서 세 가지를 모두 체크해야 "측정" 화면으로 넘어간다.
// 2026-12-22 진짜 AI 검증에서 ✅ 점검이 헛경보를 낸 앱(용수철 진동 실험)의 뼈대를 그대로 줄인 것:
//  - 조건을 채우기 전에 다른 화면으로 가면 앱이 준비 화면으로 돌려보낸다 (점검이 "빈 화면"으로 봤음)
//  - 닫힌 팝업 창·접힌 칸 안에 단추가 있다 (기본 시험이 "처음부터 보여야 한다"고 검사했음)
//  - 고르기 상자의 보기 값이 열 때마다 달라진다 (점검 순서가 보이는 글로 골라야 함)
// (test/ 아래 .js 는 모두 시험으로 실행되므로 이 파일은 불러오기만 해서는 아무 일도 하지 않는다)
export const grid = { cols: 12, rows: 8, gap: 8, fill: true, rowHeight: 60 };
export const layout = {
  name: '잠금 앱', mode: 'grid', grid,
  screens: [
    { id: 'prep', title: '준비', grid, regions: [{ id: 'prep-safety', title: '안전 확인', x: 0, y: 0, w: 12, h: 8 }] },
    { id: 'measure', title: '측정', grid, regions: [{ id: 'measure-form', title: '빌려주기', x: 0, y: 0, w: 12, h: 8 }] },
  ],
};
export const box = ':scope { height: 100%; background: #fff; }';
export const SAFETY_HTML = `<h2>안전 확인</h2>
<label><input type="checkbox" id="ps-1"> 보안경을 썼어요</label>
<label><input type="checkbox" id="ps-2"> 추를 살살 걸어요</label>
<label><input type="checkbox" id="ps-3"> 발 위에 떨어뜨리지 않아요</label>
<input type="date" id="ps-date">
<button type="button" id="ps-go">측정하러 가기</button>
<button type="button" id="ps-help">도움말</button>
<dialog id="ps-dlg"><h3>도움말</h3><button type="button" id="ps-dlg-ok">확인</button></dialog>
<details id="ps-more"><summary>더 보기</summary><button type="button" id="ps-more-btn">자세히</button></details>`;
// 세 가지를 모두 체크하기 전에는 다른 화면으로 못 간다 (앱의 화면 잠금)
export const SAFETY_JS = `const boxes = [...root.querySelectorAll('input[type=checkbox]')];
const ok = () => boxes.every((b) => b.checked);
app.on('screen:change', (s) => { if (s !== 'prep' && !ok()) setTimeout(() => app.navigate('prep'), 0); });
root.querySelector('#ps-go').addEventListener('click', () => app.navigate('measure'));
root.querySelector('#ps-help').addEventListener('click', () => root.querySelector('#ps-dlg').showModal());`;
export const FORM_HTML = `<h2>빌려주기</h2>
<select id="mf-item"></select>
<button type="button" id="mf-add">빌려주기</button>
<p id="mf-msg"></p>`;
// 보기 값은 열 때마다 달라지는 번호 (점검 순서는 보이는 글로 골라야 한다)
export const FORM_JS = `const items = [{ id: 'k' + Math.random().toString(36).slice(2), name: '비커' }, { id: 'k' + Math.random().toString(36).slice(2), name: '스탠드' }];
const sel = root.querySelector('#mf-item');
sel.innerHTML = '<option value="">기구를 골라 주세요</option>' + items.map((i) => '<option value="' + i.id + '">' + i.name + ' (남은 6)</option>').join('');
root.querySelector('#mf-add').addEventListener('click', () => {
  const it = items.find((i) => i.id === sel.value);
  root.querySelector('#mf-msg').textContent = it ? it.name + ' 빌려줌' : '기구를 골라 주세요';
});`;

// 세 가지를 체크하는 점검 단계
export const unlock = ['#ps-1', '#ps-2', '#ps-3'].map((selector) => ({ action: 'click', selector, value: '' }));
