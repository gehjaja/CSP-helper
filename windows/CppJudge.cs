using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

static class CppJudge {
    const int MaxCases = 20;
    const int MaxStdinChars = 65536;
    const int MaxStreamBytes = 65536;
    const int CompileTimeoutMs = 15000;
    static readonly Regex FloatRe = new Regex(@"^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$", RegexOptions.Compiled);
    static readonly Regex WhitespaceRe = new Regex(@"\s+", RegexOptions.Compiled);
    static readonly object CacheLock = new object();
    static CompilerInfo CachedCompiler;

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
        public string Stderr;
    }

    static JavaScriptSerializer MakeSerializer() {
        var ser = new JavaScriptSerializer();
        ser.MaxJsonLength = 2 * 1024 * 1024;
        return ser;
    }

    static CompilerInfo GetCompiler() {
        lock (CacheLock) {
            if (CachedCompiler != null) return CachedCompiler;
            CachedCompiler = DetectCompiler();
            return CachedCompiler;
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
            if (!seen.Add(cand.Key)) continue;
            ProcResult probe = RunProcess(cand.Key, "--version", Path.GetDirectoryName(cand.Key), null, 4000, Path.GetDirectoryName(cand.Key));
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

    public static string StatusJson() {
        CompilerInfo info = GetCompiler();
        var map = new Dictionary<string, object>();
        map["available"] = info.Available;
        map["bundled"] = info.Bundled;
        map["compiler"] = info.Available ? Path.GetFileName(info.Path) : "";
        map["version"] = info.Version;
        map["mode"] = "desktop";
        map["hint"] = info.Hint;
        return MakeSerializer().Serialize(map);
    }

    public static string RunJson(string requestBody) {
        JavaScriptSerializer ser = MakeSerializer();
        Dictionary<string, object> payload;
        try {
            payload = ser.DeserializeObject(requestBody) as Dictionary<string, object>;
        } catch (Exception) {
            return ser.Serialize(MakeError("CE", "请求 JSON 格式无效。"));
        }
        if (payload == null) return ser.Serialize(MakeError("CE", "请求体为空。"));

        CompilerInfo compiler = GetCompiler();
        if (!compiler.Available) return ser.Serialize(MakeError("NO_COMPILER", compiler.Hint));

        object codeObj;
        string code = (payload.TryGetValue("code", out codeObj) && codeObj is string) ? (string)codeObj : "";
        if (string.IsNullOrEmpty(code.Trim())) return ser.Serialize(MakeError("CE", "代码为空，请先编写 C++14 代码。"));

        object casesObj;
        object[] rawCases = null;
        if (payload.TryGetValue("cases", out casesObj)) {
            rawCases = casesObj as object[];
            if (rawCases == null) {
                var list = casesObj as ArrayList;
                if (list != null) rawCases = list.ToArray();
            }
        }
        if (rawCases == null || rawCases.Length == 0) return ser.Serialize(MakeError("CE", "没有可运行的测试输入。"));
        int caseCount = Math.Min(rawCases.Length, MaxCases);

        int timeoutMs = 2000;
        object timeoutObj;
        if (payload.TryGetValue("timeoutMs", out timeoutObj) && timeoutObj != null) {
            int parsed;
            if (int.TryParse(Convert.ToString(timeoutObj, CultureInfo.InvariantCulture), out parsed)) {
                timeoutMs = Math.Max(500, Math.Min(5000, parsed));
            }
        }

        string tempDir = Path.Combine(Path.GetTempPath(), "csp-oj-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        string srcPath = Path.Combine(tempDir, "main.cpp");
        string binPath = Path.Combine(tempDir, "main.exe");
        string binDir = Path.GetDirectoryName(compiler.Path);

        try {
            File.WriteAllText(srcPath, code, new UTF8Encoding(false));
            string compileArgs = "-std=c++14 -O2 -Wall -Wextra \"" + srcPath + "\" -o \"" + binPath + "\"";
            ProcResult compile = RunProcess(compiler.Path, compileArgs, tempDir, null, CompileTimeoutMs, binDir);
            string compileOut = (string.IsNullOrEmpty(compile.Stderr) ? compile.Stdout : compile.Stderr) ?? "";
            compileOut = compileOut.Replace(srcPath, "main.cpp").Trim();

            if (compile.TimedOut) {
                var res = MakeError("CE", "编译超时（超过 15 秒）。\n" + compileOut);
                res["compileMs"] = compile.TimeMs;
                res["total"] = caseCount;
                return ser.Serialize(res);
            }
            if (compile.ExitCode != 0 || !File.Exists(binPath)) {
                var res = MakeError("CE", string.IsNullOrEmpty(compileOut) ? ("编译失败（退出码 " + compile.ExitCode + "）") : compileOut);
                res["compileMs"] = compile.TimeMs;
                res["total"] = caseCount;
                return ser.Serialize(res);
            }

            var results = new List<Dictionary<string, object>>();
            int passed = 0;
            int maxTimeMs = 0;
            bool hasExpected = false;
            string firstFail = "";

            for (int i = 0; i < caseCount; i++) {
                var item = rawCases[i] as Dictionary<string, object>;
                string stdinText = "";
                string expected = null;
                if (item != null) {
                    object inObj;
                    if (item.TryGetValue("in", out inObj) && inObj != null) {
                        stdinText = Convert.ToString(inObj, CultureInfo.InvariantCulture) ?? "";
                        if (stdinText.Length > MaxStdinChars) stdinText = stdinText.Substring(0, MaxStdinChars);
                    }
                    object outObj;
                    if (item.TryGetValue("out", out outObj) && outObj is string) {
                        expected = (string)outObj;
                        hasExpected = true;
                    }
                }

                string inputToFeed = (stdinText.Length > 0 && !stdinText.EndsWith("\n", StringComparison.Ordinal))
                    ? (stdinText + "\n")
                    : stdinText;

                ProcResult run = RunProcess(binPath, "", tempDir, inputToFeed, timeoutMs, binDir);
                if (run.TimeMs > maxTimeMs) maxTimeMs = run.TimeMs;

                string st = "OK";
                if (run.TimedOut) st = "TLE";
                else if (run.ExitCode != 0) st = "RE";
                else if (expected != null) st = MatchesExpected(run.Stdout, expected) ? "AC" : "WA";

                if (st == "AC" || st == "OK") passed++;
                else if (string.IsNullOrEmpty(firstFail)) firstFail = st;

                var row = new Dictionary<string, object>();
                row["index"] = i;
                row["status"] = st;
                row["timeMs"] = run.TimeMs;
                row["stdout"] = run.Stdout;
                row["stderr"] = run.Stderr;
                if (expected != null) row["expected"] = expected;
                row["exitCode"] = run.ExitCode;
                results.Add(row);
            }

            string overall = !string.IsNullOrEmpty(firstFail) ? firstFail : (hasExpected ? "AC" : "OK");
            var finalRes = new Dictionary<string, object>();
            finalRes["ok"] = string.IsNullOrEmpty(firstFail);
            finalRes["status"] = overall;
            finalRes["compileMs"] = compile.TimeMs;
            finalRes["compileOutput"] = compileOut;
            finalRes["passed"] = passed;
            finalRes["total"] = results.Count;
            finalRes["maxTimeMs"] = maxTimeMs;
            finalRes["results"] = results;
            return ser.Serialize(finalRes);
        } finally {
            CleanupDir(tempDir);
        }
    }

    static Dictionary<string, object> MakeError(string status, string message) {
        var map = new Dictionary<string, object>();
        map["ok"] = false;
        map["status"] = status;
        map["compileMs"] = 0;
        map["compileOutput"] = message ?? "";
        map["passed"] = 0;
        map["total"] = 0;
        map["maxTimeMs"] = 0;
        map["results"] = new object[0];
        return map;
    }

    static string NormalizeOutput(string text) {
        if (string.IsNullOrEmpty(text)) return "";
        string norm = text.Replace("\r\n", "\n").Replace("\r", "\n");
        string[] lines = norm.Split('\n');
        for (int i = 0; i < lines.Length; i++) {
            lines[i] = lines[i].TrimEnd(' ', '\t');
        }
        return string.Join("\n", lines).TrimEnd('\n');
    }

    static bool MatchesExpected(string actual, string expected) {
        string normA = NormalizeOutput(actual);
        string normE = NormalizeOutput(expected);
        if (normA == normE) return true;
        string trimA = normA.Trim();
        string trimE = normE.Trim();
        string[] tokA = string.IsNullOrEmpty(trimA) ? new string[0] : WhitespaceRe.Split(trimA);
        string[] tokE = string.IsNullOrEmpty(trimE) ? new string[0] : WhitespaceRe.Split(trimE);
        if (tokA.Length != tokE.Length) return false;
        for (int i = 0; i < tokA.Length; i++) {
            if (tokA[i] == tokE[i]) continue;
            if (FloatRe.IsMatch(tokA[i]) && FloatRe.IsMatch(tokE[i])) {
                double x, y;
                if (double.TryParse(tokA[i], NumberStyles.Float, CultureInfo.InvariantCulture, out x) &&
                    double.TryParse(tokE[i], NumberStyles.Float, CultureInfo.InvariantCulture, out y) &&
                    !double.IsNaN(x) && !double.IsInfinity(x) &&
                    !double.IsNaN(y) && !double.IsInfinity(y) &&
                    Math.Abs(x - y) <= 1e-4) {
                    continue;
                }
            }
            return false;
        }
        return true;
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
        } catch (IOException) { }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    static ProcResult RunProcess(string fileName, string arguments, string workDir, string stdinText, int timeoutMs, string prependPath) {
        var sw = Stopwatch.StartNew();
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
                string outStr = "", errStr = "";
                bool outTrunc = false, errTrunc = false;
                var tOut = new Thread(() => { outStr = ReadCapped(proc.StandardOutput.BaseStream, out outTrunc); });
                var tErr = new Thread(() => { errStr = ReadCapped(proc.StandardError.BaseStream, out errTrunc); });
                tOut.IsBackground = true; tErr.IsBackground = true;
                tOut.Start(); tErr.Start();

                try {
                    if (!string.IsNullOrEmpty(stdinText)) {
                        byte[] inBytes = Encoding.UTF8.GetBytes(stdinText);
                        proc.StandardInput.BaseStream.Write(inBytes, 0, inBytes.Length);
                    }
                    proc.StandardInput.Close();
                } catch (IOException) { }

                bool exited = proc.WaitForExit(timeoutMs);
                bool timedOut = !exited;
                if (timedOut) {
                    try { proc.Kill(); } catch (Exception) { }
                    proc.WaitForExit(1000);
                }
                tOut.Join(1000);
                tErr.Join(1000);
                sw.Stop();

                if (outTrunc) outStr += "\n...[输出过长，已截断至 64 KB]";
                if (errTrunc) errStr += "\n...[错误输出过长，已截断至 64 KB]";
                return new ProcResult {
                    ExitCode = timedOut ? -1 : proc.ExitCode,
                    TimedOut = timedOut,
                    TimeMs = (int)sw.ElapsedMilliseconds,
                    Stdout = outStr,
                    Stderr = errStr
                };
            }
        } catch (Exception ex) {
            sw.Stop();
            return new ProcResult {
                ExitCode = -1,
                TimedOut = false,
                TimeMs = (int)sw.ElapsedMilliseconds,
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
