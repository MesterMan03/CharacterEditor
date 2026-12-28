param([switch]$Wardrobe,[switch]$Interaction,[switch]$Variations,[string]$Bin=(Join-Path $PSScriptRoot '../../Whatever/target/character-editor/debug'))
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$case=if($Wardrobe){'wardrobe'}elseif($Interaction){'interaction'}elseif($Variations){'variations'}else{'characters'}
bun (Join-Path $PSScriptRoot 'fixture.ts') $case
if ($LASTEXITCODE) {throw 'Preparing character benchmark failed'}
$dir = Join-Path $root ".local/split/$case"
$storage = Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$p = Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
$limit = if ($Variations -or $Interaction) {240} else {70}
$watch = [Diagnostics.Stopwatch]::StartNew()
while (!$p.WaitForExit(1000)) {
  $errorLines = Select-String -Path (Join-Path $dir '*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:'
  if ($errorLines -or $watch.Elapsed.TotalSeconds -gt $limit) {
    if (!$p.HasExited) { $p.Kill() }
    if ($errorLines) { throw ($errorLines -join [Environment]::NewLine) }
    throw 'Character benchmark timed out, see .local/split'
  }
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 9
$files=Get-ChildItem -LiteralPath $storage -Recurse -File
if (!$Variations) { $files | Select-Object Name,Length }
if ($p.ExitCode -or $files.Name -notcontains "$case.json" -or (Select-String -Path (Join-Path $dir '*.txt') -CaseSensitive -Pattern 'ERROR|panicked|^error:' -Quiet)) {throw 'Character benchmark failed'}
$asset=($files | Where-Object Name -eq "$case.json").Directory
if (!$Variations) { Get-Content (Join-Path $asset.FullName "$case.json") }
Write-Output $asset.FullName
