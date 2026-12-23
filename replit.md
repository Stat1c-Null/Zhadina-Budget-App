# Zhadina Budget

A personal budgeting app: accounts, assets, transactions, cash flow and net worth, behind email and password sign-in.

## Run & Operate

- Web app: `artifacts/zhadina-budget` (React + Vite), served at `/`
- API: `artifacts/api-server/dotnet/Zhadina.Api` (ASP.NET Core 10), served at `/api`
- `dotnet test artifacts/api-server/dotnet/Zhadina.Api.Tests` — API tests; needs a local PostgreSQL
- `pnpm --filter @workspace/zhadina-budget run typecheck` — typecheck the web app
- Required env: `DATABASE_URL` — Postgres connection string

## Database: read this first

- The C# API owns the schema. It applies EF Core migrations when it starts, in development and production.
- **Never run `drizzle-kit push`.** The Drizzle schema in `lib/db` is empty, so a push deletes every table.
- `replitManagedMigrations = false` in `.replit` must stay, or publishing breaks the API's migrations.

## Template leftovers, not part of the app

`artifacts/api-server/src` and `build.mjs` (an Express server), `lib/*`, and `artifacts/mockup-sandbox` came with the
workspace template. Nothing in production uses them. Don't add features there.

## Security decisions

- Session cookies are HttpOnly, SameSite=Lax and Secure in production. The keys that encrypt them are in the
  `DataProtectionKeys` table, so they survive restarts and work across instances. Treat that table as a secret.
- Sign-in and sign-up are rate limited by visitor address, read from `X-Forwarded-For`. See `Program.cs` before
  changing how requests reach the API.
- The web app's Content-Security-Policy is in `vite.config.ts`. A new external script, font or API must be added there.
