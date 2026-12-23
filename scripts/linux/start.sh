#!/usr/bin/env bash
# Production: run the published API (private, loopback) and Next.js (public port).
# If either process exits, stop the other so the platform restarts the whole app.
set -euo pipefail
cd "$(dirname "$0")/../.."

# out/api carries its own patched .NET runtime (see build.sh), built for ordinary Linux. On Replit the system
# libraries live in the Nix store, where that runtime can't find ICU, OpenSSL and Kerberos. The Nix .NET runtime
# has the exact Nix store paths of those libraries baked into its native files, so we read them from there.
# The API starts through the Nix `dotnet` host so that the process uses the Nix C library these were built for.
dotnet_dir=$(dirname "$(readlink -f "$(command -v dotnet)")")
native_libs=$(grep -aohE '/nix/store/[a-z0-9]{32}-[^/[:space:]]+/lib' "$dotnet_dir"/shared/Microsoft.NETCore.App/*/*.so \
  | sort -u | paste -sd: -)
if [[ -z "$native_libs" ]]; then
  echo "Couldn't find the Nix library folders for the .NET runtime in $dotnet_dir." >&2
  exit 1
fi

trap 'kill 0' EXIT

LD_LIBRARY_PATH="$native_libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \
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
