@echo off
setlocal
cd /d "%~dp0"
echo SYNTHETIC ONLY: Do not use current Memo-Nexus or any existing Edge profile.
echo Run with Codex Local observer. Uses fresh profile and protected port 48735.
choice /M "Start the isolated test"
if errorlevel 2 exit /b 1
py -3 ime\observe_fixed.py SRL25-IME-Fixed-491.zip --sha256 2d0d97f1596813706904635841336e1567d7130c7f8af73006b5b08c9b77ca19
pause
