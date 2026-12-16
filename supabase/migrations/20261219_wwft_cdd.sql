-- Phase 4 (Wwft): client due diligence per party, no pre-filled answers, append-only audit log.
-- Applied on the live project on 2026-12-16 after Tom's approval (N7).
--
-- Live notes (read-only check, 2026-12-16): wwft_entries has 116 rows, no duplicate (deal, contact) pairs.
-- risk_score holds old values ('1', '2', 'laag') written through a default. They are kept as they are,
-- but the app only counts a risk as assessed when risk_assessed_at/by and an FIU decision are stored,
-- so every existing row must be assessed again by a person.

-- 1. No defaults on compliance answers (N4, W3) ----------------------------------------------------
alter table public.wwft_entries alter column risk_score drop default;
alter table public.wwft_entries alter column pep_check drop default;
alter table public.wwft_entries alter column sanctions_check drop default;

-- 2. Status ladder, roles, UBO, sanctions EU + NL, ID copy (W1, W2, W5) -----------------------------
alter table public.wwft_entries
  add column if not exists party text check (party in ('verkoper', 'koper')),
  add column if not exists role text check (role in ('opdrachtgever', 'wederpartij')),
  add column if not exists request_sent_at timestamptz,
  add column if not exists id_method text check (id_method in ('handmatig', 'demo')),
  add column if not exists id_verified_at timestamptz,
  add column if not exists id_copy_recorded_at timestamptz,
  add column if not exists is_company boolean not null default false,
  add column if not exists ubo_names text,
  add column if not exists ubo_checked_at timestamptz,
  add column if not exists sanctions_eu boolean,
  add column if not exists sanctions_nl boolean,
  add column if not exists risk_assessed_at timestamptz,
  add column if not exists risk_assessed_by text,
  add column if not exists fiu_decision text check (fiu_decision in ('geen_melding', 'gemeld')),
  add column if not exists fiu_decided_at timestamptz,
  add column if not exists fiu_decided_by text;

-- A risk score and an FIU decision are saved together, each with who and when (W3).
alter table public.wwft_entries drop constraint if exists wwft_risk_and_fiu_together;
alter table public.wwft_entries add constraint wwft_risk_and_fiu_together check (
  (risk_assessed_at is null and fiu_decided_at is null)
  or (risk_assessed_at is not null and risk_assessed_by is not null and risk_score in ('laag', 'middel', 'hoog')
      and fiu_decided_at is not null and fiu_decided_by is not null and fiu_decision is not null)
);

create unique index if not exists wwft_entries_deal_contact_key on public.wwft_entries(deal_id, contact_id);

-- 3. Audit log, append-only (N4, W3, W4) --------------------------------------------------------------
create table if not exists public.wwft_audit (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- No cascade from deals: the log must outlive a deleted deal for the retention period.
  deal_id uuid not null,
  contact_id uuid,
  action text not null check (action in ('verzoek_verstuurd', 'id_geverifieerd', 'id_kopie', 'ubo', 'controles', 'herkomst', 'risico_beoordeeld', 'koopakte_override')),
  detail jsonb not null default '{}'::jsonb,
  actor_name text not null
);
create index if not exists wwft_audit_deal_idx on public.wwft_audit(deal_id, created_at);

alter table public.wwft_audit enable row level security;
drop policy if exists "Owner reads audit" on public.wwft_audit;
create policy "Owner reads audit" on public.wwft_audit for select using (owner_id = auth.uid());
drop policy if exists "Owner appends audit" on public.wwft_audit;
create policy "Owner appends audit" on public.wwft_audit for insert with check (owner_id = auth.uid());
-- No update or delete policy: users cannot change or remove entries.

-- The trigger also stops the table owner and the service role from editing history.
-- Only the nightly demo reset (service role) may delete, and only rows of demo users.
-- auth.role() reads the request's JWT role; current_user would be the function owner here (security definer).
create or replace function public.wwft_audit_append_only() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' and coalesce(auth.role(), '') = 'service_role'
     and exists (select 1 from auth.users u where u.id = old.owner_id and coalesce((u.raw_app_meta_data ->> 'is_demo')::boolean, false)) then
    return old;
  end if;
  raise exception 'wwft_audit is append-only (% not allowed)', tg_op;
end $$;

drop trigger if exists wwft_audit_no_change on public.wwft_audit;
create trigger wwft_audit_no_change before update or delete on public.wwft_audit
  for each row execute function public.wwft_audit_append_only();
