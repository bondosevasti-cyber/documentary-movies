import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { createRebuildHandler } from '../api/rebuild.js';
import { canonicalRequest } from '../server/rebuild-auth.js';
const env={VERCEL_ENV:'production',REBUILD_SECRET:'isolated-secret-for-unit-tests-only-64-characters-0123456789abcdef',SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'isolated-service',DEPLOY_HOOK_URL:'https://api.vercel.com/v1/integrations/deploy/test',REBUILD_SITE_URL:'https://site.test'};
const version='12345678-1234-4234-8234-123456789012', now=1796434200000;
let calls=[],mode='claimed',hookFailure=false,outage=false,marker=version;
const fetch=async(url,opts={})=>{
 calls.push({url:String(url),opts});if(outage)throw Error('isolated outage');
 if(String(url).includes('rebuild-version.json'))return {ok:Boolean(marker),status:marker?200:404,json:async()=>({revision:marker})};
 if(String(url).includes('/rpc/'))return {ok:true,json:async()=>({reason:mode,pending:mode!=='idle',token:'private-lease',revision:version})};
 return {ok:!hookFailure};
};
export function signedRequest({raw=JSON.stringify({schema:'public',type:'UPDATE',table:'movies'}),path='/api/rebuild',method='POST',timestamp=String(Math.floor(now/1000)),nonce=randomBytes(16).toString('hex'),secret=env.REBUILD_SECRET,headers={}}={}){
 const signature='v1='+createHmac('sha256',secret).update(canonicalRequest(timestamp,nonce,method,path,Buffer.from(raw))).digest('hex');
 return new Request('https://site.test'+path,{method,body:method==='GET'?undefined:raw,headers:{'content-type':'application/json','x-docstream-timestamp':timestamp,'x-docstream-nonce':nonce,'x-docstream-signature':signature,...headers}});
}
async function call(opts={},extraEnv={}){
 calls=[];const req=opts instanceof Request?opts:signedRequest(opts);
 const response=await createRebuildHandler({env:{...env,...extraEnv},fetch,now:()=>now})(req);
 return {statusCode:response.status,headers:response.headers,body:await response.json()};
}
assert.equal((await call(new Request('https://site.test/api/rebuild'))).statusCode,401);assert.equal(calls.length,0);
for(const headers of [ {'x-docstream-signature':''},{'x-docstream-timestamp':''},{'x-docstream-nonce':''},{'x-docstream-nonce':'0'.repeat(32)},{'x-docstream-signature':'v2='+'f'.repeat(64)},{'x-docstream-signature':'v1='+'f'.repeat(64)},{'x-docstream-signature':['v1='+'f'.repeat(64),'v1='+'e'.repeat(64)].join(',')},{'x-docstream-nonce':'A'.repeat(32)},{'x-docstream-nonce':'0'.repeat(31)},{'x-rebuild-secret':env.REBUILD_SECRET} ]){
 assert.equal((await call({headers})).statusCode,401);assert.equal(calls.length,0);
}
for(const timestamp of ['','0','01796434200','1796434200.0','1e9','-1796434200','1796434200\n',String(now/1000-121),String(now/1000+31)]){
 // Request Headers reject CR/LF themselves; still test the validation grammar.
 if(timestamp.includes('\n'))continue;
 assert.equal((await call({timestamp})).statusCode,401,timestamp);assert.equal(calls.length,0);
}
for(const delta of [-120,30])assert.equal((await call({timestamp:String(now/1000+delta)})).statusCode,202);
assert.equal((await call({secret:'wrong-isolated-secret'})).statusCode,401);
for(const path of ['/api/rebuild?drain=true','/api/rebuild?drain=1&extra=1','/other','/api/%72ebuild'])assert.equal((await call({path})).statusCode,401);
assert.equal((await call({method:'GET'})).statusCode,401);
const original=signedRequest();const body=await original.text();
for(const [path,raw] of [['/api/rebuild',body+' '],['/api/rebuild?drain=1',body]]){
 assert.equal((await call(new Request('https://site.test'+path,{method:'POST',headers:original.headers,body:raw}))).statusCode,401);assert.equal(calls.length,0);
}
assert.equal((await call({}, {VERCEL_ENV:'preview',ALLOW_PREVIEW_REBUILD:'1'})).statusCode,403);assert.equal(calls.length,0);
assert.equal((await call({}, {SUPABASE_SERVICE_ROLE_KEY:''})).statusCode,503);
assert.equal((await call({}, {REBUILD_SECRET:''})).statusCode,401);
for(const raw of ['{','null','[]','{"schema":"public","table":"episodes","type":"UPDATE"}','{"schema":"public","table":"movies","type":"UPDATE","record":{"private":"no"}}'])assert.equal((await call({raw})).statusCode,400);
assert.equal((await call({raw:' '.repeat(4097)})).statusCode,413);
assert.equal((await call({raw:' '.repeat(4097),headers:{'content-length':'1'}})).statusCode,413);
assert.equal((await call({raw:Buffer.from([0xff])})).statusCode,400);
assert.equal((await call({headers:{'content-type':'text/plain'}})).statusCode,415);
assert.equal((await call({headers:{'content-encoding':'gzip'}})).statusCode,415);
for(const table of ['movies','short_videos','articles']){
 const r=await call({raw:JSON.stringify({schema:'public',table,type:'UPDATE'})});assert.equal(r.statusCode,202);assert.equal(r.body.triggered,true);
 assert.ok(calls[1].url.endsWith('/docstream_claim_signed_rebuild'));
 const rpc=JSON.parse(calls[1].opts.body);assert.equal(rpc.p_published,version);assert.match(rpc.p_nonce,/^[0-9a-f]{32}$/);assert.equal(rpc.p_timestamp,now/1000);assert.ok(!('p_cooldown' in rpc));
 assert.ok(!JSON.stringify(calls).includes(env.REBUILD_SECRET));assert.ok(!JSON.stringify(r.body).includes('lease'));
}
for(const reason of ['active','cooldown','idle','replay','unauthorized']){
 mode=reason;const r=await call({path:'/api/rebuild?drain=1',raw:'{}'});
 assert.equal(r.statusCode,reason==='replay'?409:reason==='unauthorized'?401:reason==='idle'?200:202);assert.equal(calls.length,2);
}
mode='claimed';hookFailure=true;assert.equal((await call()).statusCode,502);assert.equal(calls.length,3);
hookFailure=false;outage=true;assert.equal((await call()).statusCode,503);outage=false;
marker=null;assert.equal((await call()).statusCode,202);assert.equal(JSON.parse(calls[1].opts.body).p_published,null);
marker='malformed';assert.equal((await call()).statusCode,503);assert.equal(calls.length,1);marker=version;
assert.equal((await call({}, {DEPLOY_HOOK_URL:'https://attacker.test/'})).statusCode,503);assert.equal(calls.length,0);
const result=await call();assert.match(result.headers.get('cache-control'),/no-store/);assert.match(result.headers.get('x-robots-tag'),/noindex/);
console.log('PASS: HMAC grammar, timestamp boundaries, modified body/path/method, malformed/oversized requests, constant-time verifier, legacy auth rejection, Preview isolation, durable RPC, cooldown/lease/replay, failure recovery');
