param(
    [Parameter(Mandatory)][string] $Candidate,
    [Parameter(Mandatory)][string] $Evidence,
    [switch] $NormalEditor
)

$ErrorActionPreference = 'Stop'
$Candidate = (Resolve-Path -LiteralPath $Candidate).Path
$Evidence = [IO.Path]::GetFullPath($Evidence)
if (Test-Path -LiteralPath $Evidence) { throw 'Evidence directory already exists.' }
if (Test-Path -LiteralPath (Join-Path $Candidate 'sr18-protected-runtime')) {
    throw 'Use a new expansion of the synthetic candidate.'
}
$cycle17Release = Get-Content -LiteralPath (Join-Path $Candidate 'memo-protected-release.json') -Raw | ConvertFrom-Json
$null = New-Item -ItemType Directory -Path $Evidence

function Get-TrialWindow {
    param([int] $ProcessId)
    foreach ($cycle17Child in (Get-CimInstance Win32_Process -Filter "ParentProcessId = $ProcessId")) {
        if ($cycle17Child.Name -eq 'msedge.exe') {
            $cycle17Window = Get-Process -Id $cycle17Child.ProcessId -ErrorAction SilentlyContinue
            if ($cycle17Window -and $cycle17Window.MainWindowHandle -ne 0) { return $cycle17Window }
        } elseif ($cycle17Child.Name -in 'cmd.exe', 'py.exe', 'python.exe', 'python3.exe') {
            $cycle17Nested = Get-TrialWindow -ProcessId $cycle17Child.ProcessId
            if ($cycle17Nested) { return $cycle17Nested }
        }
    }
}

$cycle17Result = [ordered]@{
    spec = 'SRL18-CMD-VISIBLE/1'
    runId = [guid]::NewGuid().ToString()
    utcStarted = [DateTimeOffset]::UtcNow.ToString('o')
    head = $cycle17Release.commit
    tree = $cycle17Release.tree
    status = 'FAIL'
}
$cycle18Parameters = @('/d','/c','START-MEMO-WINDOWS-18.cmd')
if (-not $NormalEditor) { $cycle18Parameters += '--migration' }
if ($NormalEditor) { Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes }
$cycle17Launcher = Start-Process -FilePath 'cmd.exe' -ArgumentList $cycle18Parameters `
    -WorkingDirectory $Candidate -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $Evidence 'launcher-out.txt') `
    -RedirectStandardError (Join-Path $Evidence 'launcher-err.txt')
$cycle17Edge = $null
try {
    $cycle17Deadline = [DateTimeOffset]::UtcNow.AddSeconds(25)
    $cycle18Ready = $false
    do {
        if ($cycle17Launcher.HasExited) { throw 'Launcher exited before opening dedicated Edge.' }
        $cycle17Edge = Get-TrialWindow -ProcessId $cycle17Launcher.Id
        if ($cycle17Edge -and $NormalEditor) {
            $cycle18Window = [Windows.Automation.AutomationElement]::FromHandle($cycle17Edge.MainWindowHandle)
            $cycle18Buttons = $cycle18Window.FindAll([Windows.Automation.TreeScope]::Descendants,
                [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,
                    [Windows.Automation.ControlType]::Button))
            foreach ($cycle18Button in $cycle18Buttons) {
                if ($cycle18Button.Current.Name -match 'ブラウザ 保存済み' -and $cycle18Button.Current.IsEnabled) {
                    $cycle18Ready = $true
                    break
                }
            }
        } elseif ($cycle17Edge -and $cycle17Edge.MainWindowTitle -match '移行・差分救済試験') {
            $cycle18Ready = $true
        }
        if ($cycle18Ready) { break }
        Start-Sleep -Milliseconds 250
    } while ([DateTimeOffset]::UtcNow -lt $cycle17Deadline)
    if (-not $cycle18Ready) {
        throw 'The owned app did not expose its ready state in time.'
    }
    $cycle17Result.browser = $cycle17Edge.MainModule.FileVersionInfo.ProductVersion.Trim()
    $cycle17Result.visibleWindow = $true
    $cycle17Result.mode = if ($NormalEditor) { 'normal-editor-with-saved-status-button' } else { 'migration-title' }
    $cycle17Prefix = 'http://127.0.0.1:48722/__memo_daily_trial__/'
    $cycle17Found = Invoke-RestMethod -Uri ($cycle17Prefix + '__memo_verified_release__') -TimeoutSec 5
    if ($cycle17Found.commit -ne $cycle17Release.commit -or $cycle17Found.tree -ne $cycle17Release.tree) {
        throw 'The window origin failed fixed revision verification.'
    }
    $cycle17Receipt = Get-Content -LiteralPath (Join-Path $Candidate 'sr18-protected-runtime/profile-release.sha256') -Raw
    if ($cycle17Receipt.Trim() -ne $cycle17Found.receiptSha256) { throw 'Dedicated profile failed release verification.' }
    $cycle17Result.dedicatedProfileReceipt = $cycle17Found.receiptSha256
    if (-not $cycle17Edge.CloseMainWindow()) { throw 'Could not ask the owned Edge window to close.' }
    if (-not $cycle17Launcher.WaitForExit(10000) -or $cycle17Launcher.ExitCode -ne 0) {
        throw 'The launcher did not close normally with its Edge window.'
    }
    $cycle17Result.normalClose = $true
    $cycle17Result.status = 'PASS'
} catch {
    $cycle17Result.error = $_.Exception.Message
    throw
} finally {
    if ($cycle17Edge -and -not $cycle17Edge.HasExited) {
        $null = $cycle17Edge.CloseMainWindow()
    }
    $cycle17Result.utcFinished = [DateTimeOffset]::UtcNow.ToString('o')
    $cycle17Result | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Evidence 'cmd-visible.json') -Encoding UTF8
}
