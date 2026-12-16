-- Dates on deals that the deadline guard needs (additive, nullable: existing rows are untouched).
-- REVIEW BEFORE APPLYING. Not applied to any database. Safe to run more than once.
-- (The `conditions` table that an earlier version of this file created is replaced by `milestones`,
--  see 20261217_v2_foundation.sql.)

alter table public.deals add column if not exists koopakte_date date;          -- date the signed deed was handed to the buyer
alter table public.deals add column if not exists waarborgsom_deadline date;   -- deposit / bank guarantee due date (optional override)
alter table public.deals add column if not exists waarborgsom_received boolean not null default false;
alter table public.deals add column if not exists notary_date date;            -- appointment at the notary
