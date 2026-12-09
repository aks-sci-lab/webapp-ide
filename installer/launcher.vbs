' 웹앱제작기 실행 (설치판): 함께 깔린 Node 로 서버를 숨김 실행하고 브라우저를 연다
' 만든 프로젝트·설정·기록은 "문서\웹앱제작기" 에 둔다 (프로그램을 지우거나 새로 깔아도 남는다)
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir
nodeDir = fso.BuildPath(dir, "node")
nodeExe = fso.BuildPath(nodeDir, "node.exe")

Function IsServerRunning()
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 500, 500
  http.open "GET", "http://127.0.0.1:5180/api/projects", False
  http.send
  IsServerRunning = (Err.Number = 0 And http.status = 200)
  Err.Clear
End Function

If IsServerRunning() Then
  shell.Run "http://localhost:5180", 1, False
  WScript.Quit 0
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

' 서버가 뜰 때까지 기다렸다가 (최대 10초) 브라우저 열기
For i = 1 To 50
  WScript.Sleep 200
  If IsServerRunning() Then Exit For
Next
If IsServerRunning() Then
  shell.Run "http://localhost:5180", 1, False
Else
  MsgBox "웹앱제작기를 켜지 못했습니다." & vbCrLf & "잠시 뒤 다시 눌러 보거나, 컴퓨터를 다시 켠 뒤 실행해 주세요." & vbCrLf & "(다른 프로그램이 5180 번을 쓰고 있을 수 있습니다)", 48, "웹앱제작기"
End If
