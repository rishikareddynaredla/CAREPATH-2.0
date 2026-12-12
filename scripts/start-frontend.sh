#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../frontend"
if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi
exec npm run dev
