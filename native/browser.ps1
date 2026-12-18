# Re-run the hash-checked WebGL reference in its own temporary browser profile.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
bun fur-lab/test/build-gpu.mjs
if ($LASTEXITCODE) {throw 'WebGL benchmark build failed'}
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$folder = New-Item -ItemType Directory -Force .bench
$profile = Join-Path $env:TEMP ("Whatever-Fur-Bench-" + [guid]::NewGuid())
$report = Join-Path $folder.FullName 'result.html'
$url = [uri]::new((Resolve-Path fur-lab/dist/compare.html).Path).AbsoluteUri
$argsList = @('--headless=new','--disable-background-networking','--no-first-run','--no-default-browser-check','--enable-gpu','--use-angle=d3d11','--force-device-scale-factor=1','--window-size=1280,920',('--user-data-dir="' + $profile + '"'),'--dump-dom',$url)
$process = Start-Process -FilePath $edge -ArgumentList $argsList -WindowStyle Hidden -PassThru -RedirectStandardOutput $report -RedirectStandardError (Join-Path $folder.FullName 'edge.log')
if (!$process.WaitForExit(120000)) {throw 'Edge benchmark timed out'}
$dom = Get-Content -Raw -LiteralPath $report
$block = [regex]::Match($dom,'(?s)<pre>(.*?)</pre>')
if (!$block.Success) {throw 'No WebGL report. Check .bench/edge.log'}
$json = [Net.WebUtility]::HtmlDecode($block.Groups[1].Value)
$result = $json | ConvertFrom-Json
if (!$result.timings) {throw $json}
Set-Content -Encoding utf8 -LiteralPath (Join-Path $folder.FullName 'browser.json') -Value $json
$result.renderer
$result.timings.psobject.Properties | ForEach-Object { "$($_.Name)  median $($_.Value.original.medianMs) ms  p95 $($_.Value.original.p95Ms) ms" }
