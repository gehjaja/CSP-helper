// Run the same HTTP contract against both the CLI and the installed Windows app.
const assert = require('node:assert/strict');
const {createJudgeServer} = require('../local-judge.cjs');
const code = '#include <iostream>\nint main(){std::cout << std::cin.rdbuf();}';

async function checkJudge(base, mode) {
  const status = await (await fetch(base + '/api/judge/status')).json();
  assert.equal(status.mode, mode);
  assert.ok(status.available, status.hint);
  if (mode === 'desktop') assert.equal(status.bundled, true, 'must use bundled g++');
  const post = body => fetch(base + '/api/judge/run', {
    method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSP-Judge': '1'}, body
  });
  async function run(cases, compare, source = code) {
    const response = await post(JSON.stringify({code: source, cases, compare}));
    assert.equal(response.status, 200);
    return response.json();
  }
  assert.equal((await post('null')).status, 400);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post(JSON.stringify({code: 'x'.repeat(262144)}))).status, 413);
  // Entire request is rejected before compilation. No silent truncation or partial AC.
  const twenty = Array.from({length: 20}, (_, i) => ({in: String(i), out: String(i)}));
  for (const [cases, compare, message] of [
    [[...twenty, {in: 'x', out: 'y'}], 'tokens', /20/],
    [[{in: 'a'.repeat(65537)}], 'tokens', /64 KB/],
    [[{in: '字'.repeat(21846)}], 'tokens', /64 KB/],
    [[{in: 'x', out: 'x'}, {in: 'y'}], 'tokens', /期望输出/],
    [[null], 'tokens', /第 1 组/],
    [[{in: '', out: 0}], 'tokens', /期望输出/],
    [[{in: ''}], 'unknown', /比对/]
  ]) {
    const result = await run(cases, compare);
    assert.equal(result.status, 'INPUT_ERROR', message.toString());
    assert.equal(result.ok, false);
    assert.equal(result.compileMs, 0);
    assert.deepEqual(result.results, []);
    assert.match(result.compileOutput, message);
  }
  const twentyRun = await run(twenty, 'tokens');
  assert.equal(twentyRun.passed, 20);
  const exact = await run([{in: '字'.repeat(21845) + 'a'}], 'tokens',
    '#include <cstdio>\nint main(){int n=0; while(getchar()!=EOF) ++n; printf("%d",n);}');
  assert.equal(exact.results[0].stdout, '65537'); // UTF-8 payload + final newline.
  const check = async (compare, pairs, verdicts, differences) => {
    const result = await run(pairs.map(([input, out]) => ({in: input, out})), compare);
    assert.equal(result.status, 'WA', JSON.stringify(result).slice(0, 400));
    assert.deepEqual(result.results.map(row => row.status), verdicts);
    assert.deepEqual(result.results.map(row => row.difference || 0), differences);
    return result;
  };
  const firstTextCheck = await check('text', [['a  b', 'a  b'], ['a\nb c', 'a\nb  c'], ['a\n\n', 'a'], ['a ', 'a']],
    ['AC','WA','WA','WA'], [0,2,2,1]);
  assert.equal(firstTextCheck.cached, true, 'unchanged source should reuse compiled binary cache');
  assert.equal(firstTextCheck.compileMs, 0);
  await check('tokens', [['a  b', 'a b'], ['2.5 7', '2.50 7'], ['1 2','1'], ['1','1 2'], ['9007199254740992','9007199254740993']],
    ['AC','WA','WA','WA','WA'], [0,1,2,2,1]);
  await check('abs0.1', [['50.1', '50.0000000000'], ['50.05 9', '50.0000000000 10'], ['0.101', '0'], ['1000001', '1000000.0']],
    ['AC','WA','WA','WA'], [0,2,1,1]);
  await check('abs1e-4', [['1.0001', '1.0'], ['2.00015', '2.0'], ['NaN', '0']],
    ['AC','WA','WA'], [0,1,1]);
  const limit = await run([{in: 'x'.repeat(65536), out: 'x'.repeat(65536)}], 'tokens');
  assert.equal(limit.status, 'OLE');
  assert.equal(limit.passed, 0);
  assert.match(limit.results[0].stdout, /已截断至 64 KB/);
  // Deep non-tail recursion (>3MB stack frames) verifies 256MB stack on Windows and compile cache reuse.
  const deepRec = '#include <iostream>\nint dfs(int n){ volatile char buf[96]; buf[0]=(char)(n&127); if(n<=0) return 0; return 1 + dfs(n-1) + (buf[0]&0); }\nint main(){ std::cout << dfs(35000) << "\\n"; return 0; }';
  const rec1 = await run([{in: '', out: '35000'}], 'tokens', deepRec);
  assert.equal(rec1.status, 'AC', 'deep recursion should succeed with 256MB stack');
  assert.equal(rec1.cached, false);
  const rec2 = await run([{in: '', out: '35000'}], 'tokens', deepRec);
  assert.equal(rec2.status, 'AC');
  assert.equal(rec2.cached, true);
  assert.equal(rec2.compileMs, 0);
  if (mode === 'cli' && process.platform !== 'win32') {
    const abortRes = await run([{in: ''}], 'tokens', '#include <cstdlib>\nint main(){ std::abort(); }');
    assert.equal(abortRes.status, 'RE');
    assert.equal(abortRes.results[0].signal, 'SIGABRT');
  }
  console.log(mode + ': HTTP validation, limit boundaries, compile cache, 256MB stack, exact/float/text comparison and first differences passed.');
}

// A server stop (the same handler as Ctrl+C) must interrupt a running sample
// and finish deleting its build directory before returning.
async function checkShutdown(base, shutdown) {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const marker = 'started-' + process.pid + '-' + Date.now();
  const source = [
    '#include <chrono>', '#include <thread>', '#include <fstream>',
    'int main(){std::ofstream("' + marker + '") << "ready";',
    'std::this_thread::sleep_for(std::chrono::seconds(4));}'
  ].join('\n');
  const pending = fetch(base + '/api/judge/run', {
    method: 'POST', headers: {'Content-Type':'application/json','X-CSP-Judge':'1'},
    body: JSON.stringify({code:source,cases:[{in:''}],timeoutMs:5000})
  }).then(res=>res.json());
  const tmp = os.tmpdir();
  let dir;
  for (const deadline = Date.now()+23000; Date.now()<deadline && !dir;) {
    const name = fs.readdirSync(tmp).find(n=>n.startsWith('csp-oj-') && fs.existsSync(path.join(tmp,n,marker)));
    if (name) dir = path.join(tmp,name);
    else await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.ok(dir,'test program did not start');
  const cachedBins = fs.readdirSync(tmp).filter(n=>n.startsWith('csp-oj-bin-')).map(n=>path.join(tmp,n));
  const start = Date.now();
  await shutdown();
  assert.ok(Date.now()-start < 3800,'server waited for natural completion instead of cancelling');
  assert.equal((await pending).status,'SYSTEM_ERROR');
  assert.equal(fs.existsSync(dir),false,'server left a temporary run directory');
  for (const binDir of cachedBins) {
    assert.equal(fs.existsSync(binDir),false,'server left a cached build directory: ' + binDir);
  }
  console.log('CLI shutdown interrupted the active sample and removed all temporary and cached build files.');
}

if (require.main === module) {
  const {server, compilerInfo, shutdown} = createJudgeServer({port: 0});
  server.listen(0, '127.0.0.1', async () => {
    const base = 'http://127.0.0.1:' + server.address().port;
    try {
      await checkJudge(base, 'cli');
      compilerInfo.available = false; // simulate a cached negative probe
      assert.ok((await (await fetch(base+'/api/judge/status?refresh=1')).json()).available);
      await checkShutdown(base, shutdown);
    }
    catch (error) { console.error(error); process.exitCode = 1; }
    finally { await shutdown(); }
  });
}
module.exports = {checkJudge};
