#!/usr/bin/env node
/**
 * Screenshots of the local build for the visual parity report.
 * Usage: node scripts/parity-shots.mjs before|after [base-url]
 */
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(root, 'studio-prisma-web', 'node_modules', 'playwright', 'index.js'));

const label = process.argv[2] || 'before';
const base = process.argv[3] || 'http://127.0.0.1:4190';
const outDir = path.join(root, 'release', 'phase17', 'shots', label);
mkdirSync(outDir, { recursive: true });

const viewports = [
  ['1920x1080', 1920, 1080],
  ['1440x900', 1440, 900],
  ['1280x720', 1280, 720],
  ['768x1024', 768, 1024],
  ['390x844', 390, 844],
];
const pages = [
  ['home', '/'],
  ['film', '/film/fantastikuri-sokoebi-fantastic-fungi/'],
  ['series', '/series/' + (process.env.SERIES_SLUG || 'love-death-robots') + '/'],
];

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const errors = [];
for (const [pageName, route] of pages) {
  for (const [vpName, width, height] of viewports) {
    if (pageName !== 'home' && !['1440x900', '390x844'].includes(vpName)) continue;
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 1,
      isMobile: width < 500, hasTouch: width < 900,
    });
    const page = await context.newPage();
    page.on('console', message => {
      if (message.type() === 'error') errors.push(`${pageName} ${vpName}: ${message.text().slice(0, 200)}`);
    });
    const response = await page.goto(base + route, { waitUntil: 'load', timeout: 60_000 }).catch(() => null);
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(outDir, `${pageName}-${vpName}.png`) });
    if (vpName === '1440x900') {
      // Rows reveal on scroll; walk the page so the full-page shot shows them.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise(done => setTimeout(done, 90));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(outDir, `${pageName}-${vpName}-full.png`), fullPage: true });
    }
    console.log(`${label} ${pageName} ${vpName}: HTTP ${response?.status() ?? 'n/a'}`);
    await context.close();
  }
}
await browser.close();
if (errors.length) console.log(`\nConsole errors (${errors.length}):\n${errors.slice(0, 12).join('\n')}`);
else console.log('\nNo console errors.');
