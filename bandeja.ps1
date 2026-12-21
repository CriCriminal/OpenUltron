# Windows PowerShell 5.1. Solo selecciona una carpeta de Foxmail.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$ui = [System.Windows.Automation.AutomationElement]
$tree = [System.Windows.Automation.ControlType]::TreeItem
$filter = [System.Windows.Automation.PropertyCondition]::new($ui::ControlTypeProperty, $tree)
$scope = [System.Windows.Automation.TreeScope]::Descendants
$selection = [System.Windows.Automation.SelectionItemPattern]::Pattern
for ($attempt=0; $attempt -lt 12; $attempt++) {
    Start-Sleep -Milliseconds 350
    $apps = @(Get-Process -Name Foxmail -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
    if ($apps.Count -gt 1) { exit 2 }
    if ($apps.Count -eq 0) { continue }
    $window = $ui::FromHandle($apps[0].MainWindowHandle)
    if ($window.Current.ProcessId -ne $apps[0].Id -or $window.Current.IsOffscreen) { continue }
    $folders = @($window.FindAll($scope,$filter) | Where-Object {
        $_.Current.ProcessId -eq $apps[0].Id -and
        $_.Current.Name -match '^(Inbox|Bandeja de entrada|Recibidos)(\s*\(\d+\))?$'
    })
    if ($folders.Count -gt 1) { exit 2 }
    if ($folders.Count -eq 0) { continue }
    $folder = $folders[0]
    if ($folder.Current.IsOffscreen -or !$folder.Current.IsEnabled) { exit 2 }
    $item = $folder.GetCurrentPattern($selection)
    $item.Select()
    if ($item.Current.IsSelected -and !$window.Current.IsOffscreen) { exit 0 }
    exit 2
}
exit 2
