param([string]$Bin = (Join-Path $PSScriptRoot '../../Whatever/target/debug'))
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
& (Join-Path $Bin 'wmod.exe') project check (Join-Path $root 'whatever.wproject')
if ($LASTEXITCODE) {throw "Project validation failed ($LASTEXITCODE)"}
bun (Join-Path $PSScriptRoot 'fixture.ts') play
if ($LASTEXITCODE) {throw 'Preparing smoke test failed'}
$dir = Join-Path $root '.bench/play'
$storage = Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$p = Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
if (!$p.WaitForExit(45000)) {
  $p.Kill()
  throw 'Desktop smoke test timed out, see .bench/play'
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 10
$files = Get-ChildItem -LiteralPath $storage -File -Recurse
$files | Select-Object Name,Length
if ($p.ExitCode -or $files.Name -notcontains 'smoke.txt' -or $files.Name -notcontains 'desktop-test.png') {throw 'Desktop smoke test failed'}
