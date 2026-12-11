/** Transactional DB outbox + expiring lease. See RELEASE_FINAL_KA.md.
 * Webhooks only wake the worker; DB triggers own durable event recording.
 * A production artifact acknowledges publication, never a deploy-hook response.
 */
import { readBody, verifySignature } from '../server/rebuild-auth.js';
import { drainIndexNow } from '../server/indexnow-worker.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (status, body) => Response.json(body, { status, headers: {
  'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow',
} });
export function createRebuildHandler(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  const request = overrides.fetch || fetch;
  return async req => {
    // Check header presence before reading an unauthenticated body.
    if (!req.headers.has('x-docstream-signature')) return reply(401, { ok: false, error: 'unauthorized' });
    let body;
    try { body = await readBody(req); }
    catch (error) { return reply(error.status || 400, { ok: false, error: 'invalid request body' }); }
    const signed = verifySignature(req, body, env.REBUILD_SECRET, overrides.now?.() ?? Date.now());
    if (!signed) return reply(401, { ok: false, error: 'unauthorized' });
    // Preview can verify an isolated signature, but can never consume a nonce,
    // claim a production publication or invoke a hook.
    if (env.VERCEL_ENV !== 'production') return reply(403, { ok: false, error: 'production only' });
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.DEPLOY_HOOK_URL || !env.REBUILD_SITE_URL)
      return reply(503, { ok: false, error: 'durable publishing is not configured' });
    let payload;
    try { payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
    catch { return reply(400, { ok: false, error: 'invalid JSON' }); }
    const object = payload && typeof payload === 'object' && !Array.isArray(payload);
    if (!object || (signed.drain ? Object.keys(payload).length !== 0 :
      Object.keys(payload).sort().join(',') !== 'schema,table,type' || payload.schema !== 'public' ||
      !['movies', 'short_videos', 'articles'].includes(payload.table) ||
      !['INSERT', 'UPDATE', 'DELETE'].includes(payload.type))) {
      return reply(400, { ok: false, error: 'expected signed publication notification' });
    }
    try {
      const site = new URL(env.REBUILD_SITE_URL);
      const hook = new URL(env.DEPLOY_HOOK_URL);
      if (site.protocol !== 'https:' || hook.protocol !== 'https:' || hook.hostname !== 'api.vercel.com' || !hook.pathname.startsWith('/v1/integrations/deploy/'))
        throw new Error('invalid server configuration');
      // Fail closed on an unreachable site. A missing marker is expected on first release.
      const live = await request(new URL(`/rebuild-version.json?check=${Date.now()}`, site), {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      let published = null;
      if (live.ok) {
        const artifact = await live.json();
        if (!UUID.test(artifact.revision)) throw new Error('invalid publication marker');
        published = artifact.revision;
      } else if (live.status !== 404) throw new Error('publication status unavailable');
      const response = await request(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/docstream_claim_signed_rebuild`, {
        method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_published: published, p_nonce: signed.nonce, p_timestamp: signed.timestamp }), signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('queue unavailable');
      const claim = await response.json();
      if (claim.reason === 'replay') return reply(409, { ok: false, error: 'replayed request' });
      if (claim.reason === 'unauthorized') return reply(401, { ok: false, error: 'unauthorized' });
      if (!['claimed', 'active', 'cooldown', 'idle'].includes(claim.reason)) throw new Error('invalid queue response');
      if (claim.reason !== 'claimed') {
        // IndexNow has its own lease and failure state. It cannot trigger a deployment.
        let indexNow;
        if (signed.drain && published && env.INDEXNOW_AUTO === '1') {
          try { indexNow = (await drainIndexNow({ env, request, revision: published })).reason; }
          catch { indexNow = 'unavailable'; }
        }
        return reply(claim.pending ? 202 : 200, { ok: true, triggered: false, reason: claim.reason, pending: claim.pending, storage: 'durable', indexNow });
      }
      // The lease and pending flag survive crashes, outages and ambiguous hook results.
      const deploy = await request(hook, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!deploy.ok) return reply(502, { ok: false, error: 'deploy hook failed; retained for retry', pending: true });
      return reply(202, { ok: true, triggered: true, pending: true, storage: 'durable' });
    } catch {
      return reply(503, { ok: false, error: 'publishing unavailable; database outbox retained', pending: true });
    }
  };
}
// Official Vercel Web Handler: preserves the exact request body for HMAC.
export const POST = createRebuildHandler();
export const GET = () => reply(401, { ok: false, error: 'unauthorized' });
