/**
 * IndexNow — one signed notice reaches every participating search engine:
 * Bing, Yandex, Seznam.cz, Naver, Yep and (via Bing) Yahoo and DuckDuckGo.
 * Google does not take part in IndexNow and learns from sitemaps and links.
 *
 * The request is signed with the same HMAC scheme as /api/rebuild, so no new
 * secret is needed. The key itself is public by design: search engines fetch
 * https://<host>/<key>.txt to prove the caller controls the host.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { canonicalRequest } from '../server/rebuild-auth.js';

const HOST = 'www.docstream.live';
const SITE = `https://${HOST}`;
// Public key. Override with INDEXNOW_KEY only if the key file is replaced too.
const KEY = process.env.INDEXNOW_KEY || 'e84b9fe63436472b6665c35de58d6a94';
const SUBMIT_ENDPOINT = 'https://api.indexnow.org/indexnow';
const API_PATH = '/api/indexnow';
const MAX_URLS = 200;
const MAX_BODY_BYTES = 16 * 1024;
const COOLDOWN_MS = 6 * 60 * 60 * 1000;
const COOLDOWN_LIMIT = 5000;

// Best-effort duplicate guard. Serverless instances do not share memory, so the
// hard duplicate protection is the per-request Set below.
const recent = new Map();
const inFlight = new Set();

const reply = (status, body) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow' },
});

async function readJsonBody(request) {
  if (request.headers.has('content-encoding')) throw Object.assign(new Error('unsupported encoding'), { status: 415 });
  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') || '')) {
    throw Object.assign(new Error('expected application/json'), { status: 415 });
  }
  const declared = request.headers.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) {
    throw Object.assign(new Error('body too large'), { status: 413 });
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks, size);
}

function signedRequest(request, body, secret) {
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) return false;
  const timestamp = request.headers.get('x-docstream-timestamp') || '';
  const nonce = request.headers.get('x-docstream-nonce') || '';
  const signature = request.headers.get('x-docstream-signature') || '';
  const { pathname, search } = new URL(request.url);
  const endpoint = pathname + search;
  if (request.method !== 'POST' || endpoint !== API_PATH) return false;
  if (!/^[1-9][0-9]{9}$/.test(timestamp) || !/^[0-9a-f]{32}$/.test(nonce) || !/^v1=[0-9a-f]{64}$/.test(signature)) return false;
  const age = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (age < -30 || age > 120) return false;
  const expected = createHmac('sha256', secret).update(canonicalRequest(timestamp, nonce, request.method, endpoint, body)).digest();
  const given = Buffer.from(signature.slice(3), 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Only our own canonical https URLs without query strings are accepted. */
function canonicalUrl(raw) {
  try {
    const url = new URL(String(raw));
    if (url.protocol !== 'https:' || url.host !== HOST) return '';
    if (url.search || url.hash) return '';
    return url.href;
  } catch {
    return '';
  }
}

export function createIndexNowHandler(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  const request = overrides.fetch || fetch;
  const now = overrides.now || (() => Date.now());
  return async req => {
    if (env.VERCEL_ENV !== 'production') return reply(403, { ok: false, error: 'production only' });
    if (!req.headers.has('x-docstream-signature')) return reply(401, { ok: false, error: 'unauthorized' });
    let body;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      return reply(error.status || 400, { ok: false, error: error.message });
    }
    if (!signedRequest(req, body, env.REBUILD_SECRET)) return reply(401, { ok: false, error: 'unauthorized' });

    let payload;
    try {
      payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    } catch {
      return reply(400, { ok: false, error: 'invalid JSON' });
    }
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.urls)) {
      return reply(400, { ok: false, error: 'expected {"urls": [...]}' });
    }

    const unique = [...new Set(payload.urls.map(canonicalUrl).filter(Boolean))].slice(0, MAX_URLS);
    const stamp = now();
    const fresh = unique.filter(url => {
      const last = recent.get(url);
      return !inFlight.has(url) && (!last || stamp - last > COOLDOWN_MS);
    });
    if (!fresh.length) return reply(202, { ok: true, submitted: 0, skipped: unique.length, reason: 'already submitted or empty' });

    let response;
    for (const url of fresh) inFlight.add(url);
    try {
      response = await request(SUBMIT_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: fresh }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      return reply(502, { ok: false, error: 'IndexNow endpoint unavailable', submitted: 0 });
    } finally {
      for (const url of fresh) inFlight.delete(url);
    }
    // 200 and 202 both mean accepted; 4xx means the URLs or the key were rejected.
    if (!response.ok && response.status !== 202) {
      return reply(502, { ok: false, error: `IndexNow rejected the batch`, status: response.status });
    }
    for (const url of fresh) recent.set(url, stamp);
    if (recent.size > COOLDOWN_LIMIT) {
      for (const [url, time] of recent) if (stamp - time > COOLDOWN_MS) recent.delete(url);
    }
    return reply(202, { ok: true, submitted: fresh.length, skipped: unique.length - fresh.length });
  };
}

// Official Vercel Web Handler: the signature covers the exact transmitted body.
export const POST = createIndexNowHandler();
export const GET = () => reply(401, { ok: false, error: 'unauthorized' });
