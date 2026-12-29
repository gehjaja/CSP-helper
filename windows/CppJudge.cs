using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

static class CppJudge {
    const int MaxCases = 20;
    const int MaxStdinBytes = 65536;
    const int MaxStreamBytes = 65536;
    const int CompileTimeoutMs = 15000;
    const int MaxTotalRunMs = 15000;
    const int ProbeTimeoutMs = 8000;
    const int MaxCompileCache = 4;
    const string CompileFlags = "-std=c++14 -O2 -Wall -Wextra -Wl,--stack,268435456";
    static readonly Regex FloatRe = new Regex(@"^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$", RegexOptions.Compiled);
    static readonly Regex WhitespaceRe = new Regex(@"\s+", RegexOptions.Compiled);
    static readonly object CacheLock = new object();
    static readonly object JudgeLock = new object();
    static readonly List<CompiledArtifact> CompileCache = new List<CompiledArtifact>();
    static volatile bool Stopping;
    static CompilerInfo CachedCompiler;
    static DateTime LastFailedProbeUtc = DateTime.MinValue;

    sealed class CompiledArtifact {
        public string Key;
        public string Dir;
        public string BinPath;
        public string CompileOutput;
    }

    sealed class CompilerInfo {
        public bool Available;
        public bool Bundled;
        public string Path;
        public string Version;
        public string Hint;
    }

    sealed class ProcResult {
        public int ExitCode;
        public bool TimedOut;
        public int TimeMs;
        public string Stdout;
        public bool StdoutTruncated;
        public string Stderr;
    }

    static JavaScriptSerializer MakeSerializer() {
        var ser = new JavaScriptSerializer();
        // Up to 20 pairs of capped output streams, including JSON escape sequences.
        ser.MaxJsonLength = 18 * 1024 * 1024;
        return ser;
    }

    public static void Shutdown() {
        // Serve runs on background threads. Wait for the active request to finish
        // killing its process tree and removing its temporary build directory.
        Stopping = true;
        lock (JudgeLock) {
            ClearCompileCache();
        }
        lock (CacheLock) { }
    }

    public static void Warmup() {
        try { GetCompiler(); } catch (Exception) { }
    }

    static CompilerInfo GetCompiler(bool refresh = false) {
        lock (CacheLock) {
            if (CachedCompiler != null && (CachedCompiler.Available || (!refresh && (DateTime.UtcNow - LastFailedProbeUtc).TotalSeconds < 10))) {
                return CachedCompiler;
            }
            CompilerInfo detected = DetectCompiler();
            CachedCompiler = detected;
            if (!detected.Available) LastFailedProbeUtc = DateTime.UtcNow;
            return detected;
        }
    }

    static CompilerInfo DetectCompiler() {
        var candidates = new List<KeyValuePair<string, bool>>();
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string bundled = Path.Combine(Path.Combine(Path.Combine(baseDir, "toolchain"), "bin"), "g++.exe");
        if (File.Exists(bundled)) candidates.Add(new KeyValuePair<string, bool>(bundled, true));

        string envCxx = Environment.GetEnvironmentVariable("CSP_CXX");
        if (!string.IsNullOrEmpty(envCxx) && File.Exists(envCxx))
            candidates.Add(new KeyValuePair<string, bool>(envCxx, false));

        string pathVar = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string rawDir in pathVar.Split(';')) {
            string dir = rawDir.Trim().Trim('"');
            if (string.IsNullOrEmpty(dir)) continue;
            try {
                string p = Path.Combine(dir, "g++.exe");
                if (File.Exists(p)) candidates.Add(new KeyValuePair<string, bool>(p, false));
            } catch (ArgumentException) { }
        }

        string[] common = new string[] {
            @"C:\Program Files (x86)\Dev-Cpp\MinGW64\bin\g++.exe",
            @"C:\Program Files\Dev-Cpp\MinGW64\bin\g++.exe",
            @"C:\Dev-Cpp\MinGW64\bin\g++.exe",
            @"C:\msys64\ucrt64\bin\g++.exe",
            @"C:\msys64\mingw64\bin\g++.exe",
            @"C:\mingw64\bin\g++.exe",
            @"C:\MinGW\bin\g++.exe",
            @"C:\Program Files\CodeBlocks\MinGW\bin\g++.exe"
        };
        foreach (string p in common) {
            if (File.Exists(p)) candidates.Add(new KeyValuePair<string, bool>(p, false));
        }

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var cand in candidates) {
            if (Stopping) break;
            if (!seen.Add(cand.Key)) continue;
            ProcResult probe = RunProcess(cand.Key, "--version", Path.GetDirectoryName(cand.Key), null, ProbeTimeoutMs, Path.GetDirectoryName(cand.Key));
            if (!probe.TimedOut && probe.ExitCode == 0) {
                string raw = string.IsNullOrEmpty(probe.Stdout) ? probe.Stderr : probe.Stdout;
                string first = "";
                if (!string.IsNullOrEmpty(raw)) {
                    int nl = raw.IndexOfAny(new char[] { '\r', '\n' });
                    first = (nl >= 0 ? raw.Substring(0, nl) : raw).Trim();
                }
                return new CompilerInfo {
                    Available = true,
                    Bundled = cand.Value,
                    Path = cand.Key,
                    Version = string.IsNullOrEmpty(first) ? "g++" : first,
                    Hint = ""
                };
            }
        }

        return new CompilerInfo {
            Available = false,
            Bundled = false,
            Path = "",
            Version = "",
            Hint = "未检测到 g++ 编译器。请重新安装包含内置编译器的 Windows 离线版，或安装 Dev-C++ / MinGW-w64。"
        };
    }

    public static string StatusJson(bool refresh) {
        CompilerInfo info = GetCompiler(refresh);
        var map = new Dictionary<string, object>();
        map["available"] = info.Available;
        map["bundled"] = info.Bundled;
        map["compiler"] = info.Available ? Path.GetFileName(info.Path) : "";
        map["version"] = info.Version;
        map["mode"] = "desktop";
        map["hint"] = info.Hint;
        return MakeSerializer().Serialize(map);
    }

    public static string RunJson(string requestBody, out bool badRequest) {
        badRequest = true;
        JavaScriptSerializer ser = MakeSerializer();
        Dictionary<string, object> payload;
        try {
            payload = ser.DeserializeObject(requestBody) as Dictionary<string, object>;
        } catch (Exception) {
            return ser.Serialize(new {error = "Invalid JSON body"});
        }
        if (payload == null) return ser.Serialize(new {error = "JSON payload must be an object"});
        badRequest = false;
        Func<string, string> invalid = message => ser.Serialize(MakeError("INPUT_ERROR", message));
        object codeObj;
        string code = payload.TryGetValue("code", out codeObj) ? codeObj as string : null;
        if (string.IsNullOrWhiteSpace(code)) return invalid("代码为空，请先编写 C++14 代码。");

        object casesObj;
        object[] rawCases = null;
        if (payload.TryGetValue("cases", out casesObj)) {
            rawCases = casesObj as object[];
            if (rawCases == null) {
                var list = casesObj as ArrayList;
                if (list != null) rawCases = list.ToArray();
            }
        }
        if (rawCases == null || rawCases.Length == 0) return invalid("没有可运行的测试输入。");
        int caseCount = rawCases.Length;
        if (caseCount > MaxCases) return invalid("一次最多评测 20 组样例，请在自定义调试中选择单组运行。");
        object compareObj;
        string compare = payload.TryGetValue("compare", out compareObj) ? compareObj as string : "auto";
        if (compare != "auto" && compare != "tokens" && compare != "text" && compare != "abs1e-4" && compare != "abs0.1")
            return invalid("不支持的输出比对方式。");
        var inputs = new string[caseCount];
        var outputs = new string[caseCount];
        int checkedCases = 0;
        for (int i = 0; i < caseCount; i++) {
            var item = rawCases[i] as Dictionary<string, object>;
            string label = "第 " + (i + 1) + " 组";
            object value;
            if (item == null || !item.TryGetValue("in", out value) || !(value is string))
                return invalid(label + "输入必须为文本。");
            inputs[i] = (string)value;
            if (Encoding.UTF8.GetByteCount(inputs[i]) > MaxStdinBytes)
                return invalid(label + "输入超过 64 KB（UTF-8），请缩短后重试。");
            if (item.TryGetValue("out", out value)) {
                if (!(value is string)) return invalid(label + "期望输出必须为文本。");
                outputs[i] = (string)value;
                checkedCases++;
            }
        }
        if (checkedCases != 0 && checkedCases != caseCount) return invalid("请为所有样例填写期望输出，或全部留空仅运行。");
        CompilerInfo compiler = GetCompiler();
        if (!compiler.Available) return ser.Serialize(MakeError("NO_COMPILER", compiler.Hint));

        int timeoutMs = 2000;
        object timeoutObj;
        if (payload.TryGetValue("timeoutMs", out timeoutObj) && timeoutObj is int)
            timeoutMs = Math.Max(500, Math.Min(5000, (int)timeoutObj));

        lock (JudgeLock) {
            if (Stopping) return ser.Serialize(MakeError("SYSTEM_ERROR", "评测服务正在关闭。"));
            string buildDir = null;
            bool ownBuildDir = false;
            string runDir = null;
            try {
                string binDir = Path.GetDirectoryName(compiler.Path);
                string cacheKey = ComputeSha256(compiler.Path + "\0" + CompileFlags + "\0" + code);
                CompiledArtifact hit = FindCachedArtifact(cacheKey);
                string binPath;
                string compileOut;
                int compileMs;
                bool cached;

                if (hit != null) {
                    binPath = hit.BinPath;
                    compileOut = hit.CompileOutput;
                    compileMs = 0;
                    cached = true;
                } else {
                    buildDir = Path.Combine(Path.GetTempPath(), "csp-oj-bin-" + Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(buildDir);
                    ownBuildDir = true;
                    string srcPath = Path.Combine(buildDir, "main.cpp");
                    binPath = Path.Combine(buildDir, "main.exe");

                    File.WriteAllText(srcPath, code, new UTF8Encoding(false));
                    string compileArgs = CompileFlags + " main.cpp -o main.exe";
                    ProcResult compile = RunProcess(compiler.Path, compileArgs, buildDir, null, CompileTimeoutMs, binDir);
                    if (Stopping) return ser.Serialize(MakeError("SYSTEM_ERROR", "评测服务正在关闭。"));
                    compileMs = compile.TimeMs;
                    compileOut = (string.IsNullOrEmpty(compile.Stderr) ? compile.Stdout : compile.Stderr) ?? "";
                    compileOut = SanitizeCompileOutput(compileOut, buildDir, srcPath);
                    cached = false;

                    if (compile.TimedOut) {
                        var res = MakeError("CE", "编译超时（超过 15 秒）。\n" + compileOut);
                        res["compileMs"] = compileMs;
                        res["total"] = caseCount;
                        res["timeoutMs"] = timeoutMs;
                        return ser.Serialize(res);
                    }
                    if (compile.ExitCode != 0 || !File.Exists(binPath)) {
                        var res = MakeError("CE", string.IsNullOrEmpty(compileOut) ? ("编译失败（退出码 " + compile.ExitCode + "）") : compileOut);
                        res["compileMs"] = compileMs;
                        res["total"] = caseCount;
                        res["timeoutMs"] = timeoutMs;
                        return ser.Serialize(res);
                    }

                    try { File.Delete(srcPath); } catch (Exception) { }
                    StoreCachedArtifact(new CompiledArtifact {
                        Key = cacheKey,
                        Dir = buildDir,
                        BinPath = binPath,
                        CompileOutput = compileOut
                    });
                    ownBuildDir = false;
                }

                runDir = Path.Combine(Path.GetTempPath(), "csp-oj-run-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(runDir);

                var results = new List<Dictionary<string, object>>();
                int passed = 0;
                int maxTimeMs = 0;
                string firstFail = "";
                var runBudgetSw = Stopwatch.StartNew();

                for (int i = 0; i < caseCount; i++) {
                    if (Stopping) return ser.Serialize(MakeError("SYSTEM_ERROR", "评测服务正在关闭。"));
                    string stdinText = inputs[i];
                    string expected = outputs[i];

                    if (i > 0 && runBudgetSw.ElapsedMilliseconds >= MaxTotalRunMs) {
                        if (string.IsNullOrEmpty(firstFail)) firstFail = "TLE";
                        var skippedRow = new Dictionary<string, object>();
                        skippedRow["index"] = i;
                        skippedRow["status"] = "SKIP";
                        skippedRow["timeMs"] = 0;
                        skippedRow["stdout"] = "";
                        skippedRow["stderr"] = "累计运行时间已超过 15 秒，已跳过后续样例。";
                        if (expected != null) skippedRow["expected"] = expected;
                        skippedRow["exitCode"] = -1;
                        results.Add(skippedRow);
                        continue;
                    }

                    string inputToFeed = (stdinText.Length > 0 && !stdinText.EndsWith("\n", StringComparison.Ordinal))
                        ? (stdinText + "\n")
                        : stdinText;

                    ProcResult run = RunProcess(binPath, "", runDir, inputToFeed, timeoutMs, binDir);
                    if (Stopping) return ser.Serialize(MakeError("SYSTEM_ERROR", "评测服务正在关闭。"));
                    if (run.TimeMs > maxTimeMs) maxTimeMs = run.TimeMs;

                    string st = "OK";
                    int difference = 0;
                    if (run.TimedOut) st = "TLE";
                    else if (run.ExitCode != 0) st = "RE";
                    else if (run.StdoutTruncated) st = "OLE";
                    else if (expected != null) {
                        difference = FirstDifference(run.Stdout, expected, compare);
                        st = difference == 0 ? "AC" : "WA";
                    }

                    if (st == "AC" || st == "OK") passed++;
                    else if (string.IsNullOrEmpty(firstFail)) firstFail = st;

                    var row = new Dictionary<string, object>();
                    row["index"] = i;
                    row["status"] = st;
                    if (difference > 0) row["difference"] = difference;
                    row["timeMs"] = run.TimeMs;
                    row["stdout"] = run.Stdout;
                    row["stderr"] = run.Stderr;
                    if (expected != null) row["expected"] = expected;
                    row["exitCode"] = run.ExitCode;
                    results.Add(row);
                }

                string overall = !string.IsNullOrEmpty(firstFail) ? firstFail : (checkedCases > 0 ? "AC" : "OK");
                var finalRes = new Dictionary<string, object>();
                finalRes["ok"] = string.IsNullOrEmpty(firstFail);
                finalRes["status"] = overall;
                finalRes["compileMs"] = compileMs;
                finalRes["cached"] = cached;
                finalRes["compileOutput"] = compileOut;
                finalRes["passed"] = passed;
                finalRes["total"] = results.Count;
                finalRes["maxTimeMs"] = maxTimeMs;
                finalRes["timeoutMs"] = timeoutMs;
                finalRes["results"] = results;
                return ser.Serialize(finalRes);
            } catch (Exception ex) {
                return ser.Serialize(MakeError("SYSTEM_ERROR", "本地评测运行异常：" + ex.Message));
            } finally {
                if (runDir != null) CleanupDir(runDir);
                if (ownBuildDir && buildDir != null) CleanupDir(buildDir);
            }
        }
    }

    static void ClearCompileCache() {
        for (int i = 0; i < CompileCache.Count; i++) {
            CleanupDir(CompileCache[i].Dir);
        }
        CompileCache.Clear();
    }

    static string ComputeSha256(string text) {
        using (var sha = SHA256.Create()) {
            byte[] bytes = Encoding.UTF8.GetBytes(text);
            byte[] hash = sha.ComputeHash(bytes);
            var sb = new StringBuilder(hash.Length * 2);
            for (int i = 0; i < hash.Length; i++) {
                sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
            }
            return sb.ToString();
        }
    }

    static CompiledArtifact FindCachedArtifact(string key) {
        for (int i = CompileCache.Count - 1; i >= 0; i--) {
            CompiledArtifact item = CompileCache[i];
            if (string.Equals(item.Key, key, StringComparison.Ordinal)) {
                CompileCache.RemoveAt(i);
                if (File.Exists(item.BinPath)) {
                    CompileCache.Add(item);
                    return item;
                }
                CleanupDir(item.Dir);
                return null;
            }
        }
        return null;
    }

    static void StoreCachedArtifact(CompiledArtifact artifact) {
        for (int i = CompileCache.Count - 1; i >= 0; i--) {
            if (string.Equals(CompileCache[i].Key, artifact.Key, StringComparison.Ordinal)) {
                CompiledArtifact prev = CompileCache[i];
                CompileCache.RemoveAt(i);
                if (!string.Equals(prev.Dir, artifact.Dir, StringComparison.OrdinalIgnoreCase)) {
                    CleanupDir(prev.Dir);
                }
            }
        }
        CompileCache.Add(artifact);
        while (CompileCache.Count > MaxCompileCache) {
            CompiledArtifact oldest = CompileCache[0];
            CompileCache.RemoveAt(0);
            CleanupDir(oldest.Dir);
        }
    }

    static string SanitizeCompileOutput(string text, string tempDir, string srcPath) {
        if (string.IsNullOrEmpty(text)) return "";
        string res = text.Replace(srcPath, "main.cpp")
                         .Replace(srcPath.Replace('\\', '/'), "main.cpp")
                         .Replace(tempDir + "\\", "")
                         .Replace(tempDir.Replace('\\', '/') + "/", "");
        return res.Trim();
    }

    static Dictionary<string, object> MakeError(string status, string message) {
        var map = new Dictionary<string, object>();
        map["ok"] = false;
        map["status"] = status;
        map["compileMs"] = 0;
        map["cached"] = false;
        map["compileOutput"] = message ?? "";
        map["passed"] = 0;
        map["total"] = 0;
        map["maxTimeMs"] = 0;
        map["results"] = new object[0];
        return map;
    }

    static string[] SplitOutput(string text, bool lines) {
        if (lines) {
            text = text.Replace("\r\n", "\n").Replace('\r', '\n');
            if (text.EndsWith("\n", StringComparison.Ordinal)) text = text.Substring(0, text.Length - 1);
            return text.Split('\n');
        }
        text = text.Trim();
        return text.Length == 0 ? new string[0] : WhitespaceRe.Split(text);
    }

    // Keep modes and one-based locations in sync with local-judge.cjs and tests/judge.cjs.
    static int FirstDifference(string actual, string expected, string compare) {
        bool text = compare == "text";
        string[] a = SplitOutput(actual, text);
        string[] b = SplitOutput(expected, text);
        for (int i = 0; i < Math.Max(a.Length, b.Length); i++) {
            if (i >= a.Length || i >= b.Length) return i + 1;
            if (a[i] == b[i]) continue;
            if (text || compare == "tokens") return i + 1;
            double x, y;
            if (FloatRe.IsMatch(a[i]) && FloatRe.IsMatch(b[i]) &&
                double.TryParse(a[i], NumberStyles.Float, CultureInfo.InvariantCulture, out x) &&
                double.TryParse(b[i], NumberStyles.Float, CultureInfo.InvariantCulture, out y) &&
                !double.IsNaN(x) && !double.IsInfinity(x) && !double.IsNaN(y) && !double.IsInfinity(y)) {
                if (compare == "auto") {
                    bool isFloat = b[i].IndexOf('.') >= 0 || b[i].IndexOf('e') >= 0 || b[i].IndexOf('E') >= 0;
                    if (isFloat && Math.Abs(x - y) <= 1e-4 * Math.Max(1.0, Math.Abs(y))) continue;
                } else {
                    double limit = compare == "abs0.1" ? 0.1 : 1e-4;
                    if (x >= y - limit && x <= y + limit) continue;
                }
            }
            return i + 1;
        }
        return 0;
    }

    static string ReadCapped(Stream stream, out bool truncated) {
        truncated = false;
        var ms = new MemoryStream();
        byte[] buf = new byte[4096];
        try {
            int n;
            while ((n = stream.Read(buf, 0, buf.Length)) > 0) {
                int remain = MaxStreamBytes - (int)ms.Length;
                if (remain > 0) {
                    int take = Math.Min(remain, n);
                    ms.Write(buf, 0, take);
                    if (n > take) truncated = true;
                } else {
                    truncated = true;
                }
            }
        } catch (Exception) { }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    static void KillProcessTree(Process proc) {
        int pid = -1;
        try { if (proc.HasExited) return; pid = proc.Id; } catch (Exception) { }
        if (pid > 0) {
            try {
                var tkPsi = new ProcessStartInfo {
                    FileName = "taskkill.exe",
                    Arguments = "/PID " + pid + " /T /F",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                using (var tk = Process.Start(tkPsi)) {
                    if (tk != null) tk.WaitForExit(2000);
                }
            } catch (Exception) { }
        }
        try { if (!proc.HasExited) proc.Kill(); } catch (Exception) { }
    }

    static ProcResult RunProcess(string fileName, string arguments, string workDir, string stdinText, int timeoutMs, string prependPath) {
        if (Stopping) throw new OperationCanceledException("评测服务正在关闭。");
        var psi = new ProcessStartInfo {
            FileName = fileName,
            Arguments = arguments,
            WorkingDirectory = string.IsNullOrEmpty(workDir) ? Path.GetTempPath() : workDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        if (!string.IsNullOrEmpty(prependPath)) {
            string oldPath = psi.EnvironmentVariables["PATH"] ?? "";
            psi.EnvironmentVariables["PATH"] = prependPath + ";" + oldPath;
        }

        try {
            using (var proc = Process.Start(psi)) {
                var sw = Stopwatch.StartNew();
                string outStr = "", errStr = "";
                bool outTrunc = false, errTrunc = false;
                var tOut = new Thread(() => { outStr = ReadCapped(proc.StandardOutput.BaseStream, out outTrunc); });
                var tErr = new Thread(() => { errStr = ReadCapped(proc.StandardError.BaseStream, out errTrunc); });
                var tIn = new Thread(() => {
                    try {
                        if (!string.IsNullOrEmpty(stdinText)) {
                            byte[] inBytes = Encoding.UTF8.GetBytes(stdinText);
                            proc.StandardInput.BaseStream.Write(inBytes, 0, inBytes.Length);
                            proc.StandardInput.BaseStream.Flush();
                        }
                    } catch (Exception) { }
                    finally {
                        try { proc.StandardInput.Close(); } catch (Exception) { }
                    }
                });
                tOut.IsBackground = true; tErr.IsBackground = true; tIn.IsBackground = true;
                tOut.Start(); tErr.Start(); tIn.Start();

                bool exited = false;
                while (!Stopping) {
                    int remaining = timeoutMs - (int)sw.ElapsedMilliseconds;
                    if (remaining <= 0) break;
                    if (proc.WaitForExit(Math.Min(remaining, 100))) { exited = true; break; }
                }
                bool timedOut = !exited;
                if (timedOut) {
                    KillProcessTree(proc);
                    try { proc.WaitForExit(1000); } catch (Exception) { }
                }
                tIn.Join(500);
                tOut.Join(1000);
                tErr.Join(1000);
                sw.Stop();

                if (outTrunc) outStr += "\n...[输出过长，已截断至 64 KB]";
                if (errTrunc) errStr += "\n...[错误输出过长，已截断至 64 KB]";
                int exitCode = -1;
                if (!timedOut) {
                    try { exitCode = proc.ExitCode; } catch (Exception) { }
                }
                return new ProcResult {
                    ExitCode = exitCode,
                    TimedOut = timedOut,
                    TimeMs = (int)sw.ElapsedMilliseconds,
                    Stdout = outStr,
                    StdoutTruncated = outTrunc,
                    Stderr = errStr
                };
            }
        } catch (Exception ex) {
            return new ProcResult {
                ExitCode = -1,
                TimedOut = false,
                TimeMs = 0,
                Stdout = "",
                Stderr = ex.Message
            };
        }
    }

    static void CleanupDir(string dir) {
        for (int i = 0; i < 4; i++) {
            try {
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                return;
            } catch (Exception) {
                Thread.Sleep(60);
            }
        }
    }
}
