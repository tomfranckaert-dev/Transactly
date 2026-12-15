-- READ-ONLY checks to run in the Supabase SQL editor BEFORE enabling the public demo.
-- Nothing here changes data or policies.

-- 1. Which policies exist on the app tables, and what do they allow?
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('agents','contacts','deals','documents','conditions','bezichtigingen','messages',
                    'viewings','viewings_guests','wwft_entries','marketing_costs','whatsapp_sequences')
order by tablename, cmd, policyname;

-- 2. Is row level security switched on for each table? (rowsecurity must be true everywhere)
select relname as table_name, relrowsecurity as rls_enabled
from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r'
order by relname;

-- 3. PASS criteria for the demo:
--    * every policy on deals/contacts/documents/conditions/bezichtigingen/messages restricts to
--      owner_id = auth.uid() (or to a deal owned by auth.uid()). Nothing may grant read access to all
--      rows, to a 'directeur' role across owners, or to any authenticated user.
--    * marketing_costs, wwft_entries, viewings, viewings_guests, whatsapp_sequences are scoped through
--      their deal or owner in the same way.
--    If a policy lets some role read every row, do NOT enable the demo user until that is fixed:
--    the demo user would then see real data. Share the output of query 1 and the change is made together.
