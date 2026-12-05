-- SUPERSEDED: do not apply this draft. Apply root supabase/migrations/20261205000000_durable_publishing.sql instead.
-- The final implementation fails closed without durable storage; it has no memory fallback.
-- Durable rebuild queue for /api/rebuild.
--
-- One row holds the whole state, so a publication event is never lost when it
-- arrives during a running or cooling-down build. Only the service role key
-- (server side, never in the browser) may read or write this table.
--
-- NOT executed by tooling. Apply manually after approval (see the release
-- report). Historical draft retained for reference only.

create table if not exists public.rebuild_queue (
  id integer primary key,
  pending boolean not null default false,
  pending_since timestamptz,
  last_trigger_at timestamptz,
  last_result text not null default 'idle',
  last_event text
);

alter table public.rebuild_queue enable row level security;

-- No policy for anon/authenticated: the table is server-only. The service role
-- bypasses RLS, which is the only role the rebuild endpoint uses.

insert into public.rebuild_queue (id, pending, last_result)
values (1, false, 'idle')
on conflict (id) do nothing;
