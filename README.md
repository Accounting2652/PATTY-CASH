# Petty Cash Management

Web app untuk mengelola Petty Cash Kantor dan Petty Cash FM dengan React, Vite, Supabase Auth, dan Supabase PostgreSQL.

## Fitur
- Login, pendaftaran, dan reset password melalui Supabase Auth.
- Dua kas terpisah: Petty Cash Kantor dan Petty Cash FM.
- Saldo awal dan saldo berjalan dihitung dari transaksi.
- Kas masuk dan kas keluar, tanggal, kategori, keterangan, dan nomor referensi.
- Kategori standar ATK, P3K, Cleaning & Pantry, Makan, Operasional, Lainnya; admin dapat menambah kategori.
- Laporan bulanan dengan pie chart pengeluaran per kategori.
- Export Excel untuk rincian transaksi dan saldo kas.
- Role admin, finance, viewer dengan Row Level Security.
- Pengaturan nama dan URL logo perusahaan.
- Tampilan responsif dengan tema sky blue.

## 1. Siapkan database Supabase
1. Buka project Supabase.
2. Masuk ke **SQL Editor**.
3. Buka file `supabase/schema.sql` di repository ini, salin seluruh isinya, lalu jalankan di SQL Editor.
4. Buka **Authentication → Users** dan buat akun pertama (atau daftar melalui aplikasi setelah konfigurasi).
5. Setelah akun dibuat, buka SQL Editor dan jadikan akun pertama admin:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'EMAIL_ADMIN_KAMU');
   ```
   Ganti alamat email dengan email admin yang digunakan.
6. Atur URL redirect Auth di **Authentication → URL Configuration** sesuai alamat aplikasi saat sudah dipublikasikan.

## 2. Konfigurasi aplikasi
Ambil **Project URL** dan **anon/public key** dari **Project Settings → API** di Supabase. Jangan gunakan `service_role` key di frontend.

Buat environment variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

## 3. Jalankan lokal untuk pengembangan
Node.js diperlukan hanya untuk pengembangan/build; pengguna akhir cukup membuka aplikasi melalui browser.
```bash
npm install
npm run dev
```

Build produksi:
```bash
npm run build
```

## Catatan deployment
Repository ini menyimpan source code dan skema database. Untuk alamat web produksi, build aplikasi perlu dipublikasikan pada layanan hosting web yang mendukung static SPA dan environment variables. GitHub tetap menjadi tempat source code; Supabase menjadi backend dan database. Tidak ada APK atau aplikasi desktop.
