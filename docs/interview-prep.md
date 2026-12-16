# Interview prep: Transactly (reliable deadlines)

**1. How do you calculate a deadline in working days?** Dates are plain `YYYY-MM-DD` strings so time zones cannot shift them. A working day is Monday to Friday minus Dutch public holidays (Easter computed with the Meeus algorithm). `addWorkingDays` and `workingDaysBetween` are tested against each other (adding n days and counting back gives n), across weekends and Christmas.

**2. How are extensions modelled?** A condition keeps its original `deadline` and may get `extended_until`. The effective date is the later of the two, so history is not lost and an earlier "extension" is ignored. An open condition past its effective date shows as "verlopen" without changing the stored status.

**3. Why derive the waarborgsom date?** Not every deal has it entered. The app falls back to koopakte date + 10 working days and labels it "(afgeleid)". It is an assumption; an entered date always wins.

**4. How did you design the alerts?** One alert per deal (the most important), because five alerts for one deal bury the other deals. Ranking: nearest deadline, then courtage at stake, then days idle. Pipeline and Overview call the same function, so they agree; a test checks it.

**5. How did you fix the contradicting numbers?** Each page had its own rule (agreed price only vs. asking price included, all closed deals vs. created this year). I moved every definition into one pure module, wrote the definition in a data dictionary, and unit-tested each metric with hand-checkable numbers.

**6. Why drafts instead of automatic messages?** A wrong or badly timed message to a client harms trust. Everything is a draft the agent edits and approves; in demo mode nothing is sent and the UI says so.

**7. What would you do before applying the migration to production?** Run the read-only checks at the bottom of the file (does `conditions` exist, which legacy statuses exist), review the policy change (the old policies on `conditions` are dropped, replaced by an owner-scoped one), and test on a copy first.

**8. What are the limits?** Courtage 1.5% and the default condition durations are assumptions. The client portal `/inchecken` is a viewing-guest check-in, not a document upload portal; uploads would need Supabase Storage and policies. The Kantoor team is a demo team.

## Must be able to demo and explain
- A deadline from conditions through `deadlineItemsForDeal` to the "Vandaag doen" row
- Why alerts are ranked deadline, money, idle
- Where each dashboard number comes from (`metrics.ts`)
- Draft review: nothing is sent without approval
