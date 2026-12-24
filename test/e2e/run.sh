#!/usr/bin/env bash
# Run browser tests, each against its own fresh server:  test/e2e/run.sh [name ...]   (no names = all of them)
# Needs `npm run build` first, and Playwright's Chromium (npx playwright install chromium).
cd "$(dirname "$0")/../.." || exit 1
PORT=${PORT:-18090}
[ $# -gt 0 ] || set -- $(cd test/e2e && ls *.cjs | grep -v '^helpers.cjs$' | sed 's/\.cjs$//')
failed=()
for t in "$@"; do
  data=$(mktemp -d)
  VR_E2E=1 VR_BOT_PROTECTION=off ADMIN_PASSWORD=testtoken123 PORT=$PORT DATA_DIR=$data node server/index.js > "$data/server.log" 2>&1 & server=$!
  for _ in $(seq 60); do curl -sf "127.0.0.1:$PORT/api/health" > /dev/null && break; sleep .5; done
  echo "== $t"
  (cd "$data" && timeout "${TIMEOUT:-600}" node "$OLDPWD/test/e2e/$t.cjs" "http://127.0.0.1:$PORT/") || failed+=("$t")   # screenshots land in the throwaway folder
  kill "$server"; wait "$server" 2> /dev/null; rm -r "$data"
done
[ ${#failed[@]} -eq 0 ] && echo 'all browser tests passed' || { echo "failed: ${failed[*]}"; exit 1; }
