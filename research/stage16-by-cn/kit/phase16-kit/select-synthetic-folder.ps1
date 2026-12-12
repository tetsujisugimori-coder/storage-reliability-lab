param(
  [Parameter(Mandatory=$true)][string]$TargetRecord,
  [Parameter(Mandatory=$true)][string]$FixtureRoot,
  [switch]$Select
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
if (!("SrlTestWindow" -as [type])) { Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SrlTestWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint flags);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
}
'@
}
$recordPath = (Resolve-Path -LiteralPath $TargetRecord).Path
$target = Get-Content -Raw -LiteralPath $recordPath | ConvertFrom-Json
$run = Split-Path -Parent $recordPath
$runs = (Resolve-Path -LiteralPath $FixtureRoot).Path
$directory = (Resolve-Path -LiteralPath $target.path).Path
if ((Split-Path -Parent $run) -ne $runs -or (Split-Path -Leaf $run) -ne $target.runId -or
    $target.runId -notlike "native-folder-*" -or (Split-Path -Parent $directory) -ne $run -or
    (Split-Path -Leaf $directory) -notmatch '^SRL16-PICK-[0-9a-f-]{36}$') {
  throw "The selected path is outside the synthetic fixture."
}
$browserPid = [int]$target.pid
$owned = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $browserPid"
if ($owned.Name -ne "msedge.exe" -or !$owned.CommandLine.Contains((Join-Path $run "edge-profile"))) {
  throw "A dedicated browser process could not be verified."
}
$a = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$cond = [System.Windows.Automation.PropertyCondition]::new($a::ClassNameProperty, "#32770")
$until = [DateTime]::UtcNow.AddSeconds(7)
do {
  $dialogs = @($a::RootElement.FindAll($scope::Children, $cond) | Where-Object {
    if ($_.Current.IsOffscreen) { return $false }
    if ($_.Current.ProcessId -eq $browserPid) { return $true }
    $owner = [SrlTestWindow]::GetAncestor([IntPtr]$_.Current.NativeWindowHandle, 3)
    [uint32]$ownerProcess = 0
    if ($owner -eq [IntPtr]::Zero) { return $false }
    [void][SrlTestWindow]::GetWindowThreadProcessId($owner, [ref]$ownerProcess)
    return $ownerProcess -eq $browserPid
  })
  if (!$dialogs) { Start-Sleep -Milliseconds 250 }
} until ($dialogs -or [DateTime]::UtcNow -ge $until)
if ($dialogs.Count -ne 1) { throw "Expected one visible synthetic browser modal. Found $($dialogs.Count)." }
$dialog = $dialogs[0]
$elements = $dialog.FindAll($scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$fields = @($elements | Where-Object {$_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit})
$buttons = @($elements | Where-Object {
  $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
  $_.Current.AutomationId -in "1","2"
})
if (!$Select) {
  $fields + $buttons | ForEach-Object {
    [PSCustomObject]@{id=$_.Current.AutomationId; class=$_.Current.ClassName; type=$_.Current.ControlType.ProgrammaticName}
  }
  exit 0
}
$edit = @($fields | Where-Object {$_.Current.AutomationId -eq "1148"})
$submit = @($buttons | Where-Object {$_.Current.AutomationId -eq "1"})
if ($edit.Count -ne 1 -or $submit.Count -ne 1) { throw "The exact folder input and Select button could not be verified." }
$field = $edit[0].GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
$field.SetValue($directory)
if ($field.Current.Value -ne $directory) { throw "The typed folder path did not round trip." }
$submit[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
