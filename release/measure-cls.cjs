// Existing Playwright + Chrome only. No production writes or new dependencies.
// Required: CLS_FIXTURE_FILE=<read-only public catalogue snapshot>.
// Optional: PLAYWRIGHT_MODULE, CHROME_PATH, CLS_BASE_URL, CLS_RUNS, CLS_DURATION_MS.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const fixture = JSON.parse(fs.readFileSync(process.env.CLS_FIXTURE_FILE, 'utf8'));
const label = process.argv[2] || 'measurement';
const base = process.env.CLS_BASE_URL || 'http://localhost:4173/';
const directory = process.env.CLS_OUTPUT_DIR || '/tmp';
const runs = Number(process.env.CLS_RUNS || 3);
const duration = Number(process.env.CLS_DURATION_MS || 35000);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true, args: ['--no-sandbox'],
  });
  const results = [];
  try {
    for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844], ['tv', 1920, 1080]]) {
      for (let run = 1; run <= runs; run++) {
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
        await page.route('**/rest/v1/**', async route => {
          const table = new URL(route.request().url()).pathname.split('/').pop();
          await new Promise(resolve => setTimeout(resolve, 800));
          await route.fulfill({ json: fixture[table] || [] });
        });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
          window.shifts = [];
          new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              if (entry.hadRecentInput) continue;
              window.shifts.push({
                value: entry.value, time: entry.startTime,
                sources: entry.sources?.map(source => ({
                  tag: source.node?.className,
                  prev: source.previousRect, next: source.currentRect,
                })),
              });
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        await page.goto(base + (name === 'tv' ? '?tv=1' : ''));
        await page.waitForTimeout(duration);
        await page.locator('.os-hero').waitFor();
        const measurement = await page.evaluate(() => {
          let max = 0, sum = 0, start = 0, last = 0;
          for (const entry of window.shifts) {
            if (entry.time - last > 1000 || entry.time - start > 5000) {
              sum = 0; start = entry.time;
            }
            sum += entry.value; last = entry.time;
            max = Math.max(max, sum);
          }
          return {
            cls: max,
            totalShifts: window.shifts.reduce((total, entry) => total + entry.value, 0),
            shifts: window.shifts,
          };
        });
        if (errors.length) throw new Error(errors.join('\n'));
        results.push({ name, width, height, run, duration, ...measurement });
        console.log(name, run, 'CLS', measurement.cls, 'total', measurement.totalShifts);
        fs.writeFileSync(path.join(directory, `docstream-cls-${label}.json`), JSON.stringify(results, null, 2));
        if (run === 1) await page.screenshot({ path: path.join(directory, `docstream-${label}-${name}.png`) });
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
