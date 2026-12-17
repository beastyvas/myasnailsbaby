-- "Deposit not required" — run once in the Supabase SQL editor. Safe to re-run.
-- (Also included in repair_schema.sql.)
--
-- For clients Mya rebooks at the chair: no deposit was ever asked for, so the
-- dashboard shows the full price due and doesn't flag the booking UNPAID.
-- `paid` stays false, so nothing treats it as a $20 deposit to keep or credit.

alter table bookings add column if not exists deposit_waived boolean not null default false;
