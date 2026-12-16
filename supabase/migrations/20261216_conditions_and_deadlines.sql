-- Reliable deadlines: a proper `conditions` table and the dates the deadline guard needs.
-- REVIEW BEFORE APPLYING. This file has NOT been applied to any database.
-- Safe to run more than once. It is written to work whether or not a `conditions` table already exists.
-- Run the READ-ONLY checks at the bottom first.

-- 1. conditions ---------------------------------------------------------------------------------
create table if not exists public.conditions (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  type text not null default 'overig',
  deadline date,
  status text not null default 'open',
  extended_until date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If the table already existed (older shape), add whatever is missing.
alter table public.conditions add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.conditions add column if not exists type text not null default 'overig';
alter table public.conditions add column if not exists deadline date;
alter table public.conditions add column if not exists status text not null default 'open';
alter table public.conditions add column if not exists extended_until date;
alter table public.conditions add column if not exists note text;
alter table public.conditions add column if not exists label text; -- legacy free-text title, still shown when present
alter table public.conditions add column if not exists created_at timestamptz not null default now();
alter table public.conditions add column if not exists updated_at timestamptz not null default now();

-- Map legacy values onto the new vocabulary before the constraints are added.
update public.conditions set status = 'vervuld' where status = 'vervallen'; -- old UI: "vervallen" = no longer applies
update public.conditions set type = 'bouwkundige_keuring' where type = 'bouwkundig';
update public.conditions set type = 'overig' where type not in ('financiering','bouwkundige_keuring','nhg','overig');
update public.conditions c set owner_id = d.owner_id from public.deals d where c.deal_id = d.id and c.owner_id is null;

alter table public.conditions drop constraint if exists conditions_type_check;
alter table public.conditions add constraint conditions_type_check check (type in ('financiering','bouwkundige_keuring','nhg','overig'));
alter table public.conditions drop constraint if exists conditions_status_check;
alter table public.conditions add constraint conditions_status_check check (status in ('open','vervuld','verlopen','ingeroepen'));

create index if not exists conditions_deal_id_idx on public.conditions(deal_id);
create index if not exists conditions_open_deadline_idx on public.conditions(deadline) where status = 'open';

-- RLS: scoped to the deal owner, like documents and viewings. Any older policy on this table is removed first.
alter table public.conditions enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'conditions' loop
    execute format('drop policy %I on public.conditions', p.policyname);
  end loop;
end $$;
create policy "Agent owns conditions" on public.conditions for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));

-- 2. Dates on deals (additive, nullable: existing rows are untouched) ---------------------------------
alter table public.deals add column if not exists koopakte_date date;          -- date the purchase agreement was signed
alter table public.deals add column if not exists waarborgsom_deadline date;   -- deposit / bank guarantee due date (optional override)
alter table public.deals add column if not exists waarborgsom_received boolean not null default false;
alter table public.deals add column if not exists notary_date date;            -- appointment at the notary

-- READ-ONLY checks (run first, change nothing) ---------------------------------------------------------
-- select to_regclass('public.conditions');                                   -- null = table does not exist yet
-- select status, count(*) from public.conditions group by status;           -- legacy values that will be mapped
-- select policyname, cmd, qual from pg_policies where tablename = 'conditions';
