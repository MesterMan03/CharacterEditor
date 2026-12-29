# Resolve an intact sibling build without mixing player and SDK versions.
param([switch]$Editor)
$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot '../../Whatever/target'
$candidates = @('release','character-editor/debug','debug') |
  ForEach-Object { Join-Path $target $_ } |
  Where-Object {
    (Test-Path -LiteralPath (Join-Path $_ 'Whatever.exe')) -and
    (Test-Path -LiteralPath (Join-Path $_ 'wmod.exe')) -and
    (Test-Path -LiteralPath (Join-Path $_ 'jsc/JavaScriptCore.dll')) -and
    (!$Editor -or (Test-Path -LiteralPath (Join-Path $_ 'whatever-editor.exe')))
  } |
  Sort-Object { (Get-Item -LiteralPath (Join-Path $_ 'Whatever.exe')).LastWriteTimeUtc } -Descending
foreach ($candidate in $candidates) {
  $version = & (Join-Path $candidate 'wmod.exe') --version
  if (!$LASTEXITCODE -and $version -match '^wmod (\d+\.\d+\.\d+)' -and [version]$Matches[1] -ge [version]'0.19.1') {
    return (Resolve-Path -LiteralPath $candidate).Path
  }
}
throw 'Build Whatever 0.19.1 or later with bun run build:native --release in the sibling checkout.'
