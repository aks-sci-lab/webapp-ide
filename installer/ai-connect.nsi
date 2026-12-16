; 💻 "AI 연결" 윈도우 설치 파일 (관리자 권한 없이 내 계정에만 설치)
; 웹 버전 웹앱제작기(인터넷 주소로 쓰는 것)가 이 컴퓨터에 로그인한 구독 AI(Claude Code · Codex · Gemini CLI)를 쓰게 이어 주는
; 작은 프로그램: 윈도우용 Node(npm 포함 — 준비 페이지에서 CLI 를 설치할 때 씀) + webapp-ide-ai-connect.mjs(scripts/ai-bridge.js 를 묶은 것)
; build-ai-connect.sh 가 STAGE(설치할 파일 모음), VERSION, VIVERSION, OUTFILE 을 정해 makensis 를 부른다
; 설치한 웹앱제작기(설치판)와는 따로입니다: 설치판에는 연결 다리가 이미 들어 있어 이것이 필요 없습니다.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

!define APPNAME "AI 연결"
!define FULLNAME "웹앱제작기 AI 연결"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\WebappIDE-AI-Connect"

Name "${FULLNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\WebappIDE-AI-Connect"
InstallDirRegKey HKCU "${REGKEY}" "InstallLocation"
BrandingText "${FULLNAME} ${VERSION}"

VIProductVersion "${VIVERSION}"
VIAddVersionKey /LANG=1042 "ProductName" "${FULLNAME}"
VIAddVersionKey /LANG=1042 "FileDescription" "${FULLNAME} 설치"
VIAddVersionKey /LANG=1042 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1042 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1042 "LegalCopyright" "aks-sci-lab"

!define MUI_ICON "${STAGE}\ai-connect.ico"
!define MUI_UNICON "${STAGE}\ai-connect.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "${FULLNAME} 설치"
!define MUI_WELCOMEPAGE_TEXT "인터넷 주소로 쓰는 웹앱제작기(웹 버전)가 이 컴퓨터에 로그인한 구독 AI(Claude Code · Codex · Gemini CLI)를 쓸 수 있게 이어 주는 작은 프로그램입니다.$\r$\n$\r$\n• 관리자 권한이 필요 없습니다.$\r$\n• 이 컴퓨터 안에서만 열립니다. 다른 기기에서는 들어올 수 없습니다.$\r$\n• AI 는 대화만 합니다 (파일·명령·웹 도구는 꺼 둡니다).$\r$\n• 설치한 웹앱제작기를 쓰신다면 이것은 필요 없습니다 (이미 들어 있어요).$\r$\n$\r$\n[다음]을 눌러 주세요."
!define MUI_FINISHPAGE_TITLE "설치가 끝났습니다"
!define MUI_FINISHPAGE_TEXT "바탕화면의 '${APPNAME} 켜기'를 누르면 준비 페이지가 열립니다. 쓸 AI 를 설치·로그인한 뒤, 웹앱제작기의 ⚙ 설정 → 💻 내 컴퓨터 AI 에서 [연결하기]를 누르세요.$\r$\n$\r$\n끄려면 준비 페이지의 [AI 연결 끄기] 또는 시작 메뉴 → ${APPNAME} → '${APPNAME} 끄기'를 누르세요."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "지금 ${APPNAME} 켜기"
!define MUI_FINISHPAGE_RUN_FUNCTION RunBridge

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"

; 켜져 있는 AI 연결을 끈다 (node.exe 를 바꾸거나 지우기 전에)
; ① 준비 페이지의 [AI 연결 끄기] 와 같은 길 (끄기 스크립트 /quiet) — 웹앱제작기 설치판이 켠 연결 다리는 건드리지 않음
; ② 그래도 이 폴더의 node.exe 가 잡혀 있으면 이 폴더의 node.exe 로 돈 프로그램만 끈다 (설치판 제작기의 node.exe 는 다른 폴더)
; 그 뒤 node.exe 가 풀릴 때까지(최대 10초) 기다린다
!macro StopBridge
  ${If} ${FileExists} "$INSTDIR\${APPNAME} 끄기.vbs"
    nsExec::Exec '"$SYSDIR\wscript.exe" //nologo "$INSTDIR\${APPNAME} 끄기.vbs" /quiet'
    Pop $0
    Sleep 500
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\node\node.exe"
    Delete "$INSTDIR\node\node.exe"
    ${If} ${FileExists} "$INSTDIR\node\node.exe"
      System::Call 'Kernel32::SetEnvironmentVariable(t "WEBAPP_IDE_AIC_NODE", t "$INSTDIR\node\node.exe") i'
      nsExec::Exec 'powershell.exe -NoProfile -NonInteractive -Command "Get-Process -Name node -ErrorAction SilentlyContinue | Where-Object { $$_.Path -eq $$env:WEBAPP_IDE_AIC_NODE } | Stop-Process -Force"'
      Pop $0
    ${EndIf}
  ${EndIf}
  StrCpy $2 0
  ${DoWhile} ${FileExists} "$INSTDIR\node\node.exe"
    Delete "$INSTDIR\node\node.exe"
    ${IfNot} ${FileExists} "$INSTDIR\node\node.exe"
      ${Break}
    ${EndIf}
    IntOp $2 $2 + 1
    ${If} $2 >= 20
      ${Break}
    ${EndIf}
    Sleep 500
  ${Loop}
!macroend

Function RunBridge
  Exec '"$SYSDIR\wscript.exe" //nologo "$INSTDIR\${APPNAME} 켜기.vbs"'
FunctionEnd

Section "install"
  SetShellVarContext current
  !insertmacro StopBridge

  ; 예전 판 파일을 지우고 새로 깐다 (설치한 CLI·로그인·연결 정보는 내 계정 폴더 .webapp-ide 에 있어 그대로)
  RMDir /r "$INSTDIR\node"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"

  ; 바로가기: 바탕화면 + 시작 메뉴
  CreateShortcut "$DESKTOP\${APPNAME} 켜기.lnk" "$SYSDIR\wscript.exe" '//nologo "$INSTDIR\${APPNAME} 켜기.vbs"' "$INSTDIR\ai-connect.ico" 0 SW_SHOWNORMAL "" "웹앱제작기가 이 컴퓨터의 구독 AI 를 쓰게 켜기"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} 켜기.lnk" "$SYSDIR\wscript.exe" '//nologo "$INSTDIR\${APPNAME} 켜기.vbs"' "$INSTDIR\ai-connect.ico" 0 SW_SHOWNORMAL "" "웹앱제작기가 이 컴퓨터의 구독 AI 를 쓰게 켜기"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} 끄기.lnk" "$SYSDIR\wscript.exe" '//nologo "$INSTDIR\${APPNAME} 끄기.vbs"' "$INSTDIR\ai-connect.ico" 0 SW_SHOWNORMAL "" "${APPNAME} 끄기"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} 지우기.lnk" "$INSTDIR\uninstall.exe"

  ; 프로그램 추가/제거 목록에 등록 (내 계정에만)
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${FULLNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "aks-sci-lab"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\ai-connect.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" "$0"
SectionEnd

Section "uninstall"
  SetShellVarContext current
  !insertmacro StopBridge
  Delete "$DESKTOP\${APPNAME} 켜기.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  MessageBox MB_ICONINFORMATION "${FULLNAME}를 지웠습니다.$\r$\n설치한 Claude Code · Codex · Gemini CLI 와 로그인은 그대로 남아 있습니다."
SectionEnd
