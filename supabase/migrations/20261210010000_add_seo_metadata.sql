-- SEO fields for DocStream.live.
-- Purely additive: no row is changed, no policy is dropped and no URL changes.
-- Safe to run more than once (IF NOT EXISTS everywhere).
begin;

do $$ begin
  if to_regclass('public.movies') is null
     or to_regclass('public.short_videos') is null
     or to_regclass('public.articles') is null
     or to_regclass('public.site_settings') is null then
    raise exception 'Expected movies, short_videos, articles and site_settings; inspect schema before migrating';
  end if;
end $$;

-- Movies and series ---------------------------------------------------------
alter table public.movies
  add column if not exists slug text,
  add column if not exists seo_title text,
  add column if not exists meta_description text,
  add column if not exists search_tags text,
  add column if not exists image_alt text,
  add column if not exists image_caption text,
  add column if not exists social_image_url text,
  add column if not exists seo_noindex boolean not null default false;

comment on column public.movies.slug is 'Stable canonical URL slug. Never change it after a page is indexed.';
comment on column public.movies.seo_title is 'Optional <title> override. Empty means the generator writes one.';
comment on column public.movies.meta_description is 'Optional meta description (recommended 140-160 chars).';
comment on column public.movies.search_tags is 'Comma/newline separated topics rendered as visible tags and keywords.';
comment on column public.movies.image_alt is 'Alt text for the poster used on the page and in image sitemaps.';
comment on column public.movies.image_caption is 'Visible caption for the poster.';
comment on column public.movies.social_image_url is 'Optional 1200x630 Open Graph image.';
comment on column public.movies.seo_noindex is 'Exclude this title from sitemaps and search indexes.';

-- Short videos --------------------------------------------------------------
alter table public.short_videos
  add column if not exists slug text,
  add column if not exists seo_title text,
  add column if not exists meta_description text,
  add column if not exists search_tags text,
  add column if not exists image_alt text,
  add column if not exists image_caption text,
  add column if not exists social_image_url text,
  add column if not exists seo_noindex boolean not null default false;

comment on column public.short_videos.slug is 'Stable canonical URL slug. Never change it after a page is indexed.';
comment on column public.short_videos.seo_noindex is 'Exclude this video from sitemaps and search indexes.';

-- Articles ------------------------------------------------------------------
alter table public.articles
  add column if not exists seo_title text,
  add column if not exists meta_description text,
  add column if not exists search_tags text,
  add column if not exists image_alt text,
  add column if not exists image_caption text,
  add column if not exists social_image_url text,
  add column if not exists seo_noindex boolean not null default false;

comment on column public.articles.seo_title is 'Optional <title> override. Empty means the generator writes one.';
comment on column public.articles.seo_noindex is 'Exclude this article from sitemaps and search indexes (301/404 policy unchanged).';

-- Homepage branding ---------------------------------------------------------
alter table public.site_settings
  add column if not exists home_brand_image_url text;

comment on column public.site_settings.home_brand_image_url is 'Optional homepage brand artwork URL; empty uses the bundled DocStream logo.';

-- Slug uniqueness is per content type and only for rows that have a slug.
create unique index if not exists movies_slug_key on public.movies (slug) where slug is not null;
create unique index if not exists short_videos_slug_key on public.short_videos (slug) where slug is not null;

-- Fast "recent" ordering used by the video rails.
create index if not exists short_videos_created_at_idx on public.short_videos (created_at desc);
create index if not exists short_videos_views_idx on public.short_videos (views desc);

-- RLS is deliberately untouched: existing table policies keep deciding who may
-- read and write these columns.

commit;
