# Exercise the packaged launcher and its shipped player. All writes are
# redirected into a fresh test directory. EOF ends the test cleanly.
param([Parameter(Mandatory=$true)][string]$Build, [int]$TimeoutSeconds=180)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $Build).Path
$launcher=Join-Path $root 'Character Editor.exe'
$meta=Get-Content -LiteralPath (Join-Path $root 'build.json') -Raw | ConvertFrom-Json
if ($meta.engine_version -ne '0.18.0' -or !$meta.mods.blasters -or !$meta.mods.playground) {throw 'Build manifest is incomplete'}
$appId=Join-Path $root 'steam_appid.txt'
$isSteam=Test-Path -LiteralPath $appId
if ($isSteam) {
  if ((Get-Content -LiteralPath $appId -Raw).Trim() -ne '480') {throw 'Expected development Steam app 480'}
  foreach ($lib in 'steam_api64.dll','whatever_steam.dll') {
    if (!(Test-Path -LiteralPath (Join-Path $root "bin/$lib"))) {throw "Missing Steam dependency $lib"}
  }
}
$work=Join-Path $PSScriptRoot ('../.bench/package-check/'+[guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
$work=(Resolve-Path $work).Path
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$work
$env:WHATEVER_STEP_INPUT='1'
$steps=Join-Path $work 'input.txt'
@('{"ticks":200,"done":1}','{"ticks":2,"keys":["KeyP"]}','{"ticks":6,"done":2}','{"ticks":2,"keys":["Escape"]}','{"ticks":28,"done":3}') | Set-Content -LiteralPath $steps -Encoding ASCII
$out=Join-Path $work 'stdout.txt'
$err=Join-Path $work 'stderr.txt'
Write-Output ("Testing Windows build "+$meta.build_number+" in "+$work)
$proc=Start-Process -FilePath $launcher -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardInput $steps -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
if (!$proc.WaitForExit($TimeoutSeconds*1000)){ throw "Launcher did not finish in time, see $work" }
$proc.WaitForExit()
$log=(Get-Content -LiteralPath $out,$err) -join "`n"
Write-Output ($log -replace '\d{16,20}', '<SteamID>')
if ($isSteam -and $log -match 'Steamworks unavailable') {throw 'Packaged player could not load Steam. Start Steam before this test.'}
if ($proc.ExitCode -or $log -cmatch 'ERROR|panicked' -or !($log -match 'STEP_FINISHED 3')) { throw ("Build test failed with status "+$proc.ExitCode) }
Write-Output "Completed packaged menu and picker smoke test."
