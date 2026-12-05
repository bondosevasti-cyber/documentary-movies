-- DRAFT ONLY. Manual approval required. Pause cron and disable the 3 HTTP webhooks first.
-- Keep queue, rows and columns for recovery; never delete content or queue data.
begin;
drop trigger if exists docstream_publish_outbox on public.movies;
drop trigger if exists docstream_publish_outbox on public.short_videos;
drop trigger if exists docstream_publish_outbox on public.articles;
commit;
-- Use only if DB triggers themselves cause a content-write incident.
-- Prefer keeping them while rolling back the website: publication requests remain durable.
