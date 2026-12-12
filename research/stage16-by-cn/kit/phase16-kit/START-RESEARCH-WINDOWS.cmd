@echo off
setlocal
cd /d "%~dp0"
if /i "%~1"=="gui" (
  node windows-e2e.cjs --protected
  exit /b
)
if /i "%~1"=="activation" (
  node ..\mr16-switch-tests\activation.cjs
  exit /b
)
if /i "%~1"=="legacy" (
  set "MR11_CANDIDATE=..\memo-by-cn"
  set "MR11_GIT_INPUTS=..\memo-by-cn"
  set "MR11_BROWSER=edge"
  node ..\mr11-kit\compare.cjs --candidate --extended
  exit /b
)
if /i "%~1"=="native-folder" (
  node folder-native.cjs
  exit /b
)
if /i "%~1"=="filesystem" (
  if not exist runs mkdir runs
  python windows-filesystem.py runs
  exit /b
)
if /i "%~1"=="lab" (
  node lab-smoke.cjs
  exit /b
)
if /i "%~1"=="freshness" (
  node freshness.cjs
  exit /b
)
echo Usage: START-RESEARCH-WINDOWS.cmd gui ^| activation ^| legacy ^| native-folder ^| filesystem ^| lab ^| freshness
exit /b 2
