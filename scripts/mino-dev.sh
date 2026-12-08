#!/usr/bin/env bash
# Run Mino (the CMS, separate repo at ~/jaldabir/work-repo/mino) natively for development.
# Builds the binary into .mino/ (git-ignored) and stores its tables in the `mino` schema of the
# API's dev database (DATABASE_URL in apps/api/.env), because this role cannot create databases.
# Admin: http://127.0.0.1:1338/admin   ·   Content API: http://127.0.0.1:1338/api/lqz/...
# (:1337 is taken by the Docker Mino, unreachable while Docker networking is broken.)
set -euo pipefail
cd "$(dirname "$0")/.."

MINO_SRC="${MINO_SRC:-$HOME/jaldabir/work-repo/mino}"
mkdir -p .mino/uploads
if [[ ! -x .mino/mino || -n "$(find "$MINO_SRC/cmd" "$MINO_SRC/internal" -newer .mino/mino -print -quit)" ]]; then
	(cd "$MINO_SRC" && CGO_ENABLED=0 go build -trimpath -o "$OLDPWD/.mino/mino" ./cmd/mino)
fi

db_url="$(grep '^DATABASE_URL=' apps/api/.env | cut -d= -f2-)"
sep='?'; [[ "$db_url" == *\?* ]] && sep='&'

export MINO_DATABASE_URL="${db_url}${sep}search_path=mino"
export MINO_ADDR="${MINO_ADDR:-127.0.0.1:1338}"
export MINO_PUBLIC_URL="${MINO_PUBLIC_URL:-http://127.0.0.1:1338}"
export MINO_UPLOAD_DIR="$PWD/.mino/uploads"
export MINO_CORS_ORIGINS="${MINO_CORS_ORIGINS:-http://localhost:3000}"
export MINO_LOG_FORMAT="${MINO_LOG_FORMAT:-text}"
# Android APKs are uploaded here (Mino → App downloads); the default 25 MB is too small.
export MINO_UPLOAD_MAX_MB="${MINO_UPLOAD_MAX_MB:-200}"
exec .mino/mino
