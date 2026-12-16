' 웹앱제작기 실행 (설치판): 함께 깔린 Node 로 서버를 숨김 실행하고 브라우저를 연다
' 만든 프로젝트·설정·기록은 "문서\웹앱제작기" 에 둔다 (프로그램을 지우거나 새로 깔아도 남는다)
' [새 판] 제작기가 받아 둔 새 설치 파일(update\ready.txt 에 그 이름)이 있으면 켜기 전에 그 판으로 바꾼다 (lib/updater.js)
'   /update : 켜져 있는 제작기가 스스로 꺼지기를 기다렸다가 바꾼다 (제작기 화면의 "지금 바꾸기")
'   /noopen : 다 켠 뒤 브라우저를 새로 열지 않는다 (열려 있던 제작기 화면이 저절로 다시 읽는다)
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir
nodeDir = fso.BuildPath(dir, "node")
nodeExe = fso.BuildPath(nodeDir, "node.exe")
updDir = fso.BuildPath(dir, "update")
pidFile = fso.BuildPath(dir, ".webapp-ide-5180.pid")

wantUpdate = False
openBrowser = True
For Each arg In WScript.Arguments
  If LCase(arg) = "/update" Then wantUpdate = True
  If LCase(arg) = "/noopen" Then openBrowser = False
Next

Function IsServerRunning()
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 500, 500
  http.open "GET", "http://127.0.0.1:5180/api/projects", False
  http.send
  IsServerRunning = (Err.Number = 0 And http.status = 200)
  Err.Clear
End Function

' 받아 둔 새 판의 설치 파일 경로 (없으면 ""). ready.txt 는 한 번 읽으면 지운다:
' 설치 창을 닫거나 실패해도 켤 때마다 되풀이하지 않게 (제작기 화면이 "다시 해 볼까요?" 하고 묻는다)
Function ReadyInstaller()
  Dim readyFile, txt, exeName, exePath
  ReadyInstaller = ""
  readyFile = fso.BuildPath(updDir, "ready.txt")
  If Not fso.FileExists(readyFile) Then Exit Function
  exeName = ""
  On Error Resume Next
  Set txt = fso.OpenTextFile(readyFile, 1)
  exeName = Trim(txt.ReadLine())
  txt.Close
  fso.DeleteFile readyFile, True
  On Error GoTo 0
  If exeName = "" Or InStr(exeName, "\") > 0 Or InStr(exeName, "/") > 0 Or InStr(exeName, ":") > 0 Or InStr(exeName, "..") > 0 Then Exit Function
  If LCase(Right(exeName, 4)) <> ".exe" Then Exit Function
  exePath = fso.BuildPath(updDir, exeName)
  If fso.FileExists(exePath) Then ReadyInstaller = exePath
End Function

' update 폴더에 남은 가장 새 설치 파일 (새 판으로 바꾸다가 멈췄을 때 다시 해 보려고)
Function LastInstaller()
  Dim item, newest
  LastInstaller = ""
  If Not fso.FolderExists(updDir) Then Exit Function
  For Each item In fso.GetFolder(updDir).Files
    If LCase(fso.GetExtensionName(item.Name)) = "exe" Then
      If LastInstaller = "" Then
        LastInstaller = item.Path
        newest = item.DateLastModified
      ElseIf item.DateLastModified > newest Then
        LastInstaller = item.Path
        newest = item.DateLastModified
      End If
    End If
  Next
End Function

' 설치 파일을 새 판으로 바꾸는 모드로 돌리고 끝날 때까지 기다린다 (작은 진행 창이 떴다가 저절로 닫힘)
Sub RunInstaller(exePath)
  shell.Run """" & exePath & """ /update", 1, True
End Sub

If wantUpdate Then
  ' 제작기가 스스로 꺼지기를 기다린다 (최대 20초). 꺼질 때 잠금 파일(.pid)을 먼저 지운다
  For i = 1 To 40
    If Not IsServerRunning() And Not fso.FileExists(pidFile) Then Exit For
    WScript.Sleep 500
  Next
  If IsServerRunning() Then
    ' 아직 켜져 있으면 바꾸지 않는다 (ready.txt 는 그대로 → 다음에 켤 때 바뀜)
    WScript.Quit 0
  End If
ElseIf IsServerRunning() Then
  shell.Run "http://localhost:5180", 1, False
  WScript.Quit 0
End If

' 받아 둔 새 판이 있으면 켜기 전에 바꾼다 (만든 앱은 문서 폴더에 있어 그대로)
newSetup = ReadyInstaller()
If newSetup <> "" Then RunInstaller newSetup

If Not fso.FileExists(nodeExe) Then
  again = LastInstaller()
  If again <> "" Then
    If MsgBox("웹앱제작기를 새 판으로 바꾸다가 끝까지 하지 못했어요." & vbCrLf & "받아 둔 설치 파일로 다시 바꿔 볼까요?", 36, "웹앱제작기") = 6 Then RunInstaller again
  End If
End If
If Not fso.FileExists(nodeExe) Then
  MsgBox "웹앱제작기 파일 일부가 없습니다. 설치 파일을 다시 실행해 주세요.", 48, "웹앱제작기"
  WScript.Quit 1
End If

' 자료 폴더: 문서\웹앱제작기
dataDir = fso.BuildPath(shell.SpecialFolders("MyDocuments"), "웹앱제작기")
If Not fso.FolderExists(dataDir) Then fso.CreateFolder dataDir
Set env = shell.Environment("PROCESS")
env("PROJECTS_DIR") = fso.BuildPath(dataDir, "projects")
env("SETTINGS_PATH") = fso.BuildPath(dataDir, "settings.json")
env("LOGS_DIR") = fso.BuildPath(dataDir, "logs")
' 함께 깔린 node·npm 을 먼저 찾게 한다 (💻 내 컴퓨터 AI 설치 등)
env("PATH") = nodeDir & ";" & env("PATH")

shell.Run "cmd /c cd /d """ & dir & """ && """ & nodeExe & """ server.js", 0, False

' 서버가 뜰 때까지 기다렸다가 (최대 25초 — 새 판으로 바꾼 뒤 처음 켤 때는 백신 검사로 늦을 수 있음) 브라우저 열기
For i = 1 To 125
  WScript.Sleep 200
  If IsServerRunning() Then Exit For
Next
If IsServerRunning() Then
  If openBrowser Then shell.Run "http://localhost:5180", 1, False
Else
  MsgBox "웹앱제작기를 켜지 못했습니다." & vbCrLf & "잠시 뒤 다시 눌러 보거나, 컴퓨터를 다시 켠 뒤 실행해 주세요." & vbCrLf & "(다른 프로그램이 5180 번을 쓰고 있을 수 있습니다)", 48, "웹앱제작기"
End If
