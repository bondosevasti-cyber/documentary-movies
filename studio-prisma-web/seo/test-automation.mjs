/**
 * End-to-end test of the automatic SEO pipeline against an isolated fixture.
 *
 * Nothing is written to the real catalogue and nothing is deployed: the
 * generator is bundled with esbuild and run twice against a temporary project
 * directory, first with fresh content and then with an edit, an unpublish and a
 * deletion, so URL stability and removals are proven rather than assumed.
 *
 * Run with: npm run seo:test
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, copyFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.dirname(HERE);
const REPO = path.dirname(APP);
const SITE = 'https://www.docstream.live';

let failures = 0;
function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const root = mkdtempSync(path.join(tmpdir(), 'docstream-seo-'));
const projectDir = path.join(root, 'studio');
const fixtureFile = path.join(root, 'fixture.json');

function prepare() {
  mkdirSync(path.join(projectDir, 'seo','fonts'), { recursive: true });
  copyFileSync(path.join(HERE,'fonts/NotoSansGeorgian.ttf'),path.join(projectDir,'seo/fonts/NotoSansGeorgian.ttf'));
  symlinkSync(path.join(APP,'node_modules'),path.join(root,'node_modules'),'dir');
  writeFileSync(path.join(root, 'watch_movie.html'), readFileSync(path.join(REPO, 'watch_movie.html')));
  symlinkSync(path.join(APP,'src'),path.join(projectDir,'src'),'dir');
  copyFileSync(path.join(APP,'brand.ts'),path.join(projectDir,'brand.ts'));
  copyFileSync(path.join(HERE,'home-render.tsx'),path.join(projectDir,'seo/home-render.tsx'));
  writeFileSync(path.join(projectDir, 'seo', 'slugs.json'), '{}\n');
  writeFileSync(path.join(projectDir, 'seo', 'titles-ka.json'), JSON.stringify({ 'test-series': 'სატესტო სერიალი' }));
}

const movie = (over = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  title: 'ტესტ ფილმი | Test Movie',
  description: 'პირველი ტესტური აღწერა დოკუმენტური ფილმისთვის.',
  content_type: 'movie',
  created_at: '2026-01-05T10:00:00+00:00',
  release_year: '2020',
  duration: '1h 20m',
  video_id: 'https://rumble.com/embed/v123abc/',
  cover_url: 'https://cdn.example/cover.jpg',
  genre: 'ბუნება, მეცნიერება',
  search_tags: 'ბუნება\nმეცნიერება\nდოკუმენტური',
  ...over,
});

const series = (over = {}) => ({
  id: '22222222-2222-4222-8222-222222222222',
  title: 'Test Series',
  description: 'სატესტო სერიალის აღწერა.',
  content_type: 'series',
  created_at: '2026-02-01T10:00:00+00:00',
  release_year: '2021',
  cover_url: 'https://cdn.example/series.jpg',
  seasons: [
    {
      number: 1,
      episodes: [
        { number: 1, title: 'ეპიზოდი ერთი', description: 'აღწერა', video_url: 'https://rumble.com/embed/vEP1/' },
        { number: 2, title: 'ეპიზოდი ორი' },
      ],
    },
  ],
  ...over,
});

const video = (over = {}) => ({
  id: '33333333-3333-4333-8333-333333333333',
  title: 'ტესტ ვიდეო',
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
  content: '<p>პირველი აბზაცი</p><script>alert(1)</script><p onclick="x()">მეორე</p><a href="jav&#x61;script:alert(1)">unsafe link</a><img src="data:text/html,bad" onerror="alert(1)"><svg><a href="javascript:alert(1)">bad</a></svg>',
  category: 'მიმოხილვა',
  created_at: '2026-04-01T10:00:00+00:00',
  updated_at: '2026-04-02T10:00:00+00:00',
  thumbnail_url: 'https://cdn.example/article.jpg',
  is_published: true,
  ...over,
});

function fixture(movies, videos, articles) {
  mkdirSync(path.join(projectDir,'dist'),{recursive:true});
  writeFileSync(path.join(projectDir,'dist/index.html'),readFileSync(path.join(APP,'index.html')));
  writeFileSync(fixtureFile, JSON.stringify({
    movies,
    short_videos: videos,
    articles,
    // The owner can replace the homepage branding image from the admin panel.
    site_settings: [{ id: 1, home_brand_image_url: 'https://cdn.example/home-brand-1200x630.png' }],
  }));
}

const read = (file) => readFileSync(path.join(projectDir, 'dist', file), 'utf8');
const dirs = (dir) => (existsSync(path.join(projectDir, 'dist', dir)) ? readdirSync(path.join(projectDir, 'dist', dir)) : []);

async function bundleGenerator() {
  const outfile = path.join(root, 'generate.mjs');
  await build({
    entryPoints: [path.join(HERE, 'generate.ts')],
    bundle: true,
    external:['sharp','esbuild','sanitize-html'],
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile,
    logLevel: 'silent',
  });
  process.env.SEO_SITE_URL = SITE;
  process.env.SEO_FIXTURE_FILE = fixtureFile;
  process.env.SEO_NO_LIVE_LOCK = '1';
  return import(pathToFileURL(outfile).href);
}

prepare();
const { generateSeo } = await bundleGenerator();

/* ------------------------------------------------ round 1: fresh catalogue */
console.log('\nround 1 — new content');
fixture(
  [movie(), series(), movie({ id: '99999999-9999-4999-8999-999999999999', title: 'დრაფტი ფილმი', is_draft: true })],
  [video(), video({ id: '33333333-3333-4333-8333-333333333334', title: 'ვიდეო ფლეერის გარეშე', rumble_link: null })],
  [article(), article({ id: '44444444-4444-4444-8444-444444444445', title: 'დრაფტი სტატია', slug: 'draft-article', is_published: false })],
);
await generateSeo({ projectDir, outDir: path.join(projectDir, 'dist') });

const homeHtml = read('index.html');
check('home contains real HTML catalogue and canonical links',homeHtml.includes('/film/test-filmi-test-movie/') && homeHtml.includes('ტესტ ფილმი') && homeHtml.includes('<h1'));
check('home uses the admin brand image for sharing',homeHtml.includes('<meta property="og:image" content="https://cdn.example/home-brand-1200x630.png"') && homeHtml.includes('<meta name="twitter:image" content="https://cdn.example/home-brand-1200x630.png"'));
check('home declares primaryImageOfPage for the brand image',homeHtml.includes('"primaryImageOfPage"') && homeHtml.includes('https://cdn.example/home-brand-1200x630.png'));
check('private title excluded from home bootstrap',!homeHtml.includes('დრაფტი ფილმი'));
check('no synthetic video upload date',!read('film/test-filmi-test-movie/index.html').includes('\"uploadDate\"'));
check('movie page generated', existsSync(path.join(projectDir, 'dist/film/test-filmi-test-movie/index.html')));
check('draft movie excluded', dirs('film').length === 1, `film pages: ${dirs('film').join(', ')}`);
check('series page generated', existsSync(path.join(projectDir, 'dist/series/test-series/index.html')));
check('curated Georgian title applied', readFileSync(path.join(projectDir, 'dist/series/test-series/index.html'), 'utf8').includes('სატესტო სერიალი'));
check('episode page generated', existsSync(path.join(projectDir, 'dist/series/test-series/season-1/episode-1/index.html')));
check('empty episode remains outside sitemap', existsSync(path.join(projectDir, 'dist/series/test-series/season-1/episode-2/index.html')) && read('series/test-series/season-1/episode-2/index.html').includes('content="noindex,follow"'));
check('video pages generated', dirs('video').length === 2, `video pages: ${dirs('video').join(', ')}`);
check('article page uses stored slug', existsSync(path.join(projectDir, 'dist/article/test-statiis-slug/index.html')));
check('draft article excluded', dirs('article').length === 1, `article pages: ${dirs('article').join(', ')}`);
check('hubs generated', ['films', 'series', 'videos', 'articles'].every(hub => existsSync(path.join(projectDir, 'dist', hub, 'index.html'))));

const articleHtml = read('article/test-statiis-slug/index.html');
check('article content kept', articleHtml.includes('პირველი აბზაცი'));
check('article script stripped', !articleHtml.includes('<script>alert(1)</script>'));
check('article inline handler stripped', !articleHtml.includes('onclick="x()"'));
check('entity-obfuscated protocols, inline handlers and SVG are removed',!articleHtml.includes('&#x61;') && !articleHtml.includes('data:text/html') && !articleHtml.includes('<svg') && !articleHtml.includes('onerror='));
check('article canonical', articleHtml.includes(`<link rel="canonical" href="${SITE}/article/test-statiis-slug/">`));
check('article JSON-LD Article', articleHtml.includes('"@type":"Article"') && articleHtml.includes('"dateModified":"2026-04-02T10:00:00Z"'));

const movieHtml = read('film/test-filmi-test-movie/index.html');
check('movie title format', movieHtml.includes('<title>ტესტ ფილმი (2020) — ფილმი ქართულად | DocStream</title>'));
check('movie topics rendered', movieHtml.includes('seo-tag-list') && movieHtml.includes('მეცნიერება'));
check('movie page has WebPage primary image', movieHtml.includes('"@type":"WebPage"') && movieHtml.includes('primaryImageOfPage'));

const imageSitemap = read('image-sitemap.xml');
check('image sitemap has titled image', imageSitemap.includes('<image:title>') && imageSitemap.includes('cdn.example/cover.jpg'));
check('favicon declarations use the generated set', movieHtml.includes('/favicon.ico') && movieHtml.includes('/favicon-48x48.png'));
const videoPageHtml = read(`video/${dirs('video')[0]}/index.html`);
check('video page renders an eager player', videoPageHtml.includes('class="sv-player"') && videoPageHtml.includes('<iframe'));
check('video page lists related rails', videoPageHtml.includes('მსგავსი ვიდეოები') && videoPageHtml.includes('პოპულარული ვიდეოები'));

const sitemap = read('sitemap.xml');
check('sitemap has movie url', sitemap.includes(`${SITE}/film/test-filmi-test-movie/`));
check('sitemap has video url', sitemap.includes(`${SITE}/video/`));
check('sitemap has article url', sitemap.includes(`${SITE}/article/test-statiis-slug/`));
check('sitemap has hubs', sitemap.includes(`${SITE}/videos/`) && sitemap.includes(`${SITE}/articles/`));
check('sitemap excludes drafts', !sitemap.includes('draft') && !sitemap.includes('დრაფტი'));

const videoSitemap = read('video-sitemap.xml');
check('video sitemap lists playable video', videoSitemap.includes('vVIDEO'));
check('video sitemap skips player-less video', !videoSitemap.includes('ვიდეო ფლეერის გარეშე'));
check('video sitemap has publication date', videoSitemap.includes('<video:publication_date>2026-03-01T10:00:00Z</video:publication_date>'));

const paths = read('seo-paths.js');
check('seo-paths maps video ids', paths.includes('33333333-3333-4333-8333-333333333333'));
check('seo-paths maps article ids', paths.includes('44444444-4444-4444-8444-444444444444'));
check('slug lock recorded', readFileSync(path.join(projectDir, 'seo/slugs.json'), 'utf8').includes('test-filmi'));

/* ------------------------------- round 2: rename, unpublish, delete, re-run */
console.log('\nround 2 — edit, unpublish, delete');
fixture(
  [movie({ title: 'სრულიად ახალი სათაური', description: 'განახლებული აღწერა.' })],
  [video({ title: 'განახლებული ვიდეო', is_published: false })],
  [],
);
mkdirSync(path.join(projectDir,'dist2'),{recursive:true});
copyFileSync(path.join(APP,'index.html'),path.join(projectDir,'dist2/index.html'));
await generateSeo({ projectDir, outDir: path.join(projectDir, 'dist2') });

const out2 = (file) => path.join(projectDir, 'dist2', file);
check('renamed title keeps the old URL', existsSync(out2('film/test-filmi-test-movie/index.html')));
check('renamed title updates the page title', readFileSync(out2('film/test-filmi-test-movie/index.html'), 'utf8').includes('სრულიად ახალი სათაური'));
check('unpublished video disappears', !existsSync(out2('video')) || readdirSync(path.join(projectDir, 'dist2/video')).length === 0);
check('deleted article disappears', !existsSync(out2('article')) || readdirSync(path.join(projectDir, 'dist2/article')).length === 0);
check('article hub still generated', existsSync(out2('articles/index.html')));
const sitemap2 = readFileSync(out2('sitemap.xml'), 'utf8');
check('sitemap drops unpublished video', !sitemap2.includes('/video/'));
check('sitemap keeps stable movie URL', sitemap2.includes(`${SITE}/film/test-filmi-test-movie/`));

console.log('\nproduction — live artifact and incomplete catalogue protection');
writeFileSync(path.join(root, 'supabase-config.js'), "const SUPABASE_URL = 'https://public.test';const SUPABASE_KEY = 'public-test';");
process.env.VERCEL_ENV = 'production';
process.env.SUPABASE_URL = 'https://server.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'isolated-service-role';
delete process.env.SEO_FIXTURE_FILE;
const realFetch = globalThis.fetch;
const requests = [];
const revision = '12345678-1234-4234-8234-123456789012';
let failingTable = '';
globalThis.fetch = async (input) => {
  const url = String(input); requests.push(url);
  if (url.includes('/rpc/')) return new Response(JSON.stringify(revision));
  const table = new URL(url).pathname.split('/').pop();
  if (table === failingTable) return new Response('unavailable', {status:503});
  return new Response(JSON.stringify({movies:[movie(),series()],short_videos:[video()],articles:[article()]}[table] || []));
};
try {
  const output = path.join(projectDir, 'production');
  mkdirSync(output,{recursive:true});
  copyFileSync(path.join(APP,'index.html'),path.join(output,'index.html'));
  await generateSeo({projectDir,outDir:output});
  check('revision read before content', requests[0].includes('/rpc/docstream_build_revision'));
  check('live marker contains only the captured UUID', readFileSync(path.join(output,'rebuild-version.json'),'utf8') === JSON.stringify({revision}));
  const indexSnapshot = JSON.parse(readFileSync(path.join(output,'indexnow-snapshot.json'),'utf8'));
  check('IndexNow snapshot tied to live revision', indexSnapshot.revision === revision && Number.isSafeInteger(indexSnapshot.generation));
  check('IndexNow omits noindex, admin and private routes', Object.keys(indexSnapshot.pages).every(route => {
    const file = path.join(output, route.slice(1), route.endsWith('/') ? 'index.html' : '');
    return !route.includes('admin') && !readFileSync(file,'utf8').includes('content="noindex,follow"');
  }));
  check('IndexNow includes canonical content hashes', /^[a-f0-9]{64}$/.test(indexSnapshot.pages['/film/test-filmi-test-movie/']));
  for (const table of ['short_videos','articles']) {
    failingTable = table;
    const failedOutput = path.join(projectDir,`failed-${table}`);
    let rejected = false;
    try { await generateSeo({projectDir,outDir:failedOutput}); } catch { rejected = true; }
    check(`${table} outage fails build without a publication marker`,rejected && !existsSync(path.join(failedOutput,'rebuild-version.json')));
  }
} finally {
  globalThis.fetch = realFetch;
  delete process.env.VERCEL_ENV;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
}

rmSync(root, { recursive: true, force: true });

console.log(failures ? `\n${failures} check(s) failed` : '\nall automation checks passed');
process.exit(failures ? 1 : 0);
