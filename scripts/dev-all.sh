#!/usr/bin/env bash
# Start the API (:8080), website (:3000) and agent inbox (:3001) together.
# Ctrl+C stops all three. Needs the database running first (see README).
set -u
cd "$(dirname "$0")/.."

trap 'trap - INT TERM EXIT; kill 0 2>/dev/null' INT TERM EXIT

bun run dev:api &
bun run dev:web &
bun run dev:admin &

wait
