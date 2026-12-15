@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".git" (
  echo This is a ZIP copy. Run CONNECT-GIT.cmd once, or download the next ZIP.
  goto failed
)
node wfm-node\update.mjs
if errorlevel 1 goto failed
node --test wfm-node\offline.test.mjs
if errorlevel 1 goto failed
call start.cmd
exit /b %errorlevel%
:failed
echo Update stopped. No local changes have been discarded. See docs/WFM-SETUP.md
pause
exit /b 1
