#!/usr/bin/env node
/**
 * Submit URLs through the signed /api/indexnow endpoint.
 *
 *   REBUILD_SECRET=<secret> node scripts/submit-indexnow.mjs --sitemap studio-prisma-web/dist/sitemap.xml
 *   REBUILD_SECRET=<secret> node scripts/submit-indexnow.mjs https://www.docstream.live/film/example/
 *
 * One notice reaches Bing, Yandex, Seznam.cz, Naver and Yep. Google does not
 * take part in IndexNow, so it learns from the sitemaps and from links.
 * Add --dry-run to only print what would be sent.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API = 'https://www.docstream.live/api/indexnow';
const SITE_HOST = 'www.docstream.live';
const BATCH = 200;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const sitemapIndex = args.indexOf('--sitemap');

const urls = [];
if (sitemapIndex > -1) {
  const file = args[sitemapIndex + 1];
  if (!file) {
    console.error('--sitemap needs a file path');
    process.exit(2);
  }
  const xml = readFileSync(file, 'utf8');
  for (const match of xml.matchAll(/<loc>([\s\S]*?)<\/loc>/g)) urls.push(match[1].trim());
} else {
  urls.push(...args.filter(argument => !argument.startsWith('--')));
}

const canonical = value => {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.host !== SITE_HOST) return '';
    if (url.search || url.hash) return '';
    return url.href;
  } catch {
    return '';
  }
};

const list = [...new Set(urls.map(canonical).filter(Boolean))];
if (!list.length) {
  console.error('No canonical https URLs to submit.');
  process.exit(2);
}
console.log(`${list.length} canonical URL(s) prepared${dryRun ? ' (dry run)' : ''}.`);
if (dryRun) process.exit(0);

const secret = process.env.REBUILD_SECRET || '';
if (Buffer.byteLength(secret, 'utf8') < 32) {
  console.error('REBUILD_SECRET is missing or too short (min 32 bytes).');
  process.exit(2);
}

let failures = 0;
for (let start = 0; start < list.length; start += BATCH) {
  const batch = list.slice(start, start + BATCH);
  const body = JSON.stringify({ urls: batch });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString('hex');
  const endpoint = '/api/indexnow';
  const canonicalRequest = ['DOCSTREAM-REBUILD-HMAC-SHA256-V1', timestamp, nonce, 'POST', endpoint,
    createHash('sha256').update(body).digest('hex')].join('\n');
  const signature = `v1=${createHmac('sha256', secret).update(canonicalRequest).digest('hex')}`;

  const response = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-docstream-timestamp': timestamp,
      'x-docstream-nonce': nonce,
      'x-docstream-signature': signature,
    },
    body,
  });
  const text = await response.text();
  console.log(`batch ${Math.floor(start / BATCH) + 1}: ${response.status} ${text.slice(0, 200)}`);
  if (response.status !== 202) failures += 1;
}

process.exit(failures ? 1 : 0);
