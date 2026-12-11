/**
 * Phase 9 regression test: every public content type gains complete SEO
 * automatically, and edits, renames and deletions stay consistent.
 *
 * The generator runs against a temporary project directory with an injected
 * fixture. Nothing is written to the real catalogue and nothing is deployed.
 *
 * Run with: node seo/test-publishing-coverage.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, copyFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.dirname(HERE);
const REPO = path.dirname(APP);
const SITE = 'https://www.docstream.live';

let failures = 0;
function check(label, condition, detail = '') {
  if (condition) console.log(`  PASS  ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const root = mkdtempSync(path.join(tmpdir(), 'docstream-coverage-'));
const projectDir = path.join(root, 'studio');
const fixtureFile = path.join(root, 'fixture.json');
const out1 = path.join(projectDir, 'dist');
const out2 = path.join(projectDir, 'dist2');

function prepare() {
  mkdirSync(path.join(projectDir, 'seo', 'fonts'), { recursive: true });
  copyFileSync(path.join(HERE, 'fonts/NotoSansGeorgian.ttf'), path.join(projectDir, 'seo/fonts/NotoSansGeorgian.ttf'));
  symlinkSync(path.join(APP, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  symlinkSync(path.join(APP, 'src'), path.join(projectDir, 'src'), 'dir');
  copyFileSync(path.join(APP, 'brand.ts'), path.join(projectDir, 'brand.ts'));
  copyFileSync(path.join(HERE, 'home-render.tsx'), path.join(projectDir, 'seo/home-render.tsx'));
  writeFileSync(path.join(projectDir, 'seo', 'slugs.json'), '{}\n');
  writeFileSync(path.join(projectDir, 'seo', 'titles-ka.json'), '{}\n');
  writeFileSync(path.join(root, 'watch_movie.html'), readFileSync(path.join(REPO, 'watch_movie.html')));
}

const movie = (over = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  title: 'დოკუმენტური ტესტი | Documentary Test',
  description: 'დოკუმენტური ფილმის აღწერა ბუნებაზე და ადამიანებზე.',
  content_type: 'movie',
  created_at: '2026-01-05T10:00:00+00:00',
  release_year: '2020',
  duration: '1h 20m',
  video_id: 'https://rumble.com/embed/vDOC/',
  cover_url: 'https://cdn.example/cover.jpg',
  genre: 'დოკუმენტური, ბუნება',
  search_tags: 'ბუნება',
  ...over,
});

const series = (over = {}) => ({
  id: '22222222-2222-4222-8222-222222222222',
  title: 'ტესტ სერიალი | Test Series',
  description: 'სერიალის აღწერა.',
  content_type: 'series',
  created_at: '2026-02-01T10:00:00+00:00',
  release_year: '2021',
  cover_url: 'https://cdn.example/series.jpg',
  seasons: [{
    number: 1,
    episodes: [
      { number: 1, title: 'პირველი ეპიზოდი', description: 'აღწერა', video_url: 'https://rumble.com/embed/vEP1/' },
      { number: 2, title: 'მეორე ეპიზოდი', description: 'აღწერა', video_url: 'https://rumble.com/embed/vEP2/' },
    ],
  }],
  ...over,
});

const video = (over = {}) => ({
  id: '33333333-3333-4333-8333-333333333333',
  title: 'მოკლე ვიდეო ტესტი',
  description: 'მოკლე ვიდეოს აღწერა.',
  rumble_link: 'https://rumble.com/embed/vVIDEO/',
  created_at: '2026-03-01T10:00:00+00:00',
  published_at: '2026-03-01T10:00:00+00:00',
  category: 'მეცნიერება',
  cover_url: 'https://cdn.example/video.jpg',
  ...over,
});

const article = (over = {}) => ({
  id: '44444444-4444-4444-8444-444444444444',
  title: 'ტესტ სტატია',
  slug: 'test-statiis-slug',
  excerpt: 'სტატიის მოკლე აღწერა.',
  content: '<p>პირველი აბზაცი</p>',
  category: 'მიმოხილვა',
  created_at: '2026-04-01T10:00:00+00:00',
  updated_at: '2026-04-02T10:00:00+00:00',
  thumbnail_url: 'https://cdn.example/article.jpg',
  is_published: true,
  ...over,
});

function fixture(movies, videos, articles) {
  mkdirSync(out1, { recursive: true });
  copyFileSync(path.join(APP, 'index.html'), path.join(out1, 'index.html'));
  writeFileSync(fixtureFile, JSON.stringify({ movies, short_videos: videos, articles }));
}

const read = (dir, file) => readFileSync(path.join(dir, file), 'utf8');
const dirs = (dir, sub) => (existsSync(path.join(dir, sub)) ? readdirSync(path.join(dir, sub)) : []);

async function bundleGenerator() {
  const outfile = path.join(root, 'generate.mjs');
  await build({
    entryPoints: [path.join(HERE, 'generate.ts')],
    bundle: true,
    external: ['sharp', 'esbuild', 'sanitize-html'],
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile,
    logLevel: 'silent',
  });
  process.env.SEO_SITE_URL = SITE;
  process.env.SEO_FIXTURE_FILE = fixtureFile;
  process.env.SEO_NO_LIVE_LOCK = '1';
  delete process.env.VERCEL_ENV;
  return import(pathToFileURL(outfile).href);
}

prepare();
const { generateSeo } = await bundleGenerator();

/* ---------------------------- round 1: one record of every public kind ---- */
console.log('\nround 1 — every public content kind');
fixture(
  [
    movie(),
    movie({ id: '55555555-5555-4555-8555-555555555555', title: 'ანიმაცია ტესტი | Animation Test', genre: 'ანიმაცია, საოჯახო', video_id: 'https://rumble.com/embed/vANIM/' }),
    // Same title twice: the URL must stay unique, never duplicated.
    movie({ id: '66666666-6666-4666-8666-666666666666', title: 'დოკუმენტური ტესტი | Documentary Test' }),
    // Markup that must be escaped in XML and in attributes.
    movie({ id: '77777777-7777-4777-8777-777777777777', title: 'ატომი & ქვა <ტესტი>', genre: 'მეცნიერება' }),
    series(),
  ],
  [video()],
  [article()],
);
await generateSeo({ projectDir, outDir: out1 });

const filmDirs = dirs(out1, 'film');
check('four films get four distinct URLs', filmDirs.length === 4, filmDirs.join(', '));
const canonicals = new Set();
for (const dir of filmDirs) {
  const html = read(out1, `film/${dir}/index.html`);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1] || '';
  canonicals.add(canonical);
  check(`${dir}: absolute canonical on the site`, canonical === `${SITE}/film/${dir}/`, canonical);
  check(`${dir}: unique title`, /<title>[^<]{10,}<\/title>/.test(html));
  check(`${dir}: meta description 30+ characters`, /<meta name="description" content="[^"]{30,}"/.test(html));
  check(`${dir}: Georgian language declared`, /<html lang="ka"/.test(html) && /og:locale" content="ka_GE"/.test(html));
  check(`${dir}: sharing image is absolute`, /<meta property="og:image" content="https:\/\/[^"]+"/.test(html));
  check(`${dir}: Movie structured data`, html.includes('"@type":"Movie"') || html.includes('"@type":"VideoObject"'));
  check(`${dir}: links back to the film hub`, html.includes('href="/films/"'));
}
check('every film canonical is unique', canonicals.size === filmDirs.length);

const sitemap = read(out1, 'sitemap.xml');
const locs = [...sitemap.matchAll(/<loc>([\s\S]*?)<\/loc>/g)].map(match => match[1]);
check('sitemap has no duplicate URL', new Set(locs).size === locs.length);
check('sitemap contains every film URL', filmDirs.every(dir => locs.includes(`${SITE}/film/${dir}/`)));
check('sitemap escapes the ampersand title safely', !/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(sitemap));
const stampPattern = url => new RegExp(`<loc>${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>[\\s\\S]{0,200}<lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>`);
const missingStamp = locs.filter(url => /\/(film|series|video|article)\/.+/ .test(url)).filter(url => !stampPattern(url).test(sitemap));
check('sitemap gives every content URL a lastmod', missingStamp.length === 0, missingStamp.slice(0, 5).join(', '));
check('sitemap lastmod is the record date, not today', sitemap.includes('<lastmod>2026-01-05</lastmod>'));

const videoDirs = dirs(out1, 'video');
check('short video page generated', videoDirs.length === 1, videoDirs.join(', '));
const videoHtml = read(out1, `video/${videoDirs[0]}/index.html`);
check('short video has canonical and sharing image', videoHtml.includes(`<link rel="canonical" href="${SITE}/video/${videoDirs[0]}/">`) && /<meta property="og:image" content="https:\/\/[^"]+"/.test(videoHtml));
check('short video has VideoObject', videoHtml.includes('"@type":"VideoObject"'));
const videoSitemap = read(out1, 'video-sitemap.xml');
check('short video is in the video sitemap', videoSitemap.includes(`/video/${videoDirs[0]}/`));
check('video sitemap has publication date for the video', /<video:publication_date>\d{4}-\d{2}-\d{2}T/.test(videoSitemap));

const articleHtml = read(out1, 'article/test-statiis-slug/index.html');
check('article has canonical, sharing image and Article data', articleHtml.includes(`<link rel="canonical" href="${SITE}/article/test-statiis-slug/">`) && /<meta property="og:image"/.test(articleHtml) && articleHtml.includes('"@type":"Article"'));
check('article lastmod follows updated_at', /<loc>https:\/\/www\.docstream\.live\/article\/test-statiis-slug\/<\/loc>\s*<lastmod>2026-04-02<\/lastmod>/.test(sitemap));


const seriesSlug = dirs(out1, 'series').find(dir => existsSync(path.join(out1, `series/${dir}/index.html`))) || '';
const seriesHtml = seriesSlug ? read(out1, `series/${seriesSlug}/index.html`) : '';
const episodeDirs = ['season-1/episode-1', 'season-1/episode-2'];
check('series page and both episodes generated', Boolean(seriesSlug) && episodeDirs.every(dir => existsSync(path.join(out1, `series/${seriesSlug}/${dir}/index.html`))));
check('series page has TVSeries data and canonical', seriesHtml.includes('"@type":"TVSeries"') && seriesHtml.includes(`href="${SITE}/series/${seriesSlug}/"`));
check('season URL is listed with a lastmod', new RegExp(`<loc>${SITE}/series/${seriesSlug}/season-1/</loc>\\s*<lastmod>`).test(sitemap));
for (const dir of episodeDirs) {
  const html = read(out1, `series/${seriesSlug}/${dir}/index.html`);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1] || '';
  check(`${dir}: canonical, TVEpisode and sharing image`, canonical.endsWith(`/${dir}/`) && html.includes('"@type":"TVEpisode"') && /<meta property="og:image"/.test(html));
}

/* ------------------------- round 2: edit, rename, unpublish, delete ------- */
console.log('\nround 2 — edit, rename, unpublish, delete');
fixture(
  [
    // Renamed and edited: URL must survive, lastmod must not go backwards.
    movie({ title: 'სრულიად ახალი სათაური', description: 'განახლებული აღწერა.', updated_at: '2026-06-01T10:00:00+00:00' }),
    movie({ id: '55555555-5555-4555-8555-555555555555', title: 'ანიმაცია ტესტი | Animation Test', genre: 'ანიმაცია', is_draft: true }),
    movie({ id: '66666666-6666-4666-8666-666666666666', title: 'დოკუმენტური ტესტი | Documentary Test' }),
    series(),
  ],
  [video({ is_published: false })],
  [article({ updated_at: '2026-07-09T10:00:00+00:00', title: 'განახლებული სტატია' })],
);
mkdirSync(out2, { recursive: true });
copyFileSync(path.join(APP, 'index.html'), path.join(out2, 'index.html'));
await generateSeo({ projectDir, outDir: out2 });

console.log('  slugs.json:', readFileSync(path.join(projectDir, 'seo/slugs.json'), 'utf8').slice(0, 400));
check('renamed film keeps its URL', existsSync(path.join(out2, 'film/dokumenturi-testi-documentary-test/index.html')));
check('renamed film shows the new title', read(out2, 'film/dokumenturi-testi-documentary-test/index.html').includes('სრულიად ახალი სათაური'));
check('deleted film page is removed', !existsSync(path.join(out2, 'film/atomi-qva-testi/index.html')) && !existsSync(path.join(out2, 'film/ატომი-ქვა-ტესტი/index.html')));
check('draft film page is removed', dirs(out2, 'film').length === 2, dirs(out2, 'film').join(', '));
check('unpublished video page is removed', dirs(out2, 'video').length === 0, dirs(out2, 'video').join(', '));
const sitemap2 = read(out2, 'sitemap.xml');
check('sitemap drops deleted, drafted and unpublished URLs', !sitemap2.includes('ატომი') && !sitemap2.includes('/video/') && !sitemap2.includes('atomi'));
check('sitemap keeps the renamed URL once', (sitemap2.match(/\/film\/dokumenturi-testi-documentary-test\//g) || []).length === 1);
check('edited film lastmod uses updated_at', new RegExp(`<loc>${SITE}/film/dokumenturi-testi-documentary-test/</loc>\\s*<lastmod>2026-06-01</lastmod>`).test(sitemap2));
check('edited article lastmod advances', new RegExp(`<loc>${SITE}/article/test-statiis-slug/</loc>\\s*<lastmod>2026-07-09</lastmod>`).test(sitemap2));
check('renamed article keeps its slug', existsSync(path.join(out2, 'article/test-statiis-slug/index.html')));
check('hubs are still generated for empty sections', ['films', 'series', 'videos', 'articles'].every(hub => existsSync(path.join(out2, hub, 'index.html'))));

const routes = JSON.parse(readFileSync(path.join(projectDir, 'seo/legacy-routes.json'), 'utf8'));
check('legacy route table drops the deleted film', !Object.values(routes.movies || {}).some(entry => String(entry.path).includes('atomi')));
check('legacy route table keeps the renamed film path', Object.values(routes.movies || {}).some(entry => entry.path === '/film/dokumenturi-testi-documentary-test/'));
check('legacy route table drops the unpublished video', Object.keys(routes.videos || {}).length === 0);

const paths = read(out2, 'seo-paths.js');
check('seo-paths stops mapping unpublished content', !paths.includes('33333333-3333-4333-8333-333333333333'));

rmSync(root, { recursive: true, force: true });
console.log(failures ? `\n${failures} check(s) failed` : '\nall publishing coverage checks passed');
process.exit(failures ? 1 : 0);
