@echo off
title SmartHome Digital Twin
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-SmartHome.ps1"
if errorlevel 1 pause
