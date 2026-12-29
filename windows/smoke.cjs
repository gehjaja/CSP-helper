const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const desktopEndpoint=process.env.CSP_DESKTOP_CDP;
  let browser;
  if (desktopEndpoint) {
    const deadline=Date.now()+20_000;
    while (Date.now()<deadline && !browser) {
      try { browser=await chromium.connectOverCDP(desktopEndpoint,{timeout:1000}); }
      catch { await new Promise(resolve=>setTimeout(resolve,250)); }
    }
    assert.ok(browser,'The installed WebView2 browser did not start');
  } else {
    browser=await chromium.launch({channel:'chrome'});
  }
  try {
    const ctx=desktopEndpoint?browser.contexts()[0]:await browser.newContext({serviceWorkers:'block'});
    await ctx.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:41763/')?r.continue():r.abort());
    let page;
    if (desktopEndpoint) {
      page=ctx.pages().find(p=>p.url().startsWith('http://127.0.0.1:41763/')) ||
        ctx.pages()[0] || await ctx.waitForEvent('page',{timeout:10_000});
      await page.waitForURL('http://127.0.0.1:41763/',{timeout:10_000});
      await page.reload();
    } else {
      page=await ctx.newPage();
      await page.goto('http://127.0.0.1:41763/');
    }
    await page.waitForFunction(()=>activeProfile && !profileBusy);
    assert.equal(await page.evaluate(()=>BANK.length),71);
    await require('../tests/judge.cjs').checkJudge('http://127.0.0.1:41763','desktop');
    await page.evaluate(()=>openQuestion(41));
    await page.waitForSelector('[data-run-cpp]:not([hidden])',{timeout:10000});
    assert.match(await page.textContent('[data-judge-status]'),/已就绪/);
    // Navigate to the compiler's first error and invalidate the report on edits.
    await page.fill('#studyCode','int main(){\n  broken_symbol;\n}');
    await page.click('[data-run-cpp]');
    await page.click('[data-jump-line="2"]',{timeout:20000});
    assert.equal(await page.evaluate(()=>{const e=document.querySelector('#studyCode');return e.value.slice(e.selectionStart,e.selectionEnd).trim()}),'broken_symbol;');
    // Verify WA with a direct path to retesting an individual case
    await page.fill('#studyCode','#include <iostream>\nusing namespace std;\nint main(){ cout << 0 << "\\n"; return 0; }');
    await page.click('[data-run-cpp]');
    await page.waitForFunction(()=>/WA · 输出不匹配/.test(document.querySelector('.cpp-judge-report').textContent),null,{timeout:20000});
    assert.match(await page.textContent('.cpp-judge-report'),/第 1 项/);
    await page.click('[data-debug-sample="1"]');
    assert.equal(await page.inputValue('#customJudgeExpected'),'7');
    await page.click('.custom-judge summary');
    // Verify AC verdict with reference C++14 solution for Q41
    const sol=await page.evaluate(()=>byId(41).code);
    await page.fill('#studyCode',sol);
    assert.match(await page.textContent('.cpp-judge-report'),/重新运行/);
    await page.click('[data-run-cpp]');
    await page.waitForFunction(()=>/AC · 样例全部通过/.test(document.querySelector('.cpp-judge-report').textContent),null,{timeout:20000});
    assert.match(await page.textContent('.cpp-judge-report'),/样例通过 2 \/ 2/);
    // Verify security checks on Launcher.cs (missing X-CSP-Judge & cross-site Sec-Fetch-Site)
    const blockedRes=await fetch('http://127.0.0.1:41763/api/judge/run',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code:'int main(){}',cases:[{in:''}]})
    });
    assert.equal(blockedRes.status,403);
    const crossSiteRes=await fetch('http://127.0.0.1:41763/api/judge/run',{
      method:'POST',headers:{'Content-Type':'application/json','X-CSP-Judge':'1','Sec-Fetch-Site':'cross-site'},
      body:JSON.stringify({code:'int main(){}',cases:[{in:''}]})
    });
    assert.equal(crossSiteRes.status,403);
    // Verify large unread stdin (>16KB) into infinite loop cleanly hits TLE without pipe deadlock
    const tleRes=await page.evaluate(async()=>runLocalJudge('int main(){ while(true){} }',[{in:'1 '.repeat(10000),out:''}],600));
    assert.equal(tleRes.status,'TLE');
    // Verify 64-bit integer off-by-1 is strictly WA (not falsely matched by float tolerance)
    const int64Res=await page.evaluate(async()=>runLocalJudge('#include <iostream>\nint main(){ std::cout << 9007199254740992LL << "\\n"; }',[{in:'',out:'9007199254740993'}],2000));
    assert.equal(int64Res.status,'WA');
    // Verify custom stdin execution (and compile cache reuse for unchanged code)
    await page.click('.custom-judge summary');
    await page.fill('#customJudgeInput','3\n2 4 2');
    await page.fill('#customJudgeExpected','');
    await page.click('[data-run-custom-cpp]');
    await page.waitForFunction(()=>/运行完成/.test(document.querySelector('.custom-judge-output').textContent),null,{timeout:20000});
    assert.match(await page.textContent('.custom-judge-output'),/6/);
    await page.fill('#customJudgeExpected','6');
    assert.match(await page.textContent('.custom-judge-output'),/重新运行/);
    await page.click('[data-run-custom-cpp]');
    await page.waitForFunction(()=>/自定义输出符合预期/.test(document.querySelector('.custom-judge-output').textContent),null,{timeout:20000});
    assert.match(await page.textContent('.custom-judge-output'),/已复用编译缓存/);
    await page.click('[data-lv="ok"]');
    assert.match(await page.textContent('#refCodeBlock'),/#include/);
    await page.reload(); await page.waitForFunction(()=>activeProfile && DB.done.includes(41));
    console.log((desktopEndpoint?'Desktop WebView2: ':'Browser: ')+'offline bank, bundled C++14 compiler (AC/WA/CE/TLE/64-bit/256MB-stack/cache/custom stdin and expected output) and saved progress passed');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
