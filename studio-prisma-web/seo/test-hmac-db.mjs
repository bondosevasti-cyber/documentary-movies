// Isolated real Supabase PostgreSQL/Vault/pg_net, network disabled. No prod keys.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes,createHmac} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {createRebuildHandler} from '../api/rebuild.js';
import {canonicalRequest,verifySignature} from '../server/rebuild-auth.js';
const container=process.env.HMAC_TEST_CONTAINER;
assert.ok(container?.startsWith('docstream-hmac-'),'isolated container required');
const secret='isolated-hmac-fixture-secret-not-production-0123456789abcdef';
const env={VERCEL_ENV:'production',REBUILD_SECRET:secret,SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-only',REBUILD_SITE_URL:'https://fixture-site.invalid',DEPLOY_HOOK_URL:'https://api.vercel.com/v1/integrations/deploy/ISOLATED-NOT-A-REAL-HOOK'};
function pg(sql,role='postgres'){
 return new Promise((resolve,reject)=>{
  const p=spawn('docker',['exec','-i',container,'psql','-h','/tmp','-U','postgres','-Atq','-v','ON_ERROR_STOP=1']);let out='',err='';
  p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);
  p.on('close',code=>code?reject(new Error(err)):resolve(out.trim()));
  p.stdin.end((role==='postgres'?'':`SET ROLE ${role};\n`)+sql+'\n');
 });
}
const literal=s=>s===null?'NULL':"'"+String(s).replaceAll("'","''")+"'";
const scalar=async sql=>JSON.parse(await pg(sql));
const nonce=()=>randomBytes(16).toString('hex');
const stamp=()=>Math.floor(Date.now()/1000);
function signed({n=nonce(),t=stamp(),path='/api/rebuild?drain=1',raw='{}'}={}){
 const sig='v1='+createHmac('sha256',secret).update(canonicalRequest(String(t),n,'POST',path,Buffer.from(raw))).digest('hex');
 return ()=>new Request('https://fixture-site.invalid'+path,{method:'POST',headers:{'content-type':'application/json','x-docstream-timestamp':String(t),'x-docstream-nonce':n,'x-docstream-signature':sig},body:raw});
}
let hooks=0,hookFail=false,rpcFail=false,marker=null;
const rpc=async(n,t,published=null)=>JSON.parse(await pg(`SELECT public.docstream_claim_signed_rebuild(${literal(n)},${t},${literal(published)}::uuid);`,'service_role'));
const fetch=async(url,options)=>{
 if(String(url).includes('rebuild-version.json'))return {ok:marker!==null,status:marker?200:404,json:async()=>({revision:marker})};
 if(String(url).includes('/rpc/')){
  if(rpcFail)throw Error('fixture database outage');const b=JSON.parse(options.body);
  return {ok:true,json:()=>rpc(b.p_nonce,b.p_timestamp,b.p_published)};
 }
 hooks++;return {ok:!hookFail}; // NEVER performs a network request.
};
const invoke=async(make)=>{const r=await createRebuildHandler({env,fetch})(make());return {status:r.status,...await r.json()};};
const reset=()=>pg("DELETE FROM docstream_private.rebuild_nonces; UPDATE public.rebuild_queue SET pending=true,published_revision=NULL,lease_token=NULL,claimed_revision=NULL,lease_until=NULL,last_trigger_at=NULL;");
const checks=[];
try{
 // No key retrieval/signing/nonce access by clients, even when pg_net is PUBLIC.
 for(const role of ['anon','authenticated','untrusted','service_role']){
  await assert.rejects(pg('SELECT docstream_private.send_rebuild();',role),/permission denied/);
  await assert.rejects(pg('SELECT * FROM docstream_private.rebuild_nonces;',role),/permission denied/);
 }
 for(const role of ['anon','authenticated','untrusted']){
  await assert.rejects(pg('SELECT decrypted_secret FROM vault.decrypted_secrets;',role),/permission denied/);
  await assert.rejects(pg(`SELECT public.docstream_claim_signed_rebuild('${nonce()}',${stamp()},NULL);`,role),/permission denied/);
  assert.equal(await pg('SELECT count(*) FROM net.http_request_queue;',role),'0');
 }
 checks.push('Unauthorized roles cannot retrieve Vault keys, sign or consume nonces; pg_net deliberately readable');
 assert.equal(await pg("SELECT count(*) FROM cron.job WHERE jobname='docstream-publish-drain' AND schedule='*/5 * * * *' AND active"),'1');
 assert.equal(await pg("SELECT count(*) FROM pg_trigger WHERE tgname='docstream_publish_http'"),'3');
 assert.equal(await pg("SELECT count(*) FROM cron.job WHERE command LIKE '%x-rebuild-secret%' OR command LIKE '%isolated-hmac-fixture-secret%'"),'0');
 // SQL -> actual pg_net raw byte queue -> independent Node verifier, rolled back.
 const vectors=JSON.parse(await pg(`BEGIN;
 DO $q$ BEGIN
 PERFORM docstream_private.send_rebuild();
 PERFORM docstream_private.send_rebuild('{"schema":"public","table":"movies","type":"UPDATE"}',false);
 END $q$;
 SELECT coalesce(json_agg(json_build_object('url',url,'headers',headers,'body',convert_from(body,'UTF8'))),'[]'::json) FROM net.http_request_queue;
 ROLLBACK;`));
 assert.equal(vectors.length,2);
 for(const vector of vectors){
  assert.ok(!JSON.stringify(vector).includes(secret));assert.ok(!('x-rebuild-secret' in vector.headers));
  const request=new Request(vector.url,{method:'POST',headers:vector.headers,body:vector.body});
  assert.ok(verifySignature(request,Buffer.from(vector.body),secret));
  assert.equal(verifySignature(request,Buffer.from(vector.body+' '),secret),null);
 }
 checks.push('PostgreSQL pgcrypto + actual pg_net bytes match Node HMAC for drain/webhook; secret absent from queue');
 await reset();
 // Independent connections and independent handler closures: same signed nonce.
 const duplicate=signed();const raced=await Promise.all(Array.from({length:16},()=>invoke(duplicate)));
 assert.equal(raced.filter(r=>r.triggered).length,1);assert.equal(raced.filter(r=>r.status===409).length,15);assert.equal(hooks,1);
 checks.push('16 simultaneous same-nonce API instances: 1 claim/hook, 15 durable replay rejections');
 await reset();hooks=0;
 const unique=await Promise.all(Array.from({length:16},()=>invoke(signed())));
 assert.equal(unique.filter(r=>r.triggered).length,1);assert.equal(unique.filter(r=>r.reason==='active').length,15);assert.equal(hooks,1);
 checks.push('16 distinct concurrent signed wakes: 1 deployment claim, 15 active leases');
 for(const delta of [-180,60])assert.equal(JSON.parse(await pg(`SELECT public.docstream_claim_signed_rebuild('${nonce()}',floor(extract(epoch FROM clock_timestamp()))::bigint+(${delta}),NULL);`,'service_role')).reason,'unauthorized');
 const reused=nonce();await rpc(reused,stamp());assert.equal((await rpc(reused,stamp()+1)).reason,'replay');
 checks.push('Database independently rejects expired/future timestamps and nonce reuse with a different timestamp');
 // DB outage consumes nothing. Retry same signed bytes after recovery.
 await reset();hooks=0;rpcFail=true;const retry=signed();assert.equal((await invoke(retry)).status,503);rpcFail=false;
 assert.equal(await pg('SELECT count(*) FROM docstream_private.rebuild_nonces'),'0');assert.equal((await invoke(retry)).triggered,true);
 // Claim SQL error: atomic rollback also restores the nonce.
 await reset();
 await pg("CREATE FUNCTION public.fixture_fail_claim() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'isolated claim error'; END$$; CREATE TRIGGER fixture_fail_claim BEFORE UPDATE ON public.rebuild_queue FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_claim();");
 const atomicRetry=signed();assert.equal((await invoke(atomicRetry)).status,503);
 assert.equal(await pg('SELECT count(*) FROM docstream_private.rebuild_nonces'),'0');
 await pg('DROP TRIGGER fixture_fail_claim ON public.rebuild_queue; DROP FUNCTION public.fixture_fail_claim();');
 assert.equal((await invoke(atomicRetry)).triggered,true);
 checks.push('DB outage and claim SQL failure: no consumed nonce/no lost event; identical request succeeds after recovery');
 await reset();hooks=0;hookFail=true;const failed=signed();assert.equal((await invoke(failed)).status,502);
 assert.equal((await invoke(failed)).status,409);hookFail=false;assert.equal((await invoke(signed())).reason,'active');
 assert.equal(await pg('SELECT pending FROM public.rebuild_queue WHERE id=1'),'t');
 await pg("UPDATE public.rebuild_queue SET last_trigger_at=now()-interval '2 hours',lease_until=now()-interval '1 hour'");
 assert.equal((await invoke(signed())).triggered,true);
 marker=await pg('SELECT claimed_revision FROM public.rebuild_queue WHERE id=1');
 assert.equal((await invoke(signed())).reason,'idle');assert.equal(await pg('SELECT pending FROM public.rebuild_queue WHERE id=1'),'f');
 await pg("UPDATE public.rebuild_queue SET revision=gen_random_uuid(),pending=true");
 const before=hooks;assert.equal((await invoke(signed())).reason,'cooldown');assert.equal(hooks,before);
 checks.push('Hook failure retains nonce+pending; fresh nonce obeys lease; expired lease retries; live revision confirms; new content observes 3600s cooldown');
 // Each content type's real HTTP trigger plus unchanged outbox, rollback-safe.
 const events=JSON.parse(await pg(`BEGIN;
 INSERT INTO movies(id,title) VALUES(1,'isolated movie');
 UPDATE movies SET seasons='[{"number":1,"episodes":[{"video_url":"isolated"}]}]' WHERE id=1;
 UPDATE movies SET views=views+1,updated_at=now() WHERE id=1;
 INSERT INTO short_videos VALUES(1,'isolated short');
 INSERT INTO articles VALUES(1,'isolated draft',false);
 DELETE FROM articles WHERE id=1;
 SELECT json_build_object('http_count',(SELECT count(*) FROM net.http_request_queue),'outbox_pending',(SELECT pending FROM rebuild_queue WHERE id=1),'nonce_count',(SELECT count(*) FROM docstream_private.rebuild_nonces));
 ROLLBACK;`));
 assert.equal(events.http_count,5);assert.equal(events.outbox_pending,true);
 checks.push('Movies + nested episodes + short_videos + article insert/delete wake correctly; view-only writes create no wake; all fixture content rolled back');
 // Replacement guard refuses an accidentally granted signing oracle.
 const scheduler=await readFile(new URL('./scheduler-setup.sql',import.meta.url),'utf8');
 await assert.rejects(pg("BEGIN; GRANT EXECUTE ON FUNCTION docstream_private.send_rebuild(jsonb,boolean) TO anon;\n"+scheduler),/Unsafe private publishing privilege/);
 assert.equal(await pg("SELECT has_function_privilege('anon','docstream_private.send_rebuild(jsonb,boolean)','execute')"),'f');
 checks.push('Scheduler guard fails closed on signer privilege regression, despite hosted PUBLIC pg_net grants');
 console.log(checks.map(c=>'PASS: '+c).join('\n'));
 await writeFile(process.env.HMAC_TEST_REPORT || '/tmp/docstream-hmac-security-results.json',JSON.stringify({checks,passed:checks.length,concurrency:16,network:'none',credentials:'isolated fixtures only'},null,2));
}catch(e){console.error(e);process.exitCode=1;}
