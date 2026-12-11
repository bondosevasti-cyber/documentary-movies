/**
 * Vercel Web Analytics for every static page.
 *
 * The React shell (index.html) loads analytics from `inject()` in src/main.tsx,
 * which adds the script at runtime. Standalone and generated pages never run
 * that bundle, so without this pass the film, series, episode, video, article,
 * hub and legacy pages produce no Vercel page views at all.
 *
 * This runs once, after the build, over the emitted HTML: exactly one script
 * tag per page, never two, so a page view is never counted twice. It is
 * idempotent — a page that already carries the tag is left alone — and it
 * covers pages generated in the future because it walks the output directory
 * rather than a hand-kept list.
 */
import {readdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';

export const ANALYTICS_SRC = '/analytics-init.js';
export const ANALYTICS_TAG = `<script defer src="${ANALYTICS_SRC}"></script>`;

/** Pages that must never be measured: the SPA shell injects analytics itself
 *  (a second tag would double-count) and the admin tools are not public. */
const EXCLUDED = new Set(['index.html', 'admin.html', 'admin_articles.html', '404.html']);

async function htmlFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, {withFileTypes: true});
  const found: string[] = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await htmlFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.html')) found.push(full);
  }
  return found;
}

/**
 * Insert the analytics tag immediately before </body>, or before </html> for a
 * page without a body close tag. Returns 'added', 'present' or 'skipped'.
 */
export function withAnalytics(html: string): {html: string; action: 'added' | 'present' | 'skipped'} {
  if (/<meta\b(?=[^>]*\bname=["']robots["'])(?=[^>]*\bcontent=["'][^"']*noindex)[^>]*>/i.test(html)) return {html, action: 'skipped'};
  if (html.includes(ANALYTICS_SRC) || html.includes('/_vercel/insights/script.js')) return {html, action: 'present'};
  const bodyEnd = html.lastIndexOf('</body>');
  if (bodyEnd === -1) {
    const htmlEnd = html.lastIndexOf('</html>');
    if (htmlEnd === -1) return {html, action: 'skipped'};
    return {html: `${html.slice(0, htmlEnd)}${ANALYTICS_TAG}\n${html.slice(htmlEnd)}`, action: 'added'};
  }
  return {html: `${html.slice(0, bodyEnd)}${ANALYTICS_TAG}\n${html.slice(bodyEnd)}`, action: 'added'};
}

export async function injectAnalytics(projectDir: string, outDir: string, log: (message: string) => void = console.log): Promise<{added: number; already: number; skipped: number}> {
  const root = path.resolve(outDir);
  await build({entryPoints:[path.join(projectDir,'src/telemetry/analytics.ts')],outfile:path.join(root,'analytics-init.js'),bundle:true,minify:true,platform:'browser',format:'iife',target:'es2019',define:{'process.env.NODE_ENV':'"production"'}});
  const files = await htmlFiles(root);
  let added = 0;
  let already = 0;
  let skipped = 0;

  for (const file of files) {
    const relative = path.relative(root, file);
    if (EXCLUDED.has(relative)) { skipped += 1; continue; }
    const source = await readFile(file, 'utf8');
    const result = withAnalytics(source);
    if (result.action === 'added') { await writeFile(file, result.html); added += 1; }
    else if (result.action === 'present') already += 1;
    else skipped += 1;
  }

  log(`[analytics] Vercel Web Analytics: ${added} page(s) instrumented, ${already} already covered, ${skipped} excluded`);
  return {added, already, skipped};
}
