#!/bin/bash
# Fails if a tracked file contains what looks like a real credential.
# The demo passwords below are public on purpose: they only protect a local lab.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

DEMO='kubelab-secure-password-123|kubelab-grafana-2026|CHANGE_ME|changeme|<[a-z-]+>'
ASSIGNED="(password|passwd|secret|token|api[_-]?key)[\"']?[[:space:]]*[:=][[:space:]]*[\"']?[A-Za-z0-9/+_.!@#%^&*-]{8,}"
KEYS='AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|://[^/[:space:]:]+:[^@[:space:]/$]{8,}@'

found=$(git grep -nIiE "$ASSIGNED|$KEYS" -- '*.yaml' '*.yml' '*.js' '*.jsx' '*.json' '*.sh' '*.example' \
  ':!*package-lock.json' ':!scripts/check-secrets.sh' | grep -vE "$DEMO" || true)

if [ -n "$found" ]; then
    echo "❌ Possible hardcoded secrets (file:line):"
    # Print locations only, so a real secret doesn't end up in the CI log.
    echo "$found" | cut -d: -f1,2
    exit 1
fi
echo "✅ No hardcoded secrets detected"
