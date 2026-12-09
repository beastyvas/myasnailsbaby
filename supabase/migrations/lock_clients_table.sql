-- lock_clients_table.sql — safe to re-run. Applied 2026-12-09.
--
-- `clients` (Mya's per-client labels and notes) had row level security OFF,
-- so anyone holding the site's public anon key could read or change it.
-- Only the signed-in dashboard uses it, so admin-only matches every caller.
-- Server routes use the service role key, which bypasses RLS anyway.

alter table public.clients enable row level security;
drop policy if exists clients_admin_select on public.clients;
drop policy if exists clients_admin_insert on public.clients;
drop policy if exists clients_admin_update on public.clients;
drop policy if exists clients_admin_delete on public.clients;
create policy clients_admin_select on public.clients for select to authenticated using (is_admin(auth.uid()));
create policy clients_admin_insert on public.clients for insert to authenticated with check (is_admin(auth.uid()));
create policy clients_admin_update on public.clients for update to authenticated using (is_admin(auth.uid())) with check (is_admin(auth.uid()));
create policy clients_admin_delete on public.clients for delete to authenticated using (is_admin(auth.uid()));
