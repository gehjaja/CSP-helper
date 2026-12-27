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
  assert.equal((await run(twenty, 'tokens')).passed, 20);
  const exact = await run([{in: '字'.repeat(21845) + 'a'}], 'tokens',
    '#include <cstdio>\nint main(){int n=0; while(getchar()!=EOF) ++n; printf("%d",n);}');
  assert.equal(exact.results[0].stdout, '65537'); // UTF-8 payload + final newline.
  const check = async (compare, pairs, verdicts, differences) => {
    const result = await run(pairs.map(([input, out]) => ({in: input, out})), compare);
    assert.equal(result.status, 'WA', JSON.stringify(result).slice(0, 400));
    assert.deepEqual(result.results.map(row => row.status), verdicts);
    assert.deepEqual(result.results.map(row => row.difference || 0), differences);
  };
  await check('text', [['a  b', 'a  b'], ['a\nb c', 'a\nb  c'], ['a\n\n', 'a'], ['a ', 'a']],
    ['AC','WA','WA','WA'], [0,2,2,1]);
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
  console.log(mode + ': HTTP validation, limit boundaries, exact/float/text comparison and first differences passed.');
}

if (require.main === module) {
  const {server} = createJudgeServer({port: 0});
  server.listen(0, '127.0.0.1', async () => {
    try { await checkJudge('http://127.0.0.1:' + server.address().port, 'cli'); }
    catch (error) { console.error(error); process.exitCode = 1; }
    finally { server.close(); }
  });
}
module.exports = {checkJudge};
