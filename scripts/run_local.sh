#!/usr/bin/env bash
# Run Meeting Insight Orchestrator locally.
# Backend: http://localhost:8765
# UI: http://localhost:3001

set -Eeuo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

cleanup() {
  if [ "${BACKEND_PID:-}" != "" ] && kill -0 "$BACKEND_PID" >/dev/null 2>&1; then
    kill "$BACKEND_PID" >/dev/null 2>&1 || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

require_command python3
require_command npm

# Load local environment overrides when present.
if [ -f ".env" ]; then
  set -a
  # shellcheck source=/dev/null
  . ./.env
  set +a
fi

# Standardize local runs on the registered OAuth callback and API base.
export WEBEX_OAUTH_REDIRECT_URI="${WEBEX_OAUTH_REDIRECT_URI:-http://127.0.0.1:8765/oauth/webex/callback}"
export NEXT_PUBLIC_API_BASE="${NEXT_PUBLIC_API_BASE:-http://localhost:8765/api}"

echo "Starting Meeting Insight Orchestrator..."
echo "Backend: http://localhost:8765"
echo "UI: http://localhost:3001"

# Start backend in background (run from backend dir so imports work)
(
  cd backend
  if [ ! -d .venv ]; then
    python3 -m venv .venv
  fi
  . .venv/bin/activate
  python -m pip install --upgrade pip
  python -m pip install -r requirements.txt
  python -m uvicorn app:app --reload --port 8765
) &
BACKEND_PID=$!

# Start UI on port 3001
cd ui
if [ ! -d node_modules ]; then
  npm ci
fi
npm run dev:3001
