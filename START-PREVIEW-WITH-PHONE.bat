@echo off
title FreedomOnWheels - private preview
cd /d "%~dp0"
echo.
echo  FreedomOnWheels Rentals - PRIVATE PREVIEW (test data only, nothing is public)
echo  =========================================================================
where docker >nul 2>nul || (echo  Docker Desktop is not installed. Install it from https://www.docker.com/products/docker-desktop/ then run this again. & pause & exit /b 1)
docker info >nul 2>nul || (echo  Docker Desktop is not running. Start it from the Start menu, wait until it says "running", then run this again. & pause & exit /b 1)
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-NetIPConfiguration ^| Where-Object { $_.IPv4DefaultGateway -ne $null } ^| Select-Object -First 1).IPv4Address.IPAddress"`) do set LANIP=%%i
if "%LANIP%"=="" (echo  Could not find this laptop's Wi-Fi address. & pause & exit /b 1)
set PREVIEW_URL=http://%LANIP%:3000
echo  Windows may ask whether Docker may use the network: choose "Private networks" only.
docker compose -f docker-compose.preview.yml -f docker-compose.preview-phone.yml up -d --build
if errorlevel 1 (echo. & echo  Starting failed - see the messages above. & pause & exit /b 1)
echo  Waiting for the website to start (the first time takes several minutes)...
powershell -NoProfile -Command "$u='http://localhost:3000/robots.txt'; for($i=0;$i -lt 600;$i++){ try { if((Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 $u).StatusCode -eq 200){ exit 0 } } catch {}; Start-Sleep 1 }; exit 1"
if errorlevel 1 (echo  The website did not start in 10 minutes. Run: docker compose -f docker-compose.preview.yml logs app & pause & exit /b 1)
start "" http://localhost:3000
echo.
echo  The website is open in your browser:  http://localhost:3000
echo  Owner dashboard:                      http://localhost:3000/admin
echo.
echo  ON YOUR PHONE (same Wi-Fi as this laptop) open:  http://%LANIP%:3000
echo  Only use this on your home Wi-Fi, never on public Wi-Fi.
echo.
echo  TEST LOGINS
echo    Owner:   owner@example.test   /  Preview-Owner-2026!
echo    Guest:   guest@example.test   /  Preview-Guest-2026!
echo.
echo  Payments are SIMULATED (no card, no money). To stop, run STOP-PREVIEW.bat
echo.
pause
