@echo off
cd /d "%~dp0"
start "" "http://localhost:5173/editor.html"
node server.js
pause
