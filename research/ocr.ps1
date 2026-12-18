# Fallback for the custom-encoded fonts in paper 035. Windows PowerShell 5.1.
param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
$folder = (Resolve-Path (Join-Path $PSScriptRoot '../output/pdf')).Path
$cache = (New-Item -ItemType Directory -Force (Join-Path $folder 'ocr')).FullName
@'
import pypdfium2 as pdf,sys,pathlib
root=pathlib.Path(sys.argv[1])
with pdf.PdfDocument(str(root/'035.pdf')) as doc:
    for n,page in enumerate(doc):
        page.render(scale=3).to_pil().save(root/'ocr'/f'{n:03}.png')
'@ | & $Python - $folder
if ($LASTEXITCODE) { throw 'Rasterization failed' }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$async = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetGenericArguments().Count -eq 1
} | Select-Object -First 1
function Read-WinRtResult($operation, [type]$result) {
    $task = $async.MakeGenericMethod($result).Invoke($null,@($operation))
    $task.GetAwaiter().GetResult()
}
$ocr = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]::TryCreateFromUserProfileLanguages()
$pages = foreach ($file in Get-ChildItem $cache -Filter '*.png' | Sort-Object Name) {
    $f = Read-WinRtResult ([Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]::GetFileFromPathAsync($file.FullName)) ([Windows.Storage.StorageFile])
    $stream = Read-WinRtResult ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime])
    $decoder = Read-WinRtResult ([Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Read-WinRtResult ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime])
    $text = Read-WinRtResult ($ocr.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime])
    $text.Lines.Text -join "`n"
    $bitmap.Dispose()
    $stream.Dispose()
}
if ($pages.Count -eq 8 -and $pages[0] -match 'Hair') {
    [IO.File]::WriteAllText((Join-Path $folder '035.txt'), ($pages -join "`n`f`n"))
} else {throw 'Check OCR input'}
