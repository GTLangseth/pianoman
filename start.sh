#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Starting pianoman backend (FastAPI on :8001)..."
(cd "$ROOT_DIR/backend" && uv run uvicorn app.main:app --host 127.0.0.1 --port 8001) &
BACK_PID=$!

echo "Starting pianoman frontend (Vite on :5174)..."
(cd "$ROOT_DIR/frontend" && npm run dev -- --host 127.0.0.1 --port 5174) &
FRONT_PID=$!

cleanup() {
  kill "$BACK_PID" "$FRONT_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "pianoman is running at http://127.0.0.1:5174"
wait
