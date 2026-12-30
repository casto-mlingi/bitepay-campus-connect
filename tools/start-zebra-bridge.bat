@echo off
title BytePay Zebra helper - keep this window open
cd /d "%~dp0"
echo Starting the BytePay Zebra helper...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0zebra-bridge.ps1" -Printer "ZDesigner GC420t (EPL)" -Origin "https://bitepay.kgsons.co.tz"
echo.
echo The helper has stopped. Read the message above, then press any key to close.
pause >nul
