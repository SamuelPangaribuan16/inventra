#!/usr/bin/env bash
# Backup, verifikasi, dan pemulihan PostgreSQL (serta folder lampiran) Inventra.
#
#   scripts/backup.sh run                         buat backup baru (default)
#   scripts/backup.sh verify [berkas.dump]        pulihkan ke database sementara dan periksa
#   scripts/backup.sh restore berkas.dump --into NAMA_DB [--replace --yes]
#
# Koneksi database (pilih salah satu cara):
#   - DATABASE_URL            memakai pg_dump/pg_restore/psql dari PATH
#   - PG_CONTAINER=<nama>     menjalankan alat yang sama lewat `docker exec` di container Postgres
#                             (user dan nama database tetap diambil dari DATABASE_URL)
#   DATABASE_URL dibaca dari lingkungan, atau dari baris DATABASE_URL di berkas .env bila belum diatur.
#
# Opsi lain (variabel lingkungan):
#   BACKUP_DIR           folder tujuan (default ./backups)
#   RETENTION_DAYS       backup lebih tua dari ini dihapus (default 14)
#   BACKUP_UPLOADS_DIR   folder lampiran yang ikut dibackup (opsional)
#
# Rahasia tidak pernah dicetak. Berkas backup dibuat dengan izin 600 dan berisi data sensitif
# (termasuk hash password): simpan terenkripsi dan terpisah dari server.

set -Eeuo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
UPLOADS_DIR="${BACKUP_UPLOADS_DIR:-}"
PG_CONTAINER="${PG_CONTAINER:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "GAGAL: $*" >&2; exit 1; }

# ---------- Konfigurasi koneksi ----------
load_database_url() {
  if [ -z "${DATABASE_URL:-}" ] && [ -f "$ROOT_DIR/.env" ]; then
    local line
    line="$(grep -E '^[[:space:]]*DATABASE_URL=' "$ROOT_DIR/.env" | tail -n 1 || true)"
    line="${line#*=}"; line="${line%\"}"; line="${line#\"}"; line="${line%\'}"; line="${line#\'}"
    DATABASE_URL="$line"
  fi
  [ -n "${DATABASE_URL:-}" ] || die "DATABASE_URL belum diatur (lingkungan atau .env)."
  BASE_URL="${DATABASE_URL%%\?*}"   # buang parameter seperti ?schema=public (tidak dikenal pg_dump)
  local re='^postgres(ql)?://([^:/?#@]+)(:[^@]*)?@([^:/?#]+)(:([0-9]+))?/([^?/]+)$'
  [[ "$BASE_URL" =~ $re ]] || die "Format DATABASE_URL tidak dikenali."
  PGUSER_NAME="${BASH_REMATCH[2]}"
  PGDB_NAME="${BASH_REMATCH[7]}"
}

valid_db_name() { [[ "$1" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; }
url_for() { printf '%s/%s' "${BASE_URL%/*}" "$1"; }

# Pembungkus alat PostgreSQL (host atau docker exec).
pg_dump_db() {
  if [ -n "$PG_CONTAINER" ]; then
    docker exec -i "$PG_CONTAINER" pg_dump -U "$PGUSER_NAME" -d "$1" -Fc --no-owner --no-privileges
  else
    pg_dump "$(url_for "$1")" -Fc --no-owner --no-privileges
  fi
}
pg_list_dump() {
  if [ -n "$PG_CONTAINER" ]; then docker exec -i "$PG_CONTAINER" pg_restore --list < "$1"
  else pg_restore --list "$1"; fi
}
pg_restore_into() {
  if [ -n "$PG_CONTAINER" ]; then
    docker exec -i "$PG_CONTAINER" pg_restore -U "$PGUSER_NAME" -d "$1" --no-owner --exit-on-error < "$2"
  else
    pg_restore --no-owner --exit-on-error -d "$(url_for "$1")" "$2"
  fi
}
psql_db() { # psql_db <db> <sql> -> hasil tanpa header
  if [ -n "$PG_CONTAINER" ]; then
    # Tanpa -i: agar tidak membaca stdin milik loop `while read` pemanggil.
    docker exec "$PG_CONTAINER" psql -U "$PGUSER_NAME" -d "$1" -v ON_ERROR_STOP=1 -tAc "$2"
  else
    psql "$(url_for "$1")" -v ON_ERROR_STOP=1 -tAc "$2"
  fi
}

# ---------- Utilitas berkas ----------
check_backup_dir() {
  case "$BACKUP_DIR" in ""|"/"|".") die "BACKUP_DIR tidak aman: '$BACKUP_DIR'." ;; esac
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR" 2>/dev/null || true
}

verify_checksum() { # verify_checksum <berkas>; lolos jika tidak ada berkas .sha256? -> tidak, wajib cocok bila ada
  local file="$1" sumfile="$1.sha256"
  if [ -f "$sumfile" ]; then
    ( cd "$(dirname "$file")" && sha256sum --check --status "$(basename "$sumfile")" ) \
      || die "Checksum tidak cocok: $(basename "$file") rusak atau diubah."
    log "Checksum cocok."
  else
    log "PERINGATAN: tidak ada berkas .sha256 untuk $(basename "$file"); integritas tidak dapat dipastikan."
  fi
}

latest_dump() {
  ls -1t "$BACKUP_DIR"/inventra-db-*.dump 2>/dev/null | head -n 1 || true
}

# ---------- run ----------
cmd_run() {
  load_database_url
  check_backup_dir
  [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && [ "$RETENTION_DAYS" -ge 1 ] || die "RETENTION_DAYS harus bilangan bulat >= 1."

  local stamp final
  stamp="$(date '+%Y%m%d-%H%M%S')"
  final="$BACKUP_DIR/inventra-db-$stamp.dump"
  # Global (bukan local) agar tetap terbaca oleh trap saat skrip keluar.
  tmp="$BACKUP_DIR/.inventra-db-$stamp.dump.part"
  tmp_up=""
  trap 'rm -f "${tmp:-}" "${tmp_up:-}"' EXIT

  log "Memulai backup database '$PGDB_NAME'..."
  pg_dump_db "$PGDB_NAME" > "$tmp" || die "pg_dump gagal."
  [ -s "$tmp" ] || die "Hasil dump kosong."
  local entries
  entries="$(pg_list_dump "$tmp" | grep -c ' TABLE public ' || true)"
  [ "$entries" -ge 1 ] || die "Dump tidak berisi tabel; dibatalkan."
  mv "$tmp" "$final"
  ( cd "$BACKUP_DIR" && sha256sum "$(basename "$final")" > "$(basename "$final").sha256" )
  log "Database tersimpan: $final ($(du -h "$final" | cut -f1), $entries tabel)."

  if [ -n "$UPLOADS_DIR" ]; then
    if [ -d "$UPLOADS_DIR" ]; then
      local up_final="$BACKUP_DIR/inventra-uploads-$stamp.tar.gz"
      tmp_up="$BACKUP_DIR/.inventra-uploads-$stamp.tar.gz.part"
      tar -czf "$tmp_up" -C "$UPLOADS_DIR" . || die "Backup lampiran gagal."
      mv "$tmp_up" "$up_final"
      ( cd "$BACKUP_DIR" && sha256sum "$(basename "$up_final")" > "$(basename "$up_final").sha256" )
      log "Lampiran tersimpan: $up_final ($(du -h "$up_final" | cut -f1))."
    else
      die "BACKUP_UPLOADS_DIR diatur tetapi folder tidak ada: $UPLOADS_DIR"
    fi
  fi

  # Rotasi: hanya berkas milik skrip ini yang lebih tua dari RETENTION_DAYS.
  local removed
  removed="$(find "$BACKUP_DIR" -maxdepth 1 -type f \
      \( -name 'inventra-db-*.dump' -o -name 'inventra-db-*.dump.sha256' \
         -o -name 'inventra-uploads-*.tar.gz' -o -name 'inventra-uploads-*.tar.gz.sha256' \) \
      -mtime "+$RETENTION_DAYS" -print -delete | wc -l)"
  [ "$removed" -eq 0 ] || log "Rotasi: $removed berkas lama (> $RETENTION_DAYS hari) dihapus."
  log "Selesai."
}

# ---------- restore ----------
cmd_restore() {
  local file="" target="" replace=0 yes=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --into) target="${2:-}"; shift 2 ;;
      --replace) replace=1; shift ;;
      --yes) yes=1; shift ;;
      -*) die "Opsi tidak dikenal: $1" ;;
      *) file="$1"; shift ;;
    esac
  done
  [ -n "$file" ] && [ -f "$file" ] || die "Berkas dump tidak ditemukan. Contoh: restore backups/inventra-db-XXXX.dump --into inventra_pulih"
  [ -n "$target" ] || die "Wajib --into NAMA_DB (database tujuan)."
  valid_db_name "$target" || die "Nama database tujuan tidak valid."
  load_database_url
  [ "$target" != "$PGDB_NAME" ] || [ "$replace" -eq 1 ] || die "Tujuan sama dengan database aktif '$PGDB_NAME'. Pulihkan ke database baru, atau gunakan --replace --yes."

  verify_checksum "$file"
  local exists
  exists="$(psql_db postgres "SELECT 1 FROM pg_database WHERE datname='$target'")"
  if [ "$exists" = "1" ]; then
    [ "$replace" -eq 1 ] || die "Database '$target' sudah ada. Gunakan --replace --yes untuk menimpanya."
    [ "$yes" -eq 1 ] || die "--replace menghapus database '$target' beserta isinya. Tambahkan --yes untuk mengonfirmasi."
    log "Menghapus database '$target'..."
    psql_db postgres "DROP DATABASE \"$target\" WITH (FORCE)" >/dev/null
  fi
  psql_db postgres "CREATE DATABASE \"$target\"" >/dev/null
  log "Memulihkan ke '$target'..."
  if ! pg_restore_into "$target" "$file"; then
    die "pg_restore gagal. Database '$target' mungkin tidak lengkap; hapus sebelum mencoba lagi."
  fi
  log "Pemulihan selesai ke database '$target'."
}

# ---------- verify ----------
table_counts() { # table_counts <db> -> baris "tabel jumlah"
  local db="$1" t
  while IFS= read -r t; do
    [ -n "$t" ] || continue
    printf '%s %s\n' "$t" "$(psql_db "$db" "SELECT count(*) FROM public.\"$t\"")"
  done < <(psql_db "$db" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")
}

cmd_verify() {
  local file="" strict=0
  while [ $# -gt 0 ]; do
    case "$1" in --strict) strict=1; shift ;; -*) die "Opsi tidak dikenal: $1" ;; *) file="$1"; shift ;; esac
  done
  load_database_url
  check_backup_dir
  [ -n "$file" ] || file="$(latest_dump)"
  [ -n "$file" ] && [ -f "$file" ] || die "Tidak ada berkas backup untuk diverifikasi di $BACKUP_DIR."
  log "Memverifikasi: $file"
  verify_checksum "$file"

  tmpdb="inventra_verify_$(date '+%Y%m%d%H%M%S')_$$"
  trap '[ -z "${tmpdb:-}" ] || psql_db postgres "DROP DATABASE IF EXISTS \"$tmpdb\" WITH (FORCE)" >/dev/null 2>&1 || true' EXIT
  psql_db postgres "CREATE DATABASE \"$tmpdb\"" >/dev/null
  pg_restore_into "$tmpdb" "$file" || die "pg_restore gagal: backup tidak dapat dipulihkan."

  local restored source ntables mismatches=0
  restored="$(table_counts "$tmpdb")"
  ntables="$(printf '%s\n' "$restored" | grep -c . || true)"
  [ "$ntables" -ge 1 ] || die "Hasil pemulihan tidak berisi tabel."
  source="$(table_counts "$PGDB_NAME")"

  printf '\n%-28s %12s %12s\n' "TABEL" "SUMBER" "PULIHAN"
  while read -r name count; do
    [ -n "$name" ] || continue
    local src
    src="$(printf '%s\n' "$source" | awk -v n="$name" '$1==n{print $2}')"
    src="${src:--}"
    local mark=""
    if [ "$src" != "$count" ]; then mark="  <- beda"; mismatches=$((mismatches+1)); fi
    printf '%-28s %12s %12s%s\n' "$name" "$src" "$count" "$mark"
  done <<< "$restored"
  echo

  if [ "$mismatches" -gt 0 ]; then
    if [ "$strict" -eq 1 ]; then die "$mismatches tabel berbeda dari sumber (--strict)."; fi
    log "Catatan: $mismatches tabel berbeda dari sumber. Wajar jika data berubah setelah backup dibuat."
  fi
  log "Verifikasi BERHASIL: backup dapat dipulihkan ($ntables tabel)."
}

case "${1:-run}" in
  run) shift || true; cmd_run "$@" ;;
  verify) shift; cmd_verify "$@" ;;
  restore) shift; cmd_restore "$@" ;;
  -h|--help|help) sed -n '2,24p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' ;;
  *) die "Subperintah tidak dikenal: $1 (gunakan run, verify, atau restore)." ;;
esac
