-- lock_bookings_and_roles.sql — run once in the Supabase SQL editor. Safe to re-run.
--
-- Anyone with the site's public key could add rows straight into bookings:
-- fake appointments, or a stranger's number for the reminder job to text.
-- Online bookings are written by the Stripe webhook with the service role,
-- which skips these rules, so only Mya's dashboard login needs to insert.
--
-- Any login could also edit its own profile row, including role, and so make
-- itself admin. The site never edits profiles, so nobody gets to.
begin;
drop policy if exists bookings_public_insert on public.bookings;
drop policy if exists bookings_admin_insert on public.bookings;
create policy bookings_admin_insert on public.bookings
  for insert to authenticated
  with check (is_admin(auth.uid()));
drop policy if exists profiles_self_update on public.profiles;
commit;
