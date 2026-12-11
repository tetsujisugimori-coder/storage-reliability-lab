@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  echo Python launcher not found. Install Python 3 or run: python storage_probe.py
  pause
  exit /b 1
)
py -3 storage_probe.py
set "SRL_RESULT=%ERRORLEVEL%"
echo Exit code: %SRL_RESULT%
pause
exit /b %SRL_RESULT%
