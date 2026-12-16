create sequence if not exists public.claim_doc_number_seq start 1;

create table if not exists public.claim_requests (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null default ('Claim HRD-' || lpad(nextval('public.claim_doc_number_seq')::text, 5, '0')),
  claim_date date not null default current_date,
  applicant text not null,
  claim_type text not null default 'ATK',
  account_id uuid references public.cash_accounts(id) on delete restrict,
  purpose text,
  bank text,
  account_name text,
  account_number text,
  received_by text,
  approved_by text,
  notes text,
  items jsonb not null default '[]'::jsonb,
  total numeric(14,2) not null default 0,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.claim_requests add column if not exists doc_no text;
with numbered as (
  select id, nextval('public.claim_doc_number_seq') as seq
  from public.claim_requests
  where doc_no is null
  order by created_at, id
)
update public.claim_requests as claims
set doc_no = 'Claim HRD-' || lpad(numbered.seq::text, 5, '0')
from numbered
where claims.id = numbered.id;

update public.claim_requests set doc_no = 'Claim ' || doc_no where doc_no like 'HRD-%';
alter table public.claim_requests
  alter column doc_no set default ('Claim HRD-' || lpad(nextval('public.claim_doc_number_seq')::text, 5, '0'));
alter table public.claim_requests alter column doc_no set not null;
create unique index if not exists claim_requests_doc_no_uidx on public.claim_requests(doc_no);

alter table public.claim_requests enable row level security;
drop policy if exists "claim_requests_select_authenticated" on public.claim_requests;
create policy "claim_requests_select_authenticated" on public.claim_requests
for select to authenticated using (true);
drop policy if exists "claim_requests_insert_own" on public.claim_requests;
create policy "claim_requests_insert_own" on public.claim_requests
for insert to authenticated with check (auth.uid() = created_by);
drop policy if exists "claim_requests_update_own" on public.claim_requests;
create policy "claim_requests_update_own" on public.claim_requests
for update to authenticated using (auth.uid() = created_by) with check (auth.uid() = created_by);
drop policy if exists "claim_requests_delete_own" on public.claim_requests;
create policy "claim_requests_delete_own" on public.claim_requests
for delete to authenticated using (auth.uid() = created_by);
grant select, insert, update, delete on public.claim_requests to authenticated;

alter table public.claim_requests add column if not exists account_id uuid references public.cash_accounts(id) on delete restrict;
