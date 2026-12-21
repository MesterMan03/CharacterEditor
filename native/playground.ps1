# Run the real desktop client with private storage and a test-only script entry.
param([ValidateSet("skin","playground","range","inventory","arcade","eyes","carries","grips","bandwidth","rockets","sandbox","damage","belts","models","distance","resizing","digits","hotbar","limbs","fitting","crowd","midway","party","takes","motion","controls","mounting","workshop")][string]$Case="playground",[switch]$Validate,
  [string]$Bin=(Join-Path $PSScriptRoot '../../Whatever/target/character-editor/debug'),
  [int]$TimeoutSeconds=180)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$Bin=(Resolve-Path $Bin).Path
if ($Validate) {
  & (Join-Path $Bin 'wmod.exe') project check (Join-Path $root 'whatever.wproject')
  if ($LASTEXITCODE) {throw "Project validation failed ($LASTEXITCODE)"}
}
bun (Join-Path $PSScriptRoot 'fixture.ts') $Case
if ($LASTEXITCODE) {throw 'Preparing native fixture failed'}
$dir=Join-Path $root ".bench/split/$Case"
$storage=Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$player=Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
$watch=[Diagnostics.Stopwatch]::StartNew()
while (!$player.WaitForExit(500)){
  $errors=Select-String -Path (Join-Path $dir 'std*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:'
  if ($errors -or $watch.Elapsed.TotalSeconds -gt $TimeoutSeconds) {
    if (!$player.HasExited) { $player.Kill() }
    if ($errors){throw ($errors -join [Environment]::NewLine)}
    throw "Desktop fixture timed out in $dir"
  }
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 10
$report=Get-ChildItem -LiteralPath $storage -Recurse -File -Filter "$Case.json" | Select-Object -First 1
if ($player.ExitCode -or !$report -or (Select-String -Path (Join-Path $dir 'std*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:' -Quiet)){
  throw "Player failed in $dir ($($player.ExitCode))"
}
Get-Content -LiteralPath $report.FullName
Write-Output $report.DirectoryName
