// Run with Node.js and Playwright. Uses a fresh, isolated browser context per scenario.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const bank = { document: { addEventListener(){} } };
vm.createContext(bank); vm.runInContext(script, bank); bank.validateBank();
assert.equal(bank.BANK.length, 71); assert.equal(bank.CHOICE.length, 56);
assert.deepEqual(Array.from(bank.CHOICE.slice(-6), q => q.ans), [1,1,0,2,1,2]);
const legacy = JSON.parse(JSON.stringify(bank.blankDB()));
delete legacy.favorites; delete legacy.history; delete legacy.progress;
legacy.done=[1]; legacy.wrong=[1]; legacy.qstat={1:{a:1,c:0}};
legacy.daily={'2026-11-15':{answered:1,correct:0,seconds:60}};
const server = http.createServer((req,res) => {
  if(req.url==='/downloads/CSP-helper-v1.0.apk'){
    res.setHeader('Content-Type','application/vnd.android.package-archive');
    fs.createReadStream(path.join(root,'downloads','CSP-helper-v1.0.apk')).pipe(res);
    return;
  }
  if(req.url==='/index.html'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
  const assets=['sw.js','icon-192.png','icon-512.png','manifest.webmanifest','cpp-tools.js','custom-bank.js','paper.js','review.js'];
  if(assets.includes(req.url.slice(1))){res.setHeader('Content-Type',req.url.endsWith('.js')?'application/javascript':req.url.endsWith('.png')?'image/png':req.url.endsWith('.webmanifest')?'application/manifest+json':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,req.url.slice(1))));return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end(req.url === '/seed' ? '<!doctype html><title>Test setup</title>' : html);
});
let browser, base, passed=0;
const errors=[];
async function check(name, fn) { await fn(); console.log('PASS',name); passed++; }
async function ready(page) { await page.waitForFunction(() => activeProfile && !profileBusy && document.getElementById('activeProfileName').textContent.includes(activeProfile.name)); }
async function setup(raw) {
  const context = await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
  const page=await context.newPage();await page.goto(base+'/seed');
  if(raw!==undefined) await page.evaluate(raw=>localStorage.setItem('csp_prep_app_v1',raw),raw);
  await page.goto(base);await ready(page);return {context,page};
}
async function go(page, view) { await page.evaluate(view=>go(view),view); }
async function open(page,id) { await page.evaluate(id=>openQuestion(id),id); }
async function read(page) { return page.evaluate(()=>({id:activeProfile.id,db:DB,progress:captureProgress(),writable:profileWritable,key:KEY})); }
async function create(page,name) { await go(page,'me');await page.fill('#profileName',name);await page.click('#btnCreateProfile');await page.waitForFunction(name=>activeProfile.name===name&&!profileBusy,name);return (await read(page)).id; }
async function select(page,id) { await go(page,'me');await page.selectOption('#profileSelect',id);await page.waitForFunction(id=>activeProfile.id===id&&!profileBusy,id); }
async function importData(page,data) {
  page.once('dialog',dialog=>dialog.accept());
  await page.setInputFiles('#fileInput',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await page.waitForFunction(()=>document.getElementById('toast').textContent==='导入成功');
}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL || 'chrome'});
  await check('Header release links fit on mobile and profile APK keeps its fallback',async()=>{
    const {page,context}=await setup();
    const githubUrl='https://raw.githubusercontent.com/gehjaja/CSP-helper/c96eb99dc744e01069579acfe393206768305f34/downloads/CSP-helper-v1.0.apk';
    let requests=0;
    await page.route(githubUrl,route=>{
      requests++;
      if(requests===2) return route.abort();
      return route.fulfill({path:path.join(root,'downloads','CSP-helper-v1.0.apk'),contentType:'application/octet-stream'});
    });
    const links=page.getByRole('navigation',{name:'下载安装包'}).getByRole('link');
    await page.setViewportSize({width:320,height:844});
    for(const [i,filename] of ['v1.3.0/CSP-helper-Windows-v1.3-Setup.exe','v1.0.0/CSP-helper-v1.0.apk'].entries()){
      assert.equal(await links.nth(i).getAttribute('href'),'https://github.com/gehjaja/CSP-helper/releases/download/'+filename);
      const box=await links.nth(i).boundingBox();
      assert.ok(box && box.x>=0 && box.x+box.width<=320 && box.y<80);
    }
    await go(page,'me');
    for(const attempt of [1,2]){
      const link=page.getByRole('link',{name:'下载安卓版 APK',exact:true});
      const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
      assert.equal(requests,attempt);
      assert.ok(attempt===1?download.url().startsWith('blob:'):download.url()===base+'/downloads/CSP-helper-v1.0.apk');
      assert.equal(download.suggestedFilename(),'CSP备考助手-v1.0.apk');
      const bytes=fs.readFileSync(await download.path());
      assert.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'),
        '6671ef30302c708cbb87152c877bbf8fa0fd55f40e4a8b2e65b7dce8c0d4bb86');
    }
    await context.close();
  });
  await check('Android home opens install instructions and consumes each browser prompt once',async()=>{
    const context=await browser.newContext({viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36'});
    const page=await context.newPage();
    // Exercise both browser paths independently of the host Chrome install policy.
    await page.addInitScript(()=>window.addEventListener('beforeinstallprompt',event=>{
      if(event.isTrusted){event.preventDefault();event.stopImmediatePropagation();}
    },true));
    await page.goto(base);await ready(page);
    const home=page.locator('#installFromHome');
    assert.ok(await home.isVisible());
    await home.click();
    assert.ok(await page.locator('#androidSteps ol').isVisible());
    assert.equal(await page.locator('#installNative').isVisible(),false);
    for(const outcome of ['dismissed','accepted']){
      await go(page,'home');
      await page.evaluate(outcome=>{
        const event=new Event('beforeinstallprompt',{cancelable:true});
        event.prompt=async()=>{window.promptCalls=(window.promptCalls||0)+1;};
        event.userChoice=Promise.resolve({outcome});
        window.dispatchEvent(event);
      },outcome);
      await home.click();
      assert.match(await page.textContent('#installStatus'),outcome==='dismissed'?/已取消/:/已确认/);
      assert.equal(await page.locator('#installNative').isVisible(),false);
    }
    assert.equal(await page.evaluate(()=>window.promptCalls),2);
    await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
    assert.match(await page.textContent('#installStatus'),/已安装/);
    await go(page,'home');assert.equal(await home.isVisible(),false);
    await context.close();
  });
  await check('legacy migration preserves original bytes and creates only one profile',async()=>{
    const raw=JSON.stringify(legacy);const {context,page}=await setup(raw);
    const first=await read(page);assert.deepEqual(first.db.done,[1]);assert.equal(first.db.daily['2026-11-15'].seconds,60);
    assert.equal(await page.evaluate(()=>localStorage.getItem(LEGACY_KEY)),raw);
    await page.reload();await ready(page);assert.equal((await read(page)).id,first.id);
    assert.equal(await page.evaluate(()=>listProfiles().length),1);await context.close();
  });
  await check('two profiles isolate answers, favorites, settings, history, statistics and checkpoints',async()=>{
    const {context,page}=await setup();const a=(await read(page)).id;
    await open(page,1);await page.click('[data-favorite="1"]');await page.click('[data-lv="mid"]');
    await open(page,'c1');await page.click('[data-opt="0"]');
    assert.equal((await read(page)).db.history.length,2);
    await page.reload();await ready(page);
    assert.equal((await read(page)).progress.choice.revealed,true);assert.equal((await read(page)).db.history.length,2);
    assert.equal(await page.locator('[data-opt="0"]').isDisabled(),true);
    const b=await create(page,'用户 B');assert.notEqual(a,b);assert.equal((await read(page)).db.history.length,0);
    await page.fill('#targetScore','300');await page.locator('#targetScore').dispatchEvent('change');
    await open(page,'c2');await page.click('[data-opt="2"]');await page.click('[data-favorite="c2"]');
    await page.evaluate(()=>practiceNew());await page.click('[data-lv="ok"]');await page.click('#btnNext');
    const bBefore=await read(page);assert.equal(bBefore.progress.practice.idx,1);
    await select(page,a);let state=await read(page);
    assert.deepEqual(state.db.wrong,[1,'c1']);assert.deepEqual(state.db.favorites,[1]);assert.equal(state.db.settings.targetScore,'');
    assert.equal(state.db.history.length,2);assert.equal(state.db.qstat.c1.c,0);
    await go(page,'practice');assert.equal((await read(page)).progress.practice.level,'mid');
    await select(page,b);state=await read(page);
    assert.deepEqual(state.db.wrong,[]);assert.deepEqual(state.db.favorites,['c2']);assert.equal(state.db.settings.targetScore,'300');
    assert.equal(state.db.history.length,2);assert.equal(state.db.qstat.c2.c,1);
    await go(page,'practice');assert.equal((await read(page)).progress.practice.idx,1);
    await page.reload();await ready(page);assert.equal((await read(page)).id,b);
    assert.equal((await read(page)).progress.practice.idx,1);assert.equal((await read(page)).progress.practice.level,'');
    await page.click('[data-lv="no"]');await page.reload();await ready(page);
    assert.equal((await read(page)).progress.practice.level,'no');assert.equal((await read(page)).db.history.length,3);
    if(process.env.QA_DIR) await page.screenshot({path:path.join(process.env.QA_DIR,'mobile-practice.png'),fullPage:true});
    await context.close();
  });
  await check('closing and reopening restores selected profile and answered question without double counting',async()=>{
    const {context,page}=await setup();await create(page,'重开测试');await open(page,'c3');await page.click('[data-opt="1"]');
    const id=(await read(page)).id;await page.close();const reopened=await context.newPage();await reopened.goto(base);await ready(reopened);
    const state=await read(reopened);assert.equal(state.id,id);assert.equal(state.progress.choice.chosen,1);assert.equal(state.progress.choice.revealed,true);assert.equal(state.db.history.length,1);
    await reopened.click('#btnCNext');assert.equal((await read(reopened)).progress.choice.idx,1);
    await reopened.reload();await ready(reopened);assert.equal(await reopened.evaluate(()=>practice.sessionStart),0);
    await context.close();
  });
  await check('elapsed study time is credited only to the outgoing profile',async()=>{
    const {context,page}=await setup();const a=(await read(page)).id;const b=await create(page,'计时用户');await select(page,a);await open(page,1);
    await page.evaluate(()=>{practice.sessionStart=Date.now()-120000;});await select(page,b);
    assert.equal(await page.evaluate(()=>totalSeconds()),0);
    const seconds=await page.evaluate(id=>Object.values(JSON.parse(localStorage.getItem(PROFILE_PREFIX+id)).data.daily).reduce((s,r)=>s+r.seconds,0),a);
    assert.ok(seconds>=120&&seconds<125);await context.close();
  });
  await check('invalid backups and failed reset cannot replace saved records',async()=>{
    const {context,page}=await setup();await open(page,1);await page.click('[data-lv="no"]');await go(page,'me');
    const raw=await page.evaluate(()=>localStorage.getItem(KEY));
    const bad=JSON.parse(JSON.stringify(legacy));bad.qstat[1].c=2;
    await page.setInputFiles('#fileInput',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
    await page.waitForFunction(()=>document.getElementById('toast').textContent.startsWith('导入失败'));
    assert.equal(await page.evaluate(()=>localStorage.getItem(KEY)),raw);
    await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===KEY)throw Error('quota');return originalSetItem.call(this,key,value);};});
    page.once('dialog',d=>d.accept());await page.click('#btnReset');
    assert.equal((await read(page)).db.history.length,1);assert.equal(await page.evaluate(()=>localStorage.getItem(KEY)),raw);
    await page.evaluate(()=>{Storage.prototype.setItem=originalSetItem;});await context.close();
  });
  await check('imports and resets affect only the current profile; backup identity cannot redirect writes',async()=>{
    const {context,page}=await setup();const a=(await read(page)).id;await open(page,1);await page.click('[data-lv="no"]');
    await go(page,'me');const downloadPromise=page.waitForEvent('download');await page.click('#btnExport');const download=await downloadPromise;
    const backup=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(backup.user.id,a);assert.equal(backup.data.history.length,1);
    const b=await create(page,'导入目标');const aRaw=await page.evaluate(id=>localStorage.getItem(PROFILE_PREFIX+id),a);
    await importData(page,backup);assert.equal((await read(page)).id,b);assert.equal((await read(page)).db.history.length,1);
    assert.equal(await page.evaluate(id=>localStorage.getItem(PROFILE_PREFIX+id),a),aRaw);
    await go(page,'me');page.once('dialog',d=>d.accept());await page.click('#btnReset');
    assert.equal((await read(page)).db.history.length,0);assert.equal((await read(page)).id,b);
    assert.equal(await page.evaluate(id=>localStorage.getItem(PROFILE_PREFIX+id),a),aRaw);
    await importData(page,legacy);assert.deepEqual((await read(page)).db.done,[1]);assert.equal((await read(page)).id,b);
    await context.close();
  });
  await check('async file import is cancelled when the user switches profiles',async()=>{
    const {context,page}=await setup();const a=(await read(page)).id;const b=await create(page,'另一个用户');await select(page,a);
    await page.evaluate(()=>{window.NativeReader=FileReader;window.FileReader=class{readAsText(){window.pendingReader=this;}};});
    await page.setInputFiles('#fileInput',{name:'slow.json',mimeType:'application/json',buffer:Buffer.from('{}')});
    await select(page,b);
    await page.evaluate(data=>{pendingReader.result=JSON.stringify(data);pendingReader.onload();window.FileReader=NativeReader;},legacy);
    assert.deepEqual((await read(page)).db.done,[]);assert.match(await page.locator('#toast').textContent(),/导入已取消/);
    await context.close();
  });
  await check('same-profile second tab is read only; different profiles can work concurrently',async()=>{
    const {context,page}=await setup();const a=(await read(page)).id;await open(page,1);
    const other=await context.newPage();await other.goto(base);await ready(other);assert.equal((await read(other)).id,a);assert.equal((await read(other)).writable,false);
    await open(other,2);await other.click('[data-lv="ok"]');assert.equal((await read(other)).db.history.length,0);
    const b=await create(other,'并行用户');assert.notEqual(b,a);assert.equal((await read(other)).writable,true);
    await open(other,'c4');await other.click('[data-opt="1"]');
    await page.click('[data-lv="no"]');assert.equal((await read(page)).id,a);assert.deepEqual((await read(page)).db.done,[1]);
    assert.deepEqual((await read(other)).db.done,['c4']);
    await page.reload();await ready(page);assert.equal((await read(page)).id,a);
    await page.close();await select(other,a);assert.equal((await read(other)).writable,true);assert.deepEqual((await read(other)).db.done,[1]);
    await context.close();
  });
  await check('simultaneous first visits migrate once, retaining original legacy data',async()=>{
    const {context,page}=await setup(JSON.stringify(legacy));
    await page.goto(base+'/seed');await page.evaluate(()=>{for(const key of Object.keys(localStorage))if(key!=='csp_prep_app_v1')localStorage.removeItem(key);sessionStorage.clear();});
    const other=await context.newPage();await Promise.all([page.goto(base),other.goto(base)]);await Promise.all([ready(page),ready(other)]);
    assert.equal((await read(page)).id,(await read(other)).id);assert.equal(await page.evaluate(()=>listProfiles().length),1);
    assert.equal(await page.evaluate(()=>localStorage.getItem(LEGACY_KEY)),JSON.stringify(legacy));await context.close();
  });
  await check('damaged legacy records remain recoverable and cannot be silently overwritten',async()=>{
    const {context,page}=await setup('{broken');assert.equal(await page.evaluate(()=>storageReadFailed),true);
    const original=await page.evaluate(()=>localStorage.getItem(KEY));await open(page,1);await page.click('[data-lv="ok"]');
    assert.equal(await page.evaluate(()=>localStorage.getItem(KEY)),original);assert.equal(await page.evaluate(()=>localStorage.getItem(LEGACY_KEY)),'{broken');
    await go(page,'me');await importData(page,legacy);assert.equal(await page.evaluate(()=>storageReadFailed),false);assert.deepEqual((await read(page)).db.done,[1]);
    await context.close();
  });
  await check('quota failure blocks switching away from unsaved records and preserves other profiles',async()=>{
    const {context,page}=await setup();const a=(await read(page)).id;const b=await create(page,'空间测试');await select(page,a);
    const bRaw=await page.evaluate(id=>localStorage.getItem(PROFILE_PREFIX+id),b);
    await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===KEY)throw new DOMException('full','QuotaExceededError');return originalSetItem.call(this,key,value);};});
    await open(page,1);await page.click('[data-lv="no"]');assert.equal((await read(page)).db.history.length,1);
    await page.evaluate(id=>activateProfile(id),b);assert.equal((await read(page)).id,a);
    assert.equal(await page.evaluate(id=>localStorage.getItem(PROFILE_PREFIX+id),b),bRaw);
    await page.evaluate(()=>{Storage.prototype.setItem=originalSetItem;saveDB();});await page.reload();await ready(page);
    assert.equal((await read(page)).db.history.length,1);await context.close();
  });
  await check('all 127 questions render, score once, and appear in correct history with no page overflow',async()=>{
    const {context,page}=await setup();
    for(const q of bank.BANK){ await open(page,q.id);assert.match(await page.locator('.prob-title').textContent(),new RegExp(q.title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));await page.click('[data-lv="ok"]'); }
    for(const q of bank.CHOICE){ await open(page,q.id);await page.click('[data-opt="'+q.ans+'"]');assert.match(await page.locator('#choiceBody .a-title').textContent(),/答对了/); }
    const state=await read(page);assert.equal(state.db.history.length,127);assert.equal(state.db.done.length,127);assert.equal(state.db.wrong.length,0);
    assert.equal(new Set(state.db.history.map(r=>r.id)).size,127);
    await go(page,'stats');assert.equal(await page.locator('#historyBody [data-history]').count(),20);await page.click('#historyLast');assert.equal(await page.locator('#historyBody [data-history]').count(),7);
    for(const view of ['home','bank','me','practice','choice','stats','wrong']){
      await go(page,view);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),view+' mobile overflow');
    }
    if(process.env.QA_DIR){await go(page,'me');await page.screenshot({path:path.join(process.env.QA_DIR,'mobile-profiles.png'),fullPage:true});}
    await page.setViewportSize({width:1280,height:900});await go(page,'bank');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await context.close();
  });
  await check('C++14 templates, pitfall linter, OJ records and legacy Python backups isolate per profile',async()=>{
    const {page,context}=await setup();
    await open(page,41);
    await page.selectOption('#cppTemplateSel','prefix');
    await page.click('#insertTemplateBtn');
    assert.match(await page.inputValue('#studyCode'),/vector<long long>/);
    await page.click('[data-lint-cpp]');
    assert.match(await page.textContent('.cpp-lint-report'),/未发现常见 C\+\+ 失分坑点/);
    await page.fill('#studyCode','#include <bits/stdc++.h>\nusing namespace std;\nint main(){ int a[200000]; int n; cin >> n; cout << n << endl; return 0; }');
    await page.click('[data-lint-cpp]');
    const lintText=await page.textContent('.cpp-lint-report');
    assert.match(lintText,/未关闭流同步/);assert.match(lintText,/endl/);assert.match(lintText,/200000/);assert.match(lintText,/32 位 int/);
    await page.click('[data-lv="ok"]');await go(page,'home');assert.equal(await page.textContent('#kAcc'),'0');
    await open(page,41);await page.selectOption('#ojVerdict','accepted');await page.fill('#ojReceipt','run-42');
    await page.fill('#programNotes','注意等高柱');await page.fill('#studyCode','// C++ draft');
    await page.reload();await ready(page);assert.equal(await page.inputValue('#ojReceipt'),'run-42');
    assert.equal(await page.inputValue('#studyCode'),'// C++ draft');
    await go(page,'home');assert.equal(await page.textContent('#kAcc'),'1');
    const a=(await read(page)).id;await create(page,'独立草稿');await open(page,41);
    assert.equal(await page.inputValue('#programNotes'),'');assert.equal(await page.inputValue('#ojVerdict'),'none');
    // Verify importing an older backup containing python/language:"python" fields remains compatible.
    const legacyWithPy=JSON.parse(JSON.stringify(bank.blankDB()));
    legacyWithPy.work={41:{notes:'旧版笔记',cpp:'// legacy cpp',python:'print(1)',language:'python',verdict:'partial',receipt:'#old',seconds:15}};
    await go(page,'me');await importData(page,legacyWithPy);
    await open(page,41);assert.equal(await page.inputValue('#studyCode'),'// legacy cpp');
    assert.equal(await page.inputValue('#programNotes'),'旧版笔记');
    await select(page,a);await open(page,41);assert.equal(await page.inputValue('#programNotes'),'注意等高柱');
    assert.equal(await page.inputValue('#studyCode'),'// C++ draft');
    await context.close();
  });
  await check('mixed wrong queue resumes the answered step after reload and counts repeated misses',async()=>{
    const {page,context}=await setup();
    for(let i=0;i<2;i++){await open(page,1);await page.click('[data-lv="no"]');}
    await open(page,'c1');await page.click('[data-opt="0"]');await go(page,'wrong');
    assert.match(await page.textContent('#wrongBody'),/自评未做出 2 次/);
    await page.click('#startWrong');await page.click('[data-lv="ok"]');await page.reload();await ready(page);
    await go(page,'wrong');await page.click('#startWrong');await page.click('#btnNext');await page.click('[data-opt="'+bank.CHOICE[0].ans+'"]');await page.click('#btnCNext');
    const {db}=await read(page);assert.equal(db.reviewQueue,null);assert.equal(db.wrong.length,0);assert.equal(db.history.length,5);
    await go(page,'stats');assert.match(await page.textContent('#totalStats'),/首次作答（有明细）0 \/ 1/);
    assert.match(await page.textContent('#totalStats'),/重复作答（有明细）1 \/ 1/);
    await context.close();
  });
  await check('daily resume survives reload, cancelled navigation and midnight, then completes exactly once',async()=>{
    const {page,context}=await setup();
    await page.click('#startDaily');await page.click('[data-lv="ok"]');await page.click('#btnNext');
    const original=(await read(page)).db.reviewQueue;
    await go(page,'home');await page.reload();await ready(page);
    assert.equal(await page.isVisible('#resumeOtherReview'),false);
    assert.match(await page.textContent('#startDaily'),/继续今日复习/);
    assert.match(await page.textContent('#dailyStatus'),/第 2 \/ 3 题/);
    assert.match(await page.textContent('#todayReview'),/已作答/);
    for(const selector of ['#startPractice','#replaceDaily']){
      page.once('dialog',d=>d.dismiss());await page.click(selector);
      assert.deepEqual((await read(page)).db.reviewQueue,original);
    }
    await page.evaluate(()=>{const day=dkey(shiftDay(new Date(),-1));DB.dailyPlan.day=DB.reviewQueue.day=day;saveDB();});
    await page.reload();await ready(page);assert.match(await page.textContent('#dailyStatus'),/跨天/);
    await page.click('#startDaily');assert.equal(await page.textContent('.prob-title'),bank.BANK.find(q=>q.id===original.ids[1]).title);
    assert.match(await page.textContent('#practiceBody'),/后面还有 1 题/);
    await page.click('#skipPractice');await page.click('[data-lv="mid"]');await page.click('#btnNext');
    let state=await read(page);assert.equal(state.db.history.length,2);assert.equal(state.db.reviewQueue,null);
    assert.equal(state.db.dailyPlan.day,original.day);assert.deepEqual(state.db.dailyPlan.steps,{});
    await page.click('#startDaily');await page.click('#skipPractice');await go(page,'home');
    page.once('dialog',d=>d.accept());await page.click('#startPractice');
    assert.equal((await read(page)).db.reviewQueue,null);await go(page,'home');
    assert.match(await page.textContent('#todayReview'),/已跳过/);
    await page.click('#startDaily');assert.equal((await read(page)).db.reviewQueue.pos,1);
    await page.click('#skipPractice');await page.click('#skipPractice');
    assert.equal(await page.isDisabled('#startDaily'),true);
    const previous=(await read(page)).db.dailyPlan.ids;
    await page.click('#replaceDaily');state=await read(page);
    assert.equal(new Set(state.db.dailyPlan.ids).size,3);assert.ok(state.db.dailyPlan.ids.every(id=>!previous.includes(id)));
    await context.close();
  });
  await check('daily replacements rotate across reload, profiles and pool exhaustion',async()=>{
    const {page,context}=await setup(), firstProfile=(await read(page)).id;
    const initial=(await read(page)).db.dailyPlan.ids;
    const seen=new Set(initial);
    let previous=initial;
    for(let batch=1;batch<=44;batch++){
      if(batch===4){await page.reload();await ready(page);}
      if(batch===8){
        await create(page,'独立轮换');await go(page,'home');
        assert.deepEqual((await read(page)).db.dailyPlan.ids,initial);
        await select(page,firstProfile);await go(page,'home');
      }
      await page.click('#replaceDaily');
      const ids=(await read(page)).db.dailyPlan.ids;
      assert.equal(new Set(ids).size,3);
      assert.ok(ids.every(id=>!previous.includes(id)));
      assert.equal(ids.filter(id=>!seen.has(id)).length,Math.min(3,127-seen.size));
      ids.forEach(id=>seen.add(id));previous=ids;
    }
    assert.equal(seen.size,127);
    await page.evaluate(()=>{DB.dailyPlan.day=dkey(shiftDay(new Date(),-1));go('home');});
    assert.deepEqual((await read(page)).db.dailyPlan.ids,initial);
    await context.close();
  });
  await check('daily mistakes cool down across dates, legacy totals qualify for spaced review',async()=>{
    const {page,context}=await setup();
    const results=await page.evaluate(()=>{
      DB.qstat.c2={a:2,c:1};DB.done=BANK.map(q=>q.id);DB.wrong=[1];
      const dates=[0,1,2,3].map(n=>dkey(shiftDay(new Date(),n)));
      const original=today,groups=[];
      try{
        for(const day of dates){
          today=()=>day;
          DB.dailyPlan=null;renderDailyReview();groups.push(DB.dailyPlan.ids);
        }
      }finally{today=original;}
      return {groups,due:dueChoices()};
    });
    assert.ok(results.due.includes('c2'));
    assert.deepEqual(results.groups.map(ids=>ids.includes(1)),[true,false,false,true]);
    assert.ok(results.groups.every(ids=>new Set(ids).size===3));
    await context.close();
  });
  await check('mock clock, backup reminder, rename and delete are profile-scoped',async()=>{
    const {page,context}=await setup();const a=(await read(page)).id;
    await page.click('#paperAction');
    assert.equal(await page.locator('[data-paper-question]:disabled').count(),5);
    assert.equal(await page.locator('#paperPanel a').count(),5);
    await page.fill('[data-score="2"]','70');await page.locator('[data-score="2"]').dispatchEvent('change');
    await page.reload();await ready(page);assert.equal(await page.inputValue('[data-score="2"]'),'70');assert.match(await page.textContent('#paperClock'),/剩余/);
    await page.evaluate(()=>{DB.paper.start-=4*3600000;DB.lastExportDay=dkey(shiftDay(new Date(),-45));go('home');});
    assert.equal(await page.locator('[data-paper-question]:disabled').count(),0);
    assert.match(await page.textContent('#paperClock'),/模拟结束/);assert.match(await page.textContent('#backupStatus'),/45 天/);
    const b=await create(page,'临时档案');await go(page,'home');assert.equal(await page.locator('[data-score]').count(),0);
    assert.match(await page.textContent('#backupStatus'),/尚无导出/);await go(page,'me');await page.fill('#renameInput','改名测试');await page.click('#renameProfile');
    await page.reload();await ready(page);assert.match(await page.textContent('#activeProfileName'),/改名测试/);
    page.once('dialog',d=>d.accept());await page.click('#deleteProfile');await page.waitForFunction(id=>activeProfile.id===id&&!profileBusy,a);
    assert.equal(await page.evaluate(id=>localStorage.getItem(PROFILE_PREFIX+id),b),null);await go(page,'home');assert.match(await page.textContent('#paperTotal'),/70 分/);
    await context.close();
  });
  await check('idle time stops at two minutes and daily recommendations pick overdue mistakes',async()=>{
    const {page,context}=await setup();await open(page,42);
    const seconds=await page.evaluate(()=>{
      practice.sessionStart=lastStudyActivity=Date.now()-5*60000;
      flushSession();resumeStudyTimer();
      return [DB.work[42].seconds,practice.sessionStart];
    });
    assert.deepEqual(seconds,[120,0]);
    await open(page,'c1');await page.click('[data-opt="0"]');await open(page,'c2');await page.click('[data-opt="'+bank.CHOICE[1].ans+'"]');
    await page.evaluate(()=>{
      const yesterday=shiftDay(new Date(),-1).toISOString();
      DB.history.forEach(r=>r.at=yesterday);DB.dailyPlan=null;go('home');
    });
    assert.equal((await read(page)).db.dailyPlan.ids[0],'c1');
    await go(page,'choice');assert.match(await page.textContent('#choiceReviewInfo'),/到期 1 题/);
    await page.click('#startSpaced');assert.equal((await read(page)).db.reviewQueue.ids[0],'c1');
    await page.click('[data-opt="'+bank.CHOICE[0].ans+'"]');await page.click('#btnCNext');await go(page,'choice');
    assert.equal(await page.isDisabled('#startSpaced'),true);await context.close();
  });
  await check('mobile practice restores the ordinary group after a single question and revises one event',async()=>{
    const {page,context}=await setup();
    await page.click('#startPractice');
    await page.click('#skipPractice');
    const before=(await read(page)).progress.practice;
    assert.equal(before.idx,1);assert.equal((await read(page)).db.history.length,0);
    await go(page,'bank');await page.selectOption('#bankType','t3');
    assert.equal(await page.locator('#bankResults [data-question]').count(),20);
    await page.selectOption('#bankType','all');await page.locator('[data-question="1"]').click();
    await page.click('[data-lv="no"]');await page.reload();await ready(page);
    await page.getByLabel('修改本次自评').selectOption('ok');
    let state=await read(page);assert.equal(state.db.history.length,1);
    assert.deepEqual(state.db.qstat[1],{a:1,c:1});assert.deepEqual(state.db.wrong,[]);
    assert.ok(await page.locator('#refCodeBlock .tok-kw').count()>0);
    assert.equal(await page.textContent('#refCodeBlock'),bank.byId(1).code);
    await page.click('#btnNext');await page.click('#btnAgain');
    assert.equal((await read(page)).progress.practice.ids.length,1);
    await go(page,'home');await page.click('#startPractice');
    state=await read(page);assert.deepEqual(state.progress.practice.ids,before.ids);assert.equal(state.progress.practice.idx,1);
    await page.evaluate(()=>{practice.sessionStart=Date.now()-10000;go('home');});assert.equal(await page.textContent('#kMin + small'),'秒');
    for(const width of [320,768]){
      await page.setViewportSize({width,height:844});await go(page,'practice');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await context.close();
  });
  await check('offline relaunch restores the same profile, question, highlighted C++14 reference and C++ tools',async()=>{
    const {page,context}=await setup();await open(page,42);await page.click('[data-lv="mid"]');
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);await page.reload();await ready(page);
    assert.equal((await read(page)).progress.practice.level,'mid');
    assert.ok(await page.locator('#refCodeBlock .tok-kw').count()>0);
    assert.equal(await page.textContent('#refCodeBlock'),bank.byId(42).code);
    await page.click('#insertTemplateBtn');await page.click('[data-lint-cpp]');
    assert.match(await page.textContent('.cpp-lint-report'),/未发现常见 C\+\+ 失分坑点/);
    await page.fill('#programNotes','offline');await page.reload();await ready(page);
    assert.equal(await page.inputValue('#programNotes'),'offline');await context.close();
  });
  await check('daily mix after finishing all basic problems, position labels and local mock navigation',async()=>{
    const {context,page}=await setup();
    await page.evaluate(()=>{
      DB.done=BANK.filter(q=>questionSlot(q)<=2).map(q=>q.id);
      DB.wrong=[]; DB.dailyPlan=null; go('home');
    });
    const slots=()=>page.evaluate(()=>DB.dailyPlan.ids.map(id=>questionSlot(byId(id))));
    const mix=await slots();
    assert.equal(mix.filter(n=>n<=2).length,2);assert.ok(mix.includes(3));
    await page.reload();await ready(page);assert.deepEqual(await slots(),mix);
    await page.evaluate(()=>{DB.dailyPlan=null;DB.wrong=[42,51];go('home');});
    assert.equal((await slots()).filter(n=>n>=3).length,1);
    assert.equal(await page.locator('#todayReview .slot-badge').count(),3);
    assert.equal(await page.locator('[data-paper-question]').count(),5);
    await page.click('[data-paper-question="51"]');
    assert.match(await page.textContent('#practiceBody .slot-badge'),/T3.*2024/);
    await go(page,'wrong');assert.match(await page.textContent('#wrongBody'),/T5/);
    await go(page,'bank');await page.selectOption('#bankType','t3');await page.selectOption('#bankOrder','slot');
    assert.match(await page.textContent('#bankType option[value=t4]'),/T4（6 道）/);
    assert.match(await page.textContent('#bankResults'),/早期题（2014）/);
    assert.equal(await page.locator('#bankResults [data-question]').first().getAttribute('data-question'),'53');
    for(const [slot, titles] of [['t4',['十滴水','通讯延迟']], ['t5',['文件夹合并','最佳文章']]]){
      await page.selectOption('#bankType',slot);
      assert.equal(await page.locator('#bankResults [data-question]').count(),6);
      for(const title of titles) assert.ok((await page.textContent('#bankResults')).includes(title));
    }
    await page.selectOption('#bankType','all');await page.fill('#bankQuery','202406');
    assert.equal(await page.locator('#bankResults [data-question]').count(),5);
    await context.close();
  });
  await check('multi-paper 202406 mock, C++14 editor shortcuts, STL dialog, incremental updates, filters and 3-state theme',async()=>{
    const {context,page}=await setup();
    await page.selectOption('#paperSelect','202406');
    assert.match(await page.textContent('#paperPanel'),/2024 年 6 月 CSP/);
    await page.click('#paperAction');
    await page.fill('[data-score="0"]','100');await page.locator('[data-score="0"]').dispatchEvent('change');
    await page.reload();await ready(page);
    assert.match(await page.textContent('#paperPanel'),/2024 年 6 月 CSP/);
    assert.equal(await page.inputValue('[data-score="0"]'),'100');
    await open(page,41);
    await page.selectOption('#cppTemplateSel','dijkstra');
    await page.click('#insertTemplateBtn');
    assert.match(await page.inputValue('#studyCode'),/priority_queue/);
    await page.fill('#studyCode','int main() {');await page.focus('#studyCode');
    await page.keyboard.press('End');await page.keyboard.press('Enter');await page.keyboard.type('return 0;');
    assert.equal(await page.inputValue('#studyCode'),'int main() {\n    return 0;');
    await page.keyboard.press('Shift+Tab');assert.equal(await page.inputValue('#studyCode'),'int main() {\nreturn 0;');
    await page.click('[data-lint-cpp]');
    assert.match(await page.textContent('.cpp-lint-report'),/缺少 #include/);
    await page.fill('#studyCode','#include <bits/stdc++.h>\nusing namespace std;\nint main(){\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}');
    assert.equal(await page.getAttribute('.cpp-lint-report','data-stale'),'true');
    await page.click('[data-lint-cpp]');
    assert.equal(await page.getAttribute('.cpp-lint-report','data-stale'),null);
    assert.match(await page.textContent('.cpp-lint-report'),/未发现常见 C\+\+ 失分坑点/);
    // Incremental favorite & assess keep the study panel and lint report intact
    await page.click('[data-favorite="41"]');await page.click('[data-lv="mid"]');
    assert.match(await page.textContent('.cpp-lint-report'),/未发现常见 C\+\+ 失分坑点/);
    // STL cheatsheet modal dialog opens, highlights code blocks, and closes cleanly
    await page.click('[data-open-stl]');
    assert.equal(await page.evaluate(()=>document.getElementById('stlDialog').open),true);
    assert.ok(await page.locator('#stlDialog .stl-card pre .tok-kw').count()>0);
    await page.click('#stlDialog button[type="submit"]');
    assert.equal(await page.evaluate(()=>document.getElementById('stlDialog').open),false);
    await page.selectOption('#ojVerdict','accepted');
    await go(page,'choice');await page.keyboard.press('a');assert.equal(await page.locator('[data-opt="0"]').isDisabled(),true);
    await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>choice.idx),1);
    await page.click('#btnPrevChoice');assert.equal(await page.evaluate(()=>choice.idx),0);
    await go(page,'home');await page.click('[data-weak-cat]');
    assert.equal(await page.evaluate(()=>currentView),'bank');assert.equal(await page.inputValue('#bankStatus'),'wrong');
    await page.selectOption('#bankCat','all');await page.selectOption('#bankStatus','ac');
    assert.equal(await page.locator('#bankResults [data-question]').count(),1);
    await go(page,'me');await page.selectOption('#themeSelect','dark');
    assert.equal(await page.getAttribute('meta[name="color-scheme"]','content'),'dark');
    await page.reload();await ready(page);
    assert.equal(await page.getAttribute('meta[name="color-scheme"]','content'),'dark');
    await page.selectOption('#themeSelect','system');
    assert.equal(await page.getAttribute('meta[name="color-scheme"]','content'),'light dark');
    await context.close();
  });
  await check('custom editor and pending JSON belong only to the active profile',async()=>{
    const {context,page}=await setup();
    const first=(await read(page)).id;
    await go(page,'custom');
    await page.click('#btnLoadDemoPack');
    await page.locator('[data-custom-edit]').first().click();
    await page.fill('#cfProgTitle','Private draft A');
    await page.fill('#customJsonPaste','Private pack A');
    await page.check('#cfImportReplace');
    await create(page,'B');
    await go(page,'custom');
    assert.equal(await page.inputValue('#cfProgTitle'),'');
    assert.equal(await page.inputValue('#customJsonPaste'),'');
    assert.ok(await page.isChecked('#cfImportMerge'));
    assert.ok(await page.isHidden('#customCancelEdit'));
    await page.click('#btnLoadDemoPack');
    const original=(await read(page)).db.customBank[0].title;
    await page.fill('#cfProgTitle','Draft B');
    await go(page,'bank');
    await go(page,'custom');
    assert.equal(await page.inputValue('#cfProgTitle'),'Draft B');
    await select(page,first);
    await go(page,'custom');
    assert.equal(await page.inputValue('#cfProgTitle'),'');
    assert.equal((await read(page)).db.customBank[0].title,original);
    await context.close();
  });
  await check('custom question studio supports UI CRUD, JSON packs, full workflow integration, profile isolation and clean deletion',async()=>{
    const {context,page}=await setup();
    await go(page,'custom');
    assert.match(await page.textContent('#customCountSummary'),/0 道自定义题/);
    // Validate empty submit is blocked with accessible inline error
    await page.click('#customSubmitBtn');
    assert.equal(await page.locator('#customFormError').isVisible(),true);
    // Create custom C++14 programming question via form
    await page.fill('#cfProgTitle','校园区间求和');
    await page.fill('#cfProgCat','线段树专题');
    await page.selectOption('#cfProgSlot','3');
    await page.fill('#cfProgSource','洛谷 P3372');
    await page.fill('#cfProgUrl','https://www.luogu.com.cn/problem/P3372');
    await page.fill('#cfProgDesc','维护长度 n <= 10^5 的序列，元素 <= 10^9，支持区间求和。');
    await page.fill('#cfProgInput','第一行 n, q');
    await page.fill('#cfProgOutput','每次询问一行整数');
    await page.fill('#customSamplesBox [data-sample-in]','3 1\n1 2 3\n1 3');
    await page.fill('#customSamplesBox [data-sample-out]','6');
    await page.fill('#cfProgHint','使用 long long 防止 64 位溢出');
    await page.fill('#cfProgCode','#include <iostream>\nusing namespace std;\nint main(){ long long x=0; cout<<x<<"\\n"; return 0; }');
    await page.click('#customSubmitBtn');
    assert.match(await page.textContent('#customCountSummary'),/1 道自定义题/);
    // Verify custom question shows in bank filter & opens seamlessly in practice
    await go(page,'bank');
    await page.selectOption('#bankType','custom');
    assert.equal(await page.locator('#bankResults [data-question]').count(),1);
    await page.selectOption('#bankCat','线段树专题');
    assert.equal(await page.locator('#bankResults [data-question]').count(),1);
    await page.locator('#bankResults [data-question]').first().click();
    assert.match(await page.textContent('#practiceBody .slot-badge'),/自定义 · T3/);
    await page.fill('#studyCode','#include <bits/stdc++.h>\nusing namespace std;\nint main(){ int x; cin>>x; cout<<x<<endl; return 0; }');
    await page.click('[data-lint-cpp]');
    assert.match(await page.textContent('.cpp-lint-report'),/32 位 int/);
    await page.click('[data-lv="mid"]');
    assert.ok(await page.locator('#refCodeBlock .tok-kw').count()>0);
    await page.click('[data-favorite]');
    await page.reload();await ready(page);
    assert.equal((await read(page)).db.customBank.length,1);
    assert.match(await page.textContent('.prob-title'),/校园区间求和/);
    // Edit custom question from practice page
    await page.getByRole('button',{name:/编辑此题/}).click();
    await page.fill('#cfProgTitle','校园区间求和（已修改）');
    await page.click('#customSubmitBtn');
    assert.match(await page.textContent('#customListBox'),/校园区间求和（已修改）/);
    // Create custom choice question via form and answer wrong -> enters wrong-book & stats
    await page.click('#btnNewCustomChoice');
    await page.fill('#cfChoiceCat','STL进阶');
    await page.fill('#cfChoiceQ','std::map 底层通常是哪种数据结构？');
    await page.fill('#cfChoiceOpt0','哈希表');
    await page.fill('#cfChoiceOpt1','红黑树');
    await page.fill('#cfChoiceOpt2','跳表');
    await page.fill('#cfChoiceOpt3','二叉堆');
    await page.check('#cfAns1');
    await page.fill('#cfChoiceExp','std::map 通常基于红黑树实现。');
    await page.click('#customSubmitBtn');
    assert.match(await page.textContent('#customCountSummary'),/2 道自定义题/);
    await page.locator('#customListBox [data-custom-open]').nth(1).click();
    await page.keyboard.press('a');
    assert.match(await page.textContent('#choiceAnswerSlot'),/答错了/);
    await go(page,'wrong');
    assert.match(await page.textContent('#wrongBody'),/红黑树|std::map/);
    await go(page,'stats');
    assert.match(await page.textContent('#totalStats'),/其中自定义题目/);
    // Export custom JSON pack and verify profile isolation + merge/replace import
    await go(page,'custom');
    const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#btnExportCustomPack')]);
    const packText=fs.readFileSync(await dl.path(),'utf8');
    const packObj=JSON.parse(packText);
    assert.equal(packObj.format,'csp-helper-pack');
    assert.equal(packObj.programs.length,1);assert.equal(packObj.choices.length,1);
    // Updating a choice must not silently grade a previous selection against a new key.
    const prior=(await read(page)).db.history.length;
    await page.fill('#customJsonPaste',JSON.stringify({...packObj.choices[0],ans:0,q:'更改后的选择题'}));
    await page.click('#btnImportPastePack');
    await page.click('.navbar [data-view="choice"]');
    assert.match(await page.textContent('#choiceBody'),/更改后的选择题/);
    assert.equal(await page.locator('#choiceBody [data-opt]:enabled').count(),4);
    assert.equal((await read(page)).db.history.length,prior);
    const profA=(await read(page)).id;
    await create(page,'题包隔离用户');
    await go(page,'custom');
    assert.match(await page.textContent('#customCountSummary'),/0 道自定义题/);
    await page.click('#btnLoadDemoPack');
    assert.match(await page.textContent('#customCountSummary'),/2 道自定义题/);
    // Paste-import exported pack in merge mode -> 4 total
    await page.fill('#customJsonPaste',packText);
    await page.click('#btnImportPastePack');
    assert.match(await page.textContent('#customCountSummary'),/4 道自定义题/);
    // File-import in replace mode -> 2 total
    await page.check('#cfImportReplace');
    page.once('dialog',d=>d.accept());
    await page.setInputFiles('#customPackFile',{name:'pack.json',mimeType:'application/json',buffer:Buffer.from(packText)});
    await page.waitForFunction(()=>document.getElementById('customCountSummary').textContent.includes('2 道自定义题'));
    // Switch back to Profile A and delete a question that has history/wrong/favorite -> reload must succeed cleanly
    await select(page,profA);
    await go(page,'custom');
    page.once('dialog',d=>d.accept());
    await page.locator('#customListBox [data-custom-del]').first().click();
    assert.match(await page.textContent('#customCountSummary'),/1 道自定义题/);
    await page.reload();await ready(page);
    assert.equal(await page.evaluate(()=>storageReadFailed),false);
    assert.equal((await read(page)).db.customBank.length,0);
    assert.equal((await read(page)).db.customChoice.length,1);
    // Check zero mobile horizontal overflow on #page-custom at 320px and 390px
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      await go(page,'custom');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'custom page overflow at '+width);
    }
    await context.close();
  });
  await check('custom reclassification preserves the current and suspended self-assessment',async()=>{
    const {page,context}=await setup();
    try{
      const id='up_revision';
      const pack=cat=>JSON.stringify({id,title:'自评练习',desc:'输出 1',cat,samples:[{in:'0',out:'1'}]});
      await go(page,'custom');
      await page.fill('#customJsonPaste',pack('考点甲'));
      await page.click('#btnImportPastePack');
      await open(page,id);
      await page.click('[data-lv="ok"]');
      await page.getByRole('button',{name:/编辑此题/}).click();
      await page.fill('#cfProgCat','考点乙');
      await page.click('#customSubmitBtn');
      await page.click('.navbar [data-view="practice"]');
      await page.getByLabel('修改本次自评').selectOption('mid');
      let state=await read(page);
      assert.equal(state.db.history.length,1);
      assert.equal(state.db.history[0].answer,'mid');
      assert.deepEqual(state.db.qstat[id],{a:1,c:0});
      assert.deepEqual(state.progress.practice.catTally['考点乙'],{ok:0,mid:1,no:0});
      // Suspend a category practice, change its question via a merge and then reload.
      await page.click('#catChips [data-cat="考点乙"]');
      await page.click('[data-lv="no"]');
      await open(page,41);
      await go(page,'custom');
      await page.fill('#customJsonPaste',pack('考点丙'));
      await page.click('#btnImportPastePack');
      await page.reload();await ready(page);
      await go(page,'home');await page.click('#startPractice');
      await page.getByLabel('修改本次自评').selectOption('ok');
      state=await read(page);
      assert.deepEqual(state.db.history.map(row=>row.answer),['mid','ok']);
      assert.deepEqual(state.db.qstat[id],{a:2,c:1});
      assert.deepEqual(state.progress.practice.catTally['考点丙'],{ok:1,mid:0,no:0});
      assert.deepEqual(await page.evaluate(()=>[DB.daily[today()].answered,DB.daily[today()].correct]),[2,1]);
    }finally{await context.close();}
  });
  await check('offline C++14 local judge compiles and runs AC, WA, CE, RE, TLE, custom stdin and enforces CSRF header',async()=>{
    const { createJudgeServer } = require(path.join(root, 'local-judge.cjs'));
    const { server: ojServer, compilerInfo } = createJudgeServer({ port: 0 });
    assert.equal(compilerInfo.available, true, 'g++ should be available in test environment');
    await new Promise(resolve => ojServer.listen(0, '127.0.0.1', resolve));
    const ojBase = 'http://127.0.0.1:' + ojServer.address().port;
    const context = await browser.newContext({viewport:{width:390,height:844}});
    context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    try{
      // Security & validation checks: missing header (403), cross-site Sec-Fetch-Site (403), JSON null body (400), no full compiler path leak
      const blocked = await fetch(ojBase + '/api/judge/run', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code:'int main(){}',cases:[{in:''}]})
      });
      assert.equal(blocked.status, 403);
      const crossSite = await fetch(ojBase + '/api/judge/run', {
        method:'POST', headers:{'Content-Type':'application/json','X-CSP-Judge':'1','Sec-Fetch-Site':'cross-site'},
        body:JSON.stringify({code:'int main(){}',cases:[{in:''}]})
      });
      assert.equal(crossSite.status, 403);
      const badJsonObj = await fetch(ojBase + '/api/judge/run', {
        method:'POST', headers:{'Content-Type':'application/json','X-CSP-Judge':'1'},
        body:'null'
      });
      assert.equal(badJsonObj.status, 400);
      const stJson = await (await fetch(ojBase + '/api/judge/status')).json();
      assert.equal(stJson.available, true);
      assert.ok(!stJson.compiler.includes('/') && !stJson.compiler.includes('\\'), 'status should expose compiler basename only');

      const page = await context.newPage();
      await page.route('**/api/judge/status',route=>route.fulfill({status:404}),{times:1});
      await page.goto(ojBase); await ready(page);
      await open(page, 41);
      await page.getByRole('button',{name:'重新检测'}).click();
      await page.waitForSelector('[data-run-cpp]:not([hidden])');
      assert.match(await page.textContent('[data-judge-status]'), /已就绪/);

      // CE with multiple errors + live cursor readout + Ctrl+/ comment toggle
      await page.fill('#studyCode', 'int main(){\n  broken_symbol;\n  other_err;\n}');
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>/CE · 编译错误/.test(document.querySelector('.cpp-judge-report').textContent));

      await page.click('[data-jump-line="2"]');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'studyCode');
      assert.equal(await page.evaluate(()=>{const e=document.querySelector('#studyCode');return e.value.slice(e.selectionStart,e.selectionEnd).trim()}),'broken_symbol;');
      assert.match(await page.textContent('#studyCodePos'), /第 2 行/);
      assert.ok(await page.locator('.cpp-judge-report [data-jump-line="3"]').count()===1, 'second error line jump button should appear');
      await page.keyboard.press('Control+/');
      assert.match(await page.inputValue('#studyCode'), /\/\/ broken_symbol;/);
      await page.keyboard.press('Control+/');
      assert.doesNotMatch(await page.inputValue('#studyCode'), /\/\/ broken_symbol;/);

      // Compiler warning jump button on non-CE run (-Wall -Wextra)
      await page.fill('#studyCode', '#include <iostream>\nusing namespace std;\nint main(){\n  int unused_var = 1;\n  cout << 0 << "\\n";\n  return 0;\n}');
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>/WA · 输出不匹配/.test(document.querySelector('.cpp-judge-report').textContent));
      assert.match(await page.textContent('.cpp-judge-report'), /定位警告第 4 行/);

      // WA with cerr debug output (verifies line-level WA diff, copy output button, cerr display, and zero mobile overflow at 320px)
      await page.fill('#studyCode', '#include <iostream>\nusing namespace std;\nint main(){ cerr << "dbg=42\\n"; cout << 0 << "\\n"; return 0; }');
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>/WA · 输出不匹配/.test(document.querySelector('.cpp-judge-report').textContent));
      assert.match(await page.textContent('.cpp-judge-report'), /期望输出/);
      assert.ok(await page.locator('.cpp-judge-report .judge-line-first').count()>=2);
      assert.match(await page.textContent('.cpp-judge-report'), /dbg=42/);
      await page.locator('.cpp-judge-report [data-copy-payload]').first().click();
      await page.waitForFunction(()=>document.querySelector('.cpp-judge-report [data-copy-payload]').hasAttribute('data-copied'));
      await page.setViewportSize({width:320,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'judge WA overflow at 320px');

      assert.match(await page.textContent('.cpp-judge-report'), /第 1 项/);
      await page.click('[data-debug-sample="1"]');
      assert.equal(await page.inputValue('#customJudgeInput'),bank.byId(41).samples[1].in);
      assert.equal(await page.inputValue('#customJudgeExpected'),bank.byId(41).samples[1].out);
      await page.click('[data-run-custom-cpp]');
      await page.waitForFunction(()=>document.querySelector('.custom-judge-output').dataset.state==='warn');
      assert.match(await page.textContent('.custom-judge-output'),/第 1 项/);
      assert.match(await page.textContent('.custom-judge-output'),/已复用编译缓存/);
      await page.selectOption('#judgeSample','0');
      assert.equal(await page.inputValue('#customJudgeInput'),bank.byId(41).samples[0].in);
      assert.match(await page.textContent('.custom-judge-output'),/重新运行/);
      await page.fill('#customJudgeExpected','');
      await page.click('.custom-judge summary');

      // RE with POSIX signal explanation
      await page.fill('#studyCode', '#include <cstdlib>\nint main(){ std::abort(); }');
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>/RE · 运行错误/.test(document.querySelector('.cpp-judge-report').textContent));
      assert.match(await page.textContent('.cpp-judge-report'), /SIGABRT|异常中止/);

      // TLE with large (>16KB) unread stdin (verifies no stdin pipe deadlock & clean process-group kill)
      const tleRes = await page.evaluate(async () => runLocalJudge('int main(){ while(true){} }', [{in:'1 '.repeat(10000), out:''}], 600));
      assert.equal(tleRes.status, 'TLE');

      // Large single-write stdout (>64KB) truncation marker
      const truncRes = await page.evaluate(async () => runLocalJudge('#include <iostream>\n#include <string>\nusing namespace std;\nint main(){ string s(80000, \'A\'); cout << s; return 0; }', [{in:''}], 2000));
      assert.equal(truncRes.status, 'OLE');
      assert.match(truncRes.results[0].stdout, /已截断至 64 KB/);

      // AC with Q41 reference C++14 solution triggered via Ctrl+Enter shortcut
      await page.fill('#studyCode', bank.byId(41).code);
      await page.focus('#studyCode');
      await page.keyboard.press('Control+Enter');
      await page.waitForFunction(()=>/AC · 样例全部通过/.test(document.querySelector('.cpp-judge-report').textContent));
      assert.match(await page.textContent('.cpp-judge-report'), /样例通过 2 \/ 2/);

      // Custom stdin execution via Ctrl+Enter (reuses compile cache + OK + RE exit code display)
      await page.click('.custom-judge summary');
      await page.fill('#customJudgeInput', '3\n2 4 2');
      await page.focus('#customJudgeInput');
      await page.keyboard.press('Control+Enter');
      await page.waitForFunction(()=>/运行完成/.test(document.querySelector('.custom-judge-output').textContent));
      assert.match(await page.textContent('.custom-judge-output'), /已复用编译缓存/);
      assert.match(await page.textContent('.custom-judge-output'), /6/);
      await page.fill('#customJudgeExpected','6');
      assert.match(await page.textContent('.custom-judge-output'), /重新运行/);
      assert.match(await page.textContent('.cpp-judge-report'), /AC · 样例全部通过/);
      await page.click('[data-run-custom-cpp]');
      await page.waitForFunction(()=>/自定义输出符合预期/.test(document.querySelector('.custom-judge-output').textContent));
      await page.fill('#customJudgeInput','4');
      assert.equal(await page.locator('.custom-judge-output .judge-ok').count(),0);
      await page.fill('#studyCode', 'int main(){ return 7; }');
      assert.equal(await page.locator('.cpp-judge-report .judge-ok').count(),0);
      assert.match(await page.textContent('.cpp-judge-report'),/重新运行/);
      await page.click('[data-run-custom-cpp]');
      await page.waitForFunction(()=>/RE · 运行错误/.test(document.querySelector('.custom-judge-output').textContent));
      assert.match(await page.textContent('.custom-judge-output'), /退出码 7/);

      // A late result must never be applied to a new draft.
      let deliver;
      const pending = new Promise(resolve=>{deliver=resolve;});
      await page.route('**/api/judge/run',async route=>{
        await pending;
        await route.fulfill({json:{ok:true,status:'AC',passed:2,total:2,results:[{index:0,status:'AC'},{index:1,status:'AC'}]}});
      }, {times:1});
      const request=page.waitForRequest('**/api/judge/run');
      await page.click('[data-run-cpp]');
      await request;
      await page.fill('#studyCode','// newer code');
      deliver();
      await page.waitForFunction(()=>!document.querySelector('[data-run-cpp]').disabled);
      assert.match(await page.textContent('.cpp-judge-report'),/重新运行/);
      assert.equal(await page.locator('.cpp-judge-report .judge-ok').count(),0);
      await page.route('**/api/judge/run',route=>route.fulfill({status:413}),{times:1});
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>!document.querySelector('[data-run-cpp]').disabled);
      assert.match(await page.textContent('.cpp-judge-report'),/256 KB/);
      assert.doesNotMatch(await page.textContent('.cpp-judge-report'),/运行错误|编译器警告/);

      await page.route('**/api/judge/run',route=>route.fulfill({
        json:{ok:true,status:'AC',passed:1,total:1,results:[{index:0,status:'AC'}]}
      }),{times:1});
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>!document.querySelector('[data-run-cpp]').disabled);
      assert.match(await page.textContent('.cpp-judge-report'), /没有覆盖全部/);

      // Text problem with an omitted space must show the specific line, including invisible spaces.
      await open(page,46);
      await page.fill('#studyCode', '#include <iostream>\nint main(){std::cout << "{{ b }}two spaces!";}');
      await page.click('[data-run-cpp]');
      await page.waitForSelector('[data-debug-sample="2"]');
      assert.match(await page.locator('.judge-difference').nth(2).textContent(),/第 1 行.*two··spaces.*two·spaces/);
      await page.click('[data-debug-sample="2"]');
      assert.equal(await page.inputValue('#customJudgeExpected'),'{{ b }}two  spaces!');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'custom judge overflow at 320px');

      // An oversized custom bank keeps its 21st sample available for individual testing.
      await go(page,'custom');
      const samples=Array.from({length:21},(_,i)=>({in:String(i+1),out:String(i+1)}));
      const pack={format:'csp-helper-pack',version:1,programs:[{title:'逐组复测',desc:'原样输出数字',samples}]};
      await page.fill('#customJsonPaste',JSON.stringify(pack));
      await page.click('#btnImportPastePack');
      await page.locator('#customListBox [data-custom-open]').first().click();
      await page.fill('#studyCode','#include <iostream>\nint main(){std::cout << std::cin.rdbuf();}');
      let calls=0;
      page.on('request',req=>{ if(req.url().endsWith('/api/judge/run')) calls++; });
      await page.click('[data-run-cpp]');
      assert.match(await page.textContent('.cpp-judge-report'),/21 组.*最多评测 20 组/);
      assert.equal(calls,0);
      await page.selectOption('#judgeSample','20');
      assert.equal(await page.inputValue('#customJudgeInput'),'21');
      assert.equal(await page.inputValue('#customJudgeExpected'),'21');
      await page.click('[data-run-custom-cpp]');
      await page.waitForFunction(()=>/自定义输出符合预期/.test(document.querySelector('.custom-judge-output').textContent));
      assert.equal(calls,1);
      // Returning through the bottom bar after editing or merging must use fresh samples.
      await page.getByRole('button',{name:/编辑此题/}).click();
      await page.fill('#cfProgTitle','改过的题');
      await page.locator('[data-sample-out]').last().fill('42');
      await page.click('#customSubmitBtn');
      await page.click('.navbar [data-view="practice"]');
      assert.match(await page.textContent('.prob-title'),/改过的题/);
      await page.locator('.custom-judge summary').click();
      await page.selectOption('#judgeSample','20');
      assert.equal(await page.inputValue('#customJudgeExpected'),'42');
      const customId=(await read(page)).db.customBank[0].id;
      await go(page,'custom');
      await page.fill('#customJsonPaste', JSON.stringify({
        id:customId,title:'合并后的题',desc:'输出两倍',samples:[{in:'21',out:'42'}]
      }));
      await page.click('#btnImportPastePack');
      await page.click('.navbar [data-view="practice"]');
      assert.match(await page.textContent('.prob-title'),/合并后的题/);
      await page.click('[data-run-cpp]');
      await page.waitForSelector('[data-debug-sample="0"]');
      assert.match(await page.textContent('.judge-difference'), /期望「42」.*实际「21」/);
      await page.click('[data-debug-sample="0"]');

      // An in-flight custom response belongs to its original editor and profile.
      let finishCustom;
      const customPending=new Promise(resolve=>{finishCustom=resolve;});
      await page.route('**/api/judge/run',async route=>{
        await customPending;
        await route.fulfill({json:{status:'OK',passed:1,total:1,results:[{index:0,status:'OK',stdout:'old profile'}]}});
      },{times:1});
      await page.fill('#customJudgeExpected','');
      await page.fill('#customJudgeInput','private-debug-input');
      const customRequest=page.waitForRequest('**/api/judge/run');
      await page.click('[data-run-custom-cpp]');
      await customRequest;
      const previous=(await read(page)).id;
      await create(page,'独立调试档案');
      assert.equal(await page.locator('#studyCode, #customJudgeInput').count(),0);
      await open(page,41);
      const customResponse=page.waitForResponse('**/api/judge/run');
      finishCustom();
      await customResponse;
      assert.equal(await page.inputValue('#studyCode'),'');
      assert.equal(await page.inputValue('#customJudgeInput'),bank.byId(41).samples[0].in);
      assert.equal(await page.textContent('.custom-judge-output'),'');
      await select(page,previous);
      assert.doesNotMatch(JSON.stringify((await read(page)).db),/private-debug-input/);

      // Custom programming question with compare="text" enforces exact space matching
      await go(page, 'custom');
      await page.fill('#cfProgTitle', '排版空格自定义题');
      await page.selectOption('#cfProgCompare', 'text');
      await page.fill('#cfProgDesc', '输出带双空格的字符串');
      await page.locator('[data-sample-in]').first().fill('1');
      await page.locator('[data-sample-out]').first().fill('  a  b');
      await page.click('#customSubmitBtn');
      assert.match(await page.textContent('#customListBox'), /按行精确比对/);
      await page.locator('#customListBox [data-custom-open]').last().click();
      await page.waitForSelector('[data-run-cpp]:not([hidden])');
      assert.match(await page.textContent('[data-judge-status]'), /按行比对，保留空格/);
      await page.fill('#studyCode', '#include <iostream>\nint main(){ std::cout << "  a b\\n"; }');
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>/WA · 输出不匹配/.test(document.querySelector('.cpp-judge-report').textContent));
      assert.match(await page.textContent('.cpp-judge-report'), /第 1 行/);
      await page.fill('#studyCode', '#include <iostream>\nint main(){ std::cout << "  a  b\\n"; }');
      await page.click('[data-run-cpp]');
      await page.waitForFunction(()=>/AC · 样例全部通过/.test(document.querySelector('.cpp-judge-report').textContent));

      // Local sample pass must NOT inflate home OJ AC KPI
      await go(page, 'home');
      assert.equal(await page.textContent('#kAcc'), '0');
    }finally{
      await context.close();
      await new Promise(resolve => ojServer.close(resolve));
    }
  });
  assert.deepEqual(errors,[],'browser console exceptions');
  console.log('All '+passed+' browser scenario groups passed. Bank: 71 programming + 56 choice.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
