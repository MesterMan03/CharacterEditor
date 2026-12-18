param([string]$Label = 'latest',[string]$Bin = (Join-Path $PSScriptRoot '../../Whatever/target/debug'))
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
bun (Join-Path $PSScriptRoot 'fixture.ts') profile
if ($LASTEXITCODE) {throw 'Preparing profile failed'}
$mode='profile'
$dir = Join-Path $root ".bench/split/$mode"
$storage = Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$env:WHATEVER_PROFILE_DIR=Join-Path $dir $Label
$env:WHATEVER_PROFILE_FRAMES='7200'
$p = Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
if (!$p.WaitForExit(45000)) {
  $p.Kill()
  throw 'Profile timed out, see .bench/split/profile'
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 10
$p.Refresh()
if ($p.ExitCode -or (Select-String -Path (Join-Path $dir '*.txt') -Pattern 'ERROR|panicked' -Quiet)) {throw 'Profile failed'}
if (!(Test-Path $env:WHATEVER_PROFILE_DIR)) {throw 'No profile produced. Check that the player and engine DLLs come from the same workspace build.'}
Get-ChildItem $env:WHATEVER_PROFILE_DIR
