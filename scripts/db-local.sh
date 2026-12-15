#!/usr/bin/env bash
# Postgres cục bộ cho phát triển/test (không cần Docker).
#   scripts/db-local.sh start   – khởi tạo (nếu chưa có) và chạy
#   scripts/db-local.sh reset   – xóa DB "mos" (hoặc $DB_NAME) và chạy lại migration + seed
#   scripts/db-local.sh stop
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
DATA="${PGDATA_DIR:-$ROOT/.data/pg}"
PORT="${PGPORT:-54329}"
DB="${DB_NAME:-mos}"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then RUN_AS=(runuser -u postgres --); fi

start() {
  mkdir -p "$DATA"
  if [ "$(id -u)" = "0" ]; then chown -R postgres "$(dirname "$DATA")"; fi
  if [ ! -f "$DATA/PG_VERSION" ]; then
    "${RUN_AS[@]}" "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
    {
      echo "port = $PORT"
      echo "listen_addresses = '127.0.0.1'"
      echo "unix_socket_directories = '/tmp'"
      echo "max_connections = 300"
      echo "timezone = 'UTC'"
      echo "fsync = off"
    } >> "$DATA/postgresql.conf"
  fi
  if ! "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
    "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -l "$DATA/server.log" -w start >/dev/null
  fi
  echo "postgres://postgres@127.0.0.1:$PORT/$DB"
}

psqlc() { psql -h 127.0.0.1 -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

reset() {
  start >/dev/null
  psqlc -d postgres -c "drop database if exists \"$DB\" with (force)" -c "create database \"$DB\""
  psqlc -d "$DB" -f "$ROOT/supabase/local/supabase-shim.sql"
  for f in "$ROOT"/supabase/migrations/*.sql; do psqlc -d "$DB" -f "$f"; done
  if [ "${SEED:-1}" = "1" ] && [ -f "$ROOT/supabase/seed.sql" ]; then psqlc -d "$DB" -f "$ROOT/supabase/seed.sql"; fi
  echo "postgres://postgres@127.0.0.1:$PORT/$DB"
}

case "${1:-start}" in
  start) start ;;
  reset) reset ;;
  stop) "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" stop ;;
  *) echo "usage: $0 start|reset|stop"; exit 1 ;;
esac
