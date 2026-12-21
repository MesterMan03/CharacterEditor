# Stage only the desktop dependencies and the redistributable, never the SDK.
function New-SteamTestPlayer([string]$Bin,[string]$Parent) {
  $runtime=Join-Path $Parent "steam-test"
  New-Item -ItemType Directory -Path $runtime | Out-Null
  Copy-Item -Path "$Bin/Whatever.exe","$Bin/std-*.dll","$Bin/whatever_engine.dll","$Bin/whatever_render_deps.dll","$Bin/whatever_script_vm.dll","$Bin/whatever_steam.dll","$Bin/amd_fidelityfx_dx12.dll" -Destination $runtime
  Copy-Item -LiteralPath (Join-Path $Bin 'jsc') -Destination $runtime -Recurse
  $api=Join-Path $runtime 'steam_api64.dll'
  if ($env:WHATEVER_STEAM_SDK_ZIP) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive=[IO.Compression.ZipFile]::OpenRead($env:WHATEVER_STEAM_SDK_ZIP)
    try {
      [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry("sdk/redistributable_bin/win64/steam_api64.dll"),$api)
    } finally { $archive.Dispose() }
  } elseif ($env:STEAM_SDK_LOCATION) {
    Copy-Item -LiteralPath (Join-Path $env:STEAM_SDK_LOCATION "redistributable_bin/win64/steam_api64.dll") -Destination $api
  } else {throw 'Set WHATEVER_STEAM_SDK_ZIP or STEAM_SDK_LOCATION to your Steamworks SDK'}
  [IO.File]::WriteAllText((Join-Path $runtime "steam_appid.txt"),"480",[Text.Encoding]::ASCII)
  return $runtime
}
