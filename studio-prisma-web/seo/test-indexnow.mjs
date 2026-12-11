#!/usr/bin/env node
/**
 * Offline test for the IndexNow endpoint. No network: the IndexNow call is mocked.
 */
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createIndexNowHandler } from '../api/indexnow.js';

const SECRET = 'test-secret-with-at-least-32-characters';
const KEY = 'e84b9fe63436472b6665c35de58d6a94';
let passed = 0;
const check = (name, condition) => {
  assert.ok(condition, name);
  passed += 1;
  console.log(`  PASS  ${name}`);
};

function signed(body, { secret = SECRET, timestamp = Math.floor(Date.now() / 1000), nonce = randomBytes(16).toString('hex') } = {}) {
  const endpoint = '/api/indexnow';
  const canonical = ['DOCSTREAM-REBUILD-HMAC-SHA256-V1', String(timestamp), nonce, 'POST', endpoint,
    createHash('sha256').update(body).digest('hex')].join('\n');
  const signature = `v1=${createHmac('sha256', secret).update(canonical).digest('hex')}`;
  return new Request(`https://www.docstream.live${endpoint}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-docstream-timestamp': String(timestamp),
      'x-docstream-nonce': nonce,
      'x-docstream-signature': signature,
    },
    body,
  });
}

const sent = [];
const fakeFetch = async (url, init) => {
  sent.push({ url, body: JSON.parse(init.body) });
  return new Response('', { status: 200 });
};
const handler = createIndexNowHandler({ env: { REBUILD_SECRET: SECRET, VERCEL_ENV: 'production' }, fetch: fakeFetch });

// 1. No signature header at all.
const anonymous = await handler(new Request('https://www.docstream.live/api/indexnow', { method: 'POST', body: '{}' }));
check('anonymous request is rejected', anonymous.status === 401);

// 2. Wrong secret.
const forged = await handler(signed(JSON.stringify({ urls: ['https://www.docstream.live/'] }), { secret: 'x'.repeat(40) }));
check('wrong signature is rejected', forged.status === 401);

// 3. Old timestamp outside the 120 second window.
const stale = await handler(signed(JSON.stringify({ urls: ['https://www.docstream.live/'] }), { timestamp: Math.floor(Date.now() / 1000) - 600 }));
check('stale timestamp is rejected', stale.status === 401);

// 4. Wrong content type.
const wrongType = new Request('https://www.docstream.live/api/indexnow', { method: 'POST', headers: { 'content-type': 'text/plain', 'x-docstream-signature': 'v1=' + '0'.repeat(64) }, body: '{}' });
check('non-JSON body is rejected', (await handler(wrongType)).status === 415);

// 5. Real batch: duplicates removed, foreign hosts and query strings dropped.
sent.length = 0;
const body = JSON.stringify({ urls: [
  'https://www.docstream.live/film/a/',
  'https://www.docstream.live/film/a/',
  'https://www.docstream.live/film/b/?play=1',
  'https://evil.example/film/c/',
  'http://www.docstream.live/film/d/',
  'https://www.docstream.live/video/e/',
] });
const accepted = await handler(signed(body));
const result = await accepted.json();
check('valid batch is accepted', accepted.status === 202);
check('only canonical own URLs are sent', result.submitted === 2);
check('one IndexNow request is made', sent.length === 1);
check('host and key are correct', sent[0].body.host === 'www.docstream.live' && sent[0].body.key === KEY);
check('key location is the public key file', sent[0].body.keyLocation === `https://www.docstream.live/${KEY}.txt`);
check('urlList carries the deduplicated URLs', sent[0].body.urlList.length === 2);

// 6. The same URLs again inside the cooldown are not resubmitted.
sent.length = 0;
const repeat = await handler(signed(body));
const repeatResult = await repeat.json();
check('repeat inside cooldown is skipped', repeat.status === 202 && repeatResult.submitted === 0 && sent.length === 0);

// 7. Upstream rejection becomes 502, never a silent success.
const failing = createIndexNowHandler({
  env: { REBUILD_SECRET: SECRET, VERCEL_ENV: 'production' },
  fetch: async () => new Response('bad url', { status: 422 }),
});
const rejected = await failing(signed(JSON.stringify({ urls: ['https://www.docstream.live/film/zzz/'] })));
check('upstream rejection surfaces as 502', rejected.status === 502);

// 8. Wrong payload shape.
const shape = await handler(signed(JSON.stringify({ list: [] })));
check('payload without urls is rejected', shape.status === 400);

// 9. Response headers never allow caching or indexing.
check('responses are no-store and noindex', accepted.headers.get('cache-control').includes('no-store') && accepted.headers.get('x-robots-tag').includes('noindex'));

console.log(`\nIndexNow: ${passed} checks passed`);

for (const mode of ['preview','development','']) {const isolated=createIndexNowHandler({env:{REBUILD_SECRET:SECRET,VERCEL_ENV:mode},fetch:fakeFetch});check(mode+' notifications blocked',(await isolated(signed(body))).status===403);}

let release;let sends=0;
const concurrent=createIndexNowHandler({env:{VERCEL_ENV:'production',REBUILD_SECRET:SECRET},fetch:async()=>{sends++;await new Promise(resolve=>release=resolve);return new Response('',{status:200});}});
const concurrentBody=JSON.stringify({urls:['https://www.docstream.live/film/concurrent/']});
const first=concurrent(signed(concurrentBody));
while(!release)await new Promise(resolve=>setTimeout(resolve,1));
const second=await concurrent(signed(concurrentBody));
check('in-flight duplicate is skipped',(await second.json()).submitted===0&&sends===1);
release();await first;
