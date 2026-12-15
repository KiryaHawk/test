@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
if errorlevel 1 (
  echo Install Node.js 20 or newer. Check with your IT team if needed.
  goto failed
)
set "RITM_OPEN=1"
node wfm-node\ritm.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start Ritm. See docs/WFM-SETUP.md
pause
exit /b 1
