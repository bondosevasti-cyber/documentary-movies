-- Manual production approval required. No scheduler or HTTP webhook is activated here.
begin;
do $$ begin
  if to_regclass('public.movies') is null or to_regclass('public.short_videos') is null
     or to_regclass('public.articles') is null then
    raise exception 'Expected movies, short_videos, articles; inspect schema before migrating';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public'
    and table_name='movies' and column_name='seasons' and data_type='jsonb') then
    raise exception 'Expected movies.seasons jsonb (episodes are nested in movies)';
  end if;
end $$;

-- Compatible with the earlier, unexecuted queue migration.
create table if not exists public.rebuild_queue (
  id integer primary key, pending boolean not null default false,
  pending_since timestamptz, last_trigger_at timestamptz,
  last_result text not null default 'idle', last_event text
);
alter table public.rebuild_queue
  add column if not exists revision uuid not null default gen_random_uuid(),
  add column if not exists published_revision uuid,
  add column if not exists lease_token uuid,
  add column if not exists claimed_revision uuid,
  add column if not exists lease_until timestamptz;
alter table public.rebuild_queue enable row level security;
revoke all on public.rebuild_queue from public, anon, authenticated;
grant select, insert, update on public.rebuild_queue to service_role;
-- Remove any inherited policies if an earlier installation added them.
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='rebuild_queue'
  loop execute format('drop policy %I on public.rebuild_queue',p.policyname); end loop;
end $$;
insert into public.rebuild_queue(id,pending,pending_since) values(1,true,now())
on conflict(id) do update set pending=true, revision=gen_random_uuid(),pending_since=now();

create or replace function public.docstream_enqueue_rebuild() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- View counters are not publications. Episode JSON edits remain included.
  if TG_OP='UPDATE' and (to_jsonb(NEW)-'views'-'updated_at') = (to_jsonb(OLD)-'views'-'updated_at') then
    return null;
  end if;
  update public.rebuild_queue set revision=gen_random_uuid(),pending=true,
    pending_since=coalesce(pending_since,now()),last_event=TG_OP||':'||TG_TABLE_NAME where id=1;
  if not found then raise exception 'Publishing queue missing; refusing an untracked content change'; end if;
  return null;
end $$;
revoke all on function public.docstream_enqueue_rebuild() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['movies','short_videos','articles'] loop
    execute format('drop trigger if exists docstream_publish_outbox on public.%I',t);
    execute format('create trigger docstream_publish_outbox after insert or update or delete on public.%I for each row execute function public.docstream_enqueue_rebuild()',t);
  end loop;
end $$;

-- Read once BEFORE fetching build content. Only the resulting UUID is public.
create or replace function public.docstream_build_revision() returns uuid
language sql security invoker set search_path = '' as $$
  select revision from public.rebuild_queue where id=1;
$$;

-- One locked transaction acknowledges the LIVE artifact and leases the next build.
-- Pending is NEVER cleared by HTTP hook acceptance, timeout, crash or cooldown.
create or replace function public.docstream_claim_rebuild(p_published uuid default null,p_cooldown integer default 3600)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare q public.rebuild_queue; reason text; stamp timestamptz := clock_timestamp();
begin
  select * into strict q from public.rebuild_queue where id=1 for update;
  if p_published is not null and (p_published=q.revision or p_published=q.claimed_revision) then
    q.published_revision:=p_published;
    q.pending:=q.revision is distinct from p_published;
    q.lease_until:=null; q.lease_token:=null; q.claimed_revision:=null;
    update public.rebuild_queue set published_revision=q.published_revision,pending=q.pending,
      pending_since=case when q.pending then pending_since else null end,
      lease_until=null,lease_token=null,claimed_revision=null,last_result='published' where id=1;
  end if;
  -- Reconcile a rollback or an older deployment that became live out of order.
  if p_published is distinct from q.published_revision and not q.pending then
    q.pending:=true;
    update public.rebuild_queue set pending=true,pending_since=stamp,last_result='live-version-mismatch' where id=1;
  end if;
  if not q.pending then reason:='idle';
  elsif q.lease_until > stamp then reason:='active';
  elsif q.last_trigger_at + make_interval(secs=>greatest(3600,p_cooldown)) > stamp then reason:='cooldown';
  else
    update public.rebuild_queue set lease_token=gen_random_uuid(),claimed_revision=revision,
      lease_until=stamp+interval '30 minutes',last_trigger_at=stamp,last_result='claimed'
      where id=1 returning * into q;
    return jsonb_build_object('reason','claimed','pending',true,'token',q.lease_token,'revision',q.claimed_revision);
  end if;
  return jsonb_build_object('reason',reason,'pending',q.pending);
end $$;

revoke all on function public.docstream_build_revision() from public, anon, authenticated;
revoke all on function public.docstream_claim_rebuild(uuid,integer) from public, anon, authenticated;
grant execute on function public.docstream_build_revision() to service_role;
grant execute on function public.docstream_claim_rebuild(uuid,integer) to service_role;
commit;
