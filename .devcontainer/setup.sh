#!/usr/bin/env bash
# Chạy MỘT lần khi tạo Codespace: cài PostgreSQL và thư viện.
set -euo pipefail
cd "$(dirname "$0")/.."
sudo apt-get update -y
sudo apt-get install -y --no-install-recommends postgresql postgresql-client
sudo systemctl disable postgresql >/dev/null 2>&1 || true
npm ci --no-audit --no-fund
