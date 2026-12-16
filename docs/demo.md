# Public demo account

Visitors can open the dashboard with one click ("Bekijk demo" on the landing page, "Probeer de demo" on the login page). No form, no typing.

## How it works
1. The button posts to `/api/demo-login` (a server route handler).
2. The route signs in with `DEMO_EMAIL` / `DEMO_PASSWORD` (server-side environment variables, no `NEXT_PUBLIC_` prefix) and sets the normal Supabase session cookie. The password never reaches the browser or the repo.
3. The route refuses to log in if the account is not flagged `app_metadata.is_demo = true`. That flag can only be written with the service role key, so a visitor cannot give it to themselves.
4. In demo mode: a banner is shown, settings and WhatsApp settings (API keys, integrations) are hidden and blocked in middleware, deleting a deal is hidden, `/api/send-email` sends nothing (it returns a fake success) and `/api/generate-message` returns fixed example texts instead of calling the AI provider. The Realworks integration is a mock and makes no external calls.

## Data and nightly reset
`scripts/seed-demo.ts` creates or refreshes the demo user and seeds the fictional office **Havenstad Makelaars** from `src/lib/seed/havenstad.ts`: 46 deals (sales and a few rentals, every stage) for 4 agents and 1 assistant, with contacts, viewings (weekdays from 16:00, Saturdays during the day) with feedback, bids, milestones with evidence, Wwft entries, daily Funda demo figures (`source = 'demo'`) and documents. Before writing anything it checks the rules in `src/lib/seed/invariants.ts` and aborts if one is broken. The agent per deal is kept in the generator only: the schema has no agent column on deals yet (open question 2 in `docs/plan-v2.md`). `.github/workflows/reset-demo.yml` runs it every night at 03:00 Europe/Amsterdam. The script only touches rows owned by the demo user and aborts if the user is not flagged as a demo user.

Run it by hand: `npm run seed:demo` (needs `.env.local` with the variables below).

## Isolation
Isolation depends on the row level security policies in Supabase, which are not stored in this repo. Run `supabase/demo-rls-check.sql` (read-only) and check that every policy restricts rows to `owner_id = auth.uid()`. Do not enable the demo until that is confirmed. Checked on 15 Dec 2026: `documents` and `viewings` were open to every signed-in user; `supabase/migrations/20261215_scope_documents_viewings.sql` fixes that and must be applied first.

## Setup
Vercel (Production environment variables): `DEMO_EMAIL`, `DEMO_PASSWORD`. Redeploy afterwards.
GitHub (repository secrets): `SUPABASE_URL` (already present), `SUPABASE_SERVICE_ROLE_KEY`, `DEMO_EMAIL`, `DEMO_PASSWORD` (same values as in Vercel).
The service role key must not be added to Vercel: the app itself never needs it.
First run: `npm run seed:demo` once locally, or run the "Reset demo data" workflow manually (Actions > Reset demo data > Run workflow). This creates the demo user.

## Order of operations for the deadline features
1. Review and apply `supabase/migrations/20261216_deal_dates.sql` and `20261217_v2_foundation.sql` (milestones replace the old `conditions` table; adds four nullable date columns to `deals`).
2. Then run the demo reset (`npm run seed:demo` or the workflow). The seed writes the new columns, so it fails loudly until the migration is applied.
