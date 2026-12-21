# Windows PowerShell 5.1. Only target the Microsoft Calculator UI Automation tree.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$operatorIds = @{ '+'='plusButton'; '-'='minusButton'; '*'='multiplyButton'; '/'='divideButton' }
if ($env:ULTRON_FORMULA -cnotmatch '^([0-9]{1,6})([-+*/])([0-9]{1,6})$') { throw 'Invalid formula' }
$left = $Matches[1]
$operatorId = $operatorIds[$Matches[2]]
$right = $Matches[3]
$buttonIds = @('clearButton')
foreach ($digit in $left.ToCharArray()) { $buttonIds += ('num' + $digit + 'Button') }
$buttonIds += $operatorId
foreach ($digit in $right.ToCharArray()) { $buttonIds += ('num' + $digit + 'Button') }
$buttonIds += 'equalButton'

function Get-CalcControl($window, $name) {
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::AutomationIdProperty, $name)
    return $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
}
function Find-Calculator {
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children,
        [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($win in $windows) {
        if ($win.Current.ClassName -notin @('ApplicationFrameWindow','Windows.UI.Core.CoreWindow','WinUIDesktopWin32WindowClass')) { continue }
        $display = Get-CalcControl $win 'CalculatorResults'
        if (!$display) { continue }
        $proc = Get-Process -Id $display.Current.ProcessId
        if ($proc.Path -notmatch '\\WindowsApps\\Microsoft\.WindowsCalculator_[^\\]+_8wekyb3d8bbwe\\Calculator(App)?\.exe$') { continue }
        [pscustomobject]@{Window=$win; Display=$display; ProcessId=$proc.Id}
    }
}
$deadline = [DateTime]::UtcNow.AddSeconds(6)
do {
    $found = @(Find-Calculator)
    if ($found.Count -gt 1) { throw 'Multiple calculators' }
    if ($found.Count -eq 1) { break }
    Start-Sleep -Milliseconds 150
} while ([DateTime]::UtcNow -lt $deadline)
if ($found.Count -ne 1) { throw 'Calculator unavailable' }
$target = $found[0]
$buttons = @{}
foreach ($name in ($buttonIds | Select-Object -Unique)) {
    $button = Get-CalcControl $target.Window $name
    if (!$button -or $button.Current.ProcessId -ne $target.ProcessId -or !$button.Current.IsEnabled -or $button.Current.IsOffscreen) { throw 'Switch to Standard mode' }
    $buttons[$name] = $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
}
foreach ($name in $buttonIds) {
    $buttons[$name].Invoke()
    Start-Sleep -Milliseconds 70
}
for ($attempt=0; $attempt -lt 15; $attempt++) {
    $result = $target.Display.Current.Name -replace '[^0-9\u2212-]', '' -replace '\u2212','-'
    if ($result -ceq $env:ULTRON_RESULT) {
        [Console]::WriteLine('OK ' + $result)
        exit 0
    }
    Start-Sleep -Milliseconds 100
}
throw 'Unverified display'
