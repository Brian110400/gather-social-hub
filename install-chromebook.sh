#!/usr/bin/env bash
set -euo pipefail

echo "=========================================="
echo "  Gather — Chromebook Linux Installer"
echo "=========================================="

# 1. Ensure Node.js 22+ is installed (required for native node:sqlite)
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
  if [ "$NODE_MAJOR" -ge 22 ]; then
    NEED_NODE=0
    echo "✓ Found Node.js $(node -v)"
  else
    echo "! Found Node.js $(node -v), but Gather requires Node.js 22+."
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  echo "→ Installing Node.js 22 LTS..."
  sudo apt-get update -y
  sudo apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
  echo "✓ Installed Node.js $(node -v)"
fi

# 2. Install dependencies & build production bundle
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

echo "→ Installing dependencies..."
npm install

echo "→ Building Gather frontend..."
npm run build

# 3. Create background systemd user service (if systemd user session is available)
NODE_BIN="$(command -v node)"
if command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1; then
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$HOME/.config/systemd/user/gather.service" <<EOF
[Unit]
Description=Gather Universal Social Media Feed Hub
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
ExecStart=$NODE_BIN $APP_DIR/server/index.js
Restart=always
RestartSec=3
Environment=PORT=3000
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now gather.service
  echo "✓ Gather background service installed and running!"
else
  echo "→ Starting Gather in background (logs: $APP_DIR/gather.log)..."
  nohup "$NODE_BIN" "$APP_DIR/server/index.js" > "$APP_DIR/gather.log" 2>&1 &
  sleep 2
fi

echo ""
echo "=========================================="
echo "  Gather is running at http://localhost:3000"
echo "=========================================="
echo "Next step on your Chromebook:"
echo "  1. Open Chrome and go to:  http://localhost:3000"
echo "  2. Click the Install icon on the right side of the address bar"
echo "     (or click 'Install Gather App' at the bottom of Gather's sidebar)"
echo "  3. Pin Gather to your Chromebook shelf!"
echo ""

# Open Chrome automatically if ChromeOS xdg-open is available
if command -v garcon-url-handler >/dev/null 2>&1; then
  garcon-url-handler "http://localhost:3000" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:3000" >/dev/null 2>&1 || true
fi
