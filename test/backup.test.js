// 📦 앱을 파일로 저장(백업)·파일에서 불러오기 (lib/backup.js).
// 웹 버전은 만든 앱이 그 브라우저 저장 공간에만 있어서, 이 파일이 "브라우저 밖에 남기는" 거의 유일한 길입니다.
// 설치판↔웹 버전·다른 컴퓨터로 옮길 때도 씁니다. 그래서 ① 저장한 것을 그대로 다시 불러올 수 있는지
// ② 남이 만든(또는 망가진) 백업 파일이 앱 폴더 밖에 쓰거나 빼야 할 폴더를 되살리지 못하는지
// ③ 같은 이름이 있으면 덮어쓰지 않고 새 이름으로 들어오는지를 봅니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeBackup, checkBackup, restoreApps, uniqueAppName, uniqueTitle, isEmptyApp, isUntouchedDefaultApp, safeAppName, backupFileName, BACKUP_FORMAT } from '../lib/backup.js';

const tmpDirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `backup-${name}-`)); tmpDirs.push(d); return d; };
test.after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

function writeApp(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const f = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
  }
}

test('백업: 저장한 앱을 그대로 다시 불러온다 (그림 같은 파일도, 빼는 폴더는 빼고)', async () => {
  const projects = tmp('src');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 255]);
  writeApp(path.join(projects, '실험 기록장'), {
    'layout.json': JSON.stringify({ name: '실험 기록장', regions: [{ id: 'main' }] }),
    'regions/main/view.html': '<h2>오늘 실험</h2>',
    'regions/main/script.js': "root.querySelector('h2').textContent = '측정';",
    'shared/global.css': ':root { --primary: #0f9d6b; }',
    'assets/logo.png': png,
    '.history/main/1.json': '{"old":true}',
    'dist/index.html': '<html>내보낸 파일</html>',
    '.snapshots/a1/meta.json': '{"auto":false}',
    '.snapshots/a1/layout.json': '{}',
  });
  // 저절로 만든 되돌릴 지점은 최근 5개만
  for (let i = 0; i < 8; i++) writeApp(path.join(projects, '실험 기록장', '.snapshots', `b${i}`), { 'meta.json': '{"auto":true}' });

  const data = await makeBackup({ projectsDir: projects, names: ['실험 기록장'] });
  assert.equal(data.format, BACKUP_FORMAT);
  const app = data.apps[0];
  assert.equal(app.title, '실험 기록장');
  assert.equal(app.files['regions/main/view.html'], '<h2>오늘 실험</h2>');
  assert.deepEqual(Object.keys(app.files['assets/logo.png']), ['base64'], '글이 아닌 파일은 base64 로');
  assert.ok(!Object.keys(app.files).some((k) => k.startsWith('.history/') || k.startsWith('dist/')), '바뀐 기록·내보낸 파일은 빼요');
  const snaps = new Set(Object.keys(app.files).filter((k) => k.startsWith('.snapshots/')).map((k) => k.split('/')[1]));
  assert.ok(snaps.has('a1'), '직접 만든 되돌릴 지점은 남겨요');
  assert.deepEqual([...snaps].filter((s) => s.startsWith('b')).sort(), ['b3', 'b4', 'b5', 'b6', 'b7']);

  // JSON 글로 오갔다가(내려받기 → 불러오기) 다시 쓴다
  const dest = tmp('dest');
  const restored = await restoreApps({ projectsDir: dest, data: JSON.parse(JSON.stringify(data)), existing: [] });
  assert.deepEqual(restored.map((r) => r.name), ['실험 기록장']);
  const back = path.join(dest, '실험 기록장');
  assert.equal(fs.readFileSync(path.join(back, 'regions/main/script.js'), 'utf8'), "root.querySelector('h2').textContent = '측정';");
  assert.deepEqual(fs.readFileSync(path.join(back, 'assets/logo.png')), png);
  assert.ok(!fs.existsSync(path.join(back, '.history')));
  assert.ok(!fs.readdirSync(dest).some((n) => n.startsWith('.restoring-')), '임시 폴더가 남지 않아요');
});

test('백업 불러오기: 같은 이름이 있으면 덮어쓰지 않고 " 2" 를 붙인다', async () => {
  const dest = tmp('dup');
  writeApp(path.join(dest, '출석부'), { 'layout.json': '{"name":"원래 것"}' });
  const data = { format: BACKUP_FORMAT, version: 1, apps: [
    { name: '출석부', title: '출석부', files: { 'layout.json': '{"name":"불러온 것"}' } },
    { name: '출석부', title: '출석부', files: { 'layout.json': '{"name":"하나 더"}' } },
  ] };
  const restored = await restoreApps({ projectsDir: dest, data, existing: ['출석부'] });
  assert.deepEqual(restored.map((r) => r.name), ['출석부 2', '출석부 3']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dest, '출석부', 'layout.json'), 'utf8')).name, '원래 것');
  // 목록에는 없지만 폴더가 이미 있는 이름도 피한다
  fs.mkdirSync(path.join(dest, '숨은 앱'));
  const r2 = await restoreApps({ projectsDir: dest, data: { format: BACKUP_FORMAT, version: 1, apps: [{ name: '숨은 앱', files: { 'layout.json': '{}' } }] }, existing: [] });
  assert.equal(r2[0].name, '숨은 앱 2');
  // 큰·작은 글자만 다른 이름은 같은 이름으로 본다 (윈도우 폴더)
  assert.equal(uniqueAppName('Lab', ['lab']), 'Lab 2');
  assert.equal(safeAppName('../../etc'), 'etc');
  assert.equal(safeAppName('🧪'), '');
  assert.match(backupFileName('a/b:c'), /^a b c-백업-\d{4}-\d{2}-\d{2}\.json$/);
});

// 2026-12-22 진짜 AI 검증: "모두 파일로 저장"에 처음 켜면 생기는 빈 기본 앱(my-app)이 함께 실려 불러오는 쪽에 "my-app 2" 가 늘었고,
// 같은 앱을 다시 불러오면 제목이 똑같은 카드가 둘 생겨 작은 폴더 이름 줄로만 가려야 했다
test('백업: 아직 아무것도 만들지 않은 빈 앱은 "모두 저장"에 넣지 않고, 불러올 때도 건너뛴다', async () => {
  const fresh = { 'layout.json': JSON.stringify({ name: '내 웹앱', appPrompt: '', mode: 'grid', grid: { cols: 12, rows: 12 }, regions: [] }), 'AGENTS.md': '# 안내', 'shared/global.css': '', 'shared/app.js': '', 'shared/head.html': '' };
  assert.equal(isEmptyApp(fresh), true, '처음 켜면 생기는 기본 앱');
  assert.equal(isEmptyApp({ ...fresh, 'workflow.json': '{"step":1,"workload":""}', '.chat-memory.json': '{"items":[],"prs":[]}' }), true, '열어 보기만 한 앱');
  // 무엇이든 만들기 시작했으면 빈 앱이 아니다
  assert.equal(isEmptyApp({ ...fresh, 'layout.json': JSON.stringify({ name: '출석부', regions: [{ id: 'a', title: '명단', x: 0, y: 0, w: 12, h: 6 }] }) }), false, '칸이 있다');
  assert.equal(isEmptyApp({ ...fresh, 'layout.json': JSON.stringify({ name: '출석부', regions: [], screens: [{ id: 's1', regions: [{ id: 'a' }] }] }) }), false, '화면 안에 칸이 있다');
  assert.equal(isEmptyApp({ ...fresh, 'layout.json': JSON.stringify({ name: '출석부', appPrompt: '우리 반 출석부', regions: [] }) }), false, '앱 설명을 적었다');
  assert.equal(isEmptyApp({ ...fresh, 'regions/a/view.html': '<p>안녕</p>' }), false, '칸 코드가 있다');
  assert.equal(isEmptyApp({ ...fresh, 'workflow.json': '{"workload":"용수철 실험 앱"}' }), false, '만들 앱을 적어 두었다');
  assert.equal(isEmptyApp({ ...fresh, 'guide.json': '{"spec":{"title":"대여 장부"}}' }), false, '길잡이 요청서가 있다');
  assert.equal(isEmptyApp({ ...fresh, '.chat-memory.json': '{"items":[{"kind":"user","text":"안녕"}]}' }), false, '대화가 있다');
  assert.equal(isEmptyApp({ ...fresh, 'decisions.md': '- 버튼은 크게' }), false, '결정 메모가 있다');
  assert.equal(isEmptyApp({ 'layout.json': '{깨짐' }), false, '읽지 못한 앱을 빈 앱이라고 단정하지 않는다');

  // 빼는 것은 손대지 않은 "기본" 앱뿐: 사람이 이름을 지어 준 앱은 아직 비어 있어도 남긴다 (이름도 사람이 넣은 것)
  const named = { ...fresh, 'layout.json': JSON.stringify({ name: '실험 기록장', appPrompt: '', regions: [] }) };
  assert.equal(isEmptyApp(named), true);
  assert.equal(isUntouchedDefaultApp(named, '실험 기록장'), false, '이름을 지어 준 빈 앱');
  assert.equal(isUntouchedDefaultApp(fresh, 'my-app'), true);
  assert.equal(isUntouchedDefaultApp({ ...fresh, 'layout.json': JSON.stringify({ name: '내 웹앱 2', regions: [] }) }, 'my-app 2'), true, '불러오며 숫자가 붙은 기본 앱');
  assert.equal(isUntouchedDefaultApp({ ...fresh, 'decisions.md': '- 버튼은 크게' }, 'my-app'), false, '기본 이름이어도 손댄 앱');

  // 모두 저장: 빈 기본 앱은 빠지고, 무엇을 뺐는지 알려 준다 (파일에는 적지 않음). 앱 하나만 저장할 때는 빈 앱도 그대로
  const src = tmp('empty-src');
  writeApp(path.join(src, 'my-app'), fresh);
  writeApp(path.join(src, '실험 기록장'), named);
  assert.deepEqual((await makeBackup({ projectsDir: src, names: ['my-app', '실험 기록장'], skipEmpty: true })).apps.map((a) => a.name), ['실험 기록장']);
  writeApp(path.join(src, '출석부'), { 'layout.json': JSON.stringify({ name: '우리 반 출석부', regions: [{ id: 'a', title: '명단', x: 0, y: 0, w: 12, h: 6 }] }), 'regions/a/view.html': '<p>명단</p>' });
  const all = await makeBackup({ projectsDir: src, names: ['my-app', '출석부'], skipEmpty: true });
  assert.deepEqual(all.apps.map((a) => a.name), ['출석부']);
  assert.deepEqual(all.skipped, ['my-app']);
  assert.equal('skipped' in JSON.parse(JSON.stringify(all)), false);
  assert.deepEqual((await makeBackup({ projectsDir: src, names: ['my-app'] })).apps.map((a) => a.name), ['my-app']);

  // 불러오기: 예전 판이 만든 파일(빈 앱이 섞임)에서는 빈 앱을 건너뛴다. 빈 앱만 든 파일은 그대로 불러온다
  const old = await makeBackup({ projectsDir: src, names: ['my-app', '출석부'] });
  const dest = tmp('empty-dest');
  writeApp(path.join(dest, 'my-app'), fresh);
  const restored = await restoreApps({ projectsDir: dest, data: JSON.parse(JSON.stringify(old)), existing: ['my-app'], existingTitles: ['내 웹앱'] });
  assert.deepEqual(restored.map((r) => r.name), ['출석부']);
  assert.equal(restored.skippedEmpty, 1);
  assert.deepEqual(fs.readdirSync(dest).sort(), ['my-app', '출석부'], '"my-app 2" 가 생기지 않는다');
  const onlyEmpty = await restoreApps({ projectsDir: dest, data: JSON.parse(JSON.stringify(await makeBackup({ projectsDir: src, names: ['my-app'] }))), existing: ['my-app', '출석부'], existingTitles: [] });
  assert.deepEqual(onlyEmpty.map((r) => r.name), ['my-app 2']);
  assert.equal(onlyEmpty.skippedEmpty, 0);
});

test('백업 불러오기: 같은 제목의 앱이 있으면 불러온 앱의 제목에도 숫자를 붙여 목록에서 가려 볼 수 있게 한다', async () => {
  assert.equal(uniqueTitle('용수철 진동 실험', []), '용수철 진동 실험');
  assert.equal(uniqueTitle('용수철 진동 실험', ['용수철 진동 실험']), '용수철 진동 실험 2');
  assert.equal(uniqueTitle('용수철 진동 실험', ['용수철 진동 실험', ' 용수철 진동 실험 2 ']), '용수철 진동 실험 3');
  assert.equal(uniqueTitle('Lab', ['lab']), 'Lab 2', '큰·작은 글자만 다른 제목도 같은 제목');
  assert.equal(uniqueTitle('', ['']), '');
  const long = '가'.repeat(60);
  assert.equal(uniqueTitle(long, [long]).length, 60, '60자를 넘기지 않는다');

  const dest = tmp('title');
  const app = (title) => ({ 'layout.json': JSON.stringify({ name: title, regions: [{ id: 'a', title: '기록', x: 0, y: 0, w: 12, h: 6 }] }), 'regions/a/view.html': '<p>기록</p>' });
  writeApp(path.join(dest, '용수철'), app('용수철 진동 실험'));
  const data = { format: BACKUP_FORMAT, version: 1, apps: [
    { name: '용수철', title: '용수철 진동 실험', files: app('용수철 진동 실험') },
    { name: '대여', title: '실험 기구 대여 장부', files: app('실험 기구 대여 장부') },
    { name: '용수철', title: '용수철 진동 실험', files: app('용수철 진동 실험') },
  ] };
  const restored = await restoreApps({ projectsDir: dest, data, existing: ['용수철'], existingTitles: ['용수철 진동 실험'] });
  assert.deepEqual(restored.map((r) => [r.name, r.title]), [['용수철 2', '용수철 진동 실험 2'], ['대여', '실험 기구 대여 장부'], ['용수철 3', '용수철 진동 실험 3']]);
  const nameOf = (dir) => JSON.parse(fs.readFileSync(path.join(dest, dir, 'layout.json'), 'utf8')).name;
  assert.equal(nameOf('용수철'), '용수철 진동 실험', '원래 앱은 그대로');
  assert.equal(nameOf('용수철 2'), '용수철 진동 실험 2', '앱 맨 위 제목(layout.json)도 함께 바뀐다');
  assert.equal(nameOf('대여'), '실험 기구 대여 장부', '겹치지 않는 제목은 그대로');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dest, '용수철 2', 'layout.json'), 'utf8')).regions.length, 1, '배치는 그대로');
});

test('백업 불러오기: 앱 폴더 밖에 쓰거나 빼는 폴더를 되살리는 자리는 건너뛰고, 틀린 파일은 쉬운 말로 알린다', async () => {
  const dest = tmp('evil');
  const data = { format: BACKUP_FORMAT, version: 1, apps: [{ name: '앱', files: {
    'layout.json': '{"name":"앱"}',
    '../밖.txt': '위로 올라가기',
    '/etc/x': '절대 자리',
    'a\\b.txt': '역슬래시',
    'regions/../../밖2.txt': '사이에 ..',
    '.history/x.json': '빼는 폴더',
    'node_modules/x.js': '빼는 폴더',
    'ok/좋은 파일.txt': '괜찮음',
    'bad.bin': { base64: '!!!' },
  } }] };
  const ok = checkBackup(data)[0];
  assert.deepEqual(Object.keys(ok.files).sort(), ['layout.json', 'ok/좋은 파일.txt']);
  await restoreApps({ projectsDir: path.join(dest, 'projects'), data, existing: [] });
  assert.deepEqual(fs.readdirSync(dest), ['projects'], '앱 폴더 밖에는 아무것도 생기지 않아요');
  assert.ok(fs.existsSync(path.join(dest, 'projects', '앱', 'ok', '좋은 파일.txt')));

  assert.throws(() => checkBackup({ hello: 1 }), /웹앱제작기 백업 파일이 아니에요/);
  assert.throws(() => checkBackup({ format: BACKUP_FORMAT, version: 99, apps: [] }), /더 새 판/);
  assert.throws(() => checkBackup({ format: BACKUP_FORMAT, version: 1, apps: [] }), /앱이 없어요/);
  assert.throws(() => checkBackup({ format: BACKUP_FORMAT, version: 1, apps: [{ name: 'x', files: { 'a.txt': '1' } }] }), /layout\.json/);
});
