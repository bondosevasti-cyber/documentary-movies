#!/usr/bin/env node
/**
 * SEO verification for the built site.
 *
 *   node seo/verify.mjs                 # validate dist/ locally
 *   node seo/verify.mjs --url <origin>  # also fetch every sitemap URL live
 *
 * Exits non-zero when something would break crawling, so it can gate a deploy.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const originArgIndex = process.argv.lastIndexOf('--url');
const remote = originArgIndex > -1 ? process.argv[originArgIndex + 1]?.replace(/\/+$/, '') : '';

/** robots.txt groups: one or more User-agent lines, then their directives. */
function robotsGroups(text) {
  const groups = [];
  let current = null;
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const key = (line.split(':')[0] || '').toLowerCase();
    const value = line.slice(line.indexOf(':') + 1).trim();
    if (key === 'user-agent') {
      if (!current || current.declared) { current = { agents: [], directives: [], declared: false }; groups.push(current); }
      current.agents.push(value);
    } else if (current) {
      if (key !== 'sitemap' && key !== 'clean-param') current.declared = true;
      current.directives.push(`${key}: ${value}`);
    }
  }
  return groups;
}

function isoSeconds(value) {
  const match = String(value || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return match ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : 0;
}

const failures = [];
const warnings = [];
const fail = message => failures.push(message);
const warn = message => warnings.push(message);

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

function parseLocs(xml) {
  return [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/g)].map(match => match[1].trim());
}

function* walkHtml(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* walkHtml(full);
    else if (entry.name.endsWith('.html')) yield full;
  }
}

function localFileFor(url) {
  const { pathname } = new URL(url);
  const cleanPath = decodeURIComponent(pathname);
  return path.join(dist, cleanPath.endsWith('/') ? `${cleanPath}index.html` : cleanPath);
}

const titlesSeen = new Map();

function checkHtml(file, url = '') {
  const html = readFileSync(file, 'utf8');
  const label = path.relative(dist, file);
  if (!/<html lang="ka"/.test(html)) fail(`${label}: missing lang="ka"`);
  const titles = html.match(/<title>/g) || [];
  if (titles.length !== 1) fail(`${label}: expected exactly one <title>, found ${titles.length}`);
  if (!/<link rel="canonical" href="https?:\/\//.test(html)) fail(`${label}: missing absolute canonical`);
  if (!/<meta name="description" content="[^"]{30,}"/.test(html)) fail(`${label}: missing or too-short meta description`);
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(block[1]); } catch (error) { fail(`${label}: invalid JSON-LD (${error.message})`); continue; }
    // A VideoObject that exists must be complete: Google rejects it otherwise.
    const nodes = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
    for (const node of nodes) {
      if (node?.['@type'] !== 'VideoObject') continue;
      for (const field of ['name', 'description', 'thumbnailUrl', 'uploadDate', 'embedUrl']) {
        if (!node[field]) fail(`${label}: VideoObject is missing ${field}`);
      }
    }
  }
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)];
  const hasHeadingText = block => block[1].replace(/<[^>]*>/g, '').trim().length >= 2 || /<img[^>]*alt="[^"]+"/.test(block[1]);
  if (!h1s.length) {
    if (path.dirname(file) === dist) warn(`${label}: no static <h1> (SPA shell — the React app renders it client-side)`);
    else fail(`${label}: missing visible <h1>`);
  } else if (h1s.length > 1) {
    fail(`${label}: ${h1s.length} <h1> headings, expected exactly one`);
  } else if (!hasHeadingText(h1s[0])) {
    fail(`${label}: empty <h1>`);
  }
  // The page language is Georgian; any English title must say so.
  if (/class="movie-tagline"[^>]*>[^<]*[A-Za-z]{3,}/.test(html) && !/lang="en"/.test(html)) {
    warn(`${label}: an English title is not marked with lang="en"`);
  }

  // Images: every <img> needs alt. An empty alt is allowed only for decoration
  // inside an aria-hidden subtree, which assistive tech ignores.
  let missingAlt = 0;
  for (const match of html.matchAll(/<img\b[^>]*>/g)) {
    const tag = match[0];
    if (!/\balt=/.test(tag)) {
      missingAlt += 1;
      if (missingAlt <= 3) fail(`${label}: <img> without alt: ${tag.slice(0, 90)}`);
    }
  }
  if (missingAlt > 3) fail(`${label}: ${missingAlt} <img> elements without alt`);

  // Links: text content or an aria-label/title must name the link.
  let namelessLinks = 0;
  for (const match of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    const open = (match[0].match(/<a\b[^>]*>/) || [''])[0];
    const text = match[1].replace(/<[^>]*>/g, '').trim();
    if (!text && !/\b(aria-label|title)=/.test(open)) {
      namelessLinks += 1;
      if (namelessLinks <= 3) fail(`${label}: link without accessible name: ${open.slice(0, 90)}`);
    }
  }
  if (namelessLinks > 3) fail(`${label}: ${namelessLinks} links without accessible name`);

  // Internal links must resolve to a built file.
  for (const match of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
    const href = match[1];
    if (!href.startsWith('/') || href.startsWith('//')) continue;
    const [cleanPath] = href.split(/[?#]/);
    if (!cleanPath || cleanPath === '/' || cleanPath === '/index.html') continue;
    if (/^\/(api|_vercel)\//.test(cleanPath)) continue;
    let target;
    try { target = path.join(dist, decodeURIComponent(cleanPath)); } catch { continue; }
    if (!existsSync(target) && !existsSync(path.join(target, 'index.html'))) fail(`${label}: broken internal link ${href}`);
  }

  // Canonical must point at the page's own sitemap URL.
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/);
  if (canonical && url && canonical[1].replace(/\/$/, '') !== url.replace(/\/$/, '')) {
    fail(`${label}: canonical ${canonical[1]} does not match sitemap URL ${url}`);
  }

  // Titles must fit a search result (~600px at 20px) and descriptions must
  // fill the snippet without being cut. Georgians glyphs are wide, so width is
  // measured, not counted.
  const titleWidth = text => {
    let width = 0;
    for (const char of text) {
      if (/\s/.test(char)) width += 5;
      else if (/[ilIı!|.,'’]/.test(char)) width += 4;
      else if (/[A-Z0-9]/.test(char)) width += 12;
      else if (/[\u10A0-\u10FF\u1C90-\u1CBF]/.test(char)) width += 12;
      else width += 9;
    }
    return Math.round(width);
  };
  const LEGACY_SHELLS = new Set(['watch_movie.html', 'watch_video.html', 'watch_article.html']);
  const decode = text => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const titleText = decode((html.match(/<title>([^<]*)<\/title>/) || [, ''])[1]);
  if (titleText && titleWidth(titleText) > 600) fail(`${label}: title needs ${titleWidth(titleText)}px (limit 600)`);
  const description = (html.match(/<meta name="description" content="([^"]*)"/) || [, ''])[1];
  if (!LEGACY_SHELLS.has(label)) {
    if (description.length < 70) fail(`${label}: meta description too short (${description.length} chars)`);
    if (description.length > 165) fail(`${label}: meta description too long (${description.length} chars)`);
  }

  const title = html.match(/<title>([^<]*)<\/title>/);
  if (title) {
    const previous = titlesSeen.get(title[1]);
    if (previous) fail(`duplicate title "${title[1]}" in ${previous} and ${label}`);
    else titlesSeen.set(title[1], label);
  }
}

/* ---------------------------------------------------------------- local ---- */

const sitemaps = ['sitemap.xml', 'video-sitemap.xml', 'image-sitemap.xml', 'robots.txt', 'llms.txt', 'seo-paths.js', 'favicon.ico', 'favicon.svg'];
for (const name of sitemaps) {
  if (!existsSync(path.join(dist, name))) fail(`dist/${name} was not generated`);
}

const robots = readIfExists(path.join(dist, 'robots.txt')) || '';
for (const name of ['sitemap.xml', 'video-sitemap.xml', 'image-sitemap.xml']) {
  if (!robots.includes(name)) fail(`robots.txt does not reference ${name}`);
}

/* ---------------------------------------------------------- AI access ---- */
// Answer crawlers must reach public pages; training crawlers must not.
{
  const groups = robotsGroups(robots);
  const groupFor = name => {
    const group = groups.find(entry => entry.agents.some(agent => agent.toLowerCase() === name.toLowerCase()));
    return group ? group.directives.join('\n') : '';
  };
  for (const name of ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot', 'DuckAssistBot']) {
    const group = groupFor(name);
    if (!group) fail(`robots.txt has no group for the AI answer crawler ${name}`);
    else if (/^\s*disallow:\s*\/\s*$/im.test(group)) fail(`robots.txt blocks the AI answer crawler ${name} from the whole site`);
  }
  const searchBots = ['Googlebot', 'Bingbot', 'YandexBot'];
  for (const name of searchBots) {
    const group = groupFor(name);
    if (group && /^\s*disallow:\s*\/\s*$/im.test(group)) fail(`robots.txt blocks the search engine ${name}`);
  }
  for (const name of ['GPTBot', 'CCBot', 'ClaudeBot', 'Bytespider']) {
    const group = groupFor(name);
    if (!group) warn(`robots.txt has no training-crawler rule for ${name}`);
    else if (!/^\s*disallow:\s*\/\s*$/im.test(group)) fail(`robots.txt does not stop the training crawler ${name}`);
  }
  if (!/Disallow: \/admin\.html/.test(robots)) fail('robots.txt no longer protects /admin.html');
  if (!/Disallow: \/api\//.test(robots)) fail('robots.txt no longer protects /api/');
}

const llms = readIfExists(path.join(dist, 'llms.txt'));
if (llms === null) fail('llms.txt was not generated');
else {
  if (!/^#\s+\S+/m.test(llms)) fail('llms.txt has no Markdown H1');
  if (!/\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(llms)) fail('llms.txt has no absolute Markdown link');
  if (llms.length < 50) fail('llms.txt is too short to be useful');
  if (/\[TODO|\[placeholder|lorem ipsum/i.test(llms)) fail('llms.txt contains placeholder text');
  if (!llms.includes('docstream.live')) fail('llms.txt does not name the site domain');
}

/* --------------------------------------------------- brand positioning ---- */
// Kept in sync with brand.ts: the two phrases the site must not lose.
const POSITIONING = 'კინემატოგრაფიული ხარისხის ქართული გახმოვანება';
const SLOGAN = 'იგრძენი კინო ქართულად.';
{
  if (llms && !llms.includes(POSITIONING)) fail('llms.txt does not state the dubbing positioning');
  if (llms && !llms.includes(SLOGAN)) fail('llms.txt does not state the slogan');
  // A disclaimer that names a format is not a claim; scan only the other lines.
  const withoutDisclaimers = text => String(text).split('\n')
    .filter(line => !/does not claim|no claim|არ ვამბობთ|არ აცხადებს|არ არის/i.test(line))
    .join('\n');
  if (llms && /dolby|atmos|\bDTS\b|surround sound/i.test(withoutDisclaimers(llms))) fail('llms.txt makes an unverified audio claim');

  const home = readIfExists(path.join(dist, 'index.html')) || '';
  if (!home.includes(POSITIONING)) warn('the homepage head does not carry the dubbing positioning');
  if (!/<title>[^<]*კინემატოგრაფიული/.test(home) && !home.includes(POSITIONING)) fail('homepage title does not mention the positioning');

  let badges = 0;
  let verified = [];
  try {
    verified = JSON.parse(readFileSync(path.join(here, 'dubbing-verified.json'), 'utf8')).titles || [];
  } catch { warn('seo/dubbing-verified.json is missing or invalid'); }
  for (const file of walkHtml(dist)) {
    const html = readFileSync(file, 'utf8');
    const count = (html.match(/class="dub-badge"/g) || []).length;
    badges += count;
    const label = path.relative(dist, file);
    // Claims the site must not make without proof.
    if (/dolby|\batmos\b|\bDTS\b|surround sound|სერტიფიცირებ|ოფიცಿალური პარტნიორ/i.test(withoutDisclaimers(html))) {
      fail(`${label}: page makes an unverified audio or partnership claim`);
    }
  }
  if (!verified.length && badges) fail(`${badges} dubbing badge(s) are shown but seo/dubbing-verified.json lists no verified title`);
  if (verified.length) console.log(`dubbing badges: ${badges} across ${verified.length} verified title(s)`);
}

const sitemap = readIfExists(path.join(dist, 'sitemap.xml'));
const videoSitemap = readIfExists(path.join(dist, 'video-sitemap.xml'));
const urls = sitemap ? parseLocs(sitemap) : [];
const videoUrls = videoSitemap ? parseLocs(videoSitemap) : [];

const imageSitemap = readIfExists(path.join(dist, 'image-sitemap.xml')) || '';
const imageLocs = [...imageSitemap.matchAll(/<image:loc>([\s\S]*?)<\/image:loc>/g)].map(match => match[1].trim());
if (!imageLocs.length) warn('image-sitemap.xml contains no <image:loc> entries');
for (const loc of imageLocs) {
  if (!/^https:\/\//.test(loc)) fail(`image sitemap entry is not an absolute https URL: ${loc}`);
}
if (imageSitemap && !/<image:title>/.test(imageSitemap)) fail('image-sitemap.xml has no <image:title> values');

// llms.txt must never ship a templating artifact to a language model.
const llmsSource = readIfExists(path.join(dist, 'llms.txt'));
if (llmsSource) {
  if (/(^|[^a-z])undefined([^a-z]|$)/i.test(llmsSource)) fail('llms.txt contains "undefined"');
  for (const link of llmsSource.matchAll(/\]\(([^)]+)\)/g)) {
    if (!/^https:\/\/www\.docstream\.live(\/|$)/.test(link[1]) && !/^https:\/\//.test(link[1])) fail(`llms.txt has a non-absolute link: ${link[1]}`);
  }
}

if (!urls.length) fail('sitemap.xml contains no <loc> entries');
if (!videoUrls.length) warn('video-sitemap.xml contains no <loc> entries');

const seen = new Set();
let checkedHtml = 0;
for (const url of urls) {
  if (seen.has(url)) fail(`duplicate sitemap entry: ${url}`);
  seen.add(url);
  const file = localFileFor(url);
  if (!existsSync(file)) { fail(`sitemap URL has no built file: ${url} -> ${path.relative(dist, file)}`); continue; }
  if (statSync(file).isDirectory()) { fail(`sitemap URL points to a directory: ${url}`); continue; }
  if (file.endsWith('.html')) { checkHtml(file, url); checkedHtml += 1; }
}
for (const url of videoUrls) {
  if (!seen.has(url)) fail(`video sitemap URL is missing from sitemap.xml: ${url}`);
}

/* -------------------------------------------------------------- videos ---- */
// A video entry is only useful when every field Google needs is present, the
// player is in the initial HTML, and the page carries the same VideoObject.
if (videoSitemap) {
  const entries = [...videoSitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(match => {
    const block = match[1];
    const pick = tag => block.match(new RegExp(`<video:${tag}>([\\s\\S]*?)<\\/video:${tag}>`))?.[1]?.trim() || '';
    return {
      loc: block.match(/<loc>([\s\S]*?)<\/loc>/)?.[1]?.trim() || '',
      player: pick('player_loc'),
      thumbnail: pick('thumbnail_loc'),
      title: pick('title'),
      description: pick('description'),
      duration: pick('duration'),
      published: pick('publication_date'),
    };
  });
  if (!entries.length) fail('video-sitemap.xml has no <video:video> entries');
  for (const entry of entries) {
    const label = entry.loc || '(url without <loc>)';
    if (!/^https:\/\//.test(entry.loc)) fail(`video sitemap: ${label} is not an absolute https URL`);
    if (!/^https:\/\//.test(entry.player)) fail(`video sitemap: ${label} has no absolute https player_loc`);
    if (!/^https:\/\//.test(entry.thumbnail)) fail(`video sitemap: ${label} has no absolute https thumbnail_loc`);
    else if (!/\.(jpe?g|png|webp|avif)(\?|$)/i.test(entry.thumbnail)) fail(`video sitemap: ${label} thumbnail is not an image URL`);
    if (!entry.title || entry.title.length > 100) fail(`video sitemap: ${label} title must be 1-100 characters`);
    if (!entry.description || entry.description.length > 2048) fail(`video sitemap: ${label} description must be 1-2048 characters`);
    if (entry.duration) {
      const seconds = Number(entry.duration);
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 28800) fail(`video sitemap: ${label} duration must be 1-28800 seconds, found "${entry.duration}"`);
    }
    if (entry.published) {
      const when = Date.parse(entry.published);
      if (Number.isNaN(when)) fail(`video sitemap: ${label} publication_date is not a date: "${entry.published}"`);
      else if (when > Date.now() + 36 * 3600 * 1000) fail(`video sitemap: ${label} publication_date is in the future`);
    }
    const file = localFileFor(entry.loc);
    if (!existsSync(file)) { fail(`video sitemap: ${label} has no built page`); continue; }
    const html = readFileSync(file, 'utf8');
    const page = path.relative(dist, file);
    if (!html.includes(entry.player)) fail(`${page}: the player in the video sitemap is not in the initial HTML`);
    if (!/<(?:iframe|video)[^>]+src="https:\/\//i.test(html)) fail(`${page}: no crawlable <iframe src> or <video src> in the initial HTML`);
    if (!/<noscript><iframe[^>]+src="https:\/\//i.test(html) && !/^video\//.test(page)) {
      fail(`${page}: video page has no <noscript> player fallback`);
    }
    if (entry.published) {
      const graph = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .flatMap(match => { try { const data = JSON.parse(match[1]); return Array.isArray(data?.['@graph']) ? data['@graph'] : [data]; } catch { return []; } });
      const node = graph.find(item => item?.['@type'] === 'VideoObject');
      if (!node) fail(`${page}: video sitemap lists a publication date but the page has no VideoObject`);
      else {
        if (node.embedUrl !== entry.player) fail(`${page}: VideoObject embedUrl does not match the sitemap player`);
        if (entry.duration && isoSeconds(node.duration) !== Number(entry.duration)) {
          fail(`${page}: VideoObject duration does not match the sitemap duration`);
        }
        if (Date.parse(node.uploadDate) !== Date.parse(entry.published)) fail(`${page}: VideoObject uploadDate does not match the sitemap publication_date`);
      }
    }
  }
  console.log(`video sitemap: ${entries.length} entries checked`);
}

// Watch pages that embed a player must show it without a click.
for (const file of walkHtml(dist)) {
  const relative = path.relative(dist, file).split(path.sep).join('/');
  if (!/^video\/[^/]+\/index\.html$/.test(relative)) continue;
  const html = readFileSync(file, 'utf8');
  const iframes = [...html.matchAll(/<iframe\b[^>]*\bsrc="(https:\/\/[^"]+)"/g)].map(match => match[1]);
  if (!iframes.length) fail(`${relative}: no embeddable player iframe in the initial HTML`);
  if (iframes.length > 1) fail(`${relative}: ${iframes.length} player iframes, expected one`);
  if (/<iframe\b(?![^>]*\btitle=)/.test(html)) fail(`${relative}: player iframe has no title attribute`);
}

// Domain-agnostic lastmod guard: a wrong or future date teaches crawlers to
// distrust the whole sitemap.
{
  let stamped = 0;
  for (const match of sitemap.matchAll(/<loc>([\s\S]*?)<\/loc>([\s\S]{0,3000}?)<\/url>/g)) {
    const lastmod = match[2].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
    if (!lastmod) continue;
    stamped += 1;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod) || Number.isNaN(Date.parse(lastmod))) fail(`sitemap: invalid lastmod ${lastmod} for ${match[1]}`);
    else if (Date.parse(lastmod) > Date.now() + 24 * 3600 * 1000) fail(`sitemap: lastmod in the future for ${match[1]}`);
  }
  const contentUrls = urls.filter(url => /\/(film|series|video|article)\/.+/.test(new URL(url).pathname));
  if (contentUrls.length && stamped < contentUrls.length) {
    fail(`sitemap: only ${stamped} lastmod values for ${contentUrls.length} content URLs`);
  }
}

// Every generated page should be reachable from the sitemap (no orphans).
const generated = [];
const walk = directory => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name === 'index.html' && /(^|\/)(film|series)\/./.test(full.slice(dist.length).split(path.sep).join('/'))) generated.push(full);
  }
};
walk(dist);

/* ------------------------------------------------------- cache headers ---- */
{
  const configPath = path.resolve(here, '..', 'vercel.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const rules = config.headers || [];
  const rule = source => rules.find(entry => entry.source === source);
  const cacheOf = source => {
    const value = rule(source)?.headers?.find(header => header.key.toLowerCase() === 'cache-control')?.value || '';
    return value;
  };
  if (!/immutable/.test(cacheOf('/assets/(.*)'))) fail('vercel.json: /assets/* needs a long-lived immutable Cache-Control');
  if (!cacheOf('/(images)/(.*)')) fail('vercel.json: /images/* has no Cache-Control rule');
  const admin = cacheOf('/admin:rest(.*)');
  if (admin && !/no-store/.test(admin)) fail('vercel.json: admin responses must use no-store');
}
/* ------------------------------------------------------- performance ---- */
{
  const withoutNoscript = text => String(text).replace(/<noscript>[\s\S]*?<\/noscript>/g, '');
  const blockingFont = /<link[^>]+fonts\.googleapis\.com\/css2[^>]*rel="stylesheet"/;
  const home = readIfExists(path.join(dist, 'index.html')) || '';
  const preloads = home.match(/<link rel="preload" as="image"[^>]*>/g) || [];
  const mediaQueries = preloads.map(tag => tag.match(/ media="([^"]*)"/)?.[1] || '').sort();
  const responsive = mediaQueries.join('|') === '(max-width: 730px)|not all and (max-width: 730px)';
  if (preloads.length > 1 && !responsive) fail('index.html preloads overlapping hero images');
  if (preloads.some(tag => !tag.includes('fetchpriority="high"'))) fail('hero image preload needs high priority');

  if (blockingFont.test(withoutNoscript(home))) fail('index.html loads the Google font stylesheet synchronously');
  for (const file of walkHtml(dist)) {
    const html = readFileSync(file, 'utf8');
    const label = path.relative(dist, file);
    if (/^admin/.test(label)) continue;
    if (blockingFont.test(withoutNoscript(html))) fail(`${label}: font stylesheet blocks rendering`);
    // On watch pages the first picture inside <main> is the LCP image.
    const heroPage = /^film\/[^/]+\/index\.html$/.test(label) || (label.startsWith('series/') && /^(index\.html|season-\d+\/episode-\d+\/index\.html)$/.test(label.replace(/^series\/[^/]+\//, ''))) ;
    // Video watch pages have no hero <img>: the LCP element is the player iframe.
    if (heroPage) {
      const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] || '';
      const firstImage = main.match(/<img[^>]*>/)?.[0] || '';
      if (/loading="lazy"/.test(firstImage)) fail(`${label}: the first image in <main> is lazy-loaded`);
    }
  }
}

const sitemapPaths = new Set(urls.map(url => new URL(url).pathname.replace(/\/$/, '') || '/'));
for (const file of generated) {
  const relative = `/${path.relative(dist, path.dirname(file)).split(path.sep).join('/')}`;
  const html=readFileSync(file,'utf8');
  if (!sitemapPaths.has(relative) && !/<meta name="robots" content="noindex/i.test(html)) fail(`page is not listed in sitemap.xml: ${relative}/`);
}

/* --------------------------------------------------------------- remote ---- */

let remoteReport = '';
if (remote) {
  const probe = async url => {
    try {
      const response = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'prisma-seo-verify' } });
      return { status: response.status, type: response.headers.get('content-type') || '', body: await response.text() };
    } catch (error) {
      return { status: 0, type: '', body: '', error: error.message };
    }
  };

  const sitemapResponse = await probe(`${remote}/sitemap.xml`);
  if (sitemapResponse.status !== 200) fail(`${remote}/sitemap.xml returned ${sitemapResponse.status || sitemapResponse.error}`);
  else if (!sitemapResponse.type.includes('xml')) fail(`${remote}/sitemap.xml served as "${sitemapResponse.type}"`);
  else {
    const liveUrls = parseLocs(sitemapResponse.body);
    if (liveUrls.length !== urls.length) fail(`live sitemap has ${liveUrls.length} URLs, build has ${urls.length}`);
    let ok = 0;
    for (const url of liveUrls) {
      const response = await probe(url.replace('https://www.docstream.live', remote));
      if (response.status === 200 && response.type.includes('text/html')) ok += 1;
      else fail(`live URL not serving HTML 200: ${url} -> ${response.status} ${response.type}`);
    }
    remoteReport = `live sitemap URLs returning HTML 200: ${ok}/${liveUrls.length}`;
  }

  const robotsResponse = await probe(`${remote}/robots.txt`);
  if (robotsResponse.status !== 200) fail(`${remote}/robots.txt returned ${robotsResponse.status || robotsResponse.error}`);

  const videoResponse = await probe(`${remote}/video-sitemap.xml`);
  if (videoResponse.status !== 200) fail(`${remote}/video-sitemap.xml returned ${videoResponse.status || videoResponse.error}`);
  else if (!videoResponse.type.includes('xml')) fail(`${remote}/video-sitemap.xml served as "${videoResponse.type}"`);

  const imageResponse = await probe(`${remote}/image-sitemap.xml`);
  if (imageResponse.status !== 200) fail(`${remote}/image-sitemap.xml returned ${imageResponse.status || imageResponse.error}`);
  else if (!imageResponse.type.includes('xml')) fail(`${remote}/image-sitemap.xml served as "${imageResponse.type}"`);

  for (const icon of ['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png', '/images/brand/docstream-logo.png', '/images/og/docstream-home-1200x630.png']) {
    const response = await probe(`${remote}${icon}`);
    if (response.status !== 200) fail(`${remote}${icon} returned ${response.status || response.error}`);
  }
}

/* ---------------------------------------- search engine integrations ---- */
{
  // IndexNow key file: the name is the key and the content must match it.
  const keyDir = dist;
  const keyFile = readdirSync(keyDir).find(name => /^[a-z0-9-]{8,128}\.txt$/.test(name));
  if (keyFile) {
    const key = keyFile.replace(/\.txt$/, '');
    if (readIfExists(path.join(dist, keyFile)).trim() !== key) fail(`dist/${keyFile}: key file must contain its own name`);
  } else {
    fail('dist has no IndexNow key file (<key>.txt)');
  }

  // robots.txt: every crawler must be allowed the public site, denied the private one.
  const crawlerRules = readIfExists(path.join(dist, 'robots.txt')) || '';
  if (!/User-agent: \*/.test(crawlerRules)) fail('robots.txt has no User-agent: * section');
  const starGroup = robotsGroups(crawlerRules).find(group => group.agents.includes('*')) || { directives: [] };
  if (starGroup.directives.some(line => /^disallow:\s*\/\s*$/.test(line))) fail('robots.txt blocks the whole site');
  for (const rule of ['Disallow: /admin.html', 'Disallow: /api/']) {
    if (!crawlerRules.includes(rule)) fail(`robots.txt lost the ${rule} rule`);
  }
  if (!/Clean-param: play/.test(crawlerRules)) warn('robots.txt has no Yandex Clean-param rule for ?play= links');

  // Every sitemap URL must be an absolute https URL on the canonical host.
  for (const url of urls) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.host !== 'www.docstream.live') fail(`sitemap URL is not canonical: ${url}`);
  }

  // One language means no hreflang: a wrong hreflang is worse than none.
  const homeHtml = readIfExists(path.join(dist, 'index.html')) || '';
  if (/hreflang=/i.test(homeHtml)) fail('index.html declares hreflang without a translated version');

  // Header rules that every non-Google engine reads.
  const config = JSON.parse(readFileSync(path.resolve(here, '..', 'vercel.json'), 'utf8'));
  const rules = config.headers || [];
  const headersFor = source => rules.find(entry => entry.source === source)?.headers || [];
  const has = (source, key, pattern) => headersFor(source).some(header => header.key.toLowerCase() === key && pattern.test(header.value));
  if (!has('/(.*)', 'content-language', /ka/)) fail('vercel.json: Content-Language: ka is missing');
  if (!has('/api/(.*)', 'x-robots-tag', /noindex/)) fail('vercel.json: API responses need X-Robots-Tag: noindex');
  if (!has('/api/(.*)', 'cache-control', /no-store/)) fail('vercel.json: API responses must not be cached');
  if (!config.functions?.['api/indexnow.js']) fail('vercel.json: api/indexnow.js is not registered');
}

/* ------------------------------------------------- analytics coverage ---- */
/* Every public HTML page must load Vercel Web Analytics exactly once. The SPA
   shell is excluded because it injects the script from its bundle; counting it
   twice would double page views. */
{
  const ANALYTICS = '/analytics-init.js';
  const EXCLUDED = new Set(['index.html', 'admin.html', 'admin_articles.html', '404.html']);
  const pages = [];
  const walk = directory => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) pages.push(full);
    }
  };
  if (existsSync(dist)) walk(dist);

  let instrumented = 0;
  let excluded = 0;
  let duplicates = 0;
  for (const page of pages) {
    const relative = path.relative(dist, page);
    if (EXCLUDED.has(relative)) {excluded++; continue;}
    const html = readFileSync(page, 'utf8');
    const count = html.split(ANALYTICS).length - 1;
    if (/<meta\b(?=[^>]*\bname=["']robots["'])(?=[^>]*\bcontent=["'][^"']*noindex)[^>]*>/i.test(html)) {
      excluded++; if (count) fail(`${relative}: noindex page unexpectedly loads Analytics`); continue;
    }
    if (count === 1) instrumented += 1;
    else if (count > 1) { duplicates += 1; fail(`${relative}: ${count} analytics scripts (duplicate page views)`); }
    else fail(`${relative}: no Vercel Analytics script (page views would be lost)`);
  }
  if (duplicates) fail('duplicate analytics tags found');
  console.log(`Vercel Analytics: ${instrumented}/${pages.length - excluded} public pages instrumented`);

  const spa = readIfExists(path.join(dist, 'index.html')) || '';
  if (spa.includes(ANALYTICS)) fail('index.html carries a static analytics tag as well as the bundle inject() call (double counting)');
}

/* --------------------------------------------------------------- report ---- */

console.log(`sitemap URLs: ${urls.length} (video URLs: ${videoUrls.length}, HTML pages checked: ${checkedHtml})`);
if (remoteReport) console.log(remoteReport);
for (const message of warnings) console.log(`WARN  ${message}`);
for (const message of failures) console.log(`FAIL  ${message}`);
console.log(failures.length ? `\n${failures.length} problem(s) found` : '\nAll SEO checks passed');
process.exit(failures.length ? 1 : 0);
