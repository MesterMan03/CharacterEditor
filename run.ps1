# Use the sibling checkout's matching executables and native libraries.
param([switch]$Editor, [string]$Bin)
$ErrorActionPreference = 'Stop'
if (!$Bin) {
    $Bin = & (Join-Path $PSScriptRoot 'native/runtime-bin.ps1') -Editor:$Editor
}
$project = Join-Path $PSScriptRoot 'whatever.wproject'
$exe = Join-Path $bin $(if ($Editor) {'whatever-editor.exe'} else {'Whatever.exe'})
if (!(Test-Path -LiteralPath $exe)) { throw 'Build the sibling Whatever checkout with bun run build:native first.' }
if ($Editor) {
    & $exe $project
} else {
    $previous = $env:WHATEVER_SCRIPT_VM
    try {
        $env:WHATEVER_SCRIPT_VM = 'jsc-trusted'
        & $exe --mode client --project $project
    } finally {
        $env:WHATEVER_SCRIPT_VM = $previous
    }
}
