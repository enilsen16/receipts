#!/usr/bin/env bash
# Upload hidden source maps to Sentry (if the Sentry CLI is logged in), then
# remove them from dist so they're never served publicly.
set -euo pipefail
PROJECT="${SENTRY_PROJECT:-erik-z2/receipts-frontend}"
if command -v sentry >/dev/null 2>&1 && sentry auth status >/dev/null 2>&1; then
  sentry sourcemap inject dist
  sentry sourcemap upload "$PROJECT" dist
else
  echo "Sentry CLI not logged in; skipping source map upload."
fi
find dist -name '*.map' -delete
