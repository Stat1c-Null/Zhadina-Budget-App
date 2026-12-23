#!/usr/bin/env bash
# Production build: publish the API to out/api and build the Next.js app.
set -euo pipefail
cd "$(dirname "$0")/../.."

# CVE-2026-133289 (unauthenticated denial of service) is fixed in ASP.NET Core runtime 10.0.16. Replit's .NET
# (from Nix) ships an older runtime, so the API is published self-contained with the patched runtime from NuGet
# instead of relying on whatever runtime is installed. scripts/linux/start.sh explains how it is started.
runtime=10.0.16

rm -rf out/api
dotnet publish backend/Zhadina.Api -c Release -o out/api \
  -r linux-x64 --self-contained -p:RuntimeFrameworkVersion="$runtime"

# Fail the build rather than ship an unpatched runtime by accident.
for pack in Microsoft.NETCore.App Microsoft.AspNetCore.App; do
  grep -q "\"runtimepack.$pack.Runtime.linux-x64/$runtime\"" out/api/Zhadina.Api.deps.json \
    || { echo "out/api doesn't contain the $pack $runtime runtime." >&2; exit 1; }
done

# The build tools are dev dependencies, which npm skips when NODE_ENV is "production".
(cd frontend && npm ci --include=dev && npm run build)
