#!/usr/bin/env node
/**
 * Playback and video SEO regression checks for the built pages.
 *
 * These read dist/ only. They guard the hooks that the player scripts need
 * (`#episode-play`, `#watch-shell`, `#episode-page-data`), the direct playback
 * URL (`?play=1`), and the video metadata that Google reads.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const root = path.resolve(here, '..', '..');
const failures = [];
const fail = message => failures.push(message);
let checks = 0;
const expect = (condition, message) => { checks += 1; if (!condition) fail(message); };

if (!existsSync(dist)) {
  console.error('dist/ is missing — run npm run build first');
  process.exit(1);
}

function pages(directory) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...pages(full));
    else if (entry.name === 'index.html') found.push(full);
  }
  return found;
}

const all = pages(dist);
const relative = file => path.relative(dist, file).split(path.sep).join('/');

/* ---------------------------------------------------- player scripts ---- */
const playerScript = readFileSync(path.join(dist, 'watch-player.js'), 'utf8');
expect(/createWatchPlayer|window\.player/.test(playerScript), 'watch-player.js does not expose the player factory');
const episodeScript = readFileSync(path.join(dist, 'episode-player-page.js'), 'utf8');
expect(/episode-play/.test(episodeScript), 'episode-player-page.js does not bind #episode-play');
expect(/get\('play'\)/.test(episodeScript), 'episode-player-page.js ignores the ?play=1 direct playback URL');
expect(/watch-shell/.test(episodeScript), 'episode-player-page.js does not use #watch-shell');

/* --------------------------------------------------------- episodes ---- */
const episodePages = all.filter(file => /^series\/[^/]+\/season-\d+\/episode-\d+\/index\.html$/.test(relative(file)));
expect(episodePages.length > 0, 'no generated episode pages');
for (const file of episodePages) {
  const label = relative(file);
  const html = readFileSync(file, 'utf8');
  const data = html.match(/<script type="application\/json" id="episode-page-data">([\s\S]*?)<\/script>/);
  expect(Boolean(data), `${label}: missing #episode-page-data (the player cannot start)`);
  let parsed = {};
  try { parsed = data ? JSON.parse(data[1]) : {}; } catch { fail(`${label}: #episode-page-data is not valid JSON`); }
  const withVideo = (parsed.episodes || []).filter(episode => episode.video_url);
  expect(parsed.episodes?.length > 0, `${label}: no episodes in the player data`);
  expect(/id="episode-play"/.test(html), `${label}: missing the play control #episode-play`);
  expect(/id="watch-shell"/.test(html), `${label}: missing the player container #watch-shell`);
  expect(/src="\/watch-player\.js"/.test(html) && /src="\/episode-player-page\.js"/.test(html), `${label}: player scripts are not linked`);
  if (!withVideo.length) {
    // No video yet: the page must say so and must not claim a video.
    expect(/id="episode-play"[^>]*disabled/.test(html), `${label}: an episode without video must disable the play control`);
    expect(!/"@type":"VideoObject"/.test(html), `${label}: VideoObject exists for an episode without video`);
  }
  // Only the page's own episode decides whether this page shows a player.
  const pagePath = `/${label.replace(/index\.html$/, '')}`;
  const own = (parsed.episodes || []).find(episode => episode.path === pagePath);
  if (own?.video_url) {
    expect(/^https:\/\/rumble\.com\/embed\//.test(own.video_url), `${label}: episode video_url is not a Rumble embed`);
    expect(!/(\.mp4|\.webm)(\?|$)/i.test(own.video_url), `${label}: episode video_url looks like a direct file (must stay an embed)`);
    expect(html.includes(own.video_url), `${label}: the playable embed is missing from the initial HTML`);
    expect(/<noscript><iframe[^>]+src="https:\/\//.test(html), `${label}: no <noscript> player fallback`);
  } else {
    expect(!/<noscript><iframe/.test(html), `${label}: the page shows a <noscript> player that its own episode does not have`);
  }
}

/* --------------------------------------------------------- watch pages ---- */
const videoPages = all.filter(file => /^video\/[^/]+\/index\.html$/.test(relative(file)));
expect(videoPages.length > 0, 'no generated video pages');
for (const file of videoPages) {
  const label = relative(file);
  const html = readFileSync(file, 'utf8');
  const iframe = html.match(/<iframe\b[^>]*\bsrc="(https:\/\/[^"]+)"/);
  expect(Boolean(iframe), `${label}: no player iframe in the initial HTML`);
  if (iframe) {
    expect(/rumble\.com\/embed\//.test(iframe[1]), `${label}: player iframe is not a Rumble embed`);
    expect(!/(\.mp4|\.webm)(\?|$)/i.test(iframe[1]), `${label}: player iframe points at a direct file`);
  }
  expect(/allowfullscreen/.test(html), `${label}: the player cannot go fullscreen (Smart TV needs it)`);
  expect(/id="video-page-data"/.test(html) || /share|გაზიარება/.test(html), `${label}: no share control on the watch page`);
}

/* ---------------------------------------------------------- metadata ---- */
const sitemap = existsSync(path.join(dist, 'video-sitemap.xml')) ? readFileSync(path.join(dist, 'video-sitemap.xml'), 'utf8') : '';
expect(Boolean(sitemap), 'video-sitemap.xml was not generated');
const entries = [...sitemap.matchAll(/<video:player_loc>([\s\S]*?)<\/video:player_loc>/g)].map(match => match[1].trim());
expect(entries.length > 0, 'video-sitemap.xml has no player_loc entries');
expect(!entries.some(entry => /\.(mp4|webm|m3u8)(\?|$)/i.test(entry)), 'video sitemap contains a direct file URL (fabricated player)');

let videoObjects = 0;
for (const file of all) {
  const html = readFileSync(file, 'utf8');
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(block[1]); } catch { continue; }
    const nodes = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
    for (const node of nodes) {
      if (node?.['@type'] !== 'VideoObject') continue;
      videoObjects += 1;
      const label = relative(file);
      expect(/^https:\/\/rumble\.com\/embed\//.test(node.embedUrl || ''), `${label}: VideoObject.embedUrl must be the provider embed`);
      expect(!node.contentUrl, `${label}: VideoObject.contentUrl must stay empty until a direct file is authorised`);
      const published = Date.parse(node.uploadDate);
      expect(!Number.isNaN(published), `${label}: VideoObject.uploadDate is not a date`);
      expect(published <= Date.now() + 36 * 3600 * 1000, `${label}: VideoObject.uploadDate is in the future`);
      expect(Array.isArray(node.thumbnailUrl) && node.thumbnailUrl.every(url => /^https:\/\//.test(url)), `${label}: VideoObject.thumbnailUrl must be absolute https`);
      expect(!node.thumbnailUrl?.some(url => /docstream\.live\/favicon|opengraph-default/.test(url)), `${label}: VideoObject uses a fallback image as its thumbnail`);
      if (node.duration) expect(/^PT(\d+H)?(\d+M)?(\d+S)?$/.test(node.duration) && node.duration !== 'PT', `${label}: VideoObject.duration is not an ISO 8601 duration`);
    }
  }
}
expect(videoObjects > 0, 'no VideoObject nodes were generated');

/* ------------------------------------------------- Rumble embed target ---- */
const cacheFile = path.join(here, 'rumble-metadata.json');
expect(existsSync(cacheFile), 'seo/rumble-metadata.json is missing (run node scripts/sync-rumble-metadata.mjs)');
if (existsSync(cacheFile)) {
  const cache = JSON.parse(readFileSync(cacheFile, 'utf8'));
  expect(Object.keys(cache.videos || {}).length > 0, 'provider metadata cache is empty');
}

console.log(`video SEO: ${checks} checks over ${episodePages.length} episode pages, ${videoPages.length} watch pages, ${videoObjects} VideoObject nodes`);
for (const message of failures) console.log(`FAIL  ${message}`);
console.log(failures.length ? `\n${failures.length} video SEO problem(s)` : '\nAll video SEO checks passed');
process.exit(failures.length ? 1 : 0);
