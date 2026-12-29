# Exercise the packaged launcher and its shipped player. All writes are
# redirected into a fresh test directory. EOF ends the test cleanly.
param([Parameter(Mandatory=$true)][string]$Build, [switch]$CheckModelImport, [int]$TimeoutSeconds=180)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $Build).Path
# Runtime 0.19 names the executable after the core mod. Keep compatibility with Studio packages.
$launcherName=if (Test-Path -LiteralPath (Join-Path $root 'Character Editor.exe')) {'Character Editor.exe'} else {'Studio.exe'}
$launcher=Join-Path $root $launcherName
$meta=Get-Content -LiteralPath (Join-Path $root 'build.json') -Raw | ConvertFrom-Json
if ($meta.engine_version -notmatch '^0\.(18|19)\.\d+$') {throw "Unsupported engine version: $($meta.engine_version)"}
if (!$meta.mods.blasters -or !$meta.mods.playground) {throw 'Build manifest is incomplete'}
if ($meta.build_number -ge 15) {
  foreach ($id in 'disco','dodge','popcorn','stunts','modelbox') {
    if (!$meta.mods.$id) { throw "Missing Playground pack $id" }
  }
}
$appId=Join-Path $root 'steam_appid.txt'
$isSteam=Test-Path -LiteralPath $appId
if ($isSteam) {
  if ((Get-Content -LiteralPath $appId -Raw).Trim() -ne '480') {throw 'Expected development Steam app 480'}
  foreach ($lib in 'steam_api64.dll','whatever_steam.dll') {
    if (!(Test-Path -LiteralPath (Join-Path $root "bin/$lib"))) {throw "Missing Steam dependency $lib"}
  }
}
$work=Join-Path $PSScriptRoot ('../.local/package-check/'+[guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
$work=(Resolve-Path $work).Path
if ($CheckModelImport) {
  # Exercise the actual packed VFS plus a loose file. Never add anything to
  # the shipped folder or install a test model into someone's game.
  $models=Join-Path $root 'mods/modelbox/Models'
  if (!$meta.mods.modelbox -or (!(Test-Path -LiteralPath (Join-Path $models 'How to import.txt')) -and !(Test-Path -LiteralPath (Join-Path $models 'Adding models.txt')))) {throw 'Missing Model Box drop-in directory'}
  $scratch=Join-Path $work 'Windows'
  Copy-Item -LiteralPath $root -Destination $scratch -Recurse
  $root=$scratch
  $launcher=Join-Path $root $launcherName
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../mods/modelbox/assets/models/Circuit.glb') -Destination (Join-Path $root 'mods/modelbox/Models/Through the gate.glb')
}
$env:WHATEVER_BACKGROUND_TEST='1'
$env:WHATEVER_TEST_STORAGE=$work
$env:WHATEVER_STEP_INPUT='1'
# The step completion markers are emitted at info even in release builds.
$env:RUST_LOG='warn,whatever_engine=info,Whatever=info'
$steps=Join-Path $work 'input.txt'
@('{"ticks":200,"done":1}','{"ticks":2,"keys":["KeyJ"]}','{"ticks":18,"done":4}','{"ticks":2,"keys":["Escape"]}','{"ticks":6}','{"ticks":2,"keys":["KeyP"]}','{"ticks":6,"done":2}','{"ticks":2,"keys":["Escape"]}','{"ticks":28,"done":3}','{"ticks":2,"keys":["KeyE"]}','{"ticks":110,"done":5}') | Set-Content -LiteralPath $steps -Encoding ASCII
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
if ($CheckModelImport -and $log -notmatch 'Model Box registered [1-9][0-9]* drop-in model') {throw 'The packaged player did not discover the loose GLB file'}
if ($log -notmatch 'STEP_FINISHED 4') { throw 'Quick Connect step did not finish' }
if ($log -notmatch 'STEP_FINISHED 5') { throw 'Editor gallery step did not finish' }
Write-Output "Completed packaged menu, Quick Connect, picker and editor gallery smoke test."
