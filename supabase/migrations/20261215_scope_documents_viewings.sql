-- Needed before the public demo goes live.
-- 1. documents: the app (and scripts/seed-demo.ts) already write owner_id and signed, but the columns did not exist.
-- 2. documents and viewings had a policy with `using (true)`: every signed-in user could read every row,
--    so the demo user would have seen real data. Both are now scoped to deals owned by the signed-in user.

alter table public.documents add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.documents add column if not exists signed boolean not null default false;

drop policy if exists "Documents toegang" on public.documents;
create policy "Agent owns documents" on public.documents for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));

drop policy if exists "Viewings toegang" on public.viewings;
create policy "Agent owns viewings" on public.viewings for all
  using (deal_id in (select id from public.deals where owner_id = auth.uid()))
  with check (deal_id in (select id from public.deals where owner_id = auth.uid()));
