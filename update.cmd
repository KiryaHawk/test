@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node wfm-node/update.mjs
if errorlevel 1 goto failed
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto failed
call npm.cmd test
if errorlevel 1 goto failed
call start.cmd
exit /b %errorlevel%
:failed
echo Update stopped. See docs/WFM-SETUP.md
pause
exit /b 1
