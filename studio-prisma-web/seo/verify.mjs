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

function checkHtml(file) {
  const html = readFileSync(file, 'utf8');
  const label = path.relative(dist, file);
  if (!/<html lang="ka"/.test(html)) fail(`${label}: missing lang="ka"`);
  const titles = html.match(/<title>/g) || [];
  if (titles.length !== 1) fail(`${label}: expected exactly one <title>, found ${titles.length}`);
  if (!/<link rel="canonical" href="https?:\/\//.test(html)) fail(`${label}: missing absolute canonical`);
  if (!/<meta name="description" content="[^"]{30,}"/.test(html)) fail(`${label}: missing or too-short meta description`);
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(block[1]); } catch (error) { fail(`${label}: invalid JSON-LD (${error.message})`); }
  }
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  if (!h1 || h1[1].replace(/<[^>]*>/g, '').trim().length < 2) {
    if (path.dirname(file) === dist) warn(`${label}: no static <h1> (SPA shell — the React app renders it client-side)`);
    else fail(`${label}: missing visible <h1>`);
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
  if (file.endsWith('.html')) { checkHtml(file); checkedHtml += 1; }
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
