-- add_expenses.sql — run once in the Supabase SQL editor. Safe to re-run.
--
-- The Money tab: what Mya spends (supplies, booth rent, tools…) next to what
-- her bookings bring in, so profit and the tax set-aside are one glance away.
--
-- Everything here is admin-only, like bookings. Receipts live in a PRIVATE
-- bucket: a receipt can carry a card's last four digits and a home address,
-- so it's viewed through short-lived signed URLs, never a public link.

create table if not exists expenses (
  id            uuid primary key default gen_random_uuid(),
  expense_date  date not null,
  category      text not null,
  description   text not null default '',
  amount_cents  int  not null check (amount_cents > 0),
  receipt_path  text,            -- path in the private "receipts" bucket
  created_at    timestamptz not null default now()
);

create index if not exists expenses_date_idx on expenses (expense_date desc);

alter table expenses enable row level security;

drop policy if exists expenses_admin_select on expenses;
drop policy if exists expenses_admin_insert on expenses;
drop policy if exists expenses_admin_update on expenses;
drop policy if exists expenses_admin_delete on expenses;
create policy expenses_admin_select on expenses for select to authenticated using (is_admin(auth.uid()));
create policy expenses_admin_insert on expenses for insert to authenticated with check (is_admin(auth.uid()));
create policy expenses_admin_update on expenses for update to authenticated using (is_admin(auth.uid())) with check (is_admin(auth.uid()));
create policy expenses_admin_delete on expenses for delete to authenticated using (is_admin(auth.uid()));

-- What share of profit to park for taxes. Nevada has no state income tax;
-- 25% roughly covers self-employment tax plus federal at her level.
alter table settings add column if not exists tax_set_aside_percent int not null default 25;

insert into storage.buckets (id, name, public)
  values ('receipts', 'receipts', false)
  on conflict (id) do nothing;

drop policy if exists receipts_admin_select on storage.objects;
drop policy if exists receipts_admin_insert on storage.objects;
drop policy if exists receipts_admin_delete on storage.objects;
create policy receipts_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and is_admin(auth.uid()));
create policy receipts_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and is_admin(auth.uid()));
create policy receipts_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and is_admin(auth.uid()));

-- Report, so a failure can't pass for success.
select
  (select count(*) from information_schema.tables where table_name = 'expenses') = 1 as expenses_table,
  (select count(*) from pg_policies where tablename = 'expenses') = 4                 as expenses_policies,
  (select count(*) from storage.buckets where id = 'receipts' and not public) = 1    as receipts_bucket_private,
  (select count(*) from information_schema.columns
     where table_name = 'settings' and column_name = 'tax_set_aside_percent') = 1    as tax_percent_column;
