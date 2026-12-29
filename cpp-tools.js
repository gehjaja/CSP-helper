/* =========================================================
   CSP C++14 专属工具：高频模板、常见坑点静态自检、语法高亮
   ========================================================= */
const CPP_TEMPLATES = {
  basic: {
    label: "基础快读框架",
    code:
`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    return 0;
}
`
  },
  getline: {
    label: "整行与分词（T3 模拟常用）",
    code:
`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    if (!(cin >> n)) return 0;
    cin >> ws; // 吃掉行尾换行，避免首行 getline 读空
    string line;
    for (int i = 0; i < n; ++i) {
        getline(cin, line);
        istringstream iss(line);
        string tok;
        while (iss >> tok) {
            // 处理每个词元
        }
    }
    return 0;
}
`
  },
  prefix: {
    label: "一维 / 二维前缀和与差分",
    code:
`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, m;
    cin >> n >> m;
    vector<long long> a(n + 1, 0), pre(n + 1, 0), diff(n + 2, 0);
    for (int i = 1; i <= n; ++i) {
        cin >> a[i];
        pre[i] = pre[i - 1] + a[i];
    }
    // 区间 [l, r] 加 v：diff[l] += v; diff[r + 1] -= v;
    // 区间 [l, r] 查询和：pre[r] - pre[l - 1]
    return 0;
}
`
  },
  bsearch: {
    label: "整数二分答案（防死循环）",
    code:
`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    auto check = [&](long long mid) -> bool {
        // 返回 mid 是否满足条件
        return true;
    };

    long long l = 0, r = 1000000000LL; // 闭区间 [l, r]
    while (l < r) {
        long long mid = l + (r - l) / 2; // 找最小满足条件值
        if (check(mid)) r = mid;
        else l = mid + 1;
    }
    cout << l << '\\n';
    return 0;
}
`
  },
  dsu: {
    label: "并查集 DSU",
    code:
`#include <bits/stdc++.h>
using namespace std;

struct DSU {
    vector<int> fa, sz;
    explicit DSU(int n) : fa(n + 1), sz(n + 1, 1) {
        iota(fa.begin(), fa.end(), 0);
    }
    int find(int x) {
        return fa[x] == x ? x : fa[x] = find(fa[x]);
    }
    bool unite(int a, int b) {
        a = find(a); b = find(b);
        if (a == b) return false;
        if (sz[a] < sz[b]) swap(a, b);
        fa[b] = a;
        sz[a] += sz[b];
        return true;
    }
};

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    return 0;
}
`
  },
  dijkstra: {
    label: "图论 Dijkstra 最短路",
    code:
`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, m, s = 1;
    if (!(cin >> n >> m)) return 0;
    vector<vector<pair<int, int>>> g(n + 1);
    for (int i = 0; i < m; ++i) {
        int u, v, w;
        cin >> u >> v >> w;
        g[u].push_back({v, w});
    }

    const long long INF = (1LL << 60);
    vector<long long> dist(n + 1, INF);
    using Node = pair<long long, int>;
    priority_queue<Node, vector<Node>, greater<Node>> pq;
    dist[s] = 0;
    pq.push({0, s});
    while (!pq.empty()) {
        auto top = pq.top(); pq.pop();
        long long d = top.first;
        int u = top.second;
        if (d > dist[u]) continue;
        for (const auto &e : g[u]) {
            int v = e.first, w = e.second;
            if (dist[v] > d + w) {
                dist[v] = d + w;
                pq.push({dist[v], v});
            }
        }
    }
    return 0;
}
`
  },
  bit: {
    label: "树状数组 BIT（单点加 / 区间和）",
    code:
`#include <bits/stdc++.h>
using namespace std;

struct BIT {
    int n;
    vector<long long> tr;
    explicit BIT(int n) : n(n), tr(n + 1, 0) {}
    void add(int idx, long long delta) {
        for (; idx <= n; idx += idx & -idx) tr[idx] += delta;
    }
    long long sum(int idx) const {
        long long res = 0;
        for (; idx > 0; idx -= idx & -idx) res += tr[idx];
        return res;
    }
    long long rangeSum(int l, int r) const {
        return l > r ? 0 : sum(r) - sum(l - 1);
    }
};

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    return 0;
}
`
  },
  bfs: {
    label: "BFS 网格最短路（四方向搜索）",
    code:
`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, m;
    if (!(cin >> n >> m)) return 0;
    vector<string> grid(n);
    for (int i = 0; i < n; ++i) cin >> grid[i];

    vector<vector<int>> dist(n, vector<int>(m, -1));
    queue<pair<int, int>> q;
    dist[0][0] = 0;
    q.push({0, 0});
    const int dx[4] = {-1, 1, 0, 0};
    const int dy[4] = {0, 0, -1, 1};
    while (!q.empty()) {
        auto cur = q.front(); q.pop();
        int x = cur.first, y = cur.second;
        for (int d = 0; d < 4; ++d) {
            int nx = x + dx[d], ny = y + dy[d];
            if (nx < 0 || nx >= n || ny < 0 || ny >= m) continue;
            if (grid[nx][ny] == '#' || dist[nx][ny] != -1) continue;
            dist[nx][ny] = dist[x][y] + 1;
            q.push({nx, ny});
        }
    }
    cout << dist[n - 1][m - 1] << '\\n';
    return 0;
}
`
  }
};

function cppEscapeHtml(s){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const CPP_KEYWORDS = new Set([
  "alignas","alignof","and","and_eq","asm","auto","bitand","bitor","break","case","catch",
  "class","compl","const","constexpr","const_cast","continue","decltype","default","delete",
  "do","dynamic_cast","else","enum","explicit","export","extern","false","final","for",
  "friend","goto","if","inline","mutable","namespace","new","noexcept","not","not_eq",
  "nullptr","operator","or","or_eq","override","private","protected","public","register",
  "reinterpret_cast","return","sizeof","static","static_assert","static_cast","struct",
  "switch","template","this","thread_local","throw","true","try","typedef","typeid",
  "typename","union","using","virtual","volatile","while","xor","xor_eq"
]);

const CPP_TYPES = new Set([
  "bool","char","char16_t","char32_t","double","float","int","long","short","signed",
  "unsigned","void","wchar_t","size_t","int64_t","uint64_t","int32_t","uint32_t","ll",
  "std","string","vector","array","deque","list","forward_list","set","multiset",
  "unordered_set","map","multimap","unordered_map","stack","queue","priority_queue",
  "pair","tuple","bitset","istringstream","ostringstream","stringstream","ifstream",
  "ofstream","cin","cout","cerr","endl","ios","greater","less"
]);

/* 无损单遍词法高亮：渲染后的 .textContent 与原代码逐字符一致 */
function highlightCpp(code){
  const src = String(code);
  let out = "", i = 0, n = src.length;
  while(i < n){
    const ch = src[i];
    // 行注释
    if(ch === "/" && src[i + 1] === "/"){
      let j = src.indexOf("\n", i);
      if(j === -1) j = n;
      out += '<span class="tok-cmt">' + cppEscapeHtml(src.slice(i, j)) + "</span>";
      i = j;
      continue;
    }
    // 块注释
    if(ch === "/" && src[i + 1] === "*"){
      let j = src.indexOf("*/", i + 2);
      j = j === -1 ? n : j + 2;
      out += '<span class="tok-cmt">' + cppEscapeHtml(src.slice(i, j)) + "</span>";
      i = j;
      continue;
    }
    // 预处理指令（位于行首或仅前导空白）
    if(ch === "#"){
      let k = i - 1;
      while(k >= 0 && (src[k] === " " || src[k] === "\t")) k--;
      if(k < 0 || src[k] === "\n"){
        let j = i + 1;
        while(j < n && src[j] !== "\n"){
          if(src[j] === "\\" && src[j + 1] === "\n") j += 2;
          else j++;
        }
        out += '<span class="tok-pre">' + cppEscapeHtml(src.slice(i, j)) + "</span>";
        i = j;
        continue;
      }
    }
    // 字符串或字符字面量
    if(ch === '"' || ch === "'"){
      let j = i + 1;
      while(j < n){
        if(src[j] === "\\" && j + 1 < n){ j += 2; continue; }
        if(src[j] === ch){ j++; break; }
        if(src[j] === "\n") break;
        j++;
      }
      out += '<span class="tok-str">' + cppEscapeHtml(src.slice(i, j)) + "</span>";
      i = j;
      continue;
    }
    // 数字字面量
    if(ch >= "0" && ch <= "9"){
      let j = i + 1;
      while(j < n && /[0-9a-fA-FxXuUlLeE._']/.test(src[j])){
        if((src[j] === "e" || src[j] === "E") && (src[j + 1] === "+" || src[j + 1] === "-")) j += 2;
        else j++;
      }
      out += '<span class="tok-num">' + cppEscapeHtml(src.slice(i, j)) + "</span>";
      i = j;
      continue;
    }
    // 标识符 / 关键字 / 常用类型与 STL
    if((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_"){
      let j = i + 1;
      while(j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const word = src.slice(i, j);
      if(CPP_KEYWORDS.has(word)) out += '<span class="tok-kw">' + word + "</span>";
      else if(CPP_TYPES.has(word)) out += '<span class="tok-type">' + word + "</span>";
      else out += word;
      i = j;
      continue;
    }
    out += cppEscapeHtml(ch);
    i++;
  }
  return out;
}

function stripCppCommentsAndStrings(code){
  return String(code)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
}

function evalSimpleDim(rawExpr){
  const expr = String(rawExpr || "").replace(/[_\s']/g, "");
  if(!expr) return NaN;
  if(/^\d+(?:e[+-]?\d+)?$/i.test(expr)) return Number(expr);
  const addMatch = expr.match(/^(\d+(?:e[+-]?\d+)?)\+(\d+)$/i);
  if(addMatch) return Number(addMatch[1]) + Number(addMatch[2]);
  return NaN;
}

function findLargeLocalArray(clean){
  const stack = [];
  let fnBuf = "";
  for(let i = 0; i < clean.length; i++){
    const ch = clean[i];
    if(ch === "{"){
      const parent = stack.length ? stack[stack.length - 1] : "global";
      if(parent === "fn"){
        stack.push("fn");
        fnBuf += "{";
      }else{
        const before = clean.slice(Math.max(0, i - 160), i);
        const header = before.slice(Math.max(before.lastIndexOf(";"), before.lastIndexOf("}"), before.lastIndexOf("{")) + 1).trim();
        if(/^(?:template\s*<[^>]*>\s*)?(?:struct|class|union|namespace|enum)\b/.test(header)){
          stack.push("type");
        }else if(/\)\s*(?:const|noexcept|override|final|\s)*(?::[^{]*)?$/.test(header)){
          stack.push("fn");
          fnBuf += "{";
        }else{
          stack.push(parent);
        }
      }
    }else if(ch === "}"){
      const popped = stack.pop();
      if(popped === "fn") fnBuf += "}";
    }else if(stack.length && stack[stack.length - 1] === "fn"){
      fnBuf += ch;
    }
  }
  const arrRegex = /(?:^|[;{}])\s*(static\s+)?(?:int|long\s+long|double|float|char|bool)\s+[A-Za-z_]\w*((?:\s*\[[^\]\n]+\])+)/g;
  let m;
  while((m = arrRegex.exec(fnBuf)) !== null){
    if(m[1]) continue;
    const dims = Array.from(m[2].matchAll(/\[([^\]\n]+)\]/g)).map(d => evalSimpleDim(d[1]));
    if(!dims.length || dims.some(n => !Number.isFinite(n) || n <= 0)) continue;
    const total = dims.reduce((a, b) => a * b, 1);
    if(total >= 100000){
      return m[2].replace(/\s+/g, "");
    }
  }
  return "";
}

function hasNonStrictSortComparator(clean){
  const re = /\bsort\s*\([\s\S]{0,160}\[[^\]]*\]\s*\(\s*(?:const\s+)?[A-Za-z_][\w:<>,\s]*?&?\s*([A-Za-z_]\w*)\s*,\s*(?:const\s+)?[A-Za-z_][\w:<>,\s]*?&?\s*([A-Za-z_]\w*)\s*\)\s*(?:->\s*bool\s*)?\{([^{}]{0,260})\}/g;
  let m;
  while((m = re.exec(clean)) !== null){
    const p1 = m[1], p2 = m[2], body = m[3];
    const retRe = /\breturn\s+([^;?:]+);/g;
    let rm;
    while((rm = retRe.exec(body)) !== null){
      const expr = rm[1];
      if(/(?:<=|>=)/.test(expr) && new RegExp("\\b" + p1 + "\\b").test(expr) && new RegExp("\\b" + p2 + "\\b").test(expr)){
        return true;
      }
    }
  }
  return false;
}

function lintCppCode(code, q){
  const raw = String(code || "");
  if(!raw.trim()){
    return {
      ok: false,
      items: [{level: "tip", title: "草稿为空", detail: "先编写 C++ 代码或点击上方「插入」填入常用模板。"}]
    };
  }
  const clean = stripCppCommentsAndStrings(raw);
  const items = [];

  if(!/^\s*#\s*include\b/m.test(raw)){
    items.push({level: "warn", title: "缺少 #include 头文件", detail: "CSP 评测常用 #include <bits/stdc++.h> 或按需引入 <iostream>、<vector> 等。"});
  }
  if(!/\bint\s+main\s*\(/.test(clean)){
    items.push({level: "warn", title: "未检测到 int main()", detail: "标准 C++ 入口函数需要写成 int main()。"});
  }

  const usesIostream = /\b(?:cin|cout)\b/.test(clean);
  const closedSync = /sync_with_stdio\s*\(\s*(?:false|0)\s*\)/.test(clean);
  if(usesIostream && !closedSync){
    items.push({level: "tip", title: "cin / cout 未关闭流同步", detail: "数据量 ≥ 10^5 时建议加上 ios::sync_with_stdio(false); cin.tie(nullptr); 防止 TLE。"});
  }
  if(closedSync && /\b(?:scanf|printf|getchar|putchar|puts|fgets)\s*\(/.test(clean)){
    items.push({level: "warn", title: "关闭流同步后混用 cin/cout 与 scanf/printf", detail: "ios::sync_with_stdio(false) 后不可与 C 风格 I/O 混用，否则会出现输出乱序或丢数据；请统一用 cin/cout 或统一用 scanf/printf。"});
  }
  if(/\bendl\b/.test(clean)){
    items.push({level: "warn", title: "检测到 endl 刷新输出缓冲", detail: "循环中使用 endl 会频繁刷新缓冲区导致 TLE，建议改为 '\\n'。"});
  }

  // 检查 C++17 专属语法（CCF CSP 官方为 C++14）
  if(/\bauto\s*(?:&{1,2}\s*)?\[[^\]\n]+\]/.test(clean)){
    items.push({level: "warn", title: "检测到 C++17 结构化绑定 auto [...]", detail: "CCF CSP 评测标准为 C++14，不支持 auto [a, b] 写法；请改用 pair.first / pair.second 或 std::tie(a, b)。"});
  }
  if(/\bstd::(?:gcd|lcm)\s*\(/.test(clean)){
    items.push({level: "warn", title: "std::gcd / std::lcm 属于 C++17", detail: "C++14 中不存在 std::gcd / std::lcm；在 GCC C++14 下可使用 __gcd(a, b) 或手写辗转相除函数。"});
  }

  // 检查函数内局部大数组（支持一维与二维，覆盖 main 及辅助函数；跳过全局、结构体与 static 数组）
  const bigArr = findLargeLocalArray(clean);
  if(bigArr){
    items.push({level: "warn", title: "函数内开了较大局部数组 " + bigArr, detail: "局部数组分配在栈上容易爆栈（RE），建议移到全局作用域或改用 std::vector。"});
  }

  // 检查 64 位整数风险
  const probText = q ? [q.desc, q.input, q.output, q.limit, q.hint].join(" ") : "";
  const needs64 = /(?:10\^9|10⁹|10\^1[0-8]|1e9|1e1[0-8]|64\s*位|long\s+long|2\^31)/i.test(probText);
  const bodyNoMain = clean.replace(/\bint\s+main\b/g, "");
  if(needs64 && /\bint\b/.test(bodyNoMain) && !/\b(?:long\s+long|int64_t|uint64_t|ll)\b/.test(bodyNoMain)){
    items.push({level: "warn", title: "注意 32 位 int 溢出风险", detail: "本题数据范围较大（涉及 10^9 或 64 位整数），累加/乘法建议使用 long long（如 1LL * a * b）。"});
  }

  // 检查 memset 误用（非 0 / -1 / 0x3f 等按字节初始化）
  const memsetMatch = clean.match(/\bmemset\s*\([^,]+,\s*([^,]+),/);
  if(memsetMatch){
    const val = memsetMatch[1].trim();
    if(!/^(?:0|-1|false|true|0x[0-9a-f]+)$/i.test(val)){
      items.push({level: "warn", title: "memset(" + val + ") 按字节赋值易踩坑", detail: "memset 会把每个字节都填成该值，赋值为 1 不会得到整数 1；建议用 fill() 或 vector 构造函数。"});
    }
  }

  // 混用 cin >> 和 getline
  if(/\bcin\s*>>/.test(clean) && /\bgetline\s*\(/.test(clean) && !/\b(?:ws|ignore)\b/.test(clean)){
    items.push({level: "warn", title: "混用 cin >> 与 getline 未清理换行", detail: "cin >> 不会吞掉行尾 '\\n'，后续首次 getline 可能读到空串，建议加 cin >> ws 或 cin.ignore()。"});
  }

  // sort 自定义比较器非严格弱序（<= / >= 会导致越界崩溃）
  if(hasNonStrictSortComparator(clean)){
    items.push({level: "warn", title: "std::sort 比较器疑似使用了 <= 或 >=", detail: "C++ std::sort 要求严格弱序（相等元素必须返回 false），使用 <= 或 >= 在相等元素较多时会引发 RE。请改为 < 或 >。"});
  }

  // pow() 浮点精度坑
  if(/\bpow\s*\(/.test(clean)){
    items.push({level: "tip", title: "使用了浮点函数 pow()", detail: "整数幂运算用 pow() 可能出现浮点精度误差，建议改用循环或快速幂。"});
  }

  // 无符号 size() - 1 下溢坑
  if(/\.(?:size|length)\s*\(\s*\)\s*-\s*1\b/.test(clean) && !/(?:\(\s*(?:int|long\s+long)\s*\)|static_cast\s*<)/.test(clean)){
    items.push({level: "tip", title: "注意 .size() - 1 无符号下溢", detail: "容器为空时 size() 为无符号 0，减 1 会回绕成极大正数；建议写作 (int)v.size() - 1。"});
  }

  // scanf 数值占位符漏写 &
  const scanfRegex = /\bscanf\s*\(\s*"([^"]*)"\s*,([^)]+)\)/g;
  let sm;
  while((sm = scanfRegex.exec(raw)) !== null){
    if(/%(?:ll|l)?[diuoxfeg]/i.test(sm[1]) && !sm[2].includes("&")){
      items.push({level: "warn", title: "scanf 参数疑似缺少取地址符 &", detail: "读取 int / long long / double 变量时需要传入 &x。"});
      break;
    }
  }

  if(!items.length){
    return {
      ok: true,
      items: [{level: "ok", title: "未发现常见 C++ 失分坑点", detail: "基础结构与高频细节检查通过，可一键复制代码到曙梦 OJ 或洛谷提交评测。"}]
    };
  }
  return {ok: false, items};
}

function openStlDialog(){
  const dialog = document.getElementById("stlDialog");
  if(!dialog) return;
  if(!dialog.dataset.highlighted){
    dialog.querySelectorAll(".stl-card pre").forEach(pre => {
      pre.innerHTML = highlightCpp(pre.textContent);
    });
    dialog.dataset.highlighted = "1";
  }
  if(typeof dialog.showModal === "function"){
    if(!dialog.open) dialog.showModal();
  }else{
    dialog.setAttribute("open", "");
  }
}

const VALID_JUDGE_COMPARES = new Set(["auto", "tokens", "text", "abs1e-4", "abs0.1"]);

function judgeComparison(q){
  // Numeric IDs belong to the built-in bank. Imported questions use up_* IDs.
  if(q && typeof q.id === "number"){
    if(q.id === 46) return "text";
    if(q.id === 26) return "abs1e-4";
    if(q.id === 28 || q.id === 32) return "abs0.1";
    return "tokens";
  }
  if(q && typeof q.compare === "string" && VALID_JUDGE_COMPARES.has(q.compare)) return q.compare;
  return "auto";
}

let localJudgeProbePromise = null;

function probeLocalJudge(force){
  if(!force && localJudgeProbePromise) return localJudgeProbePromise;
  if(typeof fetch !== "function" || typeof location === "undefined" ||
     location.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(location.hostname)){
    localJudgeProbePromise = Promise.resolve({available: false, staticMode: true, version: "", bundled: false, hint: ""});
    return localJudgeProbePromise;
  }
  const reqPromise = (async () => {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
    try{
      const res = await fetch("/api/judge/status" + (force ? "?refresh=1" : ""), {
        method: "GET",
        cache: "no-store",
        signal: ctrl ? ctrl.signal : undefined
      });
      if(!res.ok) return {available: false, staticMode: true, version: "", bundled: false, hint: ""};
      const ct = res.headers.get("content-type") || "";
      if(!ct.includes("application/json")) return {available: false, staticMode: true, version: "", bundled: false, hint: ""};
      const data = await res.json();
      const result = {
        available: Boolean(data && data.available),
        staticMode: false,
        bundled: Boolean(data && data.bundled),
        version: String((data && data.version) || ""),
        mode: String((data && data.mode) || ""),
        hint: String((data && data.hint) || "")
      };
      if(!result.available && localJudgeProbePromise === reqPromise) localJudgeProbePromise = null;
      return result;
    }catch{
      if(localJudgeProbePromise === reqPromise) localJudgeProbePromise = null;
      return {available: false, staticMode: true, version: "", bundled: false, hint: ""};
    }finally{
      if(timer) clearTimeout(timer);
    }
  })();
  localJudgeProbePromise = reqPromise;
  return reqPromise;
}

async function runLocalJudge(code, cases, timeoutMs, compare = "auto"){
  const body = JSON.stringify({code: String(code || ""), cases, timeoutMs: timeoutMs || 2000, compare});
  const tooLarge = "代码和测试数据合计超过 256 KB，请缩短代码或选择单组样例调试。";
  if(new TextEncoder().encode(body).length > 256 * 1024) throw new Error(tooLarge);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  try{
    const res = await fetch("/api/judge/run", {
      method: "POST", cache: "no-store", signal: ctrl.signal,
      headers: {"Content-Type": "application/json", "X-CSP-Judge": "1"},
      body
    });
    if(res.status === 413) throw new Error(tooLarge);
    if(!res.ok) throw new Error("本地评测服务返回 HTTP " + res.status + "，请重新打开本地助手后再试。");
    const data = await res.json();
    if(!data || typeof data.status !== "string" || !Array.isArray(data.results))
      throw new Error("本地评测服务返回的结果不完整，请重新运行。");
    if(data.status === "AC" || data.status === "OK"){
      const success = cases.every(c => typeof c.out === "string") ? "AC" : "OK";
      if(data.status !== success || data.total !== cases.length || data.passed !== cases.length ||
         data.results.length !== cases.length || data.results.some((r,i) => r.index !== i || r.status !== success))
        throw new Error("收到的结果没有覆盖全部测试，请更新本地评测服务后重试。");
    }
    return data;
  }catch(err){
    if(ctrl.signal.aborted) throw new Error("本地评测服务响应超时，请稍后重试。");
    if(err instanceof TypeError || err instanceof SyntaxError)
      throw new Error("无法连接本地评测服务，请确认本地助手仍在运行。");
    throw err;
  }finally{
    clearTimeout(timer);
  }
}

const JUDGE_BADGE_LABELS = {
  AC: "AC · 样例全部通过",
  WA: "WA · 输出不匹配",
  CE: "CE · 编译错误",
  RE: "RE · 运行错误",
  TLE: "TLE · 运行超时",
  OLE: "OLE · 输出超过 64 KB",
  SKIP: "已跳过",
  OK: "运行完成",
  INPUT_ERROR: "请检查代码和输入",
  SYSTEM_ERROR: "本地评测未完成",
  NO_COMPILER: "未检测到 g++"
};

function judgeTone(status){
  if(status === "AC" || status === "OK") return "ok";
  return ["WA","TLE","OLE","SKIP","INPUT_ERROR"].includes(status) ? "warn" : "bad";
}

const POSIX_SIGNAL_HINTS = {
  SIGSEGV: "段错误 / 非法内存访问（常见原因：数组越界、空指针解引用或递归爆栈）",
  SIGFPE: "算术异常（常见原因：整数除以 0 或取模 0）",
  SIGABRT: "程序异常中止（常见原因：assert 失败或未捕获 STL 异常）",
  SIGBUS: "总线错误 / 非法内存访问",
  SIGKILL: "进程被系统强制终止（常见原因：内存超限 OOM）",
  SIGILL: "非法指令"
};

const WIN_STATUS_HINTS = {
  0xC00000FD: "栈溢出（常见原因：递归过深或函数内局部数组过大）",
  0xC0000005: "访问越界 / 空指针解引用（ACCESS_VIOLATION）",
  0xC0000094: "整数除以 0 或取模 0（INT_DIVIDE_BY_ZERO）",
  0xC0000095: "整数算术溢出（如 INT_MIN / -1）",
  0xC0000409: "栈缓冲区溢出或程序异常中止",
  0xC000001D: "非法指令"
};

const EXIT_SIGNAL_MAP = { 134: "SIGABRT", 136: "SIGFPE", 137: "SIGKILL", 139: "SIGSEGV" };

function describeRuntimeError(exitCode, signal){
  const sig = signal ? String(signal).toUpperCase() : "";
  if(sig){
    const hint = POSIX_SIGNAL_HINTS[sig];
    return "信号 " + sig + (hint ? " · " + hint : "");
  }
  const num = Number(exitCode);
  if(exitCode !== null && exitCode !== undefined && exitCode !== "" && Number.isFinite(num)){
    const u32 = num >>> 0;
    if(WIN_STATUS_HINTS[u32]){
      const hex = "0x" + u32.toString(16).toUpperCase().padStart(8, "0");
      return "退出码 " + hex + " · " + WIN_STATUS_HINTS[u32];
    }
    if(EXIT_SIGNAL_MAP[num]){
      const mapped = EXIT_SIGNAL_MAP[num];
      return "退出码 " + num + "（" + mapped + "）· " + POSIX_SIGNAL_HINTS[mapped];
    }
    return "退出码 " + num;
  }
  return "退出码 未知";
}

function splitDiffLines(text, exactText){
  const norm = String(text || "").replace(/\r\n?/g, "\n").replace(exactText ? /\n$/ : /\n+$/, "");
  return norm === "" ? [] : norm.split("\n");
}

function renderDiffPreHtml(lines, diffSet, firstDiff, missingLabel){
  const rows = [];
  const total = Math.max(lines.length, firstDiff >= 0 ? firstDiff + 1 : 0);
  for(let i = 0; i < total; i++){
    const hasLine = i < lines.length;
    if(!hasLine && i !== firstDiff) continue;
    const isDiff = diffSet.has(i);
    const isFirst = i === firstDiff;
    const cls = "judge-line" +
      (isDiff ? " judge-line-diff" : "") +
      (isFirst ? " judge-line-first" : "") +
      (!hasLine ? " judge-line-missing" : "");
    const lnLabel = (isDiff ? "!" : "") + (i + 1);
    const content = hasLine
      ? (lines[i] !== "" ? cppEscapeHtml(lines[i]) : " ")
      : cppEscapeHtml(missingLabel);
    rows.push('<span class="' + cls + '"><span class="judge-ln" aria-hidden="true">' + lnLabel + '</span><span class="judge-lc">' + content + '</span></span>');
  }
  return '<pre class="judge-pre judge-pre-diff">' + rows.join("") + '</pre>';
}

function buildWaDiffBlocks(expected, actual, compare){
  const exactText = compare === "text";
  const expLines = splitDiffLines(expected, exactText);
  const actRaw = String(actual || "");
  if(actRaw === ""){
    return {
      firstDiff: 0,
      expectedHtml: expLines.length && expLines.length <= 200
        ? renderDiffPreHtml(expLines, new Set([0]), 0, "")
        : '<pre class="judge-pre">' + cppEscapeHtml(expected || "（无输出）") + '</pre>',
      actualHtml: '<pre class="judge-pre">（无输出）</pre>'
    };
  }
  const actLines = splitDiffLines(actRaw, exactText);
  const maxLines = Math.max(expLines.length, actLines.length);
  const diffSet = new Set();
  let firstDiff = -1;
  for(let i = 0; i < maxLines; i++){
    const rawE = i < expLines.length ? expLines[i] : null;
    const rawA = i < actLines.length ? actLines[i] : null;
    const cmpE = rawE === null ? null : (exactText ? rawE : rawE.replace(/[ \t]+$/, ""));
    const cmpA = rawA === null ? null : (exactText ? rawA : rawA.replace(/[ \t]+$/, ""));
    if(cmpE !== cmpA){
      diffSet.add(i);
      if(firstDiff === -1) firstDiff = i;
    }
  }
  if(maxLines > 200 || firstDiff === -1){
    return {
      firstDiff,
      expectedHtml: '<pre class="judge-pre">' + cppEscapeHtml(expected || "（无输出）") + '</pre>',
      actualHtml: '<pre class="judge-pre">' + cppEscapeHtml(actRaw) + '</pre>'
    };
  }
  return {
    firstDiff,
    expectedHtml: renderDiffPreHtml(expLines, diffSet, firstDiff, "（此处无期望行）"),
    actualHtml: renderDiffPreHtml(actLines, diffSet, firstDiff, "（缺少此行）")
  };
}

function judgeCopyButtonHtml(payloadIdx, label, srContext){
  return '<span class="copy">' +
    '<button type="button" class="copy-button judge-mini-copy" data-copy-payload="' + payloadIdx + '">' +
      '<svg class="copy-ico copy-ico-default" aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/></svg>' +
      '<svg class="copy-ico copy-ico-done" aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 6.5 12 13 4.5"/></svg>' +
      '<span>' + cppEscapeHtml(label) + (srContext ? '<span class="visually-hidden">' + cppEscapeHtml(srContext) + '</span>' : '') + '</span>' +
    '</button>' +
    '<span class="copy-tip" role="status"></span>' +
  '</span>';
}

async function copyJudgePayload(button, text){
  if(!text){
    if(typeof toast === "function") toast("没有可复制的内容");
    return;
  }
  let ok = false;
  try{
    if(typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText){
      await navigator.clipboard.writeText(text);
      ok = true;
    }else if(typeof legacyCopy === "function"){
      ok = legacyCopy(text);
    }
  }catch{
    try{
      if(typeof legacyCopy === "function") ok = legacyCopy(text);
    }catch{}
  }
  if(typeof reportCopy === "function"){
    reportCopy(button, ok);
  }else if(typeof toast === "function"){
    toast(ok ? "已复制内容" : "复制失败");
  }
}

function judgeDifference(row, compare){
  if(!Number.isInteger(row.difference) || row.difference < 1) return "";
  const byLine = compare === "text";
  const preview = output => {
    const parts = byLine ? output.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n") : output.match(/\S+/g) || [];
    const value = parts[row.difference - 1];
    if(value === undefined) return "（缺失）";
    if(value === "") return "（空行）";
    const visible = byLine ? value.replace(/ /g, "·").replace(/\t/g, "⇥") : value;
    return "「" + (visible.length > 50 ? visible.slice(0, 48) + "…" : visible) + "」";
  };
  const hint = "第 " + row.difference + (byLine ? " 行" : " 项") +
    "不同，期望" + preview(row.expected) + "，实际" + preview(row.stdout) +
    (byLine ? "（· 表示空格，⇥ 表示制表符）" : "");
  return '<div class="judge-difference">' + cppEscapeHtml(hint) + '</div>';
}

function extractCompileDiagnostics(output){
  if(!output) return [];
  const diags = [];
  const seen = new Set();
  const re = /^main\.cpp:(\d+)(?::(\d+))?:\s*(?:fatal\s+)?(error|warning)\b/gm;
  let m;
  while((m = re.exec(output)) !== null){
    const line = Number(m[1]);
    const col = m[2] ? Number(m[2]) : 0;
    const kind = m[3];
    if(!line || seen.has(line)) continue;
    seen.add(line);
    diags.push({ line, col, kind });
  }
  if(!diags.length){
    const fallback = output.match(/^main\.cpp:(\d+)(?::(\d+))?:/m);
    if(fallback) diags.push({ line: Number(fallback[1]), col: fallback[2] ? Number(fallback[2]) : 0, kind: "error" });
  }
  diags.sort((a, b) => (a.kind === "error" ? 0 : 1) - (b.kind === "error" ? 0 : 1));
  return diags.slice(0, 5);
}

function renderJudgeReport(data, isCustom, compare){
  const payloads = [];
  const addPayload = text => {
    const idx = payloads.length;
    payloads.push(String(text || ""));
    return idx;
  };
  const st = data.status || "SYSTEM_ERROR";
  const title = isCustom && st === "AC" ? "AC · 自定义输出符合预期" : (JUDGE_BADGE_LABELS[st] || st);
  const timeoutSec = (Number(data.timeoutMs) || 2000) / 1000;
  const metaParts = [];
  if(!isCustom && data.results?.length) metaParts.push("样例通过 " + data.passed + " / " + data.total);
  if(data.cached) metaParts.push("已复用编译缓存");
  else if(data.compileMs > 0) metaParts.push("编译 " + data.compileMs + " ms");
  if(data.results?.length) metaParts.push("最大耗时 " + data.maxTimeMs + " ms");
  const block = (label, content, copyLabel, copyContext) => {
    const hasContent = Boolean(content);
    const copyBtn = (copyLabel && hasContent)
      ? judgeCopyButtonHtml(addPayload(content), copyLabel, copyContext)
      : "";
    return '<div class="judge-io-block"><div class="judge-io-head"><span>' + cppEscapeHtml(label) + '</span>' + copyBtn + '</div>' +
      '<pre class="judge-pre">' + cppEscapeHtml(content || "（无输出）") + '</pre></div>';
  };
  let html = '<div class="judge-head">' +
    '<span class="judge-badge judge-' + judgeTone(st) + '">' + cppEscapeHtml(title) + '</span>' +
    (metaParts.length ? '<span class="judge-meta">' + cppEscapeHtml(metaParts.join(" · ")) + '</span>' : '') +
    '</div>';
  if(data.compileOutput){
    if(["INPUT_ERROR", "SYSTEM_ERROR", "NO_COMPILER"].includes(st)){
      return { html: html + '<div class="judge-message">' + cppEscapeHtml(data.compileOutput) + '</div>', payloads };
    }
    const diags = extractCompileDiagnostics(data.compileOutput);
    if(diags.length){
      html += '<div class="judge-diag-bar">' + diags.map((d, idx) => {
        let btnText;
        if(st === "CE" && idx === 0) btnText = "定位到第 " + d.line + " 行";
        else if(st !== "CE" && idx === 0) btnText = "定位警告第 " + d.line + " 行";
        else btnText = "第 " + d.line + " 行（" + (d.kind === "error" ? "错误" : "警告") + "）";
        return '<button type="button" class="btn-tool judge-action" data-jump-line="' + d.line + '">' + btnText + '</button>';
      }).join("") + '</div>';
    }
    const diagLabel = st === "CE" ? "编译器输出" : "编译器警告（-Wall -Wextra）";
    html += block(diagLabel, data.compileOutput, "复制信息", "（" + diagLabel + "）");
  }
  if(!data.results?.length) return { html, payloads };
  html += '<div class="judge-cases">' + data.results.map(r => {
    const index = Number(r.index) || 0;
    const name = isCustom ? "自定义输入" : ("样例 " + (index + 1));
    let detail = "";
    if(r.status === "WA"){
      const diff = buildWaDiffBlocks(r.expected || "", r.stdout || "", compare);
      const copyBtn = r.stdout ? judgeCopyButtonHtml(addPayload(r.stdout), "复制输出", "（" + name + "实际输出）") : "";
      detail += judgeDifference(r, compare) + '<div class="judge-diff-grid">' +
        '<div class="judge-io-block"><div class="judge-io-head"><span>期望输出</span></div>' + diff.expectedHtml + '</div>' +
        '<div class="judge-io-block"><div class="judge-io-head"><span>实际输出</span>' + copyBtn + '</div>' + diff.actualHtml + '</div>' +
      '</div>';
    }else{
      if(r.status === "TLE") detail += '<div class="judge-message">超过 ' + timeoutSec + ' 秒时间限制，进程已终止。</div>';
      if(r.status === "RE") detail += '<div class="judge-message">' + cppEscapeHtml(describeRuntimeError(r.exitCode, r.signal)) + '</div>';
      if(isCustom || r.status === "OLE") detail += block("程序输出（stdout）", r.stdout, "复制输出", "（" + name + "程序输出）");
    }
    if(r.stderr) detail += block(r.status === "SKIP" ? "跳过原因" : "标准错误（stderr / cerr）", r.stderr);
    if(!isCustom && r.status !== "AC"){
      detail += '<button type="button" class="btn-tool judge-action" data-debug-sample="' + index +
        '">用样例 ' + (index + 1) + ' 调试</button>';
    }
    return '<div class="judge-case"><div class="judge-case-top"><strong>' + name + '</strong>' +
      '<span class="judge-case-right"><span class="judge-pill judge-' + judgeTone(r.status) + '">' + cppEscapeHtml(r.status) + '</span>' +
      '<span class="judge-time">' + cppEscapeHtml(String(r.timeMs)) + ' ms</span></span></div>' + detail + '</div>';
  }).join("") + '</div>';
  return { html, payloads };
}

function renderJudgeReportHtml(data, isCustom, compare){
  return renderJudgeReport(data, isCustom, compare).html;
}

function mountCppTools(q, mount){
  const editor = document.getElementById("studyCode");
  if(!mount || !editor) return;
  const samples = Array.isArray(q.samples) ? q.samples : [];
  const hasSamples = samples.length > 0;
  const compare = judgeComparison(q);
  const epoch = typeof profileEpoch === "number" ? profileEpoch : 0;
  const rule = {
    text: "按行比对，保留空格", tokens: "逐项比对，忽略分隔空白",
    "abs1e-4": "绝对误差 ≤ 0.0001", "abs0.1": "绝对误差 ≤ 0.1",
    auto: "逐项比对，小数允许误差"
  }[compare];
  mount.innerHTML =
    '<div class="runner-bar">' +
      '<button type="button" class="btn-tool primary" data-run-cpp aria-keyshortcuts="Control+Enter Meta+Enter" hidden>▶ 本地编译测样例</button>' +
      '<button type="button" class="btn-tool primary" data-lint-cpp>C++ 常见坑点自检</button>' +
      '<button type="button" class="btn-tool" data-copy-oj>复制代码并去 OJ ↗</button>' +
      '<button type="button" class="btn-tool" data-open-stl>C++ / STL 速查</button>' +
    '</div>' +
    '<div class="judge-status-bar" data-judge-status></div>' +
    '<div class="cpp-judge-report" aria-live="polite" hidden></div>' +
    '<details class="custom-judge" data-custom-judge hidden>' +
      '<summary>本地自定义输入调试（C++14 g++）</summary>' +
      '<div class="custom-judge-body">' +
        (hasSamples ? '<div class="runner-bar"><select id="judgeSample" aria-label="载入样例到调试区">' +
          '<option value="">载入样例到调试区</option>' + samples.map((_, i) =>
          '<option value="' + i + '">样例 ' + (i + 1) + '</option>').join("") + '</select></div>' : '') +
        '<div class="judge-diff-grid">' +
          '<label>标准输入（stdin）<textarea id="customJudgeInput" rows="3" spellcheck="false" placeholder="输入测试数据"></textarea></label>' +
          '<label>期望输出（可选）<textarea id="customJudgeExpected" rows="3" spellcheck="false" placeholder="留空只看运行结果"></textarea></label>' +
        '</div>' +
        '<div class="judge-meta">' + rule + '。调试数据仅保留在本页。<span class="kbd-hint">按 Ctrl+Enter 快捷运行。</span></div>' +
        '<div class="runner-bar" style="margin:8px 0 0">' +
          '<button type="button" class="btn-tool primary" data-run-custom-cpp aria-keyshortcuts="Control+Enter Meta+Enter">▶ 编译并运行自定义输入</button>' +
        '</div>' +
        '<div class="cpp-judge-report custom-judge-output" aria-live="polite" hidden></div>' +
      '</div>' +
    '</details>' +
    '<div class="cpp-lint-report" aria-live="polite" hidden></div>';

  const runBtn = mount.querySelector("[data-run-cpp]");
  const lintBtn = mount.querySelector("[data-lint-cpp]");
  const ojBtn = mount.querySelector("[data-copy-oj]");
  const stlBtn = mount.querySelector("[data-open-stl]");
  const statusBar = mount.querySelector("[data-judge-status]");
  const judgeReport = mount.querySelector(".cpp-judge-report");
  const customDetails = mount.querySelector("[data-custom-judge]");
  const customInput = mount.querySelector("#customJudgeInput");
  const customExpected = mount.querySelector("#customJudgeExpected");
  const samplePicker = mount.querySelector("#judgeSample");
  const customRunBtn = mount.querySelector("[data-run-custom-cpp]");
  const customReport = mount.querySelector(".custom-judge-output");
  const report = mount.querySelector(".cpp-lint-report");

  const reportPayloads = new WeakMap();
  let busy = false;
  let judgeReady = false;
  function setBusy(flag){
    busy = flag;
    if(runBtn) runBtn.disabled = flag;
    if(customRunBtn) customRunBtn.disabled = flag;
  }

  const current = () => runBtn.isConnected && (typeof profileEpoch === "undefined" || profileEpoch === epoch);
  function showJudgeStatus(info){
    if(!current()) return;
    if(info.available){
      judgeReady = true;
      const label = info.bundled ? "离线内置 g++ 已就绪" : "本机 C++14 编译器已就绪";
      statusBar.innerHTML = '<span><i class="judge-dot ok" aria-hidden="true"></i>' +
        cppEscapeHtml(label + " · " + rule) + '<span class="kbd-hint"> · Ctrl+Enter 快捷评测</span></span>' +
        '<span>仅运行可信代码，程序可访问本机文件。样例通过不计入 OJ 成绩。</span>';
      statusBar.title = info.version;
      if(hasSamples){
        runBtn.hidden = false;
        lintBtn.classList.remove("primary");
      }
      customDetails.hidden = false;
      if(hasSamples && !customInput.value) customInput.value = samples[0].in;
    }else if(!info.staticMode && info.hint){
      judgeReady = false;
      statusBar.innerHTML = '<span><i class="judge-dot warn" aria-hidden="true"></i>' + cppEscapeHtml(info.hint) + '</span>';
    }else{
      judgeReady = false;
      statusBar.innerHTML = '<span><i class="judge-dot muted" aria-hidden="true"></i>网页练习可写代码并前往 OJ。使用 Windows 离线版或在本机运行 <code>npm run oj</code> 可开启本地 C++14 评测。</span>';
    }
    if(!info.available && location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(location.hostname)){
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn-tool";
      retry.textContent = "重新检测";
      retry.onclick = () => {
        retry.disabled = true;
        probeLocalJudge(true).then(showJudgeStatus);
      };
      statusBar.appendChild(retry);
    }
  }
  probeLocalJudge().then(showJudgeStatus);

  function invalidate(target, reason){
    if(target.hidden || target.dataset.stale) return;
    target.dataset.stale = "true";
    target.dataset.state = "stale";
    target.textContent = reason + "已修改，请重新运行。";
  }

  function loadSample(index){
    const sample = samples[index];
    if(!sample) return;
    customDetails.open = true;
    customInput.value = sample.in;
    customExpected.value = sample.out;
    samplePicker.value = "";
    invalidate(customReport, "调试数据");
    customInput.focus();
    customInput.scrollIntoView({block:"center"});
  }
  if(samplePicker) samplePicker.onchange = () => {
    if(samplePicker.value !== "") loadSample(Number(samplePicker.value));
  };
  for(const field of [customInput, customExpected]){
    field.addEventListener("input", () => invalidate(customReport, "调试数据"));
    field.addEventListener("keydown", e => {
      if((e.ctrlKey || e.metaKey) && e.key === "Enter"){
        if(!judgeReady || busy || !current()) return;
        e.preventDefault();
        run(true);
      }
    });
  }
  mount.onclick = event => {
    const button = event.target.closest("[data-jump-line], [data-debug-sample], [data-copy-payload]");
    if(!button || !current()) return;
    if(button.hasAttribute("data-copy-payload")){
      const box = button.closest(".cpp-judge-report");
      const list = box ? reportPayloads.get(box) : null;
      const idx = Number(button.dataset.copyPayload);
      if(Array.isArray(list) && Number.isInteger(idx) && idx >= 0 && idx < list.length){
        copyJudgePayload(button, list[idx]);
      }
      return;
    }
    if(button.hasAttribute("data-debug-sample")){
      loadSample(Number(button.dataset.debugSample));
      return;
    }
    const line = Number(button.dataset.jumpLine);
    const lines = editor.value.split("\n");
    if(line < 1 || line > lines.length) return;
    const start = line === 1 ? 0 : lines.slice(0, line - 1).join("\n").length + 1;
    editor.focus();
    editor.setSelectionRange(start, start + lines[line - 1].length);
    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight);
    editor.scrollTop = Math.max(0, (line - 1) * lineHeight - editor.clientHeight / 3);
    editor.scrollIntoView({block:"center"});
    editor.dispatchEvent(new Event("csp-cursor"));
  };

  async function run(isCustom){
    if(busy || !current()) return;
    const button = isCustom ? customRunBtn : runBtn;
    const target = isCustom ? customReport : judgeReport;
    const code = editor.value;
    const show = data => {
      target.dataset.state = judgeTone(data.status);
      const rendered = renderJudgeReport(data, isCustom, compare);
      reportPayloads.set(target, rendered.payloads);
      target.innerHTML = rendered.html;
    };
    target.hidden = false;
    delete target.dataset.stale;
    if(target.getBoundingClientRect().top > innerHeight - 180) target.scrollIntoView({block:"start"});
    if(!code.trim()){
      show({status: "INPUT_ERROR", compileOutput: "请先编写 C++14 代码或插入模板。"});
      return;
    }
    if(!isCustom && samples.length > 20){
      show({status: "INPUT_ERROR", compileOutput: "本题有 " + samples.length + " 组样例，一次最多评测 20 组。可在下方选择单组调试。"});
      customDetails.open = true;
      return;
    }
    const single = {in: customInput.value};
    if(customExpected.value !== "") single.out = customExpected.value;
    const cases = isCustom ? [single] : samples.map(s => ({in: s.in, out: s.out}));
    const originalLabel = button.textContent;
    setBusy(true);
    button.textContent = "编译运行中…";
    target.dataset.state = "running";
    target.textContent = isCustom ? "正在编译并运行自定义输入…" : "正在编译并运行 " + cases.length + " 组公开样例…";
    try{
      const data = await runLocalJudge(code, cases, 2000, compare);
      if(current() && !target.dataset.stale) show(data);
    }catch(err){
      if(current() && !target.dataset.stale) show({status: "SYSTEM_ERROR", compileOutput: err.message || String(err)});
    }finally{
      setBusy(false);
      button.textContent = originalLabel;
    }
  }
  runBtn.onclick = () => run(false);
  customRunBtn.onclick = () => run(true);

  editor.addEventListener("keydown", e => {
    if((e.ctrlKey || e.metaKey) && e.key === "Enter"){
      if(!judgeReady || busy || !current()) return;
      e.preventDefault();
      if(hasSamples && !runBtn.hidden){
        run(false);
      }else if(!customDetails.hidden){
        customDetails.open = true;
        run(true);
      }
    }
  });

  lintBtn.onclick = () => {
    const res = lintCppCode(editor.value, q);
    report.hidden = false;
    delete report.dataset.stale;
    report.dataset.state = res.ok ? "ok" : (res.items.some(x => x.level === "warn") ? "warn" : "tip");
    report.innerHTML = res.items.map(item =>
      '<div class="lint-item lint-' + item.level + '">' +
        '<strong>' + cppEscapeHtml(item.title) + '</strong>' +
        '<span>' + cppEscapeHtml(item.detail) + '</span>' +
      '</div>'
    ).join("");
  };

  ojBtn.onclick = async () => {
    const code = editor.value.trim();
    const url = typeof problemRef === "function" ? problemRef(q) : "";
    let copied = false;
    if(code){
      try{
        if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(editor.value); copied = true; }
        else if(typeof legacyCopy === "function"){ copied = legacyCopy(editor.value); }
      }catch{
        try{ if(typeof legacyCopy === "function") copied = legacyCopy(editor.value); }catch{}
      }
    }
    if(url){
      if(typeof toast === "function") toast(copied ? "C++ 代码已复制，正在打开评测页" : "正在打开评测页");
      window.open(url, "_blank", "noopener,noreferrer");
    }else if(typeof toast === "function"){
      toast(copied ? "C++ 代码已复制（该自定义题未填 OJ 链接）" : "该自定义题未填写外部 OJ 链接，可在「自定义题库」编辑补充");
    }
  };

  stlBtn.onclick = openStlDialog;
  editor.addEventListener("input", () => {
    if(!report.hidden) report.dataset.stale = "true";
    invalidate(judgeReport, "代码");
    invalidate(customReport, "代码");
  });
}
