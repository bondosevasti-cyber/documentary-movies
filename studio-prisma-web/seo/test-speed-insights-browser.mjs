// Browser regression against built output. Uses the real Vercel collector, but
// captures POSTs locally; it never submits test telemetry to Production.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.SPEED_TEST_BASE || 'http://localhost:4173';
const collector = await readFile(process.env.SPEED_COLLECTOR_FILE, 'utf8');
const fixture = JSON.parse(await readFile(process.env.CLS_FIXTURE_FILE, 'utf8'));
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-blink-features=AutomationControlled']});
const results=[];
async function setup({width=1440,height=900,dnt=false,gpc=false,blocked=false,random=0.01}={}){
  const context=await browser.newContext({viewport:{width,height},userAgent:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'});
  await context.addInitScript(({dnt,gpc,random})=>{
    // Test-only: select a sampled visit and allow real collector execution in
    // headless Chrome. Shipping code retains sampleRate=0.1 and bot detection.
    const nativeRandom = Math.random;
    Math.random = () => random < 0.1 ? random + nativeRandom() * 0.01 : random;
    Object.defineProperty(navigator,'doNotTrack',{get:()=>dnt?'1':null});
    Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>gpc});
  },{dnt,gpc,random});
  let scripts=0;const batches=[];const errors=[];
  await context.route('**/rest/v1/**',async r=>{
    if(r.request().method()!=='GET')return r.fulfill({json:null});
    return r.fulfill({json:fixture[new URL(r.request().url()).pathname.split('/').pop()]||[]});
  });
  await context.route('**/_vercel/insights/**',r=>r.fulfill({contentType:'application/javascript',body:'/* existing analytics isolated during test */'}));
  await context.route('**/cdn-cgi/rum',r=>r.abort());
  await context.route('**/_vercel/speed-insights/script.js',r=>{scripts++;return blocked?r.abort('blockedbyclient'):r.fulfill({contentType:'application/javascript',body:collector});});
  await context.route('**/_vercel/speed-insights/vitals',async r=>{batches.push(JSON.parse(r.request().postData()));return r.fulfill({status:202,body:''});});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  return {page,context,batches,errors,get scripts(){return scripts}};
}
try{
  for(const [name,width,height] of [['desktop',1440,900],['mobile',390,844]]){
    const test=await setup({width,height});const p=test.page;
    await p.goto(`${base}/?email=do-not-send@example.invalid&token=FAKE_SECRET#PRIVATE_FRAGMENT`,{waitUntil:'domcontentloaded'});
    await p.locator('.os-hero-inner').waitFor({state:'visible'});
    await p.waitForTimeout(1800);
    assert.equal(test.scripts,1);
    assert.equal(await p.locator('script[src="/_vercel/speed-insights/script.js"]').count(),1);
    assert.equal(await p.locator('script[src="/_vercel/speed-insights/script.js"]').getAttribute('data-sample-rate'),'0.1');
    const historyIdentity=await p.evaluate(()=>{window.__historyBeforeTest=history.pushState;return true});assert.ok(historyIdentity);
    await p.addScriptTag({url:'/speed-insights-init.js'});await p.addScriptTag({url:'/speed-insights-init.js'});
    assert.equal(test.scripts,1);assert.ok(await p.evaluate(()=>history.pushState===window.__historyBeforeTest));
    const nav=p.locator(name==='mobile'?'.os-mobile-nav':'.os-nav nav');
    await nav.getByRole('button',{name:'ფილმები',exact:true}).click();
    assert.equal(await p.locator('script[src="/_vercel/speed-insights/script.js"]').getAttribute('data-route'),'/catalog/movies');
    await p.keyboard.press('Control+k');await p.getByRole('textbox',{name:'ძებნა'}).fill('PRIVATE_SEARCH');await p.keyboard.press('Escape');
    // Headless Chrome keeps tabs visible even after bringToFront. Simulate ONLY
    // the hidden lifecycle signal; metric values still come from real browser
    // PerformanceEntries and trusted input, never injected metric data.
    await p.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{get:()=> 'hidden',configurable:true});
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForTimeout(1200);
    await p.goto(`${base}/about.html?token=FAKE_SECRET`,{waitUntil:'domcontentloaded'});
    await p.waitForTimeout(1000);
    const metrics=test.batches.flatMap(b=>b.metrics);
    await writeFile('/tmp/docstream-speed-'+name+'-batches.json',JSON.stringify(test.batches,null,2));
    const names=[...new Set(metrics.map(m=>m.type))];
    for(const expected of ['FCP','TTFB','LCP','CLS','INP'])assert.ok(names.includes(expected),`${name}: missing ${expected}: ${names}`);
    const serialized=JSON.stringify(test.batches);
    for(const forbidden of ['FAKE_SECRET','PRIVATE_SEARCH','PRIVATE_FRAGMENT','do-not-send','?token','?email'])assert.ok(!serialized.includes(forbidden),forbidden);
    const keys=metrics.map(m=>JSON.stringify([m.id,m.type,m.href,m.navigationType,m.value]));
    assert.equal(new Set(keys).size,keys.length,'duplicate metric events');
    assert.equal(test.errors.length,0,test.errors.join('\n'));
    results.push({name,metrics:names,batches:test.batches.length,duplicateMetrics:0,privacy:'redacted',errors:0});
    console.log('PASS',name,names.join(','),'official collector, unique events, redacted payload');
    await test.context.close();
  }
  for(const [name,opts,url] of [
    ['DNT',{dnt:true},'/'],['GPC',{gpc:true},'/'],['admin',{},'/admin.html'],['internal',{},'/internal/test'],
    ['content blocker',{blocked:true},'/'],['sample exclusion',{random:0.99},'/'],
  ]){
    const t=await setup(opts);await t.page.goto(base+url,{waitUntil:'domcontentloaded'});await t.page.waitForTimeout(1200);
    if(['DNT','GPC','admin','internal'].includes(name))assert.equal(t.scripts,0,name);
    assert.equal(t.batches.length,0,name);assert.equal(t.errors.length,0,t.errors.join('\n'));
    console.log('PASS',name,'no telemetry');results.push({name,collectorRequests:t.scripts,metricRequests:0});await t.context.close();
  }
  const t=await setup();await t.page.goto(`${base}/?section=Watchlist`,{waitUntil:'domcontentloaded'});await t.page.waitForTimeout(500);assert.equal(t.scripts,0);
  await t.page.locator('.cinema-brand').click();await t.page.waitForTimeout(500);assert.equal(t.scripts,1,'public entry after library');
  await t.page.evaluate(()=>history.replaceState({native:'preserved'},'','/?section=History'));
  assert.equal(await t.page.evaluate(()=>history.state.native),'preserved');
  await t.page.goto(`${base}/admin.html`,{waitUntil:'domcontentloaded'});await t.page.waitForTimeout(500);assert.equal(t.batches.length,0,'private section flush');
  console.log('PASS private/public SPA transitions and native history state');await t.context.close();
  await writeFile('/tmp/docstream-speed-browser-results.json',JSON.stringify(results,null,2));
}finally{await browser.close();}
