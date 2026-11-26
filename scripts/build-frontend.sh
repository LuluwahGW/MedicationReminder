#!/usr/bin/env bash
# Build the React frontend as a static single-page app and copy it into backend/static/,
# where the FastAPI backend serves it (same origin, so no CORS setup is needed).
# backend/static/ is git-ignored: build it locally when you want to run the whole app on
# http://127.0.0.1:8000, or in a deployment's build step.
set -euo pipefail

cd "$(dirname "$0")/.."

(
  cd frontend
  npm install --no-audit --no-fund
  # "" makes the app call the API on its own origin.
  VITE_API_BASE_URL="" npm run build
)

rm -rf backend/static
mkdir -p backend/static
cp -R frontend/.output/public/. backend/static/
# The SPA shell becomes index.html; the backend falls back to it for client-side routes.
cp backend/static/_shell.html backend/static/index.html

echo "Frontend built into backend/static ($(find backend/static -type f | wc -l | tr -d ' ') files)."
