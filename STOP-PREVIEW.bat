@echo off
cd /d "%~dp0"
echo Stopping the preview: local, phone and remote address. Your test data is kept for next time...
set PREVIEW_ACCESS_PASSWORD=stopping
docker compose -f docker-compose.preview.yml -f docker-compose.preview-phone.yml -f docker-compose.preview-remote.yml down --remove-orphans
echo Stopped. Any remote preview address no longer works.
echo To also DELETE all preview test data, run:
echo    docker compose -f docker-compose.preview.yml down -v
pause
