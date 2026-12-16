-- Phase 5b (agenda): appointments (things with a time) and more milestone types (dates without a time).
-- NOT applied to the live project. Needs Tom's approval first. Safe to run more than once.
-- Run after 20261220_afwikkeling.sql.

-- 1. appointments ------------------------------------------------------------------------------------------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid references public.deals(id) on delete cascade,        -- null for a lead without a deal
  contact_id uuid references public.contacts(id) on delete set null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  agent_id uuid references public.team_members(id) on delete set null, -- who attends (overlap check is per agent)
  type text not null check (type in (
    'waardebepaling','intakegesprek','fotograaf','meting','energielabel_opname','open_huis',
    'bouwkundige_keuring','taxatie','inspectie','sleuteloverdracht','terugbelafspraak')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  status text not null default 'gepland' check (status in ('gepland','gedaan','geannuleerd')),
  note text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists appointments_owner_start_idx on public.appointments(owner_id, starts_at);
create index if not exists appointments_deal_idx on public.appointments(deal_id);
alter table public.appointments enable row level security;
-- Like deals: a row is visible to the owner. A deal-less appointment (lead, callback) is owned directly.
drop policy if exists "Agent owns appointments" on public.appointments;
create policy "Agent owns appointments" on public.appointments for all
  using (owner_id = auth.uid() and (deal_id is null or deal_id in (select id from public.deals where owner_id = auth.uid())))
  with check (owner_id = auth.uid() and (deal_id is null or deal_id in (select id from public.deals where owner_id = auth.uid())));

-- 2. More milestone types (deadlines without a time) -----------------------------------------------------------
alter table public.milestones drop constraint if exists milestones_type_check;
alter table public.milestones add constraint milestones_type_check check (type in (
  'koopakte_overhandigd','bedenktijd','notaris_gekoppeld',
  'voorwaarde_financiering','voorwaarde_bouwkundige_keuring','voorwaarde_nhg','voorwaarde_overig',
  'bankgarantie','waarborgsom','verkocht','courtage_factuur','inspectie','transport','na_transport',
  'opdracht_getekend','opdracht_einde','plattegrond_klaar','energielabel_aanvragen','energielabel_geldig_tot',
  'vragenlijst_retour','lijst_van_zaken_retour','bord_plaatsen','live_funda','bieddeadline',
  'concept_akte','nota_afrekening','bord_ophalen','reviewverzoek','huur_ingang','huur_einde'));

-- Read-only checks (run first):
--   select type, count(*) from public.milestones group by 1 order by 1;   -- every existing type must be in the list above

-- 3. iCal feed (B7): only the SHA-256 hash of the feed token is stored; the token itself is shown once.
alter table public.agents add column if not exists ical_token_hash text;
create unique index if not exists agents_ical_token_hash_idx on public.agents(ical_token_hash) where ical_token_hash is not null;
