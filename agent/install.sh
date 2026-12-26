#!/bin/sh
# Installs the Inframind agent as a systemd service that starts on boot.
#
#   curl -fsSL https://<backend>/install.sh |
#     sudo INFRAMIND_URL=https://<backend> INFRAMIND_AGENT_KEY=imk_… sh
#
# Remove it again:
#   curl -fsSL https://<backend>/install.sh | sudo sh -s uninstall
#
# Puts the agent in /opt/inframind, its settings in /etc/inframind-agent.env
# (readable by root only) and a service named inframind-agent.
set -eu

DIR=/opt/inframind
ENV_FILE=/etc/inframind-agent.env
UNIT=/etc/systemd/system/inframind-agent.service

fail() {
  echo "Inframind: $1" >&2
  exit 1
}

# Fails with $1 and how to get a Node.js that a service can use. One from nvm
# is in a home folder, so neither root nor the service sees it.
fail_node() {
  echo "Inframind: $1" >&2
  if command -v apt-get >/dev/null 2>&1; then
    echo "Install it for the whole system, then run the Inframind command again:" >&2
    echo "  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash -" >&2
    echo "  sudo apt-get install -y nodejs" >&2
  else
    echo "Install it for the whole system (not with nvm), then run the Inframind command again." >&2
    echo "See https://nodejs.org/en/download" >&2
  fi
  exit 1
}

# Everything runs from main, called on the last line, so a download that is
# cut off halfway runs nothing.
main() {
  [ "$(id -u)" = 0 ] || fail "run this as root (with sudo)."
  command -v systemctl >/dev/null 2>&1 ||
    fail "this installer needs systemd. Run the agent by hand instead: see the README."

  if [ "${1:-}" = uninstall ]; then
    systemctl disable --now inframind-agent >/dev/null 2>&1 || true
    rm -f "$UNIT" "$ENV_FILE" "$DIR/inframind-agent.mjs"
    rmdir "$DIR" 2>/dev/null || true
    systemctl daemon-reload
    echo "Inframind: the agent is removed."
    return
  fi

  [ -n "${INFRAMIND_URL:-}" ] || fail "INFRAMIND_URL is not set."
  case "${INFRAMIND_AGENT_KEY:-}" in
    imk_*) ;;
    *) fail "INFRAMIND_AGENT_KEY is missing. Copy the command from the Servers page." ;;
  esac
  # These end up in a settings file, one per line.
  case "$INFRAMIND_URL$INFRAMIND_AGENT_KEY" in
    *[!A-Za-z0-9_.:/-]*) fail "INFRAMIND_URL or INFRAMIND_AGENT_KEY has unexpected characters." ;;
  esac
  url=${INFRAMIND_URL%/}

  command -v curl >/dev/null 2>&1 || fail "curl is not installed."
  node=$(command -v node) ||
    fail_node "Node.js 18.15 or newer is needed, and root has none."
  node=$(readlink -f "$node")
  "$node" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 18 || (a === 18 && b >= 15) ? 0 : 1)' ||
    fail_node "Node.js 18.15 or newer is needed; found $("$node" --version)."
  case "$node" in
    /home/* | /root/*) fail_node "Node.js is in $node, which a service can't use." ;;
  esac

  mkdir -p "$DIR"
  curl -fsSL "$url/agent.mjs" -o "$DIR/inframind-agent.new.mjs" ||
    fail "couldn't download the agent from $url."
  chmod 644 "$DIR/inframind-agent.new.mjs"

  echo "Inframind: sending a test reading…"
  if ! INFRAMIND_URL="$url" INFRAMIND_AGENT_KEY="$INFRAMIND_AGENT_KEY" \
    "$node" "$DIR/inframind-agent.new.mjs" --once; then
    rm -f "$DIR/inframind-agent.new.mjs"
    fail "the test reading failed (see above). Nothing was installed."
  fi
  mv "$DIR/inframind-agent.new.mjs" "$DIR/inframind-agent.mjs"

  (
    umask 077
    printf 'INFRAMIND_URL=%s\nINFRAMIND_AGENT_KEY=%s\n' "$url" "$INFRAMIND_AGENT_KEY" >"$ENV_FILE"
  )
  chmod 600 "$ENV_FILE"

  cat >"$UNIT" <<UNIT_END
[Unit]
Description=Inframind monitoring agent
Wants=network-online.target
After=network-online.target

[Service]
ExecStart=$node $DIR/inframind-agent.mjs
EnvironmentFile=$ENV_FILE
Restart=on-failure
RestartSec=10
# 78: the key was revoked or replaced, so retrying can't help.
RestartPreventExitStatus=78
DynamicUser=yes
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
UNIT_END

  systemctl daemon-reload
  systemctl enable inframind-agent >/dev/null 2>&1
  systemctl restart inframind-agent
  echo "Inframind: the agent is running and starts on boot."
  echo "  Logs:   journalctl -u inframind-agent -f"
  echo "  Remove: curl -fsSL $url/install.sh | sudo sh -s uninstall"
}

main "$@"
