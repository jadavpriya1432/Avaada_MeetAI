@echo off
title ngrok - localhost:5000
set NGROK_EXE=%LOCALAPPDATA%\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe
if not exist "%NGROK_EXE%" (
    echo ngrok.exe not found at:
    echo %NGROK_EXE%
    echo.
    echo Install from: https://ngrok.com/download
    pause
    exit /b 1
)
echo Starting ngrok tunnel to http://localhost:5000
echo.
"%NGROK_EXE%" http 5000
pause
