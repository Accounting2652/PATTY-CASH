-- PETTY CASH MANAGEMENT | Supabase PostgreSQL schema
-- Run this entire file in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'viewer' check (role in ('admin','finance','viewer')),
  created_at timestamptz not null default now()
);

create table if not exists public.cash_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  opening_balance numeric(16,2) not null default 0 check (opening_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.cash_accounts(id) on delete restrict,
  transaction_date date not null default current_date,
  type text not null check (type in ('income','expense')),
  category text not null,
  description text not null,
  amount numeric(16,2) not null check (amount > 0),
  reference_no text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists transactions_date_idx on public.transactions(transaction_date desc);
-- Claim requests and automatic document numbering
create sequence if not exists public.claim_hrd_doc_seq start with 1;

create table if not exists public.claim_requests (
  id uuid primary key default gen_random_uuid(),
  doc_no text unique,
  claim_date date not null default current_date,
  applicant text not null,
  account_id uuid references public.cash_accounts(id) on delete restrict,
  claim_type text not null,
  purpose text,
  bank text,
  account_name text,
  account_number text,
  received_by text,
  approved_by text,
  notes text,
  items jsonb not null default '[]'::jsonb,
  total numeric(16,2) not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.claim_requests add column if not exists doc_no text;
create unique index if not exists claim_requests_doc_no_uidx on public.claim_requests(doc_no) where doc_no is not null;

select setval(
  'public.claim_hrd_doc_seq',
  coalesce((select max(substring(doc_no from 'Claim HRD-([0-9]+)')::bigint) from public.claim_requests where doc_no ~ '^Claim HRD-[0-9]+
create or replace function public.assign_claim_hrd_doc_no()
returns trigger language plpgsql security definer set search_path = public
as $
begin
  if new.doc_no is null or btrim(new.doc_no) = '' then
    new.doc_no := 'Claim HRD-' || lpad(nextval('public.claim_hrd_doc_seq')::text, 5, '0');
  end if;
  return new;
end;
$;

drop trigger if exists trg_assign_claim_hrd_doc_no on public.claim_requests;
create trigger trg_assign_claim_hrd_doc_no before insert on public.claim_requests for each row execute function public.assign_claim_hrd_doc_no();

alter table public.claim_requests enable row level security;
drop policy if exists "authenticated read claims" on public.claim_requests;
create policy "authenticated read claims" on public.claim_requests for select to authenticated using (true);
drop policy if exists "finance insert own claims" on public.claim_requests;
create policy "finance insert own claims" on public.claim_requests for insert to authenticated with check (public.can_write_cash() and (created_by is null or created_by = auth.uid()));
drop policy if exists "finance update claims" on public.claim_requests;
create policy "finance update claims" on public.claim_requests for update to authenticated using (public.can_write_cash()) with check (public.can_write_cash());
drop policy if exists "finance delete claims" on public.claim_requests;
create policy "finance delete claims" on public.claim_requests for delete to authenticated using (public.can_write_cash());

create index if not exists transactions_account_idx on public.transactions(account_id);

create table if not exists public.company_settings (
  id integer primary key default 1 check (id = 1),
  company_name text not null default 'Nama Perusahaan',
  logo_url text,
  updated_at timestamptz not null default now()
);
insert into public.company_settings(id, company_name) values (1, 'Nama Perusahaan') on conflict (id) do nothing;

insert into public.categories(name) values
 ('ATK'), ('Transport'), ('Makan'), ('Dinas'), ('P3K'), ('Cleaning & Pantry'), ('Entertainment'), ('Lainnya')
on conflict (name) do nothing;

insert into public.cash_accounts(name, opening_balance) values
 ('Petty Cash Kantor', 0), ('Petty Cash FM', 0)
on conflict (name) do nothing;

-- Profile is created automatically after a user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), 'viewer')
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Security-definer helpers avoid recursive profile RLS policies.
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;
-- The configured owner email is an admin even if an older profile row still says viewer.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'email') = 'acountingapp26@gmail.com', false)
      or coalesce(public.current_user_role() = 'admin', false)
$$;
create or replace function public.can_write_cash()
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'email') = 'acountingapp26@gmail.com', false)
      or coalesce(public.current_user_role() in ('admin','finance'), false)
$$;

alter table public.profiles enable row level security;
alter table public.cash_accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.company_settings enable row level security;

drop policy if exists "profiles read self or admin" on public.profiles;
create policy "profiles read self or admin" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "admins update profiles" on public.profiles;
create policy "admins update profiles" on public.profiles for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read accounts" on public.cash_accounts;
create policy "authenticated read accounts" on public.cash_accounts for select to authenticated using (true);
drop policy if exists "admins manage accounts" on public.cash_accounts;
create policy "admins manage accounts" on public.cash_accounts for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read categories" on public.categories;
create policy "authenticated read categories" on public.categories for select to authenticated using (true);
drop policy if exists "admins manage categories" on public.categories;
create policy "admins manage categories" on public.categories for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read transactions" on public.transactions;
create policy "authenticated read transactions" on public.transactions for select to authenticated using (true);
drop policy if exists "finance insert transactions" on public.transactions;
create policy "finance insert transactions" on public.transactions for insert to authenticated
with check (public.can_write_cash() and (created_by is null or created_by = auth.uid()));
drop policy if exists "finance update transactions" on public.transactions;
create policy "finance update transactions" on public.transactions for update to authenticated
using (public.can_write_cash()) with check (public.can_write_cash());
drop policy if exists "finance delete transactions" on public.transactions;
create policy "finance delete transactions" on public.transactions for delete to authenticated
using (public.can_write_cash());

drop policy if exists "authenticated read company settings" on public.company_settings;
create policy "authenticated read company settings" on public.company_settings for select to authenticated using (true);
drop policy if exists "admins update company settings" on public.company_settings;
create policy "admins update company settings" on public.company_settings for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- IMPORTANT: After creating your first account, promote it to admin:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR_EMAIL');
-- Add finance/viewer users by signing them up, then update their role from this SQL editor.

-- Company logo uploads (PNG, JPG, WEBP; maximum 2 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-assets', 'company-assets', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "Public can view company logos" on storage.objects;
create policy "Public can view company logos"
on storage.objects for select
to public
using (bucket_id = 'company-assets');

drop policy if exists "Admins upload company logos" on storage.objects;
create policy "Admins upload company logos"
on storage.objects for insert
to authenticated
with check (bucket_id = 'company-assets' and public.is_admin());

drop policy if exists "Admins update company logos" on storage.objects;
create policy "Admins update company logos"
on storage.objects for update
to authenticated
using (bucket_id = 'company-assets' and public.is_admin())
with check (bucket_id = 'company-assets' and public.is_admin());

drop policy if exists "Admins delete company logos" on storage.objects;
create policy "Admins delete company logos"
on storage.objects for delete
to authenticated
using (bucket_id = 'company-assets' and public.is_admin());
), 0) + 1,
  false
);

create or replace function public.assign_claim_hrd_doc_no()
returns trigger language plpgsql security definer set search_path = public
as $
begin
  if new.doc_no is null or btrim(new.doc_no) = '' then
    new.doc_no := 'Claim HRD-' || lpad(nextval('public.claim_hrd_doc_seq')::text, 5, '0');
  end if;
  return new;
end;
$;

drop trigger if exists trg_assign_claim_hrd_doc_no on public.claim_requests;
create trigger trg_assign_claim_hrd_doc_no before insert on public.claim_requests for each row execute function public.assign_claim_hrd_doc_no();

alter table public.claim_requests enable row level security;
drop policy if exists "authenticated read claims" on public.claim_requests;
create policy "authenticated read claims" on public.claim_requests for select to authenticated using (true);
drop policy if exists "finance insert own claims" on public.claim_requests;
create policy "finance insert own claims" on public.claim_requests for insert to authenticated with check (public.can_write_cash() and (created_by is null or created_by = auth.uid()));
drop policy if exists "finance update claims" on public.claim_requests;
create policy "finance update claims" on public.claim_requests for update to authenticated using (public.can_write_cash()) with check (public.can_write_cash());
drop policy if exists "finance delete claims" on public.claim_requests;
create policy "finance delete claims" on public.claim_requests for delete to authenticated using (public.can_write_cash());

create index if not exists transactions_account_idx on public.transactions(account_id);

create table if not exists public.company_settings (
  id integer primary key default 1 check (id = 1),
  company_name text not null default 'Nama Perusahaan',
  logo_url text,
  updated_at timestamptz not null default now()
);
insert into public.company_settings(id, company_name) values (1, 'Nama Perusahaan') on conflict (id) do nothing;

insert into public.categories(name) values
 ('ATK'), ('Transport'), ('Makan'), ('Dinas'), ('P3K'), ('Cleaning & Pantry'), ('Entertainment'), ('Lainnya')
on conflict (name) do nothing;

insert into public.cash_accounts(name, opening_balance) values
 ('Petty Cash Kantor', 0), ('Petty Cash FM', 0)
on conflict (name) do nothing;

-- Profile is created automatically after a user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), 'viewer')
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Security-definer helpers avoid recursive profile RLS policies.
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;
-- The configured owner email is an admin even if an older profile row still says viewer.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'email') = 'acountingapp26@gmail.com', false)
      or coalesce(public.current_user_role() = 'admin', false)
$$;
create or replace function public.can_write_cash()
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((auth.jwt() ->> 'email') = 'acountingapp26@gmail.com', false)
      or coalesce(public.current_user_role() in ('admin','finance'), false)
$$;

alter table public.profiles enable row level security;
alter table public.cash_accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.company_settings enable row level security;

drop policy if exists "profiles read self or admin" on public.profiles;
create policy "profiles read self or admin" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "admins update profiles" on public.profiles;
create policy "admins update profiles" on public.profiles for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read accounts" on public.cash_accounts;
create policy "authenticated read accounts" on public.cash_accounts for select to authenticated using (true);
drop policy if exists "admins manage accounts" on public.cash_accounts;
create policy "admins manage accounts" on public.cash_accounts for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read categories" on public.categories;
create policy "authenticated read categories" on public.categories for select to authenticated using (true);
drop policy if exists "admins manage categories" on public.categories;
create policy "admins manage categories" on public.categories for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authenticated read transactions" on public.transactions;
create policy "authenticated read transactions" on public.transactions for select to authenticated using (true);
drop policy if exists "finance insert transactions" on public.transactions;
create policy "finance insert transactions" on public.transactions for insert to authenticated
with check (public.can_write_cash() and (created_by is null or created_by = auth.uid()));
drop policy if exists "finance update transactions" on public.transactions;
create policy "finance update transactions" on public.transactions for update to authenticated
using (public.can_write_cash()) with check (public.can_write_cash());
drop policy if exists "finance delete transactions" on public.transactions;
create policy "finance delete transactions" on public.transactions for delete to authenticated
using (public.can_write_cash());

drop policy if exists "authenticated read company settings" on public.company_settings;
create policy "authenticated read company settings" on public.company_settings for select to authenticated using (true);
drop policy if exists "admins update company settings" on public.company_settings;
create policy "admins update company settings" on public.company_settings for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- IMPORTANT: After creating your first account, promote it to admin:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR_EMAIL');
-- Add finance/viewer users by signing them up, then update their role from this SQL editor.

-- Company logo uploads (PNG, JPG, WEBP; maximum 2 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-assets', 'company-assets', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "Public can view company logos" on storage.objects;
create policy "Public can view company logos"
on storage.objects for select
to public
using (bucket_id = 'company-assets');

drop policy if exists "Admins upload company logos" on storage.objects;
create policy "Admins upload company logos"
on storage.objects for insert
to authenticated
with check (bucket_id = 'company-assets' and public.is_admin());

drop policy if exists "Admins update company logos" on storage.objects;
create policy "Admins update company logos"
on storage.objects for update
to authenticated
using (bucket_id = 'company-assets' and public.is_admin())
with check (bucket_id = 'company-assets' and public.is_admin());

drop policy if exists "Admins delete company logos" on storage.objects;
create policy "Admins delete company logos"
on storage.objects for delete
to authenticated
using (bucket_id = 'company-assets' and public.is_admin());
