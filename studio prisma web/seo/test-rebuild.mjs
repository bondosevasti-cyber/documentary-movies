/**
 * Test the rebuild endpoint in isolation: a local HTTP server stands in for the
 * Vercel Deploy Hook, so no real deployment is created and no credential is
 * needed. Proves the secret check, the method guard, the coalescing window and
 * that the hook is called exactly once per burst.
 *
 * Run with: npm run seo:test
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HANDLER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'api', 'rebuild.js');
let failures = 0;
function check(label, condition, detail = '') {
  if (condition) console.log(`  PASS  ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

let hookHits = 0;
const server = http.createServer((req, res) => {
  hookHits += 1;
  res.statusCode = 200;
  res.end('ok');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const hookUrl = `http://127.0.0.1:${server.address().port}/hook`;

const handler = (await import(pathToFileURL(HANDLER).href)).default;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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
async function call({ method = 'POST', headers = {} } = {}) {
  const res = mockRes();
  await handler({ method, headers, query: {} }, res);
  return res;
}

const SECRET = 'test-secret-not-real';

console.log('\nrebuild endpoint');
delete process.env.DEPLOY_HOOK_URL;
delete process.env.REBUILD_SECRET;
const unconfigured = await call({ headers: { 'x-rebuild-secret': SECRET } });
check('fails closed when unconfigured', unconfigured.statusCode === 503);
check('never calls the hook when unconfigured', hookHits === 0);

process.env.DEPLOY_HOOK_URL = hookUrl;
process.env.REBUILD_SECRET = SECRET;

const noSecret = await call();
check('rejects missing secret', noSecret.statusCode === 401);
const wrongSecret = await call({ headers: { 'x-rebuild-secret': 'wrong' } });
check('rejects wrong secret', wrongSecret.statusCode === 401);
check('no hook call for rejected requests', hookHits === 0);

const put = await call({ method: 'PUT', headers: { 'x-rebuild-secret': SECRET } });
check('rejects unsupported method', put.statusCode === 405);

const first = await call({ headers: { 'x-rebuild-secret': SECRET } });
check('triggers the deploy hook', first.statusCode === 200 && first.payload?.triggered === true);
check('hook called once', hookHits === 1, `hits: ${hookHits}`);

const burst = await Promise.all([
  call({ headers: { 'x-rebuild-secret': SECRET } }),
  call({ headers: { 'x-rebuild-secret': SECRET } }),
  call({ headers: { 'x-rebuild-secret': SECRET } }),
]);
check('coalesces a burst inside the window', burst.every(r => r.statusCode === 202), burst.map(r => r.statusCode).join(','));
check('burst produced no extra deployment', hookHits === 1, `hits: ${hookHits}`);
check('cooldown reports a retry delay', Number(burst[0].payload?.retryAfterSeconds) > 0);

// A zero cooldown must allow the next change to deploy again.
process.env.REBUILD_COOLDOWN_SECONDS = '0';
const freshHandler = (await import(`${pathToFileURL(HANDLER).href}?cooldown=0`)).default;
const res2 = mockRes();
await freshHandler({ method: 'GET', headers: { 'x-rebuild-secret': SECRET }, query: {} }, res2);
check('accepts GET for webhook-style triggers', res2.statusCode === 200 && hookHits === 2, `hits: ${hookHits}`);

check('response is not cacheable', String(first.headers['cache-control'] || '').includes('no-store'));
check('endpoint is not indexable', String(first.headers['x-robots-tag'] || '').includes('noindex'));

server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall rebuild checks passed');
process.exit(failures ? 1 : 0);
