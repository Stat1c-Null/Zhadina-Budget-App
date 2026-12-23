#!/usr/bin/env bash
# Production build: publish the API to out/api and build the Next.js app.
set -euo pipefail
cd "$(dirname "$0")/../.."

# CVE-2026-133289 (unauthenticated denial of service) is fixed in the runtime, not in anything we publish.
patched=10.0.16
runtime=$(dotnet --list-runtimes | awk '$1 == "Microsoft.AspNetCore.App" && $2 ~ /^10\./ { print $2 }' | sort -V | tail -n 1) || true
if [[ "$(printf '%s\n' "$patched" "${runtime:-0}" | sort -V | head -n 1)" != "$patched" ]]; then
  echo "WARNING: ASP.NET Core runtime ${runtime:-10.x not found}; $patched or newer has a security fix. Update .NET." >&2
fi

dotnet publish backend/Zhadina.Api -c Release -o out/api
# The build tools are dev dependencies, which npm skips when NODE_ENV is "production".
(cd frontend && npm ci --include=dev && npm run build)
