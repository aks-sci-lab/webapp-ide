' 💻 AI 연결 끄기 (윈도우 "AI 연결" 설치판 — installer/build-ai-connect.sh 가 UTF-16 으로 바꿔 넣음)
' 준비 페이지의 [AI 연결 끄기] 와 같은 길로 끈다: 준비 페이지에 심긴 일회용 값을 읽어 /setup/quit 을 부른다.
' 프로그램 번호로 끄지 않는다 — 설치한 웹앱제작기가 같은 47815 번으로 연결 다리를 켰을 수 있어서 (그건 제작기를 끄면 함께 꺼짐)
'   /quiet : 알림 창 없이 (설치·지우기 파일이 부름)
Set shell = CreateObject("WScript.Shell")
pageUrl = "http://127.0.0.1:47815/"
quiet = False
For Each arg In WScript.Arguments
  If LCase(arg) = "/quiet" Then quiet = True
Next

Sub Say(msg, icon)
  If Not quiet Then MsgBox msg, icon, "AI 연결"
End Sub

Function GetPage()
  Dim http
  GetPage = ""
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 1500, 1500
  http.open "GET", pageUrl, False
  http.send
  If Err.Number = 0 Then
    If http.status = 200 Then GetPage = http.responseText
  End If
  Err.Clear
  On Error GoTo 0
End Function

page = GetPage()
If page = "" Then
  Say "AI 연결이 이미 꺼져 있어요.", 64
  WScript.Quit 0
End If

Set re = New RegExp
re.Pattern = "const NONCE = ""([A-Za-z0-9_\-]+)"""
Set found = re.Execute(page)
If found.Count = 0 Then
  Say "AI 연결을 끄지 못했어요. 준비 페이지(" & pageUrl & ")의 [AI 연결 끄기] 를 눌러 주세요.", 48
  WScript.Quit 1
End If
nonce = found(0).SubMatches(0)

status = 0
On Error Resume Next
Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
http.setTimeouts 500, 500, 1500, 1500
http.open "POST", pageUrl & "setup/quit", False
http.setRequestHeader "Content-Type", "application/json"
http.setRequestHeader "X-Setup-Nonce", nonce
http.send "{}"
If Err.Number = 0 Then status = http.status
Err.Clear
On Error GoTo 0

If status = 200 Then
  WScript.Sleep 800
  Say "AI 연결을 껐습니다.", 64
ElseIf status = 404 Then
  Say "지금 켜진 AI 연결은 웹앱제작기가 켠 것이에요. 웹앱제작기를 끄면 함께 꺼져요.", 64
Else
  Say "AI 연결을 끄지 못했어요. 준비 페이지(" & pageUrl & ")의 [AI 연결 끄기] 를 눌러 주세요.", 48
  WScript.Quit 1
End If
