#!/bin/sh
set -eu
node scripts/container-env.mjs
pnpm db:migrate
exec pnpm exec wrangler dev --ip 0.0.0.0 --port 8787
