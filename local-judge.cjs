#!/usr/bin/env node
/* =========================================================
   CSP 备考助手 · 跨平台离线 C++14 本地评测服务（Windows / macOS / Linux）
   用法：npm run oj   或   node local-judge.cjs [--port 41763] [--cxx /path/to/g++]
   ========================================================= */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawn, spawnSync } = require("node:child_process");

const ROOT = __dirname;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_CASES = 20;
const MAX_STDIN_BYTES = 64 * 1024;
const MAX_STREAM_BYTES = 64 * 1024;
const COMPILE_TIMEOUT_MS = 15000;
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
    const env = Object.assign({}, process.env);
    if (path.isAbsolute(cand.path)) {
      const dir = path.dirname(cand.path);
      env.PATH = dir + path.delimiter + (env.PATH || "");
    }
    const probe = spawnSync(cand.path, ["--version"], { encoding: "utf8", timeout: 4000, env });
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

function matchesExpected(actual, expected) {
  const normA = normalizeOutput(actual);
  const normE = normalizeOutput(expected);
  if (normA === normE) return true;
  const tokA = normA ? normA.split(/\s+/) : [];
  const tokE = normE ? normE.split(/\s+/) : [];
  if (tokA.length !== tokE.length) return false;
  for (let i = 0; i < tokA.length; i++) {
    if (tokA[i] === tokE[i]) continue;
    if (FLOAT_RE.test(tokA[i]) && FLOAT_RE.test(tokE[i])) {
      const x = Number(tokA[i]), y = Number(tokE[i]);
      if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1e-4) continue;
    }
    return false;
  }
  return true;
}

function runProcess(cmd, args, opts) {
  return new Promise(resolve => {
    const start = Date.now();
    let timedOut = false;
    let outLen = 0, errLen = 0;
    let outTrunc = false, errTrunc = false;
    const outChunks = [], errChunks = [];
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env,
      stdio: ["pipe", "pipe", "pipe"]
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill("SIGKILL"); } catch {}
    }, opts.timeoutMs);

    child.stdout.on("data", chunk => {
      if (outLen < MAX_STREAM_BYTES) {
        const slice = chunk.subarray(0, MAX_STREAM_BYTES - outLen);
        outChunks.push(slice);
        outLen += slice.length;
      } else {
        outTrunc = true;
      }
    });
    child.stderr.on("data", chunk => {
      if (errLen < MAX_STREAM_BYTES) {
        const slice = chunk.subarray(0, MAX_STREAM_BYTES - errLen);
        errChunks.push(slice);
        errLen += slice.length;
      } else {
        errTrunc = true;
      }
    });

    child.on("error", err => {
      clearTimeout(timer);
      resolve({
        code: -1,
        signal: null,
        timedOut: false,
        timeMs: Date.now() - start,
        stdout: "",
        stderr: String(err.message || err)
      });
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      let stdout = Buffer.concat(outChunks).toString("utf8");
      let stderr = Buffer.concat(errChunks).toString("utf8");
      if (outTrunc) stdout += "\n...[输出过长，已截断至 64 KB]";
      if (errTrunc) stderr += "\n...[错误输出过长，已截断至 64 KB]";
      resolve({
        code,
        signal,
        timedOut,
        timeMs: Date.now() - start,
        stdout,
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

async function judgeCpp(payload, compilerInfo) {
  if (!compilerInfo || !compilerInfo.available) {
    return {
      ok: false,
      status: "NO_COMPILER",
      compileMs: 0,
      compileOutput: (compilerInfo && compilerInfo.hint) || "未找到可用的 C++14 编译器",
      passed: 0,
      total: 0,
      maxTimeMs: 0,
      results: []
    };
  }
  const code = typeof payload.code === "string" ? payload.code : "";
  if (!code.trim()) {
    return {
      ok: false,
      status: "CE",
      compileMs: 0,
      compileOutput: "代码为空，请先编写 C++14 代码。",
      passed: 0,
      total: 0,
      maxTimeMs: 0,
      results: []
    };
  }
  const rawCases = Array.isArray(payload.cases) ? payload.cases.slice(0, MAX_CASES) : [];
  if (!rawCases.length) {
    return {
      ok: false,
      status: "CE",
      compileMs: 0,
      compileOutput: "没有可运行的测试输入。",
      passed: 0,
      total: 0,
      maxTimeMs: 0,
      results: []
    };
  }
  const timeoutMs = Math.max(500, Math.min(5000, Number(payload.timeoutMs) || 2000));
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "csp-oj-"));
  const srcPath = path.join(tempDir, "main.cpp");
  const binPath = path.join(tempDir, process.platform === "win32" ? "main.exe" : "main");

  const env = Object.assign({}, process.env);
  if (path.isAbsolute(compilerInfo.compiler)) {
    env.PATH = path.dirname(compilerInfo.compiler) + path.delimiter + (env.PATH || "");
  }

  try {
    fs.writeFileSync(srcPath, code, "utf8");
    const compile = await runProcess(
      compilerInfo.compiler,
      ["-std=c++14", "-O2", "-Wall", "-Wextra", srcPath, "-o", binPath],
      { cwd: tempDir, env, timeoutMs: COMPILE_TIMEOUT_MS }
    );
    const compileOutput = (compile.stderr || compile.stdout || "").replaceAll(srcPath, "main.cpp").trim();
    if (compile.timedOut) {
      return {
        ok: false,
        status: "CE",
        compileMs: compile.timeMs,
        compileOutput: "编译超时（超过 15 秒）。\n" + compileOutput,
        passed: 0,
        total: rawCases.length,
        maxTimeMs: 0,
        results: []
      };
    }
    if (compile.code !== 0) {
      return {
        ok: false,
        status: "CE",
        compileMs: compile.timeMs,
        compileOutput: compileOutput || "编译失败（退出码 " + compile.code + "）",
        passed: 0,
        total: rawCases.length,
        maxTimeMs: 0,
        results: []
      };
    }

    const results = [];
    let passed = 0;
    let maxTimeMs = 0;
    let hasExpected = false;
    let firstFail = "";

    for (let i = 0; i < rawCases.length; i++) {
      const c = rawCases[i] || {};
      const stdinText = String(c.in ?? "").slice(0, MAX_STDIN_BYTES);
      const expected = typeof c.out === "string" ? c.out : null;
      if (expected !== null) hasExpected = true;

      const run = await runProcess(binPath, [], {
        cwd: tempDir,
        env,
        input: stdinText.endsWith("\n") || !stdinText ? stdinText : stdinText + "\n",
        timeoutMs
      });
      if (run.timeMs > maxTimeMs) maxTimeMs = run.timeMs;

      let st = "OK";
      if (run.timedOut) {
        st = "TLE";
      } else if (run.code !== 0 || run.signal) {
        st = "RE";
      } else if (expected !== null) {
        st = matchesExpected(run.stdout, expected) ? "AC" : "WA";
      }

      if (st === "AC" || st === "OK") passed++;
      else if (!firstFail) firstFail = st;

      results.push({
        index: i,
        status: st,
        timeMs: run.timeMs,
        stdout: run.stdout,
        stderr: run.stderr,
        expected: expected === null ? undefined : expected,
        exitCode: run.code
      });
    }

    const overall = firstFail || (hasExpected ? "AC" : "OK");
    return {
      ok: !firstFail,
      status: overall,
      compileMs: compile.timeMs,
      compileOutput,
      passed,
      total: results.length,
      maxTimeMs,
      results
    };
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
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

function createJudgeServer(options) {
  const opts = options || {};
  const compilerInfo = detectCompiler(opts.cxx);
  const extraFiles = opts.extraFiles || {};
  let boundPort = opts.port !== undefined ? opts.port : 41763;

  const server = http.createServer((req, res) => {
    const port = server.address() ? server.address().port : boundPort;
    const reqPath = (req.url || "/").split("?")[0];

    if (req.method === "GET" && reqPath === "/api/judge/status") {
      if (!isAllowedHost(req.headers.host, port)) { sendJson(res, 403, { error: "Forbidden host" }); return; }
      sendJson(res, 200, Object.assign({ mode: "cli" }, compilerInfo));
      return;
    }

    if (req.method === "POST" && reqPath === "/api/judge/run") {
      if (!isAllowedHost(req.headers.host, port) ||
          !isAllowedOrigin(req.headers.origin, port) ||
          req.headers["x-csp-judge"] !== "1") {
        sendJson(res, 403, { error: "Forbidden origin or missing X-CSP-Judge header" });
        return;
      }
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on("data", chunk => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          aborted = true;
          sendJson(res, 413, { error: "Request body too large" });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", async () => {
        if (aborted) return;
        let payload;
        try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
        catch { sendJson(res, 400, { error: "Invalid JSON body" }); return; }
        try {
          const result = await judgeCpp(payload, compilerInfo);
          sendJson(res, 200, result);
        } catch (err) {
          sendJson(res, 500, { ok: false, status: "RE", compileOutput: String(err.message || err), results: [] });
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

  return { server, compilerInfo };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let port = 41763, cxx = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && args[i + 1]) port = Number(args[++i]) || 41763;
    else if (args[i] === "--cxx" && args[i + 1]) cxx = args[++i];
  }
  const { server, compilerInfo } = createJudgeServer({ port, cxx });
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

module.exports = { detectCompiler, normalizeOutput, matchesExpected, judgeCpp, createJudgeServer };
