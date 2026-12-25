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
  if(usesIostream && !/sync_with_stdio\s*\(\s*(?:false|0)\s*\)/.test(clean)){
    items.push({level: "tip", title: "cin / cout 未关闭流同步", detail: "数据量 ≥ 10^5 时建议加上 ios::sync_with_stdio(false); cin.tie(nullptr); 防止 TLE。"});
  }
  if(/\bendl\b/.test(clean)){
    items.push({level: "warn", title: "检测到 endl 刷新输出缓冲", detail: "循环中使用 endl 会频繁刷新缓冲区导致 TLE，建议改为 '\\n'。"});
  }

  // 检查函数内局部大数组（可能导致栈溢出 RE；跳过 static 静态存储数组）
  const mainPos = clean.search(/\bint\s+main\s*\(/);
  if(mainPos !== -1){
    const body = clean.slice(mainPos);
    const arrRegex = /(?:^|[;{}])\s*(static\s+)?(?:int|long\s+long|double|float|char|bool)\s+[A-Za-z_]\w*\s*\[([^\]]+)\]/g;
    let m;
    while((m = arrRegex.exec(body)) !== null){
      if(m[1]) continue;
      const expr = m[2].replace(/[_\s']/g, "");
      const num = Number(expr);
      if(Number.isFinite(num) && num >= 100000){
        items.push({level: "warn", title: "函数内开了较大局部数组 [" + m[2].trim() + "]", detail: "局部数组分配在栈上容易爆栈（RE），建议移到全局作用域或改用 std::vector。"});
        break;
      }
    }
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

function mountCppTools(q, mount){
  const editor = document.getElementById("studyCode");
  if(!mount || !editor) return;
  mount.innerHTML =
    '<div class="runner-bar">' +
      '<button type="button" class="btn-tool primary" data-lint-cpp>C++ 常见坑点自检</button>' +
      '<button type="button" class="btn-tool" data-copy-oj>复制代码并去 OJ ↗</button>' +
      '<button type="button" class="btn-tool" data-open-stl>C++ / STL 速查</button>' +
    '</div>' +
    '<div class="cpp-lint-report" aria-live="polite" hidden></div>';
  const lintBtn = mount.querySelector("[data-lint-cpp]");
  const ojBtn = mount.querySelector("[data-copy-oj]");
  const stlBtn = mount.querySelector("[data-open-stl]");
  const report = mount.querySelector(".cpp-lint-report");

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
  });
}
