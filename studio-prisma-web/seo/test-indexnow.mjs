import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { createIndexNowHandler } from '../api/indexnow.js';
import { drainIndexNow, indexNowPath } from '../server/indexnow-worker.js';
import { canonicalRequest } from '../server/rebuild-auth.js';

const env = {
  VERCEL_ENV: 'production', INDEXNOW_AUTO: '1', REBUILD_SECRET: 'isolated-test-secret-long-enough-to-sign',
  SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'local-test-key',
};
const snapshot = {generation: 12, revision: 'fixture', pages: {'/': 'a', '/film/changed/': 'b'}};
const items = [
  {path: '/film/changed/', removed: false},
  {path: '/film/removed/', removed: true},
  {path: '/film/private/', removed: true},
  {path: '/admin.html', removed: false},
];
let finish, wire, claims = 0, providerStatus = 202;
const mock = async (url, opts) => {
  const href = String(url);
  if (href.endsWith('/indexnow-snapshot.json')) return Response.json(snapshot);
  if (href.endsWith('/docstream_claim_indexnow')) {
    claims++;
    const body = JSON.parse(opts.body);
    assert.equal(body.p_generation, snapshot.generation);
    return Response.json({reason: 'claimed', lease: 'fixture-lease', items});
  }
  if (href.endsWith('/docstream_finish_indexnow')) {
    finish = JSON.parse(opts.body);
    return Response.json(true);
  }
  if (href.endsWith('/film/removed/')) return new Response(null, {status: 410});
  if (href.endsWith('/film/private/')) return new Response(null, {status: 404});
  assert.equal(href, 'https://api.indexnow.org/indexnow');
  wire = JSON.parse(opts.body);
  assert.equal(Object.hasOwn(opts.headers, 'authorization'), false);
  return new Response(null, {status: providerStatus});
};
assert.equal(indexNowPath('https://www.docstream.live/admin.html'), null);
assert.equal(indexNowPath('https://www.docstream.live/film/changed/?play=1'), null);
assert.equal(indexNowPath('https://www.docstream.live@fixture.invalid/film/changed/'), null);
assert.equal((await drainIndexNow({env: {...env, VERCEL_ENV:'preview'}, request: mock})).reason, 'disabled');
assert.equal((await drainIndexNow({env: {...env, INDEXNOW_AUTO:'0'}, request: mock})).reason, 'disabled');
assert.equal((await drainIndexNow({env, request: mock, revision:'stale'})).reason, 'pending-live-revision');
assert.equal(claims, 0);
assert.equal((await drainIndexNow({env, request: mock, revision:'fixture'})).submitted, 2);
assert.deepEqual(wire.urlList, ['https://www.docstream.live/film/changed/', 'https://www.docstream.live/film/removed/']);
assert.deepEqual(finish.p_sent, ['/film/changed/', '/film/removed/']);
assert.deepEqual(finish.p_discarded, ['/film/private/']);
providerStatus = 429;
assert.equal((await drainIndexNow({env, request: mock})).reason, 'upstream-rejected');
assert.deepEqual(finish.p_sent, []);

const endpoint = '/api/indexnow';
const makeRequest = (raw, timestampOffset = 0, signingPath = endpoint) => {
  const timestamp = String(Math.floor(Date.now()/1000) + timestampOffset);
  const nonce = randomBytes(16).toString('hex');
  const hmac = createHmac('sha256', env.REBUILD_SECRET)
    .update(canonicalRequest(timestamp, nonce, 'POST', signingPath, Buffer.from(raw))).digest('hex');
  return new Request('https://www.docstream.live' + endpoint, {
    method: 'POST', body: raw,
    headers: {'content-type':'application/json','x-docstream-signature':'v1='+hmac,
      'x-docstream-nonce':nonce,'x-docstream-timestamp':timestamp},
  });
};
const handler = createIndexNowHandler({env, fetch:mock});
const payload = JSON.stringify({urls:['https://www.docstream.live/film/changed/']});
assert.equal((await handler(makeRequest(payload,-600))).status, 401);
assert.equal((await handler(makeRequest(payload,0,'/api/rebuild'))).status, 401);
assert.equal((await handler(makeRequest(JSON.stringify({urls:['https://www.docstream.live/admin.html']})))).status, 400);
assert.equal((await handler(makeRequest(payload))).status, 502);
console.log('PASS: IndexNow HMAC, production gate, live revision, eligible paths, explicit removals, 429 recovery and scoped credentials');
