@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto python
py -3 -B -m http.server 48734 --bind 127.0.0.1
exit /b %ERRORLEVEL%
:python
python -B -m http.server 48734 --bind 127.0.0.1
exit /b %ERRORLEVEL%
