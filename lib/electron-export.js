// 일렉트론(Electron) 데스크톱 앱 내보내기 모듈
// 프로젝트의 빌드된 HTML 을 감싸는 완전한 Electron 앱(dist/electron/)을 생성하고,
// 필요 시 electron-builder 로 Windows 단일 .exe(portable) 파일까지 자동 빌드한다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

function sanitizePkgName(name) {
  const ascii = String(name || 'webapp')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii || 'webapp-desktop';
}

function buildMainCjs({ title, width = 1280, height = 840 }) {
  return `// Electron 메인 프로세스 — 내장 로컬 HTTP 서버로 앱을 열어 file:// 제약을 없앤다
const { app, BrowserWindow, shell, dialog } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const APP_HTML = path.join(__dirname, 'app', 'index.html');
let server = null;
let mainWindow = null;

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const html = fs.readFileSync(APP_HTML, 'utf8');
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(\`http://127.0.0.1:\${addr.port}/\`);
    });
  });
}

async function createWindow() {
  const url = await startLocalServer();
  mainWindow = new BrowserWindow({
    width: ${width},
    height: ${height},
    minWidth: 900,
    minHeight: 600,
    title: ${JSON.stringify(title)},
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\\/\\//i.test(target) && !target.startsWith('http://127.0.0.1')) {
      shell.openExternal(target);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // 블루투스(BLE)·시리얼 장치 고르기: 크롬은 자체 선택 창이 있지만 Electron 에는 없어서 간단한 목록 창을 띄운다
  let btPick = null;
  mainWindow.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    if (btPick) { btPick.devices = devices; btPick.callback = callback; return; }
    btPick = { devices, callback };
    // 근처 장치가 다 보일 때까지 잠깐 모은 뒤 고르게 한다
    setTimeout(async () => {
      const pick = btPick;
      const list = pick.devices.slice(0, 12);
      if (!list.length) {
        btPick = null;
        pick.callback('');
        dialog.showMessageBox(mainWindow, { type: 'info', title: '블루투스', message: '근처에서 블루투스 장치를 찾지 못했어요', detail: '장치 전원을 켜고 가까이 둔 뒤 다시 해 보세요.' });
        return;
      }
      const res = await dialog.showMessageBox(mainWindow, { type: 'question', title: '블루투스 장치 고르기', message: '연결할 장치를 고르세요', buttons: list.map((d) => d.deviceName || d.deviceId).concat('취소'), cancelId: list.length, noLink: true });
      btPick = null;
      pick.callback(res.response < list.length ? list[res.response].deviceId : '');
    }, 4000);
  });
  const ses = mainWindow.webContents.session;
  ses.setPermissionCheckHandler(() => true);
  ses.on('select-serial-port', (event, ports, _wc, callback) => {
    event.preventDefault();
    const list = ports.slice(0, 12);
    if (!list.length) {
      callback('');
      dialog.showMessageBox(mainWindow, { type: 'info', title: '시리얼', message: '연결할 시리얼 포트가 없어요', detail: 'USB 케이블을 꽂거나, HC-06 은 먼저 Windows 블루투스 설정에서 페어링하세요.' });
      return;
    }
    dialog.showMessageBox(mainWindow, { type: 'question', title: '시리얼 포트 고르기', message: '연결할 포트를 고르세요', buttons: list.map((p) => (p.displayName || p.portName || p.portId) + (p.displayName && p.portName ? ' (' + p.portName + ')' : '')).concat('취소'), cancelId: list.length, noLink: true })
      .then((res) => callback(res.response < list.length ? list[res.response].portId : ''));
  });

  mainWindow.webContents.on('before-input-event', (_ev, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
    }
  });

  await mainWindow.loadURL(url);
}

app.whenReady().then(() => {
  createWindow().catch((err) => {
    console.error('Electron 창 생성 실패:', err);
    app.quit();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  try { server?.close(); } catch {}
  if (process.platform !== 'darwin') app.quit();
});
`;
}

function buildPreloadCjs(version) {
  return `const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('electronApp', {
  isElectron: true,
  platform: process.platform,
  version: ${JSON.stringify(version)},
});
`;
}

function sanitizeFileBase(name, fallback = 'webapp') {
  const cleaned = String(name || '')
    .replace(/\.exe$|\.html?$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function buildPackageJson({ projectName, productName, fileName }) {
  const pkgName = sanitizePkgName(projectName);
  const safeProduct = sanitizeFileBase(fileName || productName || projectName, 'WebApp');
  return JSON.stringify({
    name: pkgName,
    productName: safeProduct,
    version: '1.0.0',
    author: '웹앱제작기',
    description: `${safeProduct} — 웹앱제작기 Electron 데스크톱 앱`,
    main: 'main.cjs',
    private: true,
    scripts: {
      start: 'electron .',
      'build:win': 'electron-builder --win portable --config.win.signAndEditExecutable=false',
      'build:win-setup': 'electron-builder --win nsis --config.win.signAndEditExecutable=false',
    },
    devDependencies: {
      electron: '^33.2.0',
      'electron-builder': '^25.1.8',
    },
    build: {
      appId: `com.webappide.${pkgName.replace(/[^a-z0-9]/g, '') || 'app'}`,
      productName: safeProduct,
      directories: {
        output: '../electron-dist',
      },
      files: ['main.cjs', 'preload.cjs', 'app/**/*'],
      win: {
        target: ['portable'],
        artifactName: `${safeProduct}.exe`,
        signAndEditExecutable: false,
      },
    },
  }, null, 2);
}

function buildRunBat() {
  return `@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node_modules\\electron" (
  echo [Electron] 최초 실행 준비 중... npm install 을 진행합니다.
  call npm install
  if errorlevel 1 (
    echo npm install 실패. Node.js 설치 및 인터넷 연결을 확인하세요.
    pause
    exit /b 1
  )
)
echo [Electron] 데스크톱 앱을 실행합니다...
call npm start
`;
}

function buildExeBat() {
  return `@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node_modules\\electron-builder" (
  echo [Electron] 빌드 도구 설치 중... npm install 을 진행합니다.
  call npm install
  if errorlevel 1 (
    echo npm install 실패. Node.js 설치 및 인터넷 연결을 확인하세요.
    pause
    exit /b 1
  )
)
echo [Electron] Windows 단일 실행 파일(.exe)을 빌드합니다...
call npm run build:win
if errorlevel 1 (
  echo 빌드 실패. 위 오류 메시지를 확인하세요.
  pause
  exit /b 1
)
echo 완료! 상위 electron-dist 폴더에서 .exe 파일을 확인하세요.
explorer "..\\electron-dist"
`;
}

function buildReadme({ productName }) {
  return `${productName} — Electron 데스크톱 앱 내보내기 안내
==================================================

1. 바로 실행하기
   - "실행하기.bat" 를 더블클릭하면 Electron 창으로 앱이 열립니다.
   - (최초 1회만 npm install 로 Electron 패키지를 내려받습니다.)

2. Windows 단일 .exe 파일 만들기
   - "EXE 빌드하기.bat" 를 더블클릭하면 상위 "electron-dist" 폴더에
     설치 없이 바로 실행되는 portable .exe 파일이 생성됩니다.

3. 구성 파일
   - app/index.html : 빌드된 웹앱 전체 (모든 화면 포함)
   - main.cjs       : Electron 메인 프로세스 (내장 로컬 서버로 file:// 제약 해결)
   - preload.cjs    : 안전한 브리지 스크립트
   - package.json   : Electron 및 electron-builder 설정
`;
}

export async function exportElectronProject({ distDir, projectName, productName, fileName, html }) {
  const electronDir = path.join(distDir, 'electron');
  const appDir = path.join(electronDir, 'app');
  await fs.mkdir(appDir, { recursive: true });

  const title = sanitizeFileBase(fileName || productName || projectName, '웹앱');
  const files = [
    [path.join(appDir, 'index.html'), html],
    [path.join(electronDir, 'package.json'), buildPackageJson({ projectName, productName: title, fileName: title })],
    [path.join(electronDir, 'main.cjs'), buildMainCjs({ title })],
    [path.join(electronDir, 'preload.cjs'), buildPreloadCjs('1.0.0')],
    [path.join(electronDir, '실행하기.bat'), buildRunBat()],
    [path.join(electronDir, 'EXE 빌드하기.bat'), buildExeBat()],
    [path.join(electronDir, 'README.txt'), buildReadme({ productName: title })],
  ];

  for (const [fp, content] of files) {
    await fs.writeFile(fp, content, 'utf8');
  }

  return {
    electronDir,
    appHtmlPath: path.join(appDir, 'index.html'),
    exeOutDir: path.join(distDir, 'electron-dist'),
    bytes: Buffer.byteLength(html, 'utf8'),
    files: files.map(([fp]) => path.relative(electronDir, fp).replaceAll('\\', '/')),
  };
}

function runProc(cmd, args, { cwd, env = {}, timeoutMs = 600000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false', ...env },
      windowsHide: true,
      shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd),
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error(`시간 초과 (${Math.round(timeoutMs / 1000)}초)`));
    }, timeoutMs);
    child.stdout?.on('data', (d) => { out += d.toString(); if (out.length > 20000) out = out.slice(-20000); });
    child.stderr?.on('data', (d) => { err += d.toString(); if (err.length > 20000) err = err.slice(-20000); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ out, err });
      else {
        const combined = `${out}\n${err}`.trim();
        reject(new Error((combined || `종료 코드 ${code}`).slice(-800)));
      }
    });
  });
}

// 웹앱제작기가 내보낸 Electron 폴더인지 확인: 다른 package.json 이 있는 폴더에서 npm install(설치 스크립트 실행)을 하지 않게
export function isOwnElectronPackage(pkg) {
  if (!pkg || typeof pkg !== 'object') return false;
  if (pkg.author !== '웹앱제작기' || pkg.main !== 'main.cjs') return false;
  const scripts = Object.keys(pkg.scripts || {});
  if (scripts.some((k) => !['start', 'build:win', 'build:win-setup'].includes(k))) return false;
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}), ...(pkg.optionalDependencies || {}) };
  return Object.keys(deps).every((k) => ['electron', 'electron-builder'].includes(k));
}

export async function buildElectronExe(electronDir) {
  let pkg = null;
  try { pkg = JSON.parse(await fs.readFile(path.join(electronDir, 'package.json'), 'utf8')); } catch {}
  if (!isOwnElectronPackage(pkg)) throw new Error('웹앱제작기가 내보낸 Electron 폴더가 아닙니다. 먼저 Electron 앱 패키지를 다시 내보내세요');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const builderCli = path.join(electronDir, 'node_modules', 'electron-builder', 'cli.js');
  const hasBuilder = await fs.access(builderCli).then(() => true).catch(() => false);
  if (!hasBuilder) {
    await runProc(npmCmd, ['install', '--no-audit', '--no-fund'], { cwd: electronDir });
  }
  await runProc(process.execPath, [builderCli, '--win', 'portable', '--config.win.signAndEditExecutable=false'], { cwd: electronDir });
  const candidates = [
    path.resolve(electronDir, '..', 'electron-dist'),
    path.join(electronDir, 'dist'),
  ];
  for (const outDir of candidates) {
    const entries = await fs.readdir(outDir).catch(() => []);
    const exe = entries.find((f) => /\.exe$/i.test(f));
    if (exe) {
      const exePath = path.join(outDir, exe);
      const st = await fs.stat(exePath);
      return { exeName: exe, exePath, outDir, bytes: st.size };
    }
  }
  throw new Error('빌드는 완료되었으나 electron-dist 폴더에서 .exe 파일을 찾지 못했습니다');
}
