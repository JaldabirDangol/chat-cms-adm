#!/usr/bin/env bash
# Back up the databases: the platform (users, chats, cashouts, ...) and Mino (the CMS, schema
# "mino" in the same database in dev, or its own database when MINO_DATABASE_URL is set).
# Custom-format dumps, restorable with scripts/db-restore.sh or pg_restore.
#
#   scripts/db-backup.sh                 # reads DATABASE_URL (+ optional MINO_DATABASE_URL) from
#                                        # the environment, or from apps/api/.env when unset
#   OUT_DIR=/some/dir scripts/db-backup.sh
#
# The dumps contain personal data and session hashes: keep them private, never commit them
# (backups/ is git-ignored). Uploaded files (attachments, Mino media) are NOT in the database:
# copy their folder / bucket separately.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${DATABASE_URL:-}" ] && [ -f apps/api/.env ]; then
	DATABASE_URL="$(grep '^DATABASE_URL=' apps/api/.env | cut -d= -f2-)"
fi
: "${DATABASE_URL:?set DATABASE_URL}"
mino_url="${MINO_DATABASE_URL:-}"

stamp="$(date +%Y%m%d-%H%M%S)"
out="${OUT_DIR:-backups}/$stamp"
mkdir -p "$out"
chmod 700 "$out"

echo "platform (+ Mino schema when it shares the database) -> $out/platform.dump"
pg_dump --format=custom --no-owner --no-privileges --file="$out/platform.dump" "$DATABASE_URL"

if [ -n "$mino_url" ]; then
	echo "mino (own database) -> $out/mino.dump"
	pg_dump --format=custom --no-owner --no-privileges --file="$out/mino.dump" "$mino_url"
else
	echo "mino: no MINO_DATABASE_URL, so it is inside platform.dump (schema \"mino\")"
	pg_dump --format=custom --no-owner --no-privileges --schema=mino --file="$out/mino-schema.dump" "$DATABASE_URL" 2>/dev/null \
		&& echo "mino schema alone -> $out/mino-schema.dump" || rm -f "$out/mino-schema.dump"
fi

(cd "$out" && sha256sum ./*.dump > SHA256SUMS)
chmod 600 "$out"/*
echo "done:"
ls -l "$out"
