#!/usr/bin/env bash
# Chạy mỗi khi Codespace khởi động: tạo .env.local, dựng DB demo, build và chạy website ở cổng 3000.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .data

if [ -n "${CODESPACE_NAME:-}" ]; then
  APP_URL="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
else
  APP_URL="http://localhost:3000"
fi

if [ ! -f .env.local ]; then
  cat > .env.local <<ENV
DATABASE_URL=postgres://postgres@127.0.0.1:54329/mos
APP_URL=$APP_URL
AUTH_MODE=dev
DEV_LOGIN_SECRET=$(openssl rand -hex 32)
STORAGE_DRIVER=local
EMAIL_DRIVER=log
QR_HMAC_SECRET=$(openssl rand -hex 32)
PAYMENT_WEBHOOK_API_KEY=demo-webhook-key
CRON_SECRET=demo-cron-secret
ENV
else
  sed -i "s|^APP_URL=.*|APP_URL=$APP_URL|" .env.local
fi

# Cơ sở dữ liệu demo: lần đầu tạo mới kèm dữ liệu mẫu, các lần sau chỉ khởi động lại
if [ -f .data/pg/PG_VERSION ]; then
  scripts/db-local.sh start >/dev/null
else
  scripts/db-local.sh reset >/dev/null
fi

# Build lại khi mã nguồn đổi
REV="$(git rev-parse HEAD 2>/dev/null || echo none)"
if [ ! -f .next/BUILD_ID ] || [ "$(cat .data/build-rev 2>/dev/null)" != "$REV" ]; then
  npx next build
  echo "$REV" > .data/build-rev
fi

pkill -f "next start -p 3000" >/dev/null 2>&1 || true
nohup npx next start -p 3000 > .data/server.log 2>&1 &

# Cho phép người ngoài mở link demo (không cần tài khoản GitHub)
if [ -n "${CODESPACE_NAME:-}" ] && command -v gh >/dev/null; then
  for i in $(seq 1 20); do
    curl -sf -o /dev/null http://localhost:3000/api/availability && break
    sleep 2
  done
  gh codespace ports visibility 3000:public -c "$CODESPACE_NAME" >/dev/null 2>&1 \
    || echo "Hãy đặt cổng 3000 thành Public trong tab PORTS để chia sẻ link."
fi

echo ""
echo "Website demo: $APP_URL"
echo "Quản trị: đăng nhập bằng admin@hust.edu.vn rồi vào $APP_URL/admin"
