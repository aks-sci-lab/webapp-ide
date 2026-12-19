// 📦 내보내기 "파일 하나로 열 수 있나요" 판정이 🛡 보안 점검과 같은 말을 하는지
// (앱 5개 시뮬 2026-12-18 단점 10: 주소를 변수에 담고 <script> 를 코드로 만들어 불러오는 앱이 "인터넷이 없어도 돼요"로 나왔고,
//  보안 점검의 고칠 법은 오프라인 내보내기가 <script src> 만 넣어 준다고 틀리게 안내했음)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { Project } from '../lib/project.js';
import { checkLocalCompatibility } from '../lib/app-verify.js';
import { checkProjectSecurity } from '../lib/security.js';

async function withProject(fn) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'webapp-ide-lc-'));
  try {
    const project = new Project(tmp);
    await project.init({ name: 'LC', regions: [{ id: 'save', title: '저장', x: 0, y: 0, w: 6, h: 4, color: '#5b5bd6' }, { id: 'live', title: '실시간', x: 6, y: 0, w: 6, h: 4, color: '#2f9e44' }] });
    await fn(project);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

test('주소를 변수에 담아 <script> 를 코드로 만들어 불러오면 "인터넷이 필요해요"로 판정한다', async () => {
  await withProject(async (project) => {
    // 4번 앱(엑셀 저장)과 같은 모양
    await project.writeRegion('save', {
      html: '<button id="xlsx">엑셀로 저장</button>', css: '',
      js: `const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
function loadXlsx() { return new Promise((ok, no) => { const tag = document.createElement('script'); tag.src = XLSX_URL; tag.onload = ok; tag.onerror = no; document.head.appendChild(tag); }); }
root.querySelector('#xlsx').addEventListener('click', () => loadXlsx());`,
    }, { backup: false });
    const lc = await checkLocalCompatibility(project);
    assert.equal(lc.status, 'internet-needed');
    assert.equal(lc.canRunLocally, true, '파일 하나로 열리기는 한다 (경고)');
    const hit = lc.issues.find((i) => i.region === 'save' && i.kind === 'external-cdn');
    assert.ok(hit, JSON.stringify(lc.issues));
    assert.match(hit.detail, /cdn\.sheetjs\.com/);
    assert.match(hit.fix, /인터넷 없이도/);

    // 🛡 보안 점검의 고칠 법: 오프라인 내보내기가 실제로 하는 일대로
    const sec = await checkProjectSecurity(project);
    const f = sec.findings.find((x) => x.category === 'external' && x.region === 'save');
    assert.ok(f);
    assert.equal(f.host, 'cdn.sheetjs.com');
    assert.equal(f.net, 'script');
    assert.doesNotMatch(f.fix, /<script src> 만 넣어 줍니다/);
    assert.match(f.fix, /글자 그대로 적힌/);
  });
});

test('import("https://…")·변수에 담은 주소로 묻기도 잡고, 같은 곳을 두 번 적지 않으며, 바깥을 쓰지 않는 앱은 그대로 "인터넷이 없어도 돼요"', async () => {
  await withProject(async (project) => {
    await project.writeRegion('save', { html: '<p>점수</p>', css: '', js: 'root.querySelector("p").textContent = String(1 + 2);' }, { backup: false });
    const pure = await checkLocalCompatibility(project);
    assert.equal(pure.status, 'local-ready');
    assert.deepEqual(pure.issues, []);

    await project.writeRegion('live', {
      html: '<div id="list"></div>', css: '',
      js: `const BASE = 'https://db.example-school.kr';
async function start() { const lib = await import('https://esm.sh/some-realtime-lib@2'); const r = await fetch(BASE + '/rest/v1/answers'); return [lib, r]; }
fetch('https://api.example-school.kr/v1/ping');
start();`,
    }, { backup: false });
    const lc = await checkLocalCompatibility(project);
    assert.equal(lc.status, 'internet-needed');
    const live = lc.issues.filter((i) => i.region === 'live');
    assert.ok(live.some((i) => i.kind === 'external-cdn' && /esm\.sh/.test(i.detail)), JSON.stringify(live));
    assert.ok(live.some((i) => i.kind === 'external-api' && /db\.example-school\.kr/.test(i.detail)), JSON.stringify(live));
    assert.equal(live.filter((i) => /api\.example-school\.kr/.test(i.detail)).length, 1, '글자 찾기가 이미 잡은 곳은 한 번만');
  });
});
