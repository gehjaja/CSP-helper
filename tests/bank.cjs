const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const context = {document:{addEventListener(){}}};
vm.createContext(context);
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],context);
context.validateBank();
assert.equal(context.BANK.length,71);assert.equal(context.CHOICE.length,56);
assert.deepEqual([1,2,3,4,5].map(slot=>context.BANK.filter(q=>q.source.endsWith('-'+slot)).length),[29,10,20,6,6]);
const htmlIds=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(htmlIds).size,htmlIds.length,'duplicate HTML ids');
// [修补] 同一道题的样例输入必须两两不同，否则同一组数据会展示出两个互斥答案。
for(const q of context.BANK){
  const inputs=q.samples.map(s=>s.in.trim());
  assert.equal(new Set(inputs).size,inputs.length,'duplicate sample input '+q.id);
}
for(let id=1;id<=context.BANK.length;id++)assert.ok(context.byId(id));
for(let id=1;id<=56;id++)assert.ok(context.byId('c'+id));
console.log('Bank structure, stable ids, categories, options, answer indices and required fields passed: 127 questions.');
const cppToolsSrc = fs.readFileSync(path.join(__dirname,'../cpp-tools.js'),'utf8');
vm.runInContext(cppToolsSrc, context);
const templates = vm.runInContext('CPP_TEMPLATES', context);
const tplEntries = Object.entries(templates);
assert.ok(tplEntries.length >= 8, 'expected at least 8 C++14 templates');
for(const [key, tpl] of tplEntries){
  assert.ok(tpl.label && tpl.code && tpl.code.includes('int main()'), 'invalid template ' + key);
  assert.equal(context.lintCppCode(tpl.code, null).ok, true, 'template failed linter: ' + key);
}
function unescapeHtml(s){
  return s.replace(/<[^>]+>/g,'').replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&');
}
for(const q of context.BANK){
  const hi = context.highlightCpp(q.code);
  assert.ok(hi.includes('tok-kw'), 'missing keyword tokens on ' + q.id);
  assert.equal(unescapeHtml(hi), q.code, 'lossy C++ highlight on ' + q.id);
}
assert.equal(context.lintCppCode('', null).ok, false);
assert.equal(context.lintCppCode(templates.basic.code, null).ok, true);
assert.equal(context.lintCppCode(templates.getline.code, null).ok, true);
const badLint = context.lintCppCode(
  '#include <bits/stdc++.h>\nusing namespace std;\nint main(){ int a[200000]; memset(a,1,sizeof(a)); int n; scanf("%d", n); cin >> n; string s; getline(cin, s); cout << pow(2, n) << s.size() - 1 << endl; return 0; }',
  {desc:'n <= 10^9', input:'', output:'', limit:'', hint:''}
);
assert.equal(badLint.ok, false);
const badTitles = badLint.items.map(i=>i.title).join('\n');
for(const pat of [/sync_with_stdio|未关闭流同步/, /endl/, /200000/, /32 位 int/, /memset/, /getline/, /pow/, /size\(\) - 1/, /scanf/]){
  assert.match(badTitles, pat, 'linter missed ' + pat);
}
const extraBadLint = context.lintCppCode(
  '#include <bits/stdc++.h>\nusing namespace std;\nvoid solve(){ int dp[1005][1005]; auto [x, y] = make_pair(1, 2); int g = std::gcd(x, y); vector<int> v={1,2}; sort(v.begin(), v.end(), [](int a, int b){ return a <= b; }); printf("%d\\n", g + dp[0][0]); }\nint main(){ ios::sync_with_stdio(false); cin.tie(nullptr); solve(); return 0; }',
  null
);
assert.equal(extraBadLint.ok, false);
const extraTitles = extraBadLint.items.map(i=>i.title).join('\n');
for(const pat of [/\[1005\]\[1005\]/, /结构化绑定/, /std::gcd/, /混用 cin\/cout 与 scanf\/printf/, /<= 或 >=/]){
  assert.match(extraTitles, pat, 'enhanced linter missed ' + pat);
}
const cleanGlobalAndStructLint = context.lintCppCode(
  '#include <bits/stdc++.h>\nusing namespace std;\nint g[1005][1005];\nstruct Box { int arr[200000]; };\nint main(){ ios::sync_with_stdio(false); cin.tie(nullptr); static int a[200000]; vector<int> v={2,1}; sort(v.begin(), v.end(), [](int a, int b){ return a < b; }); cout << a[0] + g[0][0] + v[0] << "\\n"; return 0; }',
  null
);
assert.equal(cleanGlobalAndStructLint.ok, true, 'global/struct/static arrays and strict sort should pass linter');
const diagList = context.extractCompileDiagnostics('main.cpp:8:5: warning: unused variable\nmain.cpp:3:10: error: first err\nmain.cpp:3:20: error: same line\nmain.cpp:11:2: error: second err');
assert.deepEqual(Array.from(diagList, d => d.line), [3, 11, 8]);
const warnRep = context.renderJudgeReport({status:'AC',compileMs:120,compileOutput:'main.cpp:4:9: warning: unused variable',maxTimeMs:3,passed:1,total:1,results:[{index:0,status:'AC',timeMs:3,stdout:'1',stderr:''}]}, false, 'tokens');
assert.match(warnRep.html, /data-jump-line="4"/);
assert.match(warnRep.html, /定位警告第 4 行/);
console.log('C++14 templates (8), lossless syntax highlighter (71 solutions), diagnostics, and pitfall linter passed.');

const customBankSrc = fs.readFileSync(path.join(__dirname,'../custom-bank.js'),'utf8');
vm.runInContext(customBankSrc, context);
const examplePack = vm.runInContext('CUSTOM_PACK_EXAMPLE', context);
const parsedDemo = context.parseCustomPack(JSON.stringify(examplePack));
assert.equal(parsedDemo.programs.length, 1);
assert.equal(parsedDemo.choices.length, 1);
assert.equal(parsedDemo.programs[0].custom, true);
assert.equal(parsedDemo.programs[0].id, 'up_demo_ab');
assert.equal(parsedDemo.choices[0].id, 'uc_demo_pq');
assert.equal(context.lintCppCode(parsedDemo.programs[0].code, parsedDemo.programs[0]).ok, true);
const exportedDemo = context.exportCustomPack(parsedDemo.programs, parsedDemo.choices, {name:'roundtrip'});
assert.equal(exportedDemo.format, 'csp-helper-pack');
assert.equal(exportedDemo.programs[0].custom, undefined);
assert.equal(exportedDemo.programs[0].compare, undefined, 'default auto compare should be omitted on export');
const reparsed = context.parseCustomPack(exportedDemo);
assert.equal(reparsed.programs[0].title, parsedDemo.programs[0].title);
// Custom compare mode round-trip and text-mode space preservation
const textCustom = context.parseCustomPack({id:'txt1',title:'Space Format',desc:'d',compare:'text',samples:[{in:'  a',out:'  b  '}]});
assert.equal(textCustom.programs[0].compare, 'text');
assert.equal(context.judgeComparison(textCustom.programs[0]), 'text');
assert.equal(textCustom.programs[0].samples[0].in, '  a');
assert.equal(textCustom.programs[0].samples[0].out, '  b  ');
assert.equal(context.exportCustomPack(textCustom.programs, []).programs[0].compare, 'text');
// Shorthand array & single-question parsing
const fromArr = context.parseCustomPack([{title:'Quick P',desc:'desc'}, {q:'Quick C',opts:['a','b','c','d'],ans:2}]);
assert.equal(fromArr.programs.length, 1); assert.equal(fromArr.choices.length, 1);
assert.ok(fromArr.programs[0].id.startsWith('up_')); assert.ok(fromArr.choices[0].id.startsWith('uc_'));
const fromSingle = context.parseCustomPack({id:'my1',title:'Single',desc:'d'});
assert.equal(fromSingle.programs[0].id, 'up_my1');
// Reject unsafe or invalid custom inputs
assert.throws(()=>context.parseCustomPack({title:'XSS',desc:'d',sourceUrl:'javascript:alert(1)'}), /http/);
assert.throws(()=>context.parseCustomPack({title:'BadCmp',desc:'d',compare:'fuzzy'}), /compare/);
assert.throws(()=>context.parseCustomPack({title:'Dup',desc:'d',samples:[{in:'1',out:'2'},{in:'1',out:'3'}]}), /重复/);
assert.throws(()=>context.parseCustomPack({q:'Bad opts',opts:['a','a','c','d'],ans:0}), /重复/);
assert.throws(()=>context.parseCustomPack({q:'Bad ans',opts:['a','b','c','d'],ans:4}), /0~3/);
assert.throws(()=>context.parseCustomPack({title:'',desc:'d'}), /title/);
console.log('Custom question bank schema, compare rules, pack parser, security checks, and export round-trip passed.');

const { matchesExpected, detectCompiler } = require(path.join(__dirname, '../local-judge.cjs'));
// The executable is only probed with --version. Resolve paths before switching to the temporary build folder.
const relativeTool = path.relative(process.cwd(),process.execPath);
assert.equal(path.normalize(detectCompiler(relativeTool).compiler),path.normalize(process.execPath));
assert.equal(matchesExpected('  42\r\n', '42'), true, 'leading spaces and CRLF should match');
assert.equal(matchesExpected('\n42\n\n', '42'), true, 'leading/trailing blank lines should match');
assert.equal(matchesExpected('1020304050607', '0001020304050607'), false, 'missing hex leading zeros must be WA');
assert.equal(matchesExpected('9007199254740992', '9007199254740993'), false, '64-bit int off-by-1 must be WA');
assert.equal(matchesExpected('42.00005', '42'), false, 'float against integer expected must be WA');
assert.equal(matchesExpected('-1.2247449', '-1.2247448714'), true, 'float within 1e-4 should match');
assert.equal(matchesExpected('-0.0000000000', '0.0000000000'), true, 'negative zero float should match');
assert.equal(matchesExpected('50', '50.0000000000'), true, 'integer matching float expected should match');
assert.equal(matchesExpected('1000000.05', '1000000.00'), true, 'relative float tolerance should match');
assert.equal(matchesExpected('1.001', '1.000'), false, 'float outside tolerance must be WA');
assert.equal(matchesExpected('2.5 7', '2.50 7', context.judgeComparison(context.byId(44))), false, 'Q44 must keep two decimal places');
assert.equal(matchesExpected('{{ b }}two spaces!','{{ b }}two  spaces!',context.judgeComparison(context.byId(46))),false,'Q46 preserves spaces');
assert.equal(matchesExpected('2.00015','2.000000',context.judgeComparison(context.byId(26))),false,'Q26 uses absolute tolerance');
for (const id of [28, 32]) {
  assert.equal(matchesExpected('50.05', '50.00', context.judgeComparison(context.byId(id))), true);
  assert.equal(matchesExpected('50.101', '50.00', context.judgeComparison(context.byId(id))), false);
}
assert.equal(context.judgeComparison({id:'up_46'}),'auto','custom ids must not inherit built-in rules');
assert.equal(context.judgeComparison(context.byId(41)),'tokens');
let probes=0;
context.location={protocol:'https:',hostname:'gehjaja.github.io'};
context.fetch=()=>{ probes++; throw new Error('unexpected static-site API call'); };
context.probeLocalJudge();
assert.equal(probes,0,'static deployments must not request a compiler endpoint');
assert.match(context.describeRuntimeError(-1073741571, ''), /0xC00000FD.*栈溢出/);
assert.match(context.describeRuntimeError(3221225725, ''), /0xC00000FD.*栈溢出/);
assert.match(context.describeRuntimeError(-1073741819, ''), /0xC0000005.*访问越界/);
assert.match(context.describeRuntimeError(-1073741676, ''), /0xC0000094.*除以 0/);
assert.match(context.describeRuntimeError(null, 'SIGSEGV'), /SIGSEGV.*段错误/);
assert.match(context.describeRuntimeError(null, 'SIGFPE'), /SIGFPE.*算术异常/);
assert.match(context.describeRuntimeError(139, ''), /139.*SIGSEGV/);
assert.equal(context.describeRuntimeError(7, ''), '退出码 7');
const diffMulti = context.buildWaDiffBlocks('10\n20\n30', '10\n99\n30', 'tokens');
assert.equal(diffMulti.firstDiff, 1);
assert.match(diffMulti.actualHtml, /!2/);
const diffMissing = context.buildWaDiffBlocks('1\n2', '1', 'text');
assert.equal(diffMissing.firstDiff, 1);
assert.match(diffMissing.actualHtml, /缺少此行/);
const cachedRep = context.renderJudgeReport({status:'WA',cached:true,compileMs:0,maxTimeMs:3,passed:0,total:1,results:[{index:0,status:'WA',timeMs:3,difference:2,expected:'1\n2',stdout:'1\n9',stderr:''}]}, false, 'tokens');
assert.match(cachedRep.html, /已复用编译缓存/);
assert.deepEqual(Array.from(cachedRep.payloads), ['1\n9']);
console.log('Offline C++14 judge rules, RE decoder, WA diff, edge cases and static mode passed.');

const compiler = process.env.CXX;
if(compiler){
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'ziyong12-bank-'));
  let samples=0;
  // Allow for a cold executable launch on Windows. The interactive judge tests
  // its own wall-clock limits independently in the browser and desktop suites.
  function runSample(binary, sample, name){
    const run=spawnSync(binary,[],{input:sample.in+'\n',encoding:'utf8',timeout:15000,windowsHide:true});
    assert.ifError(run.error);
    assert.equal(run.status,0,'run '+name+': '+(run.signal || run.stderr));
    return run.stdout;
  }
  try{
    for(const [key, tpl] of tplEntries){
      const src=path.join(temp,'tpl_'+key+'.cpp'), bin=path.join(temp,'tpl_'+key+(process.platform==='win32'?'.exe':''));
      fs.writeFileSync(src,tpl.code);
      const compile=spawnSync(compiler,['-std=c++14','-O2','-Wall','-Wextra',src,'-o',bin],{encoding:'utf8',timeout:30000});
      assert.equal(compile.status,0,'compile template '+key+': '+compile.stderr);
    }
    const demoProg = parsedDemo.programs[0];
    const demoSrc = path.join(temp,'demo_custom.cpp'), demoBin = path.join(temp,'demo_custom'+(process.platform==='win32'?'.exe':''));
    fs.writeFileSync(demoSrc, demoProg.code);
    const demoCompile = spawnSync(compiler,['-std=c++14','-O2','-Wall','-Wextra',demoSrc,'-o',demoBin],{encoding:'utf8',timeout:30000});
    assert.equal(demoCompile.status,0,'compile demo custom program: '+demoCompile.stderr);
    const demoOutput = runSample(demoBin,demoProg.samples[0],'demo custom program');
    assert.ok(matchesExpected(demoOutput,demoProg.samples[0].out,'text'),'demo output must match, including spaces');
    for(const q of context.BANK){
      const source=path.join(temp,q.id+'.cpp'), binary=path.join(temp,q.id+(process.platform==='win32'?'.exe':''));
      fs.writeFileSync(source,q.code);
      const compile=spawnSync(compiler,['-std=c++14','-O2','-Wall','-Wextra',source,'-o',binary],{encoding:'utf8',timeout:30000});
      assert.equal(compile.status,0,'compile '+q.id+': '+compile.stderr);
      for(const sample of q.samples){
        const actual=runSample(binary,sample,q.id);
        assert.ok(matchesExpected(actual,sample.out,context.judgeComparison(q)),
          'sample '+q.id+': '+JSON.stringify(actual)+' != '+JSON.stringify(sample.out));
        samples++;
      }
    }
    console.log('All 71 C++14 programs + '+tplEntries.length+' templates + demo custom program compiled; '+samples+' sample cases passed.');
  }finally{
    // Delete only the exact directory returned by mkdtemp, under the system temp root.
    assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
    assert.ok(path.basename(temp).startsWith('ziyong12-bank-'));
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
