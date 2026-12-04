@echo off
cd /d "%~dp0"
echo Stopping the private preview (your test data is kept for next time)...
docker compose -f docker-compose.preview.yml -f docker-compose.preview-phone.yml down
echo Stopped. To also DELETE all preview test data, run:
echo    docker compose -f docker-compose.preview.yml down -v
pause
