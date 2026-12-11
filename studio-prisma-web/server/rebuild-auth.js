import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_BODY_BYTES = 4096;
export const MAX_AGE_SECONDS = 120;
export const MAX_FUTURE_SECONDS = 30;
const ENDPOINTS = ['/api/rebuild', '/api/rebuild?drain=1'];

// All fields except the body hash have a restricted ASCII grammar: no field
// contains a newline. Hash the exact transmitted bytes, never parsed JSON.
export function canonicalRequest(timestamp, nonce, method, endpoint, body) {
  return ['DOCSTREAM-REBUILD-HMAC-SHA256-V1', timestamp, nonce, method, endpoint,
    createHash('sha256').update(body).digest('hex')].join('\n');
}

export function verifySignature(request, body, secret, now = Date.now(), endpoints = ENDPOINTS) {
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32 || request.headers.has('x-rebuild-secret')) return null;
  const timestamp = request.headers.get('x-docstream-timestamp') || '';
  const nonce = request.headers.get('x-docstream-nonce') || '';
  const signature = request.headers.get('x-docstream-signature') || '';
  const { pathname, search } = new URL(request.url);
  const endpoint = pathname + search;
  if (request.method !== 'POST' || !endpoints.includes(endpoint) ||
      !/^[1-9][0-9]{9}$/.test(timestamp) || !/^[0-9a-f]{32}$/.test(nonce) ||
      !/^v1=[0-9a-f]{64}$/.test(signature)) return null;
  const age = Math.floor(now / 1000) - Number(timestamp);
  if (age < -MAX_FUTURE_SECONDS || age > MAX_AGE_SECONDS) return null;
  const expected = createHmac('sha256', secret)
    .update(canonicalRequest(timestamp, nonce, request.method, endpoint, body)).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(3), 'hex'))) return null;
  return { nonce, timestamp: Number(timestamp), drain: endpoint.endsWith('?drain=1') };
}

export async function readBody(request) {
  if (request.headers.has('content-encoding') ||
      !/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') || ''))
    throw Object.assign(new Error('unsupported body'), { status: 415 });
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES))
    throw Object.assign(new Error('body too large'), { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  let timer;
  const chunks = [];
  let size = 0;
  try {
    return await Promise.race([
      (async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return Buffer.concat(chunks, size);
          size += value.byteLength;
          if (size > MAX_BODY_BYTES) throw Object.assign(new Error('body too large'), { status: 413 });
          chunks.push(Buffer.from(value));
        }
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('body timeout'), { status: 408 })), 3000); }),
    ]);
  } finally {
    clearTimeout(timer);
    // Do not await cancellation of a malicious or stalled upstream stream.
    void reader.cancel().catch(() => {});
  }
}
