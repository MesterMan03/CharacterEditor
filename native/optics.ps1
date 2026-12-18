param([string]$Label = 'latest',[string]$Bin = (Join-Path $PSScriptRoot '../../Whatever/target/debug'))
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
bun (Join-Path $PSScriptRoot 'fixture.ts') optics
if ($LASTEXITCODE) {throw 'Preparing optics test failed'}
$mode='optics'
$dir = Join-Path $root ".bench/split/$mode"
$storage = Join-Path (Join-Path $dir $Label) ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$p = Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
if (!$p.WaitForExit(45000)) {
  $p.Kill()
  throw 'Optics test timed out, see .bench/split/optics'
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 10
$p.Refresh()
if ($p.ExitCode -or (Select-String -Path (Join-Path $dir '*.txt') -Pattern 'ERROR|panicked' -Quiet)) {throw 'Optics test failed'}
$files = Get-ChildItem -LiteralPath $storage -Recurse -Filter '*.png'
if ($files.Count -ne 7) {throw 'Expected seven coat exports'}
$files | Select-Object Name,Length
