' 💻 AI 연결 켜기 (윈도우 "AI 연결" 설치판 — installer/build-ai-connect.sh 가 UTF-16 으로 바꿔 넣음)
' 함께 깔린 Node 로 연결 다리(webapp-ide-ai-connect.mjs = scripts/ai-bridge.js 를 묶은 것)를 창 없이 켜고,
' 브라우저에 준비 페이지(http://127.0.0.1:47815/)를 연다. 이미 켜져 있으면 준비 페이지만 연다.
' 끄기: 준비 페이지의 [AI 연결 끄기] 또는 시작 메뉴 → AI 연결 → "AI 연결 끄기" (AI 연결 끄기.vbs)
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir
nodeDir = fso.BuildPath(dir, "node")
nodeExe = fso.BuildPath(nodeDir, "node.exe")
script = fso.BuildPath(dir, "webapp-ide-ai-connect.mjs")
pageUrl = "http://127.0.0.1:47815/"

' 0 = 꺼짐, 1 = AI 연결이 켜져 있음, 2 = 다른 프로그램이 47815 번을 씀
Function BridgeState()
  Dim http, txt
  BridgeState = 0
  txt = ""
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 800, 800
  http.open "GET", pageUrl & "v1/ping", False
  http.send
  If Err.Number <> 0 Then
    Err.Clear
    On Error GoTo 0
    Exit Function
  End If
  txt = http.responseText
  Err.Clear
  On Error GoTo 0
  If InStr(txt, "webapp-ide-ai-bridge") > 0 Then
    BridgeState = 1
  Else
    BridgeState = 2
  End If
End Function

st = BridgeState()
If st = 1 Then
  shell.Run pageUrl, 1, False
  WScript.Quit 0
End If
If st = 2 Then
  MsgBox "다른 프로그램이 47815 번을 쓰고 있어서 AI 연결을 켜지 못했어요." & vbCrLf & "컴퓨터를 다시 켠 뒤 해 보세요.", 48, "AI 연결"
  WScript.Quit 1
End If
If Not fso.FileExists(nodeExe) Or Not fso.FileExists(script) Then
  MsgBox "AI 연결 파일 일부가 없습니다. AI 연결 설치 파일을 다시 실행해 주세요.", 48, "AI 연결"
  WScript.Quit 1
End If

' 함께 깔린 node·npm 을 먼저 찾게 한다 (준비 페이지에서 Claude Code·Codex·Gemini CLI 설치)
Set env = shell.Environment("PROCESS")
env("PATH") = nodeDir & ";" & env("PATH")
shell.Run """" & nodeExe & """ """ & script & """", 0, False

' 켜질 때까지 기다렸다가 (최대 20초 — 처음 켤 때는 백신 검사로 늦을 수 있음) 준비 페이지 열기
For i = 1 To 100
  WScript.Sleep 200
  If BridgeState() = 1 Then
    shell.Run pageUrl, 1, False
    WScript.Quit 0
  End If
Next
MsgBox "AI 연결을 켜지 못했어요." & vbCrLf & "잠시 뒤 다시 눌러 보거나, 컴퓨터를 다시 켠 뒤 해 보세요.", 48, "AI 연결"
WScript.Quit 1
