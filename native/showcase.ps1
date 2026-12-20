param(
  [string]$Source = (Join-Path $PSScriptRoot '../mods/fursuit/scripts/studies'),
  [string]$Names = '*',
  [string]$Views = 'body,head,side',
  [int]$Size = 1024,
  [string]$Bin = (Join-Path $PSScriptRoot '../../Whatever/target/character-editor/debug')
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$dir=Join-Path $root '.bench/split/showcase'
$files=Get-ChildItem -LiteralPath $Source -Filter '*.json' -File | Where-Object { $Names -eq '*' -or $_.BaseName -in $Names.Split(',') }
if (!$files -or $Size -lt 256 -or $Size -gt 3000) {throw 'Expected at least one project and an output dimension from 256 to 3000'}
bun (Join-Path $PSScriptRoot 'fixture.ts') showcase
if ($LASTEXITCODE) {throw 'Preparing character showcase failed'}
$storage=Join-Path $dir ([guid]::NewGuid().ToString())
$asset=Join-Path $storage 'Whatever/character_editor/editor'
$inputDir=Join-Path $asset 'input'
New-Item -ItemType Directory -Path $inputDir -Force | Out-Null
$poses=@{body=@(19,3);front=@(0,0);back=@(160,2);side=@(78,2);head=@(-16,3);profile=@(73,5);turn=@(-38,1);paw=@(0,0);pawside=@(85,1);pawback=@(166,0);pawturn=@(-45,-25)}
$queue=@()
foreach ($item in $files) {
 if ($item.BaseName -notmatch '^[A-Za-z0-9_-]+$') {throw 'Invalid project file name'}
 Copy-Item -LiteralPath $item.FullName -Destination $inputDir
 foreach ($pose in $Views.Split(',')) {
   if (!$poses.ContainsKey($pose)) {throw "Unknown view $pose"}
   $queue+=@{id=$item.BaseName;pose=$pose;yaw=$poses[$pose][0];tilt=$poses[$pose][1];size=$Size}
 }
}
[IO.File]::WriteAllText((Join-Path $asset 'batch.json'),(ConvertTo-Json -InputObject $queue -Compress),(New-Object System.Text.UTF8Encoding($false)))
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$p=Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
$watch=[Diagnostics.Stopwatch]::StartNew()
while (!$p.WaitForExit(1000)) {
  $errorLines=Select-String -Path (Join-Path $dir 'std*.txt') -Pattern 'ERROR|panicked'
  if ($errorLines -or $watch.Elapsed.TotalSeconds -gt (90 + $queue.Length * 6)) {
    if (!$p.HasExited) { $p.Kill() }
    if ($errorLines) { throw ($errorLines -join [Environment]::NewLine) }
    throw "Showcase timed out, see $dir"
  }
}
$images=Get-ChildItem -LiteralPath $asset -Filter '*.png' -File
if ($p.ExitCode -or $images.Count -ne $queue.Length -or !(Test-Path -LiteralPath (Join-Path $asset 'showcase.json'))) {
  Get-Content -LiteralPath (Join-Path $dir 'stdout.txt') -Tail 10
  throw 'Character export failed'
}
Write-Output ("Exported "+$images.Count+" views in "+[Math]::Round($watch.Elapsed.TotalSeconds,1)+" s")
Write-Output $asset
