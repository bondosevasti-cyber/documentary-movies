/** Transactional DB outbox + expiring lease. See RELEASE_FINAL_KA.md.
 * Webhooks only wake the worker; DB triggers own durable event recording.
 * A production artifact acknowledges publication, never a deploy-hook response.
 */
import { timingSafeEqual } from 'node:crypto';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function safeEqual(a, b) {
  const left = Buffer.from(String(a || '')), right = Buffer.from(String(b || ''));
  return right.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}
export function createRebuildHandler(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  const request = overrides.fetch || fetch;
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (!['GET', 'POST'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'method not allowed' });
    }
    if (!env.REBUILD_SECRET || !safeEqual(req.headers['x-rebuild-secret'], env.REBUILD_SECRET))
      return res.status(401).json({ ok: false, error: 'unauthorized' });
    // No preview escape hatch: isolated tests inject their own environment.
    if (env.VERCEL_ENV !== 'production')
      return res.status(403).json({ ok: false, error: 'production only' });
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.DEPLOY_HOOK_URL || !env.REBUILD_SITE_URL)
      return res.status(503).json({ ok: false, error: 'durable publishing is not configured' });
    const drain = ['1', 'true'].includes(String(req.query?.drain || '')) || /[?&]drain=1(?:&|$)/.test(req.url || '');
    if (!drain && (req.method !== 'POST' || req.body?.schema !== 'public' ||
        !['movies', 'short_videos', 'articles'].includes(req.body?.table) ||
        !['INSERT', 'UPDATE', 'DELETE'].includes(req.body?.type)))
      return res.status(400).json({ ok: false, error: 'expected Supabase database webhook' });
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
      const response = await request(`${env.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/docstream_claim_rebuild`, {
        method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_published: published, p_cooldown: 3600 }), signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('queue unavailable');
      const claim = await response.json();
      if (claim.reason !== 'claimed')
        return res.status(claim.pending ? 202 : 200).json({ ok: true, triggered: false, ...claim, storage: 'durable' });
      // The lease and pending flag survive crashes, outages and ambiguous hook results.
      const deploy = await request(hook, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (!deploy.ok) return res.status(502).json({ ok: false, error: 'deploy hook failed; retained for retry', pending: true });
      return res.status(202).json({ ok: true, triggered: true, pending: true, storage: 'durable' });
    } catch {
      return res.status(503).json({ ok: false, error: 'publishing unavailable; database outbox retained', pending: true });
    }
  };
}
export default createRebuildHandler();
