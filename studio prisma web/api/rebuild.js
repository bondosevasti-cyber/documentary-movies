/**
 * Content-triggered rebuild endpoint.
 *
 * Supabase Database Webhooks (server-side) POST here whenever a public row is
 * inserted, updated or deleted; this handler verifies a shared secret and then
 * calls the Vercel Deploy Hook. The deploy hook URL and the secret live only in
 * Vercel environment variables — they are never shipped to the browser.
 *
 * Required environment variables (Vercel → Settings → Environment Variables):
 *   DEPLOY_HOOK_URL        - Vercel Deploy Hook URL (never public)
 *   REBUILD_SECRET         - random shared secret, also set on the webhook
 *   REBUILD_COOLDOWN_SECONDS - optional, default 300
 *
 * Coalescing: bursts of webhook calls (bulk imports, season uploads) collapse
 * into one deployment because a second call inside the cooldown window returns
 * 202 without touching the deploy hook. The counter is per warm instance, which
 * covers the realistic burst pattern; a hard cross-instance lock would need a
 * KV store (paid) or a database table (schema change), so instead the endpoint
 * is idempotent and Vercel collapses identical queued builds for one commit.
 */

import { timingSafeEqual } from 'node:crypto';

const COOLDOWN_MS = Math.max(0, Number(process.env.REBUILD_COOLDOWN_SECONDS ?? 300)) * 1000;
let lastTriggeredAt = 0;

function safeEqual(provided, expected) {
  const left = Buffer.from(String(provided || ''));
  const right = Buffer.from(String(expected || ''));
  if (!right.length || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const secret = process.env.REBUILD_SECRET;
  const hook = process.env.DEPLOY_HOOK_URL;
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

  const now = Date.now();
  const elapsed = now - lastTriggeredAt;
  if (lastTriggeredAt && elapsed < COOLDOWN_MS) {
    return res.status(202).json({
      ok: true,
      triggered: false,
      reason: 'cooldown',
      retryAfterSeconds: Math.ceil((COOLDOWN_MS - elapsed) / 1000),
    });
  }

  lastTriggeredAt = now;
  try {
    const response = await fetch(hook, {
      method: 'POST',
      headers: { 'user-agent': 'docstream-content-rebuild' },
    });
    if (!response.ok) {
      lastTriggeredAt = 0;
      return res.status(502).json({ ok: false, error: `deploy hook responded ${response.status}` });
    }
    return res.status(200).json({ ok: true, triggered: true });
  } catch (error) {
    lastTriggeredAt = 0;
    return res.status(502).json({ ok: false, error: 'deploy hook request failed' });
  }
};
