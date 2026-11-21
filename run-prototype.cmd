@echo off
rem Starts the local prototype (nothing goes online). Close this window to stop it.
cd /d "%~dp0"
where node >nul 2>nul || for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*") do for /d %%N in ("%%D\node-*") do set "PATH=%%N;%PATH%"
if not exist node_modules (
  echo First run: installing the app's building blocks, this takes a minute...
  call npm install
)
echo Building the app...
call npx vite build
start "" http://localhost:8787/demo.html
node mock-server\server.js
pause
