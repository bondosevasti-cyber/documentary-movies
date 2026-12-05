\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.movies(id integer primary key, title text, seasons jsonb default '[]', views integer default 0, updated_at timestamptz);
create table public.short_videos(id integer primary key,title text);
create table public.articles(id integer primary key,title text,is_published boolean);
\i /migration.sql
-- Reapplication is safe and marks a new initial release.
\i /migration.sql
create function pg_temp.assert(v boolean,msg text) returns void language plpgsql as $$begin if not coalesce(v,false) then raise exception '%',msg; end if; end$$;
select pg_temp.assert((select relrowsecurity from pg_class where oid='public.rebuild_queue'::regclass),'RLS disabled');
select pg_temp.assert(not has_table_privilege('anon','public.rebuild_queue','select'),'anon read');
select pg_temp.assert(not has_table_privilege('authenticated','public.rebuild_queue','update'),'authenticated write');
select pg_temp.assert(not has_function_privilege('anon','public.docstream_claim_rebuild(uuid,integer)','execute'),'anon RPC');
select pg_temp.assert(not has_function_privilege('authenticated','public.docstream_build_revision()','execute'),'authenticated revision');
select pg_temp.assert(has_function_privilege('service_role','public.docstream_claim_rebuild(uuid,integer)','execute'),'service RPC');
insert into movies values(1,'movie','[]',0,null);
select revision as before_revision from rebuild_queue where id=1 \gset
update movies set views=views+1,updated_at=now() where id=1;
select pg_temp.assert((select revision=:'before_revision' from rebuild_queue where id=1),'view-only update queued');
update movies set seasons='[{"number":1,"episodes":[{"number":1,"video_url":"new"}]}]' where id=1;
select pg_temp.assert((select revision<>:'before_revision' from rebuild_queue where id=1),'episode update lost');
select revision as before_revision from rebuild_queue where id=1 \gset
begin;
insert into short_videos values(1,'rollback');
rollback;
select pg_temp.assert((select revision=:'before_revision' from rebuild_queue where id=1),'rollback changed queue');
insert into short_videos values(1,'short');
select pg_temp.assert((select revision<>:'before_revision' from rebuild_queue where id=1),'short insert lost');
select revision as before_revision from rebuild_queue where id=1 \gset
insert into articles values(1,'draft',false);
update articles set is_published=true where id=1;
delete from articles where id=1;
select pg_temp.assert((select revision<>:'before_revision' from rebuild_queue where id=1),'article events lost');
-- Claim as the actual service role, then preserve pending until artifact is live.
set role service_role;
select public.docstream_claim_rebuild(null,3600)->>'reason' as reason \gset
reset role;
select pg_temp.assert(:'reason'='claimed','first claim');
select claimed_revision as first_revision from rebuild_queue where id=1 \gset
select pg_temp.assert((select pending from rebuild_queue where id=1),'claim lost pending');
select pg_temp.assert(public.docstream_claim_rebuild(null,3600)->>'reason'='active','lease not enforced');
update movies set title='arrived during deployment' where id=1;
select pg_temp.assert(public.docstream_claim_rebuild(:'first_revision',3600)->>'reason'='cooldown','new content not retained');
select pg_temp.assert((select pending from rebuild_queue where id=1),'new content acknowledged incorrectly');
-- Timeout/crash/failure: no acknowledgement => lease expires, pending persists.
update rebuild_queue set last_trigger_at=now()-interval '2 hours',lease_until=now()-interval '1 hour';
select pg_temp.assert(public.docstream_claim_rebuild(null,3600)->>'reason'='claimed','retry failed');
select claimed_revision as second_revision from rebuild_queue where id=1 \gset
select pg_temp.assert(public.docstream_claim_rebuild(:'second_revision',3600)->>'reason'='idle','live artifact not acknowledged');
select pg_temp.assert((select not pending from rebuild_queue where id=1),'published still pending');
select pg_temp.assert(public.docstream_claim_rebuild(null,3600)->>'reason'='cooldown','missing live marker not reconciled');
select pg_temp.assert(public.docstream_claim_rebuild(:'second_revision',3600)->>'reason'='idle','restored marker not acknowledged');
select pg_temp.assert(public.docstream_claim_rebuild(:'first_revision',3600)->>'reason'='cooldown','rollback not reconciled');
-- Simulate a write-permission/storage failure: content must not commit untracked.
do $$begin
  delete from public.rebuild_queue where id=1;
  begin
    insert into public.short_videos values(2,'must fail');
    raise exception 'UNTRACKED COMMIT';
  exception when others then
    if SQLERRM='UNTRACKED COMMIT' then raise; end if;
  end;
  if exists(select from public.short_videos where id=2) then raise exception 'untracked row survived'; end if;
  raise exception 'restore test transaction';
exception when others then if SQLERRM<>'restore test transaction' then raise; end if; end $$;
-- Prepare parallel independent DB connections, without relying on JS mocks.
update rebuild_queue set pending=true,lease_until=null,last_trigger_at=null;
