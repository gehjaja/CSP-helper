#!/usr/bin/env node
/* =========================================================
   CSP 备考助手 · 跨平台离线 C++14 本地评测服务（Windows / macOS / Linux）
   用法：npm run oj   或   node local-judge.cjs [--port 41763] [--cxx /path/to/g++]
   ========================================================= */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");

const ROOT = __dirname;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_CASES = 20;
const MAX_STDIN_BYTES = 64 * 1024;
const MAX_STREAM_BYTES = 64 * 1024;
const COMPILE_TIMEOUT_MS = 15000;
const MAX_TOTAL_RUN_MS = 15000;
const MAX_COMPILE_CACHE = 4;
const FLOAT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".apk": "application/vnd.android.package-archive"
};

const STATIC_FILES = new Set([
  "/index.html",
  "/cpp-tools.js",
  "/custom-bank.js",
  "/paper.js",
  "/review.js",
  "/sw.js",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/downloads/CSP-helper-v1.0.apk"
]);

function detectCompiler(explicitCxx) {
  const candidates = [];
  if (explicitCxx) candidates.push({ path: explicitCxx, bundled: false });
  if (process.env.CSP_CXX) candidates.push({ path: process.env.CSP_CXX, bundled: false });
  if (process.env.CXX) candidates.push({ path: process.env.CXX, bundled: false });

  if (process.platform === "win32") {
    const bundled = path.join(ROOT, "toolchain", "bin", "g++.exe");
    if (fs.existsSync(bundled)) candidates.push({ path: bundled, bundled: true });
    candidates.push({ path: "g++", bundled: false });
    [
      "C:\\Program Files (x86)\\Dev-Cpp\\MinGW64\\bin\\g++.exe",
      "C:\\Program Files\\Dev-Cpp\\MinGW64\\bin\\g++.exe",
      "C:\\Dev-Cpp\\MinGW64\\bin\\g++.exe",
      "C:\\msys64\\ucrt64\\bin\\g++.exe",
      "C:\\msys64\\mingw64\\bin\\g++.exe",
      "C:\\mingw64\\bin\\g++.exe",
      "C:\\MinGW\\bin\\g++.exe",
      "C:\\Program Files\\CodeBlocks\\MinGW\\bin\\g++.exe"
    ].forEach(p => { if (fs.existsSync(p)) candidates.push({ path: p, bundled: false }); });
  } else {
    candidates.push({ path: "g++", bundled: false });
    candidates.push({ path: "clang++", bundled: false });
  }

  for (const cand of candidates) {
    // Compiler processes later start in a temporary working directory.
    if (cand.path.includes("/") || (process.platform === "win32" && cand.path.includes("\\")))
      cand.path = path.resolve(cand.path);
    const env = Object.assign({}, process.env);
    if (path.isAbsolute(cand.path)) {
      const dir = path.dirname(cand.path);
      env.PATH = dir + path.delimiter + (env.PATH || "");
    }
    const probe = spawnSync(cand.path, ["--version"], { encoding: "utf8", timeout: 8000, env });
    if (!probe.error && probe.status === 0) {
      const firstLine = (probe.stdout || probe.stderr || "").split(/\r?\n/)[0].trim();
      return {
        available: true,
        compiler: cand.path,
        version: firstLine || path.basename(cand.path),
        bundled: cand.bundled,
        hint: ""
      };
    }
  }
  return {
    available: false,
    compiler: "",
    version: "",
    bundled: false,
    hint: "未检测到 g++ 编译器。请安装 MinGW / Dev-C++（Windows）或 g++ / Xcode Command Line Tools，或使用已内置编译器的 Windows 离线安装包。"
  };
}

function normalizeOutput(text) {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map(line => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n+$/, "");
}

function isFloatLiteral(token) {
  return Boolean(token) && /[.eE]/.test(token) && FLOAT_RE.test(token);
}

// One-based line (text) or token number, or 0 when the outputs agree.
// Keep the original numeric heuristic for custom questions without a specified rule.
function firstDifference(actual, expected, compare = "auto") {
  const text = compare === "text";
  const split = s => text
    ? s.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n")
    : s.trim() ? s.trim().split(/\s+/) : [];
  const a = split(actual), b = split(expected);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    if (text || compare === "tokens" || i >= a.length || i >= b.length) return i + 1;
    if (FLOAT_RE.test(a[i]) && FLOAT_RE.test(b[i])) {
      const x = Number(a[i]), y = Number(b[i]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (compare === "auto") {
          if (isFloatLiteral(b[i]) && Math.abs(x - y) <= 1e-4 * Math.max(1, Math.abs(y))) continue;
        } else {
          const limit = compare === "abs0.1" ? 0.1 : 1e-4;
          if (x >= y - limit && x <= y + limit) continue;
        }
      }
    }
    return i + 1;
  }
  return 0;
}

function matchesExpected(actual, expected, compare) {
  return firstDifference(actual, expected, compare) === 0;
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    try {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 2000 });
    } catch {}
    try { child.kill("SIGKILL"); } catch {}
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    try { child.kill("SIGKILL"); } catch {}
  }
}

function sanitizeCompileOutput(text, tempDir, srcPath) {
  if (!text) return "";
  const slashTemp = tempDir.replace(/\\/g, "/");
  const slashSrc = srcPath.replace(/\\/g, "/");
  return String(text)
    .replaceAll(srcPath, "main.cpp")
    .replaceAll(slashSrc, "main.cpp")
    .replaceAll(tempDir + path.sep, "")
    .replaceAll(slashTemp + "/", "")
    .trim();
}

function runProcess(cmd, args, opts) {
  return new Promise(resolve => {
    let settled = false;
    let timedOut = false;
    let outLen = 0, errLen = 0;
    let outTrunc = false, errTrunc = false;
    const outChunks = [], errChunks = [];
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });

    // Process creation on Windows can block before the run timer even starts.
    const start = Date.now();
    const cancel = () => killProcessTree(child);
    opts.signal?.addEventListener("abort", cancel, { once: true });
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", cancel);
      resolve(result);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, opts.timeoutMs);

    child.stdout.on("data", chunk => {
      if (outLen < MAX_STREAM_BYTES) {
        const slice = chunk.subarray(0, MAX_STREAM_BYTES - outLen);
        outChunks.push(slice);
        outLen += slice.length;
        if (slice.length < chunk.length) outTrunc = true;
      } else {
        outTrunc = true;
      }
    });
    child.stderr.on("data", chunk => {
      if (errLen < MAX_STREAM_BYTES) {
        const slice = chunk.subarray(0, MAX_STREAM_BYTES - errLen);
        errChunks.push(slice);
        errLen += slice.length;
        if (slice.length < chunk.length) errTrunc = true;
      } else {
        errTrunc = true;
      }
    });

    child.on("error", err => {
      finish({
        code: -1,
        signal: null,
        timedOut: false,
        timeMs: Date.now() - start,
        stdout: "",
        stderr: String(err.message || err)
      });
    });

    child.on("close", (code, signal) => {
      let stdout = Buffer.concat(outChunks).toString("utf8");
      let stderr = Buffer.concat(errChunks).toString("utf8");
      if (outTrunc) stdout += "\n...[输出过长，已截断至 64 KB]";
      if (errTrunc) stderr += "\n...[错误输出过长，已截断至 64 KB]";
      finish({
        code,
        signal,
        timedOut,
        timeMs: Date.now() - start,
        stdout,
        stdoutTruncated: outTrunc,
        stderr
      });
    });

    if (opts.input !== undefined && opts.input !== null) {
      child.stdin.on("error", () => {});
      child.stdin.end(String(opts.input));
    } else {
      child.stdin.end();
    }
  });
}

function createCompileCache(maxEntries) {
  const limit = maxEntries || MAX_COMPILE_CACHE;
  const entries = new Map();
  function removeDir(dir) {
    if (!dir) return;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (!fs.existsSync(entry.binPath)) {
        entries.delete(key);
        removeDir(entry.dir);
        return null;
      }
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },
    set(key, entry) {
      if (entries.has(key)) {
        const prev = entries.get(key);
        entries.delete(key);
        if (prev && prev.dir !== entry.dir) removeDir(prev.dir);
      }
      entries.set(key, entry);
      while (entries.size > limit) {
        const oldestKey = entries.keys().next().value;
        const oldest = entries.get(oldestKey);
        entries.delete(oldestKey);
        if (oldest) removeDir(oldest.dir);
      }
    },
    clear() {
      for (const entry of entries.values()) removeDir(entry.dir);
      entries.clear();
    }
  };
}

function judgeError(status, compileOutput) {
  return {ok: false, status, compileMs: 0, cached: false, compileOutput, passed: 0, total: 0, maxTimeMs: 0, results: []};
}

async function judgeCpp(payload, compilerInfo, signal, options) {
  const cancelled = () => judgeError("SYSTEM_ERROR", "评测服务正在关闭。");
  if (signal?.aborted) return cancelled();
  const invalid = message => judgeError("INPUT_ERROR", message);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return invalid("请求体格式无效。");
  const {code, cases: rawCases, compare = "auto"} = payload;
  if (typeof code !== "string" || !code.trim()) return invalid("代码为空，请先编写 C++14 代码。");
  if (!Array.isArray(rawCases) || !rawCases.length) return invalid("没有可运行的测试输入。");
  if (rawCases.length > MAX_CASES) return invalid("一次最多评测 20 组样例，请在自定义调试中选择单组运行。");
  if (!["auto", "tokens", "text", "abs1e-4", "abs0.1"].includes(compare)) return invalid("不支持的输出比对方式。");
  let checked = 0;
  for (const [index, item] of rawCases.entries()) {
    const label = "第 " + (index + 1) + " 组";
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.in !== "string")
      return invalid(label + "输入必须为文本。");
    if (Buffer.byteLength(item.in, "utf8") > MAX_STDIN_BYTES) return invalid(label + "输入超过 64 KB（UTF-8），请缩短后重试。");
    if (item.out !== undefined) {
      if (typeof item.out !== "string") return invalid(label + "期望输出必须为文本。");
      checked++;
    }
  }
  if (checked && checked !== rawCases.length) return invalid("请为所有样例填写期望输出，或全部留空仅运行。");
  if (!compilerInfo?.available) return judgeError("NO_COMPILER", compilerInfo?.hint || "未找到可用的 C++14 编译器");
  const timeoutMs = Number.isInteger(payload.timeoutMs) ? Math.max(500, Math.min(5000, payload.timeoutMs)) : 2000;
  const compileCache = options && options.compileCache ? options.compileCache : null;
  const binName = process.platform === "win32" ? "main.exe" : "main";
  const compileFlags = ["-std=c++14", "-O2", "-Wall", "-Wextra"];
  if (process.platform === "win32") compileFlags.push("-Wl,--stack,268435456");

  const env = Object.assign({}, process.env);
  if (path.isAbsolute(compilerInfo.compiler)) {
    env.PATH = path.dirname(compilerInfo.compiler) + path.delimiter + (env.PATH || "");
  }

  const cacheKey = compileCache
    ? crypto.createHash("sha256").update(compilerInfo.compiler + "\0" + compileFlags.join(" ") + "\0" + code).digest("hex")
    : "";

  let buildDir = "";
  let ownBuildDir = false;
  let runDir = "";
  let binPath = "";
  let compileMs = 0;
  let compileOutput = "";
  let cached = false;

  try {
    const hit = compileCache ? compileCache.get(cacheKey) : null;
    if (hit) {
      binPath = hit.binPath;
      compileOutput = hit.compileOutput;
      compileMs = 0;
      cached = true;
    } else {
      buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "csp-oj-bin-"));
      ownBuildDir = true;
      const srcPath = path.join(buildDir, "main.cpp");
      binPath = path.join(buildDir, binName);
      fs.writeFileSync(srcPath, code, "utf8");
      const compile = await runProcess(
        compilerInfo.compiler,
        compileFlags.concat(["main.cpp", "-o", binName]),
        { cwd: buildDir, env, timeoutMs: COMPILE_TIMEOUT_MS, signal }
      );
      if (signal?.aborted) return cancelled();
      compileMs = compile.timeMs;
      compileOutput = sanitizeCompileOutput(compile.stderr || compile.stdout || "", buildDir, srcPath);
      if (compile.timedOut) {
        return {
          ok: false,
          status: "CE",
          compileMs,
          cached: false,
          compileOutput: "编译超时（超过 15 秒）。\n" + compileOutput,
          passed: 0,
          total: rawCases.length,
          maxTimeMs: 0,
          timeoutMs,
          results: []
        };
      }
      if (compile.code !== 0 || !fs.existsSync(binPath)) {
        return {
          ok: false,
          status: "CE",
          compileMs,
          cached: false,
          compileOutput: compileOutput || "编译失败（退出码 " + compile.code + "）",
          passed: 0,
          total: rawCases.length,
          maxTimeMs: 0,
          timeoutMs,
          results: []
        };
      }
      if (compileCache) {
        try { fs.rmSync(srcPath, { force: true }); } catch {}
        compileCache.set(cacheKey, { dir: buildDir, binPath, compileOutput });
        ownBuildDir = false;
      }
    }

    runDir = compileCache ? fs.mkdtempSync(path.join(os.tmpdir(), "csp-oj-run-")) : buildDir;

    const results = [];
    let passed = 0;
    let maxTimeMs = 0;
    let firstFail = "";
    const runBudgetStart = Date.now();

    for (let i = 0; i < rawCases.length; i++) {
      const {in: stdinText, out: expected} = rawCases[i];

      if (i > 0 && Date.now() - runBudgetStart >= MAX_TOTAL_RUN_MS) {
        if (!firstFail) firstFail = "TLE";
        results.push({
          index: i,
          status: "SKIP",
          timeMs: 0,
          stdout: "",
          stderr: "累计运行时间已超过 15 秒，已跳过后续样例。",
          expected,
          exitCode: -1
        });
        continue;
      }

      const run = await runProcess(binPath, [], {
        cwd: runDir,
        env,
        signal,
        input: stdinText.endsWith("\n") || !stdinText ? stdinText : stdinText + "\n",
        timeoutMs
      });
      if (signal?.aborted) return cancelled();
      if (run.timeMs > maxTimeMs) maxTimeMs = run.timeMs;

      let st = "OK", difference = 0;
      if (run.timedOut) {
        st = "TLE";
      } else if (run.code !== 0 || run.signal) {
        st = "RE";
      } else if (run.stdoutTruncated) {
        st = "OLE";
      } else if (expected !== undefined) {
        difference = firstDifference(run.stdout, expected, compare);
        st = difference ? "WA" : "AC";
      }

      if (st === "AC" || st === "OK") passed++;
      else if (!firstFail) firstFail = st;

      results.push({
        index: i,
        status: st,
        timeMs: run.timeMs,
        stdout: run.stdout,
        stderr: run.stderr,
        expected,
        difference: difference || undefined,
        exitCode: run.code,
        signal: run.signal || undefined
      });
    }

    const overall = firstFail || (checked ? "AC" : "OK");
    return {
      ok: !firstFail,
      status: overall,
      compileMs,
      cached,
      compileOutput,
      passed,
      total: results.length,
      maxTimeMs,
      timeoutMs,
      results
    };
  } finally {
    if (runDir && runDir !== buildDir) {
      try { fs.rmSync(runDir, { recursive: true, force: true }); } catch {}
    }
    if (ownBuildDir && buildDir) {
      try { fs.rmSync(buildDir, { recursive: true, force: true }); } catch {}
    }
  }
}

function sendJson(res, statusCode, data) {
  const body = Buffer.from(JSON.stringify(data), "utf8");
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": body.length
  });
  res.end(body);
}

function isAllowedHost(hostHeader, port) {
  if (!hostHeader) return false;
  const h = hostHeader.toLowerCase();
  return h === "127.0.0.1:" + port || h === "localhost:" + port;
}

function isAllowedOrigin(originHeader, port) {
  if (!originHeader) return true;
  const o = originHeader.toLowerCase();
  return o === "http://127.0.0.1:" + port || o === "http://localhost:" + port;
}

function isAllowedFetchSite(fetchSiteHeader) {
  if (!fetchSiteHeader) return true;
  const s = String(fetchSiteHeader).toLowerCase();
  return s === "same-origin" || s === "none";
}

function createJudgeServer(options) {
  const opts = options || {};
  const compilerInfo = detectCompiler(opts.cxx);
  const extraFiles = opts.extraFiles || {};
  let boundPort = opts.port !== undefined ? opts.port : 41763;
  const stopping = new AbortController();
  let judgeQueue = Promise.resolve();
  const compileCache = createCompileCache(MAX_COMPILE_CACHE);
  const cleanupCache = () => compileCache.clear();
  process.once("exit", cleanupCache);

  function enqueueJudge(payload) {
    const task = judgeQueue.then(() => judgeCpp(payload, compilerInfo, stopping.signal, { compileCache }));
    judgeQueue = task.then(() => {}, () => {});
    return task;
  }

  const server = http.createServer((req, res) => {
    const port = server.address() ? server.address().port : boundPort;
    const reqPath = (req.url || "/").split("?")[0];

    if (req.method === "GET" && reqPath === "/api/judge/status") {
      if (!isAllowedHost(req.headers.host, port)) { sendJson(res, 403, { error: "Forbidden host" }); return; }
      if (!compilerInfo.available && req.url === "/api/judge/status?refresh=1")
        Object.assign(compilerInfo, detectCompiler(opts.cxx));
      sendJson(res, 200, {
        mode: "cli",
        available: compilerInfo.available,
        bundled: compilerInfo.bundled,
        compiler: compilerInfo.available ? path.basename(compilerInfo.compiler) : "",
        version: compilerInfo.version,
        hint: compilerInfo.hint
      });
      return;
    }

    if (req.method === "POST" && reqPath === "/api/judge/run") {
      if (!isAllowedHost(req.headers.host, port) ||
          !isAllowedOrigin(req.headers.origin, port) ||
          !isAllowedFetchSite(req.headers["sec-fetch-site"]) ||
          req.headers["x-csp-judge"] !== "1") {
        sendJson(res, 403, { error: "Forbidden origin or missing X-CSP-Judge header" });
        return;
      }
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on("error", () => { aborted = true; });
      req.on("data", chunk => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          aborted = true;
          sendJson(res, 413, { error: "Request body too large" });
          // Keep draining the request so callers receive the 413 response.
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", async () => {
        if (aborted) return;
        let payload;
        try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
        catch { sendJson(res, 400, { error: "Invalid JSON body" }); return; }
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          sendJson(res, 400, { error: "JSON payload must be an object" });
          return;
        }
        try {
          const result = await enqueueJudge(payload);
          sendJson(res, 200, result);
        } catch (err) {
          sendJson(res, 500, judgeError("SYSTEM_ERROR", String(err.message || err)));
        }
      });
      return;
    }

    if (req.method !== "GET") {
      res.writeHead(405, { "Content-Length": 0 });
      res.end();
      return;
    }

    if (Object.prototype.hasOwnProperty.call(extraFiles, reqPath)) {
      const entry = extraFiles[reqPath];
      res.writeHead(200, { "Content-Type": entry.type || "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(entry.body);
      return;
    }

    const mapped = reqPath === "/" ? "/index.html" : reqPath;
    if (!STATIC_FILES.has(mapped)) {
      res.writeHead(404, { "Content-Length": 0 });
      res.end();
      return;
    }
    const fullPath = path.join(ROOT, mapped.slice(1));
    if (!fs.existsSync(fullPath)) {
      res.writeHead(404, { "Content-Length": 0 });
      res.end();
      return;
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    fs.createReadStream(fullPath).pipe(res);
  });

  server.on("close", () => {
    process.removeListener("exit", cleanupCache);
    judgeQueue.finally(cleanupCache);
  });

  function shutdown() {
    if (!stopping.signal.aborted) {
      server.close();
      stopping.abort();
    }
    return judgeQueue.finally(cleanupCache);
  }
  return { server, compilerInfo, shutdown };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let port = 41763, cxx = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && args[i + 1]) {
      const raw = args[++i];
      if (/^\d+$/.test(raw)) {
        const parsed = Number(raw);
        if (parsed >= 0 && parsed <= 65535) port = parsed;
      }
    } else if (args[i] === "--cxx" && args[i + 1]) {
      cxx = args[++i];
    }
  }
  const { server, compilerInfo, shutdown } = createJudgeServer({ port, cxx });
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  server.listen(port, "127.0.0.1", () => {
    const addr = server.address();
    console.log("CSP 备考助手 · 离线 C++14 本地评测服务已启动：http://127.0.0.1:" + addr.port + "/");
    if (compilerInfo.available) {
      console.log("已检测到编译器：" + compilerInfo.version + " (" + compilerInfo.compiler + ")");
    } else {
      console.warn("警告：" + compilerInfo.hint);
    }
    console.log("按 Ctrl+C 停止服务。");
  });
}

module.exports = { detectCompiler, normalizeOutput, matchesExpected, createCompileCache, judgeCpp, createJudgeServer };
