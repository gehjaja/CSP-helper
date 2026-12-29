/* =========================================================
   自定义题库框架：编程题（C++14）与选择题管理、JSON 题包导入/导出
   ========================================================= */
const CUSTOM_PACK_FORMAT = "csp-helper-pack";
const CUSTOM_PACK_VERSION = 1;

const CUSTOM_PACK_EXAMPLE = {
  format: CUSTOM_PACK_FORMAT,
  version: CUSTOM_PACK_VERSION,
  name: "CSP C++14 自定义示例题包",
  description: "包含 1 道 C++14 编程题和 1 道基础选择题，可直接修改后导入。",
  programs: [
    {
      id: "up_demo_ab",
      title: "区间和快速查询（示例编程题）",
      cat: "模拟",
      slot: 1,
      source: "自定义示例 · 前缀和",
      sourceUrl: "https://www.luogu.com.cn/problem/P1001",
      limit: "1 秒 · 256 MB",
      desc: "给定长度为 n 的整数数组 a[1..n] 和 q 次询问，每次给出区间 [l, r]，输出该区间所有元素的和。",
      input: "第一行两个整数 n, q（1 <= n, q <= 10^5）。第二行 n 个整数 a_i（|a_i| <= 10^9）。接下来 q 行每行两个整数 l, r。",
      output: "共 q 行，每行一个整数表示对应区间和（注意使用 64 位整数）。",
      samples: [
        { in: "5 2\n1 2 3 4 5\n1 3\n2 5", out: "6\n14" }
      ],
      hint: "预处理一维前缀和 pre[i] = pre[i - 1] + a[i]，每次查询 O(1) 输出 pre[r] - pre[l - 1]，使用 long long 防止溢出。",
      code: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    int n, q;\n    if (!(cin >> n >> q)) return 0;\n    vector<long long> pre(n + 1, 0);\n    for (int i = 1; i <= n; ++i) {\n        long long x;\n        cin >> x;\n        pre[i] = pre[i - 1] + x;\n    }\n    while (q--) {\n        int l, r;\n        cin >> l >> r;\n        cout << pre[r] - pre[l - 1] << '\\n';\n    }\n    return 0;\n}"
    }
  ],
  choices: [
    {
      id: "uc_demo_pq",
      cat: "C++基础",
      q: "在 C++14 中，向 std::priority_queue 插入一个元素的最坏时间复杂度是多少？",
      opts: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
      ans: 1,
      exp: "std::priority_queue 默认基于二叉堆（std::vector）实现，push 与 pop 操作的时间复杂度均为 O(log n)，top 为 O(1)。"
    }
  ]
};

const CUSTOM_COMPARE_MODES = ["auto", "tokens", "text", "abs1e-4", "abs0.1"];
const CUSTOM_COMPARE_LABELS = {
  auto: "自动（逐项，小数允许误差）",
  tokens: "逐项精确比对",
  text: "按行精确比对（保留空格）",
  "abs1e-4": "浮点绝对误差 ≤ 0.0001",
  "abs0.1": "浮点绝对误差 ≤ 0.1"
};

const CUSTOM_AI_PROMPT =
`请按以下 JSON 题包格式，为我生成 5 道 CCF CSP 风格的 C++14 练习题（可含编程题 programs 和四选一选择题 choices），只输出合法 JSON：
{
  "format": "csp-helper-pack",
  "version": 1,
  "name": "专题名称",
  "programs": [
    {
      "id": "up_英文短标识",
      "title": "题目标题（必填）",
      "cat": "考点分类（如 模拟/贪心/二分/动态规划/图论/数据结构/数学/字符串/自定义）",
      "slot": 2,
      "source": "来源（如 洛谷 Pxxxx / 自定义练习）",
      "sourceUrl": "https://...（选填，必须为 http/https 链接或留空）",
      "limit": "1 秒 · 256 MB",
      "compare": "auto（选填：auto / tokens / text / abs1e-4 / abs0.1）",
      "desc": "完整题目描述（必填）",
      "input": "输入格式说明",
      "output": "输出格式说明",
      "samples": [{"in": "样例输入", "out": "样例输出"}],
      "hint": "核心思路与复杂度分析",
      "code": "完整可编译的 C++14 参考代码"
    }
  ],
  "choices": [
    {
      "id": "uc_英文短标识",
      "cat": "C++基础",
      "q": "题干（必填）",
      "opts": ["选项A", "选项B", "选项C", "选项D"],
      "ans": 0,
      "exp": "详细解析"
    }
  ]
}`;

function genCustomId(prefix, usedIds){
  let id = "";
  for(let tries = 0; tries < 20; tries++){
    let rand = "";
    if(typeof crypto !== "undefined" && crypto.randomUUID){
      rand = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
    }else{
      rand = Math.random().toString(36).slice(2, 10);
    }
    id = prefix + rand;
    if(!usedIds || !usedIds.has(id)) return id;
  }
  return prefix + Date.now().toString(36);
}

function normalizeCustomId(rawId, prefix, usedIds){
  if(rawId === undefined || rawId === null || String(rawId).trim() === ""){
    const id = genCustomId(prefix, usedIds);
    if(usedIds) usedIds.add(id);
    return id;
  }
  let clean = String(rawId).trim();
  if(!clean.startsWith(prefix)) clean = prefix + clean;
  clean = clean.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
  if(clean === prefix) clean = genCustomId(prefix, usedIds);
  if(usedIds){
    let candidate = clean, n = 2;
    while(usedIds.has(candidate)){ candidate = clean.slice(0, 34) + "_" + (n++); }
    usedIds.add(candidate);
    return candidate;
  }
  return clean;
}

function normalizeHttpUrl(rawUrl, fieldLabel){
  if(rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === "") return "";
  const url = String(rawUrl).trim();
  if(!/^https?:\/\/\S+$/i.test(url)) throw new Error((fieldLabel || "题目链接") + "必须以 http:// 或 https:// 开头");
  if(url.length > 1000) throw new Error((fieldLabel || "题目链接") + "过长");
  return url;
}

function trimField(val, maxLen){
  if(val === undefined || val === null) return "";
  return String(val).trim().slice(0, maxLen || 20000);
}

function normalizeCustomProgram(raw, usedIds){
  if(!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("编程题格式无效");
  const title = trimField(raw.title, 120);
  if(!title) throw new Error("编程题缺少必填字段：title（题目标题）");
  const desc = trimField(raw.desc, 20000);
  if(!desc) throw new Error("编程题「" + title + "」缺少必填字段：desc（题目描述）");

  const id = normalizeCustomId(raw.id, "up_", usedIds);
  const cat = trimField(raw.cat, 24) || "自定义";
  let slot = 0;
  if(raw.slot !== undefined && raw.slot !== null && raw.slot !== ""){
    const s = Number(raw.slot);
    if(!Number.isInteger(s) || s < 0 || s > 5) throw new Error("编程题「" + title + "」的 slot 须为 0~5 的整数");
    slot = s;
  }
  let compare = "auto";
  if(raw.compare !== undefined && raw.compare !== null && String(raw.compare).trim() !== ""){
    const c = String(raw.compare).trim();
    if(!CUSTOM_COMPARE_MODES.includes(c)) throw new Error("编程题「" + title + "」的 compare 须为 auto / tokens / text / abs1e-4 / abs0.1");
    compare = c;
  }
  const source = trimField(raw.source, 80) || "自定义题目";
  const limit = trimField(raw.limit, 80) || "1 秒 · 256 MB";
  const sourceUrl = normalizeHttpUrl(raw.sourceUrl, "编程题「" + title + "」的 sourceUrl");
  const input = trimField(raw.input, 8000);
  const output = trimField(raw.output, 8000);
  const hint = trimField(raw.hint, 8000);
  const code = raw.code === undefined || raw.code === null ? "" : String(raw.code).replace(/\r\n/g, "\n").slice(0, 60000);

  const samples = [];
  if(raw.samples !== undefined){
    if(!Array.isArray(raw.samples)) throw new Error("编程题「" + title + "」的 samples 必须是数组");
    const seenIn = new Set();
    const keepSpaces = compare === "text";
    raw.samples.forEach((s, idx) => {
      if(!s || typeof s !== "object") throw new Error("编程题「" + title + "」第 " + (idx + 1) + " 组样例格式无效");
      const rawIn = String(s.in ?? "").replace(/\r\n?/g, "\n");
      const rawOut = String(s.out ?? "").replace(/\r\n?/g, "\n");
      const sin = keepSpaces ? rawIn.replace(/\n$/, "") : rawIn.trim();
      const sout = keepSpaces ? rawOut.replace(/\n$/, "") : rawOut.trim();
      if(!sin.trim() && !sout.trim()) return; // 跳过全空样例行
      if(!sin.trim() || !sout.trim()) throw new Error("编程题「" + title + "」第 " + (idx + 1) + " 组样例输入和输出都不能为空");
      const dedupKey = keepSpaces ? sin : sin.trim();
      if(seenIn.has(dedupKey)) throw new Error("编程题「" + title + "」存在重复的样例输入");
      seenIn.add(dedupKey);
      samples.push({ in: sin, out: sout });
    });
  }

  return {
    id, custom: true, cat, slot, compare, source, title, limit, sourceUrl,
    desc, input, output, samples, hint, code
  };
}

function normalizeCustomChoice(raw, usedIds){
  if(!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("选择题格式无效");
  const q = trimField(raw.q, 4000);
  if(!q) throw new Error("选择题缺少必填字段：q（题干）");
  if(!Array.isArray(raw.opts) || raw.opts.length !== 4) throw new Error("选择题「" + q.slice(0, 18) + "」必须包含 4 个选项（opts）");
  const opts = raw.opts.map(o => trimField(o, 600));
  if(opts.some(o => !o)) throw new Error("选择题「" + q.slice(0, 18) + "」存在空选项");
  if(new Set(opts).size !== 4) throw new Error("选择题「" + q.slice(0, 18) + "」的 4 个选项不能重复");
  const ans = Number(raw.ans);
  if(!Number.isInteger(ans) || ans < 0 || ans > 3) throw new Error("选择题「" + q.slice(0, 18) + "」的 ans 必须是 0~3 的整数（对应 A~D）");
  const id = normalizeCustomId(raw.id, "uc_", usedIds);
  const cat = trimField(raw.cat, 24) || "自定义选择";
  const exp = trimField(raw.exp, 4000);
  return { id, custom: true, cat, q, opts, ans, exp };
}

function normalizeCustomBankLists(rawPrograms, rawChoices){
  const usedIds = new Set();
  const customBank = [];
  const customChoice = [];
  if(rawPrograms !== undefined){
    if(!Array.isArray(rawPrograms)) throw new Error("自定义编程题列表无效");
    rawPrograms.forEach(item => customBank.push(normalizeCustomProgram(item, usedIds)));
  }
  if(rawChoices !== undefined){
    if(!Array.isArray(rawChoices)) throw new Error("自定义选择题列表无效");
    rawChoices.forEach(item => customChoice.push(normalizeCustomChoice(item, usedIds)));
  }
  return { customBank, customChoice };
}

/* 解析外部导入的 JSON 题包：支持标准题包对象、简化对象、题目数组及单题对象 */
function parseCustomPack(input){
  let data;
  if(typeof input === "string"){
    const text = input.trim();
    if(!text) throw new Error("JSON 内容为空");
    try{ data = JSON.parse(text); }
    catch(e){ throw new Error("JSON 语法错误：" + e.message); }
  }else{
    data = input;
  }
  if(!data || typeof data !== "object") throw new Error("JSON 根节点必须是对象或数组");

  let rawPrograms = [];
  let rawChoices = [];
  let packName = "";

  if(Array.isArray(data)){
    data.forEach(item => {
      if(item && typeof item === "object" && item.opts !== undefined) rawChoices.push(item);
      else rawPrograms.push(item);
    });
  }else if(data.programs !== undefined || data.choices !== undefined || data.bank !== undefined || data.choice !== undefined || data.customBank !== undefined || data.customChoice !== undefined){
    packName = trimField(data.name, 80);
    if(data.programs !== undefined){
      if(!Array.isArray(data.programs)) throw new Error("programs 必须是数组");
      rawPrograms = rawPrograms.concat(data.programs);
    }
    if(data.bank !== undefined){
      if(!Array.isArray(data.bank)) throw new Error("bank 必须是数组");
      rawPrograms = rawPrograms.concat(data.bank);
    }
    if(data.customBank !== undefined){
      if(!Array.isArray(data.customBank)) throw new Error("customBank 必须是数组");
      rawPrograms = rawPrograms.concat(data.customBank);
    }
    if(data.choices !== undefined){
      if(!Array.isArray(data.choices)) throw new Error("choices 必须是数组");
      rawChoices = rawChoices.concat(data.choices);
    }
    if(data.choice !== undefined){
      if(!Array.isArray(data.choice)) throw new Error("choice 必须是数组");
      rawChoices = rawChoices.concat(data.choice);
    }
    if(data.customChoice !== undefined){
      if(!Array.isArray(data.customChoice)) throw new Error("customChoice 必须是数组");
      rawChoices = rawChoices.concat(data.customChoice);
    }
  }else if(data.opts !== undefined){
    rawChoices = [data];
  }else if(data.title !== undefined || data.desc !== undefined){
    rawPrograms = [data];
  }else{
    throw new Error("未识别的题包格式：请包含 programs / choices 数组，或直接传入题目对象");
  }

  const { customBank, customChoice } = normalizeCustomBankLists(rawPrograms, rawChoices);
  if(!customBank.length && !customChoice.length) throw new Error("题包中没有任何可导入的题目");
  return { name: packName, programs: customBank, choices: customChoice };
}

function stripInternalCustomFlag(q){
  const copy = Object.assign({}, q);
  delete copy.custom;
  if(copy.compare === "auto") delete copy.compare;
  return copy;
}

function exportCustomPack(programs, choices, meta){
  return {
    format: CUSTOM_PACK_FORMAT,
    version: CUSTOM_PACK_VERSION,
    exportedAt: new Date().toISOString(),
    name: (meta && meta.name) || "我的 CSP 自定义题包",
    description: (meta && meta.description) || "由 CSP 备考助手（C++14 专精版）导出，可直接导入分享。",
    programs: (programs || []).map(stripInternalCustomFlag),
    choices: (choices || []).map(stripInternalCustomFlag)
  };
}

function purgeDeletedQuestionFromDB(id){
  const sid = String(id);
  const keep = x => String(x) !== sid;
  ["wrong", "mastered", "done", "solved", "favorites"].forEach(key => {
    DB[key] = DB[key].filter(keep);
  });
  delete DB.qstat[sid];
  delete DB.work[sid];
  delete DB.reviewOffers[sid];
  DB.history = DB.history.filter(row => String(row.questionId) !== sid);
  if(DB.reviewQueue && DB.reviewQueue.ids.some(x => String(x) === sid)) DB.reviewQueue = null;
  if(DB.dailyPlan && DB.dailyPlan.ids.some(x => String(x) === sid)) DB.dailyPlan = null;
  if(DB.dailyPlan && Array.isArray(DB.dailyPlan.recent)) DB.dailyPlan.recent = DB.dailyPlan.recent.filter(keep);
  if(DB.progress){
    if(DB.progress.practice && DB.progress.practice.ids.some(x => String(x) === sid)) DB.progress.practice = null;
    if(DB.progress.choice && DB.progress.choice.ids.some(x => String(x) === sid)) DB.progress.choice = null;
  }
  if(DB.normalPractice && DB.normalPractice.ids.some(x => String(x) === sid)) DB.normalPractice = null;
  if(typeof practice !== "undefined" && practice.list.some(q => String(q.id) === sid)){
    practice.list = practice.list.filter(q => String(q.id) !== sid);
    practice.idx = 0; practice.level = "";
  }
  if(typeof choice !== "undefined" && choice.list.some(q => String(q.id) === sid)){
    choice.list = choice.list.filter(q => String(q.id) !== sid);
    choice.idx = 0; choice.chosen = -1; choice.revealed = false;
  }
}

/* =========================================================
   页面交互：自定义题库工作台（#page-custom）
   ========================================================= */
let editingCustomId = "";
let customStudioBound = false;

function sampleRowHtml(sin, sout, idx){
  return '<div class="sample-edit-row" data-sample-row>' +
    '<div class="sample-edit-head"><span>样例 ' + (idx + 1) + '</span>' +
      '<button type="button" class="btn-tool danger-soft" data-remove-sample>移除</button></div>' +
    '<div class="sample-edit-grid">' +
      '<div class="field"><label>输入<textarea rows="2" data-sample-in spellcheck="false" placeholder="例如 2 3">' + esc(sin || "") + '</textarea></label></div>' +
      '<div class="field"><label>输出<textarea rows="2" data-sample-out spellcheck="false" placeholder="例如 5">' + esc(sout || "") + '</textarea></label></div>' +
    '</div>' +
  '</div>';
}

function renumberSampleRows(){
  const box = document.getElementById("customSamplesBox");
  if(!box) return;
  const rows = box.querySelectorAll("[data-sample-row]");
  rows.forEach((row, idx) => {
    const label = row.querySelector(".sample-edit-head span");
    if(label) label.textContent = "样例 " + (idx + 1);
  });
}

function setSampleRows(samples){
  const box = document.getElementById("customSamplesBox");
  if(!box) return;
  const list = samples && samples.length ? samples : [{ in: "", out: "" }];
  box.innerHTML = list.map((s, i) => sampleRowHtml(s.in, s.out, i)).join("");
}

function syncCustomFormType(type){
  const isProg = type !== "choice";
  const progBox = document.getElementById("customProgFields");
  const choiceBox = document.getElementById("customChoiceFields");
  if(!progBox || !choiceBox) return;
  progBox.hidden = !isProg;
  choiceBox.hidden = isProg;
  progBox.querySelectorAll("[data-req]").forEach(el => { el.required = isProg; });
  choiceBox.querySelectorAll("[data-req]").forEach(el => { el.required = !isProg; });
}

function clearCustomFormValidation(){
  const form = document.getElementById("customQuestionForm");
  const errBox = document.getElementById("customFormError");
  if(errBox){ errBox.hidden = true; errBox.textContent = ""; }
  if(!form) return;
  form.querySelectorAll("input, select, textarea").forEach(el => {
    el.classList.remove("user-invalid-fallback");
    el.setAttribute("aria-invalid", "false");
    el.setCustomValidity("");
  });
}

function resetCustomStudio(){
  if(!customStudioBound) return;
  resetCustomForm("program");
  document.getElementById("customJsonPaste").value = "";
  document.getElementById("customPackFile").value = "";
  document.getElementById("customImportStatus").textContent = "";
  document.getElementById("cfImportMerge").checked = true;
  document.getElementById("customListBox").replaceChildren();
}

function resetCustomForm(targetType){
  editingCustomId = "";
  const form = document.getElementById("customQuestionForm");
  if(!form) return;
  form.reset();
  const type = targetType === "choice" ? "choice" : "program";
  form.querySelectorAll('input[name="customType"]').forEach(r => {
    r.disabled = false;
    r.checked = r.value === type;
  });
  document.getElementById("cfProgLimit").value = "1 秒 · 256 MB";
  const cmpEl = document.getElementById("cfProgCompare");
  if(cmpEl) cmpEl.value = "auto";
  setSampleRows([{ in: "", out: "" }]);
  syncCustomFormType(type);
  clearCustomFormValidation();
  document.getElementById("customFormTitle").textContent = "新建自定义题目";
  document.getElementById("customSubmitBtn").textContent = "保存到当前档案";
  document.getElementById("customCancelEdit").hidden = true;
}

function editCustomQuestion(id){
  const q = byId(id);
  if(!q || !q.custom) return;
  go("custom");
  editingCustomId = q.id;
  const form = document.getElementById("customQuestionForm");
  if(!form) return;
  clearCustomFormValidation();
  const type = isChoice(q) ? "choice" : "program";
  form.querySelectorAll('input[name="customType"]').forEach(r => {
    r.checked = r.value === type;
    r.disabled = true;
  });
  syncCustomFormType(type);
  if(type === "program"){
    document.getElementById("cfProgTitle").value = q.title;
    document.getElementById("cfProgCat").value = q.cat;
    document.getElementById("cfProgSlot").value = String(q.slot || 0);
    document.getElementById("cfProgSource").value = q.source;
    document.getElementById("cfProgLimit").value = q.limit;
    document.getElementById("cfProgUrl").value = q.sourceUrl || "";
    const cmpEl = document.getElementById("cfProgCompare");
    if(cmpEl) cmpEl.value = CUSTOM_COMPARE_MODES.includes(q.compare) ? q.compare : "auto";
    document.getElementById("cfProgDesc").value = q.desc;
    document.getElementById("cfProgInput").value = q.input || "";
    document.getElementById("cfProgOutput").value = q.output || "";
    document.getElementById("cfProgHint").value = q.hint || "";
    document.getElementById("cfProgCode").value = q.code || "";
    setSampleRows(q.samples);
  }else{
    document.getElementById("cfChoiceCat").value = q.cat;
    document.getElementById("cfChoiceQ").value = q.q;
    for(let i = 0; i < 4; i++) document.getElementById("cfChoiceOpt" + i).value = q.opts[i] || "";
    const ansRadio = form.querySelector('input[name="cfChoiceAns"][value="' + q.ans + '"]');
    if(ansRadio) ansRadio.checked = true;
    document.getElementById("cfChoiceExp").value = q.exp || "";
  }
  document.getElementById("customFormTitle").textContent = "编辑自定义题目（" + q.id + "）";
  document.getElementById("customSubmitBtn").textContent = "保存修改";
  document.getElementById("customCancelEdit").hidden = false;
  document.getElementById("customFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
  (type === "program" ? document.getElementById("cfProgTitle") : document.getElementById("cfChoiceQ")).focus();
}

// Question lists hold references to the bank objects. Keep those references live
// when replacing a same-ID question from either the editor or an imported pack.
function upsertCustomQuestion(item){
  const multiple = isChoice(item);
  const bank = multiple ? DB.customChoice : DB.customBank;
  const old = bank.find(q => q.id === item.id);
  if(!old){
    bank.push(item);
    return false;
  }
  if(multiple && choice.revealed && choice.list[choice.idx]?.id === item.id &&
     (old.ans !== item.ans || old.q !== item.q || old.opts.some((option,i) => option !== item.opts[i]))){
    // The old answer stays in history. Don't grade it against the edited options.
    if(choice.chosen === old.ans) choice.right = Math.max(0, choice.right - 1);
    choice.revealed = false;
    choice.chosen = -1;
  }
  if(!multiple && old.cat !== item.cat){
    moveCurrentAssessment(practice, old, item.cat);
    moveCurrentAssessment(DB.normalPractice, old, item.cat);
  }
  Object.assign(old, item);
  return true;
}

function saveCustomQuestionFromForm(event){
  event.preventDefault();
  if(!canEdit()) return;
  const form = event.currentTarget;
  const errBox = document.getElementById("customFormError");
  errBox.hidden = true; errBox.textContent = "";

  // 检查原生约束，并把焦点移到首个无效字段
  const firstInvalid = Array.from(form.elements).find(el =>
    el.matches && el.matches("input, select, textarea") && !el.closest("[hidden]") && !el.checkValidity()
  );
  if(firstInvalid){
    firstInvalid.classList.add("user-invalid-fallback");
    firstInvalid.setAttribute("aria-invalid", "true");
    errBox.hidden = false;
    errBox.textContent = "请先补全或修正标红字段：" + (firstInvalid.labels && firstInvalid.labels[0] ? firstInvalid.labels[0].textContent.replace("*", "").trim() : "必填项");
    firstInvalid.focus();
    return;
  }

  const type = form.querySelector('input[name="customType"]:checked').value;
  const existingIds = new Set(allQuestions().map(q => String(q.id)));
  if(editingCustomId) existingIds.delete(String(editingCustomId));

  try{
    if(type === "program"){
      const sampleRows = Array.from(document.querySelectorAll("#customSamplesBox [data-sample-row]"));
      const samples = sampleRows.map(row => ({
        in: row.querySelector("[data-sample-in]").value,
        out: row.querySelector("[data-sample-out]").value
      }));
      const cmpEl = document.getElementById("cfProgCompare");
      const item = normalizeCustomProgram({
        id: editingCustomId || undefined,
        title: document.getElementById("cfProgTitle").value,
        cat: document.getElementById("cfProgCat").value,
        slot: Number(document.getElementById("cfProgSlot").value),
        source: document.getElementById("cfProgSource").value,
        limit: document.getElementById("cfProgLimit").value,
        sourceUrl: document.getElementById("cfProgUrl").value,
        compare: cmpEl ? cmpEl.value : "auto",
        desc: document.getElementById("cfProgDesc").value,
        input: document.getElementById("cfProgInput").value,
        output: document.getElementById("cfProgOutput").value,
        samples,
        hint: document.getElementById("cfProgHint").value,
        code: document.getElementById("cfProgCode").value
      }, existingIds);

      upsertCustomQuestion(item);
    }else{
      const ansEl = form.querySelector('input[name="cfChoiceAns"]:checked');
      const item = normalizeCustomChoice({
        id: editingCustomId || undefined,
        cat: document.getElementById("cfChoiceCat").value,
        q: document.getElementById("cfChoiceQ").value,
        opts: [0, 1, 2, 3].map(i => document.getElementById("cfChoiceOpt" + i).value),
        ans: ansEl ? Number(ansEl.value) : 0,
        exp: document.getElementById("cfChoiceExp").value
      }, existingIds);

      upsertCustomQuestion(item);
    }
  }catch(err){
    errBox.hidden = false;
    errBox.textContent = err.message;
    errBox.focus();
    return;
  }

  const wasEdit = Boolean(editingCustomId);
  invalidateBankIndex();
  if(!saveDB()) return;
  resetCustomForm(type);
  renderCustomPage();
  toast(wasEdit ? "自定义题目已更新" : "已添加自定义题目，可直接去题库或刷题页练习");
}

function applyImportedCustomPack(pack, mode){
  if(!canEdit()) return false;
  if(mode === "replace"){
    const existingCount = DB.customBank.length + DB.customChoice.length;
    if(existingCount && !confirm("替换模式将清空当前档案已有的 " + existingCount + " 道自定义题及其作答记录，确定继续吗？")) return false;
    DB.customBank.map(q => q.id).concat(DB.customChoice.map(q => q.id)).forEach(purgeDeletedQuestionFromDB);
    DB.customBank = pack.programs;
    DB.customChoice = pack.choices;
    invalidateBankIndex();
    if(!saveDB()) return false;
    renderCustomPage();
    return { added: pack.programs.length + pack.choices.length, updated: 0 };
  }

  let added = 0, updated = 0;
  for(const item of pack.programs.concat(pack.choices)){
    if(upsertCustomQuestion(item)) updated++;
    else added++;
  }
  invalidateBankIndex();
  if(!saveDB()) return false;
  renderCustomPage();
  return { added, updated };
}

function triggerJsonDownload(filename, dataObj){
  const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCustomPackFile(){
  const total = DB.customBank.length + DB.customChoice.length;
  if(!total){ toast("当前档案还没有自定义题可导出"); return; }
  const pack = exportCustomPack(DB.customBank, DB.customChoice, {
    name: (activeProfile ? activeProfile.name + " 的 " : "") + "CSP 自定义题包"
  });
  triggerJsonDownload("csp-custom-pack-" + today() + ".json", pack);
  toast("已导出 " + total + " 道自定义题（纯题包，不含个人记录）");
}

function downloadSamplePack(){
  triggerJsonDownload("csp-custom-pack-template.json", CUSTOM_PACK_EXAMPLE);
  toast("已下载标准 JSON 题包模板");
}

function loadDemoCustomPack(){
  if(!canEdit()) return;
  const pack = parseCustomPack(CUSTOM_PACK_EXAMPLE);
  const res = applyImportedCustomPack(pack, "merge");
  if(!res) return;
  toast("已载入示例题（新增 " + res.added + " 题" + (res.updated ? "，更新 " + res.updated + " 题" : "") + "）");
}

function deleteCustomQuestionById(id){
  if(!canEdit()) return;
  const q = byId(id);
  if(!q || !q.custom) return;
  const label = q.title || q.q;
  if(!confirm("确定删除自定义题「" + label.slice(0, 30) + "」吗？本题的草稿、笔记与作答记录也会同步清理。")) return;
  if(isChoice(q)) DB.customChoice = DB.customChoice.filter(x => x.id !== q.id);
  else DB.customBank = DB.customBank.filter(x => x.id !== q.id);
  purgeDeletedQuestionFromDB(q.id);
  if(editingCustomId === q.id) resetCustomForm("program");
  invalidateBankIndex();
  if(!saveDB()) return;
  renderCustomPage();
  toast("已删除自定义题目");
}

function renderCustomList(){
  const listEl = document.getElementById("customListBox");
  const summaryEl = document.getElementById("customCountSummary");
  if(!listEl || !summaryEl) return;
  const progs = customPrograms(), choices = customChoices();
  const total = progs.length + choices.length;
  summaryEl.textContent = "当前档案共 " + total + " 道自定义题（编程题 " + progs.length + " 道 · 选择题 " + choices.length + " 道）";
  const exportBtn = document.getElementById("btnExportCustomPack");
  if(exportBtn) exportBtn.disabled = total === 0;

  if(!total){
    listEl.innerHTML = '<div class="empty">还没有自定义题目。可以在上方填表新建、导入 JSON 题包，或点击「载入 2 道示例题体验」。</div>';
    return;
  }
  const editable = profileWritable && !profileBusy && !storageReadFailed;
  const items = progs.concat(choices);
  listEl.innerHTML = items.map(q => {
    const title = isChoice(q) ? q.q : q.title;
    const cmpTag = (!isChoice(q) && q.compare && q.compare !== "auto" && CUSTOM_COMPARE_LABELS[q.compare])
      ? (" · " + CUSTOM_COMPARE_LABELS[q.compare]) : "";
    const sub = isChoice(q)
      ? ("选择题 · " + q.id + " · " + q.cat)
      : (q.source + " · " + q.id + " · " + q.cat + (q.samples.length ? " · " + q.samples.length + " 组样例" : "") + cmpTag);
    return '<div class="custom-item">' +
      '<div class="custom-item-main">' +
        '<strong>' + slotBadge(q) + esc(title) + '</strong>' +
        '<span class="custom-item-sub">' + esc(sub) + '</span>' +
      '</div>' +
      '<div class="custom-item-actions">' +
        '<button type="button" class="btn-tool primary" data-custom-open="' + esc(q.id) + '">去练习</button>' +
        '<button type="button" class="btn-tool" data-custom-edit="' + esc(q.id) + '"' + (editable ? '' : ' disabled') + '>编辑</button>' +
        '<button type="button" class="btn-tool" data-custom-copy="' + esc(q.id) + '">复制 JSON</button>' +
        '<button type="button" class="btn-tool danger-soft" data-custom-del="' + esc(q.id) + '"' + (editable ? '' : ' disabled') + '>删除</button>' +
      '</div>' +
    '</div>';
  }).join("");
}

function renderCustomPage(){
  initCustomStudio();
  // 刷新分类 datalist
  const progList = document.getElementById("customProgCatList");
  if(progList){
    const cats = programCats().slice(1);
    if(!cats.includes("自定义")) cats.push("自定义");
    progList.innerHTML = cats.map(c => '<option value="' + esc(c) + '"></option>').join("");
  }
  const choiceList = document.getElementById("customChoiceCatList");
  if(choiceList){
    const cats = choiceCats().slice(1);
    if(!cats.includes("自定义选择")) cats.push("自定义选择");
    choiceList.innerHTML = cats.map(c => '<option value="' + esc(c) + '"></option>').join("");
  }
  const editable = profileWritable && !profileBusy && !storageReadFailed;
  const form = document.getElementById("customQuestionForm");
  if(form){
    form.querySelectorAll("input, select, textarea, button").forEach(el => {
      if(el.name === "customType" && editingCustomId) el.disabled = true;
      else el.disabled = !editable;
    });
  }
  ["btnLoadDemoPack", "btnImportPastePack", "customPackFile", "customJsonPaste"].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.disabled = !editable;
  });
  renderCustomList();
}

function initCustomStudio(){
  if(customStudioBound) return;
  const form = document.getElementById("customQuestionForm");
  if(!form) return;
  customStudioBound = true;

  // 渲染示例 JSON 与 AI 提示词
  const samplePre = document.getElementById("customPackExampleCode");
  if(samplePre) samplePre.textContent = JSON.stringify(CUSTOM_PACK_EXAMPLE, null, 2);
  const aiPre = document.getElementById("customAiPromptCode");
  if(aiPre) aiPre.textContent = CUSTOM_AI_PROMPT;

  // 绑定 C++14 参考代码编辑器的 Tab / { 自动缩进
  const codeField = document.getElementById("cfProgCode");
  if(codeField && typeof bindCodeEditorShortcuts === "function") bindCodeEditorShortcuts(codeField);

  // 题型切换
  form.querySelectorAll('input[name="customType"]').forEach(r => {
    r.addEventListener("change", () => {
      syncCustomFormType(r.value);
      clearCustomFormValidation();
    });
  });

  // 失焦后验证 + 输入时清除错误（遵循 Modern Web Guidance）
  form.addEventListener("blur", e => {
    const el = e.target;
    if(!el.matches || !el.matches("input, select, textarea")) return;
    const valid = el.checkValidity();
    el.classList.toggle("user-invalid-fallback", !valid);
    el.setAttribute("aria-invalid", valid ? "false" : "true");
  }, true);
  form.addEventListener("input", e => {
    const el = e.target;
    if(!el.matches || !el.matches("input, select, textarea")) return;
    el.setCustomValidity("");
    if(el.checkValidity()){
      el.classList.remove("user-invalid-fallback");
      el.setAttribute("aria-invalid", "false");
    }
  });

  form.addEventListener("submit", saveCustomQuestionFromForm);
  document.getElementById("customCancelEdit").onclick = () => resetCustomForm("program");
  document.getElementById("customResetBtn").onclick = () => {
    const type = form.querySelector('input[name="customType"]:checked')?.value || "program";
    resetCustomForm(type);
  };

  // 动态样例增删
  document.getElementById("btnAddSampleRow").onclick = () => {
    const box = document.getElementById("customSamplesBox");
    const count = box.querySelectorAll("[data-sample-row]").length;
    box.insertAdjacentHTML("beforeend", sampleRowHtml("", "", count));
  };
  document.getElementById("customSamplesBox").addEventListener("click", e => {
    const btn = e.target.closest("[data-remove-sample]");
    if(!btn) return;
    const box = document.getElementById("customSamplesBox");
    if(box.querySelectorAll("[data-sample-row]").length <= 1){
      box.querySelector("[data-sample-in]").value = "";
      box.querySelector("[data-sample-out]").value = "";
      return;
    }
    btn.closest("[data-sample-row]").remove();
    renumberSampleRows();
  });

  // 顶部快捷操作 & 导出/模板/示例
  document.getElementById("btnNewCustomProg").onclick = () => {
    resetCustomForm("program");
    document.getElementById("customFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("cfProgTitle").focus();
  };
  document.getElementById("btnNewCustomChoice").onclick = () => {
    resetCustomForm("choice");
    document.getElementById("customFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("cfChoiceQ").focus();
  };
  document.getElementById("btnExportCustomPack").onclick = exportCustomPackFile;
  document.getElementById("btnDownloadPackTpl").onclick = downloadSamplePack;
  document.getElementById("btnLoadDemoPack").onclick = loadDemoCustomPack;

  // JSON 粘贴导入 & 文件导入
  const importStatus = document.getElementById("customImportStatus");
  function getImportMode(){
    const checked = document.querySelector('input[name="customImportMode"]:checked');
    return checked ? checked.value : "merge";
  }
  function runPackImport(rawText, sourceLabel){
    importStatus.textContent = "";
    try{
      const pack = parseCustomPack(rawText);
      const res = applyImportedCustomPack(pack, getImportMode());
      if(!res) return;
      const msg = (sourceLabel ? sourceLabel + "：" : "") +
        "导入成功（新增 " + res.added + " 题" + (res.updated ? "，更新 " + res.updated + " 题" : "") + "）";
      importStatus.textContent = msg;
      toast(msg);
      return true;
    }catch(err){
      importStatus.textContent = "导入失败：" + err.message;
      toast("导入失败：" + err.message);
      return false;
    }
  }
  document.getElementById("btnImportPastePack").onclick = () => {
    const area = document.getElementById("customJsonPaste");
    if(runPackImport(area.value, "粘贴 JSON")) area.value = "";
  };
  document.getElementById("customPackFile").onchange = e => {
    const file = e.target.files[0];
    e.target.value = "";
    if(!file) return;
    const ownerId = activeProfile && activeProfile.id;
    const epoch = profileEpoch;
    const reader = new FileReader();
    reader.onload = () => {
      if(!activeProfile || activeProfile.id !== ownerId || profileEpoch !== epoch){
        toast("已切换档案，本次题包导入已取消");
        return;
      }
      runPackImport(reader.result, file.name);
    };
    reader.readAsText(file);
  };

  // 自定义题列表事件委托
  document.getElementById("customListBox").addEventListener("click", async e => {
    const openBtn = e.target.closest("[data-custom-open]");
    if(openBtn){ openQuestion(openBtn.dataset.customOpen); return; }
    const editBtn = e.target.closest("[data-custom-edit]");
    if(editBtn){ editCustomQuestion(editBtn.dataset.customEdit); return; }
    const delBtn = e.target.closest("[data-custom-del]");
    if(delBtn){ deleteCustomQuestionById(delBtn.dataset.customDel); return; }
    const copyBtn = e.target.closest("[data-custom-copy]");
    if(copyBtn){
      const q = byId(copyBtn.dataset.customCopy);
      if(!q) return;
      const text = JSON.stringify(stripInternalCustomFlag(q), null, 2);
      try{
        if(navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else if(typeof legacyCopy === "function") legacyCopy(text);
        toast("已复制单题 JSON");
      }catch{
        if(typeof legacyCopy === "function" && legacyCopy(text)) toast("已复制单题 JSON");
        else toast("复制失败");
      }
    }
  });

  resetCustomForm("program");
}
