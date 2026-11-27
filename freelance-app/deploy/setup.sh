#!/usr/bin/env bash
# One-time setup of WorkBridge on a fresh Ubuntu 22.04 / 24.04 server (e.g. a Hostinger VPS).
# Run as root:
#   curl -fsSL https://raw.githubusercontent.com/emranislam/profile/main/freelance-app/deploy/setup.sh -o setup.sh && bash setup.sh
#
# It installs Node.js 22, nginx and a free HTTPS certificate, downloads and builds the app, runs it as a
# background service that restarts by itself, opens the firewall, and backs up the database every night.
# Safe to run again: existing settings and data are kept.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/emranislam/profile.git}"
BRANCH="${BRANCH:-main}"
APP_USER="workbridge"
SRC_DIR="/opt/workbridge"              # git checkout
APP_DIR="$SRC_DIR/freelance-app"       # the app inside the repository
DATA_DIR="/var/lib/workbridge"         # database (keep this safe)
BACKUP_DIR="/var/backups/workbridge"
ENV_FILE="/etc/workbridge.env"
PORT=3000

say()  { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31mXX %s\033[0m\n' "$*"; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this as root (in Hostinger's browser terminal you already are root)."
command -v apt-get >/dev/null || die "This script needs Ubuntu or Debian."

# ---------- questions (skipped for settings that already exist) ----------
if [ -f "$ENV_FILE" ]; then
  say "Existing settings found in $ENV_FILE — keeping them."
  setting() { grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2-; }
  DOMAIN="$(setting BASE_URL)"; DOMAIN="${DOMAIN#https://}"
  ADMIN_EMAIL="$(setting ADMIN_EMAIL)"
else
  echo
  echo "A few questions (press Enter to accept the value in [brackets])."
  read -rp "Your domain, without http (e.g. workbridge.com or work.10takaschool.com): " DOMAIN
  DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
  [ -n "$DOMAIN" ] || die "A domain is required."
  read -rp "Site name [WorkBridge]: " SITE_NAME; SITE_NAME="${SITE_NAME:-WorkBridge}"
  read -rp "Admin email (your login, also used for the HTTPS certificate): " ADMIN_EMAIL
  [[ "$ADMIN_EMAIL" == *@*.* ]] || die "Please enter a valid email."
  while true; do
    read -rsp "Admin password (at least 10 characters, not shown): " ADMIN_PASSWORD; echo
    [ "${#ADMIN_PASSWORD}" -ge 10 ] || { warn "Too short."; continue; }
    case "$ADMIN_PASSWORD" in *[[:space:]\"\'\\]*) warn "Please don't use spaces, quotes or backslashes."; continue ;; esac
    read -rsp "Type it again: " P2; echo
    [ "$ADMIN_PASSWORD" = "$P2" ] && break || warn "They do not match, try again."
  done
  read -rp "bKash number for deposits (Enter to skip): " BKASH
  read -rp "Nagad number for deposits (Enter to skip): " NAGAD
  read -rp "Platform fee in percent [10]: " FEE; FEE="${FEE:-10}"
  MANUAL=""
  [ -n "$BKASH" ] && MANUAL="bKash:$BKASH"
  [ -n "$NAGAD" ] && MANUAL="${MANUAL:+$MANUAL;}Nagad:$NAGAD"
fi

# ---------- system packages ----------
say "Installing system packages (this takes a few minutes)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y sudo ca-certificates curl git nginx ufw sqlite3 certbot python3-certbot-nginx

NODE_MAJOR="$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/' || true)"
NODE_MINOR="$(node -v 2>/dev/null | sed -E 's/^v[0-9]+\.([0-9]+).*/\1/' || true)"
if [ -z "$NODE_MAJOR" ] || [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 13 ]; }; then
  say "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
say "Node.js $(node -v)"

# ---------- app user, code, build ----------
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/$APP_USER --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$DATA_DIR" "$BACKUP_DIR"
chown "$APP_USER:$APP_USER" "$DATA_DIR"
chmod 750 "$DATA_DIR" "$BACKUP_DIR"

say "Downloading the app ($BRANCH branch)"
if [ -d "$SRC_DIR/.git" ]; then
  git -C "$SRC_DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$SRC_DIR" checkout -B "$BRANCH" FETCH_HEAD
else
  git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$SRC_DIR"
fi
[ -f "$APP_DIR/package.json" ] || die "freelance-app was not found on the '$BRANCH' branch. Merge it into $BRANCH first, or run: BRANCH=<branch-name> bash setup.sh"
chown -R "$APP_USER:$APP_USER" "$SRC_DIR"

say "Building the app"
sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR' && npm ci --no-audit --no-fund && npm run build"

# ---------- settings ----------
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=$PORT
SITE_NAME=$SITE_NAME
BASE_URL=https://$DOMAIN
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD=$ADMIN_PASSWORD
PLATFORM_FEE_PERCENT=$FEE
MIN_WITHDRAWAL=10
DATABASE_FILE=$DATA_DIR/workbridge.db
DEMO_PAYMENTS=false
MANUAL_PAYMENT_ACCOUNTS=$MANUAL
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
EOF
  chown root:"$APP_USER" "$ENV_FILE"
  chmod 640 "$ENV_FILE"
  umask 022
fi

# ---------- background service ----------
say "Starting the app as a service"
cat > /etc/systemd/system/workbridge.service <<EOF
[Unit]
Description=WorkBridge freelance marketplace
After=network.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=/usr/bin/node --no-warnings server/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ReadWritePaths=$DATA_DIR

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable workbridge >/dev/null
systemctl restart workbridge
for i in $(seq 1 20); do
  curl -fs "http://127.0.0.1:$PORT/api/meta" >/dev/null && break
  [ "$i" -eq 20 ] && { journalctl -u workbridge -n 40 --no-pager; die "The app did not start (log above)."; }
  sleep 1
done
say "App is running"

# ---------- web server ----------
say "Setting up nginx for $DOMAIN"
cat > /etc/nginx/sites-available/workbridge <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
ln -sf /etc/nginx/sites-available/workbridge /etc/nginx/sites-enabled/workbridge
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null

# ---------- HTTPS ----------
SERVER_IP="$(curl -fs4 https://api.ipify.org || hostname -I | awk '{print $1}')"
DOMAIN_IP="$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)"
if [ -n "$DOMAIN_IP" ] && [ "$DOMAIN_IP" = "$SERVER_IP" ]; then
  say "Getting a free HTTPS certificate"
  if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$ADMIN_EMAIL" --redirect --keep-until-expiring; then
    HTTPS_OK=1
  else
    warn "Certificate request failed. Try again later with: certbot --nginx -d $DOMAIN"
  fi
else
  warn "$DOMAIN does not point to this server yet (it points to '${DOMAIN_IP:-nothing}', this server is $SERVER_IP)."
  warn "Add an A record for $DOMAIN -> $SERVER_IP in your domain's DNS, wait ~15 minutes, then run:"
  warn "  certbot --nginx -d $DOMAIN -m $ADMIN_EMAIL --agree-tos --redirect"
fi

# ---------- nightly backup ----------
cat > /etc/cron.daily/workbridge-backup <<EOF
#!/bin/sh
# Safe copy of the live database, kept for 14 days.
[ -f $DATA_DIR/workbridge.db ] || exit 0
sqlite3 $DATA_DIR/workbridge.db ".backup '$BACKUP_DIR/workbridge-\$(date +%F).db'"
find $BACKUP_DIR -name 'workbridge-*.db' -mtime +14 -delete
EOF
chmod 755 /etc/cron.daily/workbridge-backup

say "Done!"
echo
if [ "${HTTPS_OK:-0}" = 1 ]; then echo "  Site:   https://$DOMAIN"; else echo "  Site:   http://$DOMAIN  (https after the certificate step above)"; fi
echo "  Admin:  log in with $ADMIN_EMAIL, then open the Admin page"
echo "  Update to the newest code later:  bash $APP_DIR/deploy/update.sh"
echo "  Settings: $ENV_FILE  (after editing: systemctl restart workbridge)"
echo "  Logs:     journalctl -u workbridge -f"
echo "  Backups:  $BACKUP_DIR (every night)"
