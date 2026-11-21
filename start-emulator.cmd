@echo off
rem Starts the "Nisa_Test" Android phone emulator. Everything it uses lives on F:\AndroidEmulator
rem (Android 14 image + the test phone's data), so C: stays free.
rem Needs the Android Emulator hypervisor driver installed once (silent_install.bat as administrator).
set ANDROID_AVD_HOME=F:\AndroidEmulator\avd
"%LOCALAPPDATA%\Android\Sdk\emulator\emulator.exe" -avd Nisa_Test -sysdir "F:\AndroidEmulator\system-images\android-34\google_apis\x86_64" -no-snapshot-save -gpu auto %*
