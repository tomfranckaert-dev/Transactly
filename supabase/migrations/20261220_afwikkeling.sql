-- Phase 5 (afwikkeling): consumer flag, step details, deal events, office settings.
-- NOT applied to the live project. Needs Tom's approval first. Safe to run more than once.
-- RLS follows the deals pattern: a row is visible when its deal is owned by the signed-in user.

-- 1. deals.buyer_is_consumer: the bedenktijd (art. 7:2 BW) only protects a buyer who is a natural person
--    not acting in a profession or business. Default true.
alter table public.deals add column if not exists buyer_is_consumer boolean not null default true;

-- 2. milestones.detail: courtage ladder, inspection checklist, aftercare checklist (see src/lib/afwikkeling.ts)
alter table public.milestones add column if not exists detail jsonb not null default '{}'::jsonb;

-- 3. deal_events: the timeline of a deal (what happened and who decided). Append-only for the app.
create table if not exists public.deal_events (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  kind text not null check (kind in (
    'bedenktijd_gevraagd','bedenktijd_geen_ontbinding','ontbonden_bedenktijd','ontbonden_voorwaarde',
    'bedenktijd_concept','bedenktijd_verzonden','overdracht_verplaatst','weer_te_koop')),
  detail jsonb not null default '{}'::jsonb,
  actor_name text,
  created_at timestamptz not null default now()
);
create index if not exists deal_events_deal_idx on public.deal_events(deal_id, created_at);
alter table public.deal_events enable row level security;
drop policy if exists "Agent reads deal_events" on public.deal_events;
create policy "Agent reads deal_events" on public.deal_events for select
  using (deal_id in (select id from public.deals where owner_id = auth.uid()));
drop policy if exists "Agent adds deal_events" on public.deal_events;
create policy "Agent adds deal_events" on public.deal_events for insert
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));
-- No update or delete policy: the log is append-only for the app.

-- 4. Office settings for the "bedenktijd verstreken" message (A4)
alter table public.agents add column if not exists bedenktijd_auto_send boolean not null default false;
alter table public.agents add column if not exists bedenktijd_templates jsonb;   -- { buyer, seller } or null for the defaults

-- Read-only checks (run first):
--   select count(*) from public.deals;                                  -- every existing deal becomes buyer_is_consumer = true
--   select count(*) from public.milestones;
