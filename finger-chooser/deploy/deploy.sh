#!/usr/bin/env bash
# Deploy the finger chooser to the snowyvillage.net droplet.
#
# This one is pure static files, so it gets no systemd unit and no port --
# Caddy's own file_server reads the directory. That makes it the only site on
# the box without an app behind it; see /opt/RUNBOOK.md there, which the rest
# of this script follows (back up the Caddyfile, validate, only then reload).
#
# DNS first. Caddy cannot get a certificate for a name that does not resolve,
# so the script refuses to touch the Caddyfile until the A record is live:
#   Cloudflare -> snowyvillage.net -> DNS -> A  straws -> 206.189.177.24
#   Proxy status: DNS only (grey cloud), like every other record in the zone.
#
# Usage:     ./deploy/deploy.sh
# Override:  SERVER=root@host HOST=name.snowyvillage.net ./deploy/deploy.sh
set -euo pipefail

SERVER="${SERVER:-root@206.189.177.24}"
IP="${IP:-206.189.177.24}"
NAME="${NAME:-straws}"
HOST="${HOST:-$NAME.snowyvillage.net}"
APP_DIR="${APP_DIR:-/opt/finger-chooser}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "==> $HOST  ->  $SERVER:$APP_DIR  (static, no unit, no port)"

GOT="$(dig +short @1.1.1.1 "$HOST" A | tail -1)"
if [ "$GOT" != "$IP" ]; then
  echo "!! $HOST resolves to '${GOT:-nothing}', expected $IP."
  echo "!! Add the A record at Cloudflare (DNS only, grey cloud) and wait for it."
  exit 1
fi
echo "==> dns         $HOST -> $GOT"

rsync -az --delete "$ROOT/public/" "$SERVER:$APP_DIR/"
echo "==> files       $(find "$ROOT/public" -type f | wc -l | tr -d ' ') synced"

ssh "$SERVER" "HOST='$HOST' APP_DIR='$APP_DIR' bash -s" <<'REMOTE'
set -euo pipefail
CADDYFILE=/etc/caddy/Caddyfile

if grep -q "^$HOST {" "$CADDYFILE"; then
  echo "==> caddy       block for $HOST already present, leaving it alone"
else
  cp "$CADDYFILE" "$CADDYFILE.bak-$(date +%Y%m%d-%H%M%S)"
  cat >> "$CADDYFILE" <<BLOCK

$HOST {
	import app
	root * $APP_DIR
	file_server
	# Unlisted, so keep it out of the search engines at least. (The hostname
	# itself is public the moment the certificate issues -- Certificate
	# Transparency -- so this is tidiness, not protection.)
	header X-Robots-Tag "noindex, nofollow"
	# .webmanifest is not in the system mime types, so file_server sends it as
	# text/plain and a browser is entitled to refuse the manifest -- which
	# costs the add-to-home-screen install. Caught on the first deploy.
	header /manifest.webmanifest Content-Type "application/manifest+json"
	# The shell must not go stale, or a deploy never lands. "/" is listed as
	# well as "/index.html": a request for "/" serves that file but does not
	# match the "/index.html" path. The icons are left cacheable.
	@shell path / /index.html /sw.js /app.js /feedback.js /style.css
	header @shell Cache-Control "no-cache"
}
BLOCK
  echo "==> caddy       block appended, backup taken"
fi

# A bad Caddyfile takes all 22 sites down at once. Validate, then reload.
caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null
systemctl reload caddy
echo "==> caddy       validated and reloaded"
REMOTE

# --resolve pins the address instead of trusting the local resolver. Twice now
# this check has reported a perfectly healthy deploy as dead, because the
# machine running it had cached a negative answer for the name from before the
# record existed. Test the server, not whoever is running the script.
echo "==> waiting for the certificate"
for i in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$HOST:443:$IP" "https://$HOST/" || true)"
  [ "$code" = "200" ] && { echo "==> live        https://$HOST/  ($code)"; exit 0; }
  sleep 3
done
echo "!! Still not answering 200 after 90s. Check: ssh $SERVER 'journalctl -u caddy -n 40 --no-pager'"
exit 1
