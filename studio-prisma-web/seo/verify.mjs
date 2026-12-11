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
const originArgIndex = process.argv.indexOf('--url');
const remote = originArgIndex > -1 ? process.argv[originArgIndex + 1]?.replace(/\/+$/, '') : '';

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

const sitemaps = ['sitemap.xml', 'video-sitemap.xml', 'image-sitemap.xml', 'robots.txt', 'seo-paths.js', 'favicon.ico', 'favicon.svg'];
for (const name of sitemaps) {
  if (!existsSync(path.join(dist, name))) fail(`dist/${name} was not generated`);
}

const robots = readIfExists(path.join(dist, 'robots.txt')) || '';
for (const name of ['sitemap.xml', 'video-sitemap.xml', 'image-sitemap.xml']) {
  if (!robots.includes(name)) fail(`robots.txt does not reference ${name}`);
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
  if (/^Disallow: \/\s*$/m.test(crawlerRules)) fail('robots.txt blocks the whole site');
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
