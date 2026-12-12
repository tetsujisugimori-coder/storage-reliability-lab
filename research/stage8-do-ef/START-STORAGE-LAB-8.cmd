@echo off
cd /d "%~dp0"
echo Storage Lab 8: synthetic research; Python 3 required.
echo Opening http://127.0.0.1:8768/ on this PC only.
start "" http://127.0.0.1:8768/
py -3 -m http.server 8768 --bind 127.0.0.1
pause
