#!/usr/bin/env bash
# Runs the production backend on this computer behind a free Cloudflare Tunnel,
# for when Render is down. See "Backup backend" in README.md.
set -euo pipefail

HOST=${BACKUP_HOST:-inframind-api.tejendradharikar.com.np}
SITE=${BACKUP_SITE:-https://inframind.tejendradharikar.com.np}
TUNNEL=inframind-backup

ROOT=$(cd "$(dirname "$0")/.." && pwd)
# Holds secrets, so it lives outside the repository.
export BACKUP_DIR=${BACKUP_DIR:-$HOME/.config/inframind-backup}
BACKUP_USER="$(id -u):$(id -g)"
export BACKUP_USER
export CLOUDFLARED_IMAGE=cloudflare/cloudflared:2026.12.2
umask 077

usage() {
  cat <<EOF
Usage: scripts/backup-backend.sh <command>

  setup    Once: connect to Cloudflare and write the settings
  start    Start the backend and the tunnel (also after a reboot, by itself)
  status   Check every step from this computer to the website
  logs     Follow the logs
  update   Rebuild from the code checked out now, and restart
  stop     Stop both
EOF
}

die() { echo "Error: $*" >&2; exit 1; }
# No env file: Compose would otherwise read the repository's .env.
compose() { docker compose --env-file /dev/null -f "$ROOT/docker-compose.backup.yml" "$@"; }
cloudflared() {
  docker run --rm --user "$BACKUP_USER" -e HOME=/cf \
    -v "$BACKUP_DIR/cloudflare:/cf" -v "$BACKUP_DIR/tunnel:/tunnel" \
    "$CLOUDFLARED_IMAGE" "$@"
}

need_setup() {
  [ -f "$BACKUP_DIR/backend.env" ] && [ -f "$BACKUP_DIR/tunnel/config.yml" ] ||
    die "not set up yet. Run: scripts/backup-backend.sh setup"
}

# The value of a variable in the repository's .env, without quotes.
from_env() {
  sed -nE "s/^$1=//p" "$ROOT/.env" 2>/dev/null | tail -1 |
    sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/"
}

write_settings() {
  if [ -f "$BACKUP_DIR/backend.env" ]; then
    echo "1/3 Settings already exist, keeping them."
    return
  fi
  [ -f "$ROOT/.env" ] || die "$ROOT/.env is missing. Create it with: neon env pull"
  local pooled unpooled
  pooled=$(from_env DATABASE_URL)
  unpooled=$(from_env DATABASE_URL_UNPOOLED)
  [ -n "$pooled" ] && [ -n "$unpooled" ] ||
    die "DATABASE_URL and DATABASE_URL_UNPOOLED must be in $ROOT/.env"
  [ "$(from_env NEON_BRANCH)" = production ] ||
    die "$ROOT/.env isn't for the production database (NEON_BRANCH=production)"
  # Single quotes: Compose takes the values exactly as they are.
  cat >"$BACKUP_DIR/backend.env.new" <<EOF
NODE_ENV='production'
DATABASE_URL='$pooled'
DATABASE_URL_UNPOOLED='$unpooled'
JWT_SECRET='$(openssl rand -hex 32)'
FRONTEND_ORIGIN='$SITE'
# Browser -> Vercel -> Cloudflare -> cloudflared -> app: like on Render, the
# client is the second address from the right in X-Forwarded-For.
TRUST_PROXY='2'
EOF
  mv "$BACKUP_DIR/backend.env.new" "$BACKUP_DIR/backend.env"
  echo "1/3 Wrote the settings, with the production database from .env."
}

connect_cloudflare() {
  if [ ! -s "$BACKUP_DIR/cloudflare/.cloudflared/cert.pem" ]; then
    echo "2/3 Open the link below, sign in to Cloudflare and pick the domain ${HOST#*.}"
    cloudflared tunnel login
  fi
  if [ ! -s "$BACKUP_DIR/tunnel/credentials.json" ]; then
    cloudflared tunnel create --credentials-file /tunnel/credentials.json "$TUNNEL"
  fi
  echo "2/3 Connected to Cloudflare."
}

write_tunnel() {
  local id
  id=$(sed -nE 's/.*"TunnelID":"([0-9a-f-]+)".*/\1/p' "$BACKUP_DIR/tunnel/credentials.json")
  [ -n "$id" ] || die "no tunnel id in $BACKUP_DIR/tunnel/credentials.json"
  cat >"$BACKUP_DIR/tunnel/config.yml" <<EOF
tunnel: $id
credentials-file: /etc/cloudflared/credentials.json
ingress:
  - hostname: $HOST
    service: http://backend:5000
  - service: http_status:404
EOF
  # Fails rather than replace a record that is already used for something else.
  if ! cloudflared tunnel route dns "$id" "$HOST"; then
    rm -f "$BACKUP_DIR/tunnel/config.yml"
    die "couldn't point $HOST at the tunnel"
  fi
  echo "3/3 https://$HOST now leads to the tunnel."
}

setup() {
  mkdir -p "$BACKUP_DIR/cloudflare" "$BACKUP_DIR/tunnel"
  chmod 700 "$BACKUP_DIR"
  write_settings
  connect_cloudflare
  write_tunnel
  echo
  echo "Next: scripts/backup-backend.sh start"
}

# Prints "ok" or what went wrong for one step.
check() {
  local name=$1 url=$2 body
  if body=$(curl -fsS -m 20 "$url" 2>&1) && [[ $body == *'"healthy"'* ]]; then
    printf 'ok    %s\n' "$name"
  else
    printf 'FAIL  %s: %s\n' "$name" "$(head -c 200 <<<"$body" | tr '\n' ' ')"
    return 1
  fi
}

sleep_warning() {
  compgen -G '/sys/class/power_supply/BAT*' >/dev/null || return 0
  echo
  echo "This is a laptop: the backend is offline while it sleeps. Keep it plugged"
  echo "in with the lid open, and turn off automatic suspend in Settings > Power."
}

status() {
  need_setup
  local failed=0
  compose ps --format 'table {{.Service}}\t{{.Status}}'
  echo
  check "tunnel address https://$HOST" "https://$HOST/api/health" || failed=1
  check "website $SITE" "$SITE/api/health" || failed=1
  if [ $failed = 0 ]; then
    if curl -sI -m 20 "$SITE/api/health" | grep -qi '^x-render'; then
      echo "note  the website still uses Render: change its settings on Vercel"
    fi
  fi
  sleep_warning
  return $failed
}

start() {
  need_setup
  docker image inspect inframind-backend:backup >/dev/null 2>&1 || compose build
  compose up -d --no-build --wait
  echo "Running at https://$HOST"
  sleep_warning
}

update() {
  need_setup
  compose build
  compose up -d --no-build --wait
}

case "${1:-}" in
  setup) setup ;;
  start) start ;;
  status) status ;;
  logs) compose logs -f --tail 100 ;;
  update) update ;;
  stop) compose down ;;
  *) usage; [ "${1:-help}" = help ] || exit 2 ;;
esac
