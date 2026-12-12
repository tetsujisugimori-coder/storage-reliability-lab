@echo off
setlocal
cd /d "%~dp0"
if /i "%~1"=="compare" (
  node compare.cjs --candidate --extended
  exit /b
)
if /i "%~1"=="crash" (
  set "MR11_BROWSER=edge"
  node compare.cjs --candidate --extended --crash --only=BL-11
  exit /b
)
if /i "%~1"=="migration" (
  node migration.cjs
  exit /b
)
if /i "%~1"=="rescue" (
  node rescue-and-lab.cjs
  exit /b
)
if /i "%~1"=="sqlite" (
  if not exist runs mkdir runs
  python ..\srl-bi-bx\research\stage15-bi-bx\sqlite-process.py runs
  exit /b
)
if /i "%~1"=="witness" (
  node ..\srl-bi-bx\research\stage15-bi-bx\latestness.cjs
  exit /b
)
echo Usage: START-WINDOWS.cmd compare ^| crash ^| migration ^| rescue ^| sqlite ^| witness
exit /b 2
