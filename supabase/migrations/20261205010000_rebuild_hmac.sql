-- APPROVAL REQUIRED. New migration: primitives only; no jobs, webhooks or HTTP calls.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS docstream_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA docstream_private FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA docstream_private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE IF NOT EXISTS docstream_private.rebuild_nonces (
 nonce text PRIMARY KEY CHECK (nonce ~ '^[0-9a-f]{32}$'),
 signed_at timestamptz NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE docstream_private.rebuild_nonces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON docstream_private.rebuild_nonces FROM PUBLIC, anon, authenticated, service_role;

-- Verify HMAC in the server BEFORE invoking. Nonce + existing claim share one
-- transaction. PK conflicts serialize independent connections/instances.
CREATE OR REPLACE FUNCTION public.docstream_claim_signed_rebuild(p_nonce text,p_timestamp bigint,p_published uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE stamp bigint := floor(extract(epoch FROM clock_timestamp()))::bigint; accepted text;
BEGIN
 IF p_nonce IS NULL OR p_nonce !~ '^[0-9a-f]{32}$' OR p_timestamp IS NULL OR
    p_timestamp NOT BETWEEN 1000000000 AND 9999999999 OR p_timestamp<stamp-120 OR p_timestamp>stamp+30 THEN
  RETURN jsonb_build_object('reason','unauthorized');
 END IF;
 -- Retention far exceeds signature lifetime; consumed nonces never get released on HTTP failures.
 DELETE FROM docstream_private.rebuild_nonces WHERE accepted_at<clock_timestamp()-interval '24 hours';
 INSERT INTO docstream_private.rebuild_nonces(nonce,signed_at) VALUES(p_nonce,to_timestamp(p_timestamp))
  ON CONFLICT(nonce) DO NOTHING RETURNING nonce INTO accepted;
 IF accepted IS NULL THEN RETURN jsonb_build_object('reason','replay'); END IF;
 RETURN public.docstream_claim_rebuild(p_published,3600);
END $$;
REVOKE ALL ON FUNCTION public.docstream_claim_signed_rebuild(text,bigint,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.docstream_claim_signed_rebuild(text,bigint,uuid) TO service_role;

-- Fixed-origin sender, not a generic signing oracle. Only postgres/owner may
-- invoke it. Vault key remains in backend memory; only signature reaches pg_net.
CREATE OR REPLACE FUNCTION docstream_private.send_rebuild(p_body jsonb DEFAULT '{}'::jsonb,p_drain boolean DEFAULT true)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE secret_value text; worker_url text; endpoint text; body_text text;
 stamp text; nonce_value text; canonical text; signature_value text;
BEGIN
 IF p_drain IS NULL OR p_body IS NULL OR jsonb_typeof(p_body)<>'object' THEN RAISE EXCEPTION 'Invalid publication notification'; END IF;
 IF p_drain THEN
  IF p_body<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid drain payload'; END IF;
  endpoint := '/api/rebuild?drain=1';
 ELSE
  IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p_body) k) IS DISTINCT FROM ARRAY['schema','table','type']::text[] OR
     p_body->>'schema' IS DISTINCT FROM 'public' OR coalesce(p_body->>'table','') NOT IN ('movies','short_videos','articles') OR
     coalesce(p_body->>'type','') NOT IN ('INSERT','UPDATE','DELETE') THEN RAISE EXCEPTION 'Invalid publication notification'; END IF;
  endpoint := '/api/rebuild';
 END IF;
 SELECT decrypted_secret INTO STRICT secret_value FROM vault.decrypted_secrets WHERE name='docstream_rebuild_secret';
 SELECT decrypted_secret INTO STRICT worker_url FROM vault.decrypted_secrets WHERE name='docstream_rebuild_url';
 IF worker_url IS DISTINCT FROM 'https://www.docstream.live/api/rebuild?drain=1' OR secret_value IS NULL OR octet_length(secret_value)<32 THEN RAISE EXCEPTION 'Invalid signing configuration'; END IF;
 body_text := p_body::text; -- pg_net transmits convert_to(body::text,'UTF8').
 stamp := floor(extract(epoch FROM clock_timestamp()))::bigint::text;
 nonce_value := encode(extensions.gen_random_bytes(16),'hex');
 canonical := array_to_string(ARRAY['DOCSTREAM-REBUILD-HMAC-SHA256-V1',stamp,nonce_value,'POST',endpoint,
  encode(extensions.digest(convert_to(body_text,'UTF8'),'sha256'),'hex')],E'\n');
 signature_value := 'v1='||encode(extensions.hmac(convert_to(canonical,'UTF8'),convert_to(secret_value,'UTF8'),'sha256'),'hex');
 RETURN net.http_post(url := 'https://www.docstream.live'||endpoint,
  headers := jsonb_build_object('Content-Type','application/json','x-docstream-timestamp',stamp,'x-docstream-nonce',nonce_value,'x-docstream-signature',signature_value),
  body := p_body,timeout_milliseconds := 25000);
END $$;
REVOKE ALL ON FUNCTION docstream_private.send_rebuild(jsonb,boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION docstream_private.wake_rebuild() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF TG_TABLE_SCHEMA<>'public' OR TG_TABLE_NAME NOT IN ('movies','short_videos','articles') THEN RAISE EXCEPTION 'Unexpected publication source'; END IF;
 IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'views'-'updated_at')=(to_jsonb(OLD)-'views'-'updated_at') THEN RETURN NULL; END IF;
 BEGIN
  PERFORM docstream_private.send_rebuild(jsonb_build_object('schema',TG_TABLE_SCHEMA,'table',TG_TABLE_NAME,'type',TG_OP),false);
 EXCEPTION WHEN OTHERS THEN
  -- Outbox is authoritative. Fresh cron signatures recover a failed wake.
  RAISE WARNING 'Publication HTTP wake unavailable; durable outbox retained';
 END;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION docstream_private.wake_rebuild() FROM PUBLIC, anon, authenticated, service_role;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN (VALUES('vault.secrets'),('vault.decrypted_secrets'))t(name)
  WHERE r.rolname IN ('anon','authenticated') AND has_table_privilege(r.rolname,t.name,'SELECT')) THEN RAISE EXCEPTION 'Unsafe client access to Vault'; END IF;
 IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='docstream_private')<>'postgres' THEN RAISE EXCEPTION 'Unexpected private schema owner'; END IF;
END $$;
COMMIT;
