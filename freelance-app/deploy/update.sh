#!/usr/bin/env bash
# Pull the newest code, rebuild and restart. Run as root on the server:  bash /opt/workbridge/freelance-app/deploy/update.sh
set -euo pipefail
SRC_DIR="/opt/workbridge"
APP_DIR="$SRC_DIR/freelance-app"
BRANCH="${BRANCH:-$(git -C "$SRC_DIR" rev-parse --abbrev-ref HEAD)}"

[ "$(id -u)" -eq 0 ] || { echo "Run as root."; exit 1; }

echo "==> Backing up the database first"
/etc/cron.daily/workbridge-backup || true

echo "==> Downloading the newest code ($BRANCH)"
git -C "$SRC_DIR" fetch --depth 1 origin "$BRANCH"
git -C "$SRC_DIR" checkout -B "$BRANCH" FETCH_HEAD
chown -R workbridge:workbridge "$SRC_DIR"

echo "==> Building"
sudo -u workbridge -H bash -c "cd '$APP_DIR' && npm ci --no-audit --no-fund && npm run build"

echo "==> Restarting"
systemctl restart workbridge
for i in $(seq 1 20); do
  if curl -fs http://127.0.0.1:3000/api/meta >/dev/null; then echo "==> Updated and running."; exit 0; fi
  sleep 1
done
journalctl -u workbridge -n 40 --no-pager
echo "The app did not come back up — see the log above."
exit 1
