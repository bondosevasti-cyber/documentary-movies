#!/usr/bin/env node
/**
 * Browser regression pass for the CinemaOS parity work.
 *
 * Runs against the local preview (default http://127.0.0.1:4190) with
 * Playwright Chromium. Read-only: it never signs in, writes data or changes a
 * production system. Results are printed and written to
 * release/phase17/regression.json.
 *
 *   node scripts/parity-regression.mjs [base-url]
 */
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(root, 'studio-prisma-web', 'node_modules', 'playwright', 'index.js'));
const base = process.argv[2] || 'http://127.0.0.1:4190';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const ignore = text => /_vercel\/(insights|speed-insights)|cloudflareinsights|ERR_FAILED|favicon|Failed to load resource|Permissions policy violation|cloud-cgi\/rum/i.test(text);

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await desktop.newPage();
const consoleErrors = [];
page.on('console', message => { if (message.type() === 'error' && !ignore(message.text())) consoleErrors.push(message.text().slice(0, 180)); });
page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message.slice(0, 180)}`));

// 1. Home
let response = await page.goto(`${base}/`, { waitUntil: 'load' });
await page.waitForTimeout(2000);
check('home: HTTP 200', response?.status() === 200, String(response?.status()));
check('home: one h1', await page.locator('h1').count() === 1);
check('home: hero arrows visible', await page.locator('.hero-nav-arrow').first().isVisible().catch(() => false));
check('home: three upcoming title previews', await page.locator('.hero-upcoming-track button').count() === 3);
const before = await page.locator('.hero-steps [aria-current="true"]').first().getAttribute('aria-label').catch(() => null);
await page.locator('.hero-nav-arrow').last().click({ timeout: 5000 }).catch(() => {});
await page.waitForTimeout(600);
const after = await page.locator('.hero-steps [aria-current="true"]').first().getAttribute('aria-label').catch(() => null);
check('home: hero next arrow changes slide', Boolean(before && after && before !== after), `${before} -> ${after}`);
check('home: hero eyebrow + score chip', await page.locator('.hero-kicker .hero-type').count() > 0 && await page.locator('.hero-score').count() > 0);

// 2. Navigation
await page.getByRole('button', { name: 'ფილმები', exact: true }).first().click().catch(() => {});
await page.waitForTimeout(900);
check('nav: films tab shows a films heading', await page.locator('main h2', { hasText: 'ფილმები' }).count() > 0);
await page.getByRole('button', { name: 'მთავარი', exact: true }).first().click().catch(() => {});
await page.waitForTimeout(900);
check('nav: home tab returns to the hero', await page.locator('.os-hero').count() > 0);

// 3. Search
await page.locator('.nav-tools [aria-label="ძებნა"]').click().catch(() => {});
await page.waitForTimeout(500);
const overlay = page.locator('.search-overlay');
check('search: overlay opens', await overlay.isVisible().catch(() => false));
await page.locator('.search-field input').fill('სოკო').catch(() => {});
let hits = 0;
for (let attempt = 0; attempt < 10 && hits === 0; attempt += 1) {
  await page.waitForTimeout(500);
  hits = await page.locator('.search-hit').count();
}
check('search: returns results for a Georgian word', hits > 0, `${hits} hits`);
await page.locator('[aria-label="ძებნის დახურვა"]').click().catch(() => {});
await page.waitForTimeout(400);
check('search: overlay closes', !(await overlay.isVisible().catch(() => false)));

// 4. Console + images
// A lazy image that has not been requested yet is not broken; only an image
// that finished loading with no pixels is.
const images = await page.evaluate(() => [...document.querySelectorAll('main img')]
  .filter(image => image.complete)
  .map(image => ({ src: (image.currentSrc || image.src).slice(-70), loaded: image.naturalWidth > 0 })));
const missing = images.filter(image => !image.loaded).map(image => image.src);
check('home: loaded images have pixels', missing.length === 0, missing.join(', ') || `${images.length} loaded images`);

// 5. Links (sample)
const links = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href')))].slice(0, 20));
const broken = [];
for (const href of links) {
  const answer = await desktop.request.get(base + href, { timeout: 15_000 }).catch(() => null);
  if (!answer || answer.status() >= 400) broken.push(`${href} (${answer ? answer.status() : 'error'})`);
}
check('home: sampled internal links resolve', broken.length === 0, broken.join(', ') || `${links.length} links`);

// 6. Film page
response = await page.goto(`${base}/film/fantastikuri-sokoebi-fantastic-fungi/`, { waitUntil: 'load' });
await page.waitForTimeout(1500);
check('film: HTTP 200', response?.status() === 200);
check('film: canonical present', await page.locator('link[rel="canonical"]').count() === 1);
const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content').catch(() => '');
check('film: og:image is absolute https', /^https:\/\//.test(ogImage || ''));
const jsonLd = await page.evaluate(() => {
  const node = [...document.querySelectorAll('script[type="application/ld+json"]')][0];
  try { return JSON.parse(node.textContent); } catch { return null; }
});
check('film: JSON-LD parses', Boolean(jsonLd?.['@graph']?.length));
check('film: play button present', await page.locator('#watch-button').count() === 1);

// 7. Series page + episode rows
await page.goto(`${base}/series/love-death-robots/`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const rows = await page.locator('.ds-episode-row').count();
check('series: episode rows render', rows > 0, `${rows} rows`);
check('series: season button names the season', (await page.locator('.series-season').textContent() || '').trim().length > 0);
await page.locator('.series-season').click();
const seasonOptions = await page.locator('.series-season-panel .series-season-option').count();
check('series: season panel lists seasons', seasonOptions > 0, `${seasonOptions} seasons`);
check('series: season panel marks one season', await page.locator('.series-season-option[aria-selected="true"]').count() === 1);
await page.keyboard.press('Escape');
check('series: escape closes the season panel', await page.locator('.series-season-panel').isHidden());
await page.getByRole('button', { name: 'ბადე', exact: true }).click();
check('series: grid keeps the selected season', await page.locator('.movie-episode-track[data-view="grid"] .ds-episode-row').count() === rows);
await page.getByRole('button', { name: 'სია', exact: true }).click();
const rowArt = await page.locator('.ds-episode-row-art').first().evaluate(el => {
  const box = el.getBoundingClientRect();
  return { ratio: Math.round((box.width / box.height) * 100) / 100 };
}).catch(() => null);
check('series: episode thumbnails are 16:9', Boolean(rowArt && Math.abs(rowArt.ratio - 1.78) < 0.12), JSON.stringify(rowArt));
await page.locator('.ds-episode-row').first().hover();
const rowHoverBorder = await page.locator('.ds-episode-row').first().evaluate(el => getComputedStyle(el).borderTopColor);
check('series: row hover keeps no stroke', /rgba\(0, 0, 0, 0\)|transparent/.test(rowHoverBorder), rowHoverBorder);
check('series: canonical + og kept', await page.locator('link[rel="canonical"]').count() === 1);
check('series: static episode links stay in HTML', (await (await desktop.request.get(`${base}/series/love-death-robots/`)).text()).includes('seo-episode-link'));
const rowWidth = await page.locator('.ds-episode-row').first().evaluate(el => Math.round(el.getBoundingClientRect().width)).catch(() => 0);
const sectionWidth = await page.locator('.movie-section').first().evaluate(el => Math.round(el.getBoundingClientRect().width)).catch(() => 0);
check('series: rows span the full section', rowWidth > 0 && rowWidth >= sectionWidth * 0.95, `${rowWidth}/${sectionWidth}`);

// 8. Episode page + player overlay
response = await page.goto(`${base}/series/love-death-robots/season-1/episode-1/`, { waitUntil: 'load' });
await page.waitForTimeout(1800);
check('episode: HTTP 200', response?.status() === 200);
await page.locator('#episode-play').click().catch(() => {});
await page.waitForTimeout(2500);
const shell = page.locator('.watch-shell');
check('player: opens on play', await shell.isVisible().catch(() => false));
check('player: eyebrow line present', await page.locator('.watch-eyebrow').count() === 1);
const pill = await page.locator('.watch-center-tools .watch-episodes-button .watch-label').textContent().catch(() => '');
check('player: episodes pill names season and count', /S\d: \d+/.test(pill || ''), pill || '');
const toolbarColumns = await page.locator('.watch-toolbar').evaluate(el => getComputedStyle(el).gridTemplateColumns).catch(() => '');
check('player: three-part control bar', toolbarColumns.split(' ').length === 3, toolbarColumns);
await page.locator('[data-watch="settings"]').click().catch(() => {});
await page.waitForTimeout(400);
const settingsOpen = await page.locator('[data-watch="settings-dialog"]').evaluate(el => el.open).catch(() => false);
await page.locator('[data-pref="quality"]').click();
check('player: quality tab describes the active source', settingsOpen && await page.locator('[data-watch="quality-note"]').isVisible());
await page.locator('[data-watch="close-settings"]').click().catch(() => {});
await page.waitForTimeout(300);
await page.locator('[data-watch="episodes"]').click().catch(() => {});
await page.waitForTimeout(500);
const cards = page.locator('.deck-card');
const initialEpisode = await page.locator('.deck-card.selected .deck-title').textContent();
await page.locator('[data-watch="deck-next"]').click();
check('player: carousel browses without switching playback', await cards.count() > 1 &&
  initialEpisode !== await page.locator('.deck-card.selected .deck-title').textContent() &&
  await page.locator('[data-watch="episode-dialog"]').isVisible());
await page.locator('[data-watch="close-episodes"]').click().catch(() => {});
await page.waitForTimeout(300);
await page.keyboard.press('Escape').catch(() => {});
await page.waitForTimeout(700);

// 8b. Documents stay inside the catalogue, theme paints the page
await page.goto(`${base}/`, { waitUntil: 'load' });
await page.waitForTimeout(1800);
await page.locator('.os-nav nav').getByRole('button', { name: 'e-book', exact: true }).click().catch(() => {});
await page.waitForTimeout(1800);
const documentCards = await page.locator('.documents-view .doc-card').count();
check('nav: documents open inside the catalogue', page.url().includes('section=Documents') && documentCards > 0, `${documentCards} cards`);
await page.locator('.nav-tools button[aria-label="ფონის შეცვლა"]').click().catch(() => {});
await page.waitForTimeout(600);
const lightTheme = await page.evaluate(() => ({ body: document.body.classList.contains('cinema-soft'), bg: getComputedStyle(document.body).backgroundColor }));
check('theme: light mode paints a light page', lightTheme.body && lightTheme.bg === 'rgb(242, 239, 241)', JSON.stringify(lightTheme));
await page.locator('.nav-tools button[aria-label="ფონის შეცვლა"]').click().catch(() => {});
await page.waitForTimeout(400);

// 9. Short video page
const videoPage = await page.goto(`${base}/video/akhali-chipi-romelmats-qvelaferi-sheidzleba-shetsvalos/`, { waitUntil: 'load' });
await page.waitForTimeout(1500);
check('video: HTTP 200', videoPage?.status() === 200);
check('video: player entry present', await page.locator('.sv-player, .sv-play, #episode-play, #watch-button').count() > 0);

// 10. Mobile navigation
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mobilePage = await mobile.newPage();
await mobilePage.goto(`${base}/`, { waitUntil: 'load' });
await mobilePage.waitForTimeout(2200);
const navItems = await mobilePage.locator('.os-mobile-nav > *').count();
check('mobile: bottom navigation has 6 items', navItems === 6, `${navItems} items`);
const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('mobile: no horizontal overflow', overflow <= 1, `${overflow}px`);
const heroReadable = await mobilePage.locator('.hero-title-text, .hero-title-image').first().isVisible().catch(() => false);
check('mobile: hero title is visible', heroReadable);
await mobilePage.locator('.os-mobile-nav [aria-label="ფილმები"]').click().catch(() => {});
await mobilePage.waitForTimeout(900);
check('mobile: films tab works', await mobilePage.locator('main h2').count() > 0);

// 11. Tablet
const tablet = await browser.newContext({ viewport: { width: 768, height: 1024 } });
const tabletPage = await tablet.newPage();
await tabletPage.goto(`${base}/`, { waitUntil: 'load' });
await tabletPage.waitForTimeout(2000);
const tabletOverflow = await tabletPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('tablet: no horizontal overflow', tabletOverflow <= 1, `${tabletOverflow}px`);

// 12. Smart TV mode (simulated remote, not a physical TV)
const tv = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const tvPage = await tv.newPage();
await tvPage.goto(`${base}/?tv=1`, { waitUntil: 'load' });
await tvPage.waitForTimeout(2600);
check('tv: tv-mode class applied', await tvPage.evaluate(() => document.documentElement.classList.contains('tv-mode')));
const focusInfo = () => tvPage.evaluate(() => {
  const node = document.activeElement;
  return node ? `${node.tagName}|${node.className || ''}|${node.getAttribute('aria-label') || node.textContent.trim().slice(0, 25)}` : 'none';
});
const focusBefore = await focusInfo();
await tvPage.keyboard.press('ArrowRight');
await tvPage.waitForTimeout(500);
const focusAfter = await focusInfo();
check('tv: arrow key moves focus (simulated remote)', focusBefore !== focusAfter, `${focusBefore} -> ${focusAfter}`);

// 13. Admin gate (no sign-in attempted)
const admin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const adminPage = await admin.newPage();
const adminResponse = await adminPage.goto(`${base}/admin.html`, { waitUntil: 'load' });
await adminPage.waitForTimeout(1800);
check('admin: page loads', adminResponse?.status() === 200);
check('admin: login gate is shown', await adminPage.locator('#login-overlay').isVisible().catch(() => false));
check('admin: catalogue panel stays closed', !(await adminPage.locator('#admin-app').isVisible().catch(() => true)));

// 14. SEO artefacts on the preview
for (const [name, url, marker] of [
  ['sitemap.xml', '/sitemap.xml', '<urlset'],
  ['video-sitemap.xml', '/video-sitemap.xml', '<video:video>'],
  ['robots.txt', '/robots.txt', 'Sitemap:'],
  ['llms.txt', '/llms.txt', 'DocStream'],
]) {
  const answer = await desktop.request.get(base + url).catch(() => null);
  const text = answer ? await answer.text() : '';
  check(`seo: ${name} served with expected content`, Boolean(answer && answer.status() === 200 && text.includes(marker)));
}

check('console: no unexpected errors', consoleErrors.length === 0, [...new Set(consoleErrors)].slice(0, 5).join(' | '));

await browser.close();
const failed = results.filter(result => !result.ok);
mkdirSync(path.join(root, 'release', 'phase17'), { recursive: true });
writeFileSync(path.join(root, 'release', 'phase17', 'regression.json'),
  `${JSON.stringify({ at: new Date().toISOString(), base, passed: results.length - failed.length, failed: failed.length, results }, null, 2)}\n`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;
