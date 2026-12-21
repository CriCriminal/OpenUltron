# Exercise the production button sequence in Windows PowerShell without touching the desktop.
$ErrorActionPreference = 'Stop'
$code = Get-Content -Raw -LiteralPath .\calculadora.ps1
$env:ULTRON_FORMULA = '55+100'
$env:ULTRON_RESULT = '155'
$mock = @'
$script:clicked = @()
function Find-Calculator {
    [pscustomobject]@{Window=1; ProcessId=42; Display=@{Current=@{Name='La pantalla muestra 155'}}}
}
function Get-CalcControl($window, $name) {
    $mockButton = [pscustomobject]@{Name=$name;Current=@{ProcessId=42;IsEnabled=$true;IsOffscreen=$false}}
    $mockButton | Add-Member ScriptMethod GetCurrentPattern {return $this}
    $mockButton | Add-Member ScriptMethod Invoke {$script:clicked += $this.Name}
    return $mockButton
}
'@
$code = $code.Replace('$deadline = [DateTime]', $mock + "`n" + '$deadline = [DateTime]')
$code = $code.Replace('exit 0', 'return')
. ([scriptblock]::Create($code))
if (($script:clicked -join ',') -ne 'clearButton,num5Button,num5Button,plusButton,num1Button,num0Button,num0Button,equalButton') {
    throw 'Unexpected calculator button sequence'
}

# Validate inbox automation initialization without touching actual windows.
$inboxCode = Get-Content -Raw -LiteralPath .\bandeja.ps1
[void][scriptblock]::Create($inboxCode)
& ([scriptblock]::Create($inboxCode.Substring(0, $inboxCode.IndexOf('for ($attempt'))))
