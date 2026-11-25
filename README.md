# Inventra — Inventaris Aset IT

MVP multi-PT menggunakan Next.js, TypeScript, PostgreSQL, Prisma, dan Docker.

## Jalankan lokal

Prasyarat: Node.js 22 LTS, npm, dan Docker Desktop.

```powershell
Copy-Item .env.example .env
docker compose up -d
npm ci
npx prisma migrate dev
npm run db:seed
npm run dev
```

Buka http://localhost:3000. Seed hanya untuk development dan tidak menghapus data lama. Akun demo awal:

- Super Admin: `admin@inventra.id`
- Admin PT: `mja@inventra.id`
- Password development default: `admin123`

Set `DEMO_SEED_PASSWORD` sebelum menjalankan seed jika ingin password lokal berbeda. Jangan gunakan akun/password demo di lingkungan yang dapat diakses publik.

## Fungsi MVP yang tersedia

- Login dan role Super Admin, Admin PT, Karyawan, dan Manajemen.
- Pendaftaran mandiri akun Karyawan; akun baru menunggu persetujuan Admin PT sebelum login.
- Scope data PT untuk Admin PT dan karyawan.
- Daftar, pencarian, filter, tambah/edit aset, dan ekspor CSV.
- Kode aset otomatis per PT dan kategori; serial number unik.
- Penyerahan tetap, pelepasan aset, status servis/rusak/dihapus buku.
- Pengajuan peminjaman, persetujuan/penolakan, tenggat, pengembalian, dan catatan append-only.
- Pengelolaan perusahaan serta akun lewat API.
- Lampiran aset privat (JPG, PNG, WebP, PDF; maksimal 5 MB) dengan unduhan terotorisasi.
- Harga perolehan disembunyikan dari karyawan.
- Health endpoint: `/api/health`.

## Database dan migration

File schema ada di `prisma/schema.prisma`. Migration development:

```powershell
npx prisma migrate dev --name nama-perubahan
```

Terapkan migration yang sudah direview pada database deployment:

```powershell
$env:DATABASE_URL = "postgresql://..."
npm run db:deploy
```

`npm run db:seed` mengisi data demo untuk development, dilarang pada production.

## Lampiran dan penyimpanan persisten

Lampiran disimpan di luar `public/` pada `ASSET_UPLOAD_DIR` (default `.data/uploads`) dan hanya dapat diunduh melalui endpoint terautentikasi. Gunakan disk persisten atau object storage privat untuk deployment. Jangan gunakan filesystem ephemeral serverless sebagai penyimpanan lampiran.

Jika sudah memiliki lampiran dari versi lama di `public/uploads`, jalankan `npm run db:migrate-legacy-attachments` sekali sebelum membuka deployment baru. Setelah berhasil, hapus salinan arsip direktori `public/uploads` jika masih ada.

## Deploy ke Vercel + PostgreSQL terkelola

Pilihan awal yang sederhana adalah Vercel untuk Next.js dan Neon (atau PostgreSQL terkelola lain) untuk database.

1. Push repository ke GitHub dan import repository pada Vercel.
2. Buat PostgreSQL production dan salin connection string TLS. Untuk migration gunakan URL direct database; untuk runtime gunakan pooled URL bila provider merekomendasikannya.
3. Sebelum deploy pertama, dari komputer tepercaya jalankan `npm run db:deploy` dengan `DATABASE_URL` production. Jangan menjalankan demo seed.
4. Atur Vercel environment variables untuk Production (dan Preview bila ada):
   - `DATABASE_URL` — PostgreSQL dengan TLS.
   - `AUTH_SECRET` — nilai acak minimal 32 karakter; buat dengan `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
5. Deploy dari Vercel dan uji `/api/health`, login, serta akses role.
6. Buat akun Super Admin production dengan migrasi bootstrap/skrip administratif aman sebelum membuka akses pengguna. Jangan memakai kredensial demo.
7. Fitur lampiran memerlukan object storage privat yang kompatibel atau layanan persisten terpisah; filesystem fungsi Vercel tidak persisten dan tidak boleh dipakai untuk lampiran.
8. Aktifkan backup database, batas koneksi, log/error monitoring, dan custom domain/HTTPS.

Jangan masukkan kredensial production ke Git, chat, atau file `.env.example`. Gunakan pengaturan rahasia di provider dan rotasi rahasia jika pernah terekspos.

## Deploy Docker ke VPS

Compose production menjalankan PostgreSQL privat, migrasi Prisma, dan aplikasi. Database serta lampiran memakai volume persisten; port aplikasi hanya terikat ke `127.0.0.1:3000`, jadi pasang reverse proxy TLS di depan. Untuk satu aplikasi internal, mulai dengan VPS Ubuntu LTS 2 vCPU/4 GB RAM dan disk yang cukup untuk database, lampiran, serta backup.

1. Siapkan VPS, pasang Docker Engine dan Compose plugin. Firewall hanya membuka SSH, HTTP (80), dan HTTPS (443); jangan membuka port PostgreSQL (5432) atau aplikasi (3000) ke internet.
2. Clone repository ke VPS. Jangan kirim file `.env` atau secret ke Git.
3. Buat environment production:

   ```bash
   cp deploy/production.env.example deploy/production.env
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   Jalankan perintah generator dua kali: satu hasil untuk `POSTGRES_PASSWORD`, satu hasil berbeda untuk `AUTH_SECRET`. Ganti juga `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, dan `BOOTSTRAP_ADMIN_PASSWORD` dengan nilai unik; password admin minimal 16 karakter. `POSTGRES_PASSWORD` dibuat base64url agar aman dimasukkan ke connection URL.
4. Validasi konfigurasi tanpa mencetak secret ke chat:

   ```bash
   docker compose --env-file deploy/production.env -f docker-compose.production.yml config --quiet
   ```

5. Deploy pertama:

   ```bash
   docker compose --env-file deploy/production.env -f docker-compose.production.yml up -d --build
   docker compose --env-file deploy/production.env -f docker-compose.production.yml ps
   ```

   Service `migrate` menerapkan migration lalu membuat Super Admin awal satu kali. Setelah container app sehat dan bootstrap berhasil, hapus tiga variabel `BOOTSTRAP_ADMIN_*` dari `deploy/production.env`, lalu simpan file itu dengan izin baca terbatas.
6. Pasang domain yang Anda miliki pada IP VPS, lalu atur Caddy atau reverse proxy lain untuk meneruskan HTTPS ke `127.0.0.1:3000`. Contoh Caddyfile:

   ```text
   inventaris.domain-anda.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   HTTPS/domain diperlukan karena cookie login production bersifat `Secure`. Jangan membuka login melalui HTTP biasa.
7. Verifikasi `/api/health`, login Super Admin, buat Admin PT, uji pendaftaran karyawan dan persetujuan, lalu uji akses PT. Aktifkan backup terjadwal untuk PostgreSQL **dan** volume `inventra_uploads`; lakukan uji restore sebelum mengundang pengguna.

Untuk update aplikasi setelahnya, push perubahan ke repository, pull di VPS, lalu jalankan kembali perintah `up -d --build`. Jangan jalankan seed demo di production. Simpan backup sebelum migration penting dan awasi log container.

Jika belum memiliki VPS atau domain, deploy publik belum dapat dilakukan dengan aman. Siapkan keduanya terlebih dahulu; jangan membagikan SSH key, password, atau nilai secret di chat. Pendaftaran terbuka juga perlu rate limiting dan verifikasi email sebelum diumumkan ke publik.

## API utama

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET|POST /api/auth/register`, `PATCH /api/users/:id` (persetujuan akun Karyawan oleh Admin PT/Super Admin)
- `GET|POST /api/assets`, `GET|PATCH /api/assets/:id`
- `GET|POST /api/assets/:id/attachments`, `GET|DELETE /api/assets/:id/attachments/:attachmentId`
- `POST /api/assets/:id/actions`, `GET /api/assets/:id/history`
- `GET|POST /api/borrowings`, `PATCH /api/borrowings/:id`
- `GET|POST /api/companies`
- `GET|POST /api/users`

Permintaan perubahan status aset dan peminjaman menggunakan transaction dan menulis riwayat. Riwayat tidak dapat diubah lewat API aplikasi.

## Sebelum membuka akses publik

- Buat akun Super Admin awal dengan mekanisme bootstrap yang terkontrol dan segera hapus/nonaktifkan mekanisme tersebut.
- Tambahkan rate limiting login, pemulihan password, verifikasi identitas, dan kebijakan sesi.
- Registrasi terbuka membuat akun Karyawan pending; aktifkan rate limiting dan pertimbangkan verifikasi email sebelum deployment publik.
- Tetapkan keputusan final tentang peminjaman lintas PT, limit durasi, dan alur persetujuan atasan.
- Jalankan uji akses role dan tenant pada environment staging.
- Tinjau dependency audit dan kebijakan backup/restore.
