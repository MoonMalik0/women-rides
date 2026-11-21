@echo off
rem Starts the prototype so a real Android phone ON THE SAME WI-FI can use it.
rem Windows may ask "Allow Node.js on private networks?" - choose Allow (private network only).
rem Close this window to stop it. Only use this on your home/office Wi-Fi.
cd /d "%~dp0"
where node >nul 2>nul || for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*") do for /d %%N in ("%%D\node-*") do set "PATH=%%N;%PATH%"
if not exist node_modules call npm install
if not exist dist call npx vite build
set HOST=0.0.0.0
node mock-server\server.js
pause
