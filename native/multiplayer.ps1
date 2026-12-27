# Run independent desktop players with private profile and network directories.
param([switch]$Steam,[string]$Character,[ValidateRange(2,4)][int]$Players=2,
      [string]$Bin=(Join-Path $PSScriptRoot '../../Whatever/target/character-editor/debug'),
      [int]$TimeoutSeconds=280)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$Bin=(Resolve-Path $Bin).Path
bun (Join-Path $PSScriptRoot 'fixture.ts') multiplayer
if ($LASTEXITCODE) {throw 'Preparing native fixture failed'}
$dir=Join-Path $root '.local/split/multiplayer'
$out=Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$watch=[Diagnostics.Stopwatch]::StartNew()
$started=@()
$stores=@()
$informed=$false
$probed=$false
$acknowledged=$false
Write-Output $out
$cwd=$dir
if($Steam){
  if ($Players -ne 2) {throw 'The single-account Steam fixture uses one guest'}
  . (Join-Path $PSScriptRoot 'steam-runtime.ps1')
  $Bin=New-SteamTestPlayer $Bin $out
  $cwd=$Bin
}
try {
  for($i=0;$i -lt $Players;$i++){
    $folder=Join-Path $out "player$i"
    $env:WHATEVER_TEST_STORAGE=$folder
    $storage=Join-Path $folder 'Whatever/character_editor/editor'
    $stores+=$storage
    New-Item -ItemType Directory -Path $storage -Force | Out-Null
    $custom=($i -eq 1 -and $Character)
    if($custom){Copy-Item -LiteralPath $Character -Destination (Join-Path $storage 'visitor.json')}
    $profile=@{index=$i;players=$Players;steam=[bool]$Steam;custom=$custom} | ConvertTo-Json -Compress
    [IO.File]::WriteAllText((Join-Path $storage 'role.json'),$profile)
    $network=Join-Path $folder 'network'
    $argsList=@('--project',('"'+(Join-Path $dir 'whatever.wproject')+'"'),'--network-data',('"'+$network+'"'))
    if ($Steam -and !$i) {$argsList+=@('+connect_lobby','109775241012345678')}
    $started+=Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $cwd -WindowStyle Hidden -ArgumentList $argsList -RedirectStandardOutput (Join-Path $folder 'stdout.txt') -RedirectStandardError (Join-Path $folder 'stderr.txt') -PassThru
  }
  while ($watch.Elapsed.TotalSeconds -lt $TimeoutSeconds){
    if ($Steam -and !$probed -and (Test-Path (Join-Path $stores[0] 'probe.txt'))) {
      Copy-Item -LiteralPath (Join-Path $stores[0] 'probe.txt') -Destination $stores[1]
      $probed=$true
    }
    if ($Steam -and !$acknowledged -and (Test-Path (Join-Path $stores[1] 'done.txt'))) {
      Copy-Item -LiteralPath (Join-Path $stores[1] 'done.txt') -Destination $stores[0]
      $acknowledged=$true
    }
    if (!$informed -and (Test-Path (Join-Path $stores[0] 'address.txt'))){
      for($i=1;$i -lt $Players;$i++){Copy-Item -LiteralPath (Join-Path $stores[0] 'address.txt') -Destination $stores[$i]}
      $informed=$true
    }
    $failures=Select-String -Path (Join-Path $out 'player*/std*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:'
    if ($failures){throw ($failures -join [Environment]::NewLine)}
    $finished=0
    for($i=0;$i -lt $Players;$i++){
      $p=$started[$i]
      if ($p.HasExited) {
        $finished++
        if($p.ExitCode -or !(Test-Path (Join-Path $stores[$i] 'multiplayer.json'))){throw "Player $i failed ($($p.ExitCode))"}
      }
    }
    if ($finished -eq $Players) {
      foreach($store in $stores){Get-Content (Join-Path $store 'multiplayer.json')}
      Write-Output $out
      return
    }
    Start-Sleep -Milliseconds 250
  }
  throw 'Player timeout'
} finally {
  foreach($p in $started){if(!$p.HasExited){$p.Kill()}}
  foreach($folder in (Get-ChildItem -LiteralPath $out -Directory -Filter 'player*')){
    Get-Content -Path (Join-Path $folder.FullName 'std*.txt') -Tail 10 | ForEach-Object { $_ -replace '\d{16,20}', '<SteamID>' }
  }
}
