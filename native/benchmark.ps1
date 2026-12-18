# Use the same feature set as the desktop tools so the debug DLLs stay compatible.
param([switch]$SkipBrowser)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$engine = (Resolve-Path (Join-Path $root '../Whatever')).Path
if (!$SkipBrowser) { & (Join-Path $PSScriptRoot 'browser.ps1') }
Push-Location $engine
try {
    $env:PATH = (rustc --print target-libdir).Trim() + ";" + $env:PATH
    $env:WHATEVER_BACKGROUND_TEST = '1'
    $env:WHATEVER_SCRIPT_VM = 'jsc-trusted'
    $jsc = Join-Path $engine 'target/debug/jsc'
    if (!(Test-Path -LiteralPath (Join-Path $jsc 'JavaScriptCore.dll'))) {throw 'Build Whatever with bun run build:native first.'}
    $messages = cargo test --locked --workspace --no-run --message-format=json
    if ($LASTEXITCODE) {throw 'Building the graphics test failed'}
    $artifact = $messages | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object {
        $_.reason -eq 'compiler-artifact' -and $_.target.name -eq 'whatever_engine' -and $_.profile.test -and $_.executable
    } | Select-Object -Last 1
    if (!$artifact) {throw 'Missing whatever_engine test executable'}
    $bin = Split-Path -Parent $artifact.executable
    $dest = Join-Path $bin 'jsc'
    if (!(Test-Path -LiteralPath (Join-Path $dest 'JavaScriptCore.dll'))) {
        New-Item -ItemType Directory -Force -Path $dest | Out-Null
        Get-ChildItem -LiteralPath $jsc -File | Copy-Item -Destination $dest
    }
    foreach ($case in @('bench','ui')) {
        bun (Join-Path $PSScriptRoot 'fixture.ts') $case
        if ($LASTEXITCODE) {throw "Could not stage $case"}
        $env:WHATEVER_GRAPHICS_PROJECT = Join-Path $root ".bench/split/$case"
        $env:WHATEVER_TEST_STORAGE = $env:WHATEVER_GRAPHICS_PROJECT
        & $artifact.executable benchmark_graphics_project --ignored --nocapture
        if ($LASTEXITCODE) {throw "Native $case failed"}
    }
} finally {
    Pop-Location
}
bun (Join-Path $PSScriptRoot 'report.ts')
if ($LASTEXITCODE) {throw 'Performance check failed'}
