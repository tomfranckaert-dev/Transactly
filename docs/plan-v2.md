# Transactly v2: plan and status

Source of truth for this round: the v2 prompt (goal, non-negotiables N1–N7, phases 0–8).
This file tracks every requirement ID, where it lives and the evidence that it is done.
Status: **done** (on a v2 branch, with evidence), **partly** (some of it exists, possibly on an older branch), **todo**.

Last update: Phase 0, 16 Dec 2026.

## Phase 0: inventory (no code changes)

### Branches compared with `main` (9da5c6f)

| Branch | vs main | What it holds | Plan |
| --- | --- | --- | --- |
| `feat/bedenktijd` | +1 / −0 | `src/lib/bedenktijd.ts` (art. 7:2 BW + Algemene termijnenwet, `messageDay()`), `tests/bedenktijd.test.ts` (node:test) | Merge in phase 1 (F1). |
| `feat/reliable-deadlines` | +8 / −1 | `src/lib/metrics.ts` (one KPI layer), `alerts.ts` ("Vandaag doen", max 1 per deal, top 5), `deadlines.ts`, `dates.ts` (working days, Dutch holidays), `drafts.ts` (approval-only client updates), `weekly-report.ts` + printable `weekrapport` page, conditions editor, `conditions` migration (not applied), seed with one fictional region and price per m², "demo-koppeling" labels, Playwright smoke test, `docs/data-dictionary.md`. 43 unit tests (`it`/`test` calls), **on vitest**. | Merge in phase 1; port its tests to node:test (N6). Bedenktijd in `deadlines.ts` (koopakte + 3 working days) is replaced by `bedenktijd.ts`. `conditions` becomes `milestones` (F2, see open question 1). |
| `feat/design-precise` | +4 / −0 | Design tokens (light/dark), Tailwind mapping, self-hosted Inter Tight + JetBrains Mono, `src/components/ui` (Button, Chip, Stamp, KpiTile, DealTable, 8 render tests), app shell (light sidebar, mobile top bar, dismissable nav sheet, bottom tabs), one-off codemod (colours → tokens, emoji/gradients/shadows removed, static inline styles → Tailwind), pure `src/lib/demo-data.ts` (incl. daily Funda demo figures), local Supabase mock and screenshot script. Preview build green. | Phase 2 (and F4/G). Its codemod ran on `main`'s pages; to avoid conflicts with `reliable-deadlines` the codemod is re-run on top of phase 1 instead of merging the rewritten pages. Non-page commits (tokens, fonts, ui, shell, demo data, mock) are carried over. |
| `feat/sentry` | +1 / −0 | Sentry (`@sentry/nextjs`), off until a DSN is set | Not this round (waits for Tom's DSN). |
| `claude/build-documents-section-Z4X5x` | +11 / −100 | Old (May 2026) deal-page sections: documents tracker, calls, overdracht checklist with meter readings, seller dashboard with Funda chart, onboarding | Stale. Ideas reused for A1 (inspection checklist) and L4; code not merged. |
| `claude/fix-typescript-errors-zczvH`, `feature/demo-account`, `fix/demo-seed-and-rls`, `feat/real-addresses` | +0 | Already in `main` | Candidates for deletion; **ask Tom first (N7)**. |

### Schema

`supabase/migrations` on `main` holds one file (`20261215_scope_documents_viewings.sql`: `documents.owner_id/signed`, RLS for `documents` and `viewings`). The base schema is **not in the repo**.
Tables the code reads or writes: `agents, bezichtigingen, calls, conditions, contacts, deals, documents, marketing_costs, messages, viewings, viewings_guests, whatsapp_sequences, wwft_entries`.

| Table | State |
| --- | --- |
| `conditions` | Used by the deal page, but not in the live schema according to the prompt; migration only on `feat/reliable-deadlines` (not applied). Replaced by `milestones` (F2). |
| `bids` | Missing. The deal stage `bod` is the only trace of bids. |
| `milestones` | Missing. |
| `funda_stats` | Missing. |
| `documents` | Exists (owner_id/signed added by the 15 Dec migration). Storage bucket and `extractions` missing. |
| `viewings` | Exists; has no `source` column, so Funda viewing requests cannot be counted yet (G1). |

### Findings that touch the non-negotiables

- N2: `Move.nl` appears as if integrated (Wwft card: "Identiteitsverificatie verloopt via Move.nl", document sources "Move.nl/Realworks/Kadaster") on every branch. `package.json` name is `dealflow`. To fix in D4/W6.
- N3: `/api/generate-message` calls the AI provider without a schema or zod; there is a demo mode for the demo user, but no `AI_MODE=demo` switch.
- N4: the Wwft FIU card shows "Geen aanleiding voor ..." as a default outcome. To fix in W3.
- N1: no trace of Kindt + Biesbroeck in any branch (`git grep -i "kindt|biesbroeck"`: no hits). The demo office is called "Voorbeeld Makelaars (demo)"; must become "Havenstad Makelaars" (F4).

## Branch lineage for this round

`main` → `v2/0-inventory` (this file) → `v2/1-foundation` → `v2/2-design` → `v2/3-dashboard` → `v2/4-wwft` → `v2/5-afwikkeling` → `v2/6-funda` → `v2/7-documents` → `v2/8-agenda`.
One PR per phase into `main`, not merged without Tom (N7). Each PR: what changed, screenshots 1440×900 and 390×844, test output, open questions.

## Requirements

### Non-negotiables (checked before every commit)

| ID | Status | Notes |
| --- | --- | --- |
| N1 | done for seed | No K+B data. Seed is now "Havenstad Makelaars" with fictional staff and contacts (`@example.invalid`). `src/lib/demo.ts` / client demo copy still to check in phase 2. |
| N2 | todo | Move.nl labels, `dealflow` package name (D4, W6). `reliable-deadlines` already labels some integrations "Demo-koppeling". |
| N3 | todo | Phase 7 (`src/lib/extract`) and `/api/generate-message`. |
| N4 | todo | W3, audit log. |
| N5 | partly | `feat/design-precise` (D1–D4). |
| N6 | done (phase 1) | vitest removed; all 147 tests run on `tsx --test`. New logic lives in pure modules (`metrics.ts`, `milestones.ts`, `seed/*`). |
| N7 | ongoing | Stop points: live migrations, merge to main, deleting branches, paid services. |

### Phase 1: foundation

| ID | Status | Branch | Notes |
| --- | --- | --- | --- |
| F1 | done | `v2/1-foundation` b735928, 4f9a124 | Merged `feat/bedenktijd` and `feat/reliable-deadlines`; 43 vitest tests ported to node:test; `deadlines.ts` uses `bedenktijd()` (tests updated for Algemene termijnenwet). |
| F2 | done (files, not applied) | 9d4bc58, 3b177a2 | `20261216_deal_dates.sql`, `20261217_v2_foundation.sql`: bids (one accepted per deal), milestones (evidence CHECKs), funda_stats, `viewings.source`, `deals.transaction_type`, document storage, extractions, RLS. App reads/writes conditions through `condition-store.ts` on milestones. **Applied to the live project on 2026-12-16 with Tom's approval** (checked: RLS on, 5 policies, private bucket, 127 existing deals = koop; advisor shows no new issues). |
| F3 | done | 5768b43 | `metrics.ts` adds sold this quarter, avg days to sale, courtage this year, new this month; rentals excluded from value KPIs. Statistieken rewritten on `loadOwnDeals` + `buildDashboard` (cause confirmed: it selected `deals.updated_at`, which does not exist, and swallowed the error). `tests/unit/kpi-consistency.test.ts`; screenshots show the same numbers on Overzicht and Statistieken. Orphan `/dashboard/stats` removed. |
| F4 | done | 3b177a2 | `src/lib/seed/havenstad.ts` (fixed seed, relative to today): 46 deals, 4 agents + 1 assistant, sales + rentals, price per m², viewings weekdays 16:00–19:00 and Saturday 10:00–15:00 (no Sundays/holidays), feedback on every past viewing, bids, milestones, Wwft, Funda demo days. `rows.ts` is the one mapping for `scripts/seed-demo.ts` and the local mock. |
| F5 | done | 3b177a2 | `src/lib/seed/invariants.ts`; `tests/unit/seed.test.ts` runs it for 3 seeds x 5 dates and proves each rule catches a broken dataset (15 mutation tests). The seed script refuses to write data that breaks a rule. |

### Phase 2: design and mobile

| ID | Status | Branch | Notes |
| --- | --- | --- | --- |
| D1 | done | `feat/design-precise` | `src/app/globals.css`, `tailwind.config.ts`. To carry over. |
| D2 | done | `feat/design-precise` | Self-hosted fonts, DM Sans removed. |
| D3 | partly | `feat/design-precise` | Components and render tests exist; not yet used on pages. |
| D4 | partly | `feat/design-precise` | Codemod done on main's pages; 244 inline styles, Move.nl labels and card-grid deal lists remain. |
| D5 | partly | `feat/design-precise` | Shell done (top bar, sheet that closes on tap outside/Escape, bottom tabs). Pages, KPI grid, stacked tables, WhatsApp banner to do. |

### Phase 3: living dashboard

| ID | Status | Branch | Notes |
| --- | --- | --- | --- |
| L1 | done | `v2/3-dashboard` | Overzicht: 4 clickable KPIs (`KpiTile` with source line). "Vandaag doen" max 5, sorted deadline → money → days idle, one alert per deal, rest behind "Alles tonen". Each alert is the concrete next step for that deal (`src/lib/alerts.ts`: deadline, open bid, missing transfer date, Wwft, missing feedback, viewing today/tomorrow, seller quiet, stage-specific idle action). |
| L2 | done | `v2/3-dashboard` | `src/lib/insights.ts`, plain Dutch, no AI: >90 days without bid, price named as minus by ≥5 viewers, past viewings without feedback, seller not contacted >10 days, condition expiring within 2 working days. Each insight links to its evidence (deal section, seller contact, weekrapport). Theme detection in `src/lib/feedback.ts`. |
| L3 | done | `v2/3-dashboard` | Filters makelaar, fase, plaats, soort in the URL (`src/lib/filters.ts`), breadcrumb back. Stage bars (Kantoor, Statistieken) → `/dashboard?fase=…`; makelaar → `/dashboard?makelaar=…` and `/dashboard/agenda?makelaar=…`; rows → deal. Kantoor uses `team_members` + `deals.agent_id` (`src/lib/team-stats.ts`), the fake `idx % 5` team is gone. Deal page: breadcrumb and a Biedingen section. |
| L4 | done | `v2/3-dashboard` | `/dashboard/[dealId]/weekrapport`, printable: viewings and score per week since going live, top 3 plus and minus, Funda funnel shown → bekeken → bewaard → bezichtigd → bod, bid log, rule-based advice (`src/lib/weekly-report.ts`). |

### Phase 4: Wwft

| ID | Status | Notes |
| --- | --- | --- |
| W1 | done | One status ladder per party in `src/lib/wwft.ts` (Niet gestart, Verzoek verstuurd, ID geverifieerd, Risico beoordeeld, Compleet). The Wwft list, the dossier, the alerts, the gate and the export all call it; the random "Voortgang koper" is gone. |
| W2 | done | Each party carries a role: opdrachtgever (the side the office acts for, by default the seller) and wederpartij. Both get the same full check. |
| W3 | done | Risk and FIU decision start empty; saving needs both and stores who and when (`riskPatch`). Old pre-filled values count as not assessed. Audit log `wwft_audit` is append-only (RLS without update/delete, plus a trigger). |
| W4 | done | `useWwftGate` blocks a move to koopakte or later (dossier stage menu, "Deal sluiten", board drag) with a dialog that lists what is missing; going on needs a reason of at least 15 characters, which is logged before the stage changes. |
| W5 | done | UBO step for a legal entity, "ID-kopie vastgelegd" with timestamp, sanctions check split into EU list and national list. Retention end = 5 years after the end of the relationship (transfer), shown in the dossier and export. |
| W6 | done | "ID-verificatie (handmatig)" (or "Demo-koppeling" in demo). No Move.nl, "Dealflow" (package name too) or ✓/✗ left in the UI; statuses are Chips. Placeholders are muted and italic everywhere, value-like examples start with "Bijv.". |
| W7 | done | `/dashboard/[dealId]/wwft-export`: one printable page per dossier (save as PDF from the print dialog) with all fields, decisions, timestamps, retention end and the log. |

### Phase 5: afwikkeling

| ID | Status | Notes |
| --- | --- | --- |
| A1 | done | Tab "Afwikkeling" (`src/components/deal/AfwikkelingSection.tsx`, logic in `src/lib/afwikkeling.ts`): one vertical timeline with status, date, who, evidence and one action per step: koopakte overhandigd, bedenktijd (only when `deals.buyer_is_consumer`, default true), notaris, each condition (vervuld, verlengd only with mail or document, ingeroepen), waarborgsom/bankgarantie, verkocht (derived), courtagefactuur ladder (concept, verzonden, op nota van afrekening, betaald), inspectie (mobile checklist: meters, keys, lijst van zaken, photos, signature), transport, na transport (courtage betaald, bord, review, nazorg contact after 1 year). Steps are created at Koopakte from the deed dates (`milestonesForDeed`, `ensureAfwikkelingMilestones`). |
| A2 | done | Evidence rule (`evidenceProblem`) for every tick; inspection and aftercare cannot be completed while the checklist is incomplete. Reminders 5, 2 and 1 working days before each deadline (`reminderDates`, uses `isNonWorkingDay`); shown per step and feed the urgency chip. |
| A3 | done | `rescheduleForTransfer`: a new transfer date moves inspection (1 working day before), courtagefactuur (7 days before), transport and nazorg, and their reminders; preview before saving. `dissolutionPlan`: invoked condition or used bedenktijd puts the deal back in the marketing phase (stage bezichtiging, "te koop"), clears buyer, price and dates on the deal, withdraws the accepted bid, marks later steps `nvt`, keeps everything in `deal_events`, and lists earlier bidders (best bid first) as calls. `sameHomeAgain` warns when the same seller and buyer sign again for the same address after a bedenktijd dissolution. |
| A4 | done (not live) | `bedenktijdAction` (pure, tested): 08:30 on `messageDay()` one question; Nee sends both messages at 09:00; Ja sends nothing and records "ontbonden (bedenktijd)"; no answer stays a draft; office setting "altijd automatisch versturen, tenzij ik een ontbinding registreer". Templates are the ones from the prompt (`DEFAULT_TEMPLATES`), editable per office, with `{#voorwaarden}` blocks that vanish when no condition is open; "gisteren" becomes the weekday after a weekend. Cron route `/api/bedenktijd` (four UTC runs, DST-proof because the decision is made on Amsterdam time and the state lives in `deal_events`). The route only sends e-mail when `BEDENKTIJD_SEND=on`; the demo account never sends and shows the drafts. |
| A5 | done | Overzicht panel "Afwikkeling deze week" (`AfwikkelingWeek.tsx`): one line per deal, red / amber / green with words, plus the bedenktijd question; each row opens the missing step (`?section=afwikkeling`). |

Seed: `buyer_is_consumer` (every seventh sold deal has a company as buyer, so no bedenktijd), `na_transport` step, inspection on the previous working day, courtage ladder and checklists in `milestones.detail`, koopakte deals 0-4 days old, and a bedenktijd that stays open until its message day has passed. New invariants (in `invariants.ts`) cover the order of these dates; `seed.test.ts` runs all invariants for 60 different dates.

### Phase 6: Funda

| ID | Status | Notes |
| --- | --- | --- |
| G1 | todo | |
| G2 | partly | Demo daily figures with consistent ratios in `feat/design-precise` `demo-data.ts`; `funda.ts` and tests to write. |
| G3 | todo | |

### Phase 7: documents

| ID | Status | Notes |
| --- | --- | --- |
| H1–H6 | todo | `documents` table exists; no storage bucket, no extraction. |

### Phase 5b: agenda with every important date (K1)

| ID | Status | Notes |
| --- | --- | --- |
| B1 | done (not applied) | Table `appointments` (type, `starts_at`/`ends_at`, location, status gepland/gedaan/geannuleerd, `agent_id` so overlap is per agent) with RLS like deals; milestone types extended with 16 deadlines (`20261221_appointments.sql`). |
| B2 | done | `src/lib/agenda-plan.ts` (`buildPlan`): seven phases (acquisitie, voorbereiding, verkoop, afwikkeling, nazorg, huur, Wwft). Stored: viewings, appointments, milestones. Derived: follow-up 2, 7 and 14 days after a waardebepaling without assignment, prijsevaluatie 42 days after going live without a bid, weekly feedback (Monday) and seller report (Friday), nazorg after 1 year and 5 years after transfer (5 years links to Relaties), Wwft ID verification before the deed, energy label that expires before the planned transfer (warning). |
| B3 | done | Agenda page: list (Te laat / Vandaag / Morgen / Deze week / Volgende week / Later) and week view (7 columns on desktop, one day per screen with day buttons on mobile). Filters: phase (with counts), makelaar, dossier. Free time between a makelaar's appointments is shown; under 30 minutes between two addresses is "Krap", overlapping items "Overlap". |
| B4 | done | Every item has an `href`: the deal tab (`?section=...`), or Relaties for an item without a deal (callback, waardebepaling lead). |
| B5 | done | "Nieuwe afspraak" on the agenda and on the deal Overzicht: type, date, from/to, dossier or contact, makelaar; overlap with the same makelaar warns but does not block. |
| B6 | done | Seed gives every deal the dates of its phase (`addPlanning` in `havenstad.ts`, no random numbers, so other data did not change). Invariants: photographer before live, floor plan/sign/questionnaire/label request not after live, `live_funda` equals the live date, assignment end after signing, concept deed < nota < transfer, inspection appointment on the previous working day, aftercare only after transfer, appointments on working days (open house excepted), status follows the date, no overlap per makelaar. 60-date test. |
| B7 | done (not live) | `/api/agenda.ics?token=...`: read-only, token random and shown once, only its SHA-256 hash stored (`agents.ical_token_hash`). Feed: type, property address, time. No names, phone numbers or notes; items without a deal have no location; the demo account has no feed. |

## Not in this round (noted, not built)

Realworks read-only sync, WeFact invoice push, Google Drive / SharePoint connectors, WhatsApp Business, MCP server, merge of `feat/sentry` (waits for Tom's DSN), self-booking for buyers, Belgian buyer flow, rentals.

## Open questions for Tom

1. **conditions vs milestones.** `feat/reliable-deadlines` adds a `conditions` table (not applied). F2 says `milestones` replaces it. Plan: drop the `conditions` migration, store conditions as milestones (`type = 'voorwaarde_financiering'` etc.) and move the conditions editor onto milestones. OK?
2. **Agents in the demo.** F4 wants 4 agents + 1 office assistant. If `agents.id` must match a login user, the seed creates 4 extra auth users flagged `is_demo` (no password shared). Alternative: agents without login. Which do you prefer?
3. **`FEATURE-transactly-afwikkeling.md`** (A4 message templates) is not in the repository. Can you add it, or should I write the templates?
4. **Base schema.** Only one migration is in the repo. A schema-only dump (`supabase db dump --schema-only`, no data) would let me write migrations against the real tables instead of guessing.
5. **Old branches.** `claude/fix-typescript-errors-zczvH`, `feature/demo-account`, `fix/demo-seed-and-rls`, `feat/real-addresses` are fully in `main`; `claude/build-documents-section-Z4X5x` is stale. Delete them? (I will not delete without a yes.)
6. **Rent mix (F4) vs "rentals not in this round".** I read this as: demo data may contain rentals, but no rental-specific flow is built.

## Phase 1 result

- Checks: `npm run lint` (0 errors, existing warnings only), `npm test` 147/147, `npm run build` green (locally with placeholder Supabase env vars).
- Screenshots (`docs/screenshots/v2-1/`, local mock with the Havenstad data): overzicht, pipeline, deal, new-deal, statistieken, kantoor at 1440x900; overzicht, pipeline, deal, wwft, statistieken at 390x844. No page wider than the viewport.
- Assumptions:
  - "Sold" = koopakte signed (koopakte stage or later, on `koopakte_date`); a closed deal without one uses its closing date. "Gesloten" in the F5 rules = transferred.
  - Rentals: `deals.transaction_type = 'huur'`, prices are monthly rent, left out of value/courtage/sales KPIs. No rental flow (open question 6).
  - Agent per deal is generator-only until open question 2 is answered (no agent column on deals).
  - Funda "Aanvragen" is a funnel total in the generator; `funda_stats` has no column for it yet (phase 6).
  - `loadOwnDeals` selects `*` so a column that is not live yet cannot empty every KPI again.
- Migrations applied live on 2026-12-16 (Tom: "Ok"). The storage policy compares the folder name as text, so objects in other buckets can never fail a uuid cast. The new seed runs nightly once this branch reaches `main` (the workflow uses the default branch).

## Phase 3 result

- Checks: lint 0 errors (existing warnings only), `npm test` 209/209, build green, typecheck clean.
- Screenshots in `docs/screenshots/v2-3/`: 14 pages at 1440x900 and 390x844 against the local mock. The screenshot check now also fails on content that a parent clips past the right edge (it found and fixed the pipeline KPI strip and header on mobile).
- Migration `20261218_team_and_assignment.sql` (team_members, deals.agent_id) is **not applied** live. Until it is, the makelaar filter is hidden and Kantoor shows everything under "Niet toegewezen".
- Assumptions:
  - ">90 days without bid" counts from `created_at` (no live date column); only koop deals in lead/bezichtiging/bod.
  - "Seller contacted" = last message to the seller contact; calls are not logged in a table yet.
  - Weekrapport: the live date is the first Funda export day, else the intake date. Score = viewing rating 1-5.
  - "Plus/minus" themes come from fixed word lists, not from AI; a feedback line can count for several themes.
  - Courtage on Kantoor = 1,5% of the agreed price for transfers this month (same as metrics.ts).

## Phase 4 result

- Checks: lint 0 errors, typecheck clean, `npm test` 229/229, build green.
- Screenshots in `docs/screenshots/v2-4/` (19 pages at 1440x900 and 390x844, including the blocking dialog, both parties of a dossier and the export). No horizontal overflow.
- Migration `20261219_wwft_cdd.sql` is **not applied** live. Read-only check of live: 116 `wwft_entries`, no duplicate (deal, contact) pairs, `risk_score` holds '1', '2' and 'laag' from the old default. These are kept but count as not assessed. Without the migration the dossier reads, but saving a step fails with a clear message, and the nightly demo seed must not run from this branch.
- Assumptions:
  - The office acts for the seller unless a row says otherwise (role is stored per party).
  - "Compleet" needs: request, ID verified, ID copy, UBO (legal entity only), PEP, sanctions EU and NL, source of funds, risk and FIU decision.
  - The relationship ends at transfer; retention runs to 5 years after that date.
  - The PDF is the browser's "save as PDF" on a print layout; no PDF library was added.
  - No BSN or document numbers are stored.

## Phase 5 result

- Checks: lint 0 errors, typecheck clean, `npm test` 267/267, build green. Screenshots in `docs/screenshots/v2-5/` (afwikkeling tab, bedenktijd question with drafts, inspection checklist, Overzicht), 1440x900 and 390x844, no horizontal overflow.
- Migration `20261220_afwikkeling.sql` (`deals.buyer_is_consumer`, `milestones.detail`, `deal_events` with insert-only RLS, `agents.bedenktijd_auto_send` and `bedenktijd_templates`) is **not applied** live. Until it is: the tab reads, steps that need the new columns fail on save with a clear message, and the nightly demo seed must not run from this branch.
- Assumptions:
  - "Te koop" is the stage `bezichtiging`; there is no separate stage.
  - A dissolved deal clears buyer, agreed price, koopakte and transfer date on the deal row; the old values are kept in the `deal_events` detail and the milestones.
  - "Op nota van afrekening" is a manual step by the agent; nothing is read from the notary.
  - Verkocht is derived (all conditions done and bedenktijd passed), not stored.
  - Liberation Day counts as a non-working day for the Atw bedenktijd, as in `bedenktijd.ts`; `dates.ts` (used elsewhere) still treats it as a working day.
  - The cron is not deployed with sending enabled; switching `BEDENKTIJD_SEND=on` is Tom's call.
  - Vercel cron plan limits were not checked (four small daily jobs added to `vercel.json`).
- Not covered: the agenda page still shows milestones as before (phase B), no push or mail to the agent for the question (it shows on Overzicht and in the deal), no Playwright test for the tab (screenshots only).

## Phase 5b result

- Checks: lint 0 errors, typecheck clean, `npm test` 293/293, build green. Screenshots in `docs/screenshots/v2-5b/` (list, week, one phase, new appointment) at 1440x900 and 390x844, no horizontal overflow.
- Migration `20261221_appointments.sql` is **not applied** live (needs `20261220_afwikkeling.sql` first). Until then: the agenda reads without appointments, saving a new appointment fails with a clear message, and the nightly demo seed must not run from this branch.
- Assumptions:
  - A viewing counts as 30 minutes.
  - The weekly seller feedback is on Monday and the seller report on Friday; only the next one of each is listed.
  - Wwft ID deadline = the koopakte date, only for deals in the koopakte stage (no other stage has a date to hold on to).
  - Prijsevaluatie applies to lead and bezichtiging deals with a `live_funda` date and no bid; an old one stays "te laat" as a signal.
  - "Nazorg 1 jaar" and "5 jaar" are listed for sold deals only (overdracht, gesloten); rentals have lease start and end instead.
  - Free time and "krap" are computed per makelaar, so the week view shows them only when a makelaar is chosen.
- Not covered: no Playwright test for the new screens (screenshots only), no push or mail reminders, the feed is not tested against Outlook or Google Agenda, no recurring appointments, no calendar free/busy.

## Next

Phase 2 on `v2/2-design` (from `v2/1-foundation`): carry over tokens, fonts, ui components and app shell from `feat/design-precise`, re-run the codemod on top of phase 1, remove emoji (e.g. Overzicht quick actions, alert icons), mobile pass.
