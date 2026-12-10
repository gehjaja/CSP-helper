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
    await page.evaluate(()=>openQuestion(41));
    await page.selectOption('#studyLanguage','python');
    await page.fill('#studyCode','import sys\nn,*h=map(int,sys.stdin.buffer.read().split())\nprint(max(min(h[i:j])*(j-i) for i in range(n) for j in range(i+1,n+1)))');
    await page.getByRole('button',{name:'运行 Python 样例'}).click();
    await page.waitForFunction(()=>document.querySelector('#sampleRunnerMount pre').textContent.includes('公开样例通过 2 / 2'),null,{timeout:60000});
    await page.click('[data-lv="ok"]');
    await page.reload(); await page.waitForFunction(()=>activeProfile && DB.done.includes(41));
    console.log((desktopEndpoint?'Desktop WebView2: ':'Browser: ')+'offline bank, Python samples and saved progress passed');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
