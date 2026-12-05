-- Preserve signatures, owners, existing ACLs, counter semantics and invoker/definer modes.
-- No content DML, no new grants and no trigger replacement.
begin;
create or replace function public.increment_movie_views(movie_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  update public.movies set views = coalesce(views, 0) + 1 where id = movie_id;
end;
$function$;
create or replace function public.increment_short_views(video_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
begin
  update public.short_videos set views = coalesce(views, 0) + 1 where id = video_id;
end;
$function$;
create or replace function public.increment_views(video_id uuid)
returns void language plpgsql security invoker set search_path = '' as $function$
begin
  update public.videos set views = views + 1 where id = video_id;
end;
$function$;
create or replace function public.update_updated_at_column()
returns trigger language plpgsql security invoker set search_path = '' as $function$
begin
  new.updated_at = current_timestamp;
  return new;
end;
$function$;
commit;
