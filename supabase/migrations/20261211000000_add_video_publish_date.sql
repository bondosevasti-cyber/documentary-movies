-- Phase 5: real publication date for short videos.
--
-- Why: Google needs `uploadDate` on VideoObject and `publication_date` in the
-- video sitemap. The database has only `created_at`, which is the record's
-- creation time, not the video's upload date. The generator deliberately does
-- not substitute it, so short videos get no VideoObject today.
--
-- This migration adds a nullable column. Nothing is backfilled: a date is
-- written only when an administrator enters the real upload date.
--
-- Run in the Supabase SQL editor (or `supabase db push`). Additive, safe to
-- re-run, and it does not touch existing rows.
--
-- Rollback:
--   alter table public.short_videos drop column if exists published_at;

alter table public.short_videos
  add column if not exists published_at timestamptz;

comment on column public.short_videos.published_at is
  'Verified publication date of the video. Used for VideoObject.uploadDate and video-sitemap publication_date.';

-- Verification (expect 0 rows before any admin edit, and the column listed):
--   select count(*) from public.short_videos where published_at is not null;
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name = 'short_videos' and column_name = 'published_at';
