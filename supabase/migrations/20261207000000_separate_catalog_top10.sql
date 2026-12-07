-- Preserve existing positions; one independent ranking per content type.
begin;
lock table public.movies in share row exclusive mode;

alter table public.movies add constraint movies_catalog_top10_range
  check (top_10_position between 1 and 10);
-- The legacy index, if installed, enforced a single shared ranking.
drop index if exists public.movies_top10_position_unique;
create unique index movies_catalog_top10_unique
  on public.movies ((case when content_type = 'series' then 'series' else 'movie' end), top_10_position)
  where top_10_position is not null;

create or replace function public.set_catalog_top10_position(p_content_type text, p_position integer, p_movie_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if p_content_type is null or p_content_type not in ('movie', 'series')
     or p_position is null or p_position not between 1 and 10 then
    raise exception 'Invalid ranking type or position.' using errcode = '22023';
  end if;
  -- Shared lock also serializes any retained legacy RPC callers.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.movies.top_10_position', 0));
  if p_movie_id is not null then
    perform 1 from public.movies where id = p_movie_id
      and (case when content_type = 'series' then 'series' else 'movie' end) = p_content_type for update;
    if not found then
      raise exception 'Title not found or incorrect content type.' using errcode = 'P0002';
    end if;
  end if;
  update public.movies set top_10_position = null
    where top_10_position = p_position
      and (case when content_type = 'series' then 'series' else 'movie' end) = p_content_type
      and id is distinct from p_movie_id;
  if p_movie_id is not null then
    update public.movies set top_10_position = p_position where id = p_movie_id;
    if not found then
      raise exception 'Title is not editable.' using errcode = '42501';
    end if;
  end if;
end;
$$;
revoke all on function public.set_catalog_top10_position(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.set_catalog_top10_position(text, integer, uuid) to authenticated;

-- Retain compatibility without allowing old clients to clear both lists.
create or replace function public.set_movie_top10_position(p_position integer, p_movie_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare kind text;
begin
  if p_movie_id is not null then
    select case when content_type = 'series' then 'series' else 'movie' end
      into kind from public.movies where id = p_movie_id;
    if not found then raise exception 'Title not found.' using errcode = 'P0002'; end if;
  end if;
  perform public.set_catalog_top10_position(coalesce(kind, 'movie'), p_position, p_movie_id);
end;
$$;
revoke all on function public.set_movie_top10_position(integer, uuid) from public, anon, authenticated;
grant execute on function public.set_movie_top10_position(integer, uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
