#!/usr/bin/env node
/**
 * Reports the heaviest public images and why they are heavy.
 *
 * Read-only: it lists Supabase Storage files used by the catalogue and prints
 * their transfer size. Nothing is uploaded, resized or deleted.
 *
 *   node scripts/report-heavy-images.mjs            # files above 200 KiB
 *   node scripts/report-heavy-images.mjs 500        # threshold in KiB
 *
 * The Supabase image transform endpoint needs a paid add-on on this project
 * (it answers HTTP 403), and the site must not re-upload artwork without the
 * owner's approval. This report is the list an editor can act on.
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configFile = path.join(root, 'supabase-config.js');
const thresholdKb = Number(process.argv[2]) > 0 ? Number(process.argv[2]) : 200;

if (!existsSync(configFile)) {
  console.error('supabase-config.js not found at the repository root');
  process.exit(1);
}
const config = readFileSync(configFile, 'utf8');
const supabaseUrl = config.match(/SUPABASE_URL\s*=\s*'([^']+)'/)?.[1];
const supabaseKey = config.match(/SUPABASE_KEY\s*=\s*'([^']+)'/)?.[1];
const headers = { apikey: supabaseKey, authorization: `Bearer ${supabaseKey}` };

async function rows(table, select) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?select=${select}`, { headers });
  if (!response.ok) throw new Error(`${table}: HTTP ${response.status}`);
  return response.json();
}

const [movies, videos, articles] = await Promise.all([
  rows('movies', 'title,poster_url,cover_url,card_url,title_image_url,social_image_url'),
  rows('short_videos', 'title,photo_url,cover_url,title_image_url,social_image_url'),
  rows('articles', '*'),
]);

const usage = new Map();
const add = (url, where) => {
  const clean = String(url || '').trim();
  if (!/^https:\/\//.test(clean)) return;
  if (!usage.has(clean)) usage.set(clean, []);
  usage.get(clean).push(where);
};
for (const movie of movies) {
  for (const field of ['poster_url', 'cover_url', 'card_url', 'title_image_url', 'social_image_url']) {
    add(movie[field], `movie: ${movie.title} (${field})`);
  }
}
for (const video of videos) {
  for (const field of ['photo_url', 'cover_url', 'title_image_url', 'social_image_url']) {
    add(video[field], `video: ${video.title} (${field})`);
  }
}
for (const article of articles) {
  // Article artwork lives in whichever of these fields the row uses.
  for (const field of ['image_url', 'cover_url', 'photo_url', 'social_image_url']) {
    if (article[field]) add(article[field], `article: ${article.title || article.slug} (${field})`);
  }
}

const sizes = [];
const urls = [...usage.keys()];
for (let index = 0; index < urls.length; index += 8) {
  const batch = urls.slice(index, index + 8);
  const answers = await Promise.all(batch.map(async url => {
    try {
      const response = await fetch(url, { method: 'HEAD' });
      const bytes = Number(response.headers.get('content-length') || 0);
      const type = response.headers.get('content-type') || '';
      return { url, bytes, type, status: response.status };
    } catch (error) {
      return { url, bytes: 0, type: '', status: `error: ${error.message}` };
    }
  }));
  sizes.push(...answers);
}

const heavy = sizes
  .filter(entry => entry.bytes >= thresholdKb * 1024)
  .sort((a, b) => b.bytes - a.bytes);

const totalKb = sizes.reduce((sum, entry) => sum + entry.bytes, 0) / 1024;
console.log(`${urls.length} images, ${Math.round(totalKb)} KiB total; ${heavy.length} at or above ${thresholdKb} KiB:\n`);
for (const entry of heavy.slice(0, 40)) {
  const name = entry.url.split('/').pop();
  console.log(`${String(Math.round(entry.bytes / 1024)).padStart(5)} KiB  ${entry.type.padEnd(11)} ${name}`);
  console.log(`           ${usage.get(entry.url)?.slice(0, 2).join(' | ') || ''}`);
  console.log(`           ${entry.url}`);
}
if (!heavy.length) console.log('No image is above the threshold.');
console.log('\nAction: re-export these files as WebP (quality 70-80, width 1920 for backdrops, 600 for cards)');
console.log('and upload them in the admin panel. The build never rewrites storage files.');
