@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo Install Node.js 20 or newer with npm, then open a new terminal.
  goto failed
)
if not exist "node_modules\.package-lock.json" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
set "RITM_OPEN=1"
call npm.cmd start
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start Ritm WFM. See docs/WFM-SETUP.md
pause
exit /b 1
