import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { publicRoute } from '../src/telemetry/privacy';

export const SPEED_INIT = '/speed-insights-init.js';
export const SPEED_TAG = `<script defer src="${SPEED_INIT}"></script>`;

export function withSpeedInsights(html: string): string {
  if (html.includes(SPEED_INIT)) return html;
  if (/<meta\b(?=[^>]*\bname=["']robots["'])(?=[^>]*\bcontent=["'][^"']*noindex)[^>]*>/i.test(html)) return html;
  const end = html.lastIndexOf('</body>');
  return end < 0 ? html : `${html.slice(0, end)}${SPEED_TAG}\n${html.slice(end)}`;
}

export async function injectAllSpeedInsights(projectDir: string, outDir: string) {
  // One tiny SDK bundle, shared by the React shell and every static HTML page.
  await build({
    entryPoints: [path.join(projectDir, 'src/telemetry/speed-insights.ts')],
    outfile: path.join(outDir, SPEED_INIT.slice(1)), bundle: true, minify: true,
    platform: 'browser', format: 'iife', target: 'es2019',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  let covered = 0, excluded = 0;
  async function walk(directory: string): Promise<void> {
    for (const file of await readdir(directory, { withFileTypes: true })) {
      const full = path.join(directory, file.name);
      if (file.isDirectory()) { await walk(full); continue; }
      if (!file.isFile() || !file.name.endsWith('.html')) continue;
      const relative = `/${path.relative(outDir, full).split(path.sep).join('/')}`;
      if (publicRoute(relative) === null) { excluded++; continue; }
      const html = await readFile(full, 'utf8');
      const updated = withSpeedInsights(html);
      if (!updated.includes(SPEED_INIT)) { excluded++; continue; }
      if (updated !== html) await writeFile(full, updated);
      covered++;
    }
  }
  await walk(outDir);
  console.log(`[speed-insights] ${covered} public HTML pages, ${excluded} private/noindex pages excluded; 10% sampling`);
}
