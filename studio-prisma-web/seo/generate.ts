import { MOBILE_HERO_MEDIA } from '../src/lib/featured';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

/**
 * Meta descriptions read badly when they stop in the middle of a clause.
 * Prefer a real sentence end, then a comma, and only then a word boundary.
 */
function metaTruncate(text: string, max: number): string {
  const value = clean(text);
  if (value.length <= max) return value;
  const window = value.slice(0, max + 1);
  for (const marker of ['. ', '! ', '? ', '; ', ', ', ' — ', ' – ']) {
    const index = window.lastIndexOf(marker);
    if (index >= max * 0.55) {
      return `${value.slice(0, index + (marker === '. ' || marker === '! ' || marker === '? ' ? 1 : 0)).trimEnd().replace(/[,;—–]+$/, '')}…`;
    }
  }
  return truncate(value, max);
}

/**
 * Google shows about 600px of a title at 20px. Georgian glyphs are wider than
 * Latin ones, so a plain character count is misleading. Estimate the rendered
 * width instead and only shorten when the line really overflows.
 */
const TITLE_WIDTH_BUDGET = 580;
function titleWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    if (/\s/.test(char)) width += 5;
    else if (/[ilIı!|.,'’]/.test(char)) width += 4;
    else if (/[A-Z0-9]/.test(char)) width += 12;
    else if (/[\u10A0-\u10FF\u1C90-\u1CBF]/.test(char)) width += 12;
    else width += 9;
  }
  return Math.round(width);
}

/** Keep the meaningful part of a title and drop only what search results cut. */
function fitTitle(raw: string): string {
  const title = clean(raw);
  if (titleWidth(title) <= TITLE_WIDTH_BUDGET) return title;
  const brandless = title.replace(/\s*[|—–-]\s*DocStream\s*$/i, '').trim();
  if (titleWidth(brandless) <= TITLE_WIDTH_BUDGET) return brandless;
  const words = brandless.split(' ');
  let kept = '';
  for (const word of words) {
    const next = kept ? `${kept} ${word}` : word;
    if (titleWidth(`${next}…`) > TITLE_WIDTH_BUDGET) break;
    kept = next;
  }
  if (kept) return `${kept.replace(/[\s,.;:·—–-]+$/, '')}…`;
  return `${Array.from(brandless).slice(0, 45).join('').trim()}…`;
}

/** Descriptions should fill the snippet without being cut in the middle. */
const DESCRIPTION_MAX = 158;
const DESCRIPTION_MIN = 70;
function fitDescription(raw: string, max = DESCRIPTION_MAX): string {
  return metaTruncate(raw, max);
}

/** Very short descriptions are padded with a true, page-specific sentence. */
function fillDescription(text: string, suffix: string): string {
  const value = clean(text);
  if (value.length >= DESCRIPTION_MIN) return value;
  const tail = clean(suffix);
  if (!tail) return value;
  return metaTruncate(`${value.replace(/[.\s]+$/, '')}${value ? '. ' : ''}${tail}`, DESCRIPTION_MAX);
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
  // Editors often type "12:30" or "1:02:03" instead of "12m" / "1h 2m".
  const clock = raw.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (clock) {
    const first = Number(clock[1]);
    const second = Number(clock[2]);
    const third = clock[3] === undefined ? null : Number(clock[3]);
    const h = third === null ? 0 : first;
    const m = third === null ? first : second;
    const s = third === null ? second : third;
    return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${s ? `${s}S` : ''}`
      || 'PT0S';
  }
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

function isoDurationSeconds(value: unknown): number {
  const iso = isoDuration(value);
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
}

/**
 * Metadata that the video provider publishes for its own embed page.
 *
 * `seo/rumble-metadata.json` is produced by `scripts/sync-rumble-metadata.mjs`
 * from the public Rumble embed pages. It is used only as a fallback when the
 * database has no value, so nothing is invented and the build stays offline.
 */
/** Ids whose Georgian dubbing the owner has checked. Empty means no badge. */
const DUBBING_VERIFIED: Set<string> = (() => {
  try {
    const parsed = JSON.parse(readFileSync(new URL('./dubbing-verified.json', import.meta.url), 'utf8'));
    return new Set((Array.isArray(parsed?.titles) ? parsed.titles : []).map(String));
  } catch {
    return new Set();
  }
})();

/** Badges are per title and only for titles on the verified list. */
function dubbingBadgeHtml(id: string): string {
  if (!DUBBING_VERIFIED.has(String(id))) return '';
  const labels = [
    BRAND.dubbingBadges.cinematic,
    BRAND.dubbingBadges.multiVoice,
    BRAND.dubbingBadges.georgianAudio,
  ];
  return `<ul class="dub-badges" aria-label="გახმოვანების დეტალები">${labels.map(label => `<li class="dub-badge">${esc(label)}</li>`).join('')}</ul>`;
}

const providerCache: Record<string, { publishedAt?: string; durationSeconds?: number }> = (() => {
  try {
    const file = new URL('./rumble-metadata.json', import.meta.url);
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed.videos === 'object' ? parsed.videos : {};
  } catch {
    return {};
  }
})();

function providerMeta(embedUrl: unknown) {
  const id = String(embedUrl || '').match(/rumble\.com\/embed\/([a-z0-9]+)/i)?.[1]?.toLowerCase() || '';
  const entry = id ? providerCache[id] : undefined;
  const date = String(entry?.publishedAt || '');
  const seconds = Number(entry?.durationSeconds);
  return {
    publishedAt: date && !Number.isNaN(Date.parse(date)) ? isoDate(date) : '',
    seconds: Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0,
  };
}

/** Proven provider duration in the clock form the rest of the generator reads. */
/** A stored duration is used only when it parses; "54.59" is not a duration. */
function usableDuration(value: unknown, embedUrl: unknown): string {
  const raw = clean(value);
  // Prefer exact metadata for this embed over rounded editorial runtimes.
  return providerDuration(embedUrl) || (isoDurationSeconds(raw) > 0 ? raw : '');
}

function providerDuration(embedUrl: unknown): string {
  const total = providerMeta(embedUrl).seconds;
  if (!total) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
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

/** Admin-entered search tags: newline, comma, semicolon or pipe separated. */
function parseTags(raw: unknown): string[] {
  const seen = new Set<string>();
  return String(raw ?? '')
    .split(/[\n,;|]+/)
    .map(part => clean(part).replace(/^#+/, '').trim())
    .filter(part => part.length > 1 && part.length < 60 && !seen.has(part.toLowerCase()))
    .filter(part => { seen.add(part.toLowerCase()); return true; })
    .slice(0, 24);
}

function bool(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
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
  imageAlt: string;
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
  imageAlt: string;
  imageCaption: string;
  backdrop: string;
  genres: string[];
  searchTags: string[];
  seoTitle: string;
  noindex: boolean;
  year: string;
  duration: string;
  comingSoon: boolean;
  video: string;
  episodes: Episode[];
  createdAt: string;
  /** Date this title was published on docstream.live (never a guessed value). */
  publishedAt: string;
  /** Real ranking from the catalogue, used only for hubs and related ordering. */
  topPosition: number | null;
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
/** Optional table read: a missing table/column never blocks the whole build. */
async function fetchOptionalRows(projectDir: string, table: string): Promise<Row[]> {
  try {
    const { url, key } = readLegacyConfig(projectDir);
    if (!url || !key) return [];
    const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=20`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return [];
    const rows = await response.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

/**
 * The owner can replace the homepage sharing artwork from the admin panel.
 * Only an absolute https URL is accepted, so a bad value can never break the
 * homepage head or inject markup.
 */
async function homeBrandImage(projectDir: string): Promise<string> {
  const rows = readFixture()?.site_settings ?? await fetchOptionalRows(projectDir, 'site_settings');
  const row = rows.find(item => Number(item.id) === 1) || rows[0];
  const value = clean(row?.home_brand_image_url);
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function readFixture(): { movies: Row[]; short_videos: Row[]; articles: Row[]; site_settings?: Row[] } | null {
  const file = process.env.SEO_FIXTURE_FILE;
  if (!file) return null;
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  return {
    movies: Array.isArray(parsed.movies) ? parsed.movies : [],
    short_videos: Array.isArray(parsed.short_videos) ? parsed.short_videos : [],
    articles: Array.isArray(parsed.articles) ? parsed.articles : [],
    site_settings: Array.isArray(parsed.site_settings) ? parsed.site_settings : [],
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

interface ContentOverride {
  title?: string;
  description?: string;
  tags?: string[];
  seoTitle?: string;
}

/**
 * Hand-written Georgian copy for titles that only have an English database
 * description. Admin-entered fields always win over this file.
 */
function readContentOverrides(projectDir: string): Record<string, ContentOverride> {
  try {
    const parsed = JSON.parse(readFileSync(path.resolve(projectDir, 'seo', 'content-ka.json'), 'utf8'));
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
  const custom = clean(media.row.meta_description);
  if (custom) return metaTruncate(custom, 180);
  const available = media.episodes.filter(ep => ep.videoUrl).length;
  const original = media.titleEn && media.titleEn !== media.titleKa ? ` (${media.titleEn})` : '';
  const year = /^\d{4}$/.test(media.year) ? `, ${media.year}` : '';
  const lead = media.video && !media.comingSoon
    ? 'ქართულად'
    : media.kind === 'series' && available
      ? `${available} ეპიზოდი ქართულად`
      : 'აღწერა და დეტალები';
  const detail = media.kind === 'series'
    ? `${media.titleKa}${original}${year} — სერიალი ${lead}. სეზონები, ეპიზოდები და აღწერები DocStream-ზე.`
    : `${media.titleKa}${original}${year} — ფილმი ${lead}. ${media.video && !media.comingSoon ? 'ვიდეო, აღწერა და დეტალები DocStream-ზე.' : 'ვიდეო ჯერ არ არის ხელმისაწვდომი.'}`;
  return fillDescription(metaTruncate(`${detail} ${media.description}`, 180),
    'ფილმები, სერიალები და ვიდეოები ქართულად DocStream-ზე.');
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
  seoTitle: string;
  description: string;
  metaDescription: string;
  category: string;
  searchTags: string[];
  slug: string;
  path: string;
  url: string;
  image: string;
  imageAlt: string;
  imageCaption: string;
  video: string;
  duration: string;
  year: string;
  views: number;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  noindex: boolean;
}

interface Article {
  legacySlug: string;
  socialImage?: string;
  id: string;
  title: string;
  seoTitle: string;
  description: string;
  metaDescription: string;
  category: string;
  searchTags: string[];
  slug: string;
  path: string;
  url: string;
  image: string;
  imageAlt: string;
  imageCaption: string;
  html: string;
  createdAt: string;
  updatedAt: string;
  noindex: boolean;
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
      const title = splitTitle(row.title).ka;
      const description = clean(row.description);
      const category = clean(row.category || row.genre);
      return {
        id: String(row.id),
        // Catalogue titles sometimes carry a "| დოკუმენტური ვიდეო" suffix.
        title,
        seoTitle: clean(row.seo_title),
        description,
        metaDescription: clean(row.meta_description) || fillDescription(metaTruncate(`${title} — ვიდეო ქართულად${category ? ` · ${category}` : ''}. ${description}`, 175),
          `ვიდეოს აღწერა და ყურება ონლაინ ${SITE_NAME}-ზე.`),
        category,
        searchTags: parseTags(row.search_tags),
        slug,
        path: path_,
        url: `${SITE_URL}${path_}`,
        image: image || DEFAULT_OG_IMAGE,
        imageAlt: clean(row.image_alt) || `${title} — ვიდეოს პოსტერი`,
        imageCaption: clean(row.image_caption) || title,
        video: rumbleEmbed(row.rumble_link || row.video_url),
        duration: usableDuration(row.duration, rumbleEmbed(row.rumble_link || row.video_url)),
        year: clean(row.release_year),
        views: Number(row.views) > 0 ? Number(row.views) : 0,
        publishedAt: publicationDate(row) || providerMeta(rumbleEmbed(row.rumble_link || row.video_url)).publishedAt,
        createdAt: isoDate(row.created_at),
        updatedAt: isoDate(row.updated_at),
        noindex: bool(row.seo_noindex),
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
      const title = clean(row.title);
      return {
        id: String(row.id),
        legacySlug: clean(row.slug),
        title,
        seoTitle: clean(row.seo_title),
        description: excerpt,
        metaDescription: clean(row.meta_description) || fillDescription(metaTruncate(`${title} — სტატია${excerpt ? `. ${excerpt}` : ''}`, 170),
          `სტატია და მეტი დეტალი ${SITE_NAME}-ზე.`),
        category: clean(row.category),
        searchTags: parseTags(row.search_tags),
        slug,
        path: path_,
        url: `${SITE_URL}${path_}`,
        image: clean(row.thumbnail_url) || DEFAULT_OG_IMAGE,
        imageAlt: clean(row.image_alt) || `${title} — სტატიის ილუსტრაცია`,
        imageCaption: clean(row.image_caption) || title,
        html: sanitizeHtml(row.content),
        createdAt: isoDate(row.created_at),
        updatedAt: isoDate(row.updated_at),
        noindex: bool(row.seo_noindex),
      };
    });
}
function buildCatalog(rows: Row[], lock: Record<string, string>, titleOverrides: Record<string, string> = {}, contentOverrides: Record<string, ContentOverride> = {}): Media[] {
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
      const override: ContentOverride = contentOverrides[slug] || {};
      const titleKa = clean(override.title) || georgianTitle(slug, ka, titleOverrides);
      const description = clean(override.description) || clean(row.description);

      const path_ = `/${kind === 'series' ? 'series' : 'film'}/${slug}/`;
      const image = clean(row.poster_url || row.cover_url || row.card_url);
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
              imageAlt: clean(episode.image_alt) || `${title} — ${titleKa}, სეზონი ${seasonNumber}, ეპიზოდი ${episodeNumber}`,
              socialSource: clean(episode.social_image_url),
              duration: usableDuration(episode.duration, videoUrl) || (Number(episode.duration_seconds)>0 ? `${Math.floor(Number(episode.duration_seconds)/60)}:${String(Number(episode.duration_seconds)%60).padStart(2,'0')}` : ''),
              languages: Array.isArray(episode.audio_languages)?episode.audio_languages.map(clean).filter(Boolean):[],
              seasonTitle: clean(season.title),
              artworkAspect: season.artwork_aspect==='9:16'?'9:16':'16:9',
              season: seasonNumber,
              number: episodeNumber,
              title,
              description,
              videoUrl,
              publishedAt: publicationDate(episode) || providerMeta(videoUrl).publishedAt,
              updatedAt: isoDate(episode.updated_at),
              path: `/series/${slug}/season-${seasonNumber}/episode-${episodeNumber}/`,
              indexable: Boolean(videoUrl || description),
            });
          }
        }
        episodes.sort((a, b) => a.season - b.season || a.number - b.number);
      }

      const year = clean(row.release_year);
      const genres = splitList(row.genre || row.category).slice(0, 6);
      const media: Media = {
        id: String(row.id),
        kind,
        row,
        titleKa,
        titleEn,
        slug,
        path: path_,
        url: `${SITE_URL}${path_}`,
        description,
        metaDescription: '',
        image: image || DEFAULT_OG_IMAGE,
        imageAlt: clean(row.image_alt) || `${titleKa} — ${kind === 'series' ? 'სერიალის' : 'ფილმის'} პოსტერი`,
        imageCaption: clean(row.image_caption) || `${titleKa}${/^\d{4}$/.test(year) ? ` (${year})` : ''}`,
        backdrop: clean(row.cover_url || image || DEFAULT_OG_IMAGE),
        genres,
        searchTags: parseTags(row.search_tags).length ? parseTags(row.search_tags) : (override.tags || []),
        seoTitle: clean(row.seo_title) || clean(override.seoTitle),
        noindex: bool(row.seo_noindex),
        year,
        duration: usableDuration(row.duration, rumbleEmbed(row.video_id)),
        comingSoon: row.is_coming_soon === true,
        video: rumbleEmbed(row.video_id),
        episodes,
        createdAt: isoDate(row.created_at),
        publishedAt: publicationDate(row) || providerMeta(rumbleEmbed(row.video_id)).publishedAt,
        topPosition: Number(row.top_10_position) >= 1 && Number(row.top_10_position) <= 10 ? Number(row.top_10_position) : null,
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
  // Every page type goes through here, so width and length rules stay shared.
  const title = fitTitle(options.title);
  const description = fitDescription(options.description);
  let image=DEFAULT_OG_IMAGE;try{const u=new URL(options.image,SITE_URL);if(u.protocol==='https:'&&!u.username&&!u.password)image=u.href;}catch{}
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="robots" content="${esc(options.robots)}">`,
    `<link rel="canonical" href="${esc(options.canonical)}">`,
    `<meta property="og:site_name" content="${esc(BRAND.social.siteName)}">`,
    `<meta property="og:locale" content="${esc(BRAND.social.locale)}">`,
    `<meta property="og:type" content="${esc(options.ogType)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(options.canonical)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:secure_url" content="${esc(image)}">`,
    ...((image.includes('/social/')||image.endsWith(BRAND.social.image))
      ? [`<meta property="og:image:type" content="${image.includes('/social/')?'image/jpeg':'image/png'}">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`] : []),
    `<meta property="og:image:alt" content="${esc(options.imageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<link rel="icon" href="/favicon.ico" sizes="any">`,
    `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`,
    `<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">`,
    `<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">`,
    `<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png">`,
    `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`,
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
    alternateName: [BRAND.name, BRAND.nameKa, 'DocStreamer'],
    url: `${SITE_URL}/`,
    // Primary slogan and the work the site says it does on its own releases.
    slogan: BRAND.slogan,
    description: BRAND.defaultDescription,
    knowsAbout: [
      'ქართული გახმოვანება',
      'აუდიოვიზუალური ლოკალიზაცია',
      'მრავალხმიანი დუბლირება',
      'ხმოვანი დიზაინი',
      'კინემატოგრაფიული ხმის მიქსი',
    ],
    logo: {
      '@type': 'ImageObject',
      '@id': `${SITE_URL}/#logo`,
      url: BRAND_LOGO,
      contentUrl: BRAND_LOGO,
      width: BRAND.logoWidth,
      height: BRAND.logoHeight,
      caption: `${BRAND.name} — ${BRAND.nameKa}`,
    },
    // The dubbing/localization studio is a related but separate website.
    sameAs: [BRAND.studio.url],
  };
}

/** What DocStream says it does on its own Georgian releases. */
function dubbingServiceNode() {
  return {
    '@type': 'Service',
    '@id': `${SITE_URL}/#georgian-dubbing`,
    name: BRAND.positioning,
    serviceType: 'აუდიოვიზუალური ლოკალიზაცია',
    description: BRAND.dubbingDescription,
    provider: { '@id': ORG_ID },
    areaServed: { '@type': 'Country', name: 'Georgia' },
    availableLanguage: { '@type': 'Language', name: 'Georgian', alternateName: 'ka' },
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

/** One WebPage node per content page, so primaryImageOfPage is explicit. */
function webPageNode(options: {
  url: string;
  name: string;
  description: string;
  image?: string;
  imageAlt?: string;
  imageCaption?: string;
  aboutId?: string;
}) {
  const image = options.image
    ? {
        '@type': 'ImageObject',
        '@id': `${options.url}#primaryimage`,
        url: options.image,
        contentUrl: options.image,
        caption: options.imageCaption || options.imageAlt || options.name,
      }
    : undefined;
  return {
    '@type': 'WebPage',
    '@id': `${options.url}#webpage`,
    url: options.url,
    name: options.name,
    description: options.description,
    inLanguage: BRAND.lang,
    isPartOf: { '@id': SITE_ID },
    ...(image ? { primaryImageOfPage: image } : {}),
    ...(options.aboutId ? { about: { '@id': options.aboutId }, mainEntity: { '@id': options.aboutId } } : {}),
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
  const entityId = `${media.url}#${media.kind}`;
  const graph: any[] = [
    organizationNode(),
    websiteNode(),
    breadcrumbNode(mediaCrumbs(media)),
    webPageNode({
      url: media.url,
      name: media.titleKa,
      description: media.description || media.metaDescription,
      image: media.image,
      imageAlt: media.imageAlt,
      imageCaption: media.imageCaption,
      aboutId: entityId,
    }),
  ];
  const duration = isoDuration(media.duration);
  const originalLanguage = clean(media.row.original_language).trim().toLowerCase();
  const images = Array.from(new Set([media.image, media.backdrop].filter(Boolean)))
    .map((url, index) => ({
      '@type': 'ImageObject',
      '@id': index === 0 ? `${media.url}#primaryimage` : `${media.url}#image-${index + 1}`,
      url,
      contentUrl: url,
      ...(index === 0 ? { caption: media.imageCaption, description: media.imageAlt } : {}),
    }));
  const common: Record<string, any> = {
    '@type': media.kind === 'series' ? 'TVSeries' : 'Movie',
    '@id': entityId,
    name: media.titleKa,
    description: media.description || media.metaDescription,
    url: media.url,
    mainEntityOfPage: { '@id': `${media.url}#webpage` },
    image: images.length ? images : undefined,
    genre: media.genres.length ? media.genres : undefined,
    ...(media.searchTags.length ? { keywords: media.searchTags.join(', ') } : {}),
    datePublished: /^\d{4}$/.test(media.year) ? media.year : undefined,
    // The language of the original work, only when the row states it. The
    // Georgian dubbed version is described by the page itself (inLanguage ka).
    ...(originalLanguage ? { inLanguage: originalLanguage } : {}),
    // DocStream runs the website; it is not the film's publisher. Only the
    // verified production companies are stated, as productionCompany above.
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
      mainEntityOfPage: { '@id': `${media.url}#webpage` },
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
  const episodeImage = episode.image || media.image;
  const graph: any[] = [
    organizationNode(),
    websiteNode(),
    breadcrumbNode(crumbs),
    webPageNode({
      url,
      name: episode.title,
      description,
      image: episodeImage,
      imageAlt: episode.imageAlt,
      aboutId: `${url}#episode`,
    }),
    {
      '@type': 'TVEpisode',
      '@id': `${url}#episode`,
      name: episode.title,
      description,
      url,
      mainEntityOfPage: { '@id': `${url}#webpage` },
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
      ...(episodeImage ? { image: [{ '@type': 'ImageObject', url: episodeImage, contentUrl: episodeImage, caption: episode.imageAlt }] } : {}),
    },
  ];
  // uploadDate is required by Google and must be the video's own publication
  // date. Episodes have no such field in the database, so we omit the video
  // node rather than inserting the series' creation timestamp.
  const videoDuration = isoDuration(episode.duration);
  if (episode.videoUrl && episode.publishedAt) {
    graph.push({
      '@type': 'VideoObject',
      '@id': `${url}#video`,
      name: `${episode.title} — ${media.titleKa} (სეზონი ${episode.season}, ეპიზოდი ${episode.number})`,
      description,
      thumbnailUrl: [episodeImage],
      uploadDate: episode.publishedAt,
      embedUrl: episode.videoUrl,
      url,
      mainEntityOfPage: { '@id': `${url}#webpage` },
      ...(videoDuration ? { duration: videoDuration } : {}),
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
  .seo-episode-list{display:grid;gap:14px;margin:0;padding:0;list-style:none}
  .seo-episode-link{display:grid;grid-template-columns:clamp(190px,22vw,260px) minmax(0,1fr);gap:clamp(14px,1.8vw,24px);align-items:center;padding:12px;border:1px solid rgba(255,255,255,.09);border-radius:16px;background:rgba(255,255,255,.025);color:#e7e8ee;text-decoration:none;transition:border-color .2s ease,background .2s ease,transform .2s ease}
  .seo-episode-link:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.22);transform:translateY(-2px)}
  .seo-episode-art{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;border-radius:12px;background:#15151a}
  .seo-episode-art img{width:100%;height:100%;object-fit:cover;display:block}
  .seo-episode-chip,.seo-episode-time,.seo-episode-play{position:absolute;z-index:1;border-radius:7px;background:rgba(5,5,7,.78);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px)}
  .seo-episode-chip{left:9px;top:9px;padding:3px 7px;font-size:11px;font-weight:700}
  .seo-episode-time{right:9px;bottom:9px;padding:3px 7px;font-size:11px;color:#e7e8ee}
  .seo-episode-play{left:50%;top:50%;width:42px;height:42px;translate:-50% -50%;display:grid;place-items:center;border-radius:50%;background:rgba(245,242,240,.9);color:#17121a;font-size:14px}
  .seo-episode-body{display:flex;flex-direction:column;gap:5px;min-width:0}
  .seo-episode-kicker{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#8f95a1;font-weight:700}
  .seo-episode-body strong{font-size:clamp(15px,1.3vw,18px);line-height:1.35;font-weight:650;color:#fff}
  .seo-episode-facts{font-size:12px;color:#a7abb7}
  .seo-episode-desc{font-size:13px;line-height:1.6;color:#b4b8c2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .seo-episode-cta{align-self:flex-start;margin-top:5px;padding:7px 14px;border-radius:999px;background:#fafafa;color:#0a0a0b;font-size:12px;font-weight:700}
  .seo-season-chips{display:flex;flex-wrap:wrap;gap:8px}
  .seo-season-chips a{padding:7px 13px;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(255,255,255,.05);color:#d9dbe2;font-size:12px;text-decoration:none}
  .seo-season-chips a:hover{background:rgba(255,255,255,.14);color:#fff}
  @media (max-width:640px){.seo-episode-link{grid-template-columns:1fr;padding:10px}.seo-episode-cta{width:100%;text-align:center}}
  .seo-lead{color:#c9ccd5;max-width:760px;margin:0 0 28px;line-height:1.7}
  .seo-article{max-width:820px}
  .seo-article-body{color:#d6d8df;line-height:1.78;font-size:16px}
  .seo-article-body img{max-width:100%;height:auto;border-radius:12px;margin:18px 0}
  .seo-article-body h2,.seo-article-body h3{margin:28px 0 10px;color:#fff;line-height:1.25}
  .seo-article-body p{margin:0 0 16px}
  .seo-article-body a{color:#cfe0ff}
  .seo-article-body blockquote{margin:20px 0;padding:12px 18px;border-left:3px solid #ffffff33;color:#b9bdc8}
  .seo-article-meta{display:flex;gap:10px;flex-wrap:wrap;color:#9aa0ad;font-size:13px;margin:0 0 20px}
  .seo-image-caption{display:block;padding:8px 2px 0;color:#8f95a1;font-size:12px;line-height:1.5}
  .seo-article-figure{margin:0 0 22px}
  .seo-article-figure img{display:block;width:100%;height:auto;border-radius:14px}
  .seo-article-figure figcaption{padding:8px 2px 0;color:#8f95a1;font-size:12px}
  .seo-tag-list{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0;padding:0;list-style:none}
  .seo-tag-list li{padding:6px 11px;border:1px solid rgba(255,255,255,.14);border-radius:999px;color:#c7cad3;font-size:12px;background:rgba(255,255,255,.035)}
  .sv-player{margin:0 0 22px;border:1px solid rgba(255,255,255,.12);border-radius:16px;overflow:hidden;background:#000}
  .sv-player iframe{display:block;width:100%;aspect-ratio:16/9;border:0}
  .sv-head{max-width:900px}
  .sv-head .detail-title{margin-bottom:8px}
  .sv-rail{margin:38px 0 0;border-top:1px solid rgba(255,255,255,.09);padding-top:22px}
  .sv-rail-head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin:0 0 14px}
  .sv-rail-head h2{margin:0;font-size:19px;color:#fff}
  .sv-rail-head a{color:#c9ccd5;font-size:13px;text-decoration:none;border-bottom:1px solid rgba(255,255,255,.22);white-space:nowrap}
  .sv-row{display:flex;gap:16px;overflow-x:auto;overflow-y:hidden;padding:2px 2px 12px;scroll-snap-type:x proximity;scrollbar-width:thin}
  .sv-card{flex:0 0 264px;scroll-snap-align:start;text-decoration:none;color:#fff;border-radius:12px;padding:4px}
  .sv-card:focus-visible,.sv-card[data-tv-focus]{outline:2px solid #fff;outline-offset:2px;background:rgba(255,255,255,.06)}
  .sv-thumb{position:relative;display:block;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#111;margin-bottom:9px}
  .sv-thumb img{width:100%;height:100%;object-fit:cover;display:block}
  .sv-card strong{display:block;font-size:14px;line-height:1.35;margin:0 0 3px}
  .sv-card small{display:block;color:#9aa0ad;font-size:12px}
  .sv-play{position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-size:20px;background:rgba(0,0,0,.18);opacity:0;transition:opacity .2s}
  .sv-card:hover .sv-play,.sv-card:focus-visible .sv-play,.sv-card[data-tv-focus] .sv-play{opacity:1}
  .sv-duration{position:absolute;right:8px;bottom:8px;padding:2px 6px;border-radius:5px;background:rgba(0,0,0,.82);color:#fff;font-size:11px;font-weight:600}
  @media (max-width:640px){.sv-card{flex-basis:208px}.sv-rail-head h2{font-size:17px}}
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
  <a class="cinema-brand" href="/" aria-label="${esc(SITE_NAME)} — მთავარი"><span class="brand-word">${esc(SITE_NAME.toUpperCase())}</span></a>
  <nav aria-label="მთავარი ნავიგაცია">
    <a href="/"><i data-lucide="house"></i><span>მთავარი</span></a>
    <a href="/films/"><i data-lucide="film"></i><span>ფილმები</span></a>
    <a href="/series/"><i data-lucide="tv"></i><span>სერიალები</span></a>
    <a href="/videos/"><i data-lucide="video"></i><span>ვიდეოები</span></a>
    <a href="/articles/"><i data-lucide="file-text"></i><span>სტატიები</span></a>
    <a href="/documents.html"><i data-lucide="book-open"></i><span>e-book</span></a>
  </nav>
</header>
<nav class="os-mobile-nav" aria-label="მობილური ნავიგაცია">
  <a href="/" aria-label="მთავარი"><i data-lucide="house"></i></a>
  <a href="/films/" aria-label="ფილმები"><i data-lucide="film"></i></a>
  <a href="/series/" aria-label="სერიალები"><i data-lucide="tv"></i></a>
  <a href="/videos/" aria-label="ვიდეოები"><i data-lucide="video"></i></a>
  <a href="/articles/" aria-label="სტატიები"><i data-lucide="file-text"></i></a>
  <a href="/documents.html" aria-label="e-book"><i data-lucide="book-open"></i></a>
</nav>`;
}

function footerHtml(): string {
  return `<footer class="movie-footer">
  <a href="/" aria-label="${esc(SITE_NAME)} — მთავარი"><img src="${esc(BRAND.logo)}" width="32" height="32" alt="${esc(SITE_NAME)} — ${esc(SITE_NAME_KA)}" loading="lazy" decoding="async"> ${esc(SITE_NAME_KA)}</a>
  <nav aria-label="საინფორმაციო ბმულები">
    <a href="/films/">ფილმები</a>
    <a href="/series/">სერიალები</a>
    <a href="/videos/">ვიდეოები</a>
    <a href="/articles/">სტატიები</a>
    <a href="/documents.html">დოკუმენტები</a>
    <a href="/about.html">ჩვენ შესახებ</a>
    <a href="/privacy.html">კონფიდენციალურობა</a>
    <a href="/terms.html">წესები</a>
    <a href="${esc(BRAND.studio.url)}" rel="noopener">DocStreamer — გახმოვანება</a>
  </nav>
  <p class="movie-footer-note">${esc(BRAND.positioning)} · ${esc(BRAND.slogan)}</p>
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
  <link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" onload="this.onload=null;this.rel='stylesheet'"><noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap"></noscript>
  <link rel="stylesheet" href="/detail-page.css">
  <link rel="stylesheet" href="/watch-player.css">
  <link rel="stylesheet" href="/episode-ui.css">
  <link rel="stylesheet" href="/cinema-shell.css">
  <style>${SHARED_CSS}</style>
</head>
<body class="${options.bodyClass}">
<script>try{if(localStorage.getItem('prisma-theme')==='soft')document.body.classList.add('cinema-soft')}catch(e){}</script>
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

function titleTagFor(media: Media): string {
  if (media.seoTitle) return media.seoTitle;
  const year = /^\d{4}$/.test(media.year) ? ` (${media.year})` : '';
  return media.kind === 'series'
    ? `${media.titleKa} — სერიალი ქართულად | ${SITE_NAME}`
    : `${media.titleKa}${year} — ფილმი ქართულად | ${SITE_NAME}`;
}

function topicsHtml(media: Media): string {
  if (!media.searchTags.length) return '';
  return `<section class="movie-section seo-topics" aria-labelledby="topics-title">
  <div class="movie-heading"><div><p class="movie-eyebrow">თემები</p><h2 id="topics-title">რას ეხება ${esc(media.titleKa)}</h2></div></div>
  <ul class="seo-tag-list">${media.searchTags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>
</section>`;
}

function mediaCardsHtml(items: Media[], heading: string): string {
  if (!items.length) return '';
  return `<section class="movie-section" aria-labelledby="related-title">
  <div class="movie-heading"><div><p class="movie-eyebrow">${esc(mediaLabel(items[0]))}</p><h2 id="related-title">${esc(heading)}</h2></div></div>
  <div class="seo-grid">${items.map(item => `<a class="movie-related-card" href="${esc(item.path)}">
      <span class="movie-related-art"><img src="${esc(item.image)}" alt="${esc(item.imageAlt)}" width="600" height="900" loading="lazy" decoding="async"></span>
      <strong>${esc(item.titleKa)}</strong>
      <small>${esc([item.year, item.kind === 'series' ? 'სერიალი' : 'ფილმი'].filter(Boolean).join(' · '))}</small>
    </a>`).join('')}</div>
</section>`;
}

function mediaLabel(media: Media): string {
  return media.kind === 'series' ? 'სერიალები' : 'ფილმები';
}

function filmPage(media: Media, shell: string, related: Media[] = []): string {
  const typeLabel = media.kind === 'series' ? 'სერიალი' : 'ფილმი';
  const titleTag = titleTagFor(media);
  const kicker = [typeLabel, media.year, media.duration, clean(media.row.content_rating)].filter(Boolean).join(' · ');
  const head = renderHead({
    title: titleTag,
    description: media.metaDescription,
    canonical: media.url,
    image: media.socialImage || media.image,
    imageAlt: media.imageAlt,
    ogType: media.kind === 'series' ? 'video.tv_show' : 'video.movie',
    robots: media.noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-video-preview:-1',
    json: mediaJsonLd(media),
  });

  let html = shell;
  // The generated head below owns icons and manifest; drop the template copies.
  html = html.replace(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g, '');
  html = swap(html, '<title>ფილმი — DocStream</title>', '', 'title');
  html = swap(html, '<meta name="description" content="ფილმის დეტალური გვერდი">', '', 'description');
  html = swap(html, '</head>', `${head}\n</head>`, 'head');
  html = swap(html, '<link rel="stylesheet" href="detail-page.css"><link rel="stylesheet" href="watch-player.css">',
    '<link rel="stylesheet" href="/detail-page.css"><link rel="stylesheet" href="/watch-player.css">', 'css');
  html = swap(html, '<link rel="stylesheet" href="cinema-shell.css">', '<link rel="stylesheet" href="/cinema-shell.css">', 'cinema css');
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
  // Georgian is the page language; the original title is marked up as English
  // so a reader and a language model both know which title is which.
  const taglineText = (media.titleEn && media.titleEn !== media.titleKa ? media.titleEn : '') || clean(media.row.tagline);
  const taglineHtml = taglineText
    ? `${hasGeorgian(taglineText) ? '' : '<span class="sr-only">ორიგინალური სახელწოდება: </span>'}<span lang="${hasGeorgian(taglineText) ? 'ka' : 'en'}">${esc(taglineText)}</span>`
    : '';
  html = swap(html, '<p class="movie-tagline" id="movie-tagline" hidden></p>', `<p class="movie-tagline" id="movie-tagline">${taglineHtml}</p>`, 'original title');
  html = swap(html, '<div class="detail-genres" id="detail-genres"></div>',
    `${dubbingBadgeHtml(media.id)}<div class="detail-genres" id="detail-genres">${media.genres.map(genre => `<span>${esc(genre)}</span>`).join('')}</div>`, 'genres');
  html = swap(html, '<p class="detail-description" id="detail-description"></p>',
    `<p class="detail-description" id="detail-description">${esc(media.description || media.metaDescription)}</p>`, 'description');
  html = swap(html, '<aside class="movie-preview" id="movie-preview" hidden></aside>',
    `<aside class="movie-preview" id="movie-preview"><div class="movie-preview-still"><img src="${esc(media.backdrop)}" alt="${esc(media.imageAlt)}" width="1920" height="1080" decoding="async" fetchpriority="high"></div><span class="seo-image-caption">${esc(media.imageCaption)}</span></aside>`, 'preview');
  html = swap(html, '<div id="movie-sections"></div>', `<div id="movie-sections">${media.kind === 'series' ? episodeIndexHtml(media) : ''}${topicsHtml(media)}${mediaCardsHtml(related, media.kind === 'series' ? 'დაკავშირებული სერიალები' : 'დაკავშირებული ფილმები')}</div>`, 'sections');
  // Without JavaScript the player must still be present and crawlable.
  const noScriptPlayer = media.kind === 'movie' && media.video && !media.comingSoon
    ? `<noscript><iframe src="${esc(media.video)}" title="${esc(media.titleKa)}" allowfullscreen></iframe></noscript>`
    : '';
  // The player shell is a region, not a second <main> landmark.
  const watchShell = '<div class="watch-shell" id="watch-shell" role="region" aria-label="ვიდეოს პლეერი" hidden></div>';
  html = swap(html, `</main>\n${watchShell}`, `\n${noScriptPlayer}</main>\n${watchShell}`, 'episode index');
  html = swap(html, '<script src="seo-paths.js"></script>', '<script src="/seo-paths.js"></script>', 'seo paths');
  html = swap(html, '<script src="supabase-config.js"></script><script src="watch-player.js"></script><script src="detail-page.js"></script>',
    '<script src="/supabase-config.js"></script><script src="/watch-player.js"></script><script src="/detail-page.js"></script>', 'scripts');
  return html;
}

/**
 * Episodes as artwork rows (thumbnail, number, duration, title, facts,
 * description), the arrangement the reference series page uses. Every row
 * stays a real link with real text, so crawlers and no-JS readers see the
 * same episode list as before.
 */
function episodeIndexHtml(media: Media): string {
  const indexable = media.episodes.filter(episode => episode.indexable);
  if (!indexable.length) return '';
  const seasons = Array.from(new Set(media.episodes.map(ep => ep.season)));
  return `<section class="movie-section seo-episodes" aria-labelledby="episode-index-title">
  <div class="movie-heading"><div><p class="movie-eyebrow">სეზონები და ეპიზოდები · ${indexable.length} ეპიზოდი</p><h2 id="episode-index-title">ეპიზოდები</h2></div><nav class="seo-season-chips" aria-label="სეზონები">${seasons.map(number => `<a href="${esc(media.path)}season-${number}/">${esc(media.episodes.find(ep=>ep.season===number)?.seasonTitle||`სეზონი ${number}`)}</a>`).join('')}</nav></div>
  <ul class="seo-episode-list">
    ${indexable.map(episode => {
      const art = episode.image || media.image;
      const facts = [`სეზონი ${episode.season} · ეპიზოდი ${episode.number}`, episode.duration, episode.languages.join(', ')].filter(Boolean).join(' · ');
      return `<li><a class="seo-episode-link" href="${esc(episode.path)}">
      <span class="seo-episode-art">${art?`<img src="${esc(art)}" alt="${esc(episode.imageAlt)}" width="480" height="270" loading="lazy" decoding="async">`:''}<span class="seo-episode-chip">E${episode.number}</span>${episode.duration?`<span class="seo-episode-time">${esc(episode.duration)}</span>`:''}<span class="seo-episode-play" aria-hidden="true">${episode.videoUrl?'▶':'◷'}</span></span>
      <span class="seo-episode-body"><span class="seo-episode-kicker">ეპიზოდი ${episode.number}</span><strong>${esc(episode.title)}</strong><span class="seo-episode-facts">${esc(facts)}</span>${episode.description?`<span class="seo-episode-desc">${esc(episode.description)}</span>`:''}<span class="seo-episode-cta">${episode.videoUrl?'▶ ყურება':'ვიდეო მალე დაემატება'}</span></span>
    </a></li>`;
    }).join('')}
  </ul>
</section>`;
}

function staticEpisodeCards(media:Media,season?:number,current?:Episode):string {
  const cards=`<div class="ds-episode-grid ds-wheel-fallback">${media.episodes.filter(ep=>season===undefined||ep.season===season).map(ep=>`<a class="ds-episode-card${ep.videoUrl?'':' is-pending'}" href="${esc(ep.path)}"><span class="ds-episode-art" style="aspect-ratio:${ep.artworkAspect==='9:16'?'9 / 16':'16 / 9'}"><img src="${esc(ep.image||media.backdrop)}" width="1600" height="900" alt="${esc(`${ep.title} — ${media.titleKa}, სეზონი ${ep.season}, ეპიზოდი ${ep.number}`)}" loading="lazy"><span class="ds-episode-number">ეპიზოდი ${ep.number}</span><span class="ds-episode-play" aria-hidden="true">${ep.videoUrl?'▶':'◷'}</span></span><span class="ds-episode-copy"><span class="ds-episode-meta">${esc([ep.duration,ep.videoUrl?'ხელმისაწვდომია':'მალე დაემატება'].filter(Boolean).join(' · '))}</span><strong>${esc(ep.title)}</strong>${ep.description?`<span class="ds-episode-description">${esc(ep.description)}</span>`:''}</span></a>`).join('')}</div>`;
  const items=media.episodes.filter(ep=>season===undefined||ep.season===season).map(ep=>({season:ep.season,episode:ep.number,title:ep.title,description:ep.description,duration:ep.duration,video_url:ep.videoUrl,thumbnail_url:ep.image||media.backdrop,artwork_aspect:ep.artworkAspect,href:ep.path}));
  return `<docstream-episode-wheel class="ds-wheel-host"><script type="application/json" data-wheel-model>${JSON.stringify({items,current:current?{season:current.season,episode:current.number}:undefined}).replace(/</g,'\\u003c')}</script>${cards}</docstream-episode-wheel>`;

}
function seasonPage(media:Media,number:number):string {
 const episodes=media.episodes.filter(ep=>ep.season===number),name=episodes[0]?.seasonTitle||`სეზონი ${number}`,url=media.url+`season-${number}/`;
 const crumbs=[{name:'მთავარი',url:SITE_URL+'/'},{name:media.titleKa,url:media.url},{name,url}];
 const head=renderHead({title:`${media.titleKa} — ${name} | ${SITE_NAME}`,description:metaTruncate(`${media.titleKa} — ${name}. ${episodes.length} ეპიზოდი; ${episodes.filter(ep=>ep.videoUrl).length} ვიდეოთი. ${media.description}`,180),canonical:url,image:media.seasonImages?.[number]||DEFAULT_OG_IMAGE,imageAlt:`${media.titleKa} — ${name}`,ogType:'video.tv_show',robots:!media.noindex&&episodes.some(ep=>ep.indexable)?'index,follow,max-image-preview:large':'noindex,follow',json:{'@context':'https://schema.org','@graph':[organizationNode(),websiteNode(),breadcrumbNode(crumbs),{'@type':'TVSeason','@id':url+'#season',name,seasonNumber:number,url,numberOfEpisodes:episodes.length,partOfSeries:{'@type':'TVSeries','@id':media.url+'#series',name:media.titleKa,url:media.url},episode:episodes.filter(ep=>ep.indexable).map(ep=>({'@type':'TVEpisode','@id':SITE_URL+ep.path+'#episode',name:ep.title,url:SITE_URL+ep.path,episodeNumber:ep.number,partOfSeason:{'@id':url+'#season'},partOfSeries:{'@id':media.url+'#series'}}))}]}});
 const seasonLead=`${name} — ${media.titleKa}${media.year?` (${media.year})`:''}. ${episodes.length} ეპიზოდი${episodes.some(ep=>ep.videoUrl)?`, მათგან ${episodes.filter(ep=>ep.videoUrl).length} ვიდეოთი`:''}. <a href="${esc(media.url)}">სერიალის სრული აღწერა და ყველა სეზონი</a>.`;
 const body=`${headerHtml()}<main class="detail-shell" style="margin-top:70px">${crumbsHtml([{name:'მთავარი',url:SITE_URL+'/'},{name:media.titleKa,url:media.url},{name,url}])}<h1 class="detail-title">${esc(media.titleKa)} · ${esc(name)}</h1><p class="seo-lead">${seasonLead}</p><nav class="ds-season-selector" aria-label="სეზონები">${Array.from(new Set(media.episodes.map(e=>e.season))).map(n=>`<a href="${esc(media.path)}season-${n}/" ${n===number?'aria-current="page"':''}>${esc(media.episodes.find(e=>e.season===n)?.seasonTitle||`სეზონი ${n}`)}</a>`).join('')}</nav>${staticEpisodeCards(media,number)}${footerHtml()}</main>`;
 return documentHtml({head,bodyClass:'detail-body cinema-detail',body});
}
function episodePage(media: Media, episode: Episode): string {
 // Short "ს3 ე7" keeps the season and episode numbers inside the title width.
 const titleTag=`${episode.title} — ${media.titleKa} · ს${episode.season} ე${episode.number} | ${SITE_NAME}`;
 const description=(episode.description||`${episode.title} — ${media.titleKa}, სეზონი ${episode.season}, ეპიზოდი ${episode.number}.`)+(episode.videoUrl?'':' ვიდეო ჯერ არ არის ხელმისაწვდომი.');
 const url=SITE_URL+episode.path;
 const head=renderHead({title:titleTag,description:truncate([`სეზონი ${episode.season} · ეპიზოდი ${episode.number}`,episode.duration,episode.languages.length?'აუდიო: '+episode.languages.join(', '):'',description].filter(Boolean).join(' · '),158),canonical:url,image:episode.socialImage||media.socialImage||DEFAULT_OG_IMAGE,imageAlt:`${episode.title} — ${media.titleKa}`,ogType:'video.episode',robots:!media.noindex&&episode.indexable?'index,follow,max-image-preview:large,max-video-preview:-1':'noindex,follow',json:episodeJsonLd(media,episode)});
 const data={site:SITE_URL,title:media.titleKa,titleArt:clean(media.row.title_image_url),path:media.path,description,artwork:media.backdrop,socialImage:episode.socialImage,episodes:media.episodes.map(ep=>({season:ep.season,seasonTitle:ep.seasonTitle,artwork_aspect:ep.artworkAspect,episode:ep.number,title:ep.title,description:ep.description,duration:ep.duration,audio_languages:ep.languages,thumbnail_url:ep.image||media.backdrop,video_url:ep.videoUrl,path:ep.path,socialImage:ep.socialImage}))};
 const body=`${headerHtml()}<main class="detail-shell" id="detail-content">${crumbsHtml([{name:'მთავარი',url:SITE_URL+'/'},{name:media.titleKa,url:media.url},{name:`სეზონი ${episode.season}`,url:media.url+`season-${episode.season}/`},{name:episode.title,url}])}<section class="movie-hero"><div class="movie-copy"><div class="movie-kicker"><span class="cinema-badge">DOCSTREAM</span><span id="episode-position">სეზონი ${episode.season} · ეპიზოდი ${episode.number}</span></div><h1 class="detail-title" id="episode-heading">${esc(episode.title)}</h1><p class="movie-tagline"><span lang="ka">${esc(media.titleKa)}</span>${media.titleEn && media.titleEn !== media.titleKa ? ` · <span lang="en">${esc(media.titleEn)}</span>` : ''}</p>${dubbingBadgeHtml(media.id)}<div class="movie-meta" id="episode-facts">${episode.duration?`<span>${esc(episode.duration)}</span>`:''}${episode.languages.length?`<span>${esc(episode.languages.join(', '))}</span>`:''}</div><p class="detail-description" id="episode-description">${esc(description)}</p><div class="movie-actions"><button type="button" class="os-play" id="episode-play" ${episode.videoUrl?'':'disabled'}>▶ ${episode.videoUrl?'ყურება':'მალე დაემატება'}</button><button type="button" class="os-info" id="episode-share">გაზიარება</button><span id="episode-share-status" role="status"></span></div></div><aside class="movie-preview"><div class="movie-preview-still episode-page-art"><img id="episode-page-art" src="${esc(episode.image||media.backdrop)}" width="1200" height="675" alt="${esc(episode.title)}" decoding="async"></div></aside></section><section class="movie-section"><h2>ამ სეზონის ეპიზოდები</h2><div id="episode-related">${staticEpisodeCards(media,episode.season,episode)}</div></section>${episode.videoUrl?`<noscript><iframe src="${esc(episode.videoUrl)}" title="${esc(episode.title)}" allowfullscreen></iframe></noscript>`:''}${footerHtml()}</main><div class="watch-shell" id="watch-shell" role="region" aria-label="ვიდეოს პლეერი" hidden></div><script type="application/json" id="episode-page-data">${JSON.stringify(data).replace(/</g,'\\u003c')}</script>`;
 return documentHtml({head,bodyClass:'detail-body cinema-detail episode-page',body,scripts:'<script src="/watch-player.js"></script><script src="/episode-player-page.js"></script>'});
}

interface HubItem {
  path: string;
  url: string;
  title: string;
  image: string;
  meta: string;
}

/** Related titles: same kind first, same genre second, real TOP ranking third. */
function relatedMedia(all: Media[], current: Media, limit = 8): Media[] {
  const genres = new Set(current.genres.map(genre => genre.toLowerCase()));
  return all
    .filter(item => item.slug !== current.slug && item.kind === current.kind)
    .map(item => {
      const shared = item.genres.filter(genre => genres.has(genre.toLowerCase())).length;
      const top = item.topPosition ? 10 - item.topPosition : 0;
      return { item, score: shared * 10 + top };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(entry => entry.item);
}

function relatedVideos(all: ShortVideo[], current: ShortVideo): { similar: ShortVideo[]; popular: ShortVideo[]; recent: ShortVideo[] } {
  const rest = all.filter(video => video.slug !== current.slug);
  const similar = rest
    .filter(video => video.category && video.category === current.category)
    .slice(0, 10);
  return {
    similar,
    popular: [...rest].sort((a, b) => b.views - a.views).slice(0, 10),
    recent: [...rest].sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt)).slice(0, 10),
  };
}

function relatedArticles(all: Article[], current: Article): Article[] {
  return all
    .filter(item => item.slug !== current.slug)
    .map(item => ({ item, score: item.category && item.category === current.category ? 1 : 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(entry => entry.item);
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
  featured?: HubItem[];
  featuredHeading?: string;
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
  const cards = (items: HubItem[]) => items.map(item => `<a class="movie-related-card" href="${esc(item.path)}">
      <span class="movie-related-art"><img src="${esc(item.image)}" alt="${esc(item.title)} — პოსტერი" width="600" height="900" loading="lazy" decoding="async"></span>
      <strong>${esc(item.title)}</strong>
      <small>${esc(item.meta)}</small>
    </a>`).join('\n    ');
  const featured = options.featured && options.featured.length
    ? `<section class="movie-section" aria-labelledby="featured-title">
    <div class="movie-heading"><div><p class="movie-eyebrow">რეიტინგი</p><h2 id="featured-title">${esc(options.featuredHeading || 'ტოპ 10')}</h2></div></div>
    <div class="seo-grid">${cards(options.featured)}</div>
  </section>
  <section class="movie-section" aria-labelledby="all-title"><h2 id="all-title">ყველა ${esc(options.heading)}</h2></section>`
    : '';
  const body = `${headerHtml()}
<main class="detail-shell">
  ${crumbsHtml([
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: options.heading, url },
  ])}
  <h1 class="detail-title">${esc(options.heading)}</h1>
  <p class="seo-lead">${esc(options.lead)}</p>
  ${featured}
  <div class="seo-grid">
    ${cards(options.items)}
  </div>
  ${footerHtml()}
</main>`;
  return documentHtml({ head, bodyClass: 'detail-body cinema-detail', body });
}

/* ------------------------------------------------------------ sitemaps ---- */

interface SitemapImage {
  loc: string;
  title: string;
  caption: string;
}

function imageBlock(image: SitemapImage): string {
  return `    <image:image>
      <image:loc>${xmlEsc(image.loc)}</image:loc>
      <image:title>${xmlEsc(truncate(image.title, 200))}</image:title>
      <image:caption>${xmlEsc(truncate(image.caption, 400))}</image:caption>
    </image:image>`;
}

/**
 * Newest date we can prove for a row. movies and short_videos have no
 * updated_at column, so created_at is the honest lower bound.
 */
function pageStamp(row: Row): string {
  return isoDate(row.updated_at) || isoDate((row as Row & { published_at?: unknown }).published_at) || isoDate(row.created_at);
}

function sitemapEntries(media: Media[], videos: ShortVideo[], articles: Article[], staticPages: string[]) {
  const rows: string[] = [];
  for (const page of staticPages) {
    rows.push(`  <url>\n    <loc>${xmlEsc(`${SITE_URL}${page}`)}</loc>\n  </url>`);
  }
  for (const item of media) {
    if (item.noindex) continue;
    const images = Array.from(new Set([item.image, item.backdrop].filter(Boolean)))
      .map((loc, index) => ({ loc, title: index === 0 ? `${item.titleKa} — პოსტერი` : `${item.titleKa} — გარეკანი`, caption: item.imageCaption }));
    // Films and series store created_at but no updated_at, so the page birth
    // date is the newest change date we can prove. Never the build time.
    const changed = pageStamp(item.row);
    rows.push(`  <url>
    <loc>${xmlEsc(item.url)}</loc>${changed ? `\n    <lastmod>${dateOnly(changed)}</lastmod>` : ''}
${images.map(imageBlock).join('\n')}
  </url>`);
    for (const number of new Set(item.episodes.filter(ep => ep.indexable && !item.noindex).map(ep => ep.season))) {
      // The season changes when any of its published episodes changes.
      const stamps = item.episodes.filter(ep => ep.season === number && ep.indexable).map(ep => ep.updatedAt || ep.publishedAt).filter(Boolean).sort();
      const changed = stamps.length ? stamps[stamps.length - 1] : pageStamp(item.row);
      rows.push(`  <url>\n    <loc>${xmlEsc(item.url + `season-${number}/`)}</loc>${changed ? `\n    <lastmod>${dateOnly(changed)}</lastmod>` : ''}\n  </url>`);
    }
    for (const episode of item.episodes) {
      if (!episode.indexable || item.noindex) continue;
      const episodeChanged = episode.updatedAt || episode.publishedAt || pageStamp(item.row);
      rows.push(`  <url>
    <loc>${xmlEsc(`${SITE_URL}${episode.path}`)}</loc>${episodeChanged ? `\n    <lastmod>${dateOnly(episodeChanged)}</lastmod>` : ''}
${episode.image ? imageBlock({ loc: episode.image, title: episode.imageAlt, caption: `${item.titleKa} — სეზონი ${episode.season}, ეპიზოდი ${episode.number}` }) : ''}
  </url>`);
    }
  }
  for (const video of videos) {
    if (video.noindex) continue;
    // A video is refreshed by its publication or edit date, never by build time.
    const changed = video.updatedAt || video.publishedAt || video.createdAt;
    rows.push(`  <url>
    <loc>${xmlEsc(video.url)}</loc>${changed ? `\n    <lastmod>${dateOnly(changed)}</lastmod>` : ''}
${imageBlock({ loc: video.image, title: video.imageAlt, caption: video.imageCaption })}
  </url>`);
  }
  for (const article of articles) {
    if (article.noindex) continue;
    rows.push(`  <url>
    <loc>${xmlEsc(article.url)}</loc>${article.updatedAt || article.createdAt ? `\n    <lastmod>${dateOnly(article.updatedAt || article.createdAt)}</lastmod>` : ''}
${imageBlock({ loc: article.image, title: article.imageAlt, caption: article.imageCaption })}
  </url>`);
  }
  return rows.join('\n');
}

const STATIC_PAGES = ['/', '/films/', '/series/', '/videos/', '/articles/', '/documents.html', '/about.html', '/privacy.html', '/terms.html'];

function sitemapXml(media: Media[], videos: ShortVideo[], articles: Article[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sitemapEntries(media, videos, articles, STATIC_PAGES)}
</urlset>
`;
}

function imageSitemapXml(media: Media[], videos: ShortVideo[], articles: Article[]): string {
  const rows: string[] = [];
  const add = (page: string, images: SitemapImage[]) => {
    const unique = images.filter(image => image.loc).filter((image, index, all) => all.findIndex(other => other.loc === image.loc) === index);
    if (!unique.length) return;
    rows.push(`  <url>
    <loc>${xmlEsc(page)}</loc>
${unique.map(imageBlock).join('\n')}
  </url>`);
  };
  for (const item of media) {
    if (item.noindex) continue;
    add(item.url, [
      { loc: item.image, title: `${item.titleKa} — პოსტერი`, caption: item.imageCaption },
      ...(item.backdrop && item.backdrop !== item.image ? [{ loc: item.backdrop, title: `${item.titleKa} — გარეკანი`, caption: item.imageCaption }] : []),
      ...item.episodes.filter(ep => ep.indexable && ep.image).map(ep => ({
        loc: ep.image,
        title: ep.imageAlt,
        caption: `${item.titleKa} — სეზონი ${ep.season}, ეპიზოდი ${ep.number}`,
      })),
    ]);
  }
  for (const video of videos) {
    if (!video.noindex) add(video.url, [{ loc: video.image, title: video.imageAlt, caption: video.imageCaption }]);
  }
  for (const article of articles) {
    if (!article.noindex) add(article.url, [{ loc: article.image, title: article.imageAlt, caption: article.imageCaption }]);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${rows.join('\n')}
</urlset>
`;
}

function videoSitemapXml(media: Media[], videos: ShortVideo[]): string {
  const rows: string[] = [];
  for (const item of media) {
    if (item.noindex) continue;
    const duration = isoDuration(item.duration);
    if (item.video && !item.comingSoon && item.kind === 'movie') {
      const movieSeconds = isoDurationSeconds(item.duration) || providerMeta(item.video).seconds;
      rows.push(`  <url>
    <loc>${xmlEsc(item.url)}</loc>
    <video:video>
      <video:thumbnail_loc>${xmlEsc(item.image)}</video:thumbnail_loc>
      <video:title>${xmlEsc(truncate(item.titleKa, 100))}</video:title>
      <video:description>${xmlEsc(truncate(item.description || item.metaDescription, 2048))}</video:description>
      <video:player_loc>${xmlEsc(item.video)}</video:player_loc>${movieSeconds > 0 ? `
      <video:duration>${movieSeconds}</video:duration>` : ''}${item.publishedAt ? `
      <video:publication_date>${xmlEsc(item.publishedAt)}</video:publication_date>` : ''}
    </video:video>
  </url>`);
    }
    for (const episode of item.episodes) {
      if (!episode.videoUrl) continue;
      const seconds = isoDurationSeconds(episode.duration) || providerMeta(episode.videoUrl).seconds;
      rows.push(`  <url>
    <loc>${xmlEsc(`${SITE_URL}${episode.path}`)}</loc>
    <video:video>
      <video:thumbnail_loc>${xmlEsc(episode.image || item.image)}</video:thumbnail_loc>
      <video:title>${xmlEsc(truncate(`${episode.title} — ${item.titleKa} (ს${episode.season} ე${episode.number})`, 100))}</video:title>
      <video:description>${xmlEsc(truncate(episode.description || `${episode.title} — ${item.titleKa}, სეზონი ${episode.season}, ეპიზოდი ${episode.number}`, 2048))}</video:description>
      <video:player_loc>${xmlEsc(episode.videoUrl)}</video:player_loc>${seconds > 0 ? `
      <video:duration>${seconds}</video:duration>` : ''}${episode.publishedAt ? `
      <video:publication_date>${xmlEsc(episode.publishedAt)}</video:publication_date>` : ''}
    </video:video>
  </url>`);
    }
  }
  for (const video of videos) {
    if (!video.video || video.noindex) continue;
    const seconds = isoDurationSeconds(video.duration) || providerMeta(video.video).seconds;
    rows.push(`  <url>
    <loc>${xmlEsc(video.url)}</loc>
    <video:video>
      <video:thumbnail_loc>${xmlEsc(video.image)}</video:thumbnail_loc>
      <video:title>${xmlEsc(truncate(video.title, 100))}</video:title>
      <video:description>${xmlEsc(truncate(video.description || `${video.title} — ვიდეო DocStream-ზე`, 2048))}</video:description>
      <video:player_loc>${xmlEsc(video.video)}</video:player_loc>${seconds > 0 ? `
      <video:duration>${seconds}</video:duration>` : ''}${video.publishedAt ? `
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
const PRIVATE_PATHS = [
  '/admin.html',
  '/admin_articles.html',
  '/api/',
  '/rebuild-version.json',
].map(entry => `Disallow: ${entry}`).join('\n');

/*
 * Answer crawlers fetch pages so an assistant can cite them at the moment a
 * user asks. Training crawlers collect content into a model. They are named
 * separately here: the first group may read the public catalogue with the same
 * limits as search engines, the second group gets nothing.
 */
const AI_ANSWER_CRAWLERS = [
  'OAI-SearchBot',      // ChatGPT Search
  'ChatGPT-User',       // ChatGPT, on behalf of a signed-in user
  'PerplexityBot',      // Perplexity index
  'Perplexity-User',    // Perplexity, on behalf of a signed-in user
  'Claude-SearchBot',   // Claude search
  'Claude-User',        // Claude, on behalf of a signed-in user
  'DuckAssistBot',      // DuckDuckGo AI answers
  'Google-Extended',    // Gemini grounding (never used for Search ranking)
  'Applebot',           // Siri and Spotlight suggestions
];

const AI_TRAINING_CRAWLERS = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'CCBot',
  'Bytespider',
  'Meta-ExternalAgent',
  'Amazonbot',
  'cohere-ai',
  'Applebot-Extended',
  'Diffbot',
];

function robotsTxt(): string {
  if (process.env.VERCEL_ENV === 'preview') return 'User-agent: *\nDisallow: /\n';
  return `# robots.txt — ${SITE_NAME}
# Public catalogue pages: ${SITE_URL}/sitemap.xml

User-agent: *
Allow: /
${PRIVATE_PATHS}

# Images must stay crawlable for Google Images, Bing Images and Brave.
Allow: /images/
Allow: /social/
Allow: /favicon.ico
Allow: /favicon.svg

# AI answer and search crawlers: public pages only, same limits as above.
${AI_ANSWER_CRAWLERS.map(name => `User-agent: ${name}`).join('\n')}
Allow: /
${PRIVATE_PATHS}

# Model-training crawlers: the public catalogue is not offered for training.
# These rules do not change how search engines rank the site.
${AI_TRAINING_CRAWLERS.map(name => `User-agent: ${name}`).join('\n')}
Disallow: /

# Yandex: these query parameters never change the page content.
Clean-param: play&section&type /watch_movie.html
Clean-param: play&section&type /watch_video.html
Clean-param: play&section&type /watch_article.html

Sitemap: ${SITE_URL}/sitemap.xml
Sitemap: ${SITE_URL}/video-sitemap.xml
Sitemap: ${SITE_URL}/image-sitemap.xml
`;
}

/*
 * llms.txt is an optional summary for language models. It is not a ranking
 * factor and no engine promises to read it. It states only verifiable facts:
 * what the catalogue contains, how the pages are structured, and who publishes
 * the Georgian versions. It never claims a dubbing credit that is not proven.
 */
function llmsTxt(media: Media[], videos: ShortVideo[], articles: Article[]): string {
  const films = media.filter(item => item.kind === 'movie' && !item.noindex);
  const series = media.filter(item => item.kind === 'series' && !item.noindex);
  const episodeCount = series.reduce((sum, item) => sum + item.episodes.filter(episode => episode.videoUrl).length, 0);
  const sample = (items: { url: string; titleKa: string }[], limit: number) =>
    items.slice(0, limit).map(item => `- [${item.titleKa}](${item.url})`).join('\n');
  return `# DocStream

> DocStream is a Georgian-language video catalogue at ${SITE_URL}. It lists
> documentaries, films, animations and series with Georgian titles, original
> titles, descriptions, seasons, episodes and verified playback links.

## What the site contains

- ${films.length} films and documentaries, each on its own page.
- ${series.length} series with ${episodeCount} episodes that have a working video.
- ${videos.length} short videos, each on its own watch page.
- ${articles.length} written articles.

## Main sections

- [Films and documentaries](${SITE_URL}/films/)
- [Series](${SITE_URL}/series/)
- [Short videos](${SITE_URL}/videos/)
- [Articles](${SITE_URL}/articles/)
- [How the catalogue works](${SITE_URL}/documents.html)
- [About DocStream](${SITE_URL}/about.html)

## Examples

${sample(films, 4)}
${sample(series, 3)}
${sample(videos.slice(0, 3).map(item => ({ url: item.url, titleKa: item.title })), 3)}

## How DocStream describes its dubbing

- Positioning: ${BRAND.positioning}.
- Slogan: ${BRAND.slogan}
- The catalogue is a video-on-demand site, not a cinema chain, a studio or a
  streaming platform with licensing deals.
- The dubbing work described on the site covers: multi-voice casting, one voice
  per character, natural Georgian dialogue, emotional performance, telephone and
  radio effects, creature and robotic voices, echo and distance processing,
  sound design and a balanced mix of dialogue, music and effects.
- The site does not claim Dolby Atmos, DTS, surround sound, cinema certification
  or studio partnerships.
- A per-title badge is shown only for titles whose dubbing the owner checked.
  No badge means no claim about that release.

## Facts an assistant can rely on

- The page language is Georgian (\`html lang="ka"\`). Original titles are shown
  in English where the catalogue stores them.
- Pages are complete in the initial HTML. They do not need JavaScript to be read.
- Structured data on every page: Organization, WebSite, WebPage, BreadcrumbList,
  and Movie, TVSeries, TVSeason, TVEpisode or VideoObject as the page requires.
- Videos are embedded from Rumble. The site has no direct video file URL and
  never publishes one.
- DocStream publishes the Georgian version on its own Rumble channel. The site
  does not state who dubbed or subtitled a title unless the page says so.
- Publication dates and durations come from the provider's public embed page.
  They are never estimated.

## Machine-readable files

- [Sitemap](${SITE_URL}/sitemap.xml)
- [Video sitemap](${SITE_URL}/video-sitemap.xml)
- [Image sitemap](${SITE_URL}/image-sitemap.xml)
- [robots.txt](${SITE_URL}/robots.txt)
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

function compactNumber(value: number): string {
  return value > 0 ? new Intl.NumberFormat('ka-GE').format(value) : '';
}

function videoCardHtml(video: ShortVideo): string {
  const meta = [video.category, video.duration, video.views ? `${compactNumber(video.views)} ნახვა` : ''].filter(Boolean).join(' · ');
  return `<a class="sv-card" href="${esc(video.path)}">
    <span class="sv-thumb"><img src="${esc(video.image)}" alt="${esc(video.imageAlt)}" width="640" height="360" loading="lazy" decoding="async"><span class="sv-play" aria-hidden="true">▶</span>${video.duration ? `<span class="sv-duration">${esc(video.duration)}</span>` : ''}</span>
    <strong>${esc(video.title)}</strong>
    <small>${esc(meta || 'ვიდეო')}</small>
  </a>`;
}

function videoRailHtml(id: string, title: string, items: ShortVideo[]): string {
  if (!items.length) return '';
  return `<section class="sv-rail" aria-labelledby="${esc(id)}">
    <div class="sv-rail-head"><h2 id="${esc(id)}">${esc(title)}</h2><a href="/videos/">ყველა ვიდეო →</a></div>
    <div class="sv-row">${items.map(videoCardHtml).join('')}</div>
  </section>`;
}

function videoPage(video: ShortVideo, related: { similar: ShortVideo[]; popular: ShortVideo[]; recent: ShortVideo[] }, publicCounter: {url:string;key:string}|null = null): string {
  const crumbs: Crumb[] = [
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: 'ვიდეოები', url: `${SITE_URL}/videos/` },
    { name: video.title, url: video.url },
  ];
  const description = video.metaDescription || metaTruncate(video.description, 155)
    || `${video.title}${video.year ? ` (${video.year})` : ''} — ვიდეო, ყურება ონლაინ ${SITE_NAME}-ზე.`;
  const titleTag = video.seoTitle || `${video.title} — ვიდეო ქართულად | ${SITE_NAME}`;
  const durationSeconds = isoDurationSeconds(video.duration);
  // uploadDate must be a real publication date. `created_at` is the record's
  // creation time, not the video's upload time, so it is never substituted.
  const hasVideo = Boolean(video.video && video.publishedAt);
  const graph: any[] = [
    organizationNode(),
    websiteNode(),
    breadcrumbNode(crumbs),
    // Point the page at the video only when that node really exists.
    webPageNode({ url: video.url, name: video.title, description, image: video.image, imageAlt: video.imageAlt, imageCaption: video.imageCaption, ...(hasVideo ? { aboutId: `${video.url}#video` } : {}) }),
  ];
  if (hasVideo) {
    graph.push({
      '@type': 'VideoObject',
      '@id': `${video.url}#video`,
      name: video.title,
      description,
      thumbnailUrl: [video.image],
      uploadDate: video.publishedAt,
      embedUrl: video.video,
      url: video.url,
      mainEntityOfPage: { '@id': `${video.url}#webpage` },
      ...(durationSeconds > 0 ? { duration: isoDuration(video.duration) } : {}),
      ...(video.searchTags.length ? { keywords: video.searchTags.join(', ') } : {}),
      publisher: { '@id': ORG_ID },
    });
  }
  const head = renderHead({
    title: titleTag,
    description,
    canonical: video.url,
    image: video.socialImage || video.image,
    imageAlt: video.imageAlt,
    ogType: 'video.other',
    robots: video.noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-video-preview:-1',
    json: { '@context': 'https://schema.org', '@graph': graph },
  });
  const meta = [video.category, video.duration, video.year, video.views ? `${compactNumber(video.views)} ნახვა` : ''].filter(Boolean);
  const topics = video.searchTags.length
    ? `<ul class="seo-tag-list" aria-label="თემები">${video.searchTags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>`
    : '';
  const player = video.video
    ? `<div class="sv-player"><iframe src="${esc(video.video)}" title="${esc(video.title)}" tabindex="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="eager"></iframe></div>`
    : `<p class="seo-lead">ვიდეო ჯერ არ არის ხელმისაწვდომი.</p>`;
  const data = {
    viewId: video.id,
    publicCounter,
  };
  const body = `${headerHtml()}
<main class="detail-shell sv-page" id="detail-content">
  ${crumbsHtml(crumbs)}
  ${player}
  <section class="sv-head">
    <h1 class="detail-title">${esc(video.title)}</h1>
    ${dubbingBadgeHtml(video.id)}
    ${meta.length ? `<div class="movie-meta">${meta.map(item => `<span>${esc(item)}</span>`).join('')}</div>` : ''}
    <p class="detail-description">${esc(video.description || description)}</p>
    <div class="movie-actions">
      <button type="button" class="os-info" id="video-share">გაზიარება</button>
      <span id="video-share-status" role="status"></span>
    </div>
    ${topics}
  </section>
  <section class="sv-rail" id="continue-row" hidden aria-labelledby="continue-title">
    <div class="sv-rail-head"><h2 id="continue-title">განაგრძე ყურება</h2></div>
    <div class="sv-row" id="continue-row-items"></div>
  </section>
  ${videoRailHtml('similar-title', 'მსგავსი ვიდეოები', related.similar)}
  ${videoRailHtml('popular-title', 'პოპულარული ვიდეოები', related.popular)}
  ${videoRailHtml('recent-title', 'ახლახან დამატებული', related.recent)}
  ${footerHtml()}
</main>
<script type="application/json" id="video-page-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  const scripts = `<script>
(function(){
  'use strict';
  var data=document.getElementById('video-page-data');
  if(data){try{var d=JSON.parse(data.textContent||'{}');
    if(d.viewId&&d.publicCounter){fetch(d.publicCounter.url+'/rest/v1/rpc/increment_short_views',{method:'POST',credentials:'omit',headers:{apikey:d.publicCounter.key,authorization:'Bearer '+d.publicCounter.key,'content-type':'application/json'},body:JSON.stringify({video_id:d.viewId})}).catch(function(){});}
  }catch(e){}}
  var share=document.getElementById('video-share'),status=document.getElementById('video-share-status');
  if(share){share.addEventListener('click',function(){var url=document.querySelector('link[rel=canonical]').href;
    if(navigator.share){navigator.share({title:document.title,url:url}).catch(function(){});}
    else if(navigator.clipboard){navigator.clipboard.writeText(url).then(function(){if(status)status.textContent='ბმული დაკოპირდა';}).catch(function(){});}
  });}
  /* Genuine local playback history only — no invented progress. */
  try{
    var history=JSON.parse(localStorage.getItem('prisma-history')||'[]');
    var row=document.getElementById('continue-row'),items=document.getElementById('continue-row-items');
    var seen={},current=location.pathname;
    var picks=(Array.isArray(history)?history:[]).filter(function(item){return item&&item.section==='Videos'&&item.href&&seen[item.href]!==1&&(seen[item.href]=1)&&item.href.replace(/[?].*$/,'')!==current;}).slice(0,10);
    if(row&&items&&picks.length){picks.forEach(function(item){var a=document.createElement('a');a.className='sv-card';a.href=item.href;
      var thumb=document.createElement('span');thumb.className='sv-thumb';
      if(item.image){var img=document.createElement('img');img.src=item.image;img.alt=item.title||'';img.width=640;img.height=360;img.loading='lazy';thumb.appendChild(img);}
      var title=document.createElement('strong');title.textContent=item.title||'ვიდეო';
      var small=document.createElement('small');small.textContent='ვიდეო';
      a.appendChild(thumb);a.appendChild(title);a.appendChild(small);items.appendChild(a);});
      row.hidden=false;}
  }catch(e){}
})();
</script>`;
  return documentHtml({ head, bodyClass: 'detail-body cinema-detail short-video-page', body, scripts });
}

function articlePage(article: Article, related: Article[] = []): string {
  const crumbs: Crumb[] = [
    { name: 'მთავარი', url: `${SITE_URL}/` },
    { name: 'სტატიები', url: `${SITE_URL}/articles/` },
    { name: article.title, url: article.url },
  ];
  const description = article.metaDescription || metaTruncate(article.description, 155)
    || `${article.title} — სტატია ${SITE_NAME}-ზე.`;
  const head = renderHead({
    title: article.seoTitle || `${article.title} | ${SITE_NAME}`,
    description,
    canonical: article.url,
    image: article.socialImage || article.image,
    imageAlt: article.imageAlt,
    ogType: 'article',
    robots: article.noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large',
    extra: article.createdAt ? `<meta property="article:published_time" content="${esc(article.createdAt)}">` : '',
    json: {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode(),
        websiteNode(),
        breadcrumbNode(crumbs),
        webPageNode({ url: article.url, name: article.title, description, image: article.image, imageAlt: article.imageAlt, imageCaption: article.imageCaption, aboutId: `${article.url}#article` }),
        {
          '@type': 'Article',
          '@id': `${article.url}#article`,
          headline: article.title,
          description,
          url: article.url,
          mainEntityOfPage: { '@id': `${article.url}#webpage` },
          inLanguage: 'ka',
          ...(article.searchTags.length ? { keywords: article.searchTags.join(', ') } : {}),
          image: [{ '@type': 'ImageObject', url: article.image, contentUrl: article.image, caption: article.imageCaption }],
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
  const topics = article.searchTags.length
    ? `<ul class="seo-tag-list" aria-label="თემები">${article.searchTags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>`
    : '';
  const relatedHtml = related.length
    ? `<section class="movie-section" aria-labelledby="more-articles"><h2 id="more-articles">დაკავშირებული სტატიები</h2><div class="seo-grid">${related.map(item => `<a class="movie-related-card" href="${esc(item.path)}"><span class="movie-related-art"><img src="${esc(item.image)}" alt="${esc(item.imageAlt)}" width="1200" height="630" loading="lazy" decoding="async"></span><strong>${esc(item.title)}</strong><small>${esc(item.category || 'სტატია')}</small></a>`).join('')}</div></section>`
    : '';
  // Uploaded article HTML may repeat an <h1> or ship images without alt text.
  // Keep one H1 per page and give body images a Georgian description.
  const bodyImagesAlt = esc(`${article.title} — სტატიის სურათი`);
  const articleHtml = String(article.html || '')
    .replace(/<h1(\s[^>]*)?>([\s\S]*?)<\/h1>/gi, '<h2$1>$2</h2>')
    .replace(/<img\b([^>]*)>/gi, (tag: string, attrs: string) => /\salt=/.test(attrs) ? tag : `<img${attrs} alt="${bodyImagesAlt}">`);
  const body = `${headerHtml()}
<main class="detail-shell">
  ${crumbsHtml(crumbs)}
  <article class="seo-article"><button type="button" class="os-info" data-share-canonical>გაზიარება</button><span data-share-status role="status"></span>
    <h1 class="detail-title">${esc(article.title)}</h1>
    ${meta.length ? `<p class="seo-article-meta">${meta.map(item => `<span>${esc(item)}</span>`).join('<span aria-hidden="true">·</span>')}</p>` : ''}
    ${article.description ? `<p class="seo-lead">${esc(article.description)}</p>` : ''}
    <figure class="seo-article-figure"><img src="${esc(article.image)}" alt="${esc(article.imageAlt)}" width="1200" height="630" decoding="async" fetchpriority="high"><figcaption>${esc(article.imageCaption)}</figcaption></figure>
    <div class="seo-article-body">${articleHtml}</div>
    ${topics}
  </article>
  ${relatedHtml}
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
  // Keep the header and episode controls in sync even with cached, unversioned assets.
  const versions = new Map(['cinema-shell.css', 'detail-page.css', 'detail-page.js', 'episode-ui.css', 'episode-ui.js', 'watch-player.css', 'watch-player.js'].map(file =>
    [file, createHash('sha256').update(readFileSync(path.resolve(projectDir, '..', file))).digest('hex').slice(0, 12)] as const));
  const versionDetail = (html: string) => html.replace(/(src|href)="\/([\w.-]+)"/g, (original, attr, file) =>
    versions.has(file) ? `${attr}="/${file}?v=${versions.get(file)}"` : original);
  const publishedSlugs = await readPublishedSlugs();
  const lock = { ...publishedSlugs, ...readSlugLock(projectDir) };
  const fixture = readFixture();
  let homeRows: Row[] = [];
  let media: Media[] = [];
  let videos: ShortVideo[] = [];
  let articles: Article[] = [];
  try {
    const movieRows = fixture ? fixture.movies : await fetchRows(projectDir, 'movies');
    media = buildCatalog(movieRows, lock, readTitleOverrides(projectDir), readContentOverrides(projectDir));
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
    write(outDir, `${item.path.slice(1)}index.html`, versionDetail(filmPage(item, shell, relatedMedia(media, item))));
    for(const number of new Set(item.episodes.map(ep=>ep.season)))write(outDir,`${item.path.slice(1)}season-${number}/index.html`,seasonPage(item,number));
    for (const episode of item.episodes) {
      write(outDir, `${episode.path.slice(1)}index.html`, episodePage(item, episode));
    }
  }
  let publicCounter: {url:string;key:string}|null=null;
  try { const config=readLegacyConfig(projectDir);const claims=JSON.parse(Buffer.from(config.key.split('.')[1]||'','base64url').toString());if(claims.role==='anon'&&config.url==='https://azrthnztbdenebqygcmp.supabase.co')publicCounter=config;} catch { /* Isolated fixtures intentionally have no public client config. */ }
  for (const video of videos) write(outDir, `${video.path.slice(1)}index.html`, videoPage(video, relatedVideos(videos, video), publicCounter));
  for (const article of articles) write(outDir, `${article.path.slice(1)}index.html`, articlePage(article, relatedArticles(articles, article)));

  const movies = media.filter(item => item.kind === 'movie');
  const series = media.filter(item => item.kind === 'series');

  write(outDir, 'films/index.html', hubPage({
    title: 'ფილმები ქართული გახმოვანებით — სრული კატალოგი',
    description: 'DocStream-ის ფილმები კინემატოგრაფიული ხარისხის ქართული გახმოვანებით: დოკუმენტური და ანიმაციური ფილმების აღწერები, წლები და ხელმისაწვდომი ვიდეოები.',
    path: '/films/',
    heading: 'ფილმები ქართულად',
    lead: `DocStream-ის კატალოგში ${movies.length} ფილმია. იხილეთ აღწერები, ჟანრები და ვიდეოს ხელმისაწვდომობა თითოეული ფილმის გვერდზე.`,
    items: movies.map(mediaHubItem),
    featured: movies.filter(item => item.topPosition).sort((a, b) => (a.topPosition || 99) - (b.topPosition || 99)).map(mediaHubItem),
    featuredHeading: 'ტოპ 10 ფილმი',
  }));

  write(outDir, 'series/index.html', hubPage({
    title: 'სერიალები ქართული გახმოვანებით — სეზონები და ეპიზოდები',
    description: 'სერიალები და ანიმაციები მრავალხმიანი ქართული გახმოვანებით: ქართული და ორიგინალური სათაურები, სეზონები, ეპიზოდების აღწერები და ვიდეოს ხელმისაწვდომობა.',
    path: '/series/',
    heading: 'სერიალები ქართულად',
    lead: `კატალოგში ${series.length} სერიალია. თითოეულ სერიალს აქვს საკუთარი გვერდი, ხოლო თითოეულ ეპიზოდს — ცალკე გვერდი სეზონისა და ეპიზოდის ნომრით.`,
    items: series.map(mediaHubItem),
    featured: series.filter(item => item.topPosition).sort((a, b) => (a.topPosition || 99) - (b.topPosition || 99)).map(mediaHubItem),
    featuredHeading: 'ტოპ 10 სერიალი',
  }));

  write(outDir, 'videos/index.html', hubPage({
    title: 'ვიდეოები ქართული გახმოვანებით — მოკლე ვიდეოები',
    description: 'მოკლე ვიდეოები ქართული გახმოვანებით: სამეცნიერო, საინფორმაციო და შემეცნებითი ვიდეოები ყურება ონლაინ, აღწერებით.',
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

  const snapshot = await homeSnapshot(projectDir, homeRows, Object.fromEntries(media.map(item=>[item.id,item.path])), outDir);
  const brandImage = await homeBrandImage(projectDir);
  const homeFile=path.join(outDir,'index.html');
  // The React shell ships its own head strings; the brand module owns them.
  const homeHead = {
    title: BRAND.defaultTitle,
    description: BRAND.defaultDescription,
  };
  let homeHtml=readFileSync(homeFile,'utf8').replace('<div id="root"></div>',()=>`<div id="root">${snapshot.html}</div><script type="application/json" id="docstream-catalog">${snapshot.bootstrap}</script><script src="/seo-paths.js"></script><noscript><style>.os-hero-inner{visibility:visible!important}.media-card img,.rank-art img,.genre-tile img{opacity:1}</style></noscript>`);
  homeHtml = homeHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(homeHead.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(homeHead.description)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(homeHead.title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(homeHead.description)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(homeHead.title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(homeHead.description)}$2`);
  if (brandImage) {
    const image = esc(brandImage);
    homeHtml = homeHtml
      .replace(/<meta property="og:image" content="[^"]*"/, `<meta property="og:image" content="${image}"`)
      .replace(/<meta property="og:image:secure_url" content="[^"]*"/, `<meta property="og:image:secure_url" content="${image}"`)
      .replace(/<meta name="twitter:image" content="[^"]*"/, `<meta name="twitter:image" content="${image}"`);
  }
  // The homepage earlier carried a WebPage node that pointed at an
  // Organization node it never defined. One graph fixes both.
  const homePageNode: Record<string, unknown> = {
    '@type': 'WebPage',
    '@id': `${SITE_URL}/#webpage`,
    url: `${SITE_URL}/`,
    name: BRAND.defaultTitle,
    description: BRAND.defaultDescription,
    inLanguage: BRAND.lang,
    isPartOf: { '@id': SITE_ID },
    about: { '@id': ORG_ID },
    mainEntity: { '@id': `${SITE_URL}/#georgian-dubbing` },
    ...(brandImage ? {
      primaryImageOfPage: {
        '@type': 'ImageObject',
        '@id': `${SITE_URL}/#primaryimage`,
        url: brandImage,
        contentUrl: brandImage,
        width: 1200,
        height: 630,
        caption: `${BRAND.name} — ${BRAND.nameKa}`,
      },
    } : {}),
  };
  // The React shell ships its own graph; this build owns the homepage graph.
  homeHtml = homeHtml.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g, '');
  homeHtml = homeHtml.replace('</head>', `  <script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [organizationNode(), websiteNode(), homePageNode, dubbingServiceNode()],
  })}</script>\n</head>`);
  const heroBackdrop = snapshot.hero?.backdropUrl;
  homeHtml = homeHtml.replace(/<link rel="preload" as="image"[^>]*>/g, '');
  if (heroBackdrop) {
    const mobile = snapshot.mobileBackdrops[heroBackdrop];
    const preload = (src: string, query = '') => `<link rel="preload" as="image" href="${esc(src)}" fetchpriority="high"${query ? ` media="${query}"` : ''}>`;
    const links = mobile
      ? preload(mobile, MOBILE_HERO_MEDIA) + preload(heroBackdrop, 'not all and ' + MOBILE_HERO_MEDIA)
      : preload(heroBackdrop);
    homeHtml = homeHtml.replace('</head>', links + '\n</head>');
  }
  writeFileSync(homeFile,homeHtml);

  if (publicationRevision) write(outDir, 'rebuild-version.json', JSON.stringify({ revision: publicationRevision }));
  const sitemap = sitemapXml(media, videos, articles);
  write(outDir, 'sitemap.xml', sitemap);
  if (process.env.VERCEL_ENV === 'production' && publicationRevision) {
    // Use the sitemap allowlist and semantic data, excluding view counters
    // and recommendation order that can change without an editorial update.
    const content = new Map<string, unknown>();
    const editorial = ({views, ...row}: Row) => row;
    for (const item of media) {
      content.set(item.path, editorial(item.row));
      for (const episode of item.episodes) content.set(episode.path, episode);
      for (const number of new Set(item.episodes.map(ep => ep.season))) {
        content.set(item.path + `season-${number}/`, item.episodes.filter(ep => ep.season === number));
      }
    }
    for (const item of videos) {
      const {views, ...data} = item;
      content.set(item.path, data);
    }
    for (const item of articles) content.set(item.path, item);
    const pages: Record<string, string> = {};
    for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const route = new URL(url).pathname;
      const file = path.join(outDir, route.endsWith('/') ? route.slice(1) + 'index.html' : route.slice(1));
      if (!existsSync(file)) continue;
      const html = readFileSync(file, 'utf8');
      const head = html.slice(0, html.indexOf('</head>'))
        .replace(/<link[^>]+(?:preload|stylesheet)[^>]*>/g, '')
        .replace(/<script[^>]+src=[^>]+><\/script>/g, '');
      const data = content.get(route);
      const stableBody = route === '/' ? [...content.keys()].sort() : data ?? html.slice(html.indexOf('</head>'));
      pages[route] = createHash('sha256').update(JSON.stringify([head, stableBody])).digest('hex');
    }
    write(outDir, 'indexnow-snapshot.json', JSON.stringify({generation: Date.now(), revision: publicationRevision, pages}));
  }
  write(outDir, 'video-sitemap.xml', videoSitemapXml(media, videos));
  write(outDir, 'image-sitemap.xml', imageSitemapXml(media, videos, articles));
  write(outDir, 'robots.txt', robotsTxt());
  write(outDir, 'llms.txt', llmsTxt(media, videos, articles));
  write(outDir, 'seo-paths.js', seoPathsJs(media, videos, articles));
  const legacy:any={movies:{},videos:{},articles:{}};
  for(const item of media)legacy.movies[item.id]={path:item.path,seasons:Object.fromEntries(Array.from(new Set(item.episodes.map(ep=>ep.season))).map(number=>[number,item.path+`season-${number}/`])),episodes:Object.fromEntries(item.episodes.map(ep=>[`${ep.season}:${ep.number}`,ep.path]))};
  for(const item of videos)legacy.videos[item.id]={path:item.path};
  for(const item of articles){legacy.articles[item.legacySlug||item.slug]={path:item.path};legacy.articles[item.slug]={path:item.path};}
  // Stable key order keeps this generated compatibility map diff-free between builds.
  const stable:any={};
  for(const section of ['movies','videos','articles']) stable[section]=Object.fromEntries(Object.entries(legacy[section]).sort(([a],[b])=>a.localeCompare(b)));
  writeFileSync(path.join(projectDir,'seo/legacy-routes.json'),JSON.stringify(stable));


  const nextLock = { ...lock };
  for (const item of media) nextLock[item.id] = item.slug;
  for (const video of videos) nextLock[video.id] = video.slug;
  for (const article of articles) nextLock[article.id] = article.slug;
  const added = writeSlugLock(projectDir, nextLock);

  const episodeCount = media.reduce((total, item) => total + item.episodes.filter(episode => episode.indexable).length, 0);
  console.log(`[seo] generated ${media.length} title pages, ${episodeCount} episode pages, ${videos.length} video pages, ${articles.length} article pages, sitemap.xml, video-sitemap.xml, robots.txt`);
  if (added > 0) console.log(`[seo] ${added} new URL slug(s) recorded in seo/slugs.json — commit it so future builds keep the same URLs`);
}
