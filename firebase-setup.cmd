@echo off
rem One-time: switches on phone notifications after you create the free Firebase project.
rem Before running, put these two files (downloaded from the Firebase console) in .secrets\firebase\
rem   google-services.json   (Project settings > Your apps > Android app com.malikandsons.nisa)
rem   service-account.json   (Project settings > Service accounts > Generate new private key)
cd /d "%~dp0"
where node >nul 2>nul || for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*") do for /d %%N in ("%%D\node-*") do set "PATH=%%N;%PATH%"
if not exist ".secrets\firebase\google-services.json" ( echo Missing .secrets\firebase\google-services.json & pause & exit /b 1 )
if not exist ".secrets\firebase\service-account.json" ( echo Missing .secrets\firebase\service-account.json & pause & exit /b 1 )
copy /y ".secrets\firebase\google-services.json" "android\app\google-services.json" >nul
set WRANGLER_SEND_METRICS=false
call npx wrangler secret put FCM_SERVICE_ACCOUNT < ".secrets\firebase\service-account.json"
echo.
echo Done. Tell Claude "Firebase is set up" so the apps can be rebuilt with notifications.
pause
