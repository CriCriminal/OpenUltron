# Test the real launcher in a disposable directory on a Windows CI runner.
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP ("Ultron test " + [guid]::NewGuid())
New-Item -ItemType Directory -Path $root | Out-Null
$cmd = Get-Content -LiteralPath 'Crear acceso Ultron.cmd' -Raw
$cmd = $cmd.Replace("[Environment]::GetFolderPath('DesktopDirectory')", '$root')
Set-Content -LiteralPath "$root\test.cmd" -Value $cmd -Encoding ascii
Copy-Item -LiteralPath 'ultron_privado.py' -Destination $root
python -m venv --system-site-packages "$root\.venv"
if ($LASTEXITCODE) { throw 'venv failed' }
& "$root\test.cmd"
if ($LASTEXITCODE) { throw 'launcher failed' }
$file = Get-ChildItem -LiteralPath $root -Filter '*.lnk'
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($file.FullName)
if ($link.TargetPath -ne "$root\.venv\Scripts\pythonw.exe") { throw 'wrong python' }
if ($link.WorkingDirectory -ne $root) { throw 'wrong directory' }
if ($link.Arguments -ne ('-I -B "' + $root + '\ultron_privado.py"')) { throw 'wrong script' }
