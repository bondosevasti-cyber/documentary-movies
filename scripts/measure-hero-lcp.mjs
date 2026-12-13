#!/usr/bin/env node
/**
 * Measures the Largest Contentful Paint of every home hero slide.
 *
 * Lighthouse picks the first slide only, so this script rotates the server
 * snapshot so each slide becomes the first one, then loads it in a throttled
 * mobile browser. Run it on two builds to compare the original PNG title
 * artwork with the locally converted WebP artwork.
 *
 *   node scripts/measure-hero-lcp.mjs --dist studio-prisma-web/dist --label png
 *   node scripts/measure-hero-lcp.mjs --dist /tmp/dist-webp --label webp
 *
 * It serves the build locally with gzip and uses the installed Playwright
 * Chromium. No production system is touched.
 */
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'studio-prisma-web', 'package.json'));
const { chromium } = require('playwright');
const { build } = require('esbuild');
const renderFile=path.join(root,'studio-prisma-web/node_modules/.cache/phase11-render.mjs');
await build({entryPoints:[path.join(root,'studio-prisma-web/seo/home-render.tsx')],outfile:renderFile,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',loader:{'.css':'empty'},plugins:[{name:'raw',setup(b){b.onResolve({filter:/\?raw$/},a=>({path:path.resolve(a.resolveDir,a.path.slice(0,-4)),namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},a=>({contents:readFileSync(a.path,'utf8'),loader:'text'}));}}]});
const {renderHome}=await import(pathToFileURL(renderFile));

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const dist = path.resolve(arg('dist', 'studio-prisma-web/dist'));
const label = arg('label', 'current');
const slides = Number(arg('slides', 10));
const outFile = arg('out', `.image-optimization/hero-lcp-${label}.json`);
const webpArg = arg('webp-dir', '');
const webpDir = webpArg ? path.resolve(webpArg) : '';
if (webpDir && !existsSync(webpDir)) {
  console.error(`No converted WebP folder at ${webpDir}`);
  process.exit(1);
}
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error(`No index.html in ${dist}`);
  process.exit(1);
}

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
};
const server = http.createServer((request, response) => {
  const urlPath = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (webpDir && urlPath.startsWith('/__webp/')) {
    const file = path.join(webpDir, path.basename(urlPath));
    if (!file.startsWith(path.resolve(webpDir)) || !existsSync(file)) {
      response.writeHead(404).end('not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' });
    createReadStream(file).pipe(response);
    return;
  }
  const file = path.join(dist, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end('not found');
    return;
  }
  const type = types[path.extname(file)] || 'application/octet-stream';
  const gzip = /text|javascript|json|xml|svg/.test(type)
    && String(request.headers['accept-encoding'] || '').includes('gzip');
  response.writeHead(200, {
    'content-type': type,
    'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...(gzip ? { 'content-encoding': 'gzip' } : {}),
  });
  if (gzip) createReadStream(file).pipe(zlib.createGzip()).pipe(response);
  else createReadStream(file).pipe(response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const source = readFileSync(path.join(dist, 'index.html'), 'utf8');
const bootstrapMatch = source.match(/<script type="application\/json" id="docstream-catalog">([\s\S]*?)<\/script>/);
if (!bootstrapMatch) {
  console.error('The home page has no docstream-catalog snapshot');
  process.exit(1);
}
const catalog = JSON.parse(bootstrapMatch[1]);
// Optional: serve the locally converted WebP title artwork instead of the
// heavy PNG objects, to measure the projected LCP before any approved upload.
const localWebp = new Map();
if (webpDir) {
  for (const item of catalog.items) {
    const name = String(item.titleImageUrl || '').split('/').pop().replace(/\.png$/i, '.webp');
    if (name && existsSync(path.join(webpDir, name))) localWebp.set(item.titleImageUrl, `/__webp/${name}`);
  }
}
const items = catalog.items.map(item => item.titleImageUrl && localWebp.has(item.titleImageUrl)
  ? { ...item, titleImageUrl: localWebp.get(item.titleImageUrl) }
  : item);

// The hero is not the snapshot order: it is the TOP 10 rank order followed by
// non-ranked fresh titles. Rotating the snapshot alone therefore measured the
// same first slide every time. Rotate the rank numbers instead so each real
// hero slide takes the top position in exactly one variant.
const heroIds = items
  .filter(item => Number.isInteger(item.topPosition) && item.topPosition >= 1 && item.topPosition <= 10)
  .sort((a, b) => a.topPosition - b.topPosition)
  .map(item => item.id);
if (!heroIds.length) {
  console.error('No ranked hero items in the snapshot');
  process.exit(1);
}
for(const item of items)if(!item.comingSoon&&item.topPosition==null&&heroIds.length<10)heroIds.push(item.id);
const heroTotal = Math.min(slides, heroIds.length);

/** Writes a variant of the home page with real hero slide i first. */
function variant(i) {
  const order = [...heroIds.slice(i), ...heroIds.slice(0, i)];
  const rank = new Map(order.map((id, position) => [id, position + 1]));
  const rotated = {
    ...catalog,
    items: items.map(item => ({ ...item, topPosition: rank.get(item.id) ?? null })),
  };
  let html = source.replace(bootstrapMatch[0],
    `<script type="application/json" id="docstream-catalog">${JSON.stringify(rotated)}</script>`);
  for (const [remote, local] of localWebp) html = html.split(remote).join(origin + local);
  const first = items.find(item => item.id === order[0]);
  const preload = rotated.mobileBackdrops?.[first?.backdropUrl] || first?.backdropUrl || first?.thumbnailUrl || '';
  html = html.replace(/<link rel="preload" as="image"[^>]*>/g, '');
  if (preload) html = html.replace('</head>', `  <link rel="preload" as="image" href="${preload}" fetchpriority="high">\n</head>`);
  html=html.replace(/<div id="root">[\s\S]*?<\/div><script type="application\/json" id="docstream-catalog">/, '<div id="root">'+renderHome(rotated)+'</div><script type="application/json" id="docstream-catalog">');
  const file = path.join(dist, `__lcp-${i}.html`);
  writeFileSync(file, html);
  return { url: `${origin}/__lcp-${i}.html`, title: first?.title || '' };
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
});
// The client refreshes the catalog from Supabase after hydration and would
// replace the rotated snapshot with the production order mid-measurement.
// This harness measures the first paint of each slide, so keep the snapshot.
await context.route('**/rest/v1/**', route => route.abort());
await context.addInitScript(() => {
  window.__lcp = null;
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      window.__lcp = {
        time: Math.round(entry.startTime),
        size: entry.size,
        element: entry.element ? entry.element.tagName : '',
        url: entry.url || (entry.element && entry.element.currentSrc) || '',
        load: (() => {
          const url = entry.url || entry.element?.currentSrc;
          const timing = performance.getEntriesByName(url).at(-1);
          return timing ? {startMs: Math.round(timing.startTime), endMs: Math.round(timing.responseEnd), bytes: timing.transferSize || null} : null;
        })(),
      };
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
});

const results = [];
for (let i = 0; i < heroTotal; i += 1) {
  const target = variant(i);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.clearBrowserCache');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150,
    downloadThroughput: Math.round(1.6 * 1024 * 1024 / 8),
    uploadThroughput: Math.round(750 * 1024 / 8),
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const started = Date.now();
  await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.waitForFunction(()=>{const i=document.querySelector('.os-hero-slide.is-active img');return i&&i.complete&&i.naturalWidth>0;},{},{timeout:30000});
  await page.waitForTimeout(3500);
  const lcp = await page.evaluate(() => window.__lcp);
  results.push({
    slide: i + 1,
    title: target.title.split('|')[0].trim().slice(0, 60),
    lcpMs: lcp?.time ?? null,
    element: lcp?.element ?? '',
    url: (lcp?.url || '').split('/').pop(),
    wallMs: Date.now() - started,
    resource: lcp?.load ?? null,
  });
  console.log(`${String(i + 1).padStart(2)}. LCP ${String(lcp?.time ?? '-').padStart(5)} ms  ${(lcp?.element || '').padEnd(6)} ${(lcp?.url || '').split('/').pop()}`);
  await page.close();
}

await browser.close();
server.close();
for(let i=0;i<heroTotal;i++)unlinkSync(path.join(dist,`__lcp-${i}.html`));
unlinkSync(renderFile);
mkdirSync(path.dirname(outFile),{recursive:true});
writeFileSync(outFile, `${JSON.stringify({ label, dist, measuredAt: new Date().toISOString(), results }, null, 2)}\n`);
const times = results.map(entry => entry.lcpMs).filter(Boolean).sort((a, b) => a - b);
const median = times[Math.floor(times.length / 2)];
console.log(`\n${label}: median LCP ${median} ms, best ${times[0]} ms, worst ${times[times.length - 1]} ms over ${times.length} of ${heroIds.length} hero slides`);
console.log(`Wrote ${outFile}`);
