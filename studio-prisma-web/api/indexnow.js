import { readBody, verifySignature } from '../server/rebuild-auth.js';
import { drainIndexNow, indexNowPath } from '../server/indexnow-worker.js';

const reply = (status, body) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow' },
});

export function createIndexNowHandler(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  return async req => {
    if (env.VERCEL_ENV !== 'production') return reply(403, { ok: false, error: 'production only' });
    if (!req.headers.has('x-docstream-signature')) return reply(401, { ok: false, error: 'unauthorized' });
    let bytes;
    try { bytes = await readBody(req); }
    catch (error) { return reply(error.status || 400, { ok: false, error: 'invalid request body' }); }
    const signed = verifySignature(req, bytes, env.REBUILD_SECRET, Date.now(), ['/api/indexnow']);
    if (!signed) return reply(401, { ok: false, error: 'unauthorized' });
    let payload;
    try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { return reply(400, { ok: false, error: 'invalid JSON' }); }
    const raw = payload?.urls;
    if (!Array.isArray(raw) || raw.length > 200) return reply(400, { ok: false, error: 'expected at most 200 URLs' });
    const paths = [...new Set(raw.map(indexNowPath).filter(Boolean))];
    if (!paths.length) return reply(400, { ok: false, error: 'no eligible URLs' });
    try {
      const result = await drainIndexNow({ env, request: overrides.fetch, signed, paths });
      if (result.reason === 'replay') return reply(409, { ok: false, reason: result.reason });
      if (result.reason === 'unauthorized') return reply(401, { ok: false, reason: result.reason });
      if (result.reason === 'disabled') return reply(503, { ok: false, reason: result.reason });
      return reply(result.reason === 'upstream-rejected' ? 502 : 202, result);
    } catch {
      return reply(503, { ok: false, reason: 'notification unavailable; retry with fresh signature' });
    }
  };
}

export const POST = createIndexNowHandler();
export const GET = () => reply(401, { ok: false, error: 'unauthorized' });
