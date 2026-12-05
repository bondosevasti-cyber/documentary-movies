-- Storage/admin security is retained on application rollback. Removing these
-- restrictive guards would reactivate broad legacy writes. Do not drop policies,
-- buckets, files or role tables. Pause publishing using the operation below only.
BEGIN;
DO $$BEGIN
 IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='docstream-publish-drain';
 END IF;
END$$;
COMMIT;
-- HTTP triggers must be paused separately before rolling back to a legacy API.
