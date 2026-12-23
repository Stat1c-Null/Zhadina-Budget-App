#!/usr/bin/env bash
# Production: run the published API (private, loopback) and Next.js (public port).
# If either process exits, stop the other so the platform restarts the whole app.
set -euo pipefail
cd "$(dirname "$0")/../.."

trap 'kill 0' EXIT

dotnet out/api/Zhadina.Api.dll --urls http://127.0.0.1:5000 &
api=$!

# The API opens its port once migrations are done. Opening the public port only then means that
# a visitor who wakes the app up doesn't get errors.
until (exec 3<>/dev/tcp/127.0.0.1/5000) 2>/dev/null; do
  kill -0 "$api" 2>/dev/null || { echo "The API stopped while starting; see its error above." >&2; exit 1; }
  sleep 0.2
done

(cd frontend && npx next start -H 0.0.0.0 -p 3000) &

wait -n
