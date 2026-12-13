#!/usr/bin/env bash
# Sao lưu database ra file nén trong thư mục backups/ (đã bị git bỏ qua).
# Cách dùng:  bash scripts/backup-db.sh [file-env]      (mặc định .env.cloud)
# Cần pg_dump cùng phiên bản lớn với máy chủ, ví dụ: brew install libpq
set -euo pipefail
ENV_FILE="${1:-.env.cloud}"
[ -f "$ENV_FILE" ] || { echo "Không thấy $ENV_FILE"; exit 1; }
URL="$(grep -E '^DIRECT_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
[ -n "$URL" ] || URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
[ -n "$URL" ] || { echo "Thiếu DIRECT_URL/DATABASE_URL trong $ENV_FILE"; exit 1; }
command -v pg_dump >/dev/null || { echo "Chưa cài pg_dump (brew install libpq)"; exit 1; }
mkdir -p backups
OUT="backups/baocao-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges --dbname="$URL" --file="$OUT"
chmod 600 "$OUT"
echo "Đã sao lưu: $OUT"
echo "Khôi phục: pg_restore --clean --if-exists --no-owner --dbname=<URL đích> $OUT"
