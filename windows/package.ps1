param([Parameter(Mandatory)][string]$OutputDir)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$site = Join-Path $OutputDir 'site'
New-Item -ItemType Directory -Force -Path $site | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding($false)
foreach ($name in 'index.html','cpp-tools.js','custom-bank.js','paper.js','review.js','icon-192.png','icon-512.png','manifest.webmanifest','sw.js') {
    Copy-Item -LiteralPath (Join-Path $root $name) -Destination $site
}
function Replace-Text($name,$old,$new) {
    $file=Join-Path $site $name
    $content=[IO.File]::ReadAllText($file)
    if (!$content.Contains($old)) { throw "Missing packaging marker in $name" }
    [IO.File]::WriteAllText($file,$content.Replace($old,$new),$utf8)
}
Replace-Text 'index.html' '离线题库已就绪，可断网答题、写 C++ 草稿、查 STL 速查与看参考解法。外部 OJ 评测需要联网。' '离线版已内置全部题库与 C++14 工具，可完全断网使用；外部 OJ 评测需要联网。'
# The local server always serves the installed version, including after upgrades.
Replace-Text 'index.html' 'navigator.serviceWorker.register("./sw.js")' 'Promise.resolve()'
Replace-Text 'index.html' '.then(()=>navigator.serviceWorker.ready)' ''
Replace-Text 'index.html' 'downloads/CSP-helper-v1.0.apk",base' 'https://gehjaja.github.io/CSP-helper/downloads/CSP-helper-v1.0.apk",base'
$webViewVersion = '1.0.3650.58'
$webViewHash = '911A472128C82AC8BAA0C486C23342CC9DD6E7DC50D754E676726642CA065C60'
$webViewPackage = Join-Path ([IO.Path]::GetTempPath()) "csp-webview-$webViewVersion.nupkg"
if (!(Test-Path -LiteralPath $webViewPackage) -or (Get-FileHash -LiteralPath $webViewPackage).Hash -ne $webViewHash) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$webViewVersion/microsoft.web.webview2.$webViewVersion.nupkg"
    & curl.exe --fail --silent --show-error --location --retry 2 --max-time 90 --output $webViewPackage $url
    if ($LASTEXITCODE) { throw 'WebView2 SDK download failed' }
}
if ((Get-FileHash -LiteralPath $webViewPackage).Hash -ne $webViewHash) {
    throw 'WebView2 SDK checksum mismatch'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($webViewPackage)
try {
    $assemblies = 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll'
    foreach ($name in $assemblies) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry("lib/net462/$name"), (Join-Path $OutputDir $name), $true)
    }
    foreach ($arch in 'x86', 'x64', 'arm64') {
        $nativePath = "runtimes/win-$arch/native"
        $directory = Join-Path $OutputDir $nativePath
        New-Item -ItemType Directory -Force -Path $directory | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry("$nativePath/WebView2Loader.dll"), (Join-Path $directory 'WebView2Loader.dll'), $true)
    }
    [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry('LICENSE.txt'), (Join-Path $OutputDir 'WebView2-LICENSE.txt'), $true)
} finally {
    $archive.Dispose()
}
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'
$references = $assemblies | ForEach-Object { "/reference:$(Join-Path $OutputDir $_)" }
& $csc /nologo /target:winexe /platform:anycpu /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll @references "/out:$(Join-Path $OutputDir 'CSP-helper.exe')" (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $PSScriptRoot 'DesktopWindow.cs')
if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
