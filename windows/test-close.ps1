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
$source = "#include <chrono>" + [char]10 + "#include <thread>" + [char]10 + "int main(){std::this_thread::sleep_for(std::chrono::seconds(4));}"
$body = @{code=$source; cases=@(@{in='' }); timeoutMs=5000} | ConvertTo-Json -Depth 5 -Compress
$data = [System.Net.Http.StringContent]::new($body,[Text.Encoding]::UTF8,'application/json')
try {
    $pending = $http.PostAsync('http://127.0.0.1:41763/api/judge/run',$data)
    $deadline = [DateTime]::UtcNow.AddSeconds(24)
    $sample = $null
    do {
        $sample=Get-Process -Name 'main' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like (Join-Path $env:TEMP 'csp-oj-*\main.exe') } | Select-Object -First 1
        if (!$sample){Start-Sleep -Milliseconds 50}
    } while (!$sample -and !$pending.IsCompleted -and [DateTime]::UtcNow -lt $deadline)
    if(!$sample){ if($pending.IsCompleted){$pending.Result.Content.ReadAsStringAsync().Result};throw 'Failed to observe test program running' }
    $testPath=Split-Path $sample.Path -Parent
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
