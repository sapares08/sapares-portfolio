@echo off
cd /d "%~dp0"
echo Reset Sapares dashboard password
echo.
node "%~dp0setup.js"
echo.
if errorlevel 1 (
  echo Password was not saved. Run this file again to retry.
) else (
  echo Password saved. Return to the dashboard and log in.
)
pause
