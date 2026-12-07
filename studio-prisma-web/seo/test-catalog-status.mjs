import assert from 'node:assert/strict';
import {readFile, mkdtemp, symlink, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {build} from 'esbuild';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const admin = await readFile(path.resolve(app, '../admin.html'), 'utf8');
const submit = admin.slice(admin.indexOf("document.getElementById('movie-form').onsubmit ="), admin.indexOf('// --- VIDEOS LOGIC ---'));
// Execute the actual submit handler against an isolated in-memory persistence boundary.
for (const type of ['movie', 'series']) {
  for (const editing of [true, false]) {
    for (const checked of [false, true]) {
      let saved;
      const elements = {};
      const element = id => elements[id] ||= {dataset: {}};
      const form = new Proxy({}, {get: (target, name) => target[name] ||= {value: '', checked: false}});
      form.content_type.value = type;
      form.is_coming_soon.checked = checked;
      form.movie_id.value = 'fixture';
      const seasons = [{number: 1, episodes: [{number: 1, video_url: 'https://rumble.com/embed/fixture/'}]}];
      const db = {from: table => {
        assert.equal(table, 'movies');
        return {
          update(data) {saved = structuredClone(data); return {eq: async () => ({error: null})};},
          async insert(rows) {saved = structuredClone(rows[0]); return {error: null};},
        };
      }};
      const context = vm.createContext({
        document: {getElementById: element, querySelector: () => ({value: '16:9'})},
        existingPosterUrl: null, existingCoverUrl: null, existingCardUrl: null, existingTitleImageUrl: null,
        posterCropper: null, coverCropper: null, cardCropper: null,
        uploadTitleArt: async () => null, prepareRumbleUrl: value => value,
        EpisodeArtwork: {commit: async value => value}, readSeriesEditor: () => seasons,
        _supabase: db, isEditing: editing, resetForm() {},
        currentX: 50, currentY: 50, currentCardX: 50, currentCardY: 50,
      });
      vm.runInContext(submit, context);
      await element('movie-form').onsubmit({preventDefault() {}, target: form});
      assert.equal(element('movie-save-status').dataset.state, 'success', element('movie-save-status').textContent);
      assert.equal(saved.is_coming_soon, checked, `${type}: explicit status must survive save with empty main video`);
      if (type === 'series') assert.equal(saved.seasons[0].episodes[0].video_url, seasons[0].episodes[0].video_url);
      // The edit form reads exactly this persisted flag when reopened.
      assert.ok(admin.includes("form['is_coming_soon'].checked = movie.is_coming_soon;"));
    }
  }
}

const root = await mkdtemp(path.join(tmpdir(), 'docstream-status-'));
try {
  await symlink(path.join(app, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  const output = path.join(root, 'render.mjs');
  await build({entryPoints: [path.join(app, 'seo/home-render.tsx')], outfile: output,
    bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic',
    loader: {'.css': 'empty'}, plugins: [{name: 'raw-config', setup(builder) {
      builder.onResolve({filter: /\?raw$/}, args => ({path: path.resolve(args.resolveDir, args.path.slice(0, -4)), namespace: 'raw'}));
      builder.onLoad({filter: /.*/, namespace: 'raw'}, async args => ({contents: await readFile(args.path, 'utf8'), loader: 'text'}));
    }}]});
  const {renderHome, mapCatalogRows} = await import(pathToFileURL(output));
  const rows = ['movie', 'series'].flatMap(type => Array.from({length: 14}, (_, i) => ({
    id: `${type}-${i}`, title: `${type}-${i}`, content_type: type, is_coming_soon: false,
  })));
  rows.push({id: 'upcoming', title: 'upcoming', is_coming_soon: true});
  const items = mapCatalogRows(rows, 'Movies');
  const html = renderHome({items, categories: []});
  const rail = title => html.match(new RegExp(`<section class="content-rail[^\"]*" aria-label="${title}">([\\s\\S]*?)</section>`))?.[1] || '';
  for (const [title, prefix, archive] of [['ახლად დამატებული ფილმები', 'movie', 'ფილმები'], ['ახალი სერიალები', 'series', 'სერიალები']]) {
    assert.equal((rail(title).match(/class="media-card"/g) || []).length, 12);
    assert.ok(rail(title).includes(prefix + '-0'));
    assert.ok(!rail(title).includes(prefix + '-12'));
    assert.ok(rail(archive).includes(prefix + '-12') && rail(archive).includes(prefix + '-13'));
    assert.ok(!rail(title).includes('upcoming'));
  }
  assert.ok(rail('მალე დაემატება').includes('upcoming'));
  for (const [tab, prefix] of [['Movies', 'movie'], ['TV Series', 'series']]) {
    globalThis.location = new URL('https://fixture.invalid/?section=' + encodeURIComponent(tab));
    const page = renderHome({items, categories: []});
    const grid = page.slice(page.indexOf('class="cinema-grid"'));
    assert.ok(grid.includes(prefix + '-0') && grid.includes(prefix + '-13'), 'standard catalogue retains both recent and older records');
    assert.ok(!grid.includes('upcoming'), 'announcements must not leak into the standard grid');
  }
  delete globalThis.location;
  assert.equal(items.find(item => item.id === 'Movies:movie-0').playable, false, 'unchecking status must not invent playback availability');
  console.log('PASS: 8 isolated admin saves; episode sources preserved; 12 recent per type; older catalogue retained; upcoming isolated; missing video remains unplayable');
} finally {
  delete globalThis.location;
  await rm(root, {recursive: true, force: true});
}
