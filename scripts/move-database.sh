#!/usr/bin/env bash
# Copies the production database to another Postgres host (Supabase) and checks
# the copy. See "Moving the database" in README.md.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
# Holds the new database's password, so it lives outside the repository.
MOVE_DIR=${MOVE_DIR:-$HOME/.config/inframind-database}
URL_FILE=$MOVE_DIR/new.url
# At least as new as the old database (Neon: 18); a newer one copies into an older.
IMAGE=postgres:18-alpine
umask 077

usage() {
  cat <<END
Usage: scripts/move-database.sh <command>

  connect  Save and test the new database's connection string
  copy     Copy everything into the new, empty database, and check the copy
  check    Compare the two databases again
  show     Print the new connection string, to paste into Render
END
}

die() { echo "Error: $*" >&2; exit 1; }

# The old database: the direct address, which dumps need.
old_url() {
  local url=${OLD_DATABASE_URL:-}
  [ -n "$url" ] || url=$(sed -nE 's/^DATABASE_URL_UNPOOLED=//p' "$ROOT/.env" 2>/dev/null |
    tail -1 | sed -E "s/^[\"'](.*)[\"']$/\1/")
  [ -n "$url" ] || die "DATABASE_URL_UNPOOLED is missing in $ROOT/.env"
  printf '%s' "$url"
}
new_url() {
  [ -s "$URL_FILE" ] || die "no new database yet. Run: scripts/move-database.sh connect"
  cat "$URL_FILE"
}

# Runs a shell command with OLD and NEW set. They travel as environment
# variables, so the passwords never show in the process list.
pg() {
  docker run --rm -i --network host -v "$MOVE_DIR:/move" --user "$(id -u):$(id -g)" \
    -e OLD -e NEW -e PGCONNECT_TIMEOUT=20 "$IMAGE" sh -euc "$1"
}

connect() {
  local url password
  mkdir -p "$MOVE_DIR"
  echo "In Supabase: Connect > Session pooler, and copy the address (port 5432)."
  read -rp "Address: " url
  case $url in
    postgres://* | postgresql://*) ;;
    *) die "that isn't a postgresql:// address" ;;
  esac
  case $url in
    *:6543/*) die "that is the transaction pooler. Use the session pooler, port 5432" ;;
    *@db.*.supabase.co*) die "that is the direct address, which Render can't reach. Use the session pooler" ;;
  esac
  if [[ $url == *'[YOUR-PASSWORD]'* ]]; then
    read -rsp "Database password (hidden): " password
    echo
    password=$(P=$password node -p 'encodeURIComponent(process.env.P)')
    url=${url/'[YOUR-PASSWORD]'/$password}
  fi
  url=${url%%\?*}
  NEW="$url?sslmode=${NEW_SSLMODE:-require}" OLD='' \
    pg 'psql "$NEW" -qAtc "select 1" >/dev/null' || die "couldn't connect with it"
  # One backend needs few connections, and the free pooler allows few.
  printf '%s' "$url?sslmode=${NEW_SSLMODE:-require}&connection_limit=5" >"$URL_FILE"
  echo "Connected, and saved in $URL_FILE."
}

# A row count and a checksum of all rows, for every table.
FINGERPRINT='
fingerprint() {
  psql "$1" -qAt -v ON_ERROR_STOP=1 <<"SQL"
set timezone = "UTC";
set extra_float_digits = 1;
select format($q$select %L, count(*), coalesce(sum(hashtextextended(t::text, 0)), 0) from public.%I t$q$, tablename, tablename)
from pg_tables where schemaname = $$public$$ order by tablename collate "C" \gexec
SQL
}
'
# libpq refuses options that only Prisma knows.
psql_url() { sed -E 's/&connection_limit=[0-9]+//' <<<"$1"; }

compare() {
  local result
  result=$(pg "$FINGERPRINT"'
    fingerprint "$OLD" >/tmp/old
    fingerprint "$NEW" >/tmp/new
    [ -s /tmp/old ] || { echo "the old database has no tables"; exit 3; }
    if cmp -s /tmp/old /tmp/new; then
      awk -F"|" "{ printf \"  %-22s %s\n\", \$1, \$2 }" /tmp/new
    else
      echo "DIFFERENT (table|rows|checksum, - old, + new)"
      diff -U0 /tmp/old /tmp/new | grep "^[-+][^-+]" || true
    fi') || die "couldn't compare: $result"
  echo "$result"
  [[ $result != DIFFERENT* ]] || return 1
  echo "Every table is the same in both."
}

copy() {
  local tables
  tables=$(pg 'psql "$NEW" -qAtc "select count(*) from pg_tables where schemaname = \$\$public\$\$"')
  [ "$tables" = 0 ] || die "the new database already has $tables tables. Nothing was changed"

  echo "1/3 Copying..."
  pg '
    pg_dump "$OLD" --schema=public --no-owner --no-privileges --format=custom --file=/move/dump
    # The new database already has the schema itself.
    pg_restore --list /move/dump | grep -vE " (SCHEMA|COMMENT) - (public|SCHEMA public)( |$)" >/tmp/list
    pg_restore --use-list=/tmp/list --no-owner --no-privileges --single-transaction \
      --exit-on-error --dbname="$NEW" /move/dump
  ' || { rm -f "$MOVE_DIR/dump"; die "the copy failed, and the new database is still empty"; }
  rm -f "$MOVE_DIR/dump"

  # Supabase can publish the tables of "public" through its own web API. Only
  # the backend, which owns the tables, may read them.
  echo "2/3 Closing the tables to everyone but the backend..."
  pg 'psql "$NEW" -q -v ON_ERROR_STOP=1 --single-transaction' <<'SQL' || die "couldn't close the tables. Empty the new database and copy again"
select format('alter table public.%I enable row level security', tablename)
from pg_tables where schemaname = 'public' \gexec
select format('revoke all on all %s in schema public from %I', kind, rolname)
from pg_roles, unnest(array['tables', 'sequences', 'functions']) kind
where rolname in ('anon', 'authenticated') \gexec
select format('alter default privileges in schema public revoke all on %s from %I', kind, rolname)
from pg_roles, unnest(array['tables', 'sequences', 'functions']) kind
where rolname in ('anon', 'authenticated') \gexec
SQL

  echo "3/3 Checking..."
  compare || die "the copy differs. If the site was in use meanwhile, empty the new database and copy again"
  echo
  echo "Nothing uses the new database yet. Next: scripts/move-database.sh show"
}

case "${1:-}" in
  connect) connect ;;
  copy | check)
    NEW=$(new_url)
    NEW=$(psql_url "$NEW")
    OLD=$(old_url)
    export OLD NEW
    if [ "$1" = copy ]; then copy; else compare; fi
    ;;
  show)
    new_url
    echo
    ;;
  *) usage; [ "${1:-help}" = help ] || exit 2 ;;
esac
