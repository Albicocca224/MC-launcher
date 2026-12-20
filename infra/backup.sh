#!/bin/sh
# Dumps the database once a day into /backups and deletes dumps older than 14 days.
# Restore with:  gunzip -c backups/db-XXXX.sql.gz | docker compose exec -T postgres psql -U mc mc_launcher
set -e
while true; do
  file="/backups/db-$(date +%Y%m%d-%H%M).sql.gz"
  pg_dump --no-owner | gzip > "$file"
  echo "Backup written: $file"
  find /backups -name 'db-*.sql.gz' -mtime +14 -delete
  sleep 86400
done
