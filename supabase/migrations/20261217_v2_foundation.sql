-- v2 foundation: bids, milestones, funda_stats, viewing source, document storage and extractions.
-- REVIEW BEFORE APPLYING. Not applied to any database (ask Tom first, N7). Safe to run more than once.
-- RLS everywhere follows the deals pattern: a row is visible when its deal is owned by the signed-in user.
-- Run the READ-ONLY checks at the bottom first.

-- 1. bids --------------------------------------------------------------------------------------------
create table if not exists public.bids (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  bidder_contact_id uuid references public.contacts(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  conditions text[] not null default '{}',               -- e.g. {'financiering','bouwkundige_keuring'}
  proposed_transfer_date date,
  status text not null default 'uitgebracht'
    check (status in ('uitgebracht','tegenbod','afgewezen','geaccepteerd','ingetrokken')),
  counter_amount numeric(12,2) check (counter_amount is null or counter_amount > 0),
  created_at timestamptz not null default now()
);
create index if not exists bids_deal_id_idx on public.bids(deal_id);
-- A deal has at most one accepted bid.
create unique index if not exists bids_one_accepted_per_deal on public.bids(deal_id) where status = 'geaccepteerd';

-- 2. milestones (replaces the never-applied `conditions` table) --------------------------------------
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  type text not null check (type in (
    'koopakte_overhandigd','bedenktijd','notaris_gekoppeld',
    'voorwaarde_financiering','voorwaarde_bouwkundige_keuring','voorwaarde_nhg','voorwaarde_overig',
    'bankgarantie','waarborgsom','verkocht','courtage_factuur','inspectie','transport','na_transport')),
  label text,                                            -- free title, used for voorwaarde_overig
  due_date date,
  extended_until date,
  status text not null default 'open'
    check (status in ('open','vervuld','verlengd','ingeroepen','verlopen','nvt')),
  done_at timestamptz,
  -- Evidence (A2): a document, a mail or a date. Nothing is ticked without it.
  evidence_kind text check (evidence_kind in ('document','mail','datum')),
  evidence_document_id uuid references public.documents(id) on delete set null,
  evidence_ref text,                                     -- mail subject/id or a short description
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint milestones_done_needs_evidence check (
    status not in ('vervuld','ingeroepen') or evidence_kind is not null),
  constraint milestones_extension_needs_written_proof check (
    status <> 'verlengd' or (evidence_kind in ('document','mail') and extended_until is not null)),
  constraint milestones_document_evidence_has_document check (
    evidence_kind is distinct from 'document' or evidence_document_id is not null)
);
create index if not exists milestones_deal_id_idx on public.milestones(deal_id);
create index if not exists milestones_open_due_idx on public.milestones(due_date) where status in ('open','verlengd');

-- Carry over rows if an older `conditions` table exists after all (it is not in the live schema as far as we know).
do $$
begin
  if to_regclass('public.conditions') is not null then
    insert into public.milestones (deal_id, owner_id, type, label, due_date, extended_until, status, note, created_at)
    select c.deal_id, c.owner_id,
           case c.type when 'financiering' then 'voorwaarde_financiering'
                       when 'bouwkundige_keuring' then 'voorwaarde_bouwkundige_keuring'
                       when 'bouwkundig' then 'voorwaarde_bouwkundige_keuring'
                       when 'nhg' then 'voorwaarde_nhg' else 'voorwaarde_overig' end,
           c.label, c.deadline, c.extended_until,
           -- without recorded evidence a finished condition cannot be 'vervuld': keep it open for the agent to confirm
           case when c.status in ('open','verlopen') then c.status else 'open' end,
           coalesce(c.note, '') || case when c.status not in ('open','verlopen') then ' [was: ' || c.status || ', bevestig met bewijs]' else '' end,
           c.created_at
    from public.conditions c
    where not exists (select 1 from public.milestones m where m.deal_id = c.deal_id and m.created_at = c.created_at);
  end if;
end $$;

-- 3. funda_stats: daily figures from a Funda Desk export, or demo figures -----------------------------
create table if not exists public.funda_stats (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  export_date date not null,                             -- the day the figures cover
  shown integer not null check (shown >= 0),             -- getoond in zoekresultaten
  viewed integer not null check (viewed >= 0),           -- bekeken
  saved integer not null check (saved >= 0),             -- bewaard
  source text not null check (source in ('funda_desk_export','demo')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (deal_id, export_date, source)                  -- a re-upload of the same day replaces, not duplicates
);
create index if not exists funda_stats_deal_date_idx on public.funda_stats(deal_id, export_date);

-- 4. viewings.source: where a viewing request came from (Funda lead mail, own contact, QR check-in) ------
alter table public.viewings add column if not exists source text;
alter table public.viewings drop constraint if exists viewings_source_check;
alter table public.viewings add constraint viewings_source_check check (source is null or source in ('funda','eigen','qr','overig'));

-- 4b. deals.transaction_type: koop or huur. For huur, asking_price/agreed_price are the monthly rent and the
--     deal is left out of pipeline value, courtage and sales KPIs (src/lib/metrics.ts).
alter table public.deals add column if not exists transaction_type text not null default 'koop';
do $$ begin
  alter table public.deals add constraint deals_transaction_type_check check (transaction_type in ('koop','huur'));
exception when duplicate_object then null; end $$;

-- 5. documents in private storage + extractions ---------------------------------------------------------
alter table public.documents add column if not exists storage_path text;   -- '<deal_id>/<uuid>.pdf' in bucket deal-documents
alter table public.documents add column if not exists mime_type text;
alter table public.documents add column if not exists size_bytes integer;
alter table public.documents add column if not exists uploaded_by uuid references auth.users(id) on delete set null;

create table if not exists public.extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  document_type text not null check (document_type in ('koopakte','lijst_van_zaken','bemiddelingsopdracht','energielabel','hypotheek_bankgarantie')),
  extractor text not null check (extractor in ('demo','live')),
  model text,                                            -- model id for live extractions
  -- { fieldName: { value, page, quote, confidence } }. Never BSN, ID or bank numbers.
  fields jsonb not null default '{}'::jsonb,
  status text not null default 'concept' check (status in ('concept','bevestigd','handmatig')),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists extractions_deal_id_idx on public.extractions(deal_id);

insert into storage.buckets (id, name, public) values ('deal-documents', 'deal-documents', false)
on conflict (id) do nothing;

-- 6. RLS ---------------------------------------------------------------------------------------------
alter table public.bids enable row level security;
alter table public.milestones enable row level security;
alter table public.funda_stats enable row level security;
alter table public.extractions enable row level security;

drop policy if exists "Agent owns bids" on public.bids;
create policy "Agent owns bids" on public.bids for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));

drop policy if exists "Agent owns milestones" on public.milestones;
create policy "Agent owns milestones" on public.milestones for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));

drop policy if exists "Agent owns funda_stats" on public.funda_stats;
create policy "Agent owns funda_stats" on public.funda_stats for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));

drop policy if exists "Agent owns extractions" on public.extractions;
create policy "Agent owns extractions" on public.extractions for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));

-- Storage: objects live under '<deal_id>/...'; only the owner of that deal can read or write them.
-- (Per owner for now: there is no office table yet. Per office follows when offices exist, see plan-v2 H1.)
drop policy if exists "Agent owns deal documents" on storage.objects;
create policy "Agent owns deal documents" on storage.objects for all
  using (bucket_id = 'deal-documents' and (storage.foldername(name))[1]::uuid in (select id from public.deals where owner_id = auth.uid()))
  with check (bucket_id = 'deal-documents' and (storage.foldername(name))[1]::uuid in (select id from public.deals where owner_id = auth.uid()));

-- READ-ONLY checks (run first, change nothing) ------------------------------------------------------------
-- select to_regclass('public.conditions'), to_regclass('public.bids'), to_regclass('public.milestones'), to_regclass('public.funda_stats');
-- select column_name from information_schema.columns where table_name = 'viewings';
-- select policyname, cmd, qual from pg_policies where tablename in ('deals','documents','viewings');
