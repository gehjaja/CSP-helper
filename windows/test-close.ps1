param([Parameter(Mandatory)][System.Diagnostics.Process]$App)
$ErrorActionPreference = 'Stop'
# Only target the installer test instance, even if its WinForms window is hidden.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TestCspWindow {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  private static extern IntPtr FindWindow(string cls, string name);
  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  private static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
  public static IntPtr Window(uint processId) {
    IntPtr h = FindWindow(null, "CSP 备考助手 · Windows 离线版");
    uint id;
    return h != IntPtr.Zero && GetWindowThreadProcessId(h,out id) != 0 && id==processId ? h : IntPtr.Zero;
  }
  public static bool Close(uint pid) {
    IntPtr h=Window(pid);
    return h!=IntPtr.Zero && PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero);
  }
}
'@
$app.Refresh()
if([TestCspWindow]::Window($app.Id) -eq [IntPtr]::Zero){ throw 'No desktop window handle for close test' }
$http = [System.Net.Http.HttpClient]::new()
$http.DefaultRequestHeaders.Add('X-CSP-Judge','1')
# Use a unique marker in the actual build directory. Runner paths can be
# reported with either a long user name or an 8.3 alias by different APIs.
$marker = 'ready-' + [Guid]::NewGuid().ToString('N')
$source = @"
#include <chrono>
#include <cstdio>
#include <fstream>
#include <process.h>
#include <thread>
int main() {
    std::ofstream("started.tmp") << _getpid();
    if (std::rename("started.tmp", "$marker") != 0) return 2;
    std::this_thread::sleep_for(std::chrono::seconds(4));
}
"@
$body = @{code=$source; cases=@(@{in='' }); timeoutMs=5000} | ConvertTo-Json -Depth 5 -Compress
$data = [System.Net.Http.StringContent]::new($body,[Text.Encoding]::UTF8,'application/json')
try {
    $pending = $http.PostAsync('http://127.0.0.1:41763/api/judge/run',$data)
    $deadline = [DateTime]::UtcNow.AddSeconds(24)
    $sample = $null
    do {
        $dirs = Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Directory -Filter 'csp-oj-*'
        foreach ($dir in $dirs) {
            $ready = Join-Path $dir.FullName $marker
            if (!(Test-Path -LiteralPath $ready -PathType Leaf)) { continue }
            $testPath = $dir.FullName
            $sample = Get-Process -Id ([int][IO.File]::ReadAllText($ready)) -ErrorAction Stop
            if ($sample.HasExited) { throw 'Sample already exited before window close' }
            break
        }
        if (!$sample){Start-Sleep -Milliseconds 50}
    } while (!$sample -and !$pending.IsCompleted -and [DateTime]::UtcNow -lt $deadline)
    if(!$sample){ if($pending.IsCompleted){$pending.Result.Content.ReadAsStringAsync().Result};throw 'Failed to observe test program running' }
    $watch=[Diagnostics.Stopwatch]::StartNew()
    if(![TestCspWindow]::Close($app.Id)){throw 'Unable to close desktop test window'}
    if(!$app.WaitForExit(8000)){throw 'Window close timed out'}
    $watch.Stop()
    $stopped=$sample.WaitForExit(300)
    $cleaned=!(Test-Path -LiteralPath $testPath)
    "App close took $($watch.ElapsedMilliseconds) ms, program exited: $stopped, temporary folder cleaned: $cleaned"
    if($watch.ElapsedMilliseconds -ge 3800){throw 'Window waited for natural completion instead of cancelling'}
    if(!$stopped -or !$cleaned){throw 'App exited before program cleanup'}
} finally {
    $http.Dispose()
    $data.Dispose()
}
