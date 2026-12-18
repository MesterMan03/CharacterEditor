# Use the sibling checkout's matching executables and native libraries.
param([switch]$Editor, [string]$Bin)
$ErrorActionPreference = 'Stop'
if (!$Bin) {
    $target = Join-Path $PSScriptRoot '../Whatever/target'
    # A running Studio locks its DLLs. A second build can coexist with it.
    $Bin = @('debug', 'character-editor/debug') |
        ForEach-Object { Join-Path $target $_ } |
        Where-Object { (Test-Path (Join-Path $_ 'Whatever.exe')) -and (Test-Path (Join-Path $_ 'whatever-editor.exe')) } |
        Sort-Object { (Get-Item (Join-Path $_ 'whatever-editor.exe')).LastWriteTimeUtc } -Descending |
        Select-Object -First 1
    if (!$Bin) { throw 'Build the sibling Whatever checkout with bun run build:native first.' }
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
