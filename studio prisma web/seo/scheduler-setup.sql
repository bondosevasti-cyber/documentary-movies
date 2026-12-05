-- DRAFT ONLY: run manually ONLY after explicit approval and a verified production release.
-- Enable pg_cron and pg_net in Supabase Database > Extensions first.
-- In Supabase Vault UI create TWO secrets (do not paste secrets into this file):
-- docstream_rebuild_url = https://www.docstream.live/api/rebuild?drain=1
-- docstream_rebuild_secret = same cryptographically random REBUILD_SECRET as Vercel Production.
-- No service-role key and no deploy hook are stored in cron.job.
begin;
-- pg_net defaults may grant PUBLIC access to queued request headers. This queue
-- contains the worker secret; only server-side callers may access it.
-- Existing SECURITY INVOKER client calls to net.http_post must use a trusted
-- server wrapper instead. Supabase's DB webhook wrapper must remain definer-owned.
revoke all on net.http_request_queue from public, anon, authenticated;
do $$ declare r text; t text; begin
  if not exists(select 1 from pg_extension where extname='pg_cron') or
     not exists(select 1 from pg_extension where extname='pg_net') then
    raise exception 'Enable pg_cron and pg_net before scheduling';
  end if;
  foreach r in array array['anon','authenticated'] loop
    foreach t in array array['vault.secrets','vault.decrypted_secrets','net.http_request_queue'] loop
      if has_table_privilege(r,t,'select') then
        raise exception 'Unsafe client SELECT privilege: % on %. Review permissions before scheduling',r,t;
      end if;
    end loop;
  end loop;
  if (select count(*) from vault.decrypted_secrets where name in ('docstream_rebuild_url','docstream_rebuild_secret'))<>2 then
    raise exception 'Create exactly one of each required Vault secret';
  end if;
  if (select decrypted_secret from vault.decrypted_secrets where name='docstream_rebuild_url')<>'https://www.docstream.live/api/rebuild?drain=1' then
    raise exception 'Unexpected production worker URL';
  end if;
end $$;
select cron.schedule('docstream-publish-drain','*/5 * * * *',$job$
  delete from cron.job_run_details
    where jobid=(select jobid from cron.job where jobname='docstream-publish-drain')
    and end_time < now()-interval '7 days';
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='docstream_rebuild_url'),
    headers := jsonb_build_object('Content-Type','application/json','x-rebuild-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='docstream_rebuild_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
$job$);
commit;
-- Inspect cron.job_run_details AND net._http_response: SQL success means request queued,
-- NOT HTTP delivery. The durable queue remains pending even if pg_net loses a request.
-- Pause: select cron.unschedule('docstream-publish-drain');
