#!/usr/bin/env bash
# blackjacko — the deploy ritual as a thin wrapper over the shared library.
#   announce → gitleaks precheck → the gate → build → rsync → verify
# Config: target (required), verifyUrl (optional) — deploy.local.json
# (git-ignored) first, the machine-shared file second. Never commit values.
set -euo pipefail

LIB="$(git rev-parse --show-toplevel)/../../standards/deploy/deploy-lib.sh"
if [ ! -f "$LIB" ]; then
	echo "ERROR: the standards tree is not beside this repo ($LIB)." >&2
	echo "       clone the projects tree, or vendor deploy-lib.sh here." >&2
	exit 1
fi
# shellcheck source=../../standards/deploy/deploy-lib.sh
. "$LIB"

TARGET="$(config_get blackjacko target)"
VERIFY_URL="$(config_get_opt blackjacko verifyUrl)"

announce
gitleaks_precheck

echo "==> the gate + build"
npm run check
npm run build:website
[ -f dist/index.html ] || { echo "ERROR: the build produced no dist/index.html — deploying nothing." >&2; exit 1; }

ship_rsync dist/ "$TARGET"
if [ -n "$VERIFY_URL" ]; then
	verify_url "$VERIFY_URL"
fi
echo "deployed."