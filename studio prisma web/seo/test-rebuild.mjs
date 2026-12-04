/**
 * Rebuild endpoint tests — isolated, no real deployment and no credentials.
 *
 * Two local HTTP servers stand in for the outside world:
 *   - "supabase" implements just enough PostgREST for rebuild_queue (read,
 *     upsert, conditional update) including the compare-and-set used to claim
 *     a build;
 *   - "hook" counts Vercel Deploy Hook calls and can be told to fail.
 *
 * Every scenario uses its own handler instance with an injected clock, so
 * cooldown behaviour is proven without waiting five minutes.
 *
 * Run with: npm run seo:test
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HANDLER = path.join(HERE, '..', 'api', 'rebuild.js');
const { createRebuildHandler, createMemoryState } = await import(pathToFileURL(HANDLER).href);

let failures = 0;
function check(label, condition, detail = '') {
  if (condition) console.log(`  PASS  ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

/* ------------------------------------------------------- fake services -- */

let hookHits = 0;
let hookFails = false;
const hookServer = http.createServer((req, res) => {
  hookHits += 1;
  res.statusCode = hookFails ? 500 : 200;
  res.end(hookFails ? 'nope' : 'ok');
});
await new Promise(resolve => hookServer.listen(0, '127.0.0.1', resolve));
const hookUrl = `http://127.0.0.1:${hookServer.address().port}/hook`;

let row = null;
const supabaseServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = body => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null;

  if (url.pathname !== '/rest/v1/rebuild_queue') return send({ error: 'unknown' });

  if (req.method === 'GET') return send(row ? [row] : []);

  if (req.method === 'POST') {
    const incoming = Array.isArray(body) ? body[0] : body;
    row = { ...(row || {}), ...incoming };
    res.statusCode = 201;
    return send([row]);
  }

  if (req.method === 'PATCH') {
    await new Promise(resolve => setTimeout(resolve, 8)); // make races visible
    const lastFilter = url.searchParams.get('last_trigger_at');
    const matches = lastFilter === null
      ? Boolean(row)
      : lastFilter === 'is.null'
        ? row && row.last_trigger_at === null
        : row && row.last_trigger_at !== null && String(row.last_trigger_at) === decodeURIComponent(lastFilter.slice(3));
    if (!matches) return send([]);
    row = { ...row, ...body };
    return send([row]);
  }

  res.statusCode = 405;
  return send({ error: 'method' });
});
await new Promise(resolve => supabaseServer.listen(0, '127.0.0.1', resolve));
const supabaseUrl = `http://127.0.0.1:${supabaseServer.address().port}`;

const SECRET = 'test-secret-not-real';

function reset({ lastTrigger = null, pending = false } = {}) {
  row = { id: 1, pending, pending_since: null, last_trigger_at: lastTrigger, last_result: 'idle', last_event: null };
  hookHits = 0;
  hookFails = false;
}

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    payload: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.payload = body; return this; },
  };
}

function makeHandler({ env = {}, clock = { t: Date.parse('2026-12-04T10:00:00Z') }, state } = {}) {
  const handler = createRebuildHandler({
    env: {
      DEPLOY_HOOK_URL: hookUrl,
      REBUILD_SECRET: SECRET,
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
      REBUILD_COOLDOWN_SECONDS: '300',
      ...env,
    },
    now: () => clock.t,
    state,
  });
  return { handler, clock };
}

async function call(handler, { method = 'POST', headers = {}, query = {}, body, url = '/api/rebuild' } = {}) {
  const res = mockRes();
  await handler({ method, headers, query, body, url }, res);
  return res;
}

const auth = { 'x-rebuild-secret': SECRET };

/* ---------------------------------------------------------- scenarios -- */

console.log('\nrebuild endpoint — configuration and auth');
{
  const { handler } = makeHandler({ env: { REBUILD_SECRET: '', DEPLOY_HOOK_URL: '' } });
  const res = await call(handler, { headers: auth });
  check('fails closed when unconfigured', res.statusCode === 503);
  check('never calls the hook when unconfigured', hookHits === 0);
}
{
  reset();
  const { handler } = makeHandler();
  const none = await call(handler);
  check('rejects missing secret', none.statusCode === 401);
  const wrong = await call(handler, { headers: { 'x-rebuild-secret': 'wrong' } });
  check('rejects wrong secret', wrong.statusCode === 401);
  check('rejected requests never reach the hook', hookHits === 0);
  const put = await call(handler, { method: 'PUT', headers: auth });
  check('rejects unsupported method', put.statusCode === 405);
  check('rejected method never marks pending', row.pending === false);
}

console.log('\nrebuild endpoint — durable queue');
{
  reset();
  const { handler } = makeHandler();
  const first = await call(handler, { headers: auth, body: { type: 'INSERT', table: 'movies' } });
  check('a publish event triggers the build', first.statusCode === 200 && first.payload?.triggered === true);
  check('hook called exactly once', hookHits === 1, `hits: ${hookHits}`);
  check('queue is durable-backed', first.payload?.storage === 'durable');
  check('pending cleared after a successful trigger', row.pending === false);
  check('last result recorded', row.last_result === 'triggered', row.last_result);

  const burst = await Promise.all([
    call(handler, { headers: auth, body: { type: 'UPDATE', table: 'movies' } }),
    call(handler, { headers: auth, body: { type: 'UPDATE', table: 'episodes' } }),
    call(handler, { headers: auth, body: { type: 'DELETE', table: 'articles' } }),
  ]);
  check('burst inside the window is queued, not lost', burst.every(r => r.statusCode === 202 && r.payload?.pending === true), burst.map(r => `${r.statusCode}:${r.payload?.pending}`).join(','));
  check('burst produced no extra deployment', hookHits === 1, `hits: ${hookHits}`);
  check('queued event stays pending', row.pending === true);
  check('cooldown reports a retry delay', Number(burst[0].payload?.retryAfterSeconds) > 0);

  const early = await call(handler, { method: 'GET', headers: auth, query: { drain: '1' }, url: '/api/rebuild?drain=1' });
  check('drain before the cooldown ends does not deploy', early.statusCode === 202 && hookHits === 1);
}

{
  reset();
  const { handler, clock } = makeHandler();
  await call(handler, { headers: auth });
  await call(handler, { headers: auth, body: { type: 'UPDATE', table: 'movies' } });
  check('second change queued while cooling down', row.pending === true);

  clock.t += 301_000;
  const drained = await call(handler, { method: 'GET', headers: auth, query: { drain: '1' }, url: '/api/rebuild?drain=1' });
  check('the queued change eventually deploys', drained.statusCode === 200 && drained.payload?.triggered === true, String(drained.statusCode));
  check('exactly one deployment for the trailing drain', hookHits === 2, `hits: ${hookHits}`);
  check('pending is clear again', row.pending === false);

  const idle = await call(handler, { method: 'GET', headers: auth, query: { drain: '1' }, url: '/api/rebuild?drain=1' });
  check('an idle drain does nothing', idle.statusCode === 200 && idle.payload?.triggered === false && hookHits === 2,
    `${idle.statusCode} ${JSON.stringify(idle.payload)} hits:${hookHits} row:${JSON.stringify(row)}`);
}

console.log('\nrebuild endpoint — failure and concurrency');
{
  reset();
  const { handler, clock } = makeHandler();
  clock.t += 0;
  hookFails = true;
  const failed = await call(handler, { headers: auth, body: { type: 'UPDATE', table: 'movies' } });
  check('hook failure is reported', failed.statusCode === 502 && failed.payload?.ok === false);
  check('failed change is put back in the queue', row.pending === true);
  check('failed claim does not block the retry', row.last_trigger_at === null, String(row.last_trigger_at));

  hookFails = false;
  const retry = await call(handler, { headers: auth, body: { type: 'UPDATE', table: 'movies' } });
  check('retry after a failure deploys', retry.statusCode === 200 && retry.payload?.triggered === true);
  check('retry reached the hook', hookHits === 2, `hits: ${hookHits}`);
}

{
  reset({ pending: true, lastTrigger: null });
  const { handler } = makeHandler({ env: { REBUILD_COOLDOWN_SECONDS: '0' } });
  const [a, b] = await Promise.all([
    call(handler, { method: 'GET', headers: auth, query: { drain: '1' }, url: '/api/rebuild?drain=1' }),
    call(handler, { method: 'GET', headers: auth, query: { drain: '1' }, url: '/api/rebuild?drain=1' }),
  ]);
  const triggered = [a, b].filter(r => r.payload?.triggered === true).length;
  check('concurrent drains deploy once', triggered === 1, `triggered: ${triggered}`);
  check('concurrent drains call the hook once', hookHits === 1, `hits: ${hookHits}`);
}

console.log('\nrebuild endpoint — environment guards');
{
  reset();
  const { handler } = makeHandler({ env: { VERCEL_ENV: 'preview' } });
  const blocked = await call(handler, { headers: auth, body: { type: 'INSERT', table: 'movies' } });
  check('a preview deployment cannot rebuild production', blocked.statusCode === 403);
  check('blocked preview call never reaches the hook', hookHits === 0);
  check('blocked preview call never marks pending', row.pending === false);

  const { handler: allowed } = makeHandler({ env: { VERCEL_ENV: 'preview', ALLOW_PREVIEW_REBUILD: '1' } });
  const ok = await call(allowed, { headers: auth, body: { type: 'INSERT', table: 'movies' } });
  check('explicit opt-in allows a preview trigger', ok.statusCode === 200 && hookHits === 1);
}

{
  reset();
  const state = createMemoryState();
  const { handler } = makeHandler({ env: { SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' }, state });
  const res = await call(handler, { headers: auth });
  check('falls back to the in-memory queue without Supabase', res.statusCode === 200 && res.payload?.storage === 'memory');
  check('memory mode reports its storage in every response', res.payload?.storage === 'memory');
}

console.log('\nrebuild endpoint — payload safety and headers');
{
  reset();
  const { handler } = makeHandler();
  const res = await call(handler, {
    headers: auth,
    body: { type: 'UPDATE', table: 'movies', record: { id: 'secret-row', title: 'Private draft', is_published: false } },
  });
  const text = JSON.stringify(res.payload);
  check('only the event class is stored', row.last_event === 'update:movies', String(row.last_event));
  check('row contents are never echoed or stored', !text.includes('Private draft') && !text.includes('secret-row') && !JSON.stringify(row).includes('Private draft'));
  check('response is not cacheable', String(res.headers['cache-control'] || '').includes('no-store'));
  check('endpoint is not indexable', String(res.headers['x-robots-tag'] || '').includes('noindex'));
  check('secret is never echoed back', !text.includes(SECRET));
}

hookServer.close();
supabaseServer.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall rebuild checks passed');
process.exit(failures ? 1 : 0);
