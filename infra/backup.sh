#!/bin/sh
# Dumps the database once a day into /backups and deletes dumps older than 14 days.
# Restoring is described in README.md ("Backups").
# `backup.sh once` makes a single dump and exits (the deploy workflow does this before updating).
set -u
set -o pipefail # a failed pg_dump must count as a failure even though gzip succeeds

backup() {
  file="/backups/db-$(date +%Y%m%d-%H%M%S).sql.gz"
  # Write to a temporary name first, so a half-written dump never looks like a good one.
  if pg_dump --clean --if-exists --no-owner | gzip > "$file.tmp"; then
    mv "$file.tmp" "$file"
    echo "Backup written: $file"
    # Only after a success: if dumps keep failing, the old good ones are kept.
    find /backups -name 'db-*.sql.gz' -mtime +14 -delete
  else
    rm -f "$file.tmp"
    echo "BACKUP FAILED" >&2
    return 1
  fi
}

if [ "${1:-}" = once ]; then
  backup
  exit
fi

while true; do
  if backup; then sleep 86400; else sleep 600; fi
done
