@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "HF_HUB_OFFLINE=1"
set "HF_HUB_DISABLE_TELEMETRY=1"
if not exist ".venv\Scripts\python.exe" (
  echo Falta el entorno local. Consulta LEEME-ES.md para preparar el panel.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -I -B ultron_privado.py
if errorlevel 1 pause
endlocal
