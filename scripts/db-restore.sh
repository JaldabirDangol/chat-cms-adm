#!/usr/bin/env bash
# Restore a dump made by scripts/db-backup.sh into a database. It REPLACES what is there
# (--clean --if-exists), so point it at a scratch or empty database unless you mean it.
#
#   TARGET_DATABASE_URL=postgres://… scripts/db-restore.sh backups/<stamp>/platform.dump
set -euo pipefail
dump="${1:?usage: TARGET_DATABASE_URL=… $0 <file.dump>}"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL}"
read -r -p "Restore $dump into the target database, replacing existing objects? [y/N] " yn
[ "$yn" = y ] || { echo "cancelled"; exit 1; }
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$TARGET_DATABASE_URL" "$dump"
echo "restored"
