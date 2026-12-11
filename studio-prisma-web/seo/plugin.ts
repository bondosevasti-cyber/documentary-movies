import path from 'node:path';
import type { Plugin } from 'vite';
import { generateSeo } from './generate';
import { injectAnalytics } from './analytics';
import { injectAllSpeedInsights } from './speed-insights';

/**
 * Runs the SEO generator after every production build so new movies, series
 * and episodes get crawlable pages without any code change.
 */
export function prismaSeoPlugin(projectDir: string): Plugin {
  let outDir = path.resolve(projectDir, 'dist');
  let command: string = 'build';

  return {
    name: 'prisma-seo',
    configResolved(config) {
      command = config.command;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      // Keep the legacy detail pages working in dev: an empty id map means the
      // page simply canonicals to itself.
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').split('?')[0] !== '/seo-paths.js') return next();
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.end('window.__SEO_PATHS__={};window.__SEO_EPISODE_PATHS__={};window.__SEO_SITE_URL__=location.origin;\n');
      });
    },
    async closeBundle() {
      if (command !== 'build') return;
      // Deliberately not swallowed: shipping a deploy whose sitemap lists no
      // pages is the exact failure that leaves Search Console at 0 discovered URLs.
      await generateSeo({ projectDir, outDir });
      // One page view per page: instrument every static and generated page after
      // the pages exist, so future pages are covered without editing templates.
      await injectAnalytics(projectDir, outDir);
      await injectAllSpeedInsights(projectDir, outDir);
    },
  };
}
