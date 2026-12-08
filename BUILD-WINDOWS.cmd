@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20 is required.& pause & exit /b 1)
where npm >nul 2>nul || (echo npm was not found.& pause & exit /b 1)
echo Installing Sufra POS build tools...
npm install --no-audit --no-fund || goto failed
echo Checking JavaScript...
npm run check || goto failed
echo Building Windows portable application...
npm run dist:win || goto failed
echo.
echo DONE. The EXE is inside the release folder.
pause
exit /b 0
:failed
echo.
echo BUILD FAILED. Read the error shown above.
pause
exit /b 1
