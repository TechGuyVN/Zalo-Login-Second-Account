@echo off
cd /d "%~dp0"
set "PATH=%~dp0.tools\node;%PATH%"
if not exist node_modules\electron (
  echo Dang cai dat lan dau...
  call npm install
)
start "" "%~dp0node_modules\electron\dist\electron.exe" .
