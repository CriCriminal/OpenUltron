@echo off
rem Adaptacion es-CO. Inicia solo el panel privado.
cd /d "%~dp0"
set HF_HUB_OFFLINE=1
set HF_HUB_DISABLE_TELEMETRY=1
".venv\Scripts\python.exe" ultron_privado.py
if errorlevel 1 pause
