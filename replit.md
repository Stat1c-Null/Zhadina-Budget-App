# Zhadina Budget

A personal budgeting app: accounts, assets, transactions, cash flow and net worth, behind email and password sign-in.

## Keep this structure

This is a Next.js app plus a C# API, on purpose. Don't convert it to a pnpm workspace, artifacts, Vite or Express,
and don't move its folders.

- Web app: `frontend/` (Next.js 16), public on port 3000
- API: `backend/Zhadina.Api/` (ASP.NET Core 10), private on `127.0.0.1:5000`. Next.js forwards `/api/*` to it.
- Develop: `bash scripts/linux/dev.sh`
- Deploy: `scripts/linux/build.sh`, then `scripts/linux/start.sh` (both set in `.replit`)
- Required env: `DATABASE_URL`, the Postgres connection string
- Production API runs on a self-contained ASP.NET Core 10.0.16 runtime (security fix), not the older Nix one. To
  change the version, edit `runtime=` in `build.sh`. `start.sh` must keep starting it through `dotnet` with the
  Nix library folders in `LD_LIBRARY_PATH`; the published `Zhadina.Api` executable can't find ICU or OpenSSL on Replit.

## Database

- The C# API owns the schema. It applies EF Core migrations when it starts, in development and production.
- Never run `drizzle-kit push` or another schema tool against this database. It can delete the tables.
- `replitManagedMigrations = false` in `.replit` must stay, or publishing breaks the API's migrations.

## Security decisions

- Never give port 5000 an external port. The API trusts the `X-Forwarded-For` header, which is only safe while
  Next.js is the one way to reach it.
- Session cookies are HttpOnly, SameSite=Lax and Secure in production. The keys that encrypt them are in the
  `DataProtectionKeys` table, so they survive restarts and work across instances. Treat that table as a secret.
- Sign-in and sign-up are rate limited by visitor address. See `Program.cs` before changing how requests reach the API.
- Page security headers, including the Content-Security-Policy, are in `frontend/next.config.ts`. A new external
  script, font or API must be added there.
