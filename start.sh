#!/usr/bin/env bash
set -e

ROOT="$(cd "$(dirname "$0")" && pwd)"

# Install dependencies on first run
[ -d "$ROOT/server/node_modules" ] || (cd "$ROOT/server" && npm install)
[ -d "$ROOT/client/node_modules" ] || (cd "$ROOT/client" && npm install)

# Stop both processes when you press Ctrl+C
trap 'kill 0' EXIT

(cd "$ROOT/server" && npm run dev) &
(cd "$ROOT/client" && npm run dev) &

wait
