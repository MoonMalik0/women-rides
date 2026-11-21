@echo off
rem One-time: connects this PC to your Cloudflare account so the pilot server can be uploaded.
rem A browser page opens: sign in to Cloudflare and click "Allow". Then close this window.
cd /d "%~dp0"
where node >nul 2>nul || for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*") do for /d %%N in ("%%D\node-*") do set "PATH=%%N;%PATH%"
set WRANGLER_SEND_METRICS=false
call npx wrangler login
echo.
call npx wrangler whoami
echo.
echo If you see your Cloudflare email above, you're done. Tell Claude "logged in".
pause
