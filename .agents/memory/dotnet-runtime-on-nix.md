---
name: Patched .NET runtime on Replit/Nix
description: Why production publishes the API self-contained and how start.sh makes the NuGet runtime run on Nix
---
Replit's Nix .NET SDK (10.0.404) only has ASP.NET Core runtime 10.0.15; the user requires 10.0.16+ (CVE fix).
Production therefore publishes self-contained with `-p:RuntimeFrameworkVersion=10.0.16` from NuGet.

Gotchas found the hard way:
- The self-contained apphost uses the system loader (/lib64, old glibc) and cannot load Nix ICU (needs GLIBC_ABI_GNU2_TLS).
- Running it via `ld.so --library-path` breaks apphost path resolution ("Zhadina.Api.dll does not exist").
- What works: start via the Nix `dotnet` host (`dotnet out/api/Zhadina.Api.dll`), which still loads the app-local 10.0.16 coreclr, with LD_LIBRARY_PATH = Nix store lib dirs grep'd out of the Nix runtime's native .so files (ICU, OpenSSL, krb5).

**Why:** user's README treats the runtime version as a security requirement.
**How to apply:** when bumping .NET, check if Nix's runtime caught up; if so, framework-dependent publish is simpler.
