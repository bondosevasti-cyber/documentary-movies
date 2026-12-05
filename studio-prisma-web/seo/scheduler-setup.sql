-- DRAFT ACTIVATION. Separate production approval required after HMAC migration/release.
-- Enable pg_cron/pg_net separately. Vault UI (never enter keys in this SQL):
-- docstream_rebuild_url = https://www.docstream.live/api/rebuild?drain=1
-- docstream_rebuild_secret = existing Production REBUILD_SECRET.
BEGIN;
DO $$ DECLARE r text; t text; BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') OR NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') THEN RAISE EXCEPTION 'Enable pg_cron and pg_net'; END IF;
 IF (SELECT count(*) FROM vault.secrets WHERE name IN ('docstream_rebuild_url','docstream_rebuild_secret'))<>2 THEN RAISE EXCEPTION 'Create exactly one of each Vault entry'; END IF;
 IF (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='docstream_rebuild_url') IS DISTINCT FROM 'https://www.docstream.live/api/rebuild?drain=1' OR
    (SELECT octet_length(decrypted_secret) FROM vault.decrypted_secrets WHERE name='docstream_rebuild_secret')<32 THEN RAISE EXCEPTION 'Invalid signing configuration'; END IF;
 -- Hosted pg_net queues are UNTRUSTED/readable/mutable; never rely on secrecy.
 -- Replaces the ineffective queue REVOKE guard with Vault/signer/nonce isolation.
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_schema_privilege(r,'docstream_private','USAGE') OR
     has_table_privilege(r,'docstream_private.rebuild_nonces','SELECT') OR
     has_table_privilege(r,'docstream_private.rebuild_nonces','INSERT') OR
     has_function_privilege(r,'docstream_private.send_rebuild(jsonb,boolean)','EXECUTE') OR
     has_function_privilege(r,'docstream_private.wake_rebuild()','EXECUTE') THEN RAISE EXCEPTION 'Unsafe private publishing privilege for %',r; END IF;
 END LOOP;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  FOREACH t IN ARRAY ARRAY['vault.secrets','vault.decrypted_secrets'] LOOP
   IF has_table_privilege(r,t,'SELECT') THEN RAISE EXCEPTION 'Unsafe Vault access for %',r; END IF;
  END LOOP;
  IF has_function_privilege(r,'public.docstream_claim_signed_rebuild(text,bigint,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unsafe replay RPC access for %',r; END IF;
 END LOOP;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='docstream_private.rebuild_nonces'::regclass) OR
    EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='docstream_private' AND tablename='rebuild_nonces') THEN RAISE EXCEPTION 'Unsafe nonce RLS'; END IF;
END $$;
SELECT cron.schedule('docstream-publish-drain','*/5 * * * *',$job$
 DELETE FROM cron.job_run_details WHERE jobid=(SELECT jobid FROM cron.job WHERE jobname='docstream-publish-drain') AND end_time<now()-interval '7 days';
 SELECT docstream_private.send_rebuild();
$job$);
COMMIT;
-- Pause: SELECT cron.unschedule('docstream-publish-drain');
-- Inspect cron.job_run_details AND net._http_response: enqueue is NOT delivery.
