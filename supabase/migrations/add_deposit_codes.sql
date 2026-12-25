-- add_deposit_codes.sql — run once in the Supabase SQL editor. Safe to re-run.
--
-- One-time codes that skip the $20 deposit, for giveaway winners. Mya makes
-- them in Settings; /api/redeem-code (service role) is the only thing that
-- marks one used. The public can't read the table.
create table if not exists public.deposit_codes (
  code text primary key,
  note text,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by text,
  booking_id uuid
);
alter table public.deposit_codes enable row level security;
revoke all on public.deposit_codes from anon;
grant select, insert, delete on public.deposit_codes to authenticated;
grant all on public.deposit_codes to service_role;
drop policy if exists deposit_codes_admin_select on public.deposit_codes;
drop policy if exists deposit_codes_admin_insert on public.deposit_codes;
drop policy if exists deposit_codes_admin_delete on public.deposit_codes;
create policy deposit_codes_admin_select on public.deposit_codes for select to authenticated using (is_admin(auth.uid()));
create policy deposit_codes_admin_insert on public.deposit_codes for insert to authenticated with check (is_admin(auth.uid()));
create policy deposit_codes_admin_delete on public.deposit_codes for delete to authenticated using (is_admin(auth.uid()) and used_at is null);
