const SITE = 'https://www.docstream.live';
const KEY = 'e84b9fe63436472b6665c35de58d6a94';
export const PUBLIC_PATH = /^(?:\/|\/(?:films|series|videos|articles)\/|\/(?:about|privacy|terms|documents)\.html|\/(?:film|series|video|article)\/[a-z0-9-]+(?:\/season-[0-9]+(?:\/episode-[0-9]+)?)?\/)$/;

export function indexNowPath(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    return raw === SITE + url.pathname && PUBLIC_PATH.test(url.pathname) ? url.pathname : null;
  } catch {
    return null;
  }
}

async function loadSnapshot(request) {
  const response = await request(SITE + '/indexnow-snapshot.json', {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) throw Error('Live IndexNow snapshot unavailable');
  const snapshot = await response.json();
  if (!Number.isSafeInteger(snapshot.generation) || !snapshot.pages ||
      typeof snapshot.pages !== 'object' || Array.isArray(snapshot.pages)) {
    throw Error('Invalid IndexNow snapshot');
  }
  return snapshot;
}

export async function drainIndexNow({ env, request = fetch, signed, paths, revision }) {
  if (env.VERCEL_ENV !== 'production' || env.INDEXNOW_AUTO !== '1') return { reason: 'disabled' };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw Error('IndexNow database unavailable');
  const rpc = async (name, payload, timeout = 2500) => {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const response = await request(new URL('/rest/v1/rpc/' + name, env.SUPABASE_URL), {
      method: 'POST', redirect: 'error',
      headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw Error('IndexNow database error');
    return response.json();
  };
  const live = await loadSnapshot(request);
  if (revision !== undefined && live.revision !== revision) return { reason: 'pending-live-revision' };
  const claim = await rpc('docstream_claim_indexnow', {
    p_generation: live.generation, p_pages: live.pages,
    p_nonce: signed?.nonce ?? null, p_timestamp: signed?.timestamp ?? null, p_paths: paths ?? null,
  });
  if (claim.reason !== 'claimed') return claim;

  const sent = [], discarded = [];
  try {
    const candidates = await Promise.all(claim.items.map(async ({path, removed}) => {
      if (!PUBLIC_PATH.test(path)) return null;
      if (!removed) return Object.hasOwn(live.pages, path) ? path : null;
      if (Object.hasOwn(live.pages, path)) return null;
      try {
        const result = await request(SITE + path, {
          method: 'HEAD', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(2200),
        });
        // A generic 404 can conceal a private page. Only an explicit 410
        // confirms that the already-public URL was deliberately removed.
        if (result.status === 410) return path;
        if (result.status < 500 && result.status !== 429) discarded.push(path);
      } catch { /* Leave uncertain removals pending for backoff and retry. */ }
      return null;
    }));
    const current = await loadSnapshot(request);
    if (current.generation !== live.generation || current.revision !== live.revision) {
      discarded.length = 0;
      return { reason: 'deployment-changed' };
    }
    const batch = candidates.filter(Boolean);
    if (!batch.length) return { reason: 'no-eligible-urls' };
    const response = await request('https://api.indexnow.org/indexnow', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3500),
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(SITE).hostname, key: KEY, keyLocation: SITE + '/' + KEY + '.txt',
        urlList: batch.map(path => SITE + path),
      }),
    });
    if (![200, 202].includes(response.status)) return { reason: 'upstream-rejected', status: response.status };
    sent.push(...batch);
    return { reason: 'submitted', submitted: sent.length };
  } finally {
    const finished = await rpc('docstream_finish_indexnow', {
      p_lease: claim.lease, p_sent: sent, p_discarded: discarded,
    });
    if (!finished) throw Error('IndexNow lease no longer valid');
  }
}
