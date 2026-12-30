@echo off
setlocal EnableDelayedExpansion
title TropDeck - Build EXE
cd /d "%~dp0"
color 0B

REM Packaging never signs the app, so stop electron-builder hunting for certificates.
set CSC_IDENTITY_AUTO_DISCOVERY=false

echo ==========================================================
echo    TropDeck  -  building your Windows application
echo ==========================================================
echo.
echo  This window will:
echo    1. check Node.js and Windows permissions
echo    2. download the parts TropDeck needs
echo    3. build the app
echo    4. package it into TropDeck.exe
echo.
echo  The first build downloads about 250 MB and takes a few
echo  minutes. Later builds take under a minute.
echo.
echo ----------------------------------------------------------
echo.

REM ---------------------------------------------------------------
REM  Step 1a - is Node.js available?
REM ---------------------------------------------------------------
echo [1/4] Checking Node.js...
where node >nul 2>nul
if errorlevel 1 goto NO_NODE

for /f "tokens=1 delims=." %%v in ('node -v') do set NODEMAJOR=%%v
set NODEMAJOR=!NODEMAJOR:v=!
if !NODEMAJOR! LSS 18 goto OLD_NODE

for /f %%v in ('node -v') do echo       Node.js %%v found.

REM ---------------------------------------------------------------
REM  Step 1b - can this account create symbolic links?
REM
REM  electron-builder unpacks a signing toolkit that contains macOS
REM  symlinks. Windows refuses to create those unless Developer Mode
REM  is on or the window is elevated. Catch it now rather than after
REM  a five minute download.
REM ---------------------------------------------------------------
set SYMLINK_OK=0

net session >nul 2>nul
if not errorlevel 1 (
    set SYMLINK_OK=1
    echo       Running as administrator.
)

if !SYMLINK_OK!==0 (
    for /f "tokens=3" %%a in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock" /v AllowDevelopmentWithoutDevLicense 2^>nul ^| find "AllowDevelopmentWithoutDevLicense"') do (
        if "%%a"=="0x1" (
            set SYMLINK_OK=1
            echo       Developer Mode is on.
        )
    )
)

if !SYMLINK_OK!==0 goto NEED_SYMLINK
echo.

REM ---------------------------------------------------------------
REM  Step 2 - install dependencies
REM ---------------------------------------------------------------
:DO_BUILD
echo [2/4] Installing the parts TropDeck needs...
echo       (this is the slow step on a first run - please wait)
echo.
call npm install --no-audit --no-fund
if errorlevel 1 goto INSTALL_FAILED
echo.
echo       Dependencies ready.
echo.

REM ---------------------------------------------------------------
REM  Step 3 - compile the app
REM ---------------------------------------------------------------
echo [3/4] Building the application...
call npm run build
if errorlevel 1 goto BUILD_FAILED
echo.
echo       Build finished.
echo.

REM ---------------------------------------------------------------
REM  Step 4 - package into an .exe
REM ---------------------------------------------------------------
echo [4/4] Packaging TropDeck.exe...
echo.
call npx --yes electron-builder --win --x64 --publish never
if not errorlevel 1 goto SUCCESS

REM  Attempt 2: a half-extracted signing toolkit poisons every retry,
REM  so clear it and try once more.
echo.
echo       That failed. Clearing the cached signing toolkit and
echo       trying once more...
echo.
if exist "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" (
    rmdir /s /q "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign" 2>nul
)
call npx --yes electron-builder --win --x64 --publish never
if not errorlevel 1 goto SUCCESS

REM  Attempt 3: skip the installer and produce a runnable folder.
REM  This path does not touch the signing toolkit at all.
echo.
echo       Still failing. Building a plain application folder
echo       instead, which needs no special permissions...
echo.
call npx --yes electron-builder --win --x64 --dir --publish never
if not errorlevel 1 goto SUCCESS_DIR

goto PACKAGE_FAILED

REM ===============================================================
REM  Endings
REM ===============================================================

:SUCCESS
echo.
echo ==========================================================
echo    Done. TropDeck is ready.
echo ==========================================================
echo.
echo  Your files are in the "release" folder:
echo.
echo    TropDeck-1.0.0-portable.exe
echo        A single file. Double-click it and TropDeck runs.
echo        Nothing is installed. Good for a USB stick.
echo.
echo    TropDeck-1.0.0-x64.exe
echo        The installer. Adds TropDeck to the Start menu
echo        and creates a desktop shortcut.
echo.
echo  Both are the same application. Pick whichever you prefer.
echo.
echo  Windows may warn you the first time you run it, because
echo  the file is not code-signed. Click "More info" and then
echo  "Run anyway".
echo.
if exist "release" start "" "release"
goto END

:SUCCESS_DIR
echo.
echo ==========================================================
echo    Done - with one difference
echo ==========================================================
echo.
echo  TropDeck built successfully, but as a folder rather than
echo  a single .exe, because this account cannot create symbolic
echo  links.
echo.
echo  Your application is here:
echo.
echo    release\win-unpacked\TropDeck.exe
echo.
echo  It is fully working. Right-click that file and choose
echo  "Send to - Desktop (create shortcut)" to keep it handy.
echo.
echo  To get the single-file .exe and the installer instead,
echo  turn on Developer Mode and run this file again:
echo.
echo    Settings - System - For developers - Developer Mode
echo.
if exist "release\win-unpacked" start "" "release\win-unpacked"
goto END

REM ===============================================================
REM  Problems
REM ===============================================================

:NEED_SYMLINK
color 0E
echo.
echo  ------------------------------------------------------
echo   One Windows setting is needed first
echo  ------------------------------------------------------
echo.
echo   Packaging unpacks a toolkit that contains symbolic
echo   links. Windows only allows those when Developer Mode
echo   is on, or when this window runs as administrator.
echo.
echo   The easiest fix, and it needs no admin rights:
echo.
echo     1. Open Settings
echo     2. Go to  System  -  For developers
echo     3. Turn   Developer Mode   on
echo     4. Run this file again
echo.
echo   Or press A below to restart this build as administrator.
echo.
choice /c AC /n /m "Press A to restart as administrator, or C to carry on anyway: "
if errorlevel 2 goto CARRY_ON
if errorlevel 1 goto ELEVATE

:ELEVATE
echo.
echo   Asking Windows for administrator rights...
echo   Approve the prompt, then watch the new window.
echo.
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs" 2>nul
if errorlevel 1 (
    echo   That did not work. Right-click Build EXE.bat and pick
    echo   "Run as administrator" instead.
    goto END
)
goto END

:CARRY_ON
color 0B
echo.
echo   Carrying on. If packaging fails, this build falls back to
echo   a plain application folder that works just as well.
echo.
goto DO_BUILD

:NO_NODE
color 0E
echo.
echo  ------------------------------------------------------
echo   Node.js is not installed
echo  ------------------------------------------------------
echo.
echo   TropDeck needs Node.js to build itself into an .exe.
echo   It is free and takes about two minutes to install.
echo.
echo   1. Go to      https://nodejs.org
echo   2. Download   the "LTS" version
echo   3. Install it, accepting the default options
echo   4. Close this window and run Build EXE.bat again
echo.
goto END

:OLD_NODE
color 0E
echo.
echo  ------------------------------------------------------
echo   Your Node.js is too old
echo  ------------------------------------------------------
echo.
for /f %%v in ('node -v') do echo   You have %%v. TropDeck needs version 18 or newer.
echo.
echo   Download the current LTS release from https://nodejs.org
echo   and install it over your existing copy, then run this
echo   file again.
echo.
goto END

:INSTALL_FAILED
color 0C
echo.
echo  ------------------------------------------------------
echo   The download step failed
echo  ------------------------------------------------------
echo.
echo   This is almost always the network. Things to try:
echo.
echo     - check your internet connection
echo     - if you are on a company network or VPN, a proxy or
echo       firewall may be blocking npm
echo     - delete the "node_modules" folder and run this again
echo.
goto END

:BUILD_FAILED
color 0C
echo.
echo  ------------------------------------------------------
echo   The build step failed
echo  ------------------------------------------------------
echo.
echo   The error is printed above this message.
echo.
echo   Try deleting the "node_modules" folder and the
echo   "dist" folder, then run this file again.
echo.
goto END

:PACKAGE_FAILED
color 0C
echo.
echo  ------------------------------------------------------
echo   Packaging failed
echo  ------------------------------------------------------
echo.
echo   All three attempts failed. Read the error above and
echo   match it to one of these:
echo.
echo   "Cannot create symbolic link"
echo       Turn on Developer Mode, or run this file as
echo       administrator. See the README for the exact steps.
echo.
echo   "EPERM", "EBUSY", "access denied"
echo       Antivirus blocked the file while it was written, or
echo       the release folder is open somewhere. Close it, add
echo       this folder to your antivirus exclusions, try again.
echo.
echo   "ENOENT", "unable to download", "ECONNRESET"
echo       The Electron runtime download was cut off. Run this
echo       file again; it resumes where it stopped.
echo.
echo   Still stuck? Delete this folder and start over:
echo       %LOCALAPPDATA%\electron-builder\Cache
echo.
goto END

:END
echo.
echo Press any key to close this window.
pause >nul
endlocal
