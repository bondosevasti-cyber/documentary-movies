-- DRAFT ACTIVATION. Separate approval after HMAC migration + verified Production.
-- Never put a key in trigger arguments. Private Vault signer queues metadata only.
BEGIN;
DO $$ DECLARE t text; existing oid; BEGIN
 IF to_regprocedure('docstream_private.wake_rebuild()') IS NULL OR NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') THEN RAISE EXCEPTION 'Missing HMAC infrastructure'; END IF;
 FOREACH t IN ARRAY ARRAY['movies','short_videos','articles'] LOOP
  IF EXISTS(SELECT 1 FROM pg_trigger tr JOIN pg_proc p ON p.oid=tr.tgfoid WHERE tr.tgrelid=format('public.%I',t)::regclass AND NOT tr.tgisinternal
    AND (p.proname='http_request' OR tr.tgname LIKE 'docstream%http%') AND tr.tgname<>'docstream_publish_http') THEN RAISE EXCEPTION 'Review existing webhook on %; refusing duplicates',t; END IF;
  SELECT tgfoid INTO existing FROM pg_trigger WHERE tgrelid=format('public.%I',t)::regclass AND tgname='docstream_publish_http';
  IF FOUND THEN
   IF existing<>'docstream_private.wake_rebuild()'::regprocedure THEN RAISE EXCEPTION 'Unexpected webhook'; END IF;
  ELSE
   EXECUTE format('CREATE TRIGGER docstream_publish_http AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION docstream_private.wake_rebuild()',t);
  END IF;
 END LOOP;
END $$;
COMMIT;
