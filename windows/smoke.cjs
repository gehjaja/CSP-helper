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
    await page.click('#insertTemplateBtn');
    assert.match(await page.inputValue('#studyCode'),/#include <bits\/stdc\+\+\.h>/);
    await page.click('[data-lint-cpp]');
    assert.match(await page.textContent('.cpp-lint-report'),/未发现|提示|注意/);
    await page.click('[data-lv="ok"]');
    assert.match(await page.textContent('#refCodeBlock'),/#include/);
    await page.reload(); await page.waitForFunction(()=>activeProfile && DB.done.includes(41));
    console.log((desktopEndpoint?'Desktop WebView2: ':'Browser: ')+'offline bank, C++ tools and saved progress passed');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
