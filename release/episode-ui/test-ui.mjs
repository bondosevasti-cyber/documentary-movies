import {createRequire} from 'node:module';import {readFile,writeFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'/home/mate/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const sharp=require('../../studio-prisma-web/node_modules/sharp');
const base=process.env.UI_BASE||'http://127.0.0.1:4180';const fixture=JSON.parse(await readFile(process.env.UI_FIXTURE||'/tmp/docstream-ui-fixture.json','utf8'));
const originalSeries=fixture.movies.find(x=>/love.*death/i.test(x.title));assert.ok(originalSeries);
const clip=await readFile('/tmp/docstream-native-fixture.mp4');
const portrait=await sharp({create:{width:600,height:900,channels:3,background:'#7e5c90'}}).png().toBuffer();
const landscape=await sharp({create:{width:1600,height:900,channels:3,background:'#487a8f'}}).png().toBuffer();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});const results=[];
async function context({width=1440,height=1000,native=false,artwork=false}={}){
 const c=await browser.newContext({viewport:{width,height}});const local=structuredClone(fixture);const show=local.movies.find(x=>x.id===originalSeries.id);
 if(native)for(const season of show.seasons)for(const ep of season.episodes)if(ep.video_url)ep.video_url=base+'/native-fixture.mp4';
 if(artwork){const eps=show.seasons[0].episodes;eps[0].thumbnail_url='https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/episode-images/test/portrait.png';eps[0].artwork_width=600;eps[0].artwork_height=900;eps[0].duration='12:30';eps[1].thumbnail_url='https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/episode-images/test/landscape.png';}
 await c.route('**/rest/v1/**',r=>{const u=new URL(r.request().url()),table=u.pathname.split('/').pop();if(r.request().method()!=='GET')return r.fulfill({json:null});const id=u.searchParams.get('id')?.replace(/^eq\./,'');let data=local[table]||[];if(id)data=data.find(x=>x.id===id)||null;return r.fulfill({json:data});});
 await c.route('**/native-fixture.mp4',r=>{const match=/bytes=(\d+)-(\d*)/.exec(r.request().headers().range||'');if(!match)return r.fulfill({contentType:'video/mp4',headers:{'Accept-Ranges':'bytes'},body:clip});const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),clip.length-1):clip.length-1;return r.fulfill({status:206,contentType:'video/mp4',headers:{'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${clip.length}`},body:clip.subarray(start,end+1)});});
 await c.route('**/episode-images/test/**',r=>r.fulfill({contentType:'image/png',body:r.request().url().includes('portrait')?portrait:landscape}));
 await c.route('**/rumble.com/embed/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated iframe fixture; not a real Rumble playback test</title>'}));
 await c.route('**/_vercel/**',r=>r.fulfill({contentType:'application/javascript',body:''}));
 c.setDefaultTimeout(15000);const page=await c.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {c,page,show,errors};
}
try{
 for(const [name,width,height,tv]of [['desktop',1440,1000,0],['mobile',390,844,0],['tv',1920,1080,1]]){
  const {c,page:p,show,errors}=await context({width,height,native:true,artwork:true});
  await p.goto(`${base}/watch_movie.html?id=${show.id}&tv=${tv}`);await p.locator('.movie-episode-track .ds-episode-card').first().waitFor();
  assert.equal(await p.locator('.movie-episode-track .ds-episode-card').count(),show.seasons[0].episodes.length);
  const img=p.locator('.movie-episode-track .ds-episode-art img').first();await img.scrollIntoViewIfNeeded();await img.evaluate(i=>i.decode());
  assert.equal(await img.evaluate(i=>getComputedStyle(i).objectFit),'contain');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal overflow');
  const picker=p.locator('#movie-sections .ds-season-selector button');
  if(await picker.count()>1){await picker.first().focus();await p.keyboard.press('ArrowRight');if(tv)await p.keyboard.press('Enter');assert.equal(await picker.nth(1).getAttribute('aria-pressed'),'true');await picker.nth(1).click();assert.equal(await p.locator('.movie-episode-track .ds-episode-card').count(),show.seasons[1].episodes.length);await picker.first().click();}
  await p.locator('.movie-episode-track').evaluate(el=>window.scrollTo(0,el.closest('.movie-section').getBoundingClientRect().top+scrollY-90));await p.screenshot({path:`release/episode-ui/screenshots/after-${name}-episodes.png`});
  // True HTML5 playback of an original synthetic clip, not mocked Rumble state.
  await p.locator('.movie-episode-track .ds-episode-card:not(.is-pending)').first().click();
  await p.waitForFunction(()=>document.querySelector('#watch-frame video')?.duration>20);
  await p.locator('[data-watch=play]').first().click();await p.waitForFunction(()=>document.querySelector('#watch-frame video').currentTime>0.1);
  await p.evaluate(()=>{window.__sameVideo=document.querySelector('#watch-frame video');window.__sameVideo.currentTime=4;});
  await p.waitForFunction(()=>document.querySelector('video').currentTime>=4,null,{timeout:5000});await p.locator('[data-watch=episodes]').click();await p.locator('dialog[open] [aria-current=true]').waitFor();
  assert.ok(await p.locator('dialog[open] progress').count());
  await p.screenshot({path:`release/episode-ui/screenshots/after-${name}-panel.png`});
  await p.locator('dialog[open] [aria-current=true]').click();
  assert.equal(await p.evaluate(()=>window.__sameVideo===document.querySelector('#watch-frame video')),true,'opening/closing current episode remounted media');assert.ok(await p.evaluate(()=>document.querySelector('video').currentTime>=4),'playback progress lost');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.watch),'episodes');
  if(tv){
   console.log('TV seek right');await p.keyboard.press('ArrowRight');await p.waitForFunction(()=>document.querySelector('#watch-frame video').currentTime>13,null,{timeout:5000});
   console.log('TV seek left');await p.keyboard.press('ArrowLeft');await p.waitForFunction(()=>document.querySelector('#watch-frame video').currentTime<7);
   console.log('TV media pause');await p.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'MediaPause',keyCode:19,bubbles:true})));console.log('pause state',await p.evaluate(()=>({paused:document.querySelector('video').paused,time:document.querySelector('video').currentTime})));await p.waitForFunction(()=>document.querySelector('#watch-frame video').paused,null,{timeout:5000});
   await p.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'MediaPlay',keyCode:415,bubbles:true})));await p.waitForFunction(()=>!document.querySelector('#watch-frame video').paused,null,{timeout:5000});
   await p.keyboard.press('ArrowDown');assert.ok(await p.evaluate(()=>document.activeElement.closest('#watch-shell')));
   await p.locator('[data-watch=episodes]').click();await p.keyboard.press('Escape');assert.equal(await p.locator('dialog[open]').count(),0);
   console.log('TV fullscreen');await p.locator('[data-watch=fullscreen]').click();assert.equal(await p.evaluate(()=>!!document.fullscreenElement),true);await p.keyboard.press('Escape');
  }
  const hasNext=await p.locator('[data-watch=next]').isVisible();if(hasNext){const old=await p.locator('[data-watch=heading]').textContent();await p.locator('[data-watch=next]').click();assert.notEqual(await p.locator('[data-watch=heading]').textContent(),old);}
  assert.deepEqual(errors,[]);results.push({name,seasonFiltering:true,artworkContain:true,layoutOverflow:false,nativePlayback:true,selectorDoesNotReload:true,focusRestored:true,remoteSimulation:!!tv,physicalTv:false});await c.close();
 }
 // Admin UI with an isolated in-memory Supabase adapter. No auth/storage/DB writes to Production.
 {
 const c=await browser.newContext({viewport:{width:1440,height:1000}});
 await c.addInitScript(({fixture,id})=>{
  const local=structuredClone(fixture);const show=local.movies.find(x=>x.id===id);show.seasons[0].episodes[0].fixture_unknown={preserve:true};window.__uploads=[];
  const from=table=>{let wanted,operation;const q=new Proxy({}, {get(_,name){if(name==='then')return resolve=>resolve({data:wanted?(local[table]||[]).find(x=>x.id===wanted)||null:local[table]||[],error:null});return (...args)=>{if(name==='eq'&&args[0]==='id')wanted=args[1];if(name==='single'||name==='maybeSingle')return Promise.resolve({data:(local[table]||[]).find(x=>x.id===wanted)||null,error:null});if(['insert','update'].includes(name)){operation=args[0];window.__saved=operation;}return q;};}});return q;};
  const client={from,auth:{getSession:async()=>({data:{session:{user:{id:'11111111-1111-4111-8111-111111111111'}}}}),getUser:async()=>({data:{user:{id:'11111111-1111-4111-8111-111111111111'}}})},storage:{from:bucket=>({upload:async(name,blob,options)=>{window.__uploads.push({bucket,name,size:blob.size,type:blob.type,options});return {data:{path:name},error:null};},getPublicUrl:name=>({data:{publicUrl:'https://azrthnztbdenebqygcmp.supabase.co/storage/v1/object/public/'+bucket+'/'+name}})})}};
  window.supabase={createClient:()=>client};window.__fixtureClient=client;
 },{fixture,id:originalSeries.id});
 await c.route('**/cdn.jsdelivr.net/npm/@supabase/**',r=>r.fulfill({contentType:'application/javascript',body:''}));await c.route('**/_vercel/**',r=>r.fulfill({contentType:'application/javascript',body:''}));
 c.setDefaultTimeout(15000);console.log('Admin fixture');const p=await c.newPage();await p.goto(base+'/admin.html');await p.evaluate(id=>editMovie(id),originalSeries.id);
 await p.locator('[data-series-season]').first().locator('summary').first().click();const ep=p.locator('[data-series-episode]').first();await ep.locator('summary').click();const art=ep.locator('[data-episode-artwork=art]');
 await art.locator('[data-art-file]').setInputFiles({name:'fake.png',mimeType:'image/png',buffer:Buffer.from('<svg onload="alert(1)"></svg>')});await p.waitForFunction(()=>document.querySelector('[data-art-status]').textContent.includes('არ ემთხვევა'));
 await art.locator('[data-art-file]').setInputFiles({name:'huge.png',mimeType:'image/png',buffer:Buffer.alloc(5*1024*1024+1)});await p.waitForFunction(()=>document.querySelector('[data-art-status]').textContent.includes('5 MB'));
 await art.locator('[data-art-file]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:portrait});await p.waitForFunction(()=>document.querySelector('[data-art-status]').textContent.includes('მზადაა'));
 assert.equal(await p.evaluate(()=>window.__uploads.length),0,'image uploaded before Save');
 const saved=await p.evaluate(async()=>EpisodeArtwork.commit(readSeriesEditor(),window.__fixtureClient));const first=saved[0].episodes[0];assert.deepEqual(first.fixture_unknown,{preserve:true});assert.equal(first.artwork_width,600);assert.equal(first.artwork_height,900);assert.ok(first.thumbnail_small_url);assert.ok(!('_draftArt' in first));
 const uploads=await p.evaluate(()=>window.__uploads);assert.equal(uploads.length,2);assert.ok(uploads.every(x=>x.bucket==='episode-images'&&x.type==='image/webp'&&x.options.upsert===false));
 await art.scrollIntoViewIfNeeded();await p.screenshot({path:'release/episode-ui/screenshots/after-admin-artwork.png'});await art.locator('[data-art-remove]').click();assert.equal(await art.locator('input[type=url]').inputValue(),'');
 results.push({admin:true,deferredUpload:true,preview:true,replaceRemove:true,invalidMimeRejected:true,maxSizeRejected:true,unknownFieldsPreserved:true,responsiveWebp:true,productionWrites:0});await c.close();
 }
 await writeFile('release/episode-ui/ui-test-results.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();}
