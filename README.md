# Inventra — Panduan Aplikasi Inventaris Aset IT

Dokumen ini menjelaskan tujuan Inventra, cara kerja aplikasi, peran pengguna, alur aset dan peminjaman, teknologi yang digunakan, arti Docker/VPS/domain, cara menjalankan aplikasi, proses deployment, pemeliharaan, dan keterbatasan yang diketahui.

**Alamat aplikasi production:** <https://app.inventraapp.my.id>

> Jangan menaruh password, token, private key, isi `deploy/production.env`, atau informasi pribadi pengguna di README, GitHub, screenshot, atau chat.

## 1. Ringkasan: Inventra itu apa?

Inventra adalah aplikasi web untuk mencatat dan mengelola aset teknologi informasi milik beberapa PT dalam satu sistem. Contohnya laptop, komputer desktop, monitor, printer, perangkat jaringan, furnitur, dan aksesori.

Dengan Inventra, tim dapat melihat:

- Aset apa yang dimiliki suatu PT.
- Kode aset, kategori, serial number, lokasi, status, dan pemegang aset.
- Garansi dan indikator aset yang butuh perhatian.
- Pengajuan pinjaman, tenggat pengembalian, keputusan Admin, dan kondisi aset setelah kembali.
- Riwayat aktivitas dan lampiran aset yang aksesnya dibatasi.
- Ringkasan jumlah aset tersedia, dipakai, dipinjam, rusak, atau diservis.

Tujuan utamanya adalah membuat pencatatan aset lebih terpusat, konsisten, dan mudah ditelusuri. Inventra **bukan** sistem akuntansi, payroll, procurement/pembelian, helpdesk, atau pemantauan perangkat secara otomatis.

## 2. Cara kerja dari sudut pandang pengguna

1. Pengguna membuka domain melalui browser dan masuk dengan email serta password.
2. Server memeriksa akun, status aktif, dan peran pengguna.
3. Dashboard memuat data yang boleh dilihat pengguna sesuai cakupan PT dan perannya.
4. Pengguna mengajukan atau melakukan tindakan yang tersedia baginya.
5. Backend memvalidasi hak akses dan data, kemudian menyimpan perubahan ke PostgreSQL.
6. Untuk tindakan penting, aplikasi menulis catatan ke histori aset.

Semua pemeriksaan izin juga dilakukan oleh backend/API; tampilan tombol di browser bukan satu-satunya pengaman. Server tetap menolak permintaan yang tidak diizinkan.

## 3. Siapa yang bisa mengakses dan melakukan apa?

Satu akun memiliki salah satu peran berikut.

| Peran | Cakupan data | Penggunaan utama |
| --- | --- | --- |
| **Super Admin** | Semua PT | Menyiapkan PT, akun, dan pengelolaan lintas PT. |
| **Admin PT** | PT yang terhubung ke akunnya | Mengelola pengguna dan pekerjaan inventaris PT tersebut. |
| **Manajemen** | Semua PT, akses baca | Melihat aset, nilai perolehan, dashboard, dan pinjaman tanpa mengubahnya. |
| **Karyawan** | PT sendiri, dengan pembatasan aset | Melihat aset yang relevan dan mengajukan pinjaman aset PT sendiri. |

### Hak akses per fitur

| Fitur/tindakan | Super Admin | Admin PT | Manajemen | Karyawan |
| --- | --- | --- | --- | --- |
| Melihat daftar aset | Semua PT | PT sendiri | Semua PT | Aset tersedia di PT sendiri, aset yang diserahkan kepadanya, dan aset yang sedang dipinjamnya |
| Melihat nilai perolehan | Ya | Ya, PT sendiri | Ya | Tidak |
| Membuat PT | Ya | Tidak | Tidak | Tidak |
| Membuat akun manual | Semua peran | Karyawan PT sendiri saja | Tidak | Tidak |
| Mendaftar sendiri | Dapat dibuat oleh Super Admin | Dapat dibuat oleh Admin PT | Tidak tersedia sebagai pendaftaran mandiri | Dapat mendaftar sebagai Karyawan; harus menunggu persetujuan |
| Menambah aset melalui halaman | Ya, pilih PT pemilik aset dari daftar PT aktif | Ya, hanya PT sendiri | Ditolak dan tombol tidak ditampilkan | Ditolak dan tombol tidak ditampilkan |
| Mengubah detail aset melalui halaman | Belum ada form edit detail di UI | Belum ada form edit detail di UI | Tidak | Tidak |
| Mengubah status/menyerahkan aset | Endpoint API tersedia; kontrol UI aset belum tersedia | Endpoint API tersedia untuk PT sendiri; kontrol UI aset belum tersedia | Tidak | Tidak |
| Mengunggah atau menghapus lampiran | Ya, sesuai cakupan API | Ya, untuk PT sendiri | Tidak dapat mengunggah/menghapus | Tidak dapat mengunggah/menghapus |
| Melihat/mengunduh lampiran | Ya | PT sendiri | Ya | Hanya aset yang diserahkan kepadanya |
| Mengajukan pinjaman | Ya, semua PT | Ya, semua PT | Tidak | Ya, PT sendiri saja |
| Melihat pinjaman | Semua PT | Atas aset PT-nya, dan pengajuan orang PT-nya ke PT lain | Semua PT | Pengajuan miliknya sendiri |
| Menyetujui/menolak pinjaman | Ya | Ya, hanya untuk aset milik PT-nya | Tidak | Tidak |
| Memproses pengembalian pinjaman | Ya | Ya, hanya untuk aset milik PT-nya | Tidak | Tidak |
| Melihat histori aset | Semua PT | PT sendiri | Semua PT | Aset yang diizinkan untuk dilihat |

**Catatan penting:** daftar ini membedakan hak yang diberikan backend dari tombol/form yang tersedia di halaman saat ini. Beberapa endpoint untuk edit detail dan perubahan status aset sudah ada, tetapi belum memiliki kontrol lengkap di UI. Lihat bagian [Keterbatasan saat ini](#13-keterbatasan-saat-ini-dan-pekerjaan-lanjutan).

## 4. Cara akun dibuat

Ada dua jalur pembuatan akun:

### A. Akun dibuat oleh Admin

- Super Admin membuat akun dari menu **Pengguna** dan dapat memilih peran Super Admin, Admin PT, Karyawan, atau Manajemen.
- Admin PT hanya dapat membuat akun Karyawan dan cakupannya otomatis PT miliknya.
- Saat akun dibuat langsung oleh Admin, akun dibuat aktif.
- Password awal diberikan oleh pembuat akun. Jangan membagikannya melalui chat publik; gunakan cara penyerahan yang aman.

### B. Pendaftaran mandiri Karyawan

1. Pengunjung memilih **Daftar sebagai karyawan** pada layar login.
2. Pengunjung mengisi nama, email, PT aktif, password, dan konfirmasi password.
3. Sistem selalu memberi peran Karyawan; pengunjung tidak dapat memilih peran Admin.
4. Akun baru berstatus menunggu persetujuan. Akun belum dapat login sampai Admin PT terkait atau Super Admin menyetujuinya.
5. Admin PT hanya dapat menyetujui pendaftar dari PT-nya; Super Admin dapat menyetujui pendaftar dari semua PT.

Pendaftaran mandiri saat ini terbuka untuk pengunjung dan belum memiliki verifikasi email atau rate limiting. Belum ada fitur lupa/reset password mandiri. Karena aplikasi sudah bisa diakses publik, jangan umumkan pendaftaran secara luas sebelum kontrol tersebut ditambahkan dan diuji.

## 5. Alur pemakaian aplikasi

### Langkah awal organisasi

1. Super Admin masuk menggunakan akun awal yang dibuat saat deployment.
2. Super Admin membuat data PT di menu **Perusahaan**.
3. Super Admin membuat akun Admin PT untuk setiap PT.
4. Admin PT membuat akun Karyawan atau menyetujui pendaftaran Karyawan.
5. Admin menyiapkan daftar aset, lalu memproses pengajuan pinjaman melalui menu **Peminjaman**.

### Menambah dan melihat aset

Super Admin dan Admin PT dapat menambah aset. Admin PT hanya boleh menambahkan aset ke PT yang terhubung ke akunnya. Tombol **Tambah Aset** hanya ditampilkan untuk kedua peran tersebut; API juga memeriksa izin yang sama.

Di form **Tambah Aset**, field **Perusahaan** adalah pilihan PT pemilik aset; field tersebut bukan untuk membuat PT baru. PT baru dibuat oleh Super Admin melalui menu **Perusahaan**. Daftar perusahaan pada form aset diambil dari PT aktif yang boleh diakses pengguna. Jika belum ada PT aktif, Super Admin harus membuatnya terlebih dahulu. Form aset juga meminta nama aset, kategori, serial number, lokasi, dan garansi. Kode aset dibuat otomatis berdasarkan kode PT dan kategori. Daftar bisa dicari, difilter, dan diekspor sebagai CSV.

Klik baris aset untuk melihat detail yang tersedia, lampiran, dan histori. Histori mencatat peristiwa seperti aset ditambahkan atau aktivitas peminjaman. Histori dimuat ulang secara berkala saat detail aset dibuka.

### Status aset

Status yang digunakan di model data:

- `AVAILABLE` — tersedia untuk digunakan/dipinjam.
- `ASSIGNED` — diserahkan tetap kepada pemegang.
- `BORROWED` — sedang dalam peminjaman yang disetujui.
- `IN_SERVICE` — sedang diservis.
- `DAMAGED` — rusak.
- `RETIRED` — dihapus buku/pensiun.

Dashboard menunjukkan ringkasan dan indikator, termasuk garansi yang akan berakhir dalam 90 hari, aset rusak/servis, dan pinjaman yang melewati tenggat. Perhitungan pinjaman terlambat didasarkan pada tenggat yang sudah lewat.

**Batasan UI:** form web saat ini belum menyediakan seluruh tindakan untuk menyerahkan/melepas aset tetap, mengubah status rusak/servis/dihapus buku, atau mengedit semua detail aset. Sebagian endpoint backend tersedia, tetapi belum terhubung ke kontrol di halaman.

### Alur peminjaman

1. Karyawan, Admin PT, atau Super Admin membuka **Peminjaman → Ajukan peminjaman**, lalu memilih aset tersedia. Daftar pilihan dikelompokkan per PT: Admin PT dan Super Admin melihat semua PT aktif, Karyawan hanya PT-nya sendiri.
2. Pemohon mengisi tenggat pengembalian dan tujuan.
3. Sistem menolak pengajuan untuk aset yang tidak tersedia, sudah memiliki pengajuan pending, atau milik PT yang tidak aktif.
4. **Admin PT pemilik aset** (atau Super Admin) menyetujui/menolak.
5. Saat disetujui, status aset berubah menjadi dipinjam.
6. Admin PT pemilik aset memproses pengembalian dan memilih kondisi kembali: tersedia, servis, atau rusak.
7. Peristiwa pengajuan, keputusan, dan pengembalian dicatat dalam histori aset.

Manajemen tidak dapat mengajukan atau memutuskan pinjaman. Karyawan hanya melihat pinjamannya sendiri dan tidak dapat menyetujui atau menandai pinjaman sebagai kembali.

### Permintaan barang oleh Karyawan

Dipakai bila barang yang dibutuhkan tidak ada di PT karyawan, misalnya HP.

1. Karyawan membuka **Peminjaman → Minta barang**, lalu mengisi jenis barang, keperluan, dan tanggal pemakaian.
2. Admin PT karyawan memilih **Carikan aset** dan mengajukan aset tersedia dari PT lain (atau menolak permintaan).
3. Admin PT pemilik aset menyetujui atau menolak. Jika ditolak, permintaan terbuka lagi dan bisa dicarikan dari PT lain.
4. Setelah disetujui, Admin PT karyawan menekan **ACC peminjaman**. Baru saat itu status aset menjadi dipinjam, atas nama karyawan.
5. Pengembalian diproses Admin PT pemilik aset.

Selama menunggu ACC, aset dicadangkan: tidak bisa diajukan orang lain atau diserahkan tetap. Cadangan bisa dibatalkan oleh salah satu Admin PT. Jika asetnya ternyata ada di PT sendiri, langkah 3 dilewati.

Karyawan tidak melihat daftar aset PT lain. Fitur ini memerlukan migration `add_asset_requests` (`npm run db:deploy`).

### Peminjaman antar-PT

Hanya Admin PT (dan Super Admin) yang dapat mengajukan ke PT lain. Contoh: Admin PT A meminjam laptop milik PT B. Peminjam tercatat atas nama Admin PT A.

- **Yang memutuskan** hanya Admin PT B (pemilik aset) atau Super Admin.
- **Admin PT A** dapat memantau pengajuan itu di menu Peminjaman, tetapi tidak dapat menyetujui, menolak, atau memproses pengembalian. Karyawan yang butuh aset PT lain memintanya lewat Admin PT-nya.
- **Data yang terbuka lintas PT** hanya kode, nama, kategori, dan nama PT pemilik. Harga perolehan, serial number, catatan, pemegang, lampiran, histori, dan halaman detail aset PT lain tetap tertutup bagi Admin PT lain dan Karyawan.
- **Aset yang sedang dipinjam** dari PT lain terlihat di menu Peminjaman, tidak di Daftar Aset peminjam.
- **Notifikasi:** ikon lonceng Admin PT menampilkan permintaan barang karyawannya, pengajuan antar-PT yang menunggu keputusan, dan peminjaman yang menunggu ACC; klik untuk membuka menu Peminjaman. Daftar dimuat ulang setiap 30 detik. Peminjam belum mendapat notifikasi hasil keputusan, dan belum ada notifikasi email.

### Lampiran aset

- Format yang diterima: JPG/JPEG, PNG, WebP, dan PDF.
- Ukuran maksimum: 5 MB per file.
- Isi file diperiksa agar sesuai dengan jenis yang dikirim.
- Berkas disimpan privat pada volume Docker, bukan di folder publik website.
- Admin PT/Super Admin dapat mengunggah dan menghapus lampiran sesuai cakupan PT.
- Akses unduh memerlukan sesi login dan izin terhadap aset tersebut.

## 6. Arsitektur aplikasi: frontend, backend, database

Frontend dan backend berada dalam **satu aplikasi Next.js**, bukan dua server terpisah.

| Bagian | Teknologi | Penjelasan sederhana |
| --- | --- | --- |
| Frontend | Next.js App Router, React, TypeScript | Halaman yang dilihat dan digunakan dari browser: login, dashboard, daftar aset, peminjaman, perusahaan, dan pengguna. |
| Backend | Next.js Route Handlers, TypeScript, Zod | Endpoint API yang menerima permintaan dari halaman, memeriksa sesi/peran/cakupan PT, memvalidasi input, lalu menjalankan operasi. |
| ORM/database client | Prisma | Penghubung bertipe antara kode backend dan database; schema serta migration ada di folder `prisma/`. |
| Database | PostgreSQL 16 | Penyimpanan akun, PT, aset, pemegang, pinjaman, histori, dan metadata lampiran. |
| Password/sesi | bcryptjs, JWT, cookie | Password disimpan sebagai hash. Sesi browser memakai cookie HTTP-only bertanda tangan dan berlaku 8 jam. Pada production cookie menggunakan atribut Secure karena HTTPS. |
| Reverse proxy | Traefik yang dikelola Dokploy | Menerima koneksi web pada port 80/443, mengelola HTTPS, lalu meneruskan permintaan ke aplikasi. |

### Alur permintaan pengguna

```text
Browser
  -> https://app.inventraapp.my.id
  -> Traefik di Dokploy (HTTPS dan reverse proxy)
  -> Next.js di jaringan Docker Dokploy (port 3000)
  -> API dan aturan akses
  -> Prisma
  -> PostgreSQL di jaringan Docker privat
```

Port aplikasi `3000` tidak dipublikasikan ke host; database juga tidak dipublikasikan. Dashboard Dokploy memiliki akses langsung melalui port host `3000` selain domain HTTPS, sehingga akses port tersebut masih perlu dibatasi. Pengguna Inventra seharusnya hanya mengakses aplikasi melalui HTTPS.

## 7. Docker, VPS, domain, GitHub: fungsinya apa?

### Docker

Docker membungkus aplikasi dan layanan pendukung di container agar dependency dan cara menjalankannya konsisten. Docker Compose production mengatur:

- Container aplikasi Next.js dan migrasi database saat deployment dari Dokploy.
- Koneksi aplikasi ke PostgreSQL yang dikelola terpisah di VPS.
- Pemeriksaan kesehatan aplikasi dan volume upload persisten.

Container dapat dimulai ulang tanpa menghapus data di volume. Namun volume bukan pengganti backup. Docker Desktop di laptop **tidak perlu terus menyala** untuk website production.

### VPS

VPS adalah server virtual yang selalu online. VPS Inventra memakai Ubuntu dan menjalankan Docker, PostgreSQL, Dokploy, Traefik, serta aplikasi. Laptop digunakan untuk mengubah kode; deployment production dibangun dan dikelola melalui Dokploy.

Spesifikasi VPS yang sedang dipakai: 2 vCPU, sekitar 2 GiB RAM, dan disk sekitar 40 GB. Build aplikasi pernah berhasil di server ini, tetapi kapasitas RAM dan disk perlu dipantau saat jumlah pengguna, database, dan lampiran bertambah.

### Domain dan DNS

Domain adalah alamat yang mudah diingat, bukan tempat penyimpanan aplikasi. DNS mengarahkan `app.inventraapp.my.id` dan `deploy.inventraapp.my.id` ke VPS. Traefik melayani HTTPS untuk aplikasi dan dashboard Dokploy.

### GitHub

Repository GitHub menyimpan source code dan riwayat versi. GitHub App Dokploy diberi akses hanya ke repository Inventra. Secret production tetap berada di VPS dan tidak disimpan di GitHub.

### Alur kerja dari perubahan sampai online

```text
Developer mengubah kode di laptop
  -> menjalankan build dan tes yang relevan
  -> commit dan push ke branch master GitHub
  -> GitHub memberi tahu Dokploy melalui webhook
  -> Dokploy mengambil source dan membangun Compose
  -> migrasi dijalankan lalu aplikasi diperbarui
  -> verifikasi health check dan website
```

Ringkasnya, aplikasi dikembangkan dengan Next.js/React di laptop; backend memvalidasi permintaan dan PostgreSQL menyimpan data. Push ke branch `master` memicu Dokploy untuk mengambil source, membangun aplikasi, menjalankan migrasi, dan memperbarui service. Traefik mengarahkan domain ke aplikasi dan melayani HTTPS. Health check memastikan aplikasi dan database tersambung.

Setelah deployment berhasil, aplikasi tetap berjalan di VPS walaupun laptop dimatikan. Docker Desktop laptop hanya dibutuhkan untuk pengembangan lokal atau pengujian dengan database lokal.

## 8. Deployment production saat ini

Deployment menggunakan:

- Website: <https://app.inventraapp.my.id>
- Dashboard Dokploy: <https://deploy.inventraapp.my.id>
- VPS Ubuntu, Docker Engine, Dokploy, dan Traefik.
- Compose GitHub: `docker-compose.dokploy.yml`, branch `master`, trigger `On Push`.
- PostgreSQL 16 tetap dikelola terpisah; Compose aplikasi memakai volume upload eksternal `inventra_inventra_uploads`.
- File runtime secret VPS: `/etc/dokploy/inventra-runtime.env` (root-only, tidak masuk Git).

Saat deployment berjalan, service `migrate` menerapkan migration Prisma sebelum aplikasi diperbarui. Database dan volume upload yang sudah ada tetap digunakan.

Untuk login pertama, gunakan email dan password Super Admin yang dipilih saat bootstrap. Kredensial production berbeda dari akun demo lokal. Jangan mencatat password di README atau mengirimkannya ke orang lain tanpa kanal aman.

### Memperbarui deployment

Setelah perubahan diuji dan dikirim ke branch `master`, GitHub App memicu deployment otomatis di Dokploy. Pantau status dan log pada service Inventra di dashboard Dokploy. Jika perlu, deployment juga dapat dijalankan manual dari dashboard tersebut.

Health check dari browser atau terminal:

```bash
curl --fail --show-error https://app.inventraapp.my.id/api/health
```

Untuk detail deployment dan log, buka service Inventra di dashboard Dokploy.


Respons sehat berisi status aplikasi `ok` dan database `connected`. Endpoint publik yang sama dapat dibuka di `/api/health`.

## 9. Development lokal

Prasyarat: Node.js 22, npm, dan Docker Desktop.

Jalankan dari PowerShell di folder repository:

```powershell
Copy-Item .env.example .env
docker compose up -d
npm ci
npx prisma migrate dev
npm run db:seed
npm run dev
```

Lalu buka <http://localhost:3000>. `docker-compose.yml` lokal menyalakan PostgreSQL untuk development. Seed lokal menyediakan data contoh:

- Super Admin: `admin@inventra.id`
- Admin PT: `mja@inventra.id`
- Password development default: `admin123`

`DEMO_SEED_PASSWORD` dapat diatur sebelum seed untuk memakai password lokal lain. **Jangan jalankan seed demo di production dan jangan gunakan kredensial demo production.**

Perintah kerja umum:

```powershell
npm run build
npm run test:security
npm run lint
```

Jika mengubah struktur database, buat migration development yang sesuai dan review file migration sebelum production menerapkannya. Jangan mengedit database production secara manual tanpa backup dan rencana pemulihan.

## 10. Keamanan, data, dan backup

- Password akun di-hash sebelum disimpan; password asli tidak disimpan di database.
- Cookie sesi bersifat HTTP-only, dibatasi 8 jam, dan Secure pada production.
- Backend membatasi akses berdasarkan role dan PT.
- Lampiran tidak disajikan dari folder publik dan endpoint unduhan memerlukan otorisasi.
- PostgreSQL hanya berada di jaringan Docker internal; jangan membuka port `5432`.
- Jangan membuka port aplikasi `3000` langsung ke internet.
- Firewall host dan firewall provider sebaiknya hanya mengizinkan SSH `22`, HTTP `80`, dan HTTPS `443`.
- `AUTH_SECRET` dan `POSTGRES_PASSWORD` harus unik, acak, berbeda satu sama lain, serta tidak boleh berada di Git.
- File `deploy/production.env` perlu memiliki izin terbatas dan tidak boleh dicetak ke log/chat.

### Backup wajib

Volume persisten bukan backup. Repo menyediakan skrip `scripts/backup.sh` (dan tes `tests/backup-selftest.sh`), tetapi **penjadwalan di VPS belum dipasang**; itu langkah manual administrator (lihat di bawah).

Perintah (dari folder proyek):

```bash
bash scripts/backup.sh run                 # buat backup baru -> ./backups
bash scripts/backup.sh verify              # pulihkan backup terbaru ke database sementara & bandingkan jumlah baris
bash scripts/backup.sh restore backups/inventra-db-XXXX.dump --into inventra_pulih
```

Yang dilakukan skrip:
- `pg_dump` format custom ke berkas `.dump` (izin 600, folder 700) + checksum `.sha256`. Ditulis ke berkas `.part` dulu dan baru dipindah bila lengkap, jadi kegagalan tidak meninggalkan backup setengah jadi.
- Folder lampiran ikut diarsipkan bila `BACKUP_UPLOADS_DIR` diisi.
- Rotasi: backup milik skrip yang lebih tua dari `RETENTION_DAYS` (default 14) dihapus; berkas lain tidak disentuh.
- `verify` memeriksa checksum, memulihkan ke database sementara, membandingkan jumlah baris tiap tabel, lalu menghapus database sementara. `--strict` menggagalkan bila ada perbedaan.
- `restore` tidak pernah menimpa apa pun tanpa `--replace --yes`, dan menolak berkas yang checksumnya tidak cocok.
- Koneksi dari `DATABASE_URL` (lingkungan atau `.env`); tambahkan `PG_CONTAINER=<nama container postgres>` bila `pg_dump` tidak terpasang di host dan Postgres berjalan di Docker. Kredensial tidak dicetak ke log.

Memasang di VPS (manual, oleh administrator):
1. Salin repo/skrip ke VPS dan pastikan `DATABASE_URL` serta (bila perlu) `PG_CONTAINER` benar. Uji dulu dengan `run` lalu `verify` secara manual.
2. Jadwalkan lewat cron, misalnya harian pukul 02:30 (`crontab -e`), dengan `BACKUP_DIR` di luar folder repo dan `BACKUP_UPLOADS_DIR` menunjuk ke volume lampiran:
   `30 2 * * * cd /path/inventra && BACKUP_DIR=/var/backups/inventra PG_CONTAINER=<container> bash scripts/backup.sh run >> /var/log/inventra-backup.log 2>&1`
3. **Salin backup keluar dari VPS** (mis. `rclone`/`rsync` ke penyimpanan lain, terenkripsi). Backup yang hanya ada di VPS yang sama ikut hilang bila VPS rusak.
4. Jalankan `verify` secara berkala (mis. mingguan) dan setelah mengubah cara backup. Backup yang belum pernah diuji pulih belum bisa dianggap ada.
5. Backup berisi data sensitif (termasuk hash password): batasi aksesnya.

Daftar kewajiban administrator:

1. Menjadwalkan backup PostgreSQL (skrip di atas).
2. Membackup folder lampiran juga, bukan hanya database.
3. Menyimpan salinan terenkripsi di lokasi terpisah dari VPS.
4. Menetapkan berapa lama backup disimpan dan siapa yang dapat mengaksesnya.
5. Menguji pemulihan secara berkala.
6. Membuat backup sebelum migration penting.

Tanpa backup file lampiran, metadata lampiran di database bisa tersisa sementara file aslinya hilang.

## 11. Memantau dan merawat VPS

Tidak ada dashboard maintenance VPS di dalam Inventra. Pantau server melalui panel provider Sumopod dan terminal SSH.

### Panel Sumopod

- Buka VPS `semm_vps`, lalu tab **Usage** untuk melihat metrik pemakaian yang disediakan provider.
- Tab **Access** menampilkan alamat dan cara akses VPS.
- Tab **Firewall** mengatur filter jaringan di sisi provider. Batasi aturan masuk ke TCP `22`, `80`, dan `443`; hapus aturan `Allow All`. Firewall UFW di Ubuntu juga harus tetap aktif dengan aturan yang sesuai.
- Periksa masa aktif/penagihan melalui **Renew**. Gunakan **Upgrade** jika kapasitas tidak lagi cukup.

Panel provider dan UFW adalah dua lapisan firewall berbeda. Jangan menghapus aturan SSH `22` saat sedang mengelola firewall, dan biarkan sesi SSH yang aktif tetap terbuka sampai koneksi baru berhasil diuji.

### Pemeriksaan rutin melalui SSH

Jalankan setiap perintah secara terpisah setelah login SSH ke VPS.

Status container:

```bash
cd ~/inventra
```

```bash
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml ps
```

Container `app` dan `postgres` seharusnya berstatus `healthy`. Container `migrate` yang menampilkan `Exited (0)` setelah migration selesai adalah normal.

### Menyalakan dan mematikan Docker di VPS

Periksa apakah layanan Docker berjalan:

```bash
sudo systemctl is-active docker
```

Output `active` berarti layanan Docker hidup, tetapi belum tentu aplikasi Inventra berjalan. Pastikan juga container `app` dan `postgres` berstatus `healthy` dengan perintah `docker compose ... ps` di atas, lalu cek endpoint health.

Jika layanan Docker berhenti, nyalakan:

```bash
sudo systemctl start docker
```

Untuk menyalakan layanan Docker otomatis saat VPS boot:

```bash
sudo systemctl enable docker
```

Setelah Docker hidup, mulai aplikasi Inventra:

```bash
cd ~/inventra
```

```bash
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml up -d
```

Untuk menghentikan aplikasi dan database sementara tanpa menghapus datanya:

```bash
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml stop
```

Perintah `stop` membuat website dan database tidak tersedia sampai container dinyalakan kembali dengan `up -d`. Untuk menghentikan seluruh layanan Docker di VPS, termasuk kemungkinan container lain:

```bash
sudo systemctl stop docker
```

Jangan menghentikan layanan Docker pada VPS jika website harus tetap online. Jangan memakai `down -v`; opsi tersebut dapat menghapus volume database dan lampiran.

Tes aplikasi, HTTPS, dan koneksi database:

```bash
curl --fail --show-error https://app.inventraapp.my.id/api/health
```

Respons sehat berisi `{"status":"ok","database":"connected"}`.

### Melihat isi database melalui SSH

Untuk pemeriksaan langsung, jalankan perintah berikut di terminal SSH VPS, bukan di PowerShell laptop. Database tidak dipublikasikan ke internet; jangan membuka port `5432`.

Masuk ke folder aplikasi:

```bash
cd ~/inventra
```

Buka prompt PostgreSQL melalui container:

```bash
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml exec postgres psql -U inventra -d inventra
```

Di prompt `inventra=#`, tampilkan daftar tabel:

```sql
\dt
```

Contoh query baca-saja untuk melihat beberapa aset:

```sql
SELECT "code", "name", "category", "status" FROM "Asset" LIMIT 10;
```

Untuk melihat perusahaan:

```sql
SELECT "name", "code", "active" FROM "Company";
```

Keluar dari prompt PostgreSQL:

```sql
\q
```

Gunakan halaman Inventra untuk melihat dan mengelola data sehari-hari. Hindari perintah SQL yang mengubah atau menghapus data production kecuali sudah memahami dampaknya dan memiliki backup.

Periksa beban sistem, RAM, dan ruang disk:

```bash
uptime
```

```bash
free -h
```

```bash
df -h /
```

Perhatikan load CPU, RAM yang tersedia, dan ruang disk yang tersisa. Database, image Docker, serta lampiran menggunakan ruang di disk VPS. Spesifikasi VPS yang sedang dipakai sekitar 2 vCPU, 2 GiB RAM, dan 40 GB disk; jika ruang atau RAM terus menipis, kurangi beban atau rencanakan upgrade.

Container aplikasi dan database:

```bash
sudo docker ps
```

Jika aplikasi bermasalah, periksa tab **Logs** pada service Inventra di Dokploy.

Jangan membagikan log mentah ke publik; log dapat berisi email pengguna, data operasional, atau informasi sensitif.

### Pembaruan keamanan Ubuntu

Lakukan pembaruan keamanan secara berkala pada waktu maintenance:

```bash
sudo apt update
```

```bash
sudo apt upgrade
```

Baca prompt yang tampil sebelum menyetujui pembaruan. Jika pembaruan memasang kernel baru, jadwalkan reboot. SSH akan terputus saat reboot; tunggu server hidup, sambungkan lagi, lalu verifikasi dengan `uname -r`. Jangan menjalankan `do-release-upgrade` untuk berpindah versi Ubuntu tanpa rencana migrasi dan backup.

Jangan gunakan `docker compose down -v`, `docker volume prune`, atau `docker system prune --volumes` sebagai langkah rutin. Perintah tersebut dapat menghapus data production.

Monitoring berbasis alert dan penjadwalan backup di VPS belum dikonfigurasi (skrip backup sudah tersedia). Untuk cara menyiapkan backup database serta lampiran, lihat bagian [Backup wajib](#backup-wajib).

## 12. Keterbatasan saat ini dan pekerjaan lanjutan

Hal-hal ini perlu diketahui sebelum operasional penuh atau membagikan situs secara luas:

1. ~~Form Tambah Aset belum lengkap~~ — **selesai**: tanggal perolehan, harga perolehan, dan catatan kini tersedia.
2. ~~Belum ada UI edit aset~~ — **selesai**: tombol *Ubah data* di detail aset.
3. ~~Serah/lepas aset dan ubah status belum ada di UI~~ — **selesai**: panel *Tindakan aset* (serahkan, lepas, servis, rusak, tandai tersedia, hapus buku).
4. ~~Filter status belum mencakup semua status~~ — **selesai**.
5. ~~Pengembalian pinjaman belum menyediakan semua kondisi~~ — **selesai**: tersedia, servis, atau rusak.
6. ~~Registrasi terbuka belum memiliki rate limiting~~ — **sebagian selesai**: login dibatasi 5 kegagalan per email dan 20 per IP per 15 menit, pendaftaran 5 percobaan per IP per jam, ganti password 5 kegagalan per 15 menit (respons 429). Pembatas berada di memori satu proses (reset saat restart, tidak dibagi antar-instance). Alamat IP diambil dari entri terkanan `X-Forwarded-For` (asumsi satu proxy tepercaya, mis. Traefik). **Verifikasi email belum ada.**
7. ~~Belum ada reset password~~ — **sebagian selesai**: pengguna dapat mengganti password sendiri (menu *Ganti password*) dan Admin dapat mereset password pengguna (Admin PT hanya karyawan PT-nya). Lupa password mandiri lewat email **belum ada** (butuh layanan email). Notifikasi email juga belum ada.
8. **Backup**: skrip backup/verify/restore sudah ada dan diuji (`npm run test:backup`, 39 pemeriksaan), tetapi **jadwal cron dan penyalinan ke luar VPS belum dipasang** di production; itu perlu dikerjakan administrator.
9. ~~Tinjau advisories dependency~~ — **selesai (audit 2026-12-18): `npm audit` melaporkan 0 kerentanan.** Rinciannya:
   - `cross-spawn` (kritis, hanya berdampak di Windows) dan `minimatch` (rendah) diperbarui lewat `npm audit fix`. Keduanya hanya alat pengembangan (ESLint).
   - `effect` dan `deepmerge-ts` dibawa oleh Prisma CLI 6.x yang memaku versi lamanya; perbaikan resmi baru ada di Prisma 7 (perubahan besar). Sebagai gantinya dipakai `overrides` di `package.json` (`effect` 3.22.6, `deepmerge-ts` 8.0.2). Telah diuji: `prisma validate`, `generate`, `migrate deploy` dari nol, `migrate status`, dan seed. **Cabut override ini saat Prisma dinaikkan ke versi yang sudah memperbaikinya**, supaya tidak menutupi masalah di masa depan.
   - Image production (`runner`) tidak memuat `effect`/`deepmerge-ts` sama sekali; paket itu hanya ada di service `migrate` (target `builder`) yang berjalan sebentar saat deploy. Kopi `npm` bawaan image dasar `node:22-alpine` masih memuat `cross-spawn` 7.0.6; itu milik image dasar, bukan dependency proyek, dan hanya rentan di Windows. Dockerfile memakai tag `node:22-alpine` yang bergerak, jadi build baru otomatis mengambil image dasar terbaru.
   - Ulangi audit secara berkala: `npm audit` (semua) dan `npm audit --omit=dev` (hanya production).

README ini mencatat kondisi yang ditemukan pada kode saat dibuat. Perbarui bagian ini setiap kali keterbatasan diperbaiki.

### Keamanan akun (branch `feature/security-hardening`)

- **Sesi terikat ke password dan status akun.** Token sesi memuat sidik jari hash password dan setiap permintaan memeriksa database: akun harus ada dan aktif, dan password belum berubah. Akibatnya mengganti/mereset password, atau menonaktifkan akun, langsung mengakhiri sesi lama. Peran dan PT juga selalu dibaca dari database, jadi perubahan hak akses langsung berlaku. **Setelah rilis ini, semua pengguna perlu login ulang satu kali** (token lama tidak memuat sidik jari).
- Waktu respons login sama untuk email terdaftar maupun tidak (bcrypt selalu dijalankan).
- Tes: `npm run test` (semua), `npm run test:unit` (pembatas), `npm run test:features` (API fitur + keamanan). Tes API membuat dan menghapus data ujinya sendiri; atur `TEST_BASE_URL`, `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD` bila perlu. `test:security` (lama) membutuhkan akun demo hasil seed.

### Fitur tambahan (branch `feature/inventory-enhancements`)

- **QR code per aset**: di detail aset, dengan tombol cetak label. QR berisi tautan `/?asset=<id>`; setelah login, aset langsung terbuka. Pemindaian memakai kamera ponsel biasa (aplikasi tidak memindai sendiri karena `Permissions-Policy` memblokir kamera).
- **Ekspor CSV** (terbaca di Excel) dan **impor CSV** (Admin, maks. 500 baris, template tersedia di dialog impor; endpoint `POST /api/assets/import`). Kode PT dipakai pada kolom `kode_pt`.
- **Grafik dashboard**: status, kategori, PT, dan total nilai perolehan (hanya peran yang boleh melihat harga).
- **Peringatan**: lonceng notifikasi dan panel *Perlu perhatian* kini memfilter daftar aset.
- **Pencarian/filter lanjutan**: kategori, garansi sampai tanggal, urutan, dan paginasi; pencarian mencakup pemegang dan lokasi.
- **Mode gelap** dan tampilan kartu di ponsel.

## 13. Troubleshooting singkat

### Tidak bisa login

- Pastikan memakai akun production, bukan kredensial seed lokal.
- Email dan password harus sama dengan yang dibuat untuk akun.
- Akun hasil pendaftaran mandiri belum bisa login sebelum Admin PT/Super Admin menyetujuinya.
- Tidak ada reset password otomatis; hubungi administrator yang mengelola VPS jika password hilang.

### Website tidak terbuka

- Pastikan DNS domain mengarah ke IP VPS yang benar.
- Pastikan firewall provider dan UFW mengizinkan TCP `80` dan `443`.
- Pastikan Traefik dan service Dokploy aktif; cek tab **Logs** pada service jika perlu.
- Aplikasi Inventra diakses melalui `https://app.inventraapp.my.id`. Dashboard Dokploy tersedia melalui `https://deploy.inventraapp.my.id`.
- DNS resolver dapat menyimpan jawaban lama untuk sementara setelah perubahan record.

### API health gagal

Di VPS, periksa container dan log:

```bash
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml ps
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml logs --tail=100 app
sudo docker compose --env-file deploy/production.env -f docker-compose.production.yml logs --tail=100 postgres
```

Jangan menyalin log atau output yang berisi secret ke chat publik. Jangan jalankan `docker compose down -v` sebagai langkah troubleshooting karena opsi `-v` menghapus volume data.

### Pengguna tidak dapat melihat data

- Periksa peran pengguna dan `companyId` yang terhubung ke akun.
- Admin PT dan Karyawan hanya melihat data PT masing-masing.
- Karyawan hanya melihat sebagian aset sesuai status dan kaitan aset dengannya.
- Manajemen hanya memiliki akses baca.
- Verifikasi bahwa akun aktif dan bukan pendaftar yang masih menunggu persetujuan.

## 14. Endpoint API utama

Semua endpoint yang memuat data sensitif memerlukan autentikasi dan otorisasi sesuai role.

- Autentikasi: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- Pendaftaran: `GET|POST /api/auth/register`.
- PT: `GET|POST /api/companies` (pembuatan PT hanya Super Admin).
- Pengguna: `GET|POST /api/users`, `PATCH /api/users/:id` (persetujuan Karyawan).
- Aset: `GET|POST /api/assets`, `GET|PATCH /api/assets/:id`.
- Tindakan aset: `POST /api/assets/:id/actions`.
- Histori: `GET /api/assets/:id/history`.
- Lampiran: `GET|POST /api/assets/:id/attachments`, `GET|DELETE /api/assets/:id/attachments/:attachmentId`.
- Peminjaman: `GET|POST /api/borrowings`, `PATCH /api/borrowings/:id`.
- Permintaan barang: `GET|POST /api/requests`, `PATCH /api/requests/:id`.
- Aset yang dapat dipinjam (semua PT, data pengenal saja): `GET /api/assets/borrowable`.
- Health: `GET /api/health`.

Transisi penting aset dan peminjaman memakai transaksi database dan menulis histori. Endpoint bukan pengganti UI; akses langsung tetap harus mengikuti aturan otorisasi.

## 15. Struktur repository

- `src/app/page.tsx` — halaman utama, dashboard, form, dan tampilan pengguna.
- `src/app/api/` — handler API backend.
- `src/lib/auth.ts` — pembuatan dan pemeriksaan sesi.
- `src/lib/prisma.ts` — koneksi Prisma.
- `src/lib/asset-attachments.ts` — akses, validasi, dan lokasi penyimpanan lampiran.
- `prisma/schema.prisma` — model database.
- `prisma/migrations/` — migration database.
- `prisma/seed.ts` — data contoh untuk development.
- `scripts/create-admin.ts` — mekanisme bootstrap Super Admin.
- `docker-compose.yml` — service database lokal.
- `docker-compose.production.yml` — stack VPS production.
- `Dockerfile` — image migrasi/build dan image aplikasi runtime.
- `deploy/production.env.example` — template environment tanpa secret.
- `tests/security-api.test.ts` — tes akses role, tenant, autentikasi, dan lampiran.

## 16. Daftar istilah

- **Aset:** barang yang dicatat dan dimiliki suatu PT.
- **PT/tenant:** organisasi pemilik data aset; Admin PT dan Karyawan dibatasi ke PT terkait.
- **Frontend:** halaman dan interaksi yang berjalan di browser.
- **Backend/API:** kode server yang memvalidasi permintaan dan menjalankan aturan bisnis.
- **Database:** penyimpanan terstruktur untuk akun dan data aplikasi.
- **Prisma/ORM:** alat untuk berinteraksi dengan database melalui kode bertipe dan migration.
- **Container:** proses aplikasi/database yang dijalankan dan diisolasi oleh Docker.
- **Volume Docker:** penyimpanan persisten yang tetap ada ketika container diganti.
- **VPS:** server virtual yang terus online.
- **Domain/DNS:** nama website dan catatan yang mengarahkannya ke server.
- **Reverse proxy:** service di depan aplikasi yang menerima trafik web dan meneruskannya ke aplikasi.
- **HTTPS/TLS:** koneksi web terenkripsi yang melindungi lalu lintas antara browser dan server.
- **Migration:** perubahan terkontrol pada struktur database yang disimpan sebagai versi.
- **Rate limiting:** pembatasan jumlah permintaan dalam jangka waktu tertentu untuk mengurangi spam/penyalahgunaan.
