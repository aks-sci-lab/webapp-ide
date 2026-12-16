; 웹앱제작기 윈도우 설치 파일 (관리자 권한 없이 내 계정에만 설치)
; build.sh 가 STAGE(설치할 파일 모음), VERSION, OUTFILE 을 정해 makensis 를 부른다
; 새 판으로 바꿀 때(제작기가 받아 둔 설치 파일을 "웹앱제작기 실행.vbs" 가 /update 로 돌림)는
; 처음·끝 화면 없이 진행 막대만 보이고 저절로 닫힌다. 제작기를 다시 켜는 것은 실행 스크립트가 한다 (lib/updater.js)
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

!define APPNAME "웹앱제작기"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\WebappIDE"

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\WebappIDE"
InstallDirRegKey HKCU "${REGKEY}" "InstallLocation"
BrandingText "${APPNAME} ${VERSION}"

VIProductVersion "${VIVERSION}"
VIAddVersionKey /LANG=1042 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1042 "FileDescription" "${APPNAME} 설치"
VIAddVersionKey /LANG=1042 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1042 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1042 "LegalCopyright" "aks-sci-lab"

!define MUI_ICON "${STAGE}\app.ico"
!define MUI_UNICON "${STAGE}\app.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "${APPNAME} 설치"
!define MUI_WELCOMEPAGE_TEXT "코딩을 몰라도 눌러서 웹앱을 만드는 ${APPNAME}를 이 컴퓨터에 설치합니다.$\r$\n$\r$\n• 관리자 권한이 필요 없습니다.$\r$\n• 따로 깔아야 할 프로그램(Node 등)이 없습니다. 모두 함께 들어 있습니다.$\r$\n• 만든 앱은 '문서\웹앱제작기' 폴더에 저장되어, 다시 설치하거나 지워도 남습니다.$\r$\n$\r$\n[다음]을 눌러 주세요."
!define MUI_FINISHPAGE_TITLE "설치가 끝났습니다"
!define MUI_FINISHPAGE_TEXT "바탕화면의 '${APPNAME}' 아이콘을 두 번 누르면 브라우저에 ${APPNAME}가 열립니다.$\r$\n$\r$\n다 쓴 뒤 끄려면 시작 메뉴 → ${APPNAME} → '${APPNAME} 끄기'를 누르세요."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "지금 ${APPNAME} 열기"
!define MUI_FINISHPAGE_RUN_FUNCTION RunApp

Var IsUpdate ; 1 이면 새 판으로 바꾸는 중 (/update)

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipInUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_SHOW UpdateHeader
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipInUpdate
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"

; 켜져 있는 웹앱제작기 서버를 끈다 (파일을 바꾸거나 지우기 전에)
; - 잠금 파일(.pid)의 번호는 끝난 프로그램의 번호를 윈도우가 다른 프로그램에 다시 줬을 수 있어 node.exe 일 때만 끈다
; - 직접 설치·지우기에서는 그 아래에서 돌던 것(제작기가 띄운 구독 CLI 등)까지 함께 끈다(/T).
;   새 판으로 바꿀 때(/update)는 이 설치 파일이 제작기 아래에서 띄워졌을 수 있어 /T 를 쓰지 않는다 (자기 자신을 끄지 않게)
; - 그 뒤 node.exe 가 풀릴 때까지(최대 15초) 기다린다: 아직 잡혀 있으면 새 node.exe 로 바꿀 수 없다
!macro StopServer
  StrCpy $1 ""
  IfFileExists "$INSTDIR\.webapp-ide-5180.pid" 0 +4
    FileOpen $0 "$INSTDIR\.webapp-ide-5180.pid" r
    FileRead $0 $1
    FileClose $0
  ${If} $1 != ""
    ${If} $IsUpdate == 1
      nsExec::Exec 'taskkill /F /IM node.exe /FI "PID eq $1"'
    ${Else}
      nsExec::Exec 'taskkill /F /T /IM node.exe /FI "PID eq $1"'
    ${EndIf}
  ${EndIf}
  nsExec::Exec `cmd /c for /f "tokens=5" %a in ('netstat -ano ^| findstr ":5180 " ^| findstr "LISTENING"') do taskkill /F /PID %a`
  Sleep 500
  StrCpy $2 0
  ${DoWhile} ${FileExists} "$INSTDIR\node\node.exe"
    Delete "$INSTDIR\node\node.exe"
    ${IfNot} ${FileExists} "$INSTDIR\node\node.exe"
      ${Break}
    ${EndIf}
    IntOp $2 $2 + 1
    ${If} $2 >= 30
      ${Break}
    ${EndIf}
    Sleep 500
  ${Loop}
!macroend

Function .onInit
  StrCpy $IsUpdate 0
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/update" $R1
  ${IfNot} ${Errors}
    StrCpy $IsUpdate 1
  ${EndIf}
FunctionEnd

; 새 판으로 바꿀 때는 처음·끝 화면을 건너뛴다
Function SkipInUpdate
  ${If} $IsUpdate == 1
    Abort
  ${EndIf}
FunctionEnd

Function UpdateHeader
  ${If} $IsUpdate == 1
    !insertmacro MUI_HEADER_TEXT "새 판으로 바꾸는 중" "잠시만 기다려 주세요. 다 바뀌면 이 창은 저절로 닫히고 웹앱제작기가 다시 켜져요. 만든 앱은 그대로예요."
  ${EndIf}
FunctionEnd

Function RunApp
  Exec '"$SYSDIR\wscript.exe" //nologo "$INSTDIR\${APPNAME} 실행.vbs"'
FunctionEnd

Section "install"
  SetShellVarContext current
  ${If} $IsUpdate == 1
    SetAutoClose true
  ${EndIf}
  !insertmacro StopServer

  ; 예전 버전 파일을 지우고 새로 깐다 (만든 앱은 문서 폴더에 있어서 건드리지 않음)
  RMDir /r "$INSTDIR\lib"
  RMDir /r "$INSTDIR\public"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\node"

  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"

  ; 바로가기: 바탕화면 + 시작 메뉴
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$SYSDIR\wscript.exe" '//nologo "$INSTDIR\${APPNAME} 실행.vbs"' "$INSTDIR\app.ico" 0 SW_SHOWNORMAL "" "${APPNAME} 열기"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$SYSDIR\wscript.exe" '//nologo "$INSTDIR\${APPNAME} 실행.vbs"' "$INSTDIR\app.ico" 0 SW_SHOWNORMAL "" "${APPNAME} 열기"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} 끄기.lnk" "$SYSDIR\wscript.exe" '//nologo "$INSTDIR\${APPNAME} 종료.vbs"' "$INSTDIR\app.ico" 0 SW_SHOWNORMAL "" "${APPNAME} 끄기"
  CreateDirectory "$DOCUMENTS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\내가 만든 앱 폴더.lnk" "$DOCUMENTS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} 지우기.lnk" "$INSTDIR\uninstall.exe"

  ; 프로그램 추가/제거 목록에 등록 (내 계정에만)
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "aks-sci-lab"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\app.ico"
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
  !insertmacro StopServer
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  MessageBox MB_ICONINFORMATION "${APPNAME}를 지웠습니다.$\r$\n만든 앱은 '문서\${APPNAME}' 폴더에 그대로 남아 있습니다."
SectionEnd
