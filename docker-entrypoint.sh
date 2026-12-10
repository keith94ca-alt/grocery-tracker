#!/bin/sh
set -e

# v2 keeps its own database next to v1's (/data/prices.db is left untouched).
# Committed migrations only: no `prisma db push --accept-data-loss`.
echo "Applying database migrations to ${V2_DATABASE_URL}..."
npx prisma migrate deploy

echo "Starting Grocery Tracker v2..."
exec npx next start -p "${PORT:-7800}"
