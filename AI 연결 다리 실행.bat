@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 💻 AI 연결 다리를 켭니다. 이 창을 닫으면 꺼집니다.
node scripts\ai-bridge.js --open %*
pause
