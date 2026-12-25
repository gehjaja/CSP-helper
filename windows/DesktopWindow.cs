using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class DesktopWindow : Form {
    public DesktopWindow(string home, bool testMode) {
        Text = "CSP 备考助手 · Windows 离线版";
        Width = 1040;
        Height = 820;
        MinimumSize = new Size(420, 440);
        StartPosition = FormStartPosition.CenterScreen;

        var tabs = new TabControl { Dock = DockStyle.Fill };
        var studyTab = new TabPage("备考助手");
        var luoguTab = new TabPage("洛谷评测");
        tabs.TabPages.AddRange(new[] { studyTab, luoguTab });
        var web = new WebView2 { Dock = DockStyle.Fill };
        var studyTools = new ToolStrip { Dock = DockStyle.Top, GripStyle = ToolStripGripStyle.Hidden };
        var originalBrowser = new ToolStripButton("在原浏览器打开题库（旧版记录）");
        originalBrowser.Click += (s, e) => OpenExternal(home);
        studyTools.Items.Add(originalBrowser);
        studyTab.Controls.Add(web);
        studyTab.Controls.Add(studyTools);
        Controls.Add(tabs);

        Shown += async (sender, args) => {
            try {
                string userDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "CSP-helper", "WebView2");
                var environmentTask = CoreWebView2Environment.CreateAsync(null, userDataDir);
                var showProblem = AddLuoguTab(tabs, studyTab, luoguTab, environmentTask);
                Action<string> openLink = address => {
                    Uri uri;
                    if (Uri.TryCreate(address, UriKind.Absolute, out uri) && IsLuoguPage(uri)
                        && Regex.IsMatch(uri.AbsolutePath, @"^/problem/[A-Za-z0-9_]{2,48}/?$")
                        && uri.AbsolutePath.TrimEnd('/') != "/problem/list") {
                        showProblem(uri);
                    } else {
                        OpenExternal(address);
                    }
                };

                var environment = await environmentTask;
                if (IsDisposed) return;
                await web.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;

                var core = web.CoreWebView2;
                var localOrigin = new Uri(home).GetLeftPart(UriPartial.Authority);
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.NavigationStarting += (s, e) => {
                    Uri destination;
                    if (Uri.TryCreate(e.Uri, UriKind.Absolute, out destination)
                        && destination.GetLeftPart(UriPartial.Authority) == localOrigin) return;
                    e.Cancel = true;
                    if (e.IsUserInitiated) openLink(e.Uri);
                };
                core.NewWindowRequested += (s, e) => {
                    e.Handled = true;
                    if (e.IsUserInitiated) openLink(e.Uri);
                };
                core.Navigate(home);
            }
            catch (Exception) {
                if (IsDisposed) return;
                tabs.TabPages.Remove(luoguTab);
                luoguTab.Dispose();
                studyTab.Controls.Remove(web);
                web.Dispose();
                var fallback = new Label {
                    Dock = DockStyle.Fill,
                    Padding = new Padding(16, 28, 16, 16),
                    Text = "内置浏览器启动失败。你仍可在原浏览器继续练习。"
                };
                studyTab.Controls.Add(fallback);
                fallback.BringToFront();
                if (!testMode) OpenExternal(home);
            }
        };
    }

    static void OpenExternal(string address) {
        Uri uri;
        if (!Uri.TryCreate(address, UriKind.Absolute, out uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception) { }
    }

    static Action<Uri> AddLuoguTab(TabControl tabs, TabPage studyTab, TabPage page, Task<CoreWebView2Environment> environmentTask)
    {
        var browser = new WebView2 { Dock = DockStyle.Fill };
        var tools = new ToolStrip { GripStyle = ToolStripGripStyle.Hidden };
        var returnToStudy = new ToolStripButton("返回备考");
        var back = new ToolStripButton("网页后退") { Enabled = false };
        var home = new ToolStripButton("洛谷题库") { Enabled = false };
        var problem = new ToolStripTextBox { Text = "P1001", AccessibleName = "洛谷题号", Width = 90 };
        var open = new ToolStripButton("打开题目") { Enabled = false };
        var external = new ToolStripButton("在浏览器打开") { Enabled = false };
        var status = new Label { Dock = DockStyle.Bottom, Height = 24, TextAlign = ContentAlignment.MiddleLeft };
        tools.Items.AddRange(new ToolStripItem[] {
            returnToStudy, back, home, new ToolStripSeparator(),
            new ToolStripLabel("题号"), problem, open, new ToolStripSeparator(), external
        });
        page.Controls.Add(browser);
        page.Controls.Add(status);
        page.Controls.Add(tools);
        tools.Dock = DockStyle.Top;

        const string luogu = "https://www.luogu.com.cn";
        Action openProblem = delegate
        {
            if (browser.CoreWebView2 == null) return;
            string id = problem.Text.Trim();
            if (!Regex.IsMatch(id, @"\A[A-Za-z0-9_]{2,48}\z"))
            {
                status.Text = "请输入洛谷题号，例如 P1001。";
                problem.Focus();
                return;
            }
            browser.CoreWebView2.Navigate(luogu + "/problem/" + id);
        };

        returnToStudy.Click += (s, e) => tabs.SelectedTab = studyTab;
        back.Click += (s, e) => { if (browser.CanGoBack) browser.GoBack(); };
        home.Click += (s, e) => browser.CoreWebView2.Navigate(luogu + "/problem/list");
        open.Click += (s, e) => openProblem();
        problem.KeyDown += (s, e) =>
        {
            if (e.KeyCode != Keys.Enter) return;
            e.SuppressKeyPress = true;
            openProblem();
        };
        external.Click += (s, e) =>
        {
            if (IsLuoguPage(browser.Source)) OpenExternal(browser.Source.AbsoluteUri);
        };

        Uri pendingProblem = null;
        Action navigatePending = () => {
            if (pendingProblem == null) return;
            var destination = pendingProblem;
            pendingProblem = null;
            problem.Text = destination.AbsolutePath.TrimEnd('/').Substring("/problem/".Length);
            browser.CoreWebView2.Navigate(destination.AbsoluteUri);
        };
        bool initializing = false;
        tabs.SelectedIndexChanged += async delegate
        {
            if (tabs.SelectedTab != page || initializing || browser.CoreWebView2 != null) return;
            initializing = true;
            status.Text = "正在打开洛谷…";
            try
            {
                var environment = await environmentTask;
                if (browser.IsDisposed) return;
                var profile = environment.CreateCoreWebView2ControllerOptions();
                profile.ProfileName = "Luogu";
                await browser.EnsureCoreWebView2Async(environment, profile);
                if (browser.IsDisposed) return;

                var core = browser.CoreWebView2;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.NavigationStarting += (s, e) =>
                {
                    Uri destination;
                    e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out destination) || !IsLuoguPage(destination);
                    status.Text = e.Cancel ? "此链接无法在内置页签打开。" : "正在加载 " + destination.Host + "…";
                };
                core.NavigationCompleted += (s, e) =>
                {
                    external.Enabled = IsLuoguPage(browser.Source);
                    status.Text = e.IsSuccess && external.Enabled ? browser.Source.Host : "页面加载失败，可以重试或在浏览器打开。";
                };
                core.HistoryChanged += (s, e) => back.Enabled = browser.CanGoBack;
                core.NewWindowRequested += (s, e) =>
                {
                    e.Handled = true;
                    Uri destination;
                    if (Uri.TryCreate(e.Uri, UriKind.Absolute, out destination) && IsLuoguPage(destination))
                        core.Navigate(destination.AbsoluteUri);
                    else
                        status.Text = "此链接无法在内置页签打开。";
                };
                home.Enabled = open.Enabled = true;
                if (pendingProblem != null) navigatePending();
                else openProblem();
            }
            catch (Exception)
            {
                if (!status.IsDisposed) status.Text = "无法启动洛谷页签。切回备考助手后可以再试一次。";
            }
            finally { initializing = false; }
        };
        return destination => {
            pendingProblem = destination;
            tabs.SelectedTab = page;
            if (open.Enabled) navigatePending();
        };
    }

    static bool IsLuoguPage(Uri url)
    {
        if (url == null || url.Scheme != Uri.UriSchemeHttps || !url.IsDefaultPort || url.UserInfo.Length > 0)
            return false;
        string host = url.IdnHost;
        return host == "luogu.com.cn" || host.EndsWith(".luogu.com.cn", StringComparison.Ordinal)
            || host == "luogu.com" || host.EndsWith(".luogu.com", StringComparison.Ordinal);
    }
}
