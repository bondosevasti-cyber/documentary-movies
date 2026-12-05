import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp,symlink, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const project = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const temp = await mkdtemp(path.join(tmpdir(), 'docstream-speed-'));
try {
  const module = path.join(temp, 'build.mjs');
  await build({entryPoints:[path.join(project,'seo/speed-insights.ts')],outfile:module,bundle:true,platform:'node',format:'esm',packages:'external'});
  // Resolve esbuild from the project when importing this temporary build helper.
  const source = (await readFile(module,'utf8')).replace('from "esbuild"', `from ${JSON.stringify(pathToFileURL(path.join(project,'node_modules/esbuild/lib/main.js')).href)}`);
  await writeFile(module,source);
  const {injectAllSpeedInsights,withSpeedInsights,SPEED_INIT} = await import(pathToFileURL(module).href);
  await symlink(path.join(project,'node_modules'),path.join(temp,'node_modules'),'dir');
  const analyticsModule=path.join(temp,'analytics.mjs');
  await build({entryPoints:[path.join(project,'seo/analytics.ts')],outfile:analyticsModule,bundle:true,external:['esbuild'],platform:'node',format:'esm'});
  const {withAnalytics}=await import(pathToFileURL(analyticsModule).href);
  const privateHtml='<html><head><meta name="robots" content="noindex,nofollow"></head><body></body></html>';
  assert.equal(withAnalytics(privateHtml).action,'skipped');
  assert.equal(withAnalytics(privateHtml).html,privateHtml);
  const policy = path.join(temp,'policy.mjs');
  await build({entryPoints:[path.join(project,'src/telemetry/privacy.ts')],outfile:policy,bundle:true,platform:'node',format:'esm'});
  const {publicRoute,privacyOptOut} = await import(pathToFileURL(policy).href);
  for(const input of ['/admin.html','/admin_articles.html','/admin/new/','/%61dmin/','/api/rebuild','/auth/callback','/private/report.html','/404.html','/?section=Watchlist','/?section=History'])assert.equal(publicRoute(input),null,input);
  assert.equal(publicRoute('/film/private-email@example.com/?token=secret#email'),'/film/[slug]/');
  assert.equal(publicRoute('/film/admin/index.html'),'/film/[slug]/');
  assert.equal(publicRoute('/series/slug/season-2/episode-3/'),'/series/[slug]/season-[season]/episode-[episode]/');
  assert.equal(publicRoute('/future-page/user@example.com'),'/[public-page]/');
  assert.equal(publicRoute('/?section=Movies&search=private'),'/catalog/movies');
  for(const browser of [{doNotTrack:'1'},{doNotTrack:'yes'},{globalPrivacyControl:true},{msDoNotTrack:'1'}])assert.ok(privacyOptOut(browser));
  assert.ok(privacyOptOut({},'1'));assert.equal(privacyOptOut({doNotTrack:'0'}),false);
  const out = path.join(temp,'dist');
  for(const file of ['index.html','about.html','film/slug/index.html','future/new/index.html','admin.html','admin_articles.html','private/index.html']){
    await mkdir(path.dirname(path.join(out,file)),{recursive:true});
    await writeFile(path.join(out,file),'<html><body><h1>public fixture</h1><script defer src="/_vercel/insights/script.js"></script></body></html>');
  }
  await writeFile(path.join(out,'hidden.html'),'<html><head><meta name="robots" content="noindex,nofollow"></head><body></body></html>');
  await injectAllSpeedInsights(project,out);
  await injectAllSpeedInsights(project,out);
  for(const file of ['index.html','about.html','film/slug/index.html','future/new/index.html']){
    const html=await readFile(path.join(out,file),'utf8');
    assert.equal(html.split(SPEED_INIT).length-1,1,file);
    assert.ok(html.includes('<script defer src="/speed-insights-init.js">'));
    assert.equal(html.split('/_vercel/insights/script.js').length-1,1,'analytics preserved');
  }
  for(const file of ['admin.html','admin_articles.html','private/index.html','hidden.html'])assert.ok(!(await readFile(path.join(out,file),'utf8')).includes(SPEED_INIT),file);
  const html=withSpeedInsights('<body>hello</body>');assert.equal(withSpeedInsights(html),html);
  const bundle=await readFile(path.join(out,SPEED_INIT.slice(1)),'utf8');
  assert.ok(bundle.includes('@vercel/speed-insights'));assert.ok(bundle.includes('2.1.1'));
  assert.ok(bundle.length<8000,`bootstrap overhead: ${bundle.length}`);
  console.log(`PASS: public/future HTML coverage, private/noindex exclusion, idempotence, query/slug redaction, DNT/GPC, existing analytics; SDK bootstrap ${bundle.length} bytes`);
} finally {await rm(temp,{recursive:true,force:true});}
