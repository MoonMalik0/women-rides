@echo off
rem Builds the TEST Android app: release\women-rides-test.apk
rem It connects to this PC's prototype server over Wi-Fi (start run-for-phone.cmd first).
cd /d "%~dp0"
where node >nul 2>nul || for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*") do for /d %%N in ("%%D\node-*") do set "PATH=%%N;%PATH%"
if not exist node_modules call npm install
node scripts\build-apk.mjs %1
pause
