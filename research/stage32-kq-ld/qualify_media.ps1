param(
  [Parameter(Mandatory=$true)][ValidateSet('Create','Watch','IndependentRead','EncryptedCustody','EncryptedRead')][string]$Mode,
  [Parameter(Mandatory=$true)][string]$Scratch,
  [Parameter(Mandatory=$true)][string]$Label,
  [Parameter(Mandatory=$true)][string]$Model,
  [int]$WatchSeconds=600,
  [string]$ApprovedPlan,
  [string]$CustodyFolder
)
$ErrorActionPreference='Stop'
function Save-NewJson($Name,$Value) {
  $path=[IO.Path]::Combine($Scratch,$Name)
  $bytes=[Text.Encoding]::UTF8.GetBytes(($Value | ConvertTo-Json -Depth 8))
  $file=[IO.File]::Open($path,'CreateNew','Write','None')
  try { $file.Write($bytes,0,$bytes.Length); $file.Flush($true) } finally { $file.Dispose() }
}
function Get-HashText($Text) {
  $hash=[Security.Cryptography.SHA256]::Create()
  try { [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($Text))).Replace('-','').ToLowerInvariant() }
  finally { $hash.Dispose() }
}
function Get-Target {
  $targets=@(Get-Volume | Where-Object {$_.FileSystemLabel -ceq $Label})
  if($targets.Count -ne 1) { throw 'Target label is absent or ambiguous' }
  $v=$targets[0]
  if($v.FileSystem -ne 'exFAT' -or [string]$v.HealthStatus -ne 'Healthy' -or !$v.DriveLetter -or
      $v.Path -notmatch '^\\\\\?\\Volume\{[0-9a-fA-F-]{36}\}\\$') { throw 'Unexpected volume state' }
  $matches=@(Get-Partition -DriveLetter $v.DriveLetter)
  if($matches.Count -ne 1){throw 'Partition is not unique'}
  $p=$matches[0]
  $d=Get-Disk -Number $p.DiskNumber
  $system=Get-Partition -DriveLetter $env:SystemDrive.TrimEnd(':')
  if($d.FriendlyName.Trim() -ine $Model -or [string]$d.BusType -ne 'USB' -or $d.Number -eq $system.DiskNumber -or
     $d.Size -lt 1800000000000 -or $d.Size -gt 2200000000000 -or !$d.SerialNumber -or !$d.UniqueId -or
     $d.IsOffline -or $d.IsReadOnly -or $v.SizeRemaining -lt 2000000) { throw 'Unexpected physical target' }
  $fingerprint=Get-HashText ("{0}|{1}|{2}|{3}|{4}|{5}" -f $d.FriendlyName.Trim(),$d.SerialNumber.Trim(),$d.UniqueId.Trim(),$d.Size,$p.Offset,$v.Path)
  [pscustomobject]@{identity=$fingerprint;root=$v.Path;letter=[string]$v.DriveLetter;fileSystem='exFAT';bus='USB';
    diskBytes=$d.Size;volumeBytes=$v.Size;volumeFreeBytes=$v.SizeRemaining;distinctSystemDisk=$true}
}
function Match-Identity($Actual,$Expected) {
  if($Actual -cne $Expected) { throw 'Physical media fingerprint differs' }
}
function Run-Probe($Parameters) {
  $output=& python -B (Join-Path $PSScriptRoot 'qualify_media.py') @Parameters
  if($LASTEXITCODE -ne 0) { throw 'Synthetic probe failed' }
  ConvertFrom-Json ($output -join "`n")
}

$scratchItem=Get-Item -LiteralPath $Scratch
if(!$scratchItem.PSIsContainer -or $scratchItem.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected synthetic work area'}
$Scratch=$scratchItem.FullName
$original=[IO.Path]::Combine($Scratch,'synthetic-source.zip')
$binding=[IO.Path]::Combine($Scratch,'binding-local.json')
if($Mode -eq 'Create'){
  if([IO.File]::Exists($binding)){throw 'Existing local binding'}
  $target=Get-Target
  $fixture=Run-Probe @('build','--fixture',$original)
  $leaf='SRL32-KR-SYNTHETIC-'+[Guid]::NewGuid().ToString('N').Substring(0,12)
  $wrongRejected=$false
  try { Match-Identity ('0'*64) $target.identity } catch { $wrongRejected=$true }
  if(!$wrongRejected){throw 'Wrong media control failed'}
  Save-NewJson 'binding-local.json' ([ordered]@{identity=$target.identity;name=$leaf;sha256=$fixture.sha256;volumeLetterBefore=$target.letter})
  $probeTarget=Get-Target
  Match-Identity $probeTarget.identity $target.identity
  $folder=[IO.Path]::Combine($probeTarget.root,$leaf)
  & python -B -c 'from pathlib import Path; import sys; Path(sys.argv[1]).mkdir(exist_ok=False)' $folder
  if($LASTEXITCODE){throw 'New synthetic folder failed'}
  $mediaFile=[IO.Path]::Combine($folder,'synthetic-probe.zip')
  $write=Run-Probe @('write','--fixture',$original,'--media-file',$mediaFile,'--scratch',$Scratch,'--sha256',$fixture.sha256)
  $read=Run-Probe @('read','--media-file',$mediaFile,'--sha256',$fixture.sha256)
  Match-Identity (Get-Target).identity $target.identity
  $proof=[ordered]@{status='PASS';timestamp=[DateTimeOffset]::Now.ToString('o');scope='synthetic only';
    media=[ordered]@{fileSystem=$target.fileSystem;bus=$target.bus;diskBytes=$target.diskBytes;volumeBytes=$target.volumeBytes;
    volumeFreeBytes=$target.volumeFreeBytes;distinctSystemDisk=$true};wrongIdentityGuardTest=$wrongRejected;
    written=$write;directNewProcessReadback=$read}
  Save-NewJson 'KR-Synthetic-Before.json' $proof
  $proof | ConvertTo-Json -Depth 7 -Compress
  exit
}

$prior=Get-Content -LiteralPath $binding -Raw -Encoding UTF8 | ConvertFrom-Json
if($prior.name -cnotmatch '^SRL32-KR-SYNTHETIC-[a-f0-9]{12}$' -or $prior.sha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Invalid synthetic binding'}
if($Mode -in @('EncryptedCustody','EncryptedRead')){
  if($CustodyFolder -cnotmatch '^SRL32-KT-[a-f0-9]{12}$'){throw 'Missing approved custody folder'}
  $afterPath=[IO.Path]::Combine($Scratch,'KR-Synthetic-Watch.json')
  $after=Get-Content -LiteralPath $afterPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if($after.status -ne 'PASS' -or !$after.absentObservedAt -or !$after.physicalIdentityMatches -or
     $after.directNewProcessReadback.sha256 -cne $prior.sha256){throw 'Physical disconnect and renewed readback were not verified'}
  $plan=Get-Item -LiteralPath $ApprovedPlan
  if($plan.PSIsContainer -or $plan.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected custody plan'}
  $target=Get-Target
  Match-Identity $target.identity $prior.identity
  $folder=[IO.Path]::Combine($target.root,$CustodyFolder)
  $params=@()
  if($Mode -eq 'EncryptedRead'){$params+=@('--verify-only')}
  & python -B (Join-Path $PSScriptRoot 'encrypt_preservation.py') $plan.FullName $folder @params
  if($LASTEXITCODE -ne 0){throw 'Custody did not complete'}
  Match-Identity (Get-Target).identity $prior.identity
  exit
}
$absence=$null
if($Mode -eq 'Watch'){
  $until=[DateTime]::UtcNow.AddSeconds($WatchSeconds)
  while([DateTime]::UtcNow -lt $until) {
    $volumes=@(Get-Volume | Where-Object {$_.FileSystemLabel -ceq $Label})
    if($volumes.Count -eq 0 -and !$absence){$absence=[DateTimeOffset]::Now.ToString('o')}
    if($absence -and $volumes.Count -eq 1){break}
    if($volumes.Count -gt 1){throw 'Ambiguous media after reconnect'}
    Start-Sleep -Milliseconds 900
  }
  if(!$absence -or $volumes.Count -ne 1){throw 'Absence and return were not both observed'}
}
$target=Get-Target
Match-Identity $target.identity $prior.identity
$mediaFile=[IO.Path]::Combine($target.root,$prior.name,'synthetic-probe.zip')
$restoration=[IO.Path]::Combine($Scratch,('restored-synthetic-'+$Mode+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8)))
$read=Run-Probe @('read','--media-file',$mediaFile,'--scratch',$restoration,'--sha256',$prior.sha256)
Match-Identity (Get-Target).identity $prior.identity
$proof=[ordered]@{status='PASS';timestamp=[DateTimeOffset]::Now.ToString('o');scope='synthetic only';
  physicalIdentityMatches=$true;absentObservedAt=$absence;mode=$Mode;directNewProcessReadback=$read}
Save-NewJson ('KR-Synthetic-'+$Mode+'.json') $proof
$proof | ConvertTo-Json -Depth 7 -Compress
