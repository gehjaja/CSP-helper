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
Replace-Text 'index.html' '离线题库已就绪，可断网答题、写 C++ 草稿、查 STL 速查与看参考解法。外部 OJ 评测需要联网。' '离线版已内置全部题库与 C++14 编译器，可完全断网编译测样例；外部 OJ 评测需要联网。'
# The local server always serves the installed version, including after upgrades.
Replace-Text 'index.html' 'navigator.serviceWorker.register("./sw.js")' 'Promise.resolve()'
Replace-Text 'index.html' '.then(()=>navigator.serviceWorker.ready)' ''
Replace-Text 'index.html' 'downloads/CSP-helper-v1.0.apk",base' 'https://gehjaja.github.io/CSP-helper/downloads/CSP-helper-v1.0.apk",base'

# Bundle portable x64 C++14 toolchain (w64devkit) for zero-config offline compilation
$devkitVersion = '2.12.1'
$devkitHash = '4B83A2D99084CD47A63D7845CFCF6CB21423A2B941EF59F7B17D152D82E3333A'
$devkitArchive = Join-Path ([IO.Path]::GetTempPath()) "w64devkit-x64-$devkitVersion.7z.exe"
if (!(Test-Path -LiteralPath $devkitArchive) -or (Get-FileHash -LiteralPath $devkitArchive).Hash -ne $devkitHash) {
    $devkitUrl = "https://github.com/skeeto/w64devkit/releases/download/v$devkitVersion/w64devkit-x64-$devkitVersion.7z.exe"
    & curl.exe --fail --silent --show-error --location --retry 3 --max-time 300 --output $devkitArchive $devkitUrl
    if ($LASTEXITCODE) { throw 'w64devkit download failed' }
}
if ((Get-FileHash -LiteralPath $devkitArchive).Hash -ne $devkitHash) {
    throw 'w64devkit checksum mismatch'
}
$toolchainDir = Join-Path $OutputDir 'toolchain'
if (Test-Path -LiteralPath $toolchainDir) { Remove-Item -LiteralPath $toolchainDir -Recurse -Force }
$extractTmp = Join-Path ([IO.Path]::GetTempPath()) ("csp-devkit-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $extractTmp | Out-Null
try {
    $sevenZip = Get-Command '7z.exe' -ErrorAction SilentlyContinue
    if ($sevenZip) {
        & $sevenZip.Source x $devkitArchive "-o$extractTmp" -y | Out-Null
    } else {
        & $devkitArchive -y "-o$extractTmp" | Out-Null
    }
    if ($LASTEXITCODE) { throw 'w64devkit extraction failed' }
    $extractedRoot = Join-Path $extractTmp 'w64devkit'
    if (!(Test-Path -LiteralPath $extractedRoot)) { throw 'w64devkit root folder missing after extraction' }
    Move-Item -LiteralPath $extractedRoot -Destination $toolchainDir
} finally {
    if (Test-Path -LiteralPath $extractTmp) { Remove-Item -LiteralPath $extractTmp -Recurse -Force }
}

# Prune unrelated heavy tools (vim, gdb, cmake, fortran, nsis, 32-bit multilib, docs) while keeping full C++14 x64
$prunePaths = @(
    'bin\vim.exe','bin\vimdiff.exe','bin\gdb.exe','bin\gdbserver.exe','bin\cmake.exe','bin\ctest.exe','bin\cpack.exe',
    'bin\ninja.exe','bin\makensis.exe','bin\gfortran.exe','bin\ctags.exe','bin\ccache.exe','bin\busybox.exe','bin\sh.exe',
    'bin\w64devkit.exe','bin\alias.exe','bin\peports.exe','bin\vc++filt.exe','bin\dcmake.exe','bin\aas-sign.exe','bin\make.exe',
    'share\vim','share\nsis','share\man','share\info','share\doc','share\gdb','lib32','x86_64-w64-mingw32\lib32'
)
foreach ($rel in $prunePaths) {
    $full = Join-Path $toolchainDir $rel
    if (Test-Path -LiteralPath $full) { Remove-Item -LiteralPath $full -Recurse -Force }
}
Get-ChildItem -Path $toolchainDir -Directory -Filter 'cmake*' -Recurse -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
Get-ChildItem -Path (Join-Path $toolchainDir 'libexec') -File -Filter 'f951.exe' -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force
Get-ChildItem -Path (Join-Path $toolchainDir 'lib\gcc') -Directory -Filter '32' -Recurse -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
Get-ChildItem -Path $toolchainDir -File -Filter 'libgfortran*' -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force

# Self-test bundled g++ with <bits/stdc++.h> and STL to guarantee pruning left C++14 100% intact
$bundledGpp = Join-Path $toolchainDir 'bin\g++.exe'
if (!(Test-Path -LiteralPath $bundledGpp)) { throw 'Bundled g++.exe missing' }
$probeDir = Join-Path ([IO.Path]::GetTempPath()) ("csp-gpp-probe-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $probeDir | Out-Null
try {
    $probeCpp = Join-Path $probeDir 'probe.cpp'
    $probeExe = Join-Path $probeDir 'probe.exe'
    [IO.File]::WriteAllText($probeCpp, "#include <bits/stdc++.h>`nusing namespace std;`nint main(){vector<int> a={3,1,2};sort(a.begin(),a.end());cout<<a[0]+a[2]<<'\n';return 0;}`n", $utf8)
    $oldPath = $env:PATH
    $env:PATH = (Join-Path $toolchainDir 'bin') + ';' + $oldPath
    try {
        & $bundledGpp -std=c++14 -O2 -Wall -Wextra $probeCpp -o $probeExe
        if ($LASTEXITCODE) { throw 'Bundled g++ self-test compile failed' }
        $probeOut = (& $probeExe).Trim()
        if ($probeOut -ne '4') { throw "Bundled g++ self-test unexpected output: $probeOut" }
    } finally {
        $env:PATH = $oldPath
    }
} finally {
    if (Test-Path -LiteralPath $probeDir) { Remove-Item -LiteralPath $probeDir -Recurse -Force }
}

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
& $csc /nologo /target:winexe /platform:anycpu /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll @references "/out:$(Join-Path $OutputDir 'CSP-helper.exe')" (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $PSScriptRoot 'DesktopWindow.cs') (Join-Path $PSScriptRoot 'CppJudge.cs')
if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
