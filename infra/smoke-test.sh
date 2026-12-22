#!/usr/bin/env bash
# Starts the production compose stack (without Caddy) from a locally built image and checks the
# things unit tests cannot: volume permissions, migrations, backup + restore, clean shutdown.
# CI runs it on every PR. To run it yourself:
#   docker build -f apps/backend/Dockerfile -t ghcr.io/ci/mc-launcher-backend:smoke .
#   bash infra/smoke-test.sh
set -euo pipefail
cd "$(dirname "$0")"

work=$(mktemp -d)
cp docker-compose.yml backup.sh Caddyfile "$work/"
cd "$work"
cat > .env <<EOF
DOMAIN=mc.example.com
SERVER_NAME=Smoke Test
GITHUB_REPOSITORY_LOWER=ci/mc-launcher
BACKEND_TAG=smoke
POSTGRES_USER=mc
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=mc_launcher
SIGNING_PRIVATE_KEY=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null | base64 -w0)
GUARD_API_KEY=$(openssl rand -hex 32)
EOF
export COMPOSE_PROJECT_NAME=mc-smoke
cleanup() {
  code=$?
  [ $code -eq 0 ] || docker compose logs --tail 50
  docker compose down -v --timeout 5 >/dev/null 2>&1 || true
  exit $code
}
trap cleanup EXIT

echo "== Start"
docker compose up -d --wait --wait-timeout 120 postgres backend
docker compose up -d backup

echo "== Create an admin, upload a mod, read the manifest"
password=$(docker compose exec -T backend node dist/scripts/create-admin.js SmokeAdmin | sed -n 's/^Password: //p')
docker compose exec -T -e PASSWORD="$password" backend node --input-type=module - <<'EOF'
const base = 'http://127.0.0.1:3000';
async function call(method, path, headers, body) {
  const res = await fetch(base + path, { method, headers, body });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res;
}
const json = { 'content-type': 'application/json' };
const login = await call('POST', '/api/admin/session', json,
  JSON.stringify({ username: 'SmokeAdmin', password: process.env.PASSWORD }));
const cookie = login.headers.getSetCookie()[0].split(';')[0];
const blob = await (await call('PUT', '/api/admin/modpack/blobs',
  { cookie, 'content-type': 'application/octet-stream' }, 'jar')).json();
await call('POST', '/api/admin/modpack/publish', { cookie, ...json },
  JSON.stringify({ files: [{ path: 'mods/a.jar', sha256: blob.sha256 }] }));
const manifest = await (await call('GET', '/api/modpack/manifest')).json();
if (manifest.version !== 1 || manifest.files.length !== 1) throw new Error('Bad manifest');
await call('GET', new URL(manifest.files[0].url).pathname);
await call('GET', '/admin/');
console.log('ok');
EOF

echo "== Back up, lose the data, restore"
docker compose exec -T backup sh /backup.sh once
sql() { docker compose exec -T postgres psql -qtA -v ON_ERROR_STOP=1 -U mc mc_launcher "$@"; }
sql -c 'DELETE FROM "User"; DELETE FROM "ModpackFile";'
latest=$(ls backups/db-*.sql.gz | sort | tail -1)
gunzip -c "$latest" | sql >/dev/null
[ "$(sql -c 'SELECT count(*) FROM "User"')" = 1 ] || { echo "Restore failed"; exit 1; }

echo "== Clean shutdown"
docker compose stop --timeout 10 backend
[ "$(docker inspect -f '{{.State.ExitCode}}' "$(docker compose ps -aq backend)")" = 0 ] ||
  { echo "The backend was killed instead of shutting down"; exit 1; }
echo "Smoke test passed"
