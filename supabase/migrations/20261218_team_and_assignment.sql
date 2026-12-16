-- Phase 3 (L3): the office team and which makelaar handles a deal.
-- Applied on the live project on 2026-12-16 after Tom's approval (N7). Safe to run more than once.
-- Additive only: existing deals get agent_id = null ("Niet toegewezen").

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,   -- the office account that manages the team
  name text not null,
  role text not null default 'makelaar' check (role in ('makelaar','assistent')),
  email text,
  created_at timestamptz not null default now()
);
create index if not exists team_members_owner_idx on public.team_members(owner_id);

alter table public.deals add column if not exists agent_id uuid references public.team_members(id) on delete set null;
create index if not exists deals_agent_id_idx on public.deals(agent_id);

alter table public.team_members enable row level security;
drop policy if exists "Owner manages team" on public.team_members;
create policy "Owner manages team" on public.team_members for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
