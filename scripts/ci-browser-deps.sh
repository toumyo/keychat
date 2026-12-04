#!/usr/bin/env bash
set -euo pipefail
# Linux CI only. Bound package-mirror stalls without retrying or hiding test failures.
for attempt in 1 2; do
  echo "Installing Chromium system dependencies (attempt ${attempt}/2)"
  if timeout --signal=TERM --kill-after=10s 180s npx playwright install-deps chromium; then
    exit 0
  else
    status=$?
    echo "::warning::Chromium dependency installation failed with exit ${status} (attempt ${attempt}/2)."
  fi
  if [ "$attempt" -eq 1 ]; then sleep 5; fi
done
echo "::error::Chromium system dependencies failed after two bounded attempts. Browser tests were not run."
exit 1
