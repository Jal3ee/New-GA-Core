#!/usr/bin/env bash
set -e

APP_DIR="/var/www/ga-core"
echo "===================================================="
echo " 🚀 GA CORE VPS AUTO-DEPLOY & ZERO-DOWNTIME UPDATE"
echo "===================================================="

cd "$APP_DIR"

echo "📥 1. Menarik perubahan terbaru dari GitHub (main)..."
git fetch origin main
git reset --hard origin/main

echo "📦 2. Menginstal / memperbarui dependencies..."
npm install --no-audit --no-fund

echo "🗄️ 3. Menjalankan migrasi skema PostgreSQL 16 VPS..."
npm run db:migrate

echo "🏗️ 4. Membangun production bundle React + Vite (dist/)..."
VITE_PG_API_URL=/api npm run build

echo "🔄 5. Me-reload service API dengan PM2..."
pm2 reload ga-core-api --update-env || pm2 start server/index.js --name ga-core-api

echo "✅ Deploy selesai pada $(date)!"
