@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  echo Python 3 with py is required for the dual-origin lab.
  start "" "%~dp0index.html"
  pause
  exit /b 1
)
py -3 serve.py --open
pause
