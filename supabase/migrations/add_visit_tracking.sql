-- add_visit_tracking.sql — run once in the Supabase SQL editor. Safe to re-run.
--
-- The Numbers tab. Three things it needs were never written down anywhere:
--
--   1. What a visit really brought in, and the tip. quoted_cents is only an
--      estimate, and a regular Mya types in herself often has no price at all.
--   2. Cancellations. Deleting an appointment deleted the evidence, so there
--      was no way to know how often people cancel, or how late.
--   3. How many hours she was open. Past availability rows are cleaned up by
--      the booking page, so yesterday's opening hours were already gone.

-- ── 1. what happened at the chair ──
-- collected_cents is the full service price INCLUDING any deposit, and never
-- the tip. 0 is a real answer (a trade, a free redo). Null = not entered yet.
alter table bookings add column if not exists collected_cents int check (collected_cents >= 0);
alter table bookings add column if not exists tip_cents       int check (tip_cents >= 0);
alter table bookings add column if not exists closed_out_at   timestamptz;

-- ── 2. cancellations ──
-- No foreign key: the booking row is deleted right after this is written.
create table if not exists cancellations (
  id                uuid primary key default gen_random_uuid(),
  booking_id        uuid,
  name              text,
  phone             text,
  appointment_date  date not null,
  start_time        text,
  duration          int,
  quoted_cents      int,
  deposit_paid      boolean not null default false,
  cancelled_by      text not null check (cancelled_by in ('client', 'mya')),
  hours_notice      numeric,
  created_at        timestamptz not null default now()
);
create index if not exists cancellations_date_idx on cancellations (appointment_date desc);

alter table cancellations enable row level security;
drop policy if exists cancellations_admin_select on cancellations;
drop policy if exists cancellations_admin_insert on cancellations;
drop policy if exists cancellations_admin_delete on cancellations;
create policy cancellations_admin_select on cancellations for select to authenticated using (is_admin(auth.uid()));
create policy cancellations_admin_insert on cancellations for insert to authenticated with check (is_admin(auth.uid()));
create policy cancellations_admin_delete on cancellations for delete to authenticated using (is_admin(auth.uid()));

-- ── 3. opening hours, kept after the day has passed ──
create table if not exists open_hours_log (
  date        date primary key,
  minutes     int not null check (minutes >= 0),
  updated_at  timestamptz not null default now()
);
alter table open_hours_log enable row level security;
drop policy if exists open_hours_log_admin_select on open_hours_log;
create policy open_hours_log_admin_select on open_hours_log for select to authenticated using (is_admin(auth.uid()));

-- Mirrors availability by trigger, so it can't miss a change however the
-- change is made. The booking page deletes availability for today and earlier
-- as housekeeping; those deletes are ignored, which is the whole point.
-- Deleting a FUTURE day is Mya closing it, so that one does count.
create or replace function log_open_hours() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  d date;
begin
  foreach d in array array[
    case when tg_op <> 'INSERT' then old.date end,
    case when tg_op <> 'DELETE' then new.date end
  ] loop
    continue when d is null or d < today or (tg_op = 'DELETE' and d <= today);
    insert into open_hours_log (date, minutes, updated_at)
    select d, coalesce(sum(greatest(0, extract(epoch from (a.end_time - a.start_time)) / 60)), 0)::int, now()
      from availability a where a.date = d
    on conflict (date) do update set minutes = excluded.minutes, updated_at = now();
  end loop;
  return null;
exception when others then
  -- Bookkeeping must never stop Mya changing her hours.
  raise warning 'log_open_hours: %', sqlerrm;
  return null;
end $$;

drop trigger if exists availability_log_open_hours on availability;
create trigger availability_log_open_hours
  after insert or update or delete on availability
  for each row execute function log_open_hours();

-- Start with whatever is on the calendar now.
insert into open_hours_log (date, minutes)
select date, coalesce(sum(greatest(0, extract(epoch from (end_time - start_time)) / 60)), 0)::int
  from availability
 where date >= (now() at time zone 'America/Los_Angeles')::date
 group by date
on conflict (date) do nothing;

-- Report, so a failure can't pass for success.
select
  (select count(*) from information_schema.columns where table_name = 'bookings'
     and column_name in ('collected_cents', 'tip_cents', 'closed_out_at')) = 3 as booking_columns,
  (select count(*) from pg_policies where tablename = 'cancellations') = 3      as cancellations_policies,
  (select count(*) from pg_trigger where tgname = 'availability_log_open_hours') = 1 as hours_trigger,
  (select count(*) from open_hours_log)                                          as days_logged;
