#!/bin/bash
set -e
export CI=true
pnpm install --frozen-lockfile
# Don't add "drizzle-kit push" here: its schema is empty, so it would delete every table.
# The C# API creates and updates the tables itself (EF Core migrations, when it starts).
