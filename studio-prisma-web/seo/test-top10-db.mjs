// Isolated PostgreSQL only: no network, credentials, public content or paid resources.
import assert from 'node:assert/strict';
import {execFileSync, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const name = 'docstream-top10-test-' + process.pid;
const docker = (...args) => execFileSync('docker', args, {encoding: 'utf8'});
const args = ['exec', '-i', name, 'psql', '-h', '/tmp', '-U', 'fixture', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'];
const sql = text => execFileSync('docker', args, {input: text, encoding: 'utf8'}).trim();
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const admin = "set role authenticated;set app.fixture_admin='on';";
try {
  docker('run', '--pull=never', '-d', '--name', name, '--network', 'none', '--user', 'postgres', '--tmpfs', '/tmp:rw,exec,mode=1777', '--entrypoint', 'sh', 'public.ecr.aws/supabase/postgres:17.12.0.002', '-c', "initdb -D /tmp/pgdata -U fixture -A trust >/dev/null && pg_ctl -D /tmp/pgdata -l /tmp/postgres.log -o '-k /tmp -c listen_addresses=' start >/dev/null && touch /tmp/ready && exec sleep infinity");
  for (let i = 0; ; i++) {
    try {docker('exec', name, 'test', '-f', '/tmp/ready'); break;} catch {if (i === 40) throw Error('isolated database did not start');}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  sql(`create role authenticated;create role anon;
    create function public.is_admin() returns boolean language sql stable as $$select current_setting('app.fixture_admin',true)='on'$$;
    create table public.movies(id uuid primary key,content_type text,top_10_position integer,title text);
    alter table public.movies enable row level security;
    grant select,update on public.movies to authenticated;
    create policy admin_only on public.movies to authenticated using(public.is_admin()) with check(public.is_admin());
    insert into public.movies values('${id(1)}','movie',1,'original movie'),('${id(2)}','movie',2,'second movie'),('${id(3)}','series',1,'original series'),('${id(4)}','series',2,'second series');`);
  const before = sql('select jsonb_agg(m order by id) from public.movies m');
  sql(readFileSync(path.join(repo, 'supabase/migrations/20261207000000_separate_catalog_top10.sql'), 'utf8'));
  assert.equal(sql('select jsonb_agg(m order by id) from public.movies m'), before, 'migration must preserve all existing data');
  sql(admin + `select public.set_catalog_top10_position('movie',1,'${id(2)}');`);
  assert.equal(sql(`select top_10_position from public.movies where id='${id(3)}'`), '1');
  assert.equal(sql(`select top_10_position is null from public.movies where id='${id(1)}'`), 't');
  sql(admin + "select public.set_catalog_top10_position('movie',1,null);");
  assert.equal(sql(`select top_10_position from public.movies where id='${id(3)}'`), '1', 'clearing movies must not clear series');
  const snapshot = sql('select jsonb_agg(m order by id) from public.movies m');
  for (const call of [`public.set_catalog_top10_position('movie',1,'${id(3)}')`, `public.set_catalog_top10_position('series',0,null)`, `public.set_catalog_top10_position('series',11,null)`, `public.set_catalog_top10_position(null,1,null)`, `public.set_catalog_top10_position('series',1,'${id(99)}')`]) {
    assert.throws(() => sql(admin + 'select ' + call));
    assert.equal(sql('select jsonb_agg(m order by id) from public.movies m'), snapshot, 'failed assignment must roll back');
  }
  assert.equal(sql("select has_function_privilege('anon','public.set_catalog_top10_position(text,integer,uuid)','execute')"), 'f');
  assert.throws(() => sql("set role authenticated;set app.fixture_admin='off';select public.set_catalog_top10_position('movie',1,null)"));
  sql(admin + `select public.set_catalog_top10_position('series',1,'${id(3)}');select public.set_catalog_top10_position('movie',1,'${id(1)}');`);
  const execute = promisify(execFile);
  await Promise.all(Array.from({length: 16}, (_, i) => execute('docker', [...args, '-c', admin + `select public.set_catalog_top10_position('${i % 2 ? 'movie' : 'series'}',1,'${id(i % 2 ? (i % 4 === 1 ? 1 : 2) : (i % 4 === 0 ? 3 : 4))}');`])));
  assert.equal(sql('select count(*) from public.movies where top_10_position=1'), '2', 'one winner per list under concurrency');
  assert.equal(sql('select count(*) from public.movies'), '4');
  assert.equal(sql("select count(*) from pg_proc where proname in ('set_catalog_top10_position','set_movie_top10_position') and (prosecdef or not ('search_path=\"\"'=any(proconfig)))"), '0');
  console.log('PASS: migration preserves data; separate #1 positions; move and clear isolation; invalid/mismatched assignments roll back; anon and non-admin denied; 16 concurrent calls; invoker permissions and fixed search paths');
} finally {try {docker('rm', '-f', name);} catch {}}
