param([switch]$Wardrobe,[string]$Bin=(Join-Path $PSScriptRoot '../../Whatever/target/character-editor/debug'))
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$case=if($Wardrobe){'wardrobe'}else{'characters'}
bun (Join-Path $PSScriptRoot 'fixture.ts') $case
if ($LASTEXITCODE) {throw 'Preparing character benchmark failed'}
$dir = Join-Path $root ".bench/split/$case"
$storage = Join-Path $dir ([guid]::NewGuid().ToString())
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$storage
$env:WHATEVER_SCRIPT_VM='jsc-trusted'
$p = Start-Process -FilePath (Join-Path $Bin 'Whatever.exe') -WorkingDirectory $dir -WindowStyle Hidden -ArgumentList @('--project','"whatever.wproject"') -RedirectStandardOutput (Join-Path $dir 'stdout.txt') -RedirectStandardError (Join-Path $dir 'stderr.txt') -PassThru
if (!$p.WaitForExit(70000)) {
  $p.Kill()
  throw 'Character benchmark timed out, see .bench/split'
}
Get-Content (Join-Path $dir 'stderr.txt') -Tail 9
$files=Get-ChildItem -LiteralPath $storage -Recurse -File
$files | Select-Object Name,Length
if ($p.ExitCode -or $files.Name -notcontains "$case.json" -or (Select-String -Path (Join-Path $dir '*.txt') -Pattern 'ERROR|panicked' -Quiet)) {throw 'Character benchmark failed'}
$asset=($files | Where-Object Name -eq "$case.json").Directory
Get-Content (Join-Path $asset.FullName "$case.json")
Write-Output $asset.FullName
