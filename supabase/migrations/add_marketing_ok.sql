-- add_marketing_ok.sql — run once in the Supabase SQL editor. Safe to re-run.
--
-- Whether the client ticked the optional "text me when I'm due" box when they
-- booked. Null = never asked (every booking before this). Only true allows
-- the automatic rebooking nudge.
alter table public.bookings add column if not exists marketing_ok boolean;
update public.settings set rebook_after_weeks = 4
  where id = 'c5d1931e-8603-4f6e-ac4e-e6cf6bd839a9' and rebook_after_weeks = 3;
