param(
    [Parameter(Mandatory)][string] $UserData,
    [Parameter(Mandatory)][string] $ExpectedUrl
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$expected = [uri] $ExpectedUrl
if ($expected.AbsoluteUri -cne 'https://tetsujisugimori-coder.github.io/memo/') {
    throw 'HOLD_SCOPE: Expected URL is outside the approved exact match.'
}

function Test-PlainItem {
    param([string] $Path, [bool] $Directory)
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'HOLD_SCOPE: file or directory type changed.'
    }
}

function Read-StaticJson {
    param([string] $Path, [long] $MaximumBytes)
    Test-PlainItem -Path $Path -Directory $false
    $before = (Get-Item -LiteralPath $Path -Force).LastWriteTimeUtc
    $share = [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete
    $file = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, $share)
    try {
        if ($file.Length -gt $MaximumBytes) { throw 'HOLD_READ: file exceeds metadata bound.' }
        $length = $file.Length
        $reader = [IO.StreamReader]::new($file, [Text.UTF8Encoding]::new($false, $true), $true, 4096, $true)
        try { $body = $reader.ReadToEnd() } finally { $reader.Dispose() }
        if ($file.Position -ne $length -or $file.Length -ne $length -or
            (Get-Item -LiteralPath $Path -Force).LastWriteTimeUtc -ne $before) {
            throw 'HOLD_READ: metadata changed during the read.'
        }
    } finally { $file.Dispose() }
    return ($body | ConvertFrom-Json -ErrorAction Stop)
}

function Get-UrlMatch {
    param($Bookmarks, [string] $Url)
    $nodes = [Collections.Generic.Stack[object]]::new()
    foreach ($root in $Bookmarks.roots.PSObject.Properties) {
        if ($null -ne $root.Value) { $nodes.Push($root.Value) }
    }
    while ($nodes.Count) {
        $node = $nodes.Pop()
        if ($node.type -ceq 'url' -and $node.url -ceq $Url) { return $true }
        foreach ($child in $node.children) {
            if ($null -ne $child) { $nodes.Push($child) }
        }
    }
    return $false
}

try {
    $root = (Resolve-Path -LiteralPath $UserData).Path
    Test-PlainItem -Path $root -Directory $true
    $state = Read-StaticJson -Path (Join-Path $root 'Local State') -MaximumBytes (16MB)
    if ($null -eq $state.profile.info_cache) { throw 'HOLD_SCOPE: Edge profile index unavailable.' }
    $matchingProfiles = [Collections.Generic.List[object]]::new()
    $unresolved = 0
    $candidates = 0
    foreach ($entry in $state.profile.info_cache.PSObject.Properties) {
        if ($entry.Name -cnotmatch '^Default$|^Profile [0-9]+$') {
            $unresolved++
            continue
        }
        $candidates++
        $folder = Join-Path $root $entry.Name
        try {
            Test-PlainItem -Path $folder -Directory $true
            $file = Join-Path $folder 'Bookmarks'
            if (-not (Test-Path -LiteralPath $file -ErrorAction Stop)) { continue }
            $bookmark = Read-StaticJson -Path $file -MaximumBytes (64MB)
            if (Get-UrlMatch -Bookmarks $bookmark -Url $expected.AbsoluteUri) {
                $matchingProfiles.Add([ordered]@{ localProfileId = $entry.Name })
            }
        } catch { $unresolved++ }
    }
    [ordered]@{ candidates = $candidates; exactMatches = $matchingProfiles.Count; unreadable = $unresolved;
        profiles = @($matchingProfiles.ToArray()); currentProfile = 'UNKNOWN' } | ConvertTo-Json -Depth 4
} catch {
    Write-Error 'HOLD: Edge metadata could not be read within the approved scope.'
    exit 1
}
