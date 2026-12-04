/**
 * Content-triggered rebuild endpoint.
 *
 * Supabase Database Webhooks (server side) POST here when a public row is
 * inserted, updated or deleted. The handler verifies a shared secret and calls
 * the Vercel Deploy Hook, which rebuilds the static pages and sitemaps.
 *
 * No publication event is dropped. Every accepted event marks a durable
 * "pending" flag; a build is only started when the pending flag can be claimed
 * and the cooldown has expired. If a change arrives while a build is cooling
 * down (or already running), it stays pending and the next event, the drain
 * endpoint or the optional free scheduler flushes it.
 *
 * Storage: one row in `public.rebuild_queue` (see supabase/migrations). It is
 * reached through the Supabase REST API with the service role key, so it is
 * shared by every serverless instance. When those variables are absent the
 * handler falls back to per-instance memory and says so in the response, so a
 * half-configured deployment never loses the secret check or the guard rails.
 *
 * Environment variables (Vercel → Settings → Environment Variables):
 *   DEPLOY_HOOK_URL           Vercel Deploy Hook (production build). Required.
 *   REBUILD_SECRET            shared secret, also configured on the webhook. Required.
 *   REBUILD_COOLDOWN_SECONDS  optional, default 300.
 *   SUPABASE_URL              optional, enables the durable queue.
 *   SUPABASE_SERVICE_ROLE_KEY optional, enables the durable queue (server only).
 *   ALLOW_PREVIEW_REBUILD     optional; only then may a preview deployment
 *                             trigger a production build.
 */

import { timingSafeEqual } from 'node:crypto';

const COOLDOWN_MS = Math.max(0, Number(process.env.REBUILD_COOLDOWN_SECONDS ?? 300)) * 1000;
const QUEUE_TABLE = 'rebuild_queue';
const ROW_ID = 1;

let memoryState = { pending: false, pendingSince: 0, lastTriggerAt: 0, lastResult: 'idle' };

function safeEqual(provided, expected) {
  const left = Buffer.from(String(provided || ''));
  const right = Buffer.from(String(expected || ''));
  if (!right.length || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/* ------------------------------------------------------------ storage ---- */

function durableConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: String(url).replace(/\/+$/, ''), key };
}

function headers(config, extra = {}) {
  return {
    apikey: config.key,
    authorization: `Bearer ${config.key}`,
    'content-type': 'application/json',
    ...extra,
  };
}

async function readRow(config) {
  const response = await fetch(`${config.url}/rest/v1/${QUEUE_TABLE}?id=eq.${ROW_ID}&select=*`, {
    headers: headers(config),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`queue read ${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function writeRow(config, patch, filter = '') {
  const response = await fetch(`${config.url}/rest/v1/${QUEUE_TABLE}?id=eq.${ROW_ID}${filter}`, {
    method: 'PATCH',
    headers: headers(config, {Prefer: 'return=representation'}),
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`queue write ${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

async function insertRow(config, row) {
  const response = await fetch(`${config.url}/rest/v1/${QUEUE_TABLE}`, {
    method: 'POST',
    headers: headers(config, {Prefer: 'resolution=merge-duplicates,return=representation'}),
    body: JSON.stringify([row]),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`queue insert ${response.status}`);
}

function stateOf(row) {
  return {
    pending: Boolean(row?.pending),
    pendingSince: row?.pending_since ? Date.parse(row.pending_since) : 0,
    lastTriggerAt: row?.last_trigger_at ? Date.parse(row.last_trigger_at) : 0,
    lastResult: row?.last_result || 'idle',
    lastTriggerRaw: row?.last_trigger_at || null,
  };
}

/* ---------------------------------------------------------- event shape -- */

const EVENT_TYPES = new Set(['insert', 'update', 'delete']);

/** Classify a webhook payload without trusting it: the table and event type
 *  are recorded for observability only and never change the build trigger. */
function describeEvent(body) {
  if (!body || typeof body !== 'object') return { event: 'change', table: 'unknown' };
  const rawType = String(body.type || body.event || body.action || '').toLowerCase();
  const event = EVENT_TYPES.has(rawType) ? rawType : 'change';
  const table = String(body.table || body.schema_table || 'unknown').slice(0, 64);
  return { event, table };
}

/* --------------------------------------------------------------- handler -- */

export function createRebuildHandler(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  const fetchImpl = overrides.fetch || fetch;
  const now = overrides.now || (() => Date.now());
  const state = overrides.state; // tests can share a state object

  const cooldown = Math.max(0, Number(env.REBUILD_COOLDOWN_SECONDS ?? 300)) * 1000;

  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');

    const secret = env.REBUILD_SECRET;
    const hook = env.DEPLOY_HOOK_URL;
    if (!secret || !hook) {
      return res.status(503).json({ ok: false, error: 'rebuild is not configured' });
    }

    if (req.method !== 'POST' && req.method !== 'GET') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'method not allowed' });
    }

    // Header only: a secret in the query string would end up in access logs.
    if (!safeEqual(req.headers['x-rebuild-secret'], secret)) {
      return res.status(401).json({ ok: false, error: 'unauthorized' });
    }

    // A preview deployment must never rebuild production unless explicitly allowed.
    const vercelEnv = env.VERCEL_ENV;
    const previewAllowed = String(env.ALLOW_PREVIEW_REBUILD || '') === '1';
    if (vercelEnv && vercelEnv !== 'production' && !previewAllowed) {
      return res.status(403).json({ ok: false, error: 'rebuild is disabled outside production' });
    }

    const config = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? { url: String(env.SUPABASE_URL).replace(/\/+$/, ''), key: env.SUPABASE_SERVICE_ROLE_KEY }
      : null;
    const drainParam = String((req.query && req.query.drain) || '');
    const drainOnly = drainParam === '1' || drainParam === 'true' || /(?:^|[?&])drain=1(?:&|$)/.test(String(req.url || ''));

    let current;
    let storage;
    try {
      if (config) {
        storage = 'durable';
        let row = await readRow(config);
        if (!row) {
          await insertRow(config, { id: ROW_ID, pending: false, pending_since: null, last_trigger_at: null, last_result: 'idle' });
          row = await readRow(config);
        }
        current = stateOf(row);
      } else {
        storage = 'memory';
        current = state ? state.snapshot() : { ...memoryState };
      }
    } catch (error) {
      return res.status(503).json({ ok: false, error: 'rebuild queue unavailable', storage: config ? 'durable' : 'memory' });
    }

    const stamp = new Date(now()).toISOString();
    const info = describeEvent(req.body);

    // 1. Record the event durably (unless this is a drain-only poll).
    if (!drainOnly) {
      try {
        if (config) await writeRow(config, { pending: true, pending_since: stamp, last_event: `${info.event}:${info.table}` });
        else if (state) state.patch({ pending: true, pendingSince: now() });
        else { memoryState.pending = true; memoryState.pendingSince = now(); }
        current.pending = true;
      } catch (error) {
        return res.status(503).json({ ok: false, error: 'could not record rebuild request', storage });
      }
    }

    if (!current.pending) {
      return res.status(200).json({ ok: true, triggered: false, reason: 'idle', storage });
    }

    // 2. Respect the cooldown without losing the pending change.
    const elapsed = now() - current.lastTriggerAt;
    if (current.lastTriggerAt && elapsed < cooldown) {
      return res.status(202).json({
        ok: true,
        triggered: false,
        reason: 'cooldown',
        pending: true,
        retryAfterSeconds: Math.ceil((cooldown - elapsed) / 1000),
        storage,
      });
    }

    // 3. Claim the build. The compare-and-set keeps concurrent instances from
    //    both deploying: only the writer that moves last_trigger_at wins.
    let claimed = true;
    try {
      if (config) {
        const claim = {
          pending: false,
          last_trigger_at: stamp,
          last_result: 'claimed',
        };
        // Compare-and-set: the update only matches while last_trigger_at still
        // holds the value this request read, so exactly one instance wins.
        const filter = current.lastTriggerRaw
          ? `&last_trigger_at=eq.${encodeURIComponent(current.lastTriggerRaw)}`
          : '&last_trigger_at=is.null';
        const updated = await writeRow(config, claim, filter);
        claimed = updated.length > 0;
        if (!claimed) {
          return res.status(202).json({ ok: true, triggered: false, reason: 'another build is starting', pending: true, storage });
        }
      } else if (state) {
        state.patch({ pending: false, lastTriggerAt: now(), lastResult: 'claimed' });
      } else {
        memoryState.pending = false;
        memoryState.lastTriggerAt = now();
        memoryState.lastResult = 'claimed';
      }
    } catch (error) {
      return res.status(503).json({ ok: false, error: 'could not claim rebuild', storage });
    }

    // 4. Trigger the deploy hook; a failure puts the change back in the queue.
    try {
      const response = await fetchImpl(hook, {
        method: 'POST',
        headers: { 'user-agent': 'docstream-content-rebuild' },
      });
      if (!response.ok) throw new Error(`deploy hook responded ${response.status}`);
      try {
        if (config) await writeRow(config, { last_result: 'triggered' });
        else if (state) state.patch({ lastResult: 'triggered' });
        else memoryState.lastResult = 'triggered';
      } catch (error) { /* observability only */ }
      return res.status(200).json({ ok: true, triggered: true, storage });
    } catch (error) {
      // Restore the pending flag so the change is retried, and clear the claim
      // so the retry is not blocked by the cooldown it just created.
      try {
        if (config) await writeRow(config, { pending: true, last_trigger_at: null, last_result: 'hook-failed' });
        else if (state) state.patch({ pending: true, lastTriggerAt: 0, lastResult: 'hook-failed' });
        else { memoryState.pending = true; memoryState.lastTriggerAt = 0; memoryState.lastResult = 'hook-failed'; }
      } catch (writeError) { /* reported below */ }
      return res.status(502).json({
        ok: false,
        error: 'deploy hook request failed',
        pending: true,
        storage,
      });
    }
  };
}

export const handler = createRebuildHandler();

export default handler;

/** Test helper: a shared in-memory store with the durable row's shape. */
export function createMemoryState(initial = {}) {
  let row = { pending: false, pending_since: null, last_trigger_at: null, last_result: 'idle', ...initial };
  return {
    snapshot() {
      return {
        pending: Boolean(row.pending),
        pendingSince: row.pending_since ? Date.parse(row.pending_since) : 0,
        lastTriggerAt: row.last_trigger_at ? Date.parse(row.last_trigger_at) : 0,
        lastResult: row.last_result || 'idle',
      };
    },
    patch(next = {}) {
      if ('pending' in next) row.pending = next.pending;
      if ('pendingSince' in next) row.pending_since = next.pendingSince ? new Date(next.pendingSince).toISOString() : null;
      if ('lastTriggerAt' in next) row.last_trigger_at = next.lastTriggerAt ? new Date(next.lastTriggerAt).toISOString() : null;
      if ('lastResult' in next) row.last_result = next.lastResult;
    },
    get row() { return { ...row }; },
  };
}
