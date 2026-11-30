#!/usr/bin/env bash
# Deploy the Dominion Kingdom Builder to the game server.
#
# Usage:     npm run deploy            (or ./deploy/deploy.sh)
# Override:  SERVER=root@host PORT=8099 ./deploy/deploy.sh
set -euo pipefail

SERVER="${SERVER:-root@206.189.177.24}"
APP_DIR="${APP_DIR:-/opt/dominion-kingdom-builder}"
PORT="${PORT:-8099}"
SERVICE=dominion

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
echo "==> Deploying $ROOT  ->  $SERVER:$APP_DIR  (port $PORT)"
ssh "$SERVER" "mkdir -p '$APP_DIR'"
# The warmed art cache ships with the app, so the server never has to fetch a
# card itself -- the wiki sees one request per card, from one machine, ever.
rsync -az --delete \
  --include 'server.js' --include 'package.json' \
  --include 'deploy/***' --include 'lib/***' --include 'bin/***' \
  --include 'public/***' --include 'cache/***' \
  --exclude '*' \
  "$ROOT/" "$SERVER:$APP_DIR/"

ssh "$SERVER" "APP_DIR='$APP_DIR' PORT='$PORT' SERVICE='$SERVICE' bash -s" <<'REMOTE'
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

sed -e "s|__APP_DIR__|$APP_DIR|g" -e "s|__PORT__|$PORT|g" -e "s|__NODE__|$NODE_BIN|g" \
  deploy/$SERVICE.service > /etc/systemd/system/$SERVICE.service
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null 2>&1 || true
systemctl restart "$SERVICE"

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow "$PORT/tcp" >/dev/null && echo "==> ufw: allowed $PORT/tcp"
fi

sleep 2
curl -fsS "http://localhost:$PORT/healthz" && echo " OK" || { echo " FAILED: journalctl -u $SERVICE -n 50"; exit 1; }
REMOTE

echo "==> Done. Open: http://${SERVER#*@}:$PORT"
