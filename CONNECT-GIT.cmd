@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist ".git" (
  echo Already connected. Run update.cmd in this folder.
  pause
  exit /b 0
)
set "DEST=%~dp0..\Ritm-Git-v3-review"
if exist "%DEST%" (
  echo Folder already exists. Open Ritm-Git-v3-review and use update.cmd
  pause
  exit /b 1
)
echo GitHub access to KiryaHawk/test and Git for Windows are required.
git clone --branch main --single-branch https://github.com/KiryaHawk/test.git "%DEST%"
if errorlevel 1 (
  echo Could not connect. Your offline copy is unchanged. Use start.cmd.
  pause
  exit /b 1
)
echo Connected. Next time use start.cmd or update.cmd in the new Ritm-Git-v3-review folder.
cd /d "%DEST%" || exit /b 1
node --test wfm-node\offline.test.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
call start.cmd
