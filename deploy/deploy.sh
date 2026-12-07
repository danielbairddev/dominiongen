#!/usr/bin/env bash
# Deploy the Dominion Kingdom Builder to the game server.
#
# Caddy on the box fronts it as https://dominion.snowyvillage.net, so the app
# binds the loopback only. BIND=0.0.0.0 to serve it straight off the port.
#
# Usage:     npm run deploy            (or ./deploy/deploy.sh)
# Override:  SERVER=root@host PORT=8099 ./deploy/deploy.sh
set -euo pipefail

SERVER="${SERVER:-root@162.243.161.27}"
APP_DIR="${APP_DIR:-/opt/dominion-kingdom-builder}"
PORT="${PORT:-8099}"
BIND="${BIND:-127.0.0.1}"
# Short links are permanent, so the store lives outside APP_DIR -- the
# rsync below would otherwise be free to take it with it.
LINKS_DB="${LINKS_DB:-/var/lib/dominion/links.jsonl}"
SERVICE=dominion

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo "==> Deploying $ROOT  ->  $SERVER:$APP_DIR  (port $PORT, bind $BIND)"
ssh "$SERVER" "mkdir -p '$APP_DIR'"
# The warmed art cache ships with the app, so the server never has to fetch a
# card itself -- the wiki sees one request per card, from one machine, ever.
if command -v rsync >/dev/null 2>&1; then
  rsync -az --delete \
    --include 'server.js' --include 'package.json' \
    --include 'deploy/***' --include 'lib/***' --include 'bin/***' \
    --include 'public/***' --include 'cache/***' \
    --exclude '*' \
    "$ROOT/" "$SERVER:$APP_DIR/"
else
  # Git Bash on Windows has no rsync. Send a tarball instead and swap in the
  # same folders rsync would mirror, leaving anything else in APP_DIR alone.
  echo "==> rsync not found; copying with tar over ssh"
  STAGE="$APP_DIR.incoming"
  tar -C "$ROOT" -czf - server.js package.json deploy lib bin public cache \
    | ssh "$SERVER" "set -e; rm -rf '$STAGE'; mkdir -p '$STAGE'; tar -xzf - -C '$STAGE'
        for d in deploy lib bin public cache; do rm -rf '$APP_DIR'/\$d; done
        cp -a '$STAGE'/. '$APP_DIR'/; rm -rf '$STAGE'"
fi

ssh "$SERVER" "APP_DIR='$APP_DIR' PORT='$PORT' BIND='$BIND' LINKS_DB='$LINKS_DB' SERVICE='$SERVICE' bash -s" <<'REMOTE'
set -euo pipefail
cd "$APP_DIR"
NODE_BIN="$(command -v node)"

# Don't trample another site: the port must be free or already ours.
OWNER="$(ss -ltnpH "sport = :$PORT" 2>/dev/null | head -1 || true)"
if [ -n "$OWNER" ] && ! systemctl is-active --quiet "$SERVICE"; then
  echo "!! Port $PORT is already in use by: $OWNER"
  echo "!! Pick another one: PORT=<port> npm run deploy"
  exit 1
fi

mkdir -p "$(dirname "$LINKS_DB")"
LINKS_HELD=0
# Not `[ -f ] && ...`: under `set -e` that would exit on the first deploy,
# when the store does not exist yet.
if [ -f "$LINKS_DB" ]; then LINKS_HELD=$(grep -c . "$LINKS_DB" || true); fi
echo "==> short-link store: $LINKS_DB ($LINKS_HELD held)"

sed -e "s|__APP_DIR__|$APP_DIR|g" -e "s|__PORT__|$PORT|g" -e "s|__BIND__|$BIND|g" \
  -e "s|__LINKS_DB__|$LINKS_DB|g" -e "s|__NODE__|$NODE_BIN|g" \
  deploy/$SERVICE.service > /etc/systemd/system/$SERVICE.service
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null 2>&1 || true
systemctl restart "$SERVICE"

if [ "$BIND" = "0.0.0.0" ] && command -v ufw >/dev/null 2>&1 \
   && ufw status | grep -q "Status: active"; then
  ufw allow "$PORT/tcp" >/dev/null && echo "==> ufw: allowed $PORT/tcp"
fi

sleep 2
curl -fsS "http://localhost:$PORT/healthz" && echo " OK" || { echo " FAILED: journalctl -u $SERVICE -n 50"; exit 1; }
REMOTE

echo "==> Done. Open: https://dominion.snowyvillage.net/"
