import assert from 'node:assert/strict';
import { createRebuildHandler } from '../api/rebuild.js';
const env = { VERCEL_ENV:'production', REBUILD_SECRET:'isolated-secret', SUPABASE_URL:'https://db.test',
  SUPABASE_SERVICE_ROLE_KEY:'isolated-service', DEPLOY_HOOK_URL:'https://api.vercel.com/v1/integrations/deploy/test', REBUILD_SITE_URL:'https://site.test' };
const version='12345678-1234-4234-8234-123456789012';
let calls=[], mode='claimed', hookFailure=false, outage=false, marker=version;
const fetch=async(url,opts={})=>{
  calls.push({url:String(url),opts});
  if(outage)throw Error('network unavailable');
  if(String(url).includes('rebuild-version.json'))return {ok:Boolean(marker),status:marker?200:404,json:async()=>({revision:marker})};
  if(String(url).includes('/rpc/'))return {ok:true,json:async()=>({reason:mode,pending:mode!=='idle',token:'lease',revision:version})};
  return {ok:!hookFailure};
};
async function call(changes={},extraEnv={}){
  const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.statusCode=n;return this},json(v){this.body=v;return this}};
  calls=[];
  await createRebuildHandler({env:{...env,...extraEnv},fetch})({method:'POST',headers:{'x-rebuild-secret':env.REBUILD_SECRET},body:{schema:'public',type:'UPDATE',table:'movies',record:{seasons:[]},old_record:{}},url:'/api/rebuild',...changes},res);
  return res;
}
assert.equal((await call({headers:{}})).statusCode,401);assert.equal(calls.length,0);
assert.equal((await call({method:'PUT'})).statusCode,405);
assert.equal((await call({}, {VERCEL_ENV:'preview',ALLOW_PREVIEW_REBUILD:'1'})).statusCode,403);
assert.equal((await call({}, {SUPABASE_SERVICE_ROLE_KEY:''})).statusCode,503);assert.equal(calls.length,0);
assert.equal((await call({body:{schema:'public',table:'episodes',type:'UPDATE'}})).statusCode,400);
for(const table of ['movies','short_videos','articles']){
  let res=await call({body:{schema:'public',table,type:'UPDATE',record:{private:'never echoed'}}});
  assert.equal(res.statusCode,202);assert.equal(res.body.pending,true);assert.equal(res.body.triggered,true);
  assert.equal(JSON.parse(calls[1].opts.body).p_published,version);
  assert.equal(calls[1].opts.headers.authorization,`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
  assert.ok(!JSON.stringify(res.body).includes('private'));
  assert.ok(!JSON.stringify(res.body).includes('lease'));
}
for(const reason of ['active','cooldown','idle']){
  mode=reason;const res=await call({method:'GET',url:'/api/rebuild?drain=1',body:undefined});
  assert.equal(res.body.reason,reason);assert.equal(calls.length,2);assert.equal(res.body.triggered,false);
}
mode='claimed';hookFailure=true;
assert.equal((await call()).statusCode,502);assert.equal(calls.length,3); // No destructive restore/clear write.
hookFailure=false;outage=true;assert.equal((await call()).statusCode,503);outage=false;
marker=null;assert.equal((await call()).statusCode,202);assert.equal(JSON.parse(calls[1].opts.body).p_published,null);
marker='malformed';assert.equal((await call()).statusCode,503);assert.equal(calls.length,1);
marker=version;assert.equal((await call({}, {DEPLOY_HOOK_URL:'https://attacker.test/'})).statusCode,503);assert.equal(calls.length,0);
const res=await call();assert.match(res.headers['Cache-Control'],/no-store/);assert.match(res.headers['X-Robots-Tag'],/noindex/);
console.log('PASS: webhook/auth, production isolation, missing durable config, payload validation, live acknowledgement, active/cooldown drains, hook failure, outage and marker recovery');
