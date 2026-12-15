@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto python
py -3 -B "%~dp0launch-lab.py" %*
exit /b %ERRORLEVEL%
:python
python -B "%~dp0launch-lab.py" %*
exit /b %ERRORLEVEL%
