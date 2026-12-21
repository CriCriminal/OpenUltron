@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\pythonw.exe" goto error
".venv\Scripts\python.exe" -I -B -c "import httpx" || goto error
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $root=(Get-Location).Path; $name='Ultr'+[char]243+'n'; $file=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) ($name+'.lnk'); $shell=New-Object -ComObject WScript.Shell; $link=$shell.CreateShortcut($file); $python=Join-Path $root '.venv\Scripts\pythonw.exe'; if ((Test-Path -LiteralPath $file) -and $link.TargetPath -ne $python) {throw 'Ya existe otro acceso con ese nombre. Se conserva intacto.'}; $link.TargetPath=$python; $link.WorkingDirectory=$root; $link.Arguments='-I -B '+[char]34+(Join-Path $root 'ultron_privado.py')+[char]34; $link.Description=$name+' privado'; $link.IconLocation=(Join-Path $root 'frontend\src-tauri\icons\icon.ico')+',0'; $link.Save(); Write-Host $file"
if errorlevel 1 goto error
exit /b 0
:error
echo No se pudo crear el acceso. Revisa el entorno local en LEEME-ES.md.
pause
exit /b 1
