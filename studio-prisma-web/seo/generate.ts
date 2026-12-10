import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BRAND } from '../brand';
import {socialImages} from './social-images';
import {homeSnapshot} from './home-snapshot';
import sanitizeArticleHtml from 'sanitize-html';

/**
 * Build-time technical SEO generator for docstream.live.
 *
 * The production site is a Vite SPA plus the legacy client-rendered detail
 * pages (watch_movie.html?id=...). Neither contains indexable content in the
 * initial HTML. This module reads the public Supabase catalog at build time and
 * emits, into dist/:
 *
 *   /film/<slug>/                     crawlable movie page (Georgian + English)
 *   /series/<slug>/                   crawlable series page
 *   /series/<slug>/season-n/episode-m crawlable episode page with real player
 *   /films/  /series/                 crawl hubs for internal linking
 *   /sitemap.xml  /video-sitemap.xml  /robots.txt
 *   /seo-paths.js                     id -> canonical path map for legacy pages
 *
 * Everything is derived from the database, so new titles are covered on the
 * next build without code changes. Nothing is invented: years, durations,
 * descriptions, cast and upload dates come straight from the rows.
 */

export const SITE_URL = BRAND.siteUrl;
const SITE_NAME = BRAND.name;
const SITE_NAME_KA = BRAND.nameKa;
const DEFAULT_OG_IMAGE = `${SITE_URL}${BRAND.social.image}`;
const BRAND_LOGO = `${SITE_URL}${BRAND.logo}`;

/* ------------------------------------------------------------------ text ---- */

const GEORGIAN_MAP: Record<string, string> = {
  ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k',
  ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r', ს: 's', ტ: 't', უ: 'u',
  ფ: 'f', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts',
  ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h',
};

function transliterate(input: string): string {
  return Array.from(input).map(char => GEORGIAN_MAP[char] ?? char).join('');
}

export function slugify(input: string): string {
  const ascii = transliterate(String(input || ''))
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return ascii
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 90)
    .replace(/-+$/g, '');
}

function clean(value: unknown): string {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text: string, max: number): string {
  const value = clean(text);
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:—-]+$/, '')}…`;
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function xmlEsc(value: unknown): string {
  return esc(value).replace(/&apos;/g, "'");
}

function jsonLdNode(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function isoDate(value: unknown): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function dateOnly(value: unknown): string {
  const iso = isoDate(value);
  return iso ? iso.slice(0, 10) : '';
}

/** "1h 31m" -> "PT1H31M" so Movie/TVSeries duration stays valid ISO 8601. */
function isoDuration(value: unknown): string {
  const raw = clean(value).toLowerCase();
  if (!raw) return '';
  const hours = raw.match(/(\d+)\s*h/);
  const minutes = raw.match(/(\d+)\s*m/);
  const seconds = raw.match(/(\d+)\s*s/);
  const total = {
    h: hours ? Number(hours[1]) : 0,
    m: minutes ? Number(minutes[1]) : 0,
    s: seconds ? Number(seconds[1]) : 0,
  };
  if (!total.h && !total.m && !total.s) return '';
  return `PT${total.h ? `${total.h}H` : ''}${total.m ? `${total.m}M` : ''}${total.s ? `${total.s}S` : ''}`;
}

/** Titles are stored as "ქართული | English" (or English only). */
function splitTitle(raw: unknown): { ka: string; en: string } {
  const whole = clean(raw);
  const parts = whole.split('|').map(part => clean(part)).filter(Boolean);
  const ka = parts[0] || whole;
  const en = parts.slice(1).find(part => /[A-Za-z]/.test(part) && !/ქართულად/i.test(part)) || '';
  return { ka, en };
}

function splitList(raw: unknown): string[] {
  return clean(raw)
    .split(/\s*(?:\||,|\n)\s*/)
    .map(part => part.trim())
    .filter(Boolean);
}

function rumbleEmbed(raw: unknown): string {
  let input = clean(raw);
  if (!input) return '';
  const iframe = input.match(/src=["']([^"']+)["']/i);
  if (iframe) input = iframe[1];
  if (input.includes('rumble.com/embed/')) return input.startsWith('http') ? input : `https://${input.replace(/^[/:]+/, '')}`;
  const match = input.match(/(?:rumble\.com\/v|(?:\/|^)v)([a-zA-Z0-9]+)/i);
  const id = match?.[1] || (/^[a-zA-Z0-9]+$/.test(input) ? input : '');
  return id ? `https://rumble.com/embed/${id}/?pub=4p1avk&api=1` : (/^https?:\/\//.test(input) ? input : '');
}

/* ------------------------------------------------------------------ model --- */

type Row = Record<string, any>;

interface Episode {
  image: string;
  socialImage?: string;
  socialSource: string;
  duration: string;
  languages: string[];
  seasonTitle: string;
  artworkAspect: string;
  season: number;
  number: number;
  title: string;
  description: string;
  videoUrl: string;
  /** Only set when the episode data itself carries a publication date. */
  publishedAt: string;
  updatedAt: string;
  path: string;
  indexable: boolean;
}

interface Media {
  socialImage?: string;
  seasonImages?: Record<number,string>;
  id: string;
  kind: 'movie' | 'series';
  row: Row;
  titleKa: string;
  titleEn: string;
  slug: string;
  path: string;
  url: string;
  description: string;
  metaDescription: string;
  image: string;
  backdrop: string;
  genres: string[];
  year: string;
  duration: string;
  comingSoon: boolean;
  video: string;
  episodes: Episode[];
  createdAt: string;
  /** Date this title was published on docstream.live (never a guessed value). */
  publishedAt: string;
}

/**
 * Publication date of a video, taken only from explicit publication fields.
 * Row insertion timestamps and series dates are not video upload dates.
 */
function publicationDate(source: Record<string, any> | null | undefined): string {
  if (!source) return '';
  for (const field of ['published_at', 'published_date', 'publish_date', 'upload_date', 'date_published']) {
    const iso = isoDate(source[field]);
    if (iso) return iso;
  }
  return '';
}

function readLegacyConfig(projectDir: string): { url: string; key: string } {
  const file = path.resolve(projectDir, '..', 'supabase-config.js');
  const source = readFileSync(file, 'utf8');
  const url = source.match(/SUPABASE_URL\s*=\s*'([^']+)'/)?.[1] || '';
  const key = source.match(/SUPABASE_KEY\s*=\s*'([^']+)'/)?.[1] || '';
  return { url, key };
}

async function fetchRows(projectDir: string, table: string): Promise<Row[]> {
  const { url, key } = readLegacyConfig(projectDir);
  if (!url || !key) throw new Error('Supabase public configuration was not found in supabase-config.js');
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(`${url}/rest/v1/${table}?select=*&order=created_at.desc`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok) throw new Error(`Supabase responded ${response.status} ${response.statusText} for ${table}`);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error(`Unexpected Supabase payload for ${table}`);
      return rows;
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 1500));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * SEO_FIXTURE_FILE makes the whole pipeline testable without touching the real
 * catalogue: `{"movies":[…],"short_videos":[…],"articles":[…]}`.
 */
function readFixture(): { movies: Row[]; short_videos: Row[]; articles: Row[] } | null {
  const file = process.env.SEO_FIXTURE_FILE;
  if (!file) return null;
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  return {
    movies: Array.isArray(parsed.movies) ? parsed.movies : [],
    short_videos: Array.isArray(parsed.short_videos) ? parsed.short_videos : [],
    articles: Array.isArray(parsed.articles) ? parsed.articles : [],
  };
}

/**
 * Slug lock: once a title has a URL it keeps it, even if the title is edited
 * later. Without this a rename would silently break already-indexed URLs.
 */
function readSlugLock(projectDir: string): Record<string, string> {
  try {
    const parsed = JSON.parse(readFileSync(path.resolve(projectDir, 'seo', 'slugs.json'), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readTitleOverrides(projectDir: string): Record<string, string> {
  try {
    const parsed = JSON.parse(readFileSync(path.resolve(projectDir, 'seo', 'titles-ka.json'), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Some titles are stored in English only. seo/titles-ka.json lets the operator
 * add the Georgian name per slug without touching the database.
 */
function georgianTitle(slug: string, fallback: string, overrides: Record<string, string>): string {
  return clean(overrides[slug]) || fallback;
}

/**
 * URLs that are already published keep winning over a fresh slug. The committed
 * seo/slugs.json covers titles we seeded by hand; the live seo-paths.js covers
 * everything published since, so renaming a title never moves an indexed URL
 * even when nobody commits the lock file.
 */
async function readPublishedSlugs(): Promise<Record<string, string>> {
  if (process.env.SEO_NO_LIVE_LOCK === '1') return {};
  try {
    const response = await fetch(`${SITE_URL}/seo-paths.js`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return {};
    const source = await response.text();
    const json = source.match(/__SEO_PATHS__=(\{.*?\});/s)?.[1];
    if (!json) return {};
    const published = JSON.parse(json) as Record<string, string>;
    const slugs: Record<string, string> = {};
    for (const [id, url] of Object.entries(published)) {
      const slug = String(url).split('/').filter(Boolean).pop();
      if (slug) slugs[id] = slug;
    }
    return slugs;
  } catch {
    return {};
  }
}

function writeSlugLock(projectDir: string, lock: Record<string, string>): number {
  const file = path.resolve(projectDir, 'seo', 'slugs.json');
  let previous = '';
  try { previous = readFileSync(file, 'utf8'); } catch { /* first build */ }
  const next = `${JSON.stringify(Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;
  if (next === previous) return 0;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, next, 'utf8');
  const before = Object.keys(previous ? JSON.parse(previous) : {}).length;
  return Math.max(0, Object.keys(lock).length - before);
}

function metaDescriptionFor(media: Media): string {
  const available = media.episodes.filter(ep=>ep.videoUrl).length;
  const detail = media.kind === 'series'
    ? `${media.titleKa}${media.titleEn && media.titleEn !== media.titleKa ? ` (${media.titleEn})` : ''} — სერიალის აღწერა, სეზონები და ეპიზოდები. ${available ? `${available} ეპიზოდი ვიდეოთი.` : 'ვიდეო ჯერ არ არის ხელმისაწვდომი.'}`
    : `${media.titleKa} — ${media.video && !media.comingSoon ? 'ფილმის გვერდი და ვიდეო.' : 'ფილმის აღწერა; ვიდეო ჯერ არ არის ხელმისაწვდომი.'}`;
  return truncate(`${detail} ${media.description}`, 180);
}


/** One visibility rule for every content type, so nothing private escapes. */
function isPublic(row: Row): boolean {
  return row.is_published !== false
    && row.is_draft !== true
    && row.is_private !== true
    && row.visibility !== 'private'
    && !['draft', 'private', 'unpublished', 'archived'].includes(String(row.status || '').toLowerCase());
}

interface ShortVideo {
  socialImage?: string;
  id: string;
  title: string;
  description: string;
  category: string;
  slug: string;
  path: string;
  url: string;
  image: string;
  video: string;
  duration: string;
  year: string;
  publishedAt: string;
  createdAt: string;
}

interface Article {
  legacySlug: string;
  socialImage?: string;
  id: string;
  title: string;
  description: string;
  category: string;
  slug: string;
  path: string;
  url: string;
  image: string;
  html: string;
  createdAt: string;
  updatedAt: string;
}

/** Admin-authored rich text: keep the markup, drop anything executable. */
function sanitizeHtml(raw: unknown): string {
  return sanitizeArticleHtml(String(raw ?? ''), {
    allowedTags: sanitizeArticleHtml.defaults.allowedTags.concat(['img']),
    allowedAttributes: {
      a: ['href', 'rel', {name:'target',values:['_blank','_self']}],
      img: ['src','alt','width','height','loading'],
      td: ['colspan','rowspan'], th: ['colspan','rowspan','scope'],
    },
    allowedSchemes: ['https','http','mailto'],
    allowedSchemesByTag: {img:['https','http']},
    allowProtocolRelative: false,
    transformTags: {a: (_tag,attrs)=>({tagName:'a',attribs:{...attrs,rel:'noopener noreferrer'}})},
  }).trim();
}

/** Shared slug allocation: honour the stored slug, then the lock, then the title. */
function allocateSlug(row: Row, lock: Record<string, string>, used: Set<string>): string {
  const preferred = clean(row.slug) || lock[String(row.id)] || '';
  let slug = slugify(preferred || clean(row.title)) || `item-${String(row.id).slice(0, 8)}`;
  if (used.has(slug)) slug = `${slug}-${String(row.id).slice(0, 8)}`;
  used.add(slug);
  return slug;
}

function buildVideos(rows: Row[], lock: Record<string, string>): ShortVideo[] {
  const used = new Set<string>();
  return rows
    .filter(row => row && row.id && clean(row.title))
    .filter(isPublic)
    .map(row => {
      const slug = allocateSlug(row, lock, used);
      const path_ = `/video/${slug}/`;
      const image = clean(row.cover_url || row.photo_url || row.card_url);
      return {
        id: String(row.id),
        // Catalogue titles sometimes carry a "| დოკუმენტური ვიდეო" suffix.
        title: splitTitle(row.title).ka,
        description: clean(row.description),
        category: clean(row.category || row.genre),
        slug,
        path: path_,
        url: `${SITE_URL}${path_}`,
        image: image || DEFAULT_OG_IMAGE,
        video: rumbleEmbed(row.rumble_link || row.video_url),
        duration: clean(row.duration),
        year: clean(row.release_year),
        publishedAt: publicationDate(row),
        createdAt: isoDate(row.created_at),
      };
    });
}

function buildArticles(rows: Row[], lock: Record<string, string>): Article[] {
  const used = new Set<string>();
  return rows
    .filter(row => row && row.id && clean(row.title))
    .filter(isPublic)
    .map(row => {
      const slug = allocateSlug(row, lock, used);
      const path_ = `/article/${slug}/`;
      const excerpt = clean(row.excerpt);
      return {
        id: String(row.id),
        legacySlug: clean(row.slug),
        title: clean(row.title),
        description: excerpt,
        category: clean(row.category),
        slug,
        path: path_,
        url: `${SITE_URL}${path_}`,
        image: clean(row.thumbnail_url) || DEFAULT_OG_IMAGE,
        html: sanitizeHtml(row.content),
        createdAt: isoDate(row.created_at),
        updatedAt: isoDate(row.updated_at),
      };
    });
}
function buildCatalog(rows: Row[], lock: Record<string, string>, titleOverrides: Record<string, string> = {}): Media[] {
  const used = new Set<string>();
  return rows
    .filter(row => row && row.id && clean(row.title))
    // Drafts and private rows must never reach a public sitemap.
    .filter(isPublic)
    .map(row => {
      const kind: 'movie' | 'series' = row.content_type === 'series' ? 'series' : 'movie';
      const { ka, en } = splitTitle(row.title);
      const original = clean(row.original_title);
      const titleEn = en || (original && !/[\u10A0-\u10FF]/.test(original) ? original : '');
      const preferred = clean(row.slug) || lock[String(row.id)] || '';
      const base = preferred
        ? slugify(preferred)
        : [slugify(ka), slugify(titleEn)].filter(Boolean).filter((part, index, all) => all.indexOf(part) === index).join('-');
      let slug = base || `title-${String(row.id).slice(0, 8)}`;
      if (used.has(slug)) slug = `${slug}-${String(row.id).slice(0, 8)}`;
      used.add(slug);

      const path_ = `/${kind === 'series' ? 'series' : 'film'}/${slug}/`;
      const image = clean(row.cover_url || row.card_url || row.poster_url);
      const episodes: Episode[] = [];
      if (kind === 'series' && Array.isArray(row.seasons)) {
        const seen = new Set<string>();
        for (const season of row.seasons) {
          const seasonNumber = Number(season?.number);
          if (!season || !isPublic(season) || !Number.isSafeInteger(seasonNumber) || seasonNumber<1) continue;
          for (const episode of season?.episodes || []) {
            const episodeNumber = Number(episode?.number);
            if (!episode || !isPublic(episode) || !Number.isSafeInteger(episodeNumber) || episodeNumber<1) continue;
            const key = `${seasonNumber}-${episodeNumber}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const videoUrl = rumbleEmbed(episode?.video_url);
            const description = clean(episode?.description);
            const title = clean(episode?.title) || `ეპიზოდი ${episodeNumber}`;
            episodes.push({
              image: clean(episode.thumbnail_url || episode.poster_url || episode.image_url),
              socialSource: clean(episode.social_image_url),
              duration: clean(episode.duration) || (Number(episode.duration_seconds)>0 ? `${Math.floor(Number(episode.duration_seconds)/60)}:${String(Number(episode.duration_seconds)%60).padStart(2,'0')}` : ''),
              languages: Array.isArray(episode.audio_languages)?episode.audio_languages.map(clean).filter(Boolean):[],
              seasonTitle: clean(season.title),
              artworkAspect: season.artwork_aspect==='9:16'?'9:16':'16:9',
              season: seasonNumber,
              number: episodeNumber,
              title,
              description,
              videoUrl,
              publishedAt: publicationDate(episode),
              updatedAt: isoDate(episode.updated_at),
              path: `/series/${slug}/season-${seasonNumber}/episode-${episodeNumber}/`,
              indexable: Boolean(videoUrl || description),
            });
          }
        }
        episodes.sort((a, b) => a.season - b.season || a.number - b.number);
      }

      const media: Media = {
        id: String(row.id),
        kind,
        row,
        titleKa: georgianTitle(slug, ka, titleOverrides),
        titleEn,
        slug,
        path: path_,
        url: `${SITE_URL}${path_}`,
        description: clean(row.description),
        metaDescription: '',
        image: image || DEFAULT_OG_IMAGE,
        backdrop: clean(row.cover_url || image || DEFAULT_OG_IMAGE),
        genres: splitList(row.genre || row.category).slice(0, 6),
        year: clean(row.release_year),
        duration: clean(row.duration),
        comingSoon: row.is_coming_soon === true,
        video: rumbleEmbed(row.video_id),
        episodes,
        createdAt: isoDate(row.created_at),
        publishedAt: publicationDate(row),
      };
      media.metaDescription = metaDescriptionFor(media);
      return media;
    });
}

/* ------------------------------------------------------------------- head --- */

interface HeadOptions {
  title: string;
  description: string;
  canonical: string;
  image: string;
  imageAlt: string;
  ogType: string;
  robots: string;
  json?: unknown;
  extra?: string;
}

function renderHead(options: HeadOptions): string {
  let image=DEFAULT_OG_IMAGE;try{const u=new URL(options.image,SITE_URL);if(u.protocol==='https:'&&!u.username&&!u.password)image=u.href;}catch{}
  const tags = [
    `<title>${esc(options.title)}</title>`,
    `<meta name="description" content="${esc(options.description)}">`,
    `<meta name="robots" content="${esc(options.robots)}">`,
    `<link rel="canonical" href="${esc(options.canonical)}">`,
    `<meta property="og:site_name" content="${esc(BRAND.social.siteName)}">`,
    `<meta property="og:locale" content="${esc(BRAND.social.locale)}">`,
    `<meta property="og:type" content="${esc(options.ogType)}">`,
    `<meta property="og:title" content="${esc(options.title)}">`,
    `<meta property="og:description" content="${esc(options.description)}">`,
    `<meta property="og:url" content="${esc(options.canonical)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:secure_url" content="${esc(image)}">`,
    ...((image.includes('/social/')||image.endsWith(BRAND.social.image))
      ? [`<meta property="og:image:type" content="${image.includes('/social/')?'image/jpeg':'image/png'}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`] : []),
    `<meta property="og:image:alt" content="${esc(options.imageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(options.title)}">`,
    `<meta name="twitter:description" content="${esc(options.description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<link rel="icon" type="image/svg+xml" href="${esc(BRAND.logo)}">`,
    `<link rel="manifest" href="/manifest.webmanifest">`,
    `<link rel="preconnect" href="https://azrthnztbdenebqygcmp.supabase.co" crossorigin>`,
  ];
  if (options.extra) tags.push(options.extra);
  if (options.json) tags.push(jsonLdNode(options.json));
  return tags.join('\n  ');
}

const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;

function organizationNode() {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: BRAND.organization.name,
    alternateName: BRAND.organization.alternateName,
    url: `${SITE_URL}/`,
    logo: { '@type': 'ImageObject', url: BRAND_LOGO },
  };
}

function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': SITE_ID,
    name: `${BRAND.name} — ${BRAND.nameKa}`,
    alternateName: [BRAND.name, BRAND.nameKa],
    url: `${SITE_URL}/`,
    inLanguage: BRAND.lang,
    publisher: { '@id': ORG_ID },
  };
}

interface Crumb {
  name: string;
  url: string;
}

function breadcrumbNode(crumbs: Crumb[]) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${crumbs[crumbs.length - 1].url}#breadcrumb`,
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}

function mediaCrumbs(media: Media): Crumb[] {
  const hub = media.kind === 'series' ? '/series/' : '/films/';
  return [
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: media.kind === 'series' ? 'სერიალები' : 'ფილმები', url: `${SITE_URL}${hub}` },
    { name: media.titleKa, url: media.url },
  ];
}

function hasGeorgian(text: string): boolean {
  return /[\u10A0-\u10FF]/.test(text);
}

/** cast_members is one person per line, sometimes "Name — Role". */
function personList(raw: unknown) {
  const names = String(raw ?? '')
    .split(/\n/)
    .map(entry => clean(String(entry).split(/\s+[—–]\s+|\s+-\s+/)[0]))
    .filter(Boolean);
  return names.slice(0, 12).map(name => ({ '@type': 'Person', name }));
}

function mediaJsonLd(media: Media) {
  const graph: any[] = [organizationNode(), websiteNode(), breadcrumbNode(mediaCrumbs(media))];
  const duration = isoDuration(media.duration);
  const common: Record<string, any> = {
    '@type': media.kind === 'series' ? 'TVSeries' : 'Movie',
    '@id': `${media.url}#${media.kind}`,
    name: media.titleKa,
    description: media.description || media.metaDescription,
    url: media.url,
    image: Array.from(new Set([media.image, media.backdrop].filter(Boolean))),
    genre: media.genres.length ? media.genres : undefined,
    datePublished: /^\d{4}$/.test(media.year) ? media.year : undefined,
    publisher: { '@id': ORG_ID },
    ...(media.titleEn && media.titleEn !== media.titleKa ? { alternateName: media.titleEn } : {}),
    ...(duration ? { duration } : {}),
  };
  if (media.row.director_name) {
    const directors = personList(media.row.director_name);
    common.director = directors.length === 1 ? directors[0] : directors;
  }
  const actors = personList(media.row.cast_members);
  if (actors.length) common.actor = actors;
  if (media.row.production_companies) {
    const companies = splitList(media.row.production_companies);
    if (companies.length) common.productionCompany = companies.map(name => ({ '@type': 'Organization', name }));
  }
  const rating = Number(media.row.rating);
  const votes = Number(media.row.vote_count);
  if (rating > 0 && votes > 0) {
    common.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: rating,
      ratingCount: votes,
      bestRating: 10,
      worstRating: 1,
    };
  }
  if (media.kind === 'series') {
    const seasons = Array.from(new Set(media.episodes.map(episode => episode.season)));
    if (seasons.length) common.numberOfSeasons = seasons.length;
    if (media.episodes.length) common.numberOfEpisodes = media.episodes.length;
    common.containsSeason = seasons.map(number=>({'@type':'TVSeason','@id':`${media.url}season-${number}/#season`,url:`${media.url}season-${number}/`,seasonNumber:number,name:media.episodes.find(ep=>ep.season===number)?.seasonTitle||`სეზონი ${number}`}));
    if (media.episodes.length) {
      common.episode = media.episodes.filter(episode => episode.indexable).map(episode => ({
        '@type': 'TVEpisode',
        '@id': `${SITE_URL}${episode.path}#episode`,
        name: episode.title,
        url: `${SITE_URL}${episode.path}`,
        episodeNumber: episode.number,
        partOfSeason: { '@type': 'TVSeason', '@id': `${media.url}season-${episode.season}/#season`, url: `${media.url}season-${episode.season}/`, seasonNumber: episode.season },
      }));
    }
  }
  graph.push(common);

  // A series page never carries a show-level VideoObject: its `video_id` is one
  // episode's player, so claiming it for the whole show would be inaccurate.
  if (media.video && !media.comingSoon && media.kind === 'movie' && media.publishedAt) {
    graph.push({
      '@type': 'VideoObject',
      '@id': `${media.url}#video`,
      name: media.titleKa,
      description: media.description || media.metaDescription,
      thumbnailUrl: [media.image],
      uploadDate: media.publishedAt,
      embedUrl: media.video,
      url: media.url,
        ...(duration ? { duration } : {}),
      publisher: { '@id': ORG_ID },
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

function episodeJsonLd(media: Media, episode: Episode) {
  const url = `${SITE_URL}${episode.path}`;
  const crumbs: Crumb[] = [
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: 'სერიალები', url: `${SITE_URL}/series/` },
    { name: media.titleKa, url: media.url },
    { name: `სეზონი ${episode.season} · ეპიზოდი ${episode.number}`, url },
  ];
  const description = episode.description
    || `${episode.title} — ${media.titleKa}, სეზონი ${episode.season}, ეპიზოდი ${episode.number}.`;
  // Only assert a language when the episode text actually is that language.
  const language = episode.languages.filter(value=>/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value));
  const graph: any[] = [
    organizationNode(),
    websiteNode(),
    breadcrumbNode(crumbs),
    {
      '@type': 'TVEpisode',
      '@id': `${url}#episode`,
      name: episode.title,
      description,
      url,
      ...(language.length ? { inLanguage: language } : {}),
      episodeNumber: episode.number,
      partOfSeason: { '@type': 'TVSeason', '@id': `${media.url}season-${episode.season}/#season`, url: `${media.url}season-${episode.season}/`, seasonNumber: episode.season, name: episode.seasonTitle || `სეზონი ${episode.season}` },
      partOfSeries: {
        '@type': 'TVSeries',
        '@id': `${media.url}#series`,
        name: media.titleKa,
        url: media.url,
        ...(media.titleEn && media.titleEn !== media.titleKa ? { alternateName: media.titleEn } : {}),
      },
      ...((episode.image || media.image) ? { image: [episode.image || media.image] } : {}),
      publisher: { '@id': ORG_ID },
    },
  ];
  // uploadDate is required by Google and must be the video's own publication
  // date. Episodes have no such field in the database, so we omit the video
  // node rather than inserting the series' creation timestamp.
  if (episode.videoUrl && episode.publishedAt) {
    graph.push({
      '@type': 'VideoObject',
      '@id': `${url}#video`,
      name: `${episode.title} — ${media.titleKa} (სეზონი ${episode.season}, ეპიზოდი ${episode.number})`,
      description,
      thumbnailUrl: [episode.image || media.image],
      uploadDate: episode.publishedAt,
      embedUrl: episode.videoUrl,
      url,
      ...(language.length ? { inLanguage: language } : {}),
      publisher: { '@id': ORG_ID },
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

/* ------------------------------------------------------------------ markup --- */

const SHARED_CSS = `
  .seo-crumbs{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;color:#a9adb8;margin:0 0 18px}
  .seo-crumbs a{color:#d9dbe2;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.18)}
  .seo-crumbs a:hover{color:#fff;border-color:currentColor}
  .seo-crumbs span[aria-hidden]{opacity:.45}
  .seo-player{margin:0 0 42px;border:1px solid #fff2;border-radius:16px;overflow:hidden;background:#000}
  .seo-player iframe{display:block;width:100%;aspect-ratio:16/9;border:0}
  .seo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(215px,1fr));gap:18px}
  .seo-episode-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px 22px;margin:0;padding:0;list-style:none}
  .seo-episode-list a{display:block;padding:8px 0;color:#e7e8ee;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.07);font-size:14px}
  .seo-episode-list a:hover{color:#fff;border-color:rgba(255,255,255,.3)}
  .seo-episode-list small{color:#9aa0ad;margin-right:8px;font-size:12px}
  .seo-lead{color:#c9ccd5;max-width:760px;margin:0 0 28px;line-height:1.7}
  .seo-article{max-width:820px}
  .seo-article-body{color:#d6d8df;line-height:1.78;font-size:16px}
  .seo-article-body img{max-width:100%;height:auto;border-radius:12px;margin:18px 0}
  .seo-article-body h2,.seo-article-body h3{margin:28px 0 10px;color:#fff;line-height:1.25}
  .seo-article-body p{margin:0 0 16px}
  .seo-article-body a{color:#cfe0ff}
  .seo-article-body blockquote{margin:20px 0;padding:12px 18px;border-left:3px solid #ffffff33;color:#b9bdc8}
  .seo-article-meta{display:flex;gap:10px;flex-wrap:wrap;color:#9aa0ad;font-size:13px;margin:0 0 20px}
`;

function crumbsHtml(crumbs: Crumb[], currentIndex = crumbs.length - 1): string {
  const items = crumbs.map((crumb, index) => (
    index === currentIndex
      ? `<span aria-current="page">${esc(crumb.name)}</span>`
      : `<a href="${esc(crumb.url.replace(SITE_URL, '') || '/')}">${esc(crumb.name)}</a>`
  ));
  return `<nav class="seo-crumbs" aria-label="ნავიგაცია">${items.join('<span aria-hidden="true">/</span>')}</nav>`;
}

function headerHtml(): string {
  return `<header class="detail-header os-nav">
  <a class="cinema-brand" href="/" aria-label="${esc(SITE_NAME)} — მთავარი"><i data-lucide="clapperboard"></i></a>
  <nav aria-label="მთავარი ნავიგაცია">
    <a href="/"><i data-lucide="house"></i><span>მთავარი</span></a>
    <a href="/films/"><i data-lucide="film"></i><span>ფილმები</span></a>
    <a href="/series/"><i data-lucide="tv"></i><span>სერიალები</span></a>
    <a href="/?section=Videos"><i data-lucide="video"></i><span>ვიდეოები</span></a>
    <a href="/?section=Articles"><i data-lucide="file-text"></i><span>სტატიები</span></a>
    <a href="/documents.html"><i data-lucide="file-text"></i><span>დოკუმენტები</span></a>
  </nav>
</header>
<nav class="os-mobile-nav" aria-label="მობილური ნავიგაცია">
  <a href="/" aria-label="მთავარი"><i data-lucide="house"></i></a>
  <a href="/films/" aria-label="ფილმები"><i data-lucide="film"></i></a>
  <a href="/series/" aria-label="სერიალები"><i data-lucide="tv"></i></a>
  <a href="/?section=Videos" aria-label="ვიდეოები"><i data-lucide="video"></i></a>
  <a href="/?section=Articles" aria-label="სტატიები"><i data-lucide="file-text"></i></a>
  <a href="/documents.html" aria-label="დოკუმენტები"><i data-lucide="file-text"></i></a>
</nav>`;
}

function footerHtml(): string {
  return `<footer class="movie-footer">
  <a href="/" aria-label="${esc(SITE_NAME)} — მთავარი"><i data-lucide="clapperboard"></i> ${esc(SITE_NAME_KA)}</a>
  <nav aria-label="საინფორმაციო ბმულები">
    <a href="/films/">ფილმები</a>
    <a href="/series/">სერიალები</a>
    <a href="/documents.html">დოკუმენტები</a>
    <a href="/about.html">ჩვენ შესახებ</a>
    <a href="/privacy.html">კონფიდენციალურობა</a>
    <a href="/terms.html">წესები</a>
  </nav>
</footer>`;
}

function documentHtml(options: {
  head: string;
  bodyClass: string;
  body: string;
  scripts?: string;
}): string {
  return `<!doctype html>
<html lang="ka">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  ${options.head}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/detail-page.css">
  <link rel="stylesheet" href="/watch-player.css">
  <link rel="stylesheet" href="/episode-ui.css">
  <link rel="stylesheet" href="/cinema-shell.css">
  <style>${SHARED_CSS}</style>
</head>
<body class="${options.bodyClass}">
${options.body}
<script src="https://unpkg.com/lucide@latest" defer onload="window.lucide&&window.lucide.createIcons()"></script>
<script src="/episode-ui.js"></script>
${options.scripts || ''}
<script src="/tv.js?v=16" defer></script>
</body>
</html>
`;
}

/* --------------------------------------------------------- legacy shell ---- */

function swap(html: string, from: string, to: string, label: string): string {
  if (!html.includes(from)) {
    console.warn(`[seo] template marker not found (${label}); skipping`);
    return html;
  }
  return html.replace(from, to);
}

function filmPage(media: Media, shell: string): string {
  const typeLabel = media.kind === 'series' ? 'სერიალი' : 'ფილმი';
  const titleTag = media.kind === 'series'
    ? `${media.titleKa} | ${SITE_NAME}`
    : `${media.titleKa}${/^\d{4}$/.test(media.year) ? ` (${media.year})` : ''} | ${SITE_NAME}`;
  const kicker = [typeLabel, media.year, media.duration, clean(media.row.content_rating)].filter(Boolean).join(' · ');
  const head = renderHead({
    title: titleTag,
    description: media.metaDescription,
    canonical: media.url,
    image: media.socialImage || media.image,
    imageAlt: media.titleKa,
    ogType: media.kind === 'series' ? 'video.tv_show' : 'video.movie',
    robots: 'index,follow,max-image-preview:large,max-video-preview:-1',
    json: mediaJsonLd(media),
  });

  let html = shell;
  html = swap(html, '<title>ფილმი — DocStream</title>', '', 'title');
  html = swap(html, '<meta name="description" content="ფილმის დეტალური გვერდი">', '', 'description');
  html = swap(html, '</head>', `${head}\n</head>`, 'head');
  html = swap(html, '<link rel="stylesheet" href="detail-page.css"><link rel="stylesheet" href="watch-player.css">',
    '<link rel="stylesheet" href="/detail-page.css"><link rel="stylesheet" href="/watch-player.css">', 'css');
  html = swap(html, '<link rel="stylesheet" href="cinema-shell.css">', '<link rel="stylesheet" href="/cinema-shell.css">', 'cinema css');
  html = swap(html, '<link rel="icon" href="images/logo/docstream-mark.svg">', '', 'icon');
  html = swap(html, '<body class="detail-body cinema-detail" data-table="movies" data-video-field="video_id">',
    `<body class="detail-body cinema-detail" data-table="movies" data-video-field="video_id" data-movie-id="${esc(media.id)}" data-canonical="${esc(media.path)}">`, 'body');
  html = swap(html, '<div class="detail-status" id="detail-status" role="status">იტვირთება…</div>',
    '<div class="detail-status" id="detail-status" role="status" hidden></div>', 'status');
  html = swap(html, '<main class="detail-shell" id="detail-content" hidden>',
    `<main class="detail-shell" id="detail-content">${crumbsHtml(mediaCrumbs(media))}`, 'content');
  html = swap(html, '<div class="detail-backdrop" id="detail-backdrop" aria-hidden="true"></div>',
    `<div class="detail-backdrop" id="detail-backdrop" aria-hidden="true" style="background-image:url('${esc(media.backdrop).replace(/'/g, '%27')}')"></div>`, 'backdrop');
  html = swap(html, '<span id="movie-kicker"></span>', `<span id="movie-kicker">${esc(kicker)}</span>`, 'kicker');
  html = swap(html, '<span id="detail-title"></span>', `<span id="detail-title">${esc(media.titleKa)}</span>`, 'h1');
  html = swap(html, '<p class="movie-tagline" id="movie-tagline" hidden></p>', `<p class="movie-tagline" id="movie-tagline">${esc(media.titleEn && media.titleEn!==media.titleKa ? media.titleEn : clean(media.row.tagline))}</p>`, 'original title');
  html = swap(html, '<div class="detail-genres" id="detail-genres"></div>',
    `<div class="detail-genres" id="detail-genres">${media.genres.map(genre => `<span>${esc(genre)}</span>`).join('')}</div>`, 'genres');
  html = swap(html, '<p class="detail-description" id="detail-description"></p>',
    `<p class="detail-description" id="detail-description">${esc(media.description || media.metaDescription)}</p>`, 'description');
  html = swap(html, '<aside class="movie-preview" id="movie-preview" hidden></aside>',
    `<aside class="movie-preview" id="movie-preview"><div class="movie-preview-still"><img src="${esc(media.backdrop)}" alt="${esc(media.titleKa)} — პოსტერი" decoding="async" fetchpriority="high"></div></aside>`, 'preview');
  html = swap(html, '<div id="movie-sections"></div>', `<div id="movie-sections">${media.kind==='series' ? episodeIndexHtml(media) : ''}</div>`, 'sections');
  html = swap(html, '</main>\n<main class="watch-shell" id="watch-shell" hidden></main>',
    `\n</main>\n<main class="watch-shell" id="watch-shell" hidden></main>`, 'episode index');
  html = swap(html, '<script src="seo-paths.js"></script>', '<script src="/seo-paths.js"></script>', 'seo paths');
  html = swap(html, '<script src="supabase-config.js"></script><script src="watch-player.js"></script><script src="detail-page.js"></script>',
    '<script src="/supabase-config.js"></script><script src="/watch-player.js"></script><script src="/detail-page.js"></script>', 'scripts');
  return html;
}

function episodeIndexHtml(media: Media): string {
  const indexable = media.episodes.filter(episode => episode.indexable);
  if (!indexable.length) return '';
  return `<section class="movie-section" aria-labelledby="episode-index-title">
  <div class="movie-heading"><div><p class="movie-eyebrow">სეზონები და ეპიზოდები</p><h2 id="episode-index-title">ეპიზოდების სია</h2></div><span class="movie-heading-badge">${indexable.length} ეპიზოდი</span></div>
  <p class="seo-lead">${media.episodes.filter(ep=>ep.videoUrl).length} ეპიზოდს აქვს ვიდეო; დანარჩენი ეპიზოდების აღწერები საინფორმაციოა.</p>
  <nav class="ds-season-selector" aria-label="სეზონები">${Array.from(new Set(media.episodes.map(ep=>ep.season))).map(number=>`<a href="${esc(media.path)}season-${number}/">${esc(media.episodes.find(ep=>ep.season===number)?.seasonTitle||`სეზონი ${number}`)}</a>`).join('')}</nav>
  <ul class="seo-episode-list">
    ${indexable.map(episode => `<li><a href="${esc(episode.path)}"><small>ს${episode.season} · ე${episode.number}</small>${esc(episode.title)} · ${episode.videoUrl?'ხელმისაწვდომია':'ვიდეო ჯერ არ არის ხელმისაწვდომი'}</a></li>`).join('')}
  </ul>
</section>`;
}

function staticEpisodeCards(media:Media,season?:number,current?:Episode):string {
  const cards=`<div class="ds-episode-grid ds-wheel-fallback">${media.episodes.filter(ep=>season===undefined||ep.season===season).map(ep=>`<a class="ds-episode-card${ep.videoUrl?'':' is-pending'}" href="${esc(ep.path)}"><span class="ds-episode-art" style="aspect-ratio:${ep.artworkAspect==='9:16'?'9 / 16':'16 / 9'}"><img src="${esc(ep.image||media.backdrop)}" width="1600" height="900" alt="" loading="lazy"><span class="ds-episode-number">ეპიზოდი ${ep.number}</span><span class="ds-episode-play" aria-hidden="true">${ep.videoUrl?'▶':'◷'}</span></span><span class="ds-episode-copy"><span class="ds-episode-meta">${esc([ep.duration,ep.videoUrl?'ხელმისაწვდომია':'მალე დაემატება'].filter(Boolean).join(' · '))}</span><strong>${esc(ep.title)}</strong>${ep.description?`<span class="ds-episode-description">${esc(ep.description)}</span>`:''}</span></a>`).join('')}</div>`;
  const items=media.episodes.filter(ep=>season===undefined||ep.season===season).map(ep=>({season:ep.season,episode:ep.number,title:ep.title,description:ep.description,duration:ep.duration,video_url:ep.videoUrl,thumbnail_url:ep.image||media.backdrop,artwork_aspect:ep.artworkAspect,href:ep.path}));
  return `<docstream-episode-wheel class="ds-wheel-host"><script type="application/json" data-wheel-model>${JSON.stringify({items,current:current?{season:current.season,episode:current.number}:undefined}).replace(/</g,'\\u003c')}</script>${cards}</docstream-episode-wheel>`;

}
function seasonPage(media:Media,number:number):string {
 const episodes=media.episodes.filter(ep=>ep.season===number),name=episodes[0]?.seasonTitle||`სეზონი ${number}`,url=media.url+`season-${number}/`;
 const crumbs=[{name:'მთავარი',url:SITE_URL+'/'},{name:media.titleKa,url:media.url},{name,url}];
 const head=renderHead({title:`${media.titleKa} — ${name} | ${SITE_NAME}`,description:truncate(`${media.titleKa} — ${name}. ${episodes.length} ეპიზოდი; ${episodes.filter(ep=>ep.videoUrl).length} ვიდეოთი. ${media.description}`,180),canonical:url,image:media.seasonImages?.[number]||DEFAULT_OG_IMAGE,imageAlt:`${media.titleKa} — ${name}`,ogType:'video.tv_show',robots:episodes.some(ep=>ep.indexable)?'index,follow,max-image-preview:large':'noindex,follow',json:{'@context':'https://schema.org','@graph':[organizationNode(),websiteNode(),breadcrumbNode(crumbs),{'@type':'TVSeason','@id':url+'#season',name,seasonNumber:number,url,numberOfEpisodes:episodes.length,partOfSeries:{'@type':'TVSeries','@id':media.url+'#series',name:media.titleKa,url:media.url},episode:episodes.filter(ep=>ep.indexable).map(ep=>({'@type':'TVEpisode','@id':SITE_URL+ep.path+'#episode',name:ep.title,url:SITE_URL+ep.path,episodeNumber:ep.number}))}]}});
 const body=`${headerHtml()}<main class="detail-shell" style="margin-top:70px">${crumbsHtml([{name:'მთავარი',url:SITE_URL+'/'},{name:media.titleKa,url:media.url},{name,url}])}<h1 class="detail-title">${esc(media.titleKa)} · ${esc(name)}</h1><nav class="ds-season-selector" aria-label="სეზონები">${Array.from(new Set(media.episodes.map(e=>e.season))).map(n=>`<a href="${esc(media.path)}season-${n}/" ${n===number?'aria-current="page"':''}>${esc(media.episodes.find(e=>e.season===n)?.seasonTitle||`სეზონი ${n}`)}</a>`).join('')}</nav>${staticEpisodeCards(media,number)}${footerHtml()}</main>`;
 return documentHtml({head,bodyClass:'detail-body cinema-detail',body});
}
function episodePage(media: Media, episode: Episode): string {
 const titleTag=`${episode.title} — ${media.titleKa}, სეზონი ${episode.season} ეპიზოდი ${episode.number} | ${SITE_NAME}`;
 const description=(episode.description||`${episode.title} — ${media.titleKa}, სეზონი ${episode.season}, ეპიზოდი ${episode.number}.`)+(episode.videoUrl?'':' ვიდეო ჯერ არ არის ხელმისაწვდომი.');
 const url=SITE_URL+episode.path;
 const head=renderHead({title:titleTag,description:truncate([`სეზონი ${episode.season} · ეპიზოდი ${episode.number}`,episode.duration,episode.languages.length?'აუდიო: '+episode.languages.join(', '):'',description].filter(Boolean).join(' · '),158),canonical:url,image:episode.socialImage||media.socialImage||DEFAULT_OG_IMAGE,imageAlt:`${episode.title} — ${media.titleKa}`,ogType:'video.episode',robots:episode.indexable?'index,follow,max-image-preview:large,max-video-preview:-1':'noindex,follow',json:episodeJsonLd(media,episode)});
 const data={site:SITE_URL,title:media.titleKa,path:media.path,description,artwork:media.backdrop,socialImage:episode.socialImage,episodes:media.episodes.map(ep=>({season:ep.season,seasonTitle:ep.seasonTitle,artwork_aspect:ep.artworkAspect,episode:ep.number,title:ep.title,description:ep.description,duration:ep.duration,audio_languages:ep.languages,thumbnail_url:ep.image||media.backdrop,video_url:ep.videoUrl,path:ep.path,socialImage:ep.socialImage}))};
 const body=`${headerHtml()}<main class="detail-shell" id="detail-content">${crumbsHtml([{name:'მთავარი',url:SITE_URL+'/'},{name:media.titleKa,url:media.url},{name:`სეზონი ${episode.season}`,url:media.url+`season-${episode.season}/`},{name:episode.title,url}])}<section class="movie-hero"><div class="movie-copy"><div class="movie-kicker"><span class="cinema-badge">DOCSTREAM</span><span id="episode-position">სეზონი ${episode.season} · ეპიზოდი ${episode.number}</span></div><h1 class="detail-title" id="episode-heading">${esc(episode.title)}</h1><p class="movie-tagline">${esc(media.titleKa)}</p><div class="movie-meta" id="episode-facts">${episode.duration?`<span>${esc(episode.duration)}</span>`:''}${episode.languages.length?`<span>${esc(episode.languages.join(', '))}</span>`:''}</div><p class="detail-description" id="episode-description">${esc(description)}</p><div class="movie-actions"><button type="button" class="os-play" id="episode-play" ${episode.videoUrl?'':'disabled'}>▶ ${episode.videoUrl?'ყურება':'მალე დაემატება'}</button><button type="button" class="os-info" id="episode-share">გაზიარება</button><span id="episode-share-status" role="status"></span></div></div><aside class="movie-preview"><div class="movie-preview-still episode-page-art"><img id="episode-page-art" src="${esc(episode.image||media.backdrop)}" width="1200" height="675" alt="${esc(episode.title)}" decoding="async"></div></aside></section><section class="movie-section"><h2>ამ სეზონის ეპიზოდები</h2><div id="episode-related">${staticEpisodeCards(media,episode.season,episode)}</div></section>${episode.videoUrl?`<noscript><iframe src="${esc(episode.videoUrl)}" title="${esc(episode.title)}" allowfullscreen></iframe></noscript>`:''}${footerHtml()}</main><main class="watch-shell" id="watch-shell" hidden></main><script type="application/json" id="episode-page-data">${JSON.stringify(data).replace(/</g,'\\u003c')}</script>`;
 return documentHtml({head,bodyClass:'detail-body cinema-detail episode-page',body,scripts:'<script src="/watch-player.js"></script><script src="/episode-player-page.js"></script>'});
}

interface HubItem {
  path: string;
  url: string;
  title: string;
  image: string;
  meta: string;
}

function mediaHubItem(media: Media): HubItem {
  return {
    path: media.path,
    url: media.url,
    title: media.titleKa,
    image: media.image,
    meta: [media.year, media.kind === 'series' ? `${media.episodes.length} ეპიზოდი` : media.duration].filter(Boolean).join(' · ') || '—',
  };
}

function hubPage(options: {
  title: string;
  description: string;
  path: string;
  heading: string;
  lead: string;
  items: HubItem[];
}): string {
  const url = `${SITE_URL}${options.path}`;
  const head = renderHead({
    title: `${options.title} | ${SITE_NAME}`,
    description: options.description,
    canonical: url,
    image: options.items[0]?.image || DEFAULT_OG_IMAGE,
    imageAlt: options.title,
    ogType: 'website',
    robots: 'index,follow,max-image-preview:large',
    json: {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode(),
        websiteNode(),
        breadcrumbNode([
          { name: 'მთავარი', url: `${SITE_URL}/` },
          { name: options.heading, url },
        ]),
        {
          '@type': 'CollectionPage',
          '@id': `${url}#collection`,
          name: options.title,
          description: options.description,
          url,
          inLanguage: 'ka',
          isPartOf: { '@id': SITE_ID },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: options.items.length,
            itemListElement: options.items.map((item, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              url: item.url,
              name: item.title,
            })),
          },
        },
      ],
    },
  });
  const cards = options.items.map(item => `<a class="movie-related-card" href="${esc(item.path)}">
      <span class="movie-related-art"><img src="${esc(item.image)}" alt="${esc(item.title)} — პოსტერი" loading="lazy" decoding="async"></span>
      <strong>${esc(item.title)}</strong>
      <small>${esc(item.meta)}</small>
    </a>`).join('\n    ');
  const body = `${headerHtml()}
<main class="detail-shell">
  ${crumbsHtml([
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: options.heading, url },
  ])}
  <h1 class="detail-title">${esc(options.heading)}</h1>
  <p class="seo-lead">${esc(options.lead)}</p>
  <div class="seo-grid">
    ${cards}
  </div>
  ${footerHtml()}
</main>`;
  return documentHtml({ head, bodyClass: 'detail-body cinema-detail', body });
}

/* ------------------------------------------------------------ sitemaps ---- */

function sitemapEntries(media: Media[], videos: ShortVideo[], articles: Article[], staticPages: string[]) {
  const rows: string[] = [];
  for (const page of staticPages) {
    rows.push(`  <url>\n    <loc>${xmlEsc(`${SITE_URL}${page}`)}</loc>\n  </url>`);
  }
  for (const item of media) {
    rows.push(`  <url>
    <loc>${xmlEsc(item.url)}</loc>${isoDate(item.row.updated_at) ? `\n    <lastmod>${dateOnly(item.row.updated_at)}</lastmod>` : ''}
    <image:image><image:loc>${xmlEsc(item.image)}</image:loc></image:image>
  </url>`);
    for(const number of new Set(item.episodes.filter(ep=>ep.indexable).map(ep=>ep.season)))rows.push(`  <url><loc>${xmlEsc(item.url+`season-${number}/`)}</loc></url>`);
    for (const episode of item.episodes) {
      if (!episode.indexable) continue;
      rows.push(`  <url>
    <loc>${xmlEsc(`${SITE_URL}${episode.path}`)}</loc>${episode.updatedAt ? `\n    <lastmod>${dateOnly(episode.updatedAt)}</lastmod>` : ''}
  </url>`);
    }
  }
  for (const video of videos) {
    rows.push(`  <url>
    <loc>${xmlEsc(video.url)}</loc>
    <image:image><image:loc>${xmlEsc(video.image)}</image:loc></image:image>
  </url>`);
  }
  for (const article of articles) {
    rows.push(`  <url>
    <loc>${xmlEsc(article.url)}</loc>${article.updatedAt || article.createdAt ? `\n    <lastmod>${dateOnly(article.updatedAt || article.createdAt)}</lastmod>` : ''}
  </url>`);
  }
  return rows.join('\n');
}

const STATIC_PAGES = ['/', '/films/', '/series/', '/videos/', '/articles/', '/about.html', '/privacy.html', '/terms.html'];

function sitemapXml(media: Media[], videos: ShortVideo[], articles: Article[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sitemapEntries(media, videos, articles, STATIC_PAGES)}
</urlset>
`;
}

function videoSitemapXml(media: Media[], videos: ShortVideo[]): string {
  const rows: string[] = [];
  for (const item of media) {
    if (item.video && !item.comingSoon && item.kind === 'movie') {
      rows.push(`  <url>
    <loc>${xmlEsc(item.url)}</loc>
    <video:video>
      <video:thumbnail_loc>${xmlEsc(item.image)}</video:thumbnail_loc>
      <video:title>${xmlEsc(truncate(item.titleKa, 100))}</video:title>
      <video:description>${xmlEsc(truncate(item.description || item.metaDescription, 2048))}</video:description>
      <video:player_loc>${xmlEsc(item.video)}</video:player_loc>${item.publishedAt ? `
      <video:publication_date>${xmlEsc(item.publishedAt)}</video:publication_date>` : ''}
    </video:video>
  </url>`);
    }
    for (const episode of item.episodes) {
      if (!episode.videoUrl) continue;
      rows.push(`  <url>
    <loc>${xmlEsc(`${SITE_URL}${episode.path}`)}</loc>
    <video:video>
      <video:thumbnail_loc>${xmlEsc(episode.image || item.image)}</video:thumbnail_loc>
      <video:title>${xmlEsc(truncate(`${episode.title} — ${item.titleKa} (ს${episode.season} ე${episode.number})`, 100))}</video:title>
      <video:description>${xmlEsc(truncate(episode.description || `${episode.title} — ${item.titleKa}, სეზონი ${episode.season}, ეპიზოდი ${episode.number}`, 2048))}</video:description>
      <video:player_loc>${xmlEsc(episode.videoUrl)}</video:player_loc>${episode.publishedAt ? `
      <video:publication_date>${xmlEsc(episode.publishedAt)}</video:publication_date>` : ''}
    </video:video>
  </url>`);
    }
  }
  for (const video of videos) {
    if (!video.video) continue;
    rows.push(`  <url>
    <loc>${xmlEsc(video.url)}</loc>
    <video:video>
      <video:thumbnail_loc>${xmlEsc(video.image)}</video:thumbnail_loc>
      <video:title>${xmlEsc(truncate(video.title, 100))}</video:title>
      <video:description>${xmlEsc(truncate(video.description || `${video.title} — ვიდეო DocStream-ზე`, 2048))}</video:description>
      <video:player_loc>${xmlEsc(video.video)}</video:player_loc>${video.publishedAt ? `
      <video:publication_date>${xmlEsc(video.publishedAt)}</video:publication_date>` : ''}
    </video:video>
  </url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${rows.join('\n')}
</urlset>
`;
}
function robotsTxt(): string {
  if (process.env.VERCEL_ENV === 'preview') return 'User-agent: *\nDisallow: /\n';
  return `# robots.txt — ${SITE_NAME}
User-agent: *
Allow: /
Disallow: /admin.html
Disallow: /admin_articles.html
Disallow: /api/

Sitemap: ${SITE_URL}/sitemap.xml
Sitemap: ${SITE_URL}/video-sitemap.xml
`;
}

function seoPathsJs(media: Media[], videos: ShortVideo[], articles: Article[]): string {
  const map: Record<string, string> = {};
  const episodes: Record<string, string> = {};
  const titlesKa: Record<string, string> = {};
  for (const item of media) {
    map[item.id] = item.path;
    if (item.titleKa && item.titleKa !== clean(item.row.title).split('|')[0].trim()) titlesKa[item.id] = item.titleKa;
    for (const episode of item.episodes) {
      episodes[`${item.id}:${episode.season}:${episode.number}`] = episode.path;
    }
  }
  for (const video of videos) map[video.id] = video.path;
  for (const article of articles) map[article.id] = article.path;
  return `/* generated at build time — maps database ids to their canonical URL */\nwindow.__SEO_PATHS__=${JSON.stringify(map)};\nwindow.__SEO_EPISODE_PATHS__=${JSON.stringify(episodes)};\nwindow.__SEO_SITE_URL__=${JSON.stringify(SITE_URL)};\nwindow.__SEO_TITLE_KA__=${JSON.stringify(titlesKa)};\n`;
}

function videoPage(video: ShortVideo, publicCounter: {url:string;key:string}|null = null): string {
  const crumbs: Crumb[] = [
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: 'ვიდეოები', url: `${SITE_URL}/videos/` },
    { name: video.title, url: video.url },
  ];
  const description = truncate(video.description, 155)
    || `${video.title}${video.year ? ` (${video.year})` : ''} — ვიდეო, ყურება ონლაინ ${SITE_NAME}-ზე.`;
  const graph: any[] = [organizationNode(), websiteNode(), breadcrumbNode(crumbs)];
  if (video.video && video.publishedAt) {
    graph.push({
      '@type': 'VideoObject',
      '@id': `${video.url}#video`,
      name: video.title,
      description,
      thumbnailUrl: [video.image],
      uploadDate: video.publishedAt,
      embedUrl: video.video,
      url: video.url,
      publisher: { '@id': ORG_ID },
    });
  }
  const head = renderHead({
    title: `${video.title} — ვიდეო | ${SITE_NAME}`,
    description,
    canonical: video.url,
    image: video.socialImage || video.image,
    imageAlt: video.title,
    ogType: 'video.other',
    robots: 'index,follow,max-image-preview:large,max-video-preview:-1',
    json: { '@context': 'https://schema.org', '@graph': graph },
  });
  const data={site:SITE_URL,title:video.title,path:video.path,description:video.description||description,artwork:video.image,socialImage:video.socialImage,viewId:video.id,publicCounter,source:video.video,duration:video.duration,episodes:[]};
  const body=`${headerHtml()}<main class="detail-shell" id="detail-content">${crumbsHtml(crumbs)}<section class="movie-hero"><div class="movie-copy"><div class="movie-kicker"><span class="cinema-badge">DOCSTREAM</span><span id="episode-position">ვიდეო</span></div><h1 class="detail-title" id="episode-heading">${esc(video.title)}</h1><div class="movie-meta">${video.duration?`<span>${esc(video.duration)}</span>`:''}</div><p class="detail-description" id="episode-description">${esc(video.description||description)}</p><div class="movie-actions"><button type="button" class="os-play" id="episode-play" ${video.video?'':'disabled'}>▶ ${video.video?'ვიდეოს ყურება':'მალე დაემატება'}</button><button type="button" class="os-info" id="episode-share">გაზიარება</button><span id="episode-share-status" role="status"></span></div></div><aside class="movie-preview"><div class="movie-preview-still episode-page-art"><img id="episode-page-art" src="${esc(video.image)}" width="1200" height="675" alt="${esc(video.title)}" decoding="async"></div></aside></section><nav class="movie-section"><a class="os-info" href="/videos/">ყველა ვიდეო</a></nav>${video.video?`<noscript><iframe src="${esc(video.video)}" title="${esc(video.title)}" allowfullscreen></iframe></noscript>`:''}${footerHtml()}</main><main class="watch-shell" id="watch-shell" hidden></main><script id="episode-page-data" type="application/json">${JSON.stringify(data).replace(/</g,'\\u003c')}</script>`;
  return documentHtml({head,bodyClass:'detail-body cinema-detail short-video-page',body,scripts:'<script src="/watch-player.js"></script><script src="/episode-player-page.js"></script>'});
}

function articlePage(article: Article): string {
  const crumbs: Crumb[] = [
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: 'სტატიები', url: `${SITE_URL}/articles/` },
    { name: article.title, url: article.url },
  ];
  const description = truncate(article.description, 155)
    || `${article.title} — სტატია ${SITE_NAME}-ზე.`;
  const head = renderHead({
    title: `${article.title} | ${SITE_NAME}`,
    description,
    canonical: article.url,
    image: article.socialImage || article.image,
    imageAlt: article.title,
    ogType: 'article',
    robots: 'index,follow,max-image-preview:large',
    extra: article.createdAt ? `<meta property="article:published_time" content="${esc(article.createdAt)}">` : '',
    json: {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode(),
        websiteNode(),
        breadcrumbNode(crumbs),
        {
          '@type': 'Article',
          '@id': `${article.url}#article`,
          headline: article.title,
          description,
          url: article.url,
          inLanguage: 'ka',
          image: [article.image],
          datePublished: article.createdAt || undefined,
          dateModified: article.updatedAt || article.createdAt || undefined,
          articleSection: article.category || undefined,
          author: { '@type': 'Organization', '@id': ORG_ID, name: BRAND.organization.name },
          publisher: { '@id': ORG_ID },
          isPartOf: { '@id': SITE_ID },
        },
      ],
    },
  });
  const meta = [article.category, article.createdAt ? dateOnly(article.createdAt) : ''].filter(Boolean);
  const body = `${headerHtml()}
<main class="detail-shell">
  ${crumbsHtml(crumbs)}
  <article class="seo-article"><button type="button" class="os-info" data-share-canonical>გაზიარება</button><span data-share-status role="status"></span>
    <h1 class="detail-title">${esc(article.title)}</h1>
    ${meta.length ? `<p class="seo-article-meta">${meta.map(item => `<span>${esc(item)}</span>`).join('<span aria-hidden="true">·</span>')}</p>` : ''}
    ${article.description ? `<p class="seo-lead">${esc(article.description)}</p>` : ''}
    <div class="seo-article-body">${article.html}</div>
  </article>
  <nav class="movie-section" aria-label="სხვა სტატიები"><div class="seo-crumbs"><a href="/articles/">ყველა სტატია →</a></div></nav>
  ${footerHtml()}
</main>`;
  return documentHtml({ head, bodyClass: 'detail-body cinema-detail', body });
}

/* ------------------------------------------------------------------ write --- */

function write(outDir: string, relative: string, contents: string) {
  const target = path.join(outDir, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, contents, 'utf8');
}

export interface GenerateOptions {
  projectDir: string;
  outDir: string;
}

export async function generateSeo({ projectDir, outDir }: GenerateOptions): Promise<void> {
  // Capture BEFORE reading any content; concurrent later edits stay pending.
  let publicationRevision: string | null = null;
  if (process.env.VERCEL_ENV === 'production') {
    if (process.env.SEO_FIXTURE_FILE || process.env.SEO_ALLOW_EMPTY === '1')
      throw new Error('Production builds require the complete live catalogue');
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Production durable publishing credentials are required');
    const response = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/docstream_build_revision`, {
      method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Publication revision unavailable (${response.status})`);
    publicationRevision = await response.json();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(publicationRevision || ''))
      throw new Error('Invalid publication revision');
  }
  const shell = readFileSync(path.resolve(projectDir, '..', 'watch_movie.html'), 'utf8');
  const publishedSlugs = await readPublishedSlugs();
  const lock = { ...publishedSlugs, ...readSlugLock(projectDir) };
  const fixture = readFixture();
  let homeRows: Row[] = [];
  let media: Media[] = [];
  let videos: ShortVideo[] = [];
  let articles: Article[] = [];
  try {
    const movieRows = fixture ? fixture.movies : await fetchRows(projectDir, 'movies');
    media = buildCatalog(movieRows, lock, readTitleOverrides(projectDir));
    homeRows = movieRows.filter(isPublic);
    // A partial catalogue must fail the build and retain the previous release.
    const videoRows = fixture ? fixture.short_videos : await fetchRows(projectDir, 'short_videos');
    videos = buildVideos(videoRows, lock);
    const articleRows = fixture ? fixture.articles : await fetchRows(projectDir, 'articles');
    articles = buildArticles(articleRows, lock);
  } catch (error) {
    // A deploy whose sitemap lists nothing is worse than a failed build: Google
    // would keep reporting "Discovered pages: 0" without anyone noticing.
    if (process.env.SEO_ALLOW_EMPTY === '1') {
      console.warn(`[seo] catalog unavailable (${(error as Error).message}); SEO_ALLOW_EMPTY=1 so the build continues without title pages`);
    } else {
      throw new Error(`[seo] the catalog could not be read, so no crawlable pages or sitemap could be generated (${(error as Error).message}). Fix Supabase access, or set SEO_ALLOW_EMPTY=1 to deploy an empty sitemap deliberately.`);
    }
  }
  if (!media.length && process.env.SEO_ALLOW_EMPTY !== '1') {
    throw new Error('[seo] the catalog returned no titles; refusing to deploy an empty sitemap. Set SEO_ALLOW_EMPTY=1 to override.');
  }

  const social= socialImages(projectDir,outDir,SITE_URL);
  // Sequential generation bounds CPU/memory; source artwork is fetched once per build.
  for(const item of media){
    item.socialImage=await social({key:item.path,title:item.titleKa,subtitle:[item.year,item.kind==='series'?'სერიალი':'ფილმი'].filter(Boolean).join(' · '),artwork:[item.image,item.backdrop,DEFAULT_OG_IMAGE]});
    item.seasonImages={};
    for(const ep of item.episodes){ep.socialImage=await social({key:ep.path,title:ep.title,subtitle:[`სეზონი ${ep.season} · ეპიზოდი ${ep.number}`,ep.duration,ep.languages.join(', '),item.titleKa].filter(Boolean).join(' · '),dedicated:ep.socialSource,artwork:[ep.image,item.backdrop,item.image,DEFAULT_OG_IMAGE]});}
    for(const number of new Set(item.episodes.map(ep=>ep.season))){item.seasonImages[number]=await social({key:item.path+'season-'+number,title:item.titleKa,subtitle:item.episodes.find(e=>e.season===number)?.seasonTitle||`სეზონი ${number}`,artwork:[item.backdrop,item.image,DEFAULT_OG_IMAGE]});}
  }
  for(const item of videos)item.socialImage=await social({key:item.path,title:item.title,subtitle:['ვიდეო',item.duration].filter(Boolean).join(' · '),artwork:[item.image,DEFAULT_OG_IMAGE]});
  for(const item of articles)item.socialImage=await social({key:item.path,title:item.title,subtitle:'სტატია · DocStream',artwork:[item.image,DEFAULT_OG_IMAGE]});

  for (const item of media) {
    write(outDir, `${item.path.slice(1)}index.html`, filmPage(item, shell));
    for(const number of new Set(item.episodes.map(ep=>ep.season)))write(outDir,`${item.path.slice(1)}season-${number}/index.html`,seasonPage(item,number));
    for (const episode of item.episodes) {
      write(outDir, `${episode.path.slice(1)}index.html`, episodePage(item, episode));
    }
  }
  let publicCounter: {url:string;key:string}|null=null;
  try { const config=readLegacyConfig(projectDir);const claims=JSON.parse(Buffer.from(config.key.split('.')[1]||'','base64url').toString());if(claims.role==='anon'&&config.url==='https://azrthnztbdenebqygcmp.supabase.co')publicCounter=config;} catch { /* Isolated fixtures intentionally have no public client config. */ }
  for (const video of videos) write(outDir, `${video.path.slice(1)}index.html`, videoPage(video, publicCounter));
  for (const article of articles) write(outDir, `${article.path.slice(1)}index.html`, articlePage(article));

  const movies = media.filter(item => item.kind === 'movie');
  const series = media.filter(item => item.kind === 'series');

  write(outDir, 'films/index.html', hubPage({
    title: 'ფილმები ქართულად — სრული კატალოგი',
    description: 'DocStream-ის ფილმების კატალოგი: დოკუმენტური, ანიმაციური და სხვა ფილმების აღწერები, გამოშვების წლები და ხელმისაწვდომი ვიდეოები.',
    path: '/films/',
    heading: 'ფილმები ქართულად',
    lead: `DocStream-ის კატალოგში ${movies.length} ფილმია. იხილეთ აღწერები, ჟანრები და ვიდეოს ხელმისაწვდომობა თითოეული ფილმის გვერდზე.`,
    items: movies.map(mediaHubItem),
  }));

  write(outDir, 'series/index.html', hubPage({
    title: 'სერიალები ქართულად — სეზონები და ეპიზოდები',
    description: 'სერიალები და ანიმაციები DocStream-ზე: ქართული და ორიგინალური სათაურები, სეზონები, ეპიზოდების აღწერები და ვიდეოს ფაქტობრივი ხელმისაწვდომობა.',
    path: '/series/',
    heading: 'სერიალები ქართულად',
    lead: `კატალოგში ${series.length} სერიალია. თითოეულ სერიალს აქვს საკუთარი გვერდი, ხოლო თითოეულ ეპიზოდს — ცალკე გვერდი სეზონისა და ეპიზოდის ნომრით.`,
    items: series.map(mediaHubItem),
  }));

  write(outDir, 'videos/index.html', hubPage({
    title: 'ვიდეოები ქართულად — მოკლე ვიდეოები და რეპორტაჟები',
    description: 'მოკლე ვიდეოები ქართულად: სამეცნიერო, საინფორმაციო და შემეცნებითი ვიდეოები ყურება ონლაინ.',
    path: '/videos/',
    heading: 'ვიდეოები ქართულად',
    lead: `კატალოგში ${videos.length} ვიდეოა. თითოეულ ვიდეოს აქვს საკუთარი გვერდი აღწერითა და ფლეერით.`,
    items: videos.map(video => ({
      path: video.path,
      url: video.url,
      title: video.title,
      image: video.image,
      meta: [video.year, video.duration, video.category].filter(Boolean).join(' · ') || 'ვიდეო',
    })),
  }));

  write(outDir, 'articles/index.html', hubPage({
    title: 'სტატიები — DocStream',
    description: 'სტატიები ფილმებზე, სერიალებსა და ვიდეოებზე: მიმოხილვები და სიახლეები ქართულად.',
    path: '/articles/',
    heading: 'სტატიები',
    lead: `სულ ${articles.length} სტატია. ყველა სტატია სრულად ხელმისაწვდომია ბრაუზერშიც და საძიებო სისტემებისთვისაც.`,
    items: articles.map(article => ({
      path: article.path,
      url: article.url,
      title: article.title,
      image: article.image,
      meta: [article.category, article.createdAt ? dateOnly(article.createdAt) : ''].filter(Boolean).join(' · ') || 'სტატია',
    })),
  }));

  const snapshot = await homeSnapshot(projectDir, homeRows, Object.fromEntries(media.map(item=>[item.id,item.path])));
  const homeFile=path.join(outDir,'index.html');
  const homeHtml=readFileSync(homeFile,'utf8').replace('<div id="root"></div>',()=>`<div id="root">${snapshot.html}</div><script type="application/json" id="docstream-catalog">${snapshot.bootstrap}</script><script src="/seo-paths.js"></script><noscript><style>.os-hero-inner{visibility:visible!important}.media-card img,.rank-art img,.genre-tile img{opacity:1}</style></noscript>`);
  writeFileSync(homeFile,homeHtml);

  if (publicationRevision) write(outDir, 'rebuild-version.json', JSON.stringify({ revision: publicationRevision }));
  write(outDir, 'sitemap.xml', sitemapXml(media, videos, articles));
  write(outDir, 'video-sitemap.xml', videoSitemapXml(media, videos));
  write(outDir, 'robots.txt', robotsTxt());
  write(outDir, 'seo-paths.js', seoPathsJs(media, videos, articles));
  const legacy:any={movies:{},videos:{},articles:{}};
  for(const item of media)legacy.movies[item.id]={path:item.path,seasons:Object.fromEntries(Array.from(new Set(item.episodes.map(ep=>ep.season))).map(number=>[number,item.path+`season-${number}/`])),episodes:Object.fromEntries(item.episodes.map(ep=>[`${ep.season}:${ep.number}`,ep.path]))};
  for(const item of videos)legacy.videos[item.id]={path:item.path};
  for(const item of articles){legacy.articles[item.legacySlug||item.slug]={path:item.path};legacy.articles[item.slug]={path:item.path};}
  writeFileSync(path.join(projectDir,'seo/legacy-routes.json'),JSON.stringify(legacy));


  const nextLock = { ...lock };
  for (const item of media) nextLock[item.id] = item.slug;
  for (const video of videos) nextLock[video.id] = video.slug;
  for (const article of articles) nextLock[article.id] = article.slug;
  const added = writeSlugLock(projectDir, nextLock);

  const episodeCount = media.reduce((total, item) => total + item.episodes.filter(episode => episode.indexable).length, 0);
  console.log(`[seo] generated ${media.length} title pages, ${episodeCount} episode pages, ${videos.length} video pages, ${articles.length} article pages, sitemap.xml, video-sitemap.xml, robots.txt`);
  if (added > 0) console.log(`[seo] ${added} new URL slug(s) recorded in seo/slugs.json — commit it so future builds keep the same URLs`);
}
