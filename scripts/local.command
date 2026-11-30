#!/bin/sh
# macOS convenience launcher; standard pnpm commands also work on other systems.
set -eu
cd "$(dirname "$0")/.."

# Prefer the user's Node.js installation. Codex's bundled runtime is an optional fallback.
runtime_root="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies"
if ! command -v node >/dev/null 2>&1 && [ -x "$runtime_root/node/bin/node" ]; then
  PATH="$runtime_root/node/bin:$PATH"
  export PATH
fi
if ! command -v node >/dev/null 2>&1; then
  echo 'Install Node.js 22+ and pnpm 11 before starting.'
  exit 1
fi
if command -v pnpm >/dev/null 2>&1; then
  ledger_pnpm="$(command -v pnpm)"
elif [ -x "$runtime_root/bin/fallback/pnpm" ]; then
  ledger_pnpm="$runtime_root/bin/fallback/pnpm"
else
  echo 'Install pnpm: npm install -g pnpm@11.25.0'
  exit 1
fi

export XDG_CONFIG_HOME="$PWD/.wrangler/config"
export WRANGLER_LOG_PATH="$PWD/.wrangler/logs"
export WRANGLER_SEND_METRICS=false
if [ ! -d node_modules ]; then
  "$ledger_pnpm" install --frozen-lockfile
fi
if [ "$#" -eq 0 ]; then
  set -- dev
fi
if [ "$1" = dev ]; then
  "$ledger_pnpm" setup
fi
exec "$ledger_pnpm" "$@"
