-- Petty Cash company logo upload storage setup
-- Run once in Supabase Dashboard > SQL Editor.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-assets', 'company-assets', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = true,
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
