// Isolated PostgreSQL only: no network, credentials, public content or paid resources.
import assert from 'node:assert/strict';
import {execFileSync, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const name = 'docstream-indexnow-test-' + process.pid;
const docker = (...args) => execFileSync('docker', args, {encoding: 'utf8'});
const args = ['exec', '-i', name, 'psql', '-h', '/tmp', '-U', 'fixture', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'];
const sql = text => execFileSync('docker', args, {input: text, encoding: 'utf8'}).trim();
try {
  docker('run', '--pull=never', '-d', '--name', name, '--network', 'none', '--user', 'postgres', '--tmpfs', '/tmp:rw,exec,mode=1777', '--entrypoint', 'sh', 'public.ecr.aws/supabase/postgres:17.12.0.002', '-c', "initdb -D /tmp/pgdata -U fixture -A trust >/dev/null && pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o '-k /tmp -c listen_addresses=' start >/dev/null && touch /tmp/ready && exec sleep infinity");
  for (let i = 0; ; i++) {
    try {docker('exec', name, 'test', '-f', '/tmp/ready'); break;} catch {if (i === 40) throw Error('isolated database did not start');}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  sql(`create role authenticated; create role anon; create role service_role;
    create schema docstream_private;
    create table docstream_private.rebuild_nonces(nonce text primary key,signed_at timestamptz,accepted_at timestamptz default now());`);
  sql(readFileSync(path.join(repo, 'supabase/migrations/20261211010000_durable_indexnow.sql'), 'utf8'));
  const hash = n => String(n).repeat(64);
  const base = {'/':hash(1), '/film/updated/':hash(2), '/film/removed/':hash(3)};
  const next = {...base, '/film/updated/':hash(4), '/film/new/':hash(5)};
  delete next['/film/removed/'];
  const command = (generation,pages) => `select public.docstream_claim_indexnow(${generation},'${JSON.stringify(pages)}');`;
  const claim = (generation,pages) => JSON.parse(sql('set role service_role;'+command(generation,pages)));
  assert.equal(claim(1,base).reason,'disabled');
  sql('update docstream_private.indexnow_control set enabled=true');
  assert.equal(claim(1,base).reason,'idle','first baseline sends nothing');
  const parallel = await Promise.all(Array.from({length:12},()=>promisify(execFile)('docker',[...args,'-c','set role service_role;'+command(2,next)])));
  const acquired = parallel.map(r=>JSON.parse(r.stdout)).filter(r=>r.reason==='claimed');
  assert.equal(acquired.length,1);
  assert.equal(parallel.filter(r=>JSON.parse(r.stdout).reason==='active').length,11);
  const [first] = acquired;
  assert.deepEqual(first.items.map(i=>i.path).sort(),['/film/new/','/film/removed/','/film/updated/']);
  const finish = (token, sent = '{}', discarded = '{}') =>
    sql(`set role service_role;select public.docstream_finish_indexnow('${token}','${sent}','${discarded}');`);
  assert.equal(finish(first.lease,'{/film/new/}','{/film/removed/}'),'t');
  assert.equal(claim(2,next).reason,'cooldown');
  assert.equal(sql("select count(*) from docstream_private.indexnow_queue where pending and next_at > now()+interval '4 minutes'"),'1');
  sql("update docstream_private.indexnow_queue set next_at=now()-interval '1 second' where pending;update docstream_private.indexnow_control set next_batch_at=now()-interval '1 second';");
  const retry=claim(2,next);
  assert.equal(retry.items[0].path,'/film/updated/');
  sql("update docstream_private.indexnow_control set lease_until=now()-interval '1 second',next_batch_at=now()-interval '1 second'");
  const recovered=claim(2,next);
  assert.notEqual(recovered.lease,retry.lease);
  assert.equal(finish(retry.lease),'f');
  assert.equal(finish(recovered.lease,'{/film/updated/}'),'t');
  assert.equal(claim(1,base).reason,'stale');
  const edited={...next,'/film/new/':hash(6)};
  assert.equal(claim(3,edited).reason,'cooldown');
  assert.equal(sql("select count(*) from docstream_private.indexnow_queue where pending and next_at > now()+interval '5 hours'"),'1');
  assert.equal(sql("select has_function_privilege('anon','public.docstream_claim_indexnow(bigint,jsonb,text,bigint,text[])','execute')"),'f');
  assert.equal(sql("select has_table_privilege('service_role','docstream_private.indexnow_queue','select')"),'f');
  const signed = `set role service_role; select public.docstream_claim_indexnow(3,'${JSON.stringify(edited)}','${'a'.repeat(32)}',floor(extract(epoch from now()))::bigint);`;
  assert.equal(JSON.parse(sql(signed)).reason,'cooldown');
  assert.equal(JSON.parse(sql(signed)).reason,'replay');
  assert.throws(()=>claim(4,{...edited,'/admin.html':hash(9)}));
  assert.equal(sql('select generation from docstream_private.indexnow_control'),'3');
  console.log('PASS: dormant migration, baseline, atomic 12-worker claim, changed/new/removed, cooldown, retry, lease recovery, stale completion, replay and role isolation');
} finally {
  try {docker('rm','-f',name);} catch {}
}
