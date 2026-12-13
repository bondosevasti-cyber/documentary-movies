#!/usr/bin/env node
/**
 * Read-only visual/computed-style audit of a live site.
 * Usage: node scripts/cinemaos-audit.mjs <url> <label>
 * Writes .cinemaos-audit/<label>/{shots,*.json}. Never changes a site.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(root, 'studio-prisma-web', 'node_modules', 'playwright', 'index.js'));

const url = process.argv[2];
const label = process.argv[3] || 'site';
const outDir = path.join(root, '.cinemaos-audit', label);
mkdirSync(path.join(outDir, 'shots'), { recursive: true });

const viewports = [
  ['desktop-1920', 1920, 1080],
  ['desktop-1440', 1440, 900],
  ['desktop-1280', 1280, 720],
  ['tablet-768', 768, 1024],
  ['mobile-390', 390, 844],
];

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const report = { url, label, at: new Date().toISOString(), viewports: {}, page: {} };

for (const [name, width, height] of viewports) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: width < 500,
    hasTouch: width < 900,
    userAgent: width < 500
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
      : undefined,
  });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(outDir, 'shots', `${name}.png`) });
  await page.screenshot({ path: path.join(outDir, 'shots', `${name}-full.png`), fullPage: true });

  report.viewports[name] = await page.evaluate(() => {
    const style = (element, props) => {
      if (!element) return null;
      const computed = getComputedStyle(element);
      return Object.fromEntries(props.map(prop => [prop, computed.getPropertyValue(prop)]));
    };
    const box = element => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y + scrollY), w: Math.round(rect.width), h: Math.round(rect.height) };
    };
    const header = document.querySelector('header');
    const main = document.querySelector('main');
    const hero = document.querySelector('.os-hero, [class*="hero"], section');
    const cards = [...document.querySelectorAll('article, [class*="card"]')].slice(0, 24);
    return {
      title: document.title,
      scrollHeight: document.documentElement.scrollHeight,
      body: style(document.body, ['background-color', 'color', 'font-family', 'font-size', 'line-height', 'letter-spacing']),
      html: style(document.documentElement, ['background-color', 'scroll-behavior']),
      header: { box: box(header), style: style(header, ['height', 'position', 'backdrop-filter', 'background-color', 'border-bottom', 'padding', 'z-index']) },
      main: box(main),
      hero: { box: box(hero), style: style(hero, ['height', 'min-height', 'padding', 'border-radius', 'background']) },
      cards: cards.map(card => ({
        tag: card.tagName,
        cls: String(card.className).slice(0, 90),
        box: box(card),
        style: style(card, ['border-radius', 'box-shadow', 'background-color', 'transition', 'overflow', 'border']),
      })),
      headings: [...document.querySelectorAll('h1,h2')].slice(0, 12).map(h => ({ tag: h.tagName, text: h.textContent.trim().slice(0, 70), box: box(h), style: style(h, ['font-size', 'font-weight', 'letter-spacing', 'text-transform', 'line-height']) })),
      buttons: [...document.querySelectorAll('button, a[class*="btn"], a[class*="button"]')].slice(0, 14).map(b => ({ text: b.textContent.trim().slice(0, 40), style: style(b, ['border-radius', 'padding', 'background-color', 'color', 'font-size', 'transition', 'border']) })),
      bodyClasses: document.body.className,
    };
  });

  if (name === 'desktop-1440') {
    report.page = await page.evaluate(() => {
      const text = element => (element?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      return {
        navLinks: [...document.querySelectorAll('header a, nav a')].slice(0, 30).map(a => ({ text: text(a), href: a.getAttribute('href') })),
        sections: [...document.querySelectorAll('main > *, main section')].slice(0, 20).map(section => ({
          tag: section.tagName, cls: String(section.className).slice(0, 100), heading: text(section.querySelector('h1,h2,h3')),
        })),
        fonts: [...new Set([...document.querySelectorAll('h1,h2,p,button,a')].slice(0, 200).map(e => getComputedStyle(e).fontFamily))].slice(0, 8),
        images: [...document.querySelectorAll('img')].slice(0, 30).map(img => ({ src: (img.currentSrc || img.src).slice(0, 140), w: img.naturalWidth, h: img.naturalHeight, loading: img.loading, alt: (img.alt || '').slice(0, 60) })),
        cssVariables: (() => {
          const computed = getComputedStyle(document.documentElement);
          const names = ['--bg', '--elev', '--text', '--muted', '--accent', '--font', '--radius'];
          return Object.fromEntries(names.map(n => [n, computed.getPropertyValue(n).trim()]));
        })(),
      };
    });
    const html = await page.content();
    writeFileSync(path.join(outDir, 'page-1440.html'), html);
  }
  await context.close();
}
await browser.close();
writeFileSync(path.join(outDir, 'audit.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`Wrote ${path.relative(root, outDir)} (screenshots + audit.json)`);
