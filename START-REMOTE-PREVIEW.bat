@echo off
title FreedomOnWheels - REMOTE review preview (temporary)
cd /d "%~dp0"
echo.
echo  FreedomOnWheels - TEMPORARY password-protected preview for an external reviewer
echo  ================================================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\preview\remote-preview.ps1"
