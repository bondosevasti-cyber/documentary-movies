import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {readFileSync, readdirSync} from 'node:fs';
import {defineConfig, type Plugin} from 'vite';
import {prismaSeoPlugin} from './seo/plugin';

// Keep the existing players, article reader and local images available in dev and builds.
function legacyAssets(): Plugin {
  const root = path.resolve(__dirname, '..');
  const files = ['watch_movie.html', 'watch_video.html', 'watch_article.html', 'admin.html', 'admin-workspace.css', 'admin_articles.html', 'documents.html', 'style.css', 'detail-page.css', 'cinema-shell.css', 'detail-page.js', 'watch-player.css', 'watch-player.js', 'supabase-config.js', 'about.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'tv.js', 'tv.css', 'episode-ui.js', 'episode-ui.css', 'episode-artwork.js', 'episode-artwork.css', 'episode-player-page.js', 'favicon.ico', 'favicon.svg', 'favicon-48x48.png', 'favicon-96x96.png', 'favicon-192x192.png', 'favicon-512x512.png', 'apple-touch-icon.png', 'e84b9fe63436472b6665c35de58d6a94.txt'];
  function images(directory = 'images'): string[] {
    return readdirSync(path.join(root, directory), {withFileTypes: true}).flatMap(entry =>
      entry.isDirectory() ? images(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`]);
  }
  const allowed = new Set([...files, ...images()]);
  const read = (file: string) => {
    const data = readFileSync(path.join(root, file));
    return file.endsWith('.html') ? Buffer.from(data.toString().replaceAll('href="articles.html"', 'href="/?section=Articles"').replaceAll('href="index.html#videos"', 'href="/?section=Videos"').replaceAll('href="index.html?type=videos"', 'href="/?section=Videos"')) : data;
  };
  return {
    name: 'prisma-legacy-assets',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        let file: string;
        try { file = decodeURIComponent((req.url || '').split('?')[0]).replace(/^\//, ''); } catch { return next(); }
        if(file==='episode-wheel.js'){req.url='/src/episode-wheel.tsx';return next();}
        if (!allowed.has(file)) return next();
        const types: Record<string, string> = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpeg': 'image/jpeg'};
        try {
          const data = read(file);
          // The legacy movie page can now import the React episode carousel.
          // Let Vite inject its development preamble before that import runs.
          const body = file === 'watch_movie.html'
            ? await server.transformIndexHtml(req.url || '/watch_movie.html', data.toString())
            : data;
          res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
          res.end(body);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle() {
      // Vercel serves physical files before rewrites. The source HTML remains
      // the SEO template/dev fallback; deployed legacy URLs use /api/legacy.
      const deployed=process.env.VERCEL_ENV==='preview'||process.env.VERCEL_ENV==='production';
      const legacyHtml=new Set(['watch_movie.html','watch_video.html','watch_article.html']);
      for (const fileName of allowed) {if(deployed&&legacyHtml.has(fileName))continue;this.emitFile({type:'asset',fileName,source:read(fileName)});}
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [legacyAssets(), prismaSeoPlugin(__dirname), react(), tailwindcss()],
    build:{rollupOptions:{input:{index:path.resolve(__dirname,'index.html'),episodeWheel:path.resolve(__dirname,'src/episode-wheel.tsx')},output:{entryFileNames:chunk=>chunk.name==='episodeWheel'?'episode-wheel.js':'assets/[name]-[hash].js'}}},
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
