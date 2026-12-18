#!/usr/bin/env bash
# Tes mandiri scripts/backup.sh. Memakai database sementara sendiri (tidak menyentuh database aplikasi).
# Prasyarat: Docker dan container PostgreSQL berjalan (default: inventra-postgres).
#   PG_CONTAINER=inventra-postgres PG_USER=inventra bash tests/backup-selftest.sh
set -uo pipefail

PG_CONTAINER="${PG_CONTAINER:-inventra-postgres}"
PG_USER="${PG_USER:-inventra}"
SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/scripts/backup.sh"
SRC_DB="inventra_selftest_src_$$"
WORK="$(mktemp -d)"
export PG_CONTAINER BACKUP_DIR="$WORK/backups"
export DATABASE_URL="postgresql://$PG_USER:x@localhost:5432/$SRC_DB?schema=public"
unset BACKUP_UPLOADS_DIR RETENTION_DAYS

pass=0; fail=0
ok()   { pass=$((pass+1)); printf '  PASS  %s\n' "$1"; }
bad()  { fail=$((fail+1)); printf '  FAIL  %s\n' "$1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }
expect_fail() { local name="$1"; shift; if "$@" >"$WORK/out" 2>&1; then bad "$name (seharusnya gagal)"; else ok "$name"; fi; }
psql_x() { docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "${2:-postgres}" -v ON_ERROR_STOP=1 -tAc "$1"; }
cleanup() {
  for db in "$SRC_DB" "${SRC_DB}_pulih" "${SRC_DB}_lain"; do
    docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$db\" WITH (FORCE)" >/dev/null 2>&1
  done
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -tAc "SELECT datname FROM pg_database WHERE datname LIKE 'inventra_verify_%'" 2>/dev/null \
    | while read -r d; do [ -n "$d" ] && docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$d\" WITH (FORCE)" >/dev/null 2>&1; done
  rm -rf "$WORK"
}
trap cleanup EXIT

docker exec "$PG_CONTAINER" true 2>/dev/null || { echo "Container '$PG_CONTAINER' tidak berjalan."; exit 2; }
psql_x "CREATE DATABASE \"$SRC_DB\"" >/dev/null || { echo "Tidak dapat membuat database uji."; exit 2; }
psql_x "CREATE TABLE \"Asset\"(id serial primary key, name text, note text); CREATE TABLE \"User\"(id serial primary key, email text); CREATE TABLE kosong(id int);
        INSERT INTO \"Asset\"(name,note) SELECT 'aset '||g, 'baris '||g FROM generate_series(1,250) g;
        INSERT INTO \"Asset\"(name,note) VALUES ('Kutip '' ganda \" dan koma, ok', E'unicode: éñ 日本語 — emoji 💻\nbaris baru');
        INSERT INTO \"User\"(email) VALUES ('a@example.test'),('b@example.test');" "$SRC_DB" >/dev/null

echo "== Backup"
"$SCRIPT" run >"$WORK/run.out" 2>&1; rc=$?
[ $rc -eq 0 ] && ok "backup berhasil" || { bad "backup berhasil"; cat "$WORK/run.out"; }
DUMP="$(ls -1 "$BACKUP_DIR"/inventra-db-*.dump 2>/dev/null | head -n 1)"
check "berkas dump dan .sha256 dibuat" test -s "$DUMP" -a -s "$DUMP.sha256"
check "izin berkas dump 600" test "$(stat -c %a "$DUMP" 2>/dev/null)" = "600"
check "izin folder backup 700" test "$(stat -c %a "$BACKUP_DIR" 2>/dev/null)" = "700"
check "tidak ada sisa berkas .part" test -z "$(ls -A "$BACKUP_DIR" | grep '\.part$')"
grep -q "DATABASE_URL" "$WORK/run.out" && bad "log tidak boleh memuat DATABASE_URL" || ok "log tidak memuat DATABASE_URL"
grep -q ":x@" "$WORK/run.out" && bad "log tidak boleh memuat kredensial" || ok "log tidak memuat kredensial"

echo "== Verifikasi"
check "verify --strict lolos tepat setelah backup" "$SCRIPT" verify --strict
check "database verify sementara sudah dihapus" test -z "$(psql_x "SELECT datname FROM pg_database WHERE datname LIKE 'inventra_verify_%'")"

echo "== Pemulihan"
check "restore ke database baru" "$SCRIPT" restore "$DUMP" --into "${SRC_DB}_pulih"
check "jumlah baris Asset sama (251)" test "$(psql_x 'SELECT count(*) FROM "Asset"' "${SRC_DB}_pulih")" = "251"
check "tabel kosong ikut dipulihkan" test "$(psql_x "SELECT count(*) FROM information_schema.tables WHERE table_name='kosong'" "${SRC_DB}_pulih")" = "1"
check "karakter khusus dan unicode utuh" test "$(psql_x "SELECT count(*) FROM \"Asset\" WHERE note = E'unicode: éñ 日本語 — emoji 💻\nbaris baru' AND name LIKE 'Kutip %'" "${SRC_DB}_pulih")" = "1"
expect_fail "menolak database tujuan yang sudah ada" "$SCRIPT" restore "$DUMP" --into "${SRC_DB}_pulih"
expect_fail "--replace tanpa --yes ditolak" "$SCRIPT" restore "$DUMP" --into "${SRC_DB}_pulih" --replace
expect_fail "menolak menimpa database sumber" "$SCRIPT" restore "$DUMP" --into "$SRC_DB"
expect_fail "menolak nama database tidak valid" "$SCRIPT" restore "$DUMP" --into 'x"; DROP DATABASE postgres; --'
psql_x "DELETE FROM \"Asset\"" "${SRC_DB}_pulih" >/dev/null
check "--replace --yes menimpa database" "$SCRIPT" restore "$DUMP" --into "${SRC_DB}_pulih" --replace --yes
check "data kembali setelah --replace (251)" test "$(psql_x 'SELECT count(*) FROM "Asset"' "${SRC_DB}_pulih")" = "251"

echo "== Perubahan data setelah backup"
psql_x "INSERT INTO \"User\"(email) VALUES ('c@example.test')" "$SRC_DB" >/dev/null
check "verify biasa tetap lolos (beda dicatat)" "$SCRIPT" verify
expect_fail "verify --strict gagal bila data berubah" "$SCRIPT" verify --strict

echo "== Integritas"
cp "$DUMP" "$WORK/tamper.dump"; cp "$DUMP.sha256" "$WORK/tamper.dump.sha256"
sed -i "s#inventra-db-[0-9-]*\.dump#tamper.dump#" "$WORK/tamper.dump.sha256"
printf 'X' >> "$WORK/tamper.dump"
expect_fail "verify menolak dump yang diubah (checksum)" "$SCRIPT" verify "$WORK/tamper.dump"
expect_fail "restore menolak dump yang diubah (checksum)" "$SCRIPT" restore "$WORK/tamper.dump" --into "${SRC_DB}_lain"
printf 'bukan dump' > "$WORK/rusak.dump"
expect_fail "verify menolak berkas yang bukan dump" "$SCRIPT" verify "$WORK/rusak.dump"
check "database tujuan tidak tertinggal setelah restore gagal" test -z "$(psql_x "SELECT datname FROM pg_database WHERE datname='${SRC_DB}_lain'")"

echo "== Rotasi"
touch -d '40 days ago' "$BACKUP_DIR/inventra-db-19990101-000000.dump" "$BACKUP_DIR/inventra-db-19990101-000000.dump.sha256" "$BACKUP_DIR/catatan-saya.txt"
touch -d '3 days ago' "$BACKUP_DIR/inventra-db-20000101-000000.dump"
sleep 1; "$SCRIPT" run >/dev/null 2>&1
check "backup lama (>14 hari) dihapus" test ! -e "$BACKUP_DIR/inventra-db-19990101-000000.dump" -a ! -e "$BACKUP_DIR/inventra-db-19990101-000000.dump.sha256"
check "berkas lain yang bukan milik skrip tidak disentuh" test -e "$BACKUP_DIR/catatan-saya.txt"
check "backup baru (3 hari) dipertahankan" test -e "$BACKUP_DIR/inventra-db-20000101-000000.dump"
RETENTION_DAYS=0 expect_fail "RETENTION_DAYS=0 ditolak" "$SCRIPT" run
RETENTION_DAYS=abc expect_fail "RETENTION_DAYS non-angka ditolak" "$SCRIPT" run
BACKUP_DIR=/ expect_fail "BACKUP_DIR=/ ditolak" "$SCRIPT" run

echo "== Kegagalan"
before="$(ls "$BACKUP_DIR" | wc -l)"
PG_CONTAINER=container-tidak-ada expect_fail "container tidak ada -> gagal" "$SCRIPT" run
check "tidak ada berkas baru/sisa setelah gagal" test "$(ls -A "$BACKUP_DIR" | wc -l)" = "$before"
DATABASE_URL="postgresql://$PG_USER:x@localhost:5432/db_tidak_ada" expect_fail "database tidak ada -> gagal" "$SCRIPT" run
check "tidak ada .part setelah database tidak ada" test -z "$(ls -A "$BACKUP_DIR" | grep '\.part$')"
DATABASE_URL="bukan-url" expect_fail "DATABASE_URL tidak valid -> gagal" "$SCRIPT" run

echo "== Lampiran"
mkdir -p "$WORK/uploads/sub"; echo "isi-a" > "$WORK/uploads/a.pdf"; echo "isi-b" > "$WORK/uploads/sub/b.jpg"
BACKUP_UPLOADS_DIR="$WORK/uploads" "$SCRIPT" run >/dev/null 2>&1
UP="$(ls -1t "$BACKUP_DIR"/inventra-uploads-*.tar.gz 2>/dev/null | head -n 1)"
check "arsip lampiran + checksum dibuat" test -s "$UP" -a -s "$UP.sha256"
check "arsip memuat file dan subfolder" bash -c "tar -tzf '$UP' | grep -q 'a.pdf' && tar -tzf '$UP' | grep -q 'sub/b.jpg'"
BACKUP_UPLOADS_DIR="$WORK/tidak-ada" expect_fail "folder lampiran tidak ada -> gagal" "$SCRIPT" run

echo
echo "Hasil: $pass lulus, $fail gagal"
[ "$fail" -eq 0 ]
