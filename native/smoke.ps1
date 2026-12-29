param([switch]$Standalone,[string]$Bin = (& (Join-Path $PSScriptRoot 'runtime-bin.ps1')))
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
& (Join-Path $Bin 'wmod.exe') project check (Join-Path $root 'whatever.wproject')
if ($LASTEXITCODE) {throw "Project validation failed ($LASTEXITCODE)"}
if ($Standalone) {
  bun (Join-Path $PSScriptRoot 'standalone.ts')
  $mode='standalone'
} else {
  bun (Join-Path $PSScriptRoot 'fixture.ts') play
  $mode='play'
}
if ($LASTEXITCODE) {throw 'Preparing smoke test failed'}
$dir = Join-Path $root ".local/split/$mode"
$storage = Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$p = Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
$watch = [Diagnostics.Stopwatch]::StartNew()
while (!$p.WaitForExit(1000)) {
  $errorLines = Select-String -Path (Join-Path $dir 'std*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:'
  if ($errorLines -or $watch.Elapsed.TotalSeconds -gt 75) {
    if (!$p.HasExited) { $p.Kill() }
    if ($errorLines) { throw ($errorLines -join [Environment]::NewLine) }
    throw 'Desktop smoke test timed out, see .local/split'
  }
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 10
$id = if ($Standalone) {'character_editor_standalone'} else {'character_editor'}
$files = Get-ChildItem -LiteralPath (Join-Path $storage "Whatever Games/$id/files") -File -Recurse
$files | Select-Object Name,Length
if (Select-String -Path (Join-Path $dir 'std*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:' -Quiet) {throw "Player error in $dir"}
if ($Standalone) {
  if ($p.ExitCode -or $files.Name -notcontains 'standalone.txt') {throw 'Standalone renderer test failed'}
} elseif ($p.ExitCode -or $files.Name -notcontains 'smoke.txt' -or $files.Name -notcontains 'desktop-test.png') {throw 'Desktop smoke test failed'}
