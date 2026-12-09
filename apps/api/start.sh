#!/bin/sh
set -e
# Apply pending migrations before serving, but only when a database is attached.
if [ -n "$DATABASE_URL" ]; then
  npx prisma migrate deploy
else
  echo "DATABASE_URL not set; skipping migrations"
fi
exec node dist/main.js
