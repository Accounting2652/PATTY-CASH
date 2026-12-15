-- Repair Petty Cash transaction permissions and required dropdown data.
-- Run in Supabase Dashboard > SQL Editor, using the PETTY CASH project.

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(lower(auth.jwt() ->> 'email') = 'acountingapp26@gmail.com', false)
    or coalesce(public.current_user_role() = 'admin', false)
$$;

create or replace function public.can_write_cash()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(lower(auth.jwt() ->> 'email') = 'acountingapp26@gmail.com', false)
    or coalesce(public.current_user_role() in ('admin', 'finance'), false)
$$;

-- Ensure the admin account has the correct role.
update public.profiles
set role = 'admin'
where id in (
  select id from auth.users
  where lower(email) = 'acountingapp26@gmail.com'
);

-- Restore the cash-source and category options used by the transaction form.
insert into public.cash_accounts (name, opening_balance)
values ('Petty Cash Kantor', 0), ('Petty Cash FM', 0)
on conflict (name) do nothing;

insert into public.categories (name)
values
  ('ATK'), ('Transport'), ('Makan'), ('Dinas'), ('P3K'),
  ('Cleaning & Pantry'), ('Entertainment'), ('Lainnya')
on conflict (name) do nothing;

alter table public.cash_accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.company_settings enable row level security;

drop policy if exists "authenticated read accounts" on public.cash_accounts;
create policy "authenticated read accounts"
on public.cash_accounts for select to authenticated
using (true);

drop policy if exists "admins manage accounts" on public.cash_accounts;
create policy "admins manage accounts"
on public.cash_accounts for all to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "authenticated read categories" on public.categories;
create policy "authenticated read categories"
on public.categories for select to authenticated
using (true);

drop policy if exists "admins manage categories" on public.categories;
create policy "admins manage categories"
on public.categories for all to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists "authenticated read transactions" on public.transactions;
create policy "authenticated read transactions"
on public.transactions for select to authenticated
using (true);

drop policy if exists "finance insert transactions" on public.transactions;
create policy "finance insert transactions"
on public.transactions for insert to authenticated
with check (
  public.can_write_cash()
  and (created_by is null or created_by = auth.uid())
);

drop policy if exists "finance update transactions" on public.transactions;
create policy "finance update transactions"
on public.transactions for update to authenticated
using (public.can_write_cash())
with check (public.can_write_cash());

drop policy if exists "finance delete transactions" on public.transactions;
create policy "finance delete transactions"
on public.transactions for delete to authenticated
using (public.can_write_cash());

drop policy if exists "authenticated read company settings" on public.company_settings;
create policy "authenticated read company settings"
on public.company_settings for select to authenticated
using (true);

drop policy if exists "admins update company settings" on public.company_settings;
create policy "admins update company settings"
on public.company_settings for all to authenticated
using (public.is_admin())
with check (public.is_admin());

select
  (select count(*) from public.cash_accounts) as jumlah_sumber_kas,
  (select count(*) from public.categories) as jumlah_kategori,
  (select role from public.profiles where id = auth.uid()) as role_pengguna;

-- PostgreSQL table privileges are separate from Row Level Security policies.
-- Grant the authenticated role the SQL privileges needed by the app;
-- RLS policies above still decide which rows/actions are allowed.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.cash_accounts,
  public.categories,
  public.transactions,
  public.company_settings
to authenticated;
grant select, update on table public.profiles to authenticated;
