# Data dictionary

Every number on a dashboard comes from `src/lib/metrics.ts` (and, for deadlines, `src/lib/deadlines.ts`). Pipeline, Overzicht, Kantoor and the daily digest use the same functions, so they cannot disagree. Unit tests: `tests/unit`.

## Metrics

| Metric | Definition | Where |
|---|---|---|
| Actieve deals | Number of deals whose stage is not `gesloten` | `computeMetrics` |
| Pipeline waarde | Sum over active deals of the **best known price**: agreed price, else asking price, else legacy `value`, else 0 | `dealPrice` |
| Gesloten dit jaar | Deals in stage `gesloten` whose **closing date** is in the current calendar year. Closing date = `transfer_date`, else the creation date | `closedDate` |
| Courtage dit jaar | `COURTAGE_RATE` (1,5%) of the agreed price of deals closed this year (closing date as above) | `courtageThisYear` |
| Verkocht dit kwartaal | Deals in stage koopakte or later whose **sold date** is in the current calendar quarter. Sold date = `koopakte_date`; a closed deal without one uses its closing date; otherwise not counted | `soldDate`, `soldThisQuarter` |
| Gem. dagen tot verkoop | Mean calendar days from `created_at` (intake) to sold date, over deals sold in the last 365 days; "—" when none | `avgDaysToSale` |
| Nieuw deze maand | Deals whose `created_at` falls in the current calendar month | `newThisMonth` |
| Courtage verwacht deze maand | 1.5% of the agreed price, for active deals that **have an agreed price** and whose `transfer_date` falls in the current calendar month | `COURTAGE_RATE` |
| Urgente deadlines | Open deadline items (below) due within 7 calendar days or already late | `isUrgent` |

Courtage rate 1.5% (excl. VAT) is an **assumption**, not read from a contract. The old contradictions (4.9M vs 8.06M, closed 4 vs 0, "verwacht deze maand" summing all active deals) came from each page using its own rule (agreed price only vs. asking price included; all closed deals vs. created this year).

Every KPI screen (Overzicht, Pipeline, Kantoor, Statistieken) loads deals with at least `DASHBOARD_DEAL_COLUMNS` (`src/lib/deal-query.ts`) and reads its numbers from `buildDashboard`. `tests/unit/kpi-consistency.test.ts` enforces this.

## Deadlines

All dates are `YYYY-MM-DD` strings; working days are Monday to Friday excluding Dutch public holidays (New Year, Good Friday, Easter Sunday and Monday, King's Day, Ascension, Whit Sunday and Monday, 25 and 26 December; Liberation Day counts as a working day).

| Item | Date | Notes |
|---|---|---|
| Voorwaarde (condition) | `deadline`, or `extended_until` when that is later | Only `status = open`. Shown as "verlopen" when past its (extended) deadline |
| Bedenktijd | `koopakte_date` + 3 working days | Shown until it has passed |
| Waarborgsom / bankgarantie | `waarborgsom_deadline`, else `koopakte_date` + 10 working days (assumption) | Hidden once `waarborgsom_received` |
| Notaris | `notary_date` | Future only |
| Overdracht | `transfer_date` | Deals not yet closed |

Reminder levels count working days from today: `overdue` (< 0), `1d` (0 to 1), `2d`, `5d`, `later`. The daily digest lists items at exactly 5, 2, 1 working days, today, and late ones.

Default conditions created when a deal enters Koopakte (editable): financiering (15 working days), bouwkundige keuring (10), NHG (15), counted from `koopakte_date` (set to today if empty). These durations are defaults chosen for the demo, not legal values.

## "Vandaag doen" (alerts)

At most one alert per deal (the most important candidate: deadline in its reminder window, then a missing transfer date, then idle > 7 days). Across deals the list is ranked by 1. nearest deadline (working days), 2. courtage at stake (agreed price × 1.5%), 3. days idle. The first 5 are shown; the rest is behind "Alles tonen". Idle = days since the last message on the deal (or creation date).

## Tables

Migration files (review and apply by hand, never applied automatically): `supabase/migrations/20261216_deal_dates.sql` and `20261217_v2_foundation.sql`.

- `deals` gets `koopakte_date`, `waarborgsom_deadline`, `waarborgsom_received`, `notary_date`.
- `milestones(deal_id, owner_id, type, label, due_date, extended_until, status open | vervuld | verlengd | ingeroepen | verlopen | nvt, done_at, evidence_kind document | mail | datum, evidence_document_id, evidence_ref, note)`. Conditions are milestones of type `voorwaarde_financiering | voorwaarde_bouwkundige_keuring | voorwaarde_nhg | voorwaarde_overig`; `src/lib/milestones.ts` maps them to the `Condition` shape the deadline logic uses. The database refuses `vervuld`/`ingeroepen` without evidence and `verlengd` without written proof and a new date.
- `bids(deal_id, bidder_contact_id, amount, conditions[], proposed_transfer_date, status uitgebracht | tegenbod | afgewezen | geaccepteerd | ingetrokken, counter_amount)`, at most one `geaccepteerd` per deal.
- `funda_stats(deal_id, export_date, shown, viewed, saved, source funda_desk_export | demo, created_by)`, one row per day and source.
- `viewings.source` (`funda | eigen | qr | overig`): Funda viewing requests are viewings with source `funda`.
- `documents` gets `storage_path`, `mime_type`, `size_bytes`, `uploaded_by`; private bucket `deal-documents`; `extractions(document_id, deal_id, document_type, extractor demo | live, model, fields, status concept | bevestigd | handmatig, confirmed_by, confirmed_at)`.
