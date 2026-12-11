@echo off
title KomaRig Local Server (http://localhost:3001)
cd /d "%~dp0"
echo Starting KomaRig on http://localhost:3001 ...
echo Close this window when you want to stop KomaRig.
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3001"
npm start
pause
