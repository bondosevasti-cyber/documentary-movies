begin;

create table docstream_private.indexnow_control (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  generation bigint not null default 0,
  snapshot jsonb not null default '{}',
  next_batch_at timestamptz not null default '-infinity',
  lease uuid,
  lease_until timestamptz
);
insert into docstream_private.indexnow_control default values;

create table docstream_private.indexnow_queue (
  path text primary key,
  fingerprint text not null,
  pending boolean not null default true,
  next_at timestamptz not null default now(),
  last_sent_at timestamptz,
  attempts integer not null default 0,
  lease uuid
);
alter table docstream_private.indexnow_control enable row level security;
alter table docstream_private.indexnow_queue enable row level security;
revoke all on docstream_private.indexnow_control, docstream_private.indexnow_queue
  from public, anon, authenticated, service_role;

create function public.docstream_claim_indexnow(
  p_generation bigint, p_pages jsonb, p_nonce text default null, p_timestamp bigint default null,
  p_paths text[] default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  state docstream_private.indexnow_control%rowtype;
  stamp timestamptz := pg_catalog.clock_timestamp();
  token uuid;
  batch jsonb;
begin
  -- Manual calls consume their own HMAC nonce. Scheduler calls already consumed
  -- a nonce transactionally through docstream_claim_signed_rebuild.
  if p_nonce is not null then
    if p_nonce !~ '^[0-9a-f]{32}$' or p_timestamp is null or
       p_timestamp not between floor(extract(epoch from stamp))::bigint-120 and floor(extract(epoch from stamp))::bigint+30 then
      return '{"reason":"unauthorized"}';
    end if;
    delete from docstream_private.rebuild_nonces where accepted_at < stamp - interval '24 hours';
    insert into docstream_private.rebuild_nonces(nonce,signed_at)
      values(p_nonce,pg_catalog.to_timestamp(p_timestamp)) on conflict do nothing;
    if not found then return '{"reason":"replay"}'; end if;
  end if;
  select * into state from docstream_private.indexnow_control where id for update;
  if not state.enabled then return '{"reason":"disabled"}'; end if;
  if p_generation is null or p_generation <= 0 or p_pages is null or jsonb_typeof(p_pages) <> 'object'
     or p_pages->>'/' is null or (select count(*) from jsonb_each(p_pages)) > 10000
     or exists(select 1 from jsonb_each_text(p_pages) as page(url, hash)
       where url !~ '^(/|/(films|series|videos|articles)/|/(about|privacy|terms|documents)\.html|/(film|series|video|article)/[a-z0-9-]+(/season-[0-9]+(/episode-[0-9]+)?)?/)$'
          or hash is null or hash !~ '^[0-9a-f]{64}$') then
    raise exception 'Invalid IndexNow snapshot' using errcode = '22023';
  end if;
  if p_generation < state.generation then return '{"reason":"stale"}'; end if;
  if p_generation = state.generation and p_pages <> state.snapshot then
    raise exception 'Conflicting IndexNow snapshot' using errcode = '22023';
  end if;

  -- One worker across all instances. Its lease expires after crashes.
  if state.lease_until > stamp then return '{"reason":"active"}'; end if;
  if p_generation > state.generation then
    if state.generation > 0 then
      insert into docstream_private.indexnow_queue(path,fingerprint)
        select key,value from jsonb_each_text(p_pages) where state.snapshot->>key is distinct from value
        union all
        select key,'removed' from jsonb_each_text(state.snapshot) where not p_pages ? key
        on conflict(path) do update set fingerprint=excluded.fingerprint, pending=true, lease=null,
          attempts=0, next_at=greatest(stamp,docstream_private.indexnow_queue.last_sent_at + interval '6 hours');
    end if;
    update docstream_private.indexnow_control set generation=p_generation,snapshot=p_pages where id;
  end if;
  if state.next_batch_at > stamp then return '{"reason":"cooldown"}'; end if;

  token := pg_catalog.gen_random_uuid();
  with selected as (
    select path from docstream_private.indexnow_queue where pending and next_at <= stamp
      and (p_paths is null or path = any(p_paths))
      order by next_at,path limit 50
  ), claimed as (
    update docstream_private.indexnow_queue q set lease=token, attempts=least(q.attempts+1,10)
      from selected where q.path=selected.path returning q.path,q.fingerprint
  )
  select jsonb_agg(jsonb_build_object('path',path,'removed',fingerprint='removed')) into batch from claimed;
  if batch is null then return '{"reason":"idle"}'; end if;
  update docstream_private.indexnow_control set lease=token,lease_until=stamp+interval '90 seconds',
    next_batch_at=stamp+interval '1 minute' where id;
  return jsonb_build_object('reason','claimed','lease',token,'items',batch);
end;
$$;

create function public.docstream_finish_indexnow(p_lease uuid, p_sent text[], p_discarded text[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  state docstream_private.indexnow_control%rowtype;
  stamp timestamptz := pg_catalog.clock_timestamp();
begin
  select * into state from docstream_private.indexnow_control where id for update;
  if p_lease is null or p_lease is distinct from state.lease or state.lease_until <= stamp then
    return false;
  end if;
  update docstream_private.indexnow_queue
    set pending=not (path = any(p_sent) or path = any(p_discarded)),
      last_sent_at=case when path = any(p_sent) then stamp else last_sent_at end,
      next_at=case when path = any(p_sent) or path = any(p_discarded) then stamp+interval '6 hours'
        else stamp + least(interval '6 hours', interval '5 minutes' * power(2,attempts-1)) end,
      lease=null
    where lease=p_lease;
  update docstream_private.indexnow_control set lease=null,lease_until=null where id;
  -- Keep successful rows for cooldown; prune them after the retention period.
  delete from docstream_private.indexnow_queue where not pending and next_at < stamp - interval '1 day';
  return true;
end;
$$;

revoke all on function public.docstream_claim_indexnow(bigint,jsonb,text,bigint,text[]) from public,anon,authenticated;
revoke all on function public.docstream_finish_indexnow(uuid,text[],text[]) from public,anon,authenticated;
grant execute on function public.docstream_claim_indexnow(bigint,jsonb,text,bigint,text[]) to service_role;
grant execute on function public.docstream_finish_indexnow(uuid,text[],text[]) to service_role;
notify pgrst,'reload schema';
commit;
