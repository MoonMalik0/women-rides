@echo off
cd /d "%~dp0"
where node >nul 2>nul || for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*") do for /d %%N in ("%%D\node-*") do set "PATH=%%N;%PATH%"
node --test
pause
